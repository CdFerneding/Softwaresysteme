use axum::{
    extract::{Extension, Form},
    http::{header, StatusCode},
    response::{IntoResponse, Redirect},
};
use bcrypt::{hash, verify};
use rand::{rng, Rng, distr::Alphanumeric};

use crate::jwt::jwt_gen;
use crate::models::{LoginForm, RegisterForm};
use crate::state::{Db, Secret};

#[axum::debug_handler]
pub async fn register_handler(
    Extension(db): Extension<Db>,
    Form(form): Form<RegisterForm>
) -> impl IntoResponse {
    if form.email.is_empty() || form.password.is_empty() {
        return Redirect::to("/register?error=email+and+password+required").into_response();
    }

    let hash = match hash(&form.password, 10) {
        Ok(h) => h,
        Err(_) => return Redirect::to("/register?error=Hashing+failed").into_response(),
    };

    // 8 char alphanumeric id
    let user_id: String = rng()
        .sample_iter(Alphanumeric)
        .take(8)
        .map(char::from)
        .collect();

    // No rusqlite types — let inference work; treat any error as 409 if UNIQUE fails or generic 500 otherwise.
    let insert_res = db.call(move |conn| {
        Ok(conn.execute(
            "INSERT INTO users (user_id, email, password) VALUES (?1, ?2, ?3)",
            (&user_id, &form.email, &hash),
        ))
    }).await;

    match insert_res {
        Ok(_) => Redirect::to("/login").into_response(),
        Err(e) => {
            // Best-effort: UNIQUE violation often maps to "constraint failed" in Display
            let msg = e.to_string().to_lowercase();
            if msg.contains("unique") || msg.contains("constraint") {
                Redirect::to("/register?error=User+already+exists").into_response()
            } else {
                eprintln!("DB error during registration: {:?}", e);
                Redirect::to("/register?error=Database+error").into_response()
            }
        }
    }
}

#[axum::debug_handler]
pub async fn login_handler(
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
    Form(form): Form<LoginForm>,
) -> impl IntoResponse {
    let email_for_query = form.email.clone();

    let result: Result<Option<String>, _> = db
        .call(move |conn| {
            let mut stmt = conn.prepare("SELECT password FROM users WHERE email = ?1")?;
            let mut rows = stmt.query([&email_for_query])?;
            if let Some(row) = rows.next()? {
                let hash: String = row.get(0)?;
                Ok(Some(hash))
            } else {
                Ok(None)
            }
        })
        .await;

    let password_hash = match result {
        Ok(Some(hash)) => hash,
        Ok(None) => return (StatusCode::UNAUTHORIZED, "Invalid credentials").into_response(),
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "DB error").into_response(),
    };

    if !verify(&form.password, &password_hash).unwrap_or(false) {
        return (StatusCode::UNAUTHORIZED, "Invalid credentials").into_response();
    }

    let token = match jwt_gen(&form.email, &secret, &db).await {
        Ok(t) => t,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Token error").into_response(),
    };

    let cookie = format!("jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict", token);
    (
        StatusCode::FOUND,
        [(header::SET_COOKIE, cookie), (header::LOCATION, "/".to_string())],
        "",
    )
        .into_response()
}

#[axum::debug_handler]
pub async fn logout_handler() -> impl IntoResponse {
    let cookie = "jwt=; HttpOnly; Path=/; Max-Age=0; SameSite=Strict";
    (StatusCode::FOUND, [(header::SET_COOKIE, cookie), (header::LOCATION, "/login")], "")
        .into_response()
}
