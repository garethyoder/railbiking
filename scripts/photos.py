"""Where trees or brush cover track that still has its rails, seen in aerial photos. Writes scripts/cache/<state>-photos.json.

The photos are NAIP, taken for the farm agency in summer or spring, with infrared. Leaves are bright in infrared and dark in
red, so the difference tells plants from ballast. If even the barest strip along the track is as green as the land beside it,
the track cannot be seen.

Tested on 150 random spots of track in use and 150 of track out of service: it called 1% of the first and 32% of the
second covered. Of ten of those that were looked at, nine were under trees or brush and one lay in deep shade.
"""
import json
import math
import struct
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from common import CACHE, KY, MILE, along, kx, length

HOME = "https://planetarycomputer.microsoft.com/api/"
EVERY = 100  # metres between two spots
HALF, WIDE = 36, 30  # metres looked at along the track, and across it, each way
PIXEL = 0.6  # metres
GREEN, SAME = 0.2, 0.1  # how green the barest strip has to be, and how close to what is beside it


def get(url, body=None):
    request = urllib.request.Request(url, json.dumps(body).encode() if body else None, {"User-Agent": "rail-map-build/1.0", "Content-Type": "application/json"})
    for wait in (2, 6, 20, 60, None):
        try:
            with urllib.request.urlopen(request, timeout=60) as reply:
                return reply.read()
        except (urllib.error.URLError, OSError):
            if wait is None:
                raise
            time.sleep(wait)


class Photos:
    def __init__(self, state):
        self.file = CACHE / f"{state.ID}-photos.json"
        self.seen = json.loads(self.file.read_text(encoding="utf-8")) if self.file.exists() else {}
        self.sheets, self.lock = {}, threading.Lock()

    def newest(self, p):
        """The newest photo that shows all of the neighborhood of a point."""
        corner = math.floor(p[0] * 50) / 50, math.floor(p[1] * 50) / 50
        if corner not in self.sheets:
            found = json.loads(get(HOME + "stac/v1/search", dict(collections=["naip"], bbox=[corner[0], corner[1], corner[0] + 0.02, corner[1] + 0.02], limit=60, sortby=[dict(field="datetime", direction="desc")])))
            self.sheets[corner] = [(f["id"], f["properties"]["datetime"][:7], f["bbox"]) for f in found["features"]]
        edge = 0.0012
        return next(((i, day) for i, day, (west, south, east, north) in self.sheets[corner] if west + edge < p[0] < east - edge and south + edge < p[1] < north - edge), None)

    def look(self, line, at):
        """How green the barest strip along the track is, how green the land beside it, and the month of the photo."""
        whole = length(line)
        spots = along(line, max(2, round(whole / 1.2)))
        first, last = (round(max(0, min(whole, v)) / whole * (len(spots) - 1)) for v in (at - HALF, at + HALF))
        spots = spots[first:last + 1]
        if len(spots) < 25:
            return None
        middle = spots[len(spots) // 2]
        sheet = self.newest(middle)
        if not sheet:
            return None
        box = HALF + WIDE + 5
        size, k = round(2 * box / PIXEL), kx(middle[1])
        west, east, south, north = middle[0] - box / k, middle[0] + box / k, middle[1] - box / KY, middle[1] + box / KY
        raw = get(f"{HOME}data/v1/item/bbox/{west:.6f},{south:.6f},{east:.6f},{north:.6f}/{size}x{size}.npy?collection=naip&item={sheet[0]}&assets=image&asset_bidx=image%7C4%2C1")
        start = 10 + struct.unpack("<H", raw[8:10])[0]
        if b"'shape': (3, %d, %d)" % (size, size) not in raw[:start]:
            return None
        infrared, red, good = (raw[start + n * size * size:start + (n + 1) * size * size] for n in range(3))
        at_ = [((x - middle[0]) * k, (y - middle[1]) * KY) for x, y in spots]
        across = range(-WIDE, WIDE + 1)
        rows = []
        for i, (x, y) in enumerate(at_):
            a, b = at_[max(0, i - 6)], at_[min(len(at_) - 1, i + 6)]
            dx, dy = b[0] - a[0], b[1] - a[1]
            far = math.hypot(dx, dy) or 1
            dx, dy, row = dx / far, dy / far, []
            for t in across:
                column, line_ = int(((x - dy * t) / box + 1) * size / 2), int((1 - (y + dx * t) / box) * size / 2)
                cell = min(max(line_, 0), size - 1) * size + min(max(column, 0), size - 1)
                if not good[cell]:
                    return None
                row.append((infrared[cell] - red[cell]) / (infrared[cell] + red[cell] + 1))
            rows.append(row)
        mean = [sum(row[t] for row in rows) / len(rows) for t in range(len(across))]
        strip, left = min((sum(mean[t:t + 3]) / 3, t) for t in range(WIDE - 9, WIDE + 8))
        side = [mean[t] for t in range(len(mean)) if left - 22 < t < left - 8 or left + 11 < t < left + 25]
        return round(strip, 3), round(sum(side) / len(side), 3), sheet[1]


def covered(seen):
    return bool(seen) and seen[0] > GREEN and seen[1] - seen[0] < SAME


def spots_of(line, ways):
    """The spots of a line that get looked at, as (key, the shape of the stretch, metres from its start, miles along the line, leg)."""
    runs = []
    for e in line["edges"]:
        if e["leg"] is None:
            continue
        way = ways[str(e["way"])]
        if way["status"] not in ("rails", "live") or way["tags"].get("tunnel") not in (None, "no"):
            continue
        if runs and runs[-1]["leg"] == e["leg"] and abs(runs[-1]["to"] - e["at"]) < 0.001:
            runs[-1]["line"] += e["line"][1:]
            runs[-1]["to"] = e["at"] + e["size"]
        else:
            runs.append(dict(leg=e["leg"], at=e["at"], to=e["at"] + e["size"], line=list(e["line"])))
    for run in runs:
        whole = length(run["line"])
        for i in range(int(whole // EVERY)):
            at = (i + 0.5) * whole / int(whole // EVERY)
            p = along(run["line"], 2000)[round(at / whole * 2000)]
            yield f"{p[0]:.4f},{p[1]:.4f}", run["line"], at, run["at"] + at / MILE, run["leg"]


def everything(state):
    kept = json.loads((CACHE / f"{state.ID}-lines.json").read_text(encoding="utf-8"))
    photos = Photos(state)
    todo = {key: (line, at) for row in kept["lines"] if row["miles"] >= 0.5 for key, line, at, _, _ in spots_of(row, kept["ways"]) if key not in photos.seen}
    print(f"  {len(todo)} spots to look at", flush=True)
    done = [0]

    def one(job):
        key, (line, at) = job
        found = photos.look(line, at)
        with photos.lock:
            photos.seen[key] = found
            done[0] += 1
            if done[0] % 500 == 0:
                print(f"  {done[0]} of {len(todo)}", flush=True)
                photos.file.write_text(json.dumps(photos.seen, separators=(",", ":")), encoding="utf-8")

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(one, todo.items()))
    photos.file.write_text(json.dumps(photos.seen, separators=(",", ":")), encoding="utf-8")
    print(f"  {sum(map(covered, photos.seen.values()))} of {len(photos.seen)} spots are covered")
