"""Crusher Life: single-toggle primary jaw crusher (C-series style).

Real scale: ~3.1 m long (Y), ~2.45 m over the flywheels (X), ~2.5 m tall.
Front (feed side, fixed jaw) faces -Y. Eccentric shaft along X at the
top-back; swing jaw (pitman) hangs from it; toggle plate, tension rods with
springs and hydraulic setting cylinders at the back (+Y).
"""
import sys
import math
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import rig  # noqa: E402
import bmesh  # noqa: E402

SLUG = "jaw-crusher"

# key dimensions (metres)
XI, XO = 0.55, 0.65            # side plate inner / outer face
SHAFT = (0.35, 1.75)           # eccentric shaft (y, z)
FW_R = 0.82                    # flywheel radius
FW_X = 1.075                   # flywheel centre plane |x|
FIX_TOP, FIX_BOT = (-0.99, 2.07), (-0.82, 0.62)   # fixed jaw crest line
SW_TOP, SW_BOT = (-0.15, 2.0), (-0.62, 0.62)     # swing jaw crest line
DIE_T, DIE_H = 0.08, 0.045     # die backing thickness, tooth height


def N(s):
    return f"{SLUG}_{s}"


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def prism_yz(name, pts, x0, x1, material, parent, bevel=0.008):
    """Extrude a polygon given in the YZ plane along X from x0 to x1."""
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in pts]
    b = [bm.verts.new((x1, y, z)) for y, z in pts]
    n = len(pts)
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent)
    return rig.finish(ob, bevel)


def both(fn):
    for s in (-1, 1):
        fn(s)


def toothed_die(name, width, p_bot, p_top, facing, parent, material="cobalt_paint",
                n_teeth=9):
    """Corrugated jaw die. Ridges run along the jaw (p_bot -> p_top, in the
    YZ plane); crests lie on that line; teeth point towards `facing` (+1/-1 Y)."""
    dy, dz = p_top[0] - p_bot[0], p_top[1] - p_bot[1]
    L = math.hypot(dy, dz)
    uy, uz = dy / L, dz / L
    ny, nz = uz, -uy
    if ny * facing < 0:
        ny, nz = -ny, -nz
    T = DIE_T + DIE_H
    w = width / 2
    p = width / n_teeth
    prof = [(-w, 0.0), (w, 0.0), (w, DIE_T)]
    for k in range(n_teeth - 1, -1, -1):
        x0 = -w + k * p
        x1 = x0 + p
        prof += [(x1 - 0.08 * p, DIE_T), (x1 - 0.36 * p, T), (x0 + 0.36 * p, T),
                 (x0 + 0.08 * p, DIE_T)]
    prof.append((-w, DIE_T))
    # drop exact duplicates at the ends
    clean = []
    for q in prof:
        if not clean or (abs(q[0] - clean[-1][0]) > 1e-6 or abs(q[1] - clean[-1][1]) > 1e-6):
            clean.append(q)
    prof = clean

    bm = bmesh.new()

    def P(x, d, s):
        o = d - T
        return (x, p_bot[0] + uy * s + ny * o, p_bot[1] + uz * s + nz * o)

    a = [bm.verts.new(P(x, d, 0.0)) for x, d in prof]
    b = [bm.verts.new(P(x, d, L)) for x, d in prof]
    n = len(prof)
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent)
    return rig.finish(ob, 0.006, 2, 30)


def helix(name, R, wire, y0, length, turns, cx, cz, parent, material="steel_dark"):
    """Coil spring along +Y."""
    bm = bmesh.new()
    steps = int(turns * 28)
    ring = 10
    rings = []
    for i in range(steps + 1):
        t = i / steps
        a = 2 * math.pi * turns * t
        c = (cx + R * math.cos(a), y0 + length * t, cz + R * math.sin(a))
        rd = (math.cos(a), 0.0, math.sin(a))
        rr = []
        for k in range(ring):
            b = 2 * math.pi * k / ring
            rr.append(bm.verts.new((c[0] + wire * (math.cos(b) * rd[0]),
                                    c[1] + wire * math.sin(b),
                                    c[2] + wire * (math.cos(b) * rd[2]))))
        rings.append(rr)
    for i in range(steps):
        for k in range(ring):
            k2 = (k + 1) % ring
            bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent, smooth_angle=80)
    return rig.finish(ob, 0)


