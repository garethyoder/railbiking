"use strict";
// The pages beside those of the lines: planning, which a computer has too, and on a phone also riding and what is saved.
// And the app itself, which opens with no service.
{
  const { app, store, offline, rides, el: h } = window, { map, page, phone, hooks, byId, state, calm, say } = app, { keyOf, lineOf, turnMile } = window.model;
  const $ = (id) => document.getElementById(id), body = document.body;
  let tab = "lines", rider = null, rehearsal = null, reports = null, late = false; // the list from the last time is drawn at once

  const recorder = window.recorder({ onChange: () => rider?.drawTrack() });
  const plan = window.planner({ app, say, onChange() { if (tab === "plan") plan.render($("plan")); if (rider?.on) rider.draw(); } });
  const { button, twice } = plan, { mi, miles } = page;
  app.showTab = showTab;
  rider = window.rider({ app, plan, recorder, say, practiceActs: () => rehearsal?.acts() ?? [], report: () => reports.atRider() });
  rehearsal = window.practice({ app, plan, rider });
  reports = window.reporter({ app, plan, rider, say, onChange(changed) {
    if (changed.has(state.selected)) news();
    if (tab === "saved") drawSaved();
    if (rider.on) { rider.drawTop(); rider.draw(); }
  } });

  // A new report about the line of the plan. Someone who is typing a mile would lose it if the page was written again, so then
  // it is `late` and waits until they are done. The click that ends the typing still has to find its button.
  function news() {
    const { activeElement: here } = document;
    late = $("plan").contains(here) && here.matches("input:not([type=checkbox])");
    if (late || tab !== "plan") return;
    plan.render($("plan"));
    if (here?.id && document.activeElement === body) $(here.id)?.focus({ preventScroll: true });
  }
  $("plan").addEventListener("focusout", () => { if (late) setTimeout(() => { if (late) news(); }, 400); });

  // ---------- pages ----------
  function showTab(name) {
    if (!phone.matches && name !== "plan") name = "lines"; // a computer has no other page
    tab = name;
    if (name === "ride" && rider.on && state.selected !== rider.id) app.select(rider.id);
    body.dataset.tab = name;
    for (const id of ["ride", "plan", "saved"]) $(id).hidden = id !== name;
    for (const b of $("tabs").children) if (b.dataset.tab === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    app.setPanel(true);
    if (!$("toast").querySelector("button")) $("toast").hidden = true; // what it says was about the page before
    if (name === "ride") rider.draw();
    if (name === "plan") {
      plan.render($("plan"));
      // All of the line, with the flags of the plan, above the page.
      if (phone.matches && state.selected && !rider.on) app.moveTo(byId.get(state.selected).bounds);
    }
    if (name === "saved") drawSaved();
    app.placeChart();
    page.redraw();
  }
  for (const b of $("tabs").children) b.addEventListener("click", () => { if (b.dataset.tab === tab && app.listOpen) app.setPanel(false); else showTab(b.dataset.tab); });
  Object.assign(hooks, {
    letGo: rider.letGo, turning: () => rider.following, acts: (p) => [...plan.acts(p), ...reports.acts(p)], asks: reports.asks, report: reports.open, news: reports.news, mine: plan.tapped, arrive: plan.arrive, plan: () => showTab("plan"),
    // Saving a map is for phones. The part is kept in the miles of the data files, which do not change when a line is turned around.
    extras: ({ line: { id }, route, from, to }) => (phone.matches ? [offline.box(keyOf(id), from <= 0 && to >= route.miles ? null : [from, to].map((mile) => Math.round(turnMile(id, mile) * 100) / 100).sort((a, b) => a - b))] : []),
    chartHome: () => (tab === "ride" && rider.on && rider.chartHost.isConnected ? rider.chartHost : null),
    onSelect(id) { plan.draw(); if (tab !== "lines" && !(tab === "ride" && rider.on && rider.id === id)) showTab("lines"); },
    onTurn(id) { plan.draw(); if (rider.on && rider.id === id) rider.turned(); },
    cover() {
      if (!phone.matches) return null;
      const bar = $("tabs").offsetHeight, p = $("panel").getBoundingClientRect();
      if (!p.height) return { bottom: bar, left: 0 };
      return innerWidth > innerHeight ? { bottom: bar, left: p.right } : { bottom: innerHeight - p.top, left: 0 };
    },
  });
  new ResizeObserver(() => {
    if (!phone.matches) return;
    const { bottom, left } = hooks.cover();
    body.style.setProperty("--cover", `${left ? $("tabs").offsetHeight : bottom}px`);
    rider.refit();
  }).observe($("panel"));
  phone.addEventListener("change", () => { if (!phone.matches) rider.stop(); page.refresh(); if (tab !== "lines") showTab(tab); });

  // Swiping down closes the list of lines. If the list is scrolled down, the finger scrolls it up first.
  {
    const panel = $("panel"), list = $("browse");
    let from = null, pulled = 0, last = null;
    const back = () => { panel.style.transition = calm ? "" : "transform 0.18s ease-out"; panel.style.transform = ""; };
    list.addEventListener("touchstart", (e) => {
      if (from && pulled) back();
      const { clientX: x, clientY: y } = e.touches[0];
      from = phone.matches && e.touches.length === 1 && list.scrollTop <= 0 ? { x, y } : null;
      pulled = 0;
    }, { passive: true });
    list.addEventListener("touchmove", (e) => {
      if (!from) return;
      const { clientX: x, clientY: y } = e.touches[0], down = y - from.y;
      // The first few pixels tell whether this is a pull down or something else.
      if (!pulled) {
        if (e.touches.length > 1 || down < 0 || Math.abs(x - from.x) > Math.max(down, 6)) { from = null; return; }
        if (e.cancelable) e.preventDefault(); // or the phone starts to scroll, and takes the finger away from us
        if (down < 6) return;
        panel.style.transition = "none";
      } else if (e.cancelable) e.preventDefault();
      last = { ...(last?.now ?? { y, at: e.timeStamp }), now: { y, at: e.timeStamp } };
      pulled = Math.max(down, 1);
      panel.style.transform = `translateY(${pulled}px)`;
    }, { passive: false });
    const done = (e) => {
      if (!from || !pulled) { from = last = null; return; }
      const speed = last && last.now.at > last.at ? (last.now.y - last.y) / (last.now.at - last.at) : 0; // pixels in a millisecond
      const close = e.type === "touchend" && (pulled > 90 || (pulled > 24 && speed > 0.5));
      from = last = null; pulled = 0;
      if (!close) { back(); return; }
      const shut = () => { panel.style.transition = panel.style.transform = ""; app.setPanel(false); };
      if (calm) { shut(); return; }
      const slide = panel.animate([{ transform: panel.style.transform }, { transform: "translateY(100%)" }], { duration: 160, easing: "ease-out", fill: "forwards" });
      slide.finished.then(() => { shut(); slide.cancel(); }, shut);
    };
    for (const event of ["touchend", "touchcancel"]) list.addEventListener(event, done);
  }

  // Holding a finger on the map plans a stop there. Not every phone tells the page about it, so this counts the time itself.
  // On a computer it is a click with the right button.
  let hold = 0, start = null;
  const letGo = () => { clearTimeout(hold); hold = 0; };
  map.on("touchstart", (e) => {
    letGo();
    if (!phone.matches || (e.points?.length ?? 1) > 1 || app.flight.on) return;
    const { lngLat, point } = e;
    hold = setTimeout(() => { hold = 0; navigator.vibrate?.(20); plan.menu(lngLat.toArray(), reports.menu); }, 600);
    start = point;
  });
  map.on("touchmove", (e) => { if (hold && start && Math.hypot(e.point.x - start.x, e.point.y - start.y) > 8) letGo(); });
  for (const event of ["touchend", "touchcancel", "dragstart", "zoomstart"]) map.on(event, letGo);
  map.on("contextmenu", (e) => { if (!phone.matches && !app.flight.on) plan.menu(e.lngLat.toArray(), reports.menu); });

  // ---------- saved ----------
  async function drawSaved() {
    const box = $("saved"), maps = h("div"), past = await recorder.list().catch(() => []), unsent = reports.unsent();
    offline.live(maps, () => maps.replaceChildren(...(offline.packs().length ? offline.packs().map((p) => offline.row(p)) : [h("p", {}, "None yet. Open a line and tap “Save for offline” while you have Wi-Fi.")])));
    const ride = (one) => h("div", { className: "pack" },
      h("p", {}, h("b", {}, `${one.name}${one.practice ? " (practice)" : ""}`), h("small", {}, `${new Date(one.start).toLocaleDateString("en-US", { dateStyle: "medium" })}: ${miles(one.miles)}, ${Math.round(one.up).toLocaleString("en-US")} ft up, ${window.ahead.time(one.hours, true)} moving`)),
      h("p", { className: "acts" }, button("Share GPX", () => rides.share(one.name, rides.gpx(one)), "link"), twice("Delete", "Delete this ride?", async () => { await recorder.remove(one.id); drawSaved(); })));
    // A file that came by mail can have lost its type. A phone would not let anyone pick it, so more types are welcome.
    const pick = h("input", { type: "file", accept: ".json,application/json,text/plain,application/octet-stream", hidden: true });
    pick.addEventListener("change", async () => {
      const [file] = pick.files;
      pick.value = ""; // so that the same file can be picked again
      if (!file) return;
      try {
        const added = Object.entries(await window.backup.open(file)).filter(([, n]) => n).map(([what, n]) => `${n} ${n === 1 ? what.slice(0, -1) : what}`);
        if (!added.length) return say("Everything in this file is already here.");
        // The page starts again with all of it, and then says so.
        store.write("said", `Added ${added.join(" and ")}.`);
        location.reload();
      } catch (error) { say(error.message); }
    });
    const check = h("details", { className: "group" }, h("summary", {}, "Phone check")), top = box.scrollTop, sample = byId.get(state.selected) ?? app.lines.reduce((a, b) => ((b.miles.rails ?? 0) > (a.miles.rails ?? 0) ? b : a));
    check.addEventListener("toggle", () => { if (check.open && check.children.length === 1) check.append(rehearsal.check()); });
    box.replaceChildren(...[
      h("h2", {}, "Saved"), window.install.card(),
      h("h3", {}, "Offline maps"), maps,
      h("h3", {}, "Rides"), past.length ? past.map(ride) : h("p", {}, "Start ride mode and tap “Record” to keep a ride."),
      unsent.length > 0 && [h("h3", {}, "Reports to send"), unsent],
      h("h3", {}, "Your things in a file"), h("p", {}, "Plans and rides, to keep somewhere safe or to open on another phone. Offline maps are not in it."),
      h("p", { className: "acts" }, button("Save my things", () => window.backup.save(), "link"), button("Open a saved file", () => pick.click(), "link"), pick),
      h("h3", {}, "Try it at home"), h("p", {}, "A practice ride moves you along a line, so that you can see how ride mode works."),
      button(`Practice ride: ${sample.name}`, () => rehearsal.start(sample.id), "main"), check,
      h("p", { className: "small" }, "Your position, plans and rides stay on this phone. Only a report that you send has a place in it. If you delete the app, only what you saved in a file is left."),
    ].flat(2).filter(Boolean));
    box.scrollTop = top;
  }

  // ---------- the app itself ----------
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    let wanted = false, asked = 0;
    // Someone in the middle of a ride is not asked. Neither is someone who opens the map for the first time: then no older
    // version is active, although an iPhone already calls the one that waits the controller.
    const offer = ({ waiting: worker, active }) => { if (!worker || !active || rider.on) return; say("A new version of this map is ready.", "Update", () => { wanted = true; worker.postMessage("update"); }); };
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (wanted) location.reload(); });
    navigator.serviceWorker.register("sw.js").then((reg) => {
      offer(reg);
      reg.addEventListener("updatefound", () => { const worker = reg.installing; worker?.addEventListener("statechange", () => { if (worker.state === "installed") offer(reg); }); });
      rider.ended.add(() => offer(reg));
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - asked > 3600000) { asked = Date.now(); reg.update().catch(() => {}); } });
      // The app's own files are kept for every state. The lines of a state only once someone has looked at it.
      navigator.serviceWorker.ready.then(({ active }) => active.postMessage({ keep: window.STATE.id }));
    }).catch(() => { /* without it the map needs service to open */ });
  }

  // The credits open by themselves and take a third of a small map. A tap on the button brings them back.
  if (phone.matches) setTimeout(app.foldCredits, 6000);

  // Where someone left off.
  $("tabs").firstElementChild.setAttribute("aria-current", "page");
  Object.assign(app, { rider, plan, recorder, rehearsal, reports });
  plan.draw();
  page.refresh();
  app.settle(true); // the sheet's true size is known only now
  const left = phone.matches ? store.read("ride", null) : null, line = left && lineOf(left.line);
  // A recording belongs to a ride. Without one, it is over.
  if (recorder.on && !line) recorder.stop();
  if (line) app.whenReady(() => rider.start(line.id));
  else if (app.brought) plan.arrive(state.selected, app.brought);
  const said = store.read("said", null);
  if (said) { store.write("said", null); say(said); }
}
