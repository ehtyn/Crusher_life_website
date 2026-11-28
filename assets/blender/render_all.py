"""Regenerate every art deliverable, serially (renders are CPU bound).

    python3 assets/blender/render_all.py               # everything
    python3 assets/blender/render_all.py --only cone-crusher --modes still
    python3 assets/blender/render_all.py --hero-only

Turntable frames are cached in $CL_ART_SCRATCH/<slug>/turn/; delete that
folder to force a re-render after changing a model.
"""
import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# turntable priority order (also the order everything is rendered in)
SLUGS = ["cone-crusher", "screen-deck", "conveyor", "jaw-crusher",
         "liner-set", "idler-roller", "screen-panel"]


def run(*args):
    print("+", " ".join(str(a) for a in args), flush=True)
    subprocess.run([sys.executable, *map(str, args)], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", default=SLUGS)
    ap.add_argument("--modes", nargs="*", default=["glb", "still", "turntable"])
    ap.add_argument("--hero-only", action="store_true")
    ap.add_argument("--no-hero", action="store_true")
    a = ap.parse_args()
    if not a.hero_only:
        for mode in a.modes:
            for slug in a.only:
                run(HERE / "models" / f"{slug}.py", mode)
    if not a.no_hero:
        run(HERE / "hero.py", "all")
    run(HERE / "brand_svg.py")
    run(HERE / "manifest.py")


if __name__ == "__main__":
    main()
