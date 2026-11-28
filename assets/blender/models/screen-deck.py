"""Crusher Life: double-deck inclined vibrating screen (circular motion).

Real-scale ~5 m x 2.3 m x 2.7 m. Long axis along X, inclined 18 deg with the
feed end (-X) high and the open discharge end (+X) low, facing the default
three-quarter camera. Vibrating body (side plates, flanged cross tubes, two
decks of modular cobalt polyurethane panels, feed box, discharge lips,
unbalanced-shaft exciter) sits on 8 cobalt coil springs on a static graphite
support frame. V-belt drive from a floor-mounted motor under a cobalt guard.
"""
import sys
import math
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import rig  # noqa: E402

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

SLUG = "screen-deck"

THETA = math.radians(18.0)       # deck inclination
LB = 4.8                         # body length along the deck
HS = 0.76                        # side plate height (straight section)
YP = 0.95                        # side plate centre plane |y|
TP = 0.02                        # side plate thickness
YO = YP + TP / 2                 # outer face |y|
YI = YP - TP / 2                 # inner face |y|
TZ = 1.192                       # body origin height (bottom-centre of plates)

# top deck (square apertures) and lower deck (slots), body-local z of top face
D1_TOP, D1_T = 0.54, 0.05
D2_TOP, D2_T = 0.22, 0.04
PX, PY = 0.61, 0.305             # panel size along x / across y
N_ALONG = 7
X_PAN0 = LB / 2 - 0.01 - N_ALONG * PX     # first panel seam (feed side)
SEAMS = [X_PAN0 + k * PX for k in range(N_ALONG + 1)]
TUBE_X = SEAMS[1:7]
EXC_X = (SEAMS[3] + SEAMS[4]) / 2
EXC_Z = 0.33
T1_Z, T1_R = 0.345, 0.075        # top-deck cross tubes
T2_Z, T2_R = 0.075, 0.055        # lower-deck cross tubes
SPRING_X = 2.0                   # |x| of spring brackets (body local)
SPRING_ZL = 0.14                 # body-local z of bracket attachment
SPRING_H = 0.34
SPRING_Y = YO + 0.15
FB_H = 0.10                      # feed box rise above the side plates
XF1 = X_PAN0 + 0.10              # feed box step (top edge)
XF0 = X_PAN0 - 0.05


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def body_to_world(x, z):
    c, s = math.cos(THETA), math.sin(THETA)
    return (x * c + z * s, TZ - x * s + z * c)


def obj(name, bm, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.004,
        segments=2, angle=30.0, smooth=35.0):
    ob = rig._mesh_obj(name, bm, material, parent, loc, rot, smooth)
    return rig.finish(ob, bevel, segments, angle)


def add_box(bm, c, s, mtx=None):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(s), verts=r["verts"])
    bmesh.ops.translate(bm, vec=Vector(c), verts=r["verts"])
    if mtx is not None:
        bmesh.ops.transform(bm, matrix=mtx, verts=r["verts"])
    return r["verts"]


def add_lathe(bm, profile, mtx, segs=16):
    """Revolve [(r, z)...] about local Z, transform by mtx, into bm."""
    rings = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new(mtx @ Vector((r * ca, r * sa, z))) for (r, z) in profile])
    n = len(profile)
    new = []
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(n - 1):
            vs = [r0[j], r1[j], r1[j + 1], r0[j + 1]]
            if r0[j].co == r1[j].co:
                vs = [r0[j], r1[j + 1], r0[j + 1]]
            elif r0[j + 1].co == r1[j + 1].co:
                vs = [r0[j], r1[j], r0[j + 1]]
            try:
                new.append(bm.faces.new(vs))
            except ValueError:
                pass
    return new


def frame_to(pos, normal):
    """Matrix placing local +Z along normal at pos."""
    q = Vector((0, 0, 1)).rotation_difference(Vector(normal).normalized())
    return Matrix.Translation(Vector(pos)) @ q.to_matrix().to_4x4()


