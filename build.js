const fs = require("fs-extra");
const path = require("path");

const sourceDir = path.join(__dirname, "client");
const destDir = path.join(__dirname, "dest");

async function build() {
    try {
        await fs.copy(sourceDir, destDir);
        console.log("Build erfolgreich: Dateien in dest/ kopiert.");
    } catch (err) {
        console.error("Fehler beim Build:", err);
    }
}

build();

// Epic hint by ChatGPT for fs-extra, which allows for recursive copy