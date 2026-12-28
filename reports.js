"use strict";
// Riders' reports about blocked spots: the form, what others say about a report, and what waits for service.
// All of it is picked from fixed words, and the server (server/reports/) checks it again.
window.reporter = function ({ app, plan, rider, say, onChange }) {
  const { page, byId } = app, { store, measure, el: h } = window, { REPORTED, points, setReports, day, lineOf } = window.model, { mi } = page, { button, twice } = plan;
  const $ = (id) => document.getElementById(id), code = window.STATE.id;
  const PLACE = "reports/", AGE = 365; // where the server has them, and the days until one drops off, as on the server
  // How long until the next look at the list, usually and on a ride, where the battery has to last. And how long a server is
  // left alone that has said no.
  const OFTEN = 45000, SELDOM = 300000, LATER = 600000;
  const here = location.protocol.startsWith("http"); // a page that was opened as a file has no server
  const date = (days = 0) => new Date(Date.now() - days * 86400000).toLocaleDateString("en-CA"); // 2026-12-28, where this device is
  const random = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (v) => "abcdefghijklmnopqrstuvwxyz234567"[v % 32]).join("");

  // ---------- what this device keeps ----------
  let list = store.read(`reports-${code}`, { at: 0, rows: [] }); // as the server last gave it, so that it is there without service too
  let said = store.read(`answers-${code}`, {}); // what someone here said about a report, or "mine" for one of their own
  let sender = store.read("sender", null), spare = [];
  const waiting = () => store.read("outbox", spare);
  const keep = (next) => { spare = next; return store.write("outbox", next); };
  const remember = (id, what) => { said = { ...said, [id]: what }; store.write(`answers-${code}`, said); };
  // A number that this device makes up for itself when it first sends something. It tells the server nothing but that two
  // answers to one report came from the same place.
  function number() { if (!sender) { sender = random(24); store.write("sender", sender); } return sender; }

  // ---------- on the map ----------
  function rows() {
    const oldest = date(AGE), out = waiting(), back = new Set(out.filter((m) => m.do === "remove").map((m) => m.id));
    const known = list.rows.filter((r) => r.last > oldest && !back.has(r.id)).map((r) => ({ ...r, said: said[r.id] ?? null, late: out.some((m) => m.do === "answer" && m.id === r.id) }));
    const own = out.filter((m) => m.do === "report" && m.state === code && !known.some((r) => r.id === m.id)).map(({ id, line, at, kind, pass, seen }) => ({ id, line, at, kind, pass, seen, last: seen, still: 0, gone: 0, wrong: 0, said: "mine", waiting: true }));
    return [...known, ...own];
  }
  let drawn = "[]";
  function draw() {
    const now = rows(), key = JSON.stringify(now);
    if (key === drawn) return;
    drawn = key;
    const byLine = () => { const all = new Map(); for (const p of points) if (p.kind === "report") all.set(p.line, `${all.get(p.line) ?? ""}${JSON.stringify({ ...p, i: 0 })}`); return all; };
    const before = byLine();
    setReports(now);
    const after = byLine();
    const changed = new Set([...before.keys(), ...after.keys()].filter((id) => before.get(id) !== after.get(id)));
    app.renew(changed);
    onChange(changed);
  }

  // ---------- from the server ----------
  // Only what looks right gets on the map. A kind that this version does not know yet still says that something is there.
  const is = (value, shape) => typeof value === "string" && shape.test(value), DATE = /^\d{4}-\d\d-\d\d$/, count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
  const check = (given) => given.filter((r) => is(r?.id, /^[a-z2-7]{16}$/) && is(r.line, /^[a-z0-9-]{1,90}$/) && is(r.seen, DATE) && is(r.last, DATE) && Array.isArray(r.at) && r.at.length === 2 && r.at.every(Number.isFinite))
    .map(({ id, line, at, kind, pass, seen, last, still, gone, wrong }) => ({ id, line, at, kind: Object.hasOwn(REPORTED, kind) ? kind : "other", pass, seen, last, still: count(still), gone: count(gone), wrong: count(wrong) }));
  let asked = 0, stored = 0, turn = 0, fine = true;
  function take(given) {
    const next = check(given), same = JSON.stringify(next) === JSON.stringify(list.rows);
    list = { at: Date.now(), rows: next };
    if (!same || Date.now() - stored > LATER) { stored = Date.now(); store.write(`reports-${code}`, list); }
    // What was said about a report that is no longer there can go.
    const there = new Set([...next, ...waiting()].map((r) => r.id));
    if (Object.keys(said).some((id) => !there.has(id))) { said = Object.fromEntries(Object.entries(said).filter(([id]) => there.has(id))); store.write(`answers-${code}`, said); }
    draw();
  }
  function connected(yes) { if (yes !== fine) { fine = yes; page.refresh(); } }
  async function ask() {
    const mine = ++turn;
    asked = Date.now();
    try {
      const reply = await fetch(`${PLACE}${code}.json`, { cache: "no-cache" }), { reports } = await reply.json();
      if (!reply.ok || !Array.isArray(reports)) throw new Error(`The server answered ${reply.status}.`);
      if (mine === turn) take(reports); // or something newer came in on the way
      connected(true);
    } catch { connected(false); }
  }

  // ---------- to the server ----------
  // Whatever someone sends goes into a list first, and out of it once the server has it. So nothing is lost without service.
  let running = null, held = 0;
  const outcome = new Map(), nameOf = (m) => `${m.do} ${m.id}`;
  const flush = () => (running ??= work().finally(() => { running = null; }));
  async function work() {
    while (here && Date.now() >= held) {
      const [next] = waiting();
      if (!next) return;
      const { state, ...message } = next;
      let reply, body;
      try {
        reply = await fetch(`${PLACE}${state}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...message, phone: number() }) });
        body = await reply.json();
      } catch { return connected(false); } // no service, or a hotel's Wi-Fi that answers for everyone
      if (reply.status === 429 || reply.status >= 500) { held = Date.now() + LATER; outcome.set(nameOf(next), { later: body.problem }); return; }
      if (reply.ok && !Array.isArray(body.reports)) return connected(false);
      keep(waiting().filter((m) => JSON.stringify(m) !== JSON.stringify(next)));
      outcome.set(nameOf(next), reply.ok ? { same: body.same } : { problem: body.problem ?? `The server answered ${reply.status}.` });
      // Someone else had reported the same thing before. This one then counts as an answer to it.
      if (body.same && state === code && body.same !== next.id && said[body.same] !== "mine") remember(body.same, "still");
      turn++;
      if (state === code && reply.ok) take(body.reports); else draw();
      connected(true);
    }
  }
  async function send(message) {
    outcome.delete(nameOf(message));
    held = 0;
    const kept = keep([...waiting().filter((m) => nameOf(m) !== nameOf(message)), { state: code, ...message }]);
    draw();
    await flush();
    const { problem, later, same } = outcome.get(nameOf(message)) ?? { waits: true }, waits = waiting().some((m) => nameOf(m) === nameOf(message));
    if (problem) return `This was not taken. ${problem}`;
    if (later) return `This is not sent yet. ${later} It goes out later by itself.`;
    if (waits) return kept ? "There is no service. This waits here, and goes out when the map is open and you have service again." : "There is no service, and no space left to keep this. It goes out if you leave the map open until you have service.";
    return { same };
  }
  async function look() { await flush(); await ask(); }

  // ---------- what people do ----------
  async function report(id, mile, kind, pass, seen) {
    const own = random(16), at = measure.spotAt(page.about(id).route, mile).map((v) => Math.round(v * 1e5) / 1e5);
    remember(own, "mine");
    const reply = await send({ do: "report", id: own, line: id, at, kind, pass, seen });
    say(typeof reply === "string" ? reply : reply.same ? "Thank you. Someone had reported this already, so yours confirms it." : "Thank you. Everyone can see it now.");
  }
  const practice = () => rider.practice && (say("This is a practice ride, so nothing is sent."), true);
  async function answer({ id, said: before }, what) {
    if (practice()) return;
    if (before !== "mine") remember(id, what);
    const reply = await send({ do: "answer", id, say: what, seen: date() });
    say(typeof reply === "string" ? reply : list.rows.some((r) => r.id === id) ? "Thank you. Everyone can see your answer." : "Thank you. This is off the map now.");
  }
  async function back({ id, waiting: unsent }) {
    if (practice()) return;
    if (unsent) { keep(waiting().filter((m) => m.id !== id)); draw(); return say("It was not sent yet, and now it is gone."); }
    const reply = await send({ do: "remove", id, seen: date() });
    if (typeof reply === "string") return say(reply);
    if (list.rows.some((r) => r.id === id)) remember(id, "gone");
    say(list.rows.some((r) => r.id === id) ? "Others have seen it too, so it stays until one more person says that it is gone." : "Your report is off the map.");
    draw();
  }

  // In the box about a report: what others can say about it.
  function asks(p) {
    if (p.kind !== "report") return null;
    const own = p.said === "mine", choice = (text, what) => { const go = button(text, () => answer(p, what)); go.setAttribute("aria-pressed", p.said === what); return go; };
    return h("div", { className: "ask" },
      h("p", {}, own ? "This is your report." : "Have you been there?"),
      h("div", {}, own ? [!p.waiting && p.last < date() && choice("Still there", "still"), twice("Take it back", "Take it back?", () => back(p))] : [choice("Still there", "still"), choice("Gone", "gone"), choice("Not true", "wrong")]),
      p.late && h("p", { className: "small" }, "Your answer waits for service."));
  }
  // In the boxes about everything else.
  const acts = (p) => (p.kind === "report" || p.kind === "tour" || p.mile === null || !p.line ? [] : [button("Report trouble here", () => { app.pointPopup.remove(); open(p.line, window.model.turnMile(p.line, p.mile)); }, "link")]);
  const menu = (id, mile, spot, act) => act("Report a blocked spot", () => open(id, mile));

  // ---------- the form ----------
  const box = $("report"), form = $("report-form");
  let about = null; // the line, and the exact mile, because the form shows less of it
  $("report-kinds").replaceChildren(...Object.entries(REPORTED).map(([what, name]) => h("label", { className: "choice" }, h("input", { type: "radio", name: "what", value: what, required: true }), h("img", { src: app.icon({ kind: "report", what }), alt: "" }), h("span", {}, name))));
  const mileNow = () => { const typed = $("report-mile").value; return about.mile !== null && typed === about.text ? about.mile : typed === "" ? null : measure.clamp(Number(typed), 0, page.about(about.id).route.miles); };
  function writeNear() {
    const mile = mileNow(), name = mile === null ? "" : plan.label(about.id, mile).split(", ").slice(1).join(", ");
    $("report-near").textContent = mile === null ? `You can also ${app.phone.matches ? "hold your finger on" : "right-click"} the spot on the map.` : name ? `At ${name}` : "";
  }
  function open(id, mile = null) {
    if (!here) return say("Reports only work on the map’s website, not in a file that you opened.");
    form.reset();
    about = { id, mile, text: mile === null ? "" : mile.toFixed(2) };
    Object.assign($("report-mile"), { value: about.text, max: page.about(id).route.miles.toFixed(2) });
    $("report-line").textContent = `of the ${byId.get(id).name}`;
    Object.assign($("report-day"), { value: date(), max: date(), min: date(AGE - 1) });
    $("report-seen").hidden = rider.on; // on a ride, it is now
    writeNear();
    box.showModal();
    box.scrollTop = 0;
  }
  $("report-mile").addEventListener("input", writeNear);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const { what, pass } = form.elements, mile = mileNow();
    box.close();
    if (!practice()) report(about.id, mile, what.value, pass.value, $("report-day").value || date());
  });
  // From ride mode: where someone is now.
  const atRider = () => open(rider.id, rider.state.fix ? rider.state.mile : null);

  // ---------- in words ----------
  const when = (time) => new Date(time).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  // On a line's page, if the list there may be an old one.
  const news = () => (!here ? "What riders report only shows on the map’s website." : fine ? null : list.at ? `There is no connection now. Reports are as of ${when(list.at)}.` : "The reports of other riders did not load.");
  // What has not been sent yet, for the page with everything that is saved.
  function unsent() {
    const TEXT = { still: "Still there", gone: "Gone", wrong: "Not true" };
    return waiting().map((m) => {
      const line = m.line && lineOf(`${m.state}/${m.line}`), title = m.do === "report" ? `${REPORTED[m.kind]}${line ? `, mile ${mi(measure.mileAt(page.about(line.id).route, m.at).mile)} of the ${line.name}` : ""}` : m.do === "answer" ? `Your answer: ${TEXT[m.say]}` : "Taking back your report";
      return h("div", { className: "pack" }, h("p", {}, h("b", {}, title), h("small", {}, `From ${day(m.seen)}. Waits to be sent.`)),
        h("p", { className: "acts" }, button("Send now", async () => { held = 0; await look(); if (waiting().length) say("There is still no service."); }, "link"), twice("Delete", "Delete it?", () => { keep(waiting().filter((other) => nameOf(other) !== nameOf(m))); draw(); onChange(new Set()); })));
    });
  }

  // ---------- keeping up to date ----------
  draw();
  if (here) {
    look();
    setInterval(() => { if (document.visibilityState === "visible" && Date.now() - asked >= (rider.on ? SELDOM : OFTEN)) look(); }, 5000);
    addEventListener("online", look);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") look(); });
  }
  return { open, atRider, asks, acts, menu, news, unsent, look, waiting, get list() { return list; }, get fine() { return fine; } };
};
