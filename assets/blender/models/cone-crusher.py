"""Crusher Life: modern secondary cone crusher (HP / Raptor style).

Real scale (metres). Bottom to top: I-beam skid with bolted base plates,
ribbed main frame, countershaft housing + V-belt sheave + cobalt belt guard
and drive motor on the +X side, ring of double-acting hydraulic tramp-release
cylinders (clevis-pinned to frame brackets and to the adjustment ring, with
port blocks, hoses, a manifold ring and a nitrogen accumulator each), adjustment ring, threaded bowl with gear track and two
hydraulic adjustment drives, feed hopper. Through the hopper the cobalt
mantle and its feed plate are visible.

The liner profiles (MANTLE_*, CONCAVE_*, mantle_profile, concave_profile)
are shared with liner-set.py.
"""
import sys
import math
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import rig  # noqa: E402
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402

SLUG = "cone-crusher"

# ---------------------------------------------------------------------------
# Shared liner geometry (local coordinates, mantle base at z = 0)
# ---------------------------------------------------------------------------
MANTLE_H = 1.05          # overall mantle height
MANTLE_R0 = 0.705        # base (seat) radius -> 1.41 m base diameter
MANTLE_SEAT_H = 0.10     # machined seat band height
MANTLE_TOP_R = 0.25
CONCAVE_Z0 = 0.15        # concave bottom, relative to mantle base (installed)
CONCAVE_H = 0.55
CONCAVE_R_OUT0 = 0.86    # concave outside radius at bottom
CONCAVE_R_OUT1 = 0.80    # ... at top


def mantle_r(z):
    """Outside radius of the mantle wear surface at height z (mantle local)."""
    z0, z1 = MANTLE_SEAT_H, MANTLE_H - 0.07
    t = min(1.0, max(0.0, (z - z0) / (z1 - z0)))
    return 0.69 - 0.40 * t ** 1.25


def mantle_profile(n=28):
    """Closed lathe profile of the cobalt mantle body (above the seat ring)."""
    pts = [(0.0, 0.02), (0.64, 0.02), (0.64, MANTLE_SEAT_H - 0.005),
           (0.69, MANTLE_SEAT_H)]
    z0, z1 = MANTLE_SEAT_H, MANTLE_H - 0.07
    for i in range(1, n + 1):
        z = z0 + (z1 - z0) * i / n
        pts.append((mantle_r(z), z))
    pts += [(MANTLE_TOP_R + 0.02, MANTLE_H - 0.035), (MANTLE_TOP_R, MANTLE_H),
            (0.0, MANTLE_H)]
    return pts


def concave_inner_r(zc):
    """Inner (crushing) radius of the concave at height zc (concave local)."""
    t = zc / CONCAVE_H
    gap = 0.028 + 0.095 * t ** 1.3
    return mantle_r(zc + CONCAVE_Z0) + gap


def concave_profile(n=16, seat=0.0):
    """Closed lathe profile of the concave ring (installed orientation)."""
    pts = []
    for i in range(n + 1):                       # inner cone, bottom -> top
        z = CONCAVE_H * i / n
        pts.append((concave_inner_r(z), z))
    pts += [(CONCAVE_R_OUT1, CONCAVE_H), (CONCAVE_R_OUT0, 0.0)]
    pts.append(pts[0])
    return pts


# ---------------------------------------------------------------------------
# Vertical stack of the crusher (world z)
# ---------------------------------------------------------------------------
Z_SKID = 0.28
Z_SH0, Z_FL0, Z_FL1 = 0.38, 1.20, 1.32   # shell bottom, top flange
Z_AR1 = 1.62                              # adjustment ring top
Z_GEAR0, Z_GEAR1 = 1.90, 2.00
Z_BT = 2.12                               # bowl top
Z_MB = Z_BT - CONCAVE_Z0 - CONCAVE_H      # mantle base
Z_HT = 2.52                               # hopper top
Z_CS = 0.80                               # countershaft axis height
CS_THETA = math.radians(-10.0)            # countershaft direction (towards +X)
CYL_R = 1.17                              # tramp-release cylinder circle
N_CYL = 12
RING_R = 1.325                            # hydraulic manifold ring
RING_PIPE_R = 0.022


# ---------------------------------------------------------------------------
# Geometry helpers (own; rig is not edited)
# ---------------------------------------------------------------------------
def N(s):
    return f"{SLUG}_{s}"


def pivot(name, theta, parent, loc=(0, 0, 0)):
    e = bpy.data.objects.new(N(name), None)
    e.empty_display_type = "PLAIN_AXES"
    e.empty_display_size = 0.1
    e.location = loc
    e.rotation_euler = (0, 0, theta)
    return rig.link(e, parent)


def prism(name, poly, thick, material, parent, plane="XZ", loc=(0, 0, 0),
          rot=(0, 0, 0), bevel=0.004, segs=2, off=0.0):
    """Extrude a convex-or-simple 2D polygon. plane XZ: (a,b)->(x,z), extrude
    along y; YZ: (a,b)->(y,z) extrude along x; XY: extrude along z."""
    bm = bmesh.new()
    h = thick / 2

    def P(a, b, c):
        c += off
        if plane == "XZ":
            return (a, c, b)
        if plane == "YZ":
            return (c, a, b)
        return (a, b, c)

    bot = [bm.verts.new(P(a, b, -h)) for a, b in poly]
    top = [bm.verts.new(P(a, b, h)) for a, b in poly]
    bm.faces.new(bot)
    bm.faces.new(top)
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([bot[i], bot[j], top[j], top[i]])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent, loc, rot)
    return rig.finish(ob, bevel, segs)


def _frames(pts):
    pts = [Vector(p) for p in pts]
    n = len(pts)
    T = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        T.append(t.normalized())
    a = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    Ns = [(a - a.dot(T[0]) * T[0]).normalized()]
    for i in range(1, n):
        v = Ns[-1] - Ns[-1].dot(T[i]) * T[i]
        Ns.append(v.normalized())
    return pts, T, Ns


