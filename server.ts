import express, { Request, Response, NextFunction } from "express";
import path from "path";

const app = express();
const ports = [4200];

// server.js executing in dest/dist/, therefore "cd .." towards dest/static/
// Serve static files
app.use("/static", express.static(path.resolve(__dirname, "../static")));

// SPWA fallback
app.get('/{*any}', (req: Request, res: Response) => { //express v5 shenanigans
    res.sendFile(path.resolve(__dirname, "../static", "html", "master.html"));
});

// Start server on all defined ports
ports.forEach(port => {
    app.listen(port, () => {
        console.log(`Server running on http://localhost:${port}`);
    });
});