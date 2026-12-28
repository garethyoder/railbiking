"use strict";
// Maps that are kept on the phone. The map asks for every tile here: one that is saved comes from the phone, and
// any other from its server.
window.offline = (() => {
  const { routeOf, turnMile, lineOf } = window.model, USGS = "https://basemap.nationalmap.gov/arcgis/rest/services/";
  // kb: how big a tile is on average, from a sample in Pennsylvania. It is only used to say how big a map will be.
  const MAPS = {
    topo: { url: (z, x, y) => `${USGS}USGSTopo/MapServer/tile/${z}/${y}/${x}`, last: 16, kb: { 14: 19, 15: 21, 16: 13.5 }, usual: 23 },
    satellite: { url: (z, x, y) => `${USGS}USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`, last: 16, kb: { 14: 22, 15: 26, 16: 27 }, usual: 16 },
    terrain: { url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, last: 12, kb: {}, usual: 120 },
  };
  const FIRST = 5, STATE_LAST = 7; // the whole state, seen from far away
  // Metres to each side of the line. The closest tiles are many and small, so of those a narrower strip is enough.
  const wide = (z) => (z >= 16 ? 800 : 1600);
  const AT_ONCE = 6, BATCH = 24, TRIES = 4;

  const column = (lon, z) => ((lon + 180) / 360) * 2 ** z;
  const rowOf = (lat, z) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
  const kx = (lat) => 111320 * Math.cos((lat * Math.PI) / 180), KY = 111100; // metres per degree
  function block(found, map, z, west, south, east, north) {
    const [x0, x1, y0, y1] = [column(west, z), column(east, z), rowOf(north, z), rowOf(south, z)].map(Math.floor);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) found.add(`${map}/${z}/${x}/${y}`);
  }
  // The tiles that cover some lines and the land beside them.
  function tilesFor(lines, maps) {
    const found = new Set();
    // A spot at least every 300 metres. Between those, the strip has no holes.
    const spots = lines.flatMap((line) => line.flatMap((b, n) => {
      const a = line[n - 1] ?? b, parts = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]) * kx(a[1]), Math.abs(b[1] - a[1]) * KY) / 300));
      return Array.from({ length: parts }, (_, i) => [0, 1].map((d) => a[d] + ((b[d] - a[d]) * (i + 1)) / parts));
    }));
    for (const map of maps) {
      for (let z = FIRST; z <= STATE_LAST; z++) block(found, map, z, ...window.STATE.box);
      for (let z = STATE_LAST + 1; z <= MAPS[map].last; z++) {
        const dy = wide(z) / KY;
        let before = null;
        for (const [lon, lat] of spots) {
          // Most spots of a line are too close to the last one to add anything.
          if (before && Math.abs(lon - before[0]) * kx(lat) < 100 && Math.abs(lat - before[1]) * KY < 100) continue;
          before = [lon, lat];
          const dx = wide(z) / kx(lat);
          block(found, map, z, lon - dx, lat - dy, lon + dx, lat + dy);
        }
      }
    }
    return [...found];
  }
  const sizeOf = (keys) => keys.reduce((sum, key) => { const [map, z] = key.split("/"); return sum + (MAPS[map].kb[z] ?? MAPS[map].usual); }, 0) * 1024;

  // ---------- tiles for the map ----------
  let kept = null;
  const keptKeys = () => (kept ??= window.store.keys("tiles").then((keys) => new Set(keys), () => new Set()));
  // Is there a coarser saved tile over this place? The map then shows that one, so nothing is missing.
  const covered = (all, map, z, x, y) => { for (let up = 1; z - up >= FIRST; up++) if (all.has(`${map}/${z - up}/${x >> up}/${y >> up}`)) return z - up > STATE_LAST; return false; };
  async function tile({ url }, { signal }) {
    const [map, z, x, y] = url.split("://")[1].split("/").map((part, i) => (i ? Number(part) : part)), key = `${map}/${z}/${x}/${y}`, all = await keptKeys();
    if (all.has(key)) { const data = await window.store.get("tiles", key).catch(() => null); if (data) return { data }; }
    try {
      const reply = await fetch(MAPS[map].url(z, x, y), { signal });
      if (!reply.ok) throw new Error(`The map server answered ${reply.status}.`);
      return { data: await reply.arrayBuffer() };
    } catch (error) {
      if (error.name !== "AbortError" && covered(all, map, z, x, y)) error = Object.assign(new Error("covered"), { name: "Covered" });
      throw error;
    }
  }

  // ---------- saving ----------
  // A saved map: which line, which part (in miles as the data files count them, or null for all of it) and which layers.
  const packs = () => window.store.read("maps", []);
  const jobs = new Map(), watchers = new Set();
  const tell = () => { for (const watcher of watchers) watcher(); };
  const change = (id, set) => { window.store.write("maps", packs().map((p) => (p.id === id ? { ...p, ...set } : p))); tell(); };
  const milesNow = ({ line, part }) => part.map((mile) => turnMile(lineOf(line).id, mile)).sort((a, b) => a - b);
  function shapesOf(pack) {
    const { id, pieces } = lineOf(pack.line);
    return pack.part ? window.measure.between(routeOf(id), ...milesNow(pack)) : pieces.map((p) => p.line);
  }
  const listed = new Map(); // making the list for a long line takes a moment
  function tilesOf(pack) {
    const key = JSON.stringify([pack.line, pack.part, pack.maps]);
    if (!listed.has(key)) { if (listed.size > 8) listed.clear(); listed.set(key, tilesFor(shapesOf(pack), pack.maps)); }
    return listed.get(key);
  }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const full = (error) => /quota/i.test(`${error?.name} ${error?.message}`);

  async function fetchTile(key, signal) {
    const [map, ...at] = key.split("/");
    for (let attempt = 1; ; attempt++) {
      try {
        const reply = await fetch(MAPS[map].url(...at), { signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : signal });
        if (reply.status === 404) return null; // the server has no such tile
        if (!reply.ok) throw new Error(`The map server answered ${reply.status}.`);
        return await reply.arrayBuffer();
      } catch (error) {
        if (signal.aborted || attempt >= TRIES) throw error;
        await wait(500 * 2 ** attempt);
      }
    }
  }

  async function run(id) {
    if (jobs.has(id)) return;
    const pack = packs().find((p) => p.id === id), stop = new AbortController();
    if (!pack || !lineOf(pack.line)) return;
    jobs.set(id, stop);
    change(id, { state: "saving", problem: null });
    let awake = null;
    try {
      // A phone that goes to sleep stops the download.
      awake = await navigator.wakeLock?.request("screen").catch(() => null);
      const keys = tilesOf(pack), have = new Set(await window.store.keys("tiles")), todo = keys.filter((key) => !have.has(key));
      let done = keys.length - todo.length, bytes = pack.bytes ?? 0, missing = 0, told = 0, ready = [];
      const flush = async () => {
        const rows = ready;
        ready = [];
        if (rows.length) await window.store.putAll("tiles", rows);
        const all = await keptKeys();
        for (const [key, data] of rows) { all.add(key); bytes += data.byteLength; }
        done += rows.length;
        if (Date.now() - told > 400) { told = Date.now(); change(id, { done: done + missing, total: keys.length, bytes }); }
      };
      change(id, { done, total: keys.length });
      const worker = async () => {
        while (todo.length) {
          if (stop.signal.aborted) throw stop.signal.reason;
          const key = todo.pop(), data = await fetchTile(key, stop.signal);
          if (data) ready.push([key, data]); else missing++;
          if (ready.length >= BATCH) await flush();
        }
      };
      try { await Promise.all(Array.from({ length: AT_ONCE }, worker)); } finally { if (!stop.signal.aborted) stop.abort(); await flush(); change(id, { done: done + missing, total: keys.length, bytes }); }
      change(id, { state: "saved", date: new Date().toISOString().slice(0, 10) });
    } catch (error) {
      if (packs().some((p) => p.id === id)) change(id, stop.signal.reason === "paused" ? { state: "paused", problem: null } : { state: "broken", problem: full(error) ? "The phone has no room left for this map." : navigator.onLine ? "The map server stopped answering." : "There is no connection." });
    } finally {
      jobs.delete(id);
      awake?.release();
      tell();
    }
  }
  async function save(line, part, maps) {
    navigator.storage?.persist?.(); // asks the phone not to throw the maps away when it runs low on space
    const old = packs().find((p) => p.line === line && JSON.stringify(p.part) === JSON.stringify(part));
    const id = old?.id ?? `${Date.now()}`;
    // Someone wants other maps while this one is still being saved: start over with those. What is there already stays.
    if (old && String(old.maps) !== String(maps)) { pause(id); while (jobs.has(id)) await wait(50); }
    if (old) change(id, { maps }); else window.store.write("maps", [...packs(), { id, line, name: lineOf(line).name, part, maps, state: "saving", done: 0, total: 0, bytes: 0 }]);
    tell();
    return run(id);
  }
  const pause = (id) => jobs.get(id)?.abort("paused");
  async function forget(id) {
    pause(id);
    while (jobs.has(id)) await wait(50);
    const own = packs().find((p) => p.id === id), rest = packs().filter((p) => p.id !== id), known = rest.filter((p) => lineOf(p.line));
    window.store.write("maps", rest);
    tell();
    // Tiles that another saved map needs stay. If one of those is of another state, nobody can tell here which ones it
    // needs, so only the tiles of this map go.
    const needed = new Set(known.flatMap(tilesOf)), mine = known.length < rest.length ? new Set(lineOf(own.line) ? tilesOf(own) : []) : null, rows = [];
    // iPhones take long to delete one tile, but no longer for a whole row of them.
    let row = null;
    for (const key of await window.store.keys("tiles")) { if (needed.has(key) || (mine && !mine.has(key))) row = null; else if (row) row[1] = key; else rows.push(row = [key, key]); }
    for (let i = 0; i < rows.length; i += 200) await window.store.remove("tiles", rows.slice(i, i + 200).map(([a, b]) => IDBKeyRange.bound(a, b)));
    kept = null;
    tell();
  }
  // Go on with whatever stopped by itself. What someone paused stays paused.
  function resume() {
    if (document.visibilityState === "visible" && navigator.onLine) for (const { id, state, problem } of packs()) if (state === "saving" || (state === "broken" && !/room/.test(problem))) run(id);
  }

  // ---------- on the page ----------
  const mb = (bytes) => { const v = bytes / 1048576; return `${v < 10 ? Math.max(0.1, v).toFixed(1) : Math.round(v)} MB`; };
  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const partName = (pack) => (!pack.part ? "Whole line" : lineOf(pack.line) ? `Mile ${milesNow(pack).map((m) => m.toFixed(1).replace(".0", "")).join(" to ")}` : "A part of it");

  // One saved map: how far along it is, and what can be done with it.
  function row(pack, withName = true) {
    const h = window.el, { id, state, done, total, bytes, problem } = pack, share = total ? Math.floor((100 * done) / total) : 0;
    const act = (text, what, className = "link") => { const b = h("button", { type: "button", className }, text); b.addEventListener("click", what); return b; };
    const what = { saving: `Saving, ${share}%`, saved: `Saved, ${mb(bytes)}`, paused: `Paused at ${share}%`, broken: `Stopped at ${share}%. ${problem}` }[state];
    const box = h("div", { className: "pack" },
      h("p", {}, h("b", {}, withName ? pack.name : partName(pack)), withName && `, ${partName(pack).toLowerCase()}`, h("small", {}, `${what}${pack.maps.includes("satellite") ? ", with satellite" : ""}`)),
      state !== "saved" && h("progress", { max: 100, value: share, ariaLabel: "Saved so far" }));
    const acts = h("p", { className: "acts" }, state === "saving" && act("Pause", () => pause(id)), ["paused", "broken"].includes(state) && act("Go on", () => run(id)));
    // Ask once more on the page itself. A browser's own question would stop the ride.
    const remove = act("Delete", () => { if (remove.textContent === "Delete") { remove.textContent = "Delete this map?"; setTimeout(() => { remove.textContent = "Delete"; }, 4000); } else forget(id); });
    acts.append(remove);
    box.append(acts);
    return box;
  }
  // Redraw a piece of the page whenever a map changes, for as long as it is on the page.
  function live(box, draw) {
    let seen = false;
    const watcher = () => { if (box.isConnected) seen = true; else if (seen) { watchers.delete(watcher); return; } draw(); };
    watchers.add(watcher);
    draw();
    return box;
  }
  const APPLE = "On an iPhone, first add this map to your home screen and open it from there. Safari and the app each keep their own maps, and Safari deletes them after a while.";

  // The box on a line's page. `part` is null for the whole line.
  function box(line, part) {
    const h = window.el, out = h("section", { className: "save" }), satellite = h("input", { type: "checkbox" });
    satellite.checked = packs().some((p) => p.line === line && p.maps.includes("satellite"));
    satellite.addEventListener("change", () => draw());
    const draw = () => {
      const maps = ["topo", "terrain", ...(satellite.checked ? ["satellite"] : [])], pack = packs().find((p) => p.line === line && JSON.stringify(p.part) === JSON.stringify(part));
      const same = pack && pack.maps.length === maps.length, bytes = sizeOf(tilesOf({ line, part, maps }));
      const go = h("button", { type: "button", className: "main", id: "save-map" }, `${pack && !same ? "Change saved map" : "Save for offline"}, about ${mb(bytes)}`);
      go.addEventListener("click", () => save(line, part, maps));
      out.replaceChildren(...[
        h("h3", {}, "Offline map"),
        pack && row(pack, false),
        !same && go,
        h("label", { className: "check" }, satellite, "Satellite too"),
        h("p", { className: "small" }, part ? "This part of the line, and about a mile to each side." : "The whole line, and about a mile to each side. For less, pick a stretch first."),
        isApple() && !installed() && h("p", { className: "alert" }, APPLE),
      ].filter(Boolean));
    };
    return live(out, draw);
  }

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", resume);
    addEventListener("online", resume);
  }
  return { MAPS, tilesFor, sizeOf, tilesOf, tile, packs, save, pause, forget, run, resume, row, box, live, tell, mb, installed, isApple, partName };
})();
