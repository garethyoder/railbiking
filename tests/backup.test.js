"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
// What a phone keeps, without a phone.
const small = new Map(), big = new Map(), wipe = () => { small.clear(); big.clear(); };
window.store = {
  read: (key, usual) => (small.has(key) ? JSON.parse(small.get(key)) ?? usual : usual), write: (key, value) => { small.set(key, JSON.stringify(value)); return !window.full; },
  all: async () => [...big.values()], keys: async () => [...big.keys()], putAll: async (_, rows) => { for (const [key, value] of rows) big.set(key, value); },
};
load("measure.js", "record.js", "backup.js");
const { store, backup, rides } = window, file = (what) => new File([typeof what === "string" ? what : JSON.stringify(what)], "x.json"), ours = (what) => file({ kind: "railbike-mapper", way: 1, ...what });
const POINTS = [[-76.9, 41.5, 1500, 1000, 1], [-76.901, 41.501, 1510, 61000], [-76.902, 41.502, null, 121000]], LINE = "pa/irvona-branch";
const stop = { id: "s1", at: [-76.9, 41.5], mile: 3.2, night: true }, plan = { start: { at: [-76.9, 41.4], mile: 1 }, stops: [stop, { id: "s2", at: [-76.8, 41.5], mile: 5 }] };
const ride = { id: "r1", line: LINE, name: "Irvona Branch", practice: false, start: 1000, end: 121000, ...rides.sum(POINTS), points: POINTS };

test("what is saved in a file comes back on an empty phone, and opening it twice does no harm", async () => {
  wipe();
  const kept = { plans: { [LINE]: { ...plan, reached: 0 } }, turned: [LINE], speed: 8 };
  for (const [key, value] of Object.entries(kept)) store.write(key, value);
  big.set("r1", ride);
  let made = null;
  rides.send = async (f) => { made = f; };
  await backup.save();
  assert.match(made.name, /^Railbike-Mapper-\d{4}-\d\d-\d\d\.json$/);
  wipe();
  assert.deepEqual(await backup.open(made), { plans: 1, rides: 1 });
  for (const [key, value] of Object.entries(kept)) assert.deepEqual(store.read(key), value);
  assert.deepEqual(big.get("r1"), ride);
  assert.deepEqual(await backup.open(made), { plans: 0, rides: 0 });
  for (const [key, value] of Object.entries(kept)) assert.deepEqual(store.read(key), value);
});

test("a file adds to what is here, and changes none of it", async () => {
  wipe();
  const mine = { start: null, stops: [{ ...stop, mile: 9 }], reached: 1 };
  store.write("plans", { [LINE]: mine });
  store.write("speed", 5);
  assert.deepEqual(await backup.open(ours({ plans: { [LINE]: plan, "de/other-line": plan }, speed: 12 })), { plans: 1, rides: 0 });
  assert.deepEqual(store.read("plans")[LINE], mine);
  assert.equal(store.read("speed"), 5);
});

test("a file that is not ours, or damaged, does no harm", async () => {
  wipe();
  for (const bad of ["", "no", "[]", "null", "7", { kind: "other", way: 1 }]) await assert.rejects(backup.open(file(bad)), /not a file from this map/);
  await assert.rejects(backup.open(ours({ way: 2 })), /newer version/);
  assert.equal(small.size + big.size, 0);
  const odd = { plans: { "../../x": plan, "pa/a": { start: { at: ["a", 1], mile: 1 }, stops: [null, 5, { ...stop, at: [999, 0] }, { ...stop, mile: "3" }, { ...stop, id: { a: 1 } }, { ...stop, night: "yes", extra: "<b>" }] }, "pa/b": null, "pa/c": { stops: { length: 3 } } },
    turned: "pa/a", speed: 900, rides: [{ ...ride, points: POINTS.slice(1, 2) }, { ...ride, points: "x" }, null, { ...ride, line: "<b>", miles: 9999, points: [...POINTS, ["x", 1, 2, 3], [1, 2]] }] };
  assert.deepEqual(await backup.open(ours(odd)), { plans: 1, rides: 1 });
  assert.deepEqual(store.read("plans"), { "pa/a": { start: null, stops: [{ id: "s1", at: stop.at, mile: 3.2 }], reached: 0 } });
  assert.deepEqual(store.read("turned"), []);
  assert.equal(store.read("speed", null), null);
  assert.deepEqual(big.get("r1"), { ...ride, line: null });
  assert.equal((await backup.open(file('{"kind":"railbike-mapper","way":1,"plans":{"__proto__":{"stops":[]},"constructor":{"stops":[]}}}'))).plans, 0);
  window.full = true;
  await assert.rejects(backup.open(ours({ plans: { "pa/z": plan } })), /out of space/);
  window.full = false;
});

test("a ride has a gap where the phone was locked, and nothing in the gap counts", () => {
  const gap = [...POINTS.slice(0, 2), [-76.95, 41.55, 1500, 9e6, 1], [-76.951, 41.551, 1530, 9e6 + 60000]];
  assert.equal(rides.runs(gap).length, 2);
  const sum = rides.sum(gap);
  assert.ok(sum.miles < 0.25, `${sum.miles}`);
  assert.equal(sum.up, 40); // 10 feet before the gap and 30 after it, but not what lies between
  const text = rides.gpx({ name: 'A "ride" & <more>', points: gap });
  assert.equal(text.match(/<trkseg>/g).length, 2);
  assert.equal(text.match(/<trkpt/g).length, 4);
  assert.match(text, /<name>A &#34;ride&#34; &#38; &#60;more&#62;<\/name>/);
  assert.doesNotMatch(rides.gpx({ name: "x", points: POINTS }).split("41.502000")[1].split("</trkpt>")[0], /<ele>/);
});
