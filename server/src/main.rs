use axum::{
    extract::{Form, WebSocketUpgrade, ws::{Message, WebSocket}, Extension},
    http::{header, HeaderMap, StatusCode},
    response::{Html, IntoResponse, Redirect},
    routing::{any, get, post},
    Router,
    Json,
};
use bcrypt::{hash, verify};
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{net::SocketAddr, path::PathBuf, sync::Arc};
use tokio::sync::Mutex;
use tokio_stream::StreamExt;
use tower_http::services::ServeDir;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize)]
struct CanvasPermission {
    id: String,
    perm: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct Claims {
    email: String,
    canvases: Vec<CanvasPermission>,
    exp: usize,
}

#[derive(Debug, Deserialize)]
struct RegisterForm {
    email: String,
    password: String,
}

#[derive(Debug, Deserialize)]
struct LoginForm {
    email: String,
    password: String,
}

#[derive(Debug, Serialize)]
struct UserProfile {
    user_id: String,
    email: String,
    display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ProfileUpdate {
    email: String,
    display_name: String,
}


type Db = Arc<Mutex<Connection>>;
type Secret = Arc<Vec<u8>>;

#[tokio::main]
async fn main() {
    // DB Init
    let conn = Connection::open("users.db").expect("DB open");
    //conn.execute("DROP TABLE IF EXISTS users", []).expect("DB drop table");
    conn.execute(
        "CREATE TABLE IF NOT EXISTS users (
            user_id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            display_name TEXT
        )",
        [],
    )
    .expect("DB create table");

    let db = Arc::new(Mutex::new(conn));
    let secret = Arc::new(b"Xe0t80Dk8Lcqm>VINuC/zt+^UCah_H".to_vec());

    let static_service = ServeDir::new("dest/static");

    let app = Router::new()
        .route("/", get(index))
        .route("/ws", get(ws_handler))
        // adding index explicitly for /login and /register, otherwise 405 will come, as fallback does not trigger because the routes exist, but not for GET
        .route("/register", get(index).post(register_handler))
        .route("/login", post(login_handler).get(index))
        .route("/logout", get(index).post(logout_handler))     
        .route("/profile", get(index).post(update_profile_handler))
        .route("/api/profile", get(get_profile_handler))
        .route("/api/check", get(check_jwt_handler))
        .route("/api/jwt-log", get(jwt_log_handler))
        .nest_service("/static", static_service)
        .fallback(any(index))
        .layer(Extension(db))
        .layer(Extension(secret));

    let addr = SocketAddr::from(([127, 0, 0, 1], 4200));
    println!("Listening on {}", addr);

    axum::serve(
        tokio::net::TcpListener::bind(addr).await.unwrap(),
        app,
    )
    .await
    .unwrap();
}

async fn index() -> impl IntoResponse {
    let index_path = PathBuf::from("dest/static/html/master.html");
    match tokio::fs::read_to_string(index_path).await {
        Ok(contents) => Html(contents),
        Err(_) => Html("<h1>404 Not Found</h1>".to_string()),
    }
}

async fn ws_handler(ws: WebSocketUpgrade) -> impl IntoResponse {
    ws.on_upgrade(handle_socket)
}

async fn handle_socket(mut socket: WebSocket) {
    while let Some(Ok(msg)) = socket.next().await {
        if let Message::Text(txt) = msg {
            println!("Got: {}", txt);
            let _ = socket.send(Message::Text(format!("Echo: {}", txt).into())).await;
        }
    }
}

fn jwt_gen(email: &str, secret: &[u8]) -> Result<String, jsonwebtoken::errors::Error> {
    let canvas_permissions = vec![
        CanvasPermission { id: "a1b2c3d4".to_string(), perm: "R".to_string() },
        CanvasPermission { id: "deadbeef".to_string(), perm: "W".to_string() },
        CanvasPermission { id: "12345678".to_string(), perm: "O".to_string() },
    ];

    let expiration = Utc::now()
        .checked_add_signed(Duration::hours(1))
        .expect("valid timestamp")
        .timestamp() as usize;

    let claims = Claims {
        email: email.to_owned(),
        canvases: canvas_permissions,
        exp: expiration,
    };

    encode(&Header::default(), &claims, &EncodingKey::from_secret(secret))
}

fn verify_jwt(token: &str, secret: &[u8]) -> Result<Claims, jsonwebtoken::errors::Error> {
    let token_data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret),
        &Validation::default(),
    )?;
    Ok(token_data.claims)
}

// parsing jwt cookie from headers
fn get_jwt_from_cookies(headers: &HeaderMap) -> Option<String> {
    headers.get(header::COOKIE)?.to_str().ok()?.split(';')
        .map(str::trim)
        .find_map(|cookie| {
            if cookie.starts_with("jwt=") {
                Some(cookie.trim_start_matches("jwt=").to_string())
            } else {
                None
            }
        })
}

