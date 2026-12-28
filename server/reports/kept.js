"use strict";
// Where the reports of a state are kept. Each state has two files: one with everything, which nobody gets to see, and one
// in `open` for everyone.
const fs = require("node:fs/promises"), path = require("node:path");
const NONE = { reports: [] };

function folder(dir) {
  const file = (state) => path.join(dir, `${state}.json`), openFile = (state) => path.join(dir, "open", `${state}.json`);
  // A file that is not there yet is empty. One that is damaged stops everything, so that nothing gets written over it.
  const load = async (name) => { try { return JSON.parse(await fs.readFile(name, "utf8")); } catch (error) { if (error.code === "ENOENT") return structuredClone(NONE); throw error; } };
  // Under another name first, so that a computer that goes off in the middle of it does not leave half a file.
  async function save(name, what) {
    await fs.mkdir(path.dirname(name), { recursive: true });
    await fs.writeFile(`${name}.new`, JSON.stringify(what));
    await fs.rename(`${name}.new`, name);
  }
  return { read: (state) => load(file(state)), open: (state) => load(openFile(state)), async write(state, all, open) { await save(file(state), all); await save(openFile(state), open); } };
}
// For tests: gone when the program ends.
function memory() {
  const all = new Map(), open = new Map(), copy = (from, state) => structuredClone(from.get(state) ?? NONE);
  return { read: async (state) => copy(all, state), open: async (state) => copy(open, state), async write(state, a, b) { all.set(state, structuredClone(a)); open.set(state, structuredClone(b)); } };
}
module.exports = { folder, memory };
