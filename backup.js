"use strict";
// Someone's plans and rides in one file: to keep somewhere safe, or to take along to another phone.
window.backup = (() => {
  const { store } = window, KIND = "railbike-mapper", WAY = 1; // WAY goes up when the file is written in a new way
  const things = async () => ({ plans: store.read("plans", {}), turned: store.read("turned", []), speed: store.read("speed", null), rides: await store.all("rides").catch(() => []) });

  async function save() {
    const now = new Date(), text = JSON.stringify({ kind: KIND, way: WAY, date: now.toISOString(), ...(await things()) });
    return window.rides.send(new File([text], `Railbike-Mapper-${now.toLocaleDateString("en-CA")}.json`, { type: "application/json" }), "My things from Railbike Mapper");
  }

  // ---------- opening one ----------
  // A file can be damaged, or made by someone else. So only what looks right comes in, piece by piece.
  const number = (v) => typeof v === "number" && Number.isFinite(v), words = (v, most) => (typeof v === "string" ? v.slice(0, most) : ""), list = (v) => (Array.isArray(v) ? v : []);
  const spot = (at) => Array.isArray(at) && number(at[0]) && number(at[1]) && Math.abs(at[0]) <= 180 && Math.abs(at[1]) <= 90;
  const isLine = (key) => typeof key === "string" && /^[a-z]{2}\/[a-z0-9-]{1,90}$/.test(key);
  const readPlace = (p) => (spot(p?.at) && number(p.mile) ? { at: p.at.slice(0, 2), mile: p.mile } : null);
  const readStop = (s) => { const place = readPlace(s), id = words(s?.id, 40); return place && id && { id, ...place, ...(s.night === true ? { night: true } : {}) }; };
  function readRide(one) {
    const points = list(one?.points).filter((p) => spot(p) && (p[2] === null || number(p[2])) && number(p[3])).map((p) => [...p.slice(0, 4), ...(p[4] ? [1] : [])]);
    if (points.length < 2) return null;
    const { id, line, name, practice, start, end } = one;
    return { id: words(id, 40), line: isLine(line) ? line : null, name: words(name, 100) || "Ride", practice: practice === true, start: number(start) ? start : points[0][3], end: number(end) ? end : points[points.length - 1][3], ...window.rides.sum(points), points };
  }
  // Adds what is not here yet. A plan that is here already stays as it is, so opening the same file twice does no harm.
  async function open(file) {
    const all = await file.text().then(JSON.parse).catch(() => null);
    if (all?.kind !== KIND) throw new Error("This is not a file from this map.");
    if (all.way > WAY) throw new Error("This file is from a newer version of the map. Update the map first.");
    const seen = new Set(await store.keys("rides")), rides = list(all.rides).map(readRide).filter((one) => one && one.id && !seen.has(one.id) && seen.add(one.id));
    await store.putAll("rides", rides.map((one) => [one.id, one]));
    const plans = store.read("plans", {});
    let added = 0;
    for (const [line, theirs] of Object.entries(all.plans ?? {})) {
      const stops = list(theirs?.stops).map(readStop).filter(Boolean), start = readPlace(theirs?.start);
      if (!isLine(line) || Object.hasOwn(plans, line) || !(start || stops.length)) continue;
      plans[line] = { start, stops, reached: 0 };
      added++;
    }
    const turned = [...new Set([...store.read("turned", []), ...list(all.turned).filter(isLine)])], speed = store.read("speed", number(all.speed) && all.speed >= 1 && all.speed <= 30 ? all.speed : null);
    if (![["plans", plans], ["turned", turned], ["speed", speed]].every(([key, value]) => store.write(key, value))) throw new Error("The phone did not save this. It may be out of space.");
    return { plans: added, rides: rides.length };
  }
  return { save, open };
})();
