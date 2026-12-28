"""What lies along the lines: bridges, tunnels, crossings, junctions, barriers, and spots that may be trouble. Writes data/<state>/points.js.

A trestle is only called one if a source does. Trouble comes in two kinds. What mappers wrote down on OpenStreetMap is
  gate    a gate, a fence, a block or a bumper on the line
  noted   closed, washed out, fallen, overgrown or impassable, in the words of a mapper
And some spots are worked out here, not seen by anyone:
  gap     the ground drops away under the line, and no bridge is mapped there
  break   nothing is mapped between two parts of a line
  slope   a steep hillside right above the track
  brush   trees or brush hide the track in an aerial photo
"""
import json
import math
import re
from bisect import bisect_right
from collections import Counter, defaultdict

import fetch
import lines as joined
import photos
from common import CACHE, KY, MILE, Grid, along, kx, length, load, meet, metres, save, unpack
from heights import FOOT, Heights, beside, spots_on

STANDING = {"rails", "live", "bare"}  # on a trail or a road, somebody looks after gaps
WINDOW, FINE = 120, 12  # metres to each side of a crossing where the ground is measured, and between two heights
DROP = 3.0  # metres that the ground has to fall away
STEEP = 17.0  # metres that the hillside has to rise within 30 metres of the track
MAIN = {"motorway", "trunk", "primary", "secondary", "tertiary"}
SMALL = {"unclassified", "residential", "living_street"}


def yes(tags, *keys):
    return any(tags.get(k) not in (None, "no") for k in keys)


GONE = ("removed:bridge", "razed:bridge", "demolished:bridge", "dismantled:bridge")


def bridge_of(tags):
    """trestle, bridge, was (removed) or old (left to itself), or None."""
    said = tags.get("bridge")
    if said in ("razed", "dismantled", "demolished", "removed") or yes(tags, *GONE):
        return "was"
    if "trestle" in (said, tags.get("bridge:structure")) or "trestle" in (tags.get("bridge:name") or tags.get("name") or "").lower() and said not in (None, "no"):
        return "trestle"
    if said == "abandoned" or yes(tags, "abandoned:bridge"):
        return "old"
    return "bridge" if said not in (None, "no") or tags.get("man_made") == "bridge" else None


