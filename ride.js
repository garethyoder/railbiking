"use strict";
// Ride mode: where someone is, which way they ride, and what lies ahead.
window.rider = function ({ app, plan, recorder, say, practiceActs, report }) {
  const { map, page, lines, byId, calm, shape, collection, icon } = app;
  const { ahead, measure, store, el: h } = window, { tell, KINDS, STATUS, keyOf, lineOf, turned, n: number } = window.model, { mi, miles } = page, { button } = plan;
  const $ = (id) => document.getElementById(id);
  const FAR = 4800; // metres: beyond this, someone is not on their way back to the line but somewhere else
  const feetOf = (metres) => `${number(metres * 3.281)} ft`, awayOf = (metres) => (metres < 290 ? `${Math.max(50, Math.round((metres * 3.281) / 50) * 50)} feet` : `${mi(metres / 1609.344)} miles`);

  let on = false, id = null, practice = false, watch = null, asked = 0;
  let fix = null, mile = null, off = false, wasOn = false, away = null, problem = null, heading = null, way = 1, pace = null;
  let strays = ahead.strays(), ways = ahead.ways(), told = new Set();
  let following = false, northUp = false, touching = false, shown = null, settled = false, frame = 0, last = 0;
  let keepOn = store.read("keep-on", false), lock = null, lockSaid = "";

  // ---------- where ----------
  const PROBLEMS = {
    1: "This phone does not let the map see where you are. Allow location for it in the phone’s settings, then start again.",
    2: "The phone cannot find its position yet. It works best under open sky.",
    3: "Still looking for a GPS signal.",
  };
  function startWatch() {
    stopWatch();
    if (practice || !navigator.geolocation) return;
    asked = Date.now();
    // The time comes from the clock: what phones put on a position is not always in the same unit.
    watch = navigator.geolocation.watchPosition(({ coords: c }) => feed({ spot: [c.longitude, c.latitude], accuracy: c.accuracy, altitude: c.altitude, course: c.heading, speed: c.speed, time: Date.now() }),
      (e) => { problem = PROBLEMS[e.code]; drawTop(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  // Some phones stop telling where they are, for example just after the app was opened again. Then ask once more.
  // The first search for satellites can take a while, so that one is left alone for longer.
  setInterval(() => {
    if (watch === null || document.visibilityState !== "visible") return;
    const heard = fix && fix.time >= asked;
    if (Date.now() - (heard ? fix.time : asked) > (heard ? 6000 : 45000)) startWatch();
  }, 2000);
  function stopWatch() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; }

  // The way the line runs here, in riding direction. A compass is of no use beside so much steel.
  function along(route) {
    const [a, b] = [mile - way * 0.015, mile + way * 0.015].map((m) => measure.spotAt(route, measure.clamp(m, 0, route.miles)));
    return measure.metresBetween(a, b) > 1 ? measure.bearing(a, b) : heading;
  }
  function feed(next) {
    if (!on) return;
    problem = null;
    const { route, line } = page.about(id), before = mile, main = measure.mileAt(route, next.spot, mile), any = measure.nearest(line.pieces.map((p) => p.line), next.spot), was = off, close = Math.max(ahead.OFF, next.accuracy);
    // Not every phone says how fast it moves.
    const passed = fix ? (next.time - fix.time) / 1000 : 0, speed = Number.isFinite(next.speed) ? next.speed : passed > 0.5 && passed < 10 ? measure.metresBetween(fix.spot, next.spot) / passed : null;
    pace = speed === null ? pace : pace === null ? speed : pace + (speed - pace) * 0.4;
    fix = next;
    away = { ...any, main: main.metres, bearing: measure.bearing(fix.spot, any.spot) };
    off = strays(any.metres, fix.accuracy);
    // Off the line, the mile stays the one closest to where someone is.
    mile = main.mile;
    const riding = !off && main.metres < close;
    if (riding) { wasOn = true; way = ways(mile) || way; }
    if (off && !was && wasOn && any.metres < FAR) navigator.vibrate?.([400, 200, 400]);
    heading = riding ? along(route) : Number.isFinite(fix.course) && speed > 0.7 ? fix.course : heading;
    recorder.feed(fix, riding ? measure.heightAt(route, mile) : Number.isFinite(fix.altitude) ? fix.altitude * 3.281 : null);
    if (riding) arrived(before);
    if (app.state.selected === id) page.follow(mile);
    drawMe();
    drawTop();
    if (drawn === null || Math.abs(mile - drawn) >= 0.01 || was !== off) draw();
    move();
  }
  // At a stop of the plan, the next one is the goal. That can be back the way someone came. The phone may have been silent
  // for a while, so a stop also counts if it lies between the last place and this one.
  function arrived(before) {
    let reached = null, next = plan.target(id, mile);
    while (next.stop && (next.left <= 0.04 || (before !== null && (next.to - before) * (mile - next.to) > 0))) {
      reached = next.n;
      before = next.to;
      plan.reach(id, reached);
      next = plan.target(id, mile);
    }
    if (reached === null) return;
    if (next.stop) { way = next.way; ways.set(way); }
    navigator.vibrate?.(200);
    say(next.stop ? `Stop ${reached} reached. Stop ${next.n} is ${miles(next.left)} away.` : "This is the last stop of your plan.");
    drawn = null;
  }

  // ---------- the camera ----------
  const facing = () => (northUp ? 0 : heading ?? 0);
  // Low on the screen, in the middle of what is not covered, so that most of the map shows what is ahead.
  function middle() {
    const { width, height } = map.getContainer().getBoundingClientRect(), { left, bottom } = app.hooks.cover(), high = $("ride-top").children.length ? $("ride-top").getBoundingClientRect().bottom : 60, room = Math.max(40, height - bottom - high);
    return [(width + left) / 2 - width / 2, high + room * (northUp ? 0.5 : 0.68) - height / 2];
  }
  // The center that puts a spot at some place on the screen, when the map is turned.
  function centerFor(spot, bearing, zoom) {
    const [right, down] = middle(), b = (bearing * Math.PI) / 180, size = 512 * 2 ** zoom, at = maplibregl.MercatorCoordinate.fromLngLat(spot);
    const x = at.x - (right * Math.cos(b) - down * Math.sin(b)) / size, y = at.y - (right * Math.sin(b) + down * Math.cos(b)) / size;
    return new maplibregl.MercatorCoordinate(x, y).toLngLat();
  }
  function move() { if (!frame && on) { last = performance.now(); frame = requestAnimationFrame(step); } }
  function step(time) {
    frame = 0;
    if (!on || !fix) return;
    if (!shown) settled = false;
    const passed = Math.min(time - last, 200) / 1000, zoom = map.getZoom();
    last = time;
    drawArrow();
    if (!following || touching) return;
    const goal = { spot: fix.spot, bearing: facing() };
    shown ??= { spot: map.getCenter().toArray(), bearing: map.getBearing() };
    const soft = (rate) => (calm ? 1 : 1 - Math.exp(-passed * rate)), turn = ahead.turnFrom(shown.bearing, goal.bearing), metres = measure.metresBetween(shown.spot, goal.spot);
    // Too small to see: let the phone rest until something changes.
    const still = Math.abs(turn) < 0.7 && metres < 0.4 * (59000 / 2 ** zoom) * 1.3;
    if (still && settled) return;
    settled = still;
    shown = still || metres > 5000 ? { ...goal, bearing: still ? shown.bearing : goal.bearing } : { bearing: ahead.toward(shown.bearing, goal.bearing, soft(3)), spot: [0, 1].map((d) => shown.spot[d] + (goal.spot[d] - shown.spot[d]) * soft(4)) };
    map.jumpTo({ center: centerFor(shown.spot, shown.bearing, zoom), bearing: shown.bearing });
    if (!still) frame = requestAnimationFrame(step);
  }
  function follow(yes) {
    if (following === yes) { drawTools(); return; }
    following = yes;
    shown = null;
    if (yes && map.getZoom() < 14) map.jumpTo({ zoom: 15.2 });
    drawTools();
    if (yes) move();
  }
  // Two fingers zoom without letting go of the rider. One finger that drags looks around.
  map.on("touchstart", () => { touching = true; });
  for (const event of ["touchend", "touchcancel"]) map.on(event, (e) => { if (!e.originalEvent?.touches?.length) { touching = false; shown = null; move(); } });
  map.on("dragstart", (e) => { if (on && e.originalEvent && (e.originalEvent.touches?.length ?? 1) < 2) follow(false); });
  map.on("rotate", () => { $("north").firstElementChild.style.transform = `rotate(${-map.getBearing()}deg)`; if (on) drawArrow(); });

  // ---------- on the map ----------
  const ME = '<svg viewBox="0 0 48 48" width="48" height="48"><path class="cone" d="M24 24 10 1a28 28 0 0 1 28 0z" fill="#1a73e8" opacity=".35"/><circle cx="24" cy="24" r="10" fill="#1a73e8" stroke="#fff" stroke-width="3.5"/><path d="M24 16.5l5 11-5-2.6-5 2.6z" fill="#fff"/></svg>';
  const spot = h("div", { className: "me" });
  spot.innerHTML = ME;
  const me = new maplibregl.Marker({ element: spot, rotationAlignment: "map", pitchAlignment: "map" });
  function drawMe() {
    const { spot: at, accuracy } = fix;
    me.setLngLat(at).addTo(map);
    const ring = Array.from({ length: 33 }, (_, i) => { const a = (i / 16) * Math.PI; return [at[0] + (accuracy * Math.sin(a)) / (111320 * Math.cos((at[1] * Math.PI) / 180)), at[1] + (accuracy * Math.cos(a)) / 111100]; });
    app.whenReady(() => map.getSource("me").setData(collection(on && accuracy > 8 ? [shape("Polygon", [ring])] : [])));
    drawArrow();
  }
  function drawArrow() {
    spot.classList.toggle("blind", heading === null);
    me.setRotation(heading ?? 0);
    const back = $("way-back");
    if (back && away) back.style.transform = `rotate(${away.bearing - map.getBearing()}deg)`;
  }
  function drawTrack() {
    app.whenReady(() => map.getSource("track").setData(collection(window.rides.runs(recorder.points).filter((run) => run.length > 1).map((run) => shape("LineString", run.map((p) => p.slice(0, 2)))))));
  }

  // ---------- messages over the map ----------
  let said = "";
  function drawTop() {
    const box = $("ride-top"), rows = [];
    if (on) {
      const { route, stops } = page.about(id);
      if (practice) rows.push(["practice", "Practice, not your real position", ...practiceActs()]);
      if (problem) rows.push(["alert", problem]);
      if (fix && off) rows.push(["alert off", away.metres < 50 ? "You are almost back on the line." : away.metres < FAR ? `You are ${awayOf(away.metres)} from the line.` : `You are ${awayOf(away.metres)} from the ${byId.get(id).name}.`, "arrow"]);
      else if (fix) {
        const now = ahead.warnings(route, way, mile, stops), keys = new Set(now.map((w) => w.key));
        if (now.some((w) => !told.has(w.key))) navigator.vibrate?.(now.some((w) => w.grave && !told.has(w.key)) ? [300, 150, 300] : 150);
        told = keys;
        // Two are as many as someone can read on the way.
        for (const w of now.slice(0, 2)) rows.push([w.grave ? "alert grave" : "alert", w.text]);
      }
    }
    const key = JSON.stringify(rows);
    if (key === said) return;
    said = key;
    box.replaceChildren(...rows.map(([kind, text, ...acts]) => h("div", { className: kind, role: "status" }, acts[0] === "arrow" && arrow(), h("span", {}, text), acts.filter(Array.isArray).map(([name, what]) => button(name, what)))));
    drawArrow();
    refit(); // the messages cover some of the map
    app.reseat();
  }
  const arrow = () => { const a = h("i", { id: "way-back", ariaHidden: "true" }); a.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 2l7 18-7-4-7 4z" fill="currentColor"/></svg>'; return a; };
  function drawTools() {
    $("ride-tools").hidden = !on;
    $("recenter").hidden = following;
    $("north").setAttribute("aria-pressed", !northUp);
    $("north").setAttribute("aria-label", northUp ? "Turn the map with me" : "Keep north up");
  }
  $("north").addEventListener("click", () => { northUp = !northUp; follow(true); drawTools(); refit(); });
  $("recenter").addEventListener("click", () => follow(true));
  $("report-here").addEventListener("click", report);

  // ---------- the sheet ----------
  let drawn = null, held = false;
  const sheet = $("ride"), glance = h("div", { className: "glance" }), more = h("div", { className: "more" });
  const grip = button("", () => app.setPanel(!app.listOpen), "grip");
  grip.setAttribute("aria-label", "Show more or less");
  glance.addEventListener("click", () => { if (on) grip.click(); });
  // What changes with every few steps is apart from the buttons, so that those stay put under a finger.
  const lists = h("div"), chartHost = h("div", { id: "ride-chart" }), tail = h("div");
  more.append(lists, chartHost, tail);
  sheet.append(grip, glance, more);
  let tailKey = "";
  function drawTail() {
    const key = JSON.stringify([practice, recorder.on, keepOn, lockSaid]);
    if (key !== tailKey) { tailKey = key; tail.replaceChildren(button("Report a blocked spot", report, "wide"), recordRow(), awakeRow(), stopRow(), h("p", { className: "small" }, "The map does not know everything that can be on the track. Look ahead, and stop before every road, bridge and tunnel.")); }
    const words = $("recorded");
    if (words) { const g = recorder.sum(); words.textContent = `Recording: ${mi(g.miles)} miles, ${ahead.time(g.hours, true)} moving`; }
  }
  // Do not swap a button out from under a finger.
  sheet.addEventListener("pointerdown", () => { held = true; });
  for (const event of ["pointerup", "pointercancel"]) addEventListener(event, () => { if (held) { held = false; setTimeout(() => { if (stale) draw(); }, 50); } });
  let stale = false;

  const tile = (name, big, ...small) => h("div", { className: "tile" }, h("small", {}, name), h("b", {}, big), ...small.filter(Boolean).map((text) => h("span", {}, text)));
  const row = (s) => {
    const { title, said: words } = tell(s.p), b = button("", () => { app.turnOn(s.p); app.visit(s.p, 15); }, "place");
    b.append(h("img", { src: icon(s.p), alt: "" }), h("span", {}, h("b", {}, title), h("small", {}, `${KINDS[s.p.kind].guess ? "Estimate. " : s.p.kind === "report" ? "Reported. " : ""}${words[0] ?? ""}`)), h("strong", {}, ahead.far(s.ahead)));
    return h("li", {}, b);
  };
  // The places at the two ends of a line, if the data has them. Turned around, they change places too.
  const endName = (line, high) => { const ends = line.ends?.length === 2 ? line.ends : null; return ends ? ends[Number(high !== turned.has(line.id))] : ""; };

  function draw() {
    if (held) { stale = true; return; }
    stale = false;
    if (!on) return drawStart();
    drawn = mile;
    if (!fix) {
      glance.replaceChildren(h("p", { className: "wait" }, "Looking for your position. This can take a minute under trees."));
      lists.replaceChildren();
      drawTail();
      return;
    }
    const { route, line, stops } = page.about(id), next = ahead.next(way, mile, stops), [trouble, roads, works] = [ahead.isTrouble, ahead.isRoad, ahead.isWork].map((what) => next.filter(what));
    const track = ahead.track(route, way, mile), rails = ahead.rails(route, way, mile), end = way > 0 ? route.miles - mile : mile, goal = plan.target(id, mile), live = track.find((t) => t.status === "live"), toward = endName(line, way > 0);
    glance.replaceChildren(
      // Its whole name would lose its last word here, and that one matters.
      trouble[0] ? tile("Trouble", ahead.far(trouble[0].ahead), trouble[0].p.kind === "removed" ? "The bridge is gone" : tell(trouble[0].p).title, ahead.guess(trouble[0]) ? "Estimate" : trouble[0].p.kind === "report" && "Reported") : tile("Trouble", "–", "None is known ahead"),
      roads[0] ? tile("Road", ahead.far(roads[0].ahead), tell(roads[0].p).title) : tile("Road", "–", "None is mapped ahead"),
      goal.stop ? tile(`Stop ${goal.n}`, goal.left < ahead.HERE ? "Here" : ahead.far(goal.left), ahead.time(goal.hours), goal.day && `Day ${goal.day}`)
        : rails !== null && rails < end - 0.05 ? tile("Rails end", ahead.far(rails)) : tile("Line ends", ahead.far(end), toward));

    const other = button("I ride the other way", () => { way = -way; ways.set(way); heading = along(route); drawTop(); draw(); move(); }, "link"), some = (rows, most, none) => (rows.length ? h("ul", {}, rows.slice(0, most).map(row)) : h("p", {}, none));
    lists.replaceChildren(...[
      h("p", { className: "where" }, `${line.name}, mile ${mi(mile)} of ${mi(route.miles)}`, h("small", {}, [toward ? `Toward ${toward}` : `Toward mile ${way > 0 ? mi(route.miles) : 0}`, pace !== null && pace > 0.4 && `${mi(pace * 2.237)} miles an hour`, `GPS within ${feetOf(fix.accuracy)}`].filter(Boolean).join(", ") + ".")),
      off || away.main > Math.max(ahead.OFF, fix.accuracy) ? h("p", { className: "small" }, off ? "Distances are from the closest place on the line." : "You are on a side track. Distances are from the main track.") : null,
      other,
      h("p", { className: `now ${track[0].status === "live" ? "alert stop" : ""}` }, h("i", { className: `track ${track[0].status}` }), h("b", {}, STATUS[track[0].status].name), ` for the next ${miles(track[0].to)}. `, track[1] && `Then ${STATUS[track[1].status].name.toLowerCase()}. `, live && live !== track[0] && live !== track[1] && `Trains may run from ${ahead.far(live.from)} on.`),
      goal.stop && h("div", {}, h("h3", {}, `Stop ${goal.n} of ${goal.count}`), h("p", {}, `${plan.label(id, goal.to).replace(/^m/, "M")}: ${miles(goal.left)}, about ${ahead.time(goal.hours)}.`), button("Skip this stop", () => { plan.reach(id, goal.n); const then = plan.target(id, mile); if (then.stop) { way = then.way; ways.set(way); } draw(); }, "link")),
      !goal.stop && h("p", {}, goal.count ? "You have been at every stop of your plan." : "Hold your finger on the line on the map to add a stop."),
      h("h3", {}, "Trouble ahead"), some(trouble, 5, "None is known. That does not mean that there is none."),
      h("h3", {}, "Roads ahead"), some(roads, 3, "No road crossing is mapped ahead."),
      h("h3", {}, "Bridges and tunnels ahead"), some(works, 3, "None is mapped ahead."),
    ].flat().filter(Boolean));
    drawTail();
    app.placeChart();
  }
  function recordRow() {
    return h("div", { className: "switch" }, h("span", {}, recorder.on ? h("b", { id: "recorded" }) : h("b", {}, "Record this ride"), h("small", {}, recorder.on ? "It pauses while the phone is locked or the app is closed." : "Keep the screen on while you record. GPS stops when the phone locks.")),
      recorder.on ? button("Finish", async () => { const kept = await recorder.stop(); say(kept ? "Your ride is under Saved." : "There was nothing to keep yet."); draw(); }, "main") : button("Record", () => { recorder.start(keyOf(id), byId.get(id).name, practice); if (!keepOn) setKeepOn(true); if (fix) feed(fix); draw(); }, "main"));
  }
  function awakeRow() {
    const box = h("input", { type: "checkbox", checked: keepOn, id: "keep-on" });
    box.addEventListener("change", () => setKeepOn(box.checked));
    return h("label", { className: "check" }, box, h("span", {}, "Keep the screen on", h("small", {}, lockSaid || " uses more battery")));
  }
  const stopRow = () => button(practice ? "End the practice ride" : "Stop ride mode", stop, "end");

  function drawStart() {
    drawn = null;
    app.placeChart(); // back to the line's page
    const chosen = app.state.selected && byId.get(app.state.selected);
    glance.replaceChildren();
    tail.replaceChildren(); tailKey = "";
    lists.replaceChildren(...[h("h2", {}, "Ride"),
      chosen ? [h("p", {}, "The map follows you and shows how far it is to trouble, roads, and your next stop."), button(`Start: ${chosen.name}`, () => start(chosen.id), "main big"), button("Choose another line", () => app.showTab("lines"), "link")]
        : [h("p", {}, "Which line are you on?"), button("Find lines near me", findNear, "main big"), button("Choose from the list", () => app.showTab("lines"), "link")],
      h("div", { id: "near" }),
      h("p", { className: "alert" }, h("b", {}, "Ask the owner first. "), "Most old railroads are private property, and trains can still come on track that looks abandoned."),
      h("p", { className: "small" }, "The map can be wrong, and it does not know everything. Stop before you look at the phone.")].flat());
  }
  const boxAway = ([lon, lat], [[west, south], [east, north]]) => measure.metresBetween([lon, lat], [measure.clamp(lon, west, east), measure.clamp(lat, south, north)]);
  // The closest lines that are worth a ride: a mile or more, or with rails.
  function nearby(spot, most = 6) {
    const found = [];
    for (const { l, least } of lines.filter((l) => l.miles.all >= 1 || (l.miles.rails ?? 0) >= 0.1).map((l) => ({ l, least: boxAway(spot, l.bounds) })).sort((a, b) => a.least - b.least)) {
      if (found.length >= most && least > found[most - 1].metres) break;
      found.push({ l, metres: measure.nearest(l.pieces.map((p) => p.line), spot).metres });
      found.sort((a, b) => a.metres - b.metres);
    }
    return found.slice(0, most);
  }
  function findNear() {
    $("near").replaceChildren(h("p", {}, "Looking for your position."));
    navigator.geolocation.getCurrentPosition(({ coords: c }) => {
      const found = nearby([c.longitude, c.latitude]).map(({ l, metres }) => { const b = button("", () => app.select(l.id, true), "place"); b.append(h("span", {}, h("b", {}, l.name), h("small", {}, (l.miles.rails ?? 0) >= 0.05 ? `${miles(l.miles.rails)} with rails` : "No rails known")), h("strong", {}, ahead.far(metres / 1609.344))); return h("li", {}, b); });
      $("near")?.replaceChildren(h("ul", {}, found));
    }, (e) => $("near")?.replaceChildren(h("p", { className: "alert" }, PROBLEMS[e.code])), { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 });
  }

  // ---------- keeping the screen on ----------
  async function holdLock() {
    if (!on || !keepOn || document.visibilityState !== "visible" || (lock && !lock.released)) return;
    if (!navigator.wakeLock) { lockSaid = " is not possible on this phone. Change its auto-lock setting instead."; return; }
    try { lock = await navigator.wakeLock.request("screen"); lockSaid = ""; } catch { lock = null; lockSaid = " did not work. The battery may be low."; }
  }
  function setKeepOn(yes) {
    keepOn = yes;
    store.write("keep-on", yes);
    if (yes) holdLock().then(() => { if (lockSaid) draw(); }); else { lock?.release(); lock = null; lockSaid = ""; }
  }

  // ---------- starting and stopping ----------
  function start(line, { rehearse = false } = {}) {
    app.pointPopup.remove(); // or it would lie over what the ride has to say
    if (on) stop();
    if (app.flight.on) app.flight.end();
    if (app.state.is3d) app.set3d(false);
    on = true; id = line; practice = rehearse;
    fix = null; mile = null; off = false; wasOn = false; away = null; problem = null; heading = null; pace = null; drawn = null;
    strays = ahead.strays(); ways = ahead.ways(); told = new Set();
    // A plan that was ridden to its end starts over.
    const kept = plan.planOf(line);
    if (kept.stops.length && (kept.reached ?? 0) >= kept.stops.length) plan.reach(line, 0);
    const { from, parts } = plan.days(line), first = parts[kept.reached ?? 0] ?? parts[0];
    way = first ? Math.sign(first.to - (first.from ?? from)) || 1 : 1;
    if (app.state.selected !== line) app.select(line);
    app.showTab("ride");
    document.body.classList.add("riding");
    app.setPanel(false); // the map first: the three numbers stay in view
    if (!$("topo").checked && !$("satellite").checked) $("topo").click();
    northUp = false; following = false;
    startWatch();
    if (!practice) store.write("ride", { line: keyOf(line) });
    holdLock();
    follow(true); drawTop(); draw(); drawTrack();
  }
  function stop() {
    if (!on) return;
    on = false; following = false; practice = false;
    stopWatch();
    lock?.release(); lock = null;
    store.write("ride", null);
    me.remove();
    app.whenReady(() => map.getSource("me").setData(collection()));
    document.body.classList.remove("riding");
    if (recorder.on) recorder.stop().then((kept) => { if (kept) say("Your ride is under Saved."); });
    page.hover(null);
    for (const watcher of ended) watcher();
    app.setPanel(true);
    drawTools(); drawTop(); draw();
    map.easeTo({ bearing: 0, duration: calm ? 0 : 500 });
  }
  const ended = new Set();
  document.addEventListener("visibilitychange", () => {
    if (!on || document.visibilityState !== "visible") return;
    startWatch(); // some phones do not go on by themselves
    holdLock();
  });
  function refit() { shown = null; move(); }
  addEventListener("resize", refit);

  return {
    start, stop, feed, draw, drawTop, drawTrack, refit, chartHost, follow, ended, nearby, lineOf,
    letGo: () => { if (on) follow(false); },
    // The miles count from the other end now.
    turned() { if (!on) return; mile = null; way = -way; ways.set(way); if (fix) feed(fix); draw(); },
    get on() { return on; }, get id() { return id; }, get practice() { return practice; }, get following() { return on && following; },
    get state() { return { fix, mile, off, away, heading, way, pace, keepOn, lock: Boolean(lock && !lock.released), problem }; },
  };
};
