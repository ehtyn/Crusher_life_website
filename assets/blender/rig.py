"""Crusher Life shared Blender rig.

Every model script imports this module so that all renders share one look:
scene setup, lights, materials, camera conventions, render settings, post
processing (vignette onto the page background) and export helpers.

Conventions (the contract every model follows)
----------------------------------------------
* Units are metres. Z is up. The model stands on the floor at z = 0.
* The model's FRONT faces -Y (towards the default camera side).
* The model is centred on the Z axis (turntables rotate about it).
* build() returns ONE root Empty; every part is parented (directly or not)
  to it. build() must not reset the scene: hero.py calls several builds
  into one scene.
* Materials come only from rig.mat(name) (see MATERIALS). Never make
  ad-hoc materials; if something is missing, ask the art director.
* Camera azimuth is measured from -Y (front) towards +X (the model's right).
  The standard three-quarter view is azimuth 35 deg, elevation 18 deg.

Run as library only; model scripts call rig.main(SLUG, build).
"""
from __future__ import annotations

import argparse
import fcntl
import json
import math
import os
import shutil
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

import bpy  # must precede bmesh / mathutils
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

# --------------------------------------------------------------------------
# Paths
# --------------------------------------------------------------------------
HERE = Path(__file__).resolve().parent            # assets/blender
REPO = HERE.parents[1]
OUT_GLB = HERE / "out"
MEDIA = REPO / "public" / "media"
MEDIA_MODELS = MEDIA / "models"
MEDIA_HERO = MEDIA / "hero"
SCRATCH = Path(os.environ.get("CL_ART_SCRATCH", "/tmp/crusherlife-art"))

# --------------------------------------------------------------------------
# Palette (sRGB hex) and page background
# --------------------------------------------------------------------------
CARBON = "#0B0D10"
ICE = "#DCE3EA"
COBALT = "#1F4FD8"
BG_RGB = (11, 13, 16)       # every image edge is exactly this (page colour)


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h: str, a: float = 1.0):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (a,)


# --------------------------------------------------------------------------
# Scene
# --------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = "METRIC"
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.02
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.max_bounces = 6
    s.cycles.diffuse_bounces = 3
    s.cycles.glossy_bounces = 4
    s.cycles.transmission_bounces = 2
    s.cycles.transparent_max_bounces = 4
    s.cycles.sample_clamp_indirect = 4.0
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.cycles.blur_glossy = 1.0
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = 0.0
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    s.render.image_settings.color_depth = "8"
    s.render.film_transparent = False
    s.render.fps = 30
    w = bpy.data.worlds.new("void")
    w.use_nodes = True
    bgn = w.node_tree.nodes.get("Background")
    bgn.inputs["Color"].default_value = (0, 0, 0, 1)
    bgn.inputs["Strength"].default_value = 0.0
    s.world = w
    _MAT_CACHE.clear()
    return s


def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def new_root(name: str):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    return link(e)


# --------------------------------------------------------------------------
# Materials
# --------------------------------------------------------------------------
_MAT_CACHE: dict[str, bpy.types.Material] = {}

