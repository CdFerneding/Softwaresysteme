mod state;
mod models;
mod db;
mod jwt;
mod routes;

use std::net::SocketAddr;
use axum::Router;
use state::{AllClients, CanvasEvents, ModeratedByCanvas};
use tokio::sync::Mutex;
use std::sync::Arc;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let db = db::open_and_init("users.db").await?;
    let secret = Arc::new(b"Xe0t80Dk8Lcqm>VINuC/zt+^UCah_H".to_vec());
    let clients: AllClients = Arc::new(Mutex::new(Default::default()));
    let events: CanvasEvents = Arc::new(Mutex::new(Default::default()));
    let moderated_by_canvas: ModeratedByCanvas = Arc::new(Mutex::new(Default::default()));

    let app: Router = routes::build_router(db, secret, clients, events, moderated_by_canvas);

    let addr = SocketAddr::from(([127, 0, 0, 1], 4200));
    println!("Listening on {}", addr);
    axum::serve(tokio::net::TcpListener::bind(addr).await?, app).await?;
    Ok(())
}
