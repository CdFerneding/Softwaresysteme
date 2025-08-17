use tokio_rusqlite::Connection;

/// Open DB and create tables (no `anyhow`, no `rusqlite` imports).
pub async fn open_and_init(db_path: &str) -> Result<Connection, Box<dyn std::error::Error>> {
    let db = Connection::open(db_path).await?;

    db.call(|conn| {
        // conn.execute("DROP TABLE IF EXISTS users", [])?;
        conn.execute("DROP TABLE IF EXISTS canvas_permissions", [])?;
        conn.execute("DROP TABLE IF EXISTS canvas_events", [])?;

        // Users
        conn.execute(
            "CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                display_name TEXT
            )",
            [],
        )?;

        // Canvas permissions
        conn.execute(
            "CREATE TABLE IF NOT EXISTS canvas_permissions (
                user_id  TEXT NOT NULL,
                canvas_id TEXT NOT NULL,
                perm      TEXT NOT NULL CHECK (perm IN ('R','W','V','M', 'CO','O')),
                PRIMARY KEY (user_id, canvas_id),
                FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
            )",
            [],
        )?;

        // NEW: persisted events
        conn.execute(
            "CREATE TABLE IF NOT EXISTS canvas_events (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                canvas_id  TEXT NOT NULL,
                event_json TEXT NOT NULL,
                created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
            )",
            [],
        )?;

        // helpful index for replay ordering/filtering
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_canvas_events_canvas_time
             ON canvas_events(canvas_id, id)",
            [],
        )?;

        Ok(())
    }).await?;

    Ok(db)
}
