import fse from "fs-extra";
import path from "path";
import crypto from "crypto";

const root = process.cwd();
const SRC = path.join(root, "src");
const DEST = path.join(root, "dest", "static");

const SRC_HTML = path.join(SRC, "html");  // master.html + fragments
const SRC_CSS  = path.join(SRC, "css");   // author css

function sha256Hex(buffers: Buffer[], relPaths: string[] = []): string {
  const h = crypto.createHash("sha256");
  for (const rp of relPaths) h.update(rp);
  for (const b of buffers) h.update(b);
  return h.digest("hex");
}

async function listFilesRecursive(dir: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(d: string) {
    const names = (await fse.readdir(d)).sort();
    for (const name of names) {
      const full = path.join(d, name);
      const st = await fse.stat(full);
      if (st.isDirectory()) await walk(full);
      else out.push(full);
    }
  }
  await walk(dir);
  return out;
}

async function computeSiteHash(stagedCss: string, stagedHtml: string, builtJsDir: string): Promise<string> {
  const buffers: Buffer[] = [];
  const rels: string[] = [];

  if (await fse.pathExists(stagedCss)) {
    const cssFiles = await listFilesRecursive(stagedCss);
    for (const f of cssFiles) {
      buffers.push(await fse.readFile(f));
      rels.push(path.relative(DEST, f).replace(/\\/g, "/"));
    }
  }

  if (await fse.pathExists(stagedHtml)) {
    const htmlFiles = await listFilesRecursive(stagedHtml);
    for (const f of htmlFiles) {
      buffers.push(await fse.readFile(f));
      rels.push(path.relative(DEST, f).replace(/\\/g, "/"));
    }
  }

  if (await fse.pathExists(builtJsDir)) {
    const jsFiles = await listFilesRecursive(builtJsDir); // includes app.js
    for (const f of jsFiles) {
      buffers.push(await fse.readFile(f));
      rels.push(path.relative(DEST, f).replace(/\\/g, "/"));
    }
  }

  return sha256Hex(buffers, rels);
}

async function rewriteMasterHtml(destMasterPath: string, siteHash: string) {
  let html = await fse.readFile(destMasterPath, "utf8");

  // Ensure <base href="/static/<hash>/">
  if (!/<base\s/i.test(html)) {
    html = html.replace(
      /<head(\s*)>/i,
      `<head$1>\n    <base href="/static/${siteHash}/">\n`
    );
  } else {
    html = html.replace(
      /<base[^>]*href="[^"]*"[^>]*>/i,
      `<base href="/static/${siteHash}/">`
    );
  }

  // Make CSS links relative (so they resolve under <base>)
  html = html.replace(/href="\/static\/css\//g, 'href="css/');

  // Point entry script to hashed app.js
  html = html.replace(
    /src="\/static\/js\/app\.js"/g,
    `src="/static/${siteHash}/app.js"`
  );

  await fse.writeFile(destMasterPath, html, "utf8");
}

async function main() {
  await fse.mkdirp(DEST);

  // 1) Place master.html outside the hash (server serves this at /)
  const destHtmlDir = path.join(DEST, "html");
  await fse.mkdirp(destHtmlDir);
  const masterSrc  = path.join(SRC_HTML, "master.html");
  const masterDest = path.join(destHtmlDir, "master.html");
  await fse.copy(masterSrc, masterDest);

  // 2) Stage CSS
  const stageCss = path.join(DEST, "_stage_css");
  if (await fse.pathExists(stageCss)) await fse.remove(stageCss);
  if (await fse.pathExists(SRC_CSS)) {
    await fse.copy(SRC_CSS, stageCss);
  }

  // 3) Stage HTML fragments (excluding master.html)
  const stageHtml = path.join(DEST, "_stage_html");
  if (await fse.pathExists(stageHtml)) await fse.remove(stageHtml);
  if (await fse.pathExists(SRC_HTML)) {
    await fse.copy(SRC_HTML, stageHtml);
    const masterStage = path.join(stageHtml, "master.html");
    if (await fse.pathExists(masterStage)) await fse.remove(masterStage);
  }

  // 4) Built JS is assumed to be at dest/static/js (produced by your TS build)
  const builtJsDir = path.join(DEST, "js");

  // 5) Compute site hash from staged css/html + built js (including app.js)
  const siteHash = await computeSiteHash(stageCss, stageHtml, builtJsDir);
  const HASH_ROOT = path.join(DEST, siteHash);
  await fse.mkdirp(HASH_ROOT);

  // 6) Move staged CSS + HTML fragments into hashed location
  if (await fse.pathExists(stageCss)) {
    await fse.move(stageCss, path.join(HASH_ROOT, "css"));
  }
  if (await fse.pathExists(stageHtml)) {
    await fse.move(stageHtml, path.join(HASH_ROOT, "html"));
  }

  // 7) Move JS:
  //    - app.js -> /static/<hash>/app.js   (root)
  //    - everything else -> /static/<hash>/js/...
  if (await fse.pathExists(builtJsDir)) {
    const appJs = path.join(builtJsDir, "app.js");
    if (await fse.pathExists(appJs)) {
      await fse.move(appJs, path.join(HASH_ROOT, "app.js"), { overwrite: true });
    }
    const hashedJsDir = path.join(HASH_ROOT, "js");
    await fse.mkdirp(hashedJsDir);
    const entries = await fse.readdir(builtJsDir);
    for (const name of entries) {
      // move everything that remains (drawer/**, chunks, etc.)
      await fse.move(path.join(builtJsDir, name), path.join(hashedJsDir, name), { overwrite: true });
    }
    // remove now-empty dest/static/js
    await fse.remove(builtJsDir);
  }

  // 8) Write the hash.json
  await fse.writeJson(path.join(HASH_ROOT, "hash.json"), { hash: siteHash });

  // 9) Rewrite master.html to point at hashed base + hashed app.js
  await rewriteMasterHtml(masterDest, siteHash);

  // 10) Clean any leftover plain css/html under DEST (leave only html/master.html)
  const plainCss = path.join(DEST, "css");
  if (await fse.pathExists(plainCss)) await fse.remove(plainCss);
  const extraHtml = (await fse.readdir(destHtmlDir)).filter(n => n !== "master.html");
  for (const n of extraHtml) await fse.remove(path.join(destHtmlDir, n));

  console.log(`Build complete. Asset base: /static/${siteHash}/`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
