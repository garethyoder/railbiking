"use strict";
// Runs the map on this computer: `npm start`, then open http://localhost:8080. Nobody else can reach it.
// Reports about blocked spots work here too. They are kept in server/kept, which does not go to GitHub.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const { LIMITS, make } = require("./reports/reports.js"), { folder, memory } = require("./reports/kept.js"), { states, lineAt } = require("./reports/lines.js");
const root = path.join(__dirname, ".."), PORT = Number(process.argv[2] ?? process.env.PORT ?? 8080);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
// What belongs to the site: files next to index.html, but not those for npm and the tests, and these folders.
const FOLDERS = ["data", "icons", "vendor"], OWN = /^(package.*\.json|playwright\.config\.js)$/;

// Tests keep their reports in memory, and send more of them than a state takes in a day.
const kept = process.env.KEPT === "memory" ? memory() : folder(process.env.KEPT ?? path.join(__dirname, "kept"));
const reports = make({ kept, lineAt, ...(process.env.KEPT === "memory" ? { limits: { ...LIMITS, day: 10000, most: 10000 } } : {}) });

function fileFor(url) {
  let name;
  try { name = decodeURIComponent(new URL(url, "http://localhost").pathname).slice(1) || "index.html"; } catch { return null; }
  const parts = name.split("/"), file = path.join(root, name);
  if (parts.some((p) => p.startsWith(".") || p.includes("\\") || p.includes(":")) || (parts.length > 1 && !FOLDERS.includes(parts[0])) || OWN.test(name)) return null;
  if (!TYPES[path.extname(file)] || !file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
  return file;
}

// What someone sends, or null if it is far more than a report.
async function textOf(ask, most = 2000) {
  const parts = [];
  let size = 0;
  for await (const part of ask) { size += part.length; if (size > most) return null; parts.push(part); }
  return Buffer.concat(parts).toString("utf8");
}
// The list of a state is at reports/pa.json, and new reports go to reports/pa.
async function answer(ask, state, list) {
  if (!states.includes(state)) return { status: 404, body: { problem: "This state is not on the map." } };
  if (list) return ["GET", "HEAD"].includes(ask.method) ? { status: 200, body: await kept.open(state) } : { status: 405, body: { problem: "This is only a list." } };
  if (ask.method !== "POST") return { status: 405, body: { problem: "Send a report here." } };
  // A page of another site can make a browser send something, but not with this type, and not without its own name.
  if (!/^application\/json\b/.test(ask.headers["content-type"] ?? "") || (ask.headers.origin && ask.headers.origin !== `http://${ask.headers.host}`)) return { status: 403, body: { problem: "Reports have to come from the map." } };
  const text = await textOf(ask);
  return text === null ? { status: 413, body: { problem: "This is too long for a report." } } : reports.handle({ state, text, address: ask.socket.remoteAddress });
}

const server = http.createServer(async (ask, reply) => {
  // Another website must not be able to reach this one through a name of its own.
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(ask.headers.host ?? "")) { reply.writeHead(403); return reply.end(); }
  const [, state, list] = /^\/reports\/([a-z]{2})(\.json)?(?:\?|$)/.exec(ask.url) ?? [];
  if (state) {
    const { status, body } = await answer(ask, state, list).catch((error) => { console.error(error); return { status: 500, body: { problem: "Something went wrong here." } }; });
    reply.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-cache", ...(status === 413 ? { Connection: "close" } : {}) });
    return reply.end(ask.method === "HEAD" ? undefined : JSON.stringify(body));
  }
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
