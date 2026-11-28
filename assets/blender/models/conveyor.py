"""Crusher Life: section of troughed belt conveyor (1200 mm belt).

Tail end (-X): belt cut cleanly (carry + return), cobalt skirt boards.
Head end (+X): belt transitions from 35 deg trough to flat and wraps a
lagged head pulley on plummer blocks, returning flat underneath on return
idlers. Troughing / return rollers are the exact part from idler-roller.py.
"""
import sys
import math
import importlib.util
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bpy  # noqa: E402,F401
import bmesh  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
import rig  # noqa: E402

_spec = importlib.util.spec_from_file_location(
    "cl_idler_roller", str(Path(__file__).resolve().parent / "idler-roller.py"))
idler = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(idler)

SLUG = "conveyor"

# ---- dimensions (metres) ------------------------------------------------
R = idler.ROLL_R
RL = idler.ROLL_L
EXT = idler.SHAFT_EXT
BELT_W = 1.45                # covers ~90% of the wing rolls
BELT_T = 0.018
GAP = 0.0015                 # belt rests on rolls (no intersection)
ZB = 1.0                     # belt underside on the centre roll
X0 = -2.3                    # tail cut
XP = 2.0                     # head pulley axis
RP = 0.25                    # head pulley radius incl. lagging
ZP = ZB - RP - GAP           # head pulley axis height
TROUGH = 35.0
FLAT_HALF = RL / 2 + 0.05    # half width of the flat (centre roll) zone
FILLET = 0.045               # half width of the belt's bend zone
XT0, XT1 = 0.40, XP          # trough -> flat transition
YS = 0.88                    # stringer web inner face
SH, SBF, STW, STF = 0.20, 0.075, 0.008, 0.010   # channel C200 x 75
BASE_TOP = ZB - GAP - 2 * R - 0.035              # idler base flange top
ZS = BASE_TOP - 0.008                            # stringer top
ZSB = ZS - SH                                    # stringer bottom
STR_X0, STR_X1 = -2.22, XP + 0.22
IDLER_X = (-1.80, -0.70, 0.40, 1.33)
RET_X = (-1.25, 0.90)
RET_L = 1.60
LEG_X = (-1.95, -0.10, 1.70)
LEG_W = 0.08
LEG_Y = YS + SBF / 2
YB_BRG = YS + SBF + 0.18     # plummer block centre


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def theta_at(x):
    """Trough angle (deg) of the carrying belt at x."""
    t = (x - XT0) / (XT1 - XT0)
    t = max(0.0, min(1.0, t))
    return TROUGH * math.cos(t * math.pi / 2)


def belt_profile(theta_deg, n_half=48):
    """Belt underside cross-section [(s, u, v, phi)] from -W/2 to W/2.
    s = arc length, u lateral, v up. Bend zones are smooth."""
    th = math.radians(theta_deg)
    W2 = BELT_W / 2
    # nonuniform s samples: dense around the bend and edge
    ss = set()
    for i in range(n_half + 1):
        ss.add(round(W2 * i / n_half, 6))
    for i in range(13):
        ss.add(round(FLAT_HALF - FILLET + 2 * FILLET * i / 12, 6))
    ss = sorted(s for s in ss if 0 <= s <= W2)

    def phi(s):
        return th * smooth((s - (FLAT_HALF - FILLET)) / (2 * FILLET))
    half = [(0.0, 0.0, 0.0, 0.0)]
    u = v = 0.0
    for a, b in zip(ss[:-1], ss[1:]):
        sub = 6
        for k in range(sub):
            s0 = a + (b - a) * k / sub
            s1 = a + (b - a) * (k + 1) / sub
            pm = phi(0.5 * (s0 + s1))
            u += math.cos(pm) * (s1 - s0)
            v += math.sin(pm) * (s1 - s0)
        half.append((b, u, v, phi(b)))
    left = [(-s, -u, v, -p) for (s, u, v, p) in reversed(half[1:])]
    return left + half


