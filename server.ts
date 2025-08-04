import express, { Request, Response } from "express";
import path from "path";
import cookieParser from "cookie-parser";
import bodyParser from "body-parser";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import crypto from "crypto";
import db from "./db";
import { time, timeStamp } from "console";

const app = express();
const ports = [4200];
const SECRET = process.env.JWT_SECRET || "your_jwt_secret_here";

// Middleware to parse cookies and request bodies
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve static assets (CSS/JS) from /static
app.use("/static", express.static(path.resolve(__dirname, "../static")));

// --- JWT GENERATION FUNCTION ---
function jwtGen(email: string) {
    // Example canvas permissions (later fetch from DB)
    const canvasPermissions = [
        { id: "a1b2c3d4", perm: "R" },
        { id: "deadbeef", perm: "W" },
        { id: "12345678", perm: "O" }
    ];

    const payload = { email, canvases: canvasPermissions };

    return jwt.sign(payload, SECRET, { expiresIn: "1h" });
}

// --- API: CHECK JWT ---
app.get("/api/check", (req: Request, res: Response) => {
    const token = req.cookies.jwt;
    if (!token) return res.sendStatus(401);

    try {
        const decoded = jwt.verify(token, SECRET) as { email: string; canvases: any[] };
        return res.sendStatus(200);
    } catch {
        return res.sendStatus(401);
    }
});

interface User {
    id: number;
    username: string;
    password: string;
}

// --- API: Log JWT PAYLOAD (task 5.3 / debugging) ---
app.get("/api/jwt-log", (req: Request, res: Response) => {
    const token = req.cookies.jwt;
    if (!token) return res.sendStatus(401);

    try {
        const decoded = jwt.verify(token, SECRET);
        console.log("JWT Payload on", new Date().toLocaleString(), ":", decoded);
        res.sendStatus(200);
    } catch {
        res.sendStatus(401);
    }
});

// --- REGISTER ---
app.post("/register", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.redirect("/register?error=Username+and+password+required");
    }

    try {
        console.log(`Registering user: ${username}`);
        const hash = await bcrypt.hash(password, 10);
        const userId = crypto.randomBytes(2).toString("hex");
        const stmt = db.prepare("INSERT INTO users (userId, username, password) VALUES (?, ?, ?)");
        stmt.run(userId, username, hash);
        return res.redirect("/login");
    } catch (err: any) {
        console.error("Register error:", err);
        if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.redirect("/register?error=User+already+exists");
        }
        return res.redirect("/register?error=Database+error");
    }
});

// --- LOGIN ---
app.post("/login", async (req: Request, res: Response) => {
    const { username, password } = req.body;

    const stmt = db.prepare("SELECT * FROM users WHERE username = ?");
    const user = stmt.get(username) as User | undefined;

    if (!user) return res.status(401).send("Invalid credentials");

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).send("Invalid credentials");

    const token = jwtGen(username);
    res.cookie("jwt", token, { httpOnly: true, maxAge: 3600000 });

    return res.redirect("/");
});

// --- LOGOUT ---
app.post("/logout", (req, res) => {
    res.clearCookie("jwt");
    return res.redirect("/login");
});

// --- PROFILE GET ---
app.get("/api/profile", (req: Request, res: Response) => {
    const token = req.cookies.jwt;
    if (!token) return res.sendStatus(401);

    try {
        const decoded = jwt.verify(token, SECRET) as { email: string };
        const stmt = db.prepare("SELECT userId, username, displayName FROM users WHERE username = ?");
        const user = stmt.get(decoded.email);
        if (!user) return res.status(404).send("User not found");

        res.json(user);
    } catch (err) {
        console.error(err);
        res.sendStatus(401);
    }
});

// --- PROFILE UPDATE ---
app.post("/profile", express.json(), (req: Request, res: Response) => {
    const token = req.cookies.jwt;
    if (!token) return res.sendStatus(401);

    try {
        const decoded = jwt.verify(token, SECRET) as { email: string };
        const { username, displayName } = req.body;

        if (!displayName || displayName.trim().length < 2) {
            return res.status(400).send("Display name too short");
        }

        const getUserStmt = db.prepare("SELECT * FROM users WHERE username = ?");
        const user = getUserStmt.get(decoded.email) as { userId: string; username: string; displayName: string };
        if (!user) return res.status(404).send("User not found");

        if (username !== user.username) {
            const existsStmt = db.prepare("SELECT COUNT(*) AS count FROM users WHERE username = ?");
            const { count } = existsStmt.get(username) as { count: number };
            if (count > 0) return res.status(409).send("Email already in use");
        }

        const updateStmt = db.prepare("UPDATE users SET username = ?, displayName = ? WHERE userId = ?");
        updateStmt.run(username.trim(), displayName.trim(), user.userId);

        // new JWT if username changes
        if (username !== user.username) {
            const newToken = jwtGen(username);
            res.cookie("jwt", newToken, { httpOnly: true, maxAge: 3600000 });
        }

        res.redirect("/profile");
    } catch (err) {
        console.error(err);
        res.sendStatus(401);
    }
});

// --- SPA Fallback ---
app.get("/{*any}", (req: Request, res: Response) => {
    res.sendFile(path.resolve(__dirname, "../static/html/master.html"));
});

// Start server
ports.forEach(port => {
    app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
});
