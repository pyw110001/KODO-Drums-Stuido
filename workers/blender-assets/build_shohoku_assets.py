"""
KODŌ Studio — Blender 5.1 Faithful Anime Shohoku High School Gymnasium Builder
Matches all 3 architectural reference angles (NO characters):
  - Angle 01: Second-floor balcony high overlook (Stage + burgundy curtains + piano + '全国制霸' banner + sunlit windows)
  - Angle 02: Court-side bench view (Ceiling-suspended hoop + '全国制霸' + green exit doors + folding chairs + rolling ball cart)
  - Angle 03: Baseline upward view (Red-padded ceiling-hung glass backboard + pitched steel roof trusses + scoreboard + sunlit clerestory)

Exports optimized WebGL GLB assets:
  1. shohoku_gym.glb
  2. basketball_note.glb
Plus 3 multi-angle EEVEE QA renders: qa_angle1.png, qa_angle2.png, qa_angle3.png.
"""

import math
import os
import bpy
from mathutils import Vector

try:
    import numpy as np
except ImportError:
    np = None

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(BASE_DIR, "textures")
OUT_DIRS = [
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "apps", "web", "public", "models")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "packages", "remotion-engine", "public", "models")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "..", "data", "assets", "models")),
]
BLEND_OUT = os.path.join(BASE_DIR, "shohoku_gym.blend")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name,
    base_color=(0.8, 0.8, 0.8, 1.0),
    roughness=0.65,
    metallic=0.0,
    emission_color=None,
    emission_strength=0.0,
    alpha=1.0,
    image_file=None,
    uv_scale=(1.0, 1.0),
    emit_from_image=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if image_file:
        img_path = os.path.join(TEX_DIR, image_file)
        img = bpy.data.images.load(img_path, check_existing=True)
        img.pack()
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img

        if uv_scale != (1.0, 1.0):
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
            nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
            nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])

        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if emit_from_image > 0.0:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit_from_image
    else:
        bsdf.inputs["Base Color"].default_value = base_color
        if emission_color is not None and emission_strength > 0.0:
            bsdf.inputs["Emission Color"].default_value = emission_color
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

    return mat


