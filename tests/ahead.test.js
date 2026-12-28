"use strict";
// What ride mode and the plans say about what lies ahead.
const test = require("node:test"), assert = require("node:assert/strict");
const { load } = require("./load.js");
globalThis.STATE = { id: "pa" };
load("data/pa/lines.js", "data/pa/heights.js", "data/pa/points.js", "measure.js", "model.js", "ahead.js");
const { ahead, measure } = window, { lines, byId, pointsOf, routeOf, turn, turnMile } = window.model;
const near = (a, b, within, what) => assert.ok(Math.abs(a - b) <= within, `${what ?? ""} ${a} is not within ${within} of ${b}`);
const stopsOf = (id) => pointsOf.get(id).filter((p) => p.mile !== null).map((p) => ({ p, mile: turnMile(id, p.mile) })).sort((a, b) => a.mile - b.mile);

// A made-up line of ten miles: rails, a few feet of trail, rails, a mile with trains, no rails, rails again.
const part = (from, to, status) => ({ from, to, piece: { status } });
const ROUTE = { miles: 10, legs: [{ from: 0, to: 10, line: [[-77, 40], [-77, 40.1449]], reach: [0, 16098], heights: Array.from({ length: 201 }, (_, i) => 1000 + i) }], parts: [part(0, 2, "rails"), part(2, 2.01, "trail"), part(2.01, 5, "rails"), part(5, 6, "live"), part(6, 8, "bare"), part(8, 10, "rails")] };
const point = (mile, p) => ({ mile, p: { i: Math.round(mile * 100), ...p } });
const STOPS = [point(1, { kind: "crossing", name: "Mill Road", size: 1 }), point(3, { kind: "crossing", name: "Route 6", size: 0 }), point(3.5, { kind: "crossing", name: "Route 7", size: 0, how: "under" }), point(4, { kind: "removed", name: "", over: ["Mill Creek"] }), point(4.5, { kind: "brush", feet: 700, photo: "2022-06" }), point(9, { kind: "gate", what: "gate" })];

test("what is ahead depends on the way someone rides", () => {
  assert.deepEqual(ahead.next(1, 2, STOPS).map((s) => s.mile), [3, 3.5, 4, 4.5, 9]);
  assert.deepEqual(ahead.next(-1, 2, STOPS).map((s) => s.mile), [1]);
  assert.deepEqual(ahead.next(-1, 4.2, STOPS).map((s) => [s.mile, Math.round(s.ahead * 10) / 10]), [[4, 0.2], [3.5, 0.7], [3, 1.2], [1, 3.2]]);
  // Whoever stands at a bridge is there, and has not passed it.
  assert.equal(ahead.next(1, 4.02, STOPS)[0].ahead, 0);
  assert.equal(ahead.next(1, 4.05, STOPS)[0].mile, 4.5);
});

test("the track ahead is told in stretches, and a few feet of something else do not count", () => {
  assert.deepEqual(ahead.track(ROUTE, 1, 1).map((t) => [t.status, t.from, t.to]), [["rails", 0, 4], ["live", 4, 5], ["bare", 5, 7], ["rails", 7, 9]]);
  assert.deepEqual(ahead.track(ROUTE, -1, 9).map((t) => t.status), ["rails", "bare", "live", "rails"]);
  assert.equal(ahead.rails(ROUTE, 1, 1), 4);
  assert.equal(ahead.rails(ROUTE, -1, 1), 1);
  assert.equal(ahead.rails(ROUTE, 1, 7), null);
  // Trains always count, however short the stretch is.
  const short = { ...ROUTE, parts: [part(0, 5, "rails"), part(5, 5.01, "live"), part(5.01, 10, "rails")] };
  assert.deepEqual(ahead.track(short, 1, 0).map((t) => t.status), ["rails", "live", "rails"]);
});

test("the map speaks up a third of a mile before trouble, and says what is only an estimate", () => {
  const said = (way, mile, stops = STOPS) => ahead.warnings(ROUTE, way, mile, stops).map((w) => w.text);
  assert.deepEqual(said(1, 2.6), []);
  assert.deepEqual(said(1, 2.75), ["In 0.3 mi: Route 6, a main road"]);
  assert.deepEqual(said(1, 3.45), [], "a road that goes over the line is no trouble");
  assert.deepEqual(said(1, 3.9), ["In 550 ft: The bridge over Mill Creek is gone"]);
  assert.deepEqual(said(1, 4), ["Here: The bridge over Mill Creek is gone"]);
  assert.deepEqual(said(1, 4.4), [], "brush is in the list, but no reason to stop someone");
  assert.deepEqual(said(1, 4.8), ["In 0.2 mi: trains may run on this track. Stop before it."]);
  assert.deepEqual(said(1, 5.5), ["Trains may run on this track. Get off it."]);
  assert.deepEqual(said(-1, 6.2), ["In 0.2 mi: trains may run on this track. Stop before it."]);
  assert.deepEqual(said(1, 8.9), ["In 550 ft: Gate across the line"]);
  assert.match(said(1, 8.9, [point(9, { kind: "gap", name: "Mill Creek", drop: 20, wide: 90 })])[0], /No bridge found over Mill Creek \(estimate\)/);
  assert.ok(ahead.warnings(ROUTE, 1, 4, STOPS)[0].grave && !ahead.warnings(ROUTE, 1, 2.8, STOPS)[0].grave);
});