#[axum::debug_handler]
async fn check_jwt_handler(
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
async fn jwt_log_handler(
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
async fn register_handler(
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

    let user_id = Uuid::new_v4().to_string();

    let conn = db.lock().await;

    let res = conn.execute(
        "INSERT INTO users (user_id, email, password) VALUES (?1, ?2, ?3)",
        params![user_id, form.email, hash],
    );

    match res {
        Ok(_) => Redirect::to("/login").into_response(),
        Err(e) => {
            eprintln!("DB error during registration: {:?}", e);
            if let rusqlite::Error::SqliteFailure(err, _) = &e {
                if err.code == rusqlite::ErrorCode::ConstraintViolation {
                    return Redirect::to("/register?error=User+already+exists").into_response();
                }
            }
            Redirect::to("/register?error=Database+error").into_response()
        }
    }
}

#[axum::debug_handler]
async fn login_handler(
    Extension(db): Extension<Db>,
    Extension(secret): Extension<Secret>,
    Form(form): Form<LoginForm>
) -> impl IntoResponse {
    let conn = db.lock().await;

    let mut stmt = match conn.prepare("SELECT password FROM users WHERE email = ?1") {
        Ok(s) => s,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "DB error").into_response(),
    };

    let mut rows = match stmt.query(params![&form.email]) {
        Ok(r) => r,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "DB error").into_response(),
    };

    // rows.next() -> Option<Result<Row>>
    let row = match rows.next() {
        Ok(Some(row)) => row,
        _ => return (StatusCode::UNAUTHORIZED, "Invalid credentials").into_response(),
    };

    let password_hash: String = row.get(0).unwrap_or_default();

    if !verify(&form.password, &password_hash).unwrap_or(false) {
        return (StatusCode::UNAUTHORIZED, "Invalid credentials").into_response();
    }

    let token = match jwt_gen(&form.email, &secret) {
        Ok(t) => t,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "Token error").into_response(),
    };

    let cookie_header = format!(
        "jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict",
        token
    );

    (
        StatusCode::FOUND,
        [
            (header::SET_COOKIE, cookie_header),
            (header::LOCATION, "/".to_string()),
        ],
        "",
    )
        .into_response()
}

#[axum::debug_handler]
async fn logout_handler() -> impl IntoResponse {
    let cookie_header = "jwt=; HttpOnly; Path=/; Max-Age=0; SameSite=Strict";

    (
        StatusCode::FOUND,
        [
            (header::SET_COOKIE, cookie_header),
            (header::LOCATION, "/login"),
        ],
        "",
    )
        .into_response()
}


#[axum::debug_handler]
async fn get_profile_handler(
    headers: HeaderMap,
    Extension(db): Extension<Arc<Mutex<rusqlite::Connection>>>,
    Extension(secret): Extension<Arc<Vec<u8>>>,
) -> impl IntoResponse {
    // Token aus Cookies auslesen
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return StatusCode::UNAUTHORIZED.into_response(),
    };

    // JWT validieren und Claims extrahieren
    let token_data = match decode::<Claims>(&token, &DecodingKey::from_secret(&secret), &Validation::default()) {
        Ok(data) => data.claims,
        Err(_) => return StatusCode::UNAUTHORIZED.into_response(),
    };

    let conn = db.lock().await;
    let mut stmt = match conn.prepare("SELECT user_id, email, display_name FROM users WHERE email = ?1") {
        Ok(s) => s,
        Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    };

    let user = stmt.query_row(params![token_data.email], |row| {
        Ok(UserProfile {
            user_id: row.get(0)?,
            email: row.get(1)?,
            display_name: row.get(2).ok(),
        })
    });

    match user {
        Ok(profile) => (StatusCode::OK, Json(profile)).into_response(),
        Err(rusqlite::Error::QueryReturnedNoRows) => (StatusCode::NOT_FOUND, "User not found").into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

#[axum::debug_handler]
async fn update_profile_handler(
    headers: HeaderMap,
    Extension(db): Extension<Arc<Mutex<rusqlite::Connection>>>,
    Extension(secret): Extension<Arc<Vec<u8>>>,
    Form(payload): Form<ProfileUpdate>,
) -> impl IntoResponse {
    // Token aus Cookies holen
    let token = match get_jwt_from_cookies(&headers) {
        Some(t) => t,
        None => return StatusCode::UNAUTHORIZED.into_response(),
    };

    // JWT validieren und Claims extrahieren
    let token_data = match decode::<Claims>(&token, &DecodingKey::from_secret(&secret), &Validation::default()) {
        Ok(data) => data.claims,
        Err(_) => return StatusCode::UNAUTHORIZED.into_response(),
    };

    if payload.display_name.trim().len() < 2 {
        return (StatusCode::BAD_REQUEST, "Display name too short").into_response();
    }

    let conn = db.lock().await;

    // Aktuellen User laden
    let current_user = match conn.query_row(
        "SELECT user_id, email, display_name FROM users WHERE email = ?1",
        params![&token_data.email],
        |row| {
            Ok(UserProfile {
                user_id: row.get(0)?,
                email: row.get(1)?,
                display_name: row.get(2).ok(),
            })
        },
    ) {
        Ok(user) => user,
        Err(rusqlite::Error::QueryReturnedNoRows) => return (StatusCode::NOT_FOUND, "User not found").into_response(),
        Err(_) => return StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    };

    // Wenn email geändert wird, prüfen ob neu schon existiert
    if payload.email != current_user.email {
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM users WHERE email = ?1",
            params![&payload.email],
            |row| row.get(0),
        ).unwrap_or(0);

        if count > 0 {
            return (StatusCode::CONFLICT, "email already in use").into_response();
        }
    }

    // Update ausführen
    let update_res = conn.execute(
        "UPDATE users SET email = ?1, display_name = ?2 WHERE user_id = ?3",
        params![payload.email.trim(), payload.display_name.trim(), current_user.user_id],
    );

    if update_res.is_err() {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    }

    // Falls email geändert, neues JWT generieren (z.B. jwt_gen)
    if payload.email != current_user.email {
        if let Ok(new_token) = jwt_gen(&payload.email, &secret) {
            // Setze neues Cookie im Response Header
            return (
                StatusCode::FOUND,
                [(header::SET_COOKIE, format!("jwt={}; HttpOnly; Path=/; Max-Age=3600; SameSite=Strict", new_token)),
                 (header::LOCATION, "/profile".to_string())],
                "",
            ).into_response();
        }
    }

    // Redirect zum Profil
    Redirect::to("/profile").into_response()
}