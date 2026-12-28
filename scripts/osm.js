"use strict";
// Reads a state's OpenStreetMap file (.osm.pbf, from download.geofabrik.de). build.py runs it. Needs only Node itself.
//
//   node scripts/osm.js railroads <state.osm.pbf> <out.json>              old and working railroads, what stands on the old ones, trails and towns
//   node scripts/osm.js around <state.osm.pbf> <lines.json> <out.json>    roads, streams and track that touch the lines, and what bridges are called
//
// The file has all nodes first and then all ways, and a way only has the numbers of its nodes. So the ways come first
// here, and then the file is read again for the places of their nodes.
const fs = require("node:fs"), zlib = require("node:zlib");

const OLD = new Set(["abandoned", "disused", "razed", "dismantled", "preserved"]);
const WAS = ["abandoned", "disused", "historic", "razed", "was", "demolished", "dismantled"].map((was) => `${was}:railway`);
const BARRIERS = /^(gate|swing_gate|lift_gate|sliding_gate|fence|wall|block|jersey_barrier|debris|log|bollard|chain|yes)$/, ENDS = /^(buffer_stop|derail)$/;
const ROADS = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track)(_link)?$/;

// ---------- the file ----------
let buf, pos;
function varint() {
  let b = buf[pos++];
  if (b < 128) return b;
  let v = b & 127, m = 128;
  do { b = buf[pos++]; v += (b & 127) * m; m *= 128; } while (b >= 128);
  return v; // whole numbers are exact up to 2^53, and the numbers of nodes are far below that
}
const signed = () => { const v = varint(); return v % 2 ? -(v + 1) / 2 : v / 2; };
// Calls what(field, end) for every field of a message. For a field with a length, end is where it stops.
function fields(until, what) {
  while (pos < until) {
    const key = varint(), field = Math.floor(key / 8), wire = key % 8;
    if (wire === 2) { const size = varint(), end = pos + size; what(field, end); pos = end; } else if (wire === 0) what(field, varint()); else if (wire === 1) pos += 8; else if (wire === 5) pos += 4; else throw new Error(`Cannot read this file: wire type ${wire}`);
  }
}
const text = (end) => Buffer.from(buf.buffer, buf.byteOffset + pos, end - pos).toString("utf8");

function* blobs(file) {
  const size = fs.fstatSync(file).size, head = Buffer.alloc(4);
  for (let at = 0; at < size;) {
    fs.readSync(file, head, 0, 4, at);
    const long = head.readUInt32BE(0), header = Buffer.alloc(long);
    fs.readSync(file, header, 0, long, at + 4);
    buf = header; pos = 0;
    let type = "", data = 0;
    fields(long, (field, v) => { if (field === 1) type = text(v); else if (field === 3) data = v; });
    if (type === "OSMData") yield { at: at + 4 + long, size: data };
    at += 4 + long + data;
  }
}
function unzip(file, { at, size }) {
  const raw = Buffer.alloc(size);
  fs.readSync(file, raw, 0, size, at);
  buf = raw; pos = 0;
  let out = null;
  fields(size, (field, end) => { if (field === 1) out = raw.subarray(pos, end); else if (field === 3) out = zlib.inflateSync(raw.subarray(pos, end)); });
  return out;
}

// Calls onWay(id, tags, refs, year) or onNodes(block) for one block. refs() gives the numbers of the nodes.
function read(data, { onWay, onNode }) {
  buf = data; pos = 0;
  const strings = [], groups = [];
  let grain = 100, south = 0, west = 0, dates = 1000;
  fields(data.length, (field, v) => {
    if (field === 1) fields(v, (_, end) => strings.push([pos, end]));
    else if (field === 2) groups.push([pos, v]);
    else if (field === 17) grain = v; else if (field === 18) dates = v; else if (field === 19) south = v; else if (field === 20) west = v;
  });
  const words = new Map();
  const word = (i) => { if (!words.has(i)) { const [a, b] = strings[i]; words.set(i, Buffer.from(data.buffer, data.byteOffset + a, b - a).toString("utf8")); } return words.get(i); };
  for (const [from, to] of groups) {
    pos = from;
    fields(to, (field, end) => {
      if (field === 3 && onWay) {
        let id = 0, refs = null, when = 0;
        const keys = [], vals = [];
        fields(end, (f, v) => {
          if (f === 1) id = v; else if (f === 2) { while (pos < v) keys.push(varint()); } else if (f === 3) { while (pos < v) vals.push(varint()); }
          else if (f === 4) fields(v, (g, w) => { if (g === 2) when = w; }); else if (f === 8) refs = [pos, v];
        });
        const back = pos;
        onWay(id, () => { const tags = {}; keys.forEach((k, i) => (tags[word(k)] = word(vals[i]))); return tags; }, () => {
          const all = []; let ref = 0;
          if (refs) { pos = refs[0]; while (pos < refs[1]) all.push((ref += signed())); }
          pos = back;
          return all;
        }, () => new Date(when * dates).getUTCFullYear(), keys.map(word));
      } else if (field === 2 && onNode) {
        let ids = null, lats = null, lons = null, kv = null;
        fields(end, (f, v) => { if (f === 1) ids = [pos, v]; else if (f === 8) lats = [pos, v]; else if (f === 9) lons = [pos, v]; else if (f === 10) kv = [pos, v]; });
        let a = ids[0], b = lats[0], c = lons[0], d = kv?.[0] ?? 0, id = 0, lat = 0, lon = 0;
        while (a < ids[1]) {
          pos = a; id += signed(); a = pos;
          pos = b; lat += signed(); b = pos;
          pos = c; lon += signed(); c = pos;
          let tags = null;
          if (kv && d < kv[1]) {
            pos = d;
            for (let k = varint(); k; k = varint()) { const v = varint(); (tags ??= []).push(k, v); }
            d = pos;
          }
          onNode(id, 1e-9 * (south + grain * lat), 1e-9 * (west + grain * lon), tags, word);
        }
        pos = end;
      }
    });
  }
}