# name: (base colour linear rgba, metallic, roughness, extra dict)
MATERIALS = {
    # carbon-black painted steel: main body of machines
    "carbon_paint": dict(color=hex_lin("#16191E"), metallic=0.0, rough=0.38,
                         coat=0.35, coat_rough=0.12, rough_var=0.10),
    # slightly lighter satin black for secondary panels/frames (separation)
    "graphite_paint": dict(color=hex_lin("#23272E"), metallic=0.0, rough=0.5,
                           coat=0.15, coat_rough=0.25, rough_var=0.12),
    # brushed bare steel: shafts, flanges, guards' edges, structural plates
    "steel_brushed": dict(color=hex_lin("#9AA1A8"), metallic=0.82, rough=0.34,
                          aniso=0.5, rough_var=0.10),
    # machined bright steel: faces of flanges, bolts heads, machined rings
    "steel_machined": dict(color=hex_lin("#C4CAD0"), metallic=0.88, rough=0.2,
                           rough_var=0.05),
    # dark manganese / cast steel (bare wear surfaces, castings)
    "steel_dark": dict(color=hex_lin("#4A4F55"), metallic=0.8, rough=0.42,
                       rough_var=0.15),
    # zinc-plated fasteners
    "bolt": dict(color=hex_lin("#8E949A"), metallic=0.85, rough=0.3),
    # chrome hydraulic rods
    "chrome": dict(color=hex_lin("#E6EAEE"), metallic=1.0, rough=0.05),
    # cobalt accent paint: moving / wear parts only (mantle, guards, stripes)
    "cobalt_paint": dict(color=hex_lin(COBALT), metallic=0.0, rough=0.32,
                         coat=0.5, coat_rough=0.08, rough_var=0.06),
    # cobalt polyurethane / rubber: screen media, belt edge stripes
    "cobalt_poly": dict(color=hex_lin("#1C47C4"), metallic=0.0, rough=0.55,
                        rough_var=0.08),
    # conveyor belt rubber
    "rubber": dict(color=hex_lin("#101114"), metallic=0.0, rough=0.78,
                   rough_var=0.10),
    # ice-grey markings / small labels plates (use sparingly)
    "ice_paint": dict(color=hex_lin(ICE), metallic=0.0, rough=0.4),
    # floor (do not use on models)
    "floor": dict(color=hex_lin("#3C4046"), metallic=0.0, rough=0.34,
                  rough_var=0.05, spec=0.35),
}


