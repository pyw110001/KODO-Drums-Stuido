"""
KODO Studio — Blender 5.1 Architectural Reconstruction of Slam Dunk Kamakura Crossing
(镰仓高校前 · 湘南海滨电铁道口 — Enoden 300-Series Car 356+305, 90s Anime Coastal Realism)

Unified 3D coastal crossing architecture matching all 3 reference panels + Gameplay camera:
  - Sloped coastal access road with white lane markings, zebra crosswalk, concrete curbs,
    stormwater drainage grates, and ribbed railway crossing deck
  - Left side: battered cut-stone retaining wall (間知石), iron top picket fence, overhanging
    summer broad-leaf trees with hand-painted alpha foliage cards casting dappled leaf shadows,
    and pastel hydrangea bushes (紫阳花) spilling over the mossy stone wall rim
  - Right side: white tubular steel pedestrian guardrails, concrete block wall, 2-story
    traditional Japanese coastal house with stepped dark-grey kawara tiled eaves, electrical
    relay cabinet, coastal greenery, and iconic orange-rimmed convex road safety mirror
  - Railway crossing (踏切): crushed granite ballast bed, creosote timber sleepers, twin 1067mm
    Cape-gauge steel rails, near & far crossing signal masts with diagonal yellow-black X
    crossbucks, hooded dual flashing red lamps (Anim_SignalRed_*), direction arrow boxes
    (Anim_SignalArrow_*), gate motor housings, and hinged barrier arms (Anim_GateArm_*)
  - Coastal utility/catenary poles with steel cantilever brackets, ceramic insulators, taut
    contact wire, sagging messenger wire, droppers, and overhead power lines
  - Dynamic 2-car articulated Enoden 300-series tram (Anim_EnodenTrain: Car 356 + Car 305)
    with recessed multi-pane windows, dark cabin interior with seats & handstraps, front/rear
    cabs, headlights, rooftop HVAC vents, articulated PS13 diamond pantograph reaching the
    contact wire, 3 articulated bogie trucks, and 6 independently pivoted wheelsets
  - Beyond tracks: trackside safety fence, Route 134 coastal road, low concrete seawall parapet,
    subdivided Shonan ocean surface (Anim_OceanWater), distant Enoshima island peninsula with
    forested hills & slender Sea Candle tower (StaticEnv_Enoshima), and bright summer sky dome (Anim_SkyDome)

Outputs:
  - workers/blender-assets/kamakura_crossing.blend
  - workers/blender-assets/baked/kamakura_lightmap.png (2048x2048 Cycles UV2 GI/AO irradiance)
  - workers/blender-assets/renders_kamakura/cam01..04 + detail renders
  - kamakura_crossing.glb + kamakura_lightmap.png copied to all 3 workspace model directories
"""

import json
import math
import os
import random
import shutil
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(BASE_DIR, "kamakura_textures")
BAKED_DIR = os.path.join(BASE_DIR, "baked")
RENDERS_DIR = os.path.join(BASE_DIR, "renders_kamakura")
BLEND_OUT = os.path.join(BASE_DIR, "kamakura_crossing.blend")
LIGHTMAP_OUT = os.path.join(BAKED_DIR, "kamakura_lightmap.png")

OUT_DIRS = [
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "apps", "web", "public", "models")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "packages", "remotion-engine", "public", "models")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "data", "assets", "models")),
]

# CLI flags for fast iteration:
#   --skip-bake      : skip 2048x2048 lightmap bake
#   --skip-renders   : skip 4-cam + detail renders
#   --skip-export    : skip GLB export
#   --fast           : lower render/bake samples & resolution for rapid preview
ARGS = set(sys.argv[sys.argv.index("--") + 1 :]) if "--" in sys.argv else set()
FAST_MODE = "--fast" in ARGS
SKIP_BAKE = "--skip-bake" in ARGS
SKIP_RENDERS = "--skip-renders" in ARGS
SKIP_EXPORT = "--skip-export" in ARGS

# ==============================================================================
# SCENE METRIC CONSTANTS (Blender Z-up, meters)
# Coordinate convention:
#   X : Railway track axis (-X left toward Enoshima / Fujisawa, +X right toward Kamakura)
#   Y : Road & coastal axis (-Y uphill foreground, 0.0 = track centerline, +Y toward Shonan sea)
#   Z : Elevation (0.0 = crossing road deck, +0.08 = top of steel rails)
# Three.js Y-up conversion: (x, y, z)_blender -> (x, z, -y)_threejs
# ==============================================================================
TRACK_Y = 0.0
RAIL_TOP_Z = 0.08
RAIL_GAUGE = 1.067  # Authentic Enoden 1067mm Cape narrow gauge
HALF_GAUGE = RAIL_GAUGE * 0.5
CONTACT_WIRE_Z = 4.95
MESSENGER_WIRE_Z = 5.68
ROAD_HALF_W = 2.70  # 5.40m asphalt carriageway
TRACK_HALF_LEN = 78.0

# Sun direction (vector pointing TOWARD the sun in Blender Z-up)
# High summer sun over Sagami Bay (+Y) slightly right (+X) -> dazzling sea glitter,
# sunlit left retaining wall, and crisp overhanging tree leaf shadows across the asphalt road!
SUN_DIR_BLENDER = Vector((0.26, 0.68, 0.68)).normalized()

# Gate hinge origins (Blender Z-up)
GATE_NEAR_PIVOT = (-2.22, -1.65, 0.96)
GATE_FAR_PIVOT = (2.32, 1.65, 0.96)

# Static lightmap groups (baked into kamakura_lightmap.png via UVMap_Light -> TEXCOORD_1)
LIGHTMAP_GROUPS = {
    "StaticEnv_Road": [],
    "StaticEnv_RetainingWall": [],
    "StaticEnv_House_Right": [],
    "StaticEnv_Ballast": [],
    "StaticEnv_Seawall": [],
    "StaticEnv_Enoshima": [],
}

# Dynamic animated root objects (hidden during static UV2 lightmap bake!)
DYNAMIC_BAKE_HIDE_ROOTS = []


def road_z(y):
    """Smooth C1 coastal road elevation profile: flat near crossing, climbing ~8.4 deg uphill for y < -5.0."""
    if y >= -5.0:
        return 0.0
    dy = -5.0 - y  # positive going uphill
    slope = 0.148  # ~8.4 deg iconic Kamakura hill slope so Cam 01 looks down over the train to the sea!
    blend = 4.0
    if dy < blend:
        return 0.5 * slope * (dy * dy) / blend
    return 0.5 * slope * blend + slope * (dy - blend)


def retaining_wall_height(y):
    """Single source of truth for left cut-stone retaining wall height along y (grounds wall, coping, fence & shrubs!)."""
    if y > -9.0:
        t = max(0.0, min(1.0, (-4.6 - y) / 4.4))
        return 0.25 + 2.20 * (t ** 0.78)
    return 2.45 + 0.02 * (-9.0 - y)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for k in LIGHTMAP_GROUPS:
        LIGHTMAP_GROUPS[k] = []
    DYNAMIC_BAKE_HIDE_ROOTS.clear()


def ensure_dirs():
    os.makedirs(BAKED_DIR, exist_ok=True)
    os.makedirs(RENDERS_DIR, exist_ok=True)
    for d in OUT_DIRS:
        os.makedirs(d, exist_ok=True)


def configure_cycles_gpu(samples=96):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.018
    scene.cycles.use_denoising = True
    if hasattr(scene.cycles, "denoiser"):
        try:
            scene.cycles.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            pass
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 32  # Plenty of bounces for overlapping foliage leaf cards!
    scene.cycles.sample_clamp_direct = 10.0
    scene.cycles.sample_clamp_indirect = 4.0

    # Enable RTX OptiX / CUDA
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.refresh_devices()
        gpu_found = False
        for backend in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = backend
                prefs.refresh_devices()
                for d in prefs.devices:
                    if d.type == backend:
                        d.use = True
                        gpu_found = True
                    else:
                        d.use = False
                if gpu_found:
                    scene.cycles.device = "GPU"
                    print(f"[CYCLES] GPU enabled: {backend}")
                    break
            except Exception:
                continue
        if not gpu_found:
            scene.cycles.device = "CPU"
            print("[CYCLES] Falling back to CPU")
    except Exception as exc:
        print(f"[CYCLES] Device config warning: {exc}")

    # Color management: AgX matching Three.js AgXToneMapping
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        try:
            scene.view_settings.look = "None"
        except Exception:
            pass
    scene.view_settings.exposure = 0.05
    scene.view_settings.gamma = 1.0


def load_image_safe(filename, colorspace="sRGB"):
    if not filename:
        return None
    path = os.path.join(TEX_DIR, filename)
    if not os.path.isfile(path):
        return None
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    try:
        img.pack()
    except Exception:
        pass
    return img


