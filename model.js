"use strict";
// What the data files say, ready for use: the lines with their miles, and the points with what they mean.
window.model = (() => {
  const { unpack, numbers, route: makeRoute, partAt, mileAt, nearest } = window.measure, code = window.STATE.id;
  const data = window.RAIL_LINES[code], feet = window.RAIL_HEIGHTS?.[code] ?? {}, marks = window.RAIL_POINTS?.[code] ?? { lines: [], points: [], tours: [] };

  // What is left of a line. No line is ever called open, legal or safe to ride: nobody checked that.
  const STATUS = {
    rails: { name: "Rails in place", more: "out of service", means: "The track is out of service, and the rails are still there as far as the sources know." },
    live: { name: "Trains may run", more: "keep off", means: "One source calls this track unused, but another shows it in use, or it lies right beside track in use." },
    bare: { name: "Abandoned", more: "rails likely gone", means: "The line is abandoned. The rails are probably gone." },
    trail: { name: "Now a trail", more: "rails gone", means: "The rails are gone, and the line is a trail or path now." },
    gone: { name: "Built over", more: "road or no trace", means: "A road or something else is there now, or no trace is left." },
  };
  const ORDER = Object.keys(STATUS);

  const boundsOf = (lines) => {
    const box = [[Infinity, Infinity], [-Infinity, -Infinity]];
    for (const line of lines) for (const p of line) for (const d of [0, 1]) { box[0][d] = Math.min(box[0][d], p[d]); box[1][d] = Math.max(box[1][d], p[d]); }
    return box;
  };
  const lines = data.lines.map((row, i) => {
    const main = row.legs.reduce((a, b) => a + b, 0), miles = { all: 0 };
    const pieces = row.pieces.map(([status, long, shape, more = {}], n) => {
      miles[status] = (miles[status] ?? 0) + long;
      miles.all += long;
      return { ...more, status, miles: long, line: unpack(shape), main: n < main };
    });
    const words = [row.name, row.company, row.owner, ...(row.ends ?? []), ...row.counties.map((c) => `${c} County`), ...(row.records ?? []).map((r) => r.line)];
    return { ...row, i, pieces, miles, bounds: boundsOf(pieces.map((p) => p.line)), words: [...new Set(words.filter(Boolean))].join(" ").toLowerCase() };
  });
  const byId = new Map(lines.map((line) => [line.id, line]));

  // What is kept on a device says which state a line is in, because it can have things for several.
  const keyOf = (id) => `${code}/${id}`, lineOf = (key) => (String(key).startsWith(`${code}/`) ? byId.get(key.slice(code.length + 1)) : undefined);

  // Miles in the data files run from the west, or from the south. A line that is turned around counts from its other end.
  // It stays that way on this device, so that a mile someone wrote down is still right tomorrow.
  const flipped = () => window.store?.read("turned", []) ?? [];
  const turned = new Set(flipped().map(lineOf).filter(Boolean).map((l) => l.id)), routes = new Map();
  function routeOf(id) {
    if (!routes.has(id)) routes.set(id, makeRoute(byId.get(id), feet[id]?.map(numbers), turned.has(id)));
    return routes.get(id);
  }
  function turn(id) {
    if (!turned.delete(id)) turned.add(id);
    routes.delete(id);
    window.store?.write("turned", [...flipped().filter((key) => !lineOf(key)), ...[...turned].map(keyOf)]);
  }
  // A mile from the data files, on the line as it is counted now. And back: it is the same sum.
  const turnMile = (id, mile) => (mile !== null && turned.has(id) ? routeOf(id).miles - mile : mile);

  // ---------- points ----------
  // Whatever is only worked out, and not seen by anyone, says so: `guess`.
  const KINDS = {
    report: { name: "Reported by a rider", many: "Reported by riders" },
    trestle: { name: "Trestle", many: "Trestles" },
    bridge: { name: "Bridge", many: "Bridges" },
    removed: { name: "Bridge is gone", many: "Bridges that are gone" },
    tunnel: { name: "Tunnel", many: "Tunnels" },
    crossing: { name: "Road crossing", many: "Road crossings" },
    join: { name: "Meets track in use", many: "Meets track in use" },
    tour: { name: "Railbike tours", many: "Railbike tours to book" },
    noted: { name: "Trouble", many: "Closed, washed out or overgrown" },
    gate: { name: "Gate, fence or end of track", many: "Gates, fences, ends of track" },
    gap: { name: "No bridge found", many: "No bridge found", guess: true },
    break: { name: "Nothing mapped here", many: "Nothing mapped in between", guess: true },
    slope: { name: "Steep hillside above", many: "Steep hillsides above", guess: true },
    brush: { name: "Trees or brush over the track", many: "Trees or brush over the track", guess: true },
  };
  const points = marks.points.filter((p) => byId.has(marks.lines[p[3]])).map(([kind, lon, lat, line, mile, name, more], i) => ({ ...more, i, kind, at: [lon, lat], line: marks.lines[line], mile, name }));
  for (const [n, tour] of (marks.tours ?? []).entries()) points.push({ ...tour, i: points.length, kind: "tour", tour: n, line: null, mile: null });
  const pointsOf = new Map();
  for (const p of points) {
    if (!p.line) continue;
    if (!pointsOf.has(p.line)) pointsOf.set(p.line, []);
    pointsOf.get(p.line).push(p);
  }
  // What is left of the track where a point is. Beside the main route nobody knows which piece it is on.
  for (const [id, some] of pointsOf) {
    const route = makeRoute(byId.get(id), null);
    for (const p of some) p.status = p.mile === null ? p.on ?? null : partAt(route, p.mile).piece.status;
  }

  // What riders report. The server (server/reports/) has the same words, and takes no others.
  const REPORTED = { overgrown: "Overgrown", rocks: "Rocks on the track", tree: "Fallen tree", washout: "Washed out", bridge: "Bridge is out", rails: "Rails are missing", gate: "Locked gate" };
  const PASS = { yes: "You can get past.", carry: "You can only get past by carrying your railbike.", no: "You cannot get past." };

  // Reports come in while the page is open, so unlike the other points they change. They are always the last ones.
  // The phone and the server can have map data of different days. So the spot on the ground says which mile it is.
  const fixed = points.length, flat = new Map();
  function placeOf({ line: id, at }) {
    const far = (l) => nearest(l.pieces.map((p) => p.line), at).metres;
    const line = byId.get(id) ?? lines.find((l) => l.bounds[0][0] <= at[0] && l.bounds[1][0] >= at[0] && l.bounds[0][1] <= at[1] && l.bounds[1][1] >= at[1] && far(l) < 100);
    if (!line) return null;
    if (!flat.has(line.id)) flat.set(line.id, makeRoute(line, null));
    const route = flat.get(line.id), { metres, mile } = mileAt(route, at);
    if (metres < 60) return { line: line.id, mile, status: partAt(route, mile).piece.status };
    const [piece] = line.pieces.map((p) => ({ p, metres: nearest([p.line], at).metres })).sort((a, b) => a.metres - b.metres);
    return { line: line.id, mile: null, status: piece.p.status };
  }
  function setReports(rows) {
    points.length = fixed;
    for (const [id, some] of pointsOf) if (some.some((p) => p.kind === "report")) pointsOf.set(id, some.filter((p) => p.kind !== "report"));
    for (const row of rows) {
      const place = placeOf(row);
      if (!place) continue;
      const { kind: what, ...rest } = row, p = { ...rest, ...place, i: points.length, kind: "report", what };
      points.push(p);
      pointsOf.set(p.line, [...(pointsOf.get(p.line) ?? []), p]);
    }
  }

  // ---------- in words ----------
  const n = (v) => Math.round(v).toLocaleString("en-US");
  const list = (some) => (some.length < 2 ? some.join("") : `${some.slice(0, -1).join(", ")} and ${some[some.length - 1]}`);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const month = (text) => `${MONTHS[Number(text.slice(5, 7)) - 1]} ${text.slice(0, 4)}`;
  const day = (text) => `${MONTHS[Number(text.slice(5, 7)) - 1]} ${Number(text.slice(8, 10))}, ${text.slice(0, 4)}`;
  // A length that is only known roughly.
  const about = (feet) => (feet >= 2640 ? `${(feet / 5280).toFixed(1)} miles` : `${n(feet >= 1000 ? Math.round(feet / 100) * 100 : Math.round(feet / 10) * 10)} feet`);
  const NOTED = {
    closed: { name: "Closed", line: "The line is closed here.", bridge: "It is closed." },
    washed: { name: "Washed out", line: "Water took a part of the line away here.", bridge: "A part of it is washed out." },
    fallen: { name: "Caved in or fallen", line: "Something has caved in or fallen here.", bridge: "A part of it has fallen." },
    overgrown: { name: "Overgrown", line: "The line is overgrown here.", bridge: "It is overgrown." },
    blocked: { name: "No way through", line: "You cannot get through here.", bridge: "You cannot get across." },
  };
  const GATES = {
    gate: ["Gate across the line", "It can be locked."], fence: ["Fence across the line", "There may be no way through."], posts: ["Posts or a chain on the line", "They keep cars out, and can stop a railbike."],
    block: ["The line is blocked", "The map data shows a barrier here, such as blocks or a heap."], end: ["End of the track", "A bumper stands here."], derail: ["Derailer on the track", "It throws runaway cars off the track, and can do the same to a railbike."],
  };
  // A few words behind a title, where there is no room to say who it is from.
  const mark = (p) => (KINDS[p.kind].guess ? " (estimate)" : p.kind === "report" ? " (reported)" : "");
  const people = (some, one, more) => (some === 1 ? `One person ${one}` : `${some} people ${more}`);
  // What there is to say about a point: a title, and the rest in short sentences.
  function tell(p) {
    if (p.kind === "report") {
      const said = [`${PASS[p.pass] ?? ""} Seen on ${day(p.seen)}.${p.waiting ? " Not sent yet." : ""}`.trim()];
      if (p.waiting) said.push("Nobody else sees this yet. It waits here until there is service.");
      else if (p.still) said.push(`${people(p.still, "has", "have")} seen it too, last on ${day(p.last)}.`);
      else said.push(p.last > p.seen ? `Seen again on ${day(p.last)}. Nobody else has confirmed it.` : "Nobody else has confirmed it.");
      if (p.gone) said.push(`${people(p.gone, "says", "say")} that it is gone.`);
      if (p.wrong) said.push(`${people(p.wrong, "says", "say")} that it is not true.`);
      return { title: REPORTED[p.what] ?? "The line is blocked", said };
    }
    const over = p.over?.length ? ` over ${list(p.over)}` : "", said = [];
    if (p.kind === "trestle" || p.kind === "bridge") {
      if (p.name && over) said.push(`It crosses ${list(p.over)}.`);
      if (p.feet) said.push(`${n(p.feet)} feet long.`);
      if (p.high) said.push(`The ground drops about ${n(p.high)} feet under it.`);
      if (p.design) said.push(`Built as a ${p.design}.`.replace("a concrete", "concrete").replace(/ (tee beam|slab|culvert)\.$/, " $1 bridge."));
      if (p.old) said.push("The map data calls it abandoned, so expect missing ties or worse.");
      if (p.noted) said.unshift(`${NOTED[p.noted].bridge} That is what a mapper wrote on OpenStreetMap.`);
      if (p.source === "fra") said.push("Only the federal bridge list has it.");
      if (p.spot) said.push("The map data has only a point here, and does not say what is left of it.");
      if (p.note) said.push(p.note);
      return { title: p.name || `${KINDS[p.kind].name}${over}`, said };
    }
    if (p.kind === "removed" && p.note) return { title: p.name || `The bridge${over} is gone`, said: ["You cannot get across.", p.note] };
    if (p.kind === "removed" && p.spot) return { title: p.name, said: ["Only the place of this trestle is left, or its remains."] };
    if (p.kind === "noted") return { title: NOTED[p.what].name, said: [`${NOTED[p.what].line} That is what a mapper wrote on OpenStreetMap${p.year ? `, last changed there in ${p.year}` : ""}.`, p.feet > 300 && `It is about a stretch of ${about(p.feet)}.`].filter(Boolean) };
    if (p.kind === "gate") return { title: GATES[p.what][0], said: [GATES[p.what][1]] };
    if (p.kind === "removed") return { title: p.name ? `${p.name} is gone` : `The bridge${over} is gone`, said: ["The map data says that it was taken down or destroyed.", p.feet && `It was ${n(p.feet)} feet long.`, p.high && `The ground drops about ${n(p.high)} feet there.`].filter(Boolean) };
    if (p.kind === "tunnel") return { title: p.name || "Tunnel without a name", said: [`${n(p.feet)} feet long.`, p.status !== "trail" && "Old tunnels can cave in, flood or be closed off."].filter(Boolean) };
    if (p.kind === "crossing") {
      const plain = { track: "Farm or forest track", drive: "Driveway or service road" }[p.road] ?? "Road without a name";
      return { title: p.name || plain, said: [{ under: "This road goes over the line on a bridge.", over: "This road goes under the line." }[p.how] ?? (p.size === 0 ? "A main road crosses here." : p.road ? "It crosses the line." : "This road crosses the line."), p.name && p.road && `${plain}.`].filter(Boolean) };
    }
    if (p.kind === "join" && p.feet) return { title: "Track in use between two parts", said: [`Trains run on it for about ${about(p.feet)}. Stay off it.`] };
    if (p.kind === "join") return { title: p.name ? `Meets the ${p.name}` : "Meets track in use", said: ["Trains run on the track that this line meets here."] };
    if (p.kind === "tour") return { title: p.name, said: [p.about, p.season].filter(Boolean) };
    if (p.kind === "gap") return { title: p.name ? `No bridge found over ${p.name}` : `No bridge found over ${p.what === "road" ? "a road" : "a stream"}`, said: [`The ground drops about ${n(p.drop)} feet over ${n(p.wide)} feet, and no map shows a bridge.`] };
    if (p.kind === "break") return { title: "Nothing mapped here", said: [`No source shows the line for ${about(p.feet)}.`] };
    if (p.kind === "slope") return { title: "Steep hillside above", said: [`It rises about ${n(p.rise)} feet within 100 feet of the track, along ${about(p.feet)}. Rocks and trees may have come down.`] };
    return { title: "Trees or brush over the track", said: [`They hide the track for about ${about(p.feet)} in the aerial photo of ${month(p.photo)}.`] };
  }

  return { state: data.state, date: data.date, STATUS, ORDER, KINDS, REPORTED, PASS, lines, byId, points, pointsOf, boundsOf, keyOf, lineOf, routeOf, turn, turnMile, turned, setReports, tell, mark, day, n, list, about, places: window.RAIL_PLACES?.[code] };
})();
