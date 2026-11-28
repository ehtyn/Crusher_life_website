"""Crusher Life: cone crusher liner set (mantle + concave), spare-parts shot.

The exact liners of cone-crusher.py (profiles imported from that module):
a cobalt mantle standing on its machined seat ring, with lifting eye bolts
on top, and the matching concave (bowl liner) lying flat beside it in its
installed orientation: cast outer ribs and lugs, machined seat faces,
conical crushing surface inside.
"""
import sys
import math
import importlib.util
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import rig  # noqa: E402

SLUG = "liner-set"

_spec = importlib.util.spec_from_file_location(
    "cl_cone_crusher", Path(__file__).resolve().parent / "cone-crusher.py")
cc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cc)

MANTLE_POS = (0.78, 0.36)
CONCAVE_POS = (-0.80, -0.34)
CONCAVE_FLIP = False     # True: rest on the small end (crushing face up)


def N(s):
    return f"{SLUG}_{s}"


def pivot(name, theta, parent, loc=(0, 0, 0)):
    import bpy
    e = bpy.data.objects.new(N(name), None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.1
    e.location = loc
    e.rotation_euler = (0, 0, theta)
    return rig.link(e, parent)


def prism(name, poly, thick, material, parent, **kw):
    ob = cc.prism("tmp", poly, thick, material, parent, **kw)
    ob.name = N(name)
    ob.data.name = N(name)
    return ob


def build_mantle(root):
    pv = pivot("mantle_pv", math.radians(15), root, (MANTLE_POS[0], MANTLE_POS[1], 0))
    H = cc.MANTLE_H
    # machined seat ring at the base
    rig.lathe(N("mantle_seat"),
              [(0.62, 0.0), (cc.MANTLE_R0 - 0.008, 0.0), (cc.MANTLE_R0, 0.008),
               (cc.MANTLE_R0, cc.MANTLE_SEAT_H - 0.006),
               (cc.MANTLE_R0 - 0.01, cc.MANTLE_SEAT_H), (0.62, cc.MANTLE_SEAT_H),
               (0.62, 0.0)],
              material="steel_machined", parent=pv, segments=128, bevel=0.003)
    rig.lathe(N("mantle"), cc.mantle_profile(40), material="cobalt_paint",
              parent=pv, segments=128)
    # cast parting band just above the seat
    rig.tube(N("mantle_band"), 0.697, 0.6, 0.018, (0, 0, cc.MANTLE_SEAT_H + 0.02),
             "cobalt_paint", pv, segments=128, bevel=0.004)
    # machined top face + bore boss
    rig.lathe(N("mantle_top"),
              [(0.10, H - 0.004), (cc.MANTLE_TOP_R - 0.012, H - 0.004),
               (cc.MANTLE_TOP_R - 0.012, H + 0.012), (0.20, H + 0.02),
               (0.12, H + 0.02), (0.10, H + 0.012), (0.10, H - 0.004)],
              material="steel_machined", parent=pv, segments=96, bevel=0.002)
    rig.cyl(N("mantle_bore"), 0.10, 0.006, (0, 0, H + 0.001), "steel_dark", pv,
            verts=48, bevel=0.0)
    # three lifting eye bolts on the top
    for k in range(3):
        a = 2 * math.pi * k / 3 + math.radians(30)
        epv = pivot(f"eye_pv{k}", a, pv)
        x = 0.165
        rig.cyl(N(f"eye_collar{k}"), 0.032, 0.025, (x, 0, H + 0.0325),
                "steel_machined", epv, verts=24, bevel=0.004)
        rig.tube(N(f"eye_ring{k}"), 0.055, 0.03, 0.024, (x, 0, H + 0.098), "bolt",
                 epv, segments=32, bevel=0.006, axis="X")
    # lifting lugs cast on the wear surface (2x, on the upper cone)
    for k in range(2):
        a = math.pi * k + math.radians(-60)
        lpv = pivot(f"lug_pv{k}", a, pv)
        z = 0.78
        r = cc.mantle_r(z)
        prism(f"lug{k}", [(r - 0.03, z - 0.06), (r + 0.045, z - 0.03),
                          (r + 0.045, z + 0.03), (r - 0.04, z + 0.07)],
              0.07, "cobalt_paint", lpv, plane="XZ", bevel=0.01)
        rig.cyl(N(f"lug_hole{k}"), 0.018, 0.072, (r + 0.012, 0, z + 0.0),
                "steel_dark", lpv, axis="Y", verts=20, bevel=0.0)


def build_concave(root):
    pv = pivot("concave_pv", math.radians(10), root,
               (CONCAVE_POS[0], CONCAVE_POS[1], 0))
    H = cc.CONCAVE_H
    if CONCAVE_FLIP:
        pv.rotation_euler = (math.pi, 0, pv.rotation_euler.z)
        pv.location.z = H
    ro0, ro1 = cc.CONCAVE_R_OUT0, cc.CONCAVE_R_OUT1
    seat = 0.035
    # cast body (outer face recessed between machined seats)
    prof = []
    n = 18
    for i in range(n + 1):
        z = H * i / n
        prof.append((cc.concave_inner_r(z), z))
    prof += [(ro1 - 0.012, H), (ro1 - 0.012, H - seat), (ro1 - 0.03, H - seat - 0.01),
             (ro0 - 0.03, seat + 0.01), (ro0 - 0.012, seat), (ro0 - 0.012, 0.0)]
    prof.append(prof[0])
    rig.lathe(N("concave"), prof, material="steel_dark", parent=pv, segments=144,
              bevel=0.004)
    # machined seat rings (bottom and top)
    rig.lathe(N("seat_bot"),
              [(ro0 - 0.06, 0.0), (ro0 - 0.006, 0.0), (ro0, 0.006), (ro0, seat),
               (ro0 - 0.06, seat), (ro0 - 0.06, 0.0)],
              material="steel_machined", parent=pv, segments=144, bevel=0.002)
    rig.lathe(N("seat_top"),
              [(ro1 - 0.06, H - seat), (ro1, H - seat), (ro1, H - 0.006),
               (ro1 - 0.006, H), (ro1 - 0.06, H), (ro1 - 0.06, H - seat)],
              material="steel_machined", parent=pv, segments=144, bevel=0.002)
    # machined top face ring (inner lip)
    rin_t = cc.concave_inner_r(H)
    rig.tube(N("top_face"), ro1 - 0.06, rin_t + 0.01, 0.006, (0, 0, H - 0.002),
             "steel_machined", pv, segments=144, bevel=0.0)
    # cobalt identification band under the top seat
    zb = H - seat - 0.035
    rb = ro1 - 0.03 + (ro0 - ro1) * (1 - zb / H) + 0.004
    rig.tube(N("band"), rb + 0.006, rb - 0.03, 0.03, (0, 0, zb), "cobalt_paint", pv,
             segments=144, bevel=0.003)
    # cast vertical ribs around the outside
    nrib = 16
    for k in range(nrib):
        a = 2 * math.pi * (k + 0.5) / nrib
        rpv = pivot(f"rib_pv{k:02d}", a, pv)
        z0, z1 = seat + 0.02, zb - 0.03
        r0 = ro0 - 0.03 + (ro1 - ro0) * (z0 / H)
        r1 = ro0 - 0.03 + (ro1 - ro0) * (z1 / H)
        prism(f"rib{k:02d}", [(r0 - 0.01, z0), (r0 + 0.05, z0 + 0.03),
                              (r1 + 0.05, z1 - 0.02), (r1 - 0.01, z1)],
              0.04, "steel_dark", rpv, plane="XZ", bevel=0.008)
    # four cast lifting lugs on the top face
    for k in range(4):
        a = 2 * math.pi * k / 4
        lpv = pivot(f"clug_pv{k}", a, pv)
        x = (rin_t + ro1) / 2 + 0.03
        prism(f"clug{k}", [(x - 0.09, H), (x + 0.09, H), (x + 0.06, H + 0.07),
                           (x - 0.06, H + 0.07)], 0.06, "steel_dark", lpv,
              plane="XZ", bevel=0.008)
        rig.tube(N(f"clug_eye{k}"), 0.06, 0.028, 0.06, (x, 0, H + 0.075), "steel_dark",
                 lpv, segments=32, bevel=0.006, axis="Y")


def build():
    root = rig.new_root(SLUG)
    build_mantle(root)
    build_concave(root)
    root["cam_el"] = 22.0
    root["cam_fill"] = 0.98
    root["cam_target_z"] = 0.40
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
