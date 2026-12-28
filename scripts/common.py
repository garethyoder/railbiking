"""What the build scripts share. Needs only Python itself."""
import hashlib
import json
import math
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).parent.parent
CACHE = Path(__file__).parent / "cache"
MILE = 1609.344
KY = 111_100  # metres in a degree of latitude
NTAD = "https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/"  # the federal rail maps
PASDA = "https://mapservices.pasda.psu.edu/server/rest/services/pasda/"  # Pennsylvania's own


def kx(lat):
    """Metres in a degree of longitude at this latitude."""
    return 111_320 * math.cos(math.radians(lat))


def metres(a, b):
    """Between two points as [lon, lat]. Within 0.5% for the short distances used here."""
    return math.hypot((a[0] - b[0]) * kx((a[1] + b[1]) / 2), (a[1] - b[1]) * KY)


def length(line):
    return sum(map(metres, line, line[1:]))


def ask(url, keep=True, tries=(3, 10, 30, 90, 180), timeout=300, **form):
    """Send a form (or nothing) and return the JSON reply.

    A reply is saved in scripts/cache/replies/ and used again next time. Delete the folder to start afresh.
    """
    saved = CACHE / "replies" / (hashlib.sha1(json.dumps([url, form]).encode()).hexdigest() + ".json")
    if keep and saved.exists():
        return json.loads(saved.read_text(encoding="utf-8"))
    request = urllib.request.Request(url, urllib.parse.urlencode(form).encode() or None, {"User-Agent": "rail-map-build/1.0"})
    for wait in (*tries, None):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as reply:
                data = json.load(reply)
            # These services report most failures inside a normal reply.
            problem = data.get("remark") or data.get("error")
        except (OSError, ValueError) as error:
            problem = error
        if not problem:
            break
        if wait is None:
            raise SystemExit(f"{url} did not answer: {problem}")
        time.sleep(wait)
    if keep:
        saved.parent.mkdir(parents=True, exist_ok=True)
        saved.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    return data


def layer(url, where, fields="*", size=2000, **more):
    """Everything in a map layer that fits, asked for in pages."""
    found = []
    key = next(f["name"] for f in ask(url, f="json")["fields"] if f["type"] == "esriFieldTypeOID")  # not all have the same
    while True:
        form = dict(f="json", where=where, outFields=fields, outSR=4326, returnGeometry="true", geometryPrecision=6,
                    resultOffset=len(found), resultRecordCount=size, orderByFields=key) | more
        reply = ask(url + "/query", **form)
        found += reply["features"]
        if not reply.get("exceededTransferLimit"):
            return found


def pack(line):
    """A line as short text: each point is written as its distance from the one before. unpack() in measure.js reads it."""
    out, last = [], (0, 0)
    for lon, lat in line:
        at = round(lat * 1e5), round(lon * 1e5)
        for value, before in zip(at, last):
            step = value - before
            step = ~(step << 1) if step < 0 else step << 1
            while step >= 0x20:
                out.append(chr((0x20 | (step & 0x1F)) + 63))
                step >>= 5
            out.append(chr(step + 63))
        last = at
    return "".join(out)


def unpack(text):
    line, at, i = [], [0, 0], 0
    while i < len(text):
        for d in (0, 1):
            step = shift = 0
            while True:
                bits = ord(text[i]) - 63
                i += 1
                step |= (bits & 0x1F) << shift
                shift += 5
                if bits < 0x20:
                    break
            at[d] += ~(step >> 1) if step & 1 else step >> 1
        line.append([at[1] / 1e5, at[0] / 1e5])
    return line


def simple(line, reach):
    """The line with fewer points, none of which moves it by more than reach metres."""
    if len(line) < 3:
        return line
    k = kx(line[0][1])
    at = [(x * k, y * KY) for x, y in line]
    keep, todo = {0, len(line) - 1}, [(0, len(line) - 1)]
    while todo:
        a, b = todo.pop()
        (ax, ay), (bx, by) = at[a], at[b]
        dx, dy = bx - ax, by - ay
        size = dx * dx + dy * dy
        worst, where = reach, None
        for i in range(a + 1, b):
            x, y = at[i][0] - ax, at[i][1] - ay
            t = max(0, min(1, (x * dx + y * dy) / size)) if size else 0
            d = math.hypot(x - t * dx, y - t * dy)
            if d > worst:
                worst, where = d, i
        if where is not None:
            keep.add(where)
            todo += [(a, where), (where, b)]
    return [line[i] for i in sorted(keep)]


