use axum::{
    extract::{Extension, Json},
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
};
use serde_json::json;
use uuid::Uuid;

use crate::jwt::{get_jwt_from_cookies, verify_jwt, jwt_gen};
use crate::state::{Secret, Db};

#[axum::debug_handler]
pub async fn get_canvases_handler(
    headers: HeaderMap,
    Extension(secret): Extension<Secret>,
) -> impl IntoResponse {
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };

    match verify_jwt(&token, &secret) {
        Ok(claims) => (StatusCode::OK, Json(claims.canvases)).into_response(),
        Err(_) => (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    }
}

#[axum::debug_handler]
pub async fn create_canvas_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
    Json(_payload): Json<serde_json::Value>,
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
            Ok(conn.query_row(
                "SELECT user_id FROM users WHERE email = ?1",
                [&email_lookup],
                |row| row.get::<_, String>(0),
            ))
        })
        .await.expect("mail not found.");

    let user_id = match user_id_res {
        Ok(uid) => uid,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "User lookup failed").into_response(),
    };

    // 3) Create new canvas permission db entry (owner)
    let new_canvas_id = Uuid::new_v4().to_string();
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

    // 4) Rebuild JWT from DB & set cookie
    let new_token = match jwt_gen(&claims.email, &secret, &db).await {
        Ok(t) => t,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Token refresh failed").into_response(),
    };

    let cookie_header = format!("jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict", new_token);

    // 5) Respond with the new canvas id and set cookie
    (
        StatusCode::CREATED,
        [(header::SET_COOKIE, cookie_header)],
        Json(json!({ "id": new_canvas_id, "owner": claims.email })),
    )
        .into_response()
}
