const express = require('express');
const path = require('path');
// const fs = require("fs")
const fse = require('fs-extra');
const crypto = require("crypto");
const axios = require('axios');

const app = express();
const ports = [80, 8080, 4200];

const config = require('./config.json');
const hash = config.hash;

app.use("/static", express.static(path.resolve(__dirname, "dest", "static")))

// Serve files dynamically with the hash in the URL
app.get(`/${hash}/*`, (req, res) => {
    const filePath = path.join(__dirname, "dest", req.params[0]);

    // Ensure the file exists before trying to send it
    fse.pathExists(filePath, (err, exists) => {
        if (err) {
            return res.status(500).send("Server error.");
        }

        if (exists) {
            // Send the file if it exists
            res.sendFile(filePath);
        } else {
            // If the file doesn't exist, send a 404
            res.status(404).send("File not found.");
        }
    });
});

// API-Route für `/api/home`
app.get('/api/home', async (req, res) => {
    try {
        const response = await axios.get(`http://localhost/${hash}/index.json`);
        const data = JSON.stringify(response.data);

        const etag = crypto.createHash('md5').update(data).digest('hex');

        if (req.headers['if-none-match'] === etag) {
            return res.status(304).end(); // Client kann gecachte Version verwenden
        }

        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', 'public, max-age=3600'); // 1 Stunde Cache
        res.json(response.data);
    } catch (error) {
        console.error('Fehler beim Laden der index.json:', error.message);
        res.status(500).send('Fehler beim Laden der index.json');
    }
});

// API-Route für `/api/hello`
app.get('/api/hello', async (req, res) => {
    try {
        const response = await axios.get(`http://localhost/${hash}/hallo.json`);
        const data = JSON.stringify(response.data);

        const etag = crypto.createHash('md5').update(data).digest('hex');

        if (req.headers['if-none-match'] === etag) {
            return res.status(304).end();
        }

        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.json(response.data);
    } catch (error) {
        console.error('Fehler beim Laden der hallo.json:', error.message);
        res.status(500).send('Fehler beim Laden der hallo.json');
    }
});

// SPA
app.get('/*', (req, res) => {
    res.sendFile(path.resolve(__dirname, "dest", 'master.html'));
});

// ETag-Cache aktivieren
app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'public, max-age=3600'); // Cache für 1 Stunde
    next();
});

// Start server on all defined ports
ports.forEach(port => {
    app.listen(port, () => {
        console.log(`Server running on http://localhost:${port}`);
    });
});

// ChatGPT for List of Ports (and forEach implementation)
// ChatGPT for ETags,  axios fetches, implementation of reading hash from config.file