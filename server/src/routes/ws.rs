use axum::{
    extract::{ws::{Message, WebSocket}, WebSocketUpgrade, Extension},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use tokio::{sync::mpsc, task};

use crate::jwt::{derive_client_id, get_jwt_from_cookies, verify_jwt};
use crate::state::{AllClients, CanvasEvents, Db, Secret, ModeratedByCanvas};
use crate::models::{Participant};

#[derive(Deserialize)]
#[serde(tag = "type")]
enum InMsg {
    #[serde(rename = "registerForCanvas")]
    RegisterForCanvas {
        #[serde(rename = "canvasId")]
        canvas_id: String,
    },

    #[serde(rename = "addShape")]
    AddShape {
        #[serde(rename = "canvasId")]
        canvas_id: String,
        shape: serde_json::Value,
    },

    #[serde(rename = "deleteShape")]
    DeleteShape {
        #[serde(rename = "canvasId")]
        canvas_id: String,
        #[serde(rename = "shapeId")]
        shape_id: u32,
    },

    #[serde(rename = "unregisterForCanvas")]
    UnregisterForCanvas {
        #[serde(rename = "canvasId")]
        canvas_id: String,
    },

    #[serde(rename = "updatePermission")]
    UpdatePermission {
        #[serde(rename = "canvasId")]
        canvas_id: String,
        participant: serde_json::Value,
    },

    #[serde(rename = "setModerated")]
    SetModerated {
        #[serde(rename = "canvasId")]
        canvas_id: String,
        moderated: bool,
    },
}

// ====================== Helper for permission changes =============================
fn rank(p: &str) -> i32 {
    match p {
        "R" => 10,
        "W" => 20,
        "V" => 30,
        "M" => 40,
        "CO" => 50,
        "O" => 60,
        _ => 0,
    }
}

fn can_actor_set(actor: &str, target_current: &str, desired: &str, same_user: bool) -> bool {
    // optional safety: don't allow self-changes except Owner (if you want to allow, relax this)
    if same_user && actor != "O" {
        return false;
    }

    match actor {
        "O" => {
            // Primary Owner can do anything EXCEPT assigning "O" via WS (keep ownership transfer separate)
            desired != "O"
        }
        "CO" => {
            // Cannot touch CO or O; cannot assign CO or O
            rank(target_current) < rank("CO") && rank(desired) < rank("CO")
        }
        "M" => {
            // Can only manage below M (R/W/V) and only assign below M
            rank(target_current) < rank("M") && rank(desired) < rank("M")
        }
        _ => false,
    }
}

fn is_valid_perm(p: &str) -> bool {
    matches!(p, "R" | "W" | "V" | "M" | "CO" /* exclude "O" here on purpose */)
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    headers: HeaderMap,
    Extension(secret): Extension<Secret>,
    Extension(clients): Extension<AllClients>,
    Extension(db): Extension<Db>,
    Extension(events): Extension<CanvasEvents>,
    Extension(moderated_map): Extension<ModeratedByCanvas>,
) -> impl IntoResponse {
    // ---- Auth from cookie JWT ----
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };
    let claims = match verify_jwt(&token, &secret) {
        Ok(c) => c,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    };

    // Stable, short client id (non-reversible) to generate shape ids on client
    let client_id = derive_client_id(&claims.email, &secret);
    let user_email = claims.email.clone();

    ws.on_upgrade(move |socket| {
        handle_socket(socket, client_id, user_email, clients, db, secret, events, moderated_map)
    })
}