// The places of many nodes, by number. The numbers are sorted, and so are the ones in the file.
function places(file, all, wanted, onNode) {
  const ids = Float64Array.from(wanted).sort(), lat = new Float64Array(ids.length).fill(NaN), lon = new Float64Array(ids.length).fill(NaN);
  let n = 0;
  for (const blob of all) {
    read(unzip(file, blob), { onNode(id, y, x, tags, word) {
      while (n < ids.length && ids[n] < id) n++;
      if (ids[n] === id) { lat[n] = y; lon[n] = x; }
      if (tags && onNode) onNode(id, y, x, tags, word);
    } });
  }
  return find(ids, lat, lon);
}
function find(ids, lat, lon) {
  return (id) => {
    let low = 0, high = ids.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (ids[mid] < id) low = mid + 1; else high = mid; }
    return ids[low] === id && !Number.isNaN(lat[low]) ? [Math.round(lon[low] * 1e7) / 1e7, Math.round(lat[low] * 1e7) / 1e7] : null;
  };
}

// Which blocks have ways in them. They come after the ones with nodes.
function split(file) {
  const all = [...blobs(file)], hasWays = (i) => {
    let yes = false;
    buf = unzip(file, all[i]); pos = 0;
    const data = buf;
    fields(data.length, (field, end) => { if (field === 2) fields(end, (f) => { if (f >= 3) yes = true; }); });
    return yes;
  };
  let low = 0, high = all.length;
  while (low < high) { const mid = (low + high) >> 1; if (hasWays(mid)) high = mid; else low = mid + 1; }
  return { nodes: all.slice(0, low + 1), ways: all.slice(low) }; // one block can have both
}
const shape = (way, at) => ({ ...way, line: way.nodes.map(at) });

