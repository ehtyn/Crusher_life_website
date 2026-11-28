"""Crusher Life: conveyor idler roller (spare part product shot).

The roller builder `build_roller` is shared with conveyor.py (imported there
via importlib because of the hyphenated filename), so the rollers on the
conveyor are the exact part sold as a spare.

Real scale: 152 mm shell x 465 mm face (CEMA / DIN 1200 mm belt troughing
roll), 25 mm shaft with milled flats protruding 46 mm each end.
"""
import sys
import math
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402
import rig  # noqa: E402

SLUG = "idler-roller"

ROLL_R = 0.076        # shell radius (152 mm dia)
ROLL_L = 0.465        # shell length
SHAFT_R = 0.0125      # 25 mm shaft
SHAFT_EXT = 0.046     # shaft protrusion beyond shell end
BEAD_H = 0.0016       # external weld bead height


def empty(name, parent, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.05
    rig.link(e, parent)
    e.location = loc
    e.rotation_euler = rot
    return e


def prism(name, poly, t0, t1, axis="X", material="carbon_paint", parent=None,
          bevel=0.002, loc=(0, 0, 0), rot=(0, 0, 0), segments=2):
    """Extrude a 2D polygon (convex or not) between t0 and t1 along axis.
    axis X: poly is (y, z); axis Y: poly is (x, z); axis Z: poly is (x, y)."""
    def P(a, b, t):
        if axis == "X":
            return (t, a, b)
        if axis == "Y":
            return (a, t, b)
        return (a, b, t)
    bm = bmesh.new()
    v0 = [bm.verts.new(P(a, b, t0)) for a, b in poly]
    v1 = [bm.verts.new(P(a, b, t1)) for a, b in poly]
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v0[i], v0[j], v1[j], v1[i]))
    bm.faces.new(v0)
    bm.faces.new(list(reversed(v1)))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(name, bm, material, parent, loc, rot)
    return rig.finish(ob, bevel, segments)


def flatted_section(r, flat, n_arc=12):
    """Circle of radius r clipped to |y| <= flat: shaft end with 2 flats."""
    a1 = math.acos(flat / r)
    pts = []
    for (s, e) in ((a1, math.pi - a1), (math.pi + a1, 2 * math.pi - a1)):
        for i in range(n_arc + 1):
            a = s + (e - s) * i / n_arc
            pts.append((r * math.cos(a), r * math.sin(a)))
    return pts


