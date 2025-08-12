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
use crate::state::{AllClients, CanvasEvents, Db, Secret};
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
        shape_id: String,
    },

    #[serde(rename = "unregisterForCanvas")]
    UnregisterForCanvas {
        #[serde(rename = "canvasId")]
        canvas_id: String,
    },
}

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    headers: HeaderMap,
    Extension(secret): Extension<Secret>,
    Extension(clients): Extension<AllClients>,
    Extension(db): Extension<Db>,
    Extension(events): Extension<CanvasEvents>,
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
        handle_socket(socket, client_id, user_email, clients, db, secret, events)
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
                println!("Registering for canvas");
                // --- ensure this user exists and has at least R on this canvas ---
                let user_id = match user_id_by_email(&db, &user_email).await {
                    Some(uid) => uid,
                    None => {
                        // No user record
                        let _ = tx.send(Message::Text(
                            r#"{"type":"error","message":"user not found"}"#.into(),
                        ));
                        continue;
                    }
                };

                // insert permission if missing; tell client to refresh JWT
                let inserted_perm = ensure_perm_row(&db, &user_id, &canvas_id, "R").await;
                if inserted_perm {
                    // server cannot set HttpOnly cookie over WS;
                    // tell client to call an HTTP endpoint that will refresh JWT cookie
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

                // --- load current event log for this canvas ---
                let current_events = {
                    let map = events.lock().await;
                    map.get(&canvas_id).cloned().unwrap_or_default()
                };

                // --- send one "registered" packet back ---
                let payload = json!({
                    "type": "registered",
                    "canvasId": canvas_id,
                    "clientId": client_id,
                    "participants": participants,
                    // align key with client expectation:
                    "events": current_events
                });
                let _ = tx.send(Message::Text(payload.to_string().into()));

                // --- broadcast "participantJoined" to others ---
                // Resolve display_name to a String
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

                // get correct permission of the user for the canvas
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

                println!("Broadcasting participantLeft message");
                broadcast_to_canvas_except(&clients, &canvas_id, &client_id, msg).await;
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