// ---------- the two jobs ----------
function railroads(from, to) {
  const file = fs.openSync(from), { nodes, ways } = split(file), old = [], live = [], trails = [], towns = [], marks = [];
  for (const blob of ways) {
    read(unzip(file, blob), { onWay(id, tagsOf, refs, year, keys) {
      if (!keys.some((k) => k === "railway" || k === "highway" || k.endsWith(":railway"))) return;
      const tags = tagsOf(), way = () => ({ id, tags, nodes: refs(), year: year() });
      if (OLD.has(tags.railway) || WAS.some((k) => k in tags)) old.push(way());
      else if (tags.railway === "rail" || tags.railway === "narrow_gauge") live.push(way());
      if (tags.highway === "cycleway" || (/^(path|track|footway|bridleway)$/.test(tags.highway) && /trail|rail/i.test(tags.name ?? ""))) trails.push(way());
    } });
  }
  const wanted = new Set([...old, ...live, ...trails].flatMap((w) => w.nodes)), onOld = new Set(old.flatMap((w) => w.nodes));
  const at = places(file, nodes, wanted, (id, lat, lon, tags, word) => {
    const said = {};
    for (let i = 0; i < tags.length; i += 2) if (/^(place|name|population|barrier|railway|note|description|fixme)$/.test(word(tags[i]))) said[word(tags[i])] = word(tags[i + 1]);
    if (onOld.has(id) && (BARRIERS.test(said.barrier ?? "") || ENDS.test(said.railway ?? "") || said.note || said.description || said.fixme)) marks.push({ id, tags: said, at: [Math.round(lon * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7] }); // rounded like the corners of the ways
    if (/^(city|town|village|hamlet)$/.test(said.place) && said.name) towns.push({ name: said.name, place: said.place, people: Number(said.population?.replace(/\D/g, "")) || 0, at: [lon, lat] });
  });
  const done = (some) => some.map((w) => shape(w, at)).filter((w) => w.line.every(Boolean) && w.line.length > 1);
  fs.writeFileSync(to, JSON.stringify({ old: done(old), live: done(live), trails: done(trails), towns, marks }));
  console.log(`  ${old.length} pieces of old railroad, ${live.length} of working railroad, ${trails.length} trails, ${towns.length} towns`);
}

const KX = (lat) => 111320 * Math.cos((lat * Math.PI) / 180), KY = 111100, CELL = 0.005; // about half a kilometre
const cellsOf = ([ax, ay], [bx, by], size, what) => {
  for (let i = Math.floor(Math.min(ax, bx) / size); i <= Math.floor(Math.max(ax, bx) / size); i++) for (let j = Math.floor(Math.min(ay, by) / size); j <= Math.floor(Math.max(ay, by) / size); j++) what(`${i},${j}`);
};
// Do two straight pieces cross, or come within reach metres of each other?
function touch(a, b, c, d, reach) {
  const k = KX(a[1]), at = (p) => [(p[0] - a[0]) * k, (p[1] - a[1]) * KY], [A, B, C, D] = [a, b, c, d].map(at);
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (side(A, B, C) * side(A, B, D) < 0 && side(C, D, A) * side(C, D, B) < 0) return true;
  const far = (p, q, r) => { const dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((r[0] - p[0]) * dx + (r[1] - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(r[0] - p[0] - t * dx, r[1] - p[1] - t * dy); };
  return Math.min(far(A, B, C), far(A, B, D), far(C, D, A), far(C, D, B)) <= reach;
}
function around(from, linesFile, to) {
  const lines = JSON.parse(fs.readFileSync(linesFile, "utf8")), near = new Set(), fine = new Map();
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      cellsOf(line[i - 1], line[i], CELL, (c) => { const [x, y] = c.split(",").map(Number); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) near.add(`${x + u},${y + v}`); });
      cellsOf(line[i - 1], line[i], CELL / 5, (c) => { if (!fine.has(c)) fine.set(c, []); fine.get(c).push([line[i - 1], line[i]]); });
    }
  }
  // Looking up a cell for each of 50 million nodes has to be quick, so the cells become one number each.
  const flat = new Set([...near].map((c) => { const [x, y] = c.split(",").map(Number); return (x + 40000) * 40000 + y; }));
  const file = fs.openSync(from), { nodes, ways } = split(file);
  let ids = new Float64Array(4e6), lat = new Float64Array(4e6), lon = new Float64Array(4e6), n = 0;
  const outlines = [], sites = [];
  for (const blob of nodes) {
    read(unzip(file, blob), { onNode(id, y, x, some, word) {
      if (!flat.has((Math.floor(x / CELL) + 40000) * 40000 + Math.floor(y / CELL))) return;
      if (some) {
        const tags = {};
        for (let i = 0; i < some.length; i += 2) tags[word(some[i])] = word(some[i + 1]);
        if (/\btrestle\b/i.test(tags.name ?? "") && !/^(place|highway|leisure|tourism|amenity|shop)$/m.test(Object.keys(tags).join("\n"))) sites.push({ id, tags, at: [x, y] });
      }
      if (n === ids.length) [ids, lat, lon] = [ids, lat, lon].map((old) => { const more = new Float64Array(old.length * 2); more.set(old); return more; });
      ids[n] = id; lat[n] = y; lon[n++] = x;
    } });
  }
  const at = find(ids.subarray(0, n), lat.subarray(0, n), lon.subarray(0, n)), found = [];
  for (const blob of ways) {
    read(unzip(file, blob), { onWay(id, tagsOf, refs, year, keys) {
      if (!keys.some((k) => k === "highway" || k === "waterway" || k === "railway" || k === "man_made" || k === "building")) return;
      const tags = tagsOf(), called = tags.name ?? tags["bridge:name"] ?? "";
      if (tags.man_made === "bridge" && (called || tags.bridge === "trestle")) {
        const line = refs().map(at);
        if (line.every(Boolean)) outlines.push({ id, tags, line });
        return;
      }
      if (tags.building === "ruins" && /\btrestle\b/i.test(called)) { const spot = at(refs()[0]); if (spot) sites.push({ id, tags, at: spot }); }
      if (!(ROADS.test(tags.highway ?? "") || /^(river|stream|canal)$/.test(tags.waterway ?? "") || /^(rail|narrow_gauge)$/.test(tags.railway ?? ""))) return;
      const spots = refs().map((ref) => [ref, at(ref)]);
      let part = [];
      const end = () => {
        const hit = part.some(([, b], i) => i > 0 && (() => { let yes = false; cellsOf(part[i - 1][1], b, CELL / 5, (c) => { yes ||= (fine.get(c) ?? []).some(([p, q]) => touch(p, q, part[i - 1][1], b, 2)); }); return yes; })());
        if (hit) found.push({ id, tags, nodes: part.map(([ref]) => ref), line: part.map(([, p]) => p) });
        part = [];
      };
      for (const spot of spots) if (spot[1]) part.push(spot); else end();
      end();
    } });
  }
  fs.writeFileSync(to, JSON.stringify({ ways: found, outlines, sites }));
  console.log(`  ${found.length} roads, streams and tracks touch the lines, ${outlines.length} bridges near them have a name, and ${sites.length} places are called trestles`);
}

const [job, ...files] = process.argv.slice(2);
({ railroads, around })[job](...files);
