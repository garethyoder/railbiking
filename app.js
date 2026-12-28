"use strict";
{
  const { STATUS, ORDER, KINDS, lines, byId, points, boundsOf, routeOf, tell, places } = window.model;
  const { spotAt, mileAt, heightAt, partAt, unpack, clamp } = window.measure;
  const $ = (id) => document.getElementById(id), h = window.el;
  const phone = matchMedia("(max-width: 900px), (pointer: coarse)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [west, south, east, north] = window.STATE.box, WHOLE = [[west, south], [east, north]];

  // What the pages for planning and riding want to be told or asked. phone.js fills this in.
  const hooks = { letGo() {}, turning: () => false, acts: () => [], asks: () => null, report() {}, news: () => null, extras: () => [], chartHome: () => null, onSelect() {}, onTurn() {}, cover: () => null, mine() {}, plan() {}, arrive() {} };
  const state = { on: new Set(ORDER), selected: null, stretch: null, is3d: false, orbiting: false };

  // ---------- points ----------
  // Icons are drawn here, so the map needs no outside sprite or font server. `from` is the zoom from which a kind shows as an
  // icon; it is a dot for the two levels before that. What is only worked out stands in a dashed diamond, not in a circle.
  // What riders report has a yellow sign, like the warnings along a road.
  const LOOK = {
    report: { color: "#1c2329", fill: "#ffcf26", from: 9, sign: true, path: "M10.9 6.6h2.2l-.4 7h-1.4zM12 14.8a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z" },
    tour: { color: "#1565a8", from: 5, path: "M12 5l2 4.6 5 .4-3.8 3.3 1.2 4.9-4.4-2.6-4.4 2.6 1.2-4.9L5 10l5-.4z" },
    removed: { color: "#8a2f12", from: 10, hollow: true, path: "M4.6 8.6h5.2l-1.7 2.3H4.6zM19.4 8.6h-3.2l-1.7 2.3h4.9zM5.2 17.4v-4.6h2.3v4.6zM16.5 17.4v-4.6h2.3v4.6z" },
    trestle: { color: "#7a4a1e", from: 10, path: "M4.4 7.6h15.2v2.1H4.4zM8 9.7h1.8l-2 8.2H5.9zM14.2 9.7H16l2.1 8.2h-1.9zM11.1 9.7h1.8v8.2h-1.8zM7 13.2h10v1.5H7z" },
    tunnel: { color: "#2b2f36", from: 10, path: "M5.2 17.6v-5.2a6.8 6.8 0 0 1 13.6 0v5.2h-3v-5a3.8 3.8 0 0 0-7.6 0v5z" },
    noted: { color: "#b3261e", from: 10, hollow: true, path: "M12 5.6 19.2 18H4.8zM11.2 10l.3 4.2h1l.3-4.2zM12 15.2a.85.85 0 1 0 0 1.7.85.85 0 0 0 0-1.7z" },
    gap: { color: "#95560a", from: 11.5, guess: true, strokes: true, path: "M5.8 12.9c1.3-1.9 2.6-1.9 3.9 0M14.3 12.9c1.3-1.9 2.6-1.9 3.9 0M12 8.2v3.4M12 14.8v.2" },
    bridge: { color: "#4a5a68", from: 11.5, path: "M4.4 8h15.2v2.3H4.4zM4.9 17.4v-1.8a7.1 7.1 0 0 1 14.2 0v1.8h-2.3v-1.5a4.8 4.8 0 0 0-9.6 0v1.5z" },
    break: { color: "#95560a", from: 11.5, guess: true, strokes: true, path: "M6.6 12h2.6M10.8 12h2.4M14.8 12h2.6" },
    join: { color: "#b3261e", from: 12.5, path: "M10.7 18.4v-6L6.3 5.8h2.8L12 10.2l2.9-4.4h2.8l-4.4 6.6v6z" },
    gate: { color: "#8a2f12", from: 12.5, path: "M5 7h2v10.4H5zM17 7h2v10.4h-2zM7 8.6h10v1.7H7zM7 13.4h10v1.7H7zM7.6 13.6l8.2-4 .7 1.4-8.2 4z" },
    slope: { color: "#95560a", from: 12.5, guess: true, path: "M7 16 15.6 8v8zM8.6 8.2a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 0 0-2.2 0z" },
    brush: { color: "#95560a", from: 12.5, guess: true, path: "M12 7.4 9.2 11h1.6l-2.2 3.2h2.7v2h1.4v-2h2.7L13.2 11h1.6z" },
    crossing: { color: "#7d6000", from: 12.5, path: "M6.4 5.8 12 10.5l5.6-4.7 1.6 1.9L14 12l5.2 4.3-1.6 1.9-5.6-4.7-5.6 4.7-1.6-1.9L10 12 4.8 7.7z" },
  };
  const SIGNS = {
    overgrown: { path: "M12 6 8.7 10.2h1.8L7.7 14h3.4v3.2h1.8V14h3.4l-2.8-3.8h1.8z" },
    rocks: { path: "M6.6 14.6l1.5-3 2.3-.4 1.7 3.4zM12.7 14.6l.9-2.8 2.4-.5 1.5 3.3zM9.7 10.6l1.2-2.7 2.5.1 1.1 2.7-1.7.6-.7-.3-.8.3z" },
    tree: { path: "M5.8 12.9l5.3-1.7-.8-2.3 7.6.7-4.4 5.9-.9-2.6-5.3 1.7z" },
    washout: { strokes: true, path: "M6.4 10.4c1.3-1.6 2.5-1.6 3.8 0s2.5 1.6 3.8 0 2.5-1.6 3.7 0M7.6 14c1.2-1.5 2.1-1.5 3.2 0s2.2 1.5 3.3 0 1.7-1.4 2.4-.6" },
    bridge: { path: "M5.6 9.2h4.7l-1.6 2.1H5.6zM18.4 9.2h-3l-1.6 2.1h4.6zM6.8 15.6v-3.3h2v3.3zM15.2 15.6v-3.3h2v3.3z" },
    rails: { strokes: true, path: "M6.2 10.2h3.4M6.2 13.8h3.4M14.4 10.2h3.4M14.4 13.8h3.4M7.9 8.7v6.6M16.1 8.7v6.6" },
    gate: { path: "M7.9 11.2h8.2v5.4H7.9zM9.2 11.2V9.4a2.8 2.8 0 0 1 5.6 0v1.8h-1.6V9.4a1.2 1.2 0 0 0-2.4 0v1.8z" },
  };
  const ICON = 48, PRIORITY = Object.keys(LOOK);
  function drawIcon({ color, fill, path, hollow, guess, sign, strokes }) {
    const canvas = document.createElement("canvas"), c = canvas.getContext("2d");
    canvas.width = canvas.height = ICON;
    c.scale(ICON / 24, ICON / 24);
    c.beginPath();
    const light = hollow || guess || sign;
    if (guess || sign) { c.moveTo(12, 0.9); c.lineTo(23.1, 12); c.lineTo(12, 23.1); c.lineTo(0.9, 12); c.closePath(); } else c.arc(12, 12, 11, 0, 7);
    c.fillStyle = fill ?? (light ? "#fff" : color); c.fill();
    c.strokeStyle = light ? color : "#fff"; c.lineWidth = light ? 1.8 : 1.5; c.lineJoin = "round";
    if (guess) c.setLineDash([3, 1.7]);
    c.stroke();
    c.setLineDash([]);
    const drawn = new Path2D(path);
    c.fillStyle = c.strokeStyle = light ? color : "#fff";
    if (strokes) { c.lineWidth = sign ? 1.6 : 1.9; c.lineCap = "round"; c.stroke(drawn); } else c.fill(drawn, "evenodd");
    return canvas;
  }
  for (const [what, sign] of Object.entries(SIGNS)) SIGNS[what] = { ...LOOK.report, strokes: false, ...sign };
  for (const kind of [...Object.values(LOOK), ...Object.values(SIGNS)]) kind.icon = drawIcon(kind).toDataURL();
  const icon = (p) => (SIGNS[p.what] && p.kind === "report" ? SIGNS[p.what] : LOOK[p.kind]).icon;
  const shown = new Set(PRIORITY);
  const visible = (p) => shown.has(p.kind) && (!p.status || state.on.has(p.status));
  const shape = (type, coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type, coordinates } });
  const collection = (features = []) => ({ type: "FeatureCollection", features });
  // Driveways and farm tracks come one step later than roads.
  const levelOf = (p) => (p.kind === "crossing" && p.size === 2 ? "drive" : p.kind);
  const pointShape = (p) => shape("Point", p.at, { i: p.i, kind: p.kind === "report" && SIGNS[p.what] ? `report-${p.what}` : p.kind, level: levelOf(p), rank: PRIORITY.indexOf(p.kind) });
  const pointData = () => collection(points.filter((p) => p.line !== state.selected && visible(p)).map(pointShape));
  const ownPoints = () => collection(points.filter((p) => p.line && p.line === state.selected && visible(p)).map(pointShape));

  // ---------- light and dark ----------
  // The parts of the look that belong to the map. The rest is in style.css. The colors of the five kinds of line were checked
  // for people who cannot tell red from green: no two of them look alike to them. Every kind has a pattern of its own as well.
  const LOOKS = {
    light: { ground: "#e8ebe4", shadow: "#54605a", shine: "#ffffff", state: "#38454d", county: "#8b968f", edge: "#ffffff", words: "#26333b", soft: "#5d6a64", halo: "#f6f7f2",
      rails: "#5b34d6", live: "#b3261e", core: "#ffe9c9", bare: "#615d56", trail: "#228f61", gone: "#a29e96", topo: 1, sky: { "sky-color": "#8fbbe0", "horizon-color": "#e8eef0", "fog-color": "#e8eef0" } },
    dark: { ground: "#1f2629", shadow: "#05080a", shine: "#4d5b62", state: "#a3afb5", county: "#56636a", edge: "#12181b", words: "#dfe6ea", soft: "#94a3ab", halo: "#151b1e",
      rails: "#8c74ff", live: "#d94a2b", core: "#ffe9c9", bare: "#8c7d6d", trail: "#3bb693", gone: "#56524b", topo: 0.72, sky: { "sky-color": "#0f1a26", "horizon-color": "#2c3a42", "fog-color": "#2c3a42" } },
  };
  // Over aerial photos everything has to be brighter, with a dark edge.
  const PHOTO = { state: "#ffffff", county: "#d5dbd2", edge: "#10151a", words: "#ffffff", soft: "#eef2ec", halo: "#10151a", rails: "#a48cff", live: "#ff6a48", core: "#3a0d06", bare: "#fff3df", trail: "#3fd6a2", gone: "#979287" };
  const overPhoto = () => $("satellite").checked && $("satellite-opacity").value >= 45;
  const look = () => ({ ...LOOKS[document.documentElement.dataset.look], ...(overPhoto() ? PHOTO : {}) });

  // ---------- map ----------
  // Pictures that can be saved go through offline.js, which looks on the phone first.
  maplibregl.addProtocol("kept", window.offline.tile);
  const CREDIT = 'Maps: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>';
  const raster = (name) => ({ type: "raster", tiles: [`kept://${name}/{z}/{x}/{y}`], tileSize: 256, maxzoom: 16, attribution: CREDIT });
  // The USGS roads service draws each tile on request. The numbers are its road and road-label layers.
  const roads = {
    type: "raster", tileSize: 512, maxzoom: 17, attribution: CREDIT,
    tiles: ["https://carto.nationalmap.gov/arcgis/rest/services/transportation/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&dpi=96&format=png32&transparent=true&layers=show:2,3,8,9,16,17,18,19,20,21,22,29,30,31,32,33,35&f=image"],
  };
  const dem = () => ({ type: "raster-dem", tiles: ["kept://terrain/{z}/{x}/{y}"], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain Tiles</a>' });

  const ROUND = { "line-join": "round", "line-cap": "round" }, FLAT = { "line-join": "round" };
  const grow = (a, b, c, d = 1) => ["interpolate", ["linear"], ["zoom"], 6, a * d, 9, b * d, 13, c * d];
  const WIDE = { gone: [0.5, 1.2, 2.4], bare: [0.7, 1.5, 2.8], trail: [1.1, 2.2, 3.8], live: [2, 3.6, 5.4], rails: [2.4, 3.8, 5.6] };
  // The layers that draw the five kinds of line: rails with ties across them, a red line with a light dashed core where
  // trains may run, a thin plain line where the rails are gone, a green one for trails, and dots where nothing is left.
  function kindsOf(source, times = 1) {
    const chosen = source === "chosen", id = (name) => `${source}-${name}`, is = (s, ...more) => ["all", ["==", ["get", "s"], s], ...more], out = [];
    const add = (name, s, layout, paint, more = {}) => out.push({ id: id(name), type: "line", source, filter: is(s, ...(more.also ? [more.also] : [])), layout, paint, ...(more.minzoom ? { minzoom: more.minzoom } : {}) });
    for (const s of ["gone", "bare", "trail"]) add(`${s}-edge`, s, ROUND, { "line-width": grow(...WIDE[s].map((v) => v * times + (chosen ? 3 : 2))) });
    add("gone", "gone", ROUND, { "line-width": grow(...WIDE.gone, times), "line-dasharray": [0.1, 2.2] });
    add("bare", "bare", ROUND, { "line-width": grow(...WIDE.bare, times) }, { also: ["!", ["has", "rough"]] });
    add("bare-rough", "bare", FLAT, { "line-width": grow(...WIDE.bare, times), "line-dasharray": [4, 2.5] }, { also: ["has", "rough"] });
    add("trail", "trail", ROUND, { "line-width": grow(...WIDE.trail, times) });
    for (const s of ["live", "rails"]) {
      add(`${s}-edge`, s, ROUND, { "line-width": grow(...WIDE[s].map((v) => v * times + 2.4)) });
      if (s === "rails") add("rails-ties", s, FLAT, { "line-width": grow(...[6.5, 9.5, 14].map((v) => v * times)), "line-dasharray": [0.16, 0.62] }, { minzoom: chosen ? 7 : 8 });
      add(s, s, ROUND, { "line-width": grow(...WIDE[s], times) });
      if (s === "live") add("live-core", s, FLAT, { "line-width": grow(...WIDE.live.map((v) => v * times * 0.36)), "line-dasharray": [5, 4] }, { minzoom: chosen ? 7 : 8 });
    }
    return out;
  }
  const pieceShapes = (some) => some.flatMap((l) => l.pieces.map((p) => shape("LineString", p.line, { i: l.i, s: p.status, ...(p.rough ? { rough: 1 } : {}) })));

  const FONT = ["Regular", "system-ui", "Segoe UI", "Roboto"], BOLD = ["Semibold", "system-ui", "Segoe UI", "Roboto"];
  const text = (id, source, minzoom, layout, more = {}) => ({ id, type: "symbol", source, minzoom, layout: { "text-font": FONT, "text-max-width": 9, "text-padding": 3, ...layout }, paint: { "text-halo-width": 1.6 }, ...more });
  // The longest leg of a line's main route carries its name.
  const nameShape = (l) => {
    let n = 0;
    const leg = l.legs.map((count) => l.pieces.slice(n, (n += count))).sort((a, b) => b.reduce((s, p) => s + p.miles, 0) - a.reduce((s, p) => s + p.miles, 0))[0];
    return shape("LineString", leg.flatMap((p, i) => (i ? p.line.slice(1) : p.line)), { i: l.i, name: l.name, sort: -(l.miles.rails ?? 0) * 20 - l.miles.all });
  };
  const railsLine = (l) => (l.miles.rails ?? 0) >= 0.5, listed = (l) => l.miles.all >= 1 || (l.miles.rails ?? 0) >= 0.1;
  const TOWNS = [5, 7, 8.6, 10, 12];

  let map, ready = false;
  const whenReady = (what) => { if (ready) what(); else map.once("style.load", what); };
  try {
    map = new maplibregl.Map({
      container: "map", bounds: WHOLE, fitBoundsOptions: { padding: phone.matches ? 16 : { top: 24, bottom: 24, left: 30, right: 60 } }, maxPitch: 80, maxZoom: 18, minZoom: 5, attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          satellite: raster("satellite"), topo: raster("topo"), roads, dem: dem(), shade: dem(),
          state: { type: "geojson", data: shape("MultiLineString", window.OUTLINES[window.STATE.id] ?? []) },
          states: { type: "geojson", data: shape("MultiLineString", window.OUTLINES.all) },
          counties: { type: "geojson", data: shape("MultiLineString", (places?.borders ?? []).map(unpack)) },
          names: { type: "geojson", data: collection(lines.filter((l) => l.miles.all >= 1).map(nameShape)) },
          towns: { type: "geojson", data: collection((places?.towns ?? []).map(([name, lon, lat, size]) => shape("Point", [lon, lat], { name, size }))) },
          "county-names": { type: "geojson", data: collection((places?.counties ?? []).map(([name, lon, lat]) => shape("Point", [lon, lat], { name: `${name} County`.toUpperCase() }))) },
          lines: { type: "geojson", data: collection(pieceShapes(lines)), attribution: "Railroads: © OpenStreetMap contributors, US DOT, Penn State", tolerance: 0.4 },
          chosen: { type: "geojson", data: collection() }, section: { type: "geojson", data: collection() }, miles: { type: "geojson", data: collection() },
          points: { type: "geojson", data: pointData() }, own: { type: "geojson", data: collection() },
          track: { type: "geojson", data: collection() }, me: { type: "geojson", data: collection() }, mine: { type: "geojson", data: collection() },
        },
        layers: [
          { id: "ground", type: "background" },
          { id: "satellite", type: "raster", source: "satellite", layout: { visibility: "none" } },
          { id: "topo", type: "raster", source: "topo", layout: { visibility: "none" } },
          { id: "shade", type: "hillshade", source: "shade", paint: { "hillshade-exaggeration": 0.4 } },
          { id: "roads", type: "raster", source: "roads", layout: { visibility: "none" } },
          { id: "counties", type: "line", source: "counties", minzoom: 6.5, paint: { "line-width": 0.7, "line-opacity": 0.75 } },
          { id: "states", type: "line", source: "states", paint: { "line-width": 1.2, "line-dasharray": [3, 2] } },
          { id: "state", type: "line", source: "state", paint: { "line-width": 2, "line-dasharray": [3, 2] } },
          ...kindsOf("lines"),
          { id: "section", type: "line", source: "section", layout: ROUND, paint: { "line-color": "#ffc629", "line-width": 20, "line-opacity": 0.75 } },
          ...kindsOf("chosen", 1.35),
          // What the pointer has to touch. All lines come before the first symbols: in 3D, one after them would make the
          // map drape everything over the hills a second time.
          { id: "hit", type: "line", source: "lines", paint: { "line-opacity": 0, "line-width": 14 } },
          // Where someone rode, and how sure the phone is of where they are.
          { id: "track-casing", type: "line", source: "track", layout: ROUND, paint: { "line-color": "#fff", "line-width": 7, "line-opacity": 0.85 } },
          { id: "track", type: "line", source: "track", layout: ROUND, paint: { "line-color": "#0b57d0", "line-width": 3.5 } },
          { id: "me", type: "fill", source: "me", paint: { "fill-color": "#1a73e8", "fill-opacity": 0.14 } },
          text("county-names", "county-names", 7, { "text-field": ["get", "name"], "text-size": 11, "text-letter-spacing": 0.12 }, { maxzoom: 11 }),
          ...TOWNS.map((from, size) => text(`towns-${size}`, "towns", from, { "text-field": ["get", "name"], "text-size": [14, 13, 12.5, 12, 11.5][size], "text-font": size < 2 ? BOLD : FONT }, { filter: ["==", ["get", "size"], size] })).reverse(),
          text("names", "names", 9.6, { "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["get", "name"], "text-size": 12, "text-font": BOLD, "text-offset": [0, -0.9], "symbol-sort-key": ["get", "sort"], "text-max-angle": 35 }),
          text("names-rails", "names", 7.4, { "symbol-placement": "line-center", "text-field": ["get", "name"], "text-size": 12.5, "text-font": BOLD, "text-offset": [0, -1.1], "symbol-sort-key": ["get", "sort"], "text-max-angle": 40 }),
          ...["points", "own"].flatMap((source) => {
            const early = source === "own" ? 2.5 : 0;
            return [
              ...[["dots", (k) => LOOK[k].from - 2, (k) => LOOK[k].from]].flatMap(([name, from, to]) => PRIORITY.filter((k) => k !== "tour").map((k) => ({ id: `${source}-${name}-${k}`, type: "circle", source, minzoom: Math.max(5, from(k) - early), maxzoom: to(k) - early, filter: ["==", ["get", "level"], k], paint: { "circle-color": LOOK[k].fill ?? LOOK[k].color, "circle-radius": LOOK[k].fill ? 4.2 : 3.6, "circle-stroke-color": LOOK[k].fill ? LOOK[k].color : "#fff", "circle-stroke-width": LOOK[k].fill ? 1.5 : 1 } }))),
              ...["drive", ...PRIORITY.toReversed()].map((level) => ({ id: `${source}-${level}`, type: "symbol", source, minzoom: level === "drive" ? 13.8 - early / 2 : LOOK[level].from - early, filter: ["==", ["get", "level"], level], layout: { "icon-image": ["get", "kind"], "icon-size": ["interpolate", ["linear"], ["zoom"], 8, 0.72, 14, 1], "icon-padding": 0, "icon-allow-overlap": ["step", ["zoom"], level === "tour", 14, true] } })),
            ];
          }),
          // Mile markers stand on a post, so that a bridge does not have to give way to them.
          { id: "miles", type: "symbol", source: "miles", layout: { "icon-image": ["concat", "post ", ["get", "mile"]], "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true } },
          { id: "mine", type: "symbol", source: "mine", layout: { "icon-image": ["get", "icon"], "icon-anchor": "bottom", "icon-allow-overlap": true, "icon-ignore-placement": true } },
        ],
        sky: { "sky-color": "#8fbbe0", "horizon-color": "#e8eef0", "fog-color": "#e8eef0", "fog-ground-blend": 0.7 },
      },
    });
  } catch (error) {
    $("map").textContent = "This map needs WebGL, which is turned off or missing in this browser.";
    throw error;
  }
  map.on("style.load", () => {
    for (const [id, p] of [...Object.entries(LOOK), ...Object.entries(SIGNS).map(([what, sign]) => [`report-${what}`, sign])]) map.addImage(id, drawIcon(p).getContext("2d").getImageData(0, 0, ICON, ICON), { pixelRatio: 2 });
    ready = true;
    paintLook(); redraw(); drawChosen();
  });
  // Mile markers and goals are drawn when the map first needs them.
  map.on("styleimagemissing", ({ id }) => {
    const [what, ...rest] = id.split(" "), words = rest.join(" ");
    if (!["post", "goal", "pin"].includes(what)) return;
    const canvas = document.createElement("canvas"), c = canvas.getContext("2d"), font = `700 ${what === "goal" ? 26 : 22}px system-ui, sans-serif`;
    c.font = font;
    if (what === "pin") {
      canvas.width = 52; canvas.height = 64;
      c.beginPath(); c.arc(26, 25, 21, Math.PI * 0.8, Math.PI * 0.2); c.lineTo(26, 61); c.closePath();
      c.fillStyle = words; c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 4; c.lineJoin = "round"; c.stroke();
      c.beginPath(); c.arc(26, 24, 8, 0, 7); c.fillStyle = "#fff"; c.fill();
    } else if (what === "goal") {
      canvas.width = Math.ceil(c.measureText(words).width) + 28; canvas.height = 72;
      const x = canvas.width / 2;
      c.beginPath(); c.roundRect(3, 3, canvas.width - 6, 44, 12); c.moveTo(x - 11, 46); c.lineTo(x, 68); c.lineTo(x + 11, 46);
      c.strokeStyle = "#fff"; c.lineWidth = 6; c.lineJoin = "round"; c.stroke(); c.fillStyle = "#1d4f7c"; c.fill();
      c.font = font; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff"; c.fillText(words, x, 26);
    } else {
      canvas.width = Math.ceil(c.measureText(words).width) + 16; canvas.height = 60;
      for (const [style, width] of [["#fff", 8], ["#1c2329", 4]]) { c.strokeStyle = style; c.lineWidth = width; c.beginPath(); c.moveTo(canvas.width / 2, 28); c.lineTo(canvas.width / 2, 60); c.stroke(); }
      c.beginPath(); c.roundRect(2, 2, canvas.width - 4, 28, 8);
      c.fillStyle = "#fbfbf8"; c.fill(); c.strokeStyle = "#1c2329"; c.lineWidth = 3; c.stroke();
      c.font = font; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#1c2329"; c.fillText(words, canvas.width / 2, 17);
    }
    map.addImage(id, c.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: 2 });
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }));
  const scale = new maplibregl.ScaleControl({ unit: "imperial" });
  map.addControl(scale, "bottom-right");

  function paintLook() {
    if (!ready) return;
    const now = look(), set = (id, looks) => { for (const [name, value] of Object.entries(looks)) map.setPaintProperty(id, name, value); }, dark = LOOKS[document.documentElement.dataset.look].topo < 1;
    set("ground", { "background-color": now.ground });
    set("shade", { "hillshade-shadow-color": now.shadow, "hillshade-highlight-color": now.shine });
    for (const id of ["state", "states"]) set(id, { "line-color": now.state });
    set("counties", { "line-color": now.county });
    set("topo", { "raster-brightness-max": now.topo });
    // The roads come as a picture with black names. On dark ground, turn it into its negative and put the colors back.
    const negative = dark && !$("satellite").checked && !$("topo").checked;
    set("roads", { "raster-brightness-min": negative ? 1 : 0, "raster-brightness-max": negative ? 0 : 1, "raster-hue-rotate": negative ? 180 : 0 });
    // The thin lines only need an edge over a photo or the topo map, or while one of them is chosen.
    const busy = $("satellite").checked || $("topo").checked;
    for (const source of ["lines", "chosen"]) {
      for (const s of ORDER) { set(`${source}-${s}`, { "line-color": now[s] }); set(`${source}-${s}-edge`, { "line-color": now.edge }); }
      // A full dark edge would run the dots together to a black line.
      if (overPhoto()) set(`${source}-gone-edge`, { "line-color": "rgba(16, 21, 26, 0.38)" });
      for (const s of ["gone", "bare", "trail"]) map.setLayoutProperty(`${source}-${s}-edge`, "visibility", (busy || source === "chosen") && state.on.has(s) ? "visible" : "none");
      set(`${source}-bare-rough`, { "line-color": now.bare }); set(`${source}-rails-ties`, { "line-color": now.rails }); set(`${source}-live-core`, { "line-color": now.core });
    }
    for (let size = 0; size < TOWNS.length; size++) set(`towns-${size}`, { "text-color": now.words, "text-halo-color": now.halo });
    set("county-names", { "text-color": now.soft, "text-halo-color": now.halo });
    set("names", { "text-color": now.words, "text-halo-color": now.halo });
    set("names-rails", { "text-color": overPhoto() ? "#ffffff" : dark ? "#c4b7ff" : "#40229e", "text-halo-color": now.halo });
    map.setSky({ ...now.sky, "fog-ground-blend": 0.7 });
    // The samples beside the names of the kinds have the colors that the map has now.
    for (const s of [...ORDER, "core"]) $("kinds").style.setProperty(`--${s}`, now[s]);
    $("kinds").toggleAttribute("data-photo", overPhoto());
  }
  function setLook(name) {
    document.documentElement.dataset.look = name;
    $("dark").checked = name === "dark";
    paintLook();
  }

  // ---------- drawing state ----------
  let openPoint = null;
  const pointPopup = new maplibregl.Popup({ className: "point", maxWidth: "290px", offset: 12, closeOnClick: false, focusAfterOpen: false });
  // The keyboard goes on inside of it. The browser must not scroll there, because the map itself is on its way.
  pointPopup.on("open", () => [...pointPopup.getElement().querySelectorAll("a[href], button")].find((e) => e.offsetParent)?.focus({ preventScroll: true }));
  pointPopup.on("open", () => document.body.classList.add("telling"));
  pointPopup.on("close", () => { openPoint = seat = null; document.body.classList.remove("telling"); });
  const closePopup = () => pointPopup.remove();

  function redraw() {
    if (!ready) return;
    const one = state.selected, on = (id, yes) => map.setLayoutProperty(id, "visibility", yes ? "visible" : "none");
    for (const source of ["lines", "chosen"]) for (const layer of map.getStyle().layers) {
      if (layer.source !== source || layer.id === "hit") continue;
      on(layer.id, state.on.has(layer.filter[1][2]) || source === "chosen");
      // The others step back while one is chosen.
      if (source === "lines") map.setPaintProperty(layer.id, "line-opacity", one ? 0.45 : 1);
    }
    const seen = [...state.on], names = $("names").checked && !flight.playing;
    map.setFilter("hit", ["in", ["get", "s"], ["literal", seen]]);
    const which = (l) => l.miles.all >= 1 && (l.id === one || ORDER.some((s) => state.on.has(s) && (l.miles[s] ?? 0) >= Math.min(1, l.miles.all * 0.2)));
    const named = lines.filter(which), rails = new Set(named.filter((l) => l.id === one || (railsLine(l) && state.on.has("rails"))).map((l) => l.i));
    map.setFilter("names-rails", ["in", ["get", "i"], ["literal", [...rails]]]);
    map.setFilter("names", ["in", ["get", "i"], ["literal", named.filter((l) => !rails.has(l.i)).map((l) => l.i)]]);
    for (const id of ["names", "names-rails"]) on(id, names);
    for (const id of ["counties", "county-names", ...TOWNS.map((_, size) => `towns-${size}`)]) on(id, $("places").checked && (!flight.playing || id === "counties"));
    paintLook();
    drawPoints();
  }
  function drawPoints() {
    map.getSource("points")?.setData(pointData());
    map.getSource("own")?.setData(ownPoints());
    if (openPoint && !visible(openPoint)) closePopup();
  }
  // Riders have reported something, or said something about a report. `changed` has the lines that it is about.
  function renew(changed) {
    page.renew(changed);
    if (ready) drawPoints();
    if (openPoint?.kind !== "report") return;
    const same = points.find((p) => p.kind === "report" && p.id === openPoint.id), left = document.activeElement;
    if (!same) return closePopup();
    if (JSON.stringify({ ...same, i: 0 }) === JSON.stringify({ ...openPoint, i: 0 })) { openPoint = same; return; }
    const was = seat;
    showPoint(same);
    seat = was;
    reseat(); // it may say more now
    if (left !== document.body && left?.isConnected) left.focus({ preventScroll: true }); // someone may be typing somewhere else
  }

  // How close together the mile markers of the chosen line are, from each zoom level on.
  const SPACING = [{ from: 0, apart: 0 }, { from: 8, apart: 10 }, { from: 10, apart: 5 }, { from: 11.5, apart: 1 }, { from: 13.5, apart: 0.5 }];
  let spaced = null;
  function drawMiles() {
    if (!ready) return;
    const one = state.selected, apart = $("miles").checked && one ? SPACING.findLast(({ from }) => map.getZoom() >= from).apart : 0, route = apart && routeOf(one);
    spaced = apart;
    map.getSource("miles").setData(collection(route ? Array.from({ length: Math.floor(route.miles / apart) }, (_, i) => shape("Point", spotAt(route, (i + 1) * apart), { mile: (i + 1) * apart })) : []));
  }
  map.on("zoom", () => {
    const apart = $("miles").checked && state.selected ? SPACING.findLast(({ from }) => map.getZoom() >= from).apart : 0;
    if (apart !== spaced) drawMiles();
    $("zoom-hint").hidden = map.getZoom() >= 11.5;
  });

  // Where the chosen line starts and ends, and the place the chart is pointing at.
  const flag = (words) => new maplibregl.Marker({ element: h("div", { className: "flag" }, words), anchor: "left", offset: [10, 0] });
  const here = new maplibregl.Marker({ element: h("div", { className: "here" }) });
  let flags = [];
  function drawChosen() {
    flags.forEach((f) => f.remove());
    flags = [];
    if (!ready) return;
    const line = byId.get(state.selected);
    map.getSource("chosen").setData(collection(line ? pieceShapes([line]) : []));
    map.getSource("section").setData(collection(state.stretch ? [shape("MultiLineString", state.stretch)] : []));
    drawMiles();
    if (!line || flight.playing) return;
    const route = routeOf(line.id);
    flags = [["Mile 0", 0], [`Mile ${page.mi(route.miles)}`, route.miles]].map(([words, mile]) => flag(words).setLngLat(spotAt(route, mile)).addTo(map));
  }

  // Room for the box beside the line, or for the sheet that covers the lower part of a phone's screen.
  const cover = () => hooks.cover() ?? { bottom: listOpen ? innerHeight * 0.6 : 0, left: 0 };
  const padding = () => (phone.matches ? { top: 78, bottom: cover().bottom + 24, left: cover().left + 30, right: 50 } : { top: 60, bottom: 40, left: (state.is3d ? 246 : 60) + (listOpen ? 0 : listButton + 10), right: $("settings").hidden ? 130 : 320 });
  // In 3D the map library holds on to the height that the middle of the map had when a move began. If the ground there
  // loads later, the place we went to would be far too high on the screen. An empty move that is told to keep the camera
  // where it is makes the library let go. If the ground came in at the very end of the move, that takes a real one.
  let corrected = false;
  map.on("moveend", (e) => {
    if ($("in-view").checked && !flight.on) drawList();
    if (e.originalEvent || e.settled || !state.is3d || state.orbiting || flight.on || map.isMoving()) return;
    const center = map.getCenter();
    corrected = !corrected && Math.abs(map.queryTerrainElevation(center)) > 25 * $("height").value;
    if (corrected) map.easeTo({ center, duration: calm ? 0 : 300 }); else map.easeTo({ duration: 0, freezeElevation: true }, { settled: true });
  });
  const cameraFor = (bounds) => map.cameraForBounds(bounds, { padding: padding(), maxZoom: 15 });
  function moveTo(bounds, now = calm) {
    stopOrbit();
    hooks.letGo();
    map.easeTo({ ...cameraFor(bounds), pitch: state.is3d ? 62 : 0, bearing: state.is3d ? map.getBearing() || -20 : 0, duration: now ? 0 : 1400 });
  }
  // Until someone moves the map, the state fills whatever a phone's sheet leaves free of it.
  let untouched = true;
  map.on("movestart", (e) => { if (e.originalEvent) untouched = false; });
  const settle = (now) => { if (phone.matches && untouched && !state.selected) moveTo(WHOLE, now); };
  function goTo(spot, zoom = 12, lower = 0) {
    untouched = false;
    stopOrbit();
    hooks.letGo();
    flight.pause();
    const { top, bottom, left, right } = padding();
    map.easeTo({ center: spot, zoom: Math.max(map.getZoom(), zoom), offset: [(left - right) / 2, (top - bottom) / 2 + lower], duration: calm ? 0 : 900 });
  }
  // Someone who turns a phone on its side gets another shape of map. What was in the middle of it stays there.
  const free = () => { const { top, bottom, left, right } = padding(); return [(left - right) / 2, (top - bottom) / 2]; };
  let middle = null;
  map.on("moveend", () => {
    if (!phone.matches || hooks.turning()) return;
    const { width, height } = $("map").getBoundingClientRect(), [x, y] = free();
    middle = map.unproject([width / 2 + x, height / 2 + y]);
  });
  matchMedia("(orientation: portrait)").addEventListener("change", () => {
    const center = middle;
    if (phone.matches && center && !flight.on && !hooks.turning()) map.once("resize", () => requestAnimationFrame(() => { if (seat) reseat(); else map.easeTo({ center, offset: free(), duration: 0 }); }));
  });
  const home = () => (state.stretch ? boundsOf(state.stretch) : state.selected ? byId.get(state.selected).bounds : WHOLE);
  function set3d(on) { flight.end(); showTerrain(on); moveTo(home()); }
  function showTerrain(on) {
    state.is3d = on;
    $("mode").setAttribute("aria-pressed", on);
    $("mode").textContent = on ? "Back to flat map" : "3D view";
    $("controls-3d").hidden = !on;
    map.setTerrain(on ? { source: "dem", exaggeration: Number($("height").value) } : null);
  }
  function stopOrbit() {
    state.orbiting = false;
    $("orbit").setAttribute("aria-pressed", "false");
    $("orbit").textContent = "Circle around";
  }
  function orbit(last) {
    requestAnimationFrame((now) => {
      if (!state.orbiting) return;
      map.setBearing(map.getBearing() + Math.min(now - last, 100) * 0.008);
      orbit(now);
    });
  }

  // ---------- flyover ----------
  let before = null; // how things were, to put them back when the flight is over
  const spot = h("div", { id: "flight-spot", className: "here" });
  const flight = window.flyover({
    map, calm, lift: () => Number($("height").value), onPlay: lighten,
    onMove(mile, telling, crossing) {
      const route = routeOf(state.selected), { x, y } = map.project(spotAt(route, mile));
      spot.style.transform = `translate(${x}px, ${y}px)`;
      if (!telling) return;
      page.follow(mile);
      $("flight-text").textContent = crossing ? "Crossing a gap" : `Mile ${mile.toFixed(1)}, ${Math.round(heightAt(route, mile)).toLocaleString("en-US")} ft`;
    },
    onEnd() {
      document.body.classList.remove("flying");
      spot.remove();
      page.hover(null);
      showTerrain(before.is3d);
      if (before.bare && $("satellite").checked) $("satellite").click();
      if (before.sheet) setPanel(true);
      before = null;
      redraw(); drawChosen();
      moveTo(home());
      $("fly")?.focus({ preventScroll: true });
    },
  });
  // In 3D, the scale bar and the names slow the camera down a lot, so they are only there while the flight is paused.
  function lighten(on) {
    if (on === !map.hasControl(scale)) return;
    if (on) map.removeControl(scale); else map.addControl(scale, "bottom-right");
    redraw(); drawChosen();
  }
  function fly(from, to) {
    stopOrbit(); hooks.letGo(); popup.remove(); closePopup();
    before ??= { is3d: state.is3d, sheet: phone.matches, bare: !$("satellite").checked && !$("topo").checked };
    if (!state.is3d) showTerrain(true);
    if (before.bare && !flight.on) $("satellite").click();
    map.getCanvasContainer().append(spot);
    if (phone.matches) setPanel(false);
    document.body.classList.add("flying");
    flight.start(routeOf(state.selected), from, to);
  }

  // ---------- the list, and the page of a line ----------
  const ROWS = 60;
  let most = ROWS;
  const SORTS = {
    rails: (a, b) => (b.miles.rails ?? 0) - (a.miles.rails ?? 0) || b.miles.all - a.miles.all,
    long: (a, b) => b.miles.all - a.miles.all,
    name: (a, b) => a.name.localeCompare(b.name, "en", { numeric: true }),
  };
  const mapView = () => { const b = map.getBounds(); return [[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]]; };
  const meets = (a, b) => a[0][0] <= b[1][0] && a[1][0] >= b[0][0] && a[0][1] <= b[1][1] && a[1][1] >= b[0][1];
  function found() {
    const words = $("search").value.trim().toLowerCase().split(/\s+/).filter(Boolean), view = $("in-view").checked && mapView();
    return lines.filter((l) => (words.length || listed(l)) && ORDER.some((s) => state.on.has(s) && (l.miles[s] ?? 0) >= 0.03) && words.every((w) => l.words.includes(w)) && (!view || meets(l.bounds, view))).sort(SORTS[$("sort").value]);
  }
  function drawList() {
    const rows = found(), short = page.miles;
    $("found").textContent = rows.length === 1 ? "1 line" : `${rows.length.toLocaleString("en-US")} lines`;
    $("list").replaceChildren(...rows.slice(0, most).map((l) => {
      const rails = l.miles.rails ?? 0, bar = h("span", { className: "bar thin" }, ORDER.filter((s) => l.miles[s]).map((s) => { const part = h("i", { className: s }); part.style.flexGrow = l.miles[s]; return part; }));
      const go = h("button", { type: "button" }, h("b", {}, l.name), h("small", { className: "mi" }, short(l.miles.all)), h("small", { className: "where" }, `${rails >= 0.05 ? `${short(rails)} with rails. ` : l.miles.live >= 0.05 && l.miles.live > l.miles.all / 2 ? "Trains may run. " : ""}${l.counties.join(", ")}`), bar);
      go.addEventListener("click", () => select(l.id, true));
      return h("li", { className: l.id === state.selected ? "active" : "" }, go);
    }));
    if (rows.length > most) {
      const more = h("button", { type: "button", className: "link" }, `Show more (${(rows.length - most).toLocaleString("en-US")} left)`);
      more.addEventListener("click", () => { most += ROWS * 3; drawList(); });
      $("list").append(h("li", { className: "more-rows" }, more));
    }
    if (!rows.length) $("list").append(h("li", { className: "empty" }, "No line matches. Try fewer words, or turn on more kinds above."));
  }

  const page = window.linePage({
    icon,
    extras: (now) => hooks.extras(now),
    news: () => hooks.news(),
    onPick: (id) => select(id, Boolean(id)),
    onSection: (some) => { flight.end(); state.stretch = some; drawChosen(); moveTo(home()); },
    onTurn(from, to) {
      drawChosen();
      if (openPoint) showPoint(openPoint);
      if (flight.on) flight.turn(routeOf(state.selected), from, to);
      hooks.onTurn(state.selected);
    },
    onHover: (at) => { if (flight.on) return; if (at) here.setLngLat(at).addTo(map); else here.remove(); },
    onGo: (at, mile) => { if (flight.on) flight.seek(mile); else goTo(at); },
    onFly: (from, to) => whenReady(() => fly(from, to)),
    onPlan: () => hooks.plan(),
    onReport: (id) => hooks.report(id),
    onPoint: (p) => { turnOn(p); visit(p, 15); },
    onShare: (line) => window.share.open(line),
  });

  const plain = (id) => `#${window.STATE.id}${id ? `/${id}` : ""}`;
  function select(id, zoom = false) {
    if (id && !byId.has(id)) id = null;
    if (id !== state.selected) { flight.end(); state.stretch = null; here.remove(); closePopup(); }
    state.selected = id;
    if (id) untouched = false;
    document.body.classList.toggle("has-line", Boolean(id));
    page.show(id);
    $("browse").hidden = Boolean(id);
    if (id && phone.matches) setPanel(true); else setPanel(listOpen);
    document.title = id ? `${byId.get(id).name} - Railbike Mapper` : "Railbike Mapper";
    // The address in the browser always leads back to what is shown.
    if (location.hash !== plain(id) && (id || location.hash)) history.replaceState(null, "", id ? plain(id) : location.pathname + location.search);
    if (!id) drawList();
    redraw(); drawChosen();
    hooks.onSelect(id);
    if (id && zoom) moveTo(byId.get(id).bounds);
  }

  let listOpen = true, sliding = null; // sliding ends the animation at once
  let listButton = 101; // how wide the button for the list is on the map: its words, and 14 pixels on each side
  function writeListButton() {
    const go = $("toggle-panel"), what = document.body.dataset.tab === "plan" ? "Plan" : state.selected ? "Line details" : "Line list", words = document.createRange();
    go.setAttribute("aria-expanded", listOpen);
    go.setAttribute("aria-label", listOpen ? `Hide ${what.toLowerCase()}` : what);
    go.textContent = listOpen ? "« Hide" : `» ${what}`;
    words.selectNodeContents(go);
    const wide = words.getBoundingClientRect().width; // 0 on a phone, which has a bar at the bottom instead
    if (listOpen || !wide) return;
    listButton = Math.ceil(wide) + 28;
    document.body.style.setProperty("--list-button", `${listButton}px`);
  }
  phone.addEventListener("change", writeListButton);
  function setPanel(open) {
    sliding?.();
    const slide = open !== listOpen && !phone.matches && !calm, { body } = document, panel = $("panel");
    listOpen = open;
    writeListButton();
    body.classList.toggle("list-closed", !open);
    // The map gets its new size in one step while the panel covers that part of it: before the panel slides out, or after
    // it slid in. What is on the map stays where it was on the screen.
    const fit = () => {
      const left = $("map").getBoundingClientRect().left;
      body.classList.toggle("no-panel", !open);
      map.resize();
      const moved = $("map").getBoundingClientRect().left - left;
      if (moved && !phone.matches && !flight.on && !map.isMoving()) map.panBy([moved / 2, 0], { duration: 0 });
      if (moved && ready) map.redraw();
    };
    if (!slide) { fit(); settle(); reseat(); return; }
    const how = { duration: 200, easing: "ease-out", fill: "both" }, box = $("layers"), from = box.getBoundingClientRect().left;
    if (!open) fit();
    body.classList.add("sliding");
    const away = { transform: "translateX(-100%)" }, still = { transform: "none" };
    const runs = [panel.animate(open ? [away, still] : [still, away], how),
      // The 3D button keeps its distance from the button for the list.
      box.animate(open ? [still, { transform: `translateX(${340 - listButton - 10}px)` }] : [{ transform: `translateX(${from - box.getBoundingClientRect().left}px)` }, still], how)];
    sliding = () => {
      sliding = null;
      body.classList.remove("sliding"); // first, so that the panel takes its place beside the map again
      if (open) fit();
      for (const run of runs) run.cancel();
    };
    const mine = sliding;
    runs[0].finished.then(() => { if (sliding === mine) mine(); }, () => {});
  }

  // On a phone the chart belongs to the sheet with the line's page. Otherwise it runs under the map.
  function placeChart() {
    const to = phone.matches && hooks.chartHome();
    if (to) { if ($("profile").parentElement !== to) to.append($("profile")); } else if (phone.matches) $("line-body").before($("profile")); else document.querySelector("main").append($("profile"));
  }
  phone.addEventListener("change", placeChart);
  placeChart();

  // ---------- controls ----------
  // The five kinds of line: a legend, and switches for the map and the list at the same time.
  const chips = new Map(ORDER.map((s) => {
    const all = lines.reduce((sum, l) => sum + (l.miles[s] ?? 0), 0), box = h("input", { type: "checkbox", checked: true });
    box.addEventListener("change", () => { if (box.checked) state.on.add(s); else state.on.delete(s); showKinds(); });
    $("kinds").append(h("label", { className: "chip" }, h("i", { className: `track ${s}` }), h("span", {}, h("b", {}, STATUS[s].name), h("small", {}, STATUS[s].more)), h("small", { className: "mi" }, `${Math.round(all).toLocaleString("en-US")} mi`), box));
    return [s, box];
  }));
  function showKinds() {
    for (const [s, box] of chips) box.checked = state.on.has(s);
    const only = state.on.size === 1 && state.on.has("rails");
    $("only-rails").textContent = only ? "Show all kinds" : "Only rails in place";
    most = ROWS;
    drawList(); redraw();
  }
  $("only-rails").addEventListener("click", () => { state.on = state.on.size === 1 && state.on.has("rails") ? new Set(ORDER) : new Set(["rails"]); showKinds(); });
  function checkRow(kind) {
    const box = h("input", { type: "checkbox", checked: true }), row = h("label", { className: "check" }, box, h("img", { src: LOOK[kind].icon, alt: "" }), h("span", {}, KINDS[kind].many));
    box.addEventListener("change", () => { if (box.checked) shown.add(kind); else shown.delete(kind); drawPoints(); });
    if (KINDS[kind].guess) $("guesses").append(row); else if (["report", "noted", "gate"].includes(kind)) $("estimate-note").before(row); else $("points").append(row);
    return box;
  }
  const boxes = new Map(["trestle", "bridge", "removed", "tunnel", "crossing", "join", "tour", "report", "noted", "gate", "gap", "break", "slope", "brush"].filter((k) => k === "report" || points.some((p) => p.kind === k)).map((k) => [k, checkRow(k)]));
  // Someone who picks a place from a line's page wants to see it, even if its kind is off.
  function turnOn(p) {
    if (!shown.has(p.kind)) boxes.get(p.kind).click();
    if (p.status && !state.on.has(p.status)) { state.on.add(p.status); showKinds(); }
  }
  for (const p of points.filter((p) => p.kind === "tour")) {
    const go = h("button", { type: "button", className: "place" }, h("img", { src: icon(p), alt: "" }), h("span", {}, h("b", {}, p.name), h("small", {}, p.where)));
    go.addEventListener("click", () => { turnOn(p); if (phone.matches) setPanel(false); visit(p, 11); });
    $("tour-list").append(h("li", {}, go));
  }
  $("tours").hidden = !$("tour-list").children.length;
  for (const id of ["base", "points", "guesses"]) $(id).open = !phone.matches;
  for (const id of ["satellite", "topo", "shade", "roads"]) {
    $(id).addEventListener("change", () => whenReady(() => { map.setLayoutProperty(id, "visibility", $(id).checked ? "visible" : "none"); paintLook(); }));
    $(`${id}-opacity`)?.addEventListener("input", (e) => { map.setPaintProperty(id, "raster-opacity", e.target.value / 100); paintLook(); });
  }
  for (const id of ["names", "places"]) $(id).addEventListener("change", redraw);
  $("miles").addEventListener("change", drawMiles);
  // The look follows the device until someone chooses one here.
  $("dark").checked = document.documentElement.dataset.look === "dark";
  $("dark").addEventListener("change", (e) => {
    const name = e.target.checked ? "dark" : "light";
    setLook(name);
    try { localStorage.setItem("railbike-look", name); } catch { /* it then lasts until the page is closed */ }
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    let chosen = null;
    try { chosen = localStorage.getItem("railbike-look"); } catch { /* nothing was kept */ }
    if (!chosen) setLook(e.matches ? "dark" : "light");
  });
  $("mode").addEventListener("click", () => whenReady(() => set3d(!state.is3d)));
  $("height").addEventListener("input", (e) => {
    $("height-out").textContent = `${e.target.value}×`;
    map.setTerrain({ source: "dem", exaggeration: Number(e.target.value) });
  });
  $("orbit").addEventListener("click", () => {
    if (state.orbiting) return stopOrbit();
    state.orbiting = true;
    $("orbit").setAttribute("aria-pressed", "true");
    $("orbit").textContent = "Stop";
    orbit(performance.now());
  });
  for (const event of ["mousedown", "touchstart", "wheel"]) map.on(event, stopOrbit);
  let typed = 0;
  $("search").addEventListener("input", () => { clearTimeout(typed); typed = setTimeout(() => { most = ROWS; drawList(); }, 120); });
  for (const id of ["sort", "in-view"]) $(id).addEventListener("change", () => { most = ROWS; drawList(); });
  $("toggle-panel").addEventListener("click", () => setPanel(!listOpen));

  // ---------- pointing at the map ----------
  const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false });
  const pointLayers = map.getStyle ? () => map.getStyle().layers.filter((l) => l.source === "points" || l.source === "own").map((l) => l.id) : [];
  let layerIds = null;
  // Points sit on top of the lines, so they get the pointer first.
  const pointAt = ({ x, y }) => {
    if (!ready) return null;
    const f = map.queryRenderedFeatures([[x - 4, y - 4], [x + 4, y + 4]], { layers: (layerIds ??= pointLayers()) })[0];
    return f && points[f.properties.i];
  };
  const mineAt = ({ x, y }) => ready && map.queryRenderedFeatures([[x - 6, y - 6], [x + 6, y + 6]], { layers: ["mine"] })[0];
  // Where lines lie on top of each other, the one with the most left of it comes first.
  const lineAt = (at) => {
    const some = ready ? map.queryRenderedFeatures(at, { layers: ["hit"] }) : [];
    if (!some.length) return null;
    const own = some.find((f) => lines[f.properties.i].id === state.selected);
    const f = own ?? some.sort((a, b) => ORDER.indexOf(a.properties.s) - ORDER.indexOf(b.properties.s))[0];
    return { line: lines[f.properties.i], status: f.properties.s };
  };

  // Go to a point and say what is there.
  function visit(p, zoom = 0) {
    if (phone.matches) { showPoint(p); seat = null; sit(zoom); } else { goTo(p.at, zoom); showPoint(p); map.once("moveend", bringIn); }
  }
  // On a phone the point goes as low in what is left of the map as it takes for the words to fit above it, and below the
  // messages of a ride. `seat` is where that was. If there is more or less room later on, it moves there again.
  let seat = null;
  // The names of the sources take up a lot of a phone. They stay behind the round i.
  function foldCredits() { const credits = document.querySelector(".maplibregl-ctrl-attrib"); credits?.classList.remove("maplibregl-compact-show"); credits?.removeAttribute("open"); }
  function sit(zoom = seat?.zoom) {
    foldCredits();
    const high = $("map").clientHeight, { bottom: hidden, left } = cover(), low = high - hidden, { top, bottom } = padding(), middle = (high + top - bottom) / 2;
    const over = $("ride-top").children.length ? $("ride-top").getBoundingClientRect().bottom : listOpen || innerWidth > innerHeight ? 0 : 58;
    document.body.style.setProperty("--tell", `${Math.max(90, low - over - 38)}px`);
    const y = Math.round(clamp(over + pointPopup.getElement().offsetHeight + 24, middle, low - 14));
    if (seat?.y === y && seat.left === left) return;
    goTo(openPoint.at, zoom, y - middle);
    seat = { y, left, zoom };
  }
  const reseat = () => { if (seat && openPoint && phone.matches && !flight.on) sit(); };
  map.on("movestart", (e) => { if (e.originalEvent) seat = null; }); // someone looks around, so the map stays where they put it
  // On a computer, move the map if a part of what was just opened is out of sight: past the edge, under the 3D button or the settings.
  function bringIn() {
    if (flight.on || !openPoint) return;
    const el = pointPopup.getElement(), [area, box, layers, menu] = [$("map"), el, $("layers"), $("settings")].map((e) => e.getBoundingClientRect());
    const top = box.top - area.top - 8, bottom = box.bottom - area.bottom + 36;
    const left = box.left - (box.top < layers.bottom ? layers.right : area.left) - 8, right = box.right - (menu.width && box.top < menu.bottom ? menu.left : area.right) + 8;
    const across = left < 0 ? left : Math.max(0, right), down = top < 0 ? top : bottom > 0 ? Math.min(bottom, top) : 0;
    pointPopup.options.anchor = el.className.match(/anchor-([a-z-]+)/)[1]; // or it could change sides on the way
    if (across || down) map.panBy([across, down], { duration: calm ? 0 : 300 });
  }
  const outside = (words, href) => h("a", { href, target: "_blank", rel: "noopener" }, words);
  function showPoint(p) {
    popup.remove();
    const { title, said } = tell(p), line = byId.get(p.line), kind = KINDS[p.kind], [lon, lat] = p.at, ask = hooks.asks(p), acts = h("p", { className: "acts" });
    if (line && line.id !== state.selected) { const go = h("button", { className: "link" }, line.name); go.addEventListener("click", () => select(line.id, false)); acts.append(go); }
    if (p.kind !== "tour" && !overPhoto()) { const see = h("button", { className: "link" }, "See it from above"); see.addEventListener("click", () => { if (!$("satellite").checked) $("satellite").click(); visit(p, 16.5); }); acts.append(see); }
    if (p.link) acts.append(outside(p.kind === "tour" ? "Their website" : "Read more", p.link));
    if (p.kind === "tour" || (p.kind === "crossing" && p.size < 2)) acts.append(outside("Driving directions", `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`));
    if (p.kind === "crossing" && p.size < 2) acts.append(outside("Street View", `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`));
    acts.prepend(...hooks.acts(p));
    const mile = p.mile === null || !line ? null : page.mi(window.model.turnMile(line.id, p.mile));
    const el = h("div", {}, h("b", {}, title), title.toLowerCase().includes(kind.name.toLowerCase()) || p.kind === "tour" ? null : h("p", { className: "kind" }, kind.name), kind.guess && h("p", { className: "alert" }, "This is an estimate. Nobody has checked it."),
      // What someone can answer to a report comes early, because on a phone the rest may take some scrolling.
      ask ? [h("p", { className: "note" }, said[0]), ask, said.length > 1 && h("p", { className: "note" }, said.slice(1).join(" "))] : h("p", { className: "note" }, said.join(" ")),
      line && h("p", { className: "far" }, mile === null ? `On a side track of the ${line.name}` : `Mile ${mile} of the ${line.name}${p.status ? `, ${STATUS[p.status].name.toLowerCase()}` : ""}`), acts);
    pointPopup.options.anchor = phone.matches ? "bottom" : undefined;
    pointPopup.setLngLat(p.at).setDOMContent(el).addTo(map);
    openPoint = p;
  }
  map.on("mousemove", (e) => {
    if (flight.playing) return;
    const p = pointAt(e.point), found = p ? null : lineAt(e.point), route = found && found.line.id === state.selected ? routeOf(state.selected) : null;
    map.getCanvas().style.cursor = p || found ? "pointer" : "";
    if (p) { if (p === openPoint) popup.remove(); else popup.setLngLat(p.at).setText(tell(p).title).addTo(map); }
    // On the chosen line, say which mile this is and point it out on the chart.
    const near = route && mileAt(route, e.lngLat.toArray()), close = near && near.metres < 12 * (59000 / 2 ** map.getZoom());
    if (!flight.on) page.hover(close && !p ? near.mile : null);
    if (p) return;
    if (!found) { popup.remove(); return; }
    const feet = close ? heightAt(route, near.mile) : null;
    popup.setLngLat(e.lngLat).setText(close ? `Mile ${page.mi(near.mile)}${feet === null ? "" : `, ${Math.round(feet).toLocaleString("en-US")} ft`}: ${STATUS[partAt(route, near.mile).piece.status].name.toLowerCase()}` : `${found.line.name}: ${STATUS[found.status].name.toLowerCase()}`).addTo(map);
  });
  map.on("mouseout", () => { popup.remove(); if (!flight.on) page.hover(null); });
  map.on("click", (e) => {
    const own = mineAt(e.point), p = !own && pointAt(e.point);
    if (!p) closePopup();
    if (own) return hooks.mine(own.properties);
    if (p) {
      if (phone.matches) visit(p); else { showPoint(p); bringIn(); }
      return;
    }
    const found = !hooks.turning() && lineAt(e.point);
    if (found && found.line.id !== state.selected) { popup.remove(); select(found.line.id); }
  });

  // A layer whose server cannot be reached says so instead of silently staying blank.
  const NAMES = { satellite: "Satellite", topo: "Topo map", roads: "Road", dem: "3D terrain", shade: "Hill shading" };
  const failed = new Set();
  function showStatus() {
    $("status").hidden = !failed.size;
    if (!navigator.onLine) $("status").textContent = "There is no service, and this part of the map is not saved.";
    else $("status").textContent = `${[...failed].map((id) => NAMES[id]).join(" and ")} tiles are not loading. Check your connection.`;
  }
  map.on("error", (e) => {
    // The map shows a coarser tile here, from what was saved.
    if (e.error?.name === "Covered" || e.error?.message === "covered") return;
    if (NAMES[e.sourceId]) { failed.add(e.sourceId); showStatus(); } else console.error(e.error);
  });
  map.on("data", (e) => { if (e.tile?.state === "loaded" && failed.delete(e.sourceId)) showStatus(); });
  // The map does not ask again by itself for what it could not get.
  addEventListener("online", () => { for (const id of failed) map.refreshTiles?.(id); failed.clear(); showStatus(); });

  // ---------- the start ----------
  // An address can open a line, and bring a plan for it: #pa/irvona-branch/plan/...
  function wanted() {
    let address = location.hash.slice(1);
    try { address = decodeURIComponent(address); } catch { /* it is damaged, but the line may still be right */ }
    const [code, id, what, plan] = address.split("/");
    return code === window.STATE.id && byId.has(id) ? { id, plan: what === "plan" ? plan : null } : {};
  }
  addEventListener("hashchange", () => {
    const code = location.hash.slice(1).split("/")[0];
    if (code && code !== window.STATE.id && window.STATES.some((s) => s.id === code)) return location.reload();
    const { id, plan } = wanted();
    if (!id) return;
    if (id !== state.selected) select(id, true); else history.replaceState(null, "", plain(id));
    if (plan) hooks.arrive(id, plan);
  });
  // With more than one state, the name turns into a choice. The page then starts again, because every state has its own files.
  if (window.STATES.length > 1) {
    const choice = h("select", { id: "state-choice", ariaLabel: "State" }, window.STATES.map((s) => h("option", { value: s.id, selected: s === window.STATE }, s.name)));
    choice.addEventListener("change", async () => {
      const { value } = choice;
      // With no service, only a state that this phone has shown before can open. A page from a folder has all of them.
      const there = location.protocol === "file:" || await fetch(`data/${value}/lines.js`).then((reply) => reply.ok, () => false);
      if (!there) { choice.value = window.STATE.id; return window.app.say("That state did not load. Check your connection and try again."); }
      try { localStorage.setItem("railbike-state", value); } catch { /* the address has it too */ }
      location.hash = value;
    });
    $("state-name").replaceChildren(choice);
  } else $("state-name").textContent = window.STATE.name;
  const first = wanted();
  setPanel(!phone.matches || !first.id);
  drawList();
  window.app = { map, page, state, lines, byId, points, phone, calm, hooks, flight, select, goTo, moveTo, visit, reseat, settle, foldCredits, setPanel, set3d, whenReady, placeChart, turnOn, renew, shape, collection, pointPopup, icon, redraw, drawPoints, plain, cover, brought: first.plan, get listOpen() { return listOpen; } };
  if (first.id) { select(first.id); map.jumpTo(cameraFor(byId.get(first.id).bounds)); }
}
