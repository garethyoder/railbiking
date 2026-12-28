"use strict";
// The states that the map has, and the files it is made of, in the order in which they belong.
window.STATES = [
  // id: its folder in data/. box: west, south, east, north. law: what a line's page links to under "Ask the owner first".
  { id: "pa", name: "Pennsylvania", box: [-80.6, 39.65, -74.6, 42.35], law: [
    ["trespassing", "https://codes.findlaw.com/pa/title-18-pacsa-crimes-and-offenses/pa-csa-sect-18-3503/"],
    ["railroad property", "https://codes.findlaw.com/pa/title-18-pacsa-crimes-and-offenses/pa-csa-sect-18-3504/"],
  ] },
];
{
  let kept = null;
  try { kept = localStorage.getItem("railbike-state"); } catch { /* nothing was kept */ }
  const find = (id) => window.STATES.find((s) => s.id === id);
  window.STATE = find(location.hash.slice(1).split("/")[0]) ?? find(kept) ?? window.STATES[0];
  const DATA = ["lines", "places", "heights", "points"].map((name) => `data/${window.STATE.id}/${name}.js`);
  const APP = ["el.js", "measure.js", "store.js", "model.js", "ahead.js", "offline.js", "qr.js", "line.js", "fly.js", "app.js", "settings.js", "record.js", "backup.js", "install.js", "plan.js", "ride.js", "reports.js", "practice.js", "phone.js"];
  for (const file of ["vendor/maplibre-gl.js", "data/outlines.js", ...DATA, ...APP]) {
    const script = document.createElement("script");
    script.src = file;
    script.async = false; // or they would run in the order in which they arrive
    script.onerror = () => { document.getElementById("list").textContent = "A part of the map did not load. Check your connection and open the page again."; };
    document.body.append(script);
  }
}
