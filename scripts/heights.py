"""How high each line lies, and how steep the ground beside it is. Writes data/<state>/heights.js.

The heights are from the 3D Elevation Program of the USGS, on much of Pennsylvania measured to the metre. It shows the bare
ground: a bridge is not in it, so the line runs straight across there, and through a tunnel.
"""
import json
import math
import threading
import urllib.error
from concurrent.futures import ThreadPoolExecutor

from common import CACHE, KY, MILE, along, ask, kx, save

SERVICE = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples"
STEP = 80  # metres between two heights along the track
SIDE = 30  # metres from the track to where the hillside is measured
CHART = 0.05  # miles between two heights in the chart
FOOT = 0.3048


class Heights:
    """Looks heights up, and keeps every one that it has asked for."""

    def __init__(self, state):
        self.file = CACHE / f"{state.ID}-heights.json"
        self.known = json.loads(self.file.read_text(encoding="utf-8")) if self.file.exists() else {}

    @staticmethod
    def key(p):
        return f"{p[0]:.5f},{p[1]:.5f}"

    def fetch(self, points, size=500, workers=4):
        """Ask for the heights of all points that are not known yet."""
        todo = list({self.key(p): None for p in points if self.key(p) not in self.known})
        parts, lock, done, failed = [todo[i:i + size] for i in range(0, len(todo), size)], threading.Lock(), [0], []
        print(f"  {len(points)} spots, {len(todo)} of them new", flush=True)

        def one(keys):
            spots = [[float(v) for v in k.split(",")] for k in keys]
            try:
                reply = ask(SERVICE, keep=False, f="json", geometryType="esriGeometryMultipoint", geometry=json.dumps(dict(points=spots, spatialReference=dict(wkid=4326))),
                            returnFirstValueOnly="true", interpolation="RSP_BilinearInterpolation")
            except SystemExit:  # this service has bad hours, so go on with the next part
                failed.append(keys)
                return
            found = {}
            for s in reply["samples"]:
                try:
                    found[keys[s["locationId"]]] = round(float(s["value"]), 1)
                except ValueError:
                    pass  # no data there
            with lock:
                self.known |= {k: found.get(k) for k in keys}
                done[0] += 1
                if done[0] % 20 == 0:
                    self.keep()
                    print(f"  {done[0]} of {len(parts)} parts", flush=True)

        with ThreadPoolExecutor(workers) as pool:
            list(pool.map(one, parts))
        if parts:
            self.keep()
        if failed:
            raise SystemExit(f"  {len(failed)} of {len(parts)} parts did not come. Run this step again for the rest.")

    def keep(self):
        fresh = self.file.with_suffix(".new")
        fresh.write_text(json.dumps(self.known, separators=(",", ":")), encoding="utf-8")
        fresh.replace(self.file)

    def at(self, p):
        """Metres above the sea, or None."""
        return self.known.get(self.key(p))


def spots_on(edge):
    """The points of one edge that get a height. They depend on the edge alone, so they stay the same however lines are joined."""
    line = edge["line"][::-1] if edge["back"] else edge["line"]
    spots = along(line, max(1, round(edge["size"] * MILE / STEP)))
    return spots[::-1] if edge["back"] else spots


def beside(a, b):
    """The points to the left and to the right of the middle between two spots."""
    mx, my, k = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, kx(a[1])
    dx, dy = (b[0] - a[0]) * k, (b[1] - a[1]) * KY
    size = math.hypot(dx, dy) or 1
    return [mx - dy / size * SIDE / k, my + dx / size * SIDE / KY], [mx + dy / size * SIDE / k, my - dx / size * SIDE / KY]


def pack(values):
    """Whole numbers as short text, each as its distance from the one before. unpack() in measure.js reads it."""
    out, last = [], 0
    for v in values:
        step = v - last
        step = ~(step << 1) if step < 0 else step << 1
        while step >= 0x20:
            out.append(chr((0x20 | (step & 0x1F)) + 63))
            step >>= 5
        out.append(chr(step + 63))
        last = v
    return "".join(out)


def over(tags):
    """Is this piece on a bridge or in a tunnel, where the ground says nothing about the track?"""
    return any(tags.get(k) not in (None, "no") for k in ("bridge", "tunnel", "removed:bridge", "razed:bridge", "abandoned:bridge", "demolished:bridge", "dismantled:bridge"))


def ground(line, ways, heights, leg):
    """The heights along one leg, as [mile from the start of the leg, metres], without what lies under a bridge or over a tunnel."""
    edges = [e for e in line["edges"] if e["leg"] == leg]
    hidden = [False, *(over(ways[str(e["way"])]["tags"]) for e in edges), False]
    found, start = [], edges[0]["at"]
    for n, e in enumerate(edges, 1):
        spots = spots_on(e)
        for i, p in enumerate(spots):
            # The two ends of a bridge are on the ground. Where one piece of a bridge meets the next, there is only air.
            if hidden[n] and (i > 0 or hidden[n - 1]) and (i < len(spots) - 1 or hidden[n + 1]):
                continue
            h = heights.at(p)
            if h is not None:
                found.append((e["at"] - start + e["size"] * i / (len(spots) - 1), h))
    return found


def even(found, miles):
    """The same heights in feet, at even distances of about CHART miles."""
    count, out, j = max(1, round(miles / CHART)), [], 0
    for i in range(count + 1):
        at = miles * i / count
        while j < len(found) - 2 and found[j + 1][0] < at:
            j += 1
        (a, low), (b, high) = found[j], found[min(j + 1, len(found) - 1)]
        k = max(0, min(1, (at - a) / (b - a))) if b > a else 0
        out.append(round((low + (high - low) * k) / FOOT))
    return out


def everything(state):
    kept = json.loads((CACHE / f"{state.ID}-lines.json").read_text(encoding="utf-8"))
    lines = [line for line in kept["lines"] if line["miles"] >= 0.5]
    heights, wanted = Heights(state), []
    for line in lines:
        for e in line["edges"]:
            if e["leg"] is None:
                continue
            spots = spots_on(e)
            wanted += spots
            for a, b in list(zip(spots, spots[1:]))[::2]:
                wanted += beside(a, b)
    heights.fetch(wanted)
    body = {}
    for line in lines:
        legs = []
        for leg in range(max(e["leg"] for e in line["edges"] if e["leg"] is not None) + 1):
            miles = sum(e["size"] for e in line["edges"] if e["leg"] == leg)
            found = ground(line, kept["ways"], heights, leg)
            if len(found) < 2:
                break
            legs.append(pack(even(found, miles)))
        else:
            body[line["id"]] = legs
    print(f"  {len(body)} lines with heights")
    save(state.ID, "heights.js", "RAIL_HEIGHTS", body)