def wing_line(theta_deg):
    """(yb, d, n): wing line of the belt underside meets v=0 at u=yb,
    direction d=(cos,sin), normal n pointing into the belt."""
    prof = belt_profile(theta_deg)
    th = math.radians(theta_deg)
    s_, u1, v1, _ = prof[-1]
    yb = u1 - v1 / math.tan(th) if th > 1e-4 else FLAT_HALF
    return yb, (math.cos(th), math.sin(th)), (-math.sin(th), math.cos(th))


# ---- belt ----------------------------------------------------------------
def build_belt(root):
    stations = []   # (p, normal, theta)
    xs = [X0]
    x = X0
    while x < XP - 1e-6:
        step = 0.5 if x < XT0 - 0.01 else 0.1
        x = min(XP, x + step)
        xs.append(x)
    for x in xs:
        stations.append((Vector((x, 0, ZB)), Vector((0, 0, 1)), theta_at(x)))
    Rb = RP + GAP
    nw = 36
    for i in range(1, nw):
        a = math.pi / 2 - math.pi * i / nw
        nrm = Vector((math.cos(a), 0, math.sin(a)))
        stations.append((Vector((XP, 0, ZP)) + Rb * nrm, nrm, 0.0))
    for x in (XP, XP - 0.5, 0.0, X0 + 0.5, X0):
        stations.append((Vector((x, 0, ZP - Rb)), Vector((0, 0, -1)), 0.0))

    stripe_w = 0.045
    W2 = BELT_W / 2
    bm = bmesh.new()
    rings = []
    cache = {}
    for (p, nrm, th) in stations:
        key = round(th, 4)
        if key not in cache:
            cache[key] = belt_profile(th)
        prof = cache[key]
        Y = Vector((0, 1, 0))
        bot, top = [], []
        for (s, u, v, ph) in prof:
            n2 = (-math.sin(ph), math.cos(ph))
            bot.append(bm.verts.new(p + Y * u + nrm * v))
            top.append(bm.verts.new(p + Y * (u + BELT_T * n2[0]) + nrm * (v + BELT_T * n2[1])))
        rings.append((bot, top, [s for (s, *_r) in prof]))
    for k in range(len(rings) - 1):
        b0, t0, s0 = rings[k]
        b1, t1, _ = rings[k + 1]
        n = len(b0)
        for i in range(n - 1):
            bm.faces.new((b0[i], b0[i + 1], b1[i + 1], b1[i]))
            f = bm.faces.new((t0[i], t1[i], t1[i + 1], t0[i + 1]))
            sm = 0.5 * (s0[i] + s0[i + 1])
            if abs(sm) > W2 - stripe_w:
                f.material_index = 1
        for i in (0, n - 1):
            f = bm.faces.new((b0[i], t0[i], t1[i], b1[i]))
            f.material_index = 1
    for k in (0, len(rings) - 1):
        b, t, _ = rings[k]
        for i in range(len(b) - 1):
            bm.faces.new((b[i], b[i + 1], t[i + 1], t[i]))
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = rig._mesh_obj(f"{SLUG}_belt", bm, "rubber", root, smooth_angle=50)
    ob.data.materials.append(rig.mat("cobalt_poly"))
    rig.finish(ob, 0.003, 2, 50)
    return ob


# ---- frame helpers -----------------------------------------------------------
def channel(name, side, root):
    """C channel stringer along X, web at |y| = YS, flanges pointing out."""
    s = side
    y0 = YS
    poly = [(y0, ZSB), (y0 + SBF, ZSB), (y0 + SBF, ZSB + STF), (y0 + STW, ZSB + STF),
            (y0 + STW, ZS - STF), (y0 + SBF, ZS - STF), (y0 + SBF, ZS), (y0, ZS)]
    poly = [(s * y, z) for y, z in poly]
    if s < 0:
        poly.reverse()
    ob = idler.prism(name, poly, STR_X0, STR_X1, axis="X",
                     material="graphite_paint", parent=root, bevel=0.002)
    # brushed-steel nosing on both flange lips (catches the light)
    for zc in (ZS - STF / 2, ZSB + STF / 2):
        rig.box(f"{name}_nose{int(zc*1000)}", (STR_X1 - STR_X0, 0.004, STF + 0.004),
                ((STR_X0 + STR_X1) / 2, s * (YS + SBF + 0.002), zc), "steel_brushed",
                root, bevel=0.0012)
    # splice / stitch bolts along the web, inside the channel
    nb = 14
    for k in range(nb):
        x = STR_X0 + 0.12 + (STR_X1 - STR_X0 - 0.24) * k / (nb - 1)
        for zz in (ZS - 0.06, ZSB + 0.06):
            rig.hex_bolt(f"{name}_wb{k}_{int(zz*100)}", 0.02, (x, s * (YS + STW), zz),
                         (0, s, 0), "bolt", root)
    return ob