class Tracks:
    """All lines, cut into their straight parts and filed by the squares they cross."""

    def __init__(self, lines, ways, lat):
        self.kx, self.lines, self.corners, self.squares, self.legs = kx(lat), lines, defaultdict(list), defaultdict(list), {}
        for n, line in enumerate(lines):
            for e in line["edges"]:
                way = ways[str(e["way"])]
                e["tags"], e["status"], e["noted"], e["year"] = way["tags"], way["status"], way["noted"], way["year"]
                gone = 0
                for i, (a, b) in enumerate(zip(e["line"], e["line"][1:])):
                    for p, at in ((a, gone), (b, gone + metres(a, b))) if i == len(e["line"]) - 2 else ((a, gone),):
                        self.corners[tuple(p)].append((n, e, at))
                    for square in self.crossed(a, b):
                        self.squares[square].append((a, b, n, e, gone))
                    gone += metres(a, b)
                if e["leg"] is not None:
                    self.legs.setdefault((n, e["leg"]), []).append(e)
        self.shapes = {}
        for key, edges in self.legs.items():
            shape = [p for i, e in enumerate(edges) for p in (e["line"] if i == 0 else e["line"][1:])]
            reach = [0]
            for a, b in zip(shape, shape[1:]):
                reach.append(reach[-1] + metres(a, b))
            corner = 0
            for e in edges:
                e["from"] = reach[corner]  # metres from the start of the leg
                corner += len(e["line"]) - 1
            self.shapes[key] = shape, reach, edges[-1]["at"] + edges[-1]["size"]

    def crossed(self, a, b, cell=400):
        ax, ay, bx, by = a[0] * self.kx, a[1] * KY, b[0] * self.kx, b[1] * KY
        for i in range(int(min(ax, bx) // cell), int(max(ax, bx) // cell) + 1):
            for j in range(int(min(ay, by) // cell), int(max(ay, by) // cell) + 1):
                yield i, j

    def met_by(self, shape):
        """Where a road or a stream meets the lines, as (point, number of the line, edge, metres along the edge, at a shared corner?)."""
        found = []
        for p in map(tuple, shape):
            for n, e, at in self.corners.get(p, ()):
                found.append((p, n, e, at, True))
        for c, d in zip(shape, shape[1:]):
            done = set()
            for square in self.crossed(c, d):
                for a, b, n, e, gone in self.squares.get(square, ()):
                    if (id(e), gone) in done:
                        continue
                    done.add((id(e), gone))
                    cut = meet(a, b, c, d)
                    if cut:
                        p = a[0] + (b[0] - a[0]) * cut[0], a[1] + (b[1] - a[1]) * cut[0]
                        found.append((p, n, e, gone + metres(a, b) * cut[0], False))
        once = []
        for f in found:  # shared corners come first, and count once
            if not any(f[1] == o[1] and metres(f[0], o[0]) < 25 for o in once):
                once.append(f)
        return once

    def window(self, n, e, at, reach, step):
        """Points along the main route around a spot on it, as [metres from it, point]. The spot is given as metres along an edge.
        They depend on the track around the spot alone, so heights that are known stay of use when lines are joined another way."""
        if e["leg"] is None:
            return []
        shape, gone, _ = self.shapes[n, e["leg"]]
        found = []
        for i in range(-int(reach // step), int(reach // step) + 1):
            here = e["from"] + at + i * step
            if 0 <= here <= gone[-1]:
                j = min(max(bisect_right(gone, here) - 1, 0), len(shape) - 2)
                k = (here - gone[j]) / ((gone[j + 1] - gone[j]) or 1)
                found.append((i * step, [shape[j][d] + (shape[j + 1][d] - shape[j][d]) * k for d in (0, 1)]))
        return found

    def of(self, n):
        if not hasattr(self, "by_line"):
            self.by_line = defaultdict(list)
            for key in self.shapes:
                self.by_line[key[0]].append(key)
        return self.by_line[n]


class Miles:
    """The miles as the page counts them. Its lines have fewer corners, so over a long way its miles run a little apart from the ones here."""

    def __init__(self, state, tracks):
        self.lat, self.tracks, self.lines, self.made = state.LAT, tracks, load(state.ID, "lines.js")["lines"], {}

    def of(self, n):
        if n not in self.made:
            grid, legs, at, i = Grid(self.lat), [], 0, 0
            for leg, count in enumerate(self.lines[n]["legs"]):
                start = at
                for _, miles, shape, _ in self.lines[n]["pieces"][i:i + count]:
                    line = unpack(shape)
                    grid.add(line, (at, miles / (length(line) or 1)))
                    at += miles
                i += count
                edges = self.tracks.legs[n, leg]
                legs.append((edges[0]["at"], edges[-1]["at"] + edges[-1]["size"], start, at))
            self.made[n] = grid, legs
        return self.made[n]

    def fit(self, n, spot, mile):
        grid, legs = self.of(n)
        low, high, start, end = next((leg for leg in legs if mile <= leg[1] + 0.0005), legs[-1])
        about = start + min(1, max(0, (mile - low) / ((high - low) or 1))) * (end - start)
        near = [(far, at + along_it * each) for far, (at, each), along_it, _ in grid.near(spot, 60)]
        near = [(far, m) for far, m in near if abs(m - about) < 0.3 and far < near[0][0] + 15]
        return min(near, key=lambda r: abs(r[1] - about))[1] if near else about


def runs_of(tracks, pick):
    """Neighboring edges that pick() says the same about, joined: (number of the line, what, edges)."""
    for n, line in enumerate(tracks.lines):
        run = None
        for e in line["edges"]:
            what = pick(e)
            if run and what == run[1] and run[2][-1]["leg"] == e["leg"] and metres(run[2][-1]["line"][-1], e["line"][0]) < 30:
                run[2].append(e)
                continue
            if run and what is None and e["size"] * MILE < 25 and run[2][-1]["leg"] == e["leg"]:
                continue  # an abutment between two spans
            if run:
                yield tuple(run)
            run = [n, what, [e]] if what else None
        if run:
            yield tuple(run)


def middle(edges):
    """The point and the mile in the middle of some edges, and their length in metres."""
    shape = [p for i, e in enumerate(edges) for p in (e["line"] if i == 0 else e["line"][1:])]
    size = sum(e["size"] for e in edges)
    at = edges[0]["at"]
    return along(shape, 2)[1], None if at is None else at + size / 2, size * MILE


def called(tags):
    """What a road, stream or track is called."""
    name = tags.get("name") or tags.get("ref") or ""
    return re.sub(r"\s+", " ", name.split(";")[0]).strip()


def water_or_road(tags):
    return "water" if "waterway" in tags else "rail" if "railway" in tags and "highway" not in tags else "road"


def inside(p, ring):
    return sum((a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] for a, b in zip(ring, ring[1:])) % 2 == 1


def bridges(state, tracks, others, live, outlines):
    """Bridges and removed bridges, from OpenStreetMap and the federal list."""
    below, named = Grid(state.LAT), Grid(state.LAT)
    for o in outlines:
        named.add(o["line"], o)
    for w in others:
        below.add(w["line"], w)
    found = []
    for n, what, edges in runs_of(tracks, lambda e: bridge_of(e["tags"])):
        spot, mile, size = middle(edges)
        shape = [p for e in edges for p in e["line"]]
        under = {}
        for p in along(shape, max(2, round(size / 8))):
            for far, w, _, _ in below.near(p, 6):
                if water_or_road(w["tags"]) != "rail" or not live_beside(live, p):
                    under.setdefault(called(w["tags"]) or water_or_road(w["tags"]), w["tags"])
        names = [e["tags"].get("bridge:name") or e["tags"].get("name", "") for e in edges]
        own = next((x for x in names if re.search(r"bridge|viaduct|trestle", x, re.I)), None)
        # Many bridges have their name on their outline. The outline of a road bridge across the line does not count.
        spots = along(shape, 10)[1:-1]
        for _, o, _, _ in named.near(spot, 60):
            if sum(inside(p, o["line"]) or any(x is o for _, x, _, _ in named.near(p, 5)) for p in spots) >= 6:
                own = own or o["tags"].get("name") or o["tags"].get("bridge:name")
                if what in ("bridge", "old") and ("trestle" in (own or "").lower() or o["tags"].get("bridge") == "trestle"):
                    what = "trestle"
        found.append(dict(kind=what, line=n, spot=spot, mile=mile, on=(edges[0], size / 2), feet=size / FOOT, own=own, under=under, status=edges[0]["status"], edges=edges, source="osm", design=None, noted=next((e["noted"] for e in edges if e["noted"]), None)))
    near = Grid(state.LAT)
    for i, b in enumerate(found):
        near.add([p for e in b["edges"] for p in e["line"]], b)
    lines = Grid(state.LAT)
    for n, line in enumerate(tracks.lines):
        for e in line["edges"]:
            lines.add(e["line"], (n, e))
    added = 0
    for f in fetch.federal_bridges(state):
        a, g = f["attributes"], f.get("geometry")
        if not g:
            continue
        p = (g["x"], g["y"])
        at = lines.near(p, 25)
        if not at:
            continue
        name, design = a["Name"] or "", a["Design_Type"] or ""
        name = "" if name.upper() in ("NONE", "UNKNOWN", "N/A") else re.sub(r"\b(Us|Pa|Sr|I)\b", lambda m: m[0].upper(), name.title())
        design = "" if design in ("Unknown", "Other", "Steel Other") else design.lower()
        there = near.near(p, 45)
        if there:
            b = there[0][1]
            b["design"] = b["design"] or design
            if name and not any(k not in ("water", "road", "rail") for k in b["under"]):
                b["under"] = {name: {"waterway": "stream"} if "Water" in a["Type"] else {"highway": "road"}}
            continue
        far, (n, e), along_it, _ = at[0]
        other = live.near(p, 25)
        if other and other[0][0] < far + 3 and e["status"] != "live":
            continue  # it carries the track beside this one
        b = dict(kind="bridge", line=n, spot=list(p), mile=None if e["at"] is None else e["at"] + along_it / MILE, on=(e, along_it), feet=None, own=None, status=e["status"], edges=[], source="fra", design=design, noted=None,
                 under={name or ("water" if "Water" in a["Type"] else "road" if "Road" in a["Type"] else "rail"): {"waterway": "stream"} if "Water" in a["Type"] else {"highway": "road"} if "Road" in a["Type"] else {"railway": "rail"}})
        found.append(b)
        near.add([p, p], b)
        added += 1
    # Sometimes a whole stretch of line is marked as a bridge. A real one of that length has a name, a design or a river.
    found = [b for b in found if b["own"] or b["design"] or (b["feet"] or 0) * FOOT < (150 if b["kind"] == "old" else 600) or any("waterway" in t for t in b["under"].values())]
    print(f"  {len(found)} bridges, {added} of them only in the federal list")
    return found, near


def live_beside(live, p):
    return bool(live.near(p, 12))


def crossings(tracks, others, near, live):
    """Roads and streams that meet the lines away from a bridge, and the places where a line joins track in use."""
    roads, water, joins = [], [], []
    for w in others:
        t, kind = w["tags"], water_or_road(w["tags"])
        for p, n, e, at, shared in tracks.met_by(w["line"]):
            if yes(e["tags"], "tunnel") or bridge_of(e["tags"]) or near.near(p, 30):
                continue
            mile = None if e["at"] is None else e["at"] + at / MILE
            row = dict(spot=p, line=n, mile=mile, status=e["status"], name=called(t), tags=t, on=(e, at))
            if kind == "rail":
                if shared or not yes(t, "bridge", "tunnel"):
                    joins.append(row)
            elif kind == "water":
                if not yes(t, "tunnel"):
                    water.append(row)
            else:
                road = t["highway"].replace("_link", "")
                row["size"] = 0 if road in MAIN else 1 if road in SMALL else 2
                row["how"] = "under" if yes(t, "bridge") else "over" if yes(t, "tunnel") else "at"
                roads.append(row)
    return roads, water, joins


def once(rows, reach, same=lambda a, b: True):
    """Leave out what repeats the one before it on the same line."""
    kept, by_line = [], defaultdict(list)
    for r in sorted(rows, key=lambda r: (r["line"], r["mile"] is None, r["mile"] or 0)):
        if not any(metres(r["spot"], o["spot"]) < reach and same(r, o) for o in by_line[r["line"]][-6:]):
            by_line[r["line"]].append(r)
            kept.append(r)
    return kept


def dip(window, heights):
    """How far the ground falls away in a window of the line, as (metres, width, metres from the middle), measured from the lower of the two sides."""
    known = [(at, heights.at(p)) for at, p in window]
    known = [(at, h) for at, h in known if h is not None]
    if len(known) < 8:
        return None
    left, right, high = [], [], -math.inf
    for _, h in known:
        high = max(high, h)
        left.append(high)
    high = -math.inf
    for _, h in reversed(known):
        high = max(high, h)
        right.append(high)
    deep = [min(a, b) - h for a, b, (_, h) in zip(left, reversed(right), known)]
    worst = max(range(len(deep)), key=deep.__getitem__)
    a = b = worst
    while a > 0 and deep[a - 1] > DROP / 3:
        a -= 1
    while b < len(deep) - 1 and deep[b + 1] > DROP / 3:
        b += 1
    return deep[worst], known[b][0] - known[a][0] + FINE, known[worst][0]


def everything(state):
    state.LAT = (state.BOX[0] + state.BOX[2]) / 2
    kept = json.loads((CACHE / f"{state.ID}-lines.json").read_text(encoding="utf-8"))
    lines, heights = kept["lines"], Heights(state)
    tracks = Tracks(lines, kept["ways"], state.LAT)
    # Some old lines are roads now. Those do not cross themselves.
    own = {e["way"] for line in lines for e in line["edges"]}
    there = fetch.around(state, [e["line"] for line in lines for e in line["edges"]])
    others = [w for w in there["ways"] if w["id"] not in own]
    live = Grid(state.LAT)
    for e in fetch.railroads(state)["live"]:
        live.add(e["line"], e)
    spans, near = bridges(state, tracks, others, live, there["outlines"])
    roads, water, joins = crossings(tracks, others, near, live)
    roads = once(roads, 40, lambda a, b: a["name"] == b["name"])
    joins, water = once(joins, 200), once(water, 60)
    print(f"  {len(roads)} roads, {len(water)} streams and {len(joins)} junctions", flush=True)

    # Where could a bridge be missing? Measure the ground there, and under the bridges that are known.
    doubt = [r for r in water + [r for r in roads if r["how"] == "at" and r["size"] < 2] if r["mile"] is not None and r["status"] in STANDING and lines[r["line"]]["miles"] >= 0.5]
    for r in doubt:
        r["window"] = tracks.window(r["line"], *r["on"], WINDOW, FINE)
    for b in spans:
        b["window"] = tracks.window(b["line"], *b["on"], (b["feet"] or 60) * FOOT / 2 + 40, FINE)
    heights.fetch([p for r in doubt + spans for _, p in r["window"]])

    rows, miles = [], Miles(state, tracks)

    def point(kind, r, name="", **more):
        rows.append([kind, round(r["spot"][0], 5), round(r["spot"][1], 5), r["line"], None if r["mile"] is None else round(miles.fit(r["line"], r["spot"], r["mile"]), 2), name, {k: v for k, v in (more | dict(on=r.get("status") if r["mile"] is None else None)).items() if v}])

    for known in getattr(state, "KNOWN", []):
        b = min(spans, key=lambda b: metres(b["spot"], known["at"]))
        if metres(b["spot"], known["at"]) < (1000 if "name" in known else 60):
            b["known"] = known
        else:
            print(f"  no bridge near {known.get('name') or known['at']}")
    for b in spans:
        known = b.get("known", {})
        hole = dip(b["window"], heights)
        names = [k for k in b["under"] if k not in ("water", "road", "rail")]
        plain = {"water": "water", "road": "a road", "rail": "another railroad"}
        under = names[:2] or [plain[k] for k in b["under"] if k in plain][:1]
        point(known.get("kind") or {"was": "removed", "old": "bridge"}.get(b["kind"], b["kind"]), b, known.get("name") or b["own"] or "", over=under, feet=round(b["feet"]) if b["feet"] and b["feet"] >= 10 else None, high=round(hole[0] / FOOT) if hole and hole[0] > 2.5 else None,
              design=b["design"], old=b["kind"] == "old", source=b["source"] if b["source"] != "osm" else None, noted=b["noted"], note=known.get("note"), link=known.get("link"))
    trestle_sites(there["sites"], tracks, state, point)
    barriers(state, tracks, [(b["spot"], b["noted"]) for b in spans if b["noted"]], point)
    for n, _, edges in runs_of(tracks, lambda e: yes(e["tags"], "tunnel") and e["tags"].get("tunnel") != "culvert" or None):
        spot, mile, size = middle(edges)
        names = [e["tags"].get("tunnel:name") or e["tags"].get("name", "") for e in edges]
        point("tunnel", dict(spot=spot, line=n, mile=mile, status=edges[0]["status"]), next((x for x in names if "tunnel" in x.lower()), ""), feet=round(size / FOOT))

    gaps = []
    for r in doubt:
        hole = dip(r["window"], heights)
        if hole and hole[0] >= DROP and hole[1] <= 150 and abs(hole[2]) <= 60:
            gaps.append(r | dict(drop=round(hole[0] / FOOT), wide=round(hole[1] / FOOT), what="water" if "waterway" in r["tags"] else "road"))
    gaps = once(sorted(gaps, key=lambda r: -r["drop"]), 120)
    for r in gaps:
        point("gap", r, r["name"], drop=r["drop"], wide=r["wide"], what=r["what"])
    taken = {(r["line"], round(r["mile"], 3)) for r in gaps}
    for r in roads:
        if r["status"] == "gone" or r["size"] == 2 and r["status"] not in ("rails", "live") or r["mile"] is not None and (r["line"], round(r["mile"], 3)) in taken:
            continue
        point("crossing", r, r["name"], size=r["size"], how=r["how"] if r["how"] != "at" else None, road={"track": "track", "service": "drive"}.get(r["tags"]["highway"]))
    for r in joins:
        if r["status"] in STANDING:
            point("join", r, r["name"])
    breaks(tracks, live, point)
    slopes(tracks, heights, point)
    brush(state, kept, point)
    rows.sort(key=lambda r: (r[3], r[4] is None, r[4] or 0))
    print(" ", dict(Counter(r[0] for r in rows)))
    ids = [line["id"] for line in lines]
    used = sorted({r[3] for r in rows})
    short = {n: i for i, n in enumerate(used)}
    save(state.ID, "points.js", "RAIL_POINTS", dict(lines=[ids[n] for n in used], points=[[*r[:3], short[r[3]], *r[4:]] for r in rows], tours=getattr(state, "TOURS", [])))


def trestle_sites(sites, tracks, state, point):
    """Places that are called a trestle, but are only a spot on the map."""
    lines = Grid(state.LAT)
    for n, line in enumerate(tracks.lines):
        for e in line["edges"]:
            lines.add(e["line"], (n, e))
    for s in sites:
        there = lines.near(s["at"], 60)
        if not there:
            continue
        _, (n, e), along_it, _ = there[0]
        name = s["tags"]["name"]
        gone = "ruins" in s["tags"].values() or re.search(r"\b(site|ruins?|remains?|former)\b", name, re.I)
        point("removed" if gone else "trestle", dict(spot=s["at"], line=n, mile=None if e["at"] is None else e["at"] + along_it / MILE, status=e["status"]), name[0].upper() + name[1:], spot=1)


def barriers(state, tracks, told, point):
    """Gates and the like on the line, the ends of track, and trouble that a mapper wrote down."""
    found = []
    for m in fetch.railroads(state)["marks"]:
        t, there = m["tags"], tracks.corners.get(tuple(m["at"]))
        if not there:
            continue
        n, e, at = there[0]
        row = dict(spot=m["at"], line=n, mile=None if e["at"] is None else e["at"] + at / MILE, status=e["status"])
        what = {"swing_gate": "gate", "lift_gate": "gate", "sliding_gate": "gate", "wall": "fence", "bollard": "posts", "chain": "posts", "buffer_stop": "end"}.get(t.get("barrier") or t.get("railway"), t.get("barrier") or t.get("railway"))
        noted = joined.noted(t)
        if noted:
            found.append(("noted", row, dict(what=noted)))
        elif what in ("gate", "fence", "posts", "block", "jersey_barrier", "debris", "log", "yes", "end", "derail") and e["status"] in STANDING:
            found.append(("gate", row, dict(what="block" if what in ("jersey_barrier", "debris", "log", "yes") else what)))
    for n, what, edges in runs_of(tracks, lambda e: e["noted"]):
        spot, mile, size = middle(edges)
        if not any(bridge_of(e["tags"]) for e in edges):  # a bridge has it with the bridge
            found.append(("noted", dict(spot=spot, line=n, mile=mile, status=edges[0]["status"]), dict(what=what, feet=round(size / FOOT), year=edges[0]["year"])))
    kept = []
    for kind, row, more in found:
        if kind == "noted" and any(what == more["what"] and metres(at, row["spot"]) < 250 for at, what in told):
            continue  # a bridge right there already says so
        if not any(k == kind and m["what"] == more["what"] and metres(r["spot"], row["spot"]) < 40 for k, r, m in kept):
            kept.append((kind, row, more))
            point(kind, row, **more)


def breaks(tracks, live, point):
    """Where nothing is mapped between two parts of a line, or track in use lies between them."""
    for n, line in enumerate(tracks.lines):
        if line["miles"] < 1:
            continue
        legs = [tracks.shapes[k] for k in sorted(tracks.of(n), key=lambda k: k[1])]
        for (a, _, end), (b, _, _) in zip(legs, legs[1:]):
            far = metres(a[-1], b[0])
            if far > 150:
                between = along([a[-1], b[0]], 10)
                used = sum(bool(live.near(p, max(60, far / 5))) for p in between) >= 9 and all(live.near(p, 60) for p in (between[0], between[-1]))
                point("join" if used else "break", dict(spot=between[5], line=n, mile=end), feet=round(far / FOOT))


def slopes(tracks, heights, point):
    """Stretches with a steep hillside above them."""
    for n, line in enumerate(tracks.lines):
        if line["miles"] < 1:
            continue
        steep = []
        for e in line["edges"]:
            if e["leg"] is None or e["status"] not in STANDING or yes(e["tags"], "tunnel", "bridge"):
                continue
            spots = spots_on(e)
            for i, (a, b) in list(enumerate(zip(spots, spots[1:])))[::2]:
                here, sides = [heights.at(a), heights.at(b)], [heights.at(p) for p in beside(a, b)]
                if None in here or None in sides:
                    continue
                rise = max(sides) - sum(here) / 2
                if rise >= STEEP:
                    steep.append((e["at"] + e["size"] * (i + 0.5) / (len(spots) - 1), rise, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]))
        run = []
        for s in [*steep, None]:
            if run and (s is None or s[0] - run[-1][0] > 0.25):
                worst = max(run, key=lambda r: r[1])
                if len(run) >= 2:
                    point("slope", dict(spot=worst[2], line=n, mile=worst[0]), rise=round(worst[1] / FOOT), feet=round((run[-1][0] - run[0][0] + 0.1) * 5280))
                run = []
            if s:
                run.append(s)


def brush(state, kept, point):
    """Stretches of track that trees or brush hide in the photo. One spot alone could be a mistake, so it takes two in a row."""
    seen = photos.Photos(state).seen
    for n, line in enumerate(kept["lines"]):
        if line["miles"] < 0.5:
            continue
        run, last = [], None
        spots = [(leg, mile, seen.get(key), shape, at) for key, shape, at, mile, leg in photos.spots_of(line, kept["ways"])]
        for s in [*spots, None]:
            good = s and photos.covered(s[2])
            if run and (not good or s[0] != run[-1][0] or s[1] - run[-1][1] > 0.15):
                if len(run) >= 2:
                    leg, mile, found, shape, at = run[len(run) // 2]
                    point("brush", dict(spot=along(shape, 1000)[round(at / length(shape) * 1000)], line=n, mile=mile), feet=round(len(run) * photos.EVERY / FOOT), photo=found[2])
                run = []
            if good:
                run.append(s)
