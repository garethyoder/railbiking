"use strict";
// Checks the data files of every state: what they say has to fit together, whatever the sources said.
const test = require("node:test"), assert = require("node:assert/strict");
const { load, page } = require("./load.js");
const { states } = page();
load("measure.js");
for (const { id } of states) load(...["lines", "places", "heights", "points"].map((f) => `data/${id}/${f}.js`));
const { unpack, numbers, metresBetween: metres } = window.measure;
const size = (line) => line.slice(1).reduce((sum, p, i) => sum + metres(line[i], p), 0) / 1609.344;
const STATUS = ["rails", "live", "bare", "trail", "gone"];

for (const { id: state, box: [west, south, east, north] } of states) {
  const { lines, date } = RAIL_LINES[state], heights = RAIL_HEIGHTS[state], marks = RAIL_POINTS[state], byId = new Map(lines.map((l) => [l.id, l]));
  const sum = (pieces) => pieces.reduce((s, p) => s + p[1], 0), main = (l) => l.pieces.slice(0, l.legs.reduce((a, b) => a + b, 0));

  test(`${state}: every line has its own address, a name and a place`, () => {
    assert.match(date, /^\d{4}-\d\d-\d\d$/);
    assert.equal(byId.size, lines.length);
    for (const l of lines) {
      assert.match(l.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
      assert.ok(l.name?.trim() && l.counties?.length, l.id);
      assert.ok(l.legs.length && l.legs.every((n) => n > 0) && main(l).length <= l.pieces.length, l.id);
    }
  });

  test(`${state}: every piece has one status, a source with its date, and the length of its shape`, () => {
    for (const l of lines) for (const [status, miles, shape, more] of l.pieces) {
      assert.ok(STATUS.includes(status), `${l.id}: ${status}`);
      assert.ok(more.from === "fra" || more.from === "1996" || (more.year >= 2004 && more.year <= Number(date.slice(0, 4))), `${l.id} does not say where a piece is from`);
      const line = unpack(shape);
      assert.ok(line.length > 1 && line.every(([x, y]) => x > west - 1 && x < east + 1 && y > south - 1 && y < north + 1), l.id);
      assert.ok(Math.abs(size(line) - miles) < 0.02 + miles * 0.02, `${l.id}: ${miles} miles, but its shape has ${size(line)}`);
    }
  });

  test(`${state}: the pieces of a route follow one another`, () => {
    for (const l of lines) {
      let n = 0;
      for (const count of l.legs) {
        for (let i = n + 1; i < n + count; i++) assert.ok(metres(unpack(l.pieces[i - 1][2]).at(-1), unpack(l.pieces[i][2])[0]) < 3, `${l.id}: a gap inside a leg`);
        n += count;
      }
    }
  });

  test(`${state}: no stretch of track is on the map twice`, () => {
    const seen = new Map();
    let twice = 0, all = 0;
    for (const l of lines) for (const [, miles, shape] of l.pieces) {
      all += miles;
      if (miles > 0.05) { if (seen.has(shape)) { twice += miles; } seen.set(shape, l.id); }
    }
    assert.ok(twice < 0.001, `${twice} of ${all} miles`);
  });

  test(`${state}: the inventory's own words about people and land stay out`, () => {
    const OWNERS = new Set(["Conrail", "Conrail and others", "Penn Central", "CSX", "private owners", "the state", "the federal government", "a power or gas company", "a trail group or land trust", "a county, a town or their authority", "a railroad", "a company"]);
    const TAKEN = new Set(["buildings", "farm land", "roads or parking", "pipes or power lines", "mining or logging", "gates or fences", "water"]);
    const FIELDS = new Set(["line", "company", "from", "to", "last", "approved", "docket", "removed", "owner", "taken", "bridges", "track"]);
    for (const l of lines) for (const r of l.records ?? []) {
      for (const k of Object.keys(r)) assert.ok(FIELDS.has(k), `${l.id}: ${k}`);
      assert.ok(!r.owner || OWNERS.has(r.owner), `${l.id}: owner ${r.owner}`);
      for (const t of r.taken ?? []) assert.ok(TAKEN.has(t), `${l.id}: ${t}`);
      for (const k of ["last", "approved", "removed"]) assert.ok(!r[k] || /^1[89]\d\d$/.test(r[k]), `${l.id}: ${k} ${r[k]}`);
      assert.ok(!r.bridges || ["unsafe", "missing", "there"].includes(r.bridges));
      assert.ok(!r.track || ["in", "out"].includes(r.track));
    }
  });

  test(`${state}: heights belong to a line, one row per leg, and a train could climb them`, () => {
    let steep = 0, all = 0;
    for (const [id, legs] of Object.entries(heights)) {
      const l = byId.get(id);
      assert.ok(l, `heights for ${id}, which is no line`);
      assert.equal(legs.length, l.legs.length, id);
      let n = 0;
      for (const [i, count] of l.legs.entries()) {
        const feet = numbers(legs[i]), miles = sum(l.pieces.slice(n, n + count)), each = miles / (feet.length - 1);
        n += count;
        assert.ok(feet.length > 1 && feet.every((f) => f > -100 && f < 15000), id);
        assert.ok(Math.abs(each - 0.05) < 0.03 || feet.length <= 3, `${id}: a height every ${each} miles`);
        for (let k = 10; k < feet.length; k += 10) { all++; if (Math.abs(feet[k] - feet[k - 10]) / (each * 10 * 5280) > 0.06) steep++; }
      }
    }
    assert.ok(steep / all < 0.03, `${steep} of ${all} half miles climb more than 6%`);
    for (const l of lines) if (sum(l.pieces) >= 1 && sum(main(l)) >= 0.55) assert.ok(heights[l.id], `${l.id} has no heights`);
  });

  test(`${state}: every point lies on its line, at the mile it says`, () => {
    const KINDS = ["trestle", "bridge", "removed", "tunnel", "crossing", "join", "gate", "noted", "gap", "break", "slope", "brush"], routes = new Map();
    for (const [kind, lon, lat, n, mile, name, more] of marks.points) {
      const id = marks.lines[n], l = byId.get(id);
      assert.ok(KINDS.includes(kind) && l, `${kind} on ${id}`);
      assert.equal(typeof name, "string");
      if (mile === null) { assert.ok(STATUS.includes(more.on), `${kind} beside ${id} has no status`); continue; }
      if (!routes.has(id)) routes.set(id, measure.route({ ...l, legs: l.legs, pieces: l.pieces.map(([status, miles, shape]) => ({ status, miles, line: unpack(shape) })) }, null));
      const route = routes.get(id);
      assert.ok(mile >= 0 && mile <= route.miles + 0.05, `${kind} at mile ${mile} of ${route.miles} on ${id}`);
      // Miles are rounded, and where a line has a gap, both sides of it are at the same mile.
      const far = Math.min(...[-0.01, 0, 0.01].map((d) => metres(measure.spotAt(route, Math.min(Math.max(mile + d, 0), route.miles)), [lon, lat])));
      // The place of a break is in the middle of it.
      assert.ok(far < (more.feet && (kind === "break" || kind === "join") ? more.feet * 0.3048 : 60), `${kind} ${name} is ${Math.round(far)} metres from mile ${mile} of ${id}`);
    }
  });

  test(`${state}: a trestle is only called one if a source does, and every estimate says how big it is`, () => {
    for (const [kind, , , n, , name, more] of marks.points) {
      const where = `${kind} ${name} on ${marks.lines[n]}`;
      if (kind === "gap") assert.ok(more.drop >= 9 && more.wide > 0, where);
      if (kind === "break") assert.ok(more.feet >= 490, where);
      if (kind === "slope") assert.ok(more.rise >= 50 && more.feet > 0, where);
      if (kind === "brush") assert.match(more.photo, /^\d{4}-\d\d$/, where);
      if (kind === "gate") assert.ok(["gate", "fence", "posts", "block", "end", "derail"].includes(more.what), where);
      if (kind === "noted") assert.ok(["closed", "washed", "fallen", "overgrown", "blocked"].includes(more.what), where);
      if (/trestle/i.test(name)) assert.notEqual(kind, "bridge", where);
    }
    for (const t of marks.tours) { assert.ok(t.name && t.where && t.about && /^https:\/\//.test(t.link)); assert.ok(t.at[0] > west && t.at[0] < east && t.at[1] > south && t.at[1] < north); }
  });

  test(`${state}: there are towns and counties to find one's way`, () => {
    const { towns, counties, borders } = RAIL_PLACES[state];
    assert.ok(towns.length > 100 && counties.length > 2 && borders.length > 2);
    for (const [name, lon, lat, size] of towns) assert.ok(name && lon > west - 1 && lon < east + 1 && lat > south - 1 && lat < north + 1 && size >= 0 && size <= 4, name);
  });
}
