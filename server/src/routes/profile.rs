use axum::{
    extract::{Extension, Form},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Redirect},
    Json,
};
use jsonwebtoken::{DecodingKey, Validation, decode};

use crate::jwt::{get_jwt_from_cookies};
use crate::models::{Claims, ProfileUpdate, UserProfile};
use crate::state::{Db, Secret};

#[axum::debug_handler]
pub async fn get_profile_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
) -> impl IntoResponse {
    // 1) JWT from cookies
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return StatusCode::UNAUTHORIZED.into_response(),
    };
    //println!("JWT found: {}", token);

    // 2) Verify & extract claims
    let claims = match decode::<Claims>(&token, &DecodingKey::from_secret(&secret), &Validation::default()) {
        Ok(data) => data.claims,
        Err(_) => return StatusCode::UNAUTHORIZED.into_response(),
    };
    //println!("Claims found: {:?}", claims);

    // 3) DB query: returns Result<Result<UserProfile, rusqlite::Error>, tokio_rusqlite::Error>
    let user_res = db
        .call(move |conn| {
            Ok(conn.query_row(
                "SELECT user_id, email, display_name FROM users WHERE email = ?1",
                [&claims.email],
                |row| {
                    Ok(UserProfile {
                        user_id: row.get(0)?,
                        email: row.get(1)?,
                        display_name: row.get(2).ok(),
                    })
                },
            ))
        })
        .await;
    //println!("User query result: {:?}", user_res);

    match user_res {
        Ok(Ok(profile)) => (StatusCode::OK, Json(profile)).into_response(),
        Ok(Err(e)) => {
            // rusqlite error (no rows, etc.)
            let msg = e.to_string().to_lowercase();
            if msg.contains("no row") {
                (StatusCode::NOT_FOUND, "User not found").into_response()
            } else {
                StatusCode::INTERNAL_SERVER_ERROR.into_response()
            }
        }
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(), // tokio_rusqlite error
    }
}

#[axum::debug_handler]
pub async fn update_profile_handler(
    headers: HeaderMap,
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
    Form(payload): Form<ProfileUpdate>,
) -> impl IntoResponse {
    // 1) JWT from cookies
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return StatusCode::UNAUTHORIZED.into_response(),
    };

    // 2) Verify & extract claims
    let claims = match decode::<Claims>(&token, &DecodingKey::from_secret(&secret), &Validation::default()) {
        Ok(data) => data.claims,
        Err(_) => return StatusCode::UNAUTHORIZED.into_response(),
    };

    // 3) Validate input
    if payload.display_name.trim().len() < 2 {
        return (StatusCode::BAD_REQUEST, "Display name too short").into_response();
    }

    // 4) Load current user (double-Result)
    let email_for_query = claims.email.clone();
    let current_user_res = db
        .call(move |conn| {
            Ok(conn.query_row(
                "SELECT user_id, email, display_name FROM users WHERE email = ?1",
                [&email_for_query],
                |row| {
                    Ok(UserProfile {
                        user_id: row.get(0)?,
                        email: row.get(1)?,
                        display_name: row.get(2).ok(),
                    })
                },
            ))
        })
        .await;

    let current_user = match current_user_res {
        Ok(Ok(u)) => u,
        Ok(Err(e)) => {
            let msg = e.to_string().to_lowercase();
            if msg.contains("no row") {
                return (StatusCode::NOT_FOUND, "User not found").into_response();
            }
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        }
        Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    };

    // 5) If email changed, ensure unique
    if payload.email != current_user.email {
        let new_email = payload.email.clone();
        let count_outer: Result<i64, _> = db
            .call(move |conn| {
                Ok(conn.query_row(
                    "SELECT COUNT(*) FROM users WHERE email = ?1",
                    [&new_email],
                    |row| row.get::<_, i64>(0),
                ))
            })
            .await.expect("DB thread failed");

        let count = match count_outer {
            Ok(c) => c,
            Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
        };

        if count > 0 {
            return (StatusCode::CONFLICT, "Email already in use").into_response();
        }
    }

    // 6) Update user
    let email_new = payload.email.trim().to_string();
    let display_name_new = payload.display_name.trim().to_string();
    let user_id = current_user.user_id.clone();

    let update_outer = db
        .call(move |conn| {
            Ok(conn.execute(
                "UPDATE users SET email = ?1, display_name = ?2 WHERE user_id = ?3",
                (&email_new, &display_name_new, &user_id),
            ))
        })
        .await;

    match update_outer {
        Ok(_) => { /* ok */ }
        Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }

    // 7) If email changed, issue a new JWT & redirect
    if payload.email != current_user.email {
        if let Ok(new_token) = crate::jwt::jwt_gen(&payload.email, &secret, &db).await {
            return (
                StatusCode::FOUND,
                [
                    (header::SET_COOKIE, format!("jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict", new_token)),
                    (header::LOCATION, "/profile".to_string()),
                ],
                "",
            )
                .into_response();
        } else {
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        }
    }

    // 8) Otherwise just redirect back to /profile
    Redirect::to("/profile").into_response()
}
