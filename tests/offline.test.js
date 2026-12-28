"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { load, page } = require("./load.js");
globalThis.STATE = page("pa").state;
load("data/pa/lines.js", "measure.js", "model.js", "offline.js");
const { offline } = window, { byId, lines, keyOf, turn } = window.model;
const at = ([lon, lat], z) => [Math.floor(((lon + 180) / 360) * 2 ** z), Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z)];
const pack = (id, part = null, maps = ["topo", "terrain"]) => ({ line: keyOf(id), part, maps });

test("a saved map has no holes from the line to the edge of its strip", () => {
  const shapes = byId.get("irvona-branch").pieces.map((p) => p.line), all = new Set(offline.tilesFor(shapes, ["topo"]));
  for (const line of shapes) for (let n = 0; n < line.length; n += 5) for (const z of [5, 8, 12, 15, 16]) for (let dx = -700; dx <= 700; dx += 350) for (let dy = -700; dy <= 700; dy += 350) {
    const [x, y] = at([line[n][0] + dx / 85000, line[n][1] + dy / 111100], z);
    assert.ok(all.has(`topo/${z}/${x}/${y}`), `${z}/${x}/${y}`);
  }
});

test("the terrain stops at its last level, and a stretch is smaller than the whole line", () => {
  const id = "irvona-branch", whole = offline.tilesOf(pack(id)), part = offline.tilesOf(pack(id, [5, 10]));
  assert.ok(whole.every((key) => !/^terrain\/1[3-9]/.test(key)));
  assert.ok(part.length < whole.length / 2);
  const all = new Set(whole);
  assert.ok(part.every((key) => all.has(key)));
});

test("a saved stretch stays where it is on the ground when the line is turned around", () => {
  const id = "irvona-branch", before = offline.tilesFor(window.measure.between(window.model.routeOf(id), 5, 10), ["topo"]).sort();
  assert.equal(offline.partName(pack(id, [5, 10])), "Mile 5 to 10");
  turn(id);
  const fresh = offline.tilesOf(pack(id, [5, 10], ["topo"])).sort(), name = offline.partName(pack(id, [5, 10]));
  turn(id);
  // The strip is cut at the same places, give or take a tile at its ends.
  const other = new Set(before), odd = fresh.filter((key) => !other.has(key)).length + before.length - fresh.filter((key) => other.has(key)).length;
  assert.ok(odd <= before.length * 0.02, `${odd} of ${before.length}`);
  assert.notEqual(name, "Mile 5 to 10");
});

test("how big the maps are", () => {
  for (const id of [...lines].sort((a, b) => (b.miles.rails ?? 0) - (a.miles.rails ?? 0)).slice(0, 3).map((l) => l.id).concat("great-allegheny-passage")) {
    const start = performance.now(), size = (maps) => offline.sizeOf(offline.tilesOf(pack(id, null, maps))) / 1048576, a = size(["topo", "terrain"]), b = size(["topo", "terrain", "satellite"]);
    console.log(`${id}: ${a.toFixed(0)} MB, satellite ${(b - a).toFixed(0)} MB more, ${(performance.now() - start).toFixed(0)} ms, ${offline.tilesOf(pack(id)).length} tiles`);
    assert.ok(a > 1 && b < 1200);
  }
});