def bolt(name, loc, normal, root, size=0.024):
    return rig.hex_bolt(name, size, loc, normal, "bolt", root)


def rot_box(name, size, center, R3, root, material="graphite_paint", bevel=0.0015):
    return rig.box(name, size, tuple(center), material, root,
                   rot=R3.to_euler(), bevel=bevel)


def strut(name, a, b, w, root, material="graphite_paint", depth=None):
    """Square bar of width w from point a to b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return rig.box(name, (w, depth or w, L), tuple((a + b) / 2), material, root,
                   rot=q.to_euler(), bevel=0.002)


# ---- troughing idler set ---------------------------------------------------
def idler_set(i, x, root):
    th = theta_at(x)
    thr = math.radians(th)
    yb, d, n = wing_line(th)
    pre = f"{SLUG}_idl{i}"
    zc = ZB - GAP - R
    # centre roll (axis along Y)
    idler.build_roller(f"{pre}_c", root, loc=(x, 0, zc),
                       rot=(0, 0, math.radians(90)))
    # base: angle iron across both stringers
    span = YS + SBF + 0.01
    rig.box(f"{pre}_base_f", (0.075, 2 * span, 0.008), (x, 0, BASE_TOP - 0.004),
            "graphite_paint", root, bevel=0.0015)
    rig.box(f"{pre}_base_w", (0.008, 2 * span, 0.07), (x + 0.0335, 0, BASE_TOP + 0.031),
            "graphite_paint", root, bevel=0.0015)
    S0 = 0.03
    for side in (1, -1):
        sd = "R" if side > 0 else "L"
        # bolts to the stringer top flange
        for dy in (0.02, 0.055):
            bolt(f"{pre}_bb{sd}{int(dy*1000)}", (x - 0.012, side * (YS + dy), BASE_TOP),
                 (0, 0, 1), root, 0.022)
        # wing roll
        dv = Vector((0, side * d[0], d[1]))
        nv = Vector((0, -side * math.sin(thr), math.cos(thr)))
        corner = Vector((x, side * yb, ZB - GAP))
        smid = S0 + RL / 2
        axis_c = corner + dv * smid - nv * R
        Rm = Matrix.Rotation(side * thr, 3, "X") @ Matrix.Rotation(side * math.pi / 2, 3, "Z")
        idler.build_roller(f"{pre}_w{sd}", root, loc=tuple(axis_c), rot=Rm.to_euler())
        Rp = Matrix.Rotation(side * thr, 3, "X")   # plate: local Y -> d, Z -> n
        # centre-roll bracket (vertical plate on the flats)
        yc = RL / 2 + 0.031
        ztop = zc + 0.032
        rig.box(f"{pre}_bc{sd}", (0.07, 0.006, ztop - BASE_TOP),
                (x, side * yc, (ztop + BASE_TOP) / 2), "graphite_paint", root, bevel=0.0015)
        # wing inner lug, perpendicular to the wing axis, down to the base
        a_in = corner + dv * (S0 - 0.031) - nv * R
        e = (a_in.z - BASE_TOP) / math.cos(thr) + 0.002
        h = e + 0.032
        cen = a_in + nv * ((0.032 - e) / 2)
        rot_box(f"{pre}_bi{sd}", (0.07, 0.006, h), cen, Rp, root)
        # wing outer lug + vertical upright
        a_out = corner + dv * (S0 + RL + 0.031) - nv * R
        e2 = 0.055
        cen2 = a_out + nv * ((0.034 - e2) / 2)
        rot_box(f"{pre}_bo{sd}", (0.07, 0.006, 0.034 + e2), cen2, Rp, root)
        low = a_out - nv * e2
        yu = low.y - side * 0.004
        zt = low.z + 0.012
        rig.box(f"{pre}_up{sd}", (0.07, 0.008, zt - BASE_TOP),
                (x, yu, (zt + BASE_TOP) / 2), "graphite_paint", root, bevel=0.0015)
        # gusset foot for the upright, bolted to the base
        rig.box(f"{pre}_ft{sd}", (0.07, 0.05, 0.008),
                (x, yu - side * 0.029, BASE_TOP + 0.004), "graphite_paint", root, bevel=0.0012)
        bolt(f"{pre}_fb{sd}", (x - 0.015, yu - side * 0.034, BASE_TOP + 0.008), (0, 0, 1),
             root, 0.018)


# ---- return idler ----------------------------------------------------------
def return_idler(i, x, root):
    pre = f"{SLUG}_ret{i}"
    zr = ZP - (RP + GAP) - BELT_T - GAP - R
    idler.build_roller(f"{pre}_r", root, length=RET_L, loc=(x, 0, zr),
                       rot=(0, 0, math.radians(90)))
    yb = RET_L / 2 + 0.031
    ztab = ZSB - 0.008
    for side in (1, -1):
        sd = "R" if side > 0 else "L"
        zb = zr - 0.04
        rig.box(f"{pre}_dp{sd}", (0.07, 0.008, ztab - zb), (x, side * yb, (ztab + zb) / 2),
                "graphite_paint", root, bevel=0.0015)
        y0, y1 = yb - 0.004, YS + SBF
        rig.box(f"{pre}_tab{sd}", (0.09, y1 - y0, 0.008), (x, side * (y0 + y1) / 2, ztab + 0.004),
                "graphite_paint", root, bevel=0.0015)
        for dx in (-0.025, 0.025):
            bolt(f"{pre}_tb{sd}{int(dx*1000)}", (x + dx, side * (YS + 0.045), ZSB + STF),
                 (0, 0, 1), root, 0.018)


# ---- legs / bracing --------------------------------------------------------
def legs(root):
    for i, x in enumerate(LEG_X):
        for side in (1, -1):
            sd = "R" if side > 0 else "L"
            pre = f"{SLUG}_leg{i}{sd}"
            y = side * LEG_Y
            top = ZSB - 0.012
            rig.box(f"{pre}_post", (LEG_W, LEG_W, top - 0.016), (x, y, (top + 0.016) / 2),
                    "graphite_paint", root, bevel=0.003)
            rig.box(f"{pre}_cap", (0.16, 0.11, 0.012), (x, y, top + 0.006),
                    "graphite_paint", root, bevel=0.002)
            for dx in (-0.058, 0.058):
                bolt(f"{pre}_cb{int(dx*1000)}", (x + dx, side * (YS + 0.05), ZSB + STF),
                     (0, 0, 1), root, 0.02)
            rig.box(f"{pre}_foot", (0.22, 0.22, 0.016), (x, y, 0.008),
                    "steel_dark", root, bevel=0.002)
            for dx in (-0.08, 0.08):
                for dy in (-0.08, 0.08):
                    bolt(f"{pre}_ab{int(dx*100)}{int(dy*100)}", (x + dx, y + dy, 0.016),
                         (0, 0, 1), root, 0.026)
        # cross tie + diagonal under the return belt
        rig.box(f"{SLUG}_leg{i}_tie", (0.06, 2 * LEG_Y - LEG_W, 0.06), (x, 0, 0.17),
                "graphite_paint", root, bevel=0.002)
    # longitudinal diagonals on both sides
    for k in range(len(LEG_X) - 1):
        xa, xb = LEG_X[k] + LEG_W / 2, LEG_X[k + 1] - LEG_W / 2
        for side in (1, -1):
            sd = "R" if side > 0 else "L"
            y = side * LEG_Y
            strut(f"{SLUG}_diag{k}{sd}", (xa - 0.01, y, 0.14), (xb + 0.01, y, ZSB - 0.06),
                  0.05, root)


# ---- head pulley -------------------------------------------------------------
def head_pulley(root):
    pre = f"{SLUG}_head"
    fw = 0.75
    loc = (XP, 0, ZP)
    rig.lathe(f"{pre}_lag", [(RP - 0.012, -fw), (RP - 0.003, -fw), (RP, -fw + 0.006),
                             (RP, fw - 0.006), (RP - 0.003, fw), (RP - 0.012, fw),
                             (RP - 0.012, -fw)],
              loc=loc, material="rubber", parent=root, segments=96, axis="Y")
    rs = RP - 0.012
    rig.lathe(f"{pre}_shell", [(rs - 0.012, -fw - 0.02), (rs, -fw - 0.02), (rs, fw + 0.02),
                               (rs - 0.012, fw + 0.02), (rs - 0.012, -fw - 0.02)],
              loc=loc, material="steel_dark", parent=root, segments=96, axis="Y", bevel=0.002)
    for side in (1, -1):
        sd = "R" if side > 0 else "L"
        ye = side * (fw + 0.005)
        rig.lathe(f"{pre}_disc{sd}", [(0.04, -0.012), (rs - 0.011, -0.012), (rs - 0.011, 0.012),
                                      (0.04, 0.012), (0.04, -0.012)],
                  loc=(XP, ye, ZP), material="carbon_paint", parent=root, segments=96,
                  axis="Y", bevel=0.002)
        # hub / locking assembly
        rig.lathe(f"{pre}_hub{sd}", [(0.046, -0.03), (0.095, -0.03), (0.095, 0.02), (0.09, 0.03),
                                     (0.046, 0.03), (0.046, -0.03)],
                  loc=(XP, ye + side * 0.02, ZP), material="steel_machined", parent=root,
                  segments=64, axis="Y", bevel=0.0015)
        for k in range(8):
            a = 2 * math.pi * k / 8 + 0.2
            bolt(f"{pre}_hb{sd}{k}", (XP + 0.072 * math.cos(a), ye + side * 0.05,
                                      ZP + 0.072 * math.sin(a)), (0, side, 0), root, 0.016)
        # plummer block bearing on a bracket off the stringer
        yb = side * YB_BRG
        rig.box(f"{pre}_pbase{sd}", (0.36, 0.09, 0.04), (XP, yb, ZP - 0.11),
                "graphite_paint", root, bevel=0.004)
        rig.cyl(f"{pre}_phous{sd}", 0.095, 0.10, (XP, yb, ZP), "graphite_paint", root,
                verts=64, axis="Y", bevel=0.005)
        rig.box(f"{pre}_pneck{sd}", (0.17, 0.10, 0.07), (XP, yb, ZP - 0.075),
                "graphite_paint", root, bevel=0.004)
        for sy in (1, -1):
            rig.tube(f"{pre}_pseal{sd}{sy}", 0.062, 0.044, 0.016,
                     (XP, yb + sy * 0.055, ZP), "steel_machined", root, axis="Y")
        for dx in (-0.14, 0.14):
            bolt(f"{pre}_pb{sd}{int(dx*100)}", (XP + dx, yb, ZP - 0.09), (0, 0, 1), root, 0.03)
        rig.cyl(f"{pre}_grease{sd}", 0.006, 0.03, (XP, yb, ZP + 0.105), "bolt", root, verts=12)
        # bracket: shelf off the channel + gusset
        zsh = ZP - 0.13
        rig.box(f"{pre}_shelf{sd}", (0.44, 0.22, 0.02), (XP, side * (YS + SBF + 0.11), zsh - 0.01),
                "graphite_paint", root, bevel=0.002)
        rig.box(f"{pre}_bplate{sd}", (0.50, 0.012, SH + 0.05),
                (XP, side * (YS + SBF + 0.006), ZSB + (SH - 0.05) / 2),
                "graphite_paint", root, bevel=0.002)
        g = [(YS + SBF + 0.012, zsh - 0.02), (YS + SBF + 0.2, zsh - 0.02),
             (YS + SBF + 0.012, zsh - 0.2)]
        g = [(side * y, z) for y, z in g]
        idler.prism(f"{pre}_gus{sd}", g, XP - 0.006, XP + 0.006, axis="X",
                    material="graphite_paint", parent=root, bevel=0.0015)
        for dx in (-0.2, 0.2):
            for dz in (0.05, 0.15):
                bolt(f"{pre}_bpb{sd}{int(dx*10)}{int(dz*100)}",
                     (XP + dx, side * (YS + SBF + 0.012), ZSB + dz), (0, side, 0), root, 0.022)
    # shaft
    rig.cyl(f"{pre}_shaft", 0.045, 2 * (YB_BRG + 0.09), loc, "steel_machined", root, verts=48, axis="Y",
            bevel=0.003)


# ---- skirt boards at the tail (loading zone) ------------------------------------
def skirts(root):
    th = TROUGH
    prof = belt_profile(th)
    ysk = 0.47
    # belt top height at ysk
    zt = None
    for (s, u, v, ph) in prof:
        if u >= ysk:
            zt = ZB + v + BELT_T / math.cos(math.radians(th))
            break
    xa, xb = STR_X0 + 0.02, -1.15
    L = xb - xa
    xm = (xa + xb) / 2
    for side in (1, -1):
        sd = "R" if side > 0 else "L"
        pre = f"{SLUG}_skirt{sd}"
        y = side * ysk
        zr0, zr1 = zt + 0.006, zt + 0.06
        rig.box(f"{pre}_rub", (L, 0.012, zr1 - zr0), (xm, y, (zr0 + zr1) / 2), "rubber",
                root, bevel=0.002)
        zp0, zp1 = zt + 0.045, zt + 0.36
        rig.box(f"{pre}_plate", (L, 0.01, zp1 - zp0), (xm, y + side * 0.011, (zp0 + zp1) / 2),
                "cobalt_paint", root, bevel=0.002)
        rig.box(f"{pre}_lip", (L, 0.07, 0.01), (xm, y + side * (0.016 + 0.035), zp1 - 0.005),
                "cobalt_paint", root, bevel=0.002)
        # clamp bar holding the rubber
        rig.box(f"{pre}_clamp", (L - 0.04, 0.008, 0.04), (xm, y - side * 0.010, zr1 - 0.005),
                "steel_brushed", root, bevel=0.0015)
        for k in range(7):
            xx = xa + 0.1 + (L - 0.2) * k / 6
            bolt(f"{pre}_cb{k}", (xx, y - side * 0.014, zr1 - 0.005), (0, -side, 0), root, 0.016)
        # supports from stringer top flange
        for j, xs in enumerate((xa + 0.2, xb - 0.2)):
            yp = side * (YS + 0.04)
            zpt = zp1 - 0.06
            rig.box(f"{pre}_post{j}", (0.05, 0.05, zpt - ZS), (xs, yp, (zpt + ZS) / 2),
                    "graphite_paint", root, bevel=0.002)
            rig.box(f"{pre}_pft{j}", (0.12, 0.07, 0.01), (xs, yp, ZS + 0.005),
                    "graphite_paint", root, bevel=0.0015)
            for dx in (-0.042, 0.042):
                bolt(f"{pre}_pfb{j}{int(dx*1000)}", (xs + dx, yp, ZS + 0.01), (0, 0, 1),
                     root, 0.018)
            y0 = ysk + 0.016
            y1 = YS + 0.065
            rig.box(f"{pre}_arm{j}", (0.05, y1 - y0, 0.05), (xs, side * (y0 + y1) / 2, zpt),
                    "graphite_paint", root, bevel=0.002)


def build():
    root = rig.new_root(SLUG)
    build_belt(root)
    for side in (1, -1):
        channel(f"{SLUG}_stringer{'R' if side > 0 else 'L'}", side, root)
        # end caps on the stringers (plates)
    for i, x in enumerate(IDLER_X):
        idler_set(i, x, root)
    for i, x in enumerate(RET_X):
        return_idler(i, x, root)
    legs(root)
    head_pulley(root)
    skirts(root)
    root["cam_fill"] = 1.22
    root["cam_target_z"] = 0.42
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
