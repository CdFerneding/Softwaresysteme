use axum::{
    extract::{Extension, Json, Path, ws::Message},
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
};
use serde_json::json;
use uuid::Uuid;

use crate::jwt::{get_jwt_from_cookies, verify_jwt, jwt_gen};
use crate::state::{Db, Secret, AllClients, CanvasEvents};
use crate::models::{CanvasPermission};
//use crate::ws::broadcast_to_canvas_except;

#[axum::debug_handler]
pub async fn get_canvases_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
) -> impl IntoResponse {
    // 1) Read JWT from cookies
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };

    // 2) Verify token and get email
    let claims = match verify_jwt(&token, &secret) {
        Ok(c) => c,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    };
    let email = claims.email.clone();

    // 3) Resolve user_id by email
    let user_id_res: Result<String, _> = db
        .call(move |conn| {
            conn.query_row(
                "SELECT user_id FROM users WHERE email = ?1",
                [&email],
                |row| row.get::<_, String>(0),
            )
            .map_err(Into::into)
        })
        .await;

    let user_id = match user_id_res {
        Ok(uid) => uid,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Unknown user").into_response(),
    };

    // 4) Load canvases for this user from DB
    let canvases_res: Result<Vec<CanvasPermission>, _> = db
        .call(move |conn| {
            let mut stmt = conn.prepare(
                "SELECT canvas_id, perm FROM canvas_permissions WHERE user_id = ?1",
            )?;
            let rows = stmt.query_map([&user_id], |row| {
                Ok(CanvasPermission {
                    id: row.get::<_, String>(0)?,
                    perm: row.get::<_, String>(1)?,
                })
            })?;

            let v = rows.collect::<Result<Vec<_>, _>>()?;
            Ok(v)
        })
        .await;

    match canvases_res {
        Ok(list) => (StatusCode::OK, Json(list)).into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to fetch canvases",
        )
            .into_response(),
    }
}

#[axum::debug_handler]
pub async fn create_canvas_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
) -> impl IntoResponse {
    // 1) Auth
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };
    let claims = match verify_jwt(&token, &secret) {
        Ok(c) => c,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    };

    // 2) Resolve user_id from email
    let email_lookup = claims.email.clone();
    let user_id_res: Result<String, _> = db
        .call(move |conn| {
            conn.query_row(
                "SELECT user_id FROM users WHERE email = ?1",
                [&email_lookup],
                |row| row.get::<_, String>(0),
            )
            .map_err(Into::into)
        })
        .await;

    let user_id = match user_id_res {
        Ok(uid) => uid,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "User lookup failed").into_response(),
    };

    // 3) Generate a unique canvas_id (UUID collisions are extremely unlikely)
    let new_canvas_id = loop {
        let candidate = Uuid::new_v4().to_string();
        let exists_res: Result<bool, _> = db
            .call({
                let candidate = candidate.clone();
                move |conn| {
                    let mut stmt = conn.prepare(
                        "SELECT 1 FROM canvas_permissions WHERE canvas_id = ?1 LIMIT 1",
                    )?;
                    let mut rows = stmt.query([&candidate])?;
                    Ok(rows.next()?.is_some())
                }
            })
            .await;

        if matches!(exists_res, Ok(false)) {
            break candidate;
        }
    };

    // 4) Insert owner permission
    let uid_for_insert = user_id.clone();
    let cid_for_insert = new_canvas_id.clone();
    let insert_res = db
        .call(move |conn| {
            Ok(conn.execute(
                "INSERT INTO canvas_permissions (user_id, canvas_id, perm) VALUES (?1, ?2, 'O')",
                (&uid_for_insert, &cid_for_insert),
            ))
        })
        .await;

    if insert_res.is_err() {
        return (StatusCode::INTERNAL_SERVER_ERROR, "Failed to create canvas").into_response();
    }

    // 5) Rebuild JWT & set cookie
    let new_token = match jwt_gen(&claims.email, &secret, &db).await {
        Ok(t) => t,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Token refresh failed").into_response(),
    };
    let cookie_header = format!("jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict", new_token);

    (
        StatusCode::CREATED,
        [(header::SET_COOKIE, cookie_header)],
        Json(json!({ "id": new_canvas_id, "owner": claims.email })),
    )
        .into_response()
}