def build_roller(prefix, parent, length=ROLL_L, radius=ROLL_R, shaft_r=SHAFT_R,
                 ext=SHAFT_EXT, loc=(0, 0, 0), rot=(0, 0, 0),
                 shell_mat="steel_brushed", cap_mat="cobalt_paint", segs=64,
                 flat_spin=0.0, label=True):
    """One idler roller built along its local X axis, centred on its pivot.
    Returns the pivot Empty (parented to `parent`)."""
    piv = empty(prefix, parent, loc, rot)
    L2 = length / 2
    R = radius
    t = 0.0045          # tube wall
    c = 0.0022          # end chamfer
    rec = 0.010         # end disc recess
    dt = 0.005          # end disc thickness
    rin = 0.040         # disc bore (bearing housing seat)
    rs = shaft_r

    shell = [(R - t, -L2), (R - c, -L2), (R, -L2 + c), (R, L2 - c),
             (R - c, L2), (R - t, L2), (R - t, -L2)]
    rig.lathe(f"{prefix}_shell", shell, material=shell_mat, parent=piv,
              segments=segs, axis="X", smooth_angle=40)

    D = L2 - rec        # disc outer face (local, positive end)
    disc = [(rin, D - dt), (R - t + 0.0004, D - dt), (R - t + 0.0004, D),
            (rin, D), (rin, D - dt)]
    wb = 0.0035
    bead = [(R - t + 0.0008, D - 0.001), (R - t + 0.0008, D + wb)]
    for i in range(9):
        a = math.pi / 2 * i / 8
        bead.append((R - t - wb * math.sin(a), D + wb * math.cos(a)))
    bead += [(R - t - wb, D - 0.001), bead[0]]
    cap = [(rs + 0.0008, D - 0.030), (rin - 0.0005, D - 0.030), (rin - 0.0005, D),
           (0.047, D), (0.047, D + 0.0045), (0.0455, D + 0.006), (0.039, D + 0.006),
           (0.039, D + 0.0095), (0.0375, D + 0.011), (0.0335, D + 0.011),
           (0.032, D + 0.0095), (0.032, D + 0.007), (0.028, D + 0.007),
           (0.028, D + 0.012), (0.0265, D + 0.0135), (0.0215, D + 0.0135),
           (0.020, D + 0.012), (0.020, D + 0.009), (rs + 0.0008, D + 0.009),
           (rs + 0.0008, D - 0.030)]
    seal = [(rs + 0.0002, D + 0.0085), (0.0196, D + 0.0085), (0.0196, D + 0.0105),
            (0.0185, D + 0.0115), (rs + 0.0002, D + 0.0115), (rs + 0.0002, D + 0.0085)]
    for sgn, tag in ((1, "R"), (-1, "L")):
        def m(pr):
            return [(r, sgn * z) for r, z in pr]
        rig.lathe(f"{prefix}_disc{tag}", m(disc), material="steel_dark",
                  parent=piv, segments=segs, axis="X")
        rig.lathe(f"{prefix}_weld{tag}", m(bead), material="steel_dark",
                  parent=piv, segments=segs, axis="X", smooth_angle=80)
        rig.lathe(f"{prefix}_cap{tag}", m(cap), material=cap_mat,
                  parent=piv, segments=segs, axis="X", smooth_angle=40)
        rig.lathe(f"{prefix}_seal{tag}", m(seal), material="rubber",
                  parent=piv, segments=40, axis="X", smooth_angle=40)
        # external circumferential weld bead (shell / end-disc seam)
        zb = L2 - 0.012
        hb = []
        for i in range(11):
            a = math.pi * i / 10
            hb.append((R - 0.0006 + BEAD_H * math.sin(a), zb - 0.0024 * math.cos(a)))
        hb.append(hb[0])
        rig.lathe(f"{prefix}_xweld{tag}", m(hb), material="steel_dark",
                  parent=piv, segments=segs, axis="X", smooth_angle=80)
    if label:
        # ice-grey identification band
        z0, z1 = L2 - 0.066, L2 - 0.046
        band = [(R - 0.001, z0), (R + 0.0004, z0), (R + 0.0004, z1), (R - 0.001, z1),
                (R - 0.001, z0)]
        rig.lathe(f"{prefix}_band", band, material="ice_paint", parent=piv,
                  segments=segs, axis="X", smooth_angle=40)

    # shaft: round body with circlip grooves, milled flats on the ends
    zA = L2 + 0.016
    g0, g1 = L2 + 0.0105, L2 + 0.0122
    gr = rs - 0.0011
    ch = 0.0006
    sh = [(0, -zA), (rs - ch, -zA), (rs, -zA + ch), (rs, -g1), (gr, -g1),
          (gr, -g0), (rs, -g0), (rs, g0), (gr, g0), (gr, g1), (rs, g1),
          (rs, zA - ch), (rs - ch, zA), (0, zA)]
    rig.lathe(f"{prefix}_shaft", sh, material="steel_machined", parent=piv,
              segments=40, axis="X", smooth_angle=40)
    sec = flatted_section(rs, rs * 0.80)
    ca, sa = math.cos(flat_spin), math.sin(flat_spin)
    sec = [(y * ca - z * sa, y * sa + z * ca) for y, z in sec]
    prism(f"{prefix}_flatR", sec, zA - 0.0005, L2 + ext, axis="X",
          material="steel_machined", parent=piv, bevel=0.0012)
    prism(f"{prefix}_flatL", sec, -(L2 + ext), -(zA - 0.0005), axis="X",
          material="steel_machined", parent=piv, bevel=0.0012)
    return piv


def build():
    root = rig.new_root(SLUG)
    R = ROLL_R
    L2 = ROLL_L / 2
    # lying roller: resting on its shell on the floor, yawed so the +X end cap
    # turns towards the three-quarter camera
    zc = R + BEAD_H + 0.0003     # resting on the weld beads
    build_roller(f"{SLUG}_front", root, loc=(0.02, -0.15, zc),
                 rot=(math.radians(8), 0, math.radians(-24)))
    # second roller lying behind, turned the other way
    build_roller(f"{SLUG}_back", root, loc=(-0.10, 0.26, zc),
                 rot=(math.radians(40), 0, math.radians(38)))
    root["cam_el"] = 28.0
    root["cam_fill"] = 1.08
    root["cam_target_z"] = 0.5
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
