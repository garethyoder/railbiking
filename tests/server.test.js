"use strict";
// The server on this computer hands out the site, and nothing else that lies in the folder.
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http"), path = require("node:path"), { spawn } = require("node:child_process");
const PORT = 18080;
const get = (url, headers = {}, method = "GET") => new Promise((done, fail) => {
  const ask = http.request({ host: "127.0.0.1", port: PORT, path: url, method, headers }, (reply) => { let body = ""; reply.on("data", (d) => { body += d; }); reply.on("end", () => done({ status: reply.statusCode, type: reply.headers["content-type"], body })); });
  ask.on("error", fail);
  ask.end();
});

test("the server on this computer", async (t) => {
  const server = spawn(process.execPath, [path.join(__dirname, "../server/local.js")], { env: { ...process.env, PORT }, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => server.kill());
  await new Promise((ready) => server.stdout.once("data", ready));

  await t.test("serves the map", async () => {
    const home = await get("/");
    assert.equal(home.status, 200);
    assert.match(home.type, /text\/html/);
    assert.match(home.body, /<title>Railbike Mapper<\/title>/);
    for (const file of ["/load.js", "/data/pa/points.js", "/icons/icon.svg", "/vendor/maplibre-gl.css"]) assert.equal((await get(file, {}, "HEAD")).status, 200, file);
  });
  await t.test("keeps everything else to itself", async () => {
    for (const file of ["/scripts/build.py", "/server/local.js", "/package.json", "/package-lock.json", "/playwright.config.js", "/.git/config", "/.gitignore", "/node_modules/playwright/package.json", "/tests/load.js", "/data/../scripts/build.py", "/..%2f..%2fsecret.js", "/data%5c..%5cscripts%5cbuild.py", "/%zz", "/AGENTS.md", "/server/kept/pa.json"]) assert.equal((await get(file)).status, 404, file);
    assert.equal((await get("/", {}, "POST")).status, 404);
  });
  await t.test("answers to no other name", async () => {
    assert.equal((await get("/", { Host: "evil.example" })).status, 403);
    assert.equal((await get("/", { Host: `localhost:${PORT}` })).status, 200);
  });
});
