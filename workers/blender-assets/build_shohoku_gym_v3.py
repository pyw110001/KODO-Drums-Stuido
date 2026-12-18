"""
KODO Studio — Blender 5.1 Architectural Reconstruction of Shohoku High School Gymnasium (v3)
90s Japanese Anime Background Realism (SLAM DUNK Reference — 3-Panel Unified Architecture, NO Characters)

Features:
  - True H-beam / I-beam pitched steel roof trusses, steel gusset connector plates, C-purlins, X-bracing, timber decking
  - Real 0.38m-deep recessed 3D clerestory window openings with 3x3 mullions, sills, pleated curtains & exterior sky/trees
  - Authentic afternoon directional sunlight casting crisp diagonal window-mullion shadows across honey-oak court & walls
  - 2nd-floor wraparound gallery walkway with corbels, curb, slim balustrade & wrinkled cloth '全国制霸' banner
  - Ceiling-suspended steel truss basketball hoops (2 Main + 2 Side) with crimson-padded glass backboards & woven nets
  - West auditorium stage with 2 compact side stairs, 3D pleated burgundy curtains, baby grand piano, lectern, scroll & wall clock
  - East entrance wall with twin recessed sage-green double doors, wall safety cushion mats & upper exhaust vents
  - Sideline props: scorer's table, folding steel chairs, rolling wire-mesh basketball carts, digital scoreboard, Swedish stall bars
  - Cycles OptiX GPU 4-Camera + 3-Detail Renders + 2048x2048 Denoised Cycles GI/AO Lightmap (UVMap_Light -> TEXCOORD_1)
  - Clean glTF/GLB export to all 3 workspace model directories with TEXCOORD_1 binary verification
"""

import json
import math
import os
import shutil
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(BASE_DIR, "textures")
BAKED_DIR = os.path.join(BASE_DIR, "baked")
RENDERS_DIR = os.path.join(BASE_DIR, "renders_blender")
BLEND_OUT = os.path.join(BASE_DIR, "shohoku_gym_v3.blend")
LIGHTMAP_OUT = os.path.join(BAKED_DIR, "shohoku_lightmap.png")

OUT_DIRS = [
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "apps", "web", "public", "models")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "packages", "remotion-engine", "public", "models")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "data", "assets", "models")),
]

# CLI flags for fast iteration:
#   --skip-bake      : skip 2048x2048 lightmap bake
#   --skip-renders   : skip 4-cam + detail renders
#   --fast           : lower render/bake samples for rapid geometry/lighting preview
ARGS = set(sys.argv[sys.argv.index("--") + 1 :]) if "--" in sys.argv else set()
FAST_MODE = "--fast" in ARGS
SKIP_BAKE = "--skip-bake" in ARGS
SKIP_RENDERS = "--skip-renders" in ARGS

# Core gym dimensions (meters, Blender Z-up; glTF Y-up maps (x, y, z) -> (x, z, -y))
GYM_L = 28.0       # X: -14.0 (West Stage) .. +14.0 (East Entrance)
GYM_W = 17.0       # Y: -8.5 (South) .. +8.5 (North Sunlit Windows)
HALF_L = GYM_L * 0.5
HALF_W = GYM_W * 0.5
BALCONY_Z = 4.30
EAVE_Z = 7.30
PEAK_Z = 10.50
GAL_W = 1.62
WALL_THICK = 0.38

# Collections tracking static lightmapped meshes
LIGHTMAP_GROUPS = {
    "StaticEnv_CourtFloor": [],
    "StaticEnv_Walls": [],
    "StaticEnv_Balcony": [],
    "StaticEnv_RoofDeck": [],
    "StaticEnv_Stage": [],
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for k in LIGHTMAP_GROUPS:
        LIGHTMAP_GROUPS[k] = []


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
    scene.cycles.adaptive_threshold = 0.02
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
    scene.cycles.transparent_max_bounces = 6
    scene.cycles.sample_clamp_direct = 8.0
    scene.cycles.sample_clamp_indirect = 3.5

    # Enable RTX 5080 OptiX / CUDA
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

    # Color management: AgX matching Three.js AgXToneMapping, lifted to bright airy 90s anime daylight!
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        try:
            scene.view_settings.look = "None"
        except Exception:
            pass
    scene.view_settings.exposure = 0.45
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
    fallback_albedo=None,
    roughness_file=None,
    normal_file=None,
    ao_file=None,
    ao_strength=0.45,
    albedo_hsv=None,
    normal_strength=0.65,
    uv_scale=(1.0, 1.0),
    emission_color=None,
    emission_strength=0.0,
    emit_from_albedo=0.0,
    alpha=1.0,
    specular_ior=0.45,
    coat_weight=0.0,
    coat_roughness=0.25,
    roughness_remap=None,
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

    # Shared UV mapping node if needed
    vec_out = None
    if uv_scale != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        vec_out = mp.outputs["Vector"]

    # Albedo map (direct link to Base Color guarantees 100% faithful glTF 2.0 baseColorTexture export!)
    img_a = load_image_safe(albedo_file, "sRGB") or load_image_safe(fallback_albedo, "sRGB")
    if img_a is not None:
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = img_a
        if vec_out is not None:
            nt.links.new(vec_out, tex_a.inputs["Vector"])
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])
        if emit_from_albedo > 0.0:
            nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit_from_albedo
    else:
        if emission_color is not None and emission_strength > 0.0:
            bsdf.inputs["Emission Color"].default_value = emission_color
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    # Roughness map (direct connection guarantees glTF 2.0 metallicRoughnessTexture export!)
    img_r = load_image_safe(roughness_file, "Non-Color")
    if img_r is not None:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = img_r
        if vec_out is not None:
            nt.links.new(vec_out, tex_r.inputs["Vector"])
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    # Normal map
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

    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

    return mat


def register_lightmap(obj, group_key):
    if group_key and group_key in LIGHTMAP_GROUPS:
        LIGHTMAP_GROUPS[group_key].append(obj)
    return obj


def apply_box_uv_world(mesh, tile_u=3.5, tile_v=3.5, world_matrix=None, z_origin=0.0):
    """Assign distortion-free upright world-scale box UVs to every face of a mesh."""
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


def create_mesh_object(name, bm, mat, location=(0, 0, 0), rotation=(0, 0, 0), lightmap_group=None, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    if mat is not None:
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
    obj = create_mesh_object(name, bm, mat, location=location, rotation=rotation, lightmap_group=lightmap_group)
    if uv_tile_world is not None:
        mw = Matrix.Translation(Vector(location)) @ Euler(rotation, "XYZ").to_matrix().to_4x4()
        apply_box_uv_world(obj.data, uv_tile_world[0], uv_tile_world[1], mw, z_origin=uv_z_origin)
    else:
        apply_box_uv_world(obj.data, max(size[0], 0.5), max(size[2], size[1], 0.5))
    return obj


def add_plane(name, size_xy, location, mat, rotation=(0, 0, 0), subdiv=(1, 1), lightmap_group=None):
    bm = bmesh.new()
    nx, ny = subdiv
    w, h = size_xy
    verts = []
    for iy in range(ny + 1):
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            v = iy / ny
            vert = bm.verts.new(((u - 0.5) * w, (v - 0.5) * h, 0.0))
            row.append((vert, u, v))
        verts.append(row)
    uv_layer = bm.loops.layers.uv.verify()
    for iy in range(ny):
        for ix in range(nx):
            v00, u00, w00 = verts[iy][ix]
            v10, u10, w10 = verts[iy][ix + 1]
            v11, u11, w11 = verts[iy + 1][ix + 1]
            v01, u01, w01 = verts[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            uvs = ((u00, w00), (u10, w10), (u11, w11), (u01, w01))
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
    return create_mesh_object(name, bm, mat, location=location, rotation=rotation, lightmap_group=lightmap_group)


def add_cyl_beam(name, p0, p1, radius, mat, vertices=10, smooth=True, lightmap_group=None):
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
        radius2=radius,
        depth=length,
    )
    obj = create_mesh_object(name, bm, mat, location=mid, rotation=rot, lightmap_group=lightmap_group, smooth=smooth)
    apply_box_uv_world(obj.data, 1.0, 1.0)
    return obj


def add_square_beam(name, p0, p1, width, depth, mat, roll=0.0, lightmap_group=None):
    """Add a crisp rectangular structural steel bar from p0 to p1."""
    v0, v1 = Vector(p0), Vector(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-4:
        return None
    mid = (v0 + v1) * 0.5
    q = diff.to_track_quat("Z", "Y")
    if abs(roll) > 1e-5:
        q = q @ Euler((0, 0, roll), "XYZ").to_quaternion()
    return add_box(name, (width, depth, length), mid, mat, rotation=q.to_euler(), bevel=0.004, lightmap_group=lightmap_group)


def add_ibeam(name, p0, p1, depth=0.26, width=0.14, flange_t=0.022, web_t=0.018, mat=None, up_hint=Vector((0, 0, 1)), lightmap_group=None):
    """
    Build a true 12-vertex extruded H-beam / I-beam cross-section from p0 to p1.
    Local Z = beam axis, Local Y = depth (web height), Local X = flange width.
    """
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-4:
        return None
    z_dir = axis.normalized()
    # Compute orthogonal frame where local Y aligns as closely as possible with up_hint
    x_dir = up_hint.cross(z_dir)
    if x_dir.length < 1e-4:
        x_dir = Vector((1, 0, 0)).cross(z_dir)
    x_dir.normalize()
    y_dir = z_dir.cross(x_dir).normalized()

    rot_mat = Matrix((x_dir, y_dir, z_dir)).transposed().to_4x4()
    mid = (v0 + v1) * 0.5

    hw = width * 0.5
    hd = depth * 0.5
    hwt = web_t * 0.5
    id_y = hd - flange_t

    # 12-point I-beam profile (CCW)
    profile = [
        (-hw, -hd),
        (hw, -hd),
        (hw, -id_y),
        (hwt, -id_y),
        (hwt, id_y),
        (hw, id_y),
        (hw, hd),
        (-hw, hd),
        (-hw, id_y),
        (-hwt, id_y),
        (-hwt, -id_y),
        (-hw, -id_y),
    ]

    bm = bmesh.new()
    hz = length * 0.5
    bot_verts = [bm.verts.new((px, py, -hz)) for px, py in profile]
    top_verts = [bm.verts.new((px, py, hz)) for px, py in profile]
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot_verts[i], bot_verts[j], top_verts[j], top_verts[i]))
    # End caps (triangulated into 3 clean rectangles: bottom flange, web, top flange)
    # Bottom flange cap: 0,1,2,11; web: 3,4,9,10; top flange: 5,6,7,8
    for idxs, flip in [((0, 1, 2, 11), True), ((3, 4, 9, 10), True), ((5, 6, 7, 8), True)]:
        bm.faces.new([bot_verts[k] for k in reversed(idxs)])
        bm.faces.new([top_verts[k] for k in idxs])

    obj = create_mesh_object(name, bm, mat, location=mid, rotation=rot_mat.to_euler(), lightmap_group=lightmap_group)
    apply_box_uv_world(obj.data, 1.5, 1.5)
    return obj


def add_c_channel(name, p0, p1, depth=0.14, width=0.075, thickness=0.015, mat=None, up_hint=Vector((0, 0, 1))):
    """Build a true C-channel steel purlin cross-section along p0 -> p1."""
    v0, v1 = Vector(p0), Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-4:
        return None
    z_dir = axis.normalized()
    x_dir = up_hint.cross(z_dir)
    if x_dir.length < 1e-4:
        x_dir = Vector((0, 1, 0)).cross(z_dir)
    x_dir.normalize()
    y_dir = z_dir.cross(x_dir).normalized()
    rot_mat = Matrix((x_dir, y_dir, z_dir)).transposed().to_4x4()
    mid = (v0 + v1) * 0.5

    hw = width * 0.5
    hd = depth * 0.5
    t = thickness
    profile = [
        (-hw, -hd),
        (hw, -hd),
        (hw, -hd + t),
        (-hw + t, -hd + t),
        (-hw + t, hd - t),
        (hw, hd - t),
        (hw, hd),
        (-hw, hd),
    ]
    bm = bmesh.new()
    hz = length * 0.5
    bv = [bm.verts.new((px, py, -hz)) for px, py in profile]
    tv = [bm.verts.new((px, py, hz)) for px, py in profile]
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bv[i], bv[j], tv[j], tv[i]))
    bm.faces.new(list(reversed(bv)))
    bm.faces.new(tv)
    obj = create_mesh_object(name, bm, mat, location=mid, rotation=rot_mat.to_euler())
    apply_box_uv_world(obj.data, 1.5, 1.5)
    return obj


def add_gusset_plate(name, center, size_y, size_z, thickness, mat, bolts_mat=None):
    """Chamfered trapezoidal/octagonal steel gusset connector plate in the YZ truss plane (thickness along X)."""
    hy, hz, ht = size_y * 0.5, size_z * 0.5, thickness * 0.5
    ch = min(hy, hz) * 0.32
    pts = [
        (-hy + ch, -hz),
        (hy - ch, -hz),
        (hy, -hz + ch),
        (hy, hz - ch),
        (hy - ch, hz),
        (-hy + ch, hz),
        (-hy, hz - ch),
        (-hy, -hz + ch),
    ]
    bm = bmesh.new()
    lv = [bm.verts.new((-ht, py, pz)) for py, pz in pts]
    rv = [bm.verts.new((ht, py, pz)) for py, pz in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lv[i], lv[j], rv[j], rv[i]))
    bm.faces.new(list(reversed(lv)))
    bm.faces.new(rv)
    obj = create_mesh_object(name, bm, mat, location=center)
    apply_box_uv_world(obj.data, 0.8, 0.8)
    return obj


def add_pleated_curtain(name, width, height, pleat_depth, num_pleats, location, yaw, mat, seg_x=64, seg_z=8):
    """Create a real 3D sinusoidally pleated cloth curtain mesh centered at location, facing +X before yaw."""
    bm = bmesh.new()
    verts = []
    for iz in range(seg_z + 1):
        vz = iz / seg_z
        z = (vz - 0.5) * height
        # Gently deeper folds toward bottom hem
        fold_scale = 0.65 + 0.35 * (1.0 - vz)
        row = []
        for ix in range(seg_x + 1):
            ux = ix / seg_x
            y = (ux - 0.5) * width
            wave = (
                math.sin(ux * num_pleats * math.tau) * 0.72
                + math.sin(ux * num_pleats * 2.0 * math.tau + 0.8) * 0.20
                + math.cos(ux * 3.0 * math.pi) * 0.08
            )
            x = wave * pleat_depth * fold_scale
            row.append((bm.verts.new((x, y, z)), ux, vz))
        verts.append(row)

    uv_layer = bm.loops.layers.uv.verify()
    for iz in range(seg_z):
        for ix in range(seg_x):
            v00, u00, w00 = verts[iz][ix]
            v10, u10, w10 = verts[iz][ix + 1]
            v11, u11, w11 = verts[iz + 1][ix + 1]
            v01, u01, w01 = verts[iz + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_layer].uv = uv
    return create_mesh_object(name, bm, mat, location=location, rotation=(0, 0, yaw), smooth=True)


def add_wrinkled_banner(name, width, height, location, yaw, mat, rope_mat):
    """
    Build the physically wrinkled '全国制霸' cloth banner draped over the 2nd-floor balcony railing.
    Local Y = horizontal width (u: 0..1 left-to-right when viewed from +X), Local Z = vertical height (v: 0..1 bottom-to-top).
    """
    seg_x, seg_z = 48, 16
    bm = bmesh.new()
    verts = []
    for iz in range(seg_z + 1):
        v = iz / seg_z
        z = (v - 0.5) * height
        row = []
        for ix in range(seg_x + 1):
            u = ix / seg_x
            # When facing -Y (yaw = -pi/2), local +Y points to +X (right!), so u=0..1 maps left-to-right cleanly!
            y = (u - 0.5) * width
            # Natural gravity sag between tie points (6 tie points along top edge)
            tie_wave = abs(math.sin(u * 5.0 * math.pi))
            sag_z = -0.028 * tie_wave * (0.4 + 0.6 * v)
            # Organic 3D cloth ripples / diagonal tension creases
            wrinkle_x = (
                math.sin(u * 5.0 * math.pi + 0.4) * 0.022 * (1.0 - 0.55 * v)
                + math.sin(u * 11.0 * math.pi - v * 2.4) * 0.011
                + math.cos(v * math.pi) * 0.014 * (1.0 - abs(2.0 * u - 1.0))
            )
            # Keep top & bottom corners pinned near tie cords
            pin = 1.0 - 0.72 * math.exp(-((v - 1.0) ** 2) * 35.0) * (1.0 - tie_wave)
            x = wrinkle_x * pin
            row.append((bm.verts.new((x, y, z + sag_z)), u, v))
        verts.append(row)

    uv_layer = bm.loops.layers.uv.verify()
    for iz in range(seg_z):
        for ix in range(seg_x):
            v00, u00, w00 = verts[iz][ix]
            v10, u10, w10 = verts[iz][ix + 1]
            v11, u11, w11 = verts[iz + 1][ix + 1]
            v01, u01, w01 = verts[iz + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            for loop, uv in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01))):
                loop[uv_layer].uv = uv

    banner = create_mesh_object(name, bm, mat, location=location, rotation=(0, 0, yaw), smooth=True)

    # Add 6 top and 4 bottom rope ties fastening banner to the steel railing behind it
    rot_m = Euler((0, 0, yaw), "XYZ").to_matrix()
    center = Vector(location)
    for ti in range(6):
        u = ti / 5.0
        ly = (0.5 - u) * (width - 0.14)
        p_front = center + rot_m @ Vector((0.01, ly, height * 0.48))
        p_back = center + rot_m @ Vector((-0.09, ly, height * 0.53))
        add_cyl_beam(f"{name}_TieTop_{ti}", p_front, p_back, 0.008, rope_mat, vertices=6)
    for bi in (0.04, 0.35, 0.65, 0.96):
        ly = (0.5 - bi) * (width - 0.14)
        p_front = center + rot_m @ Vector((0.01, ly, -height * 0.47))
        p_back = center + rot_m @ Vector((-0.09, ly, -height * 0.47))
        add_cyl_beam(f"{name}_TieBot_{bi:.2f}", p_front, p_back, 0.007, rope_mat, vertices=6)

    return banner


