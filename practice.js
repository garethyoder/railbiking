"use strict";
// Two ways to try ride mode without a railroad: a ride that is made up, and a look at what the phone measures.
window.practice = function ({ app, plan, rider }) {
  const { page, state } = app, { measure, offline, el: h } = window;
  const SPEEDS = [8, 30, 120];
  let timer = 0, mile = 0, way = 1, speed = 0, aside = false, last = 0;

  // Along the line, or from stop to stop if there is a plan.
  function step() {
    const { route } = page.about(rider.id), time = Date.now(), goal = plan.target(rider.id, mile);
    if (goal.stop) way = goal.way; else if (goal.count) way = 0; else if (mile >= route.miles) way = -1; else if (mile <= 0) way = 1;
    const far = (SPEEDS[speed] * Math.min(time - last, 2000)) / 3600000;
    mile = measure.clamp(mile + way * (goal.stop ? Math.min(far, goal.left) : far), 0, route.miles);
    last = time;
    const at = measure.spotAt(route, mile), course = measure.bearing(measure.spotAt(route, Math.max(0, mile - 0.01)), measure.spotAt(route, Math.min(route.miles, mile + 0.01))) + (way < 0 ? 180 : 0);
    // Phones are never quite sure where they are, so this one is not either.
    const off = aside ? 220 : 0, right = ((course + 90) * Math.PI) / 180, shake = () => (Math.random() - 0.5) * 6;
    rider.feed({ spot: [at[0] + (off * Math.sin(right) + shake()) / (111320 * Math.cos((at[1] * Math.PI) / 180)), at[1] + (off * Math.cos(right) + shake()) / 111100], accuracy: 6, altitude: null, course: course % 360, speed: way ? SPEEDS[speed] * 0.447 : 0, time });
  }
  function start(line = state.selected ?? app.lines.reduce((a, b) => ((b.miles.rails ?? 0) > (a.miles.rails ?? 0) ? b : a)).id) {
    end();
    mile = plan.days(line).from; way = 1; speed = 1; aside = false; last = Date.now();
    rider.start(line, { rehearse: true });
    timer = setInterval(step, 1000);
    step();
  }
  function end() { clearInterval(timer); timer = 0; }
  rider.ended.add(end);
  const acts = () => [[`${SPEEDS[speed]} mph`, () => { speed = (speed + 1) % SPEEDS.length; rider.drawTop(); }], [aside ? "Back to the line" : "Leave the line", () => { aside = !aside; rider.drawTop(); }]];

  // ---------- phone check ----------
  async function facts() {
    const s = rider.state, space = await navigator.storage?.estimate?.().catch(() => null), kept = await navigator.storage?.persisted?.().catch(() => null), yes = (v) => (v ? "yes" : "no");
    const name = (await window.caches?.keys().catch(() => []))?.find((n) => n.startsWith("railbike-mapper-")), has = name && (await (await caches.open(name)).match(`data/${window.STATE.id}/lines.js`));
    return [
      ["Version", window.VERSION],
      ["Opened as an app", yes(offline.installed())],
      ["Opens with no service", yes(navigator.serviceWorker?.controller && has)],
      ["Service now", yes(navigator.onLine)],
      ["GPS", s.problem ?? (s.fix ? `within ${Math.round(s.fix.accuracy * 3.281)} ft${rider.practice ? " (practice)" : ""}` : rider.on ? "looking" : "off; start ride mode first")],
      ["Speed", s.pace === null ? "not known" : `${(s.pace * 2.237).toFixed(1)} mph`],
      ["Screen", `${innerWidth} by ${innerHeight}`],
      ["Kept awake", s.lock ? "yes" : s.keepOn ? "asked for, but not now" : "no"],
      ["Saved maps", offline.packs().length ? offline.packs().map((p) => `${p.name}: ${p.state}, ${p.done} of ${p.total} tiles, ${offline.mb(p.bytes)}`).join("; ") : "none"],
      ["Space", space ? `${offline.mb(space.usage)} used of ${offline.mb(space.quota)}${kept ? ", protected" : ", not protected"}` : "not known"],
      ["Browser", navigator.userAgent],
    ];
  }
  function check() {
    const list = h("dl"), said = h("p", { className: "small", role: "status" }), copy = h("button", { type: "button", className: "main" }, "Copy report");
    const box = h("div", { className: "check-phone" }, list, h("p", { className: "acts" }, copy), said, h("p", { className: "small" }, "The report does not say where you are."));
    const draw = async () => { const rows = await facts(); list.replaceChildren(...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])); };
    draw();
    const again = setInterval(() => { if (box.isConnected) draw(); else clearInterval(again); }, 1000);
    copy.addEventListener("click", async () => {
      const text = (await facts()).map(([k, v]) => `${k}: ${v}`).join("\n");
      try { await navigator.clipboard.writeText(text); said.textContent = "Copied. Paste it into a message."; } catch { said.textContent = "This browser did not allow copying."; }
    });
    return box;
  }
  return { start, end, acts, check, step, set mile(v) { mile = v; }, get mile() { return mile; } };
};
