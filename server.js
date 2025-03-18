const express = require('express');
const path = require('path');

const app = express();
const PORTS = [80, 8080, 4200];

app.use("/static", express.static(path.resolve(__dirname, "dest", "static")))

// SPA
app.get('/*', (req, res) => {
    res.sendFile(path.resolve(__dirname, "dest", 'master.html'));
});

// Start server on all defined ports
PORTS.forEach(port => {
    app.listen(port, () => {
        console.log(`Server running on: http://localhost:${port}`);
    });
});

// ChatGPT for List of Ports (and forEach implementation)