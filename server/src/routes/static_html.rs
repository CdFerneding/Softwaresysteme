use axum::response::{Html, IntoResponse};
use std::path::PathBuf;

pub async fn index() -> impl IntoResponse {
    let index_path = PathBuf::from("dest/static/html/master.html");
    match tokio::fs::read_to_string(index_path).await {
        Ok(contents) => Html(contents),
        Err(_) => Html("<h1>404 Not Found</h1>".to_string()),
    }
}