def add_box(name, size, location, mat, rotation=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0.0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    return obj


def add_plane(name, size_xy, location, mat, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size_xy[0], size_xy[1], 1.0)
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    return obj


def add_beam(name, p0, p1, radius, mat, vertices=8):
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    if diff.length < 1e-4:
        return None
    mid = (v0 + v1) * 0.5
    rot = diff.to_track_quat("Z", "Y").to_euler()
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=diff.length, location=mid, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def build_pitched_truss(tx, half_w, eave_z, peak_z, mats):
    """Build an authentic Japanese school gym A-frame steel roof truss with diagonal webbing."""
    steel = mats["truss_steel"]
    # Lower horizontal chord (Z = eave_z)
    add_box(f"TrussBot_{tx}", (0.16, half_w * 2.0 - 0.2, 0.16), (tx, 0, eave_z), steel)
    # Left & right pitched top rafters
    p_l = Vector((tx, -half_w, eave_z + 0.12))
    p_r = Vector((tx, half_w, eave_z + 0.12))
    p_peak = Vector((tx, 0.0, peak_z))
    add_beam(f"RafterL_{tx}", p_l, p_peak, 0.095, steel, vertices=4)
    add_beam(f"RafterR_{tx}", p_r, p_peak, 0.095, steel, vertices=4)

    # Vertical struts & diagonal lattice bracing along both halves
    steps = 4
    for side in (-1, 1):
        for s in range(1, steps + 1):
            frac = s / steps
            y_cur = side * half_w * (1.0 - frac)
            z_top = eave_z + 0.12 + (peak_z - eave_z - 0.12) * frac
            # Vertical web
            add_beam(f"WebV_{tx}_{side}_{s}", (tx, y_cur, eave_z), (tx, y_cur, z_top), 0.045, steel, vertices=4)
            # Diagonal web to previous bottom point
            y_prev = side * half_w * (1.0 - (s - 1) / steps)
            add_beam(f"WebD_{tx}_{side}_{s}", (tx, y_prev, eave_z), (tx, y_cur, z_top), 0.038, steel, vertices=4)


def build_ceiling_suspended_hoop(name, hoop_pos, facing_axis, roof_z, mats, compact=False):
    """
    Build iconic ceiling-suspended Slam Dunk hoop (NO floor stanchions!):
      - Intricate tubular steel rigging hanging from roof trusses
      - Tempered glass backboard with thick crimson U-shaped lower pad (Angle 3!)
      - Crisp white outer border & shooter's square, orange rim, woven diamond net
    facing_axis: '+X', '-X', '+Y', '-Y' (direction the front of the backboard faces)
    """
    hx, hy, hz = hoop_pos
    board_w = 1.60 if compact else 1.84
    board_h = 0.96 if compact else 1.08
    # Direction vector pointing forward from backboard toward court
    fmap = {
        "+X": (Vector((1, 0, 0)), Vector((0, 1, 0)), 0.0),
        "-X": (Vector((-1, 0, 0)), Vector((0, -1, 0)), math.pi),
        "+Y": (Vector((0, 1, 0)), Vector((-1, 0, 0)), math.pi / 2),
        "-Y": (Vector((0, -1, 0)), Vector((1, 0, 0)), -math.pi / 2),
    }
    fwd, right, yaw = fmap[facing_axis]

    rim_center = Vector((hx, hy, hz))
    board_center = rim_center - fwd * 0.36 + Vector((0, 0, 0.36))
    rig_back = board_center - fwd * 0.35

    steel = mats["hoop_steel"]
    # Vertical twin main drop tubes from roof truss to backboard frame
    for s in (-0.52, 0.52):
        p_bot = rig_back + right * s + Vector((0, 0, -0.35))
        p_top = Vector((rig_back.x, rig_back.y, roof_z)) + right * s
        add_beam(f"{name}_Drop_{s:.1f}", p_bot, p_top, 0.042, steel, vertices=8)
        # Diagonal back tension brace up to roof
        p_brace_top = p_top - fwd * 1.35
        add_beam(f"{name}_Brace_{s:.1f}", p_bot + Vector((0, 0, 0.7)), p_brace_top, 0.032, steel, vertices=8)
        # Short arm connecting drop tube to backboard rear
        add_beam(
            f"{name}_Arm_{s:.1f}",
            p_bot + Vector((0, 0, 0.35)),
            board_center + right * s,
            0.036,
            steel,
            vertices=6,
        )

    # Horizontal crossbars across the steel suspension tower
    for cz in [board_center.z + 0.5, board_center.z + 2.0, board_center.z + 3.5]:
        if cz < roof_z - 0.3:
            add_beam(
                f"{name}_Cross_{cz:.1f}",
                Vector((rig_back.x, rig_back.y, cz)) - right * 0.52,
                Vector((rig_back.x, rig_back.y, cz)) + right * 0.52,
                0.028,
                steel,
                vertices=6,
            )

    # Glass backboard (rotated around Z by yaw; local X = thickness, local Y = width)
    add_box(f"{name}_Glass", (0.035, board_w, board_h), board_center, mats["glass_board"], rotation=(0, 0, yaw))

    # Crisp white outer frame border (4 bars)
    ft = 0.045
    add_box(f"{name}_FrameTop", (0.055, board_w + 0.03, ft), board_center + Vector((0, 0, board_h / 2)), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_FrameL", (0.055, ft, board_h), board_center - right * (board_w / 2), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_FrameR", (0.055, ft, board_h), board_center + right * (board_w / 2), mats["white_trim"], rotation=(0, 0, yaw))

    # Iconic thick CRIMSON-RED U-shaped protective bottom padding (Angle 3 highlight!)
    pad_t = 0.095
    add_box(f"{name}_RedPadBot", (0.085, board_w + 0.09, pad_t), board_center + Vector((0, 0, -board_h / 2 - 0.015)), mats["red_pad"], rotation=(0, 0, yaw), bevel=0.018)
    add_box(f"{name}_RedPadL", (0.085, pad_t, 0.36), board_center - right * (board_w / 2 + 0.02) + Vector((0, 0, -board_h / 2 + 0.14)), mats["red_pad"], rotation=(0, 0, yaw), bevel=0.015)
    add_box(f"{name}_RedPadR", (0.085, pad_t, 0.36), board_center + right * (board_w / 2 + 0.02) + Vector((0, 0, -board_h / 2 + 0.14)), mats["red_pad"], rotation=(0, 0, yaw), bevel=0.015)

    # Inner white shooter's square (on front face of backboard)
    sq_c = board_center + fwd * 0.022 + Vector((0, 0, -0.10))
    sq_w, sq_h, sw = 0.58, 0.45, 0.032
    add_box(f"{name}_SqT", (0.014, sq_w, sw), sq_c + Vector((0, 0, sq_h / 2)), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_SqB", (0.014, sq_w, sw), sq_c + Vector((0, 0, -sq_h / 2)), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_SqL", (0.014, sw, sq_h), sq_c - right * (sq_w / 2), mats["white_trim"], rotation=(0, 0, yaw))
    add_box(f"{name}_SqR", (0.014, sw, sq_h), sq_c + right * (sq_w / 2), mats["white_trim"], rotation=(0, 0, yaw))

    # Rim bracket & orange steel rim (Z = 3.05m)
    add_box(f"{name}_RimMount", (0.16, 0.14, 0.12), rim_center - fwd * 0.27, mats["rim_orange"], rotation=(0, 0, yaw))
    bpy.ops.mesh.primitive_torus_add(
        major_segments=26,
        minor_segments=10,
        major_radius=0.225,
        minor_radius=0.016,
        location=rim_center,
    )
    rim = bpy.context.active_object
    rim.name = f"{name}_Rim"
    rim.data.materials.append(mats["rim_orange"])

    # Crisscrossing woven white diamond net (24 crisscrossing cords!)
    n_cords = 12
    for i in range(n_cords):
        a0 = (i / n_cords) * math.tau
        a1 = ((i + 0.65) / n_cords) * math.tau
        a2 = ((i - 0.65) / n_cords) * math.tau
        p_top = rim_center + Vector((math.cos(a0) * 0.215, math.sin(a0) * 0.215, -0.01))
        p_bot1 = rim_center + Vector((math.cos(a1) * 0.13, math.sin(a1) * 0.13, -0.44))
        p_bot2 = rim_center + Vector((math.cos(a2) * 0.13, math.sin(a2) * 0.13, -0.44))
        add_beam(f"{name}_NetA_{i}", p_top, p_bot1, 0.0055, mats["net_white"], vertices=4)
        add_beam(f"{name}_NetB_{i}", p_top, p_bot2, 0.0055, mats["net_white"], vertices=4)


def build_rolling_ball_cart(name, loc, mats):
    """Build iconic Slam Dunk sideline wire-mesh rolling basketball cart filled with basketballs."""
    cx, cy, cz = loc
    steel = mats["chair_frame"]
    # Wire cage frame (0.95m x 0.72m x 0.85m)
    w, d, h = 0.92, 0.68, 0.78
    z0 = cz + 0.14
    for dx in (-w / 2, w / 2):
        for dy in (-d / 2, d / 2):
            add_beam(f"{name}_Post_{dx:.1f}_{dy:.1f}", (cx + dx, cy + dy, z0), (cx + dx, cy + dy, z0 + h), 0.016, steel, vertices=6)
            # Caster wheel
            add_box(f"{name}_Wheel_{dx:.1f}_{dy:.1f}", (0.07, 0.04, 0.08), (cx + dx, cy + dy, cz + 0.05), mats["dark_trim"])
    for zh in (z0, z0 + h * 0.5, z0 + h):
        add_beam(f"{name}_RailF_{zh:.1f}", (cx - w / 2, cy - d / 2, zh), (cx + w / 2, cy - d / 2, zh), 0.013, steel, vertices=6)
        add_beam(f"{name}_RailB_{zh:.1f}", (cx - w / 2, cy + d / 2, zh), (cx + w / 2, cy + d / 2, zh), 0.013, steel, vertices=6)
        add_beam(f"{name}_RailL_{zh:.1f}", (cx - w / 2, cy - d / 2, zh), (cx - w / 2, cy + d / 2, zh), 0.013, steel, vertices=6)
        add_beam(f"{name}_RailR_{zh:.1f}", (cx + w / 2, cy - d / 2, zh), (cx + w / 2, cy + d / 2, zh), 0.013, steel, vertices=6)

    # Vertical wire bars on front/back
    for i in range(1, 5):
        bx = cx - w / 2 + i * (w / 5)
        add_beam(f"{name}_WireF_{i}", (bx, cy - d / 2, z0), (bx, cy - d / 2, z0 + h), 0.007, steel, vertices=4)
        add_beam(f"{name}_WireB_{i}", (bx, cy + d / 2, z0), (bx, cy + d / 2, z0 + h), 0.007, steel, vertices=4)

    # Stack of warm orange basketballs resting inside the cart
    ball_offsets = [
        (-0.24, -0.14, 0.30), (0.04, -0.12, 0.30), (0.28, -0.14, 0.30),
        (-0.22, 0.14, 0.30), (0.06, 0.16, 0.30), (0.26, 0.12, 0.30),
        (-0.18, -0.02, 0.56), (0.12, 0.02, 0.56), (-0.04, -0.14, 0.78),
        (0.18, 0.10, 0.76),
    ]
    for bi, (bx, by, bz) in enumerate(ball_offsets):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.125, location=(cx + bx, cy + by, cz + bz))
        b = bpy.context.active_object
        b.name = f"{name}_Ball_{bi}"
        bpy.ops.object.shade_smooth()
        b.data.materials.append(mats["basketball_prop"])


