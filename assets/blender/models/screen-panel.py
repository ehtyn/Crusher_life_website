"""Crusher Life: modular polyurethane screen panel (spare-part product shot).

One 305 x 610 mm (1 x 2 ft) cobalt polyurethane panel, 50 mm deep overall:
30 mm aperture deck with tapered square apertures, a solid perimeter frame,
a 20 mm perimeter skirt and cross/longitudinal reinforcing ribs underneath,
and pin/sleeve fixing holes through the frame. Leans at 30 deg: its lower
edge on the floor, its underside resting on a machined steel wedge stand.
"""
import sys
import math
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import rig  # noqa: E402

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

SLUG = "screen-panel"

# panel dimensions (metres)
SX, SY = 0.305, 0.610          # width (X) x length (Y, up the slope)
T_DECK = 0.030                 # aperture deck thickness
T_ALL = 0.050                  # overall depth incl. skirt / ribs
HOLE = 0.022                   # square aperture (top face)
TAPER = 0.0025                 # aperture opens by this per side at bottom
NX, NY = 8, 18
WEB = 0.008                    # standard web
WEB_RIB = 0.014                # webs that carry a rib underneath
RIB_X = {3}                    # web index (between hole cols) with long. rib
RIB_Y = {5, 11}                # web index (between hole rows) with cross rib
TILT = 30.0                    # deg from horizontal


# --------------------------------------------------------------------------
# helpers (local to this script)
# --------------------------------------------------------------------------
def obj(name, bm, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0015,
        segments=2, angle=30.0):
    ob = rig._mesh_obj(name, bm, material, parent, loc, rot)
    return rig.finish(ob, bevel, segments, angle)


def breakpoints(size, n, hole, webs):
    """Cell boundaries frame|hole|web|hole...|hole|frame centred on 0."""
    inner = n * hole + sum(webs)
    m = (size - inner) / 2
    xs = [-size / 2, -size / 2 + m]
    for i in range(n):
        xs.append(xs[-1] + hole)
        if i < n - 1:
            xs.append(xs[-1] + webs[i])
    xs.append(size / 2)
    return xs


def bottom_breaks(xs, taper):
    out = list(xs)
    for k in range(1, len(xs) - 1):
        out[k] = xs[k] - taper if k % 2 == 1 else xs[k] + taper
    return out


def add_aperture_plate(bm, xs, ys, z_top, z_bot, taper):
    """Solid plate with a grid of tapered rectangular apertures. Cells with
    odd (i, j) are holes. Closed manifold shell added to bm."""
    xb, yb = bottom_breaks(xs, taper), bottom_breaks(ys, taper)
    nxc, nyc = len(xs) - 1, len(ys) - 1
    vt = [[bm.verts.new((xs[i], ys[j], z_top)) for j in range(nyc + 1)] for i in range(nxc + 1)]
    vb = [[bm.verts.new((xb[i], yb[j], z_bot)) for j in range(nyc + 1)] for i in range(nxc + 1)]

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
    return bm


def add_box(bm, c, s):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(s), verts=r["verts"])
    bmesh.ops.translate(bm, vec=Vector(c), verts=r["verts"])


def cutter(name, r, depth, loc, axis="Z", segs=32):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=depth)
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
    ob = rig._mesh_obj(name, bm, None, None, loc)
    return ob


def apply_booleans(ob, cutters):
    for c in cutters:
        md = ob.modifiers.new("cut", "BOOLEAN")
        md.operation = "DIFFERENCE"
        md.solver = "EXACT"
        md.object = c
        c.parent = ob.parent
        c.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    for c in cutters:
        m = c.data
        bpy.data.objects.remove(c)
        bpy.data.meshes.remove(m)
    # re-mark sharp edges on the new mesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) != 2 or e.calc_face_angle(0.0) > math.radians(35))
    bm.to_mesh(ob.data)
    bm.free()
    return ob