async fn handle_socket(
    socket: WebSocket,
    client_id: String,
    user_email: String,
    clients: AllClients,
    db: Db,
    _secret: Secret,
    events: CanvasEvents,
    moderated_map: ModeratedByCanvas,
) {
    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();
    let (mut sender, mut receiver) = socket.split();

    // canvases this connection is subscribed to
    let mut subscribed: HashSet<String> = HashSet::new();

    // writer task (for sending from tx -> websocket)
    let write_task = task::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if sender.send(msg).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = receiver.next().await {
        let text = match msg {
            Message::Text(t) => t.to_string(),
            _ => continue,
        };

        let parsed: InMsg = match serde_json::from_str(&text) {
            Ok(v) => v,
            Err(e) => {
                eprintln!("[WS] JSON parse error: {e} -- payload: {text}");
                continue;
            }
        };

        match parsed {
            InMsg::RegisterForCanvas { canvas_id } => {
                // --- ensure this user exists and has at least R on this canvas ---
                let user_id = match user_id_by_email(&db, &user_email).await {
                    Some(uid) => uid,
                    None => {
                        let _ = tx.send(Message::Text(
                            r#"{"type":"error","message":"user not found"}"#.into(),
                        ));
                        continue;
                    }
                };

                // insert permission if missing; tell client to refresh JWT
                let inserted_perm = ensure_perm_row(&db, &user_id, &canvas_id, "R").await;
                if inserted_perm {
                    let _ = tx.send(Message::Text(r#"{"type":"needsJwtRefresh"}"#.into()));
                }

                // --- register this ws connection for that canvas ---
                {
                    let mut all = clients.lock().await;
                    all.entry(canvas_id.clone())
                        .or_insert_with(HashMap::new)
                        .insert(client_id.clone(), tx.clone());
                }
                subscribed.insert(canvas_id.clone());

                // --- load participants (from DB) ---
                let participants = match load_participants(&db, &canvas_id).await {
                    Ok(v) => v,
                    Err(_) => Vec::new(),
                };

                // --- load current event log for this canvas (from DB) ---
                let current_events = load_canvas_events(&db, &canvas_id)
                    .await
                    .unwrap_or_default();

                // get the client's permission from database
                let client_perm: String = db
                    .call({
                        let user_id = user_id.clone();
                        let canvas_id = canvas_id.clone();
                        move |conn| {
                            conn.query_row(
                                "SELECT perm FROM canvas_permissions WHERE user_id = ?1 AND canvas_id = ?2",
                                [&user_id, &canvas_id],
                                |row| row.get::<_, String>(0),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await
                    .unwrap_or_else(|_| "R".to_string());

                let moderated_state = {
                    let mm = moderated_map.lock().await;
                    *mm.get(&canvas_id).unwrap_or(&false)
                };

                // --- send "registered" packet back ---
                // Note: send empty eventsForCanvas to avoid double-replay on clients that also consume individual events below.
                let payload = json!({
                    "type": "registered",
                    "canvasId": canvas_id,
                    "moderated": moderated_state,
                    "clientId": client_id,
                    "selfUserId": user_id,
                    "clientPerm": client_perm,
                    "participants": participants
                });
                let _ = tx.send(Message::Text(payload.to_string().into()));

                // --- stream persisted events to THIS client (replay) ---
                for ev in current_events {
                    // Only forward types we support (defensive)
                    match ev.get("type").and_then(|v| v.as_str()) {
                        Some("addShape") | Some("deleteShape") => {
                            // ensure the event contains this canvasId (your stored events already do)
                            let _ = tx.send(Message::Text(ev.to_string().into()));
                        }
                        _ => { /* unknown types (shouldn't exist) */ }
                    }
                }

                // --- broadcast "participantJoined" to others ---
                let display_name: Option<String> = match db
                    .call({
                        let user_id = user_id.clone();
                        move |conn| {
                            conn.query_row(
                                "SELECT display_name FROM users WHERE user_id = ?1",
                                [&user_id],
                                |row| row.get::<_, Option<String>>(0),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await
                {
                    Ok(name) => name,
                    Err(_) => None,
                };
                let display_name = display_name.unwrap_or_else(|| user_id.clone());

                let perm: String = db
                    .call({
                        let user_id = user_id.clone();
                        let canvas_id = canvas_id.clone();
                        move |conn| {
                            conn.query_row(
                                "SELECT perm FROM canvas_permissions WHERE user_id = ?1 AND canvas_id = ?2",
                                [&user_id, &canvas_id],
                                |row| row.get::<_, String>(0),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await
                    .unwrap_or_else(|_| "R".to_string());

                let participant = json!({
                    "user_id": user_id,
                    "display_name": display_name,
                    "perm": perm
                });

                let msg = Message::Text(
                    json!({
                        "type": "participantJoined",
                        "canvasId": canvas_id,
                        "participant": participant
                    })
                    .to_string()
                    .into(),
                );

                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg).await;
            }

            InMsg::AddShape { canvas_id, shape } => {
                if !subscribed.contains(&canvas_id) {
                    continue;
                }

                // Persist event to database
                let event = json!({"type":"addShape","canvasId":canvas_id,"shape":shape});
                let _ = append_canvas_event(&db, &canvas_id, &event).await;

                {
                    let mut map = events.lock().await;
                    map.entry(canvas_id.clone())
                        .or_default()
                        .push(json!({"type":"addShape","canvasId":canvas_id,"shape":shape}));
                }
                let msg = Message::Text(
                    json!({ "type": "addShape", "canvasId": canvas_id, "shape": shape })
                        .to_string()
                        .into(),
                );
                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg).await;
            }

            InMsg::DeleteShape { canvas_id, shape_id } => {
                if !subscribed.contains(&canvas_id) {
                    continue;
                }

                // Persist event to database
                let event = json!({"type":"deleteShape","canvasId":canvas_id,"shapeId":shape_id});
                let _ = append_canvas_event(&db, &canvas_id, &event).await;

                {
                    let mut map = events.lock().await;
                    map.entry(canvas_id.clone()).or_default().push(json!({
                        "type":"deleteShape","canvasId":canvas_id,"shapeId":shape_id
                    }));
                }
                let msg = Message::Text(
                    json!({ "type": "deleteShape", "canvasId": canvas_id, "shapeId": shape_id })
                        .to_string()
                        .into(),
                );
                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg).await;
            }

            InMsg::UnregisterForCanvas { canvas_id } => {
                if !subscribed.contains(&canvas_id) {
                    continue;
                }

                // resolve user_id once
                let user_id = match user_id_by_email(&db, &user_email).await {
                    Some(uid) => uid,
                    None => {
                        let _ = tx.send(Message::Text(r#"{"type":"error","message":"user not found"}"#.into()));
                        continue;
                    }
                };

                // --- fetch display_name (clone for move) ---
                let uid_for_dn = user_id.clone();
                let display_name: Option<String> = match db
                    .call(move |conn| {
                        conn.query_row(
                            "SELECT display_name FROM users WHERE user_id = ?1",
                            [&uid_for_dn],
                            |row| row.get::<_, Option<String>>(0),
                        )
                        .map_err(Into::into)
                    })
                    .await
                {
                    Ok(name) => name,
                    Err(_) => None,
                };
                let display_name = display_name.unwrap_or_else(|| user_id.clone());

                // --- fetch correct permission (clone both for move) ---
                let uid_for_perm = user_id.clone();
                let cid_for_perm = canvas_id.clone();
                let perm: String = db
                    .call(move |conn| {
                        conn.query_row(
                            "SELECT perm FROM canvas_permissions WHERE user_id = ?1 AND canvas_id = ?2",
                            (&uid_for_perm, &cid_for_perm),
                            |row| row.get::<_, String>(0),
                        )
                        .map_err(Into::into)
                    })
                    .await
                    .unwrap_or_else(|_| "R".to_string());

                // --- remove this connection from the canvas ---
                {
                    let mut all = clients.lock().await;
                    if let Some(map) = all.get_mut(&canvas_id) {
                        map.remove(&client_id);           // use conn_id here if you implemented it
                        if map.is_empty() {
                            all.remove(&canvas_id);
                        }
                    }
                }
                subscribed.remove(&canvas_id);

                // --- broadcast participantLeft to others ---
                let participant = json!({
                    "user_id": user_id,                   // original, not moved
                    "display_name": display_name,
                    "perm": perm
                });

                let msg = Message::Text(
                    json!({
                        "type": "participantLeft",
                        "canvasId": canvas_id,            // original, not moved
                        "participant": participant
                    })
                    .to_string()
                    .into(),
                );

                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg).await;
            }

            InMsg::SetModerated { canvas_id, moderated } => {
                // Must be subscribed to this canvas
                if !subscribed.contains(&canvas_id) {
                    continue;
                }
                
                let user_id = match user_id_by_email(&db, &user_email).await {
                    Some(uid) => uid,
                    None => {
                        let _ = tx.send(Message::Text(r#"{"type":"error","message":"user not found"}"#.into()));
                        continue;
                    }
                };

                // get actor_perm from database
                let actor_perm: String = db
                    .call({
                        let uid = user_id.clone();
                        let cid = canvas_id.clone();
                        move |conn| {
                            conn.query_row(
                                "SELECT perm FROM canvas_permissions WHERE user_id = ?1 AND canvas_id = ?2",
                                (&uid, &cid),
                                |row| row.get::<_, String>(0),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await
                    .unwrap_or_else(|_| "R".to_string());

                // If the user is "M" or above, set moderated state allowed
                if actor_perm == "R" || actor_perm == "W" || actor_perm == "V" {
                    let _ = tx.send(Message::Text(r#"{"type":"error","message":"not allowed to set moderated state"}"#.into()));
                    continue;
                }

                // broadcast the moderated state to the clients
                let msg = Message::Text(
                    json!({
                        "type": "setModerated",
                        "canvasId": canvas_id,
                        "moderated": moderated
                    })
                    .to_string()
                    .into(),
                );
                {
                    let mut mm = moderated_map.lock().await;
                    mm.insert(canvas_id.clone(), moderated);
                }

                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg).await;
            }

            InMsg::UpdatePermission { canvas_id, participant } => {
                // Must be subscribed to this canvas
                if !subscribed.contains(&canvas_id) {
                    continue;
                }

                // Resolve actor (the one sending this WS)
                let actor_user_id = match user_id_by_email(&db, &user_email).await {
                    Some(uid) => uid,
                    None => {
                        let _ = tx.send(Message::Text(r#"{"type":"error","message":"user not found"}"#.into()));
                        continue;
                    }
                };

                // Parse payload (support both camelCase & snake_case inside `participant`)
                let target_user_id = participant.get("userId")
                    .or_else(|| participant.get("user_id"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

                let display_name = participant.get("displayName")
                    .or_else(|| participant.get("display_name"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

                let desired_perm = participant.get("newPerm")
                    .or_else(|| participant.get("perm"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

                if target_user_id.is_empty() || desired_perm.is_empty() {
                    let _ = tx.send(Message::Text(r#"{"type":"error","message":"invalid updatePermission payload"}"#.into()));
                    continue;
                }

                if !is_valid_perm(&desired_perm) {
                    let _ = tx.send(Message::Text(r#"{"type":"error","message":"invalid permission"}"#.into()));
                    continue;
                }

                // Fetch actor's current perm on this canvas
                let actor_perm: String = db
                    .call({
                        let uid = actor_user_id.clone();
                        let cid = canvas_id.clone();
                        move |conn| {
                            conn.query_row(
                                "SELECT perm FROM canvas_permissions WHERE user_id = ?1 AND canvas_id = ?2",
                                (&uid, &cid),
                                |row| row.get::<_, String>(0),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await
                    .unwrap_or_else(|_| "R".to_string());

                // Fetch target's current perm
                let target_perm_res: Result<String, tokio_rusqlite::Error> = db
                    .call({
                        let uid = target_user_id.clone();
                        let cid = canvas_id.clone();
                        move |conn| {
                            conn.query_row(
                                "SELECT perm FROM canvas_permissions WHERE user_id = ?1 AND canvas_id = ?2",
                                (&uid, &cid),
                                |row| row.get::<_, String>(0),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await;

                let target_perm = match target_perm_res {
                    Ok(p) => p,
                    Err(_) => {
                        // No row? Up to you: create + set or error. We'll error for clarity.
                        let _ = tx.send(Message::Text(r#"{"type":"error","message":"target not found on canvas"}"#.into()));
                        continue;
                    }
                };

                let same_user = actor_user_id == target_user_id;
                if !can_actor_set(&actor_perm, &target_perm, &desired_perm, same_user) {
                    let _ = tx.send(Message::Text(r#"{"type":"error","message":"not allowed to change this permission"}"#.into()));
                    continue;
                }

                // Apply update
                let rows_changed: Result<usize, tokio_rusqlite::Error> = db
                    .call({
                        let uid = target_user_id.clone();
                        let cid = canvas_id.clone();
                        let d  = desired_perm.clone();
                        move |conn| {
                            conn.execute(
                                "UPDATE canvas_permissions SET perm = ?1 WHERE user_id = ?2 AND canvas_id = ?3",
                                (&d, &uid, &cid),
                            )
                            .map_err(Into::into)
                        }
                    })
                    .await;

                match rows_changed {
                    Ok(0) => {
                        let _ = tx.send(Message::Text(r#"{"type":"error","message":"no change"}"#.into()));
                        continue;
                    }
                    Err(_) => {
                        let _ = tx.send(Message::Text(r#"{"type":"error","message":"db error"}"#.into()));
                        continue;
                    }
                    _ => {}
                }

                let participant_out = json!({
                    "user_id": target_user_id,
                    "display_name": display_name,
                    "perm": desired_perm
                });

                // Broadcast to others on the canvas (exclude sender connection)
                let msg_out = Message::Text(
                    json!({
                        "type": "permissionUpdated",
                        "canvasId": canvas_id,
                        "participant": participant_out
                    })
                    .to_string()
                    .into(),
                );

                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg_out).await;

                // Optional: tell clients to refresh JWT if it's THEM who changed
                // Instead of spamming everyone, let clients self-check against selfUserId.
                // If you prefer pushing a hint:
                // let _ = tx.send(Message::Text(r#"{"type":"permissionChangeApplied"}"#.into()));
            }
        }
    }

    // cleanup
    {
        let mut all = clients.lock().await;
        for cid in subscribed {
            if let Some(map) = all.get_mut(&cid) {
                map.remove(&client_id);
                if map.is_empty() {
                    all.remove(&cid);
                }
            }
        }
    }

    let _ = write_task.await;
}

// ----- helpers -----

async fn user_id_by_email(db: &Db, email: &str) -> Option<String> {
    let email = email.to_string();
    match db
        .call(move |conn| {
            let mut st = conn.prepare("SELECT user_id FROM users WHERE email = ?1")?;
            let mut rows = st.query([&email])?;
            if let Some(r) = rows.next()? {
                let uid: String = r.get(0)?;
                Ok(Some(uid))
            } else {
                Ok(None)
            }
        })
        .await
    {
        Ok(v) => v,
        Err(_) => None,
    }
}

/// Ensure a row exists in canvas_permissions for (user_id, canvas_id).
/// Returns true if a new row was inserted (i.e., permission newly granted).
async fn ensure_perm_row(db: &Db, user_id: &str, canvas_id: &str, perm: &str) -> bool {
    let uid = user_id.to_string();
    let cid = canvas_id.to_string();

    // check existence
    let exists = match db
        .call(move |conn| {
            let mut st = conn.prepare(
                "SELECT 1 FROM canvas_permissions WHERE user_id=?1 AND canvas_id=?2",
            )?;
            let mut rows = st.query((&uid, &cid))?;
            Ok(rows.next()?.is_some())
        })
        .await
    {
        Ok(b) => b,
        Err(_) => false,
    };

    if exists {
        return false; // already exists, no need to insert
    }

    // insert with given perm (usually "R")
    let uid2 = user_id.to_string();
    let cid2 = canvas_id.to_string();
    let perm2 = perm.to_string();
    let _ = db
        .call(move |conn| {
            conn.execute(
                "INSERT OR IGNORE INTO canvas_permissions (user_id, canvas_id, perm)
                 VALUES (?1, ?2, ?3)",
                (&uid2, &cid2, &perm2),
            )?;
            Ok::<_, tokio_rusqlite::Error>(())
        })
        .await;

    true
}

async fn load_participants(
    db: &Db,
    canvas_id: &str,
) -> Result<Vec<Participant>, tokio_rusqlite::Error> {
    let cid = canvas_id.to_string();
    db.call(move |conn| {
        let mut st = conn.prepare(
            "SELECT cp.user_id, u.display_name, cp.perm
             FROM canvas_permissions cp
             LEFT JOIN users u ON u.user_id = cp.user_id
             WHERE cp.canvas_id = ?1
             ORDER BY cp.perm DESC",
        )?;
        let mut rows = st.query([&cid])?;
        let mut out = Vec::new();
        while let Some(r) = rows.next()? {
            out.push(Participant {
                user_id: r.get::<_, String>(0)?,
                display_name: r.get::<_, Option<String>>(1).ok().flatten(),
                perm: r.get::<_, String>(2)?,
            });
        }
        Ok(out)
    })
    .await
}

pub async fn broadcast_to_canvas_except(
    all_clients: &AllClients,
    canvas_id: &str,
    except_client_id: &str,
    msg: Message,
) {
    let ids = {
        let all = all_clients.lock().await;
        all.get(canvas_id)
            .map(|m| m.keys().cloned().collect::<Vec<_>>())
    };
    if let Some(ids) = ids {
        let all = all_clients.lock().await;
        if let Some(map) = all.get(canvas_id) {
            for cid in ids {
                if cid == except_client_id {
                    continue;
                }
                if let Some(tx) = map.get(&cid) {
                    let _ = tx.send(msg.clone());
                }
            }
        }
    }
}

async fn append_canvas_event(
    db: &Db,
    canvas_id: &str,
    event: &serde_json::Value,
) -> Result<(), tokio_rusqlite::Error> {
    let cid = canvas_id.to_string();
    let payload = event.to_string(); // store as TEXT
    db.call(move |conn| {
        conn.execute(
            "INSERT INTO canvas_events (canvas_id, event_json) VALUES (?1, ?2)",
            (&cid, &payload),
        )?;
        Ok(())
    }).await
}

async fn load_canvas_events(
    db: &Db,
    canvas_id: &str,
) -> Result<Vec<serde_json::Value>, tokio_rusqlite::Error> {
    let cid = canvas_id.to_string();
    db.call(move |conn| {
        let mut st = conn.prepare(
            "SELECT event_json
               FROM canvas_events
              WHERE canvas_id = ?1
              ORDER BY id ASC",
        )?;
        let mut rows = st.query([&cid])?;
        let mut out = Vec::new();
        while let Some(r) = rows.next()? {
            let s: String = r.get(0)?;
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&s) {
                out.push(v);
            }
        }
        Ok(out)
    }).await
}