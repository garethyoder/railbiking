"""Join the loose pieces of old railroad into lines. Writes data/<state>/lines.js.

OpenStreetMap has old railroads as thousands of short pieces. This follows each track through its junctions the way a
train would, joins what belongs together, and says for every stretch what is left of it. Where OpenStreetMap has nothing,
the federal rail map and a state's own inventory fill in.
"""
import json
import math
import re
import time
from collections import Counter, defaultdict

import companies
import fetch
from common import CACHE, KY, MILE, Grid, along, contains, kx, length, metres, pack, save, simple

# What is left of a line. The page has the words and the colors for these.
RAILS, LIVE, BARE, TRAIL, GONE = "rails", "live", "bare", "trail", "gone"

TRACK = {"rail", "narrow_gauge", "tram", "light_rail", "funicular", "inclined", "incline", "yes", "construction", "abandoned", "disused", "track", "subway"}
STREETCAR = {"tram", "light_rail", "subway"}
PATHS = {"cycleway", "path", "footway", "bridleway", "pedestrian", "steps"}
NOT_ROADS = PATHS | {"proposed", "construction", "track"}
WAS = ("abandoned", "disused", "razed", "dismantled", "was", "historic", "demolished")
IN_USE = set("MIOSY")  # the federal codes for track that is in use
ROAD = re.compile(r"\b(road|street|avenue|lane|drive|highway|boulevard|route|alley|rd|st|ave|dr|ln|hwy)\.?$", re.I)
ROUGH = re.compile(r"rough|verify|approximate|alignment uncertain|not accurate|inaccurate", re.I)
STRUCTURE = re.compile(r"\b(bridge|viaduct|trestle|tunnel)\b", re.I)
VAGUE = re.compile(r"^((abandoned|disused|old|former|unused|electric|private)\b.*\b(rr|railroad|railway|rail ?bed|rail|line|track|spur|grade|siding)s?|(conrail|csx|rail|railroad|railway|spur|siding|industrial track|lead|yard)( railroad| railway| spur)?)$", re.I)

TRACED = 8  # corner points per mile: a record with fewer was sketched, not traced
SMALL = 100  # metres: a shorter change in between belongs to what is around it
OWN_NAME = 0.3  # the share of a line that has to carry a name before the whole line gets it
LISTED = 1.0  # miles: a shorter line with no name joins the line it touches
BRANCH = 2.0  # miles: a branch as long as this is a line of its own, also if it has the name of the longer one


# ---------- what one piece is ----------
def old_kind(t):
    """The kind of railway it was, or None if this is a station or something else that is not track."""
    now = t.get("railway")
    kinds = [t[f"{was}:railway"] for was in WAS if f"{was}:railway" in t]
    if now and now not in fetch.OLD:
        return None
    if any(k not in TRACK for k in kinds) or t.get("area") == "yes" or "building" in t:
        return None
    return kinds[0] if kinds else "rail"


def status_of(t, kind):
    road, now = t.get("highway"), t.get("railway")
    if road and road not in NOT_ROADS:
        return GONE
    if road in PATHS:
        return TRAIL
    if road == "track":
        marked = any(t.get(k) == "designated" for k in ("bicycle", "foot", "horse")) or "trail" in t.get("name", "").lower()
        return TRAIL if marked else GONE
    if now in ("disused", "preserved") or (not now and t.get("disused:railway") in TRACK):
        # Streetcar track lies in the pavement of a street, with cars on it.
        return GONE if kind in STREETCAR or t.get("service") == "disused_tram" or t.get("gauge") in ("1581", "1588") else RAILS
    if now in ("razed", "dismantled") or (not now and any(f"{was}:railway" in t for was in ("razed", "dismantled", "was", "historic", "demolished"))):
        return GONE
    return BARE


def name_of(t):
    """The name of the line, not that of a road, a bridge or a company with many lines."""
    road = t.get("highway")
    for name in ([] if road and road not in PATHS | {"track"} else [t.get("name")]) + [t.get("railway:name"), t.get("abandoned:name"), t.get("old_name")]:
        name = re.sub(r"\s*\((abandoned|planned|proposed|former)[^)]*\)|\?$", "", (name or "").split(";")[0], flags=re.I).strip()
        if not name or VAGUE.match(name) or ROAD.search(name) or STRUCTURE.search(name) and (t.get("bridge") or t.get("tunnel")):
            continue
        if road == "track" and not re.search(r"trail|rail|branch", name, re.I):
            continue
        if companies.short(name.split("/")[0]) in companies.LARGE:
            continue
        return companies.full(name)
    return None


def company_of(t):
    for key in ("old_railway_operator", "name"):
        first = re.sub(r"^joint \(|\)$", "", (t.get(key) or "").split(";")[0]).split("/")[0]
        if key == "old_railway_operator" and first or companies.short(first) in companies.LARGE:
            return companies.short(first)
    return None