#[axum::debug_handler]
pub async fn delete_canvas_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
    Extension(clients): Extension<AllClients>,
    Extension(events): Extension<CanvasEvents>,
    Path(canvas_id): Path<String>,
) -> impl IntoResponse {
    // 1) Auth
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };
    let claims = match verify_jwt(&token, &secret) {
        Ok(c) => c,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    };

    // Resolve user_id from email (tokio_rusqlite: map error!)
    let user_id_res: Result<String, tokio_rusqlite::Error> = db
        .call({
            let email = claims.email.clone();
            move |conn| {
                conn.query_row(
                    "SELECT user_id FROM users WHERE email = ?1",
                    [&email],
                    |row| row.get::<_, String>(0),
                )
                .map_err(Into::into)
            }
        })
        .await;

    let user_id = match user_id_res {
        Ok(uid) => uid,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Unknown user").into_response(),
    };

    // 2) Ownership check
    let is_owner: Result<bool, tokio_rusqlite::Error> = db
        .call({
            let cid = canvas_id.clone();
            let uid = user_id.clone();
            move |conn| {
                // EXISTS returns 0/1; coerce to bool
                let mut st = conn.prepare(
                    "SELECT EXISTS(
                    SELECT 1 FROM canvas_permissions
                    WHERE canvas_id = ?1 AND user_id = ?2 AND perm = 'O'
                    )",
                )?;
                let exists: i64 = st.query_row((&cid, &uid), |row| row.get(0))?;
                Ok(exists != 0)
            }
        })
        .await;

    match is_owner {
        Ok(true) => { /* proceed */ }
        Ok(false) => return (StatusCode::FORBIDDEN, "Not authorized").into_response(),
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Failed to check permissions").into_response(),
    }

    // 3) Delete in a transaction (bind params; no execute_batch placeholders)
    let cid_for_delete = canvas_id.clone();
    let tx_res: Result<(), tokio_rusqlite::Error> = db
        .call(move |conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "DELETE FROM canvas_permissions WHERE canvas_id = ?1",
                [&cid_for_delete],
            )?;
            tx.commit()?;
            Ok(())
        })
        .await;

    if let Err(e) = tx_res {
        eprintln!("[delete_canvas] DB error: {e:?}");
        return (StatusCode::INTERNAL_SERVER_ERROR, "Failed to delete canvas").into_response();
    }

    // 4) Cleanup in-memory state & broadcast
    {
        let mut ev = events.lock().await;
        ev.remove(&canvas_id);
    }

    let targets = {
        let mut all = clients.lock().await;
        all.remove(&canvas_id)
            .map(|m| m.into_values().collect::<Vec<_>>())
            .unwrap_or_default()
    };

    let msg = Message::Text(
        json!({
            "type": "canvasDeleted",
            "canvasId": canvas_id,
            "by": user_id,
        })
        .to_string()
        .into(),
    );
    for tx in targets {
        let _ = tx.send(msg.clone());
        // Optionally: let _ = tx.send(Message::Close(None));
    }

    // 5) Refresh JWT (if token encodes perms/canvases)
    let new_token = match jwt_gen(&claims.email, &secret, &db).await {
        Ok(t) => t,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Token refresh failed").into_response(),
    };
    let cookie_header = format!(
        "jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict",
        new_token
    );

    (
        StatusCode::OK,
        [(header::SET_COOKIE, cookie_header)],
        Json(json!({ "id": canvas_id, "owner": claims.email })),
    )
        .into_response()
}

pub async fn unsubscribe_canvas_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
    Path(canvas_id): Path<String>,
) -> impl IntoResponse {
    // 1) Auth
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };
    let claims = match verify_jwt(&token, &secret) {
        Ok(c) => c,
        Err(_) => return (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    };

    // 2) Resolve user_id from email
    let user_id_res: Result<String, _> = db
        .call({
            let email = claims.email.clone();
            move |conn| {
                conn.query_row(
                    "SELECT user_id FROM users WHERE email = ?1",
                    [&email],
                    |row| row.get::<_, String>(0),
                )
                .map_err(Into::into)
            }
        })
        .await;

    let user_id = match user_id_res {
        Ok(uid) => uid,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "User lookup failed").into_response(),
    };

    // 3) Permission check unneccessary, as the function is only triggered by users less than "O" already

    let affected: Result<usize, tokio_rusqlite::Error> = db
        .call({
            let cid = canvas_id.clone();
            let uid = user_id.clone();
            move |conn| {
                conn.execute(
                    "DELETE FROM canvas_permissions WHERE canvas_id = ?1 AND user_id = ?2",
                    (&cid, &uid),
                )
                .map_err(Into::into)
            }
        })
        .await;

    match affected {
        Ok(n) if n > 0 => (StatusCode::NO_CONTENT).into_response(), // 204
        Ok(_) => (StatusCode::NOT_FOUND, "Not subscribed").into_response(),
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Failed to unsubscribe").into_response(),
    }

    // canvas participants do not need to be informed, as no changes to the canvas itself were made (not even participant left)
}

// check whether a canvas exists so the client does not register for a canvas without an owner
pub async fn exists_canvas_handler(
    Extension(db): Extension<Db>,
    Path(canvas_id): Path<String>,
) -> impl IntoResponse {
    // 3) Check if canvas exists
    let canvas_exists: Result<bool, _> = db
        .call({
            let cid = canvas_id.clone();
            move |conn| {
                conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM canvas_permissions WHERE canvas_id = ?1)",
                    [&cid],
                    |row| row.get::<_, bool>(0),
                )
                .map_err(Into::into)
            }
        })
        .await;

    match canvas_exists {
        Ok(exists) if exists => (StatusCode::OK, "Canvas exists").into_response(),
        Ok(_) => (StatusCode::NOT_FOUND, "Canvas not found").into_response(),
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Failed to check canvas existence").into_response(),
    }
}