use axum::{
    extract::{WebSocketUpgrade, ws::{Message, WebSocket}, Extension},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
};
use futures_util::{SinkExt, StreamExt};
use std::collections::{HashMap, HashSet};
use tokio::{sync::mpsc, task};

use crate::jwt::{derive_client_id, get_jwt_from_cookies, verify_jwt};
use crate::state::{AllClients, Secret};

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    headers: HeaderMap,
    Extension(secret): Extension<Secret>,
    Extension(clients): Extension<AllClients>,
) -> impl IntoResponse {
    // Auth via cookie JWT
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };
    let claims = match verify_jwt(&token, &secret) {
        Ok(c) => c,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    };

    let client_id = derive_client_id(&claims.email, &secret);
    ws.on_upgrade(move |socket| handle_socket(socket, client_id, clients))
}

async fn handle_socket(socket: WebSocket, client_id: String, clients: AllClients) {
    // Outbound channel to this client
    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();
    let (mut sender, mut receiver) = socket.split();

    // Track the set of canvases this client is registered for
    let mut subscribed: HashSet<String> = HashSet::new();

    // Task to forward messages we send (via tx) to the websocket
    let write_task = task::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if sender.send(msg).await.is_err() {
                break;
            }
        }
    });

    // Inbound loop
    while let Some(Ok(msg)) = receiver.next().await {
        match msg {
            Message::Text(txt) => {
                // Parse as JSON. If it fails, ignore or send error back.
                let v: serde_json::Value = match serde_json::from_str(&txt) {
                    Ok(v) => v,
                    Err(_) => {
                        // Optional: inform client
                        // let _ = tx.send(Message::Text(r#"{"type":"error","msg":"invalid JSON"}"#.into()));
                        continue;
                    }
                };

                let msg_type = v.get("type").and_then(|s| s.as_str()).unwrap_or_default();
                let canvas_id = v.get("canvasId").and_then(|s| s.as_str());

                match msg_type {
                    "registerForCanvas" => {
                        if let Some(cid) = canvas_id {
                            // Add mapping: canvas_id -> (client_id -> tx)
                            let mut all = clients.lock().await;
                            let entry = all.entry(cid.to_string())
                                .or_insert_with(HashMap::new);
                            entry.insert(client_id.clone(), tx.clone());
                            subscribed.insert(cid.to_string());

                            // ACK for client? needs debugging
                            //let _ = tx.send(Message::Text(format!(r#"{{"type":"registered","canvasId":"{}"}}"#, cid)));
                            println!("Client registered for canvas: {}", cid);
                            //println!("updated clients: {:?}", all);
                        }
                    }
                    "unregisterForCanvas" => {
                        if let Some(cid) = canvas_id {
                            let mut all = clients.lock().await;
                            if let Some(map) = all.get_mut(cid) {
                                map.remove(&client_id);
                                if map.is_empty() {
                                    all.remove(cid);
                                }
                            }
                            subscribed.remove(cid);
                            // optional ack
                            // let _ = tx.send(Message::Text(format!(r#"{{"type":"unregistered","canvasId":"{}"}}"#, cid)));
                            println!("Client unregistered from canvas: {}", cid);
                            //println!("updated clients: {:?}", all);
                        }
                    }
                    // Any other app event: must include canvasId to route
                    _ => {
                        if let Some(cid) = canvas_id {
                            // Only forward if this client is actually subscribed
                            if subscribed.contains(cid) {
                                broadcast_to_canvas_except(&clients, cid, &client_id, Message::Text(txt)).await;
                            } else {
                                // optional: tell client they are not subscribed to that canvas
                                // let _ = tx.send(Message::Text(format!(r#"{{"type":"error","msg":"not subscribed","canvasId":"{}"}}"#, cid)));
                            }
                        } else {
                            // optional: error—no canvasId provided
                            // let _ = tx.send(Message::Text(r#"{"type":"error","msg":"missing canvasId"}"#.into()));
                        }
                    }
                }
            }
            Message::Binary(bin) => {
                // To route binary we need a canvasId. If your client sends it separately,
                // define a small header or switch to JSON-wrapped binary. For now, ignore.
                let _ = bin;
            }
            Message::Ping(_) | Message::Pong(_) => { /* ignore */ }
            Message::Close(_) => break,
        }
    }

    // Cleanup on disconnect: remove client from all subscribed canvases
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

async fn broadcast_to_canvas_except(
    all_clients: &AllClients,
    canvas_id: &str,
    except_client_id: &str,
    msg: Message,
) {
    // Snapshot current recipient ids to avoid holding the lock during sends
    let recipient_ids = {
        let all = all_clients.lock().await;
        all.get(canvas_id)
            .map(|m| m.keys().cloned().collect::<Vec<_>>())
    };

    if let Some(ids) = recipient_ids {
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
