use axum::{Router, routing::{get, post}, Extension, routing::{any, delete}};
use tower_http::services::ServeDir;

use crate::routes::{
    static_html::index,
    ws::ws_handler,
    auth::{register_handler, login_handler, logout_handler},
    profile::{get_profile_handler, update_profile_handler},
    canvases::{get_canvases_handler, create_canvas_handler, delete_canvas_handler, unsubscribe_canvas_handler, exists_canvas_handler},
};
use crate::jwt::{check_jwt_handler, jwt_log_handler, jwt_refresh_handler};
use crate::state::{Db, Secret, AllClients, CanvasEvents, ModeratedByCanvas};

pub mod static_html;
pub mod ws;
pub mod auth;
pub mod profile;
pub mod canvases;

pub fn build_router(db: Db, secret: Secret, clients: AllClients, events: CanvasEvents, moderated_by_canvas: ModeratedByCanvas) -> Router {
    let static_service = ServeDir::new("dest/static");
    Router::new()
        .route("/", get(index))
        .route("/channel", get(ws_handler))
        .route("/register", get(index).post(register_handler))
        .route("/login", post(login_handler).get(index)) // register and login need index link specifically, as fallback would not trigger for these
        .route("/logout", get(index).post(logout_handler))
        .route("/profile", get(index).post(update_profile_handler))
        .route("/api/check", get(check_jwt_handler))
        .route("/api/jwt-log", get(jwt_log_handler))
        .route("/api/jwt-refresh", get(jwt_refresh_handler))
        .route("/api/profile", get(get_profile_handler))
        .route("/api/canvas", get(get_canvases_handler).post(create_canvas_handler))
        .route("/api/canvas/{canvas_id}", delete(delete_canvas_handler).post(unsubscribe_canvas_handler).get(exists_canvas_handler))
        .nest_service("/static", static_service)
        .fallback(any(index))
        .layer(Extension(db))
        .layer(Extension(secret))
        .layer(Extension(clients))
        .layer(Extension(events))
        .layer(Extension(moderated_by_canvas.clone()))
}
