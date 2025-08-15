use tokio_rusqlite::Connection;

/// Open DB and create tables (no `anyhow`, no `rusqlite` imports).
pub async fn open_and_init(db_path: &str) -> Result<Connection, Box<dyn std::error::Error>> {
    let db = Connection::open(db_path).await?;

    // run schema creation inside the blocking thread
    db.call(|conn| {
        //conn.execute("DROP TABLE IF EXISTS users", [])?;
        conn.execute("DROP TABLE IF EXISTS canvas_permissions", [])?;

        // Do NOT annotate error types; let inference handle rusqlite types internally.
        conn.execute(
            "CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                display_name TEXT
            )",
            [],
        )?;

        conn.execute(
            "CREATE TABLE IF NOT EXISTS canvas_permissions (
                user_id  TEXT NOT NULL,
                canvas_id TEXT NOT NULL,
                perm      TEXT NOT NULL CHECK (perm IN ('R','W','V','M','O')),
                PRIMARY KEY (user_id, canvas_id),
                FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
            )",
            [],
        )?;

        Ok(()) // <- plain Ok
    }).await?;

    Ok(db)
}
