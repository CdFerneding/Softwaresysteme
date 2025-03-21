const express = require('express');
const path = require('path');

const app = express();

app.use("/static", express.static(path.resolve(__dirname, "dest", "static")))

// SPA
app.get('/*', (req, res) => {
    res.sendFile(path.resolve(__dirname, "dest", 'master.html'));
});

// Start server on all defined ports
app.listen(process.env.PORT || 80 || 8080 || 4200, () => {
        console.log(`Server running on: http://localhost:80 and ports 8080, 4200`);
    });

// ChatGPT for List of Ports (and forEach implementation)