def bolt_ring_x(prefix, x, cy, cz, radius, count, size, sign, parent, phase=0.0):
    for i in range(count):
        a = phase + 2 * math.pi * i / count
        rig.hex_bolt(N(f"{prefix}{i:02d}"), size,
                     (x, cy + radius * math.cos(a), cz + radius * math.sin(a)),
                     (sign, 0, 0), parent=parent)


def spoked_wheel(tag, sx, parent, sheave):
    """Flywheel / sheave on the side sx (+1/-1)."""
    cy, cz = SHAFT
    x = sx * FW_X
    w = 0.24
    r_in = FW_R - 0.12
    if sheave:
        # grooved V-belt rim
        prof = [(r_in, -w / 2), (FW_R, -w / 2)]
        ng, gd = 6, 0.035
        gw = (w - 0.03) / ng
        z = -w / 2 + 0.015
        prof.append((FW_R, z))
        for g in range(ng):
            prof += [(FW_R - gd, z + gw * 0.45), (FW_R - gd, z + gw * 0.55), (FW_R, z + gw)]
            z += gw
        prof += [(FW_R, w / 2), (r_in, w / 2), (r_in, -w / 2)]
        rig.lathe(N(f"{tag}_rim"), prof, (x, cy, cz), "steel_machined", parent,
                  segments=128, bevel=0.003, axis="X", smooth_angle=50)
    else:
        prof = [(r_in, -w / 2), (FW_R - 0.01, -w / 2), (FW_R, -w / 2 + 0.01),
                (FW_R, w / 2 - 0.01), (FW_R - 0.01, w / 2), (r_in, w / 2), (r_in, -w / 2)]
        rig.lathe(N(f"{tag}_rim"), prof, (x, cy, cz), "steel_brushed", parent,
                  segments=128, bevel=0.003, axis="X")
    # inner rim lip (graphite) and thin cobalt band on the outboard face
    rig.tube(N(f"{tag}_lip"), r_in + 0.005, r_in - 0.05, w * 0.55, (x, cy, cz),
             "graphite_paint", parent, segments=96, axis="X")
    rig.tube(N(f"{tag}_band"), FW_R - 0.025, FW_R - 0.075, 0.012,
             (x + sx * (w / 2 + 0.004), cy, cz), "cobalt_paint", parent,
             segments=128, axis="X")
    # hub
    hub_w = 0.26
    rig.tube(N(f"{tag}_hub"), 0.2, 0.1, hub_w, (x + sx * 0.005, cy, cz),
             "graphite_paint", parent, segments=64, axis="X", bevel=0.01)
    rig.tube(N(f"{tag}_hubface"), 0.17, 0.11, 0.02,
             (x + sx * (0.005 + hub_w / 2 + 0.01), cy, cz), "steel_machined",
             parent, segments=64, axis="X")
    bolt_ring_x(f"{tag}_hb", x + sx * (0.005 + hub_w / 2 + 0.02), cy, cz, 0.14, 8,
                0.03, sx, parent, phase=math.pi / 8)
    # spokes: tapered, elliptical-ish via box + rounded bevel
    ns = 6
    r0, r1 = 0.17, r_in - 0.03
    for i in range(ns):
        a = 2 * math.pi * i / ns + (math.pi / ns if sheave else 0)
        rm = (r0 + r1) / 2
        loc = (x, cy - rm * math.sin(a), cz + rm * math.cos(a))
        rig.box(N(f"{tag}_spoke{i}"), (0.1, 0.12, r1 - r0 + 0.06), loc,
                "carbon_paint", parent, rot=(a, 0, 0), bevel=0.025, segments=3)
        # spoke flange fillet at rim
        loc2 = (x, cy - (r1 - 0.01) * math.sin(a), cz + (r1 - 0.01) * math.cos(a))
        rig.box(N(f"{tag}_spokefoot{i}"), (0.14, 0.22, 0.05), loc2,
                "carbon_paint", parent, rot=(a, 0, 0), bevel=0.012, segments=2)
    # web disc between hub and spokes for a cast look
    rig.tube(N(f"{tag}_web"), 0.3, 0.19, 0.06, (x, cy, cz), "carbon_paint", parent,
             segments=64, axis="X", bevel=0.012)
    # keeper plate / shaft end cap
    rig.cyl(N(f"{tag}_cap"), 0.095, 0.03, (x + sx * (0.005 + hub_w / 2 + 0.025), cy, cz),
            "steel_machined", parent, axis="X", verts=48, bevel=0.006)
    bolt_ring_x(f"{tag}_cb", x + sx * (0.005 + hub_w / 2 + 0.04), cy, cz, 0.06, 4,
                0.022, sx, parent, phase=math.pi / 4)


