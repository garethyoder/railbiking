"use strict";
// The lines of a state, out of the same files that the page has. A report has to be about a spot on one of them.
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.join(__dirname, "../.."), NEAR = 100; // metres: the map data may have moved a little since a phone got it
const states = fs.readdirSync(path.join(root, "data")).filter((name) => /^[a-z]{2}$/.test(name) && fs.existsSync(path.join(root, "data", name, "lines.js")));

const loaded = new Map();
function linesOf(state) {
  if (!loaded.has(state)) {
    const box = {};
    box.window = box;
    vm.createContext(box);
    for (const file of ["measure.js", `data/${state}/lines.js`]) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), box);
    const { unpack, nearest } = box.measure, lines = new Map(box.RAIL_LINES[state].lines.map((line) => [line.id, { name: line.name, pieces: line.pieces.map(([, , shape]) => unpack(shape)) }]));
    loaded.set(state, { lines, near: (id, spot) => nearest(lines.get(id).pieces, spot).metres <= NEAR });
  }
  return loaded.get(state);
}
// The line that a spot is on: the one that the phone names, or another if that one has a new id by now. Null if there is none.
function lineAt(state, id, spot) {
  const { lines, near } = linesOf(state);
  if (lines.has(id) && near(id, spot)) return id;
  return [...lines.keys()].find((other) => near(other, spot)) ?? null;
}
module.exports = { states, lineAt, nameOf: (state, id) => linesOf(state).lines.get(id)?.name ?? id };