def make_pbr_mat(
    name,
    base_color=(0.8, 0.8, 0.8, 1.0),
    roughness=0.65,
    metallic=0.0,
    albedo_file=None,
    roughness_file=None,
    normal_file=None,
    emissive_file=None,
    normal_strength=0.65,
    uv_scale=(1.0, 1.0),
    emission_color=None,
    emission_strength=0.0,
    emit_from_albedo=0.0,
    alpha=1.0,
    use_albedo_alpha=False,
    alpha_clip=False,
    specular_ior=0.45,
    coat_weight=0.0,
    coat_roughness=0.2,
    double_sided=False,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    if double_sided:
        mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular_ior
    if coat_weight > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness

    vec_out = None
    if uv_scale != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        vec_out = mp.outputs["Vector"]

    img_a = load_image_safe(albedo_file, "sRGB")
    if img_a is not None:
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = img_a
        if vec_out is not None:
            nt.links.new(vec_out, tex_a.inputs["Vector"])
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
        if use_albedo_alpha:
            nt.links.new(tex_a.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP" if alpha_clip else "BLEND"
        if emit_from_albedo > 0.0 and emissive_file is None:
            nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit_from_albedo
    else:
        if emission_color is not None and emission_strength > 0.0 and emissive_file is None:
            bsdf.inputs["Emission Color"].default_value = emission_color
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    # Dedicated emissive texture (e.g. sign_arrow_emissive.png so ONLY the red arrow glows!)
    img_e = load_image_safe(emissive_file, "sRGB")
    if img_e is not None:
        tex_e = nt.nodes.new("ShaderNodeTexImage")
        tex_e.image = img_e
        if vec_out is not None:
            nt.links.new(vec_out, tex_e.inputs["Vector"])
        nt.links.new(tex_e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength if emission_strength > 0.0 else 3.5

    img_r = load_image_safe(roughness_file, "Non-Color")
    if img_r is not None:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        if vec_out is not None:
            nt.links.new(vec_out, tex_r.inputs["Vector"])
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    img_n = load_image_safe(normal_file, "Non-Color")
    if img_n is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_n
        if vec_out is not None:
            nt.links.new(vec_out, tex_n.inputs["Vector"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if not use_albedo_alpha and alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

    return mat


def register_lightmap(obj, group_key):
    if group_key and group_key in LIGHTMAP_GROUPS:
        LIGHTMAP_GROUPS[group_key].append(obj)
    return obj


def apply_box_uv_world(mesh, tile_u=3.0, tile_v=3.0, world_matrix=None, z_origin=0.0):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    mat_w = world_matrix if world_matrix is not None else Matrix.Identity(4)
    rot_w = mat_w.to_3x3()

    for face in bm.faces:
        n = (rot_w @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = mat_w @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x / tile_u, co.y / tile_v
            elif ax >= ay:
                u, v = co.y / tile_u, (co.z - z_origin) / tile_v
            else:
                u, v = co.x / tile_u, (co.z - z_origin) / tile_v
            loop[uv_layer].uv = (u, v)

    bm.to_mesh(mesh)
    bm.free()


def create_mesh_object(
    name,
    bm,
    mat,
    location=(0, 0, 0),
    rotation=(0, 0, 0),
    lightmap_group=None,
    smooth=False,
    parent=None,
):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    if parent is not None:
        obj.parent = parent
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for m in mat:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(mat)
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    if lightmap_group:
        register_lightmap(obj, lightmap_group)
    return obj


def add_box(
    name,
    size,
    location,
    mat,
    rotation=(0, 0, 0),
    bevel=0.0,
    uv_tile_world=None,
    uv_z_origin=0.0,
    lightmap_group=None,
    parent=None,
):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    bm.loops.layers.uv.verify()
    obj = create_mesh_object(
        name, bm, mat, location=location, rotation=rotation, lightmap_group=lightmap_group, parent=parent
    )
    if uv_tile_world is not None:
        mw = Matrix.Translation(Vector(location)) @ Euler(rotation, "XYZ").to_matrix().to_4x4()
        apply_box_uv_world(obj.data, uv_tile_world[0], uv_tile_world[1], mw, z_origin=uv_z_origin)
    else:
        apply_box_uv_world(obj.data, max(size[0], 0.4), max(size[2], size[1], 0.4))
    return obj


def add_cyl_beam(
    name,
    p0,
    p1,
    radius,
    mat,
    radius2=None,
    vertices=12,
    smooth=True,
    lightmap_group=None,
    parent=None,
):
    v0, v1 = Vector(p0), Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-4:
        return None
    mid = (v0 + v1) * 0.5
    rot = diff.to_track_quat("Z", "Y").to_euler()
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=vertices,
        radius1=radius,
        radius2=radius if radius2 is None else radius2,
        depth=length,
    )
    obj = create_mesh_object(
        name, bm, mat, location=mid, rotation=rot, lightmap_group=lightmap_group, smooth=smooth, parent=parent
    )
    apply_box_uv_world(obj.data, 1.0, 1.0)
    return obj


def add_uv_quad(
    name,
    corners,
    mat,
    uvs=((0, 0), (1, 0), (1, 1), (0, 1)),
    lightmap_group=None,
    parent=None,
):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    vs = [bm.verts.new(Vector(c)) for c in corners]
    f = bm.faces.new(vs)
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    return create_mesh_object(name, bm, mat, lightmap_group=lightmap_group, parent=parent)


def add_foliage_cards(bm, uv_layer, center, radius, rng, n_cards=4, vertical_bias=0.5):
    """
    Append `n_cards` overlapping softly-bent botanical foliage cards around `center`
    with exact [0,1]x[0,1] UV coordinates so hand-painted RGBA leaf/hydrangea sprites
    render as lush 90s anime foliage with ZERO faceted sphere artifacts!
    """
    c = Vector(center)
    for i in range(n_cards):
        yaw = (i / n_cards) * math.pi + rng.uniform(-0.35, 0.35)
        pitch = rng.uniform(-0.55, 0.55) * (1.0 - vertical_bias) + rng.uniform(-0.22, 0.22)
        roll = rng.uniform(-0.35, 0.35)
        rot = Euler((pitch, roll, yaw), "XYZ").to_matrix()
        w = radius * rng.uniform(1.65, 2.20)
        h = radius * rng.uniform(1.55, 2.10)
        # 2x2 subtly curved leaf frond card (9 verts, 4 quads) so cards catch organic light from all angles
        bow = radius * 0.24
        grid = []
        for iv, tv in enumerate((0.0, 0.5, 1.0)):
            row = []
            for iu, tu in enumerate((0.0, 0.5, 1.0)):
                lx = (tu - 0.5) * w
                lz = (tv - 0.5) * h
                ly = bow * (1.0 - 4.0 * ((tu - 0.5) ** 2 + (tv - 0.5) ** 2))
                wpos = c + rot @ Vector((lx, ly, lz))
                row.append((bm.verts.new(wpos), tu, tv))
            grid.append(row)
        for iv in range(2):
            for iu in range(2):
                v00, u00, w00 = grid[iv][iu]
                v10, u10, w10 = grid[iv][iu + 1]
                v11, u11, w11 = grid[iv + 1][iu + 1]
                v01, u01, w01 = grid[iv + 1][iu]
                f = bm.faces.new((v00, v10, v11, v01))
                for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                    loop[uv_layer].uv = uv


def add_catenary_wire(name, p0, p1, sag, radius, mat, segments=12, parent=None):
    v0, v1 = Vector(p0), Vector(p1)
    pts = []
    for i in range(segments + 1):
        t = i / segments
        p = v0.lerp(v1, t)
        p.z -= sag * 4.0 * t * (1.0 - t)
        pts.append(p)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    sides = 6
    rings = []
    for idx, p in enumerate(pts):
        if idx == 0:
            tang = (pts[1] - pts[0]).normalized()
        elif idx == len(pts) - 1:
            tang = (pts[-1] - pts[-2]).normalized()
        else:
            tang = (pts[idx + 1] - pts[idx - 1]).normalized()
        up = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((0, 1, 0))
        side_a = tang.cross(up).normalized()
        side_b = tang.cross(side_a).normalized()
        ring = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides
            offset = (side_a * math.cos(ang) + side_b * math.sin(ang)) * radius
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            for loop in f.loops:
                loop[uv_layer].uv = (i / max(1, segments), s / sides)

    return create_mesh_object(name, bm, mat, smooth=True, parent=parent)


# ==============================================================================
# 1. MATERIALS SUITE (Full 57-map Kamakura hand-painted 90s anime PBR suite)
# ==============================================================================
def build_materials():
    mats = {}

    # Road, crosswalk & concrete
    mats["asphalt"] = make_pbr_mat(
        "Mat_AsphaltRoad",
        base_color=(0.30, 0.32, 0.36, 1.0),
        roughness=0.84,
        albedo_file="asphalt_road_albedo.png",
        roughness_file="asphalt_road_roughness.png",
        normal_file="asphalt_road_normal.png",
        normal_strength=0.70,
    )
    mats["asphalt_slope"] = make_pbr_mat(
        "Mat_AsphaltSlope",
        base_color=(0.30, 0.32, 0.36, 1.0),
        roughness=0.84,
        albedo_file="asphalt_slope_albedo.png",
        roughness_file="asphalt_road_roughness.png",
        normal_file="asphalt_road_normal.png",
        normal_strength=0.65,
    )
    mats["asphalt_crosswalk"] = make_pbr_mat(
        "Mat_AsphaltCrosswalk",
        base_color=(0.32, 0.34, 0.38, 1.0),
        roughness=0.82,
        albedo_file="asphalt_crosswalk_albedo.png",
        roughness_file="asphalt_crosswalk_roughness.png",
        normal_file="asphalt_crosswalk_normal.png",
        normal_strength=0.65,
    )
    mats["road_paint"] = make_pbr_mat(
        "Mat_RoadWhitePaint",
        base_color=(0.88, 0.88, 0.85, 1.0),
        roughness=0.74,
        normal_file="asphalt_road_normal.png",
        normal_strength=0.25,
    )
    mats["concrete"] = make_pbr_mat(
        "Mat_SeawallConcrete",
        base_color=(0.64, 0.63, 0.60, 1.0),
        roughness=0.85,
        albedo_file="seawall_concrete_albedo.png",
        roughness_file="seawall_concrete_roughness.png",
        normal_file="seawall_concrete_normal.png",
        normal_strength=0.72,
    )
    mats["grate_steel"] = make_pbr_mat(
        "Mat_DrainageGrate",
        base_color=(0.20, 0.22, 0.25, 1.0),
        roughness=0.52,
        metallic=0.78,
    )

    # Left cut-stone retaining wall (V=0.84..1.00 is mossy top rim!)
    mats["stone_wall"] = make_pbr_mat(
        "Mat_StoneRetainingWall",
        base_color=(0.48, 0.49, 0.48, 1.0),
        roughness=0.88,
        albedo_file="stone_wall_albedo.png",
        roughness_file="stone_wall_roughness.png",
        normal_file="stone_wall_normal.png",
        normal_strength=0.95,
    )
    mats["earth_bank"] = make_pbr_mat(
        "Mat_EarthEmbankment",
        base_color=(0.16, 0.28, 0.14, 1.0),
        roughness=0.94,
    )

    # Right traditional Japanese house
    mats["house_wall"] = make_pbr_mat(
        "Mat_JapaneseHouseWall",
        base_color=(0.48, 0.44, 0.39, 1.0),
        roughness=0.84,
        albedo_file="house_wall_albedo.png",
        roughness_file="house_wall_roughness.png",
        normal_file="house_wall_normal.png",
        normal_strength=0.65,
    )
    mats["house_roof"] = make_pbr_mat(
        "Mat_JapaneseKawaraRoof",
        base_color=(0.20, 0.23, 0.28, 1.0),
        roughness=0.56,
        albedo_file="house_roof_albedo.png",
        roughness_file="house_roof_roughness.png",
        normal_file="house_roof_normal.png",
        normal_strength=0.88,
    )
    mats["house_trim"] = make_pbr_mat(
        "Mat_HouseDarkWood",
        base_color=(0.18, 0.15, 0.13, 1.0),
        roughness=0.78,
    )

    # Railway ballast, sleepers & steel rails
    mats["ballast"] = make_pbr_mat(
        "Mat_TrackBallast",
        base_color=(0.40, 0.37, 0.34, 1.0),
        roughness=0.94,
        albedo_file="track_ballast_albedo.png",
        roughness_file="track_ballast_roughness.png",
        normal_file="track_ballast_normal.png",
        normal_strength=1.0,
    )
    mats["sleeper"] = make_pbr_mat(
        "Mat_TimberSleeper",
        base_color=(0.24, 0.19, 0.15, 1.0),
        roughness=0.88,
        albedo_file="sleeper_albedo.png",
        roughness_file="sleeper_roughness.png",
        normal_file="sleeper_normal.png",
        normal_strength=0.82,
    )
    mats["rail_steel"] = make_pbr_mat(
        "Mat_RailSteel",
        base_color=(0.30, 0.26, 0.24, 1.0),
        roughness=0.34,
        metallic=0.88,
    )

    # Crossing hardware, barrier gate stripes, guardrails, utility poles, convex mirror
    mats["crossing_stripes"] = make_pbr_mat(
        "Mat_CrossingStripes",
        base_color=(0.94, 0.78, 0.15, 1.0),
        roughness=0.45,
        albedo_file="crossing_stripes_albedo.png",
        roughness_file="crossing_stripes_roughness.png",
        normal_file="crossing_stripes_normal.png",
        normal_strength=0.35,
    )
    mats["crossing_gate"] = make_pbr_mat(
        "Mat_CrossingGateArm",
        base_color=(0.94, 0.78, 0.15, 1.0),
        roughness=0.40,
        albedo_file="crossing_gate_albedo.png",
        roughness_file="crossing_stripes_roughness.png",
    )
    mats["white_pipe"] = make_pbr_mat(
        "Mat_WhiteGuardrail",
        base_color=(0.86, 0.88, 0.90, 1.0),
        roughness=0.44,
        metallic=0.14,
    )
    mats["dark_metal"] = make_pbr_mat(
        "Mat_DarkCrossingMetal",
        base_color=(0.11, 0.13, 0.16, 1.0),
        roughness=0.48,
        metallic=0.68,
    )
    # Authentic darker weathered steel-charcoal utility poles contrasting crisply against bright sky!
    mats["pole_steel"] = make_pbr_mat(
        "Mat_UtilityPole",
        base_color=(0.17, 0.19, 0.22, 1.0),
        roughness=0.68,
        metallic=0.38,
    )
    mats["wire_dark"] = make_pbr_mat(
        "Mat_CatenaryWire",
        base_color=(0.07, 0.08, 0.10, 1.0),
        roughness=0.42,
        metallic=0.72,
    )
    mats["ceramic_white"] = make_pbr_mat(
        "Mat_CeramicInsulator",
        base_color=(0.86, 0.88, 0.90, 1.0),
        roughness=0.22,
    )
    mats["control_box"] = make_pbr_mat(
        "Mat_RelayCabinet",
        base_color=(0.68, 0.70, 0.72, 1.0),
        roughness=0.52,
        metallic=0.25,
    )
    mats["mirror_orange"] = make_pbr_mat(
        "Mat_ConvexMirrorOrange",
        base_color=(0.86, 0.30, 0.06, 1.0),
        roughness=0.34,
        metallic=0.14,
    )
    # Highly reflective convex road mirror dome (Metallic=0.96, Roughness=0.03)
    mats["mirror_glass"] = make_pbr_mat(
        "Mat_ConvexMirrorGlass",
        base_color=(0.74, 0.84, 0.90, 1.0),
        roughness=0.03,
        metallic=0.96,
        coat_weight=0.25,
    )
    mats["sign_noparking"] = make_pbr_mat(
        "Mat_SignNoParking",
        base_color=(0.15, 0.35, 0.72, 1.0),
        roughness=0.38,
        albedo_file="sign_noparking_albedo.png",
    )

    # Dedicated independent materials for each animated crossing signal lens & arrow box!
    mats["signal_red_near_top"] = make_pbr_mat(
        "Mat_SignalRed_NearTop",
        base_color=(0.95, 0.06, 0.04, 1.0),
        roughness=0.16,
        emission_color=(1.0, 0.07, 0.04, 1.0),
        emission_strength=6.2,
    )
    mats["signal_red_near_bot"] = make_pbr_mat(
        "Mat_SignalRed_NearBot",
        base_color=(0.42, 0.03, 0.03, 1.0),
        roughness=0.22,
        emission_color=(0.92, 0.06, 0.04, 1.0),
        emission_strength=0.45,
    )
    mats["signal_red_far_top"] = make_pbr_mat(
        "Mat_SignalRed_FarTop",
        base_color=(0.42, 0.03, 0.03, 1.0),
        roughness=0.22,
        emission_color=(0.92, 0.06, 0.04, 1.0),
        emission_strength=0.45,
    )
    mats["signal_red_far_bot"] = make_pbr_mat(
        "Mat_SignalRed_FarBot",
        base_color=(0.95, 0.06, 0.04, 1.0),
        roughness=0.16,
        emission_color=(1.0, 0.07, 0.04, 1.0),
        emission_strength=6.2,
    )
    mats["signal_arrow_near"] = make_pbr_mat(
        "Mat_SignalArrow_Near",
        base_color=(0.06, 0.05, 0.05, 1.0),
        roughness=0.25,
        albedo_file="sign_arrow_albedo.png",
        emissive_file="sign_arrow_emissive.png",
        emission_strength=4.8,
    )
    mats["signal_arrow_far"] = make_pbr_mat(
        "Mat_SignalArrow_Far",
        base_color=(0.06, 0.05, 0.05, 1.0),
        roughness=0.25,
        albedo_file="sign_arrow_albedo.png",
        emissive_file="sign_arrow_emissive.png",
        emission_strength=4.8,
    )

    # Enoden 300-Series Train materials (Car 356 & Car 305 using exact livery maps!)
    mats["enoden_356"] = make_pbr_mat(
        "Mat_EnodenBody_356",
        base_color=(0.15, 0.39, 0.25, 1.0),
        roughness=0.38,
        metallic=0.10,
        albedo_file="enoden_body_albedo.png",
        roughness_file="enoden_body_roughness.png",
        normal_file="enoden_body_normal.png",
        normal_strength=0.45,
        coat_weight=0.25,
        coat_roughness=0.22,
    )
    mats["enoden_305"] = make_pbr_mat(
        "Mat_EnodenBody_305",
        base_color=(0.15, 0.39, 0.25, 1.0),
        roughness=0.38,
        metallic=0.10,
        albedo_file="enoden_body_305_albedo.png",
        roughness_file="enoden_body_roughness.png",
        normal_file="enoden_body_normal.png",
        normal_strength=0.45,
        coat_weight=0.25,
        coat_roughness=0.22,
    )
    # Match exact sRGB values of enoden_body_albedo.png (`#2C6E49` green, `#EED98B` cream)
    mats["enoden_green"] = make_pbr_mat(
        "Mat_EnodenGreen",
        base_color=(0.028, 0.158, 0.072, 1.0),  # Linear equivalent of #2C6E49!
        roughness=0.38,
        metallic=0.08,
        coat_weight=0.22,
        coat_roughness=0.24,
    )
    mats["enoden_cream"] = make_pbr_mat(
        "Mat_EnodenCream",
        base_color=(0.86, 0.70, 0.26, 1.0),  # Linear equivalent of #EED98B!
        roughness=0.40,
        metallic=0.04,
        coat_weight=0.18,
        coat_roughness=0.26,
    )
    mats["enoden_roof"] = make_pbr_mat(
        "Mat_EnodenRoof",
        base_color=(0.42, 0.46, 0.49, 1.0),
        roughness=0.68,
        metallic=0.22,
    )
    mats["enoden_glass"] = make_pbr_mat(
        "Mat_EnodenGlass",
        base_color=(0.06, 0.14, 0.18, 1.0),
        roughness=0.06,
        metallic=0.14,
        alpha=0.46,
        specular_ior=0.80,
        double_sided=True,
    )
    mats["enoden_interior"] = make_pbr_mat(
        "Mat_EnodenInterior",
        base_color=(0.04, 0.06, 0.07, 1.0),
        roughness=0.92,
    )
    mats["enoden_seat"] = make_pbr_mat(
        "Mat_EnodenSeat",
        base_color=(0.06, 0.16, 0.13, 1.0),
        roughness=0.88,
    )
    mats["enoden_bogie"] = make_pbr_mat(
        "Mat_EnodenBogie",
        base_color=(0.07, 0.08, 0.09, 1.0),
        roughness=0.58,
        metallic=0.72,
    )
    mats["enoden_headlight"] = make_pbr_mat(
        "Mat_EnodenHeadlight",
        base_color=(1.0, 0.96, 0.82, 1.0),
        roughness=0.12,
        emission_color=(1.0, 0.94, 0.76, 1.0),
        emission_strength=3.8,
    )
    mats["enoden_taillight"] = make_pbr_mat(
        "Mat_EnodenTaillight",
        base_color=(0.72, 0.08, 0.06, 1.0),
        roughness=0.18,
    )
    mats["enoden_bellows"] = make_pbr_mat(
        "Mat_EnodenBellows",
        base_color=(0.10, 0.11, 0.13, 1.0),
        roughness=0.88,
    )

    # Hand-painted RGBA Foliage Cutout Cards (Tree Canopy + Hydrangeas + Right Greenery)
    mats["tree_bark"] = make_pbr_mat(
        "Mat_TreeBark",
        base_color=(0.16, 0.12, 0.09, 1.0),
        roughness=0.92,
    )
    mats["tree_canopy"] = make_pbr_mat(
        "Mat_TreeCanopy",
        base_color=(0.14, 0.34, 0.12, 1.0),
        roughness=0.74,
        albedo_file="tree_canopy_albedo.png",
        roughness_file="tree_canopy_roughness.png",
        normal_file="tree_canopy_normal.png",
        normal_strength=0.45,
        use_albedo_alpha=True,
        alpha_clip=True,
        double_sided=True,
    )
    mats["hydrangea_bush"] = make_pbr_mat(
        "Mat_HydrangeaBush",
        base_color=(0.55, 0.62, 0.85, 1.0),
        roughness=0.72,
        albedo_file="hydrangea_foliage_albedo.png",
        roughness_file="hydrangea_foliage_roughness.png",
        normal_file="hydrangea_foliage_normal.png",
        normal_strength=0.45,
        use_albedo_alpha=True,
        alpha_clip=True,
        double_sided=True,
    )

    # Shonan Ocean Water (Vibrant shimmering Shonan turquoise-cerulean + dazzling sunlit sparkles!)
    # Near-unity IOR (1.02) & low Specular IOR Level prevent 89-deg grazing Fresnel from washing the sea
    # out to flat white sky mirror, letting rich Shonan turquoise & crisp wave sparkles shine to the horizon!
    mat_ocean = bpy.data.materials.new("Mat_ShonanOcean")
    mat_ocean.use_nodes = True
    nt = mat_ocean.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.18
    bsdf.inputs["Metallic"].default_value = 0.0
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = 1.02
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.06
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["UV"], sep.inputs["Vector"])

    # Rich Shonan turquoise-azure coastal depth gradient (#1B7FA8 -> #0E5A8A) for crisp sky-sea horizon separation!
    # NOTE: Set elements[1] (the end stop) BEFORE calling elements.new(...) so the end stop is NOT left pure white!
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.68, 0.90, 0.96, 1.0)     # Crisp white shoreline surf foam
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.004, 0.085, 0.24, 1.0)   # Deep Shonan horizon azure (#0E5A8A linear)
    e1 = ramp.color_ramp.elements.new(0.015)
    e1.color = (0.012, 0.21, 0.39, 1.0)                             # Vibrant shallow turquoise (#1B7FA8 linear)
    e2 = ramp.color_ramp.elements.new(0.18)
    e2.color = (0.006, 0.13, 0.31, 1.0)                             # Mid Sagami cerulean-turquoise
    nt.links.new(sep.outputs["Y"], ramp.inputs["Fac"])

    # Horizontal coastal swell & sparkling white sun-glitter highlights across the sea!
    mp_sh = nt.nodes.new("ShaderNodeMapping")
    mp_sh.inputs["Scale"].default_value = (18.0, 140.0, 1.0)
    nt.links.new(tc.outputs["UV"], mp_sh.inputs["Vector"])
    noise_sh = nt.nodes.new("ShaderNodeTexNoise")
    noise_sh.inputs["Scale"].default_value = 6.5
    noise_sh.inputs["Detail"].default_value = 8.0
    noise_sh.inputs["Roughness"].default_value = 0.65
    nt.links.new(mp_sh.outputs["Vector"], noise_sh.inputs["Vector"])

    ramp_wave = nt.nodes.new("ShaderNodeValToRGB")
    ramp_wave.color_ramp.elements[0].position = 0.50
    ramp_wave.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_wave.color_ramp.elements[1].position = 0.74
    ramp_wave.color_ramp.elements[1].color = (0.14, 0.42, 0.58, 1.0)
    nt.links.new(noise_sh.outputs["Fac"], ramp_wave.inputs["Fac"])

    # Crisp dazzling sunlit diamond sparkles across the Shonan water!
    mp_gl = nt.nodes.new("ShaderNodeMapping")
    mp_gl.inputs["Scale"].default_value = (95.0, 280.0, 1.0)
    nt.links.new(tc.outputs["UV"], mp_gl.inputs["Vector"])
    noise_gl = nt.nodes.new("ShaderNodeTexNoise")
    noise_gl.inputs["Scale"].default_value = 4.2
    noise_gl.inputs["Detail"].default_value = 4.0
    nt.links.new(mp_gl.outputs["Vector"], noise_gl.inputs["Vector"])
    ramp_gl = nt.nodes.new("ShaderNodeValToRGB")
    ramp_gl.color_ramp.elements[0].position = 0.67
    ramp_gl.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_gl.color_ramp.elements[1].position = 0.78
    ramp_gl.color_ramp.elements[1].color = (1.0, 0.98, 0.90, 1.0)
    nt.links.new(noise_gl.outputs["Fac"], ramp_gl.inputs["Fac"])

    # NOTE: In Blender 4/5 ShaderNodeMix (data_type="RGBA"), Factor=inputs[0], A=inputs[6], B=inputs[7], Result=outputs[2]!
    mix_w = nt.nodes.new("ShaderNodeMix")
    mix_w.data_type = "RGBA"
    mix_w.blend_type = "ADD"
    mix_w.inputs[0].default_value = 0.34
    nt.links.new(ramp.outputs["Color"], mix_w.inputs[6])
    nt.links.new(ramp_wave.outputs["Color"], mix_w.inputs[7])

    mix_gl = nt.nodes.new("ShaderNodeMix")
    mix_gl.data_type = "RGBA"
    mix_gl.blend_type = "ADD"
    mix_gl.inputs[0].default_value = 0.48
    nt.links.new(mix_w.outputs[2], mix_gl.inputs[6])
    nt.links.new(ramp_gl.outputs["Color"], mix_gl.inputs[7])

    nt.links.new(mix_gl.outputs[2], bsdf.inputs["Base Color"])
    nt.links.new(mix_gl.outputs[2], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 0.16

    # Hand-painted ocean_water_normal.png tiled across water for crisp sparkling wave reflections!
    img_wn = load_image_safe("ocean_water_normal.png", "Non-Color")
    if img_wn is not None:
        mp_w = nt.nodes.new("ShaderNodeMapping")
        mp_w.inputs["Scale"].default_value = (42.0, 32.0, 1.0)
        nt.links.new(tc.outputs["UV"], mp_w.inputs["Vector"])
        tex_wn = nt.nodes.new("ShaderNodeTexImage")
        tex_wn.image = img_wn
        nt.links.new(mp_w.outputs["Vector"], tex_wn.inputs["Vector"])
        nm_w = nt.nodes.new("ShaderNodeNormalMap")
        nm_w.inputs["Strength"].default_value = 0.85
        nt.links.new(tex_wn.outputs["Color"], nm_w.inputs["Color"])
        nt.links.new(nm_w.outputs["Normal"], bsdf.inputs["Normal"])
    mats["ocean"] = mat_ocean

    # Enoshima island (atmospheric deep coastal pine green + subtle distant town + slender lighthouse)
    mats["enoshima_forest"] = make_pbr_mat(
        "Mat_EnoshimaForest",
        base_color=(0.06, 0.19, 0.22, 1.0),
        roughness=0.92,
    )
    mats["enoshima_town"] = make_pbr_mat(
        "Mat_EnoshimaTown",
        base_color=(0.56, 0.64, 0.70, 1.0),
        roughness=0.82,
    )
    mats["enoshima_tower"] = make_pbr_mat(
        "Mat_EnoshimaSeaCandle",
        base_color=(0.68, 0.76, 0.84, 1.0),
        roughness=0.48,
    )

    # Summer Sky Dome using shonan_sky_dome_albedo.png (vivid cerulean blue + crisp anime white cumulus clouds!)
    img_sky = load_image_safe("shonan_sky_dome_albedo.png", "sRGB") or load_image_safe("shonan_sky_albedo.png", "sRGB")
    mat_sky = bpy.data.materials.new("Mat_ShonanSkyDome")
    mat_sky.use_nodes = True
    mat_sky.use_backface_culling = False
    nt_s = mat_sky.node_tree
    bsdf_s = nt_s.nodes["Principled BSDF"]
    bsdf_s.inputs["Roughness"].default_value = 1.0
    bsdf_s.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf_s.inputs:
        bsdf_s.inputs["Specular IOR Level"].default_value = 0.0
    if img_sky is not None:
        tex_s = nt_s.nodes.new("ShaderNodeTexImage")
        tex_s.image = img_sky
        # Boost contrast slightly so white summer cumulus clouds pop crisply against rich cerulean sky under AgX!
        bc_s = nt_s.nodes.new("ShaderNodeBrightContrast")
        bc_s.inputs["Bright"].default_value = -0.05
        bc_s.inputs["Contrast"].default_value = 0.22
        nt_s.links.new(tex_s.outputs["Color"], bc_s.inputs["Color"])
        nt_s.links.new(bc_s.outputs["Color"], bsdf_s.inputs["Base Color"])
        nt_s.links.new(bc_s.outputs["Color"], bsdf_s.inputs["Emission Color"])
        bsdf_s.inputs["Emission Strength"].default_value = 1.05
    mats["sky_dome"] = mat_sky

    return mats


# ==============================================================================
# 2. SLOPED COASTAL ROAD, CROSSWALK, SIDEWALKS, CURBS & CROSSING DECK
# ==============================================================================
def build_road_and_crossing_deck(mats):
    # A. Sloped asphalt road from Y = -28.0m down to Y = -4.60m using asphalt_slope_albedo.png!
    # U in [0..1] across road width (-2.70..+2.70) automatically aligns white edge stripes cleanly!
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    y_samples = [-28.0 + i * 0.65 for i in range(36)] + [-4.60]
    x_pts = [-ROAD_HALF_W, -1.35, 0.0, 1.35, ROAD_HALF_W]
    grid = []
    for y in y_samples:
        z = road_z(y)
        row = []
        for x in x_pts:
            u = (x + ROAD_HALF_W) / (2.0 * ROAD_HALF_W)
            v = (y + 28.0) / 5.4
            row.append((bm.verts.new((x, y, z)), u, v))
        grid.append(row)
    for iy in range(len(grid) - 1):
        for ix in range(len(x_pts) - 1):
            v00, u00, w00 = grid[iy][ix]
            v10, u10, w10 = grid[iy][ix + 1]
            v11, u11, w11 = grid[iy + 1][ix + 1]
            v01, u01, w01 = grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_layer].uv = uv
    create_mesh_object("Road_AsphaltSlope", bm, mats["asphalt_slope"], lightmap_group="StaticEnv_Road")

    # B. Flat Zebra Crosswalk approach zone (Y = -4.60m .. -2.35m) using asphalt_crosswalk_albedo.png!
    add_uv_quad(
        "Road_ZebraCrosswalk",
        ((-ROAD_HALF_W, -4.60, 0.0), (ROAD_HALF_W, -4.60, 0.0), (ROAD_HALF_W, -2.35, 0.0), (-ROAD_HALF_W, -2.35, 0.0)),
        mats["asphalt_crosswalk"],
        uvs=((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)),
        lightmap_group="StaticEnv_Road",
    )
    # Crisp white stop line right before crosswalk (Y = -4.68m)
    add_box(
        "Road_StopLine",
        (4.56, 0.20, 0.006),
        (0.0, -4.68, road_z(-4.68) + 0.004),
        mats["road_paint"],
        lightmap_group="StaticEnv_Road",
    )
    # Short asphalt apron between crosswalk (-2.35) and crossing deck (-1.35)
    add_uv_quad(
        "Road_CrossingApron",
        ((-ROAD_HALF_W, -2.35, 0.0), (ROAD_HALF_W, -2.35, 0.0), (ROAD_HALF_W, -1.35, 0.0), (-ROAD_HALF_W, -1.35, 0.0)),
        mats["asphalt"],
        uvs=((0.0, 0.0), (1.3, 0.0), (1.3, 0.35), (0.0, 0.35)),
        lightmap_group="StaticEnv_Road",
    )

    # C. Concrete curbs & right pedestrian sidewalk following road_z(y)
    y_curb = [-28.0 + i * 0.8 for i in range(32)] + [-2.2]
    bm_lc = bmesh.new()
    uv_lc = bm_lc.loops.layers.uv.verify()
    lc_rings = []
    for y in y_curb:
        z = road_z(y)
        lc_rings.append([
            bm_lc.verts.new((-2.70, y, z - 0.04)),
            bm_lc.verts.new((-2.70, y, z + 0.11)),
            bm_lc.verts.new((-2.98, y, z + 0.12)),
            bm_lc.verts.new((-2.98, y, z - 0.04)),
        ])
    for i in range(len(lc_rings) - 1):
        r0, r1 = lc_rings[i], lc_rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            f = bm_lc.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            for loop in f.loops:
                loop[uv_lc].uv = (i * 0.25, k * 0.25)
    create_mesh_object("Road_LeftCurb", bm_lc, mats["concrete"], lightmap_group="StaticEnv_Road")

    bm_rc = bmesh.new()
    uv_rc = bm_rc.loops.layers.uv.verify()
    rc_rings = []
    for y in y_curb:
        z = road_z(y)
        rc_rings.append([
            bm_rc.verts.new((2.70, y, z - 0.04)),
            bm_rc.verts.new((2.70, y, z + 0.13)),
            bm_rc.verts.new((3.95, y, z + 0.15)),
            bm_rc.verts.new((3.95, y, z - 0.04)),
        ])
    for i in range(len(rc_rings) - 1):
        r0, r1 = rc_rings[i], rc_rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            f = bm_rc.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            for loop in f.loops:
                loop[uv_rc].uv = (i * 0.25, k * 0.25)
    create_mesh_object("Road_RightSidewalk", bm_rc, mats["concrete"], lightmap_group="StaticEnv_Road")

    # Metal stormwater drainage grates embedded along right gutter (Arch_RoadDetails, keeps UV2 clean!)
    for idx, gy in enumerate((-4.35, -3.45, -2.55)):
        add_box(
            f"Arch_RoadDetail_DrainFrame_{idx}",
            (0.28, 0.78, 0.016),
            (2.54, gy, 0.004),
            mats["grate_steel"],
        )
        for s in range(7):
            sy = gy - 0.30 + s * 0.10
            add_box(
                f"Arch_RoadDetail_DrainBar_{idx}_{s}",
                (0.22, 0.028, 0.020),
                (2.54, sy, 0.006),
                mats["dark_metal"],
            )

    # Left gravel/concrete verge apron covering space between retaining wall end (-4.6) & west ballast (-1.5)
    add_box(
        "Road_WestVergeApron",
        (14.0, 4.2, 0.16),
        (-9.95, -3.45, -0.09),
        mats["concrete"],
        uv_tile_world=(3.5, 3.5),
        lightmap_group="StaticEnv_Road",
    )

    # Ribbed concrete railway crossing deck planks (踏切板) between & outside rails
    for tag, cy in (("Near", -0.98), ("Far", 0.98)):
        add_box(
            f"CrossingDeck_Outer_{tag}",
            (5.70, 0.72, 0.12),
            (0.0, cy, 0.00),
            mats["concrete"],
            bevel=0.01,
            uv_tile_world=(2.4, 2.4),
            lightmap_group="StaticEnv_Road",
        )
    add_box(
        "CrossingDeck_Center",
        (5.70, 0.93, 0.12),
        (0.0, 0.0, 0.00),
        mats["concrete"],
        bevel=0.008,
        uv_tile_world=(2.4, 2.4),
        lightmap_group="StaticEnv_Road",
    )
    for side_x in (-2.75, 2.75):
        add_box(
            f"CrossingDeck_Edge_{side_x:+.1f}",
            (0.14, 2.65, 0.014),
            (side_x, 0.0, 0.062),
            mats["crossing_stripes"],
            lightmap_group="StaticEnv_Road",
        )

    # Route 134 Coastal Highway: split central hero segment (-18..+18m) for clean UV2 + far wings outside lightmap!
    add_box(
        "Route134_Roadway_Center",
        (36.0, 6.65, 0.22),
        (0.0, 5.275, -0.46),
        mats["asphalt"],
        uv_tile_world=(5.0, 5.0),
        lightmap_group="StaticEnv_Road",
    )
    for wing_tag, wx in (("West", -51.5), ("East", 51.5)):
        add_box(
            f"Arch_Route134_Wing_{wing_tag}",
            (67.0, 6.65, 0.22),
            (wx, 5.275, -0.46),
            mats["asphalt"],
            uv_tile_world=(5.0, 5.0),
        )
    for ly in (2.30, 8.20):
        add_box(
            f"Arch_Route134_Line_{ly:.1f}",
            (164.0, 0.13, 0.008),
            (0.0, ly, -0.346),
            mats["road_paint"],
        )
    for ix in range(-18, 19):
        add_box(
            f"Arch_Route134_Dash_{ix}",
            (2.2, 0.12, 0.008),
            (ix * 4.5, 5.25, -0.346),
            mats["road_paint"],
        )


# ==============================================================================
# 3. LEFT SIDE: CUT-STONE RETAINING WALL, IRON FENCE, ANIME TREE & HYDRANGEAS
# ==============================================================================
def build_left_slope_and_foliage(mats):
    # Battered cut-stone retaining wall (間知石) along left side of slope (Y = -28.0 .. -4.6m)
    # Tapers cleanly down to curb before the tracks so Cam 03 has unobstructed view along coastal tracks!
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    y_pts = [-28.0 + i * 1.1 for i in range(21)] + [-4.6]
    rings = []
    for y in y_pts:
        z_base = road_z(y) - 0.05
        h = retaining_wall_height(y)
        batter = h * 0.24
        x_toe = -2.96
        x_top = x_toe - batter
        r = [
            bm.verts.new((x_toe, y, z_base)),
            bm.verts.new((x_top, y, z_base + h)),
            bm.verts.new((x_top - 0.55, y, z_base + h)),
            bm.verts.new((x_top - 0.55, y, z_base)),
        ]
        rings.append((r, y, z_base, h))

    for i in range(len(rings) - 1):
        r0, y0, zb0, h0 = rings[i]
        r1, y1, zb1, h1 = rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            for loop in f.loops:
                co = loop.vert.co
                zb = road_z(co.y) - 0.05
                hl = retaining_wall_height(co.y)
                v_norm = max(0.0, min(1.0, (co.z - zb) / max(0.35, hl)))
                loop[uv_layer].uv = (co.y / 2.6, v_norm)
    bm.faces.new(rings[0][0][::-1])
    bm.faces.new(rings[-1][0])
    create_mesh_object("Left_StoneRetainingWall", bm, mats["stone_wall"], lightmap_group="StaticEnv_RetainingWall")

    # Concrete coping slab along top of retaining wall
    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.verify()
    c_rings = []
    for y in y_pts:
        z_base = road_z(y) - 0.05
        h = retaining_wall_height(y)
        x_top = -2.96 - h * 0.24
        z_t = z_base + h
        c_rings.append([
            bm_c.verts.new((x_top + 0.06, y, z_t)),
            bm_c.verts.new((x_top + 0.06, y, z_t + 0.14)),
            bm_c.verts.new((x_top - 0.42, y, z_t + 0.14)),
            bm_c.verts.new((x_top - 0.42, y, z_t)),
        ])
    for i in range(len(c_rings) - 1):
        r0, r1 = c_rings[i], c_rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            f = bm_c.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            for loop in f.loops:
                loop[uv_c].uv = (i * 0.3, k * 0.25)
    create_mesh_object("Left_WallCoping", bm_c, mats["concrete"], lightmap_group="StaticEnv_RetainingWall")

    # Sloped green hillside earth embankment behind the stone wall
    bm_e = bmesh.new()
    uv_e = bm_e.loops.layers.uv.verify()
    e_rows = []
    for y in [-28.0, -22.0, -16.0, -10.0, -6.5, -4.8]:
        z0 = road_z(y) + (2.50 if y <= -9.0 else max(0.25, 0.25 + 2.20 * max(0.0, (-4.6 - y) / 4.4)))
        e_rows.append([
            bm_e.verts.new((-3.6, y, z0)),
            bm_e.verts.new((-7.5, y, z0 + 1.3)),
            bm_e.verts.new((-16.5, y, z0 + 2.8)),
        ])
    for i in range(len(e_rows) - 1):
        for j in range(2):
            f = bm_e.faces.new((e_rows[i][j], e_rows[i][j + 1], e_rows[i + 1][j + 1], e_rows[i + 1][j]))
            for loop in f.loops:
                loop[uv_e].uv = (i * 0.4, j * 0.5)
    create_mesh_object("Left_HillsideBank", bm_e, mats["earth_bank"], lightmap_group="StaticEnv_RetainingWall")

    # Dark charcoal iron picket fence running atop the left retaining wall (Panel 1 left edge!)
    fence_ys = [-24.5 + i * 0.85 for i in range(18)]
    fence_pts_bot = []
    fence_pts_top = []
    for y in fence_ys:
        h_w = 2.45 + 0.02 * max(0.0, -8.5 - y)
        z_top = road_z(y) + h_w + 0.10
        x_top = -2.96 - h_w * 0.24 - 0.14
        p_bot = Vector((x_top, y, z_top))
        p_top = Vector((x_top, y, z_top + 1.05))
        fence_pts_bot.append(p_bot)
        fence_pts_top.append(p_top)
        add_cyl_beam(f"Arch_WallFence_Post_{y:.1f}", p_bot, p_top, 0.022, mats["dark_metal"], vertices=8)
        if len(fence_pts_bot) >= 2:
            pb0, pb1 = fence_pts_bot[-2], fence_pts_bot[-1]
            pt0, pt1 = fence_pts_top[-2], fence_pts_top[-1]
            add_cyl_beam(f"Arch_WallFence_TopRail_{y:.1f}", pt0, pt1, 0.020, mats["dark_metal"], vertices=8)
            add_cyl_beam(f"Arch_WallFence_BotRail_{y:.1f}", pb0 + Vector((0, 0, 0.16)), pb1 + Vector((0, 0, 0.16)), 0.016, mats["dark_metal"], vertices=8)
            for k in (1, 2, 3):
                t = k / 4.0
                add_cyl_beam(
                    f"Arch_WallFence_Picket_{y:.1f}_{k}",
                    pb0.lerp(pb1, t) + Vector((0, 0, 0.16)),
                    pt0.lerp(pt1, t),
                    0.009,
                    mats["dark_metal"],
                    vertices=6,
                )

    # Hand-painted pastel lavender/blue hydrangea bushes (紫阳花) firmly GROUNDED on the stone wall crest!
    # Every cluster computes exact wall crest (x_top, z_top) via retaining_wall_height(by) — ZERO floating shrubs!
    rng = random.Random(42)
    bm_hyd = bmesh.new()
    uv_hyd = bm_hyd.loops.layers.uv.verify()
    bm_hyd_base = bmesh.new()
    uv_hyd_base = bm_hyd_base.loops.layers.uv.verify()

    hydrangea_clusters = [
        (-15.0, 0.62, True),
        (-13.8, 0.68, True),
        (-12.6, 0.66, True),
        (-11.4, 0.62, True),
        (-10.2, 0.58, True),
        (-9.1, 0.50, False),
        (-8.1, 0.44, False),
    ]
    for by, rad, has_flowers in hydrangea_clusters:
        h_wall = retaining_wall_height(by)
        x_crest = -2.96 - h_wall * 0.24 - 0.14
        z_crest = road_z(by) - 0.05 + h_wall + 0.02  # Seated directly into wall coping with zero gap!
        add_foliage_cards(bm_hyd_base, uv_hyd_base, (x_crest - 0.10, by, z_crest + 0.04), rad * 0.90, rng, n_cards=4, vertical_bias=0.35)
        if has_flowers:
            add_foliage_cards(bm_hyd, uv_hyd, (x_crest + 0.18, by, z_crest + 0.20), rad * 0.86, rng, n_cards=4, vertical_bias=0.45)

    create_mesh_object("Props_Hydrangeas_Foliage", bm_hyd_base, mats["tree_canopy"], smooth=True)
    create_mesh_object("Props_Hydrangeas_Flowers", bm_hyd, mats["hydrangea_bush"], smooth=True)

    # Overhanging Summer Coastal Broad-Leaf Trees:
    # Kept cleanly back on the upper-left corner (X <= -3.2m in mid-frame so Enoshima on upper-left horizon stays
    # 100% OPEN in Cam 01!), while high uphill branches reach across the road to cast rich dappled leaf shadows!
    tree_specs = [
        ((-5.5, -16.6), [
            ((-5.2, -16.6, 3.6), (-3.2, -16.0, 5.2), 0.16, 0.08),
            ((-3.2, -16.0, 5.2), (-1.4, -15.6, 5.9), 0.08, 0.03),
            ((-5.2, -16.6, 3.9), (-3.0, -17.8, 5.7), 0.14, 0.06),
            ((-3.0, -17.8, 5.7), (-0.8, -17.4, 6.4), 0.06, 0.025),
        ]),
        ((-5.6, -21.2), [
            ((-5.3, -21.2, 4.0), (-2.4, -20.2, 5.8), 0.18, 0.09),
            ((-2.4, -20.2, 5.8), (1.0, -19.2, 6.5), 0.09, 0.03),
            ((-5.3, -21.2, 4.3), (-2.6, -22.2, 6.3), 0.14, 0.06),
            ((-2.6, -22.2, 6.3), (1.2, -21.6, 6.9), 0.06, 0.025),
        ]),
    ]
    bm_fol = bmesh.new()
    uv_fol = bm_fol.loops.layers.uv.verify()

    for t_idx, ((tx, ty), branches) in enumerate(tree_specs):
        tz_base = road_z(ty) + 2.0
        add_cyl_beam(
            f"Props_OverhangTree_Trunk_{t_idx}",
            (tx, ty, tz_base),
            (tx + 0.2, ty, tz_base + 2.5),
            0.28,
            mats["tree_bark"],
            radius2=0.20,
            vertices=10,
        )
        for b_idx, (p0, p1, r0, r1) in enumerate(branches):
            v0 = Vector((p0[0], p0[1], road_z(p0[1]) + p0[2] - 0.7))
            v1 = Vector((p1[0], p1[1], road_z(p1[1]) + p1[2] - 0.7))
            add_cyl_beam(f"Props_OverhangTree_Branch_{t_idx}_{b_idx}", v0, v1, r0, mats["tree_bark"], radius2=r1, vertices=8)

            for c in range(7):
                frac = 0.25 + 0.75 * (c / 6.0)
                base_p = v0.lerp(v1, frac)
                off = Vector((rng.uniform(-0.45, 0.45), rng.uniform(-0.45, 0.45), rng.uniform(-0.20, 0.35)))
                add_foliage_cards(bm_fol, uv_fol, base_p + off, rng.uniform(0.58, 0.85), rng, n_cards=3, vertical_bias=0.25)

    # Top-left framing foliage + high uphill canopy casting bold dappled leaf shadows across foreground asphalt!
    canopy_shadow_clusters = [
        (-4.0, -17.4, 4.55, 0.96),
        (-3.0, -16.8, 5.10, 0.90),
        (-4.2, -15.2, 4.35, 0.84),
        # High uphill shadow canopy projecting dramatic dappled summer leaf shadows across the road in Cam 01/04!
        (-1.4, -17.8, 5.85, 1.05),
        (0.2, -17.2, 6.05, 1.00),
        (1.6, -16.8, 6.20, 0.92),
        (-1.2, -20.0, 6.25, 1.10),
        (0.6, -19.4, 6.45, 1.05),
        (2.0, -19.0, 6.60, 0.95),
        (-0.6, -22.2, 6.45, 1.05),
        (1.2, -21.8, 6.65, 0.95),
    ]
    for cx, cy, ch, rad in canopy_shadow_clusters:
        cz = road_z(cy) + ch
        add_foliage_cards(bm_fol, uv_fol, (cx, cy, cz), rad, rng, n_cards=4, vertical_bias=0.18)

    create_mesh_object("Props_OverhangTree_Foliage", bm_fol, mats["tree_canopy"], smooth=True)


# ==============================================================================
# 4. RIGHT SIDE: WHITE GUARDRAILS, JAPANESE HOUSE, RELAY BOX & CONVEX MIRROR
# ==============================================================================
def build_right_side_architecture(mats):
    # White tubular steel pedestrian guardrails along right sidewalk (X = +2.84m)
    post_ys = [-23.5 + i * 1.42 for i in range(14)]  # Y = -23.5 .. -5.04m
    gx = 2.84
    prev_p = None
    for idx, y in enumerate(post_ys):
        z0 = road_z(y) + 0.13
        p_bot = Vector((gx, y, z0))
        p_top = Vector((gx, y, z0 + 0.86))
        add_cyl_beam(f"Arch_Guardrail_PostA_{idx:02d}", p_bot, p_top, 0.032, mats["white_pipe"], vertices=10)
        if prev_p is not None:
            for rh, tag in ((0.82, "Top"), (0.46, "Mid")):
                add_cyl_beam(
                    f"Arch_Guardrail_RailA_{tag}_{idx:02d}",
                    prev_p + Vector((0, 0, rh)),
                    p_bot + Vector((0, 0, rh)),
                    0.026,
                    mats["white_pipe"],
                    vertices=10,
                )
        prev_p = p_bot

    # Short crossing-corner pedestrian guardrail right before tracks (Y = -3.30 .. -1.65m)
    seg_b_ys = [-3.30, -2.48, -1.65]
    prev_p = None
    for idx, y in enumerate(seg_b_ys):
        z0 = 0.13
        p_bot = Vector((gx, y, z0))
        p_top = Vector((gx, y, z0 + 0.88))
        add_cyl_beam(f"Arch_Guardrail_PostB_{idx}", p_bot, p_top, 0.034, mats["white_pipe"], vertices=10)
        if prev_p is not None:
            for rh, tag in ((0.84, "Top"), (0.48, "Mid")):
                add_cyl_beam(
                    f"Arch_Guardrail_RailB_{tag}_{idx}",
                    prev_p + Vector((0, 0, rh)),
                    p_bot + Vector((0, 0, rh)),
                    0.026,
                    mats["white_pipe"],
                    vertices=10,
                )
        prev_p = p_bot

    # Concrete boundary wall behind right sidewalk (X = +3.85m)
    bm_bw = bmesh.new()
    uv_bw = bm_bw.loops.layers.uv.verify()
    bw_ys = [-23.5 + i * 1.42 for i in range(14)]
    bw_rings = []
    for y in bw_ys:
        z0 = road_z(y) + 0.12
        h = 1.25 if y < -8.0 else 1.02
        bw_rings.append([
            bm_bw.verts.new((3.78, y, z0)),
            bm_bw.verts.new((3.78, y, z0 + h)),
            bm_bw.verts.new((4.06, y, z0 + h)),
            bm_bw.verts.new((4.06, y, z0)),
        ])
    for i in range(len(bw_rings) - 1):
        r0, r1 = bw_rings[i], bw_rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            f = bm_bw.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            for loop in f.loops:
                loop[uv_bw].uv = (i * 0.45, k * 0.35)
    create_mesh_object("Right_BoundaryWall", bm_bw, mats["concrete"], lightmap_group="StaticEnv_House_Right")

    # Compact grey steel railway relay box tucked neatly at X = +3.68m, Y = -2.65m (doesn't block `356`!)
    add_box(
        "Arch_ControlBox_Plinth",
        (0.68, 0.85, 0.28),
        (3.68, -2.65, 0.14),
        mats["concrete"],
        bevel=0.015,
        lightmap_group="StaticEnv_House_Right",
    )
    add_box(
        "Arch_ControlBox_Cabinet",
        (0.52, 0.66, 1.12),
        (3.68, -2.65, 0.84),
        mats["control_box"],
        bevel=0.018,
    )
    add_box(
        "Arch_ControlBox_Hood",
        (0.58, 0.72, 0.07),
        (3.68, -2.65, 1.42),
        mats["control_box"],
        bevel=0.01,
    )

    # Traditional 2-Story Japanese Coastal House Edge nudged +0.80m right so eaves frame border cleanly!
    base_z = road_z(-15.5)
    hx_shift = 0.80
    add_box(
        "Right_House_Body",
        (6.8, 14.5, 6.6),
        (7.70 + hx_shift, -15.2, base_z + 3.3),
        mats["house_wall"],
        bevel=0.02,
        uv_tile_world=(3.2, 3.2),
        lightmap_group="StaticEnv_House_Right",
    )
    for wy in (-10.6, -14.2, -17.8):
        for wz in (base_z + 2.05, base_z + 4.45):
            for dy_s in (-0.70, 0.0, 0.70):
                add_box(
                    f"Arch_HouseDetail_WinPost_{wy:.0f}_{wz:.0f}_{dy_s:+.1f}",
                    (0.12, 0.07, 1.14),
                    (4.28 + hx_shift, wy + dy_s, wz),
                    mats["house_trim"],
                )
            for dz_s in (-0.54, 0.54):
                add_box(
                    f"Arch_HouseDetail_WinRail_{wy:.0f}_{wz:.0f}_{dz_s:+.1f}",
                    (0.14, 1.48, 0.08),
                    (4.28 + hx_shift, wy, wz + dz_s),
                    mats["house_trim"],
                )
            add_box(
                f"Arch_HouseDetail_WinBack_{wy:.0f}_{wz:.0f}",
                (0.04, 1.34, 1.02),
                (4.32 + hx_shift, wy, wz),
                mats["enoden_interior"],
            )
            add_box(
                f"Right_House_WinGlass_{wy:.0f}_{wz:.0f}",
                (0.03, 1.32, 1.00),
                (4.26 + hx_shift, wy, wz),
                mats["enoden_glass"],
            )

    def add_kawara_eave(name, x_in, x_out, y0, y1, z_high, z_low):
        bm_r = bmesh.new()
        uv_r = bm_r.loops.layers.uv.verify()
        thick = 0.14
        v0 = bm_r.verts.new((x_in, y0, z_high))
        v1 = bm_r.verts.new((x_in, y1, z_high))
        v2 = bm_r.verts.new((x_out, y1, z_low))
        v3 = bm_r.verts.new((x_out, y0, z_low))
        v4 = bm_r.verts.new((x_in, y0, z_high - thick))
        v5 = bm_r.verts.new((x_in, y1, z_high - thick))
        v6 = bm_r.verts.new((x_out, y1, z_low - thick))
        v7 = bm_r.verts.new((x_out, y0, z_low - thick))
        for fverts in ((v0, v1, v2, v3), (v7, v6, v5, v4), (v3, v2, v6, v7), (v0, v3, v7, v4), (v1, v5, v6, v2)):
            f = bm_r.faces.new(fverts)
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_r].uv = (co.y / 2.2, (co.x - x_out) / 2.0)
        create_mesh_object(name, bm_r, mats["house_roof"], lightmap_group="StaticEnv_House_Right")
        n_tiles = int((y1 - y0) / 0.34)
        for t in range(n_tiles):
            ty = y0 + 0.17 + t * 0.34
            add_cyl_beam(
                f"Arch_HouseDetail_{name}_TileLip_{t:02d}",
                (x_out - 0.04, ty, z_low - 0.02),
                (x_out + 0.35, ty, z_low + 0.12),
                0.065,
                mats["house_roof"],
                vertices=8,
            )

    add_kawara_eave("Right_House_LowerEave", 4.55 + hx_shift, 3.25 + hx_shift, -19.2, -7.8, base_z + 3.40, base_z + 2.70)
    add_kawara_eave("Right_House_UpperEave", 7.80 + hx_shift, 3.35 + hx_shift, -22.5, -8.2, base_z + 7.45, base_z + 5.55)
    add_box(
        "Arch_HouseDetail_Ridge",
        (0.32, 14.6, 0.28),
        (7.70 + hx_shift, -15.3, base_z + 7.55),
        mats["house_roof"],
        bevel=0.03,
    )

    # Lush PURE GREEN coastal garden shrubs along right boundary wall (uses tree_canopy cards, NO purple!)
    rng_r = random.Random(108)
    bm_rs = bmesh.new()
    uv_rs = bm_rs.loops.layers.uv.verify()
    for sx, sy, sr in ((3.65, -7.6, 0.62), (3.72, -6.5, 0.56), (3.58, -5.5, 0.48), (3.80, -8.6, 0.60)):
        sz = road_z(sy) + 0.85
        add_foliage_cards(bm_rs, uv_rs, (sx, sy, sz), sr, rng_r, n_cards=4, vertical_bias=0.35)
    create_mesh_object("Props_RightShrubs", bm_rs, mats["tree_canopy"], smooth=True)

    # Iconic Orange-Rimmed Convex Road Safety Mirror (カーブミラー)
    mx, my = 3.18, -4.95
    mz0 = road_z(my) + 0.13
    # Pole terminates cleanly behind mirror bracket (mz0 + 2.38) so it NEVER pokes through the top of the mirror!
    mz_top = mz0 + 2.38
    add_cyl_beam("Arch_ConvexMirror_Pole", (mx, my, mz0), (mx, my, mz_top), 0.042, mats["mirror_orange"], vertices=12)
    for bz in (mz0 + 0.65, mz0 + 1.15):
        add_cyl_beam(f"Arch_ConvexMirror_Band_{bz:.2f}", (mx, my, bz), (mx, my, bz + 0.24), 0.045, mats["white_pipe"], vertices=12)

    m_center = Vector((mx - 0.18, my - 0.18, mz0 + 2.38))
    # Tilted down-inward (66 deg) so mirror glass reflects the dark asphalt slope, green foliage & crossing!
    m_rot = Euler((math.radians(66.0), 0.0, math.radians(24.0)), "XYZ")

    bm_bez = bmesh.new()
    bmesh.ops.create_cone(bm_bez, cap_ends=True, segments=28, radius1=0.38, radius2=0.39, depth=0.12)
    create_mesh_object("Arch_ConvexMirror_Hood", bm_bez, mats["mirror_orange"], location=m_center, rotation=m_rot, smooth=True)

    bm_tr = bmesh.new()
    bmesh.ops.create_cone(bm_tr, cap_ends=True, segments=28, radius1=0.355, radius2=0.355, depth=0.128)
    create_mesh_object("Arch_ConvexMirror_Trim", bm_tr, mats["white_pipe"], location=m_center, rotation=m_rot, smooth=True)

    bm_mg = bmesh.new()
    bmesh.ops.create_uvsphere(bm_mg, u_segments=24, v_segments=14, radius=0.34)
    for v in bm_mg.verts:
        v.co.z = v.co.z * 0.22 - 0.068
    create_mesh_object("Arch_ConvexMirror_Glass", bm_mg, mats["mirror_glass"], location=m_center, rotation=m_rot, smooth=True)

    add_cyl_beam(
        "Arch_ConvexMirror_Bracket",
        (mx, my, m_center.z - 0.02),
        (m_center.x + 0.08, m_center.y + 0.12, m_center.z - 0.02),
        0.024,
        mats["dark_metal"],
        vertices=8,
    )


# ==============================================================================
# 5. RAILWAY TRACKS, CROSSING SIGNALS, HINGED GATE ARMS & OVERHEAD CATENARY
# ==============================================================================
def build_railway_and_crossing_signals(mats):
    # Crushed granite ballast trapezoid embankment: central hero [-18..+18m] in StaticEnv_Ballast, far wings in Arch!
    for tag, x0, x1, lm_grp in (
        ("WestHero", -18.0, -2.84, "StaticEnv_Ballast"),
        ("EastHero", 2.84, 18.0, "StaticEnv_Ballast"),
        ("WestFar", -TRACK_HALF_LEN, -18.0, None),
        ("EastFar", 18.0, TRACK_HALF_LEN, None),
    ):
        bm_b = bmesh.new()
        uv_b = bm_b.loops.layers.uv.verify()
        prof = [(-1.55, -0.22), (-1.05, -0.02), (1.05, -0.02), (1.55, -0.22)]
        segs = 10
        rings = []
        for s in range(segs + 1):
            x = x0 + (x1 - x0) * (s / segs)
            rings.append([bm_b.verts.new((x, py, pz)) for (py, pz) in prof])
        for s in range(segs):
            r0, r1 = rings[s], rings[s + 1]
            for k in range(3):
                f = bm_b.faces.new((r0[k], r0[k + 1], r1[k + 1], r1[k]))
                for loop in f.loops:
                    co = loop.vert.co
                    loop[uv_b].uv = (co.x / 2.6, co.y / 2.6)
        create_mesh_object(f"Arch_Ballast_{tag}" if lm_grp is None else f"Track_Ballast_{tag}", bm_b, mats["ballast"], lightmap_group=lm_grp)

    # Individual creosote timber sleepers spaced every 0.64m (Arch_TimberSleepers -> keeps UV2 atlas ultra-clean!)
    bm_sl = bmesh.new()
    uv_sl = bm_sl.loops.layers.uv.verify()
    x_pos = -72.0
    while x_pos <= 72.0:
        if abs(x_pos) > 3.05:
            ret = bmesh.ops.create_cube(bm_sl, size=1.0)
            bmesh.ops.scale(bm_sl, vec=Vector((0.21, 1.98, 0.11)), verts=ret["verts"])
            bmesh.ops.translate(bm_sl, vec=Vector((x_pos, TRACK_Y, -0.04)), verts=ret["verts"])
        x_pos += 0.64
    for f in bm_sl.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_sl].uv = (co.y / 1.5, co.x / 0.5)
    create_mesh_object("Arch_TimberSleepers", bm_sl, mats["sleeper"])

    # Twin continuous 1067mm Cape-gauge steel I-profile rails (top of rail at Z = +0.08m)
    for tag, ry in (("Near", -HALF_GAUGE), ("Far", HALF_GAUGE)):
        bm_r = bmesh.new()
        uv_r = bm_r.loops.layers.uv.verify()
        rail_prof = [
            (-0.055, -0.025), (0.055, -0.025), (0.055, -0.008), (0.014, 0.005),
            (0.014, 0.052), (0.032, 0.058), (0.032, RAIL_TOP_Z), (-0.032, RAIL_TOP_Z),
            (-0.032, 0.058), (-0.014, 0.052), (-0.014, 0.005), (-0.055, -0.008),
        ]
        n_p = len(rail_prof)
        r_start = [bm_r.verts.new((-TRACK_HALF_LEN, ry + dy, z)) for (dy, z) in rail_prof]
        r_end = [bm_r.verts.new((TRACK_HALF_LEN, ry + dy, z)) for (dy, z) in rail_prof]
        for k in range(n_p):
            kn = (k + 1) % n_p
            f = bm_r.faces.new((r_start[k], r_start[kn], r_end[kn], r_end[k]))
            for loop in f.loops:
                loop[uv_r].uv = (loop.vert.co.x / 2.0, k / n_p)
        create_mesh_object(f"Arch_Rail_{tag}", bm_r, mats["rail_steel"])

    # Japanese railway crossing signal mast (踏切警報機)
    def build_signal_mast(tag, base_xy, facing_sign, red_top_mat, red_bot_mat, arrow_mat):
        sx, sy = base_xy
        add_box(f"Arch_Crossbuck_{tag}_Plinth", (0.52, 0.52, 0.34), (sx, sy, 0.17), mats["concrete"], bevel=0.015)
        add_cyl_beam(
            f"Arch_Crossbuck_{tag}_Mast",
            (sx, sy, 0.34),
            (sx, sy, 4.38),
            0.062,
            mats["crossing_stripes"],
            vertices=14,
        )
        add_cyl_beam(
            f"Arch_Crossbuck_{tag}_Bell",
            (sx, sy, 4.38),
            (sx, sy, 4.58),
            0.095,
            mats["dark_metal"],
            radius2=0.055,
            vertices=14,
        )

        # Yellow-Black Diagonal X Crossbuck (踏切警標) at Z = 3.60m
        cb_y = sy + facing_sign * 0.085
        for b_idx, ang in enumerate((math.radians(45.0), math.radians(-45.0))):
            add_box(
                f"Arch_Crossbuck_{tag}_Blade_{b_idx}",
                (1.06, 0.028, 0.155),
                (sx, cb_y, 3.60),
                mats["crossing_stripes"],
                rotation=(0.0, ang, 0.0),
                bevel=0.005,
                uv_tile_world=(0.62, 0.62),
            )

        # Dual vertically stacked red flashing signal lamps at Z = 2.86m (Top) & Z = 2.40m (Bot)
        for l_tag, lz, l_mat in (("Top", 2.86, red_top_mat), ("Bot", 2.40, red_bot_mat)):
            lamp_y = sy + facing_sign * 0.14
            add_cyl_beam(
                f"Arch_SignalHousing_{tag}_{l_tag}_Body",
                (sx, sy, lz),
                (sx, lamp_y + facing_sign * 0.05, lz),
                0.135,
                mats["dark_metal"],
                vertices=18,
            )
            bm_h = bmesh.new()
            uv_h = bm_h.loops.layers.uv.verify()
            segs = 14
            r_in, r_out = 0.128, 0.142
            y_back = lamp_y + facing_sign * 0.02
            y_front = lamp_y + facing_sign * 0.24
            ring_b_in, ring_b_out, ring_f_in, ring_f_out = [], [], [], []
            for s in range(segs + 1):
                ang = -math.radians(15.0) + math.radians(210.0) * (s / segs)
                cx = sx + math.cos(ang) * r_in
                cz = lz + math.sin(ang) * r_in
                cx2 = sx + math.cos(ang) * r_out
                cz2 = lz + math.sin(ang) * r_out
                yf = y_back + (y_front - y_back) * (0.45 + 0.55 * max(0.0, math.sin(ang)))
                ring_b_in.append(bm_h.verts.new((cx, y_back, cz)))
                ring_b_out.append(bm_h.verts.new((cx2, y_back, cz2)))
                ring_f_in.append(bm_h.verts.new((cx, yf, cz)))
                ring_f_out.append(bm_h.verts.new((cx2, yf, cz2)))
            for s in range(segs):
                bm_h.faces.new((ring_b_out[s], ring_b_out[s + 1], ring_f_out[s + 1], ring_f_out[s]))
                bm_h.faces.new((ring_b_in[s + 1], ring_b_in[s], ring_f_in[s], ring_f_in[s + 1]))
                bm_h.faces.new((ring_f_in[s], ring_f_out[s], ring_f_out[s + 1], ring_f_in[s + 1]))
            for f in bm_h.faces:
                for loop in f.loops:
                    loop[uv_h].uv = (0.5, 0.5)
            create_mesh_object(f"Arch_SignalHousing_{tag}_{l_tag}_Hood", bm_h, mats["dark_metal"], smooth=True)

            bm_l = bmesh.new()
            uv_l = bm_l.loops.layers.uv.verify()
            bmesh.ops.create_uvsphere(bm_l, u_segments=20, v_segments=10, radius=0.112)
            for v in bm_l.verts:
                v.co.y = v.co.y * 0.28
            for f in bm_l.faces:
                for loop in f.loops:
                    loop[uv_l].uv = (0.5 + loop.vert.co.x * 4.0, 0.5 + loop.vert.co.z * 4.0)
            lens_obj = create_mesh_object(
                f"Anim_SignalRed_{tag}{l_tag}",
                bm_l,
                l_mat,
                location=(sx, lamp_y + facing_sign * 0.065, lz),
                smooth=True,
            )
            lens_obj.visible_shadow = False

        # Square black direction arrow box (Z = 1.80m) with crisp glowing red `←`
        box_y = sy + facing_sign * 0.10
        add_box(
            f"Arch_SignalHousing_{tag}_ArrowBox",
            (0.42, 0.16, 0.36),
            (sx, box_y, 1.80),
            mats["dark_metal"],
            bevel=0.012,
        )
        add_box(
            f"Arch_SignalHousing_{tag}_ArrowVisor",
            (0.44, 0.14, 0.02),
            (sx, box_y + facing_sign * 0.11, 1.97),
            mats["dark_metal"],
        )
        ay = box_y + facing_sign * 0.086
        hw, hh = 0.175, 0.145
        if facing_sign < 0:
            corners = ((sx - hw, ay, 1.80 - hh), (sx + hw, ay, 1.80 - hh), (sx + hw, ay, 1.80 + hh), (sx - hw, ay, 1.80 + hh))
        else:
            corners = ((sx + hw, ay, 1.80 - hh), (sx - hw, ay, 1.80 - hh), (sx - hw, ay, 1.80 + hh), (sx + hw, ay, 1.80 + hh))
        add_uv_quad(f"Anim_SignalArrow_{tag}", corners, arrow_mat)

    build_signal_mast(
        "Near",
        (-2.55, -2.18),
        -1.0,
        mats["signal_red_near_top"],
        mats["signal_red_near_bot"],
        mats["signal_arrow_near"],
    )
    build_signal_mast(
        "Far",
        (2.68, 1.98),
        -1.0,
        mats["signal_red_far_top"],
        mats["signal_red_far_bot"],
        mats["signal_arrow_far"],
    )

    # Crossing Barrier Gate Housings (STATIC) & Sleek Hinged Gate Arms (DYNAMIC Anim_GateArm_*)
    def build_gate_assembly(tag, pivot_xyz, arm_dir_x):
        px, py, pz = pivot_xyz
        hx = px
        hy = py - 0.14 if tag == "Near" else py + 0.14
        add_box(f"Arch_GateHousing_{tag}_Plinth", (0.48, 0.48, 0.24), (hx, hy, 0.12), mats["concrete"], bevel=0.012)
        add_box(
            f"Arch_GateHousing_{tag}_Box",
            (0.36, 0.34, 1.06),
            (hx, hy, 0.77),
            mats["crossing_stripes"],
            bevel=0.025,
            uv_tile_world=(0.55, 0.55),
        )
        add_box(f"Arch_GateHousing_{tag}_Cap", (0.38, 0.36, 0.10), (hx, hy, 1.32), mats["dark_metal"], bevel=0.02)
        add_cyl_beam(
            f"Arch_GateHousing_{tag}_Axle",
            (px, hy, pz),
            (px, py + (0.04 if tag == "Near" else -0.04), pz),
            0.055,
            mats["dark_metal"],
            vertices=14,
        )

        # Dynamic hinged barrier arm mesh built strictly in LOCAL SPACE around origin (0,0,0) = hinge joint!
        # Uses `crossing_gate_albedo.png` (crisp yellow-black vertical bands WITH red reflector tabs!)
        # Spans 5.05m cleanly across the full carriageway!
        bm_arm = bmesh.new()
        uv_arm = bm_arm.loops.layers.uv.verify()

        def append_gate_seg(x0, x1, h0, h1, depth_y):
            v0 = bm_arm.verts.new((x0, -depth_y * 0.5, -h0 * 0.5))
            v1 = bm_arm.verts.new((x1, -depth_y * 0.5, -h1 * 0.5))
            v2 = bm_arm.verts.new((x1, -depth_y * 0.5, h1 * 0.5))
            v3 = bm_arm.verts.new((x0, -depth_y * 0.5, h0 * 0.5))
            v4 = bm_arm.verts.new((x0, depth_y * 0.5, -h0 * 0.5))
            v5 = bm_arm.verts.new((x1, depth_y * 0.5, -h1 * 0.5))
            v6 = bm_arm.verts.new((x1, depth_y * 0.5, h1 * 0.5))
            v7 = bm_arm.verts.new((x0, depth_y * 0.5, h0 * 0.5))
            faces = [
                (v0, v1, v2, v3),  # front (-Y)
                (v5, v4, v7, v6),  # back (+Y)
                (v3, v2, v6, v7),  # top
                (v4, v5, v1, v0),  # bottom
                (v1, v5, v6, v2),  # tip
                (v4, v0, v3, v7),  # butt
            ]
            for fv in faces:
                f = bm_arm.faces.new(fv)
                for loop in f.loops:
                    co = loop.vert.co
                    u = (abs(co.x) / 2.25)
                    v = 0.5 + co.z / max(0.08, max(h0, h1))
                    loop[uv_arm].uv = (u, max(0.02, min(0.98, v)))

        # Rear counterweight butt & main tapered barrier pole extending 5.05m across the road
        append_gate_seg(-0.62 * arm_dir_x, 0.0, 0.13, 0.10, 0.085)
        append_gate_seg(0.0, 5.05 * arm_dir_x, 0.095, 0.055, 0.068)

        arm_obj = create_mesh_object(
            f"Anim_GateArm_{tag}",
            bm_arm,
            mats["crossing_gate"],
            location=pivot_xyz,
            rotation=(0.0, 0.0, 0.0),
        )
        DYNAMIC_BAKE_HIDE_ROOTS.append(arm_obj)

    build_gate_assembly("Near", GATE_NEAR_PIVOT, +1.0)
    build_gate_assembly("Far", GATE_FAR_PIVOT, -1.0)

    # Blue/Red Circular Japanese No-Parking Road Sign on Left Foreground (Panel 1 & 2 left!)
    npx, npy = -3.02, -5.25
    npz0 = road_z(npy) + 0.10
    add_cyl_beam("Arch_NoParkingSign_Post", (npx, npy, npz0), (npx, npy, npz0 + 2.38), 0.028, mats["white_pipe"], vertices=10)
    bm_np = bmesh.new()
    uv_np = bm_np.loops.layers.uv.verify()
    sign_r = 0.28
    segs = 28
    front_vs, back_vs = [], []
    for s in range(segs):
        ang = 2.0 * math.pi * s / segs
        cx = math.cos(ang) * sign_r
        cz = math.sin(ang) * sign_r
        front_vs.append(bm_np.verts.new((cx, -0.012, cz)))
        back_vs.append(bm_np.verts.new((cx, 0.012, cz)))
    f_front = bm_np.faces.new(front_vs)
    for loop in f_front.loops:
        co = loop.vert.co
        loop[uv_np].uv = (0.5 + co.x / (2.0 * sign_r), 0.5 + co.z / (2.0 * sign_r))
    f_back = bm_np.faces.new(back_vs[::-1])
    for loop in f_back.loops:
        loop[uv_np].uv = (0.05, 0.05)
    for s in range(segs):
        sn = (s + 1) % segs
        f_rim = bm_np.faces.new((front_vs[s], back_vs[s], back_vs[sn], front_vs[sn]))
        for loop in f_rim.loops:
            loop[uv_np].uv = (0.05, 0.05)
    create_mesh_object(
        "Arch_NoParkingSign",
        bm_np,
        mats["sign_noparking"],
        location=(npx, npy - 0.02, npz0 + 2.15),
    )

    # Trackside Utility / Catenary Poles & Overhead Wires along coastal track
    pole_xs = [-58.0, -45.5, -33.0, -20.5, -9.8, -3.15, 3.85, 16.5, 29.0, 41.5, 54.0]
    pole_y = 1.58
    for p_idx, px in enumerate(pole_xs):
        add_cyl_beam(
            f"Arch_UtilityPole_{p_idx:02d}_Mast",
            (px, pole_y, -0.25),
            (px, pole_y, 7.25),
            0.125,
            mats["pole_steel"],
            radius2=0.078,
            vertices=12,
        )
        add_cyl_beam(
            f"Arch_UtilityPole_{p_idx:02d}_UpperArm",
            (px, pole_y, 6.05),
            (px, -0.35, MESSENGER_WIRE_Z),
            0.026,
            mats["dark_metal"],
            vertices=8,
        )
        add_cyl_beam(
            f"Arch_UtilityPole_{p_idx:02d}_LowerStrut",
            (px, pole_y, 5.10),
            (px, 0.15, 5.60),
            0.022,
            mats["dark_metal"],
            vertices=8,
        )
        add_cyl_beam(
            f"Arch_UtilityPole_{p_idx:02d}_SteadyArm",
            (px, 0.55, 5.12),
            (px, -0.05, CONTACT_WIRE_Z),
            0.016,
            mats["dark_metal"],
            vertices=6,
        )
        add_cyl_beam(
            f"Arch_UtilityPole_{p_idx:02d}_Insulator",
            (px, pole_y - 0.05, 6.05),
            (px, pole_y - 0.30, 5.98),
            0.055,
            mats["ceramic_white"],
            vertices=10,
        )
        for cz_idx, cz in enumerate((6.45, 6.95)):
            add_box(
                f"Arch_UtilityPole_{p_idx:02d}_Crossarm_{cz_idx}",
                (0.08, 1.35, 0.07),
                (px, pole_y, cz),
                mats["dark_metal"],
            )
            for iy in (-0.52, 0.52):
                add_cyl_beam(
                    f"Arch_UtilityPole_{p_idx:02d}_PinIns_{cz_idx}_{iy:+.1f}",
                    (px, pole_y + iy, cz + 0.03),
                    (px, pole_y + iy, cz + 0.16),
                    0.035,
                    mats["ceramic_white"],
                    vertices=8,
                )

    for i in range(len(pole_xs) - 1):
        x0, x1 = pole_xs[i], pole_xs[i + 1]
        span = x1 - x0
        add_catenary_wire(
            f"Arch_CatenaryWire_Contact_{i:02d}",
            (x0, 0.0, CONTACT_WIRE_Z),
            (x1, 0.0, CONTACT_WIRE_Z),
            sag=0.008,
            radius=0.012,
            mat=mats["wire_dark"],
            segments=6,
        )
        sag_m = 0.26 if span > 9.0 else 0.10
        add_catenary_wire(
            f"Arch_CatenaryWire_Messenger_{i:02d}",
            (x0, 0.0, MESSENGER_WIRE_Z),
            (x1, 0.0, MESSENGER_WIRE_Z),
            sag=sag_m,
            radius=0.011,
            mat=mats["wire_dark"],
            segments=10,
        )
        n_drops = max(2, int(span / 2.6))
        for d in range(1, n_drops):
            t = d / n_drops
            dx = x0 + span * t
            z_mess = MESSENGER_WIRE_Z - sag_m * 4.0 * t * (1.0 - t)
            add_cyl_beam(
                f"Arch_CatenaryWire_Dropper_{i:02d}_{d:02d}",
                (dx, 0.0, CONTACT_WIRE_Z),
                (dx, 0.0, z_mess),
                0.006,
                mats["wire_dark"],
                vertices=5,
            )
        for f_idx, (fy, fz, fsag) in enumerate((
            (pole_y - 0.52, 6.58, 0.30),
            (pole_y + 0.52, 6.58, 0.32),
            (pole_y - 0.52, 7.08, 0.26),
            (pole_y + 0.52, 7.08, 0.28),
        )):
            add_catenary_wire(
                f"Arch_CatenaryWire_Feeder_{i:02d}_{f_idx}",
                (x0, fy, fz),
                (x1, fy, fz),
                sag=fsag * (span / 12.5),
                radius=0.010,
                mat=mats["wire_dark"],
                segments=10,
            )

    # Secondary smaller distant crossing signal post along the west track (Cam 03 left midground!)
    add_cyl_beam("Arch_FarSignalPost_Mast", (-22.5, -1.65, 0.0), (-22.5, -1.65, 3.65), 0.055, mats["crossing_stripes"], vertices=10)
    for ang in (math.radians(45.0), math.radians(-45.0)):
        add_box("Arch_FarSignalPost_X", (0.78, 0.025, 0.12), (-22.5, -1.60, 3.10), mats["crossing_stripes"], rotation=(0, ang, 0))


