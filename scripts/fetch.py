"""Everything the build reads from the web, for one state. It is kept in scripts/cache/, so the web is asked only once.

OpenStreetMap comes as one file for the whole state, which Geofabrik makes every day. osm.js picks out what the map needs.
"""
import json
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import cache

from common import CACHE, NTAD, layer

OLD = ("abandoned", "disused", "razed", "dismantled", "preserved")


def folder(state):
    return CACHE / "osm" / state.ID


def download(state):
    """The OpenStreetMap file of the state. Delete it to get a newer one."""
    target = folder(state) / "state.osm.pbf"
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        part = target.with_suffix(".part")
        request = urllib.request.Request(f"https://download.geofabrik.de/north-america/us/{state.GEOFABRIK}-latest.osm.pbf", headers={"User-Agent": "rail-map-build/1.0"})
        with urllib.request.urlopen(request, timeout=120) as reply, part.open("wb") as out:
            while block := reply.read(1 << 20):
                out.write(block)
        part.replace(target)
    return target


def node(*args):
    subprocess.run(["node", str(CACHE.parent / "osm.js"), *map(str, args)], check=True)


@cache
def railroads(state):
    """Old and working railroads, what stands on the old ones, trails and towns: dict(old, live, marks, trails, towns).
    A piece of railroad is dict(id, tags, nodes, line, year)."""
    target = folder(state) / "railroads.json"
    if not target.exists():
        node("railroads", download(state), target)
    return json.loads(target.read_text(encoding="utf-8"))


def around(state, shapes):
    """What is around these lines, as dict(ways: roads, streams and working track that touch them, outlines: bridges with a name, sites: places called trestle)."""
    target, wanted = folder(state) / "around.json", folder(state) / "shapes.json"
    text = json.dumps(shapes, separators=(",", ":"))
    if not target.exists() or not wanted.exists() or wanted.read_text(encoding="utf-8") != text:
        target.unlink(missing_ok=True)
        wanted.write_text(text, encoding="utf-8")
        node("around", download(state), wanted, target)
    return json.loads(target.read_text(encoding="utf-8"))


def counties(state):
    url = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1"
    return layer(url, f"STATE='{state.FIPS}'", "BASENAME", size=100, maxAllowableOffset=0.0005)


def federal_lines(state):
    return layer(NTAD + "NTAD_North_American_Rail_Network_Lines/FeatureServer/0", f"STATEAB='{state.CODE}'", "RROWNER1,SUBDIV,BRANCH,NET,MILES", geometryPrecision=5)


def federal_bridges(state):
    return layer(NTAD + "NTAD_Railroad_Bridges/FeatureServer/0", f"State='{state.CODE}'", "Name,Type,Bridge_Type,Design_Type,RROwner,Subdivision")


def everything(state):
    jobs = dict(railroads=railroads, counties=counties, federal_lines=federal_lines, federal_bridges=federal_bridges)
    if hasattr(state, "inventory"):
        jobs["inventory"] = lambda state: state.inventory()
    with ThreadPoolExecutor(3) as pool:
        for name, found in zip(jobs, pool.map(lambda job: job(state), jobs.values())):
            if name != "railroads":
                print(f"  {name} {len(found)}", flush=True)
