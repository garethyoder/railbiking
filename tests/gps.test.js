"use strict";
// Rides along the lines with a phone that is never quite sure where it is.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
globalThis.STATE = { id: "pa" };
load("data/pa/lines.js", "measure.js", "model.js", "ahead.js");
const { ahead, measure } = window, { lines, routeOf } = window.model;
const LINES = lines.filter((l) => l.miles.all >= 5 || (l.miles.rails ?? 0) >= 0.5);

test("readings 20 metres off do not make the mile jump, or turn the ride around", () => {
  let all = 0, jumps = 0, turns = 0, alarms = 0;
  for (const { id } of LINES) {
    const route = routeOf(id), way = ahead.ways(), off = ahead.strays();
    let last = null;
    for (let mile = 0, i = 0; mile < route.miles; mile += 0.02, i++) {
      const [lon, lat] = measure.spotAt(route, mile), spot = [lon + 0.00024 * Math.sin(i * 2.4), lat + 0.00018 * Math.cos(i * 2.4)], found = measure.mileAt(route, spot, last);
      last = found.mile;
      all++;
      if (Math.abs(last - mile) > 0.3) jumps++;
      if (way(last) < 0) turns++;
      if (off(found.metres, 20)) alarms++;
    }
  }
  console.log(`${LINES.length} lines, ${all} readings: ${jumps} jumps, ${turns} on the wrong way, ${alarms} false alarms`);
  assert.ok(jumps <= all / 1e4, `${jumps} of ${all}`);
  assert.ok(turns <= all / 1e3, `${turns} of ${all}`);
  assert.equal(alarms, 0);
});