def prism(name, pts, axis, d0, d1, material, parent, loc=(0, 0, 0), bevel=0.004):
    """Extrude a 2D polygon. axis 'Y': pts are (x, z), extruded y d0..d1.
    axis 'X': pts are (y, z), extruded x d0..d1. axis 'Z': (x, y)."""
    bm = bmesh.new()

    def P(u, v, d):
        if axis == "Y":
            return (u, d, v)
        if axis == "X":
            return (d, u, v)
        return (u, v, d)
    v0 = [bm.verts.new(P(u, v, d0)) for (u, v) in pts]
    v1 = [bm.verts.new(P(u, v, d1)) for (u, v) in pts]
    bm.faces.new(v0)
    bm.faces.new(v1[::-1])
    n = len(pts)
    for k in range(n):
        a, b = k, (k + 1) % n
        bm.faces.new((v0[a], v1[a], v1[b], v0[b]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, material, parent, loc, bevel=bevel)


def stadium(c0, r0, c1, r1, n=20):
    """Outline (2D) of the convex hull of two circles."""
    (x0, y0), (x1, y1) = c0, c1
    dx, dy = x1 - x0, y1 - y0
    d = math.hypot(dx, dy)
    base = math.atan2(dy, dx)
    phi = math.acos((r0 - r1) / d)
    pts = []
    for i in range(n + 1):
        a = base + phi + (2 * math.pi - 2 * phi) * i / n
        pts.append((x0 + r0 * math.cos(a), y0 + r0 * math.sin(a)))
    for i in range(n + 1):
        a = base - phi + 2 * phi * i / n
        pts.append((x1 + r1 * math.cos(a), y1 + r1 * math.sin(a)))
    return pts


# ---- aperture panels -------------------------------------------------------
def breakpoints(size, n, hole, web):
    inner = n * hole + (n - 1) * web
    m = (size - inner) / 2
    xs = [-size / 2, -size / 2 + m]
    for i in range(n):
        xs.append(xs[-1] + hole)
        if i < n - 1:
            xs.append(xs[-1] + web)
    xs.append(size / 2)
    return xs


def bottom_breaks(xs, taper):
    out = list(xs)
    for k in range(1, len(xs) - 1):
        out[k] = xs[k] - taper if k % 2 == 1 else xs[k] + taper
    return out


def add_aperture_plate(bm, xs, ys, z_top, z_bot, taper, off=(0, 0)):
    xb, yb = bottom_breaks(xs, taper), bottom_breaks(ys, taper)
    ox, oy = off
    nxc, nyc = len(xs) - 1, len(ys) - 1
    vt = [[bm.verts.new((ox + xs[i], oy + ys[j], z_top)) for j in range(nyc + 1)]
          for i in range(nxc + 1)]
    vb = [[bm.verts.new((ox + xb[i], oy + yb[j], z_bot)) for j in range(nyc + 1)]
          for i in range(nxc + 1)]

    def hole(i, j):
        if i < 0 or j < 0 or i >= nxc or j >= nyc:
            return True
        return i % 2 == 1 and j % 2 == 1

    for i in range(nxc):
        for j in range(nyc):
            if hole(i, j):
                continue
            bm.faces.new((vt[i][j], vt[i + 1][j], vt[i + 1][j + 1], vt[i][j + 1]))
            bm.faces.new((vb[i][j], vb[i][j + 1], vb[i + 1][j + 1], vb[i + 1][j]))
            if hole(i + 1, j):
                bm.faces.new((vb[i + 1][j], vb[i + 1][j + 1], vt[i + 1][j + 1], vt[i + 1][j]))
            if hole(i - 1, j):
                bm.faces.new((vb[i][j + 1], vb[i][j], vt[i][j], vt[i][j + 1]))
            if hole(i, j + 1):
                bm.faces.new((vb[i + 1][j + 1], vb[i][j + 1], vt[i][j + 1], vt[i + 1][j + 1]))
            if hole(i, j - 1):
                bm.faces.new((vb[i][j], vb[i + 1][j], vt[i + 1][j], vt[i][j]))


def deck_media(name, parent, z_top, t, nx, ny, hx, hy, wx, wy, taper, x0, n_along,
               n_across=6, gap=0.005):
    xs = breakpoints(PX - gap, nx, hx, wx)
    ys = breakpoints(PY - gap, ny, hy, wy)
    bm = bmesh.new()
    y0 = -n_across * PY / 2
    for i in range(n_along):
        for j in range(n_across):
            add_aperture_plate(bm, xs, ys, z_top, z_top - t, taper,
                               (x0 + (i + 0.5) * PX, y0 + (j + 0.5) * PY))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, "cobalt_poly", parent, bevel=0.003, segments=1)


# ---- fasteners -------------------------------------------------------------
HUCK = [(0.0, 0.030), (0.008, 0.028), (0.013, 0.022), (0.0145, 0.014),
        (0.011, 0.012), (0.011, 0.006), (0.019, 0.006), (0.019, 0.0)]


def huck_bolts(name, placements, parent, scale=1.0, material="bolt"):
    """placements: list of (pos, normal). One merged mesh."""
    prof = [(r * scale, z * scale) for (r, z) in HUCK]
    bm = bmesh.new()
    for pos, nrm in placements:
        add_lathe(bm, prof, frame_to(pos, nrm), segs=10)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    return obj(name, bm, material, parent, bevel=0.0, smooth=50)


def hex_nuts(name, placements, parent, size=0.03, material="bolt"):
    bm = bmesh.new()
    h = size * 0.6
    for pos, nrm in placements:
        m = frame_to(pos, nrm)
        prof = [(0, h + 0.006), (size * 0.25, h + 0.006), (size * 0.25, h),
                (size * 0.577, h), (size * 0.577, 0.004), (size * 0.85, 0.004),
                (size * 0.85, 0.0)]
        add_lathe(bm, prof[:4] + [(size * 0.577, 0.004)], m, segs=6)
        add_lathe(bm, [(size * 0.5, 0.004), (size * 0.85, 0.004), (size * 0.85, 0.0),
                       (0, 0.0)], m, segs=16)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    return obj(name, bm, material, parent, bevel=0.0, smooth=40)