def build_materials():
    """Construct complete PBR material library consuming @pbr-textures maps with clean fallback."""
    mats = {
        "court": make_pbr_mat(
            "CourtAnimeOak",
            base_color=(0.76, 0.58, 0.34, 1.0),
            roughness=0.30,
            metallic=0.02,
            albedo_file="court_albedo.png",
            fallback_albedo="court_anime_oak.png",
            roughness_file="court_roughness.png",
            normal_file="court_normal.png",
            ao_file="court_ao.png",
            ao_strength=0.35,
            normal_strength=0.45,
            specular_ior=0.52,
            coat_weight=0.22,
            coat_roughness=0.26,
            roughness_remap=(0.20, 0.40),
        ),
        "wall_sage": make_pbr_mat(
            "WallSageWainscot",
            base_color=(0.39, 0.55, 0.51, 1.0),
            roughness=0.72,
            albedo_file="wall_sage_albedo.png",
            fallback_albedo="wall_sage_slats.png",
            roughness_file="wall_sage_roughness.png",
            normal_file="wall_sage_normal.png",
            ao_file="wall_sage_ao.png",
            ao_strength=0.22,
            albedo_hsv=(0.5, 0.86, 1.24),
            normal_strength=0.52,
            specular_ior=0.30,
            roughness_remap=(0.64, 0.88),
        ),
        "wall_cream": make_pbr_mat(
            "WallUpperCream",
            base_color=(0.82, 0.78, 0.69, 1.0),
            roughness=0.84,
            albedo_file="wall_cream_albedo.png",
            fallback_albedo="wall_upper_cream.png",
            roughness_file="wall_cream_roughness.png",
            normal_file="wall_cream_normal.png",
            normal_strength=0.38,
            specular_ior=0.25,
            roughness_remap=(0.72, 0.94),
        ),
        "roof_deck": make_pbr_mat(
            "RoofWoodDeck",
            base_color=(0.67, 0.58, 0.44, 1.0),
            roughness=0.76,
            albedo_file="roof_wood_albedo.png",
            fallback_albedo="roof_wood_deck.png",
            roughness_file="roof_wood_roughness.png",
            normal_file="roof_wood_normal.png",
            ao_file="roof_wood_ao.png",
            ao_strength=0.24,
            albedo_hsv=(0.5, 0.94, 1.18),
            normal_strength=0.60,
            specular_ior=0.28,
            roughness_remap=(0.66, 0.88),
        ),
        "truss_steel": make_pbr_mat(
            "SteelTrussSlate",
            base_color=(0.32, 0.42, 0.47, 1.0),
            roughness=0.52,
            metallic=0.32,
            albedo_file="steel_albedo.png",
            roughness_file="steel_roughness.png",
            normal_file="steel_normal.png",
            normal_strength=0.40,
            roughness_remap=(0.38, 0.64),
        ),
        "rail_steel": make_pbr_mat(
            "BalconyRailSteel",
            base_color=(0.36, 0.45, 0.49, 1.0),
            roughness=0.44,
            metallic=0.40,
            albedo_file="steel_albedo.png",
            roughness_file="steel_roughness.png",
            roughness_remap=(0.32, 0.55),
        ),
        "hoop_steel": make_pbr_mat(
            "HoopRigSteel",
            base_color=(0.34, 0.42, 0.45, 1.0),
            roughness=0.42,
            metallic=0.45,
            albedo_file="steel_albedo.png",
            roughness_file="steel_roughness.png",
            roughness_remap=(0.30, 0.52),
        ),
        "pilaster": make_pbr_mat(
            "PilasterPlasterSage",
            base_color=(0.56, 0.64, 0.60, 1.0),
            roughness=0.78,
            albedo_file="wall_cream_albedo.png",
            roughness_file="wall_cream_roughness.png",
            normal_file="wall_cream_normal.png",
            normal_strength=0.25,
        ),
        "balcony_slab": make_pbr_mat(
            "BalconyConcreteSlab",
            base_color=(0.68, 0.67, 0.62, 1.0),
            roughness=0.78,
            albedo_file="wall_cream_albedo.png",
            roughness_file="wall_cream_roughness.png",
            normal_file="wall_cream_normal.png",
            normal_strength=0.25,
        ),
        "balcony_floor": make_pbr_mat(
            "BalconyWalkFloor",
            base_color=(0.52, 0.49, 0.43, 1.0),
            roughness=0.72,
        ),
        "baseboard_wood": make_pbr_mat(
            "BaseboardOak",
            base_color=(0.32, 0.24, 0.16, 1.0),
            roughness=0.58,
        ),
        "curtain_burgundy": make_pbr_mat(
            "StageCurtainBurgundy",
            base_color=(0.46, 0.24, 0.25, 1.0),
            roughness=0.86,
            albedo_file="curtain_albedo.png",
            fallback_albedo="stage_curtain.png",
            roughness_file="curtain_roughness.png",
            normal_file="curtain_normal.png",
            normal_strength=0.75,
            double_sided=True,
        ),
        "window_curtain": make_pbr_mat(
            "WindowCurtainTerracotta",
            base_color=(0.58, 0.34, 0.30, 1.0),
            roughness=0.85,
            albedo_file="window_curtain_albedo.png",
            roughness_file="window_curtain_roughness.png",
            normal_file="window_curtain_normal.png",
            normal_strength=0.70,
            double_sided=True,
        ),
        "banner": make_pbr_mat(
            "BannerZenkokuCloth",
            base_color=(0.92, 0.90, 0.85, 1.0),
            roughness=0.84,
            albedo_file="banner_zenkoku_albedo.png",
            fallback_albedo="banner_zenkoku.png",
            roughness_file="banner_zenkoku_roughness.png",
            normal_file="banner_zenkoku_normal.png",
            normal_strength=0.65,
            double_sided=True,
        ),
        "window_frame": make_pbr_mat(
            "WindowMullionCream",
            base_color=(0.76, 0.77, 0.74, 1.0),
            roughness=0.48,
            metallic=0.12,
        ),
        "window_glass": make_pbr_mat(
            "WindowLowIronGlass",
            base_color=(0.88, 0.94, 0.97, 1.0),
            roughness=0.05,
            metallic=0.0,
            alpha=0.06,
            specular_ior=0.58,
            double_sided=True,
        ),
        "exterior_sky": make_pbr_mat(
            "ExteriorSkyBackdrop",
            base_color=(0.76, 0.86, 0.95, 1.0),
            roughness=1.0,
            albedo_file="window_exterior_sky.png",
            fallback_albedo="window_daylight.png",
            emit_from_albedo=0.86,
            double_sided=True,
        ),
        "scoreboard": make_pbr_mat(
            "ScoreboardFace",
            base_color=(0.14, 0.16, 0.18, 1.0),
            roughness=0.40,
            albedo_file="scoreboard_albedo.png",
            fallback_albedo="scoreboard_anime.png",
            roughness_file="scoreboard_roughness.png",
            normal_file="scoreboard_normal.png",
            normal_strength=0.45,
            emit_from_albedo=0.38,
        ),
        "clock_face": make_pbr_mat(
            "WallClockFace",
            base_color=(0.94, 0.93, 0.90, 1.0),
            roughness=0.35,
            albedo_file="clock_face.png",
        ),
        "stage_scroll": make_pbr_mat(
            "StageMottoScroll",
            base_color=(0.90, 0.87, 0.80, 1.0),
            roughness=0.72,
            albedo_file="stage_scroll.png",
        ),
        "stage_wood": make_pbr_mat(
            "StageTimberOak",
            base_color=(0.64, 0.45, 0.25, 1.0),
            roughness=0.42,
            specular_ior=0.45,
            coat_weight=0.14,
            coat_roughness=0.32,
        ),
        "stage_apron_wood": make_pbr_mat(
            "StageApronPanelWood",
            base_color=(0.56, 0.39, 0.21, 1.0),
            roughness=0.48,
            specular_ior=0.38,
        ),
        "door_green": make_pbr_mat(
            "GymDoorSageGreen",
            base_color=(0.30, 0.44, 0.38, 1.0),
            roughness=0.52,
            metallic=0.14,
        ),
        "cushion_mat": make_pbr_mat(
            "WallSafetyCushion",
            base_color=(0.33, 0.47, 0.44, 1.0),
            roughness=0.62,
            specular_ior=0.38,
        ),
        "vent_dark": make_pbr_mat(
            "VentBackingDark",
            base_color=(0.10, 0.12, 0.13, 1.0),
            roughness=0.92,
        ),
        "vent_slat": make_pbr_mat(
            "VentSlatMetal",
            base_color=(0.66, 0.69, 0.67, 1.0),
            roughness=0.46,
            metallic=0.30,
        ),
        "exit_sign": make_pbr_mat(
            "ExitSignEmerald",
            base_color=(0.12, 0.68, 0.32, 1.0),
            roughness=0.25,
            emission_color=(0.16, 0.82, 0.38, 1.0),
            emission_strength=1.4,
        ),
        "lamp_shade": make_pbr_mat(
            "LampShadeOuter",
            base_color=(0.34, 0.42, 0.45, 1.0),
            roughness=0.42,
            metallic=0.45,
        ),
        "lamp_inner": make_pbr_mat(
            "LampShadeInnerWhite",
            base_color=(0.94, 0.92, 0.86, 1.0),
            roughness=0.30,
            emission_color=(1.0, 0.93, 0.76, 1.0),
            emission_strength=0.8,
        ),
        "lamp_bulb": make_pbr_mat(
            "LampBulbWarm",
            base_color=(1.0, 0.91, 0.68, 1.0),
            roughness=0.12,
            emission_color=(1.0, 0.89, 0.62, 1.0),
            emission_strength=4.2,
        ),
        "glass_board": make_pbr_mat(
            "BackboardTemperedGlass",
            base_color=(0.86, 0.93, 0.95, 1.0),
            roughness=0.07,
            metallic=0.04,
            alpha=0.22,
            specular_ior=0.65,
            coat_weight=0.4,
            coat_roughness=0.06,
            double_sided=True,
        ),
        "white_trim": make_pbr_mat(
            "WhiteTrimEnamel",
            base_color=(0.93, 0.92, 0.89, 1.0),
            roughness=0.38,
        ),
        "red_pad": make_pbr_mat(
            "BackboardCrimsonPad",
            base_color=(0.42, 0.048, 0.045, 1.0),
            roughness=0.50,
            specular_ior=0.42,
        ),
        "rim_orange": make_pbr_mat(
            "RimOrangeSteel",
            base_color=(0.82, 0.23, 0.08, 1.0),
            roughness=0.32,
            metallic=0.50,
        ),
        "net_white": make_pbr_mat(
            "NetCordWhite",
            base_color=(0.91, 0.90, 0.87, 1.0),
            roughness=0.78,
        ),
        "piano_black": make_pbr_mat(
            "PianoEbonyGloss",
            base_color=(0.04, 0.04, 0.05, 1.0),
            roughness=0.14,
            metallic=0.06,
            coat_weight=0.85,
            coat_roughness=0.08,
        ),
        "brass_accent": make_pbr_mat(
            "BrassAccent",
            base_color=(0.76, 0.60, 0.24, 1.0),
            roughness=0.28,
            metallic=0.88,
        ),
        "dark_trim": make_pbr_mat(
            "DarkSlateMetal",
            base_color=(0.14, 0.16, 0.18, 1.0),
            roughness=0.52,
            metallic=0.25,
        ),
        "chair_seat": make_pbr_mat(
            "ChairVinylSlate",
            base_color=(0.34, 0.42, 0.48, 1.0),
            roughness=0.48,
        ),
        "chair_frame": make_pbr_mat(
            "ChairTubeChrome",
            base_color=(0.54, 0.58, 0.60, 1.0),
            roughness=0.34,
            metallic=0.72,
        ),
        "table_wood": make_pbr_mat(
            "ScorerTableOak",
            base_color=(0.62, 0.44, 0.25, 1.0),
            roughness=0.45,
        ),
        "stallbar_wood": make_pbr_mat(
            "StallBarNaturalWood",
            base_color=(0.66, 0.49, 0.29, 1.0),
            roughness=0.48,
        ),
        "basketball_prop": make_pbr_mat(
            "BasketballLeather",
            base_color=(0.74, 0.31, 0.11, 1.0),
            roughness=0.48,
        ),
        "rope_cord": make_pbr_mat(
            "BannerRopeCord",
            base_color=(0.74, 0.70, 0.62, 1.0),
            roughness=0.88,
        ),
    }
    return mats


