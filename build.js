const fse = require("fs-extra");
const path = require("path");
const crypto = require("crypto");
const fs = require("fs");

const sourceDir = path.join(__dirname, "client");
const destDir = path.join(__dirname, "dest");
const configFile = path.join(__dirname, "config.json");

async function calculateHash(directory) {
    const hash = crypto.createHash("sha256");

    async function processDirectory(dir) {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });

        for (const entry of entries) {
            const filePath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                await processDirectory(filePath); // Rekursive Verarbeitung des Unterverzeichnisses
            } else {
                const fileContent = await fs.promises.readFile(filePath);
                hash.update(fileContent);
            }
        }
    }

    await processDirectory(directory);
    return hash.digest("hex");
}

async function build() {
    try {
        await fse.copy(sourceDir, destDir);
        console.log("Build erfolgreich: Dateien in dest/ kopiert.");

        // hash of client dir
        const hash = await calculateHash(sourceDir);
        console.log("Client dir Hash:", hash);

        // hash to config file
        await fse.writeJson(configFile, {hash});

        // update master.html base hash
        const masterHtmlPath = path.join(destDir, "master.html");
        let masterHtml = await fs.promises.readFile(masterHtmlPath, "utf-8");
        masterHtml = masterHtml.replace(/<base href=".*">/, `<base href="${hash}">`);
        await fs.promises.writeFile(masterHtmlPath, masterHtml);

    } catch (err) {
        console.error("Fehler beim Build: ", err);
    }
}

build();

// ChatGPT used for hash related logic (and placing it into the master.html). Corrected fs calls and recursion logic.