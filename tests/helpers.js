"use strict";
const zlib = require("node:zlib"), { expect } = require("@playwright/test");
// Plain tiles, so that the tests do not ask the public map servers for anything.
function png(r, g, b) {
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(256); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: 256 }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(256).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}
const GROUND = png(129, 200, 0), PAPER = png(214, 226, 200), LINE = "irvona-branch";

// Opens the map, with a line's page if there is an id. Gives back every error that the page runs into from then on.
// All tests share one list of reports, so the page only gets to see it if the test is about reports.
async function open(page, { id = LINE, path = "./", reports = false } = {}) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|access control|due to|ERR_/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([ground, paper, shared]) => {
    const real = window.fetch, bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    window.noService = localStorage.getItem("no-service") === "1";
    window.asked = []; // every address outside of the site that the page asks for
    window.fetch = async (to, set) => {
      const url = String(to?.url ?? to);
      if (/reports\//.test(url)) {
        if (window.noService) throw new TypeError("Failed to fetch");
        if (!shared) return new Response('{"reports":[]}');
      }
      if (!/^https:/.test(url)) return real(to, set);
      window.asked.push(new URL(url).host);
      await new Promise((done) => setTimeout(done, 5));
      set?.signal?.throwIfAborted();
      if (window.noService) throw new TypeError("Failed to fetch");
      return new Response(bytes(/amazonaws/.test(url) ? ground : paper));
    };
  }, [...[GROUND, PAPER].map((b) => b.toString("base64")), reports]);
  await page.goto(path + (id ? `#pa/${id}` : ""));
  await page.waitForFunction(() => window.app?.rider);
  return errors;
}
// Waits until the map is at rest, with its signs drawn. A map that has everything it needs can still be placing them.
const idle = (page) => page.evaluate(() => new Promise((done) => { app.map.once("idle", () => done()); app.map.triggerRepaint(); }));
// Where a place is on the screen.
const onScreen = (page, at) => page.evaluate((lnglat) => { const { x, y } = app.map.project(lnglat), box = app.map.getContainer().getBoundingClientRect(); return { x: x + box.left, y: y + box.top }; }, at);
// Opens the page again. WebKit calls it an error when a page goes away while the map is still loading, so that comes first.
async function reload(page) {
  await page.waitForFunction(() => app.map.loaded());
  await page.reload();
  await page.waitForFunction(() => window.app?.rider);
}
// With or without a connection, for the page's own requests.
const service = (page, on) => page.evaluate((yes) => { window.noService = !yes; localStorage.setItem("no-service", yes ? "0" : "1"); }, on);
// Where someone is, some metres to the side of a mile.
async function stand(page, mile, aside = 0, accuracy = 8) {
  const spot = await page.evaluate(([m, off]) => { const [lon, lat] = measure.spotAt(app.page.about(app.rider.id ?? app.state.selected).route, m); return { longitude: lon + off / 85000, latitude: lat }; }, [mile, aside]);
  await page.context().setGeolocation({ ...spot, accuracy });
}
const tile = (page, name) => page.locator(".tile", { hasText: name }).locator("b");
async function startRide(page, mile) {
  await stand(page, mile);
  await page.click('#tabs [data-tab="ride"]');
  await page.getByRole("button", { name: /^Start: / }).click();
  await expect(page.locator(".tile")).toHaveCount(3);
}
// A mile to report about. Every test has five miles of the line for itself, because all of them share one list of reports.
// The next time that the same test runs, its spot is a little before the last one, so that the old one is not in the way.
const spotFor = (info, n) => n * 5 + 0.92 - (info.project.name === "iphone" ? 0.1 : 0) - (info.repeatEachIndex + info.retry) * 0.2;
// What the page of the line says about a report at a mile.
const reported = (page, mile) => page.locator("#line-body .places button", { hasText: "Seen on" }).filter({ hasText: new RegExp(`Mile ${mile.toFixed(1).replace(".0", "").replace(".", "\\.")}\\.(?!\\d)`) });
// What someone else has sent before. Gives back the number of the report.
async function sent(page, mile, more = {}) {
  return page.evaluate(async ([m, set]) => {
    const random = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (v) => "abcdefghijklmnopqrstuvwxyz234567"[v % 32]).join(""), id = random(16);
    const what = { do: "report", id, phone: random(24), line: app.state.selected, at: measure.spotAt(app.page.about(app.state.selected).route, m), kind: "tree", pass: "no", ...set };
    await fetch("reports/pa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(what) });
    await app.reports.look();
    return id;
  }, [mile, more]);
}
async function fillReport(page, kind, pass) {
  await page.locator("#report-kinds .choice", { hasText: kind }).click();
  await page.locator("#report .three .choice").filter({ hasText: new RegExp(`^\\s*${pass}\\s*$`) }).click();
  await page.locator("#report").getByRole("button", { name: "Send" }).click();
}
module.exports = { open, reload, idle, onScreen, service, stand, tile, startRide, spotFor, reported, sent, fillReport, LINE };