def build_folding_chair(name, loc, yaw, mats):
    """Build Japanese school gym blue-grey metal folding chair (Angle 2 & 3)."""
    cx, cy, cz = loc
    add_box(f"{name}_Seat", (0.44, 0.42, 0.04), (cx, cy, cz + 0.44), mats["chair_seat"], rotation=(0, 0, yaw), bevel=0.008)
    back_off = Vector((-math.cos(yaw) * 0.19, -math.sin(yaw) * 0.19, 0.72))
    add_box(f"{name}_Back", (0.04, 0.42, 0.24), (cx + back_off.x, cy + back_off.y, cz + back_off.z), mats["chair_seat"], rotation=(0, -0.14, yaw), bevel=0.008)
    for dy in (-0.19, 0.19):
        side = Vector((-math.sin(yaw) * dy, math.cos(yaw) * dy, 0))
        fwd = Vector((math.cos(yaw) * 0.18, math.sin(yaw) * 0.18, 0))
        add_beam(f"{name}_LegF_{dy:.2f}", Vector((cx, cy, cz)) + side + fwd, Vector((cx, cy, cz + 0.84)) + side - fwd, 0.012, mats["chair_frame"], vertices=6)
        add_beam(f"{name}_LegB_{dy:.2f}", Vector((cx, cy, cz)) + side - fwd, Vector((cx, cy, cz + 0.44)) + side + fwd, 0.012, mats["chair_frame"], vertices=6)