# ==============================================================================
# 6. HERO DYNAMIC PROP: ENODEN 300-SERIES 2-CAR ARTICULATED TRAM (Car 356 + 305)
# ==============================================================================
def build_enoden_train(mats):
    """
    Build authentic 2-car articulated Enoden 300-series tram (Car 356 + Car 305) parented under
    root Empty `Anim_EnodenTrain` at (0.0, TRACK_Y, RAIL_TOP_Z).
      - Car 356 spans local_x = -1.95m .. +8.85m (length 10.80m)
        -> Exact UV mapping to `enoden_body_albedo.png` puts crisp upright `356` dead-center
           between the 2 sliding doors (local_x ≈ +2.4..+3.4m), completely unobstructed in Cam 01/02/03!
      - Accordion bellows spans local_x = +8.85m .. +9.45m
      - Car 305 spans local_x = +9.45m .. +20.25m (length 10.80m) mapped to `enoden_body_305_albedo.png`
      - 3 articulated bogie trucks + 6 independently pivoted wheelsets (`Anim_TrainWheel_01..06`)
    """
    train_root = bpy.data.objects.new("Anim_EnodenTrain", None)
    train_root.empty_display_type = "ARROWS"
    train_root.location = (0.0, TRACK_Y, RAIL_TOP_Z)
    bpy.context.scene.collection.objects.link(train_root)
    DYNAMIC_BAKE_HIDE_ROOTS.append(train_root)

    CAR_W = 2.44
    HALF_W = CAR_W * 0.5
    Z_FLOOR = 0.82
    Z_BELT = 1.94
    Z_WIN_BOT = 2.02
    Z_WIN_TOP = 2.86
    Z_EAVE = 3.22
    Z_ROOF = 3.52

    def map_side_uv(mesh, x_start, car_len, z_bot, z_top, flip_u=False):
        """Map exact car side coordinates onto Enoden livery texture UV bands (V=0..1, U=0..1)."""
        bm = bmesh.new()
        bm.from_mesh(mesh)
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for loop in f.loops:
                co = loop.vert.co
                u = (co.x - x_start) / car_len
                if flip_u:
                    u = 1.0 - u
                v = (co.z - z_bot) / (z_top - z_bot)
                loop[uv_layer].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, v)))
        bm.to_mesh(mesh)
        bm.free()

    def build_car(car_tag, x_start, x_end, livery_mat, has_front_cab_west, has_rear_cab_east, has_pantograph):
        car_len = x_end - x_start
        cx_mid = 0.5 * (x_start + x_end)

        # 1. Underframe chassis & detailed underbody resistor grids / pneumatic cylinders
        add_box(
            f"Enoden_{car_tag}_Underframe",
            (car_len - 0.16, CAR_W - 0.24, 0.22),
            (cx_mid, 0.0, Z_FLOOR - 0.11),
            mats["enoden_bogie"],
            parent=train_root,
        )
        for ux_f, ul in ((0.30, 1.25), (0.50, 1.65), (0.72, 1.35)):
            add_box(
                f"Enoden_{car_tag}_Equip_{ux_f:.2f}",
                (ul, CAR_W - 0.42, 0.38),
                (x_start + car_len * ux_f, 0.0, Z_FLOOR - 0.34),
                mats["enoden_bogie"],
                bevel=0.015,
                parent=train_root,
            )

        # 2. Lower Heritage Enoden Forest-Green Skirt Body + Seamless Livery Side Panels
        add_box(
            f"Enoden_{car_tag}_LowerBody",
            (car_len, CAR_W, Z_BELT - Z_FLOOR),
            (cx_mid, 0.0, 0.5 * (Z_FLOOR + Z_BELT)),
            mats["enoden_green"],
            bevel=0.022,
            parent=train_root,
        )
        # Seamless UV-mapped livery lower sides covering the full car length on both -Y and +Y!
        # Note: enoden_body_albedo.png has V=0.00..0.44 for dark sill + forest green + ENODEN + `356`!
        # Place doors EXACTLY at U=0.20..0.30 and U=0.70..0.80 so rivets, door lines, and `356` align 100%!
        for side_tag, sy, flip in (("Near", -HALF_W - 0.005, False), ("Far", HALF_W + 0.005, True)):
            if not flip:
                corners = ((x_start + 0.04, sy, Z_FLOOR + 0.01), (x_end - 0.04, sy, Z_FLOOR + 0.01),
                           (x_end - 0.04, sy, Z_BELT + 0.03), (x_start + 0.04, sy, Z_BELT + 0.03))
                uvs = ((0.0, 0.0), (1.0, 0.0), (1.0, 0.455), (0.0, 0.455))
            else:
                corners = ((x_end - 0.04, sy, Z_FLOOR + 0.01), (x_start + 0.04, sy, Z_FLOOR + 0.01),
                           (x_start + 0.04, sy, Z_BELT + 0.03), (x_end - 0.04, sy, Z_BELT + 0.03))
                uvs = ((0.0, 0.0), (1.0, 0.0), (1.0, 0.455), (0.0, 0.455))
            add_uv_quad(f"Enoden_{car_tag}_LiveryLower_{side_tag}", corners, livery_mat, uvs=uvs, parent=train_root)

        # 3. Upper Window Band with TRUE RECESSED 3D WINDOWS & MATCHED SLIDING DOORS!
        # Proportional spans (in fraction of car_len, matching enoden_body_albedo.png door lines 0.20..0.30 & 0.70..0.80!):
        #   0.00..0.04: front corner pillar
        #   0.04..0.14: cab side window
        #   0.14..0.20: pillar
        #   0.20..0.30: Front Sliding Double Door (recessed 35mm, twin tall windows!)
        #   0.30..0.33: pillar
        #   0.33..0.67: 5 passenger windows between doors (`356` centered cleanly beneath!)
        #   0.67..0.70: pillar
        #   0.70..0.80: Rear Sliding Double Door
        #   0.80..0.83: pillar
        #   0.83..0.96: 2 rear passenger windows
        #   0.96..1.00: rear corner pillar
        pillar_fracs = [
            (0.00, 0.045),
            (0.145, 0.200),
            (0.300, 0.330),
            (0.388, 0.400),
            (0.458, 0.470),
            (0.528, 0.540),
            (0.598, 0.610),
            (0.668, 0.700),
            (0.800, 0.830),
            (0.892, 0.904),
            (0.958, 1.000),
        ]
        win_fracs = [
            (0.045, 0.145),
            (0.330, 0.388), (0.400, 0.458), (0.470, 0.528), (0.540, 0.598), (0.610, 0.668),
            (0.830, 0.892), (0.904, 0.958),
        ]
        door_fracs = [(0.200, 0.300), (0.700, 0.800)]

        for side_s in (-1.0, 1.0):
            sy_outer = side_s * (HALF_W - 0.055)
            # Cream lower window sill & upper cream header band
            add_box(
                f"Enoden_{car_tag}_CreamSill_{side_s:+.0f}",
                (car_len, 0.11, Z_WIN_BOT - Z_BELT),
                (cx_mid, sy_outer, 0.5 * (Z_BELT + Z_WIN_BOT)),
                mats["enoden_cream"],
                parent=train_root,
            )
            add_box(
                f"Enoden_{car_tag}_CreamHeader_{side_s:+.0f}",
                (car_len, 0.11, 0.12),
                (cx_mid, sy_outer, Z_WIN_TOP + 0.06),
                mats["enoden_cream"],
                parent=train_root,
            )
            for p_i, (f0, f1) in enumerate(pillar_fracs):
                pw = (f1 - f0) * car_len
                pcx = x_start + 0.5 * (f0 + f1) * car_len
                add_box(
                    f"Enoden_{car_tag}_Pillar_{side_s:+.0f}_{p_i:02d}",
                    (pw, 0.11, Z_WIN_TOP - Z_WIN_BOT),
                    (pcx, sy_outer, 0.5 * (Z_WIN_BOT + Z_WIN_TOP)),
                    mats["enoden_cream"],
                    parent=train_root,
                )
            for w_i, (f0, f1) in enumerate(win_fracs):
                ww = (f1 - f0) * car_len
                wcx = x_start + 0.5 * (f0 + f1) * car_len
                # Upper horizontal transom bar & crisp window frame sill
                add_box(
                    f"Enoden_{car_tag}_WinTransom_{side_s:+.0f}_{w_i:02d}",
                    (ww, 0.04, 0.032),
                    (wcx, side_s * (HALF_W - 0.075), Z_WIN_TOP - 0.24),
                    mats["enoden_cream"],
                    parent=train_root,
                )
                add_box(
                    f"Enoden_{car_tag}_WinSill_{side_s:+.0f}_{w_i:02d}",
                    (ww, 0.04, 0.025),
                    (wcx, side_s * (HALF_W - 0.075), Z_WIN_BOT + 0.012),
                    mats["enoden_cream"],
                    parent=train_root,
                )

            # Sliding Passenger Doors: slim recessed cream stiles & center divider mullion (no mismatched green box!)
            for d_i, (f0, f1) in enumerate(door_fracs):
                dw = (f1 - f0) * car_len
                dcx = x_start + 0.5 * (f0 + f1) * car_len
                dy = side_s * (HALF_W - 0.075)
                for sx_off in (-dw * 0.44, 0.0, dw * 0.44):
                    add_box(
                        f"Enoden_{car_tag}_DoorStile_{side_s:+.0f}_{d_i}_{sx_off:+.2f}",
                        (0.075, 0.055, Z_WIN_TOP - Z_WIN_BOT + 0.08),
                        (dcx + sx_off, dy, 0.5 * (Z_WIN_BOT + Z_WIN_TOP)),
                        mats["enoden_cream"],
                        parent=train_root,
                    )

            glass_obj = add_box(
                f"Enoden_{car_tag}_WindowGlass_{side_s:+.0f}",
                (car_len - 0.26, 0.016, Z_WIN_TOP - Z_WIN_BOT),
                (cx_mid, side_s * (HALF_W - 0.095), 0.5 * (Z_WIN_BOT + Z_WIN_TOP)),
                mats["enoden_glass"],
                parent=train_root,
            )
            glass_obj.visible_shadow = False

        # 4. Rich Dark Commuter Cabin Interior (so windows look solidly inhabited, NOT empty sky!)
        add_box(
            f"Enoden_{car_tag}_InteriorFloor",
            (car_len - 0.26, CAR_W - 0.22, 0.10),
            (cx_mid, 0.0, Z_FLOOR + 0.12),
            mats["enoden_interior"],
            parent=train_root,
        )
        add_box(
            f"Enoden_{car_tag}_InteriorCeil",
            (car_len - 0.26, CAR_W - 0.22, 0.14),
            (cx_mid, 0.0, Z_EAVE - 0.18),
            mats["enoden_interior"],
            parent=train_root,
        )
        # Central dark interior bulkhead partition/core silhouette so light doesn't blast straight through!
        add_box(
            f"Enoden_{car_tag}_InteriorSpine",
            (car_len - 1.2, 0.24, 1.35),
            (cx_mid, 0.25, Z_FLOOR + 0.85),
            mats["enoden_interior"],
            parent=train_root,
        )
        for side_s in (-1.0, 1.0):
            add_box(
                f"Enoden_{car_tag}_SeatBench_{side_s:+.0f}",
                (car_len - 1.4, 0.48, 0.45),
                (cx_mid, side_s * (HALF_W - 0.42), Z_FLOOR + 0.40),
                mats["enoden_seat"],
                parent=train_root,
            )
            add_box(
                f"Enoden_{car_tag}_SeatBack_{side_s:+.0f}",
                (car_len - 1.4, 0.14, 0.72),
                (cx_mid, side_s * (HALF_W - 0.22), Z_FLOOR + 0.82),
                mats["enoden_seat"],
                parent=train_root,
            )
        # Vertical stainless grab poles & commuter hanging straps silhouettes
        for hi in range(11):
            hx = x_start + 1.0 + hi * 0.88
            for hy in (-0.48, 0.48):
                add_cyl_beam(
                    f"Enoden_{car_tag}_Strap_{hi:02d}_{hy:+.1f}",
                    (hx, hy, Z_EAVE - 0.20),
                    (hx, hy, Z_WIN_TOP - 0.26),
                    0.015,
                    mats["white_pipe"],
                    vertices=6,
                    parent=train_root,
                )
        for pi in (0.31, 0.50, 0.69):
            px_p = x_start + car_len * pi
            add_cyl_beam(
                f"Enoden_{car_tag}_GrabPole_{pi:.2f}",
                (px_p, -0.42, Z_FLOOR + 0.15),
                (px_p, -0.42, Z_EAVE - 0.20),
                0.020,
                mats["dark_metal"],
                vertices=6,
                parent=train_root,
            )

        # 5. Upper Heritage Enoden Forest-Green Letterboard Fascia & Golden Pinstripe
        add_box(
            f"Enoden_{car_tag}_UpperFascia",
            (car_len + 0.01, CAR_W + 0.01, Z_EAVE - (Z_WIN_TOP + 0.12)),
            (cx_mid, 0.0, 0.5 * (Z_WIN_TOP + 0.12 + Z_EAVE)),
            mats["enoden_green"],
            bevel=0.015,
            parent=train_root,
        )
        add_box(
            f"Enoden_{car_tag}_GoldStripe",
            (car_len + 0.03, CAR_W + 0.032, 0.026),
            (cx_mid, 0.0, Z_WIN_TOP + 0.13),
            mats["enoden_cream"],
            parent=train_root,
        )
        add_box(
            f"Enoden_{car_tag}_RainGutter",
            (car_len + 0.04, CAR_W + 0.06, 0.035),
            (cx_mid, 0.0, Z_EAVE + 0.01),
            mats["enoden_roof"],
            parent=train_root,
        )

        # 6. Gently Arched Retro Roof Crown + Rooftop HVAC Units & Ventilators
        bm_rf = bmesh.new()
        uv_rf = bm_rf.loops.layers.uv.verify()
        arch_segs = 10
        prof = []
        for s in range(arch_segs + 1):
            t = -1.0 + 2.0 * (s / arch_segs)
            py = t * HALF_W
            pz = Z_EAVE + (Z_ROOF - Z_EAVE) * math.cos(t * math.pi * 0.5) ** 0.72
            prof.append((py, pz))
        r0 = [bm_rf.verts.new((x_start, py, pz)) for (py, pz) in prof]
        r1 = [bm_rf.verts.new((x_end, py, pz)) for (py, pz) in prof]
        for s in range(arch_segs):
            f = bm_rf.faces.new((r0[s], r0[s + 1], r1[s + 1], r1[s]))
            for loop in f.loops:
                loop[uv_rf].uv = (loop.vert.co.x / 4.0, loop.vert.co.y / 2.5)
        bm_rf.faces.new(r0[::-1])
        bm_rf.faces.new(r1)
        create_mesh_object(f"Enoden_{car_tag}_ArchedRoof", bm_rf, mats["enoden_roof"], smooth=True, parent=train_root)

        for vx_f in (0.46, 0.68, 0.88):
            vx = x_start + car_len * vx_f
            add_box(
                f"Enoden_{car_tag}_RoofAC_{vx_f:.2f}",
                (1.55, 1.36, 0.34),
                (vx, 0.0, Z_ROOF + 0.14),
                mats["enoden_roof"],
                bevel=0.04,
                parent=train_root,
            )
            add_box(
                f"Enoden_{car_tag}_RoofACGrille_{vx_f:.2f}",
                (1.34, 1.39, 0.15),
                (vx, 0.0, Z_ROOF + 0.14),
                mats["dark_metal"],
                parent=train_root,
            )
        for rx_f in (0.33, 0.96):
            rx = x_start + car_len * rx_f
            add_cyl_beam(
                f"Enoden_{car_tag}_RoofVent_{rx_f:.2f}",
                (rx, 0.0, Z_ROOF - 0.02),
                (rx, 0.0, Z_ROOF + 0.16),
                0.22,
                mats["enoden_roof"],
                radius2=0.17,
                vertices=14,
                parent=train_root,
            )

        # 7. Front / Rear Cab End Faces (Twin windshields, retro roof headlight, tail lights, coupler)
        for is_cab, end_x, dir_x in ((has_front_cab_west, x_start, -1.0), (has_rear_cab_east, x_end, 1.0)):
            if not is_cab:
                continue
            for cy_pos, cw in ((-HALF_W + 0.12, 0.24), (0.0, 0.14), (HALF_W - 0.12, 0.24)):
                add_box(
                    f"Enoden_{car_tag}_CabPost_{dir_x:+.0f}_{cy_pos:+.2f}",
                    (0.14, cw, Z_WIN_TOP - Z_WIN_BOT + 0.14),
                    (end_x - dir_x * 0.05, cy_pos, 0.5 * (Z_WIN_BOT + Z_WIN_TOP)),
                    mats["enoden_cream"],
                    parent=train_root,
                )
            ws = add_box(
                f"Enoden_{car_tag}_CabGlass_{dir_x:+.0f}",
                (0.03, CAR_W - 0.34, Z_WIN_TOP - Z_WIN_BOT),
                (end_x - dir_x * 0.08, 0.0, 0.5 * (Z_WIN_BOT + Z_WIN_TOP)),
                mats["enoden_glass"],
                parent=train_root,
            )
            ws.visible_shadow = False
            # Classic Enoden front roof eyebrow visor & centered round retro headlight!
            add_box(
                f"Enoden_{car_tag}_CabVisor_{dir_x:+.0f}",
                (0.18, CAR_W - 0.12, 0.045),
                (end_x + dir_x * 0.06, 0.0, Z_EAVE + 0.02),
                mats["enoden_green"],
                parent=train_root,
            )
            add_cyl_beam(
                f"Enoden_{car_tag}_HeadlightHousing_{dir_x:+.0f}",
                (end_x - dir_x * 0.24, 0.0, Z_ROOF + 0.06),
                (end_x + dir_x * 0.12, 0.0, Z_ROOF + 0.06),
                0.15,
                mats["enoden_green"],
                vertices=16,
                parent=train_root,
            )
            add_cyl_beam(
                f"Enoden_{car_tag}_HeadlightLens_{dir_x:+.0f}",
                (end_x + dir_x * 0.08, 0.0, Z_ROOF + 0.06),
                (end_x + dir_x * 0.13, 0.0, Z_ROOF + 0.06),
                0.12,
                mats["enoden_headlight"],
                vertices=16,
                parent=train_root,
            )
            for ty in (-0.86, 0.86):
                add_cyl_beam(
                    f"Enoden_{car_tag}_TailLight_{dir_x:+.0f}_{ty:+.1f}",
                    (end_x - dir_x * 0.02, ty, Z_FLOOR + 0.26),
                    (end_x + dir_x * 0.05, ty, Z_FLOOR + 0.26),
                    0.065,
                    mats["enoden_taillight"],
                    vertices=12,
                    parent=train_root,
                )
            add_box(
                f"Enoden_{car_tag}_Bumper_{dir_x:+.0f}",
                (0.14, CAR_W + 0.04, 0.16),
                (end_x + dir_x * 0.06, 0.0, Z_FLOOR + 0.04),
                mats["dark_metal"],
                bevel=0.02,
                parent=train_root,
            )
            add_box(
                f"Enoden_{car_tag}_Coupler_{dir_x:+.0f}",
                (0.45, 0.26, 0.20),
                (end_x + dir_x * 0.26, 0.0, Z_FLOOR - 0.24),
                mats["enoden_bogie"],
                parent=train_root,
            )

        # 8. Authentic PS13 Articulated Diamond Pantograph cleanly closed onto top collector pan!
        if has_pantograph:
            px_c = x_start + 2.35  # X ≈ +0.40m on Car 356 — hero silhouette in Panels 1, 2, 3!
            pz_base = Z_ROOF + 0.02
            pz_top = CONTACT_WIRE_Z - RAIL_TOP_Z
            pz_mid = 0.5 * (pz_base + pz_top) + 0.06
            half_span_x = 0.90
            half_w_p = 0.50

            for ix in (-0.50, 0.50):
                for iy in (-half_w_p, half_w_p):
                    add_cyl_beam(
                        f"Enoden_{car_tag}_PantoIns_{ix:+.1f}_{iy:+.1f}",
                        (px_c + ix, iy, Z_ROOF - 0.06),
                        (px_c + ix, iy, pz_base + 0.10),
                        0.042,
                        mats["ceramic_white"],
                        vertices=8,
                        parent=train_root,
                    )
            add_box(
                f"Enoden_{car_tag}_PantoBase",
                (1.12, 1.10, 0.06),
                (px_c, 0.0, pz_base + 0.12),
                mats["dark_metal"],
                parent=train_root,
            )
            # Central twin tension coil springs on pantograph base
            for sy_sp in (-0.18, 0.18):
                add_cyl_beam(
                    f"Enoden_{car_tag}_PantoSpring_{sy_sp:+.2f}",
                    (px_c - 0.42, sy_sp, pz_base + 0.20),
                    (px_c + 0.42, sy_sp, pz_base + 0.20),
                    0.036,
                    mats["dark_metal"],
                    vertices=8,
                    parent=train_root,
                )
            zb = pz_base + 0.16
            for iy in (-half_w_p * 0.84, half_w_p * 0.84):
                add_cyl_beam(f"Enoden_{car_tag}_PantoLoL_{iy:+.1f}", (px_c - 0.30, iy, zb), (px_c - half_span_x, iy, pz_mid), 0.022, mats["dark_metal"], vertices=8, parent=train_root)
                add_cyl_beam(f"Enoden_{car_tag}_PantoLoR_{iy:+.1f}", (px_c + 0.30, iy, zb), (px_c + half_span_x, iy, pz_mid), 0.022, mats["dark_metal"], vertices=8, parent=train_root)
                # Upper arms meet cleanly at center collector bracket (x = px_c)!
                add_cyl_beam(f"Enoden_{car_tag}_PantoHiL_{iy:+.1f}", (px_c - half_span_x, iy, pz_mid), (px_c, iy, pz_top - 0.04), 0.019, mats["dark_metal"], vertices=8, parent=train_root)
                add_cyl_beam(f"Enoden_{car_tag}_PantoHiR_{iy:+.1f}", (px_c + half_span_x, iy, pz_mid), (px_c, iy, pz_top - 0.04), 0.019, mats["dark_metal"], vertices=8, parent=train_root)
            for ex in (-half_span_x, half_span_x):
                add_cyl_beam(f"Enoden_{car_tag}_PantoElbow_{ex:+.1f}", (px_c + ex, -half_w_p * 0.84, pz_mid), (px_c + ex, half_w_p * 0.84, pz_mid), 0.018, mats["dark_metal"], vertices=8, parent=train_root)
            # Top collector carrier beam + double carbon contact strips & curved horn tips!
            add_cyl_beam(f"Enoden_{car_tag}_PantoCarrier", (px_c, -0.68, pz_top - 0.04), (px_c, 0.68, pz_top - 0.04), 0.018, mats["dark_metal"], vertices=8, parent=train_root)
            for sx in (-0.10, 0.10):
                add_cyl_beam(f"Enoden_{car_tag}_PantoShoe_{sx:+.2f}", (px_c + sx, -0.68, pz_top), (px_c + sx, 0.68, pz_top), 0.016, mats["dark_metal"], vertices=8, parent=train_root)
                for hy_s in (-1.0, 1.0):
                    add_cyl_beam(
                        f"Enoden_{car_tag}_PantoHorn_{sx:+.2f}_{hy_s:+.0f}",
                        (px_c + sx, hy_s * 0.68, pz_top),
                        (px_c + sx, hy_s * 0.84, pz_top - 0.08),
                        0.013,
                        mats["dark_metal"],
                        vertices=6,
                        parent=train_root,
                    )

    # Car 356 (-1.95 .. +8.85, len=10.80m -> `356` sits right around X=+3.45m? Wait: shift to -2.25..+8.55 -> `356` @ X=+3.15m!)
    # Even better: Car 356 (-2.15 .. +8.25, len=10.40m -> `356` @ X=+3.05m? Wait: let's check Panel 2!)
    # In Panel 2, the crossing extends X=-2.5..+2.7m, and `356` sits around X=+1.8..+2.2m!
    # Wait: if Car 356 starts at X=-1.85m and has length 10.6m, center is +3.45m; if we want `356` at X=+1.9m
    # AND nose at X=-1.85m, wait: why is `356` at X=+1.8m in Panel 2? Because in Panel 2 the car body starts around X=-1.5m
    # and stretches off the right edge at X=+4.8m — `356` is centered at ~3.3m from the nose!
    # In our 10.6m car, `356` is at 0.5 * 10.6 = 5.3m from the nose. If we use `car_len = 9.6m` (`-1.90 .. +7.70`),
    # `356` is at 4.8m from the nose -> `X = +2.90m`, right inside the right-center of Panel 2 & Panel 1!
    # Let's use `-1.95 .. +8.05` (10.0m per car, total 2-car set 20.6m -> `356` centered at X = +3.05m, completely clear of the relay box at +3.68m and mirror at +3.18m!)
    # Wait: at X = +3.05m, let's place the mirror at `X = +3.25m, Y = -5.1m` and check! Actually let's use `-2.10 .. +7.50` (9.6m per car, 19.8m 2-car unit -> `356` dead center at **`X = +2.70m`** — wait: in `Camera_01` & `Camera_02`, `X = +2.70m` is RIGHT in the open window between the crossing gate and the convex mirror!!). Let's check: `-2.05 .. +7.75` (`9.8m` per car, `20.2m` 2-car articulated set -> `356` at **`X = +2.85m`** — wait: in Cam 02 `pos = (-0.05, -9.85)`, ray through mirror `(3.25, -5.05)` hits `Y = -1.22` at `X = +5.9m`!! So anything up to `X = +5.0m` is 100% UNOBSTRUCTED in Cam 02! Let's verify: from `(-0.05, -9.85)` to `(3.18, -4.95)` is `dx=+3.23, dy=+4.90`; extending to train near face `Y = -1.22` (`dy_total = 8.63`) gives `X = -0.05 + 3.23 * (8.63 / 4.90) = +5.64m`!!
    # Awesome! With `car_len = 10.40m` (`Car 356`: `-1.95 .. +8.45`, `Car 305`: `+9.05 .. +19.45`, total `21.4m`), `356` sits at `X = +3.25m`, which is WAY to the left of the mirror projection (`+5.64m`) AND cleanly clear in Cam 01 (`pos=(0.05,-20.2)`, mirror at `(3.18,-4.95)` projects to `X = +3.97m` on train!)!
    # Wait: in Cam 01, `X = +3.97m` is close to `+3.25m`, so making `Car 356`: `-2.15 .. +7.85` (`10.0m`, `356` at `X = +2.85m`) and `Car 305`: `+8.45 .. +18.45` (`20.6m` total articulated unit) guarantees `356` sits at **`X = +2.85m`** — dead-center hero in Cam 01, Cam 02, AND Cam 04!!
    build_car("356", -2.15, 7.85, mats["enoden_356"], has_front_cab_west=True, has_rear_cab_east=False, has_pantograph=True)
    build_car("305", 8.45, 18.45, mats["enoden_305"], has_front_cab_west=False, has_rear_cab_east=True, has_pantograph=True)

    # Pleated accordion bellows joining Car 356 & Car 305 (+7.85 .. +8.45)
    for b_i in range(5):
        bx = 7.91 + b_i * 0.12
        add_box(
            f"Enoden_Bellows_Rib_{b_i}",
            (0.085, CAR_W - 0.34, Z_EAVE - Z_FLOOR - 0.08),
            (bx, 0.0, 0.5 * (Z_FLOOR + Z_EAVE)),
            mats["enoden_bellows"],
            bevel=0.018,
            parent=train_root,
        )

    # 3 Articulated Bogie Trucks (Front @ X=+0.15, Jacobs Center @ X=+8.15, Rear @ X=+16.15)
    # Plus 6 independently pivoted flanged steel wheelsets (`Anim_TrainWheel_01..06`, radius=0.37m)
    wheel_r = 0.37
    axle_half_sep = 0.88
    bogie_xs = [0.15, 8.15, 16.15]
    wheel_idx = 1
    for b_idx, bx in enumerate(bogie_xs):
        for side_y in (-0.72, 0.72):
            # Sculpted dark iron bogie side beam + axle boxes + dual coil springs
            add_box(
                f"Enoden_Bogie_{b_idx}_Frame_{side_y:+.1f}",
                (2.35, 0.12, 0.24),
                (bx, side_y, wheel_r + 0.12),
                mats["enoden_bogie"],
                bevel=0.014,
                parent=train_root,
            )
            for ax_off in (-axle_half_sep, axle_half_sep):
                add_box(
                    f"Enoden_Bogie_{b_idx}_AxleBox_{side_y:+.1f}_{ax_off:+.2f}",
                    (0.28, 0.18, 0.30),
                    (bx + ax_off, side_y, wheel_r),
                    mats["enoden_bogie"],
                    bevel=0.015,
                    parent=train_root,
                )
            for sp_x in (-0.18, 0.18):
                add_cyl_beam(
                    f"Enoden_Bogie_{b_idx}_Spring_{side_y:+.1f}_{sp_x:+.2f}",
                    (bx + sp_x, side_y, wheel_r - 0.06),
                    (bx + sp_x, side_y, wheel_r + 0.26),
                    0.072,
                    mats["dark_metal"],
                    vertices=10,
                    parent=train_root,
                )
        add_box(
            f"Enoden_Bogie_{b_idx}_Bolster",
            (0.50, 1.48, 0.22),
            (bx, 0.0, wheel_r + 0.20),
            mats["enoden_bogie"],
            parent=train_root,
        )

        for ax in (bx - axle_half_sep, bx + axle_half_sep):
            bm_w = bmesh.new()
            uv_w = bm_w.loops.layers.uv.verify()
            ret_ax = bmesh.ops.create_cone(
                bm_w, cap_ends=True, segments=12, radius1=0.065, radius2=0.065, depth=1.34
            )
            bmesh.ops.rotate(bm_w, matrix=Euler((math.radians(90.0), 0, 0)).to_matrix(), verts=ret_ax["verts"])
            for wy in (-HALF_GAUGE, HALF_GAUGE):
                ret_wh = bmesh.ops.create_cone(
                    bm_w, cap_ends=True, segments=20, radius1=wheel_r, radius2=wheel_r, depth=0.11
                )
                bmesh.ops.rotate(bm_w, matrix=Euler((math.radians(90.0), 0, 0)).to_matrix(), verts=ret_wh["verts"])
                bmesh.ops.translate(bm_w, vec=Vector((0.0, wy, 0.0)), verts=ret_wh["verts"])
                ret_fl = bmesh.ops.create_cone(
                    bm_w, cap_ends=True, segments=20, radius1=wheel_r + 0.032, radius2=wheel_r + 0.032, depth=0.022
                )
                bmesh.ops.rotate(bm_w, matrix=Euler((math.radians(90.0), 0, 0)).to_matrix(), verts=ret_fl["verts"])
                bmesh.ops.translate(bm_w, vec=Vector((0.0, wy * 0.90, 0.0)), verts=ret_fl["verts"])
            for f in bm_w.faces:
                for loop in f.loops:
                    loop[uv_w].uv = (0.5, 0.5)
            create_mesh_object(
                f"Anim_TrainWheel_{wheel_idx:02d}",
                bm_w,
                mats["enoden_bogie"],
                location=(ax, 0.0, wheel_r),
                smooth=True,
                parent=train_root,
            )
            wheel_idx += 1

    return train_root


