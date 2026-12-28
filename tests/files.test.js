"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { root, read, page } = require("./load.js");

test("the version on the page is the newest one in the changelog", () => {
  const listed = [...read("CHANGELOG.md").matchAll(/^## (\S+) - (\S+)$/gm)], numbers = listed.map(([, v]) => v);
  assert.ok(numbers.length > 0);
  for (const [, version, date] of listed) { assert.match(version, /^\d+\.\d+\.\d+$/); assert.match(date, /^\d{4}-\d\d-\d\d$/); }
  assert.equal(read("settings.js").match(/VERSION = "([^"]+)"/)[1], numbers[0]);
  const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
  for (let i = 1; i < numbers.length; i++) assert.ok(newer(numbers[i - 1], numbers[i]), `${numbers[i - 1]} stands above ${numbers[i]}`);
});

test("everything the page loads exists, for every state", () => {
  const html = read("index.html"), named = [...html.matchAll(/<(?:script src|link rel="[^"]+"(?: type="[^"]+")? href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(named.includes("load.js") && named.includes("style.css"));
  for (const { id } of page().states) for (const file of [...named, ...page(id).files]) assert.ok(fs.existsSync(path.join(root, file)), `${file} does not exist`);
});

test("no script of the app is left out", () => {
  const used = [...page().files, "load.js", "sw.js"];
  for (const file of fs.readdirSync(root).filter((f) => f.endsWith(".js") && f !== "playwright.config.js")) assert.ok(used.includes(file), `load.js does not load ${file}`);
});

test("the phone keeps every file that the map is made of", () => {
  const kept = vm.runInNewContext(`${read("sw.js").match(/const APP = \[[^\]]+\]/)[0].replace("const APP =", "")}`), { files } = page("pa"), icons = JSON.parse(read("manifest.webmanifest")).icons.map((i) => i.src);
  const named = [...read("index.html").matchAll(/(?:href|src)="((?!https?:|#)[^"]+)"/g)].map((m) => m[1]);
  const wanted = new Set(["./", ...named, ...icons, ...files.filter((f) => !f.startsWith("data/pa/"))]);
  assert.deepEqual([...kept].sort(), [...wanted].sort());
  // Of a state it keeps the files that load.js asks for.
  assert.deepEqual(files.filter((f) => f.startsWith("data/pa/")).sort(), JSON.parse(read("sw.js").match(/\["lines"[^\]]+\]/)[0]).map((name) => `data/pa/${name}.js`).sort());
});

test("no file of the project has a private address or path in it", () => {
  const skip = new Set(["node_modules", ".git", "cache", "kept", "vendor", "__pycache__", "test-results", "playwright-report", ".idea", "data"]), files = [];
  const walk = (dir) => { for (const f of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) if (!skip.has(f.name)) { if (f.isDirectory()) walk(path.join(dir, f.name)); else files.push(path.join(dir, f.name)); } };
  walk("");
  for (const file of files.filter((f) => /\.(js|py|md|html|css|json|svg|webmanifest)$/.test(f))) {
    const text = read(file).replace(/noreply@anthropic\.com|[\w+]+@users\.noreply\.github\.com/g, "");
    assert.doesNotMatch(text, /[\w.+-]+@(?!playwright\b)[\w-]+\.(com|net|org|edu|gov)\b/i, `${file} has an email address in it`);
    assert.doesNotMatch(text, /C:\\\\?Users\\\\?\w|\/Users\/\w|\/home\/\w|AKIA[A-Z0-9]{16}/, `${file} has a path or a key of a computer in it`);
  }
});