# ==============================================================================
# 1. STRUCTURAL STEEL PITCHED ROOF SYSTEM (True H-Beams, Gussets, C-Purlins, X-Bracing)
# ==============================================================================
def build_pitched_roof_system(mats):
    steel = mats["truss_steel"]
    truss_xs = [-10.5, -7.0, -3.5, 0.0, 3.5, 7.0, 10.5]
    steps = 4

    for tx in truss_xs:
        # True H-beam lower horizontal tie chord at Z = EAVE_Z
        add_ibeam(
            f"TrussChordBot_{tx:+.1f}",
            (tx, -HALF_W + 0.18, EAVE_Z),
            (tx, HALF_W - 0.18, EAVE_Z),
            depth=0.22,
            width=0.14,
            flange_t=0.022,
            web_t=0.016,
            mat=steel,
            up_hint=Vector((0, 0, 1)),
        )

        # True H-beam pitched rafters meeting at ridge peak
        p_l = Vector((tx, -HALF_W + 0.10, EAVE_Z + 0.14))
        p_r = Vector((tx, HALF_W - 0.10, EAVE_Z + 0.14))
        p_peak = Vector((tx, 0.0, PEAK_Z - 0.10))
        add_ibeam(
            f"TrussRafterL_{tx:+.1f}",
            p_l,
            p_peak,
            depth=0.26,
            width=0.15,
            flange_t=0.024,
            web_t=0.018,
            mat=steel,
            up_hint=Vector((0, 0, 1)),
        )
        add_ibeam(
            f"TrussRafterR_{tx:+.1f}",
            p_r,
            p_peak,
            depth=0.26,
            width=0.15,
            flange_t=0.024,
            web_t=0.018,
            mat=steel,
            up_hint=Vector((0, 0, 1)),
        )

        # Apex steel gusset connector plate & king post
        add_gusset_plate(f"GussetApex_{tx:+.1f}", (tx, 0.0, PEAK_Z - 0.26), 0.72, 0.56, 0.038, steel)
        add_gusset_plate(f"GussetCenterBot_{tx:+.1f}", (tx, 0.0, EAVE_Z + 0.12), 0.64, 0.42, 0.036, steel)
        add_square_beam(f"KingPost_{tx:+.1f}", (tx, 0.0, EAVE_Z), (tx, 0.0, PEAK_Z - 0.12), 0.095, 0.095, steel)

        # Eave heel gusset plates
        for sy in (-1, 1):
            add_gusset_plate(f"GussetEave_{tx:+.1f}_{sy}", (tx, sy * (HALF_W - 0.42), EAVE_Z + 0.18), 0.56, 0.44, 0.036, steel)

        # Lattice vertical + diagonal web struts & gusset connector plates at every node
        for side in (-1, 1):
            for s in range(1, steps):
                frac = s / steps
                y_cur = side * (HALF_W - 0.10) * (1.0 - frac)
                z_top = (EAVE_Z + 0.14) + ((PEAK_Z - 0.10) - (EAVE_Z + 0.14)) * frac
                # Vertical strut
                add_square_beam(
                    f"WebV_{tx:+.1f}_{side}_{s}",
                    (tx, y_cur, EAVE_Z),
                    (tx, y_cur, z_top),
                    0.072,
                    0.072,
                    steel,
                )
                # Gusset plates at top & bottom joints of strut
                add_gusset_plate(f"GussetBot_{tx:+.1f}_{side}_{s}", (tx, y_cur, EAVE_Z + 0.08), 0.44, 0.34, 0.032, steel)
                add_gusset_plate(f"GussetTop_{tx:+.1f}_{side}_{s}", (tx, y_cur, z_top - 0.08), 0.44, 0.34, 0.032, steel)

                # Diagonal strut (Pratt / Warren bracing sloping toward ridge)
                y_prev = side * (HALF_W - 0.10) * (1.0 - (s - 1) / steps)
                z_prev_top = (EAVE_Z + 0.14) + ((PEAK_Z - 0.10) - (EAVE_Z + 0.14)) * ((s - 1) / steps)
                add_square_beam(
                    f"WebD_{tx:+.1f}_{side}_{s}",
                    (tx, y_prev, EAVE_Z),
                    (tx, y_cur, z_top),
                    0.062,
                    0.062,
                    steel,
                )
                if s == steps - 1:
                    # Final diagonal up to ridge apex
                    add_square_beam(
                        f"WebDApex_{tx:+.1f}_{side}",
                        (tx, y_cur, EAVE_Z),
                        (tx, 0.0, PEAK_Z - 0.15),
                        0.062,
                        0.062,
                        steel,
                    )

    # Ridge H-beam & longitudinal steel tie beam along lower chord center
    add_ibeam(
        "RoofRidgeBeam",
        (-HALF_L, 0.0, PEAK_Z - 0.05),
        (HALF_L, 0.0, PEAK_Z - 0.05),
        depth=0.24,
        width=0.14,
        mat=steel,
        up_hint=Vector((0, 0, 1)),
    )
    add_ibeam(
        "LowerCenterTieBeam",
        (-HALF_L, 0.0, EAVE_Z),
        (HALF_L, 0.0, EAVE_Z),
        depth=0.16,
        width=0.11,
        mat=steel,
        up_hint=Vector((0, 0, 1)),
    )
    for sy in (-1, 1):
        add_square_beam(
            f"LowerMidTie_{sy}",
            (-HALF_L, sy * 4.2, EAVE_Z),
            (HALF_L, sy * 4.2, EAVE_Z),
            0.09,
            0.12,
            steel,
        )

    # Longitudinal C-channel purlins along both roof slopes (4 rows per slope!)
    slope_ang = math.atan2((PEAK_Z - 0.10) - (EAVE_Z + 0.14), HALF_W - 0.10)
    for side in (-1, 1):
        slope_normal = Vector((0, -side * math.sin(slope_ang), math.cos(slope_ang)))
        for frac in (0.18, 0.38, 0.58, 0.78, 0.94):
            py = side * (HALF_W - 0.10) * (1.0 - frac)
            pz = (EAVE_Z + 0.14) + ((PEAK_Z - 0.10) - (EAVE_Z + 0.14)) * frac + 0.14
            add_c_channel(
                f"Purlin_{side}_{frac:.2f}",
                (-HALF_L, py, pz),
                (HALF_L, py, pz),
                depth=0.14,
                width=0.075,
                thickness=0.015,
                mat=steel,
                up_hint=slope_normal,
            )

    # Diagonal roof X-bracing steel tension rods between alternating truss bays (signature Angle 2 & 3 detail!)
    bay_pairs = [(-10.5, -7.0), (-3.5, 0.0), (3.5, 7.0), (7.0, 10.5)]
    for x0, x1 in bay_pairs:
        for side in (-1, 1):
            for f0, f1 in [(0.18, 0.58), (0.58, 0.94)]:
                y0 = side * (HALF_W - 0.10) * (1.0 - f0)
                z0 = (EAVE_Z + 0.14) + ((PEAK_Z - 0.10) - (EAVE_Z + 0.14)) * f0 + 0.06
                y1 = side * (HALF_W - 0.10) * (1.0 - f1)
                z1 = (EAVE_Z + 0.14) + ((PEAK_Z - 0.10) - (EAVE_Z + 0.14)) * f1 + 0.06
                add_cyl_beam(f"XBraceA_{x0}_{side}_{f0}", (x0, y0, z0), (x1, y1, z1), 0.016, steel, vertices=6)
                add_cyl_beam(f"XBraceB_{x0}_{side}_{f0}", (x1, y0, z0), (x0, y1, z1), 0.016, steel, vertices=6)

    # Watertight pitched timber roof decking (thick solid slabs above purlins so ZERO outside sky leaks!)
    # Note: for North (+Y) slope, +Y must slope DOWNWARD (-Z), which is rotation -deck_ang around +X!
    slope_len = math.hypot(HALF_W + 0.85, PEAK_Z - EAVE_Z + 0.30)
    deck_ang = math.atan2((PEAK_Z - 0.05) - (EAVE_Z + 0.14), HALF_W - 0.10)
    for side, tag in [(-1, "South"), (1, "North")]:
        mid_y = side * (HALF_W * 0.5)
        mid_z = (EAVE_Z + 0.14 + PEAK_Z - 0.05) * 0.5 + 0.28
        rot_x = -side * deck_ang
        add_box(
            f"RoofDeck_{tag}",
            (GYM_L + 1.1, slope_len, 0.16),
            (0.0, mid_y, mid_z),
            mats["roof_deck"],
            rotation=(rot_x, 0.0, 0.0),
            uv_tile_world=(4.2, 3.2),
            lightmap_group="StaticEnv_RoofDeck",
        )
    # Exterior ridge cap sealing apex cleanly
    add_box("RoofRidgeCap", (GYM_L + 1.2, 0.85, 0.24), (0.0, 0.0, PEAK_Z + 0.30), mats["roof_deck"], lightmap_group="StaticEnv_RoofDeck")

    # Hanging Industrial Pendant Gym Dome Lamps (2 rows x 5 lamps = 10 lamps!)
    for lx in [-8.75, -4.35, 0.0, 4.35, 8.75]:
        for ly in [-4.2, 4.2]:
            roof_z = EAVE_Z + (PEAK_Z - EAVE_Z) * (1.0 - abs(ly) / HALF_W) + 0.10
            lamp_z = 7.72
            # Vertical conduit stem & ceiling junction collar
            add_cyl_beam(f"LampRod_{lx}_{ly}", (lx, ly, lamp_z + 0.18), (lx, ly, roof_z), 0.016, steel, vertices=8)
            add_cyl_beam(f"LampCollar_{lx}_{ly}", (lx, ly, lamp_z + 0.12), (lx, ly, lamp_z + 0.26), 0.068, mats["lamp_shade"], vertices=12)

            # Spun-metal dome shade (outer shell + inner warm reflector)
            bm = bmesh.new()
            # Profile rings (z_off, radius)
            rings = [
                (0.14, 0.075),
                (0.08, 0.16),
                (0.01, 0.28),
                (-0.08, 0.37),
                (-0.12, 0.39),
            ]
            segs = 20
            ring_verts = []
            for rz, rad in rings:
                rv = [bm.verts.new((math.cos(i / segs * math.tau) * rad, math.sin(i / segs * math.tau) * rad, rz)) for i in range(segs)]
                ring_verts.append(rv)
            for ri in range(len(ring_verts) - 1):
                for i in range(segs):
                    j = (i + 1) % segs
                    bm.faces.new((ring_verts[ri][i], ring_verts[ri][j], ring_verts[ri + 1][j], ring_verts[ri + 1][i]))
            # Top cap
            bm.faces.new(ring_verts[0])
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.012)
            create_mesh_object(f"LampShade_{lx}_{ly}", bm, mats["lamp_shade"], location=(lx, ly, lamp_z), smooth=True)

            # Warm glowing bulb inside dome
            bm_b = bmesh.new()
            bmesh.ops.create_uvsphere(bm_b, u_segments=14, v_segments=10, radius=0.115)
            create_mesh_object(f"LampBulb_{lx}_{ly}", bm_b, mats["lamp_bulb"], location=(lx, ly, lamp_z - 0.05), smooth=True)


# ==============================================================================
# 2. WALLS, REAL RECESSED 3D CLERESTORY WINDOWS, CURTAINS, VENTS & CUSHIONS
# ==============================================================================
def build_vent_grille(name, location, yaw, width, height, mats):
    """Low wall horizontal slatted ventilation grille (exact detail visible in Angles 1, 2, 3!)."""
    rot_m = Euler((0, 0, yaw), "XYZ").to_matrix()
    c = Vector(location)
    # Recessed dark backing box
    add_box(f"{name}_Back", (0.04, width, height), c, mats["vent_dark"], rotation=(0, 0, yaw))
    # Outer metallic perimeter frame (top, bottom, left, right)
    ft = 0.032
    add_box(f"{name}_FrameT", (0.055, width + 0.02, ft), c + rot_m @ Vector((0.015, 0, height * 0.5)), mats["vent_slat"], rotation=(0, 0, yaw))
    add_box(f"{name}_FrameB", (0.055, width + 0.02, ft), c + rot_m @ Vector((0.015, 0, -height * 0.5)), mats["vent_slat"], rotation=(0, 0, yaw))
    add_box(f"{name}_FrameL", (0.055, ft, height), c + rot_m @ Vector((0.015, -width * 0.5, 0)), mats["vent_slat"], rotation=(0, 0, yaw))
    add_box(f"{name}_FrameR", (0.055, ft, height), c + rot_m @ Vector((0.015, width * 0.5, 0)), mats["vent_slat"], rotation=(0, 0, yaw))
    # Vertical center mullion + 6 angled horizontal louver slats
    add_box(f"{name}_MidBar", (0.042, 0.024, height - 0.04), c + rot_m @ Vector((0.018, 0, 0)), mats["vent_slat"], rotation=(0, 0, yaw))
    n_slats = 6
    for si in range(n_slats):
        z_off = -height * 0.40 + si * (height * 0.80 / (n_slats - 1))
        add_box(
            f"{name}_Slat_{si}",
            (0.036, width - 0.05, 0.020),
            c + rot_m @ Vector((0.022, 0, z_off)),
            mats["vent_slat"],
            rotation=(0, 0.25, yaw),
        )


def build_wall_cushion_mat(name, x, y_start, y_end, z_bot, z_top, facing_x, mats):
    """Multi-panel padded wall safety cushion mats (Angles 2 & 3 East end wall!)."""
    span = abs(y_end - y_start)
    n_panels = max(2, int(round(span / 0.88)))
    pw = span / n_panels
    h = z_top - z_bot
    zc = (z_bot + z_top) * 0.5
    for i in range(n_panels):
        yc = min(y_start, y_end) + (i + 0.5) * pw
        add_box(
            f"{name}_Pad_{i}",
            (0.075, pw - 0.025, h),
            (x + facing_x * 0.038, yc, zc),
            mats["cushion_mat"],
            bevel=0.018,
            lightmap_group="StaticEnv_Walls",
        )


def build_recessed_window_unit(tag, wx, sy, mats):
    """
    Build a genuine 0.38m-deep recessed 3D window opening in North (sy=+1) or South (sy=-1) clerestory wall:
      - Solid spandrel below (Z = 4.30 .. 4.74) & header above (Z = 6.84 .. 7.36)
      - Molded interior sill, recessed jambs, 3x3 3D mullions, subtle glass pane (no shadow blocking!)
      - Sculpted 3D pleated reddish-brown curtains gathered cleanly at left & right sides
    """
    bay_w = 3.50
    pier_w = 0.48
    win_w = bay_w - pier_w  # 3.02m clear structural opening
    win_z0 = 4.74
    win_z1 = 6.86
    win_h = win_z1 - win_z0
    win_zc = (win_z0 + win_z1) * 0.5
    wall_y_in = sy * HALF_W
    wall_y_mid = sy * (HALF_W + WALL_THICK * 0.5)
    wall_y_out = sy * (HALF_W + WALL_THICK)

    # Solid lower spandrel wall under window opening
    add_box(
        f"WinSpandrel_{tag}_{wx:+.2f}",
        (win_w + 0.02, WALL_THICK, win_z0 - BALCONY_Z),
        (wx, wall_y_mid, (BALCONY_Z + win_z0) * 0.5),
        mats["wall_cream"],
        uv_tile_world=(3.5, EAVE_Z - BALCONY_Z),
        uv_z_origin=BALCONY_Z,
        lightmap_group="StaticEnv_Walls",
    )
    # Solid upper header wall above window opening
    add_box(
        f"WinHeader_{tag}_{wx:+.2f}",
        (win_w + 0.02, WALL_THICK, (EAVE_Z + 0.25) - win_z1),
        (wx, wall_y_mid, (win_z1 + EAVE_Z + 0.25) * 0.5),
        mats["wall_cream"],
        uv_tile_world=(3.5, EAVE_Z - BALCONY_Z),
        uv_z_origin=BALCONY_Z,
        lightmap_group="StaticEnv_Walls",
    )

    # Molded projecting interior window sill
    add_box(
        f"WinSill_{tag}_{wx:+.2f}",
        (win_w + 0.08, WALL_THICK + 0.12, 0.065),
        (wx, sy * (HALF_W + WALL_THICK * 0.5 - 0.04), win_z0 + 0.02),
        mats["window_frame"],
        bevel=0.008,
        lightmap_group="StaticEnv_Walls",
    )

    # Recessed outer window frame (seated mid-reveal at wall_y_mid + 0.05*sy)
    frame_y = sy * (HALF_W + WALL_THICK * 0.62)
    f_thick = 0.065
    f_depth = 0.095
    add_box(f"WinFrameT_{tag}_{wx:+.2f}", (win_w, f_depth, f_thick), (wx, frame_y, win_z1 - f_thick * 0.5), mats["window_frame"])
    add_box(f"WinFrameB_{tag}_{wx:+.2f}", (win_w, f_depth, f_thick), (wx, frame_y, win_z0 + 0.05 + f_thick * 0.5), mats["window_frame"])
    add_box(f"WinFrameL_{tag}_{wx:+.2f}", (f_thick, f_depth, win_h), (wx - win_w * 0.5 + f_thick * 0.5, frame_y, win_zc), mats["window_frame"])
    add_box(f"WinFrameR_{tag}_{wx:+.2f}", (f_thick, f_depth, win_h), (wx + win_w * 0.5 - f_thick * 0.5, frame_y, win_zc), mats["window_frame"])

    # True 3D Mullions: 2 vertical mullions (3 columns) + 2 horizontal transoms (3 rows) — casts crisp window grid shadows!
    for mv in (-win_w / 6.0, win_w / 6.0):
        add_box(f"WinMullV_{tag}_{wx:+.2f}_{mv:+.2f}", (0.048, 0.075, win_h - 0.06), (wx + mv, frame_y, win_zc), mats["window_frame"])
    for mh_frac, mh_t in [(0.34, 0.052), (0.68, 0.044)]:
        mz = win_z0 + 0.05 + (win_h - 0.08) * mh_frac
        add_box(f"WinMullH_{tag}_{wx:+.2f}_{mh_frac:.2f}", (win_w - 0.06, 0.070, mh_t), (wx, frame_y, mz), mats["window_frame"])

    # Subtle reflective low-iron glass pane (shadow-invisible in Cycles so sun casts razor-sharp mullion shadows!)
    glass = add_plane(
        f"WinGlass_{tag}_{wx:+.2f}",
        (win_w - 0.08, win_h - 0.08),
        (wx, frame_y, win_zc),
        mats["window_glass"],
        rotation=(math.pi * 0.5, 0.0, 0.0 if sy < 0 else math.pi),
    )
    glass.visible_shadow = False

    # Curtain rod & sculpted 3D pleated reddish-brown curtains gathered neatly on left & right sides (Angles 1 & 2!)
    curt_y = sy * (HALF_W - 0.06)
    curt_yaw = -math.pi * 0.5 if sy > 0 else math.pi * 0.5
    add_cyl_beam(
        f"CurtainRod_{tag}_{wx:+.2f}",
        (wx - win_w * 0.52, curt_y, win_z1 + 0.06),
        (wx + win_w * 0.52, curt_y, win_z1 + 0.06),
        0.014,
        mats["dark_trim"],
        vertices=6,
    )
    for side_c in (-1, 1):
        cx = wx + side_c * (win_w * 0.5 - 0.21)
        add_pleated_curtain(
            f"WinCurtain_{tag}_{wx:+.2f}_{side_c}",
            width=0.44,
            height=win_h + 0.14,
            pleat_depth=0.055,
            num_pleats=5,
            location=(cx, curt_y, win_zc + 0.02),
            yaw=curt_yaw,
            mat=mats["window_curtain"],
            seg_x=24,
            seg_z=6,
        )