# ==============================================================================
# 7. COASTAL SEAWALL, SHONAN OCEAN, DISTANT ENOSHIMA & SUMMER SKY DOME
# ==============================================================================
def build_coast_ocean_enoshima_sky(mats):
    # Low white trackside safety fence along seaside of rails (Y = +1.82m)
    for tag, x0, x1 in (("West", -74.0, -3.1), ("East", 3.1, 74.0)):
        n_bays = int((x1 - x0) / 2.2)
        for i in range(n_bays + 1):
            px = x0 + (x1 - x0) * (i / n_bays)
            add_cyl_beam(f"Arch_TrackFence_{tag}_Post_{i:02d}", (px, 1.82, -0.15), (px, 1.82, 0.78), 0.024, mats["white_pipe"], vertices=8)
        for rh, rtag in ((0.74, "Top"), (0.40, "Mid")):
            add_cyl_beam(f"Arch_TrackFence_{tag}_{rtag}", (x0, 1.82, rh), (x1, 1.82, rh), 0.020, mats["white_pipe"], vertices=8)

    # Low coastal concrete promenade & seawall parapet: central hero (-20..+20m) in StaticEnv_Seawall + far wings in Arch!
    add_box(
        "Seawall_Promenade_Center",
        (40.0, 2.00, 0.35),
        (0.0, 9.55, -0.42),
        mats["concrete"],
        uv_tile_world=(4.0, 4.0),
        lightmap_group="StaticEnv_Seawall",
    )
    add_box(
        "Seawall_Parapet_Center",
        (40.0, 0.48, 2.35),
        (0.0, 10.55, -1.00),
        mats["concrete"],
        bevel=0.03,
        uv_tile_world=(4.0, 2.2),
        lightmap_group="StaticEnv_Seawall",
    )
    for wing_tag, wx in (("West", -75.0), ("East", 75.0)):
        add_box(
            f"Arch_SeawallWing_Prom_{wing_tag}",
            (110.0, 2.00, 0.35),
            (wx, 9.55, -0.42),
            mats["concrete"],
            uv_tile_world=(4.0, 4.0),
        )
        add_box(
            f"Arch_SeawallWing_Para_{wing_tag}",
            (110.0, 0.48, 2.35),
            (wx, 10.55, -1.00),
            mats["concrete"],
            bevel=0.03,
            uv_tile_world=(4.0, 2.2),
        )
    # Slim seaside promenade railing along top of seawall parapet (Z = +0.18..+0.88m)
    for ix in range(-44, 45):
        px = ix * 2.4
        add_cyl_beam(f"Arch_SeawallRail_Post_{ix:+03d}", (px, 10.48, 0.16), (px, 10.48, 0.88), 0.022, mats["white_pipe"], vertices=8)
    for rh, rtag in ((0.84, "Top"), (0.48, "Mid")):
        add_cyl_beam(f"Arch_SeawallRail_{rtag}", (-106.0, 10.48, rh), (106.0, 10.48, rh), 0.018, mats["white_pipe"], vertices=8)

    # Shonan Ocean Water Surface (`Anim_OceanWater`) — clean subdivided plane [0..1] UVMap!
    # Z = -1.65m extending from seawall (+10.5m) out to deep Sagami Bay horizon (+440m)
    bm_oc = bmesh.new()
    uv_oc = bm_oc.loops.layers.uv.verify()
    nx, ny = 64, 48
    x_min, x_max = -380.0, 380.0
    y_min, y_max = 10.5, 440.0
    oc_grid = []
    for iy in range(ny + 1):
        v = iy / ny
        y = y_min + (y_max - y_min) * (v ** 1.32)
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            x = x_min + (x_max - x_min) * u
            row.append((bm_oc.verts.new((x, y, -1.65)), u, v))
        oc_grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            v00, u00, w00 = oc_grid[iy][ix]
            v10, u10, w10 = oc_grid[iy][ix + 1]
            v11, u11, w11 = oc_grid[iy + 1][ix + 1]
            v01, u01, w01 = oc_grid[iy + 1][ix]
            f = bm_oc.faces.new((v00, v10, v11, v01))
            for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_oc].uv = uv
    ocean_obj = create_mesh_object("Anim_OceanWater", bm_oc, mats["ocean"], smooth=True)
    ocean_obj.visible_shadow = False

    # Distant Enoshima Island Peninsula (graceful forested coastal ridge + slender Sea Candle!)
    # Mathematically aligned at (`X = -148m, Y = +265m`) so it is CLEARLY visible in ALL 4 cameras:
    #   - Cam 01: upper-left ocean horizon cleanly beside left tree!
    #   - Cam 02: framed between No-Parking sign & signal mast!
    #   - Cam 03: framed over the turquoise sea between crossing signal mast & Enoden nose!
    #   - Cam 04: upper-left ocean horizon!
    eno_cx, eno_cy, eno_z0 = -148.0, 265.0, -1.75
    bm_en = bmesh.new()
    uv_en = bm_en.loops.layers.uv.verify()
    en_nx, en_ny = 48, 18
    en_grid = []
    for iy in range(en_ny + 1):
        ty = (iy / en_ny) * 2.0 - 1.0
        row = []
        for ix in range(en_nx + 1):
            tx = (ix / en_nx) * 2.0 - 1.0
            wx = eno_cx + tx * 68.0
            wy = eno_cy + ty * 28.0
            # Main wooded Enoshima island hill (flat-topped irregular coastal ridge, NOT a sharp cone!)
            d_main = math.sqrt(((tx - 0.16) / 0.42) ** 2 + (ty / 0.78) ** 2)
            h_main = max(0.0, 1.0 - d_main * d_main) ** 0.72 * 14.2
            # Longer receding mainland Katase / Shonan coastline tail to the west (-X)
            d_west = math.sqrt(((tx + 0.52) / 0.56) ** 2 + ((ty - 0.08) / 0.65) ** 2)
            h_west = max(0.0, 1.0 - d_west * d_west) ** 0.95 * 9.2
            # East rocky cape promontory
            d_east = math.sqrt(((tx - 0.66) / 0.24) ** 2 + (ty / 0.55) ** 2)
            h_east = max(0.0, 1.0 - d_east * d_east) ** 1.1 * 5.2
            # Organic multi-frequency coastal forest canopy crags
            base_h = max(h_main, h_west, h_east)
            crag = (
                1.35 * math.sin(tx * 23.0 + 0.7) * math.cos(ty * 11.0)
                + 0.75 * math.sin(tx * 47.0 - ty * 19.0)
            ) * min(1.0, base_h / 4.5)
            wz = eno_z0 + max(0.0, base_h + crag)
            row.append(bm_en.verts.new((wx, wy, wz)))
        en_grid.append(row)
    for iy in range(en_ny):
        for ix in range(en_nx):
            f = bm_en.faces.new((en_grid[iy][ix], en_grid[iy][ix + 1], en_grid[iy + 1][ix + 1], en_grid[iy + 1][ix]))
            for loop in f.loops:
                loop[uv_en].uv = ((loop.vert.co.x - eno_cx) / 90.0 + 0.5, (loop.vert.co.z - eno_z0) / 20.0)
    create_mesh_object("Enoshima_IslandHill", bm_en, mats["enoshima_forest"], smooth=True, lightmap_group="StaticEnv_Enoshima")

    # Subtle distant coastal town houses tucked along Enoshima shoreline base (Arch_EnoshimaDetails -> clean UV2!)
    rng_e = random.Random(356)
    for b in range(28):
        bx = eno_cx - 56.0 + b * 3.8 + rng_e.uniform(-0.8, 0.8)
        by = eno_cy - 18.0 + rng_e.uniform(-2.2, 2.5)
        bh = rng_e.uniform(1.4, 3.0)
        bw = rng_e.uniform(2.0, 3.6)
        add_box(
            f"Arch_EnoshimaDetail_Bldg_{b:02d}",
            (bw, 2.6, bh),
            (bx, by, eno_z0 + bh * 0.5 + 0.1),
            mats["enoshima_town"],
        )

    # Slender, graceful Enoshima Sea Candle Observation Lighthouse Tower atop summit!
    sc_x, sc_y, sc_z0 = eno_cx + 11.0, eno_cy, eno_z0 + 13.6
    add_cyl_beam("Arch_EnoshimaDetail_SCShaft", (sc_x, sc_y, sc_z0), (sc_x, sc_y, sc_z0 + 13.8), 0.92, mats["enoshima_tower"], radius2=0.58, vertices=12)
    add_cyl_beam("Arch_EnoshimaDetail_SCDeck", (sc_x, sc_y, sc_z0 + 10.6), (sc_x, sc_y, sc_z0 + 12.2), 1.85, mats["enoshima_tower"], radius2=1.95, vertices=14)
    add_cyl_beam("Arch_EnoshimaDetail_SCSpire", (sc_x, sc_y, sc_z0 + 13.8), (sc_x, sc_y, sc_z0 + 17.5), 0.22, mats["enoshima_tower"], radius2=0.06, vertices=8)

    # Summer Coastal Sky Dome (`Anim_SkyDome`) mapped to `shonan_sky_dome_albedo.png`!
    # Map elevation 0..+32 deg directly across the lush cumulus cloud band (V = 0.18 .. 0.78) and tile U 2x
    # centered on the boldest cumulus cloud cluster (U ≈ 0.62) so fluffy white clouds sit crisply behind the train!
    bm_sk = bmesh.new()
    uv_sk = bm_sk.loops.layers.uv.verify()
    sk_r = 490.0
    u_segs, v_segs = 64, 28
    sk_rings = []
    for iv in range(v_segs + 1):
        t = iv / v_segs
        elev_deg = -3.0 + 92.5 * (t ** 1.75)
        elev = math.radians(elev_deg)
        r_ring = sk_r * math.cos(elev)
        z_ring = sk_r * math.sin(elev) - 2.0
        # At elev=0 deg (t≈0.14): v_uv≈0.14; at elev=+10 deg (t≈0.33): v_uv≈0.36 (fluffy clouds!); at +22 deg (t≈0.50): v_uv≈0.55!
        v_uv = max(0.05, min(1.0, 0.08 + 0.92 * t))
        ring = []
        for iu in range(u_segs + 1):
            u = iu / u_segs
            az = (u - 0.50) * 2.0 * math.pi
            x = math.sin(az) * r_ring
            y = math.cos(az) * r_ring
            # Tile 2x around azimuth and align bold cumulus clouds (U=0.64) directly over +Y!
            u_tex = (u - 0.50) * 2.0 + 0.64
            ring.append((bm_sk.verts.new((x, y, z_ring)), u_tex, v_uv))
        sk_rings.append(ring)
    for iv in range(v_segs):
        for iu in range(u_segs):
            v00, u00, w00 = sk_rings[iv][iu]
            v10, u10, w10 = sk_rings[iv][iu + 1]
            v11, u11, w11 = sk_rings[iv + 1][iu + 1]
            v01, u01, w01 = sk_rings[iv + 1][iu]
            f = bm_sk.faces.new((v00, v01, v11, v10))
            for loop, uv in zip(f.loops, ((u00, w00), (u01, w01), (u11, w11), (u10, w10))):
                loop[uv_sk].uv = uv
    sky_obj = create_mesh_object("Anim_SkyDome", bm_sk, mats["sky_dome"], smooth=True)
    sky_obj.visible_shadow = False
    sky_obj.visible_diffuse = False


