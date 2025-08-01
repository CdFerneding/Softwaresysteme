import Database from "better-sqlite3";

const db = new Database("users.db"); // creates file-based DB if not exists

// Initialize table if not exists
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
    )
`);

export default db;
