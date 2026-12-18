"""
KODŌ Studio — Hand-Painted 90s Anime PBR Texture & Material Generator
Slam Dunk Shohoku High School Gymnasium (Stylized Realism, Hand-Painted PBR)

Generates complete seamless PBR texture sets (_albedo, _roughness, _normal, _ao)
using Python 3.10 + NumPy + Pillow with authentic 90s Japanese anime watercolor/gouache
brushwork, natural plank/panel variation, and physically grounded roughness & normal maps.

Palette Direction:
  - Vintage sage-teal wainscoting:    #648D83
  - Desaturated slate-blue steel:     #526B78
  - Warm cream-beige upper plaster:   #D0C8B0
  - Warm honey-oak gymnasium floor:   #C69A5E
  - Warm tan timber roof decking:     #AC9471
  - Deep burgundy stage curtains:     #753F42
  - Terracotta window curtains:       #9A5B52
  - Warm afternoon sunlight tint:     #F5E8C8
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TEX_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "textures"))
os.makedirs(TEX_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Core Procedural Utilities (Seamless Noise, Brushwork, Normal Map, Saving)
# ---------------------------------------------------------------------------

def hex_to_rgb01(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))


def save_rgb(arr: np.ndarray, name: str):
    arr8 = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
    path = os.path.join(TEX_DIR, name)
    Image.fromarray(arr8, mode="RGB").save(path, format="PNG", compress_level=6)
    print(f"[TEX] {path} ({arr8.shape[1]}x{arr8.shape[0]} RGB)")


def save_gray(arr: np.ndarray, name: str):
    arr8 = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
    path = os.path.join(TEX_DIR, name)
    Image.fromarray(arr8, mode="L").save(path, format="PNG", compress_level=6)
    print(f"[TEX] {path} ({arr8.shape[1]}x{arr8.shape[0]} L)")


def save_pil(img: Image.Image, name: str):
    path = os.path.join(TEX_DIR, name)
    img.save(path, format="PNG", compress_level=6)
    print(f"[TEX] {path} ({img.width}x{img.height} {img.mode})")


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def quintic(t: np.ndarray) -> np.ndarray:
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def tileable_value_noise(
    h: int,
    w: int,
    freq_x: int,
    freq_y: int,
    seed: int = 0,
) -> np.ndarray:
    """
    Fast vectorized 2D periodic value noise seamlessly tileable in both X and Y.
    Returns float32 array in [0, 1] of shape (h, w).
    """
    rng = np.random.default_rng(seed)
    grid = rng.random((freq_y, freq_x), dtype=np.float32)

    xs = np.linspace(0.0, float(freq_x), w, endpoint=False, dtype=np.float32)
    ys = np.linspace(0.0, float(freq_y), h, endpoint=False, dtype=np.float32)

    x0 = np.floor(xs).astype(np.int32) % freq_x
    x1 = (x0 + 1) % freq_x
    fx = quintic(xs - np.floor(xs))

    y0 = np.floor(ys).astype(np.int32) % freq_y
    y1 = (y0 + 1) % freq_y
    fy = quintic(ys - np.floor(ys))

    # Gather corners (broadcasting row/col indices)
    c00 = grid[y0[:, None], x0[None, :]]
    c10 = grid[y0[:, None], x1[None, :]]
    c01 = grid[y1[:, None], x0[None, :]]
    c11 = grid[y1[:, None], x1[None, :]]

    nx0 = c00 + (c10 - c00) * fx[None, :]
    nx1 = c01 + (c11 - c01) * fx[None, :]
    return (nx0 + (nx1 - nx0) * fy[:, None]).astype(np.float32)


def tileable_fbm(
    h: int,
    w: int,
    base_fx: int = 4,
    base_fy: int = 4,
    octaves: int = 4,
    persistence: float = 0.5,
    seed: int = 42,
) -> np.ndarray:
    """Seamless multi-octave fBm normalized to [-1, 1]."""
    total = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    amp_sum = 0.0
    fx, fy = base_fx, base_fy
    for i in range(octaves):
        n = tileable_value_noise(h, w, fx, fy, seed=seed + i * 137)
        total += (n * 2.0 - 1.0) * amp
        amp_sum += amp
        amp *= persistence
        fx = min(w // 2, fx * 2)
        fy = min(h // 2, fy * 2)
    return total / (amp_sum + 1e-8)


def watercolor_paper_grain(h: int, w: int, seed: int = 99) -> np.ndarray:
    """Subtle cold-pressed anime background watercolor paper & gouache wash in [-1, 1]."""
    broad = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=3, persistence=0.55, seed=seed)
    brush_h = tileable_fbm(h, w, base_fx=6, base_fy=24, octaves=2, persistence=0.5, seed=seed + 31)
    brush_v = tileable_fbm(h, w, base_fx=24, base_fy=6, octaves=2, persistence=0.5, seed=seed + 67)
    fine = tileable_value_noise(h, w, min(128, w // 4), min(128, h // 4), seed=seed + 101) * 2.0 - 1.0
    return (0.48 * broad + 0.18 * brush_h + 0.18 * brush_v + 0.16 * fine).astype(np.float32)


def height_to_normal(
    height: np.ndarray,
    strength: float = 2.0,
    wrap_x: bool = True,
    wrap_y: bool = True,
) -> np.ndarray:
    """
    Convert heightfield (H, W) into an OpenGL/glTF/Blender tangent-space normal map in [0, 1].
    +X = right (R), +Y = up in UV space (G, i.e., -row), +Z = out (B).
    """
    h = height.astype(np.float32)
    if wrap_x:
        hx_r = np.roll(h, -1, axis=1)
        hx_l = np.roll(h, 1, axis=1)
    else:
        hx_r = np.pad(h[:, 1:], ((0, 0), (0, 1)), mode="edge")
        hx_l = np.pad(h[:, :-1], ((0, 0), (1, 0)), mode="edge")

    if wrap_y:
        hy_d = np.roll(h, -1, axis=0)
        hy_u = np.roll(h, 1, axis=0)
    else:
        hy_d = np.pad(h[1:, :], ((0, 1), (0, 0)), mode="edge")
        hy_u = np.pad(h[:-1, :], ((1, 0), (0, 0)), mode="edge")

    # Central differences
    dx = (hx_r - hx_l) * 0.5 * strength
    # In PIL, row+1 is DOWN (-V in OpenGL UV), so dH/dV = (hy_u - hy_d) * 0.5
    # Normal Y = -dH/dV = (hy_d - hy_u) * 0.5
    ny = (hy_d - hy_u) * 0.5 * strength
    nx = -dx
    nz = np.ones_like(h, dtype=np.float32)

    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx = nx * inv_len * 0.5 + 0.5
    ny = ny * inv_len * 0.5 + 0.5
    nz = nz * inv_len * 0.5 + 0.5
    return np.stack([nx, ny, nz], axis=-1)


def find_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for fp in candidates:
        if os.path.exists(fp):
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# 1. Honey-Oak Hardwood Court (2048x1024)
#    court_albedo.png, court_roughness.png, court_normal.png, court_ao.png
# ---------------------------------------------------------------------------

def make_court_pbr():
    w, h = 2048, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Staggered narrow honey-oak strips running along court length (u / X)
    rows = 76
    cols = 14
    v_scaled = vv * rows
    row_idx = np.floor(v_scaled).astype(np.int32)
    v_local = v_scaled - row_idx  # [0, 1) within each plank width

    # Organic pseudo-random staggered butt joints per row (zero diagonal stair-stepping!)
    row_seed = np.sin(row_idx * 91.3458 + 7.13) * 43758.5453123
    col_shift = row_seed - np.floor(row_seed)
    u_scaled = uu * cols + col_shift
    col_idx = np.floor(u_scaled).astype(np.int32)
    u_local = u_scaled - col_idx  # [0, 1) along plank length

    # Deterministic per-plank hash values
    def plank_hash(a, b, k1, k2):
        val = np.sin(a * k1 + b * k2) * 43758.5453123
        return val - np.floor(val)

    h_tone = plank_hash(row_idx, col_idx, 12.9898, 78.233)    # [0, 1] lightness
    h_warm = plank_hash(row_idx, col_idx, 39.346, 11.135)     # [0, 1] hue shift
    h_grain = plank_hash(row_idx, col_idx, 93.989, 67.345)    # [0, 1] grain phase
    h_gloss = plank_hash(row_idx, col_idx, 21.713, 53.197)    # [0, 1] lacquer sheen
    h_tilt = plank_hash(row_idx, col_idx, 71.421, 17.893)     # [0, 1] micro-tilt

    # Subtle lengthwise sapwood gradient per plank
    len_grad = (u_local - 0.5) * (h_warm * 0.045 - 0.0225)

    # Organic hand-painted wood grain per plank (cathedral & longitudinal oak fibers)
    warp = tileable_fbm(h, w, base_fx=16, base_fy=32, octaves=3, persistence=0.5, seed=10)
    grain_phase = (
        v_local * (6.5 + h_grain * 7.5)
        + np.sin(u_local * math.pi * (1.2 + h_warm * 1.4) + h_grain * 6.28) * 1.35
        + warp * 1.15
    )
    grain_fine = np.sin(grain_phase * math.pi) * 0.5 + 0.5
    grain_fibers = np.sin(v_local * 26.0 + u_local * 7.0 + h_grain * 12.0 + warp * 2.5)
    wood_grain = (grain_fine - 0.5) * 0.048 + grain_fibers * 0.011

    # Soft anime watercolor wash across entire gym floor (zero plastic uniformity)
    wash = watercolor_paper_grain(h, w, seed=17) * 0.026

    # Base honey-oak #C69A5E -> (0.776, 0.604, 0.369)
    base_r, base_g, base_b = hex_to_rgb01("#C69A5E")
    tone_delta = (h_tone - 0.5) * 0.13 + len_grad + wood_grain + wash
    warm_delta = (h_warm - 0.5) * 0.045

    r = np.clip(base_r + tone_delta * 1.05 + warm_delta * 0.85, 0.18, 0.96)
    g = np.clip(base_g + tone_delta * 0.88 + warm_delta * 0.30, 0.12, 0.90)
    b = np.clip(base_b + tone_delta * 0.62 - warm_delta * 0.35, 0.07, 0.78)

    # Micro-bevel seams (soft V-groove for both albedo darkening, AO, and normal map)
    dist_v = np.minimum(v_local, 1.0 - v_local)  # distance to longitudinal edge
    dist_u = np.minimum(u_local, 1.0 - u_local)  # distance to butt joint
    groove_v = 1.0 - smoothstep(0.015, 0.085, dist_v)  # 1 at seam center, 0 on plank face
    groove_u = 1.0 - smoothstep(0.0025, 0.016, dist_u)
    groove = np.maximum(groove_v, groove_u * 0.92)

    # Warm amber-brown anime ink bevel seam shading (never harsh black)
    r *= 1.0 - groove * 0.24
    g *= 1.0 - groove * 0.28
    b *= 1.0 - groove * 0.33

    # Metric coordinates covering full gym floor (28m x 17m)
    # Court shifted slightly East away from West Stage: X_center = +1.3m
    mx = (uu - 0.5) * 28.0
    my = (vv - 0.5) * 17.0
    cx = mx - 1.3
    ax = np.abs(cx)
    ay = np.abs(my)

    court_half_l = 11.2  # 22.4m Japanese high school court length
    court_half_w = 6.5   # 13.0m court width

    # Subtle outer apron warmth shift (matches reference airy border)
    outside_soft = smoothstep(-0.04, 0.04, np.maximum(ax - court_half_l, ay - court_half_w))
    r *= 1.0 - outside_soft * 0.055
    g *= 1.0 - outside_soft * 0.062
    b *= 1.0 - outside_soft * 0.072

    # --- Crisp Anti-Aliased Pure-White Basketball Court Lines (NO red key!) ---
    lw = 0.056  # half-width ~ 2.8cm -> ~5.6cm total visible crisp anime line
    half_lw = lw * 0.5
    aa = 0.016

    def line_cov(dist_field: np.ndarray, mask: np.ndarray | None = None) -> np.ndarray:
        cov = 1.0 - smoothstep(half_lw - aa, half_lw + aa, dist_field)
        if mask is not None:
            cov = np.where(mask, cov, 0.0)
        return cov

    lines = np.zeros_like(uu, dtype=np.float32)

    # 1) Outer boundary
    lines = np.maximum(lines, line_cov(np.abs(ax - court_half_l), ay <= court_half_w + half_lw + aa))
    lines = np.maximum(lines, line_cov(np.abs(ay - court_half_w), ax <= court_half_l + half_lw + aa))

    # 2) Half-court division line
    lines = np.maximum(lines, line_cov(ax, ay <= court_half_w + half_lw))

    # 3) Center jump circles (outer 1.80m & inner 0.62m)
    cdist = np.sqrt(cx * cx + my * my)
    lines = np.maximum(lines, line_cov(np.abs(cdist - 1.80)))
    lines = np.maximum(lines, line_cov(np.abs(cdist - 0.62)) * 0.92)

    # 4) Key / Free-throw lane rectangle (NO red fill — pure honey-oak inside!)
    key_x = court_half_l - 4.95
    key_half_w = 2.20
    lines = np.maximum(lines, line_cov(np.abs(ax - key_x), ay <= key_half_w + half_lw + aa))
    lines = np.maximum(
        lines,
        line_cov(np.abs(ay - key_half_w), (ax >= key_x - half_lw) & (ax <= court_half_l + half_lw)),
    )

    # Rebound lane hash tick marks along outer key edges (authentic gym detail)
    for tick_x in (court_half_l - 1.75, court_half_l - 2.60, court_half_l - 3.45, court_half_l - 4.30):
        tick_cov = line_cov(
            np.abs(ax - tick_x),
            (ay >= key_half_w) & (ay <= key_half_w + 0.16),
        )
        lines = np.maximum(lines, tick_cov)

    # 5) Free-throw circle (solid outer half + classic dashed inner half!)
    ft_dx = ax - key_x
    ft_dist = np.sqrt(ft_dx * ft_dx + my * my)
    lines = np.maximum(lines, line_cov(np.abs(ft_dist - 1.75), ax <= key_x + half_lw))
    ft_ang = np.arctan2(my, ft_dx)
    ft_dash = (np.sin(ft_ang * 13.0) > 0.15) & (ax > key_x + 0.05)
    lines = np.maximum(lines, line_cov(np.abs(ft_dist - 1.75), ft_dash))

    # 6) 3-point arcs centered under ceiling hoops (ax = court_half_l - 1.35)
    hoop_ax = court_half_l - 1.35
    arc_r = 5.75
    corner_y = 5.55
    # Exact corner transition x where circle of radius arc_r meets y = corner_y
    join_dx = math.sqrt(max(0.01, arc_r * arc_r - corner_y * corner_y))
    join_ax = hoop_ax - join_dx
    hdist = np.sqrt((ax - hoop_ax) ** 2 + my ** 2)
    lines = np.maximum(lines, line_cov(np.abs(hdist - arc_r), (ax <= join_ax + 0.03) & (ay <= corner_y + 0.04)))
    lines = np.maximum(
        lines,
        line_cov(np.abs(ay - corner_y), (ax >= join_ax - 0.03) & (ax <= court_half_l + half_lw)),
    )

    # 7) Small restricted-area arc beneath hoop
    lines = np.maximum(lines, line_cov(np.abs(hdist - 1.15), ax <= hoop_ax + 0.02) * 0.90)

    # Paint lines warm crisp white (#F5F1E5) letting subtle wood grain show 6% through
    line_r, line_g, line_b = 0.96, 0.945, 0.90
    r = r * (1.0 - lines * 0.94) + line_r * (lines * 0.94)
    g = g * (1.0 - lines * 0.94) + line_g * (lines * 0.94)
    b = b * (1.0 - lines * 0.94) + line_b * (lines * 0.94)

    save_rgb(np.stack([r, g, b], axis=-1), "court_albedo.png")

    # --- Roughness Map (0.22 - 0.38 semi-gloss lacquer with organic scuff & plank shimmer) ---
    scuff_noise = tileable_fbm(h, w, base_fx=8, base_fy=6, octaves=4, persistence=0.55, seed=23)
    # Slightly higher wear around center court and both keys
    play_wear = (
        np.exp(-((ax - 7.5) ** 2 / 14.0 + (my ** 2) / 9.0)) * 0.045
        + np.exp(-(cx * cx / 16.0 + my * my / 12.0)) * 0.030
    )
    rough = (
        0.285
        + (h_gloss - 0.5) * 0.075       # plank-to-plank finish variation
        + wood_grain * 0.35              # grain micro-roughness
        + scuff_noise * 0.032            # soft shoe scuff patches
        + play_wear
    )
    rough = np.clip(rough, 0.22, 0.38)
    # Paint lines slightly smoother satin; recessed seams rougher
    rough = rough * (1.0 - lines * 0.14) + 0.245 * (lines * 0.14)
    rough = np.clip(rough + groove * 0.18, 0.22, 0.56)
    save_gray(rough, "court_roughness.png")

    # --- Normal Map (micro-bevel plank seams + slight plank tilt + fine oak grain) ---
    plank_tilt_h = (v_local - 0.5) * (h_tilt - 0.5) * 0.10
    height = (
        0.85
        - groove * 0.42
        + wood_grain * 0.32
        + plank_tilt_h
        + wash * 0.18
        + lines * 0.025
    )
    normal = height_to_normal(height, strength=2.6, wrap_x=False, wrap_y=False)
    save_rgb(normal, "court_normal.png")

    # --- AO Map (subtle bevel groove ambient occlusion) ---
    ao = np.clip(1.0 - groove * 0.22 + wash * 0.04, 0.72, 1.0)
    save_gray(ao, "court_ao.png")


# ---------------------------------------------------------------------------
# 2. Vintage Sage-Teal Wainscoting (1024x1024)
#    wall_sage_albedo.png, wall_sage_normal.png, wall_sage_roughness.png, wall_sage_ao.png
# ---------------------------------------------------------------------------

def make_wall_sage_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Architectural vertical acoustic/wood panels (16 clean panels per tile -> seamless in U!)
    panels = 16
    u_p = uu * panels
    p_idx = np.floor(u_p).astype(np.int32) % panels
    u_local = u_p - np.floor(u_p)

    # Subtle secondary narrow board rib inside each panel (gives classic Japanese gym wainscoting depth)
    u_sub = (uu * (panels * 2)) % 1.0

    # Per-panel tonal variation (periodic over panels)
    p_hash = np.sin(p_idx * 19.37 + 1.7) * 43758.5453
    p_hash = p_hash - np.floor(p_hash)
    p_var = (p_hash - 0.5) * 0.045

    # Hand-painted anime watercolor wash & fine vertical brush grain (tileable in U)
    wash = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=4, persistence=0.55, seed=111)
    v_brush = tileable_fbm(h, w, base_fx=32, base_fy=4, octaves=3, persistence=0.5, seed=119)
    fine_grain = tileable_value_noise(h, w, 128, 128, seed=127) * 2.0 - 1.0

    # Base sage-teal #648D83 -> (0.392, 0.553, 0.514)
    base_r, base_g, base_b = hex_to_rgb01("#648D83")

    # Gentle vertical anime ambient wash (slightly lighter mid-upper, soft grime/contact shade near bottom & top rail)
    bot_grime = smoothstep(0.70, 0.92, vv) * 0.085
    top_shadow = (1.0 - smoothstep(0.045, 0.13, vv)) * 0.065
    mid_lift = np.exp(-((vv - 0.36) ** 2) / 0.14) * 0.025

    delta = p_var + wash * 0.032 + v_brush * 0.015 + fine_grain * 0.007 + mid_lift - bot_grime - top_shadow
    r = np.clip(base_r + delta * 0.85, 0.10, 0.85)
    g = np.clip(base_g + delta * 1.00, 0.14, 0.90)
    b = np.clip(base_b + delta * 0.92, 0.14, 0.88)

    # Recessed primary vertical panel seams + subtle secondary groove
    dist_main = np.minimum(u_local, 1.0 - u_local)
    groove_main = 1.0 - smoothstep(0.014, 0.052, dist_main)

    dist_sub = np.minimum(u_sub, 1.0 - u_sub)
    groove_sub = (1.0 - smoothstep(0.012, 0.042, dist_sub)) * 0.38
    panel_groove = np.maximum(groove_main, groove_sub)

    # Horizontal acoustic seam line about 48% down (subtle architectural detail seen in Angles 2 & 3)
    h_seam = 1.0 - smoothstep(0.002, 0.0075, np.abs(vv - 0.48))

    # Mask grooves off top rail and baseboard
    in_body = smoothstep(0.048, 0.056, vv) * (1.0 - smoothstep(0.905, 0.915, vv))
    total_groove = np.maximum(panel_groove, h_seam * 0.65) * in_body

    r *= 1.0 - total_groove * 0.28
    g *= 1.0 - total_groove * 0.25
    b *= 1.0 - total_groove * 0.24

    # Darker wood/slate baseboard kickplate along bottom 8.5% (vv > 0.915)
    base_mask = smoothstep(0.910, 0.918, vv)
    base_grain = tileable_fbm(h, w, base_fx=8, base_fy=32, octaves=3, persistence=0.5, seed=133) * 0.022
    kb_r = 0.27 + base_grain
    kb_g = 0.355 + base_grain
    kb_b = 0.335 + base_grain * 0.9
    r = r * (1.0 - base_mask) + kb_r * base_mask
    g = g * (1.0 - base_mask) + kb_g * base_mask
    b = b * (1.0 - base_mask) + kb_b * base_mask

    # Subtle top baseboard bevel highlight line
    kb_lip = 1.0 - smoothstep(0.002, 0.009, np.abs(vv - 0.914))
    r = np.clip(r + kb_lip * 0.05, 0.0, 1.0)
    g = np.clip(g + kb_lip * 0.06, 0.0, 1.0)
    b = np.clip(b + kb_lip * 0.055, 0.0, 1.0)

    # Top horizontal chair-rail trim along top 4.8% (vv < 0.048)
    rail_mask = 1.0 - smoothstep(0.045, 0.052, vv)
    rl_r = 0.495 + base_grain * 0.8
    rl_g = 0.615 + base_grain * 0.8
    rl_b = 0.575 + base_grain * 0.8
    r = r * (1.0 - rail_mask) + rl_r * rail_mask
    g = g * (1.0 - rail_mask) + rl_g * rail_mask
    b = b * (1.0 - rail_mask) + rl_b * rail_mask

    # Crisp shadow crease right beneath top rail
    rail_crease = 1.0 - smoothstep(0.002, 0.011, np.abs(vv - 0.052))
    r *= 1.0 - rail_crease * 0.25
    g *= 1.0 - rail_crease * 0.24
    b *= 1.0 - rail_crease * 0.23

    save_rgb(np.stack([r, g, b], axis=-1), "wall_sage_albedo.png")

    # --- Normal Map ---
    height = (
        0.55
        - total_groove * 0.45
        + rail_mask * 0.28
        + base_mask * 0.24
        + v_brush * 0.06
        + fine_grain * 0.025
    )
    normal = height_to_normal(height, strength=3.4, wrap_x=True, wrap_y=False)
    save_rgb(normal, "wall_sage_normal.png")

    # --- Roughness Map (matte painted wood panels 0.64-0.78, satin trims 0.52) ---
    rough = (
        0.70
        + wash * 0.05
        + v_brush * 0.035
        + total_groove * 0.16
        - rail_mask * 0.14
        - base_mask * 0.12
    )
    save_gray(np.clip(rough, 0.46, 0.90), "wall_sage_roughness.png")

    # --- AO Map ---
    ao = np.clip(
        1.0
        - total_groove * 0.30
        - rail_crease * 0.28
        - smoothstep(0.84, 0.915, vv) * (1.0 - base_mask) * 0.12
        - (1.0 - smoothstep(0.052, 0.10, vv)) * (1.0 - rail_mask) * 0.12,
        0.58,
        1.0,
    )
    save_gray(ao, "wall_sage_ao.png")


# ---------------------------------------------------------------------------
# 3. Warm Cream Upper Plaster (1024x1024)
#    wall_cream_albedo.png, wall_cream_normal.png, wall_cream_roughness.png
# ---------------------------------------------------------------------------

def make_wall_cream_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Warm matte plaster #D0C8B0 -> (0.816, 0.784, 0.690)
    base_r, base_g, base_b = hex_to_rgb01("#D0C8B0")

    # Multi-scale painterly gouache plaster wash (seamless in U & V)
    wash = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=4, persistence=0.55, seed=211)
    trowel = tileable_fbm(h, w, base_fx=12, base_fy=8, octaves=3, persistence=0.52, seed=223)
    sand = tileable_value_noise(h, w, 256, 256, seed=229) * 2.0 - 1.0

    # Gentle upper cornice eave shading near top (vv -> 0) and slight warmth variation
    cornice_ao = (1.0 - smoothstep(0.0, 0.16, vv)) * 0.068
    bot_ao = smoothstep(0.90, 1.0, vv) * 0.032

    delta = wash * 0.032 + trowel * 0.018 + sand * 0.009 - cornice_ao - bot_ao
    warm_tint = wash * 0.012

    r = np.clip(base_r + delta + warm_tint, 0.25, 0.96)
    g = np.clip(base_g + delta + warm_tint * 0.5, 0.24, 0.94)
    b = np.clip(base_b + delta - warm_tint * 0.7, 0.20, 0.88)

    # Architectural plaster expansion panel control joints (4 vertical x 2 horizontal, seamless)
    ux = (uu * 4.0) % 1.0
    vy = (vv * 2.0) % 1.0
    gx = 1.0 - smoothstep(0.003, 0.011, np.minimum(ux, 1.0 - ux))
    gy = 1.0 - smoothstep(0.0025, 0.009, np.minimum(vy, 1.0 - vy))
    seam = np.maximum(gx, gy)

    # Soft warm-taupe architectural joint shadow
    r *= 1.0 - seam * 0.13
    g *= 1.0 - seam * 0.135
    b *= 1.0 - seam * 0.145

    save_rgb(np.stack([r, g, b], axis=-1), "wall_cream_albedo.png")

    # --- Normal Map (fine matte plaster texture + recessed control joints) ---
    height = 0.65 - seam * 0.38 + trowel * 0.10 + sand * 0.045
    normal = height_to_normal(height, strength=2.2, wrap_x=True, wrap_y=False)
    save_rgb(normal, "wall_cream_normal.png")

    # --- Roughness Map (matte chalky plaster 0.78 - 0.93) ---
    rough = 0.845 + wash * 0.045 + trowel * 0.03 + sand * 0.02 + seam * 0.06
    save_gray(np.clip(rough, 0.76, 0.95), "wall_cream_roughness.png")


# ---------------------------------------------------------------------------
# 4. Desaturated Slate-Blue Painted Steel (512x512)
#    steel_albedo.png, steel_roughness.png, steel_normal.png
# ---------------------------------------------------------------------------

def make_steel_pbr():
    w, h = 512, 512
    # Slate-blue structural steel #526B78 -> (0.322, 0.420, 0.471)
    base_r, base_g, base_b = hex_to_rgb01("#526B78")

    # Seamless painted industrial steel with brushstroke patina & subtle edge wear
    patina = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=4, persistence=0.55, seed=307)
    brush = tileable_fbm(h, w, base_fx=4, base_fy=24, octaves=3, persistence=0.52, seed=313)
    speck = tileable_value_noise(h, w, 128, 128, seed=317) * 2.0 - 1.0

    # Subtle weathered lighter sheen patches (painted steel patina)
    wear = smoothstep(0.35, 0.75, patina * 0.5 + 0.5) * 0.045

    delta = patina * 0.035 + brush * 0.022 + speck * 0.008 + wear
    r = np.clip(base_r + delta * 0.95, 0.10, 0.75)
    g = np.clip(base_g + delta * 1.00, 0.14, 0.80)
    b = np.clip(base_b + delta * 1.02, 0.18, 0.84)

    save_rgb(np.stack([r, g, b], axis=-1), "steel_albedo.png")

    # Matte-satin painted structural steel (0.40 - 0.58)
    rough = 0.49 - wear * 1.2 + patina * 0.055 + brush * 0.03 + speck * 0.015
    save_gray(np.clip(rough, 0.36, 0.64), "steel_roughness.png")

    # Subtle hand-brushed metal & paint orange-peel normal map
    height = 0.50 + brush * 0.18 + patina * 0.12 + speck * 0.07
    normal = height_to_normal(height, strength=1.8, wrap_x=True, wrap_y=True)
    save_rgb(normal, "steel_normal.png")


# ---------------------------------------------------------------------------
# 5. Warm Tan Timber Roof Decking (1024x1024)
#    roof_wood_albedo.png, roof_wood_normal.png, roof_wood_roughness.png, roof_wood_ao.png
# ---------------------------------------------------------------------------

def make_roof_wood_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Seamless tongue-and-groove wooden roof boards running along U
    planks = 26
    cols = 4
    v_p = vv * planks
    p_idx = np.floor(v_p).astype(np.int32) % planks
    v_local = v_p - np.floor(v_p)

    # Organic pseudo-random periodic stagger so tile wraps seamlessly with zero diagonal banding
    r_hash = np.sin(p_idx * 83.713 + 4.91) * 43758.5453
    col_shift = (r_hash - np.floor(r_hash)) * cols
    u_p = (uu * cols + col_shift) % cols
    c_idx = np.floor(u_p).astype(np.int32) % cols
    u_local = u_p - np.floor(u_p)

    h1 = np.sin(p_idx * 23.17 + c_idx * 59.41) * 43758.5453
    h1 = h1 - np.floor(h1)
    h2 = np.sin(p_idx * 41.73 + c_idx * 17.29) * 43758.5453
    h2 = h2 - np.floor(h2)

    # Seamless wood grain & watercolor wash
    grain_noise = tileable_fbm(h, w, base_fx=6, base_fy=48, octaves=3, persistence=0.55, seed=401)
    wash = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=3, persistence=0.5, seed=409)
    fine_grain = np.sin(v_local * (12.0 + h2 * 10.0) + grain_noise * 3.0) * 0.018

    # Base warm tan timber #AC9471 -> (0.675, 0.580, 0.443)
    base_r, base_g, base_b = hex_to_rgb01("#AC9471")
    tone = (h1 - 0.5) * 0.11 + fine_grain + grain_noise * 0.028 + wash * 0.025
    warm = (h2 - 0.5) * 0.032

    r = np.clip(base_r + tone * 1.02 + warm, 0.22, 0.90)
    g = np.clip(base_g + tone * 0.94 + warm * 0.4, 0.18, 0.85)
    b = np.clip(base_b + tone * 0.80 - warm * 0.5, 0.14, 0.76)

    # Crisp tongue-and-groove V-channels
    dist_v = np.minimum(v_local, 1.0 - v_local)
    dist_u = np.minimum(u_local, 1.0 - u_local)
    groove_v = 1.0 - smoothstep(0.018, 0.092, dist_v)
    groove_u = 1.0 - smoothstep(0.003, 0.016, dist_u)
    groove = np.maximum(groove_v, groove_u * 0.82)

    r *= 1.0 - groove * 0.36
    g *= 1.0 - groove * 0.37
    b *= 1.0 - groove * 0.39

    save_rgb(np.stack([r, g, b], axis=-1), "roof_wood_albedo.png")

    # --- Normal Map (strong crisp tongue-and-groove boards) ---
    height = 0.80 - groove * 0.55 + grain_noise * 0.12 + fine_grain * 1.8
    normal = height_to_normal(height, strength=3.6, wrap_x=True, wrap_y=True)
    save_rgb(normal, "roof_wood_normal.png")

    # --- Roughness Map (natural matte ceiling timber 0.64 - 0.86) ---
    rough = 0.72 + (h2 - 0.5) * 0.07 + grain_noise * 0.04 + groove * 0.16
    save_gray(np.clip(rough, 0.60, 0.92), "roof_wood_roughness.png")

    # --- AO Map ---
    ao = np.clip(1.0 - groove * 0.34 + wash * 0.03, 0.60, 1.0)
    save_gray(ao, "roof_wood_ao.png")


# ---------------------------------------------------------------------------
# 6. Burgundy Velvet Stage Curtain (1024x1024)
#    curtain_albedo.png, curtain_normal.png, curtain_roughness.png
# ---------------------------------------------------------------------------

def make_stage_curtain_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Seamless multi-harmonic organic auditorium velvet pleats along U (10 main folds)
    # Slight vertical gravity drift makes folds feel naturally draped
    sway = np.sin(vv * math.pi) * 0.008 * np.sin(uu * math.tau * 3.0)
    u_w = uu + sway
    fold_primary = np.sin(u_w * math.tau * 10.0) * 0.55
    fold_secondary = np.sin(u_w * math.tau * 20.0 + 0.9) * 0.22
    fold_asymm = np.cos(u_w * math.tau * 5.0 - 0.4) * 0.15
    # Extra tight gathering tension folds near top curtain rod (vv < 0.12)
    top_gather = (1.0 - smoothstep(0.0, 0.14, vv)) * np.sin(uu * math.tau * 30.0) * 0.24

    fold_h = fold_primary + fold_secondary + fold_asymm + top_gather
    # Normalize fold height to [0, 1]
    fold_01 = (fold_h - fold_h.min()) / (fold_h.max() - fold_h.min() + 1e-8)

    # Woven velvet cloth micro-texture (seamless)
    velvet_nap = tileable_fbm(h, w, base_fx=16, base_fy=16, octaves=3, persistence=0.55, seed=503)
    weave_u = np.sin(uu * math.tau * 180.0) * 0.5 + 0.5
    weave_v = np.sin(vv * math.tau * 180.0) * 0.5 + 0.5
    weave = (weave_u * 0.5 + weave_v * 0.5 - 0.5) * 0.045

    # Base deep burgundy velvet #753F42 -> (0.459, 0.247, 0.259)
    base_r, base_g, base_b = hex_to_rgb01("#753F42")

    # Rich shadow valleys + velvety highlight lift on pleat shoulders
    shade = 0.52 + fold_01 * 0.62 + (fold_01 ** 2) * 0.10 + velvet_nap * 0.055 + weave
    # Subtle vertical darkening near top valance shadow and bottom floor hem
    vert_ao = 1.0 - (1.0 - smoothstep(0.0, 0.10, vv)) * 0.14 - smoothstep(0.88, 1.0, vv) * 0.10
    shade *= vert_ao

    r = np.clip(base_r * shade * 1.04, 0.07, 0.72)
    g = np.clip(base_g * shade * 0.94, 0.03, 0.42)
    b = np.clip(base_b * shade * 0.98, 0.04, 0.44)

    # Subtle warm antique gold bottom hem trim (0.935 < vv < 0.968) with woven stripe
    hem_band = smoothstep(0.932, 0.938, vv) * (1.0 - smoothstep(0.964, 0.970, vv))
    hem_pin = (
        (1.0 - smoothstep(0.001, 0.004, np.abs(vv - 0.942)))
        + (1.0 - smoothstep(0.001, 0.004, np.abs(vv - 0.960)))
    ) * 0.35
    gold_r = 0.68 * (0.62 + fold_01 * 0.48)
    gold_g = 0.53 * (0.62 + fold_01 * 0.48)
    gold_b = 0.28 * (0.62 + fold_01 * 0.48)
    r = r * (1.0 - hem_band) + np.clip(gold_r * (1.0 - hem_pin), 0.1, 0.9) * hem_band
    g = g * (1.0 - hem_band) + np.clip(gold_g * (1.0 - hem_pin), 0.1, 0.8) * hem_band
    b = b * (1.0 - hem_band) + np.clip(gold_b * (1.0 - hem_pin), 0.05, 0.6) * hem_band

    save_rgb(np.stack([r, g, b], axis=-1), "curtain_albedo.png")

    # --- Normal Map (strong smooth drapery pleats + subtle velvet weave) ---
    height = fold_01 * 0.92 + velvet_nap * 0.04 + weave * 0.25 + hem_band * 0.04
    normal = height_to_normal(height, strength=6.5, wrap_x=True, wrap_y=False)
    save_rgb(normal, "curtain_normal.png")

    # --- Roughness Map (plush velvet matte 0.80 - 0.94; gold trim satin 0.58) ---
    rough = 0.87 - (fold_01 ** 2) * 0.06 + velvet_nap * 0.035 - hem_band * 0.28
    save_gray(np.clip(rough, 0.52, 0.96), "curtain_roughness.png")


# ---------------------------------------------------------------------------
# 7. Natural Wrinkled Cloth '全国制霸' Banner (1024x320)
#    banner_zenkoku_albedo.png, banner_zenkoku_normal.png, banner_zenkoku_roughness.png
# ---------------------------------------------------------------------------

def make_banner_zenkoku_pbr():
    w, h = 1024, 320
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # --- Organic Cloth Fold Heightfield (hung from top corners & tie-points) ---
    # Soft billowing wave folds + diagonal tension creases from top tie grommets
    wave = (
        np.sin(uu * 15.0 + vv * 1.4) * 0.30
        + np.sin(uu * 7.2 - vv * 0.8 + 0.6) * 0.26
        + np.sin(uu * 29.0 + vv * 2.6) * 0.12
    )
    # Catenary slight sag across middle
    sag = np.sin(uu * math.pi) * np.sin(vv * math.pi) * 0.22

    # Diagonal tension creases radiating from top tie points (u = 0.03, 0.26, 0.50, 0.74, 0.97)
    tie_creases = np.zeros_like(uu, dtype=np.float32)
    for tx in (0.03, 0.26, 0.50, 0.74, 0.97):
        dx = (uu - tx) * (w / h)  # aspect-corrected
        dy = vv + 0.04
        dist = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        crease = np.sin(ang * 9.0 + tx * 5.0) * np.exp(-dist * 1.8) * 0.24
        tie_creases += crease

    # Organic cloth crumple fBm
    crumple = tileable_fbm(h, w, base_fx=6, base_fy=3, octaves=4, persistence=0.52, seed=601) * 0.26

    # Woven canvas micro-grain
    weave_x = np.sin(uu * w * 1.6) * 0.5 + 0.5
    weave_y = np.sin(vv * h * 1.6) * 0.5 + 0.5
    canvas_weave = (weave_x * 0.5 + weave_y * 0.5 - 0.5) * 0.045

    # Folded stitched border hem ridge (16px wide around perimeter)
    bx = np.minimum(uu * w, (1.0 - uu) * w)
    by = np.minimum(vv * h, (1.0 - vv) * h)
    border_dist = np.minimum(bx, by)
    hem_ridge = 1.0 - smoothstep(13.0, 17.5, border_dist)

    cloth_macro = 0.5 + (wave + sag + tie_creases + crumple) * 0.35 + hem_ridge * 0.08
    cloth_macro = (cloth_macro - cloth_macro.min()) / (cloth_macro.max() - cloth_macro.min() + 1e-8)

    cloth_h = cloth_macro + canvas_weave
    cloth_h = (cloth_h - cloth_h.min()) / (cloth_h.max() - cloth_h.min() + 1e-8)

    # --- Warm Off-White Woven Cotton Cloth Albedo ---
    # Warm off-white #EDE7D9 with gentle fold shading
    fold_shade = 0.90 + cloth_h * 0.14 + canvas_weave * 0.45
    # Slight soft darkening near stitched hem seam
    hem_line = 1.0 - smoothstep(1.2, 3.2, np.abs(border_dist - 15.0))
    fold_shade *= 1.0 - hem_line * 0.08

    base_r = np.clip(0.925 * fold_shade, 0.72, 0.98)
    base_g = np.clip(0.902 * fold_shade, 0.70, 0.96)
    base_b = np.clip(0.848 * fold_shade, 0.65, 0.92)

    img = Image.fromarray(
        np.clip(np.stack([base_r, base_g, base_b], axis=-1) * 255.0, 0, 255).astype(np.uint8),
        mode="RGB",
    )
    draw = ImageDraw.Draw(img)

    # Subtle hand-stitched dashed hem thread around all 4 edges
    stitch_col = (145, 138, 124)
    for x in range(16, w - 16, 12):
        draw.line([(x, 15), (min(x + 6, w - 16), 15)], fill=stitch_col, width=1)
        draw.line([(x, h - 16), (min(x + 6, w - 16), h - 16)], fill=stitch_col, width=1)
    for y in range(16, h - 16, 12):
        draw.line([(15, y), (15, min(y + 6, h - 16))], fill=stitch_col, width=1)
        draw.line([(w - 16, y), (w - 16, min(y + 6, h - 16))], fill=stitch_col, width=1)

    # Subtle anime outer cloth edge framing
    draw.rectangle([3, 3, w - 4, h - 4], outline=(118, 112, 102), width=2)

    # Small brass/canvas tie grommets at top tie points & bottom corners
    for gx, gy in [(26, 22), (266, 20), (512, 20), (758, 20), (w - 27, 22), (26, h - 23), (w - 27, h - 23)]:
        draw.ellipse([gx - 7, gy - 7, gx + 7, gy + 7], fill=(162, 152, 134), outline=(102, 95, 84), width=2)
        draw.ellipse([gx - 3, gy - 3, gx + 3, gy + 3], fill=(78, 74, 68))

    # --- Authentic Bold Hand-Brushed Kanji Calligraphy: 全国制霸 ---
    font_candidates = [
        r"C:\Windows\Fonts\STXINGKA.TTF",
        r"C:\Windows\Fonts\STKAITI.TTF",
        r"C:\Windows\Fonts\simkai.ttf",
        r"C:\Windows\Fonts\simhei.ttf",
    ]
    font = find_font(font_candidates, 224)

    # Render calligraphy onto an alpha mask first so we can blend with organic sumi-ink & cloth weave
    ink_layer = Image.new("L", (w, h), 0)
    ink_draw = ImageDraw.Draw(ink_layer)
    text = "全国制霸"
    char_xs = [148, 386, 632, 874]
    for ch, cx in zip(text, char_xs):
        bbox = ink_draw.textbbox((0, 0), ch, font=font)
        cw = bbox[2] - bbox[0]
        ch_h = bbox[3] - bbox[1]
        tx = cx - cw / 2.0 - bbox[0]
        ty = h / 2.0 - ch_h / 2.0 - bbox[1] - 3
        # Bold hand-brushed ink weight (multi-offset stroke)
        for dx, dy in [(-2.5, 0), (2.5, 0), (0, -2.5), (0, 2.5), (-1.5, -1.5), (1.5, 1.5), (0, 0)]:
            ink_draw.text((tx + dx, ty + dy), ch, font=font, fill=255)

    # Subtle ink soak blur + cloth-fiber modulation for hand-brushed authenticity
    ink_soft = ink_layer.filter(ImageFilter.GaussianBlur(radius=0.8))
    ink_mask = np.asarray(ink_soft, dtype=np.float32) / 255.0

    # Slight dry-brush / cloth-weave variation inside ink strokes
    dry_brush = tileable_fbm(h, w, base_fx=16, base_fy=8, octaves=3, persistence=0.55, seed=619)
    ink_density = np.clip(ink_mask * (0.94 + dry_brush * 0.08 + canvas_weave * 0.8), 0.0, 0.96)

    # Gently warp ink by the SMOOTH macroscopic cloth folds using bilinear sampling (zero pixelation!)
    shift_x = np.gradient(cloth_macro, axis=1) * 32.0
    shift_y = np.gradient(cloth_macro, axis=0) * 26.0
    grid_y, grid_x = np.indices((h, w), dtype=np.float32)
    fx = np.clip(grid_x + shift_x, 0.0, float(w - 1.001))
    fy = np.clip(grid_y + shift_y, 0.0, float(h - 1.001))
    x0 = np.floor(fx).astype(np.int32)
    y0 = np.floor(fy).astype(np.int32)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)
    wx = fx - x0
    wy = fy - y0
    ink_warped = (
        ink_density[y0, x0] * (1.0 - wx) * (1.0 - wy)
        + ink_density[y0, x1] * wx * (1.0 - wy)
        + ink_density[y1, x0] * (1.0 - wx) * wy
        + ink_density[y1, x1] * wx * wy
    )

    # Composite warm sumi-black ink (#1D1C1A modulated by cloth fold lighting!) onto banner
    banner_rgb = np.asarray(img, dtype=np.float32) / 255.0
    ink_r = 0.115 * (0.82 + cloth_h * 0.28)
    ink_g = 0.110 * (0.82 + cloth_h * 0.28)
    ink_b = 0.104 * (0.82 + cloth_h * 0.28)

    out_r = banner_rgb[:, :, 0] * (1.0 - ink_warped) + ink_r * ink_warped
    out_g = banner_rgb[:, :, 1] * (1.0 - ink_warped) + ink_g * ink_warped
    out_b = banner_rgb[:, :, 2] * (1.0 - ink_warped) + ink_b * ink_warped

    save_rgb(np.stack([out_r, out_g, out_b], axis=-1), "banner_zenkoku_albedo.png")

    # --- Normal Map (natural soft cloth wrinkles + woven linen + stitched hem) ---
    normal = height_to_normal(cloth_h, strength=5.2, wrap_x=False, wrap_y=False)
    save_rgb(normal, "banner_zenkoku_normal.png")

    # --- Roughness Map (matte canvas 0.86 - 0.94, ink slightly smoother 0.78) ---
    rough = 0.89 + canvas_weave * 0.6 - ink_warped * 0.10
    save_gray(np.clip(rough, 0.74, 0.96), "banner_zenkoku_roughness.png")


# ---------------------------------------------------------------------------
# 8. Soft Exterior Window Backdrop (1024x1024)
#    window_exterior_sky.png
#    Seen OUTSIDE real recessed 3D windows (NO fake mullions, balanced luminance!)
# ---------------------------------------------------------------------------

def make_window_exterior_sky():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Balanced pastel Japanese afternoon sky (top muted azure -> warm cream horizon)
    # Deliberately muted & balanced luminance (max ~0.92, NEVER clipped white!)
    t_sky = smoothstep(0.0, 0.72, vv)
    # Top sky #98BDD5 -> Mid #C2D9E3 -> Horizon #EAE0C7
    sky_r = 0.595 + (0.915 - 0.595) * (t_sky ** 1.15)
    sky_g = 0.740 + (0.878 - 0.740) * (t_sky ** 0.95)
    sky_b = 0.835 + (0.780 - 0.835) * (t_sky ** 1.35)

    # Subtle watercolor sky wash
    sky_wash = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=3, persistence=0.5, seed=701) * 0.022
    sky_r = np.clip(sky_r + sky_wash, 0.45, 0.93)
    sky_g = np.clip(sky_g + sky_wash * 0.9, 0.55, 0.91)
    sky_b = np.clip(sky_b + sky_wash * 0.7, 0.55, 0.90)

    # Hand-painted 90s anime cumulus clouds (warm sunlit tops, cool soft lavender-blue bellies)
    c_noise = tileable_fbm(h, w, base_fx=3, base_fy=4, octaves=4, persistence=0.55, seed=719)
    c_detail = tileable_fbm(h, w, base_fx=8, base_fy=10, octaves=3, persistence=0.5, seed=727)
    cloud_band = np.exp(-((vv - 0.36) ** 2) / 0.042) + 0.65 * np.exp(-((vv - 0.22) ** 2) / 0.024)
    cloud_raw = (c_noise * 0.65 + c_detail * 0.35 + 0.22) * cloud_band
    cloud_alpha = smoothstep(0.24, 0.56, cloud_raw) * (1.0 - smoothstep(0.58, 0.72, vv))

    # Cloud shading: sunlit upper warm cream (#F2ECDE), shaded lower cool blue-grey (#B6C5D4)
    cloud_lit = smoothstep(0.52, 0.18, vv + c_detail * 0.08)
    cl_r = 0.72 + cloud_lit * 0.21
    cl_g = 0.77 + cloud_lit * 0.14
    cl_b = 0.83 + cloud_lit * 0.04

    r = sky_r * (1.0 - cloud_alpha * 0.88) + cl_r * (cloud_alpha * 0.88)
    g = sky_g * (1.0 - cloud_alpha * 0.88) + cl_g * (cloud_alpha * 0.88)
    b = sky_b * (1.0 - cloud_alpha * 0.88) + cl_b * (cloud_alpha * 0.88)

    img = Image.fromarray(
        np.clip(np.stack([r, g, b], axis=-1) * 255.0, 0, 255).astype(np.uint8),
        mode="RGB",
    )
    draw = ImageDraw.Draw(img)

    # Distant hazy hillside & faint Japanese school roof silhouette near horizon (y = 630..740)
    rng = np.random.default_rng(733)
    hill_pts = [(0, h)]
    for x in range(0, w + 16, 16):
        hy = 655 + math.sin(x * 0.0065) * 24 + math.sin(x * 0.019 + 1.2) * 11
        hill_pts.append((x, hy))
    hill_pts.append((w, h))
    draw.polygon(hill_pts, fill=(176, 194, 186))

    # Solid wooded understory base along bottom so no sky/hill gaps peek underneath foliage
    base_tree_pts = [(0, h)]
    for x in range(0, w + 16, 16):
        ty = 775 + math.sin(x * 0.014 + 0.5) * 26 + math.cos(x * 0.031) * 14
        base_tree_pts.append((x, ty))
    base_tree_pts.append((w, h))
    draw.polygon(base_tree_pts, fill=(92, 122, 90))

    # Layered sunlit Japanese campus leafy trees in lower 38% (painterly watercolor foliage dabs!)
    tree_layers = [
        # (y_center_range, rad_range, count, base_color_rgb)
        ((670, 770), (26, 62), 68, (144, 170, 130)),   # distant sunlit olive-sage crown tops
        ((720, 860), (22, 54), 110, (118, 149, 108)),  # mid-ground dense leafy campus canopy
        ((800, 1035), (26, 66), 120, (88, 118, 86)),   # rich shaded lower canopy all the way to bottom
        ((690, 855), (12, 30), 115, (168, 190, 134)),  # warm afternoon sunlit leaf-cluster highlights
        ((755, 960), (14, 34), 80, (74, 102, 74)),     # deep leafy shadow pockets for painterly depth
    ]
    for (y_min, y_max), (r_min, r_max), count, (cr, cg, cb) in tree_layers:
        for _ in range(count):
            cx = int(rng.integers(-40, w + 40))
            cy = int(rng.integers(y_min, y_max))
            rad_x = int(rng.integers(r_min, r_max))
            rad_y = int(rad_x * rng.uniform(0.68, 1.08))
            jitter = int(rng.integers(-12, 13))
            col = (
                int(np.clip(cr + jitter, 52, 222)),
                int(np.clip(cg + jitter, 68, 226)),
                int(np.clip(cb + int(jitter * 0.7), 54, 208)),
            )
            draw.ellipse([cx - rad_x, cy - rad_y, cx + rad_x, cy + rad_y], fill=col)

    # Gentle watercolor blur + subtle paper grain for authentic 90s anime backdrop depth-of-field
    img = img.filter(ImageFilter.GaussianBlur(radius=4.0))

    # Blend subtle warm sunlit afternoon haze over lower trees so they sit harmoniously behind glass
    arr = np.asarray(img, dtype=np.float32) / 255.0
    paper = watercolor_paper_grain(h, w, seed=757) * 0.015
    haze = smoothstep(0.42, 0.95, vv) * 0.14
    arr[:, :, 0] = np.clip(arr[:, :, 0] * (1.0 - haze) + 0.91 * haze + paper, 0.24, 0.92)
    arr[:, :, 1] = np.clip(arr[:, :, 1] * (1.0 - haze) + 0.89 * haze + paper, 0.28, 0.91)
    arr[:, :, 2] = np.clip(arr[:, :, 2] * (1.0 - haze) + 0.80 * haze + paper * 0.8, 0.26, 0.89)

    save_rgb(arr, "window_exterior_sky.png")


# ---------------------------------------------------------------------------
# 9A. Japanese Gym Digital Scoreboard (1024x384)
#     scoreboard_albedo.png, scoreboard_roughness.png, scoreboard_normal.png
# ---------------------------------------------------------------------------

def draw_7seg_digit(draw: ImageDraw.ImageDraw, x: int, y: int, dw: int, dh: int, digit: str, lit_col, dim_col):
    """Draw a crisp 7-segment LED digit with realistic unlit segment ghosting."""
    t = max(4, dw // 6)
    m = t // 2
    # Segment map: a=top, b=top-right, c=bot-right, d=bot, e=bot-left, f=top-left, g=mid
    segs = {
        "0": "abcdef",
        "1": "bc",
        "2": "abged",
        "3": "abgcd",
        "4": "fgbc",
        "5": "afgcd",
        "6": "afgecd",
        "7": "abc",
        "8": "abcdefg",
        "9": "abfgcd",
        " ": "",
    }.get(digit, "")

    boxes = {
        "a": [x + t, y, x + dw - t, y + t],
        "b": [x + dw - t, y + t, x + dw, y + dh // 2 - m],
        "c": [x + dw - t, y + dh // 2 + m, x + dw, y + dh - t],
        "d": [x + t, y + dh - t, x + dw - t, y + dh],
        "e": [x, y + dh // 2 + m, x + t, y + dh - t],
        "f": [x, y + t, x + t, y + dh // 2 - m],
        "g": [x + t, y + dh // 2 - m, x + dw - t, y + dh // 2 + m],
    }
    for key, rect in boxes.items():
        col = lit_col if key in segs else dim_col
        draw.rounded_rectangle(rect, radius=max(1, t // 3), fill=col)


def make_scoreboard_pbr():
    w, h = 1024, 384
    # Dark charcoal-slate painted metal casing (#2E383B) with subtle texture
    noise = tileable_fbm(h, w, base_fx=8, base_fy=4, octaves=3, persistence=0.5, seed=809)
    r = np.clip(0.185 + noise * 0.015, 0.08, 0.35)
    g = np.clip(0.222 + noise * 0.016, 0.10, 0.38)
    b = np.clip(0.232 + noise * 0.016, 0.11, 0.40)

    img = Image.fromarray(
        np.clip(np.stack([r, g, b], axis=-1) * 255.0, 0, 255).astype(np.uint8),
        mode="RGB",
    )
    draw = ImageDraw.Draw(img)

    # Outer metal bezel frame & inner recess lip
    draw.rectangle([0, 0, w - 1, h - 1], outline=(24, 30, 32), width=10)
    draw.rectangle([12, 12, w - 13, h - 13], outline=(78, 92, 95), width=3)
    draw.rectangle([18, 18, w - 19, h - 19], outline=(32, 39, 41), width=2)

    # Subtle corner mounting screws
    for sx, sy in [(28, 28), (w - 29, 28), (28, h - 29), (w - 29, h - 29)]:
        draw.ellipse([sx - 5, sy - 5, sx + 5, sy + 5], fill=(82, 94, 96), outline=(22, 26, 28), width=1)

    # Recessed LED glass display panels (Home | Clock & Period | Guest)
    panels = [
        (54, 78, 322, 266),   # Left score window
        (368, 66, 656, 212),  # Center game clock window
        (702, 78, 970, 266),  # Right score window
        (468, 242, 556, 336), # Center period window
    ]
    for rect in panels:
        draw.rounded_rectangle(rect, radius=6, fill=(18, 24, 25), outline=(66, 78, 80), width=3)

    # Small team foul / timeout indicator bars below left & right scores
    for bx0 in (74, 722):
        for i in range(5):
            cx = bx0 + i * 48
            lit = (212, 118, 52) if i < 3 else (36, 42, 42)
            draw.rounded_rectangle([cx, 294, cx + 32, 320], radius=4, fill=lit, outline=(62, 72, 74), width=2)

    # Crisp muted silk-screen labels
    label_font = find_font([r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\simhei.ttf"], 26)
    small_font = find_font([r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf"], 18)
    label_col = (196, 204, 198)

    for txt, cx, cy, fnt in [
        ("HOME", 188, 46, label_font),
        ("TIME", 512, 42, label_font),
        ("GUEST", 836, 46, label_font),
        ("PERIOD", 512, 224, small_font),
        ("FOULS", 188, 344, small_font),
        ("FOULS", 836, 344, small_font),
    ]:
        bb = draw.textbbox((0, 0), txt, font=fnt)
        draw.text((cx - (bb[2] - bb[0]) / 2, cy - (bb[3] - bb[1]) / 2), txt, font=fnt, fill=label_col)

    # Warm retro anime amber-orange 7-segment digits (natural balanced brightness, not neon!)
    amber_score = (218, 128, 54)
    amber_clock = (226, 178, 78)
    dim_seg = (30, 37, 38)

    # Left Score: 68
    draw_7seg_digit(draw, 88, 102, 84, 138, "6", amber_score, dim_seg)
    draw_7seg_digit(draw, 202, 102, 84, 138, "8", amber_score, dim_seg)
    # Right Score: 64
    draw_7seg_digit(draw, 736, 102, 84, 138, "6", amber_score, dim_seg)
    draw_7seg_digit(draw, 850, 102, 84, 138, "4", amber_score, dim_seg)
    # Center Clock: 04:25
    draw_7seg_digit(draw, 388, 86, 52, 102, "0", amber_clock, dim_seg)
    draw_7seg_digit(draw, 448, 86, 52, 102, "4", amber_clock, dim_seg)
    draw.ellipse([507, 115, 517, 125], fill=amber_clock)
    draw.ellipse([507, 148, 517, 158], fill=amber_clock)
    draw_7seg_digit(draw, 524, 86, 52, 102, "2", amber_clock, dim_seg)
    draw_7seg_digit(draw, 584, 86, 52, 102, "5", amber_clock, dim_seg)
    # Period: 4
    draw_7seg_digit(draw, 492, 256, 40, 66, "4", amber_score, dim_seg)

    save_pil(img, "scoreboard_albedo.png")

    # Roughness & Normal for scoreboard (glossy dark glass displays, matte painted steel housing)
    rough = np.full((h, w), 0.56, dtype=np.float32) + noise * 0.04
    height = np.full((h, w), 0.72, dtype=np.float32) + noise * 0.03
    for x0, y0, x1, y1 in panels:
        rough[y0:y1, x0:x1] = 0.16
        height[y0:y1, x0:x1] = 0.35
    save_gray(np.clip(rough, 0.12, 0.75), "scoreboard_roughness.png")
    save_rgb(height_to_normal(height, strength=3.0, wrap_x=False, wrap_y=False), "scoreboard_normal.png")


# ---------------------------------------------------------------------------
# 9B. Classic Round Japanese School Gym Wall Clock (512x512)
#     clock_face.png
# ---------------------------------------------------------------------------

def make_clock_face():
    # Render at 2x supersampling (1024x1024) and downsample to 512x512 for crisp anti-aliased lines
    size = 1024
    cx = cy = size / 2.0
    yy, xx = np.indices((size, size), dtype=np.float32)
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (size / 2.0)

    # Warm off-white dial #EFECE2 with subtle anime inner bezel shadow & paper grain
    grain = tileable_value_noise(size, size, 64, 64, seed=907) * 0.015
    dial_shade = 1.0 - smoothstep(0.74, 0.94, dist) * 0.10 + grain
    r = np.clip(0.935 * dial_shade, 0.0, 0.98)
    g = np.clip(0.922 * dial_shade, 0.0, 0.97)
    b = np.clip(0.882 * dial_shade, 0.0, 0.95)

    img = Image.fromarray(
        np.clip(np.stack([r, g, b], axis=-1) * 255.0, 0, 255).astype(np.uint8),
        mode="RGB",
    )
    draw = ImageDraw.Draw(img)

    # Outer metallic sage-grey bezel ring
    draw.ellipse([8, 8, size - 9, size - 9], outline=(72, 82, 82), width=32)
    draw.ellipse([36, 36, size - 37, size - 37], outline=(146, 154, 150), width=8)
    draw.ellipse([44, 44, size - 45, size - 45], outline=(48, 52, 52), width=4)

    # 60 minute & 12 hour tick marks
    for m in range(60):
        ang = math.radians(m * 6.0 - 90.0)
        is_hour = (m % 5 == 0)
        r_out = 436.0
        r_in = 396.0 if is_hour else 416.0
        lw = 10 if is_hour else 4
        x0, y0 = cx + math.cos(ang) * r_in, cy + math.sin(ang) * r_in
        x1, y1 = cx + math.cos(ang) * r_out, cy + math.sin(ang) * r_out
        draw.line([(x0, y0), (x1, y1)], fill=(34, 34, 34), width=lw)

    # Classic crisp black Arabic numerals 1..12
    num_font = find_font([r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf"], 76)
    for hr in range(1, 13):
        ang = math.radians(hr * 30.0 - 90.0)
        nr = 330.0
        nx = cx + math.cos(ang) * nr
        ny = cy + math.sin(ang) * nr
        txt = str(hr)
        bb = draw.textbbox((0, 0), txt, font=num_font)
        tw = bb[2] - bb[0]
        th = bb[3] - bb[1]
        draw.text((nx - tw / 2.0 - bb[0], ny - th / 2.0 - bb[1]), txt, font=num_font, fill=(28, 28, 28))

    # Subtle classic Japanese quartz logo mark below 12
    brand_font = find_font([r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\segoeui.ttf"], 26)
    bb = draw.textbbox((0, 0), "QUARTZ", font=brand_font)
    draw.text((cx - (bb[2] - bb[0]) / 2.0, cy - 172), "QUARTZ", font=brand_font, fill=(92, 92, 88))

    # Clock hands set to 4:10 (golden afternoon basketball practice!)
    def draw_hand(angle_deg: float, length: float, tail: float, width: int, color):
        rad = math.radians(angle_deg - 90.0)
        x0 = cx - math.cos(rad) * tail
        y0 = cy - math.sin(rad) * tail
        x1 = cx + math.cos(rad) * length
        y1 = cy + math.sin(rad) * length
        draw.line([(x0, y0), (x1, y1)], fill=color, width=width)

    # Hour hand: 4:10 -> 125 deg
    draw_hand(125.0, 236.0, 44.0, 22, (26, 26, 26))
    # Minute hand: 10 min -> 60 deg
    draw_hand(60.0, 348.0, 56.0, 14, (26, 26, 26))
    # Second hand: 38 sec -> 228 deg (muted crimson)
    draw_hand(228.0, 372.0, 72.0, 6, (168, 48, 44))

    # Center brass/steel cap
    draw.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=(42, 42, 42), outline=(170, 162, 138), width=4)
    draw.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=(185, 176, 146))

    img = img.resize((512, 512), Image.Resampling.LANCZOS)
    save_pil(img, "clock_face.png")


# ---------------------------------------------------------------------------
# 9C. Framed School Motto Calligraphy Plaque (512x512)
#     stage_scroll.png
# ---------------------------------------------------------------------------

def make_stage_scroll():
    w, h = 512, 512
    # Warm aged washi paper background with handmade fibers
    paper_n = tileable_fbm(h, w, base_fx=6, base_fy=6, octaves=4, persistence=0.55, seed=941)
    fibers = tileable_fbm(h, w, base_fx=24, base_fy=6, octaves=2, persistence=0.5, seed=947)
    pr = np.clip(0.915 + paper_n * 0.025 + fibers * 0.012, 0.78, 0.96)
    pg = np.clip(0.885 + paper_n * 0.024 + fibers * 0.012, 0.75, 0.94)
    pb = np.clip(0.808 + paper_n * 0.022 + fibers * 0.010, 0.68, 0.89)

    img = Image.fromarray(
        np.clip(np.stack([pr, pg, pb], axis=-1) * 255.0, 0, 255).astype(np.uint8),
        mode="RGB",
    )
    draw = ImageDraw.Draw(img)

    # Dark walnut wood outer frame with subtle beveled gold inner fillet & cream mat
    draw.rectangle([0, 0, w - 1, h - 1], outline=(62, 44, 32), width=26)
    draw.rectangle([8, 8, w - 9, h - 9], outline=(98, 72, 52), width=4)
    draw.rectangle([26, 26, w - 27, h - 27], outline=(42, 30, 22), width=3)
    # Inner warm cream mat border
    draw.rectangle([29, 29, w - 30, h - 30], outline=(212, 204, 184), width=24)
    # Delicate muted antique gold inner fillet line
    draw.rectangle([52, 52, w - 53, h - 53], outline=(162, 134, 82), width=3)
    draw.rectangle([56, 56, w - 57, h - 57], outline=(112, 98, 78), width=1)

    # Traditional high school gym motto: 质实刚健 (all glyphs verified in STXINGKA.TTF, 2x2 vertical columns right-to-left)
    font = find_font(
        [
            r"C:\Windows\Fonts\STXINGKA.TTF",
            r"C:\Windows\Fonts\STKAITI.TTF",
            r"C:\Windows\Fonts\simkai.ttf",
        ],
        136,
    )
    # Right column (top -> bottom): 质, 实 | Left column (top -> bottom): 刚, 健
    chars = [
        ("质", 336, 168),
        ("实", 336, 332),
        ("刚", 178, 168),
        ("健", 178, 332),
    ]
    for ch, cx, cy in chars:
        bb = draw.textbbox((0, 0), ch, font=font)
        cw = bb[2] - bb[0]
        ch_h = bb[3] - bb[1]
        tx = cx - cw / 2.0 - bb[0]
        ty = cy - ch_h / 2.0 - bb[1]
        for dx, dy in [(-1.5, 0), (1.5, 0), (0, -1.5), (0, 1.5), (0, 0)]:
            draw.text((tx + dx, ty + dy), ch, font=font, fill=(36, 33, 30))

    # Small vermilion red hanko calligraphy seal in lower-left margin
    draw.rounded_rectangle([84, 386, 120, 422], radius=3, fill=(176, 56, 46), outline=(142, 40, 34), width=2)
    seal_font = find_font([r"C:\Windows\Fonts\STSONG.TTF", r"C:\Windows\Fonts\simsun.ttc"], 20)
    bb = draw.textbbox((0, 0), "湘", font=seal_font)
    draw.text((102 - (bb[2] - bb[0]) / 2 - bb[0], 404 - (bb[3] - bb[1]) / 2 - bb[1]), "湘", font=seal_font, fill=(236, 224, 206))

    save_pil(img, "stage_scroll.png")


# ---------------------------------------------------------------------------
# 9D. Warm Terracotta / Reddish-Brown Pleated Window Curtains (1024x1024)
#     window_curtain_albedo.png, window_curtain_normal.png, window_curtain_roughness.png
# ---------------------------------------------------------------------------

def make_window_curtain_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Seamless gathered vertical drapery folds (8 primary folds)
    sway = np.sin(vv * math.pi) * 0.01 * np.sin(uu * math.tau * 2.0)
    u_w = uu + sway
    fold = (
        np.sin(u_w * math.tau * 8.0) * 0.56
        + np.sin(u_w * math.tau * 16.0 + 0.8) * 0.22
        + np.cos(u_w * math.tau * 4.0 + 0.3) * 0.16
        + (1.0 - smoothstep(0.0, 0.12, vv)) * np.sin(uu * math.tau * 24.0) * 0.22
    )
    fold_01 = (fold - fold.min()) / (fold.max() - fold.min() + 1e-8)

    # Cotton-linen slub weave & watercolor wash
    linen = tileable_fbm(h, w, base_fx=16, base_fy=16, octaves=3, persistence=0.52, seed=971)
    slub_u = np.sin(uu * math.tau * 150.0) * 0.5 + 0.5
    slub_v = np.sin(vv * math.tau * 210.0) * 0.5 + 0.5
    weave = (slub_u * 0.45 + slub_v * 0.55 - 0.5) * 0.045

    # Warm reddish-brown / muted terracotta #9A5B52 -> (0.604, 0.357, 0.322)
    base_r, base_g, base_b = hex_to_rgb01("#9A5B52")

    # Gentle afternoon sunlit translucency glow near mid-height & soft deeper folds
    sun_glow = np.exp(-((vv - 0.48) ** 2) / 0.16) * 0.07
    shade = 0.62 + fold_01 * 0.52 + sun_glow + linen * 0.05 + weave

    # Slight top rod header shadow & bottom stitched hem shadow
    top_ao = (1.0 - smoothstep(0.0, 0.07, vv)) * 0.12
    hem_seam = 1.0 - smoothstep(0.002, 0.008, np.abs(vv - 0.945))
    shade *= 1.0 - top_ao - hem_seam * 0.12

    r = np.clip(base_r * shade * 1.03, 0.18, 0.86)
    g = np.clip(base_g * shade * 0.98, 0.10, 0.62)
    b = np.clip(base_b * shade * 0.96, 0.09, 0.56)

    save_rgb(np.stack([r, g, b], axis=-1), "window_curtain_albedo.png")

    # Normal Map
    height = fold_01 * 0.90 + linen * 0.05 + weave * 0.30 - hem_seam * 0.06
    normal = height_to_normal(height, strength=5.6, wrap_x=True, wrap_y=False)
    save_rgb(normal, "window_curtain_normal.png")

    # Roughness Map (matte woven cotton curtain 0.80 - 0.94)
    rough = 0.86 - fold_01 * 0.04 + linen * 0.03 + weave * 0.3
    save_gray(np.clip(rough, 0.78, 0.95), "window_curtain_roughness.png")


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    print("[START] Generating Hand-Painted Anime PBR Texture Suite...")
    make_court_pbr()
    make_wall_sage_pbr()
    make_wall_cream_pbr()
    make_steel_pbr()
    make_roof_wood_pbr()
    make_stage_curtain_pbr()
    make_banner_zenkoku_pbr()
    make_window_exterior_sky()
    make_scoreboard_pbr()
    make_clock_face()
    make_stage_scroll()
    make_window_curtain_pbr()
    print("[DONE] All Hand-Painted Anime PBR textures generated successfully.")