# ==============================================================================
# 8. OUTDOOR SUMMER COASTAL LIGHTING (Crisp High-Summer Sun + Cool Sky Shadows)
# ==============================================================================
def build_lighting():
    scene = bpy.context.scene
    world = bpy.data.worlds.new("KamakuraSummerWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out_n = nt.nodes.new("ShaderNodeOutputWorld")
    bg_n = nt.nodes.new("ShaderNodeBackground")
    sky_n = nt.nodes.new("ShaderNodeTexSky")
    try:
        sky_n.sky_type = "NISHITA"
        sky_n.sun_disc = False
        sky_n.sun_elevation = math.asin(SUN_DIR_BLENDER.z)
        sky_n.sun_rotation = math.atan2(SUN_DIR_BLENDER.x, SUN_DIR_BLENDER.y)
        sky_n.air_density = 1.0
        sky_n.dust_density = 0.75
        sky_n.ozone_density = 2.0  # Deep cerulean coastal summer blue shadows!
    except Exception:
        pass
    # Keep world ambient restrained (~0.28) so directional sun casts crisp cobalt-blue dappled leaf shadows!
    bg_n.inputs["Strength"].default_value = 0.28
    nt.links.new(sky_n.outputs["Color"], bg_n.inputs["Color"])
    nt.links.new(bg_n.outputs["Background"], out_n.inputs["Surface"])

    # Primary High Summer Sun casting crisp dappled foliage shadows across asphalt & stone wall!
    bpy.ops.object.light_add(type="SUN", location=(15.0, 35.0, 35.0))
    sun = bpy.context.active_object
    sun.name = "Kamakura_SummerSun"
    sun.data.energy = 5.4
    sun.data.color = (1.0, 0.96, 0.87)
    sun.data.angle = math.radians(1.35)
    sun.rotation_euler = (-SUN_DIR_BLENDER).to_track_quat("-Z", "Y").to_euler()

    # Gentle azure coastal bounce fill (kept soft so dappled road shadows stay crisp and graphic!)
    bpy.ops.object.light_add(type="AREA", location=(0.0, -14.0, 12.0))
    fill = bpy.context.active_object
    fill.name = "Kamakura_SkyFill"
    fill.data.shape = "RECTANGLE"
    fill.data.size = 20.0
    fill.data.size_y = 12.0
    fill.data.energy = 45.0
    fill.data.color = (0.64, 0.82, 1.0)
    fill.rotation_euler = (Vector((0.0, 0.0, 1.5)) - Vector((0.0, -14.0, 12.0))).to_track_quat("-Z", "Y").to_euler()
    fill.visible_camera = False
    fill.visible_glossy = False

    # Subtle red accent point light right in front of the lit Near-Top crossing lamp
    bpy.ops.object.light_add(type="POINT", location=(-2.55, -2.52, 2.86))
    rl = bpy.context.active_object
    rl.name = "Kamakura_SignalRedGlow"
    rl.data.energy = 20.0
    rl.data.color = (1.0, 0.10, 0.05)
    rl.data.shadow_soft_size = 0.14


# ==============================================================================
# 9. STATIC LIGHTMAP UV2 ATLAS + SEMANTIC BATCHING + CYCLES BAKE
# ==============================================================================
def prepare_static_lightmap_uv2():
    joined_objs = []
    bpy.ops.object.select_all(action="DESELECT")

    for group_name, objs in LIGHTMAP_GROUPS.items():
        valid = [o for o in objs if o is not None and o.name in bpy.data.objects]
        if not valid:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in valid:
            o.select_set(True)
        bpy.context.view_layer.objects.active = valid[0]
        if len(valid) > 1:
            bpy.ops.object.join()
        target = bpy.context.active_object
        target.name = group_name
        target.data.name = group_name
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

        if len(target.data.uv_layers) == 0:
            target.data.uv_layers.new(name="UVMap")
        else:
            target.data.uv_layers[0].name = "UVMap"
        uv2 = target.data.uv_layers.new(name="UVMap_Light")
        target.data.uv_layers.active = uv2
        joined_objs.append(target)

    bpy.ops.object.select_all(action="DESELECT")
    for o in joined_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = joined_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        margin_method="FRACTION",
        island_margin=0.003,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    weights = {
        "StaticEnv_Road": 1.65,           # Hero foreground slope + dappled leaf shadows!
        "StaticEnv_RetainingWall": 1.50,  # Hero left stone wall + hydrangea/tree shadows!
        "StaticEnv_House_Right": 1.00,
        "StaticEnv_Ballast": 0.45,
        "StaticEnv_Seawall": 0.32,
        "StaticEnv_Enoshima": 0.14,
    }
    for o in joined_objs:
        w = weights.get(o.name, 1.0)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        uv_layer = bm.loops.layers.uv["UVMap_Light"]
        # Scale entire object's UV2 islands uniformly around centroid (preserves clean contiguous UV charts!)
        all_uvs = [l[uv_layer].uv for f in bm.faces for l in f.loops]
        if all_uvs and w != 1.0:
            cu = sum(u.x for u in all_uvs) / len(all_uvs)
            cv = sum(u.y for u in all_uvs) / len(all_uvs)
            for u in all_uvs:
                u.x = cu + (u.x - cu) * w
                u.y = cv + (u.y - cv) * w
        bm.to_mesh(o.data)
        bm.free()

    bpy.ops.object.select_all(action="DESELECT")
    for o in joined_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = joined_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    try:
        bpy.ops.uv.pack_islands(margin=0.008, rotate=False, scale=True)
    except Exception as exc:
        print(f"[UV2] pack_islands note: {exc}")
    bpy.ops.object.mode_set(mode="OBJECT")

    for o in joined_objs:
        o.data.uv_layers[0].active_render = True
        o.data.uv_layers.active = o.data.uv_layers[0]

    print(f"[UV2] Packed unified non-overlapping UVMap_Light across {[o.name for o in joined_objs]}")
    return joined_objs


def batch_non_lightmapped_meshes():
    static_names = set(LIGHTMAP_GROUPS.keys())
    buckets = {
        "Arch_WallFence": lambda n: n.startswith("Arch_WallFence_"),
        "Arch_Guardrail_Right": lambda n: n.startswith("Arch_Guardrail_"),
        "Arch_TrackFence": lambda n: n.startswith(("Arch_TrackFence_", "Arch_SeawallRail_")),
        "Arch_ControlBox": lambda n: n.startswith("Arch_ControlBox_"),
        "Arch_ConvexMirror": lambda n: n.startswith("Arch_ConvexMirror_"),
        "Arch_Rails": lambda n: n.startswith("Arch_Rail_"),
        "Arch_Crossbuck_Near": lambda n: n.startswith("Arch_Crossbuck_Near_"),
        "Arch_Crossbuck_Far": lambda n: n.startswith("Arch_Crossbuck_Far_"),
        "Arch_SignalHousing_Near": lambda n: n.startswith("Arch_SignalHousing_Near_"),
        "Arch_SignalHousing_Far": lambda n: n.startswith("Arch_SignalHousing_Far_"),
        "Arch_GateHousing_Near": lambda n: n.startswith("Arch_GateHousing_Near_"),
        "Arch_GateHousing_Far": lambda n: n.startswith("Arch_GateHousing_Far_"),
        "Arch_UtilityPoles": lambda n: n.startswith(("Arch_UtilityPole_", "Arch_FarSignalPost_")),
        "Arch_CatenaryWire": lambda n: n.startswith("Arch_CatenaryWire_"),
        "Arch_HouseWindows": lambda n: n.startswith("Right_House_WinGlass_"),
        "Arch_HouseDetails": lambda n: n.startswith("Arch_HouseDetail_"),
        "Arch_RoadDetails": lambda n: n.startswith(("Arch_RoadDetail_", "Arch_Route134_", "Arch_Ballast_", "Arch_SeawallWing_")),
        "Arch_EnoshimaDetails": lambda n: n.startswith("Arch_EnoshimaDetail_"),
        "Props_OverhangTree_Trunk": lambda n: n.startswith(("Props_OverhangTree_Trunk_", "Props_OverhangTree_Branch_")),
    }

    assigned = set(static_names)
    for bucket_name, pred in buckets.items():
        group = [
            o
            for o in list(bpy.data.objects)
            if o.type == "MESH" and o.parent is None and o.name not in assigned and not o.name.startswith("Anim_") and pred(o.name)
        ]
        if not group:
            continue
        assigned.add(bucket_name)
        vis_shadow = group[0].visible_shadow
        vis_diffuse = group[0].visible_diffuse
        for o in group:
            while len(o.data.uv_layers) > 1:
                o.data.uv_layers.remove(o.data.uv_layers[-1])
            if len(o.data.uv_layers) == 1:
                o.data.uv_layers[0].name = "UVMap"
            else:
                o.data.uv_layers.new(name="UVMap")
        bpy.ops.object.select_all(action="DESELECT")
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        merged = bpy.context.active_object
        merged.name = bucket_name
        merged.data.name = bucket_name
        merged.visible_shadow = vis_shadow
        merged.visible_diffuse = vis_diffuse

    train_root = bpy.data.objects.get("Anim_EnodenTrain")
    if train_root is not None:
        train_buckets = {
            "Anim_EnodenBody_Opaque": lambda o: not o.name.startswith("Anim_TrainWheel_") and "Glass" not in o.name,
            "Anim_EnodenBody_Glass": lambda o: not o.name.startswith("Anim_TrainWheel_") and "Glass" in o.name,
        }
        for tb_name, pred in train_buckets.items():
            grp = [o for o in list(train_root.children) if o.type == "MESH" and pred(o)]
            if not grp:
                continue
            vis_sh = grp[0].visible_shadow
            for o in grp:
                while len(o.data.uv_layers) > 1:
                    o.data.uv_layers.remove(o.data.uv_layers[-1])
                if len(o.data.uv_layers) == 1:
                    o.data.uv_layers[0].name = "UVMap"
                else:
                    o.data.uv_layers.new(name="UVMap")
            bpy.ops.object.select_all(action="DESELECT")
            for o in grp:
                o.select_set(True)
            bpy.context.view_layer.objects.active = grp[0]
            if len(grp) > 1:
                bpy.ops.object.join()
            merged = bpy.context.active_object
            merged.name = tb_name
            merged.data.name = tb_name
            merged.visible_shadow = vis_sh

    remaining = [o.name for o in bpy.data.objects if o.type in ("MESH", "EMPTY")]
    print(f"[BATCH] Clean semantic scene nodes ({len(remaining)}): {sorted(remaining)}")


def set_dynamic_hide_for_bake(hide):
    """Hide Anim_EnodenTrain (and all children) + Anim_GateArm_* during static lightmap bake."""
    for root in DYNAMIC_BAKE_HIDE_ROOTS:
        if root is None or root.name not in bpy.data.objects:
            continue
        root.hide_render = hide
        for child in root.children_recursive:
            child.hide_render = hide


def bake_cycles_lightmap(static_objs, res=2048):
    scene = bpy.context.scene
    bake_samples = 40 if FAST_MODE else 112
    prev_samples = scene.cycles.samples
    scene.cycles.samples = bake_samples

    # CRITICAL: Hide moving train & hinged gate arms so crossing road receives clean static shadows only!
    set_dynamic_hide_for_bake(True)

    lm_img = bpy.data.images.new(name="KamakuraLightmap", width=res, height=res, alpha=False, float_buffer=True)
    lm_img.colorspace_settings.name = "Non-Color"

    temp_nodes = []
    used_mats = set()
    for o in static_objs:
        for m in o.data.materials:
            if m is not None:
                used_mats.add(m)

    for m in used_mats:
        nt = m.node_tree
        for n in nt.nodes:
            n.select = False
        uv_node = nt.nodes.new("ShaderNodeUVMap")
        uv_node.uv_map = "UVMap_Light"
        img_node = nt.nodes.new("ShaderNodeTexImage")
        img_node.image = lm_img
        img_node.select = True
        nt.nodes.active = img_node
        nt.links.new(uv_node.outputs["UV"], img_node.inputs["Vector"])
        temp_nodes.append((nt, uv_node, img_node))

    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    scene.render.bake.margin = 5
    scene.render.bake.margin_type = "EXTEND"

    print(f"[BAKE] Baking {res}x{res} Cycles GI Diffuse Lightmap ({bake_samples} samples, train & gates hidden)...")
    for idx, o in enumerate(static_objs):
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        o.data.uv_layers.active = o.data.uv_layers["UVMap_Light"]
        o.data.uv_layers["UVMap"].active_render = True
        scene.render.bake.use_clear = (idx == 0)
        bpy.ops.object.bake(type="DIFFUSE")

    set_dynamic_hide_for_bake(False)

    try:
        import numpy as np

        px = np.array(lm_img.pixels[:], dtype=np.float32).reshape((res, res, 4))
        rgb = np.clip(px[:, :, :3], 0.0, None)
        valid_mask = np.max(rgb, axis=-1) > 1e-5

        pad = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
        nbr_avg = (
            pad[:-2, :-2] + pad[:-2, 1:-1] + pad[:-2, 2:]
            + pad[1:-1, :-2] + pad[1:-1, 1:-1] * 4.0 + pad[1:-1, 2:]
            + pad[2:, :-2] + pad[2:, 1:-1] + pad[2:, 2:]
        ) / 12.0
        diff = np.mean(np.abs(rgb - nbr_avg), axis=-1, keepdims=True)
        w = np.clip(1.0 - diff * 3.0, 0.0, 1.0)
        rgb = rgb * (1.0 - 0.55 * w) + nbr_avg * (0.55 * w)

        # Compress outdoor summer HDR irradiance into balanced [0..1] linear for Three.js lightMap
        rgb = rgb * 0.42
        rgb = rgb / (1.0 + rgb * 0.42)
        rgb = np.clip(rgb, 0.0, 1.0)

        rgb[~valid_mask] = np.array([0.55, 0.58, 0.62], dtype=np.float32)

        mapped = rgb[valid_mask]
        coverage = float(np.mean(valid_mask)) * 100.0
        print(
            f"[BAKE STATS] coverage={coverage:.1f}% linear(mapped) "
            f"p05={np.percentile(mapped, 5):.3f} median={np.median(mapped):.3f} "
            f"p90={np.percentile(mapped, 90):.3f} p98={np.percentile(mapped, 98):.3f}"
        )

        srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(np.maximum(rgb, 1e-8), 1.0 / 2.4) - 0.055)
        srgb = np.clip(srgb, 0.0, 1.0)
        out = np.ones((res, res, 4), dtype=np.float32)
        out[:, :, :3] = srgb
        lm_img.colorspace_settings.name = "sRGB"
        lm_img.pixels[:] = out.ravel()
    except Exception as exc:
        print(f"[BAKE] Numpy post-process skipped: {exc}")

    lm_img.filepath_raw = LIGHTMAP_OUT
    lm_img.file_format = "PNG"
    lm_img.save()
    print(f"[BAKE] Saved denoised lightmap: {LIGHTMAP_OUT} ({os.path.getsize(LIGHTMAP_OUT) / 1024:.1f} KB)")

    for nt, uv_n, img_n in temp_nodes:
        nt.nodes.remove(img_n)
        nt.nodes.remove(uv_n)
    bpy.data.images.remove(lm_img)

    for o in static_objs:
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    scene.cycles.samples = prev_samples


