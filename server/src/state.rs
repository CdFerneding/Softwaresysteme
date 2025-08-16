use std::{collections::HashMap, sync::Arc};
use axum::extract::ws::Message;
use tokio::{sync::{mpsc, Mutex}};
use tokio_rusqlite::Connection;

pub type Db = Connection;
pub type Secret = Arc<Vec<u8>>;

pub type Tx = mpsc::UnboundedSender<Message>;
pub type ClientsForCanvas = HashMap<String, Tx>;
pub type AllClients = Arc<Mutex<HashMap<String, ClientsForCanvas>>>;

pub type CanvasEvents = Arc<Mutex<HashMap<String, Vec<serde_json::Value>>>>;

// moderated state per canvas
pub type ModeratedByCanvas = Arc<Mutex<HashMap<String, bool>>>;