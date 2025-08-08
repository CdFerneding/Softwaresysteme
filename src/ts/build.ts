import fse from "fs-extra";
import path from "path";

const sourceDir = path.join(process.cwd(), "src");
const destStaticDir = path.join(process.cwd(), "dest", "static");

// Copy HTML files from src/html to dest/static/html
async function build(): Promise<void> {
    try {
        // Ensure the destination directory exists
        const htmlSource = path.join(sourceDir, "html");
        const htmlDest = path.join(destStaticDir, "html");
        await fse.copy(htmlSource, htmlDest);
        console.log("HTML files copied to dest/static/html.");

        // Ensure the destination directory exists
        const cssSource = path.join(sourceDir, "css");
        const cssDest = path.join(destStaticDir, "css");
        await fse.copy(cssSource, cssDest);
        console.log("CSS files copied to dest/static/css.");

    } catch (err) {
        console.error("Fehler beim Build: ", err);
    }
}

build();
