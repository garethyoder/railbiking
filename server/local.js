"use strict";
// Runs the map on this computer: `npm start`, then open http://localhost:8080. Nobody else can reach it.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, ".."), PORT = Number(process.argv[2] ?? process.env.PORT ?? 8080);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
// What belongs to the site: files next to index.html, but not those for npm and the tests, and these folders.
const FOLDERS = ["data", "icons", "vendor"], OWN = /^(package.*\.json|playwright\.config\.js)$/;

function fileFor(url) {
  let name;
  try { name = decodeURIComponent(new URL(url, "http://localhost").pathname).slice(1) || "index.html"; } catch { return null; }
  const parts = name.split("/"), file = path.join(root, name);
  if (parts.some((p) => p.startsWith(".") || p.includes("\\") || p.includes(":")) || (parts.length > 1 && !FOLDERS.includes(parts[0])) || OWN.test(name)) return null;
  if (!TYPES[path.extname(file)] || !file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return file;
}

const server = http.createServer((ask, reply) => {
  // Another website must not be able to reach this one through a name of its own.
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(ask.headers.host ?? "")) { reply.writeHead(403); return reply.end(); }
  const file = ["GET", "HEAD"].includes(ask.method) && fileFor(ask.url);
  if (!file) { reply.writeHead(404, { "Content-Type": "text/plain" }); return reply.end("There is nothing at this address."); }
  reply.writeHead(200, { "Content-Type": TYPES[path.extname(file)], "Cache-Control": "no-cache" });
  if (ask.method === "HEAD") return reply.end();
  fs.createReadStream(file).pipe(reply);
});
server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? `Something else already uses port ${PORT}. Stop it, or choose another port: npm start -- 8081` : error.message);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => console.log(`Railbike Mapper is at http://localhost:${PORT}\nPress Ctrl+C to stop it.`));