def sweep(name, pts, radius, material, parent, seg=12, loc=(0, 0, 0),
          normals=None, caps=True, smooth_angle=60.0):
    """Sweep a circle of `radius` along polyline `pts` (closed caps)."""
    pts, T, Ns = _frames(pts)
    if normals is not None:
        Ns = [Vector(v) for v in normals]
    bm = bmesh.new()
    rings = []
    for p, t, nn in zip(pts, T, Ns):
        nn = (nn - nn.dot(t) * t).normalized()
        b = t.cross(nn)
        ring = []
        for k in range(seg):
            f = 2 * math.pi * k / seg
            ring.append(bm.verts.new(p + radius * (math.cos(f) * nn + math.sin(f) * b)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(seg):
            k2 = (k + 1) % seg
            bm.faces.new([r0[k], r0[k2], r1[k2], r1[k]])
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent, loc, smooth_angle=smooth_angle)
    return rig.finish(ob, 0)


def catmull(ctrl, per=8):
    c = [Vector(p) for p in ctrl]
    c = [c[0] + (c[0] - c[1])] + c + [c[-1] + (c[-1] - c[-2])]
    out = []
    for i in range(1, len(c) - 2):
        p0, p1, p2, p3 = c[i - 1], c[i], c[i + 1], c[i + 2]
        for s in range(per):
            t = s / per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t +
                              (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(c[-2])
    return out


def hose(name, ctrl, r, parent, material="rubber", fit_mat="steel_machined"):
    pts = catmull(ctrl, 10)
    sweep(name, pts, r, material, parent, seg=12)
    # crimped end fittings
    for k, (a, b) in enumerate(((pts[0], pts[1]), (pts[-1], pts[-2]))):
        d = (b - a).normalized()
        sweep(f"{name}_fit{k}", [a - d * 0.01, a + d * 0.07], r * 1.35, fit_mat,
              parent, seg=6, smooth_angle=20)


def gear_ring(name, r_in, r_root, r_tip, teeth, z0, z1, material, parent,
              loc=(0, 0, 0), bevel=0.003):
    """Spur gear (ring or pinion) extruded between z0 and z1."""
    outline = []
    pitch = 2 * math.pi / teeth
    for k in range(teeth):
        base = k * pitch
        for frac, r in ((0.0, r_root), (0.20, r_root), (0.36, r_tip),
                        (0.64, r_tip), (0.80, r_root)):
            outline.append((base + frac * pitch, r))
    bm = bmesh.new()
    ob_, ot_, ib_, it_ = [], [], [], []
    for a, r in outline:
        c, s = math.cos(a), math.sin(a)
        ob_.append(bm.verts.new((r * c, r * s, z0)))
        ot_.append(bm.verts.new((r * c, r * s, z1)))
        ib_.append(bm.verts.new((r_in * c, r_in * s, z0)))
        it_.append(bm.verts.new((r_in * c, r_in * s, z1)))
    M = len(outline)
    for i in range(M):
        j = (i + 1) % M
        bm.faces.new([ot_[i], ot_[j], it_[j], it_[i]])
        bm.faces.new([ob_[j], ob_[i], ib_[i], ib_[j]])
        bm.faces.new([ob_[i], ob_[j], ot_[j], ot_[i]])
        bm.faces.new([ib_[j], ib_[i], it_[i], it_[j]])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent, loc)
    return rig.finish(ob, bevel, 1)


def ibeam(name, length, axis, center, parent, h=0.25, w=0.26, tf=0.024,
          tw=0.02, material="carbon_paint"):
    cx, cy, cz = center
    if axis == "Y":
        sz = lambda a, b, c: (a, length, c)  # noqa: E731
    else:
        sz = lambda a, b, c: (length, a, c)  # noqa: E731
    rig.box(N(name + "_ft"), sz(w, 0, tf), (cx, cy, cz + h / 2 - tf / 2), material,
            parent, bevel=0.004)
    rig.box(N(name + "_fb"), sz(w, 0, tf), (cx, cy, cz - h / 2 + tf / 2), material,
            parent, bevel=0.004)
    rig.box(N(name + "_web"), sz(tw, 0, h - 2 * tf + 0.002), (cx, cy, cz), material,
            parent, bevel=0.0)


def vbolts(prefix, parent, x, r, count, zc, size, normal=(1, 0, 0), phase=0.0,
           yc=0.0, material="bolt"):
    """Bolt circle on a vertical face (plane x = const) around (yc, zc)."""
    for i in range(count):
        a = phase + 2 * math.pi * i / count
        rig.hex_bolt(N(f"{prefix}{i:02d}"), size,
                     (x, yc + r * math.cos(a), zc + r * math.sin(a)), normal,
                     material, parent)


def guard_outline(R1, R2, d, y0, zc, n1=6, n2=28):
    """Convex outline (y,z) of the belt guard: hull of circle R1 at y=0 and
    circle R2 at y=d, cut at y=y0 (front edge)."""
    tn = math.acos((R1 - R2) / d)
    a_cut = math.acos(y0 / R1)
    pts = []
    for i in range(n1 + 1):                      # C1 upper arc a_cut -> tn
        a = a_cut + (tn - a_cut) * i / n1
        pts.append((R1 * math.cos(a), zc + R1 * math.sin(a)))
    for i in range(n2 + 1):                      # C2 arc tn -> -tn
        a = tn - 2 * tn * i / n2
        pts.append((d + R2 * math.cos(a), zc + R2 * math.sin(a)))
    for i in range(n1 + 1):                      # C1 lower arc -tn -> -a_cut
        a = -tn + (tn - a_cut) * i / n1
        pts.append((R1 * math.cos(a), zc + R1 * math.sin(a)))
    return pts


def offset_path(pts, dist):
    """Offset an open 2D polyline inward (towards the hull centre side)."""
    out = []
    n = len(pts)
    for i in range(n):
        a = Vector(pts[max(0, i - 1)])
        b = Vector(pts[min(n - 1, i + 1)])
        t = (b - a).normalized()
        nn = Vector((t.y, -t.x))   # right-hand normal (outline goes clockwise)
        out.append(tuple(Vector(pts[i]) + nn * dist))
    return out


def band(name, path, thick, x0, x1, material, parent, bevel=0.003):
    """Sheet-metal band: open 2D path (y,z) given thickness, spanning x0..x1."""
    inner = offset_path(path, thick)
    bm = bmesh.new()
    rows = []
    for (y, z), (yi, zi) in zip(path, inner):
        rows.append([bm.verts.new((x0, y, z)), bm.verts.new((x1, y, z)),
                     bm.verts.new((x1, yi, zi)), bm.verts.new((x0, yi, zi))])
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        for k in range(4):
            k2 = (k + 1) % 4
            bm.faces.new([a[k], a[k2], b[k2], b[k]])
    bm.faces.new(list(reversed(rows[0])))
    bm.faces.new(rows[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(N(name), bm, material, parent)
    return rig.finish(ob, bevel, 2)


def lug(name, parent, x, z, thick=0.05, r_eye=0.07, material="carbon_paint"):
    """Lifting lug with eye (in pivot local frame, plate in XZ plane)."""
    rig.box(N(name + "_base"), (0.20, thick, 0.05), (x, 0, z + 0.025), material,
            parent, bevel=0.008)
    prism(name + "_web", [(x - 0.09, z + 0.05), (x + 0.09, z + 0.05),
                          (x + 0.06, z + 0.11), (x - 0.06, z + 0.11)],
          thick, material, parent, "XZ", bevel=0.006)
    rig.tube(N(name + "_eye"), r_eye, r_eye * 0.48, thick, (x, 0, z + 0.13),
             material, parent, segments=32, bevel=0.006, axis="Y")


# ---------------------------------------------------------------------------
# Sub-assemblies
# ---------------------------------------------------------------------------
def build_skid(root):
    zc = 0.03 + (Z_SKID - 0.03) / 2
    h = Z_SKID - 0.03
    for sx in (-1, 1):
        ibeam(f"skid_l{sx:+d}", 2.70, "Y", (sx * 0.95, 0, zc), root, h=h)
        # web stiffeners
        for y in (-1.22, -0.5, 0.0, 0.5, 1.22):
            for side in (-1, 1):
                rig.box(N(f"skid_st{sx:+d}{y:+.1f}{side:+d}"),
                        (0.11, 0.018, h - 0.05),
                        (sx * 0.95 + side * 0.066, y, zc), "carbon_paint",
                        root, bevel=0.003)
    for sy in (-1, 1):
        ibeam(f"skid_x{sy:+d}", 1.64, "X", (0, sy * 0.95, zc), root, h=h)
    # base plates (mounting pads) with anchor bolts
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * 0.95, sy * 1.18
            rig.box(N(f"pad{sx:+d}{sy:+d}"), (0.44, 0.40, 0.03), (cx, cy, 0.015),
                    "graphite_paint", root, bevel=0.005)
            for bx in (-1, 1):
                for by in (-1, 1):
                    p = (cx + bx * 0.175, cy + by * 0.14, 0.03)
                    rig.hex_bolt(N(f"anchor{sx:+d}{sy:+d}{bx:+d}{by:+d}"), 0.045,
                                 p, (0, 0, 1), "bolt", root)
                    rig.cyl(N(f"anchor_rod{sx:+d}{sy:+d}{bx:+d}{by:+d}"), 0.013,
                            0.03, (p[0], p[1], 0.03 + 0.042), "steel_brushed",
                            root, verts=12, bevel=0.002)


def build_main_frame(root):
    rig.tube(N("mf_bflange"), 1.06, 0.55, 0.10, (0, 0, Z_SKID + 0.05),
             "carbon_paint", root, segments=128, bevel=0.008)
    rig.cyl(N("mf_shell"), 0.95, Z_FL0 - Z_SH0 + 0.02, (0, 0, (Z_SH0 + Z_FL0) / 2),
            "carbon_paint", root, verts=128, bevel=0.0)
    # top flange with a machined seat edge
    rig.lathe(N("mf_tflange"),
              [(0.70, Z_FL0), (1.31, Z_FL0), (1.32, Z_FL0 + 0.01),
               (1.32, Z_FL1 - 0.012), (1.31, Z_FL1), (0.70, Z_FL1), (0.70, Z_FL0)],
              material="carbon_paint", parent=root, segments=128, bevel=0.006)
    rig.lathe(N("mf_seat"),
              [(1.30, Z_FL1 - 0.004), (1.335, Z_FL1 - 0.004), (1.335, Z_FL1 + 0.004),
               (1.30, Z_FL1 + 0.004), (1.30, Z_FL1 - 0.004)],
              material="steel_machined", parent=root, segments=128)
    # radial gussets between the cylinders (skip the one where the countershaft sits)
    for k in range(12):
        if k == 0:
            continue
        th = CS_THETA + math.radians(30 * k)
        pv = pivot(f"rib_pv{k:02d}", th, root)
        prism(f"rib{k:02d}", [(0.93, Z_SH0), (1.035, Z_SH0), (1.30, Z_FL0 - 0.17),
                              (1.30, Z_FL0), (0.93, Z_FL0)], 0.05, "carbon_paint",
              pv, "XZ", bevel=0.006)
        # weld foot pad on the bottom flange
        rig.box(N(f"rib_foot{k:02d}"), (0.12, 0.09, 0.02), (1.0, 0, Z_SH0 + 0.01),
                "carbon_paint", pv, bevel=0.004)
    # bottom flange bolts (between ribs)
    for i in range(24):
        a = CS_THETA + math.radians(7.5 + 15 * i)
        if abs(((math.degrees(a - CS_THETA) + 180) % 360) - 180) < 12:
            continue
        rig.hex_bolt(N(f"bf_bolt{i:02d}"), 0.045,
                     (1.0 * math.cos(a), 1.0 * math.sin(a), Z_SKID + 0.10),
                     (0, 0, 1), "bolt", root)
    # inspection door on the front of the shell
    pv = pivot("door_pv", math.radians(-82), root)
    rig.box(N("door"), (0.03, 0.34, 0.30), (0.955, 0, 0.70), "graphite_paint", pv,
            bevel=0.008)
    for dy in (-0.14, 0.14):
        for dz in (-0.12, 0.12):
            rig.hex_bolt(N(f"door_b{dy:+.2f}{dz:+.2f}"), 0.03, (0.97, dy, 0.70 + dz),
                         (1, 0, 0), "bolt", pv)
    # lube oil drain line at the back
    pv = pivot("lube_pv", math.radians(170), root)
    rig.cyl(N("lube_boss"), 0.07, 0.10, (0.97, 0, 0.55), "carbon_paint", pv,
            axis="X", verts=24)
    rig.cyl(N("lube_fl"), 0.09, 0.025, (1.03, 0, 0.55), "steel_machined", pv,
            axis="X", verts=24)
    vbolts("lube_b", pv, 1.043, 0.068, 4, 0.55, 0.022, phase=math.pi / 4)
    sweep("lube_pipe", catmull([(1.04, 0, 0.55), (1.18, 0, 0.55), (1.27, 0, 0.47),
                                (1.30, 0, 0.30), (1.30, 0, 0.10)], 8),
          0.045, "steel_brushed", pv, seg=16)
    rig.cyl(N("lube_fl2"), 0.075, 0.025, (1.30, 0, 0.09), "steel_machined", pv,
            verts=24)
    rig.box(N("lube_stand"), (0.16, 0.16, 0.08), (1.30, 0, 0.04), "graphite_paint",
            pv, bevel=0.006)


def clevis(name, parent, x, z0, z_pin, gap, thick=0.025, half_len=0.06,
           material="carbon_paint"):
    """Pair of clevis lug plates (XZ plane, in a pivot frame) standing on z0,
    with a rounded top around a pin axis (along Y) at (x, z_pin)."""
    poly = [(x - half_len, z0), (x + half_len, z0)]
    for i in range(13):
        a = math.pi * i / 12
        poly.append((x + half_len * math.cos(a), z_pin + half_len * math.sin(a)))
    for s in (-1, 1):
        prism(f"{name}_lug{s:+d}", poly, thick, material, parent, "XZ",
              off=s * (gap / 2 + thick / 2), bevel=0.004)


def pin(name, parent, x, z, r, length):
    """Clevis pin along Y with a head and a retaining collar."""
    rig.cyl(N(name), r, length, (x, 0, z), "steel_machined", parent, axis="Y",
            verts=20, bevel=0.002)
    for k, s in enumerate((-1, 1)):
        rig.cyl(N(f"{name}_head{k}"), r * 1.45, 0.012, (x, s * (length / 2 - 0.006), z),
                "steel_machined", parent, axis="Y", verts=20, bevel=0.002)


def accumulator(tag, pv, x, a, z_port=0.70, z0=0.76, dist=0.21, r=0.055):
    """Bladder accumulator beside a cylinder barrel (pivot frame, barrel axis
    at (x, 0)). Sits at angle `a` from the radial direction, `dist` from the
    barrel axis; bottle from z0 up; port block on the barrel at z_port."""
    d = Vector((math.cos(a), math.sin(a), 0))
    c = Vector((x, 0, 0))
    b = c + d * dist
    # port block + short hard line with an elbow up into the bottle's port
    rig.box(N(f"{tag}_aport"), (0.06, 0.07, 0.07), tuple(c + d * 0.125 + Vector((0, 0, z_port))),
            "graphite_paint", pv, rot=(0, 0, a), bevel=0.004)
    rig.cyl(N(f"{tag}_afit"), 0.016, 0.02, tuple(c + d * 0.163 + Vector((0, 0, z_port))),
            "steel_machined", pv, rot=(0, 0, a), axis="X", verts=6, bevel=0.002)
    line = catmull([tuple(c + d * 0.165 + Vector((0, 0, z_port))),
                    tuple(c + d * (dist - 0.012) + Vector((0, 0, z_port))),
                    tuple(b + Vector((0, 0, z_port + 0.02))),
                    tuple(b + Vector((0, 0, z0 - 0.015)))], 6)
    sweep(f"{tag}_aline", line, 0.011, "steel_brushed", pv, seg=12, smooth_angle=60)
    rig.cyl(N(f"{tag}_aboss"), 0.02, 0.03, (b.x, b.y, z0 - 0.01), "steel_machined", pv,
            verts=6, bevel=0.002)
    # bottle with an ice-grey band, steel charging valve and cap
    h = 0.18
    rig.lathe(N(f"{tag}_acc"),
              [(0, z0), (r * 0.62, z0), (r * 0.9, z0 + 0.01), (r, z0 + 0.035),
               (r, z0 + h - 0.035), (r * 0.88, z0 + h - 0.012), (r * 0.55, z0 + h),
               (0, z0 + h + 0.004)],
              (b.x, b.y, 0), "graphite_paint", pv, segments=40, bevel=0.0,
              smooth_angle=40)
    rig.tube(N(f"{tag}_aband"), r + 0.0025, r - 0.002, 0.028, (b.x, b.y, z0 + h - 0.06),
             "ice_paint", pv, segments=40, bevel=0.0)
    rig.cyl(N(f"{tag}_avalve"), 0.017, 0.025, (b.x, b.y, z0 + h + 0.014),
            "steel_machined", pv, verts=6, bevel=0.002)
    rig.cyl(N(f"{tag}_acap"), 0.021, 0.022, (b.x, b.y, z0 + h + 0.036),
            "steel_machined", pv, verts=24, bevel=0.004)
    # clamp bands (barrel + bottle) joined by a strap
    zc = 0.815
    rig.tube(N(f"{tag}_aclb"), 0.108, 0.0995, 0.03, (x, 0, zc), "steel_machined", pv,
             segments=40, bevel=0.002)
    rig.tube(N(f"{tag}_acla"), r + 0.007, r - 0.0005, 0.03, (b.x, b.y, zc),
             "steel_machined", pv, segments=32, bevel=0.002)
    m = c + d * ((0.106 + dist - r - 0.005) / 2)
    rig.box(N(f"{tag}_astrap"), (dist - r - 0.105, 0.028, 0.026), (m.x, m.y, zc),
            "steel_machined", pv, rot=(0, 0, a), bevel=0.003)


def build_cylinders(root):
    """Ring of double-acting tramp-release cylinders: bottom clevis on a
    bracket welded to the shell / bottom flange, carbon barrel, polished rod up
    through the top flange to a pinned clevis on the adjustment ring, port
    blocks with hoses to a manifold ring, and a nitrogen accumulator per
    cylinder."""
    x = CYL_R
    zb_pin, zt_pin = 0.53, Z_AR1 + 0.10
    z_cap0, z_bar0, z_bar1, z_head1 = 0.60, 0.655, 0.955, 1.01
    z_ring = 0.43
    tee_top = z_ring + RING_PIPE_R + 0.02
    for k in range(N_CYL):
        th = CS_THETA + math.radians(15 + 30 * k)
        tag = f"cyl{k:02d}"
        pv = pivot(tag + "_pv", th, root)
        # bottom bracket: plate on the bottom flange welded to the shell,
        # gusset under the overhang, clevis lugs, pin
        rig.box(N(tag + "_brk"), (1.30 - 0.945, 0.16, 0.08),
                ((1.30 + 0.945) / 2, 0, Z_SH0 + 0.04), "carbon_paint", pv, bevel=0.005)
        prism(tag + "_gus", [(1.055, Z_SH0 - 0.08), (1.28, Z_SH0), (1.055, Z_SH0)],
              0.03, "carbon_paint", pv, "XZ", bevel=0.003)
        clevis(tag + "_bc", pv, x, Z_SH0 + 0.08, zb_pin, 0.10)
        pin(tag + "_bpin", pv, x, zb_pin, 0.022, 0.175)
        # cylinder: base eye, end cap, barrel, head, gland
        rig.tube(N(tag + "_beye"), 0.055, 0.022, 0.09, (x, 0, zb_pin), "graphite_paint",
                 pv, segments=32, bevel=0.004, axis="Y")
        rig.cyl(N(tag + "_neck"), 0.042, z_cap0 - zb_pin + 0.005,
                (x, 0, (zb_pin + z_cap0) / 2 + 0.01), "graphite_paint", pv, verts=24,
                bevel=0.0)
        rig.cyl(N(tag + "_cap"), 0.118, z_bar0 - z_cap0 + 0.005,
                (x, 0, (z_cap0 + z_bar0) / 2), "graphite_paint", pv, verts=40,
                bevel=0.006)
        rig.cyl(N(tag + "_barrel"), 0.10, z_bar1 - z_bar0 + 0.01,
                (x, 0, (z_bar0 + z_bar1) / 2), "carbon_paint", pv, verts=40, bevel=0.0)
        rig.cyl(N(tag + "_head"), 0.118, z_head1 - z_bar1,
                (x, 0, (z_bar1 + z_head1) / 2), "graphite_paint", pv, verts=40,
                bevel=0.006)
        rig.bolt_circle(N(tag + "_hb"), 0.094, 6, z_head1, 0.022, pv,
                        phase=math.pi / 6, center=(x, 0))
        rig.cyl(N(tag + "_gland"), 0.068, 0.028, (x, 0, z_head1 + 0.013),
                "steel_machined", pv, verts=32, bevel=0.004)
        # polished rod (steel_machined: mirror chrome only reflects the dark
        # underside of the flange here and reads black). It runs through a
        # bushed bore in the top flange and the adjustment ring, out through
        # the clevis base into the rod eye
        z_rod1 = Z_AR1 + 0.045
        rig.cyl(N(tag + "_rod"), 0.045, z_rod1 - z_head1,
                (x, 0, (z_head1 + z_rod1) / 2), "steel_machined", pv, verts=32, bevel=0.002)
        rig.tube(N(tag + "_bush"), 0.072, 0.0455, 0.016, (x, 0, Z_FL0 - 0.008),
                 "steel_machined", pv, segments=32, bevel=0.002)
        # top: clevis bracket bolted on the adjustment ring, rod eye, pin
        rig.box(N(tag + "_tbase"), (0.22, 0.18, 0.03), (x, 0, Z_AR1 + 0.015),
                "carbon_paint", pv, bevel=0.004)
        for bx in (-1, 1):
            for by in (-1, 1):
                rig.hex_bolt(N(f"{tag}_tb{bx:+d}{by:+d}"), 0.026,
                             (x + bx * 0.085, by * 0.065, Z_AR1 + 0.03), (0, 0, 1),
                             "bolt", pv)
        clevis(tag + "_tc", pv, x, Z_AR1 + 0.03, zt_pin, 0.10, half_len=0.05)
        pin(tag + "_tpin", pv, x, zt_pin, 0.02, 0.175)
        rig.tube(N(tag + "_teye"), 0.05, 0.02, 0.09, (x, 0, zt_pin), "steel_machined",
                 pv, segments=32, bevel=0.004, axis="Y")
        rig.cyl(N(tag + "_tneck"), 0.036, zt_pin - z_rod1 + 0.01,
                (x, 0, (zt_pin + z_rod1) / 2 - 0.01), "steel_machined", pv, verts=24,
                bevel=0.003)
        # port blocks + fittings (cap end and rod end) and hoses down to tees
        # on the manifold ring: (port angle deg, port z, landing y, via points)
        if k == 0:      # beside the belt guard strut: tighter routing
            ports = ((45, 0.71, 0.10, [(1.33, 0.13, 0.62)]),
                     (15, 0.90, -0.07, [(1.39, 0.03, 0.78), (1.335, -0.05, 0.56)]))
        else:
            sd = -1 if k == N_CYL - 1 else 1    # face away from the countershaft
            ports = ((60 * sd, 0.71, 0.19 * sd, [(1.31, 0.20 * sd, 0.62)]),
                     (25 * sd, 0.90, 0.10 * sd,
                      [(1.385, 0.105 * sd, 0.78), (1.335, 0.10 * sd, 0.56)]))
        for j, (deg, zp, land_y, mid) in enumerate(ports):
            a = math.radians(deg)
            d = Vector((math.cos(a), math.sin(a), 0))
            c = Vector((x, 0, zp))
            rig.box(N(f"{tag}_port{j}"), (0.06, 0.07, 0.07), tuple(c + d * 0.125),
                    "graphite_paint", pv, rot=(0, 0, a), bevel=0.004)
            rig.cyl(N(f"{tag}_fit{j}"), 0.017, 0.04, tuple(c + d * 0.175),
                    "steel_machined", pv, rot=(0, 0, a), axis="X", verts=6, bevel=0.002)
            tip = c + d * 0.195
            lx = math.sqrt(RING_R ** 2 - land_y ** 2)
            rig.cyl(N(f"{tag}_tee{j}"), 0.019, tee_top - z_ring, (lx, land_y,
                    (tee_top + z_ring) / 2), "steel_machined", pv, verts=16, bevel=0.002)
            out = tip + d * 0.06 - Vector((0, 0, 0.005))
            ctrl = [tuple(tip), tuple(out), *mid, (lx, land_y, tee_top + 0.07),
                    (lx, land_y, tee_top)]
            hose(f"{tag}_hose{j}", ctrl, 0.013, pv)
        # nitrogen accumulator on the free side of the barrel: clamped to the
        # barrel by a strap bracket, hard-piped into its own cap-end port block
        # (mirrored beside the countershaft, turned outward beside the motor fan)
        sa = 1 if k == N_CYL - 1 else -1
        accumulator(tag, pv, x, math.radians(10 if k == 1 else 35) * sa)
        # manifold ring clamp welded to the bracket end
        rig.tube(N(tag + "_clamp"), RING_PIPE_R + 0.01, RING_PIPE_R, 0.03,
                 (RING_R, 0, z_ring), "steel_machined", pv, segments=24,
                 bevel=0.002, axis="Y")

    # manifold ring (open at the back where the lube drain line comes down)
    gap = (math.radians(165), math.radians(177))
    n = 160
    pts = []
    for i in range(n + 1):
        a = gap[1] + (2 * math.pi - (gap[1] - gap[0])) * i / n
        pts.append((RING_R * math.cos(a), RING_R * math.sin(a), z_ring))
    sweep("manifold", pts, RING_PIPE_R, "steel_brushed", root, seg=16, smooth_angle=50)
    for k, a in enumerate(gap):
        t = Vector((-math.sin(a), math.cos(a), 0)) * (1 if k == 0 else -1)
        p = Vector((RING_R * math.cos(a), RING_R * math.sin(a), z_ring))
        sweep(f"manifold_plug{k}", [p - t * 0.005, p + t * 0.02], RING_PIPE_R * 1.3,
              "steel_machined", root, seg=6, smooth_angle=20)


def build_adjustment(root):
    # adjustment ring
    r_in = 0.96
    rig.lathe(N("adj_ring"),
              [(r_in, Z_FL1), (1.35, Z_FL1), (1.36, Z_FL1 + 0.01), (1.36, Z_FL1 + 0.135),
               (1.345, Z_FL1 + 0.15), (1.36, Z_FL1 + 0.165), (1.36, Z_AR1 - 0.012), (1.348, Z_AR1),
               (r_in, Z_AR1), (r_in, Z_FL1)],
              material="carbon_paint", parent=root, segments=160, bevel=0.006)
    # ring top: machined wear strip at inner edge
    rig.tube(N("adj_strip"), 1.03, 0.962, 0.008, (0, 0, Z_AR1 + 0.004),
             "steel_machined", root, segments=128, bevel=0.002)
    # lifting lugs on the ring top
    for i, deg in enumerate((20, 140, -100)):
        pv = pivot(f"lug_pv{i}", math.radians(deg), root)
        lug(f"lug{i}", pv, 1.25, Z_AR1)
    # nameplate
    pv = pivot("plate_pv", math.radians(-40), root)
    rig.box(N("nameplate"), (0.02, 0.30, 0.09), (1.362, 0, Z_FL1 + 0.075), "ice_paint", pv,
            bevel=0.003)
    for dy in (-0.13, 0.13):
        rig.cyl(N(f"plate_rivet{dy:+.2f}"), 0.008, 0.01, (1.375, dy, Z_FL1 + 0.075), "bolt",
                pv, axis="X", verts=10, bevel=0.002)

    # bowl: threaded body, gear track, top flange
    prof = [(CONCAVE_R_OUT0, Z_FL1 + 0.05), (0.955, Z_FL1 + 0.05)]
    z = Z_AR1 + 0.012
    while z < Z_GEAR0 - 0.04:
        prof += [(0.955, z), (0.938, z + 0.012), (0.938, z + 0.022), (0.955, z + 0.034)]
        z += 0.042
    prof += [(0.955, Z_GEAR1 + 0.02), (1.03, Z_GEAR1 + 0.02), (1.045, Z_GEAR1 + 0.035),
             (1.045, Z_BT - 0.01), (1.035, Z_BT), (CONCAVE_R_OUT1, Z_BT),
             (CONCAVE_R_OUT0, Z_MB + CONCAVE_Z0), (CONCAVE_R_OUT0, Z_FL1 + 0.05)]
    rig.lathe(N("bowl"), prof, material="graphite_paint", parent=root,
              segments=160, bevel=0.004)
    gear_ring("bowl_gear", 0.95, 1.035, 1.075, 110, Z_GEAR0, Z_GEAR1,
              "steel_dark", root)

    # two hydraulic adjustment drives on the ring
    for i, deg in enumerate((-70, 110)):
        th = math.radians(deg)
        pv = pivot(f"drv_pv{i}", th, root)
        rc = 1.128
        rig.box(N(f"drv_base{i}"), (0.26, 0.24, Z_GEAR0 - Z_AR1 - 0.01),
                (rc + 0.05, 0, (Z_AR1 + Z_GEAR0 - 0.01) / 2), "graphite_paint", pv,
                bevel=0.008)
        for dy in (-0.09, 0.09):
            rig.hex_bolt(N(f"drv_bb{i}{dy:+.2f}"), 0.035, (rc + 0.15, dy, Z_AR1),
                         (0, 0, 1), "bolt", pv)
        gear_ring(f"drv_pinion{i}", 0.03, 0.058, 0.08, 14, Z_GEAR0, Z_GEAR1,
                  "steel_machined", pv, loc=(rc, 0, 0))
        rig.cyl(N(f"drv_flange{i}"), 0.11, 0.03, (rc, 0, Z_GEAR1 + 0.035),
                "steel_machined", pv, verts=32)
        rig.cyl(N(f"drv_motor{i}"), 0.085, 0.16, (rc, 0, Z_GEAR1 + 0.13),
                "steel_dark", pv, verts=32, bevel=0.006)
        rig.cyl(N(f"drv_cap{i}"), 0.07, 0.03, (rc, 0, Z_GEAR1 + 0.225),
                "steel_machined", pv, verts=32, bevel=0.005)
        # pinion cover / bracket arm over the pinion
        rig.box(N(f"drv_arm{i}"), (0.07, 0.22, 0.03), (rc + 0.13, 0, Z_GEAR1 + 0.035),
                "graphite_paint", pv, bevel=0.005)
        rig.box(N(f"drv_post{i}"), (0.07, 0.22, Z_GEAR1 - Z_GEAR0 + 0.02),
                (rc + 0.13, 0, (Z_GEAR0 + Z_GEAR1) / 2 + 0.01), "graphite_paint", pv,
                bevel=0.005)
        rig.bolt_circle(N(f"drv_fb{i}_"), 0.095, 6, Z_GEAR1 + 0.05, 0.022, pv,
                        center=(rc, 0))
        # hydraulic hoses: motor ports down to bulkhead fittings on the ring
        for j, s in enumerate((-1, 1)):
            p0 = Vector((rc + 0.085, s * 0.035, Z_GEAR1 + 0.15))
            rig.cyl(N(f"drv_port{i}{j}"), 0.022, 0.04, (p0.x + 0.01, p0.y, p0.z),
                    "steel_machined", pv, axis="X", verts=12)
            ctrl = [(p0.x + 0.03, p0.y, p0.z), (rc + 0.20, s * 0.06, Z_GEAR1 + 0.16),
                    (rc + 0.27, s * 0.12, Z_GEAR1 + 0.02),
                    (rc + 0.25, s * 0.16, Z_AR1 + 0.12),
                    (rc + 0.24, s * 0.17, Z_AR1 + 0.06)]
            hose(f"drv_hose{i}{j}", ctrl, 0.016, pv)
            rig.hex_bolt(N(f"drv_bulk{i}{j}"), 0.05, (rc + 0.24, s * 0.17, Z_AR1),
                         (0, 0, 1), "steel_machined", pv)


def build_top(root):
    # concave (bowl liner) and mantle, visible through the hopper
    rig.lathe(N("concave"), concave_profile(), (0, 0, Z_MB + CONCAVE_Z0),
              "steel_dark", root, segments=128, bevel=0.004)
    rig.lathe(N("mantle"), mantle_profile(), (0, 0, Z_MB), "cobalt_paint", root,
              segments=128, bevel=0.0)
    zt = Z_MB + MANTLE_H
    # locking nut + feed plate
    rig.cyl(N("lock_nut"), 0.24, 0.07, (0, 0, zt + 0.035), "steel_dark", root,
            verts=8, bevel=0.01)
    rig.lathe(N("feed_plate"),
              [(0, zt + 0.07), (0.40, zt + 0.07), (0.41, zt + 0.08), (0.41, zt + 0.10),
               (0.39, zt + 0.11), (0, zt + 0.11)],
              material="steel_dark", parent=root, segments=64, bevel=0.004)
    rig.bolt_circle(N("fp_bolt"), 0.30, 6, zt + 0.11, 0.05, root)
    rig.cyl(N("fp_boss"), 0.09, 0.03, (0, 0, zt + 0.125), "steel_machined", root,
            verts=32, bevel=0.006)

    # hopper
    zf = Z_BT + 0.05
    rig.lathe(N("hopper"),
              [(0.86, Z_BT), (1.035, Z_BT), (1.045, Z_BT + 0.01), (1.045, zf - 0.008),
               (1.035, zf), (0.90, zf), (1.20, Z_HT - 0.075), (1.20, Z_HT - 0.04),
               (1.175, Z_HT - 0.04), (1.175, Z_HT - 0.075), (0.875, zf + 0.012),
               (0.86, zf + 0.012), (0.86, Z_BT)],
              material="graphite_paint", parent=root, segments=160, bevel=0.005)
    rig.lathe(N("hopper_rim"),
              [(1.165, Z_HT - 0.045), (1.24, Z_HT - 0.045), (1.25, Z_HT - 0.035),
               (1.25, Z_HT - 0.01), (1.24, Z_HT), (1.175, Z_HT), (1.165, Z_HT - 0.01),
               (1.165, Z_HT - 0.045)],
              material="steel_brushed", parent=root, segments=160, bevel=0.003)
    rig.bolt_circle(N("hop_bolt"), 0.985, 28, zf, 0.036, root)
    # hopper stiffening ribs (under the flared wall)
    for k in range(8):
        th = math.radians(22.5 + 45 * k)
        pv = pivot(f"hrib_pv{k}", th, root)
        z1 = Z_HT - 0.08
        prism(f"hrib{k}", [(0.905, zf), (0.925, zf), (1.205, z1), (1.19, z1 + 0.0)],
              0.03, "carbon_paint", pv, "XZ", bevel=0.0)
        rig.box(N(f"hrib_cap{k}"), (0.03, 0.10, 0.05), (1.215, 0, Z_HT - 0.10),
                "carbon_paint", pv, bevel=0.005)


def build_drive(root):
    pv = pivot("cs_pv", CS_THETA, root)
    z = Z_CS
    rig.cyl(N("cs_boss"), 0.23, 0.17, (0.885, 0, z), "carbon_paint", pv, axis="X",
            verts=48, bevel=0.006)
    rig.cyl(N("cs_flange"), 0.25, 0.05, (0.995, 0, z), "carbon_paint", pv, axis="X",
            verts=48, bevel=0.006)
    vbolts("cs_fb", pv, 1.02, 0.205, 10, z, 0.035, phase=math.pi / 10)
    rig.cyl(N("cs_housing"), 0.14, 0.46, (1.25, 0, z), "carbon_paint", pv, axis="X",
            verts=48, bevel=0.0)
    for s in (-1, 1):
        prism(f"cs_fin{s:+d}", [(1.02, z + s * 0.13), (1.02, z + s * 0.24),
                                (1.09, z + s * 0.24), (1.47, z + s * 0.135)],
              0.03, "carbon_paint", pv, "XZ", bevel=0.004)
    rig.cyl(N("cs_brg"), 0.20, 0.12, (1.52, 0, z), "graphite_paint", pv, axis="X",
            verts=48, bevel=0.008)
    vbolts("cs_bb", pv, 1.58, 0.172, 8, z, 0.032)
    rig.cyl(N("cs_cap"), 0.14, 0.04, (1.60, 0, z), "steel_machined", pv, axis="X",
            verts=48, bevel=0.006)
    rig.cyl(N("cs_shaft"), 0.075, 0.48, (1.86, 0, z), "steel_machined", pv, axis="X",
            verts=32, bevel=0.004)
    # V-belt sheave (6 grooves)
    xs, Ro, wf = 1.86, 0.52, 0.17
    prof = [(0.0, -0.20), (0.13, -0.20), (0.145, -0.19), (0.145, -0.10), (0.40, -0.10),
            (0.43, -0.13), (0.45, -wf), (Ro - 0.01, -wf), (Ro, -wf + 0.01)]
    ng, gp = 6, 0.053
    for k in range(ng):
        c = (k - (ng - 1) / 2) * gp
        prof += [(Ro, c - 0.021), (Ro - 0.045, c - 0.007), (Ro - 0.045, c + 0.007),
                 (Ro, c + 0.021)]
    prof += [(Ro, wf - 0.01), (Ro - 0.01, wf), (0.45, wf), (0.43, 0.13), (0.40, 0.10),
             (0.145, 0.10), (0.145, 0.20), (0.13, 0.21), (0.0, 0.21)]
    rig.lathe(N("sheave"), prof, (xs, 0, z), "steel_brushed", pv, segments=128,
              bevel=0.003, smooth_angle=30, axis="X")
    vbolts("sheave_hb", pv, xs + 0.21, 0.095, 3, z, 0.035, phase=math.pi / 2)
    rig.hex_bolt(N("sheave_cb"), 0.07, (xs + 0.21, 0, z), (1, 0, 0), "bolt", pv)
    # web lightening holes (dark insets on the recessed web)
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.3
        for side, xx in ((1, xs + 0.10), (-1, xs - 0.10)):
            rig.cyl(N(f"sheave_hole{k}{side:+d}"), 0.065, 0.006,
                    (xx + side * 0.002, 0.27 * math.cos(a), z + 0.27 * math.sin(a)),
                    "rubber", pv, axis="X", verts=24, bevel=0.0)

    # belt guard (cobalt): hull of sheave and motor pulley, open at the front
    R1, R2, d, y0 = 0.60, 0.40, 0.95, 0.10
    out = guard_outline(R1, R2, d, y0, z)
    x0, x1 = xs - 0.235, xs + 0.255
    band("guard_band", out, 0.012, x0, x1, "cobalt_paint", pv)
    prism("guard_outer", out, 0.012, "cobalt_paint", pv, "YZ", off=x1 + 0.006,
          bevel=0.004)
    prism("guard_inner", out, 0.012, "cobalt_paint", pv, "YZ", off=x0 - 0.006,
          bevel=0.004)
    for k, xx in enumerate((x0 - 0.006, x1 + 0.006)):
        top, bot = out[0], out[-1]
        rig.cyl(N(f"guard_bead{k}"), 0.012, top[1] - bot[1], (xx, y0, z),
                "cobalt_paint", pv, verts=12, bevel=0.0)
    # louvres and fixings on the outer face
    for k in range(4):
        rig.box(N(f"guard_louv{k}"), (0.012, 0.36, 0.022),
                (x1 + 0.018, 0.48 + 0.05 * k * 0, z - 0.12 + k * 0.08),
                "steel_dark", pv, bevel=0.004)
    for yy, zz in ((0.30, z + 0.50), (0.30, z - 0.50), (1.10, z + 0.30),
                   (1.10, z - 0.30)):
        rig.hex_bolt(N(f"guard_fx{yy:.1f}{zz:.2f}"), 0.03, (x1 + 0.012, yy, zz),
                     (1, 0, 0), "bolt", pv)
    # support struts from guard to the countershaft housing / floor
    rig.box(N("guard_strut"), (0.40, 0.06, 0.06), (x0 - 0.20, d * 0.55, z - 0.30),
            "graphite_paint", pv, bevel=0.006)

    # drive motor on its pedestal, behind (+Y local) the countershaft
    ym, rm = d, 0.25
    rig.cyl(N("motor_body"), rm, 0.44, (1.38, ym, z), "graphite_paint", pv, axis="X",
            verts=48, bevel=0.006)
    for k in range(18):
        a = 2 * math.pi * k / 18
        if abs(math.sin(a) + 1) < 0.15:
            continue
        rig.box(N(f"motor_fin{k:02d}"), (0.40, 0.012, 0.04),
                (1.38, ym + (rm + 0.015) * math.cos(a), z + (rm + 0.015) * math.sin(a)),
                "graphite_paint", pv, rot=(a - math.pi / 2, 0, 0), bevel=0.0)
    rig.cyl(N("motor_flange"), rm + 0.02, 0.03, (1.615, ym, z), "steel_machined",
            pv, axis="X", verts=48, bevel=0.004)
    rig.lathe(N("motor_fan"),
              [(0, 1.08), (0.12, 1.08), (0.20, 1.095), (0.235, 1.12), (0.235, 1.16),
               (0, 1.16)],
              (0, ym, z), "steel_dark", pv, segments=48, bevel=0.004, axis="X")
    rig.box(N("motor_tbox"), (0.18, 0.16, 0.10), (1.40, ym, z + rm + 0.06),
            "graphite_paint", pv, bevel=0.01)
    rig.box(N("motor_tlid"), (0.19, 0.17, 0.015), (1.40, ym, z + rm + 0.115),
            "steel_dark", pv, bevel=0.004)
    sweep("motor_conduit", catmull([(1.40, ym + 0.08, z + rm + 0.06),
                                    (1.40, ym + 0.22, z + rm + 0.04),
                                    (1.40, ym + 0.32, z - 0.10),
                                    (1.40, ym + 0.33, 0.02)], 8),
          0.022, "rubber", pv, seg=12)
    for s in (-1, 1):
        rig.box(N(f"motor_foot{s:+d}"), (0.36, 0.08, 0.10),
                (1.38, ym + s * 0.17, z - rm + 0.01), "graphite_paint", pv,
                bevel=0.006)
    zt = z - rm - 0.04
    rig.box(N("motor_plate"), (0.50, 0.50, 0.03), (1.38, ym, zt + 0.015),
            "steel_dark", pv, bevel=0.005)
    rig.box(N("motor_ped"), (0.44, 0.42, zt - 0.03), (1.38, ym, (zt - 0.03) / 2 + 0.03),
            "graphite_paint", pv, bevel=0.01)
    rig.box(N("motor_pad"), (0.56, 0.54, 0.03), (1.38, ym, 0.015), "graphite_paint",
            pv, bevel=0.005)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rig.hex_bolt(N(f"motor_fb{sx:+d}{sy:+d}"), 0.035,
                         (1.38 + sx * 0.15, ym + sy * 0.17, zt + 0.03), (0, 0, 1),
                         "bolt", pv)
            rig.hex_bolt(N(f"motor_ab{sx:+d}{sy:+d}"), 0.04,
                         (1.38 + sx * 0.245, ym + sy * 0.235, 0.03), (0, 0, 1),
                         "bolt", pv)


def build():
    root = rig.new_root(SLUG)
    build_skid(root)
    build_main_frame(root)
    build_cylinders(root)
    build_adjustment(root)
    build_top(root)
    build_drive(root)
    root["cam_el"] = 20.0
    root["cam_fill"] = 1.08
    root["cam_target_z"] = 0.46
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
