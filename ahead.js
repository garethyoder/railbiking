"use strict";
// What lies ahead of someone on a line: trouble, roads, trains, the end of the rails, and the parts of a plan.
// Nothing here touches the page, the map or the phone, so that all of it can be tested on its own.
window.ahead = (() => {
  const { ground } = window.measure, { KINDS, tell, mark } = window.model;
  const HERE = 0.03; // miles: anything this close counts as being here, not as behind
  const OFF = 75; // metres: the mapped line and the phone can each be wrong by this much under trees
  const WARN = 0.3; // miles before a danger that the map speaks up

  // Someone rides toward higher miles, which is way 1, or back, which is way -1. What is behind them is negative.
  const distance = (way, from, to) => (to - from) * way;
  const next = (way, mile, stops) => stops.map((s) => ({ ...s, ahead: distance(way, mile, s.mile) })).filter((s) => s.ahead >= -HERE)
    .map((s) => ({ ...s, ahead: Math.max(0, s.ahead) })).sort((a, b) => a.ahead - b.ahead);

  const guess = ({ p }) => Boolean(KINDS[p.kind].guess);
  const TROUBLE = new Set(["report", "removed", "noted", "gate", "gap", "break", "slope", "brush"]);
  // Track in use can also lie between two parts of a line. Then it has a length.
  const isTrouble = ({ p }) => TROUBLE.has(p.kind) || Boolean(p.noted) || (p.kind === "join" && Boolean(p.feet));
  const isRoad = ({ p }) => p.kind === "crossing" && !p.how;
  const isWork = ({ p }) => ["bridge", "trestle", "tunnel"].includes(p.kind);

  // What is left of the track from here on, as stretches in riding order. `from` and `to` say how far ahead they are.
  // A few feet of something else in between do not count, unless trains may run there.
  function track(route, way, mile) {
    const out = [];
    for (const { from, to, piece: { status } } of way > 0 ? route.parts : [...route.parts].reverse()) {
      const a = Math.max(0, distance(way, mile, way > 0 ? from : to)), b = distance(way, mile, way > 0 ? to : from), last = out[out.length - 1];
      if (b <= 0) continue;
      if (last && (last.status === status || (status !== "live" && b - a < HERE))) last.to = b; else out.push({ status, from: a, to: b });
    }
    return out;
  }
  // How far the rails go on from here without a break, or null where there are none.
  const rails = (route, way, mile) => { const [here] = track(route, way, mile); return here?.status === "rails" ? here.to : null; };

  // A distance to read at a glance.
  const far = (miles) => (miles < HERE ? "Here" : miles < 0.19 ? `${Math.max(50, Math.round((miles * 5280) / 50) * 50)} ft` : `${miles.toFixed(1)} mi`);
  // Hours in words. An estimate goes in steps of five minutes, and what was measured to the minute.
  const time = (hours, measured = false) => { const all = measured ? Math.round(hours * 60) : Math.max(5, Math.round(hours * 12) * 5), whole = Math.floor(all / 60), rest = all % 60; return [whole && `${whole} h`, rest && `${rest} min`].filter(Boolean).join(" ") || "0 min"; };

  // What someone has to know now: trains, and whatever can stop or hurt them in the next third of a mile. The closest is first.
  function warnings(route, way, mile, stops) {
    const out = [], when = (miles) => (miles < HERE ? "Here" : `In ${far(miles)}`);
    const live = track(route, way, mile).find((t) => t.status === "live");
    if (live && live.from <= WARN) out.push({ key: "live", ahead: live.from, grave: true, text: live.from <= 0 ? "Trains may run on this track. Get off it." : `${when(live.from)}: trains may run on this track. Stop before it.` });
    for (const s of next(way, mile, stops)) {
      if (s.ahead > WARN) break;
      const { kind, i, size, how, id, pass } = s.p, main = kind === "crossing" && size === 0 && !how;
      if (!main && !["report", "removed", "noted", "gate", "gap", "break", "join"].includes(kind) && !s.p.noted) continue;
      const { title } = tell(s.p);
      out.push({ key: `point ${id ?? i}`, ahead: s.ahead, grave: ["removed", "gap"].includes(kind) || Boolean(s.p.noted) || pass === "no", text: `${when(s.ahead)}: ${title}${main ? ", a main road" : ""}${mark(s.p)}` });
    }
    return out.sort((a, b) => a.ahead - b.ahead);
  }

  // Riding from one mile to another, in either direction: how far, how long, and what is on the way.
  function part(route, from, to, stops, speed) {
    const low = Math.min(from, to), high = Math.max(from, to), g = high > low ? ground(route, low, high) : null, left = {};
    for (const { from: a, to: b, piece: { status } } of route.parts) { const long = Math.min(b, high) - Math.max(a, low); if (long > 0) left[status] = (left[status] ?? 0) + long; }
    const some = stops.filter((s) => s.mile >= low && s.mile <= high), trouble = some.filter(isTrouble);
    return { miles: high - low, hours: (high - low) / speed, up: g && Number.isFinite(g.high) ? (to > from ? g.up : g.down) : null, left, sure: trouble.filter((s) => !guess(s)), guesses: trouble.filter(guess).length, main: some.filter((s) => isRoad(s) && s.p.size === 0).length };
  }

  // Says when someone has left the line. One bad reading under trees is not enough, and neither is one good one to say
  // that they are back.
  function strays() {
    let out = 0, back = 0, off = false;
    return (metres, accuracy) => {
      if (metres > Math.max(OFF, accuracy)) { out++; back = 0; } else { back++; out = 0; }
      if (out >= 3) off = true;
      if (back >= 2) off = false;
      return off;
    };
  }

  // Says which way someone rides: 1, -1, or 0 while nobody can tell yet. It takes a move of `least` miles the other way to
  // change that, because a phone's position wanders.
  function ways(least = 0.05) {
    let way = 0, best = null;
    const check = (mile) => {
      best ??= mile;
      const moved = mile - best;
      if (way && moved * way > 0) best = mile;
      else if (Math.abs(moved) >= least) { way = Math.sign(moved); best = mile; }
      return way;
    };
    check.set = (to) => { way = to; best = null; };
    return check;
  }

  const turnFrom = (a, b) => ((((b - a) % 360) + 540) % 360) - 180; // the short way around
  const toward = (a, b, share) => (((a + turnFrom(a, b) * share) % 360) + 360) % 360;

  return { HERE, OFF, WARN, distance, next, guess, isTrouble, isRoad, isWork, track, rails, far, time, warnings, part, strays, ways, turnFrom, toward };
})();
