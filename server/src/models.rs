use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CanvasPermission {
    pub id: String,
    pub perm: String, // 'R' | 'W' | 'V' | 'M' | 'O'
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Claims {
    pub email: String,
    pub canvases: Vec<CanvasPermission>,
    pub exp: usize,
}

#[derive(Debug, Deserialize)]
pub struct RegisterForm {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct LoginForm {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct UserProfile {
    pub user_id: String,
    pub email: String,
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ProfileUpdate {
    pub email: String,
    pub display_name: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct Canvas {
    pub canvas_id: String,
    pub owner: String,
}

#[derive(Serialize, Clone)]
pub struct Participant {
    pub user_id: String,
    pub display_name: Option<String>,
    pub perm: String,
}