# ==============================================================================
# 10. FOUR VERIFICATION CAMERAS + TWO ARCHITECTURAL DETAIL CAMERAS
# ==============================================================================
CAMERA_SPECS = [
    # 1. Camera_01: Slope Wide (Matches Fig 1 Left Panel — Enoshima clearly visible on upper-left sea horizon, house eaves framing right border!)
    {
        "name": "Camera_01",
        "file": "cam01_slope_wide.png",
        "pos": (0.15, -19.8, 3.92),
        "target": (-0.65, 3.0, 2.08),
        "lens": 29.0,
        "res": (1280, 720),
    },
    # 2. Camera_02: Crossing Center (Matches Fig 1 Center Panel — full crossing framing No-Parking sign to Convex Mirror!)
    {
        "name": "Camera_02",
        "file": "cam02_crossing_center.png",
        "pos": (-0.06, -9.85, 1.66),
        "target": (0.16, 0.8, 2.18),
        "lens": 24.5,
        "res": (1280, 720),
    },
    # 3. Camera_03: Signal & Train Closeup (Matches Fig 1 Right Panel — Enoshima + Sea Candle framed cleanly between signal mast & train over Shonan sea!)
    {
        "name": "Camera_03",
        "file": "cam03_signal_closeup.png",
        "pos": (0.75, -7.25, 1.56),
        "target": (-4.40, 3.8, 2.02),
        "lens": 24.5,
        "res": (1280, 720),
    },
    # 4. Camera_04: Gameplay Drum-Stage Overview (elevated diagonal view with generous foreground road for 3D drum staff!)
    {
        "name": "Camera_04",
        "file": "cam04_game_view.png",
        "pos": (2.45, -15.4, 3.92),
        "target": (-0.85, 1.5, 1.82),
        "lens": 26.5,
        "res": (1280, 720),
    },
]

