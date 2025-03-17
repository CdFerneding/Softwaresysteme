const express = require('express');

const app = express();
const PORTS = [80, 8080, 4200];

app.use(express.static('dest'));

// Start server on all defined ports
PORTS.forEach(port => {
    app.listen(port, () => {
        console.log(`Server running on: http://localhost:${port}`);
    });
});

// ChatGPT for List of Ports (and forEach implementation)