def build_walls_and_windows(mats):
    # 1. Honey-Oak Hardwood Court Floor (exact 28m x 17m plane at Z = 0, UV 0..1 matches full court markings!)
    add_plane("Shohoku_CourtFloor", (GYM_L, GYM_W), (0.0, 0.0, 0.0), mats["court"], subdiv=(8, 4), lightmap_group="StaticEnv_CourtFloor")

    # 2. North (sy=+1) and South (sy=-1) Long Walls
    pilaster_xs = [-14.0, -10.5, -7.0, -3.5, 0.0, 3.5, 7.0, 10.5, 14.0]
    bay_xs = [-12.25, -8.75, -5.25, -1.75, 1.75, 5.25, 8.75, 12.25]

    for sy, tag in [(1, "North"), (-1, "South")]:
        wall_y_mid = sy * (HALF_W + WALL_THICK * 0.5)
        # Lower sage-teal paneled wainscoting wall (Z = 0 .. BALCONY_Z)
        add_box(
            f"WallLower_{tag}",
            (GYM_L + WALL_THICK * 2, WALL_THICK, BALCONY_Z),
            (0.0, wall_y_mid, BALCONY_Z * 0.5),
            mats["wall_sage"],
            uv_tile_world=(3.5, BALCONY_Z),
            lightmap_group="StaticEnv_Walls",
        )
        # Continuous dark oak baseboard kickplate + horizontal chair rail cap
        add_box(
            f"Baseboard_{tag}",
            (GYM_L, 0.045, 0.14),
            (0.0, sy * (HALF_W - 0.02), 0.07),
            mats["baseboard_wood"],
            lightmap_group="StaticEnv_Walls",
        )
        add_box(
            f"WainscotCap_{tag}",
            (GYM_L, 0.06, 0.09),
            (0.0, sy * (HALF_W - 0.025), BALCONY_Z - 0.16),
            mats["pilaster"],
            lightmap_group="StaticEnv_Walls",
        )

        # Structural vertical concrete pilasters every 3.5m (extending from floor to eave!)
        for px in pilaster_xs:
            add_box(
                f"Pilaster_{tag}_{px:+.1f}",
                (0.46, 0.44, EAVE_Z + 0.15),
                (px, sy * (HALF_W + 0.04), (EAVE_Z + 0.15) * 0.5),
                mats["pilaster"],
                uv_tile_world=(2.5, 3.5),
                lightmap_group="StaticEnv_Walls",
            )
        # Upper eave tie beam
        add_box(
            f"EaveTieBeam_{tag}",
            (GYM_L, 0.42, 0.34),
            (0.0, sy * (HALF_W + 0.04), EAVE_Z + 0.05),
            mats["pilaster"],
            lightmap_group="StaticEnv_Walls",
        )

        # Upper Clerestory Wall Bays: Bay 0 (-12.25, near West Stage) is solid cream plaster; Bays 1..7 are REAL RECESSED 3D WINDOWS!
        add_box(
            f"WallUpperSolidWest_{tag}",
            (3.52, WALL_THICK, (EAVE_Z + 0.25) - BALCONY_Z),
            (-12.25, wall_y_mid, (BALCONY_Z + EAVE_Z + 0.25) * 0.5),
            mats["wall_cream"],
            uv_tile_world=(3.5, EAVE_Z - BALCONY_Z),
            uv_z_origin=BALCONY_Z,
            lightmap_group="StaticEnv_Walls",
        )
        for wx in bay_xs[1:]:
            build_recessed_window_unit(tag, wx, sy, mats)

        # Low wall horizontal slatted ventilation grilles along baseboard (exact match to Angles 1, 2, 3!)
        vent_yaw = -math.pi * 0.5 if sy > 0 else math.pi * 0.5
        vent_xs = [-8.75, -1.75, 1.75, 5.25, 12.1] if sy > 0 else [-8.75, -5.25, -1.75, 1.75, 5.25, 8.75, 12.1]
        for vx in vent_xs:
            build_vent_grille(
                f"LowVent_{tag}_{vx:+.2f}",
                (vx, sy * (HALF_W - 0.02), 0.40),
                vent_yaw,
                width=1.65,
                height=0.44,
                mats=mats,
            )

        # Exterior Sunlit Sky & Campus Tree Backdrop placed outside building (framed so blue sky + clouds + treetops read clearly!)
        ext_sky = add_plane(
            f"ExteriorSky_{tag}",
            (46.0, 8.6),
            (0.0, sy * (HALF_W + 4.8), 6.25),
            mats["exterior_sky"],
            rotation=(math.pi * 0.5, 0.0, 0.0 if sy < 0 else math.pi),
        )
        ext_sky.visible_shadow = False
        ext_sky.visible_diffuse = False  # Look clean in camera & glass reflections without blocking sky bounce!

    # 3. East Entrance Wall (X = +14.0) & West Stage Wall (X = -14.0) — Watertight Full Gable Closures!
    for sx, tag in [(1, "East"), (-1, "West")]:
        wall_x_mid = sx * (HALF_L + WALL_THICK * 0.5)
        # Lower sage wainscoting wall
        add_box(
            f"WallLower_{tag}",
            (WALL_THICK, GYM_W + WALL_THICK * 2, BALCONY_Z),
            (wall_x_mid, 0.0, BALCONY_Z * 0.5),
            mats["wall_sage"],
            uv_tile_world=(3.5, BALCONY_Z),
            lightmap_group="StaticEnv_Walls",
        )
        # Upper rectangular cream wall (BALCONY_Z .. EAVE_Z)
        add_box(
            f"WallUpperRect_{tag}",
            (WALL_THICK, GYM_W + WALL_THICK * 2, EAVE_Z - BALCONY_Z),
            (wall_x_mid, 0.0, (BALCONY_Z + EAVE_Z) * 0.5),
            mats["wall_cream"],
            uv_tile_world=(3.5, EAVE_Z - BALCONY_Z),
            uv_z_origin=BALCONY_Z,
            lightmap_group="StaticEnv_Walls",
        )
        # Triangular pitched gable infill (EAVE_Z .. PEAK_Z + 0.35) — 100% light-tight!
        bm = bmesh.new()
        x0 = sx * HALF_L
        x1 = sx * (HALF_L + WALL_THICK)
        pts = [
            (-HALF_W - WALL_THICK, EAVE_Z - 0.05),
            (HALF_W + WALL_THICK, EAVE_Z - 0.05),
            (0.0, PEAK_Z + 0.36),
        ]
        v_in = [bm.verts.new((x0, py, pz)) for py, pz in pts]
        v_out = [bm.verts.new((x1, py, pz)) for py, pz in pts]
        bm.faces.new(v_in if sx < 0 else list(reversed(v_in)))
        bm.faces.new(list(reversed(v_out)) if sx < 0 else v_out)
        for i in range(3):
            j = (i + 1) % 3
            bm.faces.new((v_in[i], v_in[j], v_out[j], v_out[i]))
        gable = create_mesh_object(f"WallGable_{tag}", bm, mats["wall_cream"], lightmap_group="StaticEnv_Walls")
        apply_box_uv_world(gable.data, 3.5, 3.0)

        # Baseboard & wainscot cap on end walls
        add_box(f"Baseboard_{tag}", (0.045, GYM_W, 0.14), (sx * (HALF_L - 0.02), 0.0, 0.07), mats["baseboard_wood"], lightmap_group="StaticEnv_Walls")

    # East Wall Architectural Framing, Twin Recessed Double Doors, Cushions & Exhaust Vents (Angles 2 & 3!)
    for ey in [-5.6, -2.8, 2.8, 5.6]:
        z_top = EAVE_Z + (PEAK_Z - EAVE_Z) * (1.0 - abs(ey) / HALF_W)
        add_box(f"EastPilaster_{ey:+.1f}", (0.36, 0.34, z_top), (HALF_L - 0.12, ey, z_top * 0.5), mats["pilaster"], lightmap_group="StaticEnv_Walls")
    add_box("EastTieBeam", (0.38, GYM_W, 0.34), (HALF_L - 0.12, 0.0, EAVE_Z - 0.05), mats["pilaster"], lightmap_group="StaticEnv_Walls")

    # Upper exhaust louver vents on East wall (exact detail in Angle 2 upper-left & gable!)
    build_vent_grille("EastUpperVentL", (HALF_L - 0.04, -4.4, 6.25), math.pi, width=2.2, height=0.82, mats=mats)
    build_vent_grille("EastGableVent", (HALF_L - 0.04, 0.0, 8.55), math.pi, width=2.6, height=0.88, mats=mats)

    # Twin recessed sage-green double exit doors on East Wall (Y = -0.8 and Y = +3.9, matching Angles 2 & 3!)
    for dy, dtag in [(-0.85, "Center"), (4.15, "North")]:
        # Deep door jamb frame
        add_box(f"ExitDoorFrameT_{dtag}", (0.24, 2.32, 0.14), (HALF_L - 0.10, dy, 2.48), mats["pilaster"])
        add_box(f"ExitDoorFrameL_{dtag}", (0.24, 0.12, 2.50), (HALF_L - 0.10, dy - 1.10, 1.25), mats["pilaster"])
        add_box(f"ExitDoorFrameR_{dtag}", (0.24, 0.12, 2.50), (HALF_L - 0.10, dy + 1.10, 1.25), mats["pilaster"])
        # Twin recessed door leaves
        for side_d, stag in [(-1, "L"), (1, "R")]:
            ly = dy + side_d * 0.52
            add_box(f"ExitDoorLeaf_{dtag}_{stag}", (0.07, 1.00, 2.38), (HALF_L - 0.05, ly, 1.20), mats["door_green"], bevel=0.008)
            # Narrow upper vision glass slit + metallic bezel
            add_box(f"ExitDoorGlassBezel_{dtag}_{stag}", (0.09, 0.24, 0.72), (HALF_L - 0.07, ly - side_d * 0.20, 1.62), mats["dark_trim"])
            add_box(f"ExitDoorGlass_{dtag}_{stag}", (0.095, 0.17, 0.64), (HALF_L - 0.075, ly - side_d * 0.20, 1.62), mats["window_frame"])
            # Metallic vertical pull handle
            add_cyl_beam(f"ExitDoorHandle_{dtag}_{stag}", (HALF_L - 0.12, ly - side_d * 0.38, 0.96), (HALF_L - 0.12, ly - side_d * 0.38, 1.22), 0.015, mats["chair_frame"], vertices=8)
        # Subtle green Japanese 非常口 EXIT indicator box above doorway
        add_box(f"ExitSignCase_{dtag}", (0.10, 0.50, 0.22), (HALF_L - 0.06, dy, 2.74), mats["dark_trim"])
        add_box(f"ExitSignFace_{dtag}", (0.02, 0.44, 0.17), (HALF_L - 0.11, dy, 2.74), mats["exit_sign"])

    # Padded wall safety cushion mats along East lower wall (exact Angle 2 & 3 detail!)
    build_wall_cushion_mat("EastCushion_South", HALF_L, -8.1, -2.35, 0.14, 2.02, -1, mats)
    build_wall_cushion_mat("EastCushion_Mid", HALF_L, 0.65, 2.75, 0.14, 2.02, -1, mats)
    build_wall_cushion_mat("EastCushion_North", HALF_L, 5.55, 8.10, 0.14, 2.02, -1, mats)

    # North wall green side exit doors centered cleanly between pilasters (X=-5.25 for Angle 1, X=+8.75 for Angle 3!)
    for nx, ntag in [(-5.25, "NorthWest"), (8.75, "NorthEast")]:
        add_box(f"SideDoorFrameT_{ntag}", (1.85, 0.20, 0.12), (nx, HALF_W - 0.08, 2.38), mats["pilaster"])
        add_box(f"SideDoorFrameL_{ntag}", (0.11, 0.20, 2.40), (nx - 0.87, HALF_W - 0.08, 1.20), mats["pilaster"])
        add_box(f"SideDoorFrameR_{ntag}", (0.11, 0.20, 2.40), (nx + 0.87, HALF_W - 0.08, 1.20), mats["pilaster"])
        for side_d in (-1, 1):
            add_box(f"SideDoorLeaf_{ntag}_{side_d}", (0.80, 0.07, 2.30), (nx + side_d * 0.41, HALF_W - 0.04, 1.16), mats["door_green"], bevel=0.008)
            add_box(f"SideDoorVision_{ntag}_{side_d}", (0.18, 0.09, 0.58), (nx + side_d * 0.24, HALF_W - 0.06, 1.58), mats["window_frame"])
            add_cyl_beam(f"SideDoorHandle_{ntag}_{side_d}", (nx + side_d * 0.12, HALF_W - 0.11, 0.96), (nx + side_d * 0.12, HALF_W - 0.11, 1.20), 0.014, mats["chair_frame"], vertices=8)


# ==============================================================================
# 3. SECOND-FLOOR WRAPAROUND GALLERY WALKWAY & BALUSTRADE
# ==============================================================================
def build_second_floor_gallery(mats):
    rail_h = 1.06
    gal_x_start = -10.45  # Stops neatly right before the West stage wall (Angle 1!)
    gal_len = HALF_L - gal_x_start

    # Long North & South galleries
    for sy, tag in [(1, "North"), (-1, "South")]:
        inner_y = sy * (HALF_W - GAL_W)
        deck_y = sy * (HALF_W - GAL_W * 0.5)
        # Main concrete gallery slab + darker walk surface + molded front fascia + bottom safety curb
        add_box(
            f"GalleryDeck_{tag}",
            (gal_len, GAL_W, 0.26),
            (gal_x_start + gal_len * 0.5, deck_y, BALCONY_Z - 0.04),
            mats["balcony_slab"],
            uv_tile_world=(3.5, 2.0),
            lightmap_group="StaticEnv_Balcony",
        )
        add_box(
            f"GalleryWalkTop_{tag}",
            (gal_len - 0.06, GAL_W - 0.12, 0.03),
            (gal_x_start + gal_len * 0.5, deck_y, BALCONY_Z + 0.10),
            mats["balcony_floor"],
            lightmap_group="StaticEnv_Balcony",
        )
        add_box(
            f"GalleryCurb_{tag}",
            (gal_len, 0.12, 0.13),
            (gal_x_start + gal_len * 0.5, inner_y + sy * 0.06, BALCONY_Z + 0.15),
            mats["balcony_slab"],
            bevel=0.01,
            lightmap_group="StaticEnv_Balcony",
        )

        # Structural underside cantilevered support corbel beams aligned with every wall pilaster
        for px in [-10.5, -7.0, -3.5, 0.0, 3.5, 7.0, 10.5]:
            if px >= gal_x_start - 0.1:
                add_box(
                    f"GalleryCorbel_{tag}_{px:+.1f}",
                    (0.28, GAL_W - 0.15, 0.28),
                    (px, sy * (HALF_W - GAL_W * 0.5 + 0.06), BALCONY_Z - 0.28),
                    mats["pilaster"],
                    lightmap_group="StaticEnv_Balcony",
                )

        # Slim steel balustrade railing (flat top handrail, bottom rail, stanchion posts, crisp slender balusters!)
        x_end = HALF_L - GAL_W
        add_box(f"RailTop_{tag}", (x_end - gal_x_start + 0.06, 0.068, 0.038), ((gal_x_start + x_end) * 0.5, inner_y + sy * 0.05, BALCONY_Z + rail_h + 0.12), mats["rail_steel"], bevel=0.006)
        add_box(f"RailBot_{tag}", (x_end - gal_x_start + 0.04, 0.042, 0.028), ((gal_x_start + x_end) * 0.5, inner_y + sy * 0.05, BALCONY_Z + 0.26), mats["rail_steel"])

        # End return rail closing off the West end of each gallery walkway
        add_box(f"RailWestEndTop_{tag}", (0.068, GAL_W, 0.038), (gal_x_start, deck_y, BALCONY_Z + rail_h + 0.12), mats["rail_steel"])
        for wy_i in range(7):
            wy = inner_y + sy * (wy_i / 6.0) * (GAL_W - 0.1)
            add_box(f"RailWestEndPicket_{tag}_{wy_i}", (0.026, 0.026, rail_h - 0.08), (gal_x_start, wy, BALCONY_Z + 0.22 + (rail_h - 0.08) * 0.5), mats["rail_steel"])

        # Dense crisp vertical balusters every 0.22m + thicker main posts every 1.75m
        x_p = gal_x_start
        idx = 0
        while x_p <= x_end + 0.02:
            is_post = (idx % 8 == 0)
            w_p = 0.044 if is_post else 0.020
            add_box(
                f"Baluster_{tag}_{idx}",
                (w_p, w_p, rail_h - 0.08),
                (x_p, inner_y + sy * 0.05, BALCONY_Z + 0.22 + (rail_h - 0.08) * 0.5),
                mats["rail_steel"],
            )
            x_p += 0.22
            idx += 1

    # East End Gallery Walkway wrapping cleanly across Entrance Wall (Angles 1, 2, 3!)
    east_inner_x = HALF_L - GAL_W
    add_box(
        "GalleryDeck_East",
        (GAL_W, GYM_W, 0.26),
        (HALF_L - GAL_W * 0.5, 0.0, BALCONY_Z - 0.04),
        mats["balcony_slab"],
        uv_tile_world=(2.0, 3.5),
        lightmap_group="StaticEnv_Balcony",
    )
    add_box(
        "GalleryWalkTop_East",
        (GAL_W - 0.12, GYM_W - 0.12, 0.03),
        (HALF_L - GAL_W * 0.5, 0.0, BALCONY_Z + 0.10),
        mats["balcony_floor"],
        lightmap_group="StaticEnv_Balcony",
    )
    add_box(
        "GalleryCurb_East",
        (0.12, GYM_W - GAL_W * 2.0 + 0.12, 0.13),
        (east_inner_x + 0.06, 0.0, BALCONY_Z + 0.15),
        mats["balcony_slab"],
        bevel=0.01,
        lightmap_group="StaticEnv_Balcony",
    )
    for ey in [-5.6, -2.8, 0.0, 2.8, 5.6]:
        add_box(f"GalleryCorbel_East_{ey:+.1f}", (GAL_W - 0.15, 0.28, 0.28), (HALF_L - GAL_W * 0.5 + 0.06, ey, BALCONY_Z - 0.28), mats["pilaster"], lightmap_group="StaticEnv_Balcony")

    y_span = (HALF_W - GAL_W) * 2.0
    add_box("RailTop_East", (0.068, y_span + 0.12, 0.038), (east_inner_x + 0.05, 0.0, BALCONY_Z + rail_h + 0.12), mats["rail_steel"], bevel=0.006)
    add_box("RailBot_East", (0.042, y_span + 0.08, 0.028), (east_inner_x + 0.05, 0.0, BALCONY_Z + 0.26), mats["rail_steel"])
    y_p = -(HALF_W - GAL_W)
    idx = 0
    while y_p <= (HALF_W - GAL_W) + 0.02:
        is_post = (idx % 8 == 0)
        w_p = 0.044 if is_post else 0.020
        add_box(
            f"Baluster_East_{idx}",
            (w_p, w_p, rail_h - 0.08),
            (east_inner_x + 0.05, y_p, BALCONY_Z + 0.22 + (rail_h - 0.08) * 0.5),
            mats["rail_steel"],
        )
        y_p += 0.22
        idx += 1

    # Physically Wrinkled Cloth '全国制霸' Banner draped on North 2nd-floor gallery railing (visible in Angles 1, 2 & 3!)
    # Facing -Y (yaw = -pi/2 so local +X points toward -Y court, local +Y points to +X East!)
    add_wrinkled_banner(
        "Banner_Zenkoku_North",
        width=4.35,
        height=1.34,
        location=(2.85, HALF_W - GAL_W - 0.06, BALCONY_Z + 0.56),
        yaw=-math.pi * 0.5,
        mat=mats["banner"],
        rope_mat=mats["rope_cord"],
    )


