import Database from "better-sqlite3";

const db = new Database("users.db"); // creates file-based DB if not exists

//db.exec(`DROP TABLE IF EXISTS users`);

// Initialize table if not exists
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT UNIQUE NOT NULL,       -- user ID
        username TEXT UNIQUE NOT NULL,     -- email / username
        password TEXT NOT NULL,
        displayName TEXT                   -- display name
    )
`);

export default db;