def read(state):
    """The pieces from OpenStreetMap."""
    working, federal, rail = Grid(state.LAT), Grid(state.LAT), fetch.railroads(state)
    inside = contains([(f["attributes"]["BASENAME"], f["geometry"]["rings"]) for f in fetch.counties(state)])
    for e in rail["live"]:
        working.add(e["line"], e)
    for f in fetch.federal_lines(state):
        for path in f.get("geometry", {}).get("paths", []):
            federal.add(path, f["attributes"])
    ways = []
    for e in rail["old"]:
        t = e["tags"]
        kind, line = old_kind(t), [tuple(p) for p in e["line"]]
        # The file reaches a little into the neighboring states.
        if kind is None or not any(inside(*p) for p in (line[0], line[len(line) // 2], line[-1])):
            continue
        way = dict(id=e["id"], nodes=e["nodes"], line=line, status=status_of(t, kind), name=name_of(t), company=company_of(t), from_="osm", year=e["year"],
                   kind="streetcar" if kind in STREETCAR or t.get("gauge") in ("1581", "1588") else "narrow" if kind == "narrow_gauge" or t.get("gauge") in ("914", "narrow", "900", "1067") else "incline" if kind in ("funicular", "inclined", "incline") else "rail",
                   minor=t.get("service") in ("spur", "yard", "siding", "crossover", "driveway"), yard=t.get("service") in ("yard", "siding", "crossover"),
                   rough=any(ROUGH.search(t.get(k, "")) for k in ("note", "fixme", "FIXME", "description")), flags=set(), owner=None, tags=t)
        compare(way, working, federal)
        ways.append(way)
    return ways, working, federal


def compare(way, working, federal):
    """Does the federal map, or working track next to it, say something else than OpenStreetMap?"""
    spots = along(way["line"], max(1, round(length(way["line"]) / 100)))
    codes, beside, owners = Counter(), 0, Counter()
    for p in spots:
        found = federal.near(p, 30)
        if found:
            codes["in use" if any(a["NET"] in IN_USE for _, a, _, _ in found) else found[0][1]["NET"]] += 1
            owners[found[0][1]["RROWNER1"]] += 1
        beside += bool(working.near(p, 15))
    half = len(spots) / 2
    if beside >= half:
        way["flags"].add("beside")
    if codes["in use"] >= half:
        way["flags"].add("listed")
    if codes["X"] >= half:
        way["flags"].add("out")
    if way["status"] == RAILS:
        if way["flags"] & {"beside", "listed"}:
            way["status"] = LIVE
        owner = way["tags"].get("owner") or way["tags"].get("operator") or (owners.most_common(1)[0][0] if owners and owners.most_common(1)[0][1] >= half else None)
        way["owner"] = companies.owner(owner.split(";")[0]) if owner else None


# ---------- lines that OpenStreetMap does not have ----------
def fill_in(state, ways, working):
    """Stretches of the federal map and the state's inventory that are nowhere near an old line in OpenStreetMap."""
    old, paths = Grid(state.LAT), Grid(state.LAT)
    for way in ways:
        old.add(way["line"], way)
    for e in fetch.railroads(state)["trails"]:
        paths.add(e["line"], e["tags"])

    def beside(spots, i, reach):
        """Is there an old line within reach of a spot that runs the same way?"""
        a, b, p = spots[max(0, i - 1)], spots[min(len(spots) - 1, i + 1)], spots[i]
        way = math.atan2((b[1] - a[1]) * KY, (b[0] - a[0]) * kx(p[1]))
        return any(abs((way - d + math.pi / 2) % math.pi - math.pi / 2) < 0.45 for _, _, _, d in old.near(p, reach))

    def missing(line, reach, wide):
        """The runs of the line with no old line beside it, at least half a mile long."""
        spots, runs, run = along(line, max(2, round(length(line) / 80))), [], []
        for i, p in enumerate(spots):
            if old.near(p, reach) or wide and beside(spots, i, wide):
                runs.append(run)
                run = []
            else:
                run.append(p)
        runs = [r for r in [*runs, run] if len(r) > 1 and length(r) >= 0.5 * MILE]
        # With a line half a mile away all along it, this is more likely that same line, drawn badly.
        return [r for r in runs if not wide or sum(beside(r, i, 1000) for i in range(len(r))) < 0.7 * len(r)]

    found, n = [], 0

    def take(line, reach, wide, **about):
        nonlocal n
        for run in missing(line, reach, wide):
            on_working = sum(bool(working.near(p, 30 if about["code"] in "XATR" else 120)) for p in run) / len(run)
            on_path = Counter()
            for p in run:
                near = paths.near(p, reach)
                if near:
                    on_path[near[0][1].get("name", "")] += 1
            status, flags = about["status"], set(about["flags"])
            if on_working >= 0.5:
                if about["code"] != "X":
                    continue  # it is in use again, or never was abandoned
                status = LIVE
                flags.add("mapped")
            elif sum(on_path.values()) >= len(run) / 2:
                status = TRAIL
            n -= 1
            name = about["name"]
            if status == TRAIL and on_path and on_path.most_common(1)[0][0]:
                name = on_path.most_common(1)[0][0]
            way = dict(id=n, nodes=[(n, i) for i in range(len(run))], line=[tuple(p) for p in run], status=status, name=name, company=about["company"], from_=about["from_"], year=about["year"],
                       kind="rail", minor=False, yard=False, rough=about["rough"], flags=flags, owner=about["owner"] if status in (RAILS, LIVE) else None, tags={})
            found.append(way)
            old.add(way["line"], way)

    for f in fetch.federal_lines(state):
        a = f["attributes"]
        if a["NET"] not in "XATR":
            continue
        name = next((s.title() for s in (a["BRANCH"], a["SUBDIV"]) if s and "N\\A" not in s and re.search(r"BR(ANCH)?$|SEC(ONDARY)?$|TRACK$|LINE$", s)), None)
        for path in f.get("geometry", {}).get("paths", []):
            take(path, 60, None, status={"X": BARE, "A": BARE, "R": BARE, "T": TRAIL}[a["NET"]], code=a["NET"], flags={"out"} if a["NET"] == "X" else set(), name=None if not name else tidy(name),
                 company=None, from_="fra", year=2026, rough=False, owner=companies.owner(a["RROWNER1"]))
    federal, sketched = len(found), 0
    if hasattr(state, "inventory"):
        for f in state.inventory():
            a = {k: (v or "").strip() if isinstance(v, str) else v for k, v in f["attributes"].items()}
            if a["STATUS"] in ("Active", "I.T."):
                continue
            for path in f.get("geometry", {}).get("paths", []):
                if len(path) < TRACED * length(path) / MILE:
                    sketched += length(path)
                    continue  # only a rough sketch, which can be half a mile off
                take(path, 60, 250, status=BARE, code="1996", flags=set(), name=tidy(a["LIN_NAME"]) if a["LIN_NAME"] and companies.short(a["LIN_NAME"]) not in companies.LARGE else None,
                     company=companies.short(a["RR_NAM"].split(" - ")[0]), from_="1996", year=1996, rough=True, owner=None)
    miles = lambda some: round(sum(length(w["line"]) for w in some) / MILE)
    print(f"  not in OpenStreetMap: {miles(found[:federal])} miles from the federal map, {miles(found[federal:])} from the state's inventory, whose {round(sketched / MILE)} miles of sketches are left out")
    return found


def tidy(name):
    """Write out what these lists cut short."""
    for short, long in ((r"\bBr\b\.?", "Branch"), (r"\bSec\b\.?", "Secondary"), (r"\bInd\b\.?", "Industrial"), (r"\bT(r)?k\b\.?", "Track"), (r"\bDiv\b\.?", "Division"), (r"\bRr\b|\bRR\b", "Railroad"), (r"\bExt\b\.?", "Extension")):
        name = re.sub(short, long, name)
    return re.sub(r"\s+", " ", name).strip(" .")


# ---------- following the track ----------
def edges_of(ways):
    """Cut the pieces where another one touches them."""
    used = Counter(n for w in ways for n in set(w["nodes"]))
    edges, seen = [], set()
    for w in ways:
        start = 0
        for i in range(1, len(w["nodes"])):
            if i == len(w["nodes"]) - 1 or used[w["nodes"][i]] > 1:
                line = w["line"][start:i + 1]
                size, same = length(line), min(tuple(line), tuple(line[::-1]))
                if size > 0 and same not in seen:  # now and then a piece is there twice
                    seen.add(same)
                    edges.append(dict(way=w, a=w["nodes"][start], b=w["nodes"][i], line=line, size=size))
                start = i
    return edges


def heading(line, reach=80):
    """The direction in which a line sets off from its first point."""
    gone = 0
    for a, b in zip(line, line[1:]):
        gone += metres(a, b)
        if gone >= reach:
            break
    return math.atan2((b[1] - line[0][1]) * KY, (b[0] - line[0][0]) * kx(line[0][1]))


def bend(out, on):
    """How far a train has to turn, in degrees, coming in against one direction and going on in the other."""
    return abs((math.degrees(on - out) + 180 + 180) % 360 - 180)


def strokes_of(edges):
    """Rows of edges, each going on through every junction where it bends the least."""
    ends = defaultdict(list)
    for i, e in enumerate(edges):
        ends[e["a"]].append((i, 0))
        ends[e["b"]].append((i, 1))
    partner = {}
    for there in ends.values():
        way_out = {(i, side): heading(edges[i]["line"] if side == 0 else edges[i]["line"][::-1]) for i, side in there}
        pairs = []
        for n, p in enumerate(there):
            for q in there[n + 1:]:
                if p[0] == q[0]:
                    continue
                v, w = edges[p[0]]["way"], edges[q[0]]["way"]
                if v["name"] and w["name"] and v["name"] != w["name"]:
                    continue
                turn = bend(way_out[p], way_out[q])
                if turn > (100 if len(there) == 2 else 50):
                    continue
                cost = turn + 15 * bool(v["company"] and w["company"] and v["company"] != w["company"]) + 20 * (v["minor"] != w["minor"]) - 15 * bool(v["name"] and v["name"] == w["name"])
                pairs.append((cost, p, q))
        for _, p, q in sorted(pairs, key=lambda r: r[0]):
            if p not in partner and q not in partner:
                partner[p], partner[q] = q, p
    seen, rows = set(), []
    # Start from the ends. What is left after that goes around in a circle.
    for start in [(i, s) for i in range(len(edges)) for s in (0, 1) if (i, s) not in partner] + [(i, 0) for i in range(len(edges))]:
        if start[0] in seen:
            continue
        row, at = [], start
        while at and at[0] not in seen:
            seen.add(at[0])
            row.append((at[0], at[1] == 1))  # the edge, and whether it is passed from b to a
            at = partner.get((at[0], 1 - at[1]))
        rows.append(row)
    return rows


def walk(edges, row):
    """The points of a row of edges, in order."""
    line = []
    for i, back in row:
        part = edges[i]["line"][::-1] if back else edges[i]["line"]
        line += part if not line else part[1:]
    return line


def flip(row):
    return [(i, not back) for i, back in reversed(row)]


def join_gaps(edges, rows):
    """Chains of rows. A gap where a road or a house now stands does not end a line."""
    info = []
    for row in rows:
        names, line = Counter(), walk(edges, row)
        for i, _ in row:
            if edges[i]["way"]["name"]:
                names[edges[i]["way"]["name"]] += edges[i]["size"]
        owners = Counter()
        for i, _ in row:
            if edges[i]["way"]["company"]:
                owners[edges[i]["way"]["company"]] += edges[i]["size"]
        info.append(dict(row=row, line=line, size=sum(edges[i]["size"] for i, _ in row), name=names.most_common(1)[0][0] if names else None, company=owners.most_common(1)[0][0] if owners else None,
                         minor=all(edges[i]["way"]["minor"] for i, _ in row), out=(heading(line), heading(line[::-1]))))
    squares = defaultdict(list)
    cell = 0.05
    for n, r in enumerate(info):
        for side in (0, 1):
            x, y = r["line"][-side]
            squares[int(x // cell), int(y // cell)].append((n, side, (x, y)))
    pairs = []
    for (i, j), some in squares.items():
        near = [q for u in (i - 1, i, i + 1) for v in (j - 1, j, j + 1) for q in squares.get((u, v), ())]
        for n, side, p in some:
            for m, other, q in near:
                if n >= m:
                    continue
                a, b = info[n], info[m]
                if a["name"] and b["name"] and a["name"] != b["name"] or a["minor"] != b["minor"]:
                    continue
                far, same = metres(p, q), bool(a["name"] and a["name"] == b["name"])
                if far > (4000 if same else 400) or not same and a["company"] and b["company"] and a["company"] != b["company"]:
                    continue
                if min(a["size"], b["size"]) < min(far * 1.5, 800):
                    continue  # a short piece does not carry a line across a wide gap
                turn = bend(a["out"][side], b["out"][other])
                if far > 40:
                    there = math.atan2((q[1] - p[1]) * KY, (q[0] - p[0]) * kx(p[1]))
                    turn = max(turn, bend(a["out"][side], there), bend(b["out"][other], there + math.pi))
                if turn <= (80 if same else 35):
                    pairs.append((far + turn * 3, (n, side), (m, other), far))
    partner, group = {}, list(range(len(info)))

    def root(n):
        while group[n] != n:
            group[n] = group[group[n]]
            n = group[n]
        return n
    named = {n: r["name"] for n, r in enumerate(info)}
    for _, p, q, far in sorted(pairs, key=lambda r: r[0]):
        a, b = root(p[0]), root(q[0])
        if p in partner or q in partner or a == b or named[a] and named[b] and named[a] != named[b]:
            continue
        partner[p], partner[q] = q, p
        group[a] = b
        named[b] = named[a] or named[b]
    chains, seen = [], set()
    for n in range(len(info)):
        for side in (0, 1):
            if n in seen or (n, side) in partner:
                continue
            chain, at = [], (n, side)
            while at and at[0] not in seen:
                seen.add(at[0])
                r = info[at[0]]
                chain.append(flip(r["row"]) if at[1] else r["row"])
                at = partner.get((at[0], 1 - at[1]))
            chains.append(dict(legs=chain, name=named[root(n)], size=sum(edges[i]["size"] for leg in chain for i, _ in leg)))
    return chains


# ---------- from chains to lines ----------
def tips(edges, chain):
    return walk(edges, chain["legs"][0])[0], walk(edges, chain["legs"][-1])[-1]


def minor(edges, chain):
    return all(edges[i]["way"]["minor"] for leg in chain["legs"] for i, _ in leg)


def filed(edges, chain, lat):
    grid = Grid(lat)
    for leg in chain["legs"]:
        grid.add(walk(edges, leg), 0)
    return grid


def beside_it(edges, chain, grid):
    """The share of a chain that runs along with the one in the grid."""
    spots = spots_of(edges, chain)
    return sum(bool(grid.near(p, 200)) for p in spots) / len(spots)


def carry_on(main, side, legs, far):
    """Put more track at one end of a route: 0 is its start, 1 its end."""
    first, second = (main["legs"], legs) if side == 1 else (legs, main["legs"])
    main["legs"] = [*first[:-1], first[-1] + second[0], *second[1:]] if far < 1 and first and second else [*first, *second]
    main.pop("spots", None)


def lengthen(edges, main, others, lat):
    """Carry a route on at both ends, with parts of the same name that lead away from it. Returns the ones that are left."""
    others = list(others)
    while True:
        ends, grid, best = tips(edges, main), filed(edges, main, lat), None
        for o in others:
            if o["size"] < 800 or minor(edges, o) and not minor(edges, main):
                continue
            for tip, p in enumerate(tips(edges, o)):
                for side, q in enumerate(ends):
                    far = metres(p, q)
                    if far > 4000 or o["size"] < far * 1.5 or best and far >= best[0]:
                        continue
                    # It has to go on from the end. What leaves the route somewhere else is a branch.
                    if far > 300 and grid.near(p, far * 0.7) or beside_it(edges, o, grid) > 0.35:
                        continue
                    best = far, side, tip, o
        if not best:
            return others
        far, side, tip, o = best
        carry_on(main, side, o["legs"] if (side == 1) == (tip == 0) else [flip(leg) for leg in reversed(o["legs"])], far)
        main["size"] += o["size"]
        others = [x for x in others if x is not o]


def reroute(edges, main, others, lat):
    """If a branch is longer than the rest of the route from there on, the two change places. Returns the others after that, or None."""
    grid, corners, done = filed(edges, main, lat), [], 0
    for n, leg in enumerate(main["legs"]):
        line = [edges[i]["line"][-1 if back else 0] for i, back in leg]
        for m, p in enumerate(line):
            corners.append((p, n, m, done))
            done += edges[leg[m][0]]["size"]
    best = None
    for o in others:
        if o["size"] < 1600 or minor(edges, o) and not minor(edges, main):
            continue
        for tip, p in enumerate(tips(edges, o)):
            q, n, m, before = min(corners, key=lambda c: metres(c[0], p))
            far, gain = metres(p, q), o["size"] - min(before, done - before)
            if far < 400 and gain > 800 + far and (not best or gain > best[0]) and beside_it(edges, o, grid) < 0.35:
                best = gain, far, o, tip, n, m, before
    if not best:
        return None
    _, far, o, tip, n, m, before = best
    legs = main["legs"]
    first, second = [*legs[:n], *([legs[n][:m]] if m else [])], [legs[n][m:], *legs[n + 1:]]
    side = 1 if before >= done - before else 0  # the longer part stays, and goes on at this end
    stays, goes = (first, second) if side == 1 else (second, first)
    main["legs"], main["size"] = stays, max(before, done - before) + o["size"]
    carry_on(main, side, o["legs"] if (side == 1) == (tip == 0) else [flip(leg) for leg in reversed(o["legs"])], far)
    left = [x for x in others if x is not o]
    return [*left, dict(legs=goes, name=main["name"], size=min(before, done - before))] if goes else left


def family(edges, parts, lat):
    """Lines out of all parts that have one name. The longest way through them is the first line. A second track or a short
    branch close to a line belongs to it. What is long or far away is a line of its own."""
    lines = []
    while parts:
        parts = sorted(parts, key=lambda c: -c["size"])
        main, parts, home = parts[0], parts[1:], None
        for line in lines:
            big = line["main"]
            close = min(metres(p, q) for p in ends_of(edges, main) for q in spots_of(edges, big))
            if (close < 3000 and main["size"] < 0.6 * big["size"] or close < 60) and (main["size"] < BRANCH * MILE or beside_it(edges, main, filed(edges, big, lat)) > 0.5):
                home = line
                break
        if home:
            home["more"].append(main)
            continue
        while True:
            parts = lengthen(edges, main, parts, lat)
            swapped = reroute(edges, main, parts, lat)
            if swapped is None:
                break
            parts = swapped
        lines.append(dict(main=main, more=[]))
    return lines


def gather(state, edges, chains):
    """Make lines of the chains, and give short pieces to the line they belong to."""
    names, lines = defaultdict(list), []
    for chain in chains:
        if chain["name"]:
            names[chain["name"]].append(chain)
        else:
            lines.append(dict(main=chain, more=[]))
    for some in names.values():
        lines += family(edges, some, state.LAT)
    at = defaultdict(set)
    for c, line in enumerate(lines):
        for chain in (line["main"], *line["more"]):
            for leg in chain["legs"]:
                for i, _ in leg:
                    at[edges[i]["a"]].add(c)
                    at[edges[i]["b"]].add(c)
    size = lambda c: lines[c]["main"]["size"]
    order = sorted(range(len(lines)), key=lambda c: -size(c))
    boss = {c: c for c in order}

    def head(c):
        while boss[c] != c:
            c = boss[c]
        return c
    touching = defaultdict(set)
    for some in at.values():
        for c in some:
            touching[c] |= some - {c}
    small = lambda c: not lines[c]["main"]["name"] and size(c) < LISTED * MILE
    # Short ones without a name.
    for c in reversed(order):
        if small(c):
            bigger = [o for o in touching[c] if size(o) > size(c)]
            if bigger:
                boss[c] = max(bigger, key=size)
    # What is left of them: those that lie close together are the old tracks of one place.
    grid, loose = defaultdict(list), [c for c in order if boss[c] == c and small(c) and not any(boss[o] == c for o in touching[c])]
    for c in loose:
        x, y = spots_of(edges, lines[c]["main"])[0]
        spot = int(x * kx(state.LAT) // 800), int(y * KY // 800)
        near = next((o for u in (0, -1, 1) for v in (0, -1, 1) for o in grid[spot[0] + u, spot[1] + v] if metres(spots_of(edges, lines[o]["main"])[0], (x, y)) < 800), None)
        if near is None:
            grid[spot].append(c)
        else:
            boss[c] = near
    for c in order:
        if boss[c] != c:
            lines[head(c)]["more"] += [lines[c]["main"], *lines[c]["more"]]
    return [lines[c] for c in order if boss[c] == c]


def ends_of(edges, chain):
    return [p for leg in chain["legs"] for line in [walk(edges, leg)] for p in (line[0], line[-1])]


def spots_of(edges, chain):
    """Some points along a chain."""
    if "spots" not in chain:
        chain["spots"] = [p for leg in chain["legs"] for line in [walk(edges, leg)] for p in along(line, max(1, round(length(line) / 500)))]
    return chain["spots"]


def smooth(edges, row):
    """Stretches of a row that are alike, as [status, flags, rough, edges]."""
    runs = []
    for i, back in row:
        w = edges[i]["way"]
        what = (w["status"], tuple(sorted(w["flags"] & ({"listed", "beside", "out", "mapped"} if w["status"] in (RAILS, LIVE, BARE) else set()))), w["from_"])
        if runs and runs[-1][0] == what:
            runs[-1][1].append((i, back))
        else:
            runs.append([what, [(i, back)]])
    size = lambda run: sum(edges[i]["size"] for i, _ in run[1])
    while len(runs) > 1:
        small = [n for n, run in enumerate(runs) if size(run) < SMALL and run[0][0] != LIVE]
        if not small:
            break
        n = min(small, key=lambda n: size(runs[n]))
        beside = max((m for m in (n - 1, n + 1) if 0 <= m < len(runs)), key=lambda m: size(runs[m]))
        what = runs[beside][0]
        runs[n][0] = what
        merged = []
        for run in runs:
            if merged and merged[-1][0] == run[0]:
                merged[-1][1] += run[1]
            else:
                merged.append(run)
        runs = merged
    return runs


def where(state):
    """Functions that name the county and the nearest town of a point."""
    county = contains([(f["attributes"]["BASENAME"], f["geometry"]["rings"]) for f in fetch.counties(state)])
    weight, squares = {"city": 0.45, "town": 0.6, "village": 0.8, "hamlet": 1.1}, defaultdict(list)
    for e in fetch.railroads(state)["towns"]:
        squares[int(e["at"][0] // 0.1), int(e["at"][1] // 0.1)].append((e["at"], e["name"], weight[e["place"]]))

    def town(p):
        i, j = int(p[0] // 0.1), int(p[1] // 0.1)
        some = [(metres(p, at) * w, name) for u in range(i - 1, i + 2) for v in range(j - 1, j + 2) for at, name, w in squares.get((u, v), ())]
        return min(some)[1] if some else None
    return county, town


def history(state):
    """The records of the state's inventory that lie along a line."""
    grid = Grid(state.LAT)
    if hasattr(state, "inventory"):
        for f in state.inventory():
            for path in f.get("geometry", {}).get("paths", []):
                grid.add(path, f["attributes"])

    def records(legs):
        hits, spots = defaultdict(list), 0
        for line in legs:
            for p in along(line, max(1, round(length(line) / 200))):
                spots += 1
                found = grid.near(p, 90)
                if found:
                    hits[id(found[0][1])].append(found[0][1])
        # A few spots are only a crossing.
        return [(some[0], len(some) / spots) for some in hits.values() if len(some) >= max(3, spots * 0.04)]
    return records


# The inventory has remarks in people's own words. Some name private owners or blame neighbors, and all are from 1996, so
# only what kind of thing they say is kept.
OWNERS = [("Conrail", r"^(CR|Conrail)$|^CR\b.*sale"), ("Conrail and others", r"^(CR /|Some CR)"), ("Penn Central", r"^(PC|Possibly PC|PC Estate)\b"), ("CSX", r"^(CSX|BO$)"),
          ("private owners", r"rever?s|revert|sold|individuals"), ("the state", r"\bDER\b|penn ?dot|game comm"), ("the federal government", r"^u\.s\.|corps\b"),
          ("a power or gas company", r"power|pp&l|light|^pe co|^ugi"), ("a trail group or land trust", r"trail|trust|conserv|watershed|heritage"),
          ("a county, a town or their authority", r"\b(twp|township|boro|borough|city|auth|authority|county)\b|\bCo\.( \(|$)"), ("a railroad", r"railroad$|\brr$|^(ple|pner|mga)$"), ("a company", r"\b(corp|company|inc|contractors)\b")]
TAKEN = [("buildings", r"hous|home|building|apart|resid|develop|golf|college|coll\.|industr|business|commerc|landfill|\bplant\b|built on"), ("farm land", r"farm|agri|argri|crop|pastur|garden"),
         ("roads or parking", r"road\b|roads\b|roadway|drive|parking|alley|i-81|paved|cars"), ("pipes or power lines", r"gas\b|pipe|sewer|power ?line|aqueduct|water (line|sys)"),
         ("mining or logging", r"\bmin(e|ing)\b|coal|logging|timber|gravel|lumber"), ("gates or fences", r"gate|fence"), ("water", r"under water")]


def record(a):
    """What a record says that people can read without knowing its codes."""
    g = lambda k: re.sub(r"\s+", " ", (a.get(k) or "").strip())
    year = lambda text: next(iter(re.findall(r"\b(1[89]\d\d)\b", text)), None) or next((f"19{y}" for y in re.findall(r"/(\d\d)$", text)), None)
    place = lambda text: re.sub(r"\bCo\.?$", "County line", re.sub(r"^N\.?Y\.? (Border|Line)$", "the New York border", text))
    owner, taken, spans, track = g("RE_OWNER"), g("ENCROACHME") or g("ENCROACHMENT"), g("BRIDGES"), g("CONDITN")
    said = {"line": tidy(g("LIN_NAME")), "company": companies.full(g("RR_NAM")), "from": place(g("FROM_")), "to": place(g("TO_")), "last": year(g("LST_YROP")), "approved": year(g("YR_ABN_APP") or g("YR_ABN_APPRV")), "docket": g("DOKET_NO"),
            "removed": year(g("YR_TK_REM")), "owner": next((name for name, test in OWNERS if re.search(test, owner, re.I)), None),
            "taken": None if re.match(r"(no|none|not|unlikely)\b", taken, re.I) else [name for name, test in TAKEN if re.search(test, taken, re.I)],
            "bridges": "unsafe" if re.search(r"unsafe|hazard|poor|bad shape|need", spans, re.I) else "missing" if re.match(r"yes|all |bridges out|over pass|1/4", spans, re.I) else "there" if re.match(r"(no|none|intact|most, if)\b(?! know)", spans, re.I) else None,
            "track": "in" if re.search(r"(rails?|track) ?-?(still )?in\b|(rails|track) still", f"{track} {taken}", re.I) else "out" if re.search(r"track (is )?(out|removed)", track, re.I) else None}
    empty = re.compile(r"^(no|none|none known|unknown|not known|n/a|\?|yes|;)?$", re.I)
    return {k: v for k, v in said.items() if v and not (isinstance(v, str) and empty.match(v))}


def everything(state):
    state.LAT = (state.BOX[0] + state.BOX[2]) / 2
    ways, working, _ = read(state)
    ways += fill_in(state, ways, working)
    edges = edges_of(ways)
    rows = strokes_of(edges)
    chains = join_gaps(edges, rows)
    lines = gather(state, edges, chains)
    print(f"  {len(ways)} pieces, {len(edges)} edges, {len(rows)} rows, {len(chains)} chains, {len(lines)} lines", flush=True)
    county, town = where(state)
    records = history(state)
    out, kept = [], []
    for line in lines:
        main = line["main"]
        legs = main["legs"]
        points = [walk(edges, leg) for leg in legs]
        a, b = points[0][0], points[-1][-1]
        # Miles count from the west, or from the south if the line runs more that way.
        wide, high = (b[0] - a[0]) * kx(a[1]), (b[1] - a[1]) * KY
        if (wide if abs(wide) >= abs(high) else high) < 0:
            legs = [flip(leg) for leg in reversed(legs)]
            points = [p[::-1] for p in reversed(points)]
        all_edges = [i for c in (main, *line["more"]) for leg in c["legs"] for i, _ in leg]
        total = lambda pick: sum(edges[i]["size"] for i in all_edges if pick(edges[i]["way"]))
        most = lambda key: next(iter(Counter({k: total(lambda w: w[key] == k) for k in {edges[i]["way"][key] for i in all_edges} if k}).most_common(1)), (None, 0))
        company, kind = most("company")[0], most("kind")[0]
        spots = [p for leg in points for p in along(leg, max(2, round(length(leg) / 1500)))]
        counties = [name for name, _ in Counter(filter(None, (county(*p) for p in spots))).most_common(3)]
        if not counties:
            continue  # only a side track reaches into this state, so the line belongs to the next one
        found = records(points)
        size = sum(length(p) for p in points) / MILE
        names, named = Counter(), True
        for leg in legs:
            for i, _ in leg:
                if edges[i]["way"]["name"]:
                    names[edges[i]["way"]["name"]] += edges[i]["size"] / MILE
        name, share = names.most_common(1)[0] if names else (None, 0)
        if share < size * OWN_NAME:
            name = None
        if not name:
            # The inventory may know it.
            lists = Counter()
            for r, share in found:
                title = tidy((r["LIN_NAME"] or "").strip())
                if title and companies.short(title) not in companies.LARGE:
                    lists[title] += share
            if lists and lists.most_common(1)[0][1] >= 0.6:
                name = lists.most_common(1)[0][0]
        ends = [town(points[0][0]), town(points[-1][-1])]
        ends = ends if all(ends) and ends[0] != ends[1] else [ends[0] or ends[1], None]
        if not name:
            named = False
            yard = total(lambda w: w["yard"]) > total(lambda w: True) / 2
            what = "Streetcar line" if kind == "streetcar" else f"{companies.full(company)} line" if company and len(companies.full(company)) < 40 else "Old line" if size >= LISTED else "Old tracks" if yard or len(line["more"]) else "Old track"
            name = f"{what}, {ends[0]} to {ends[1]}" if ends[1] and size >= LISTED else f"{what} near {ends[0] or (counties or [state.NAME])[0]}"
        out.append(dict(name=name, named=named, slug=slug_of(name), company=companies.full(company) if company else None, kind=None if kind == "rail" else kind, counties=counties, ends=ends, records=[record(r) for r, _ in sorted(found, key=lambda f: -f[1])[:4]],
                        legs=legs, points=points, more=[leg for c in line["more"] for leg in c["legs"]], first=min(abs(edges[i]["way"]["id"]) for i in all_edges), size=size))
    # Longest first, so that the best known line of a name gets it plain. The others get their places with it.
    out.sort(key=lambda r: (-r["size"], r["first"]))
    names = Counter()
    for line in out:
        names[line["name"]] += 1
        if names[line["name"]] > 1 and line["named"] and line["ends"][0]:
            a, b = line["ends"]
            line["name"] = f"{line['name']}, {a} to {b}" if b and line["size"] >= LISTED else f"{line['name']} near {a}"
            line["slug"] = slug_of(line["name"])
    used = set()
    body = dict(state=state.NAME, date=time.strftime("%Y-%m-%d", time.localtime(fetch.download(state).stat().st_mtime)), lines=[])
    for line in out:
        slug = line["slug"]
        if slug in used:
            slug = f"{slug}-{line['counties'][0].lower().replace(' ', '-')}" if line["counties"] else slug
        while slug in used:
            slug = f"{line['slug']}-{line['first']}" if f"{line['slug']}-{line['first']}" not in used else slug + "x"
        used.add(slug)
        pieces, legs, detail, miles_at = [], [], [], 0
        for n, leg in enumerate(line["legs"]):
            count = 0
            for (status, flags, from_), run in smooth(edges, leg):
                shape = walk(edges, run)
                pieces.append(piece(edges, status, flags, from_, run, shape))
                count += 1
            legs.append(count)
            at = miles_at
            for i, back in leg:
                size = edges[i]["size"] / MILE
                detail.append(dict(way=edges[i]["way"]["id"], back=back, line=edges[i]["line"][::-1] if back else edges[i]["line"], at=round(at, 4), size=round(size, 4), leg=n))
                at += size
            miles_at = at
        for leg in line["more"]:
            for (status, flags, from_), run in smooth(edges, leg):
                pieces.append(piece(edges, status, flags, from_, run, walk(edges, run)))
            for i, back in leg:
                detail.append(dict(way=edges[i]["way"]["id"], back=back, line=edges[i]["line"], at=None, size=round(edges[i]["size"] / MILE, 4), leg=None))
        owner = Counter()
        for i in {i for leg in [*line["legs"], *line["more"]] for i, _ in leg}:
            if edges[i]["way"]["owner"]:
                owner[edges[i]["way"]["owner"]] += edges[i]["size"]
        row = dict(id=slug, name=line["name"], plain=not line["named"] or None, company=line["company"], owner=owner.most_common(1)[0][0] if owner else None, kind=line["kind"], counties=line["counties"], ends=[e for e in line["ends"] if e] or None, records=[r for r in line["records"] if r] or None, legs=legs, pieces=pieces)
        body["lines"].append({k: v for k, v in row.items() if v is not None})
        kept.append(dict(id=slug, name=line["name"], miles=miles_at, edges=detail))
    tell(body)
    save(state.ID, "lines.js", "RAIL_LINES", body)
    # The later steps need what the page does not: which piece of OpenStreetMap is where along a line.
    ways_kept = {w["id"]: dict(status=w["status"], tags={k: v for k, v in w["tags"].items() if k in KEEP}, nodes=w["nodes"], from_=w["from_"], year=w["year"], noted=noted(w["tags"])) for w in ways}
    target = CACHE / f"{state.ID}-lines.json"
    target.write_text(json.dumps(dict(lines=kept, ways=ways_kept), separators=(",", ":")), encoding="utf-8")


# What mappers write down about a place in their own words, as one of a few kinds of trouble. The words themselves stay out.
NOTED = [("washed", r"washed[ -]?out|washout"), ("fallen", r"collaps|caved in|has fallen"), ("closed", r"condemned|\b(bridge|tunnel|trail)\b[^.]*\bclosed\b|\bclosed (and|since|due)\b"),
         ("overgrown", r"overgrown|bushwhack"), ("blocked", r"impass[ai]ble|\bblocked\b|required to turn around")]


def noted(tags):
    said = " ".join(tags.get(k, "") for k in ("note", "description", "fixme", "comment"))
    return next((kind for kind, words in NOTED if re.search(words, said, re.I)), None)


def slug_of(name):
    """The name as it stands in the address of a line."""
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("&", "and").replace("'", "").replace("’", "")).strip("-")[:60].strip("-")


KEEP = {"bridge", "tunnel", "name", "bridge:name", "tunnel:name", "layer", "highway", "removed:bridge", "razed:bridge", "abandoned:bridge", "demolished:bridge", "dismantled:bridge", "bridge:structure", "man_made", "covered", "access"}


def piece(edges, status, flags, from_, run, shape):
    """One stretch, the way the page reads it: [status, miles, shape, more]. more is left out if there is nothing to say."""
    years = Counter()
    for i, _ in run:
        years[edges[i]["way"]["year"]] += edges[i]["size"]
    more = {}
    if flags:
        more["flags"] = list(flags)
    if from_ != "osm":
        more["from"] = from_
    else:
        more["year"] = years.most_common(1)[0][0]
    if sum(edges[i]["size"] for i, _ in run if edges[i]["way"]["rough"]) > sum(edges[i]["size"] for i, _ in run) / 2:
        more["rough"] = 1
    shape = simple(shape, 5)
    return [status, round(length(shape) / MILE, 3), pack(shape), more]


def tell(body):
    """What came out, to judge it by."""
    miles, long = Counter(), [line for line in body["lines"] if sum(p[1] for p in line["pieces"]) >= LISTED]
    for line in body["lines"]:
        for p in line["pieces"]:
            miles[p[0]] += p[1]
    print("  miles:", {k: round(v) for k, v in miles.items()}, "together", round(sum(miles.values())))
    print(f"  {len(long)} lines of a mile or more, {sum(not line.get('plain') for line in long)} of them with a name; {len(body['lines']) - len(long)} shorter ones")