# --------------------------------------------------------------------------
# build
# --------------------------------------------------------------------------
def build():
    root = rig.new_root(SLUG)
    root["cam_el"] = 30.0
    root["cam_az"] = 35.0
    root["cam_fill"] = 0.84
    root["cam_target_z"] = 0.48
    cy, cz = SHAFT

    # ---------------- side plates ----------------
    plate = [(-1.35, 0.62), (-1.12, 0.25), (1.45, 0.25), (1.45, 0.65), (1.68, 0.65), (1.68, 1.12),
             (1.25, 1.2), (0.85, 1.45), (-0.1, 1.45), (-0.24, 2.0), (-1.35, 2.0)]

    def side(s):
        x0, x1 = sorted((s * XI, s * XO))
        prism_yz(f"plate_{'R' if s > 0 else 'L'}", plate, x0, x1, "carbon_paint", root,
                 bevel=0.01)
        ox = s * XO
        xr0, xr1 = sorted((ox, ox + s * 0.07))
        tag = "R" if s > 0 else "L"
        # top edge flange (thick capping strip on the chamber top)
        prism_yz(f"topflange_{tag}", [(-1.37, 1.95), (-0.26, 1.95), (-0.235, 2.03),
                                      (-1.37, 2.03)],
                 *sorted((s * (XI - 0.02), s * (XO + 0.05))), "graphite_paint", root, 0.008)
        # front vertical flange (front wall bolts to it)
        rig.box(N(f"frontflange_{tag}"), (0.16, 0.07, 1.4), (s * 0.63, -1.385, 1.31),
                "graphite_paint", root, bevel=0.008)
        for k in range(6):
            z = 0.72 + k * 0.24
            rig.hex_bolt(N(f"ffb_{tag}{k}"), 0.035, (s * 0.665, -1.42, z), (0, -1, 0),
                         parent=root)
        # stiffening ribs on the outer face
        rig.box(N(f"ribH_{tag}"), (0.07, 2.6, 0.08), ((xr0 + xr1) / 2, 0.08, 0.82),
                "carbon_paint", root, bevel=0.01)
        rig.box(N(f"ribHlow_{tag}"), (0.06, 2.48, 0.06), ((xr0 + xr1) / 2, 0.19, 0.3),
                "carbon_paint", root, bevel=0.01)
        for yv, top in ((-1.05, 1.95), (-0.55, 1.95), (1.05, 1.28)):
            rig.box(N(f"ribV_{tag}{yv:+.2f}"), (0.07, 0.08, top - 0.27),
                    ((xr0 + xr1) / 2, yv, (top + 0.27) / 2), "carbon_paint", root,
                    bevel=0.01)
        # bolts: front wall row, back block row, through-bolts in the rib grid
        for k in range(6):
            z = 0.62 + k * 0.25
            rig.hex_bolt(N(f"fwb_{tag}{k}"), 0.04, (ox, -1.23, z), (s, 0, 0), parent=root)
        for k in range(4):
            z = 0.45 + k * 0.2
            rig.hex_bolt(N(f"bbb_{tag}{k}"), 0.04, (ox, 1.12, z), (s, 0, 0), parent=root)
        for k in range(3):
            rig.hex_bolt(N(f"rbb_{tag}{k}"), 0.035, (ox, 1.62, 0.78 + k * 0.13), (s, 0, 0),
                         parent=root)
        for yv in (-0.8, -0.3, 0.2, 0.7):
            rig.hex_bolt(N(f"mid_{tag}{yv:+.1f}"), 0.03, (ox, yv, 0.55), (s, 0, 0),
                         parent=root)
        # lifting lugs on the top flange
        for j, yl in enumerate((-1.2, -0.55)):
            rig.box(N(f"lugbase_{tag}{j}"), (0.06, 0.2, 0.06), (s * 0.6, yl, 2.06),
                    "graphite_paint", root, bevel=0.008)
            rig.tube(N(f"lug_{tag}{j}"), 0.075, 0.035, 0.05, (s * 0.6, yl, 2.11),
                     "graphite_paint", root, axis="X", segments=40, bevel=0.006)
        # feet / mounting brackets
        for j, yf in enumerate((-0.92, 1.2)):
            fx = s * 0.7
            rig.box(N(f"foot_{tag}{j}"), (0.32, 0.5, 0.2), (fx, yf, 0.15),
                    "graphite_paint", root, bevel=0.01)
            rig.box(N(f"footpad_{tag}{j}"), (0.46, 0.66, 0.05), (fx + s * 0.03, yf, 0.025),
                    "steel_dark", root, bevel=0.006)
            for gy in (-0.2, 0.2):
                prism_yz(f"gusset_{tag}{j}{gy:+.1f}",
                         [(yf + gy - 0.025, 0.25), (yf + gy + 0.025, 0.25),
                          (yf + gy + 0.025, 0.6), (yf + gy - 0.025, 0.6)],
                         *sorted((s * XO, s * 0.73)), "carbon_paint", root, 0.006)
            for bx in (-0.16, 0.16):
                for by in (-0.26, 0.26):
                    rig.hex_bolt(N(f"anchor_{tag}{j}{bx:+.2f}{by:+.2f}"), 0.04,
                                 (fx + s * 0.03 + bx, yf + by, 0.05), (0, 0, 1), parent=root)
        # bearing housing: pedestal + split housing + end cover + bolts
        rig.box(N(f"pedestal_{tag}"), (0.36, 0.7, 0.14), (s * 0.71, cy, 1.52),
                "graphite_paint", root, bevel=0.012)
        rig.cyl(N(f"housing_{tag}"), 0.27, 0.3, (s * 0.74, cy, cz), "graphite_paint",
                root, axis="X", verts=64, bevel=0.015)
        rig.box(N(f"capflange_{tag}"), (0.3, 0.72, 0.05), (s * 0.74, cy, cz),
                "graphite_paint", root, bevel=0.01)
        for by in (-0.31, -0.24, 0.24, 0.31):
            rig.hex_bolt(N(f"capbolt_{tag}{by:+.2f}"), 0.045, (s * 0.74, cy + by, cz + 0.025),
                         (0, 0, 1), parent=root)
        for by in (-0.3, 0.3):
            rig.hex_bolt(N(f"pedbolt_{tag}{by:+.2f}"), 0.04, (s * 0.83, cy + by, 1.59),
                         (0, 0, 1), parent=root)
        rig.tube(N(f"cover_{tag}"), 0.2, 0.12, 0.03, (s * 0.905, cy, cz), "steel_machined",
                 root, axis="X", segments=64)
        bolt_ring_x(f"covb_{tag}", s * 0.92, cy, cz, 0.165, 8, 0.03, s, root,
                    phase=math.pi / 8)
        # labyrinth seal ring
        rig.tube(N(f"seal_{tag}"), 0.125, 0.11, 0.04, (s * 0.935, cy, cz), "steel_dark",
                 root, axis="X", segments=48)

    both(side)

    # ---------------- front wall ----------------
    db = DIE_T + DIE_H
    fw = [(-1.35, 0.62), (-1.13, 0.4), (FIX_BOT[0] - db + 0.005, 0.4), (FIX_BOT[0] - db + 0.005, FIX_BOT[1]),
          (FIX_TOP[0] - db + 0.01, 2.0), (-1.35, 2.0)]
    prism_yz("frontwall", fw, -XI, XI, "carbon_paint", root, 0.01)
    # horizontal rib band + raised base band
    rig.box(N("fwband"), (1.12, 0.1, 0.16), (0, -1.4, 1.08), "graphite_paint", root,
            bevel=0.014)
    rig.box(N("fwbandseam"), (1.13, 0.012, 0.02), (0, -1.452, 1.08), "steel_dark", root,
            bevel=0.002)
    for k in range(5):
        rig.hex_bolt(N(f"fwbandb{k}"), 0.032, (-0.44 + k * 0.22, -1.45, 1.13), (0, -1, 0),
                     parent=root)
        rig.hex_bolt(N(f"fwbandc{k}"), 0.032, (-0.44 + k * 0.22, -1.45, 1.03), (0, -1, 0),
                     parent=root)
    # vertical stiffening gussets (tapered, deepest at the top flange)
    for k, xr in enumerate((-0.3, 0.3)):
        prism_yz(f"fwgusset{k}", [(-1.35, 0.66), (-1.35, 1.95), (-1.46, 1.95), (-1.43, 1.0),
                                  (-1.39, 0.66)],
                 xr - 0.035, xr + 0.035, "carbon_paint", root, 0.01)
    # raised flange around the feed opening (front lip + side lips)
    rig.box(N("fwtop"), (1.36, 0.26, 0.07), (0, -1.26, 2.035), "graphite_paint", root,
            bevel=0.012)
    rig.box(N("fwtoplip"), (1.36, 0.04, 0.05), (0, -1.15, 2.095), "steel_brushed", root,
            bevel=0.008)
    for k in range(7):
        rig.hex_bolt(N(f"fwtopb{k}"), 0.035, (-0.6 + k * 0.2, -1.3, 2.07), (0, 0, 1),
                     parent=root)
    # ice-grey serial plate
    rig.box(N("nameplate"), (0.36, 0.012, 0.16), (0.0, -1.437, 1.46), "ice_paint", root,
            bevel=0.003)
    rig.box(N("nameplate_bk"), (0.4, 0.01, 0.2), (0.0, -1.43, 1.46), "steel_dark", root,
            bevel=0.003)

    # fixed jaw die + wedge clamp at top
    toothed_die("die_fixed", 2 * XI - 0.1, FIX_BOT, FIX_TOP, +1, root)
    for k in range(4):
        rig.box(N(f"fixclamp{k}"), (0.12, 0.07, 0.06), (-0.36 + k * 0.24, -1.15, 2.15),
                "steel_dark", root, bevel=0.008)
        rig.hex_bolt(N(f"fixwb{k}"), 0.03, (-0.36 + k * 0.24, -1.16, 2.18),
                     (0, 0, 1), parent=root)

    # cheek plates (bare wear steel) on the chamber sides
    ch = [(FIX_BOT[0] + 0.005, 0.62), (SW_BOT[0] - 0.005, 0.62),
          (SW_TOP[0] - 0.1, 1.96), (FIX_TOP[0] + 0.005, 1.96)]
    for s in (-1, 1):
        prism_yz(f"cheek_{'R' if s > 0 else 'L'}", ch, *sorted((s * (XI - 0.05), s * XI)),
                 "steel_brushed", root, 0.006)

    # ---------------- pitman / swing jaw ----------------
    swdy, swdz = SW_TOP[0] - SW_BOT[0], SW_TOP[1] - SW_BOT[1]
    L = math.hypot(swdy, swdz)
    nyv, nzv = swdz / L, -swdy / L        # +Y-ish normal (into pitman)
    bb = (SW_BOT[0] + nyv * db, SW_BOT[1] + nzv * db)
    bt = (SW_TOP[0] + nyv * db, SW_TOP[1] + nzv * db)
    pit = [(bb[0] - 0.005, 0.5), (bb[0] - 0.005, bb[1]), (bt[0] - 0.005, bt[1] + 0.02)]
    pr = 0.38
    for k in range(13):
        ang = math.radians(128 - k * (128 + 28) / 12)
        pit.append((cy + pr * math.cos(ang), cz + pr * math.sin(ang)))
    pit += [(0.18, 0.78), (0.16, 0.5)]
    prism_yz("pitman", pit, -XI + 0.06, XI - 0.06, "graphite_paint", root, 0.012)
    toothed_die("die_swing", 2 * XI - 0.14, SW_BOT, SW_TOP, -1, root)
    # pitman bearing hub around the shaft
    rig.cyl(N("pitmanhub"), 0.41, 0.72, (0, cy, cz), "graphite_paint", root,
            axis="X", verts=96, bevel=0.012)
    rig.tube(N("pitmanseam"), 0.418, 0.39, 0.025, (0, cy, cz), "steel_dark", root,
             axis="X", segments=96, bevel=0.003)
    for sx in (-1, 1):
        # stepped end bearing caps with machined faces and bolt circles
        rig.cyl(N(f"pitcap{sx:+d}"), 0.44, 0.13, (sx * 0.425, cy, cz), "graphite_paint",
                root, axis="X", verts=96, bevel=0.012)
        rig.tube(N(f"pitcapface{sx:+d}"), 0.445, 0.37, 0.012, (sx * 0.356, cy, cz),
                 "steel_machined", root, axis="X", segments=96)
        bolt_ring_x(f"pitcapb{sx:+d}_", sx * 0.35, cy, cz, 0.405, 14, 0.028, -sx, root,
                    phase=0.1)
        rig.tube(N(f"pitcapring{sx:+d}"), 0.45, 0.4, 0.03, (sx * 0.475, cy, cz),
                 "steel_machined", root, axis="X", segments=96)
    rig.cyl(N("greasenip"), 0.02, 0.06, (0.0, cy - 0.12, cz + 0.42), "steel_machined",
            root, verts=16)
    # back stiffening ribs on the pitman
    for k, xr in enumerate((-0.3, 0.0, 0.3)):
        prism_yz(f"pitrib{k}", [(0.15, 0.55), (0.24, 0.55), (0.72, 1.45), (0.62, 1.62)],
                 xr - 0.025, xr + 0.025, "graphite_paint", root, 0.008)
    # toggle seat and toggle plate
    rig.box(N("togseatF"), (0.92, 0.08, 0.2), (0, 0.2, 0.64), "steel_dark", root, bevel=0.01)
    ty0, tz0, ty1, tz1 = 0.24, 0.64, 1.0, 0.74
    tl = math.hypot(ty1 - ty0, tz1 - tz0)
    rig.box(N("toggle"), (0.86, tl, 0.06), (0, (ty0 + ty1) / 2, (tz0 + tz1) / 2),
            "steel_brushed", root, rot=(math.atan2(tz1 - tz0, ty1 - ty0), 0, 0),
            bevel=0.01)
    # back toggle block (cross-member, bolted to both plates)
    prism_yz("toggleblock", [(1.0, 0.36), (1.25, 0.36), (1.25, 1.12), (1.0, 1.12)],
             -XI, XI, "carbon_paint", root, 0.012)
    rig.box(N("togseatB"), (0.92, 0.06, 0.2), (0, 0.98, 0.74), "steel_dark", root,
            bevel=0.008)
    # rear cylinder beam
    prism_yz("rearbeam", [(1.56, 0.72), (1.68, 0.72), (1.68, 1.1), (1.56, 1.1)],
             -XI, XI, "graphite_paint", root, 0.01)
    rig.box(N("rearbeamcap"), (1.32, 0.16, 0.04), (0, 1.62, 1.13), "carbon_paint", root,
            bevel=0.008)
    # shim pack between block and beam (top)
    for k in range(4):
        rig.box(N(f"shim{k}"), (0.9, 0.018, 0.1), (0, 1.262 + k * 0.022, 1.06),
                "steel_brushed" if k % 2 == 0 else "steel_dark", root, bevel=0.003)
    for xs in (-0.3, 0.3):
        # hydraulic setting cylinders
        rig.cyl(N(f"hydbarrel{xs:+.1f}"), 0.085, 0.17, (xs, 1.475, 0.9), "steel_brushed",
                root, axis="Y", verts=48, bevel=0.01)
        rig.tube(N(f"hydgland{xs:+.1f}"), 0.095, 0.05, 0.03, (xs, 1.39, 0.9), "steel_machined",
                 root, axis="Y", segments=48)
        rig.cyl(N(f"hydrod{xs:+.1f}"), 0.045, 0.16, (xs, 1.32, 0.9), "chrome", root,
                axis="Y", verts=40)
        rig.cyl(N(f"hydport{xs:+.1f}"), 0.022, 0.06, (xs, 1.5, 0.9 + 0.1), "steel_machined",
                root, verts=24)
        # hose
        rig.cyl(N(f"hydhose{xs:+.1f}"), 0.018, 0.2, (xs, 1.5, 1.2), "rubber", root, verts=20)
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            rig.hex_bolt(N(f"hydb{xs:+.1f}{k}"), 0.025,
                         (xs + 0.13 * math.cos(a), 1.68, 0.9 + 0.13 * math.sin(a)), (0, 1, 0),
                         parent=root)
        # tension rods with springs
        rz = 0.6
        rig.cyl(N(f"trod{xs:+.1f}"), 0.03, 1.58, (xs, 0.18 + 0.79, rz), "chrome", root,
                axis="Y", verts=32)
        rig.box(N(f"trodlug{xs:+.1f}"), (0.12, 0.1, 0.12), (xs, 0.2, rz), "steel_dark", root,
                bevel=0.01)
        helix(f"spring{xs:+.1f}", 0.085, 0.017, 1.29, 0.34, 7.0, xs, rz, root,
              material="steel_machined")
        rig.tube(N(f"springwF{xs:+.1f}"), 0.12, 0.032, 0.025, (xs, 1.27, rz), "steel_machined",
                 root, axis="Y", segments=48)
        rig.tube(N(f"springwB{xs:+.1f}"), 0.12, 0.032, 0.025, (xs, 1.645, rz), "steel_machined",
                 root, axis="Y", segments=48)
        rig.hex_bolt(N(f"trodnut{xs:+.1f}"), 0.09, (xs, 1.658, rz), (0, 1, 0), parent=root,
                     washer=False)
        rig.hex_bolt(N(f"trodnut2{xs:+.1f}"), 0.09, (xs, 1.716, rz), (0, 1, 0), parent=root,
                     washer=False)
    # rear block bolts (face +Y)
    for k in range(5):
        rig.hex_bolt(N(f"tbb{k}"), 0.035, (-0.44 + k * 0.22, 1.25, 0.42), (0, 1, 0),
                     parent=root)

    # ---------------- eccentric shaft & flywheels ----------------
    rig.cyl(N("shaft"), 0.11, 2.42, (0, cy, cz), "steel_machined", root, axis="X",
            verts=48, bevel=0.006)
    spoked_wheel("sheave", +1, root, sheave=True)
    spoked_wheel("flywheel", -1, root, sheave=False)

    # discharge chute lip under the chamber (between plates)
    rig.box(N("dischargelip"), (2 * XI, 0.08, 0.06), (0, -0.95, 0.37), "steel_dark", root,
            bevel=0.008)
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
