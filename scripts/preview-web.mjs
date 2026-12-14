// Local preview of a built website. Keep connections alive when browsers
// request scripts, paper textures and the offline cache in parallel.
import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = await realpath(process.argv[2] || fileURLToPath(new URL("../dist/", import.meta.url)));
const port = Number(process.argv[3] || 48952);
const mime = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".webmanifest": "application/manifest+json", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
};
const server = createServer(async (req, res) => {
  if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const path = decodeURIComponent(url.pathname);
    const file = await realpath(resolve(root, "." + path + (path.endsWith("/") ? "index.html" : "")));
    if (!file.startsWith(root + sep)) return res.writeHead(404).end();
    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] || "application/octet-stream",
      "Content-Length": data.length, "Cache-Control": "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${server.address().port}/`));
