"use strict";
// Plans: where a ride starts, where it stops or turns around, and where someone stays the night. Places are kept as spots
// on the ground, so that turning a line around, or newer map data, does not move them.
window.planner = function ({ app, say, onChange }) {
  const { map, page, state, lines, byId, shape, collection, pointPopup, phone } = app;
  const { ahead, store, measure, el: h } = window, { keyOf, turnMile, turned, tell, mark, STATUS, n: number } = window.model, { mi, miles, count } = page;
  const MOST = 20, USUAL = 6; // stops in a plan, and miles an hour until someone sets their own
  const button = (text, what, className = "") => { const b = h("button", { type: "button", className }, text); b.addEventListener("click", what); return b; };
  // A button that asks once more before it does something that cannot be undone.
  const twice = (text, sure, what) => { const b = button(text, () => { if (b.textContent === text) { b.textContent = sure; setTimeout(() => { b.textContent = text; }, 4000); } else what(); }, "link"); return b; };

  const plans = () => store.read("plans", {}), planOf = (id) => plans()[keyOf(id)] ?? { start: null, stops: [], reached: 0 };
  const speed = () => store.read("speed", null) ?? USUAL;
  function changed() { draw(); onChange(); }
  function keep(id, plan) {
    const all = plans();
    if (plan.start || plan.stops.length) all[keyOf(id)] = plan; else delete all[keyOf(id)];
    if (!store.write("plans", all)) say("This was not saved. There may be no space left.");
    changed();
  }

  // ---------- places ----------
  const placeAt = (id, mile) => ({ at: measure.spotAt(page.about(id).route, mile).map((v) => Math.round(v * 1e5) / 1e5), mile: Math.round(turnMile(id, mile) * 1000) / 1000 });
  const mileOf = (id, place) => measure.mileAt(page.about(id).route, place.at, turnMile(id, place.mile)).mile;
  // What is at a mile: the name of a road, a bridge or a tunnel there.
  function nameAt(id, mile) {
    const [near] = page.about(id).stops.filter((s) => Math.abs(s.mile - mile) < 0.04 && !ahead.isTrouble(s) && s.p.kind !== "join").sort((a, b) => Math.abs(a.mile - mile) - Math.abs(b.mile - mile));
    return near ? tell(near.p).title : "";
  }
  const label = (id, mile) => [`mile ${mi(mile)}`, nameAt(id, mile)].filter(Boolean).join(", ");

  // The days of a plan: each has parts, which run from one stop to the next, in either direction.
  function days(id) {
    const { route, stops: marks } = page.about(id), { start, stops } = planOf(id), from = start ? mileOf(id, start) : 0, list = [{ n: 1, parts: [] }];
    let last = from;
    for (const [i, stop] of stops.entries()) {
      const to = mileOf(id, stop);
      list[list.length - 1].parts.push({ stop, n: i + 1, from: last, to, ...ahead.part(route, last, to, marks, speed()) });
      last = to;
      if (stop.night && i < stops.length - 1) list.push({ n: list.length + 1, parts: [] });
    }
    return { list, from, last, parts: list.flatMap((day) => day.parts) };
  }
  // The next stop, seen from where someone is on their ride.
  function target(id, mile) {
    const { list, parts } = days(id), row = parts[planOf(id).reached ?? 0];
    if (!row) return { count: parts.length };
    const left = Math.abs(row.to - mile);
    return { ...row, count: parts.length, day: list.length > 1 ? list.find((day) => day.parts.includes(row)).n : null, left, hours: left / speed(), way: Math.sign(row.to - mile) || 1 };
  }
  const reach = (id, reached) => keep(id, { ...planOf(id), reached });

  // ---------- changing a plan ----------
  function add(id, mile) {
    const plan = planOf(id), { last } = days(id), n = plan.stops.length + 1;
    if (n > MOST) return say(`A plan can have ${MOST} stops.`);
    if (Math.abs(mile - last) < 0.03) return say(n > 1 ? "That is where the last stop is." : "That is where your ride starts.");
    keep(id, { ...plan, stops: [...plan.stops, { id: `${Date.now()}${Math.floor(Math.random() * 1000)}`, ...placeAt(id, mile) }] });
    say(`Stop ${n}: ${label(id, mile)}. It is ${miles(Math.abs(mile - last))} from ${n > 1 ? `stop ${n - 1}` : "the start"}.`);
  }
  const setStart = (id, mile) => { keep(id, { ...planOf(id), start: mile === null ? null : placeAt(id, mile), reached: 0 }); say(`Your ride starts at mile ${mi(mile ?? 0)}.`); };
  const setNight = (id, stop, night) => { const plan = planOf(id); keep(id, { ...plan, stops: plan.stops.map((s) => { const { night: _, ...rest } = s; return s.id === stop ? { ...rest, ...(night ? { night } : {}) } : s; }) }); };
  function drop(id, i) { const plan = planOf(id); keep(id, { ...plan, stops: plan.stops.filter((_, n) => n !== i), reached: Math.min(plan.reached ?? 0, i) }); }
  function moveUp(id, i) { const plan = planOf(id), stops = [...plan.stops]; [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; keep(id, { ...plan, stops, reached: Math.min(plan.reached ?? 0, i - 1) }); }

  // ---------- a plan in a link ----------
  // Places as latitude,longitude. "n" is a night, "s" the speed, and "r" a line that is turned around.
  function pack(id) {
    const { start, stops } = planOf(id), spot = ({ at: [lon, lat] }) => `${lat.toFixed(4)},${lon.toFixed(4)}`;
    return [spot(start ?? placeAt(id, 0)), ...stops.map((s) => `${spot(s)}${s.night ? "n" : ""}`), `s${speed()}`, ...(turned.has(id) ? ["r"] : [])].join("_");
  }
  // Anyone can write a link, so only what looks right comes in.
  function unpack(id, text) {
    const parts = String(text).split("_"), spots = [];
    let pace = null, back = false;
    for (const part of parts) {
      const spot = /^(-?\d{1,2}\.\d{4}),(-?\d{1,3}\.\d{4})(n?)$/.exec(part), said = /^s(\d{1,2}(?:\.\d)?)$/.exec(part);
      if (spot) spots.push({ at: [Number(spot[2]), Number(spot[1])], night: spot[3] === "n" });
      else if (said && said[1] >= 1 && said[1] <= 30) pace = Number(said[1]);
      else if (part === "r") back = true;
      else return null;
    }
    const { route } = page.about(id), found = spots.map(({ at, night }) => ({ ...measure.mileAt(route, at), night }));
    if (found.length < 2 || found.length > MOST + 1 || found.some(({ metres }) => metres > 500)) return null;
    const [start, ...stops] = found.map(({ mile, night }, i) => ({ ...(i ? { id: `${Date.now()}${i}` } : {}), ...placeAt(id, mile), ...(night ? { night } : {}) }));
    return { plan: { start, stops, reached: 0 }, pace, back };
  }
  // Someone opened a link with a plan in it.
  function arrive(id, text) {
    const theirs = unpack(id, text);
    if (!theirs) return say("The plan in this link is damaged. Here is the line.");
    const same = pack(id) === text, take = () => {
      if (theirs.back !== turned.has(id)) page.turn();
      if (theirs.pace && store.read("speed", null) === null) store.write("speed", theirs.pace);
      keep(id, theirs.plan);
      app.showTab("plan");
      say("This is the plan from the link.");
    };
    if (same) return app.showTab("plan");
    if (planOf(id).stops.length) say(`You have a plan for the ${byId.get(id).name} already. Use the one from the link instead?`, "Use it", take); else take();
  }
  const share = (id) => window.share.open(byId.get(id), { url: `${window.share.HOME}${app.plain(id)}/plan/${pack(id)}`, title: `Plan for the ${byId.get(id).name}`, tip: `Point a phone’s camera at this code to open your plan for the ${byId.get(id).name} there, or copy the link.` });

  // ---------- on the map ----------
  function draw() {
    const id = state.selected, marks = [];
    if (id && plans()[keyOf(id)]) {
      const { from, parts } = days(id);
      // On the way back someone passes the same places. Then one flag has both names.
      for (const [mile, name] of [[from, "Start"], ...parts.map((p) => [p.to, `Stop ${p.n}`])]) { const same = marks.find((m) => Math.abs(m.mile - mile) < 0.03); if (same) same.names.push(name); else marks.push({ mile, names: [name] }); }
    }
    const rows = marks.map(({ mile, names }) => shape("Point", measure.spotAt(page.about(id).route, mile), { icon: `goal ${names.join(", ").replace(/, S/g, ", s")}` }));
    app.whenReady(() => map.getSource("mine").setData(collection(rows)));
  }
  // For the box about a point.
  const acts = (p) => (p.mile === null || !p.line ? [] : [["Stop here", add], ["Start here", setStart]].map(([text, what]) => button(text, () => { pointPopup.remove(); change(p.line, () => what(p.line, turnMile(p.line, p.mile))); }, "link")));
  // On a computer the plan is beside the map, so it opens as soon as something changes. On a phone it would cover the map.
  function change(id, what) {
    if (state.selected !== id) app.select(id);
    if (!phone.matches) app.showTab("plan");
    what();
  }

  // What someone gets for holding a finger on the map, or for a click with the right mouse button.
  const popup = new maplibregl.Popup({ className: "point", maxWidth: "270px", offset: 12, closeOnClick: true });
  const boxAway = ([lon, lat], [[west, south], [east, north]]) => measure.metresBetween([lon, lat], [measure.clamp(lon, west, east), measure.clamp(lat, south, north)]);
  function menu(at, more = () => []) {
    const REACH = Math.max(150, 24 * (59000 / 2 ** map.getZoom())); // metres, or about what a finger covers
    const close = (l) => measure.nearest(l.pieces.map((p) => p.line), at).metres;
    let id = state.selected && close(byId.get(state.selected)) < REACH ? state.selected : null;
    if (!id) {
      const [best] = lines.filter((l) => boxAway(at, l.bounds) < REACH && Object.keys(l.miles).some((s) => state.on.has(s))).map((l) => ({ l, metres: close(l) })).filter(({ metres }) => metres < REACH).sort((a, b) => a.metres - b.metres);
      id = best?.l.id ?? null;
    }
    if (!id) return say(phone.matches ? "Hold your finger on a line, to plan a stop there." : "Right-click a line, to plan a stop there.");
    const { mile } = measure.mileAt(page.about(id).route, at), spot = measure.spotAt(page.about(id).route, mile), name = nameAt(id, mile);
    const act = (text, what, className) => button(text, () => { popup.remove(); what(); }, className);
    pointPopup.remove();
    popup.setLngLat(spot).setDOMContent(h("div", { className: "menu" }, h("p", {}, h("b", {}, `Mile ${mi(mile)}`), ` of the ${byId.get(id).name}${name ? `, ${name}` : ""}`),
      act("Stop here", () => change(id, () => add(id, mile)), "main"), act("Start here", () => change(id, () => setStart(id, mile))), more(id, mile, spot, act))).addTo(map);
    if (phone.matches) { app.setPanel(false); app.goTo(spot, 0, 100); }
  }

  // ---------- the page ----------
  const facts = (d) => `${miles(d.miles)}, about ${ahead.time(d.hours)}${d.up === null ? "" : d.up < 10 ? ", no climb" : `, ${number(d.up)} ft up`}`;
  const all = (parts) => ({ miles: parts.reduce((s, p) => s + p.miles, 0), hours: parts.reduce((s, p) => s + p.hours, 0), up: parts.some((p) => p.up === null) ? null : parts.reduce((s, p) => s + p.up, 0) });
  function onTheWay({ left, sure, guesses, main }) {
    const live = left.live ?? 0, bare = (left.bare ?? 0) + (left.trail ?? 0) + (left.gone ?? 0), known = sure.slice(0, 4).map((s) => `Mile ${mi(s.mile)}: ${tell(s.p).title}${mark(s.p)}`), more = sure.length - known.length;
    return [
      live >= 0.02 && h("p", { className: "alert stop" }, `${STATUS.live.name} on ${miles(live)} of it. Stay off that part.`),
      bare >= 0.05 && h("p", { className: "alert" }, `The rails are probably gone on ${miles(bare)} of it.`),
      known.length > 0 && h("div", { className: "alert" }, h("b", {}, "On the way"), h("ul", {}, [...known, ...(more > 0 ? [`and ${more} more`] : [])].map((words) => h("li", {}, words)))),
      (guesses > 0 || main > 0) && h("p", { className: "small" }, [main > 0 && `It crosses ${count(main, "main road")}.`, guesses > 0 && `${count(guesses, "place")} could be trouble. Nobody has checked ${guesses === 1 ? "it" : "them"}.`].filter(Boolean).join(" ")),
    ];
  }
  function render(box) {
    const id = state.selected;
    if (!id) return box.replaceChildren(h("h2", {}, "Plan a ride"), h("p", {}, "Choose a line first."), button("Choose a line", () => app.showTab("lines"), "main"));
    const { list, from, last, parts } = days(id), plan = planOf(id), { route } = page.about(id), many = list.length > 1;
    const pace = h("input", { type: "number", id: "speed", min: 1, max: 30, step: 0.5, value: speed(), inputMode: "decimal" });
    pace.addEventListener("change", () => { store.write("speed", Math.round(measure.clamp(Number(pace.value) || USUAL, 1, 30) * 10) / 10); changed(); });
    const at = h("input", { type: "number", id: "stop-mile", min: 0, max: mi(route.miles), step: 0.1, inputMode: "decimal", placeholder: `0 to ${mi(route.miles)}`, required: true });
    const form = h("form", { className: "adding" }, h("label", {}, "Stop at mile ", at), h("button", {}, "Add"));
    form.addEventListener("submit", (e) => { e.preventDefault(); add(id, measure.clamp(Number(at.value), 0, route.miles)); $("stop-mile")?.focus({ preventScroll: true }); });
    const row = (alone) => ({ stop, n, to, ...part }) => {
      const night = h("input", { type: "checkbox", checked: Boolean(stop.night) });
      night.addEventListener("change", () => setNight(id, stop.id, night.checked));
      return h("li", { className: n <= (plan.reached ?? 0) ? "done" : "" },
        h("div", { className: "leg" }, !alone && h("p", {}, facts(part)), onTheWay(part)),
        h("h4", {}, `Stop ${n}: ${label(id, to)}`),
        n < parts.length && h("label", { className: "check" }, night, "Stay the night here"),
        h("p", { className: "acts" }, button("Show", () => app.goTo(stop.at, 14), "link"), n > 1 && button("Move up", () => moveUp(id, n - 1), "link"), button("Remove", () => drop(id, n - 1), "link")));
    };
    const top = box.scrollTop;
    box.replaceChildren(...[
      h("header", {}, button(`‹ ${byId.get(id).name}`, () => app.showTab("lines"), "link back"), h("h2", {}, "Plan a ride")),
      h("p", { className: "on-line" }, `${byId.get(id).name}, ${miles(route.miles)}`),
      h("label", { className: "pace" }, "Riding speed ", pace, " miles an hour"),
      h("p", { className: "start" }, h("b", {}, `Start: ${label(id, from)}`), plan.start && button("Start at mile 0", () => setStart(id, null), "link")),
      ...list.map((day) => h("section", { className: "day" }, many && h("h3", {}, `Day ${day.n}: ${facts(all(day.parts))}`), h("ol", { className: "stops" }, day.parts.map(row(many && day.parts.length === 1))))),
      parts.length > 1 && h("p", { className: "total" }, h("b", {}, "All of it: "), `${facts(all(parts))}.`),
      !parts.length && h("p", {}, "Add the places where you want to stop or turn around. Any of them can be the end of a day."),
      form,
      h("p", { className: "small" }, phone.matches ? "Or hold your finger on the line on the map, or tap a sign there." : "Or right-click the line on the map, or click a sign there."),
      parts.length > 0 && Math.abs(last - from) >= 0.03 && button("Ride back to the start", () => add(id, from)),
      parts.length > 0 && button(phone.matches ? "Share this plan" : "Send this plan to a phone", () => share(id), "main"),
      parts.length > 0 && twice("Delete this plan", "Delete it for good?", () => keep(id, { start: null, stops: [], reached: 0 })),
      h("p", { className: "alert" }, h("b", {}, "A plan is not a permission. "), "Ask the owner before you go."),
      h("p", { className: "small" }, "The time is only the distance divided by your speed. Stops, and carrying your railbike around things, come on top."),
    ].flat().filter(Boolean));
    box.scrollTop = top;
  }
  const $ = (id) => document.getElementById(id);

  return { draw, menu, acts, target, reach, render, arrive, add, setStart, days, speed, label, share, planOf, pack, unpack, button, twice, tapped: () => app.showTab("plan") };
};