def mat(name: str) -> bpy.types.Material:
    """Return the shared material `name` (created once per scene)."""
    if name in _MAT_CACHE and _MAT_CACHE[name].name in bpy.data.materials:
        return _MAT_CACHE[name]
    if name not in MATERIALS:
        raise KeyError(f"unknown material {name!r}; have {list(MATERIALS)}")
    spec = MATERIALS[name]
    m = bpy.data.materials.new("CL_" + name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = spec["color"]
    p.inputs["Metallic"].default_value = spec["metallic"]
    p.inputs["Roughness"].default_value = spec["rough"]
    if "spec" in spec:
        p.inputs["Specular IOR Level"].default_value = spec["spec"]
    if spec.get("coat"):
        p.inputs["Coat Weight"].default_value = spec["coat"]
        p.inputs["Coat Roughness"].default_value = spec.get("coat_rough", 0.1)
    if spec.get("aniso"):
        p.inputs["Anisotropic"].default_value = spec["aniso"]
    rv = spec.get("rough_var", 0.0)
    if rv:
        # subtle roughness breakup so surfaces don't look CG-flat
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nz = nt.nodes.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 6.0
        nz.inputs["Detail"].default_value = 6.0
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = max(0.0, spec["rough"] - rv)
        mr.inputs["To Max"].default_value = min(1.0, spec["rough"] + rv)
        nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
        nt.links.new(nz.outputs["Fac"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], p.inputs["Roughness"])
    m.diffuse_color = spec["color"]
    _MAT_CACHE[name] = m
    return m


# --------------------------------------------------------------------------
# Geometry helpers (bmesh based, no operators, safe headless)
# --------------------------------------------------------------------------
def _mesh_obj(name, bm, material, parent, loc=(0, 0, 0), rot=(0, 0, 0),
              smooth_angle=35.0):
    for f in bm.faces:
        f.smooth = True
    lim = math.radians(smooth_angle)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            if e.calc_face_angle(0.0) > lim:
                e.smooth = False
        else:
            e.smooth = False
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    if material is not None:
        ob.data.materials.append(mat(material) if isinstance(material, str) else material)
    ob.location = loc
    ob.rotation_euler = rot
    return link(ob, parent)


def finish(ob, bevel: float = 0.006, segments: int = 2, angle: float = 30.0,
           harden: bool = True):
    """Add the house bevel: small rounded edges that catch the key light.

    Call on every hard-surface part. bevel is in metres (absolute width).
    """
    if bevel and bevel > 0:
        md = ob.modifiers.new("bevel", "BEVEL")
        md.width = bevel
        md.segments = segments
        md.limit_method = "ANGLE"
        md.angle_limit = math.radians(angle)
        md.use_clamp_overlap = True
        md.harden_normals = harden
        md.miter_outer = "MITER_ARC"
    wn = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    wn.keep_sharp = True
    return ob


def box(name, size, loc=(0, 0, 0), material="carbon_paint", parent=None,
        rot=(0, 0, 0), bevel=0.006, segments=2):
    """Axis-aligned box of full size (x, y, z) centred at loc."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    ob = _mesh_obj(name, bm, material, parent, loc, rot)
    return finish(ob, bevel, segments)


def cyl(name, r, depth, loc=(0, 0, 0), material="steel_brushed", parent=None,
        rot=(0, 0, 0), verts=48, r_top=None, bevel=0.004, segments=2,
        axis="Z"):
    """Cylinder (or frustum if r_top given) centred at loc along axis."""
    bm = bmesh.new()
    rt = r if r_top is None else r_top
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=r, radius2=rt, depth=depth)
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
    ob = _mesh_obj(name, bm, material, parent, loc, rot)
    return finish(ob, bevel, segments)


def lathe(name, profile, loc=(0, 0, 0), material="carbon_paint", parent=None,
          rot=(0, 0, 0), segments=64, bevel=0.0, smooth_angle=35.0, axis="Z"):
    """Revolve a profile [(radius, z), ...] around Z (open polyline;
    first/last points with radius 0 close the ends). Points in order going
    around the outline. Use for cones, mantles, bowls, rollers, hubs."""
    bm = bmesh.new()
    rings = []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for (r, z) in profile:
            ring.append(bm.verts.new((r * ca, r * sa, z)))
        rings.append(ring)
    n = len(profile)
    for i in range(segments):
        r0, r1 = rings[i], rings[(i + 1) % segments]
        for j in range(n - 1):
            vs = [r0[j], r1[j], r1[j + 1], r0[j + 1]]
            try:
                bm.faces.new(vs)
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    # degenerate faces at the axis become tris after merge; clean them
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(-math.pi / 2, 3, "X"))
    ob = _mesh_obj(name, bm, material, parent, loc, rot, smooth_angle)
    return finish(ob, bevel, 2) if bevel else finish(ob, 0)


def tube(name, r_out, r_in, depth, loc=(0, 0, 0), material="steel_brushed",
         parent=None, rot=(0, 0, 0), segments=64, bevel=0.003, axis="Z"):
    """Thick ring / flange / pipe."""
    h = depth / 2
    prof = [(r_in, -h), (r_out, -h), (r_out, h), (r_in, h), (r_in, -h)]
    return lathe(name, prof, loc, material, parent, rot, segments, bevel, axis=axis)


def hex_bolt(name, size, loc, normal=(0, 0, 1), material="bolt", parent=None,
             washer=True):
    """Hex bolt head (across-flats ~= size) with optional washer, sitting on a
    surface at loc facing `normal`. Returns the head object."""
    n = Vector(normal).normalized()
    q = Vector((0, 0, 1)).rotation_difference(n)
    h = size * 0.6
    wh = size * 0.12 if washer else 0.0
    bm = bmesh.new()
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=size * 0.577,
                              radius2=size * 0.577, depth=h)
    bmesh.ops.translate(bm, verts=r["verts"], vec=Vector((0, 0, h / 2 + wh)))
    if washer:
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=size * 0.9,
                                  radius2=size * 0.9, depth=wh)
        bmesh.ops.translate(bm, verts=r["verts"], vec=Vector((0, 0, wh / 2)))
    ob = _mesh_obj(name, bm, material, parent, loc, q.to_euler())
    return finish(ob, size * 0.05, 1, 40)


def bolt_circle(prefix, radius, count, z, size, parent=None, material="bolt",
                normal=(0, 0, 1), phase=0.0, center=(0, 0)):
    """Ring of bolts on a horizontal flange at height z."""
    out = []
    for i in range(count):
        a = phase + 2 * math.pi * i / count
        p = (center[0] + radius * math.cos(a), center[1] + radius * math.sin(a), z)
        out.append(hex_bolt(f"{prefix}{i:02d}", size, p, normal, material, parent))
    return out


def join(objs, name=None):
    """Join mesh objects into the first (modifiers of others are applied).
    Optional; separate parts are fine and keep materials distinct."""
    ctx = bpy.context
    base = objs[0]
    with ctx.temp_override(active_object=base, selected_editable_objects=objs,
                           object=base):
        bpy.ops.object.join()
    if name:
        base.name = name
    return base


# --------------------------------------------------------------------------
# Bounds & camera
# --------------------------------------------------------------------------
def hierarchy(root):
    out = [root]
    for c in root.children_recursive:
        out.append(c)
    return out


def world_bounds(root):
    dg = bpy.context.evaluated_depsgraph_get()
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in hierarchy(root):
        if o.type != "MESH":
            continue
        oe = o.evaluated_get(dg)
        for c in oe.bound_box:
            w = oe.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    return mn, mx


def place_camera(target, radius, azimuth=35.0, elevation=18.0, lens=55.0,
                 aspect=4 / 3, fill=0.86, name="cam", shift_x=0.0, shift_y=0.0):
    """Camera aimed at `target`, distance chosen so a sphere of `radius`
    fills `fill` of the shorter frame dimension."""
    s = bpy.context.scene
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_fit = "AUTO"
    cd.sensor_width = 36
    cd.clip_start = 0.05
    cd.clip_end = 500
    cd.shift_x = shift_x
    cd.shift_y = shift_y
    co = link(bpy.data.objects.new(name, cd))
    fov_w = 2 * math.atan(18 / lens)                # horizontal fov (sensor 36)
    fov_short = fov_w if aspect < 1 else 2 * math.atan(math.tan(fov_w / 2) / aspect)
    d = radius / math.sin(fov_short / 2 * fill)
    az, el = math.radians(azimuth), math.radians(elevation)
    t = Vector(target)
    co.location = t + d * Vector((math.sin(az) * math.cos(el),
                                  -math.cos(az) * math.cos(el), math.sin(el)))
    look_at(co, t)
    s.camera = co
    return co


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def subject_frame(root):
    """(target, radius, height) of the turntable cylinder that bounds root."""
    mn, mx = world_bounds(root)
    rxy = 0.0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in hierarchy(root):
        if o.type != "MESH":
            continue
        oe = o.evaluated_get(dg)
        for c in oe.bound_box:
            w = oe.matrix_world @ Vector(c)
            rxy = max(rxy, math.hypot(w.x - root.location.x, w.y - root.location.y))
    h = mx.z - min(0.0, mn.z)
    target = Vector((root.location.x, root.location.y, h * 0.45))
    radius = math.sqrt(rxy ** 2 + (h * 0.55) ** 2)
    return target, radius, h, rxy


# --------------------------------------------------------------------------
# Lighting
# --------------------------------------------------------------------------
LIGHT_GROUPS = ("key", "rim", "amb")


def _light(name, kind, energy, loc, target, color=(1, 1, 1), group="key", **kw):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color[:3]
    for k, v in kw.items():
        setattr(ld, k, v)
    lo = link(bpy.data.objects.new(name, ld))
    lo.location = loc
    look_at(lo, target)
    lo["cl_group"] = group
    lo["cl_energy"] = energy
    return lo


def _card(name, size, loc, target, strength, color, group="rim"):
    """Emissive card visible only in glossy reflections (gives metal
    something to reflect). Invisible to camera and diffuse."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
    bmesh.ops.scale(bm, vec=Vector((size[0], size[1], 1)), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    m = bpy.data.materials.new(name + "_m")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = strength
    # gentle gradient across the card for nicer reflections
    tc = nt.nodes.new("ShaderNodeTexCoord")
    gr = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -0.5
    mr.inputs["From Max"].default_value = 0.5
    mr.inputs["To Min"].default_value = 0.15
    mr.inputs["To Max"].default_value = 1.0
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tc.outputs["Generated"], gr.inputs[0])
    nt.links.new(gr.outputs["Y"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mul.inputs[0])
    nt.links.new(mul.outputs[0], em.inputs["Strength"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    me.materials.append(m)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    ob.visible_camera = False
    ob.visible_diffuse = False
    ob.visible_shadow = False
    ob.visible_volume_scatter = False
    ob.visible_transmission = False
    ob["cl_group"] = group
    ob["cl_energy"] = strength
    ob.light_linking.receiver_collection = _floor_exclusion()
    return ob


def _floor_exclusion():
    """Collection used by light linking: everything except the floor."""
    c = bpy.data.collections.get("cl_no_floor")
    if c is None:
        c = bpy.data.collections.new("cl_no_floor")
        fl = bpy.data.objects.get("floor")
        if fl is not None:
            c.objects.link(fl)
            for o, co in zip(c.objects, c.collection_objects):
                if o == fl:
                    co.light_linking.link_state = "EXCLUDE"
    return c


def floor(size=200.0):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size / 2)
    me = bpy.data.meshes.new("floor")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat("floor"))
    ob = link(bpy.data.objects.new("floor", me))
    ob["cl_floor"] = True
    return ob


def setup_lighting(target, radius, key_az=0.0, cam_az=35.0, scale=1.0):
    """The house light rig, scaled to a subject of bounding radius `radius`
    centred at `target` (floor at z=0).

    key : one big hard-ish spot, 45 deg above and in front, pooling on the floor.
    rim : faint ice-grey area light from behind + reflection cards.
    amb : very faint fill so carbon black reads (kept tiny).
    """
    t = Vector(target)
    R = radius
    lights = {}
    # KEY: spot, 45 deg elevation, from the front
    d = R * 4.2
    az, el = math.radians(key_az), math.radians(45)
    pos = t + d * Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    spot_angle = 2 * math.atan(1.3 * R / d)
    lights["key"] = _light("key_spot", "SPOT", 2100.0 * (d ** 2) / 16.0 * scale, pos,
                           t + Vector((0, 0, -0.15 * R)),
                           color=(1.0, 0.975, 0.95), group="key",
                           spot_size=spot_angle, spot_blend=0.65,
                           shadow_soft_size=0.06 * R)
    # RIM: ice-grey area from behind-left of camera's opposite side
    ice = hex_lin(ICE)
    rim_az = math.radians(cam_az + 180 + 25)
    rd = R * 3.2
    rpos = t + rd * Vector((math.sin(rim_az) * 0.82, -math.cos(rim_az) * 0.82, 0.62))
    lights["rim"] = _light("rim_area", "AREA", 420.0 * (rd ** 2) / 10.0 * scale, rpos,
                           t + Vector((0, 0, 0.2 * R)), color=ice, group="rim",
                           shape="RECTANGLE", size=R * 1.6, size_y=R * 0.5)
    rim_az2 = math.radians(cam_az + 180 - 40)
    rpos2 = t + rd * Vector((math.sin(rim_az2) * 0.85, -math.cos(rim_az2) * 0.85, 0.5))
    lights["rim2"] = _light("rim_area2", "AREA", 120.0 * (rd ** 2) / 10.0 * scale, rpos2,
                            t + Vector((0, 0, 0.2 * R)), color=ice, group="rim",
                            shape="RECTANGLE", size=R * 1.2, size_y=R * 0.4)
    # rim lights only outline the subject: they never light the floor, so
    # the floor pool comes from the key spot alone
    for k in ("rim", "rim2"):
        lights[k].light_linking.receiver_collection = _floor_exclusion()
    # reflection cards: a long overhead strip and a side strip
    lights["card_top"] = _card("card_top", (R * 3.5, R * 1.2),
                               t + Vector((0, R * 0.8, R * 2.6)), t,
                               4.0 * scale, ice, group="rim")
    lights["card_side"] = _card("card_side", (R * 1.0, R * 2.8),
                                t + Vector((-R * 2.6, R * 0.4, R * 0.8)), t,
                                2.5 * scale, ice, group="rim")
    lights["card_side2"] = _card("card_side2", (R * 1.0, R * 2.8),
                                 t + Vector((R * 2.8, R * 0.9, R * 0.8)), t,
                                 2.0 * scale, ice, group="rim")
    # key softbox: what metal 'sees' of the key; switches with the spot
    kpos = t + R * 3.0 * Vector((0, -0.70, 0.70))
    lights["card_key"] = _card("card_key", (R * 2.2, R * 1.4), kpos, t,
                               3.0 * scale, (1.0, 0.975, 0.95, 1), group="key")
    # AMBIENT: faint, wide, cool, from camera side high
    apos = t + Vector((R * 1.5, -R * 3.0, R * 2.5))
    lights["amb"] = _light("amb_area", "AREA", 30.0 * (R ** 2) * scale, apos, t,
                           color=hex_lin("#AFC0D6"), group="amb", shape="DISK",
                           size=R * 4.0)
    return lights


def set_group_energy(group: str, factor: float):
    """Scale all lights/cards of a group to factor x their rest energy."""
    for o in bpy.context.scene.objects:
        if o.get("cl_group") != group:
            continue
        base = o["cl_energy"]
        if o.type == "LIGHT":
            o.data.energy = base * factor
        else:
            m = o.data.materials[0]
            for n in m.node_tree.nodes:
                if n.type == "MATH":
                    n.inputs[1].default_value = base * factor
        o.hide_render = factor <= 0.0


# --------------------------------------------------------------------------
# Studio: everything a single-model render needs
# --------------------------------------------------------------------------
def studio(root, azimuth=None, elevation=None, lens=None, aspect=4 / 3, fill=None):
    """Floor + light rig + camera around root.

    A model may set custom properties on its root to tune its own framing:
    root["cam_az"], root["cam_el"], root["cam_lens"], root["cam_fill"],
    root["cam_target_z"] (fraction of height to aim at, default 0.45).
    Explicit arguments (e.g. from --az/--el) win over those."""
    target, radius, h, rxy = subject_frame(root)
    if "cam_target_z" in root:
        target = Vector((target.x, target.y, h * float(root["cam_target_z"])))
    azimuth = float(root.get("cam_az", 35.0)) if azimuth is None else azimuth
    elevation = float(root.get("cam_el", 18.0)) if elevation is None else elevation
    lens = float(root.get("cam_lens", 55.0)) if lens is None else lens
    fill = float(root.get("cam_fill", 0.86)) if fill is None else fill
    floor()
    setup_lighting(target, radius, cam_az=azimuth)
    cam = place_camera(target, radius, azimuth, elevation, lens, aspect, fill)
    return cam


# --------------------------------------------------------------------------
# Rendering
# --------------------------------------------------------------------------
@contextmanager
def render_lock(enabled=True):
    """Serialise heavy renders across processes (4 cores only)."""
    if not enabled:
        yield
        return
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with open(SCRATCH / "render.lock", "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


def configure(res, samples, threads=0):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = res
    s.render.resolution_percentage = 100
    s.cycles.samples = samples
    s.render.threads_mode = "FIXED" if threads else "AUTO"
    if threads:
        s.render.threads = threads


def render_png(path, res, samples, threads=0, lock=True):
    s = bpy.context.scene
    configure(res, samples, threads)
    s.render.image_settings.file_format = "PNG"
    s.render.filepath = str(path)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with render_lock(lock):
        t = time.time()
        bpy.ops.render.render(write_still=True)
    print(f"[rig] rendered {path} {res} {samples}spp in {time.time() - t:.1f}s")
    return path


def vignette_mask(w, h, inner=0.62, outer=1.02, cx=0.5, cy=0.5):
    """Elliptical mask: 1 inside, smooth to 0 at the frame edge."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (x / (w - 1) - cx) / 0.5
    ny = (y / (h - 1) - cy) / 0.5
    r = np.sqrt(nx ** 2 * 0.92 + ny ** 2 * 1.0)
    t = np.clip((r - inner) / (outer - inner), 0, 1)
    m = 1 - t * t * (3 - 2 * t)
    # hard guarantee: outermost 2% band is zero
    edge = np.minimum.reduce([x / w, 1 - x / w, y / h, 1 - y / h])
    m *= np.clip(edge / 0.02, 0, 1)
    return m


def post(img: np.ndarray, mask=None) -> np.ndarray:
    """img uint8 HxWx3 (AgX output on black) -> page-ready uint8.
    Multiplies by the vignette, then screen-blends onto BG_RGB so the
    darkest pixels and the whole border equal the page colour exactly."""
    f = img.astype(np.float32) / 255.0
    if mask is None:
        mask = vignette_mask(f.shape[1], f.shape[0])
    f = f * mask[..., None]
    bg = np.array(BG_RGB, np.float32) / 255.0
    out = 1 - (1 - f) * (1 - bg)
    return np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)


def load_rgb(path) -> np.ndarray:
    from PIL import Image
    return np.asarray(Image.open(path).convert("RGB"))


def save_webp(arr, path, max_bytes, q0=90):
    from PIL import Image
    im = Image.fromarray(arr)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    q = q0
    while True:
        im.save(path, "WEBP", quality=q, method=6)
        sz = os.path.getsize(path)
        if sz <= max_bytes or q <= 40:
            break
        q -= 4
    print(f"[rig] wrote {path} q={q} {sz / 1024:.0f} KB")
    return path


def ffmpeg_bin():
    b = shutil.which("ffmpeg")
    if b:
        return b
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def encode_videos(frames_glob, out_base: Path, max_bytes, fps=30,
                  crf_webm=36, crf_mp4=24):
    """frames_glob like /x/%04d.png -> out_base.webm + out_base.mp4, each
    re-encoded at higher CRF until under max_bytes."""
    ff = ffmpeg_bin()
    out_base.parent.mkdir(parents=True, exist_ok=True)
    results = {}
    for ext, crf in (("webm", crf_webm), ("mp4", crf_mp4)):
        out = out_base.with_suffix("." + ext)
        while True:
            if ext == "webm":
                codec = ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", str(crf),
                         "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
                         "-pix_fmt", "yuv420p"]
            else:
                codec = ["-c:v", "libx264", "-preset", "slow", "-crf", str(crf),
                         "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                         "-tune", "film"]
            cmd = [ff, "-y", "-loglevel", "error", "-framerate", str(fps),
                   "-i", str(frames_glob), *codec, "-an", str(out)]
            subprocess.run(cmd, check=True)
            sz = os.path.getsize(out)
            if sz <= max_bytes or crf >= 51:
                break
            crf += 2
        print(f"[rig] wrote {out} crf={crf} {sz / 1024:.0f} KB")
        results[ext] = (out, crf, sz)
    return results


# --------------------------------------------------------------------------
# Export
# --------------------------------------------------------------------------
def export_glb(root, path):
    """GLB of root's hierarchy with modifiers applied. Draco is attempted
    and silently skipped if the bpy wheel lacks the Draco library."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    objs = [o for o in hierarchy(root)]
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = root
    kw = dict(filepath=str(path), export_format="GLB", use_selection=True,
              export_apply=True, export_cameras=False, export_lights=False,
              export_extras=False)
    try:
        import io_scene_gltf2.io.com.draco as _d  # noqa
        draco_ok = _d.dll_exists(quiet=True) if hasattr(_d, "dll_exists") else False
    except Exception:
        draco_ok = False
    if draco_ok:
        kw.update(export_draco_mesh_compression_enable=True,
                  export_draco_mesh_compression_level=7)
    bpy.ops.export_scene.gltf(**kw)
    if not draco_ok:
        # pip bpy lacks the Draco bridge: compress afterwards with DracoPy
        try:
            sys.path.insert(0, str(HERE))
            import glb_draco
            raw = os.path.getsize(path)
            glb_draco.compress(str(path))
            draco_ok = True
            print(f"[rig] draco {raw / 1024:.0f} KB -> {os.path.getsize(path) / 1024:.0f} KB")
        except Exception as e:  # keep the plain GLB
            print(f"[rig] draco compression skipped: {e}")
    print(f"[rig] wrote {path} {os.path.getsize(path) / 1024:.0f} KB draco={draco_ok}")
    return path


# --------------------------------------------------------------------------
# High level jobs
# --------------------------------------------------------------------------
STILL_RES = (1600, 1200)
TURN_RES = (960, 720)
TURN_FRAMES = 120   # 4 s at 30 fps


def job_preview(slug, root, out=None, res=(640, 480), samples=12, threads=2,
                azimuth=None, elevation=None):
    studio(root, azimuth, elevation)
    tag = f"az{'def' if azimuth is None else int(azimuth)}_el{'def' if elevation is None else int(elevation)}"
    out = Path(out) if out else SCRATCH / slug / f"preview_{tag}.png"
    raw = out.with_name(out.stem + "_raw.png")
    render_png(raw, res, samples, threads, lock=False)
    from PIL import Image
    Image.fromarray(post(load_rgb(raw))).save(out)
    print(f"[rig] preview {out}")
    return out


def job_still(slug, root, samples=96):
    studio(root)
    raw = SCRATCH / slug / "still_raw.png"
    render_png(raw, STILL_RES, samples)
    out = MEDIA_MODELS / f"{slug}.webp"
    save_webp(post(load_rgb(raw)), out, 250 * 1024)
    # review copy (png) for the art director
    from PIL import Image
    Image.fromarray(post(load_rgb(raw))).save(SCRATCH / slug / "still.png")
    return out


def job_turntable(slug, root, samples=28, frames=TURN_FRAMES, threads=0):
    # turntables always frame the full rotation cylinder (root["turn_fill"])
    studio(root, fill=float(root.get("turn_fill", 0.86)))
    d = SCRATCH / slug / "turn"
    d.mkdir(parents=True, exist_ok=True)
    s = bpy.context.scene
    configure(TURN_RES, samples, threads)
    s.render.use_persistent_data = True
    s.render.image_settings.file_format = "PNG"
    mask = vignette_mask(*TURN_RES)
    from PIL import Image
    base_rot = root.rotation_euler.z
    for i in range(frames):
        fp = d / f"{i:04d}.png"
        if fp.exists():
            continue
        root.rotation_euler.z = base_rot + 2 * math.pi * i / frames
        bpy.context.view_layer.update()
        raw = d / f"raw_{i:04d}.png"
        s.render.filepath = str(raw)
        t = time.time()
        with render_lock(True):     # per frame, so other jobs can interleave
            bpy.ops.render.render(write_still=True)
        Image.fromarray(post(load_rgb(raw), mask)).save(fp)
        raw.unlink()
        print(f"[rig] {slug} frame {i + 1}/{frames} {time.time() - t:.1f}s", flush=True)
    root.rotation_euler.z = base_rot
    return encode_videos(d / "%04d.png", MEDIA_MODELS / f"{slug}-turn", 1450 * 1024)


def job_glb(slug, root):
    return export_glb(root, OUT_GLB / f"{slug}.glb")


def main(slug, build):
    """CLI for model scripts:
        python3 assets/blender/models/<slug>.py [preview|still|turntable|glb|all]
            [--az 35] [--el 18] [--samples N] [--res WxH]
    """
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", nargs="?", default="preview",
                    choices=["preview", "still", "turntable", "glb", "all"])
    ap.add_argument("--az", type=float, default=None)
    ap.add_argument("--el", type=float, default=None)
    ap.add_argument("--samples", type=int, default=0)
    ap.add_argument("--res", default="")
    ap.add_argument("--out", default="")
    a = ap.parse_args(argv)
    modes = ["glb", "still", "turntable"] if a.mode == "all" else [a.mode]
    for m in modes:
        reset_scene()
        root = build()
        if m == "preview":
            res = tuple(int(v) for v in a.res.split("x")) if a.res else (640, 480)
            job_preview(slug, root, a.out or None, res, a.samples or 12,
                        azimuth=a.az, elevation=a.el)
        elif m == "still":
            job_still(slug, root, a.samples or 96)
        elif m == "turntable":
            job_turntable(slug, root, a.samples or 28)
        elif m == "glb":
            job_glb(slug, root)