# ==============================================================================
# 4. CEILING-SUSPENDED STRUCTURAL BASKETBALL HOOPS (2 MAIN + 2 SIDE)
# ==============================================================================
def build_ceiling_suspended_hoop(name, hoop_pos, facing_axis, roof_z, mats, compact=False):
    """
    Build iconic Slam Dunk ceiling-suspended hoop with structural overhead truss tower,
    tempered glass backboard, crisp white border + shooter's square, beveled crimson lower padding,
    bolted orange breakaway rim, and realistic 3-tier woven diamond cord net.
    """
    hx, hy, hz = hoop_pos
    board_w = 1.56 if compact else 1.84
    board_h = 0.96 if compact else 1.08
    fmap = {
        "+X": (Vector((1, 0, 0)), Vector((0, 1, 0)), 0.0),
        "-X": (Vector((-1, 0, 0)), Vector((0, -1, 0)), math.pi),
        "+Y": (Vector((0, 1, 0)), Vector((-1, 0, 0)), math.pi * 0.5),
        "-Y": (Vector((0, -1, 0)), Vector((1, 0, 0)), -math.pi * 0.5),
    }
    fwd, right, yaw = fmap[facing_axis]

    rim_center = Vector((hx, hy, hz))
    board_center = rim_center - fwd * 0.38 + Vector((0, 0, 0.36))
    rig_back = board_center - fwd * 0.42
    steel = mats["hoop_steel"]

    span_h = 0.46 if compact else 0.58

    # Main vertical twin box-tube drop masts ascending to roof truss
    for s in (-span_h, span_h):
        p_bot = Vector((rig_back.x, rig_back.y, board_center.z - 0.36)) + right * s
        p_top = Vector((rig_back.x, rig_back.y, roof_z)) + right * s
        add_square_beam(f"{name}_Mast_{s:+.2f}", p_bot, p_top, 0.072, 0.072, steel)

        # Angled rear triangular tension brace struts up to roof rafters
        p_brace_top = p_top - fwd * (1.25 if compact else 1.85)
        add_square_beam(f"{name}_RearBrace_{s:+.2f}", p_bot + Vector((0, 0, 0.55)), p_brace_top, 0.055, 0.055, steel)

        # Forward diagonal knee-brace to upper roof chord (seen in Angle 3!)
        if not compact:
            p_fwd_top = p_top + fwd * 1.10
            add_square_beam(f"{name}_FwdBrace_{s:+.2f}", p_bot + Vector((0, 0, 1.35)), p_fwd_top, 0.044, 0.044, steel)

        # Upper & lower cantilevered arms bolting mast to rear of backboard H-frame
        add_square_beam(f"{name}_ArmTop_{s:+.2f}", p_bot + Vector((0, 0, 0.72)), board_center + right * s + Vector((0, 0, 0.34)), 0.054, 0.054, steel)
        add_square_beam(f"{name}_ArmBot_{s:+.2f}", p_bot + Vector((0, 0, 0.04)), board_center + right * s + Vector((0, 0, -0.34)), 0.054, 0.054, steel)

        # Roof mounting bracket plate
        add_box(f"{name}_MountPlate_{s:+.2f}", (0.28, 0.24, 0.04), p_top, steel, rotation=(0, 0, yaw))

    # Rear steel H-frame behind backboard transferring rim shock loads to masts
    back_z_off = board_center - fwd * 0.05
    add_box(f"{name}_RearBarT", (0.045, span_h * 2.15, 0.055), back_z_off + Vector((0, 0, 0.34)), steel, rotation=(0, 0, yaw))
    add_box(f"{name}_RearBarB", (0.045, span_h * 2.15, 0.055), back_z_off + Vector((0, 0, -0.34)), steel, rotation=(0, 0, yaw))
    add_box(f"{name}_RearRimTie", (0.06, 0.24, 0.72), back_z_off, steel, rotation=(0, 0, yaw))

    # Horizontal ladder rungs + X-bracing inside the ceiling suspension tower
    rungs = []
    cz = board_center.z + 0.65
    while cz < roof_z - 0.35:
        rungs.append(cz)
        cz += 1.05
    for ri, rz in enumerate(rungs):
        p_l = Vector((rig_back.x, rig_back.y, rz)) - right * span_h
        p_r = Vector((rig_back.x, rig_back.y, rz)) + right * span_h
        add_square_beam(f"{name}_Rung_{ri}", p_l, p_r, 0.042, 0.042, steel)
        if ri < len(rungs) - 1:
            p_l2 = Vector((rig_back.x, rig_back.y, rungs[ri + 1])) - right * span_h
            p_r2 = Vector((rig_back.x, rig_back.y, rungs[ri + 1])) + right * span_h
            add_cyl_beam(f"{name}_DiagA_{ri}", p_l, p_r2, 0.016, steel, vertices=6)
            add_cyl_beam(f"{name}_DiagB_{ri}", p_r, p_l2, 0.016, steel, vertices=6)

    # Tempered glass backboard (shadow-free so it doesn't cast solid opaque block shadow)
    glass = add_box(f"{name}_Glass", (0.026, board_w, board_h), board_center, mats["glass_board"], rotation=(0, 0, yaw))
    glass.visible_shadow = False

    # Slim aluminum outer channel + crisp white painted border (top, left, right, bottom strip)
    ft = 0.048
    add_box(f"{name}_BorderT", (0.042, board_w + 0.02, ft), board_center + Vector((0, 0, board_h * 0.5)), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_BorderL", (0.042, ft, board_h), board_center - right * (board_w * 0.5), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_BorderR", (0.042, ft, board_h), board_center + right * (board_w * 0.5), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_BorderB", (0.040, board_w, 0.042), board_center + Vector((0, 0, -board_h * 0.5 + 0.04)), mats["white_trim"], rotation=(0, 0, yaw))

    # Iconic thick beveled CRIMSON-RED U-shaped protective lower padding — ONE seamless monolithic U-mesh (zero stepped corners!)
    pad_t = 0.105 if not compact else 0.085
    pad_d = 0.092
    side_h = 0.42
    outer_hw = board_w * 0.5 + 0.055
    inner_hw = outer_hw - pad_t
    bot_z = -board_h * 0.5 - 0.068
    inner_bot_z = bot_z + pad_t
    top_z = bot_z + side_h

    u_profile = [
        (-outer_hw, bot_z),
        (outer_hw, bot_z),
        (outer_hw, top_z),
        (inner_hw, top_z),
        (inner_hw, inner_bot_z),
        (-inner_hw, inner_bot_z),
        (-inner_hw, top_z),
        (-outer_hw, top_z),
    ]
    bm_u = bmesh.new()
    hd = pad_d * 0.5
    fv = [bm_u.verts.new((hd, py, pz)) for py, pz in u_profile]
    bv = [bm_u.verts.new((-hd, py, pz)) for py, pz in u_profile]
    nu = len(u_profile)
    for i in range(nu):
        j = (i + 1) % nu
        bm_u.faces.new((fv[i], fv[j], bv[j], bv[i]))
    # Triangulate/quad front & back U-caps cleanly into 3 flush non-overlapping quads: bottom bar + left arm + right arm
    # Bottom bar: 0,1,4,5 (Wait: let's add inner corner splits so every quad is convex and clean!)
    # Better: build front/back faces using ear-safe quad strips via bmesh.ops.contextual_create or 3 convex quads
    f_bl = bm_u.verts.new((hd, -inner_hw, bot_z))
    f_br = bm_u.verts.new((hd, inner_hw, bot_z))
    b_bl = bm_u.verts.new((-hd, -inner_hw, bot_z))
    b_br = bm_u.verts.new((-hd, inner_hw, bot_z))
    # Remove old edge 0->1 and rebuild with clean U-quads on a fresh bmesh
    bm_u.free()

    bm_u = bmesh.new()
    # 10-vertex U perimeter (with bottom split points at ±inner_hw for 3 clean flush quads on front & back)
    u_pts = [
        (-outer_hw, bot_z),       # 0
        (-inner_hw, bot_z),       # 1
        (inner_hw, bot_z),        # 2
        (outer_hw, bot_z),        # 3
        (outer_hw, top_z),        # 4
        (inner_hw, top_z),        # 5
        (inner_hw, inner_bot_z),  # 6
        (-inner_hw, inner_bot_z), # 7
        (-inner_hw, top_z),       # 8
        (-outer_hw, top_z),       # 9
    ]
    fv = [bm_u.verts.new((hd, py, pz)) for py, pz in u_pts]
    bv = [bm_u.verts.new((-hd, py, pz)) for py, pz in u_pts]
    nu = len(u_pts)
    for i in range(nu):
        j = (i + 1) % nu
        bm_u.faces.new((fv[i], fv[j], bv[j], bv[i]))
    for q in [(0, 1, 7, 9), (1, 2, 6, 7), (2, 3, 4, 6), (7, 8, 9, 0)[:0]]:
        pass
    # 3 exact flush quads covering left leg (0,1,8,9), center bottom (1,2,6,7), right leg (2,3,4,5) -> wait:
    # Left leg: (0, 1, 7, 9)? No, 7 is at inner_bot_z, 8 is at top_z! So left leg is TWO quads: (0,1,7,?) or simply:
    # Left leg (0, 1, 8, 9) would cross vertex 7 on edge 1->8! Instead make 3 clean boxes joined by weld/remove_doubles OR exact 5-quad U!
    bm_u.free()
    bm_u = bmesh.new()
    # Exact 5-quad flush monolithic U-pad: bottom-left corner, bottom center, bottom-right corner, left upright, right upright!
    # Grid Y coords: y0=-outer_hw, y1=-inner_hw, y2=inner_hw, y3=outer_hw
    # Grid Z coords: z0=bot_z, z1=inner_bot_z, z2=top_z
    ys = [-outer_hw, -inner_hw, inner_hw, outer_hw]
    zs = [bot_z, inner_bot_z, top_z]
    gf = [[bm_u.verts.new((hd, yv, zv)) for yv in ys] for zv in zs]
    gb = [[bm_u.verts.new((-hd, yv, zv)) for yv in ys] for zv in zs]
    # Active U-cells (iz, iy): (0,0), (0,1), (0,2), (1,0), (1,2)
    cells = [(0, 0), (0, 1), (0, 2), (1, 0), (1, 2)]
    cell_set = set(cells)
    for iz, iy in cells:
        # Front (+X) & Back (-X) faces
        bm_u.faces.new((gf[iz][iy], gf[iz][iy + 1], gf[iz + 1][iy + 1], gf[iz + 1][iy]))
        bm_u.faces.new((gb[iz][iy + 1], gb[iz][iy], gb[iz + 1][iy], gb[iz + 1][iy + 1]))
        # Outer boundary edges only (so zero internal faces!)
        if (iz - 1, iy) not in cell_set:  # Bottom edge
            bm_u.faces.new((gb[iz][iy], gb[iz][iy + 1], gf[iz][iy + 1], gf[iz][iy]))
        if (iz + 1, iy) not in cell_set:  # Top edge
            bm_u.faces.new((gf[iz + 1][iy], gf[iz + 1][iy + 1], gb[iz + 1][iy + 1], gb[iz + 1][iy]))
        if (iz, iy - 1) not in cell_set:  # Left edge
            bm_u.faces.new((gb[iz][iy], gf[iz][iy], gf[iz + 1][iy], gb[iz + 1][iy]))
        if (iz, iy + 1) not in cell_set:  # Right edge
            bm_u.faces.new((gf[iz][iy + 1], gb[iz][iy + 1], gb[iz + 1][iy + 1], gf[iz + 1][iy + 1]))
    bmesh.ops.delete(bm_u, geom=[v for v in bm_u.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm_u, faces=bm_u.faces)
    # Bevel only the crisp outer 90-degree edges (angle > 45 deg) for smooth molded vinyl padding!
    sharp_edges = [e for e in bm_u.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.6]
    bmesh.ops.bevel(bm_u, geom=sharp_edges, offset=0.016, segments=2, affect="EDGES", clamp_overlap=True)
    u_pad = create_mesh_object(f"{name}_RedPadU", bm_u, mats["red_pad"], location=board_center, rotation=(0, 0, yaw), smooth=False)
    apply_box_uv_world(u_pad.data, 1.0, 1.0)

    # Inner crisp white shooter's square (on front face of backboard)
    sq_c = board_center + fwd * 0.018 + Vector((0, 0, -0.10))
    sq_w, sq_h, sw = 0.59, 0.45, 0.036
    add_box(f"{name}_SqT", (0.012, sq_w, sw), sq_c + Vector((0, 0, sq_h * 0.5)), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_SqB", (0.012, sq_w, sw), sq_c + Vector((0, 0, -sq_h * 0.5)), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_SqL", (0.012, sw, sq_h), sq_c - right * (sq_w * 0.5), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_SqR", (0.012, sw, sq_h), sq_c + right * (sq_w * 0.5), mats["white_trim"], rotation=(0, 0, yaw))

    # Bolted orange steel rim mounting plate + breakaway spring box + torus rim
    add_box(f"{name}_RimPlate", (0.035, 0.17, 0.14), rim_center - fwd * 0.35, mats["rim_orange"], rotation=(0, 0, yaw), bevel=0.004)
    add_box(f"{name}_RimNeck", (0.14, 0.11, 0.085), rim_center - fwd * 0.27 + Vector((0, 0, -0.025)), mats["rim_orange"], rotation=(0, 0, yaw), bevel=0.008)
    bpy.ops.mesh.primitive_torus_add(
        major_segments=28,
        minor_segments=12,
        major_radius=0.228,
        minor_radius=0.015,
        location=rim_center,
    )
    rim = bpy.context.active_object
    rim.name = f"{name}_Rim"
    for p in rim.data.polygons:
        p.use_smooth = True
    rim.data.materials.append(mats["rim_orange"])

    # 3-tier woven diamond white basketball net (crisp diamond knot silhouette!)
    n_hooks = 12
    tiers = [
        (0.0, 0.218, 0.0),
        (-0.14, 0.175, 0.5),
        (-0.29, 0.140, 0.0),
        (-0.44, 0.128, 0.5),
    ]
    for ti in range(len(tiers) - 1):
        z0, r0, ph0 = tiers[ti]
        z1, r1, ph1 = tiers[ti + 1]
        for i in range(n_hooks):
            a0 = ((i + ph0) / n_hooks) * math.tau
            a1a = ((i + ph0 + 0.5) / n_hooks) * math.tau
            a1b = ((i + ph0 - 0.5) / n_hooks) * math.tau
            p0 = rim_center + Vector((math.cos(a0) * r0, math.sin(a0) * r0, z0))
            pa = rim_center + Vector((math.cos(a1a) * r1, math.sin(a1a) * r1, z1))
            pb = rim_center + Vector((math.cos(a1b) * r1, math.sin(a1b) * r1, z1))
            add_cyl_beam(f"{name}_Net_{ti}_{i}A", p0, pa, 0.0052, mats["net_white"], vertices=5, smooth=False)
            add_cyl_beam(f"{name}_Net_{ti}_{i}B", p0, pb, 0.0052, mats["net_white"], vertices=5, smooth=False)


# ==============================================================================
# 5. WEST AUDITORIUM STAGE, 2 SIDE STAIRS, GRAND PIANO, LECTERN, CLOCK & SCROLL
# ==============================================================================
def build_west_stage_and_accents(mats):
    stage_x0 = -HALF_L
    stage_x1 = -11.00
    stage_depth = stage_x1 - stage_x0  # 3.00m
    stage_xc = (stage_x0 + stage_x1) * 0.5
    stage_w = 9.80
    stage_h = 0.90

    # Raised warm honey-tan timber stage deck + smooth architectural paneled front apron (NO brickwork!)
    add_box(
        "StagePlatform",
        (stage_depth, stage_w, stage_h),
        (stage_xc, 0.0, stage_h * 0.5),
        mats["stage_wood"],
        uv_tile_world=(2.5, 2.5),
        lightmap_group="StaticEnv_Stage",
    )
    # Recessed wooden front apron panels & vertical pilasters along front face (matching Ref Panel 1!)
    add_box(
        "StageFrontApron",
        (0.03, stage_w - 0.12, stage_h - 0.18),
        (stage_x1 + 0.015, 0.0, stage_h * 0.5 - 0.02),
        mats["stage_apron_wood"],
        lightmap_group="StaticEnv_Stage",
    )
    for py_m in [-4.5, -2.25, 0.0, 2.25, 4.5]:
        add_box(
            f"StageApronStile_{py_m:+.2f}",
            (0.045, 0.11, stage_h - 0.14),
            (stage_x1 + 0.022, py_m, stage_h * 0.5 - 0.01),
            mats["baseboard_wood"],
            lightmap_group="StaticEnv_Stage",
        )
    add_box(
        "StageFrontNosing",
        (0.09, stage_w + 0.08, 0.075),
        (stage_x1 + 0.025, 0.0, stage_h - 0.03),
        mats["baseboard_wood"],
        lightmap_group="StaticEnv_Stage",
    )
    add_box(
        "StageFrontBaseboard",
        (0.055, stage_w + 0.04, 0.10),
        (stage_x1 + 0.025, 0.0, 0.05),
        mats["baseboard_wood"],
        lightmap_group="StaticEnv_Stage",
    )

    # TWO compact side wooden staircases (Y = -3.35 and Y = +3.35, 4 crisp oak steps each — exact match to Angle 1!)
    for sy_stair, stag in [(-3.35, "Left"), (3.35, "Right")]:
        stair_w = 1.28
        for step_i in range(4):
            sh = stage_h * (1.0 - step_i / 4.0)
            sx = stage_x1 + 0.16 + step_i * 0.28
            add_box(
                f"StageStair_{stag}_{step_i}",
                (0.30, stair_w, sh),
                (sx, sy_stair, sh * 0.5),
                mats["stage_wood"],
                lightmap_group="StaticEnv_Stage",
            )
            # Crisp subtle darker tread lip on top of each step
            add_box(
                f"StageStairTread_{stag}_{step_i}",
                (0.32, stair_w + 0.02, 0.032),
                (sx + 0.01, sy_stair, sh + 0.008),
                mats["stage_apron_wood"],
                lightmap_group="StaticEnv_Stage",
            )
        # Side wooden cheek stringers flanking each compact staircase
        for side_s in (-1, 1):
            add_box(
                f"StageStairCheek_{stag}_{side_s}",
                (1.16, 0.06, 0.22),
                (stage_x1 + 0.58, sy_stair + side_s * (stair_w * 0.5 + 0.03), 0.42),
                mats["baseboard_wood"],
                rotation=(0, 0.58, 0),
                lightmap_group="StaticEnv_Stage",
            )

    # Refined recessed proscenium arch surround (flush with stage opening, matching Angle 1!)
    add_box("StageArchTop", (0.28, stage_w + 0.24, 0.34), (stage_x1 - 0.16, 0.0, 5.00), mats["baseboard_wood"], lightmap_group="StaticEnv_Walls")
    add_box("StageArchL", (0.30, 0.26, 4.35), (stage_x1 - 0.16, -stage_w * 0.5 - 0.04, 2.98), mats["baseboard_wood"], lightmap_group="StaticEnv_Walls")
    add_box("StageArchR", (0.30, 0.26, 4.35), (stage_x1 - 0.16, stage_w * 0.5 + 0.04, 2.98), mats["baseboard_wood"], lightmap_group="StaticEnv_Walls")
    # Solid cream upper proscenium fascia above stage opening up to West wall
    add_box("StageFasciaTop", (stage_depth, stage_w + 0.36, 0.38), (stage_xc, 0.0, 5.18), mats["wall_cream"], uv_tile_world=(3.5, 3.0), uv_z_origin=BALCONY_Z, lightmap_group="StaticEnv_Walls")

    # 3D Sculpted Pleated Burgundy Velvet Proscenium Curtains (top valance, left/right side drapes, deep rear backdrop!)
    add_pleated_curtain("StageCurtain_Valance", width=9.45, height=0.82, pleat_depth=0.08, num_pleats=26, location=(stage_x1 - 0.22, 0.0, 4.45), yaw=0.0, mat=mats["curtain_burgundy"], seg_x=64, seg_z=6)
    add_pleated_curtain("StageCurtain_WingL", width=1.65, height=3.88, pleat_depth=0.11, num_pleats=8, location=(stage_x1 - 0.34, -3.95, 2.82), yaw=0.0, mat=mats["curtain_burgundy"], seg_x=36, seg_z=10)
    add_pleated_curtain("StageCurtain_WingR", width=1.65, height=3.88, pleat_depth=0.11, num_pleats=8, location=(stage_x1 - 0.34, 3.95, 2.82), yaw=0.0, mat=mats["curtain_burgundy"], seg_x=36, seg_z=10)
    add_pleated_curtain("StageCurtain_Backdrop", width=9.60, height=3.95, pleat_depth=0.10, num_pleats=34, location=(stage_x0 + 0.36, 0.0, 2.86), yaw=0.0, mat=mats["curtain_burgundy"], seg_x=72, seg_z=8)

    # Black Baby Grand Piano on LEFT side of stage (Angle 1 signature detail!)
    px, py, pz = -12.45, -2.95, stage_h
    # Grand piano curved body rim (extruded custom grand curve polygon!)
    bm_p = bmesh.new()
    grand_pts = [
        (0.70, -0.74),
        (0.70, 0.74),
        (-0.20, 0.74),
        (-0.72, 0.56),
        (-0.98, 0.20),
        (-0.95, -0.25),
        (-0.62, -0.50),
        (-0.18, -0.58),
        (0.25, -0.74),
    ]
    bv = [bm_p.verts.new((gx, gy, 0.68)) for gx, gy in grand_pts]
    tv = [bm_p.verts.new((gx, gy, 0.98)) for gx, gy in grand_pts]
    n_gp = len(grand_pts)
    for i in range(n_gp):
        j = (i + 1) % n_gp
        bm_p.faces.new((bv[i], bv[j], tv[j], tv[i]))
    bm_p.faces.new(list(reversed(bv)))
    bm_p.faces.new(tv)
    create_mesh_object("StagePiano_Body", bm_p, mats["piano_black"], location=(px, py, pz))
    # Slightly propped glossy lid + support stick
    add_box("StagePiano_Lid", (1.58, 1.36, 0.032), (px - 0.14, py + 0.04, pz + 1.04), mats["piano_black"], rotation=(0.14, 0.0, 0.0), bevel=0.008)
    add_cyl_beam("StagePiano_LidProp", (px + 0.10, py + 0.56, pz + 0.96), (px + 0.10, py + 0.56, pz + 1.15), 0.010, mats["brass_accent"], vertices=6)
    # Keybed + ivory keys + dark key cheeks
    add_box("StagePiano_Keybed", (0.34, 1.44, 0.12), (px + 0.76, py, pz + 0.74), mats["piano_black"], bevel=0.008)
    add_box("StagePiano_Keys", (0.20, 1.28, 0.03), (px + 0.80, py, pz + 0.81), mats["white_trim"])
    add_box("StagePiano_MusicDesk", (0.03, 0.72, 0.24), (px + 0.52, py, pz + 1.06), mats["piano_black"], rotation=(0, -0.28, 0))
    # 3 tapered legs + pedal lyre with 3 brass pedals
    for lx, ly in [(0.62, -0.58), (0.62, 0.58), (-0.72, 0.10)]:
        add_cyl_beam(f"StagePiano_Leg_{lx}_{ly}", (px + lx, py + ly, pz), (px + lx, py + ly, pz + 0.70), 0.045, mats["piano_black"], vertices=10)
    add_box("StagePiano_PedalLyre", (0.08, 0.24, 0.62), (px + 0.34, py, pz + 0.34), mats["piano_black"])
    for pd in (-0.07, 0.0, 0.07):
        add_box(f"StagePiano_Pedal_{pd:+.2f}", (0.14, 0.025, 0.018), (px + 0.42, py + pd, pz + 0.08), mats["brass_accent"])
    # Piano bench in front of keys
    add_box("StagePiano_BenchTop", (0.36, 0.76, 0.065), (px + 1.24, py, pz + 0.48), mats["piano_black"], bevel=0.012)
    for bx in (-0.14, 0.14):
        for by in (-0.33, 0.33):
            add_box(f"StagePiano_BenchLeg_{bx}_{by}", (0.04, 0.04, 0.46), (px + 1.24 + bx, py + by, pz + 0.23), mats["piano_black"])

    # Wooden Podium / Lectern on RIGHT side of stage (Angle 1!)
    lx, ly, lz = -11.75, 2.95, stage_h
    add_box("StageLectern_Base", (0.58, 0.66, 0.08), (lx, ly, lz + 0.04), mats["stage_wood"], bevel=0.008)
    add_box("StageLectern_Body", (0.46, 0.56, 1.04), (lx, ly, lz + 0.60), mats["stage_wood"], bevel=0.01)
    add_box("StageLectern_Top", (0.56, 0.66, 0.045), (lx + 0.04, ly, lz + 1.15), mats["table_wood"], rotation=(0, 0.22, 0), bevel=0.008)

    # Twin dark wall-mounted PA Speakers flanking the stage (Angle 1!)
    for sy_sp, stag in [(-5.65, "L"), (5.65, "R")]:
        add_box(f"StageSpeaker_{stag}", (0.28, 0.42, 0.64), (-HALF_L + 0.18, sy_sp, 4.35), mats["dark_trim"], bevel=0.012)
        add_box(f"StageSpeakerGrille_{stag}", (0.04, 0.34, 0.54), (-HALF_L + 0.32, sy_sp, 4.35), mats["vent_dark"])

    # Framed Japanese School Motto Scroll on left West wall (Angle 1!)
    sx_w = -HALF_L + 0.05
    add_box("StageScroll_Frame", (0.05, 1.02, 1.26), (sx_w, -6.95, 3.10), mats["baseboard_wood"], bevel=0.008)
    add_plane("StageScroll_Face", (0.88, 1.12), (sx_w + 0.032, -6.95, 3.10), mats["stage_scroll"], rotation=(math.pi * 0.5, 0.0, math.pi * 0.5))

    # Classic Round Japanese School Gym Wall Clock on upper-right West wall (100% unobstructed in Angles 1 & 4!)
    clk_y, clk_z = 6.95, 5.15
    # Metallic outer circular rim
    bm_c = bmesh.new()
    bmesh.ops.create_cone(bm_c, cap_ends=True, cap_tris=False, segments=32, radius1=0.40, radius2=0.40, depth=0.09)
    create_mesh_object("WallClock_Bezel", bm_c, mats["dark_trim"], location=(-HALF_L + 0.055, clk_y, clk_z), rotation=(0, math.pi * 0.5, 0), smooth=True)
    # Crisp textured clock face disc (local Y -> +U so 12 is top, 3 is right when viewed from +X!)
    bm_f = bmesh.new()
    verts_f = [bm_f.verts.new((0.0, math.cos(i / 32 * math.tau) * 0.36, math.sin(i / 32 * math.tau) * 0.36)) for i in range(32)]
    face_f = bm_f.faces.new(verts_f)
    uv_f = bm_f.loops.layers.uv.verify()
    for i, loop in enumerate(face_f.loops):
        ang = (i / 32) * math.tau
        loop[uv_f].uv = (0.5 + math.cos(ang) * 0.49, 0.5 + math.sin(ang) * 0.49)
    create_mesh_object("WallClock_Face", bm_f, mats["clock_face"], location=(-HALF_L + 0.108, clk_y, clk_z))


# ==============================================================================
# 6. AUTHENTIC SIDELINE PROPS (Chairs, Scorer's Table, Ball Carts, Scoreboard, Stall Bars)
# ==============================================================================
def build_folding_chair(name, loc, yaw, mats):
    """Authentic Japanese school gym folding steel chair with curved seat & backrest."""
    cx, cy, cz = loc
    rot_m = Euler((0, 0, yaw), "XYZ").to_matrix()
    c = Vector((cx, cy, cz))
    # Slightly padded slate-blue seat & gently tilted backrest
    add_box(f"{name}_Seat", (0.42, 0.42, 0.036), c + Vector((0, 0, 0.44)), mats["chair_seat"], rotation=(0, -0.04, yaw), bevel=0.010)
    add_box(f"{name}_Back", (0.034, 0.41, 0.22), c + rot_m @ Vector((-0.20, 0, 0.74)), mats["chair_seat"], rotation=(0, -0.18, yaw), bevel=0.009)
    # Tubular metal folding A-frame legs + horizontal cross-bar
    for dy in (-0.195, 0.195):
        p_fl = c + rot_m @ Vector((0.20, dy, 0.0))
        p_top = c + rot_m @ Vector((-0.21, dy, 0.84))
        p_bl = c + rot_m @ Vector((-0.22, dy, 0.0))
        p_mid = c + rot_m @ Vector((0.15, dy, 0.43))
        add_cyl_beam(f"{name}_LegF_{dy:+.2f}", p_fl, p_top, 0.011, mats["chair_frame"], vertices=6)
        add_cyl_beam(f"{name}_LegB_{dy:+.2f}", p_bl, p_mid, 0.011, mats["chair_frame"], vertices=6)
    add_cyl_beam(f"{name}_CrossF", c + rot_m @ Vector((0.15, -0.19, 0.14)), c + rot_m @ Vector((0.15, 0.19, 0.14)), 0.009, mats["chair_frame"], vertices=6)
    add_cyl_beam(f"{name}_CrossB", c + rot_m @ Vector((-0.17, -0.19, 0.14)), c + rot_m @ Vector((-0.17, 0.19, 0.14)), 0.009, mats["chair_frame"], vertices=6)


def build_scorers_table(name, loc, yaw, mats):
    """Long laminated oak Japanese gym scorer's folding table (Angles 1 & 2!)."""
    c = Vector(loc)
    rot_m = Euler((0, 0, yaw), "XYZ").to_matrix()
    tw, td, th = 1.86, 0.68, 0.74
    add_box(f"{name}_Top", (tw, td, 0.042), c + Vector((0, 0, th)), mats["table_wood"], rotation=(0, 0, yaw), bevel=0.008)
    add_box(f"{name}_Apron", (tw - 0.12, td - 0.12, 0.055), c + Vector((0, 0, th - 0.045)), mats["dark_trim"], rotation=(0, 0, yaw))
    for dx in (-tw * 0.44, tw * 0.44):
        for dy in (-td * 0.40, td * 0.40):
            p0 = c + rot_m @ Vector((dx, dy, 0.0))
            p1 = c + rot_m @ Vector((dx, dy, th - 0.02))
            add_cyl_beam(f"{name}_Leg_{dx:+.2f}_{dy:+.2f}", p0, p1, 0.016, mats["dark_trim"], vertices=8)
        # Foot bar linking leg pair
        add_cyl_beam(
            f"{name}_Foot_{dx:+.2f}",
            c + rot_m @ Vector((dx, -td * 0.42, 0.06)),
            c + rot_m @ Vector((dx, td * 0.42, 0.06)),
            0.013,
            mats["dark_trim"],
            vertices=6,
        )


def build_rolling_ball_cart(name, loc, yaw, mats):
    """Detailed wire-mesh rolling basketball cage cart with caster wheels & 12 leather basketballs."""
    c = Vector(loc)
    rot_m = Euler((0, 0, yaw), "XYZ").to_matrix()
    steel = mats["chair_frame"]
    w, d, h = 0.94, 0.70, 0.80
    z0 = 0.13

    # Corner posts + caster wheels
    for dx in (-w * 0.5, w * 0.5):
        for dy in (-d * 0.5, d * 0.5):
            add_cyl_beam(f"{name}_Post_{dx:+.2f}_{dy:+.2f}", c + rot_m @ Vector((dx, dy, z0)), c + rot_m @ Vector((dx, dy, z0 + h)), 0.015, steel, vertices=6)
            add_cyl_beam(f"{name}_Wheel_{dx:+.2f}_{dy:+.2f}", c + rot_m @ Vector((dx, dy - 0.025, 0.045)), c + rot_m @ Vector((dx, dy + 0.025, 0.045)), 0.042, mats["dark_trim"], vertices=10)

    # Horizontal perimeter wire rails (4 tiers)
    for frac in (0.0, 0.33, 0.66, 1.0):
        zh = z0 + h * frac
        r = 0.013 if frac in (0.0, 1.0) else 0.007
        corners = [
            c + rot_m @ Vector((-w * 0.5, -d * 0.5, zh)),
            c + rot_m @ Vector((w * 0.5, -d * 0.5, zh)),
            c + rot_m @ Vector((w * 0.5, d * 0.5, zh)),
            c + rot_m @ Vector((-w * 0.5, d * 0.5, zh)),
        ]
        for ci in range(4):
            add_cyl_beam(f"{name}_Rail_{frac:.2f}_{ci}", corners[ci], corners[(ci + 1) % 4], r, steel, vertices=6)

    # Vertical wire mesh bars on all 4 sides + bottom wire grid
    for i in range(1, 6):
        bx = -w * 0.5 + i * (w / 6.0)
        for sy in (-d * 0.5, d * 0.5):
            add_cyl_beam(f"{name}_WireX_{i}_{sy:+.2f}", c + rot_m @ Vector((bx, sy, z0)), c + rot_m @ Vector((bx, sy, z0 + h)), 0.0055, steel, vertices=5)
        add_cyl_beam(f"{name}_BotBar_{i}", c + rot_m @ Vector((bx, -d * 0.5, z0)), c + rot_m @ Vector((bx, d * 0.5, z0)), 0.006, steel, vertices=5)
    for j in range(1, 4):
        by = -d * 0.5 + j * (d / 4.0)
        for sx in (-w * 0.5, w * 0.5):
            add_cyl_beam(f"{name}_WireY_{j}_{sx:+.2f}", c + rot_m @ Vector((sx, by, z0)), c + rot_m @ Vector((sx, by, z0 + h)), 0.0055, steel, vertices=5)

    # 12 orange leather basketballs stacked naturally inside cage
    ball_offsets = [
        (-0.28, -0.17, 0.27), (0.00, -0.18, 0.27), (0.28, -0.16, 0.27),
        (-0.27, 0.16, 0.27), (0.01, 0.17, 0.27), (0.27, 0.16, 0.27),
        (-0.24, -0.02, 0.52), (0.04, 0.02, 0.52), (0.27, -0.01, 0.52),
        (-0.15, -0.14, 0.74), (0.14, -0.10, 0.75), (-0.02, 0.14, 0.74),
    ]
    for bi, (bx, by, bz) in enumerate(ball_offsets):
        bm_b = bmesh.new()
        bmesh.ops.create_uvsphere(bm_b, u_segments=16, v_segments=12, radius=0.123)
        pos = c + rot_m @ Vector((bx, by, bz))
        create_mesh_object(f"{name}_Ball_{bi}", bm_b, mats["basketball_prop"], location=pos, smooth=True)


def build_swedish_stall_bars(name, x, y, mats):
    """Wall-mounted Swedish wooden gymnastic stall bars (肋木 — exact Angle 3 detail!)."""
    bay_w = 0.82
    h = 2.55
    wood = mats["stallbar_wood"]
    # 3 vertical oak side standards creating 2 bays
    for si in (-1, 0, 1):
        add_box(f"{name}_Post_{si}", (0.045, 0.14, h), (x + si * bay_w, y - 0.08, h * 0.5), wood, bevel=0.006)
    # 13 cylindrical horizontal wooden rungs across both bays
    for ri in range(13):
        rz = 0.24 + ri * 0.182
        ry = y - 0.10 if ri < 12 else y - 0.15  # Top rung projects slightly outward like real Swedish gym bars!
        add_cyl_beam(f"{name}_Rung_{ri}", (x - bay_w, ry, rz), (x + bay_w, ry, rz), 0.018, wood, vertices=10)


def build_sideline_props(mats):
    # 1. Wall-Mounted Dark-Slate Digital Scoreboard on North lower wall directly below '全国制霸' (Angles 2 & 3!)
    # Rotation (pi/2, 0, 0) faces -Y into the gym with local +X pointing East (right!) so digits read left-to-right!
    sb_x, sb_y, sb_z = 3.05, HALF_W - 0.14, 3.12
    add_box("WallScoreboard_Case", (2.68, 0.22, 1.00), (sb_x, sb_y, sb_z), mats["dark_trim"], bevel=0.018)
    add_box("WallScoreboard_Hood", (2.72, 0.28, 0.05), (sb_x, sb_y - 0.03, sb_z + 0.51), mats["dark_trim"])
    add_plane("WallScoreboard_Face", (2.52, 0.88), (sb_x, sb_y - 0.116, sb_z), mats["scoreboard"], rotation=(math.pi * 0.5, 0.0, 0.0))

    # 2. Swedish Wooden Gymnastic Stall Bars (肋木) on North lower wall next to NorthEast door (Angle 3!)
    build_swedish_stall_bars("SwedishStallBars_North", 11.45, HALF_W, mats)

    # 3. South Sideline: Scorer's Table + Folding Chairs + Wooden Bench + Rolling Ball Cart (Angles 1 & 2 foreground!)
    build_scorers_table("ScorerTable_South", (1.45, -6.72, 0.0), 0.0, mats)
    # Two scorer's chairs behind table facing court (+Y, yaw = pi/2)
    build_folding_chair("Chair_Scorer_0", (1.05, -7.28, 0.0), math.pi * 0.5, mats)
    build_folding_chair("Chair_Scorer_1", (1.85, -7.28, 0.0), math.pi * 0.5, mats)

    # Neat row of folding chairs along South sideline (West of table + East of table!)
    for i, cx in enumerate([-5.8, -5.22, -4.64, -4.06, -3.48, -2.90, 2.85, 3.43, 4.01, 4.59, 5.17, 5.75]):
        build_folding_chair(f"Chair_South_{i}", (cx, -6.78, 0.0), math.pi * 0.5, mats)

    # Low wooden bench behind South sideline chairs (foreground bottom of Angle 2!)
    add_box("WoodBench_South_Top", (2.2, 0.34, 0.05), (3.8, -7.52, 0.42), mats["table_wood"], bevel=0.008)
    for bx in (2.9, 4.7):
        add_box(f"WoodBench_South_Leg_{bx}", (0.08, 0.30, 0.40), (bx, -7.52, 0.20), mats["table_wood"])

    # Rolling wire-mesh basketball cart on South sideline right near scorer's table (Angle 2 foreground!)
    build_rolling_ball_cart("BallCart_South", (-0.55, -6.68, 0.0), 0.08, mats)

    # 4. North Sideline: Neat row of folding chairs (Angle 1) + Rolling Ball Cart (Angle 3!)
    for i, cx in enumerate([-3.1, -2.52, -1.94, -1.36, -0.78, -0.20]):
        build_folding_chair(f"Chair_North_{i}", (cx, 7.38, 0.0), -math.pi * 0.5, mats)
    build_rolling_ball_cart("BallCart_North", (5.45, 7.35, 0.0), -0.05, mats)


# ==============================================================================
# 7. CYCLES LIGHTING (90s Anime Afternoon Sun + Cool-Sky Ambient Fill)
# ==============================================================================
def build_lighting():
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("ShohokuWorld")
    scene.world.use_nodes = True
    nt = scene.world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        # Soft cool-sky Japanese afternoon ambient pouring naturally through open 3D windows
        bg.inputs["Color"].default_value = (0.72, 0.83, 0.94, 1.0)
        bg.inputs["Strength"].default_value = 1.65

    # Primary Warm Afternoon Sun (#F5E8C8) streaming diagonally IN through North (+Y) 3D clerestory windows!
    # Light travel direction: from +Y (North) & slight -X (West) downward at ~26 deg elevation
    # onto the honey-oak court floor & East/South sage walls -> crisp diagonal window-mullion shadows!
    sun_dir = Vector((0.32, -0.86, -0.39)).normalized()
    sun_rot = sun_dir.to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.light_add(type="SUN", location=(0.0, 22.0, 14.0), rotation=sun_rot)
    sun = bpy.context.active_object
    sun.name = "AfternoonSun_Key"
    sun.data.energy = 10.2
    sun.data.color = (1.0, 0.92, 0.77)
    sun.data.angle = math.radians(1.50)  # Crisp yet softly feathered anime window-mullion shadows!

    # Exterior sky portal fill panels outside North windows (airy golden-afternoon sky bounce into shaded corners)
    for wx in [-5.25, 1.75, 8.75]:
        bpy.ops.object.light_add(
            type="AREA",
            location=(wx, HALF_W + 0.95, 5.85),
            rotation=(math.radians(78), 0.0, math.pi),
        )
        al = bpy.context.active_object
        al.name = f"WindowSkyFill_N_{wx:+.2f}"
        al.data.shape = "RECTANGLE"
        al.data.size = 6.2
        al.data.size_y = 2.1
        al.data.energy = 385.0
        al.data.color = (0.91, 0.95, 1.0)
        al.visible_camera = False
        al.visible_glossy = False

    # Gentle cool-sky bounce from South windows (balanced so North->South directional contrast stays vivid!)
    for wx in [-5.25, 1.75, 8.75]:
        bpy.ops.object.light_add(
            type="AREA",
            location=(wx, -(HALF_W + 0.95), 5.85),
            rotation=(math.radians(-78), 0.0, 0.0),
        )
        al = bpy.context.active_object
        al.name = f"WindowSkyFill_S_{wx:+.2f}"
        al.data.shape = "RECTANGLE"
        al.data.size = 6.2
        al.data.size_y = 2.0
        al.data.energy = 195.0
        al.data.color = (0.87, 0.93, 1.0)
        al.visible_camera = False
        al.visible_glossy = False

    # Warm practical downward + subtle upward ceiling bounce under gym pendant lamps (keeps timber roof & stage warmly luminous!)
    for lx in [-7.5, 0.0, 7.5]:
        bpy.ops.object.light_add(type="AREA", location=(lx, 0.0, 7.05), rotation=(0.0, 0.0, 0.0))
        pl = bpy.context.active_object
        pl.name = f"GymCeilingFillDown_{lx:+.1f}"
        pl.data.shape = "RECTANGLE"
        pl.data.size = 6.0
        pl.data.size_y = 7.5
        pl.data.energy = 205.0
        pl.data.color = (1.0, 0.94, 0.84)
        pl.visible_camera = False
        pl.visible_glossy = False

        bpy.ops.object.light_add(type="AREA", location=(lx, 0.0, 5.20), rotation=(math.pi, 0.0, 0.0))
        pu = bpy.context.active_object
        pu.name = f"GymFloorBounceUp_{lx:+.1f}"
        pu.data.shape = "RECTANGLE"
        pu.data.size = 7.0
        pu.data.size_y = 8.5
        pu.data.energy = 185.0
        pu.data.color = (1.0, 0.89, 0.72)  # Warm honey-oak bounce illuminating the pitched wooden roof!
        pu.visible_camera = False
        pu.visible_glossy = False

    # Subtle golden-afternoon floor bounce aimed softly toward West stage & North under-balcony sage wainscoting (fixes dim shadows in Cam04!)
    for loc, tgt, energy in [
        ((-5.5, -1.5, 2.8), (-12.5, 0.0, 2.2), 130.0),
        ((-2.0, 2.5, 2.4), (-2.0, 8.2, 2.0), 115.0),
        ((5.5, 2.5, 2.4), (5.5, 8.2, 2.0), 105.0),
    ]:
        rot_b = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        bpy.ops.object.light_add(type="AREA", location=loc, rotation=rot_b)
        bl = bpy.context.active_object
        bl.name = f"GoldenBounce_{loc[0]:+.1f}_{loc[1]:+.1f}"
        bl.data.shape = "RECTANGLE"
        bl.data.size = 5.5
        bl.data.size_y = 3.2
        bl.data.energy = energy
        bl.data.color = (1.0, 0.92, 0.78)
        bl.visible_camera = False
        bl.visible_glossy = False

    # Soft warm practical glow right below each pendant dome lamp (#FFE5A5)
    for lx in [-8.75, -4.35, 0.0, 4.35, 8.75]:
        for ly in [-4.2, 4.2]:
            bpy.ops.object.light_add(type="POINT", location=(lx, ly, 7.45))
            pt = bpy.context.active_object
            pt.name = f"LampGlow_{lx:+.2f}_{ly:+.1f}"
            pt.data.energy = 42.0
            pt.data.color = (1.0, 0.89, 0.64)
            pt.data.shadow_soft_size = 0.35


# ==============================================================================
# 8. JOIN STATIC ENVIRONMENT & GENERATE CLEAN NON-OVERLAPPING UV2 LIGHTMAP ATLAS
# ==============================================================================
def prepare_static_lightmap_uv2():
    """
    Join static lightmapped surfaces into 5 clean semantic meshes:
      - StaticEnv_CourtFloor
      - StaticEnv_Walls
      - StaticEnv_Balcony
      - StaticEnv_RoofDeck
      - StaticEnv_Stage
    Create a second UV layer ('UVMap_Light') on each and pack ALL 5 simultaneously
    into ONE unified non-overlapping [0,1]x[0,1] atlas with generous island margin!
    """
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
        # Apply transforms so UV island surface-area weighting is 100% accurate in meters!
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

        # Ensure primary UVMap exists, then add UVMap_Light as UV channel #2 (TEXCOORD_1)
        if len(target.data.uv_layers) == 0:
            target.data.uv_layers.new(name="UVMap")
        else:
            target.data.uv_layers[0].name = "UVMap"
        uv2 = target.data.uv_layers.new(name="UVMap_Light")
        target.data.uv_layers.active = uv2
        joined_objs.append(target)

    # Multi-object Edit Mode Smart UV Project + Interior Texel Priority Scaling + Tight Pack!
    # Shrink unseen exterior wall/roof backfaces to 0.06x and boost interior court floor to 1.45x
    # so >95% of our 2048x2048 lightmap resolution goes strictly to visible interior surfaces!
    bpy.ops.object.select_all(action="DESELECT")
    for o in joined_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = joined_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        margin_method="FRACTION",
        island_margin=0.0025,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    # Apply per-face/island texel-density weights directly on UVMap_Light before packing!
    for o in joined_objs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        uv_layer = bm.loops.layers.uv["UVMap_Light"]
        mw = o.matrix_world
        rot_w = mw.to_3x3()
        if o.name == "StaticEnv_CourtFloor":
            # Scale entire contiguous court-floor UV island uniformly around its centroid!
            all_uvs = [l[uv_layer].uv for f in bm.faces for l in f.loops]
            cu = sum(u.x for u in all_uvs) / max(1, len(all_uvs))
            cv = sum(u.y for u in all_uvs) / max(1, len(all_uvs))
            for u in all_uvs:
                u.x = cu + (u.x - cu) * 1.85
                u.y = cv + (u.y - cv) * 1.85
        else:
            for f in bm.faces:
                fc = mw @ f.calc_center_median()
                fn = (rot_w @ f.normal).normalized()
                weight = 1.0
                if o.name == "StaticEnv_RoofDeck":
                    # Shrink top exterior roof faces (pointing UP/outward) so only interior timber ceiling uses resolution!
                    if fn.z > 0.35 or fc.z > PEAK_Z + 0.15:
                        weight = 0.04
                    else:
                        weight = 0.90
                elif o.name == "StaticEnv_Walls":
                    # Shrink exterior outer wall faces pointing AWAY from gym center
                    is_ext = (
                        (fc.y > HALF_W + 0.18 and fn.y > 0.5)
                        or (fc.y < -(HALF_W + 0.18) and fn.y < -0.5)
                        or (fc.x > HALF_L + 0.18 and fn.x > 0.5)
                        or (fc.x < -(HALF_L + 0.18) and fn.x < -0.5)
                        or (fc.z < 0.02 and fn.z < -0.5)
                    )
                    weight = 0.04 if is_ext else 1.0
                elif o.name in ("StaticEnv_Balcony", "StaticEnv_Stage"):
                    weight = 0.85
                if weight != 1.0:
                    uvs = [l[uv_layer].uv.copy() for l in f.loops]
                    avg_u = sum(u.x for u in uvs) / len(uvs)
                    avg_v = sum(u.y for u in uvs) / len(uvs)
                    for l, u in zip(f.loops, uvs):
                        l[uv_layer].uv = (avg_u + (u.x - avg_u) * weight, avg_v + (u.y - avg_v) * weight)
        bm.to_mesh(o.data)
        bm.free()

    # Final multi-object pack_islands keeping relative weights (scale=True fits tightly to [0,1]x[0,1])!
    bpy.ops.object.select_all(action="DESELECT")
    for o in joined_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = joined_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    try:
        bpy.ops.uv.pack_islands(margin=0.003, rotate=True, scale=True)
    except Exception as exc:
        print(f"[UV2] pack_islands note: {exc}")
    bpy.ops.object.mode_set(mode="OBJECT")

    # Reset active render UV to UVMap (UV0) so PBR textures always render from UV0!
    for o in joined_objs:
        o.data.uv_layers[0].active_render = True
        o.data.uv_layers.active = o.data.uv_layers[0]

    print(f"[UV2] Packed unified non-overlapping UVMap_Light across {[o.name for o in joined_objs]}")
    return joined_objs


def bake_cycles_lightmap(static_objs, res=2048):
    """
    Bake a 2048x2048 Cycles GI Diffuse Lighting Map (Direct + Indirect irradiance ONLY, NO albedo)
    with OpenImageDenoise compositing pass so Three.js MeshStandardMaterial.lightMap receives
    genuine sunlit window-mullion patches, soft indirect bounce, and rich corner AO!
    """
    scene = bpy.context.scene
    bake_samples = 48 if FAST_MODE else 128
    prev_samples = scene.cycles.samples
    scene.cycles.samples = bake_samples

    lm_img = bpy.data.images.new(name="ShohokuLightmap", width=res, height=res, alpha=False, float_buffer=True)
    lm_img.colorspace_settings.name = "Non-Color"

    # Temporarily attach an unselected Image Texture node targeting ShohokuLightmap + UVMap_Light to every material used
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

    # Bake each static object sequentially into the shared atlas (clear ONLY on first object!)
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False  # Pure incoming irradiance (no albedo double-multiply in Three.js!)
    scene.render.bake.margin = 5
    scene.render.bake.margin_type = "EXTEND"

    print(f"[BAKE] Baking {res}x{res} Cycles GI Diffuse Lightmap ({bake_samples} samples across {len(static_objs)} meshes)...")
    for idx, o in enumerate(static_objs):
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        o.data.uv_layers.active = o.data.uv_layers["UVMap_Light"]
        o.data.uv_layers["UVMap"].active_render = True
        scene.render.bake.use_clear = (idx == 0)
        bpy.ops.object.bake(type="DIFFUSE")

    # Post-process: edge-preserving denoise + soft-shoulder compression + sRGB encoding + neutral gutter fill!
    try:
        import numpy as np

        px = np.array(lm_img.pixels[:], dtype=np.float32).reshape((res, res, 4))
        rgb = np.clip(px[:, :, :3], 0.0, None)
        valid_mask = np.max(rgb, axis=-1) > 1e-5

        # Gentle edge-preserving denoise (smooths Cycles noise while keeping crisp window-mullion sun shadows!)
        pad = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
        nbr_avg = (
            pad[:-2, :-2] + pad[:-2, 1:-1] + pad[:-2, 2:]
            + pad[1:-1, :-2] + pad[1:-1, 1:-1] * 4.0 + pad[1:-1, 2:]
            + pad[2:, :-2] + pad[2:, 1:-1] + pad[2:, 2:]
        ) / 12.0
        diff = np.mean(np.abs(rgb - nbr_avg), axis=-1, keepdims=True)
        w = np.clip(1.0 - diff * 3.0, 0.0, 1.0)
        rgb = rgb * (1.0 - 0.60 * w) + nbr_avg * (0.60 * w)

        # Normalize / soft-shoulder compress HDR sun irradiance into graceful [0..1] linear range for Three.js lightMap
        # Target: shaded indirect ambient ~0.32..0.52 linear, sunlit window patches ~0.82..0.95 linear
        rgb = rgb * 0.62
        rgb = rgb / (1.0 + rgb * 0.42)
        rgb = np.clip(rgb, 0.0, 1.0)

        # Fill any unmapped pure-black background gutter with soft neutral ambient so WebGL mipmaps never bleed black seams!
        rgb[~valid_mask] = np.array([0.42, 0.41, 0.39], dtype=np.float32)

        mapped = rgb[valid_mask]
        coverage = float(np.mean(valid_mask)) * 100.0
        print(
            f"[BAKE STATS] coverage={coverage:.1f}% linear(mapped) "
            f"p05={np.percentile(mapped, 5):.3f} median={np.median(mapped):.3f} "
            f"p90={np.percentile(mapped, 90):.3f} p98={np.percentile(mapped, 98):.3f}"
        )

        # Convert linear irradiance -> sRGB PNG (Three.js loads lightMap with SRGBColorSpace -> decodes back to linear!)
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

    # Remove temporary bake image nodes so glTF does NOT embed the lightmap as an unused baseColor texture
    for nt, uv_n, img_n in temp_nodes:
        nt.nodes.remove(img_n)
        nt.nodes.remove(uv_n)
    bpy.data.images.remove(lm_img)

    # Restore UV0 as active on static objects & restore samples
    for o in static_objs:
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    scene.cycles.samples = prev_samples


# ==============================================================================
# 9. FOUR VERIFICATION CAMERAS + 3 ARCHITECTURAL DETAIL CAMERAS
# ==============================================================================
CAMERA_SPECS = [
    # 1. Angle 01: 2nd-floor South-East balcony overlook with balcony railing in foreground + full '全国制霸', Stage & Wall Clock!
    {
        "name": "Camera_01_Balcony",
        "file": "cam01_balcony.png",
        "pos": (12.15, -6.15, 5.92),
        "target": (-9.2, 1.35, 2.28),
        "lens": 19.0,
        "res": (1280, 720),
    },
    # 2. Angle 02: Court-side behind rolling ball cart, scorer's table & folding chairs looking toward East hoop, '全国制霸' & scoreboard!
    {
        "name": "Camera_02_Courtside",
        "file": "cam02_courtside.png",
        "pos": (-3.55, -7.25, 1.76),
        "target": (8.8, 1.65, 2.72),
        "lens": 23.0,
        "res": (1280, 720),
    },
    # 3. Angle 03: Low baseline upward shot under West ceiling-hung crimson-padded glass backboard looking across trusses & North sunlit windows!
    {
        "name": "Camera_03_Baseline",
        "file": "cam03_baseline.png",
        "pos": (-10.55, -2.05, 1.48),
        "target": (3.0, 0.55, 5.95),
        "lens": 17.5,
        "res": (1280, 720),
    },
    # 4. Angle 04: Rhythm-game interior diagonal perspective (matching ScoreWorldEngine t=0 orbit camera!)
    {
        "name": "Camera_04_GameView",
        "file": "cam04_game_view.png",
        "pos": (7.05, -2.40, 4.97),
        "target": (-3.80, 1.60, 2.17),
        "lens": 28.0,
        "res": (1280, 720),
    },
]

DETAIL_SPECS = [
    {
        "name": "Detail_Truss",
        "file": "detail_truss.png",
        "pos": (-2.0, -3.5, 5.4),
        "target": (3.5, 3.0, 8.6),
        "lens": 34.0,
        "res": (1024, 680),
    },
    {
        "name": "Detail_Hoop",
        "file": "detail_hoop.png",
        "pos": (-5.8, -1.6, 2.35),
        "target": (-8.55, 0.0, 3.35),
        "lens": 42.0,
        "res": (1024, 680),
    },
    {
        "name": "Detail_Stage",
        "file": "detail_stage.png",
        "pos": (-3.8, -3.2, 2.45),
        "target": (-12.2, 0.4, 2.35),
        "lens": 28.0,
        "res": (1024, 680),
    },
]


def create_named_cameras():
    cams = {}
    for spec in CAMERA_SPECS + DETAIL_SPECS:
        cam_data = bpy.data.cameras.new(spec["name"])
        cam_data.lens = spec["lens"]
        cam_data.clip_start = 0.05
        cam_data.clip_end = 120.0
        cam_obj = bpy.data.objects.new(spec["name"], cam_data)
        bpy.context.scene.collection.objects.link(cam_obj)
        pos = Vector(spec["pos"])
        target = Vector(spec["target"])
        cam_obj.location = pos
        cam_obj.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()
        cams[spec["name"]] = (cam_obj, spec)
    bpy.context.scene.camera = cams["Camera_01_Balcony"][0]
    return cams


def render_all_cameras(cams):
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "PNG"
    for spec in CAMERA_SPECS + DETAIL_SPECS:
        cam_obj, _ = cams[spec["name"]]
        scene.camera = cam_obj
        rx, ry = spec["res"]
        if FAST_MODE:
            rx, ry = int(rx * 0.7), int(ry * 0.7)
        scene.render.resolution_x = rx
        scene.render.resolution_y = ry
        out_path = os.path.join(RENDERS_DIR, spec["file"])
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[CYCLES RENDER] {out_path}")


# ==============================================================================
# 10. GLB EXPORT + TEXCOORD_1 BINARY VERIFICATION + COPY TO ALL 3 DIRS
# ==============================================================================
def verify_glb_texcoord1(glb_path):
    """Parse GLB JSON chunk directly to verify TEXCOORD_1 is present on static lightmapped meshes."""
    with open(glb_path, "rb") as f:
        magic, version, length = struct.unpack("<4sII", f.read(12))
        chunk_len, chunk_type = struct.unpack("<I4s", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))
    uv2_meshes = []
    for m in gltf.get("meshes", []):
        has_uv1 = any("TEXCOORD_1" in p.get("attributes", {}) for p in m.get("primitives", []))
        if has_uv1:
            uv2_meshes.append(m.get("name", "<unnamed>"))
    tex_mats = [
        m.get("name")
        for m in gltf.get("materials", [])
        if "baseColorTexture" in m.get("pbrMetallicRoughness", {})
    ]
    mr_mats = [
        m.get("name")
        for m in gltf.get("materials", [])
        if "metallicRoughnessTexture" in m.get("pbrMetallicRoughness", {})
    ]
    norm_mats = [
        m.get("name")
        for m in gltf.get("materials", [])
        if "normalTexture" in m
    ]
    print(f"[GLB VERIFY] {os.path.basename(glb_path)}: {len(gltf.get('meshes', []))} meshes total, TEXCOORD_1 present on: {uv2_meshes}")
    print(f"[GLB VERIFY] Materials with baseColorTexture ({len(tex_mats)}): {tex_mats}")
    print(f"[GLB VERIFY] Materials with metallicRoughnessTexture ({len(mr_mats)}): {mr_mats}")
    print(f"[GLB VERIFY] Materials with normalTexture ({len(norm_mats)}): {norm_mats}")
    return uv2_meshes


def export_glb_and_distribute():
    # Hide cameras & lights for clean geometry export; keep exterior sky planes visible inside GLB!
    primary_glb = os.path.join(OUT_DIRS[0], "shohoku_gym.glb")
    bpy.ops.export_scene.gltf(
        filepath=primary_glb,
        export_format="GLB",
        export_image_format="JPEG",
        export_jpeg_quality=90,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
        export_yup=True,
        export_apply=True,
    )
    print(f"[EXPORTED] {primary_glb} ({os.path.getsize(primary_glb) / 1024:.1f} KB)")
    uv2_meshes = verify_glb_texcoord1(primary_glb)

    # Copy GLB and baked lightmap to all 3 target directories
    for d in OUT_DIRS[1:]:
        dst_glb = os.path.join(d, "shohoku_gym.glb")
        shutil.copy2(primary_glb, dst_glb)
        print(f"[COPIED] {dst_glb}")

    if os.path.isfile(LIGHTMAP_OUT):
        for d in OUT_DIRS:
            dst_lm = os.path.join(d, "shohoku_lightmap.png")
            shutil.copy2(LIGHTMAP_OUT, dst_lm)
            print(f"[COPIED] {dst_lm}")

    return uv2_meshes


def batch_non_lightmapped_meshes():
    """
    Join repetitive architectural sub-parts into ~25 clean semantic meshes so WebGL/Three.js
    runs at 60fps with minimal draw calls while keeping semantic names for selective NPR ink edges.
    """
    static_names = set(LIGHTMAP_GROUPS.keys())
    buckets = {
        "Arch_RoofTrusses_Steel": lambda n: n.startswith(("Truss", "Gusset", "KingPost", "WebV", "WebD", "RoofRidgeBeam", "LowerCenterTie", "LowerMidTie", "Purlin", "XBrace")),
        "Arch_LampFixtures": lambda n: n.startswith(("LampRod", "LampCollar", "LampShade")),
        "Arch_LampBulbs": lambda n: n.startswith("LampBulb"),
        "Arch_GalleryRailings": lambda n: n.startswith(("RailTop", "RailBot", "RailWestEnd", "Baluster")),
        "Arch_WindowMullions": lambda n: n.startswith(("WinFrame", "WinMull", "CurtainRod")),
        "Arch_WindowGlass": lambda n: n.startswith("WinGlass"),
        "Arch_WindowCurtains": lambda n: n.startswith("WinCurtain"),
        "Arch_ExteriorSky": lambda n: n.startswith("ExteriorSky"),
        "Arch_Vents_And_Doors": lambda n: n.startswith(("LowVent", "EastUpperVent", "EastGableVent", "ExitDoor", "ExitSign", "SideDoor")),
        "Stage_Curtains_Burgundy": lambda n: n.startswith("StageCurtain"),
        "Stage_Piano_Lectern_Props": lambda n: n.startswith(("StagePiano", "StageLectern", "StageSpeaker", "StageScroll_Frame")),
        "Hoop_Structure_Steel": lambda n: n.startswith("Hoop_") and not any(k in n for k in ("Glass", "Net", "RedPad", "Rim", "Border", "Sq")),
        "Hoop_Backboard_Glass": lambda n: n.startswith("Hoop_") and "Glass" in n,
        "Hoop_Backboard_TrimAndPads": lambda n: n.startswith("Hoop_") and any(k in n for k in ("RedPad", "Rim", "Border", "Sq")),
        "Hoop_Woven_Nets": lambda n: n.startswith("Hoop_") and "Net" in n,
        "Props_Chairs_Tables": lambda n: n.startswith(("Chair_", "ScorerTable_", "WoodBench_")),
        "Props_BallCart_Cages": lambda n: n.startswith("BallCart_") and "Ball_" not in n,
        "Props_Basketballs": lambda n: n.startswith("BallCart_") and "Ball_" in n,
        "Props_StallBars_Scoreboard": lambda n: n.startswith(("SwedishStallBars", "WallScoreboard_Case", "WallScoreboard_Hood")),
        "Banner_Zenkoku_Ropes": lambda n: n.startswith("Banner_Zenkoku_North_Tie"),
    }

    assigned = set(static_names)
    for bucket_name, pred in buckets.items():
        group = [
            o
            for o in list(bpy.data.objects)
            if o.type == "MESH" and o.name not in assigned and pred(o.name)
        ]
        if not group:
            continue
        assigned.add(bucket_name)
        # Preserve Cycles shadow visibility flags (e.g. WinGlass / ExteriorSky / Hoop Glass)
        vis_shadow = group[0].visible_shadow
        vis_diffuse = group[0].visible_diffuse
        # Normalize UV layer names on non-lightmapped parts so joining NEVER creates a stray TEXCOORD_1!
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

    remaining = [o.name for o in bpy.data.objects if o.type == "MESH"]
    print(f"[BATCH] Reduced scene to {len(remaining)} clean semantic meshes: {sorted(remaining)}")


def build_all():
    ensure_dirs()
    clear_scene()
    configure_cycles_gpu(samples=40 if FAST_MODE else 96)

    mats = build_materials()

    # Build complete unified Shohoku Gymnasium geometry
    build_walls_and_windows(mats)
    build_second_floor_gallery(mats)
    build_pitched_roof_system(mats)
    build_west_stage_and_accents(mats)

    # 4 Ceiling-suspended basketball hoops (2 Main End + 2 Side Practice)
    build_ceiling_suspended_hoop("Hoop_EastMain", (11.15, 0.0, 3.05), "-X", EAVE_Z + 0.75, mats, compact=False)
    build_ceiling_suspended_hoop("Hoop_WestMain", (-8.10, 0.0, 3.05), "+X", EAVE_Z + 0.75, mats, compact=False)
    build_ceiling_suspended_hoop("Hoop_SideNorth", (0.25, 6.45, 3.05), "-Y", EAVE_Z + 0.45, mats, compact=True)
    build_ceiling_suspended_hoop("Hoop_SideSouth", (0.25, -6.45, 3.05), "+Y", EAVE_Z + 0.45, mats, compact=True)

    build_sideline_props(mats)
    build_lighting()

    static_objs = prepare_static_lightmap_uv2()
    batch_non_lightmapped_meshes()
    cams = create_named_cameras()

    # Save Blender master scene file
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"[SAVED] {BLEND_OUT}")

    if not SKIP_BAKE:
        bake_cycles_lightmap(static_objs, res=1024 if FAST_MODE else 2048)

    if not SKIP_RENDERS:
        render_all_cameras(cams)

    export_glb_and_distribute()


if __name__ == "__main__":
    build_all()
    print("[DONE] Shohoku Gym v3 build complete!")
