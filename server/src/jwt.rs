use axum::{http::{header, HeaderMap, StatusCode},
    Extension,
    response::IntoResponse,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::{Duration, Utc};
use hmac::{Hmac, Mac};
use jsonwebtoken::{encode, decode, Header as JwtHeader, Validation, EncodingKey, DecodingKey};
use sha2::Sha256;
use tokio_rusqlite::Connection;

use crate::models::{CanvasPermission, Claims};
use crate::state::{Secret, Db};
use crate::Arc;

pub fn get_jwt_from_cookies(headers: &HeaderMap) -> Option<String> {
    headers.get(header::COOKIE)?.to_str().ok()?.split(';')
        .map(str::trim)
        .find_map(|c| c.strip_prefix("jwt=").map(|s| s.to_string()))
}

pub fn derive_client_id(email: &str, secret: &[u8]) -> String {
    type HmacSha256 = Hmac<Sha256>;
    let mut mac = HmacSha256::new_from_slice(secret).expect("HMAC key");
    mac.update(email.as_bytes());
    let result = mac.finalize().into_bytes();
    URL_SAFE_NO_PAD.encode(&result).chars().take(10).collect()
}

pub async fn jwt_gen(
    email: &str,
    secret: &[u8],
    db: &Connection,
) -> jsonwebtoken::errors::Result<String> {
    let email_owned = email.to_owned();

    let user_id: String = db
    .call(move |conn| {
        Ok(conn.query_row(
            "SELECT user_id FROM users WHERE email = ?1",
            [&email_owned],
            |row| row.get::<_, String>(0),
        ))
    })
    .await
    .expect("DB thread failed")      // outer: tokio_rusqlite::Error
    .expect("user not found");       // inner: rusqlite::Error

    // 2) permissions
    let canvas_permissions: Vec<CanvasPermission> = db.call(move |conn| {
        let mut stmt = conn.prepare(
            "SELECT canvas_id, perm FROM canvas_permissions WHERE user_id = ?1",
        )?;

        let rows = stmt.query_map([&user_id], |row| {
            Ok(CanvasPermission {
                id: row.get::<_, String>(0)?,
                perm: row.get::<_, String>(1)?,
            })
        })?;

        // collect without naming rusqlite::Error
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }).await.expect("permissions query failed");

    // 3) claims
    let exp = Utc::now().checked_add_signed(Duration::hours(1)).unwrap().timestamp() as usize;
    let claims = Claims { email: email.to_owned(), canvases: canvas_permissions, exp };

    encode(&JwtHeader::default(), &claims, &EncodingKey::from_secret(secret))
}

pub fn verify_jwt(token: &str, secret: &[u8]) -> jsonwebtoken::errors::Result<Claims> {
    let data = decode::<Claims>(token, &DecodingKey::from_secret(secret), &Validation::default())?;
    Ok(data.claims)
}

#[axum::debug_handler]
pub async fn check_jwt_handler(
    headers: HeaderMap,
    Extension(secret): Extension<Secret>,
) -> impl IntoResponse {
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };

    match verify_jwt(&token, &secret) {
        Ok(_) => (StatusCode::OK, "JWT valid").into_response(),
        Err(_) => (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    }
}

#[axum::debug_handler]
pub async fn jwt_log_handler(
    headers: HeaderMap,
    Extension(secret): Extension<Arc<Vec<u8>>>,
) -> impl IntoResponse {
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };

    // decode und validiere im verify_jwt
    match verify_jwt(&token, &secret) {
        Ok(claims) => {
            println!(
                "JWT Payload on {}: {:?}",
                chrono::Local::now(),
                claims
            );
            (StatusCode::OK, "JWT valid").into_response()
        }
        Err(_) => (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    }
}

#[axum::debug_handler]
pub async fn jwt_refresh_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
) -> impl IntoResponse {
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return (StatusCode::UNAUTHORIZED, "No JWT").into_response(),
    };

    match verify_jwt(&token, &secret) {
        Ok(claims) => {
            // Generate a new JWT with the same email and permissions
            // jwt_gen will provide an updated JWT, as the database was already updated
            match jwt_gen(&claims.email, &secret, &db).await {
                Ok(new_token) => {
                    let cookie = format!("jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict", new_token);
                    (StatusCode::OK, [(header::SET_COOKIE, cookie)], "JWT refreshed").into_response()
                }
                Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Token generation error").into_response(),
            }
        }
        Err(_) => (StatusCode::UNAUTHORIZED, "Invalid JWT").into_response(),
    }
}