# --------------------------------------------------------------------------
# build
# --------------------------------------------------------------------------
def build_panel(parent, name):
    """Panel in its own frame: top face z=0, underside z=-T_ALL, centred."""
    webs_x = [WEB_RIB if i in RIB_X else WEB for i in range(NX - 1)]
    webs_y = [WEB_RIB if i in RIB_Y else WEB for i in range(NY - 1)]
    xs = breakpoints(SX, NX, HOLE, webs_x)
    ys = breakpoints(SY, NY, HOLE, webs_y)
    fx = xs[1] - xs[0]       # frame width (x sides)
    fy = ys[1] - ys[0]       # frame width (y ends)

    bm = bmesh.new()
    add_aperture_plate(bm, xs, ys, 0.0, -T_DECK, TAPER)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    deck = obj(f"{name}_deck", bm, "cobalt_poly", parent, bevel=0.0012)

    # under-structure: perimeter skirt + reinforcing ribs (one object)
    bm = bmesh.new()
    zc, h = -(T_DECK + T_ALL) / 2, T_ALL - T_DECK + 0.002
    sk = 0.018
    add_box(bm, (-(SX / 2 - sk / 2), 0, zc), (sk, SY, h))
    add_box(bm, ((SX / 2 - sk / 2), 0, zc), (sk, SY, h))
    add_box(bm, (0, -(SY / 2 - sk / 2), zc), (SX - 2 * sk + 0.0005, sk, h))
    add_box(bm, (0, (SY / 2 - sk / 2), zc), (SX - 2 * sk + 0.0005, sk, h))
    rib_w = WEB_RIB - 2 * TAPER - 0.001
    for i in RIB_X:
        k = 2 + 2 * i          # breakpoint index at start of web i
        x = (xs[k] + xs[k + 1]) / 2
        add_box(bm, (x, 0, zc), (rib_w, SY - 2 * sk + 0.0005, h))
    for j in RIB_Y:
        k = 2 + 2 * j
        y = (ys[k] + ys[k + 1]) / 2
        add_box(bm, (0, y, zc), (SX - 2 * sk + 0.0005, rib_w, h))
    under = obj(f"{name}_ribs", bm, "cobalt_poly", parent, bevel=0.0012)

    # fixing pin holes through the frame + skirt (pin & sleeve system)
    pins = []
    xm = SX / 2 - fx / 2
    ym = SY / 2 - fy / 2
    for (px, py) in ((-xm, -SY * 0.25), (-xm, SY * 0.25), (xm, -SY * 0.25), (xm, SY * 0.25),
                     (0, -ym), (0, ym)):
        pins.append((px, py))
    cuts_d = [cutter(f"{name}_c{i}", 0.0075, 0.2, (px, py, -0.02))
              for i, (px, py) in enumerate(pins)]
    cuts_u = [cutter(f"{name}_cu{i}", 0.0075, 0.2, (px, py, -0.02))
              for i, (px, py) in enumerate(pins)]
    deck.modifiers.clear()
    apply_booleans(deck, cuts_d)
    rig.finish(deck, 0.0012, 2, 30)
    under.modifiers.clear()
    apply_booleans(under, cuts_u)
    rig.finish(under, 0.0012, 2, 30)

    # counterbore rings: machined steel sleeve inserts flush in the top frame
    for i, (px, py) in enumerate(pins):
        rig.tube(f"{name}_sleeve{i}", 0.0105, 0.0075, 0.006, (px, py, -0.0025),
                 "steel_machined", parent, segments=32, bevel=0.0006)

    # side clamping groove: a thin steel-reinforcing strip visible on the
    # long edges (the moulded-in steel frame of real panels)
    for s in (-1, 1):
        rig.box(f"{name}_edge{'L' if s < 0 else 'R'}", (0.0016, SY - 0.06, 0.008),
                (s * (SX / 2 + 0.0004), 0, -0.016), "steel_dark", parent, bevel=0.0004)
    return deck


def build():
    root = rig.new_root(SLUG)
    th = math.radians(TILT)
    # pivot: panel frame tilted about X; top normal faces -Y / up
    piv = bpy.data.objects.new(f"{SLUG}_panel", None)
    rig.link(piv, root)
    piv.rotation_euler = (th, 0, 0)

    def to_world(y, z):
        return (y * math.cos(th) - z * math.sin(th), y * math.sin(th) + z * math.cos(th))

    # lowest point: front underside edge (y=-SY/2, z=-T_ALL)
    y0, z0 = to_world(-SY / 2, -T_ALL)
    # centre the footprint on Y=0: footprint y from y0 to stand back
    piv.location = (0, 0, -z0)
    build_panel(piv, SLUG)

    # machined steel wedge stand under the panel's upper end, on a foot plate
    FOOT = 0.012
    ya, za = to_world(SY / 2 - 0.15, -T_ALL)
    yb, zb = to_world(SY / 2 - 0.035, -T_ALL)
    za, zb = za - z0, zb - z0
    pts = [(ya, FOOT), (yb, FOOT), (yb, zb), (ya, za)]
    w = 0.19
    for sx in (-1, 1):
        bm = bmesh.new()
        t2 = 0.008
        vs0 = [bm.verts.new((sx * w / 2 - t2, y, z)) for (y, z) in pts]
        vs1 = [bm.verts.new((sx * w / 2 + t2, y, z)) for (y, z) in pts]
        bm.faces.new(vs0[::-1])
        bm.faces.new(vs1)
        for k in range(4):
            a_, b_ = k, (k + 1) % 4
            bm.faces.new((vs0[a_], vs0[b_], vs1[b_], vs1[a_]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        obj(f"{SLUG}_cheek{sx}", bm, "steel_machined", root, bevel=0.002)
    # tie bars between the cheeks
    yc = (ya + yb) / 2
    for (yy, zz) in ((yc, FOOT + 0.05), (yc + 0.03, (za + zb) / 2 - 0.02)):
        rig.cyl(f"{SLUG}_tie{int(zz * 1000)}", 0.009, w + 0.02, (0, yy, zz), "steel_brushed",
                root, axis="X", verts=24, bevel=0.001)
        for sx in (-1, 1):
            rig.cyl(f"{SLUG}_nut{int(zz * 1000)}{sx}", 0.012, 0.008,
                    (sx * (w / 2 + 0.012), yy, zz), "bolt", root, axis="X", verts=6,
                    bevel=0.001)
    # graphite foot plate with cap screws
    fy = (yb - ya) + 0.06
    rig.box(f"{SLUG}_foot", (w + 0.06, fy, FOOT), (0, (ya + yb) / 2, FOOT / 2),
            "graphite_paint", root, bevel=0.002)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rig.hex_bolt(f"{SLUG}_fb{sx}{sy}", 0.012,
                         (sx * (w / 2 + 0.016), (ya + yb) / 2 + sy * (fy / 2 - 0.014), FOOT),
                         (0, 0, 1), "bolt", root)

    root["cam_el"] = 30.0
    root["cam_fill"] = 0.86
    root["cam_target_z"] = 0.5
    return root


if __name__ == "__main__":
    rig.main(SLUG, build)
