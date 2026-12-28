"use strict";
// The app's files are plain page scripts. This runs them the way a page would, but without a page.
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
globalThis.window = globalThis;
const root = path.join(__dirname, ".."), read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const load = (...files) => { for (const file of files) vm.runInThisContext(read(file), { filename: file }); };
// What load.js puts on the page for one state, and the states it knows. It wants a page, so it gets the little of one that it uses.
function page(state = "pa") {
  const files = [], box = { location: { hash: `#${state}` }, localStorage: { getItem: () => null }, document: { createElement: () => ({}), body: { append: (s) => files.push(s.src) } } };
  box.window = box;
  vm.runInNewContext(read("load.js"), box);
  return { files, states: box.STATES, state: box.STATE };
}
module.exports = { root, read, load, page };
