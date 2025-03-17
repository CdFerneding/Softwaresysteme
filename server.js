const express = require('express');

const app = express();
const PORTS = [80, 8080, 4200]; // Liste mit mehreren Ports

// Statischen Ordner bereitstellen
app.use(express.static('dest'));

// Server auf allen Ports starten
PORTS.forEach(port => {
    app.listen(port, () => {
        console.log(`Server läuft auf http://localhost:${port}`);
    });
});

// ChatGPT für Portliste (+forEach) und Kommentare.