def along(line, count):
    """count + 1 evenly spaced points along a line of [lon, lat]."""
    reach = [0]
    for a, b in zip(line, line[1:]):
        reach.append(reach[-1] + metres(a, b))
    points, j = [], 0
    for i in range(count + 1):
        at = reach[-1] * i / count
        while j < len(line) - 2 and reach[j + 1] < at:
            j += 1
        k = (at - reach[j]) / ((reach[j + 1] - reach[j]) or 1)
        points.append([round(line[j][d] + (line[j + 1][d] - line[j][d]) * k, 6) for d in (0, 1)])
    return points


def contains(areas):
    """A function that names the first of the areas, given as (name, rings), that holds a point."""
    boxed = [(name, [(min(y for _, y in r), max(y for _, y in r), max(x for x, _ in r), r) for r in rings]) for name, rings in areas]
    boxed = [(name, min(b[0] for b in rings), max(b[1] for b in rings), max(b[2] for b in rings), rings) for name, rings in boxed]

    def find(x, y):
        for name, south, north, east, rings in boxed:
            if south <= y <= north and x <= east:
                # Count the edges a line drawn due east from the point would cross.
                crossed = sum((ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax
                              for low, high, right, r in rings if low <= y <= high and x <= right
                              for (ax, ay), (bx, by) in zip(r, r[1:]))
                if crossed % 2:
                    return name
        return None
    return find


class Grid:
    """Pieces of lines, filed by the squares they cross, to find quickly what is close to a point."""

    def __init__(self, lat, cell=500):
        self.kx, self.cell, self.squares = kx(lat), cell, defaultdict(list)

    def add(self, line, what):
        """what is kept with every piece of the line."""
        at, done = [(x * self.kx, y * KY) for x, y in line], 0
        for a, b, (ax, ay), (bx, by) in zip(line, line[1:], at, at[1:]):
            size = metres(a, b)
            for i in range(int(min(ax, bx) // self.cell), int(max(ax, bx) // self.cell) + 1):
                for j in range(int(min(ay, by) // self.cell), int(max(ay, by) // self.cell) + 1):
                    self.squares[i, j].append((ax, ay, bx, by, done, size, what))
            done += size

    def near(self, point, reach):
        """What is within reach of a point, closest first, as (metres, what, metres along its line, direction)."""
        x, y, best = point[0] * self.kx, point[1] * KY, {}
        for i in range(int((x - reach) // self.cell), int((x + reach) // self.cell) + 1):
            for j in range(int((y - reach) // self.cell), int((y + reach) // self.cell) + 1):
                for ax, ay, bx, by, done, size, what in self.squares.get((i, j), ()):
                    dx, dy = bx - ax, by - ay
                    square = dx * dx + dy * dy
                    k = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / square)) if square else 0
                    d = math.hypot(x - ax - k * dx, y - ay - k * dy)
                    if d <= reach and d < best.get(id(what), (math.inf,))[0]:
                        best[id(what)] = d, what, done + size * k, math.atan2(dy, dx)
        return sorted(best.values(), key=lambda r: r[0])


def meet(a, b, c, d):
    """How far along ab and along cd the two cross, from 0 to 1, or None. Points are [lon, lat]."""
    rx, ry, sx, sy = b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]
    over = rx * sy - ry * sx
    if not over:
        return None
    t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / over
    u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / over
    return (t, u) if 0 <= t <= 1 and 0 <= u <= 1 else None


def load(state, name):
    """What an earlier script saved for a state."""
    source = (ROOT / "data" / state / name).read_text(encoding="utf-8")
    return json.loads(source[source.index(" = ") + 3:source.rindex(";")])


def save(state, name, variable, body):
    """A data file is a script, so that the page also opens without a server."""
    target = ROOT / "data" / state / name
    target.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(body, separators=(",", ":"), ensure_ascii=False)
    target.write_text(f'(window.{variable} ??= {{}}).{state} = {text};\n', encoding="utf-8", newline="\n")
    print(f"{target.relative_to(ROOT)}: {target.stat().st_size / 1e3:.0f} KB", flush=True)