def build_shohoku_gym():
    clear_scene()

    # --- Anime Hand-Painted Materials (matching Reference 3-Angle Image!) ---
    mats = {
        "court": make_mat("CourtAnimeOak", roughness=0.28, metallic=0.04, image_file="court_anime_oak.png"),
        "wall_sage": make_mat("WallSageSlats", roughness=0.72, image_file="wall_sage_slats.png", uv_scale=(4.0, 1.0)),
        "wall_sage_end": make_mat("WallSageEnd", roughness=0.72, image_file="wall_sage_slats.png", uv_scale=(2.5, 1.0)),
        "wall_cream": make_mat("WallUpperCream", roughness=0.82, image_file="wall_upper_cream.png", uv_scale=(3.0, 1.0)),
        "roof_deck": make_mat("RoofWoodDeck", roughness=0.78, image_file="roof_wood_deck.png", uv_scale=(4.0, 2.0)),
        "window": make_mat("WindowDaylight", roughness=0.15, image_file="window_daylight.png", emit_from_image=1.45),
        "banner": make_mat("BannerZenkoku", roughness=0.82, image_file="banner_zenkoku.png"),
        "curtain_burgundy": make_mat("StageCurtainBurgundy", roughness=0.84, image_file="stage_curtain.png"),
        "scoreboard": make_mat("ScoreboardAnime", roughness=0.45, image_file="scoreboard_anime.png", emit_from_image=0.35),
        "truss_steel": make_mat("SageSteelTruss", (0.42, 0.51, 0.47, 1.0), roughness=0.58, metallic=0.25),
        "rail_steel": make_mat("BalconyRailSteel", (0.48, 0.55, 0.51, 1.0), roughness=0.48, metallic=0.35),
        "pilaster": make_mat("SagePilaster", (0.47, 0.56, 0.52, 1.0), roughness=0.74),
        "balcony_slab": make_mat("BalconyConcrete", (0.52, 0.60, 0.55, 1.0), roughness=0.76),
        "window_curtain": make_mat("WindowCurtainPeach", (0.83, 0.72, 0.62, 1.0), roughness=0.85),
        "stage_wood": make_mat("StageTimber", (0.64, 0.43, 0.24, 1.0), roughness=0.42),
        "door_green": make_mat("GymDoorGreen", (0.41, 0.52, 0.48, 1.0), roughness=0.55, metallic=0.15),
        "exit_sign": make_mat("ExitSignGreen", (0.12, 0.82, 0.38, 1.0), roughness=0.2, emission_color=(0.18, 0.95, 0.45, 1.0), emission_strength=2.2),
        "lamp_shade": make_mat("LampShadeSage", (0.50, 0.58, 0.54, 1.0), roughness=0.42, metallic=0.3),
        "lamp_bulb": make_mat("LampBulbWarm", (1.0, 0.96, 0.84, 1.0), roughness=0.1, emission_color=(1.0, 0.94, 0.78, 1.0), emission_strength=4.5),
        "hoop_steel": make_mat("HoopRigSteel", (0.44, 0.50, 0.48, 1.0), roughness=0.42, metallic=0.45),
        "glass_board": make_mat("TemperedGlass", (0.88, 0.94, 0.96, 1.0), roughness=0.06, metallic=0.05, alpha=0.24),
        "white_trim": make_mat("WhiteTrim", (0.95, 0.95, 0.93, 1.0), roughness=0.35),
        "red_pad": make_mat("BackboardRedPad", (0.74, 0.17, 0.16, 1.0), roughness=0.52),
        "rim_orange": make_mat("RimOrange", (0.88, 0.25, 0.09, 1.0), roughness=0.32, metallic=0.5),
        "net_white": make_mat("NetWhite", (0.95, 0.95, 0.94, 1.0), roughness=0.75),
        "piano_black": make_mat("PianoBlack", (0.09, 0.09, 0.11, 1.0), roughness=0.22, metallic=0.1),
        "dark_trim": make_mat("DarkTrim", (0.16, 0.18, 0.19, 1.0), roughness=0.55),
        "chair_seat": make_mat("ChairBlueGrey", (0.36, 0.46, 0.52, 1.0), roughness=0.52),
        "chair_frame": make_mat("ChairMetal", (0.54, 0.58, 0.60, 1.0), roughness=0.38, metallic=0.6),
        "basketball_prop": make_mat("BasketballOrange", (0.80, 0.34, 0.11, 1.0), roughness=0.46),
        "towel_white": make_mat("TowelWhite", (0.94, 0.93, 0.90, 1.0), roughness=0.85),
        "bag_navy": make_mat("BagNavy", (0.20, 0.27, 0.38, 1.0), roughness=0.68),
    }

    # --- Gym Shell Dimensions ---
    gym_l = 28.0  # X: -14 .. +14
    gym_w = 17.0  # Y: -8.5 .. +8.5
    half_l = gym_l / 2.0
    half_w = gym_w / 2.0
    balcony_z = 4.4
    eave_z = 7.4
    peak_z = 10.6

    # 1. Sunlit Honey-Oak Hardwood Court Floor
    add_plane("Shohoku_CourtFloor", (gym_l, gym_w), (0, 0, 0), mats["court"])

    # 2. Lower Sage-Teal Slatted Walls (All 4 sides up to Z = balcony_z)
    for sy, tag in [(1, "North"), (-1, "South")]:
        add_plane(
            f"WallLower_{tag}",
            (gym_l, balcony_z),
            (0, sy * half_w, balcony_z / 2),
            mats["wall_sage"],
            rotation=(sy * math.pi / 2, 0, 0 if sy < 0 else math.pi),
        )
        # Structural sage-grey pilasters every 3.5m
        for px in [-14.0, -10.5, -7.0, -3.5, 0.0, 3.5, 7.0, 10.5, 14.0]:
            add_box(f"Pilaster_{tag}_{px}", (0.38, 0.38, eave_z), (px, sy * (half_w - 0.12), eave_z / 2), mats["pilaster"])

    # East Wall (X = +14, Entrance with twin green double doors & EXIT signs!)
    add_plane("WallLower_East", (gym_w, balcony_z), (half_l, 0, balcony_z / 2), mats["wall_sage_end"], rotation=(math.pi / 2, 0, -math.pi / 2))
    add_plane("WallUpper_East", (gym_w, peak_z - balcony_z), (half_l, 0, balcony_z + (peak_z - balcony_z) / 2), mats["wall_cream"], rotation=(math.pi / 2, 0, -math.pi / 2))
    # Horizontal & vertical structural beams on East wall (exact match to Angle 2!)
    for ey in [-5.5, -2.5, 2.5, 5.5]:
        add_box(f"EastPilaster_{ey}", (0.34, 0.34, peak_z - 0.4), (half_l - 0.14, ey, (peak_z - 0.4) / 2), mats["pilaster"])
    add_box("EastUpperTieBeam", (0.36, gym_w, 0.38), (half_l - 0.15, 0, eave_z - 0.2), mats["pilaster"])
    # Acoustic louver vent under East gable
    add_box("EastGableVent", (0.14, 2.8, 0.95), (half_l - 0.08, 0, eave_z + 0.9), mats["truss_steel"])

    # Twin recessed green double exit doors + emerald 非常口 EXIT signs on East Wall (Angle 2 & 3!)
    for dy, dtag in [(-4.0, "L"), (4.0, "R")]:
        add_box(f"ExitDoorFrame_{dtag}", (0.14, 2.25, 2.45), (half_l - 0.06, dy, 1.225), mats["pilaster"])
        add_box(f"ExitDoorL_{dtag}", (0.08, 1.04, 2.34), (half_l - 0.11, dy - 0.53, 1.18), mats["door_green"])
        add_box(f"ExitDoorR_{dtag}", (0.08, 1.04, 2.34), (half_l - 0.11, dy + 0.53, 1.18), mats["door_green"])
        add_box(f"ExitHandleL_{dtag}", (0.06, 0.04, 0.22), (half_l - 0.16, dy - 0.08, 1.08), mats["white_trim"])
        add_box(f"ExitHandleR_{dtag}", (0.06, 0.04, 0.22), (half_l - 0.16, dy + 0.08, 1.08), mats["white_trim"])
        # Glowing emerald EXIT sign above doorway
        add_box(f"ExitSign_{dtag}", (0.08, 0.48, 0.22), (half_l - 0.12, dy, 2.66), mats["exit_sign"])

    # West Wall (X = -14, Iconic Japanese School Stage with burgundy velvet curtains & upright piano! — Angle 1)
    add_plane("WallLower_West", (gym_w, balcony_z), (-half_l, 0, balcony_z / 2), mats["wall_sage_end"], rotation=(math.pi / 2, 0, math.pi / 2))
    add_plane("WallUpper_West", (gym_w, peak_z - balcony_z), (-half_l, 0, balcony_z + (peak_z - balcony_z) / 2), mats["wall_cream"], rotation=(math.pi / 2, 0, math.pi / 2))
    # Raised timber stage apron (X: -14 .. -10.8, Y: -5.4 .. +5.4, Z = 0.92m)
    add_box("StagePlatform", (3.2, 10.8, 0.92), (-12.4, 0, 0.46), mats["stage_wood"], bevel=0.02)
    # 3 wide wooden front steps leading up to stage
    for st in range(3):
        add_box(f"StageStep_{st}", (0.34, 9.6, 0.28), (-10.65 + st * 0.32, 0, 0.68 - st * 0.26), mats["stage_wood"], bevel=0.01)
    # Proscenium arch surround & pleated burgundy velvet stage curtains
    add_box("StageArchTop", (0.35, 11.2, 0.65), (-11.1, 0, 4.95), mats["pilaster"])
    add_box("StageArchL", (0.42, 0.55, 4.4), (-11.1, -5.3, 2.95), mats["pilaster"])
    add_box("StageArchR", (0.42, 0.55, 4.4), (-11.1, 5.3, 2.95), mats["pilaster"])
    # Burgundy curtains (top valance + left/right side drapes + deep rear curtain)
    add_plane("StageValance", (10.2, 0.85), (-11.15, 0, 4.30), mats["curtain_burgundy"], rotation=(math.pi / 2, 0, math.pi / 2))
    add_plane("StageDrapeL", (1.65, 3.65), (-11.2, -4.25, 2.75), mats["curtain_burgundy"], rotation=(math.pi / 2, 0, math.pi / 2))
    add_plane("StageDrapeR", (1.65, 3.65), (-11.2, 4.25, 2.75), mats["curtain_burgundy"], rotation=(math.pi / 2, 0, math.pi / 2))
    add_plane("StageBackdrop", (10.2, 3.85), (-13.6, 0, 2.85), mats["curtain_burgundy"], rotation=(math.pi / 2, 0, math.pi / 2))
    # Black upright school piano tucked on left side of stage (exact detail from Angle 1!)
    add_box("StagePianoBody", (0.62, 1.48, 1.24), (-12.55, -3.55, 1.54), mats["piano_black"], bevel=0.02)
    add_box("StagePianoKeys", (0.28, 1.42, 0.14), (-12.18, -3.55, 1.62), mats["piano_black"])
    add_box("StagePianoBench", (0.34, 0.72, 0.48), (-11.65, -3.55, 1.16), mats["piano_black"])
    # Twin dark wall-mounted school PA speakers flanking stage + calligraphy frame
    add_box("StageSpeakerL", (0.28, 0.42, 0.62), (-13.6, -6.1, 4.2), mats["dark_trim"])
    add_box("StageSpeakerR", (0.28, 0.42, 0.62), (-13.6, 6.1, 4.2), mats["dark_trim"])
    add_box("StageScrollFrame", (0.06, 1.15, 0.72), (-13.85, -6.8, 3.1), mats["white_trim"])

    # 3. Upper Clerestory Walls, Big Sunlit Multi-Pane Windows & Soft Curtains (BOTH long walls!)
    for sy, tag in [(1, "North"), (-1, "South")]:
        # Upper cream plaster strips above & below windows
        add_box(f"WallUpperBandTop_{tag}", (gym_l, 0.25, 0.55), (0, sy * half_w, eave_z - 0.25), mats["wall_cream"])
        # Clerestory multi-pane daylight windows between every pair of pilasters (X = -8.75 .. +12.25)
        for wx in [-8.75, -5.25, -1.75, 1.75, 5.25, 8.75, 12.25]:
            # Clerestory window plane oriented so sky is top and trees are bottom
            add_plane(
                f"Window_{tag}_{wx}",
                (3.05, 2.35),
                (wx, sy * (half_w - 0.06), 5.88),
                mats["window"],
                rotation=(math.pi / 2, 0, 0 if sy < 0 else math.pi),
            )
            # Soft warm cream-peach gathered curtains framing window edges
            add_box(f"CurtainL_{tag}_{wx}", (0.36, 0.14, 2.45), (wx - 1.38, sy * (half_w - 0.14), 5.88), mats["window_curtain"])
            add_box(f"CurtainR_{tag}_{wx}", (0.36, 0.14, 2.45), (wx + 1.38, sy * (half_w - 0.14), 5.88), mats["window_curtain"])
        # Solid upper cream panel near West stage corner
        add_plane(
            f"WallUpperWestBay_{tag}",
            (3.5, 3.0),
            (-12.25, sy * (half_w - 0.05), 5.9),
            mats["wall_cream"],
            rotation=(sy * math.pi / 2, 0, 0 if sy < 0 else math.pi),
        )

    # 4. Second-Floor Wraparound Gallery Walkway & Dense Tubular Steel Railings (Angles 1, 2, 3!)
    rail_h = 1.05
    gal_w = 1.65
    # Long North & South galleries (from X = -9.5 to +14.0)
    for sy, tag in [(1, "North"), (-1, "South")]:
        inner_y = sy * (half_w - gal_w)
        add_box(f"GalleryDeck_{tag}", (23.6, gal_w, 0.28), (2.2, sy * (half_w - gal_w / 2), balcony_z), mats["balcony_slab"])
        # Top & bottom horizontal railing rails
        add_beam(f"RailTop_{tag}", (-9.5, inner_y, balcony_z + rail_h), (half_l - gal_w, inner_y, balcony_z + rail_h), 0.032, mats["rail_steel"])
        add_beam(f"RailMid_{tag}", (-9.5, inner_y, balcony_z + 0.14), (half_l - gal_w, inner_y, balcony_z + 0.14), 0.022, mats["rail_steel"])
        # Dense vertical tubular pickets every 0.34m (signature Japanese gym anime silhouette!)
        x_p = -9.5
        idx = 0
        while x_p <= half_l - gal_w + 0.05:
            add_beam(f"Picket_{tag}_{idx}", (x_p, inner_y, balcony_z + 0.12), (x_p, inner_y, balcony_z + rail_h), 0.013, mats["rail_steel"], vertices=4)
            x_p += 0.34
            idx += 1

    # East End Gallery Walkway (wrapping cleanly across Entrance Wall! — Angle 2 & 3)
    east_inner_x = half_l - gal_w
    add_box("GalleryDeck_East", (gal_w, gym_w, 0.28), (half_l - gal_w / 2, 0, balcony_z), mats["balcony_slab"])
    add_beam("RailTop_East", (east_inner_x, -(half_w - gal_w), balcony_z + rail_h), (east_inner_x, half_w - gal_w, balcony_z + rail_h), 0.032, mats["rail_steel"])
    add_beam("RailMid_East", (east_inner_x, -(half_w - gal_w), balcony_z + 0.14), (east_inner_x, half_w - gal_w, balcony_z + 0.14), 0.022, mats["rail_steel"])
    y_p = -(half_w - gal_w)
    idx = 0
    while y_p <= (half_w - gal_w) + 0.05:
        add_beam(f"Picket_East_{idx}", (east_inner_x, y_p, balcony_z + 0.12), (east_inner_x, y_p, balcony_z + rail_h), 0.013, mats["rail_steel"], vertices=4)
        y_p += 0.34
        idx += 1

    # 5. Iconic '全国制霸' Calligraphic Banners draped on Second-Floor Railings (Angles 1 & 2!)
    # Banner 1 on East Gallery Railing facing West toward the court (Angle 2!)
    add_plane("Banner_Zenkoku_East", (4.2, 1.25), (east_inner_x - 0.08, -2.55, balcony_z + 0.52), mats["banner"], rotation=(math.pi / 2, 0, -math.pi / 2))
    # Banner 2 on South Gallery Railing facing North toward the court (Angle 1!)
    add_plane("Banner_Zenkoku_South", (4.2, 1.25), (1.8, -(half_w - gal_w) + 0.08, balcony_z + 0.52), mats["banner"], rotation=(math.pi / 2, 0, math.pi))

    # 6. Watertight Pitched Gabled Roof Decking, A-Frame Steel Trusses, Purlins & Hanging Gym Dome Lamps
    slope_len = math.hypot(half_w + 1.2, peak_z - eave_z + 0.4)
    slope_ang = math.atan2(peak_z - eave_z, half_w)
    add_plane("RoofSlope_South", (gym_l + 1.2, slope_len), (0, -half_w / 2, (eave_z + peak_z) / 2 + 0.05), mats["roof_deck"], rotation=(math.pi - slope_ang, 0, 0))
    add_plane("RoofSlope_North", (gym_l + 1.2, slope_len), (0, half_w / 2, (eave_z + peak_z) / 2 + 0.05), mats["roof_deck"], rotation=(math.pi + slope_ang, 0, 0))

    # Build 7 A-frame steel roof trusses
    for tx in [-10.5, -7.0, -3.5, 0.0, 3.5, 7.0, 10.5]:
        build_pitched_truss(tx, half_w, eave_z, peak_z, mats)

    # Longitudinal steel purlins running along the roof slopes + ridge beam
    add_box("RoofRidgeBeam", (gym_l, 0.20, 0.24), (0, 0, peak_z), mats["truss_steel"])
    for side in (-1, 1):
        for frac in (0.25, 0.50, 0.75):
            py = side * half_w * (1.0 - frac)
            pz = eave_z + 0.14 + (peak_z - eave_z - 0.14) * frac
            add_box(f"Purlin_{side}_{frac}", (gym_l, 0.12, 0.14), (0, py, pz), mats["truss_steel"])

    # Hanging industrial dome gym lamps (2 rows x 5 lamps along pitched ceiling!)
    for lx in [-8.75, -4.25, 0.25, 4.75, 9.25]:
        for ly in [-4.0, 4.0]:
            # Roof height at y = +-4.0
            roof_at_y = eave_z + (peak_z - eave_z) * (1.0 - abs(ly) / half_w)
            lamp_z = 7.85
            add_beam(f"LampRod_{lx}_{ly}", (lx, ly, lamp_z + 0.15), (lx, ly, roof_at_y), 0.018, mats["truss_steel"], vertices=6)
            bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.38, radius2=0.12, depth=0.30, location=(lx, ly, lamp_z))
            shade = bpy.context.active_object
            shade.name = f"LampShade_{lx}_{ly}"
            shade.data.materials.append(mats["lamp_shade"])
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.14, location=(lx, ly, lamp_z - 0.12))
            bulb = bpy.context.active_object
            bulb.name = f"LampBulb_{lx}_{ly}"
            bulb.data.materials.append(mats["lamp_bulb"])

    # 7. Four Ceiling-Suspended Retractable Basketball Hoops (2 Main End + 2 Side Practice!)
    # East Main Hoop (facing West -X) & West Main Hoop (facing East +X)
    build_ceiling_suspended_hoop("Hoop_EastMain", (11.15, 0.0, 3.05), "-X", eave_z + 0.8, mats, compact=False)
    build_ceiling_suspended_hoop("Hoop_WestMain", (-8.55, 0.0, 3.05), "+X", eave_z + 0.8, mats, compact=False)
    # Side Practice Hoops mounted along North & South walls (exact detail seen in Angles 1 & 3!)
    build_ceiling_suspended_hoop("Hoop_SideNorth", (1.3, 6.25, 3.05), "-Y", eave_z + 0.4, mats, compact=True)
    build_ceiling_suspended_hoop("Hoop_SideSouth", (1.3, -6.25, 3.05), "+Y", eave_z + 0.4, mats, compact=True)

    # 8. Authentic Empty Sideline Props (Scoreboard, Folding Coach Chairs, Rolling Ball Cages & Sports Bag!)
    # Wall-mounted dark-slate digital scoreboard on South lower wall (Angle 3!)
    add_box("WallScoreboardCase", (3.2, 0.22, 1.15), (6.5, -half_w + 0.14, 3.05), mats["dark_trim"], bevel=0.02)
    add_plane("WallScoreboardFace", (3.0, 1.02), (6.5, -half_w + 0.26, 3.05), mats["scoreboard"], rotation=(math.pi / 2, 0, 0))

    # Row of blue-grey folding bench chairs along North & South sidelines (Angles 2 & 3, NO people!)
    for ci in range(6):
        build_folding_chair(f"Chair_North_{ci}", (4.6 + ci * 0.62, 7.35, 0.0), -math.pi / 2, mats)
    for ci in range(5):
        build_folding_chair(f"Chair_South_{ci}", (7.6 + ci * 0.62, -7.35, 0.0), math.pi / 2, mats)

    # Two wire-mesh rolling basketball carts filled with orange basketballs (Angles 2 & 3!)
    build_rolling_ball_cart("BallCart_North", (3.2, 7.25, 0.0), mats)
    build_rolling_ball_cart("BallCart_South", (10.8, -7.25, 0.0), mats)

    # Folded white towel & navy team sports bag resting beside North ball cart (Angle 2 detail!)
    add_box("SportsBag", (0.58, 0.30, 0.32), (2.25, 7.22, 0.16), mats["bag_navy"], rotation=(0, 0, 0.18), bevel=0.06)
    add_box("DrapedTowel", (0.14, 0.28, 0.36), (2.74, 7.25, 0.72), mats["towel_white"], bevel=0.02)

    # 9. Natural Sunlit Japanese Afternoon Lighting (bright airy daylight, matching reference!)
    bpy.ops.object.light_add(type="SUN", location=(0, -18, 12), rotation=(math.radians(58), math.radians(12), math.radians(8)))
    sun = bpy.context.active_object
    sun.data.energy = 4.6
    sun.data.color = (1.0, 0.94, 0.82)

    bpy.ops.object.light_add(type="AREA", location=(0, 0, 7.2))
    sky_fill = bpy.context.active_object
    sky_fill.data.energy = 1100
    sky_fill.data.size = 18.0
    sky_fill.data.color = (0.94, 0.97, 1.0)

    # Save .blend file
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    # Export clean optimized GLB to all 3 workspace model dirs
    for d in OUT_DIRS:
        os.makedirs(d, exist_ok=True)
        out_path = os.path.join(d, "shohoku_gym.glb")
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            export_image_format="JPEG",
            export_jpeg_quality=88,
            export_materials="EXPORT",
            export_lights=False,
            export_cameras=False,
            export_yup=True,
        )
        print(f"[EXPORTED] {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB)")

    # Render 3 EEVEE QA Angles matching the 3 panels of the user's reference image!
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.72, 0.78, 0.76, 1.0)
        bg.inputs["Strength"].default_value = 0.75

    qa_cameras = [
        # Angle 1: Second-floor balcony high overlook toward Stage & '全国制霸'
        ("qa_angle1.png", (8.8, 6.4, 5.8), (-6.5, -1.2, 2.0), 22),
        # Angle 2: Court-side coach bench eye-level toward East Exit Doors, '全国制霸' & Ceiling Hoop
        ("qa_angle2.png", (1.8, 6.6, 1.85), (12.5, -0.8, 3.0), 26),
        # Angle 3: Baseline low-angle upward look at Red-Padded Glass Backboard, Trusses & Clerestory Windows
        ("qa_angle3.png", (7.8, -1.6, 1.65), (12.5, 0.2, 4.3), 24),
    ]

    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    scene.camera = cam

    for fname, pos, target, lens in qa_cameras:
        cam.location = Vector(pos)
        direction = Vector(target) - Vector(pos)
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        out_png = os.path.join(BASE_DIR, fname)
        scene.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
        print(f"[QA RENDER] {out_png}")


if __name__ == "__main__":
    build_shohoku_gym()
    print("[DONE] Rebuilt faithful anime Shohoku gym GLB + 3 QA angles.")