# ---- spring ----------------------------------------------------------------
def helix_spring(name, R, rw, H, turns, parent, loc, material="cobalt_paint",
                 per_turn=28, ring=10, dead=0.85):
    """Compression spring with closed (dead) end coils, z from 0 to H."""
    bm = bmesh.new()
    n = int(turns * per_turn)
    act = turns - 2 * dead
    z0, z1 = rw, H - rw
    p_dead = 2.05 * rw
    p_act = (z1 - z0 - 2 * dead * p_dead) / act

    def zf(u):
        if u < dead:
            return z0 + u * p_dead
        if u > turns - dead:
            return z1 - (turns - u) * p_dead
        return z0 + dead * p_dead + (u - dead) * p_act

    rings = []
    for k in range(n + 1):
        u = turns * k / n
        a = 2 * math.pi * u
        c = Vector((R * math.cos(a), R * math.sin(a), zf(u)))
        u2 = min(turns, u + 1e-3)
        a2 = 2 * math.pi * u2
        c2 = Vector((R * math.cos(a2), R * math.sin(a2), zf(u2)))
        tng = (c2 - c).normalized() if u2 > u else rings_t
        rings_t = tng
        nrm = Vector((-math.cos(a), -math.sin(a), 0))
        nrm = (nrm - tng * nrm.dot(tng)).normalized()
        bnm = tng.cross(nrm)
        rings.append([bm.verts.new(c + rw * (math.cos(2 * math.pi * i / ring) * nrm +
                                             math.sin(2 * math.pi * i / ring) * bnm))
                      for i in range(ring)])
    for k in range(n):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(ring):
            bm.faces.new((r0[i], r0[(i + 1) % ring], r1[(i + 1) % ring], r1[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, material, parent, loc, bevel=0.0, smooth=60)


# --------------------------------------------------------------------------
# vibrating body (built in body-local coords on a tilted empty)
# --------------------------------------------------------------------------
def build_body(root):
    body = bpy.data.objects.new(f"{SLUG}_body", None)
    rig.link(body, root)
    body.location = (0, 0, TZ)
    body.rotation_euler = (0, THETA, 0)
    L2 = LB / 2

    # ---- side plates (profile: taller feed box section, chamfered discharge)
    prof = [(-L2, 0.0), (L2, 0.0), (L2, 0.66), (L2 - 0.2, HS), (XF1, HS),
            (XF0, HS + FB_H), (-L2, HS + FB_H)]
    huck = {1: [], -1: []}
    for s in (-1, 1):
        tag = "L" if s < 0 else "R"
        prism(f"{SLUG}_side{tag}", prof, "Y", s * YI, s * YO, "carbon_paint", body,
              bevel=0.006)
        yo = s * YO
        # top flange angle (outward) along the straight top edge
        rig.box(f"{SLUG}_topflange{tag}", (L2 - 0.2 - XF1, 0.09, 0.014),
                ((XF1 + L2 - 0.2) / 2, s * (YO + 0.045), HS - 0.007), "carbon_paint",
                body, bevel=0.003)
        rig.box(f"{SLUG}_topflangeF{tag}", (XF0 + L2, 0.09, 0.014),
                ((-L2 + XF0) / 2, s * (YO + 0.045), HS + FB_H - 0.007), "carbon_paint",
                body, bevel=0.003)
        # bottom flange angle full length
        rig.box(f"{SLUG}_botflange{tag}", (LB, 0.10, 0.016),
                (0, s * (YO + 0.05), 0.008), "carbon_paint", body, bevel=0.003)
        # horizontal stiffener band at deck level (outer face)
        rig.box(f"{SLUG}_band{tag}", (LB - 0.06, 0.012, 0.12),
                (0, s * (YO + 0.006), D1_TOP + 0.02), "graphite_paint", body, bevel=0.003)
        for x in range(-21, 22):
            xx = x * 0.105
            if abs(xx) > L2 - 0.06:
                continue
            for zz in (D1_TOP - 0.015, D1_TOP + 0.055):
                huck[s].append(((xx, s * (YO + 0.012), zz), (0, s, 0)))
            if xx > XF1 + 0.02 and xx < L2 - 0.25:
                huck[s].append(((xx, s * (YO + 0.0), HS - 0.04), (0, s, 0)))
            huck[s].append(((xx, s * YO, 0.04), (0, s, 0)))
        # vertical stiffener angles between cross tubes
        for k, x in enumerate([(XF0 - L2) / 2] + [(TUBE_X[i] + TUBE_X[i + 1]) / 2 for i in (0, 1, 3, 4)]):
            if abs(x - EXC_X) < 0.4:
                continue
            ztop = HS + FB_H if x < XF0 else HS
            h = ztop - 0.016 - 0.014
            rig.box(f"{SLUG}_vstiff{tag}{k}", (0.012, 0.085, h),
                    (x, s * (YO + 0.0425), 0.016 + h / 2), "carbon_paint", body, bevel=0.003)
            rig.box(f"{SLUG}_vstiffF{tag}{k}", (0.10, 0.012, h),
                    (x, s * (YO + 0.085), 0.016 + h / 2), "carbon_paint", body, bevel=0.003)
            for zz in [0.1 + 0.11 * i for i in range(7)]:
                if zz < ztop - 0.05 and abs(zz - D1_TOP - 0.02) > 0.09:
                    for dx in (-0.035, 0.035):
                        huck[s].append(((x + dx, s * YO, zz), (0, s, 0)))
        # cross-tube flanges on the outside with bolt circles
        for i, x in enumerate(TUBE_X):
            rig.tube(f"{SLUG}_tfl{tag}{i}", 0.15, T1_R - 0.005, 0.028,
                     (x, s * (YO + 0.014), T1_Z), "steel_brushed", body, axis="Y",
                     segments=48, bevel=0.003)
            rig.cyl(f"{SLUG}_tcap{tag}{i}", T1_R + 0.004, 0.012,
                    (x, s * (YO + 0.034), T1_Z), "steel_dark", body, axis="Y", verts=40)
            for b in range(8):
                a = 2 * math.pi * (b + 0.5) / 8
                huck[s].append(((x + 0.118 * math.cos(a), s * (YO + 0.028),
                                 T1_Z + 0.118 * math.sin(a)), (0, s, 0)))
            # lower deck tube flange
            rig.tube(f"{SLUG}_tfl2{tag}{i}", 0.105, T2_R - 0.004, 0.022,
                     (x, s * (YO + 0.011), T2_Z + 0.02), "steel_brushed", body, axis="Y",
                     segments=40, bevel=0.003)
            for b in range(6):
                a = 2 * math.pi * (b + 0.5) / 6
                huck[s].append(((x + 0.082 * math.cos(a), s * (YO + 0.022),
                                 T2_Z + 0.02 + 0.082 * math.sin(a)), (0, s, 0)))

    for s in (-1, 1):
        huck_bolts(f"{SLUG}_huck{'L' if s < 0 else 'R'}", huck[s], body)

    # ---- cross tubes through both side plates
    for i, x in enumerate(TUBE_X):
        rig.cyl(f"{SLUG}_tube{i}", T1_R, 2 * YO, (x, 0, T1_Z), "graphite_paint", body,
                axis="Y", verts=40)
        rig.cyl(f"{SLUG}_tube2_{i}", T2_R, 2 * YO, (x, 0, T2_Z + 0.02), "graphite_paint",
                body, axis="Y", verts=32)
    # discharge end cross beam (box section) under the lower deck lip
    rig.box(f"{SLUG}_dbeam", (0.16, 2 * YI, 0.12), (LB / 2 - 0.09, 0, 0.07), "graphite_paint",
            body, bevel=0.004)

    # ---- stringers under each deck (at the longitudinal panel seams)
    for j in range(7):
        y = -3 * PY + j * PY
        y = max(-YI + 0.025, min(YI - 0.025, y))
        x0, x1 = SEAMS[0], SEAMS[-1]
        rig.box(f"{SLUG}_str1_{j}", (x1 - x0, 0.05, (D1_TOP - D1_T) - (T1_Z + T1_R)),
                ((x0 + x1) / 2, y, ((D1_TOP - D1_T) + (T1_Z + T1_R)) / 2), "steel_dark",
                body, bevel=0.003)
        rig.box(f"{SLUG}_str2_{j}", (x1 - x0, 0.04, (D2_TOP - D2_T) - (T2_Z + 0.02 + T2_R)),
                ((x0 + x1) / 2, y, ((D2_TOP - D2_T) + (T2_Z + 0.02 + T2_R)) / 2),
                "steel_dark", body, bevel=0.003)

    # ---- screen media
    deck_media(f"{SLUG}_deck1", body, D1_TOP, D1_T, 7, 3, 0.058, 0.058, 0.022, 0.024,
               0.006, SEAMS[0], N_ALONG)
    deck_media(f"{SLUG}_deck2", body, D2_TOP, D2_T, 4, 6, 0.115, 0.022, 0.028, 0.018,
               0.004, SEAMS[0], N_ALONG)
    # side hold-down rails + rubber side liners above the top deck
    for s in (-1, 1):
        tag = "L" if s < 0 else "R"
        rig.box(f"{SLUG}_rail{tag}", (SEAMS[-1] - SEAMS[0], 0.05, 0.03),
                ((SEAMS[0] + SEAMS[-1]) / 2, s * (YI - 0.025), D1_TOP + 0.015), "steel_dark",
                body, bevel=0.004)
        rig.box(f"{SLUG}_liner{tag}", (SEAMS[-1] - SEAMS[0] + 0.3, 0.016, HS - D1_TOP - 0.06),
                ((SEAMS[0] + SEAMS[-1]) / 2 - 0.15, s * (YI - 0.008),
                 (HS + D1_TOP) / 2), "rubber", body, bevel=0.003)
        rig.box(f"{SLUG}_rail2{tag}", (SEAMS[-1] - SEAMS[0], 0.04, 0.024),
                ((SEAMS[0] + SEAMS[-1]) / 2, s * (YI - 0.02), D2_TOP + 0.012), "steel_dark",
                body, bevel=0.003)
        # rail clamp bolts
        hex_nuts(f"{SLUG}_railnuts{tag}",
                 [((x, s * (YI - 0.025), D1_TOP + 0.03), (0, 0, 1))
                  for x in [SEAMS[0] + 0.15 + 0.305 * k for k in range(14)]], body, 0.024)
    # cross hold-down bars over the transverse panel seams (top deck)
    for k in range(1, N_ALONG):
        rig.box(f"{SLUG}_xbar{k}", (0.03, 2 * YI - 0.1, 0.012),
                (SEAMS[k], 0, D1_TOP + 0.006), "steel_dark", body, bevel=0.002)

    # ---- feed box: back plate, feed plate with bolted wear liners
    xb = -L2 + 0.0125
    rig.box(f"{SLUG}_back", (0.025, 2 * YO + 0.02, HS + FB_H), (xb, 0, (HS + FB_H) / 2),
            "carbon_paint", body, bevel=0.005)
    for k, zz in enumerate((0.3, 0.62)):
        rig.box(f"{SLUG}_backst{k}", (0.09, 2 * YO, 0.014), (xb - 0.045, 0, zz),
                "carbon_paint", body, bevel=0.003)
    huck_bolts(f"{SLUG}_huckB", [((-L2, y, z), (-1, 0, 0))
                                 for y in [-0.85 + 0.17 * i for i in range(11)]
                                 for z in (0.12, 0.45, 0.80)], body)
    fp0 = -L2 + 0.025
    rig.box(f"{SLUG}_feedplate", (SEAMS[0] - fp0, 2 * YI, 0.03),
            ((fp0 + SEAMS[0]) / 2, 0, D1_TOP - 0.015), "steel_dark", body, bevel=0.003)
    for i in range(3):
        rig.box(f"{SLUG}_wear{i}", (SEAMS[0] - fp0 - 0.04, 0.56, 0.02),
                ((fp0 + SEAMS[0]) / 2, (i - 1) * 0.6, D1_TOP + 0.01), "steel_dark", body,
                bevel=0.003)
    hex_nuts(f"{SLUG}_wearnuts", [((x, (i - 1) * 0.6 + dy, D1_TOP + 0.02), (0, 0, 1))
                                  for i in range(3) for dy in (-0.2, 0.2)
                                  for x in (fp0 + 0.07, SEAMS[0] - 0.07)], body, 0.028)
    # lower feed plate under the top feed plate (blank start of deck 2)
    rig.box(f"{SLUG}_feedplate2", (SEAMS[0] - fp0, 2 * YI, 0.02),
            ((fp0 + SEAMS[0]) / 2, 0, D2_TOP - 0.01), "steel_dark", body, bevel=0.003)

    # ---- discharge lips (bent plates past the end of the side plates)
    for k, (zt, ln, th) in enumerate(((D1_TOP, 0.20, 0.022), (D2_TOP, 0.30, 0.02))):
        x0 = SEAMS[-1] - 0.002
        pts = [(x0, zt - th), (x0, zt), (x0 + ln * 0.35, zt),
               (x0 + ln, zt - ln * 0.65 * math.tan(math.radians(14))),
               (x0 + ln, zt - th - ln * 0.65 * math.tan(math.radians(14))),
               (x0 + ln * 0.35, zt - th)]
        prism(f"{SLUG}_lip{k}", pts, "Y", -YI, YI, "steel_dark", body, bevel=0.003)

    # ---- exciter: shaft tube across + unbalanced-mass housings both sides
    rig.cyl(f"{SLUG}_exc_tube", 0.09, 2 * YO, (EXC_X, 0, EXC_Z), "steel_brushed", body,
            axis="Y", verts=48)
    for s in (-1, 1):
        tag = "L" if s < 0 else "R"
        prof = [(0.0, 0.0), (0.34, 0.0), (0.34, 0.035), (0.30, 0.04), (0.30, 0.21),
                (0.27, 0.235), (0.20, 0.24), (0.19, 0.27), (0.12, 0.275),
                (0.11, 0.31), (0.0, 0.31)]
        if s < 0:
            prof = [(r, -z) for (r, z) in prof][::-1]
        rig.lathe(f"{SLUG}_exc{tag}", prof, (EXC_X, s * YO, EXC_Z), "carbon_paint", body,
                  segments=64, bevel=0.004, axis="Y")
        # machined bearing cap + bolt rings
        rig.lathe(f"{SLUG}_excap{tag}", [(0.0, 0.0), (0.19, 0.0), (0.19, 0.012),
                                         (0.0, 0.012)] if s > 0 else
                  [(0.0, -0.012), (0.19, -0.012), (0.19, 0.0), (0.0, 0.0)],
                  (EXC_X, s * (YO + 0.235), EXC_Z), "steel_machined", body, segments=64,
                  bevel=0.002, axis="Y")
        pl = []
        for b in range(16):
            a = 2 * math.pi * b / 16
            pl.append(((EXC_X + 0.32 * math.cos(a), s * (YO + 0.035),
                        EXC_Z + 0.32 * math.sin(a)), (0, s, 0)))
        for b in range(10):
            a = 2 * math.pi * b / 10
            pl.append(((EXC_X + 0.155 * math.cos(a), s * (YO + 0.247),
                        EXC_Z + 0.155 * math.sin(a)), (0, s, 0)))
        hex_nuts(f"{SLUG}_excnuts{tag}", pl, body, 0.026)
        # breather / lube nipples on top
        rig.cyl(f"{SLUG}_lube{tag}", 0.015, 0.06, (EXC_X, s * (YO + 0.12), EXC_Z + 0.32),
                "steel_machined", body, verts=12, bevel=0.002)
    # pulley on the drive (-Y) side, beyond the housing
    yp = -(YO + 0.31 + 0.07)
    return body, yp


# --------------------------------------------------------------------------
# static support frame, springs and drive (world coords)
# --------------------------------------------------------------------------
def build_base(root):
    c, s_ = math.cos(THETA), math.sin(THETA)
    cols = []
    for sx in (-1, 1):            # -1 feed (high) end, +1 discharge (low) end
        xb, zb = body_to_world(sx * SPRING_X, SPRING_ZL)
        for sy in (-1, 1):
            tag = f"{'F' if sx < 0 else 'D'}{'L' if sy < 0 else 'R'}"
            y_in = sy * YO
            # spring bracket: world-horizontal plate welded to the side plate
            bw, bt = 0.56, 0.035
            rig.box(f"{SLUG}_brk{tag}", (bw, 0.30, bt), (xb, sy * (YO + 0.15), zb),
                    "carbon_paint", root, bevel=0.004)
            for gx in (-0.17, 0.17):
                pts = [(y_in, zb + bt / 2), (sy * (YO + 0.29), zb + bt / 2),
                       (y_in, zb + bt / 2 + 0.26)]
                if sy < 0:
                    pts = pts[::-1]
                prism(f"{SLUG}_gus{tag}{gx > 0}", pts, "X", xb + gx - 0.008, xb + gx + 0.008,
                      "carbon_paint", root, bevel=0.003)
            # springs (pair) with machined seats
            z_top = zb - bt / 2
            z_spr = z_top - 0.02 - SPRING_H
            for k, dx in enumerate((-0.13, 0.13)):
                p = (xb + dx, sy * SPRING_Y)
                rig.cyl(f"{SLUG}_seatT{tag}{k}", 0.125, 0.02, (p[0], p[1], z_top - 0.01),
                        "steel_machined", root, verts=40, bevel=0.002)
                rig.cyl(f"{SLUG}_spigT{tag}{k}", 0.07, 0.06, (p[0], p[1], z_top - 0.05),
                        "steel_dark", root, verts=32, bevel=0.003)
                helix_spring(f"{SLUG}_spring{tag}{k}", 0.098, 0.021, SPRING_H, 6.0, root,
                             (p[0], p[1], z_spr))
                rig.cyl(f"{SLUG}_seatB{tag}{k}", 0.125, 0.02, (p[0], p[1], z_spr - 0.01),
                        "steel_machined", root, verts=40, bevel=0.002)
                rig.cyl(f"{SLUG}_spigB{tag}{k}", 0.07, 0.06, (p[0], p[1], z_spr + 0.03),
                        "steel_dark", root, verts=32, bevel=0.003)
            # column: cap plate, square hollow section, base plate, anchors
            z_cap = z_spr - 0.02
            rig.box(f"{SLUG}_cap{tag}", (0.62, 0.34, 0.03), (xb, sy * SPRING_Y, z_cap - 0.015),
                    "graphite_paint", root, bevel=0.004)
            h = z_cap - 0.03 - 0.025
            rig.box(f"{SLUG}_col{tag}", (0.26, 0.26, h), (xb, sy * SPRING_Y, 0.025 + h / 2),
                    "graphite_paint", root, bevel=0.006)
            rig.box(f"{SLUG}_foot{tag}", (0.46, 0.46, 0.025), (xb, sy * SPRING_Y, 0.0125),
                    "steel_dark", root, bevel=0.003)
            hex_nuts(f"{SLUG}_anch{tag}", [((xb + ax * 0.18, sy * SPRING_Y + ay * 0.18, 0.025),
                                            (0, 0, 1)) for ax in (-1, 1) for ay in (-1, 1)],
                     root, 0.034)
            cols.append((tag, xb, sy * SPRING_Y, z_cap, h))
            # knee gussets on X faces of the column
            for gx in (-1, 1):
                x_face = xb + gx * 0.13
                pts = [(x_face, z_cap - 0.03), (x_face + gx * 0.16, z_cap - 0.03),
                       (x_face, z_cap - 0.03 - 0.2)]
                if gx < 0:
                    pts = pts[::-1]
                prism(f"{SLUG}_kg{tag}{gx}", pts, "Y", sy * SPRING_Y - 0.008,
                      sy * SPRING_Y + 0.008, "graphite_paint", root, bevel=0.003)
    # longitudinal ties + cross ties + bracing
    xf = [c_[1] for c_ in cols if c_[0].startswith("F")][0]
    xd = [c_[1] for c_ in cols if c_[0].startswith("D")][0]
    for sy in (-1, 1):
        tag = "L" if sy < 0 else "R"
        rig.box(f"{SLUG}_tie{tag}", (xd - xf - 0.26, 0.16, 0.16),
                ((xf + xd) / 2, sy * SPRING_Y, 0.18), "graphite_paint", root, bevel=0.005)
    zf_cap = [c_[3] for c_ in cols if c_[0].startswith("F")][0]
    for sy in (-1, 1):
        # knee brace: tall feed column down to the tie beam
        p0 = Vector((xf + 0.13, zf_cap - 0.55))
        p1 = Vector((xf + 1.0, 0.26))
        d = p1 - p0
        rig.box(f"{SLUG}_knee{sy}", (d.length + 0.05, 0.10, 0.10),
                (((p0 + p1) / 2).x, sy * SPRING_Y, ((p0 + p1) / 2).y), "graphite_paint",
                root, rot=(0, -math.atan2(d.y, d.x), 0), bevel=0.004)
    for sx, xx in (("F", xf), ("D", xd)):
        rig.box(f"{SLUG}_xtie{sx}", (0.16, 2 * SPRING_Y - 0.26, 0.16), (xx, 0, 0.18),
                "graphite_paint", root, bevel=0.005)
    # high-end cross beam near the top of the tall columns
    rig.box(f"{SLUG}_xtopF", (0.16, 2 * SPRING_Y - 0.26, 0.18), (xf, 0, zf_cap - 0.35),
            "graphite_paint", root, bevel=0.005)
    # X-bracing between tall columns (flat bars)
    for k, sgn in enumerate((-1, 1)):
        za, zb_ = 0.28, zf_cap - 0.46
        ya_ = -SPRING_Y + 0.13
        yb_ = SPRING_Y - 0.13
        L = math.hypot(yb_ - ya_, zb_ - za)
        ang = math.atan2(zb_ - za, yb_ - ya_) * sgn
        rig.box(f"{SLUG}_xbr{k}", (0.016 + 0.004 * k, L, 0.10), (xf + (k - 0.5) * 0.06, 0,
                                                                  (za + zb_) / 2),
                "graphite_paint", root, rot=(ang, 0, 0), bevel=0.003)
    return cols


def build_drive(root, body, yp):
    # exciter centre in world
    ex, ez = body_to_world(EXC_X, EXC_Z)
    # pulley on exciter shaft (drive side)
    yprim = yp
    rig.lathe(f"{SLUG}_pulleyE", [(0.0, -0.06), (0.21, -0.06), (0.21, 0.06), (0.0, 0.06)],
              (ex, yprim, ez), "steel_dark", root, segments=48, bevel=0.003, axis="Y")
    # motor tucked under the body on a slide base carried by the frame tie
    rm = 0.17
    zb0 = 0.26                     # top of the longitudinal tie beam
    mz = zb0 + 0.05 + 0.02 + 0.06 + rm
    mx = ex + 0.50
    ym0 = yprim + 0.12             # motor drive-end flange plane
    rig.lathe(f"{SLUG}_pulleyM", [(0.0, -0.05), (0.11, -0.05), (0.11, 0.05), (0.0, 0.05)],
              (mx, yprim, mz), "steel_dark", root, segments=40, bevel=0.003, axis="Y")
    rig.cyl(f"{SLUG}_mshaft", 0.03, abs(ym0 - yprim) + 0.04, (mx, (ym0 + yprim) / 2, mz),
            "steel_machined", root, axis="Y", verts=20)
    # motor body: finned frame (extends +Y, under the screen)
    prof = [(0.0, 0.0), (0.12, 0.0), (0.15, 0.02), (rm, 0.02), (rm, 0.05)]
    nf = 11
    for i in range(nf):
        z0 = 0.05 + i * 0.04
        prof += [(rm, z0), (rm + 0.022, z0 + 0.004), (rm + 0.022, z0 + 0.02), (rm, z0 + 0.024)]
    zt = 0.05 + nf * 0.04
    prof += [(rm, zt + 0.01), (rm - 0.01, zt + 0.03), (0.15, zt + 0.12), (0.0, zt + 0.13)]
    rig.lathe(f"{SLUG}_motor", prof, (mx, ym0, mz), "carbon_paint", root, segments=56,
              bevel=0.0, axis="Y")
    ylen = zt + 0.13
    # terminal box on the side
    rig.box(f"{SLUG}_mterm", (0.10, 0.20, 0.16), (mx + rm + 0.07, ym0 + 0.22, mz),
            "carbon_paint", root, bevel=0.006)
    # feet, slide rails, base plate on the tie beam + inner pedestal
    yc = ym0 + ylen / 2
    for k in (-1, 1):
        hf = mz - rm + 0.03 - (zb0 + 0.07)
        rig.box(f"{SLUG}_mfoot{k}", (0.05, ylen * 0.6, hf),
                (mx + k * 0.15, yc, zb0 + 0.07 + hf / 2), "carbon_paint", root, bevel=0.003)
        rig.box(f"{SLUG}_mrail{k}", (0.09, ylen * 0.8, 0.02), (mx + k * 0.15, yc, zb0 + 0.06),
                "steel_dark", root, bevel=0.002)
    yb0, yb1 = yprim - 0.07, ym0 + ylen + 0.04
    rig.box(f"{SLUG}_mbase", (0.56, yb1 - yb0, 0.05), (mx, (yb0 + yb1) / 2, zb0 + 0.025),
            "graphite_paint", root, bevel=0.004)
    rig.box(f"{SLUG}_mped", (0.30, 0.16, zb0), (mx, yb1 - 0.12, zb0 / 2), "graphite_paint",
            root, bevel=0.004)
    rig.box(f"{SLUG}_mpedf", (0.40, 0.26, 0.02), (mx, yb1 - 0.12, 0.01), "steel_dark",
            root, bevel=0.002)
    hex_nuts(f"{SLUG}_mnuts", [((mx + kx * 0.15, yc + ky * ylen * 0.22, zb0 + 0.07), (0, 0, 1))
                               for kx in (-1, 1) for ky in (-1, 1)], root, 0.03)
    # tensioning screw block
    rig.box(f"{SLUG}_mtens", (0.06, 0.08, 0.08), (mx - 0.26, ym0 + 0.05, zb0 + 0.09),
            "steel_dark", root, bevel=0.003)
    # belt guard (cobalt): stadium prism around both pulleys in the XZ plane
    pts = stadium((ex, ez), 0.29, (mx, mz), 0.19, n=18)
    gy0, gy1 = yprim + 0.09, yprim - 0.09
    prism(f"{SLUG}_guard", pts, "Y", gy0, gy1, "cobalt_paint", root, bevel=0.012)
    # guard rim (steel edge) + mesh-look louvers
    inner = stadium((ex, ez), 0.25, (mx, mz), 0.15, n=18)
    prism(f"{SLUG}_guardface", inner, "Y", gy1 - 0.004, gy1 + 0.002, "graphite_paint",
          root, bevel=0.002)
    dx, dz = mx - ex, mz - ez
    Lg = math.hypot(dx, dz)
    ang = math.atan2(dz, dx)
    for k in range(-5, 6):
        t = 0.5 + k * 0.075
        cx, cz = ex + dx * t, ez + dz * t
        rig.box(f"{SLUG}_louv{k + 5}", (0.018, 0.012, 0.24), (cx, gy1 - 0.008, cz),
                "cobalt_paint", root, rot=(0, -ang, 0), bevel=0.003)
    # guard stays to the motor base and bolts on the face
    hex_nuts(f"{SLUG}_gnuts", [((ex + 0.21 * math.cos(a), gy1 - 0.004, ez + 0.21 * math.sin(a)),
                                (0, -1, 0)) for a in (0.6, 2.0, 3.4, 4.8)] +
             [((mx + 0.12 * math.cos(a), gy1 - 0.004, mz + 0.12 * math.sin(a)), (0, -1, 0))
              for a in (0.3, 3.0)], root, 0.024)
    # guard support post down to the motor base
    rig.box(f"{SLUG}_gpost", (0.05, 0.05, mz - 0.19 - (zb0 + 0.05) + 0.01),
            (mx, yprim, (mz - 0.19 + zb0 + 0.05) / 2), "graphite_paint", root, bevel=0.003)
    return Lg


def build():
    root = rig.new_root(SLUG)
    body, yp = build_body(root)
    build_base(root)
    build_drive(root, body, yp)
    # centre the footprint on the Z axis
    bpy.context.view_layer.update()
    mn, mx = rig.world_bounds(root)
    cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
    for ch in root.children:
        ch.location.x -= cx
        ch.location.y -= cy
    root["cam_el"] = 26.0
    root["cam_fill"] = 0.98
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
