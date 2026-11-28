"""Homepage hero: group shot + the "lights-on" intro.

Cone crusher (hero subject, right two-thirds) with the screen deck and the
conveyor behind/beside it. Camera locked off; only light energy animates.

Because light is linear, the sequence is composed from three separately
rendered light-group passes (key spot, rim + reflection cards, faint ambient)
per framing: frame(t) = k(t)*tint(t)*KEY + r(t)*RIM + a(t)*AMB, then the
house AgX view transform and the page-background vignette are applied.
The last frame is exactly the fully lit still.

Usage:
    python3 assets/blender/hero.py preview [--variant desktop|mobile]
    python3 assets/blender/hero.py passes  [--variant ...] [--samples 160]
    python3 assets/blender/hero.py compose [--variant ...]
    python3 assets/blender/hero.py all
"""
from __future__ import annotations

import argparse
import importlib.util
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rig  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

MODELS = Path(__file__).resolve().parent / "models"
FPS = 30
N_FRAMES = 68            # 2.27 s
VARIANTS = {
    # name: (resolution, file suffix)
    "desktop": ((1920, 1080), ""),
    "mobile": ((1080, 1350), "-mobile"),
}


def load_build(slug):
    spec = importlib.util.spec_from_file_location(slug.replace("-", "_"), MODELS / f"{slug}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.build


# --------------------------------------------------------------------------
# Scene
# --------------------------------------------------------------------------
LAYOUT = {
    # slug: (location, z rotation deg)
    "cone-crusher": ((0.0, 0.0, 0.0), 0.0),
    "screen-deck": ((1.2, 7.6, 0.0), -8.0),
    "conveyor": ((-2.6, 5.2, 0.0), 24.0),
}


CAM = {
    # aim offset from the crusher centre (world metres), distance in crusher radii
    # desktop: crusher in the right two-thirds, darkness on the left for text
    "desktop": dict(az=28.0, el=14.0, lens=50.0, dist=1.3, aim=(-2.0, 0.6, -0.3)),
    # mobile 4:5: subject centred lower, dark space at the top for text
    "mobile": dict(az=28.0, el=12.0, lens=45.0, dist=1.8, aim=(-0.7, 0.4, 1.6)),
}


def build_scene(variant):
    rig.reset_scene()
    roots = {}
    for slug, (loc, rz) in LAYOUT.items():
        root = load_build(slug)()
        root.location = loc
        root.rotation_euler.z = math.radians(rz)
        roots[slug] = root
    bpy.context.view_layer.update()
    cc = roots["cone-crusher"]
    target, radius, h, rxy = rig.subject_frame(cc)
    rig.floor()
    # light rig sized to the cone crusher; the machines behind only catch
    # the edge of the pool and fall off into black
    rig.setup_lighting(target, radius * 0.85, key_az=38.0, cam_az=CAM[variant]["az"])
    (res, _) = VARIANTS[variant]
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = res
    c = CAM[variant]
    aim = target + Vector(c["aim"])
    cam = rig.place_camera(aim, radius * c["dist"], azimuth=c["az"], elevation=c["el"],
                           lens=c["lens"], aspect=res[0] / res[1], fill=1.0,
                           name="cam_" + variant)
    s.camera = cam
    return roots


# --------------------------------------------------------------------------
# Light animation (factors per group, per frame)
# --------------------------------------------------------------------------
def _smooth(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def light_curve(i):
    """Returns (key, key_tint_rgb, rim, amb) for frame i of N_FRAMES.

    0-11   dark, faint ambient silhouette only
    12-21  the high-bay strikes: two flickers
    22     clunk: on at ~55%
    22-52  warm-up to full (slightly cool/dim -> neutral)
    30-46  rim follows a beat later
    52-67  hold at full (last frame == lit still)
    """
    flicker = {12: 0.45, 13: 0.08, 14: 0.0, 15: 0.0, 16: 0.0, 17: 0.7, 18: 0.25,
               19: 0.0, 20: 0.0, 21: 0.0}
    if i < 12:
        k = 0.0
    elif i < 22:
        k = flicker[i]
    elif i < 52:
        k = 0.55 + 0.45 * (1 - (1 - (i - 22) / 30) ** 2.2)
    else:
        k = 1.0
    # warm-up tint: starts cool and a little green-blue, ends neutral
    w = _smooth((i - 22) / 30) if i >= 22 else 0.0
    tint = (0.80 + 0.20 * w, 0.90 + 0.10 * w, 1.0)
    if i >= N_FRAMES - 1:
        k, tint = 1.0, (1.0, 1.0, 1.0)
    rim = _smooth((i - 30) / 16)
    if i in (33, 34):
        rim *= 0.35          # small stutter as it catches
    amb = 0.10 + 0.90 * _smooth((i - 22) / 26)
    if i < 12:
        amb = 0.10
    return k, tint, rim, amb


# --------------------------------------------------------------------------
# Jobs
# --------------------------------------------------------------------------
def scratch(variant):
    d = rig.SCRATCH / "hero" / variant
    d.mkdir(parents=True, exist_ok=True)
    return d


def job_preview(variant, samples=16, scale=0.4):
    build_scene(variant)
    (w, h), _ = VARIANTS[variant]
    out = scratch(variant) / "preview_raw.png"
    rig.render_png(out, (int(w * scale), int(h * scale)), samples, threads=2, lock=False)
    from PIL import Image
    Image.fromarray(rig.post(rig.load_rgb(out))).save(out.with_name("preview.png"))
    print("[hero] preview", out.with_name("preview.png"))


def job_passes(variant, samples=160):
    build_scene(variant)
    s = bpy.context.scene
    res, _ = VARIANTS[variant]
    rig.configure(res, samples)
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_mode = "RGB"
    s.render.image_settings.color_depth = "32"
    for g in rig.LIGHT_GROUPS:
        for other in rig.LIGHT_GROUPS:
            rig.set_group_energy(other, 1.0 if other == g else 0.0)
        out = scratch(variant) / f"pass_{g}.exr"
        s.render.filepath = str(out)
        with rig.render_lock(True):
            bpy.ops.render.render(write_still=True)
        print("[hero] pass", out)


def _load_exr(path):
    im = bpy.data.images.load(str(path))
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[..., :3]


def job_compose(variant):
    rig.reset_scene()           # house colour management
    s = bpy.context.scene
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    s.render.image_settings.color_depth = "8"
    d = scratch(variant)
    P = {g: _load_exr(d / f"pass_{g}.exr") for g in rig.LIGHT_GROUPS}
    h, w, _ = P["key"].shape
    img = bpy.data.images.new("hero_comp", w, h, float_buffer=True)
    buf = np.ones((h, w, 4), np.float32)
    mask = rig.vignette_mask(w, h, inner=0.66, outer=1.02)
    fdir = d / "frames"
    fdir.mkdir(exist_ok=True)
    from PIL import Image
    tmp = d / "_tmp.png"
    for i in range(N_FRAMES):
        k, tint, r, a = light_curve(i)
        buf[..., :3] = k * P["key"] * np.array(tint, np.float32) + r * P["rim"] + a * P["amb"]
        img.pixels.foreach_set(buf.ravel())
        img.save_render(str(tmp), scene=s)
        arr = rig.post(np.asarray(Image.open(tmp).convert("RGB"))[::1], mask)
        Image.fromarray(arr).save(fdir / f"{i:04d}.png")
    tmp.unlink()
    _, suf = VARIANTS[variant]
    rig.MEDIA_HERO.mkdir(parents=True, exist_ok=True)
    first = rig.load_rgb(fdir / "0000.png")
    last = rig.load_rgb(fdir / f"{N_FRAMES - 1:04d}.png")
    rig.save_webp(first, rig.MEDIA_HERO / f"hero-off{suf}.webp", 200 * 1024)
    rig.save_webp(last, rig.MEDIA_HERO / f"hero-on{suf}.webp", 345 * 1024)
    rig.encode_videos(fdir / "%04d.png", rig.MEDIA_HERO / f"hero-lights-on{suf}",
                      2450 * 1024, fps=FPS, crf_webm=32, crf_mp4=21)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["preview", "passes", "compose", "all"])
    ap.add_argument("--variant", default="desktop", choices=list(VARIANTS) + ["both"])
    ap.add_argument("--samples", type=int, default=0)
    a = ap.parse_args(argv)
    variants = list(VARIANTS) if a.variant == "both" or a.mode == "all" else [a.variant]
    for v in variants:
        if a.mode == "preview":
            job_preview(v, a.samples or 16)
        if a.mode in ("passes", "all"):
            job_passes(v, a.samples or 160)
        if a.mode in ("compose", "all"):
            job_compose(v)


if __name__ == "__main__":
    main()
