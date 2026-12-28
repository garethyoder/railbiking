"""Build the data of one state.

    python -I scripts/build.py pa             everything
    python -I scripts/build.py pa lines       only this step: fetch, lines, places, heights, photos or points

Needs only Python and Node. The first run takes a few hours, most of them for heights and aerial photos. Later runs use the
saved replies.
"""
import importlib
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
STEPS = ["fetch", "lines", "places", "heights", "photos", "points"]


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    code, steps = sys.argv[1], sys.argv[2:] or STEPS
    state = importlib.import_module(f"states.{code}")
    state.ID = code
    for step in steps:
        start = time.time()
        print(step, flush=True)
        importlib.import_module(step).everything(state)
        print(f"  {time.time() - start:.0f} s", flush=True)


if __name__ == "__main__":
    main()
