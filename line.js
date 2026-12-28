"use strict";
// One line's page in the side panel, and its height chart. app.js owns the map and is told what to show.
window.linePage = function ({ icon, onPick, onSection, onTurn, onHover, onGo, onPoint, onFly, onPlan, onShare, onReport, extras = () => [], news = () => null }) {
  const { STATUS, ORDER, KINDS, byId, pointsOf, routeOf, turn, turnMile, turned, tell, mark, n, list: words, about: rough, date } = window.model;
  const { heightAt, gradeAt, spotAt, partAt, between, ground, clamp } = window.measure;
  const $ = (id) => document.getElementById(id), h = window.el;
  const svg = (tag, set = {}, ...kids) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(set)) el.setAttribute(k, v);
    el.append(...kids);
    return el;
  };
  const link = (text, href) => h("a", { href, target: "_blank", rel: "noopener" }, text);
  const mi = (v) => String(Math.round(v * 10) / 10);
  const miles = (v) => (v > 0 && v < 0.095 ? `${n(Math.round(v * 528) * 10)} feet` : `${mi(v)} ${mi(v) === "1" ? "mile" : "miles"}`);
  const count = (v, one, many = `${one}s`) => `${v} ${v === 1 ? one : many}`;
  const track = (status) => h("i", { className: `track ${status}` });

  // ---------- the line being shown ----------
  let now = null;
  // What the page, the plan and ride mode need to know about a line, in the miles as they are counted now.
  const loaded = new Map();
  function about(id) {
    const key = `${id} ${turned.has(id)}`;
    if (!loaded.has(key)) { if (loaded.size > 20) loaded.clear(); loaded.set(key, load(id)); }
    return loaded.get(key);
  }
  function load(id) {
    const line = byId.get(id), route = routeOf(id);
    return {
      line, route, from: 0, to: route.miles, high: Boolean(route.legs[0].heights),
      stops: (pointsOf.get(id) ?? []).filter((p) => p.mile !== null).map((p) => ({ p, mile: turnMile(id, p.mile) })).sort((a, b) => a.mile - b.mile),
      beside: (pointsOf.get(id) ?? []).filter((p) => p.mile === null),
    };
  }
  const whole = () => now.from <= 0 && now.to >= now.route.miles;
  const inside = ({ mile }) => mile >= now.from - 0.02 && mile <= now.to + 0.02;
  const of = (...kinds) => now.stops.filter((s) => kinds.includes(s.p.kind) && inside(s));
  // The parts of the main route that are inside the stretch being shown.
  const clip = () => now.route.parts.map((part) => ({ ...part, from: Math.max(part.from, now.from), to: Math.min(part.to, now.to) })).filter((part) => part.to > part.from);
  // Stretches with rails in place, joined where they touch.
  function railed(id = now.line.id) {
    const out = [];
    for (const { from, to, piece } of routeOf(id).parts) {
      if (piece.status !== "rails") continue;
      const last = out[out.length - 1];
      if (last && from - last.to < 0.02) last.to = to; else out.push({ from, to });
    }
    return out;
  }

  // ---------- page ----------
  const open = new Set(["spans", "trouble"]);
  const group = (key, title, ...kids) => {
    const el = h("details", { className: "group", open: open.has(key) }, h("summary", {}, title), ...kids);
    el.addEventListener("toggle", () => { if (el.open) open.add(key); else open.delete(key); });
    return el;
  };
  const list = (items, className = "") => h("ul", { className }, items);
  const place = ({ p, mile }) => {
    const { title, said } = tell(p), go = h("button", { className: "place" }, h("img", { src: icon(p), alt: "" }), h("span", {}, h("b", {}, title), h("small", {}, `Mile ${mi(mile)}. ${said[0] ?? ""}`)));
    go.addEventListener("click", () => onPoint(p));
    return h("li", {}, go);
  };
  // Long lists start short. One that someone has opened stays open when the page is written again, for example for a new report.
  const unfolded = new Set();
  function places(key, stops, first = 12) {
    if (unfolded.has(key) || stops.length <= first) return list(stops.map(place), "places");
    const box = list(stops.slice(0, first).map(place), "places"), more = h("button", { className: "link" }, `Show all ${stops.length}`);
    more.addEventListener("click", () => {
      unfolded.add(key);
      box.append(...stops.slice(first).map(place));
      more.remove();
      box.children[first].firstChild.focus({ preventScroll: true }); // the button is gone, and the keyboard needs a place to go on from
    });
    return [box, more];
  }
  const jump = (text, from, to) => {
    const el = h("button", { className: "link" }, text);
    el.addEventListener("click", () => setSection(from, to));
    return el;
  };

  function notices() {
    const live = now.line.miles.live ?? 0, { law } = window.STATE;
    return [
      live >= 0.02 && h("section", { className: "alert stop" }, h("h3", {}, track("live"), "Trains may run here"), h("p", {}, `${live >= now.line.miles.all * 0.95 ? "Trains may run on all of this line" : `Trains may run on ${miles(live)} of this line`}. ${STATUS.live.means} Stay off it.`)),
      h("section", { className: "alert" }, h("h3", {}, "Ask the owner first"), h("p", {}, `Most old railroads are private property, also where the rails are gone. ${now.line.miles.rails ? "Track that is out of service can still carry trains. " : ""}Get the owner’s written permission before you go. `, law && [`${window.STATE.name}’s laws on `, law.map(([name, url], i) => [i > 0 && " and ", link(name, url)]), "."])),
    ];
  }

  // Where what we say about a piece comes from.
  function sourceOf(piece) {
    const FLAGS = { out: "The federal rail map lists it as out of service.", listed: "The federal rail map lists it as in use.", beside: "It lies right beside track in use.", mapped: "OpenStreetMap shows it as track in use." };
    const from = piece.from === "fra" ? "From the federal rail map." : piece.from === "1996" ? "From Penn State’s list of 1996." : `From OpenStreetMap, last changed there in ${piece.year}.`;
    return [from, ...(piece.flags ?? []).map((f) => FLAGS[f])].join(" ");
  }
  function left() {
    const parts = clip(), all = now.to - now.from, rows = ORDER.map((status) => {
      const some = parts.filter((p) => p.piece.status === status), long = some.reduce((sum, p) => sum + p.to - p.from, 0), why = new Map();
      for (const p of some) { const text = sourceOf(p.piece); why.set(text, (why.get(text) ?? 0) + p.to - p.from); }
      return { status, long, why: [...why].sort((a, b) => b[1] - a[1]) };
    }).filter((row) => row.long > 0);
    const bar = h("div", { className: "bar", role: "img", ariaLabel: rows.map((r) => `${STATUS[r.status].name}: ${miles(r.long)}`).join(", ") }, rows.map(({ status, long }) => { const part = h("i", { className: status, title: `${STATUS[status].name}: ${miles(long)}, ${Math.round((100 * long) / all) || "less than 1"}%` }); part.style.flexGrow = long; return part; }));
    const unsure = parts.filter((p) => p.piece.rough).reduce((sum, p) => sum + p.to - p.from, 0), beside = now.line.miles.all - now.route.miles;
    return h("section", { className: "left" }, h("h3", {}, "What is left"), bar,
      list(rows.map(({ status, long, why }) => h("li", {}, track(status), h("div", {}, h("b", {}, STATUS[status].name), ` ${miles(long)}`, h("small", {}, STATUS[status].means), why.slice(0, 3).map(([text, part]) => h("small", {}, why.length > 1 ? `${miles(part)}: ` : "", text)), why.length > 3 && h("small", {}, "The rest is from other years.")))), "kinds"),
      unsure > 0.05 && h("p", { className: "small" }, `The sources call the place of ${miles(unsure)} rough, so the line can be off there.`),
      whole() && beside > 0.05 && h("p", { className: "small" }, `Also on the map, but not in these miles: ${miles(beside)} of side tracks, second tracks and short branches.`));
  }

  function numbers() {
    const g = now.high ? ground(now.route, now.from, now.to) : null, some = railed(), rails = clip().filter((p) => p.piece.status === "rails").reduce((sum, p) => sum + p.to - p.from, 0);
    const tile = (value, label) => h("div", {}, h("b", {}, value), h("small", {}, label));
    const best = some.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a), { from: 0, to: 0 }), long = best.to - best.from;
    return h("section", { className: "numbers" },
      h("h3", {}, whole() ? "Whole line" : `Mile ${mi(now.from)} to ${mi(now.to)}`, !whole() && jump("Show the whole line", 0, now.route.miles)),
      h("div", { className: "tiles" }, tile(mi(now.to - now.from), "miles"), tile(mi(rails), "with rails"), g && tile(`${Math.abs(g.steep).toFixed(1)}%`, "steepest half mile")),
      g && h("p", {}, `Climbs ${n(g.up)} feet and drops ${n(g.down)} feet. Lowest ${n(g.low)} ft, highest ${n(g.high)} ft.`),
      whole() && long > 0.1 && long < now.route.miles - 0.1 && h("p", {}, "The longest stretch with rails in place is ", jump(`mile ${mi(best.from)} to ${mi(best.to)}`, best.from, best.to), `, ${miles(long)}.`));
  }

  function direction() {
    const { line } = now, back = turned.has(line.id), ends = line.ends?.length === 2 ? (back ? [...line.ends].reverse() : line.ends) : null;
    const go = h("button", { id: "turn" }, "Reverse");
    go.setAttribute("aria-describedby", "way");
    go.addEventListener("click", () => { turnAround(); $("turn").focus({ preventScroll: true }); });
    return h("section", { className: "way" }, h("h3", { id: "way" }, ends ? `Miles count from ${ends[0]} to ${ends[1]}` : `Miles count from the ${back ? "other end" : "west or south"}`), go);
  }

  function facts() {
    const { line } = now, KIND = { streetcar: "Streetcar line", narrow: "Narrow gauge railroad", incline: "Inclined plane: a cable pulled the cars uphill" };
    const rows = [["Railroad", line.company], ["Kind", KIND[line.kind]], [line.counties.length > 1 ? "Counties" : "County", words(line.counties)], ["Owner now", line.owner ? `${line.owner}, according to the federal rail map or OpenStreetMap` : "Not known. The county’s tax maps show who owns the land."],
      ["Name", line.plain && "The sources give no name, so this one is made up of the railroad and the places nearby."]];
    return h("dl", {}, rows.filter(([, v]) => v).map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  }

  const GUESS = "Nobody has checked these. They are worked out from height data, maps and aerial photos, so some are wrong and others are missing.";
  const guessed = ({ p }) => KINDS[p.kind].guess;
  function along() {
    const spans = of("trestle", "bridge", "removed"), gone = spans.filter((s) => s.p.kind === "removed").length, tunnels = of("tunnel"), roads = of("crossing"), joins = of("join"), reports = of("report"), known = of("noted", "gate"), guesses = of("gap", "break", "slope", "brush"), fresh = news();
    const bigger = roads.filter((s) => s.p.size < 2), broken = spans.filter((s) => s.p.noted).length;
    return [
      group("spans", `Bridges (${spans.length || "none"})`, gone + broken > 0 && h("p", {}, h("b", {}, `${[gone && `${count(gone, "bridge is", "bridges are")} gone`, broken && `${count(broken, "bridge is", "bridges are")} closed or broken`].filter(Boolean).join(", and ")}. `), "You cannot get across there."), spans.length ? places("spans", spans) : h("p", {}, "No bridges are mapped here."),
        spans.length > 0 && h("p", { className: "small" }, "Nobody has checked if a bridge is safe. A bridge is only called a trestle if a source calls it one, so there may be more of those.")),
      tunnels.length > 0 && group("tunnels", `Tunnels (${tunnels.length})`, places("tunnels", tunnels)),
      group("trouble", `Trouble (${reports.length + known.length + guesses.length || "none known"})`, reports.length > 0 && [h("p", {}, "Reported by riders:"), places("reports", reports, 40)], h("p", { className: "acts" }, button("Report a blocked spot", "report-spot", () => onReport(now.line.id))), fresh && h("p", { className: "small" }, fresh),
        known.length > 0 && [h("p", {}, "Shown on OpenStreetMap:"), places("known", known)], h("p", { className: "estimate" }, h("b", {}, `Estimates (${guesses.length || "none"}). `), GUESS), guesses.length > 0 && places("guesses", guesses)),
      group("roads", `Road crossings (${roads.length || "none"})`, roads.length ? places("roads", bigger.length ? bigger : roads) : h("p", {}, "No road crossings are mapped here."), bigger.length > 0 && bigger.length < roads.length && h("p", { className: "small" }, `And ${count(roads.length - bigger.length, "driveway or farm track", "driveways and farm tracks")}, listed under “Mile by mile”.`)),
      joins.length > 0 && group("joins", `Meets track in use (${joins.length})`, h("p", {}, "Trains run on the other track. Stay off it."), places("joins", joins)),
    ];
  }

  function history() {
    const { records } = now.line;
    if (!records) return null;
    const BRIDGES = { missing: "Some or all bridges were missing.", unsafe: "A bridge was in poor shape.", there: "No bridge was known to be missing." }, TRACK = { in: "The track was still there.", out: "The track was gone." };
    return group("history", "History", h("p", {}, "What Penn State wrote down in 1996 about lines that had closed:"), list(records.map((r) => h("li", {},
      h("b", {}, [r.line, r.company && (r.line ? `(${r.company})` : r.company)].filter(Boolean).join(" ") || "Part of this line"), r.from && r.to ? `, ${r.from} to ${r.to}. ` : ". ",
      [r.last && `Last used in ${r.last}.`, r.approved && `The government allowed the railroad to abandon it in ${r.approved}${r.docket ? ` (docket ${r.docket})` : ""}.`, r.removed && `Track taken up in ${r.removed}.`, TRACK[r.track], BRIDGES[r.bridges], r.owner && `Owned by ${r.owner}.`, r.taken && `Partly used for ${words(r.taken)}.`].filter(Boolean).join(" "))), "notes"));
  }

  // Everything on the chart as text, in order.
  function byMile() {
    const rows = now.stops.filter(inside).map(({ p, mile }) => { const { title, said } = tell(p); return [mile, h("span", {}, h("img", { src: icon(p), alt: "" }), `${title}${mark(p)}`, h("small", {}, said.join(" ")))]; });
    for (const { from, to, piece } of clip()) rows.push([from, h("em", {}, track(piece.status), `${STATUS[piece.status].name} until mile ${mi(to)}`)]);
    rows.sort((a, b) => a[0] - b[0]);
    const el = group("table", "Mile by mile"), fill = () => {
      if (el.open && !el.querySelector("table")) el.append(h("table", {}, h("thead", {}, h("tr", {}, ["Mile", now.high && "Feet", "What is there"].filter(Boolean).map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", {}, rows.map(([mile, what]) => h("tr", {}, h("td", {}, mi(mile)), now.high && h("td", {}, n(heightAt(now.route, mile))), h("td", {}, what))))));
    };
    el.addEventListener("toggle", fill);
    fill();
    return el;
  }

  const button = (text, id, what) => { const go = h("button", { id, type: "button" }, text); go.addEventListener("click", what); return go; };
  function writePage() {
    $("line-acts").replaceChildren(...[now.high && button(whole() ? "Fly over in 3D" : "Fly this part in 3D", "fly", () => onFly(now.from, now.to)), button("Plan", "plan-line", onPlan), button("Share", "share-line", () => onShare(now.line))].filter(Boolean));
    $("line-body").replaceChildren(...[
      extras(now),
      notices(), left(), numbers(), direction(), along(), facts(), history(), byMile(),
      h("p", { className: "small" }, `Lines, bridges, tunnels and crossings: OpenStreetMap as of ${date}, the federal rail and bridge maps, and Penn State’s list of 1996. Heights: USGS. Aerial photos: NAIP, from the US farm agency. Miles are measured along the line on this map.`),
    ].flat().filter(Boolean));
  }

  // ---------- chart ----------
  const chart = $("chart"), tip = h("div", { className: "tip", hidden: true });
  const LEFT = 62, RIGHT = 14, TOP = 8, ROAD = [12, 8, 5];
  let plot = null, cross = null, at = null, drag = null;

  const stepFor = (span, most, steps) => steps.find((s) => span / s <= most) ?? steps[steps.length - 1];
  const diamond = (x, y, r) => `M${x},${y - r}l${r},${r}l${-r},${r}l${-r},${-r}z`;
  function draw() {
    const width = chart.clientWidth;
    if (!now || !width) return;
    const { route, from, to, high: known } = now, tall = known ? clamp(innerHeight * 0.13, 76, 120) : 0, floor = TOP + tall;
    // Under the heights: what is left of the track, then bridges, roads and possible trouble.
    const lanes = { track: floor + (known ? 9 : 2) };
    lanes.spans = lanes.track + 8 + 18; lanes.roads = lanes.spans + 19; lanes.trouble = lanes.roads + 16;
    const bottom = lanes.trouble + 3, x = (mile) => LEFT + ((mile - from) / (to - from)) * (width - LEFT - RIGHT);
    const out = svg("svg", { width, height: bottom + 18, "aria-hidden": "true" });
    const text = (what, set) => { const el = svg("text", set); el.textContent = what; return el; };
    let y = () => floor;
    if (known) {
      const g = ground(route, from, to), step = stepFor(Math.max(g.high - g.low, 100), 3, [50, 100, 200, 500, 1000]);
      const low = Math.floor(g.low / step) * step, high = Math.max(Math.ceil(g.high / step) * step, low + 100);
      y = (feet) => floor - ((feet - low) / (high - low)) * tall;
      for (let feet = low; feet <= high; feet += step) out.append(svg("line", { x1: LEFT, x2: width - RIGHT, y1: y(feet), y2: y(feet), class: "grid" }), text(`${n(feet)}${feet + step > high ? " ft" : ""}`, { x: LEFT - 8, y: y(feet) + 4, class: "end" }));
    }
    const every = stepFor(to - from, Math.max(3, (width - LEFT) / 64), [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]);
    for (let i = Math.ceil(from / every - 1e-6); i * every <= to + 1e-6; i++) {
      const px = x(i * every), label = String(Math.round(i * every * 100) / 100);
      out.append(svg("line", { x1: px, x2: px, y1: TOP, y2: bottom, class: "grid" }));
      if (px + label.length * 3.5 < width - RIGHT - 36) out.append(text(label, { x: px, y: bottom + 13, class: "middle" }));
    }
    out.append(text("miles", { x: width - RIGHT, y: bottom + 13, class: "end" }));

    for (const leg of route.legs) {
      if (leg.to <= from || leg.from >= to || !leg.heights) continue;
      const size = leg.heights.length - 1, per = (leg.to - leg.from) / size;
      const first = Math.max(0, Math.floor((from - leg.from) / per)), last = Math.min(size, Math.ceil((to - leg.from) / per));
      // On a long line many heights fall on one pixel. Keep the lowest and highest of each, in order.
      const bin = Math.max(1, Math.floor((last - first) / (width * 0.8))), dots = [];
      for (let i = first; i <= last; i += bin) {
        let a = i, b = i;
        for (let j = i; j < Math.min(i + bin, last + 1); j++) { if (leg.heights[j] < leg.heights[a]) a = j; if (leg.heights[j] > leg.heights[b]) b = j; }
        for (const j of a === b ? [a] : [Math.min(a, b), Math.max(a, b)]) dots.push(`${clamp(x(leg.from + j * per), LEFT, width - RIGHT).toFixed(1)},${y(leg.heights[j]).toFixed(1)}`);
      }
      const ends = [Math.max(from, leg.from), Math.min(to, leg.to)].map((m) => x(m).toFixed(1));
      out.append(svg("path", { d: `M${ends[0]},${floor}L${dots.join("L")}L${ends[1]},${floor}Z`, class: "wash" }), svg("path", { d: `M${dots.join("L")}`, class: "height" }));
    }
    for (const [name, line] of [["Track", lanes.track + 8], ["Bridges", lanes.spans - 2], ["Roads", lanes.roads - 1], ["Trouble", lanes.trouble]]) out.append(text(name, { x: LEFT - 8, y: line, class: "end" }));
    const box = (a, b, least) => { const wide = Math.max(least, x(Math.min(b, to)) - x(Math.max(a, from))); return { x: clamp((x(Math.max(a, from)) + x(Math.min(b, to)) - wide) / 2, LEFT, width - RIGHT - wide), width: wide }; };
    for (const { from: a, to: b, piece } of clip()) { const { x: px, width: wide } = box(a, b, 1); out.append(svg("rect", { x: px, y: lanes.track, width: Math.max(1, wide - (wide > 4 ? 1.5 : 0)), height: 8, class: `on ${piece.status}` })); }
    for (const lane of ["spans", "roads"]) out.append(svg("line", { x1: LEFT, x2: width - RIGHT, y1: lanes[lane], y2: lanes[lane], class: "base" }));
    for (const { p, mile } of of("crossing").sort((a, b) => b.p.size - a.p.size)) out.append(svg("line", { x1: x(mile), x2: x(mile), y1: lanes.roads, y2: lanes.roads - ROAD[p.size ?? 0], class: "road" }));
    for (const { p, mile } of of("bridge", "tunnel", "trestle", "removed")) {
      const half = (p.feet ?? 30) / 10560, { x: px, width: wide } = box(mile - half, mile + half, 3);
      if (p.kind === "removed") out.append(svg("path", { d: `M${px + wide / 2 - 4},${lanes.spans - 10}l8,8m0,-8l-8,8`, class: "gone-bridge" }));
      else out.append(svg("rect", { x: px, y: lanes.spans - (p.kind === "tunnel" ? 7 : p.kind === "trestle" ? 14 : 10), width: wide, height: p.kind === "tunnel" ? 7 : p.kind === "trestle" ? 14 : 10, class: `span ${p.kind}` }));
    }
    // What riders report comes last, so that it lies on top.
    for (const s of of("gap", "break", "slope", "brush", "gate", "noted", "report")) out.append(svg("path", { d: diamond(clamp(x(s.mile), LEFT + 5, width - RIGHT - 5), lanes.trouble - 4, 4.5), class: guessed(s) ? "guess" : s.p.kind === "report" ? "reported" : "known" }));
    for (const leg of route.legs) if (leg.to < route.miles && leg.to > from && leg.to < to) out.append(svg("line", { x1: x(leg.to), x2: x(leg.to), y1: TOP, y2: bottom, class: "break" }));
    cross = svg("g", { class: "cross", visibility: "hidden" }, svg("line", { y1: TOP, y2: bottom }), svg("circle", { r: known ? 4.5 : 0 }));
    out.append(cross);
    plot = { x, y, width, bottom, mile: (px) => clamp(from + ((px - LEFT) / (width - LEFT - RIGHT)) * (to - from), from, to) };
    chart.replaceChildren(out, tip);
    if (at !== null) point(clamp(at, from, to));
  }

  function writeKey() {
    const sample = (what, name, width = 12) => { const el = svg("svg", { width, height: 15 }); el.append(...what); return h("span", {}, el, name); };
    const rect = (kind, y, height) => svg("rect", { x: 3, y, width: 5, height, class: `span ${kind}` });
    $("key").replaceChildren(
      h("p", {}, h("b", {}, "Track"), ORDER.map((s) => h("span", {}, h("i", { className: `on ${s}` }), STATUS[s].name))),
      h("p", {}, h("b", {}, "Bridges"), sample([rect("bridge", 4, 10)], "Bridge"), sample([rect("trestle", 1, 14)], "Trestle"), sample([svg("path", { d: "M2,5l8,8m0,-8l-8,8", class: "gone-bridge" })], "Gone"), sample([rect("tunnel", 8, 7)], "Tunnel")),
      h("p", {}, h("b", {}, "Roads"), sample([svg("line", { x1: 5, x2: 5, y1: 14, y2: 2, class: "road" })], "Main road"), sample([svg("line", { x1: 5, x2: 5, y1: 14, y2: 9, class: "road" })], "Driveway or farm track")),
      h("p", {}, h("b", {}, "Trouble"), sample([svg("path", { d: diamond(6, 8, 4.5), class: "reported" })], "Reported"), sample([svg("path", { d: diamond(6, 8, 4.5), class: "known" })], "On the map"), sample([svg("path", { d: diamond(6, 8, 4.5), class: "guess" })], "Estimate, not checked")));
  }

  // Put the crosshair at a mile and say what is there.
  function point(mile, tellMap = false) {
    at = mile;
    const { route } = now, feet = now.high ? heightAt(route, mile) : null, grade = now.high ? gradeAt(route, mile) : null, px = plot.x(mile), { piece } = partAt(route, mile);
    cross.setAttribute("visibility", "visible");
    cross.firstChild.setAttribute("x1", px); cross.firstChild.setAttribute("x2", px);
    if (feet !== null) { cross.lastChild.setAttribute("cx", px); cross.lastChild.setAttribute("cy", plot.y(feet)); }
    const reach = Math.max(0.03, Math.abs(plot.mile(px + 5) - plot.mile(px - 5)) / 2);
    const here = now.stops.filter((s) => Math.abs(s.mile - mile) <= reach).sort((a, b) => Math.abs(a.mile - mile) - Math.abs(b.mile - mile));
    const slant = grade === null || Math.abs(grade) < 0.15 ? "Level" : `${grade > 0 ? "Climbs" : "Drops"} ${Math.abs(grade).toFixed(1)}%`;
    tip.replaceChildren(h("p", {}, h("b", {}, `Mile ${mi(mile)}`), feet !== null && h("b", {}, `${n(feet)} ft`)), h("p", {}, h("i", { className: `on ${piece.status}` }), STATUS[piece.status].name, feet !== null && `, ${slant.toLowerCase()}`),
      ...here.slice(0, 3).map((s) => h("p", {}, h("img", { src: icon(s.p), alt: "" }), `${tell(s.p).title}${mark(s.p)}`)), here.length > 3 ? h("p", {}, `and ${here.length - 3} more`) : "");
    tip.hidden = false;
    tip.style.left = `${clamp(px - tip.offsetWidth / 2, 4, Math.max(4, plot.width - tip.offsetWidth - 4))}px`;
    chart.setAttribute("aria-valuenow", mi(mile));
    chart.setAttribute("aria-valuetext", `Mile ${mi(mile)}${feet === null ? "" : `, ${n(feet)} feet, ${slant.toLowerCase()}`}. ${STATUS[piece.status].name}. ${here.slice(0, 3).map((s) => tell(s.p).title).join(", ")}`);
    if (tellMap) onHover(spotAt(route, mile));
  }
  function unpoint() {
    at = null;
    cross?.setAttribute("visibility", "hidden");
    tip.hidden = true;
    onHover(null);
  }

  const mouse = matchMedia("(hover: hover)");
  // With a mouse, dragging picks a stretch. With a finger it moves the crosshair, so the page can still scroll.
  const mileOf = (e) => plot.mile(e.clientX - chart.getBoundingClientRect().left);
  chart.addEventListener("pointerdown", (e) => {
    if (!plot || e.button) return;
    drag = { from: mileOf(e), x: e.clientX, touch: e.pointerType !== "mouse", moved: false };
    chart.setPointerCapture(e.pointerId);
    point(drag.from, true);
  });
  chart.addEventListener("pointermove", (e) => {
    if (!plot || (!drag && e.pointerType !== "mouse")) return;
    const mile = mileOf(e);
    point(mile, true);
    if (!drag) return;
    drag.moved ||= Math.abs(e.clientX - drag.x) > 6;
    if (drag.touch || !drag.moved) return;
    drag.box ??= chart.querySelector("svg").appendChild(svg("rect", { y: TOP, height: plot.bottom - TOP, class: "pick" }));
    const [a, b] = [plot.x(drag.from), plot.x(mile)].sort((p, q) => p - q);
    drag.box.setAttribute("x", a); drag.box.setAttribute("width", b - a);
  });
  chart.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const { from, touch, moved, box } = drag, to = mileOf(e);
    drag = null;
    box?.remove();
    if (moved && !touch) setSection(Math.min(from, to), Math.max(from, to)); else if (!moved) onGo(spotAt(now.route, to), to);
  });
  chart.addEventListener("pointercancel", () => { drag?.box?.remove(); drag = null; });
  chart.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !drag) unpoint(); });
  chart.addEventListener("blur", unpoint);
  chart.addEventListener("keydown", (e) => {
    if (!now) return;
    const { from, to } = now, mile = at ?? from, far = (to - from) / 10, little = Math.min(0.1, (to - from) / 40);
    const next = { ArrowRight: mile + little, ArrowUp: mile + little, ArrowLeft: mile - little, ArrowDown: mile - little, PageUp: mile + far, PageDown: mile - far, Home: from, End: to }[e.key];
    if (next !== undefined) { e.preventDefault(); point(clamp(next, from, to), true); }
    if (e.key === "Enter" && at !== null) onGo(spotAt(now.route, at), at);
    if (e.key === "Escape") unpoint();
  });

  // ---------- picking a stretch ----------
  function setSection(from, to) {
    const all = now.route.miles, least = Math.min(0.2, all);
    [from, to] = [from, to].map((v) => clamp(v, 0, all));
    if (to - from < least) to = Math.min(all, from + least), from = Math.max(0, to - least);
    // A stretch that comes within a few steps of the ends means the ends.
    Object.assign(now, { from: from < 0.05 ? 0 : from, to: to > all - 0.05 ? all : to });
    unpoint();
    showSection();
    onSection(whole() ? null : between(now.route, now.from, now.to));
    $("profile").scrollIntoView({ block: "nearest" });
  }
  // Count the miles from the other end. A stretch that was picked out stays where it is on the ground.
  function turnAround() {
    const { line: { id }, from, to, route: { miles: all } } = now, everything = whole();
    turn(id);
    unpoint();
    now = { ...about(id) };
    if (!everything) Object.assign(now, { from: all - to, to: all - from });
    showSection();
    onTurn(now.from, now.to);
  }
  function showSection() {
    $("from").value = mi(now.from); $("to").value = mi(now.to);
    $("from").max = $("to").max = mi(now.route.miles);
    $("whole").hidden = whole(); $("drag-hint").hidden = !whole();
    chart.setAttribute("aria-valuemin", mi(now.from)); chart.setAttribute("aria-valuemax", mi(now.to)); chart.setAttribute("aria-valuenow", mi(now.from));
    draw();
    writePage();
  }
  for (const id of ["from", "to"]) {
    $(id).addEventListener("change", () => {
      const [a, b] = ["from", "to"].map((k) => ($(k).value === "" ? now[k] : Number($(k).value)));
      setSection(Math.min(a, b), Math.max(a, b));
    });
  }
  $("stretch").addEventListener("submit", (e) => e.preventDefault());
  $("whole").addEventListener("click", () => setSection(0, now.route.miles));
  $("back").addEventListener("click", () => onPick(null));
  $("fold").addEventListener("click", () => {
    const folded = $("profile").classList.toggle("folded");
    $("fold").textContent = folded ? "Show chart" : "Hide";
    $("fold").setAttribute("aria-expanded", !folded);
    draw();
  });
  // Only where the chart runs under the map. On a phone it is a part of the line's page.
  const closeChart = (yes) => document.body.classList.toggle("chart-closed", yes);
  $("chart-close").addEventListener("click", () => { closeChart(true); $("chart-show").focus({ preventScroll: true }); });
  $("chart-show").addEventListener("click", () => { closeChart(false); $("chart-close").focus({ preventScroll: true }); });
  const showKey = (show) => { $("key").hidden = !show; $("key-toggle").setAttribute("aria-expanded", show); };
  $("key-toggle").addEventListener("click", () => showKey($("key").hidden));
  showKey(innerWidth > 900);
  new ResizeObserver(draw).observe(chart);
  writeKey();

  return {
    mi, miles, count, railed, rough, about,
    turn: turnAround,
    // Shows a line, or hides the page when there is none.
    show(id) {
      $("line").hidden = $("profile").hidden = !id;
      if (!id) { now = null; at = null; return; }
      if (now?.line.id === id) return;
      now = { ...about(id) };
      at = null;
      tip.hidden = true;
      closeChart(false);
      unfolded.clear();
      $("line-name").textContent = now.line.name;
      $("line-where").textContent = [now.line.company, `${words(now.line.counties)} ${now.line.counties.length > 1 ? "counties" : "County"}`].filter(Boolean).join(", ");
      showSection();
      $("line").scrollTop = $("line-body").scrollTop = 0;
    },
    // The map says the pointer is at this mile of the line.
    hover(mile) { if (now && plot && mile !== null && mile >= now.from && mile <= now.to) point(mile); else if (now) unpoint(); },
    // The flight is at this mile. Someone who is pointing at the chart comes first, but a finger that is long gone does not.
    follow(mile) { if (now && plot && !chart.matches(mouse.matches ? ":hover, :focus-visible" : ":focus-visible")) point(clamp(mile, now.from, now.to)); },
    redraw: draw,
    // The points along the lines are not the same as a moment ago. If this line has none of the new ones, its page stays as it is.
    renew(changed) {
      loaded.clear();
      if (!now) return;
      const { from, to } = now;
      now = { ...about(now.line.id), from, to };
      if (!changed.has(now.line.id)) return;
      const left = document.activeElement?.id;
      draw();
      writePage();
      if (left && document.activeElement === document.body) $(left)?.focus({ preventScroll: true });
    },
    refresh: () => now && writePage(),
    get now() { return now; },
  };
};
