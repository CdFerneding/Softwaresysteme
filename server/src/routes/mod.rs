use axum::{Router, 
    routing::{get, post}, 
    Extension, 
    routing::{any, delete}, 
    middleware::{self, Next},
    extract::Request,
    http::{header, HeaderValue},
    response::Response,
};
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
    // sub router that will get merged with the main router. Implements caching
    let static_router = Router::new()
        .nest_service("/static", ServeDir::new("dest/static"))
        .layer(middleware::from_fn(cache_immutable_mw));
    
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
        .merge(static_router)
        .fallback(any(index))
        .layer(Extension(db))
        .layer(Extension(secret))
        .layer(Extension(clients))
        .layer(Extension(events))
        .layer(Extension(moderated_by_canvas))
}

async fn cache_immutable_mw(req: Request, next: Next) -> Response {
    let mut res = next.run(req).await;
    if res.headers().get(header::CACHE_CONTROL).is_none() {
        res.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=31536000, immutable"),
        );
    }
    res
}