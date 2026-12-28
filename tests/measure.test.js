"use strict";
// The sums behind the page: miles, places and heights along a line, and what it says about them.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
globalThis.STATE = { id: "pa" };
load("data/pa/lines.js", "data/pa/heights.js", "data/pa/points.js", "data/pa/places.js", "measure.js", "model.js");
const { route, spotAt, mileAt, heightAt, partAt, climb, ground, between, bearing, metresBetween: metres } = window.measure;
const { lines, points, routeOf, turn, turnMile, tell, KINDS, STATUS, ORDER, pointsOf } = window.model;

// Two legs of a line that runs north along one meridian: one mile, a gap, and two miles more.
const MILE = 1609.344 / 111100, straight = (from, miles) => ({ status: "rails", miles, line: [[-77, from], [-77, from + (miles * MILE) / 2], [-77, from + miles * MILE]] });
const LINE = { legs: [1, 2], pieces: [straight(40, 1), straight(41, 1), { ...straight(41 + MILE, 1), status: "bare" }] }, FEET = [[100, 150, 200], [300, 200, 100, 100, 100]];

test("miles run on over a gap, and a turned line counts from its other end", () => {
  const there = route(LINE, FEET), back = route(LINE, FEET, true);
  assert.equal(there.miles, 3);
  assert.equal(there.legs.length, 2);
  for (const mile of [0, 0.4, 0.99, 1.01, 1.7, 2.5, 3]) {
    assert.ok(metres(spotAt(there, mile), spotAt(back, 3 - mile)) < 1, `mile ${mile}`);
    assert.ok(Math.abs(mileAt(there, spotAt(there, mile)).mile - mile) < 0.001);
    assert.ok(Math.abs(heightAt(there, mile) - heightAt(back, 3 - mile)) < 0.01);
  }
  assert.equal(partAt(there, 2.5).piece.status, "bare");
  assert.equal(partAt(back, 0.5).piece.status, "bare");
});

test("climbs and drops leave out small bumps, and turn around with the line", () => {
  assert.deepEqual(climb([100, 105, 100, 200, 195, 300]), { up: 200, down: 0 });
  assert.deepEqual(climb([300, 195, 200, 100, 105, 100]), { up: 0, down: 200 });
  const g = ground(route(LINE, FEET), 0, 3);
  assert.deepEqual([g.up, g.down, g.low, g.high], [100, 200, 100, 300]);
});

test("a stretch is cut out leg by leg, and directions are right", () => {
  const parts = between(route(LINE, FEET), 0.5, 1.5);
  assert.equal(parts.length, 2);
  assert.ok(Math.abs(parts[0][0][1] - (40 + MILE / 2)) < 1e-6);
  assert.ok(Math.abs(bearing([-77, 40], [-76.99, 40]) - 90) < 0.01);
  assert.ok(Math.abs(bearing([-77, 40], [-77, 39.9]) - 180) < 0.01);
});

test("every point can be told in words", () => {
  for (const p of points) {
    const { title, said } = tell(p), text = [title, ...said].join(" | ");
    assert.ok(title && said.every((s) => typeof s === "string" && s), `${p.kind} on ${p.line} at mile ${p.mile}`);
    assert.doesNotMatch(text, /undefined|NaN|null|\[object|  /, `${p.kind} on ${p.line} at mile ${p.mile}`);
    assert.ok(KINDS[p.kind]);
    if (p.line) assert.ok(STATUS[p.status], `${p.kind} on ${p.line} has no status`);
  }
});

test("nothing on the page says that a line may be ridden", () => {
  const words = [...Object.values(STATUS).flatMap((s) => [s.name, s.more, s.means]), ...Object.values(KINDS).flatMap((k) => [k.name, k.many]), ...points.flatMap((p) => tell(p).said)].join("\n");
  assert.doesNotMatch(words, /\b(legal|allowed|rideable|open to|you (can|may) ride|safe to)\b/i);
});

test("the points of a line stay in place when it is turned around", () => {
  const line = lines.find((l) => l.id === "irvona-branch"), some = pointsOf.get(line.id).filter((p) => p.mile !== null);
  assert.ok(some.length > 20);
  turn(line.id);
  for (const p of some) assert.ok(metres(spotAt(routeOf(line.id), turnMile(line.id, p.mile)), p.at) < 80 || p.kind === "break" || p.kind === "join", `${p.kind} at mile ${p.mile}`);
  turn(line.id);
});

test("the miles of a line add up, and its kinds are known", () => {
  for (const l of lines) {
    assert.ok(Math.abs(ORDER.reduce((sum, s) => sum + (l.miles[s] ?? 0), 0) - l.miles.all) < 0.001, l.id);
    assert.ok(routeOf(l.id).miles <= l.miles.all + 0.001, l.id);
  }
});