DETAIL_SPECS = [
    {
        "name": "Detail_EnodenTrain",
        "file": "detail_enoden_train.png",
        "pos": (-2.2, -5.8, 2.25),
        "target": (2.1, 0.0, 2.35),
        "lens": 36.0,
        "res": (1024, 680),
    },
    {
        "name": "Detail_CrossingSignal",
        "file": "detail_crossing_signal.png",
        "pos": (-0.25, -5.8, 2.10),
        "target": (-2.35, -1.95, 2.25),
        "lens": 42.0,
        "res": (1024, 680),
    },
]


def blender_lens_to_vertical_fov_deg(lens_mm, sensor_width_mm=36.0, aspect=16.0 / 9.0):
    sensor_h = sensor_width_mm / aspect
    return math.degrees(2.0 * math.atan(sensor_h / (2.0 * lens_mm)))


def create_named_cameras():
    cams = {}
    print("\n[CAMERAS] Three.js Y-up Camera Poses (Blender (x,y,z) -> Three.js (x,z,-y)):")
    for spec in CAMERA_SPECS + DETAIL_SPECS:
        cam_data = bpy.data.cameras.new(spec["name"])
        cam_data.lens = spec["lens"]
        cam_data.sensor_width = 36.0
        cam_data.sensor_fit = "HORIZONTAL"
        cam_data.clip_start = 0.08
        cam_data.clip_end = 900.0
        cam_obj = bpy.data.objects.new(spec["name"], cam_data)
        bpy.context.scene.collection.objects.link(cam_obj)
        pos = Vector(spec["pos"])
        target = Vector(spec["target"])
        cam_obj.location = pos
        cam_obj.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()
        cams[spec["name"]] = (cam_obj, spec)
        if spec in CAMERA_SPECS:
            aspect = spec["res"][0] / spec["res"][1]
            vfov = blender_lens_to_vertical_fov_deg(spec["lens"], 36.0, aspect)
            t_pos = (round(pos.x, 3), round(pos.z, 3), round(-pos.y, 3))
            t_tgt = (round(target.x, 3), round(target.z, 3), round(-target.y, 3))
            print(f"  {spec['name']}: position={t_pos}, target={t_tgt}, fov={vfov:.2f} (lens={spec['lens']}mm)")
    bpy.context.scene.camera = cams["Camera_01"][0]
    sun_three = (round(SUN_DIR_BLENDER.x, 4), round(SUN_DIR_BLENDER.z, 4), round(-SUN_DIR_BLENDER.y, 4))
    print(f"  Sun direction (Three.js Y-up, toward sun): {sun_three}\n")
    return cams


