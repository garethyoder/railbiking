"use strict";
// The server on this computer hands out the site, and nothing else that lies in the folder.
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http"), path = require("node:path"), { spawn } = require("node:child_process");
const PORT = 18080;
const get = (url, headers = {}, method = "GET", sent = undefined) => new Promise((done, fail) => {
  const ask = http.request({ host: "127.0.0.1", port: PORT, path: url, method, headers }, (reply) => { let body = ""; reply.on("data", (d) => { body += d; }); reply.on("end", () => done({ status: reply.statusCode, type: reply.headers["content-type"], body })); });
  ask.on("error", fail);
  ask.end(sent);
});

test("the server on this computer", async (t) => {
  const server = spawn(process.execPath, [path.join(__dirname, "../server/local.js")], { env: { ...process.env, PORT, KEPT: "memory" }, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => server.kill());
  await new Promise((ready) => server.stdout.once("data", ready));

  await t.test("serves the map", async () => {
    const home = await get("/");
    assert.equal(home.status, 200);
    assert.match(home.type, /text\/html/);
    assert.match(home.body, /<title>Railbike Mapper<\/title>/);
    for (const file of ["/load.js", "/data/pa/points.js", "/reports.js", "/icons/icon.svg", "/vendor/maplibre-gl.css"]) assert.equal((await get(file, {}, "HEAD")).status, 200, file);
  });
  await t.test("keeps everything else to itself", async () => {
    for (const file of ["/scripts/build.py", "/server/local.js", "/server/reports/reports.js", "/server/kept/pa.json", "/server/kept/open/pa.json", "/package.json", "/package-lock.json", "/playwright.config.js", "/.git/config", "/.gitignore", "/node_modules/playwright/package.json", "/tests/load.js", "/data/../scripts/build.py", "/..%2f..%2fsecret.js", "/data%5c..%5cscripts%5cbuild.py", "/%zz", "/AGENTS.md", "/server/kept/pa.json"]) assert.equal((await get(file)).status, 404, file);
    assert.equal((await get("/", {}, "POST")).status, 404);
  });
  await t.test("answers to no other name", async () => {
    assert.equal((await get("/", { Host: "evil.example" })).status, 403);
    assert.equal((await get("/", { Host: `localhost:${PORT}` })).status, 200);
  });
  await t.test("takes reports from the map, and gives the list to everyone", async () => {
    const JSONS = { "Content-Type": "application/json" }, spot = spotOf("irvona-branch", 4), id = "a".repeat(16), phone = "b".repeat(24);
    const report = JSON.stringify({ do: "report", id, phone, line: "irvona-branch", at: spot, kind: "tree", pass: "no", seen: new Date().toISOString().slice(0, 10) });
    const send = (text, headers = JSONS, to = "/reports/pa") => get(to, headers, "POST", text), list = async () => JSON.parse((await get("/reports/pa.json")).body).reports;
    assert.deepEqual(await list(), []);
    const taken = await send(report);
    assert.equal(taken.status, 200, taken.body);
    assert.match(taken.type, /application\/json/);
    assert.deepEqual((await list()).map((r) => [r.id, r.line, r.kind, r.pass]), [[id, "irvona-branch", "tree", "no"]]);
    // The browser's own name for the place of the page is fine, another site's is not.
    assert.equal((await send(report, { ...JSONS, Origin: `http://127.0.0.1:${PORT}` })).status, 200);
    for (const headers of [{ ...JSONS, Origin: "https://evil.example" }, { ...JSONS, Origin: "null" }, { "Content-Type": "text/plain" }, {}]) assert.equal((await send(report, headers)).status, 403, JSON.stringify(headers));
    assert.equal((await send(report, { ...JSONS, Host: "evil.example" })).status, 403);
    // Nonsense, far too much, a state that is not on the map, and other ways to ask.
    for (const text of ["", "{", "[]", "null", JSON.stringify({ do: "report" }), report.replace("tree", "other")]) assert.equal((await send(text)).status, 400, text);
    assert.equal((await send(report.padEnd(3000))).status, 413);
    assert.equal((await send(report, JSONS, "/reports/zz")).status, 404);
    assert.equal((await get("/reports/zz.json")).status, 404);
    assert.equal((await get("/reports/pa")).status, 405);
    assert.equal((await get("/reports/pa.json", {}, "DELETE")).status, 405);
    assert.equal((await get("/reports/pa.json", {}, "HEAD")).status, 200);
    assert.equal((await list()).length, 1);
    // Nothing of what the phone called itself, or of where it was, is in the list.
    assert.ok(!(await get("/reports/pa.json")).body.includes(phone));
    assert.ok(!(await get("/reports/pa.json")).body.includes("127.0.0.1"));
  });
});

// A spot on a line of the map.
function spotOf(id, mile) {
  globalThis.STATE = { id: "pa" };
  require("./load.js").load("measure.js", "data/pa/lines.js", "model.js");
  return globalThis.measure.spotAt(globalThis.model.routeOf(id), mile);
}