test("on every line, trains are announced before someone gets there, from both sides", () => {
  let seen = 0;
  for (const { id } of lines.filter((l) => (l.miles.live ?? 0) > 0.1 && (l.miles.rails ?? 0) > 0.1)) for (const way of [1, -1]) {
    const route = routeOf(id);
    for (const [i, { from, to, piece }] of route.parts.entries()) {
      const before = route.parts[i - way]; // what someone rides on just before
      if (piece.status !== "live" || !before || before.piece.status === "live") continue;
      const edge = way > 0 ? from : to, mile = Math.min(Math.max(edge - way * 0.2, 0), route.miles);
      assert.ok(ahead.warnings(route, way, mile, []).some((w) => w.key === "live"), `${id} at mile ${mile}`);
      seen++;
    }
  }
  assert.ok(seen > 20);
});

test("a part of a plan adds up, in both directions", () => {
  const there = ahead.part(ROUTE, 1, 9, STOPS, 6), back = ahead.part(ROUTE, 9, 1, STOPS, 6);
  near(there.miles, 8, 1e-9); near(there.hours, 8 / 6, 1e-9);
  assert.equal(there.up, 160); assert.equal(back.up, 0);
  near(there.left.rails, 4.99, 1e-9); near(there.left.live, 1, 1e-9); near(there.left.bare, 2, 1e-9);
  assert.deepEqual([there.sure.length, there.guesses, there.main], [2, 1, 1]);
  assert.deepEqual([back.sure.length, back.guesses, back.main], [2, 1, 1]);
});

test("a part of a real line agrees with the line's own page", () => {
  const id = "irvona-branch", route = routeOf(id), stops = stopsOf(id), all = ahead.part(route, 0, route.miles, stops, 6);
  near(Object.values(all.left).reduce((a, b) => a + b, 0), route.miles, 1e-6);
  near(all.up, measure.ground(route, 0, route.miles).up, 1e-9);
  assert.equal(all.sure.length + all.guesses, stops.filter(ahead.isTrouble).length);
  // Turned around, the same places are at the mirrored miles.
  const first = ahead.next(1, 5, stops)[0];
  turn(id);
  const last = ahead.next(-1, routeOf(id).miles - 5, stopsOf(id))[0];
  assert.equal(last.p.i, first.p.i);
  near(last.ahead, first.ahead, 1e-6);
  turn(id);
});

test("distances and times are short to read", () => {
  assert.deepEqual([0.01, 0.035, 0.1, 0.19, 0.5, 12.34].map(ahead.far), ["Here", "200 ft", "550 ft", "0.2 mi", "0.5 mi", "12.3 mi"]);
  assert.deepEqual([0.01, 0.5, 1, 2.26].map((hours) => ahead.time(hours)), ["5 min", "30 min", "1 h", "2 h 15 min"]);
  assert.deepEqual([0, 0.03, 1, 2.26].map((hours) => ahead.time(hours, true)), ["0 min", "2 min", "1 h", "2 h 16 min"]);
});

test("one bad reading does not raise the alarm, and a poor signal counts for less", () => {
  const off = ahead.strays();
  assert.equal(off(200, 10), false);
  assert.equal(off(20, 10), false);
  for (const want of [false, false, true]) assert.equal(off(200, 10), want);
  assert.equal(off(20, 10), true);
  assert.equal(off(20, 10), false);
  for (let i = 0; i < 5; i++) assert.equal(off(200, 300), false);
});

test("the way someone rides is found from how they move, and a wandering position does not change it", () => {
  const way = ahead.ways();
  assert.deepEqual([5, 5.01, 5.02, 5.04].map(way), [0, 0, 0, 0]);
  assert.equal(way(5.06), 1);
  assert.deepEqual([5.2, 5.17, 5.21, 5.16].map(way), [1, 1, 1, 1]);
  assert.deepEqual([5.15, 5.1].map(way), [-1, -1]);
  way.set(1);
  assert.equal(way(5.08), 1);
  assert.equal(way(5.02), -1);
});

test("turning goes the short way around", () => {
  assert.equal(ahead.turnFrom(350, 10), 20);
  assert.equal(ahead.turnFrom(10, 350), -20);
  near(ahead.toward(350, 10, 0.5), 0, 1e-9);
});