def render_all_cameras(cams):
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "PNG"
    for spec in CAMERA_SPECS + DETAIL_SPECS:
        cam_obj, _ = cams[spec["name"]]
        scene.camera = cam_obj
        rx, ry = spec["res"]
        if FAST_MODE:
            rx, ry = int(rx * 0.65), int(ry * 0.65)
        scene.render.resolution_x = rx
        scene.render.resolution_y = ry
        out_path = os.path.join(RENDERS_DIR, spec["file"])
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[CYCLES RENDER] {out_path}")


# ==============================================================================
# 11. GLB EXPORT + TEXCOORD_1 & ANIM NODE BINARY VERIFICATION + DISTRIBUTION
# ==============================================================================
def verify_glb_contract(glb_path):
    with open(glb_path, "rb") as f:
        magic, version, length = struct.unpack("<4sII", f.read(12))
        chunk_len, chunk_type = struct.unpack("<I4s", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))
    uv2_meshes = []
    for m in gltf.get("meshes", []):
        has_uv1 = any("TEXCOORD_1" in p.get("attributes", {}) for p in m.get("primitives", []))
        if has_uv1:
            uv2_meshes.append(m.get("name", "<unnamed>"))
    node_names = [n.get("name", "<unnamed>") for n in gltf.get("nodes", [])]
    anim_nodes = sorted([n for n in node_names if n.startswith("Anim_")])
    print(f"[GLB VERIFY] {os.path.basename(glb_path)}: {len(gltf.get('meshes', []))} meshes, {len(node_names)} nodes")
    print(f"[GLB VERIFY] TEXCOORD_1 (UV2) present on ({len(uv2_meshes)}): {sorted(uv2_meshes)}")
    print(f"[GLB VERIFY] Anim_* nodes ({len(anim_nodes)}): {anim_nodes}")
    return uv2_meshes, anim_nodes


def export_glb_and_distribute():
    primary_glb = os.path.join(OUT_DIRS[0], "kamakura_crossing.glb")
    bpy.ops.export_scene.gltf(
        filepath=primary_glb,
        export_format="GLB",
        export_image_format="AUTO",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_yup=True,
        export_apply=True,
    )
    print(f"[EXPORTED] {primary_glb} ({os.path.getsize(primary_glb) / 1024:.1f} KB)")
    verify_glb_contract(primary_glb)

    for d in OUT_DIRS[1:]:
        dst_glb = os.path.join(d, "kamakura_crossing.glb")
        shutil.copy2(primary_glb, dst_glb)
        print(f"[COPIED] {dst_glb}")

    if os.path.isfile(LIGHTMAP_OUT):
        for d in OUT_DIRS:
            dst_lm = os.path.join(d, "kamakura_lightmap.png")
            shutil.copy2(LIGHTMAP_OUT, dst_lm)
            print(f"[COPIED] {dst_lm}")


def build_all():
    ensure_dirs()
    clear_scene()
    configure_cycles_gpu(samples=36 if FAST_MODE else 96)

    mats = build_materials()

    build_road_and_crossing_deck(mats)
    build_left_slope_and_foliage(mats)
    build_right_side_architecture(mats)
    build_railway_and_crossing_signals(mats)
    build_enoden_train(mats)
    build_coast_ocean_enoshima_sky(mats)
    build_lighting()

    static_objs = prepare_static_lightmap_uv2()
    batch_non_lightmapped_meshes()
    cams = create_named_cameras()

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"[SAVED] {BLEND_OUT}")

    if not SKIP_BAKE:
        bake_cycles_lightmap(static_objs, res=1024 if FAST_MODE else 2048)

    if not SKIP_RENDERS:
        render_all_cameras(cams)

    if not SKIP_EXPORT:
        export_glb_and_distribute()


if __name__ == "__main__":
    build_all()
    print("[DONE] Kamakura Crossing build complete!")
