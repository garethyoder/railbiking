"""Towns and counties, to see where a line is. Writes data/<state>/places.js."""
import json

import fetch
from common import CACHE, Grid, contains, length, pack, save, simple

NEAR = 1500  # metres from a line within which small places are shown too
BIG = [100_000, 20_000, 5_000, 1_000]  # people: from how many on a place shows from further away


def middle(rings):
    """The middle of the largest ring."""
    ring = max(rings, key=length)
    twice = [(ax * by - bx * ay) for (ax, ay), (bx, by) in zip(ring, ring[1:])]
    whole = sum(twice)
    return [round(sum((a[d] + b[d]) * t for a, b, t in zip(ring, ring[1:], twice)) / (3 * whole), 4) for d in (0, 1)]


def everything(state):
    state.LAT = (state.BOX[0] + state.BOX[2]) / 2
    lines, counties = Grid(state.LAT), [(f["attributes"]["BASENAME"], f["geometry"]["rings"]) for f in fetch.counties(state)]
    for line in json.loads((CACHE / f"{state.ID}-lines.json").read_text(encoding="utf-8"))["lines"]:
        if line["miles"] >= 1:
            for e in line["edges"]:
                lines.add(e["line"], line["id"])
    inside, towns = contains(counties), []
    for t in fetch.railroads(state)["towns"]:
        people = t.get("people") or 0
        size = next((n for n, least in enumerate(BIG) if people >= least), 3 if t["place"] in ("city", "town") else 4)
        if inside(*t["at"]) and (size < 4 or lines.near(t["at"], NEAR)):
            towns.append([t["name"], *(round(v, 4) for v in t["at"]), size])
    towns.sort(key=lambda t: (t[3], t[0]))
    print(f"  {len(towns)} towns and {len(counties)} counties")
    save(state.ID, "places.js", "RAIL_PLACES", dict(towns=towns, counties=[[name, *middle(rings)] for name, rings in counties], borders=[pack(simple(ring, 60)) for _, rings in counties for ring in rings]))
