"""
KODŌ Studio — Hand-Painted 90s Anime PBR Texture & Material Generator
Slam Dunk Kamakura Crossing (镰仓高校前 · 湘南海滨电铁道口)

Generates a cohesive, 90s Japanese hand-painted anime PBR texture suite
(_albedo sRGB, _roughness Non-Color, _normal OpenGL tangent-space Non-Color,
optional _ao, _alpha, _emissive) matching the summer coastal Shonan reference
palette using Python 3 + NumPy + Pillow.

Palette Direction (Shonan Coastal Summer Anime):
  - Weathered Japanese asphalt:       #7E808C (cool blue-grey, warm sunlit lift)
  - Cut-stone retaining wall (間知石): #A6A39E (granite cool-warm grey + mortar #5B5855)
  - Enoden 300-series forest green:   #2C6E49
  - Enoden 300-series cream-yellow:   #EED98B
  - Crossing hazard yellow / black:   #F2C92E / #1E2228
  - No-parking sign crimson / cobalt: #C93430 / #224B8E
  - Crushed granite track ballast:    #7B7671
  - Creosote railway sleeper timber:  #56463B
  - Japanese kawara roof tiles:       #434A55
  - Coastal weathered house siding:   #B5A89A
  - Sun-bleached seawall concrete:    #C0BCB4
  - Summer tree canopy greens:        #21462E -> #3E7437 -> #88B84E
  - Kamakura ajisai hydrangeas:       #99ACE6 / #B4B5EC / #D5B3DE
  - Shonan summer sky cerulean->aqua: #2880D4 -> #7AC8F5 -> #E4F7FC
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TEX_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "kamakura_textures"))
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
    print(f"[TEX] {name} ({arr8.shape[1]}x{arr8.shape[0]} RGB)")


def save_rgba(arr: np.ndarray, name: str):
    arr8 = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
    path = os.path.join(TEX_DIR, name)
    Image.fromarray(arr8, mode="RGBA").save(path, format="PNG", compress_level=6)
    print(f"[TEX] {name} ({arr8.shape[1]}x{arr8.shape[0]} RGBA)")


def save_gray(arr: np.ndarray, name: str):
    arr8 = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
    path = os.path.join(TEX_DIR, name)
    Image.fromarray(arr8, mode="L").save(path, format="PNG", compress_level=6)
    print(f"[TEX] {name} ({arr8.shape[1]}x{arr8.shape[0]} L)")


def save_pil(img: Image.Image, name: str):
    path = os.path.join(TEX_DIR, name)
    img.save(path, format="PNG", compress_level=6)
    print(f"[TEX] {name} ({img.width}x{img.height} {img.mode})")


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
    """Fast vectorized 2D periodic value noise seamlessly tileable in X and Y."""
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


def gouache_wash(h: int, w: int, seed: int = 99) -> np.ndarray:
    """Hand-painted 90s anime gouache/watercolor wash in [-1, 1], seamless."""
    broad = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=3, persistence=0.55, seed=seed)
    brush_h = tileable_fbm(h, w, base_fx=6, base_fy=24, octaves=2, persistence=0.5, seed=seed + 31)
    brush_v = tileable_fbm(h, w, base_fx=24, base_fy=6, octaves=2, persistence=0.5, seed=seed + 67)
    fine = tileable_value_noise(h, w, min(128, w // 4), min(128, h // 4), seed=seed + 101) * 2.0 - 1.0
    return (0.46 * broad + 0.19 * brush_h + 0.19 * brush_v + 0.16 * fine).astype(np.float32)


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

    dx = (hx_r - hx_l) * 0.5 * strength
    ny = (hy_d - hy_u) * 0.5 * strength
    nx = -dx
    nz = np.ones_like(h, dtype=np.float32)

    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx = nx * inv_len * 0.5 + 0.5
    ny = ny * inv_len * 0.5 + 0.5
    nz = nz * inv_len * 0.5 + 0.5
    return np.stack([nx, ny, nz], axis=-1)


def tileable_voronoi(
    h: int,
    w: int,
    cells_x: int,
    cells_y: int,
    jitter: float = 0.85,
    seed: int = 7,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Fast vectorized periodic 2D Voronoi returning:
      - d1: distance to nearest cell center (in cell units)
      - edge_dist: (d2 - d1) distance to Voronoi cell border
      - cell_id: deterministic per-cell hash in [0, 1]
    Seamlessly wraps in both X and Y.
    """
    rng = np.random.default_rng(seed)
    px = rng.uniform(0.5 - 0.5 * jitter, 0.5 + 0.5 * jitter, size=(cells_y, cells_x)).astype(np.float32)
    py = rng.uniform(0.5 - 0.5 * jitter, 0.5 + 0.5 * jitter, size=(cells_y, cells_x)).astype(np.float32)
    cid = rng.random((cells_y, cells_x), dtype=np.float32)

    xs = np.linspace(0.0, float(cells_x), w, endpoint=False, dtype=np.float32)
    ys = np.linspace(0.0, float(cells_y), h, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)

    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)
    fx = gx - ix
    fy = gy - iy

    d1 = np.full((h, w), 1e9, dtype=np.float32)
    d2 = np.full((h, w), 1e9, dtype=np.float32)
    best_id = np.zeros((h, w), dtype=np.float32)

    for dy in (-1, 0, 1):
        ny = (iy + dy) % cells_y
        for dx in (-1, 0, 1):
            nx = (ix + dx) % cells_x
            rx = dx + px[ny, nx] - fx
            ry = dy + py[ny, nx] - fy
            dist = np.sqrt(rx * rx + ry * ry + 1e-8)

            closer1 = dist < d1
            d2 = np.where(closer1, d1, np.minimum(d2, dist))
            d1 = np.where(closer1, dist, d1)
            best_id = np.where(closer1, cid[ny, nx], best_id)

    return d1, (d2 - d1), best_id


def find_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for fp in candidates:
        if os.path.exists(fp):
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


def bleed_rgb_into_transparent(rgba: np.ndarray, passes: int = 10) -> np.ndarray:
    """
    Dilate opaque RGB colors outward into transparent pixels so WebGL/Blender
    mipmapping and bilinear filtering NEVER produce dark black fringe halos.
    """
    rgb = rgba[:, :, :3].copy()
    alpha = rgba[:, :, 3]
    mask = alpha > 0.08
    for _ in range(passes):
        if np.all(mask):
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(alpha.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
            s_mask = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            s_rgb = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            w = s_mask.astype(np.float32)
            acc += s_rgb * w[:, :, None]
            cnt += w
        fill = (~mask) & (cnt > 0.0)
        rgb[fill] = acc[fill] / cnt[fill, None]
        mask = mask | fill
    out = rgba.copy()
    out[:, :, :3] = rgb
    return out


# ---------------------------------------------------------------------------
# 1. Weathered Coastal Japanese Asphalt + Crosswalk & Lane Markings
#    asphalt_road_{albedo,roughness,normal,ao}.png (seamless tile)
#    asphalt_slope_albedo.png (seamless in V, white edge lines along U edges)
#    asphalt_crosswalk_{albedo,roughness,normal,ao}.png (zebra + edge lines)
# ---------------------------------------------------------------------------

def _build_asphalt_base(w: int, h: int, seed: int = 101):
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Multi-scale mineral aggregate & anime gouache wash (zero blocky square noise!)
    rng = np.random.default_rng(seed + 700)
    broad = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=4, persistence=0.55, seed=seed)
    med = tileable_fbm(h, w, base_fx=14, base_fy=14, octaves=4, persistence=0.56, seed=seed + 13)
    wash = gouache_wash(h, w, seed=seed + 61)

    # True isotropic fine mineral asphalt grain (1px + 2px smooth aggregate)
    raw_fine = rng.normal(0.0, 1.0, size=(h, w)).astype(np.float32)
    raw_med = np.asarray(
        Image.fromarray(np.clip((raw_fine * 0.25 + 0.5) * 255.0, 0, 255).astype(np.uint8), mode="L")
        .filter(ImageFilter.GaussianBlur(radius=1.1)),
        dtype=np.float32,
    ) / 255.0 * 2.0 - 1.0
    grit_a = np.clip(raw_med * 1.4, -1.0, 1.0)
    grit_b = np.clip(raw_fine * 0.45, -1.0, 1.0)

    # Subtle weathered light quartz flecks & dark bitumen micro-pores
    speck_light = smoothstep(0.45, 0.95, grit_b) * 0.055
    speck_dark = smoothstep(0.50, 0.95, -grit_a) * 0.048

    # Subtle longitudinal tire-wear tracks (slightly smoother, gently darker/warmer)
    tire_l = np.exp(-((uu - 0.30) ** 2) / 0.020)
    tire_r = np.exp(-((uu - 0.70) ** 2) / 0.020)
    tire_wear = np.clip(tire_l + tire_r, 0.0, 1.0) * (0.75 + broad * 0.25)

    # Reference sunlit coastal blue-grey Japanese asphalt #848592
    base_r, base_g, base_b = hex_to_rgb01("#848592")
    delta = (
        broad * 0.038
        + med * 0.024
        + wash * 0.024
        + grit_a * 0.020
        + grit_b * 0.014
        + speck_light
        - speck_dark
        - tire_wear * 0.022
    )

    r = np.clip(base_r + delta * 0.96, 0.20, 0.88)
    g = np.clip(base_g + delta * 0.98, 0.20, 0.89)
    b = np.clip(base_b + delta * 1.04, 0.22, 0.92)

    rough = np.clip(
        0.845
        + broad * 0.042
        + med * 0.032
        + grit_a * 0.038
        - tire_wear * 0.070,
        0.68,
        0.96,
    )
    height = (
        0.55
        + broad * 0.08
        + med * 0.12
        + grit_a * 0.20
        + grit_b * 0.16
        + speck_light * 0.45
        - speck_dark * 0.40
    )
    ao = np.clip(1.0 - speck_dark * 0.42 + broad * 0.04, 0.66, 1.0)
    return uu, vv, r, g, b, rough, height, ao, grit_a, wash


def make_asphalt_pbr():
    w, h = 1024, 1024
    uu, vv, r, g, b, rough, height, ao, grit_a, wash = _build_asphalt_base(w, h, seed=101)

    # 1A) Clean seamless road surface (tiles anywhere!)
    save_rgb(np.stack([r, g, b], axis=-1), "asphalt_road_albedo.png")
    save_gray(rough, "asphalt_road_roughness.png")
    save_rgb(height_to_normal(height, strength=2.6, wrap_x=True, wrap_y=True), "asphalt_road_normal.png")
    save_gray(ao, "asphalt_road_ao.png")

    # Helper to apply slightly weathered crisp Japanese thermoplastic road paint
    def paint_mask_apply(pr, pg, pb, prough, pheight, mask):
        # Subtle coastal wear so asphalt grit peeks through paint ~10%
        wear = np.clip(0.86 + wash * 0.08 - smoothstep(0.35, 0.85, -grit_a) * 0.14, 0.62, 0.96)
        m = np.clip(mask * wear, 0.0, 0.96)
        # Warm sunlit off-white road paint #EEEEEB
        paint_r, paint_g, paint_b = 0.935, 0.938, 0.922
        nr = pr * (1.0 - m) + paint_r * m
        ng = pg * (1.0 - m) + paint_g * m
        nb = pb * (1.0 - m) + paint_b * m
        nrough = prough * (1.0 - m * 0.35) + 0.66 * (m * 0.35)
        nheight = pheight + m * 0.06
        return nr, ng, nb, nrough, nheight

    # Crisp white outer lane edge lines (left U=0.045..0.078, right U=0.922..0.955)
    aa = 0.003
    edge_l = smoothstep(0.045 - aa, 0.045 + aa, uu) * (1.0 - smoothstep(0.078 - aa, 0.078 + aa, uu))
    edge_r = smoothstep(0.922 - aa, 0.922 + aa, uu) * (1.0 - smoothstep(0.955 - aa, 0.955 + aa, uu))
    edge_lines = np.maximum(edge_l, edge_r)

    # 1B) Sloped road strip with continuous crisp white border stripes (seamless in V)
    sr, sg, sb, srough, sheight = paint_mask_apply(r, g, b, rough, height, edge_lines)
    save_rgb(np.stack([sr, sg, sb], axis=-1), "asphalt_slope_albedo.png")

    # 1C) Zebra crosswalk strip (6 crisp white crosswalk bars + outer lane border lines)
    # 6 bars evenly distributed across U = [0.135 .. 0.865], V_img = [0.22 .. 0.78]
    v_band = smoothstep(0.22 - aa, 0.22 + aa, vv) * (1.0 - smoothstep(0.78 - aa, 0.78 + aa, vv))
    zebra = np.zeros_like(uu, dtype=np.float32)
    bar_centers = np.linspace(0.175, 0.825, 6)
    bar_half_w = 0.038
    for bc in bar_centers:
        bar_u = 1.0 - smoothstep(bar_half_w - aa, bar_half_w + aa, np.abs(uu - bc))
        zebra = np.maximum(zebra, bar_u * v_band)

    cw_mask = np.maximum(edge_lines, zebra)
    cr, cg, cb, crough, cheight = paint_mask_apply(r, g, b, rough, height, cw_mask)
    save_rgb(np.stack([cr, cg, cb], axis=-1), "asphalt_crosswalk_albedo.png")
    save_gray(crough, "asphalt_crosswalk_roughness.png")
    save_rgb(height_to_normal(cheight, strength=2.6, wrap_x=True, wrap_y=True), "asphalt_crosswalk_normal.png")
    save_gray(ao, "asphalt_crosswalk_ao.png")


# ---------------------------------------------------------------------------
# 2. Japanese Cut-Stone Retaining Wall — 間知石 谷積み (1024x1024)
#    stone_wall_{albedo,roughness,normal,ao}.png
#    Seamless horizontally in U; mossy weathered top rim near v_img=0 (UV V=1)
# ---------------------------------------------------------------------------

def make_stone_wall_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Diagonal 45° periodic cut-stone lattice (谷積み tani-zumi — iconic Kamakura retaining wall!)
    # Using integer frequency N=6 keeps (s, t) strictly periodic in both U and V!
    n_diag = 6.0
    warp_x = tileable_fbm(h, w, base_fx=8, base_fy=8, octaves=3, persistence=0.5, seed=201) * 0.0055
    warp_y = tileable_fbm(h, w, base_fx=8, base_fy=8, octaves=3, persistence=0.5, seed=209) * 0.0055

    s = (uu + warp_x) * n_diag + (vv + warp_y) * n_diag
    t = (uu + warp_x) * n_diag - (vv + warp_y) * n_diag

    is_idx = np.floor(s).astype(np.int32)
    it_idx = np.floor(t).astype(np.int32)
    fs = s - is_idx
    ft = t - it_idx

    # Wrap cell indices strictly modulo 2*N so per-stone color wraps seamlessly in U and V!
    mod_n = int(n_diag * 2)
    is_m = is_idx % mod_n
    it_m = it_idx % mod_n

    def stone_hash(a, b, k1, k2):
        val = np.sin(a * k1 + b * k2 + 1.37) * 43758.5453123
        return val - np.floor(val)

    h_val = stone_hash(is_m, it_m, 17.13, 53.79)
    h_warm = stone_hash(is_m, it_m, 41.91, 13.37)
    h_tilt = stone_hash(is_m, it_m, 79.23, 29.61)

    # Distance to recessed mortar joint (with slightly wider hand-laid mortar)
    dist_s = np.minimum(fs, 1.0 - fs)
    dist_t = np.minimum(ft, 1.0 - ft)
    edge_dist = np.minimum(dist_s, dist_t)

    # Mortar groove & stone bevel shoulder
    mortar_mask = 1.0 - smoothstep(0.032, 0.068, edge_dist)
    bevel_ramp = smoothstep(0.045, 0.145, edge_dist)

    # Chiseled granite face micro-texture & anime gouache patina
    chisel = tileable_fbm(h, w, base_fx=16, base_fy=16, octaves=4, persistence=0.56, seed=223)
    granite = tileable_value_noise(h, w, 128, 128, seed=239) * 2.0 - 1.0
    wash = gouache_wash(h, w, seed=251)
    # Subtle vertical rain-streak weathering running down wall
    rain_streak = tileable_fbm(h, w, base_fx=28, base_fy=4, octaves=3, persistence=0.52, seed=263)

    # Reference warm-cool light granite stone #A7A39D
    base_r, base_g, base_b = hex_to_rgb01("#A7A39D")
    tone = (h_val - 0.5) * 0.145 + chisel * 0.036 + granite * 0.020 + wash * 0.026 - np.maximum(0.0, rain_streak) * 0.045
    warm = (h_warm - 0.5) * 0.045

    # Slight top-edge sunlight catch on each faceted stone block
    facet_light = ((1.0 - fs) * 0.5 + (ft - 0.5) * 0.35) * 0.032 * bevel_ramp

    sr = np.clip(base_r + tone + warm * 0.9 + facet_light, 0.25, 0.88)
    sg = np.clip(base_g + tone + warm * 0.35 + facet_light, 0.25, 0.87)
    sb = np.clip(base_b + tone - warm * 0.65 + facet_light * 0.85, 0.24, 0.86)

    # Mortar color (recessed warm-cool dark cement #5C5956)
    mr = np.clip(0.365 + granite * 0.03 + wash * 0.02, 0.18, 0.55)
    mg = np.clip(0.352 + granite * 0.03 + wash * 0.02, 0.18, 0.54)
    mb = np.clip(0.340 + granite * 0.03 + wash * 0.02, 0.18, 0.54)

    r = sr * (1.0 - mortar_mask) + mr * mortar_mask
    g = sg * (1.0 - mortar_mask) + mg * mortar_mask
    b = sb * (1.0 - mortar_mask) + mb * mortar_mask

    # Soft hand-painted mossy coastal olive-green patina along top edge (v_img < 0.16)
    # and faint moss creeping inside upper mortar joints
    moss_noise = tileable_fbm(h, w, base_fx=12, base_fy=8, octaves=4, persistence=0.55, seed=277) * 0.5 + 0.5
    top_band = 1.0 - smoothstep(0.02, 0.22 + moss_noise * 0.08, vv)
    joint_moss = mortar_mask * (1.0 - smoothstep(0.10, 0.48, vv)) * smoothstep(0.42, 0.78, moss_noise) * 0.65
    moss_mask = np.clip(top_band * smoothstep(0.28, 0.68, moss_noise) * 0.85 + joint_moss, 0.0, 0.85)

    moss_r = 0.29 + moss_noise * 0.10
    moss_g = 0.44 + moss_noise * 0.14
    moss_b = 0.21 + moss_noise * 0.05
    r = r * (1.0 - moss_mask) + moss_r * moss_mask
    g = g * (1.0 - moss_mask) + moss_g * moss_mask
    b = b * (1.0 - moss_mask) + moss_b * moss_mask

    # Gentle bottom contact grime near sidewalk (vv > 0.86)
    bot_grime = smoothstep(0.84, 1.0, vv) * 0.11
    r *= 1.0 - bot_grime
    g *= 1.0 - bot_grime
    b *= 1.0 - bot_grime * 0.9

    save_rgb(np.stack([r, g, b], axis=-1), "stone_wall_albedo.png")

    # Roughness (matte chiseled granite 0.78-0.90, rougher mortar & moss 0.92-0.96)
    rough = 0.82 + (1.0 - h_val) * 0.05 + chisel * 0.04 + mortar_mask * 0.10 + moss_mask * 0.08
    save_gray(np.clip(rough, 0.72, 0.97), "stone_wall_roughness.png")

    # Normal (strong recessed cut-stone mortar + beveled stone block faces + chiseled relief)
    block_tilt = ((fs - 0.5) * (h_tilt - 0.5) + (ft - 0.5) * (h_warm - 0.5)) * 0.12
    height = (
        0.18
        + bevel_ramp * 0.64
        + (1.0 - mortar_mask) * (chisel * 0.08 + granite * 0.04 + block_tilt)
        + mortar_mask * granite * 0.025
    )
    save_rgb(height_to_normal(height, strength=4.8, wrap_x=True, wrap_y=False), "stone_wall_normal.png")

    # AO (crisp mortar recess occlusion)
    ao = np.clip(1.0 - mortar_mask * 0.44 - (1.0 - bevel_ramp) * 0.14 - bot_grime * 0.8, 0.42, 1.0)
    save_gray(ao, "stone_wall_ao.png")


# ---------------------------------------------------------------------------
# 3. Enoden 300-Series Heritage Livery — Car 356 & Car 305 (2048x1024)
#    enoden_body_albedo.png (356), enoden_body_305_albedo.png (305)
#    enoden_body_roughness.png, enoden_body_normal.png, enoden_body_ao.png
#
#    UV Band Contract (Blender UV: V=1 top, V=0 bottom; PIL y=0 top):
#      v_img 0.00..0.14 (UV V 0.86..1.00): Upper Enoden forest-green roof band
#      v_img 0.14..0.54 (UV V 0.46..0.86): Sunlit cream-yellow window band
#      v_img 0.54..0.57 (UV V 0.43..0.46): Raised waist belt molding rail
#      v_img 0.57..0.93 (UV V 0.07..0.43): Enoden forest-green lower body + upright '356'/'305'
#      v_img 0.93..1.00 (UV V 0.00..0.07): Dark charcoal-green lower sill skirt
# ---------------------------------------------------------------------------

def make_enoden_body_pbr():
    w, h = 2048, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Subtle hand-painted anime enamel brushwork & coastal patina
    wash = gouache_wash(h, w, seed=307)
    brush_h = tileable_fbm(h, w, base_fx=6, base_fy=32, octaves=3, persistence=0.5, seed=313)
    fine = tileable_value_noise(h, w, 128, 64, seed=317) * 2.0 - 1.0

    # Heritage Enoden 300-series colors matched directly to reference Panels 1-3
    green_r, green_g, green_b = hex_to_rgb01("#2C6E49")   # Rich heritage forest green
    cream_r, cream_g, cream_b = hex_to_rgb01("#EED98B")   # Sunlit warm cream-yellow
    skirt_r, skirt_g, skirt_b = hex_to_rgb01("#1F382B")   # Deep shaded lower sill

    # Soft anti-aliased horizontal livery masks
    aa_v = 0.003
    roof_mask = 1.0 - smoothstep(0.140 - aa_v, 0.140 + aa_v, vv)
    window_mask = smoothstep(0.140 - aa_v, 0.140 + aa_v, vv) * (1.0 - smoothstep(0.550 - aa_v, 0.550 + aa_v, vv))
    lower_mask = smoothstep(0.550 - aa_v, 0.550 + aa_v, vv) * (1.0 - smoothstep(0.932 - aa_v, 0.932 + aa_v, vv))
    skirt_mask = smoothstep(0.932 - aa_v, 0.932 + aa_v, vv)

    # Gentle sunlit anime vertical curvature shading on tram body
    # (upper bands catch warm sky light; lower body deepens gently toward undercarriage)
    body_curve = 1.03 - smoothstep(0.62, 0.95, vv) * 0.14 + (1.0 - smoothstep(0.0, 0.12, vv)) * 0.04
    paint_var = wash * 0.022 + brush_h * 0.011 + fine * 0.005

    r = (
        roof_mask * (green_r * 1.04)
        + window_mask * cream_r
        + lower_mask * green_r
        + skirt_mask * skirt_r
    ) * body_curve + paint_var
    g = (
        roof_mask * (green_g * 1.03)
        + window_mask * cream_g
        + lower_mask * green_g
        + skirt_mask * skirt_g
    ) * body_curve + paint_var * 0.95
    b = (
        roof_mask * (green_b * 1.02)
        + window_mask * cream_b
        + lower_mask * green_b
        + skirt_mask * skirt_b
    ) * body_curve + paint_var * 0.85

    # Horizontal metallic trim rails:
    # 1) Rain gutter molding at v_img = 0.136
    # 2) Iconic cream-gold waist belt rail right at v_img = 0.548 (between yellow & green!)
    # 3) Subtle thin gold pinstripe accents along roof header & waist
    gutter_rail = 1.0 - smoothstep(0.003, 0.009, np.abs(vv - 0.136))
    waist_rail = 1.0 - smoothstep(0.005, 0.013, np.abs(vv - 0.550))
    waist_shadow = 1.0 - smoothstep(0.002, 0.008, np.abs(vv - 0.563))
    sill_rail = 1.0 - smoothstep(0.003, 0.009, np.abs(vv - 0.932))

    # Brighten cream-gold belt rail slightly + crisp thin shadow underneath
    r = r * (1.0 - waist_rail * 0.55) + 0.93 * (waist_rail * 0.55)
    g = g * (1.0 - waist_rail * 0.55) + 0.86 * (waist_rail * 0.55)
    b = b * (1.0 - waist_rail * 0.55) + 0.57 * (waist_rail * 0.55)

    r = r * (1.0 - gutter_rail * 0.22) + 0.24 * (gutter_rail * 0.22)
    g = g * (1.0 - gutter_rail * 0.22) + 0.45 * (gutter_rail * 0.22)
    b = b * (1.0 - gutter_rail * 0.22) + 0.31 * (gutter_rail * 0.22)

    # Architectural sheet-metal panel vertical seams & passenger door panel outlines
    # Two sliding passenger doors near U = [0.20..0.30] and U = [0.70..0.80]
    door_edges = [0.200, 0.250, 0.300, 0.700, 0.750, 0.800]
    panel_seams = [0.06, 0.13, 0.38, 0.46, 0.54, 0.62, 0.87, 0.94]

    seam_mask = np.zeros_like(uu, dtype=np.float32)
    in_body = smoothstep(0.142, 0.150, vv) * (1.0 - smoothstep(0.925, 0.935, vv))
    for ux in door_edges:
        seam_mask = np.maximum(seam_mask, (1.0 - smoothstep(0.0008, 0.0026, np.abs(uu - ux))) * in_body)
    for ux in panel_seams:
        seam_mask = np.maximum(
            seam_mask,
            (1.0 - smoothstep(0.0006, 0.0020, np.abs(uu - ux))) * smoothstep(0.560, 0.570, vv) * (1.0 - smoothstep(0.925, 0.935, vv)) * 0.65,
        )

    # Lower ventilation louver slits near tram ends (U = 0.08..0.12 and U = 0.88..0.92, v_img = 0.76..0.88)
    louver_u = (
        (smoothstep(0.080, 0.084, uu) * (1.0 - smoothstep(0.120, 0.124, uu)))
        + (smoothstep(0.876, 0.880, uu) * (1.0 - smoothstep(0.916, 0.920, uu)))
    )
    louver_v = smoothstep(0.76, 0.77, vv) * (1.0 - smoothstep(0.87, 0.88, vv))
    louver_slats = (np.sin(vv * 320.0) * 0.5 + 0.5) * louver_u * louver_v

    # Fine classic 1950s Enoden 300-series painted rivets along belt rail & lower sill
    rivet_x = np.abs(((uu * 96.0) % 1.0) - 0.5)
    rivet_row1 = np.sqrt((rivet_x / 0.16) ** 2 + ((vv - 0.578) / 0.0038) ** 2)
    rivet_row2 = np.sqrt((rivet_x / 0.16) ** 2 + ((vv - 0.912) / 0.0038) ** 2)
    rivets = np.maximum(1.0 - smoothstep(0.55, 1.0, rivet_row1), 1.0 - smoothstep(0.55, 1.0, rivet_row2))

    # Apply shading from seams, waist shadow, louvers, and subtle rivet highlights
    dark_creases = np.clip(seam_mask * 0.42 + waist_shadow * 0.34 + louver_slats * 0.32 + sill_rail * 0.25, 0.0, 0.65)
    r = np.clip(r * (1.0 - dark_creases) + rivets * 0.035, 0.04, 0.98)
    g = np.clip(g * (1.0 - dark_creases) + rivets * 0.042, 0.05, 0.96)
    b = np.clip(b * (1.0 - dark_creases) + rivets * 0.032, 0.04, 0.90)

    base_rgb = np.stack([r, g, b], axis=-1)

    # Render crisp upright car numbers ('356' primary & '305' second articulated car)
    # Using classic Japanese railway condensed sans-serif font, NEVER flipped or mirrored!
    num_font = find_font(
        [
            r"C:\Windows\Fonts\ARIALNB.TTF",
            r"C:\Windows\Fonts\bahnschrift.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
        ],
        86,
    )
    small_font = find_font(
        [
            r"C:\Windows\Fonts\ARIALNB.TTF",
            r"C:\Windows\Fonts\arialbd.ttf",
        ],
        24,
    )

    def write_car_livery(car_num: str, filename: str):
        img = Image.fromarray(np.clip(base_rgb * 255.0 + 0.5, 0, 255).astype(np.uint8), mode="RGB")
        draw = ImageDraw.Draw(img)

        # Center car number in green lower body band: U=0.50 (x=1024), v_img=0.735 (y=752)
        cx, cy = w // 2, int(h * 0.735)
        # Render slightly spaced classic railway numerals with crisp shadow & warm cream-white paint
        spacing = 6
        chars = list(car_num)
        widths = []
        max_h = 0
        bboxes = []
        for ch in chars:
            bb = draw.textbbox((0, 0), ch, font=num_font)
            bboxes.append(bb)
            widths.append(bb[2] - bb[0])
            max_h = max(max_h, bb[3] - bb[1])
        total_w = sum(widths) + spacing * (len(chars) - 1)

        cur_x = cx - total_w / 2.0
        for ch, bb, cw in zip(chars, bboxes, widths):
            tx = cur_x - bb[0]
            ty = cy - max_h / 2.0 - bb[1]
            # Subtle dark painted drop-edge for crisp anime legibility
            draw.text((tx + 2, ty + 2), ch, font=num_font, fill=(22, 54, 36))
            # Crisp heritage cream-white numeral (#F5F0DC)
            draw.text((tx, ty), ch, font=num_font, fill=(245, 240, 220))
            cur_x += cw + spacing

        # Small crisp 'ENODEN' subtle heritage stencil badge near end panel (U=0.16, y=825)
        badge = "ENODEN"
        bb_s = draw.textbbox((0, 0), badge, font=small_font)
        bx = int(w * 0.165) - (bb_s[2] - bb_s[0]) / 2.0
        by = int(h * 0.805) - (bb_s[3] - bb_s[1]) / 2.0
        draw.text((bx, by), badge, font=small_font, fill=(228, 220, 188))

        save_pil(img, filename)

    write_car_livery("356", "enoden_body_albedo.png")
    write_car_livery("305", "enoden_body_305_albedo.png")

    # Roughness (painted heritage tram enamel satin-gloss 0.34 - 0.50, matte seams/louver)
    rough = (
        0.39
        + wash * 0.045
        + brush_h * 0.025
        + seam_mask * 0.24
        + louver_slats * 0.20
        + skirt_mask * 0.18
        - waist_rail * 0.08
    )
    save_gray(np.clip(rough, 0.28, 0.78), "enoden_body_roughness.png")

    # Normal (belt rail ridge, rain gutter, door & panel seams, louver slats, subtle rivets)
    height = (
        0.55
        + waist_rail * 0.34
        + gutter_rail * 0.24
        + sill_rail * 0.16
        + rivets * 0.12
        - seam_mask * 0.32
        - louver_slats * 0.28
        + brush_h * 0.03
    )
    save_rgb(height_to_normal(height, strength=3.6, wrap_x=False, wrap_y=False), "enoden_body_normal.png")

    # AO
    ao = np.clip(1.0 - seam_mask * 0.32 - waist_shadow * 0.28 - louver_slats * 0.34 - skirt_mask * 0.15, 0.48, 1.0)
    save_gray(ao, "enoden_body_ao.png")


# ---------------------------------------------------------------------------
# 4. Crossing Hazard Stripes (1024x1024 seamless diagonal) & Gate Arm (1024x256)
#    crossing_stripes_{albedo,roughness,normal,ao}.png
#    crossing_gate_albedo.png
# ---------------------------------------------------------------------------

def make_crossing_stripes_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # Crisp 45° diagonal hazard stripes (strictly C-infinity periodic in U & V: freq=6, zero wrap seam!)
    wave = 0.5 + 0.5 * np.sin((uu * 6.0 + vv * 6.0) * math.tau)
    yellow_mask = smoothstep(0.465, 0.535, wave)

    # Subtle hand-painted coastal weathering & enamel brush grain
    wash = gouache_wash(h, w, seed=401)
    scratches = tileable_fbm(h, w, base_fx=24, base_fy=8, octaves=3, persistence=0.55, seed=409)
    speck = tileable_value_noise(h, w, 128, 128, seed=419) * 2.0 - 1.0

    # Slight weathered paint edge micro-imperfection
    edge_wear = smoothstep(0.52, 0.85, scratches) * 0.045

    yel_r, yel_g, yel_b = hex_to_rgb01("#F2C92E")
    blk_r, blk_g, blk_b = hex_to_rgb01("#1E2228")

    yr = np.clip(yel_r + wash * 0.032 + speck * 0.012 - edge_wear * 0.4, 0.55, 0.99)
    yg = np.clip(yel_g + wash * 0.028 + speck * 0.010 - edge_wear * 0.4, 0.45, 0.94)
    yb = np.clip(yel_b + wash * 0.020 + speck * 0.008 + edge_wear * 0.2, 0.06, 0.45)

    kr = np.clip(blk_r + wash * 0.018 + edge_wear * 0.55, 0.06, 0.28)
    kg = np.clip(blk_g + wash * 0.018 + edge_wear * 0.55, 0.07, 0.30)
    kb = np.clip(blk_b + wash * 0.020 + edge_wear * 0.58, 0.09, 0.34)

    r = kr * (1.0 - yellow_mask) + yr * yellow_mask
    g = kg * (1.0 - yellow_mask) + yg * yellow_mask
    b = kb * (1.0 - yellow_mask) + yb * yellow_mask

    save_rgb(np.stack([r, g, b], axis=-1), "crossing_stripes_albedo.png")

    # Painted weathered metal roughness (yellow reflective paint ~0.36, charcoal matte-satin ~0.50)
    rough = (
        0.50 * (1.0 - yellow_mask)
        + 0.37 * yellow_mask
        + wash * 0.045
        + scratches * 0.035
        + edge_wear * 0.5
    )
    save_gray(np.clip(rough, 0.28, 0.72), "crossing_stripes_roughness.png")

    # Subtle paint coat thickness step & brushed metal normal
    height = 0.50 + yellow_mask * 0.06 + scratches * 0.08 + speck * 0.03
    save_rgb(height_to_normal(height, strength=1.8, wrap_x=True, wrap_y=True), "crossing_stripes_normal.png")

    ao = np.clip(0.95 + wash * 0.03 - edge_wear * 0.25, 0.82, 1.0)
    save_gray(ao, "crossing_stripes_ao.png")

    # 4B) Crossing Gate Arm Horizontal Banded Texture (1024x256)
    # Matching Panels 2 & 3: crisp alternating yellow & charcoal-black bands along U
    # with subtle orange-red reflector accents centered on each black segment!
    gw, gh = 1024, 256
    gu = np.linspace(0.0, 1.0, gw, endpoint=False, dtype=np.float32)
    gv = np.linspace(0.0, 1.0, gh, endpoint=False, dtype=np.float32)
    guu, gvv = np.meshgrid(gu, gv)

    g_phase = (guu * 8.0) % 1.0
    g_yel = smoothstep(0.0, 0.015, g_phase) * (1.0 - smoothstep(0.485, 0.505, g_phase))
    g_wash = gouache_wash(gh, gw, seed=433) * 0.025

    gr = (blk_r + g_wash) * (1.0 - g_yel) + (yel_r + g_wash) * g_yel
    gg = (blk_g + g_wash) * (1.0 - g_yel) + (yel_g + g_wash) * g_yel
    gb = (blk_b + g_wash) * (1.0 - g_yel) + (yel_b + g_wash) * g_yel

    # Crisp vermilion-red retro-reflector strip tabs centered on black bands (seen in Panels 2 & 3)
    ref_u = (1.0 - smoothstep(0.08, 0.10, np.abs(g_phase - 0.75)))
    ref_v = (1.0 - smoothstep(0.14, 0.17, np.abs(gvv - 0.50)))
    ref_mask = ref_u * ref_v
    gr = gr * (1.0 - ref_mask) + 0.88 * ref_mask
    gg = gg * (1.0 - ref_mask) + 0.22 * ref_mask
    gb = gb * (1.0 - ref_mask) + 0.14 * ref_mask

    save_rgb(np.clip(np.stack([gr, gg, gb], axis=-1), 0.04, 0.99), "crossing_gate_albedo.png")


# ---------------------------------------------------------------------------
# 5. Japanese Crossing & Road Signs (512x512, 2x supersampled)
#    sign_noparking_albedo.png (駐車禁止: blue disc + crimson border & slash)
#    sign_arrow_albedo.png + sign_arrow_emissive.png (glowing red '←' box face)
# ---------------------------------------------------------------------------

def make_signs():
    # --- 5A. Japanese No-Parking Road Sign (駐車禁止) ---
    ss = 1024
    cx = cy = ss / 2.0
    yy, xx = np.indices((ss, ss), dtype=np.float32)
    dx = (xx - cx) / (ss / 2.0)
    dy = (yy - cy) / (ss / 2.0)
    dist = np.sqrt(dx * dx + dy * dy)

    wash = gouache_wash(ss, ss, seed=503) * 0.022
    cobalt_r, cobalt_g, cobalt_b = hex_to_rgb01("#234C90")
    crim_r, crim_g, crim_b = hex_to_rgb01("#C93430")
    rim_r, rim_g, rim_b = hex_to_rgb01("#ECECE6")

    # Background aluminum rim outside r=0.96
    r = np.full((ss, ss), 0.78, dtype=np.float32)
    g = np.full((ss, ss), 0.80, dtype=np.float32)
    b = np.full((ss, ss), 0.82, dtype=np.float32)

    # Outer thin white reflective rim (r < 0.965)
    m_white = 1.0 - smoothstep(0.955, 0.970, dist)
    r = r * (1.0 - m_white) + rim_r * m_white
    g = g * (1.0 - m_white) + rim_g * m_white
    b = b * (1.0 - m_white) + rim_b * m_white

    # Thick crimson outer ring (r < 0.925)
    m_red_outer = 1.0 - smoothstep(0.918, 0.930, dist)
    r = r * (1.0 - m_red_outer) + crim_r * m_red_outer
    g = g * (1.0 - m_red_outer) + crim_g * m_red_outer
    b = b * (1.0 - m_red_outer) + crim_b * m_red_outer

    # Cobalt-navy blue interior circle (r < 0.745)
    m_blue = 1.0 - smoothstep(0.738, 0.750, dist)
    r = r * (1.0 - m_blue) + cobalt_r * m_blue
    g = g * (1.0 - m_blue) + cobalt_g * m_blue
    b = b * (1.0 - m_blue) + cobalt_b * m_blue

    # Single thick 45° crimson diagonal slash (top-left to bottom-right: dx - dy == 0)
    slash_dist = np.abs(dx - dy) / math.sqrt(2.0)
    m_slash = (1.0 - smoothstep(0.088, 0.098, slash_dist)) * m_red_outer
    r = r * (1.0 - m_slash) + crim_r * m_slash
    g = g * (1.0 - m_slash) + crim_g * m_slash
    b = b * (1.0 - m_slash) + crim_b * m_slash

    # Subtle coastal sun-fade & hand-painted enamel grain
    sun_lift = np.clip((0.4 - dy) * 0.06, -0.03, 0.05)
    r = np.clip(r + wash + sun_lift, 0.04, 0.98)
    g = np.clip(g + wash * 0.9 + sun_lift * 0.9, 0.04, 0.98)
    b = np.clip(b + wash * 0.8 + sun_lift * 0.8, 0.04, 0.98)

    img_np = Image.fromarray(
        np.clip(np.stack([r, g, b], axis=-1) * 255.0 + 0.5, 0, 255).astype(np.uint8),
        mode="RGB",
    ).resize((512, 512), Image.Resampling.LANCZOS)
    save_pil(img_np, "sign_noparking_albedo.png")

    # --- 5B. Glowing Red Crossing Direction Arrow Box Face ('←') ---
    w, h = 512, 512
    noise = tileable_fbm(h, w, base_fx=8, base_fy=8, octaves=3, persistence=0.5, seed=521)

    # Dark painted charcoal steel outer frame (#20242B)
    ar = np.clip(0.125 + noise * 0.015, 0.05, 0.25)
    ag = np.clip(0.140 + noise * 0.015, 0.06, 0.26)
    ab = np.clip(0.165 + noise * 0.016, 0.08, 0.29)

    housing = Image.fromarray(
        np.clip(np.stack([ar, ag, ab], axis=-1) * 255.0 + 0.5, 0, 255).astype(np.uint8),
        mode="RGB",
    )
    draw = ImageDraw.Draw(housing)
    # Beveled steel housing frame & corner rivets
    draw.rectangle([0, 0, w - 1, h - 1], outline=(18, 20, 24), width=14)
    draw.rectangle([14, 14, w - 15, h - 15], outline=(68, 74, 84), width=4)
    # Recessed smoked ruby-black glass display window
    draw.rounded_rectangle([38, 48, w - 39, h - 49], radius=14, fill=(24, 15, 17), outline=(56, 62, 70), width=5)
    for bx, by in [(28, 28), (w - 29, 28), (28, h - 29), (w - 29, h - 29)]:
        draw.ellipse([bx - 6, by - 6, bx + 6, by + 6], fill=(78, 84, 92), outline=(18, 20, 24), width=2)

    # Render crisp left-pointing crossing train direction arrow ('←') onto an alpha mask
    arrow_mask = Image.new("L", (w, h), 0)
    ad = ImageDraw.Draw(arrow_mask)
    # Bold classic Japanese crossing arrow polygon pointing LEFT (←)
    arrow_poly = [
        (100, 256),  # sharp left tip
        (232, 144),  # upper arrowhead tip
        (232, 208),  # upper shaft join
        (414, 208),  # upper right shaft end
        (414, 304),  # lower right shaft end
        (232, 304),  # lower shaft join
        (232, 368),  # lower arrowhead tip
    ]
    ad.polygon(arrow_poly, fill=255)

    # Multi-radius red glass glow halo + hot luminous orange-red core
    halo_wide = np.asarray(arrow_mask.filter(ImageFilter.GaussianBlur(radius=34)), dtype=np.float32) / 255.0
    halo_mid = np.asarray(arrow_mask.filter(ImageFilter.GaussianBlur(radius=12)), dtype=np.float32) / 255.0
    core_sharp = np.asarray(arrow_mask.filter(ImageFilter.GaussianBlur(radius=1.5)), dtype=np.float32) / 255.0
    # Erode slightly for inner bright incandescent filament core
    core_inner = np.clip((core_sharp - 0.55) / 0.45, 0.0, 1.0)

    # Mask halo cleanly inside recessed glass lens [44..468, 54..458]
    gy, gx = np.indices((h, w), dtype=np.float32)
    in_glass = (
        smoothstep(38.0, 48.0, gx)
        * (1.0 - smoothstep(w - 48.0, w - 38.0, gx))
        * smoothstep(48.0, 58.0, gy)
        * (1.0 - smoothstep(h - 58.0, h - 48.0, gy))
    )

    base = np.asarray(housing, dtype=np.float32) / 255.0
    # Rich luminous Japanese railway signal crimson-red glow (never peach/yellow!)
    em_r = np.clip((halo_wide * 0.44 + halo_mid * 0.62 + core_sharp * 0.98) * in_glass, 0.0, 1.0)
    em_g = np.clip((halo_wide * 0.03 + halo_mid * 0.06 + core_sharp * 0.14 + core_inner * 0.10) * in_glass, 0.0, 0.34)
    em_b = np.clip((halo_wide * 0.03 + halo_mid * 0.05 + core_sharp * 0.11 + core_inner * 0.07) * in_glass, 0.0, 0.26)

    albedo_out = np.clip(base + np.stack([em_r, em_g, em_b], axis=-1), 0.0, 1.0)
    save_rgb(albedo_out, "sign_arrow_albedo.png")
    save_rgb(np.stack([em_r, em_g, em_b], axis=-1), "sign_arrow_emissive.png")


# ---------------------------------------------------------------------------
# 6. Crushed Granite Railway Ballast (1024x1024) & Creosote Timber Sleepers (1024x512)
#    track_ballast_{albedo,roughness,normal,ao}.png
#    sleeper_{albedo,roughness,normal,ao}.png
# ---------------------------------------------------------------------------

def make_railway_pbr():
    # --- 6A. Crushed Granite Railway Ballast (1024x1024 seamless Voronoi gravel) ---
    w, h = 1024, 1024
    # Two-layer Voronoi: primary coarse angular stones (30x30) + fine crushed gravel infill (64x64)
    d1_a, ed_a, cid_a = tileable_voronoi(h, w, 30, 30, jitter=0.90, seed=601)
    d1_b, ed_b, cid_b = tileable_voronoi(h, w, 62, 62, jitter=0.88, seed=613)

    # Faceted angular stone profile
    stone_a = smoothstep(0.02, 0.22, ed_a) * (1.0 - np.clip(d1_a * 0.55, 0.0, 0.48))
    stone_b = smoothstep(0.02, 0.20, ed_b) * (1.0 - np.clip(d1_b * 0.50, 0.0, 0.45))

    # Choose foreground stone vs recessed secondary gravel pebble
    use_a = smoothstep(0.04, 0.15, ed_a)
    stone_h = stone_a * use_a + stone_b * (1.0 - use_a) * 0.65
    crevice = 1.0 - smoothstep(0.02, 0.16, np.maximum(ed_a * use_a, ed_b * (1.0 - use_a) * 0.7))

    # Mineral micro-grain & subtle iron-oxide track-bed rust dust
    mineral = tileable_fbm(h, w, base_fx=16, base_fy=16, octaves=4, persistence=0.58, seed=631)
    rust_dust = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=3, persistence=0.55, seed=641) * 0.5 + 0.5
    speck = tileable_value_noise(h, w, 256, 256, seed=653) * 2.0 - 1.0

    # Natural Japanese granite ballast tones: grey-taupe, cool granite, warm rusty gravel
    cid_mix = cid_a * use_a + cid_b * (1.0 - use_a)
    cid_warm = np.sin(cid_mix * 57.3 + 2.1) * 0.5 + 0.5

    base_r, base_g, base_b = hex_to_rgb01("#7E766E")
    val = (cid_mix - 0.5) * 0.26 + mineral * 0.05 + speck * 0.025
    warm = (cid_warm - 0.5) * 0.07 + rust_dust * 0.045

    shade = 0.55 + stone_h * 0.55
    r = np.clip((base_r + val + warm) * shade * (1.0 - crevice * 0.48), 0.10, 0.86)
    g = np.clip((base_g + val + warm * 0.35) * shade * (1.0 - crevice * 0.50), 0.10, 0.84)
    b = np.clip((base_b + val - warm * 0.55) * shade * (1.0 - crevice * 0.48), 0.10, 0.82)

    save_rgb(np.stack([r, g, b], axis=-1), "track_ballast_albedo.png")
    rough = np.clip(0.84 + (1.0 - cid_mix) * 0.08 + crevice * 0.08 + speck * 0.03, 0.74, 0.98)
    save_gray(rough, "track_ballast_roughness.png")
    height = stone_h * 0.82 + mineral * 0.12 + speck * 0.06 - crevice * 0.35
    save_rgb(height_to_normal(height, strength=5.4, wrap_x=True, wrap_y=True), "track_ballast_normal.png")
    ao = np.clip(1.0 - crevice * 0.58 - (1.0 - stone_h) * 0.18, 0.28, 1.0)
    save_gray(ao, "track_ballast_ao.png")

    # --- 6B. Weathered Creosote Timber Railway Sleepers (1024x512 seamless) ---
    sw, sh = 1024, 512
    su = np.linspace(0.0, 1.0, sw, endpoint=False, dtype=np.float32)
    sv = np.linspace(0.0, 1.0, sh, endpoint=False, dtype=np.float32)
    suu, svv = np.meshgrid(su, sv)

    # Heavy straight longitudinal wood grain & linear dry-check splits along U (zero camo loops!)
    warp = tileable_fbm(sh, sw, base_fx=2, base_fy=8, octaves=3, persistence=0.5, seed=661)
    fibers = tileable_fbm(sh, sw, base_fx=4, base_fy=72, octaves=4, persistence=0.58, seed=673)
    fine_str = tileable_fbm(sh, sw, base_fx=8, base_fy=140, octaves=3, persistence=0.52, seed=679)
    rings = np.sin((svv * 28.0 + warp * 0.65) * math.tau) * 0.5 + 0.5

    # Straight longitudinal timber split checks (stretched 18:1 along U!)
    split_band = tileable_fbm(sh, sw, base_fx=2, base_fy=36, octaves=3, persistence=0.55, seed=683)
    split_len = tileable_fbm(sh, sw, base_fx=3, base_fy=6, octaves=2, persistence=0.5, seed=687) * 0.5 + 0.5
    checks = smoothstep(0.62, 0.88, -split_band) * smoothstep(0.32, 0.68, split_len)

    wash = gouache_wash(sh, sw, seed=691)
    # Creosote dark weathered timber #56473C with sun-bleached silver-brown surface fibers
    base_r, base_g, base_b = hex_to_rgb01("#56473C")
    bleach = smoothstep(0.20, 0.78, fibers * 0.5 + 0.5) * 0.075
    delta = (rings - 0.5) * 0.052 + fibers * 0.055 + fine_str * 0.032 + wash * 0.022 + bleach

    sr = np.clip((base_r + delta * 1.02) * (1.0 - checks * 0.55), 0.07, 0.62)
    sg = np.clip((base_g + delta * 0.96) * (1.0 - checks * 0.56), 0.06, 0.56)
    sb = np.clip((base_b + delta * 0.88 + bleach * 0.25) * (1.0 - checks * 0.56), 0.05, 0.52)

    save_rgb(np.stack([sr, sg, sb], axis=-1), "sleeper_albedo.png")
    srough = np.clip(0.84 + fibers * 0.06 + checks * 0.10, 0.74, 0.97)
    save_gray(srough, "sleeper_roughness.png")
    sheight = 0.65 + rings * 0.12 + fibers * 0.22 + fine_str * 0.14 - checks * 0.55
    save_rgb(height_to_normal(sheight, strength=4.2, wrap_x=True, wrap_y=True), "sleeper_normal.png")
    sao = np.clip(1.0 - checks * 0.54 - (1.0 - rings) * 0.08, 0.38, 1.0)
    save_gray(sao, "sleeper_ao.png")


# ---------------------------------------------------------------------------
# 7. Japanese Coastal House — Kawara Roof Tiles & Weathered Timber Siding
#    house_roof_{albedo,roughness,normal,ao}.png (1024x1024 seamless)
#    house_wall_{albedo,roughness,normal,ao}.png (1024x1024 seamless)
# ---------------------------------------------------------------------------

def make_house_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    # --- 7A. Traditional Japanese Kawara (瓦) Dark Ceramic Roof Tiles ---
    cols = 12
    rows = 8
    u_c = uu * cols
    v_r = vv * rows
    ci = np.floor(u_c).astype(np.int32) % cols
    ri = np.floor(v_r).astype(np.int32) % rows
    u_loc = u_c - np.floor(u_c)
    v_loc = v_r - np.floor(v_r)

    # Per-tile slight ceramic glaze hue/value shift
    th = np.sin(ci * 29.17 + ri * 67.43 + 3.1) * 43758.5453
    th = th - np.floor(th)
    th2 = np.sin(ci * 71.11 + ri * 19.87 + 0.7) * 43758.5453
    th2 = th2 - np.floor(th2)

    # Classic Japanese S-curve interlocking kawara wave cross-section along U
    # High convex ridge near u_loc=0.25, sweeping concave trough near u_loc=0.72
    wave_h = np.cos((u_loc - 0.25) * math.tau) * 0.42 + np.sin((u_loc - 0.12) * math.tau * 2.0) * 0.07 + 0.50
    # Scalloped overlapping horizontal tile lip following the S-wave curve!
    v_scallop = (v_r + np.cos((u_loc - 0.25) * math.tau) * 0.09) % 1.0
    step_slope = 0.72 + v_scallop * 0.28
    lip_groove = 1.0 - smoothstep(0.015, 0.105, v_scallop)
    lip_highlight = 1.0 - smoothstep(0.008, 0.045, np.abs(v_scallop - 0.955))
    side_seam = 1.0 - smoothstep(0.010, 0.048, np.minimum(u_loc, 1.0 - u_loc))

    wash = gouache_wash(h, w, seed=701)
    dust = tileable_fbm(h, w, base_fx=10, base_fy=10, octaves=3, persistence=0.55, seed=709) * 0.5 + 0.5

    # Traditional smoked silver-blue-charcoal ibushi-kawara (#454D59)
    base_r, base_g, base_b = hex_to_rgb01("#454D59")
    # Convex wave crest catches crisp sunlit summer sky sheen
    crest_lift = (smoothstep(0.45, 0.96, wave_h) ** 1.3) * 0.135 + lip_highlight * 0.065
    tile_var = (th - 0.5) * 0.055 + wash * 0.020 + dust * 0.020 * (1.0 - wave_h)

    r = np.clip((base_r + tile_var + crest_lift * 0.92) * (1.0 - lip_groove * 0.48 - side_seam * 0.20), 0.08, 0.64)
    g = np.clip((base_g + tile_var + crest_lift * 0.96) * (1.0 - lip_groove * 0.48 - side_seam * 0.20), 0.09, 0.68)
    b = np.clip((base_b + tile_var + crest_lift * 1.08 + (th2 - 0.5) * 0.02) * (1.0 - lip_groove * 0.46 - side_seam * 0.18), 0.11, 0.74)

    save_rgb(np.stack([r, g, b], axis=-1), "house_roof_albedo.png")

    # Glazed smoked ceramic kawara roughness (satin crests 0.42, dustier troughs 0.66)
    rough = np.clip(0.54 - crest_lift * 1.3 + (1.0 - wave_h) * 0.10 + lip_groove * 0.22 + wash * 0.04, 0.36, 0.85)
    save_gray(rough, "house_roof_roughness.png")

    # Strong sculpted kawara tile relief normal
    height = wave_h * 0.62 + step_slope * 0.28 - lip_groove * 0.36 - side_seam * 0.14 + wash * 0.025
    save_rgb(height_to_normal(height, strength=5.0, wrap_x=True, wrap_y=True), "house_roof_normal.png")

    ao = np.clip(1.0 - lip_groove * 0.50 - side_seam * 0.24 - (1.0 - wave_h) * 0.16, 0.35, 1.0)
    save_gray(ao, "house_roof_ao.png")

    # --- 7B. Weathered Coastal Japanese House Siding (Warm Clapboard & Plaster) ---
    boards = 14
    v_b = vv * boards
    bi = np.floor(v_b).astype(np.int32) % boards
    v_bl = v_b - np.floor(v_b)

    # Staggered vertical plank butt joints
    b_shift = np.sin(bi * 43.17 + 2.3) * 43758.5453
    b_shift = (b_shift - np.floor(b_shift)) * 2.0
    u_b = (uu * 2.0 + b_shift) % 2.0
    ui = np.floor(u_b).astype(np.int32) % 2
    u_bl = u_b - np.floor(u_b)

    bh = np.sin(bi * 19.7 + ui * 53.3) * 43758.5453
    bh = bh - np.floor(bh)

    wood_g = tileable_fbm(h, w, base_fx=6, base_fy=48, octaves=3, persistence=0.55, seed=727)
    w_wash = gouache_wash(h, w, seed=733)
    fine_g = np.sin(v_bl * 16.0 + wood_g * 2.4) * 0.016

    # Warm sun-bleached coastal timber-beige siding (#B8ACA0 matching Panel 1 right house)
    br, bg, bb = hex_to_rgb01("#B8ACA0")
    clap_shadow = 1.0 - smoothstep(0.02, 0.13, v_bl)  # soft shadow beneath overlapping clapboard edge
    butt_seam = 1.0 - smoothstep(0.004, 0.014, np.minimum(u_bl, 1.0 - u_bl))
    delta = (bh - 0.5) * 0.085 + wood_g * 0.032 + w_wash * 0.026 + fine_g

    wr = np.clip((br + delta) * (1.0 - clap_shadow * 0.28 - butt_seam * 0.22), 0.22, 0.92)
    wg = np.clip((bg + delta * 0.96) * (1.0 - clap_shadow * 0.29 - butt_seam * 0.22), 0.20, 0.90)
    wb = np.clip((bb + delta * 0.90) * (1.0 - clap_shadow * 0.30 - butt_seam * 0.22), 0.18, 0.86)

    save_rgb(np.stack([wr, wg, wb], axis=-1), "house_wall_albedo.png")
    wrough = np.clip(0.79 + (1.0 - bh) * 0.06 + wood_g * 0.04 + clap_shadow * 0.10, 0.68, 0.94)
    save_gray(wrough, "house_wall_roughness.png")
    wheight = 0.45 + v_bl * 0.38 - clap_shadow * 0.30 - butt_seam * 0.18 + wood_g * 0.09
    save_rgb(height_to_normal(wheight, strength=3.6, wrap_x=True, wrap_y=True), "house_wall_normal.png")
    wao = np.clip(1.0 - clap_shadow * 0.34 - butt_seam * 0.22, 0.52, 1.0)
    save_gray(wao, "house_wall_ao.png")


# ---------------------------------------------------------------------------
# 8. Sun-Bleached Coastal Seawall Concrete & Curbs (1024x1024 seamless)
#    seawall_concrete_{albedo,roughness,normal,ao}.png
# ---------------------------------------------------------------------------

def make_seawall_concrete_pbr():
    w, h = 1024, 1024
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, h, endpoint=False, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    broad = tileable_fbm(h, w, base_fx=4, base_fy=4, octaves=4, persistence=0.55, seed=809)
    med = tileable_fbm(h, w, base_fx=16, base_fy=16, octaves=4, persistence=0.56, seed=821)
    streaks = tileable_fbm(h, w, base_fx=24, base_fy=4, octaves=3, persistence=0.54, seed=827)
    rng_c = np.random.default_rng(839)
    pores_raw = rng_c.normal(0.0, 0.65, size=(h, w)).astype(np.float32)
    pores = np.asarray(
        Image.fromarray(np.clip((pores_raw * 0.3 + 0.5) * 255.0, 0, 255).astype(np.uint8), mode="L")
        .filter(ImageFilter.GaussianBlur(radius=1.0)),
        dtype=np.float32,
    ) / 255.0 * 2.0 - 1.0
    wash = gouache_wash(h, w, seed=853)

    # Formwork concrete panel joints (4 vertical x 2 horizontal, seamless)
    ux = (uu * 4.0) % 1.0
    vy = (vv * 2.0) % 1.0
    seam_x = 1.0 - smoothstep(0.003, 0.011, np.minimum(ux, 1.0 - ux))
    seam_y = 1.0 - smoothstep(0.003, 0.010, np.minimum(vy, 1.0 - vy))
    seam = np.maximum(seam_x, seam_y)

    # Perfectly circular recessed formwork tie-rod dimples (0.044/4 == 0.022/2 == 0.011 UV radius!)
    tie_d = np.minimum(
        np.sqrt(((ux - 0.25) / 0.044) ** 2 + ((vy - 0.50) / 0.022) ** 2),
        np.sqrt(((ux - 0.75) / 0.044) ** 2 + ((vy - 0.50) / 0.022) ** 2),
    )
    ties = 1.0 - smoothstep(0.55, 1.0, tie_d)

    # Sun-bleached coastal concrete #C1BDB5
    base_r, base_g, base_b = hex_to_rgb01("#C1BDB5")
    pit = smoothstep(0.65, 0.95, -pores) * 0.07
    stain = np.maximum(0.0, streaks) * 0.048
    delta = broad * 0.042 + med * 0.024 + wash * 0.022 - stain - pit

    r = np.clip((base_r + delta) * (1.0 - seam * 0.22 - ties * 0.24), 0.28, 0.94)
    g = np.clip((base_g + delta * 0.98) * (1.0 - seam * 0.22 - ties * 0.24), 0.28, 0.93)
    b = np.clip((base_b + delta * 0.94) * (1.0 - seam * 0.21 - ties * 0.23), 0.27, 0.91)

    save_rgb(np.stack([r, g, b], axis=-1), "seawall_concrete_albedo.png")
    rough = np.clip(0.83 + broad * 0.05 + med * 0.04 + pit * 0.5 + seam * 0.08, 0.72, 0.97)
    save_gray(rough, "seawall_concrete_roughness.png")
    height = 0.65 + broad * 0.08 + med * 0.12 - pit * 0.55 - seam * 0.36 - ties * 0.38
    save_rgb(height_to_normal(height, strength=3.0, wrap_x=True, wrap_y=True), "seawall_concrete_normal.png")
    ao = np.clip(1.0 - seam * 0.32 - ties * 0.34 - pit * 0.4, 0.48, 1.0)
    save_gray(ao, "seawall_concrete_ao.png")


# ---------------------------------------------------------------------------
# 9. Hand-Painted 90s Anime Foliage Cards (1024x1024 RGBA + Alpha + Normal + Roughness)
#    tree_canopy_{albedo,alpha,normal,roughness}.png
#    hydrangea_foliage_{albedo,alpha,normal,roughness}.png
# ---------------------------------------------------------------------------

def _draw_rotated_leaf(
    draw_rgb: ImageDraw.ImageDraw,
    draw_a: ImageDraw.ImageDraw,
    draw_h: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    length: float,
    width: float,
    angle_rad: float,
    fill_rgb: tuple[int, int, int],
    h_val: int,
    vein_rgb: tuple[int, int, int] | None = None,
):
    """Draw an organic pointed anime leaf polygon onto RGB, Alpha, and Height canvases."""
    ca, sa = math.cos(angle_rad), math.sin(angle_rad)
    # 8-point pointed leaf silhouette in local coords
    local_pts = [
        (-length * 0.52, 0.0),
        (-length * 0.22, -width * 0.44),
        (length * 0.12, -width * 0.50),
        (length * 0.42, -width * 0.24),
        (length * 0.56, 0.0),
        (length * 0.42, width * 0.24),
        (length * 0.12, width * 0.50),
        (-length * 0.22, width * 0.44),
    ]
    pts = [(cx + lx * ca - ly * sa, cy + lx * sa + ly * ca) for lx, ly in local_pts]
    draw_rgb.polygon(pts, fill=fill_rgb)
    draw_a.polygon(pts, fill=255)
    draw_h.polygon(pts, fill=h_val)

    if vein_rgb is not None:
        p0 = (cx - length * 0.42 * ca, cy - length * 0.42 * sa)
        p1 = (cx + length * 0.44 * ca, cy + length * 0.44 * sa)
        draw_rgb.line([p0, p1], fill=vein_rgb, width=max(1, int(width * 0.08)))


def make_foliage_pbr():
    # --- 9A. Overhanging Summer Tree Canopy Leaf Cluster (1024x1024 RGBA) ---
    # Airy enough around edges to cast authentic dappled sunlight leaf shadows onto the sloped road!
    size = 1024
    rng = np.random.default_rng(901)

    rgb_img = Image.new("RGB", (size, size), (45, 86, 46))
    a_img = Image.new("L", (size, size), 0)
    h_img = Image.new("L", (size, size), 0)

    dr = ImageDraw.Draw(rgb_img)
    da = ImageDraw.Draw(a_img)
    dh = ImageDraw.Draw(h_img)

    # Subtle dark wooden twigs radiating from cluster base/center
    branch_specs = [
        ((512, 880), (512, 500), 16),
        ((512, 640), (260, 420), 11),
        ((512, 610), (770, 400), 11),
        ((512, 500), (350, 220), 9),
        ((512, 500), (690, 230), 9),
        ((350, 460), (180, 560), 8),
        ((690, 460), (850, 560), 8),
    ]
    for p0, p1, bw in branch_specs:
        dr.line([p0, p1], fill=(56, 46, 36), width=bw)
        da.line([p0, p1], fill=255, width=bw)
        dh.line([p0, p1], fill=95, width=bw)

    # Build 4 painterly depth layers from deep shadow foliage -> sunlit yellow-emerald crown tips
    # Clustered around 7 sub-boughs so natural sky/sun gaps remain for dappled shadow casting!
    bough_centers = [
        (512, 480, 230),
        (290, 440, 185),
        (735, 435, 185),
        (360, 250, 170),
        (665, 255, 170),
        (230, 620, 155),
        (790, 615, 155),
        (512, 700, 175),
    ]

    leaf_layers = [
        # (count, scale_range, base_rgb, vein_rgb, height_val, y_bias)
        (260, (66, 112), (31, 68, 46), (24, 54, 36), 115, 22),     # deep cool forest-teal shadow leaves
        (280, (58, 98), (56, 108, 52), (44, 88, 42), 155, 6),      # lush mid-tone summer canopy green
        (230, (48, 86), (86, 142, 62), (108, 162, 74), 195, -14),  # sunlit emerald-olive foliage
        (140, (36, 68), (134, 182, 78), (160, 202, 98), 235, -34), # bright golden-sunlit upper leaf tips
    ]

    for count, (lmin, lmax), (br, bg, bb), (vr, vg, vb), hv, y_bias in leaf_layers:
        for _ in range(count):
            bcx, bcy, brad = bough_centers[int(rng.integers(0, len(bough_centers)))]
            rad = math.sqrt(rng.random()) * brad
            ang = rng.uniform(0.0, math.tau)
            lx = bcx + math.cos(ang) * rad
            ly = bcy + math.sin(ang) * rad + y_bias
            # Keep clean margin from texture borders so alpha never clips harshly
            if not (76 < lx < size - 76 and 76 < ly < size - 76):
                continue
            length = float(rng.uniform(lmin, lmax))
            width = length * float(rng.uniform(0.42, 0.56))
            leaf_ang = math.atan2(ly - bcy, lx - bcx) + float(rng.uniform(-0.85, 0.85))
            j = int(rng.integers(-14, 15))
            col = (
                int(np.clip(br + j, 18, 225)),
                int(np.clip(bg + j, 36, 232)),
                int(np.clip(bb + int(j * 0.6), 22, 165)),
            )
            vcol = (
                int(np.clip(vr + j, 16, 238)),
                int(np.clip(vg + j, 30, 242)),
                int(np.clip(vb + int(j * 0.6), 18, 175)),
            )
            _draw_rotated_leaf(dr, da, dh, lx, ly, length, width, leaf_ang, col, hv, vcol)

    # Subtle anime gouache wash over RGB
    rgb_arr = np.asarray(rgb_img, dtype=np.float32) / 255.0
    a_arr = np.asarray(a_img.filter(ImageFilter.GaussianBlur(radius=0.8)), dtype=np.float32) / 255.0
    h_arr = np.asarray(h_img.filter(ImageFilter.GaussianBlur(radius=1.8)), dtype=np.float32) / 255.0
    wash = gouache_wash(size, size, seed=911) * 0.028
    rgb_arr = np.clip(rgb_arr + wash[:, :, None], 0.04, 0.96)

    rgba_tree = np.concatenate([rgb_arr, a_arr[:, :, None]], axis=-1)
    rgba_tree = bleed_rgb_into_transparent(rgba_tree, passes=12)
    save_rgba(rgba_tree, "tree_canopy_albedo.png")
    save_gray(a_arr, "tree_canopy_alpha.png")
    save_rgb(height_to_normal(h_arr, strength=3.4, wrap_x=False, wrap_y=False), "tree_canopy_normal.png")
    save_gray(np.clip(0.62 - h_arr * 0.14 + wash * 1.2, 0.42, 0.78), "tree_canopy_roughness.png")

    # --- 9B. Kamakura Hydrangea (紫阳花 / Ajisai) Bush Cluster (1024x1024 RGBA) ---
    # Lush glossy green serrated hydrangea leaves + 6 pastel lavender-blue & soft lilac-pink flower heads!
    rng2 = np.random.default_rng(947)
    h_rgb = Image.new("RGB", (size, size), (42, 82, 46))
    h_a = Image.new("L", (size, size), 0)
    h_ht = Image.new("L", (size, size), 0)

    hdr = ImageDraw.Draw(h_rgb)
    hda = ImageDraw.Draw(h_a)
    hdh = ImageDraw.Draw(h_ht)

    # First paint broad glossy hydrangea leaves forming a rich rounded shrub base
    for count, (lmin, lmax), (br, bg, bb), (vr, vg, vb), hv in [
        (190, (92, 148), (28, 66, 40), (42, 86, 52), 95),
        (190, (78, 128), (52, 102, 54), (82, 134, 68), 135),
        (110, (66, 110), (76, 130, 62), (112, 162, 82), 165),
    ]:
        for _ in range(count):
            rad = math.sqrt(rng2.random()) * 390.0
            ang = rng2.uniform(0.0, math.tau)
            lx = size * 0.5 + math.cos(ang) * rad * 1.06
            ly = size * 0.54 + math.sin(ang) * rad * 0.90
            if not (80 < lx < size - 80 and 80 < ly < size - 80):
                continue
            length = float(rng2.uniform(lmin, lmax))
            width = length * float(rng2.uniform(0.58, 0.72))  # hydrangea leaves are wide & lush!
            leaf_ang = math.atan2(ly - size * 0.54, lx - size * 0.5) + float(rng2.uniform(-0.7, 0.7))
            j = int(rng2.integers(-12, 13))
            col = (int(np.clip(br + j, 16, 210)), int(np.clip(bg + j, 34, 220)), int(np.clip(bb + j // 2, 20, 150)))
            vcol = (int(np.clip(vr + j, 22, 230)), int(np.clip(vg + j, 44, 235)), int(np.clip(vb + j // 2, 26, 165)))
            _draw_rotated_leaf(hdr, hda, hdh, lx, ly, length, width, leaf_ang, col, hv, vcol)

    # Now paint 7 iconic spherical pastel Kamakura hydrangea flower clusters (lavender-blue, periwinkle, blush-lilac)
    # Matching Panel 1 left retaining wall!
    clusters = [
        # (cx, cy, radius, shadow_rgb, mid_rgb, lit_rgb)
        (315, 360, 132, (112, 126, 186), (156, 174, 232), (218, 226, 250)),  # sunlit lavender-blue
        (560, 315, 146, (124, 124, 184), (176, 172, 230), (232, 226, 250)),  # periwinkle-violet
        (745, 455, 124, (148, 122, 172), (204, 172, 218), (242, 224, 246)),  # soft pastel pink-lilac
        (430, 560, 138, (110, 130, 188), (158, 182, 234), (218, 232, 252)),  # sky-blue ajisai
        (645, 625, 118, (132, 126, 182), (186, 174, 226), (235, 224, 248)),  # soft lavender
        (250, 585, 108, (128, 118, 170), (184, 166, 216), (234, 220, 244)),  # dusty violet-pink
        (490, 420, 115, (146, 124, 176), (206, 178, 222), (244, 230, 248)),  # blush lilac highlight
    ]

    for ccx, ccy, crad, c_shad, c_mid, c_lit in clusters:
        # Soft shaded flower dome bed under florets
        hdr.ellipse([ccx - crad * 0.88, ccy - crad * 0.88, ccx + crad * 0.88, ccy + crad * 0.88], fill=c_shad)
        hda.ellipse([ccx - crad * 0.88, ccy - crad * 0.88, ccx + crad * 0.88, ccy + crad * 0.88], fill=255)
        hdh.ellipse([ccx - crad * 0.88, ccy - crad * 0.88, ccx + crad * 0.88, ccy + crad * 0.88], fill=185)

        # Draw ~65 hand-painted 4-petal hydrangea florets across each spherical bloom
        # Sorted from bottom-back (shaded) to top-left sunlit crown!
        florets = []
        for _ in range(72):
            fr = math.sqrt(rng2.random()) * crad * 0.96
            fa = rng2.uniform(0.0, math.tau)
            fx = ccx + math.cos(fa) * fr
            fy = ccy + math.sin(fa) * fr
            # Sunlight from upper-left (-0.6, -0.8)
            nx = (fx - ccx) / (crad + 1e-5)
            ny = (fy - ccy) / (crad + 1e-5)
            nz = math.sqrt(max(0.05, 1.0 - min(0.95, nx * nx + ny * ny)))
            lit = np.clip(-nx * 0.45 - ny * 0.55 + nz * 0.55, 0.0, 1.0)
            florets.append((lit, fx, fy, float(rng2.uniform(13.0, 22.0)), float(rng2.uniform(0.0, math.tau))))

        florets.sort(key=lambda item: item[0])
        for lit, fx, fy, fsize, frot in florets:
            if lit < 0.45:
                t = lit / 0.45
                base_c = tuple(int(c_shad[i] * (1.0 - t) + c_mid[i] * t) for i in range(3))
            else:
                t = (lit - 0.45) / 0.55
                base_c = tuple(int(c_mid[i] * (1.0 - t) + c_lit[i] * t) for i in range(3))
            # Slight petal color variation
            j = int(rng2.integers(-10, 11))
            pcol = tuple(int(np.clip(base_c[i] + j, 50, 253)) for i in range(3))
            hv = int(190 + lit * 62)

            # 4 rounded diamond/oval petals arranged crosswise
            for p_idx in range(4):
                pa = frot + p_idx * (math.pi * 0.5)
                px = fx + math.cos(pa) * fsize * 0.62
                py = fy + math.sin(pa) * fsize * 0.62
                pr = fsize * 0.54
                hdr.ellipse([px - pr, py - pr, px + pr, py + pr], fill=pcol)
                hda.ellipse([px - pr, py - pr, px + pr, py + pr], fill=255)
                hdh.ellipse([px - pr, py - pr, px + pr, py + pr], fill=hv)

            # Tiny sunlit creamy-yellow/violet floret center dot
            dot_c = (242, 240, 206) if lit > 0.45 else (152, 156, 202)
            hdr.ellipse([fx - 3.5, fy - 3.5, fx + 3.5, fy + 3.5], fill=dot_c)

    hrgb_arr = np.asarray(h_rgb, dtype=np.float32) / 255.0
    ha_arr = np.asarray(h_a.filter(ImageFilter.GaussianBlur(radius=0.8)), dtype=np.float32) / 255.0
    hh_arr = np.asarray(h_ht.filter(ImageFilter.GaussianBlur(radius=1.6)), dtype=np.float32) / 255.0
    hwash = gouache_wash(size, size, seed=967) * 0.022
    hrgb_arr = np.clip(hrgb_arr + hwash[:, :, None], 0.04, 0.99)

    rgba_hyd = np.concatenate([hrgb_arr, ha_arr[:, :, None]], axis=-1)
    rgba_hyd = bleed_rgb_into_transparent(rgba_hyd, passes=12)
    save_rgba(rgba_hyd, "hydrangea_foliage_albedo.png")
    save_gray(ha_arr, "hydrangea_foliage_alpha.png")
    save_rgb(height_to_normal(hh_arr, strength=3.2, wrap_x=False, wrap_y=False), "hydrangea_foliage_normal.png")
    save_gray(np.clip(0.58 - hh_arr * 0.12 + hwash * 1.2, 0.38, 0.78), "hydrangea_foliage_roughness.png")


# ---------------------------------------------------------------------------
# 10. Shonan Summer Coastal Sky Dome (2048x1024) + Ocean Wave Normal (1024x1024)
#     shonan_sky_albedo.png      (full equirectangular: v=0 zenith, v=0.5 horizon, v=0.5..1 sea reflection)
#     shonan_sky_dome_albedo.png (upper hemisphere 0..1: v=0 zenith, v=1.0 horizon)
#     ocean_water_normal.png     (seamless coastal Shonan wave ripple normal map)
# ---------------------------------------------------------------------------

def _render_shonan_sky_band(w: int, h_sky: int) -> np.ndarray:
    """
    Render the upper-hemisphere 90s Japanese anime Shonan summer coastal sky (h_sky x w),
    strictly seamless horizontally in U, with vivid cerulean zenith fading to luminous
    turquoise-white horizon and hand-painted sculpted cumulus clouds matching the reference!
    """
    u = np.linspace(0.0, 1.0, w, endpoint=False, dtype=np.float32)
    # v_sky: 0.0 = zenith, 1.0 = horizon
    v_sky = np.linspace(0.0, 1.0, h_sky, dtype=np.float32)
    uu, vv = np.meshgrid(u, v_sky)

    # Rich 4-stop anime summer sky gradient (matched directly to Panels 1-3!)
    # Zenith #257CD2 -> Upper-Mid #4CA4EC -> Lower-Mid #8BD2F6 -> Horizon #E4F7FC
    c0 = np.array(hex_to_rgb01("#257CD2"), dtype=np.float32)
    c1 = np.array(hex_to_rgb01("#4EA6EE"), dtype=np.float32)
    c2 = np.array(hex_to_rgb01("#8CD4F7"), dtype=np.float32)
    c3 = np.array(hex_to_rgb01("#E6F8FC"), dtype=np.float32)

    t1 = smoothstep(0.00, 0.42, vv)[:, :, None]
    t2 = smoothstep(0.36, 0.80, vv)[:, :, None]
    t3 = smoothstep(0.74, 1.00, vv)[:, :, None]

    sky = c0 * (1.0 - t1) + c1 * t1
    sky = sky * (1.0 - t2) + c2 * t2
    sky = sky * (1.0 - t3) + c3 * t3

    # Subtle coastal watercolor sky wash
    sky_wash = tileable_fbm(h_sky, w, base_fx=4, base_fy=2, octaves=3, persistence=0.5, seed=1009) * 0.018
    sky = np.clip(sky + sky_wash[:, :, None], 0.05, 0.99)

    # --- Authentic 90s Hand-Painted Anime Summer Cumulus Clouds (Seamless in U!) ---
    # Multi-octave domain-warped seamless fBm cloud fields with directional top-left
    # self-shadowing (zero stacked oval pebbles — organic windswept Shonan summer clouds!).
    # Gentle diagonal trade-wind shear (matches breezy summer sky in Panels 1-3!)
    shear_u = (uu + vv * 0.28) % 1.0

    # Domain warp for billowing hand-painted cloud edges
    dw_x = tileable_fbm(h_sky, w, base_fx=6, base_fy=4, octaves=4, persistence=0.55, seed=1031)
    dw_y = tileable_fbm(h_sky, w, base_fx=6, base_fy=4, octaves=4, persistence=0.55, seed=1039)

    # Primary cumulus cloud mass (broad billowing towers & scattered fair-weather patches)
    c_macro = tileable_fbm(h_sky, w, base_fx=5, base_fy=3, octaves=4, persistence=0.56, seed=1051)
    c_billow = tileable_fbm(h_sky, w, base_fx=12, base_fy=7, octaves=5, persistence=0.56, seed=1063)
    c_wisp = tileable_fbm(h_sky, w, base_fx=18, base_fy=10, octaves=4, persistence=0.54, seed=1087)

    # Sample domain-warped indices seamlessly in U, clamped in V
    gy, gx = np.indices((h_sky, w), dtype=np.float32)
    wx = (gx + dw_x * (w * 0.026) + (vv * 0.22 * w)) % w
    wy = np.clip(gy + dw_y * (h_sky * 0.048), 0.0, float(h_sky - 1.001))
    ix0 = np.floor(wx).astype(np.int32) % w
    iy0 = np.floor(wy).astype(np.int32)
    ix1 = (ix0 + 1) % w
    iy1 = np.minimum(iy0 + 1, h_sky - 1)
    fx = wx - np.floor(wx)
    fy = wy - np.floor(wy)

    def bilerp(field: np.ndarray) -> np.ndarray:
        return (
            field[iy0, ix0] * (1.0 - fx) * (1.0 - fy)
            + field[iy0, ix1] * fx * (1.0 - fy)
            + field[iy1, ix0] * (1.0 - fx) * fy
            + field[iy1, ix1] * fx * fy
        )

    w_macro = bilerp(c_macro)
    w_billow = bilerp(c_billow)
    w_wisp = bilerp(c_wisp)

    # Two natural summer cloud altitude bands matching Panels 1-3:
    # 1) Main horizon-to-mid cumulus band (vv ~ 0.42..0.88)
    # 2) Airy upper diagonal fair-weather puffs (vv ~ 0.12..0.52)
    band_main = np.exp(-((vv - 0.66) ** 2) / 0.036)
    band_high = np.exp(-((vv - 0.30) ** 2) / 0.026) * 0.72
    band_env = np.maximum(band_main, band_high) * (1.0 - smoothstep(0.84, 0.97, vv)) * smoothstep(0.05, 0.16, vv)

    # Billowing cauliflower density field (ridge-boosted for crisp puffy anime cloud tops!)
    puff_ridge = 1.0 - np.abs(w_billow)
    raw_density = (w_macro * 0.56 + w_billow * 0.32 + puff_ridge * 0.24 + w_wisp * 0.14 + 0.16) * band_env
    # Crisp painterly anime silhouette threshold
    cloud_alpha = smoothstep(0.24, 0.56, raw_density)
    # Soft feathery secondary cloud wisps around main clouds
    wisp_alpha = smoothstep(0.16, 0.46, (w_wisp * 0.5 + w_macro * 0.5 + 0.22) * band_env) * 0.36
    total_alpha = np.clip(np.maximum(cloud_alpha, wisp_alpha), 0.0, 0.97)

    # Directional top-left sunlight self-shadowing (classic Makoto Shinkai / 90s anime cloud painting!)
    # Compare density at (x, y) against density slightly up-left (toward sun)
    shift_u = max(4, int(w * 0.008))
    shift_v = max(4, int(h_sky * 0.022))
    sun_occluder = np.roll(np.pad(raw_density, ((shift_v, 0), (0, 0)), mode="edge")[:-shift_v, :], shift_u, axis=1)
    # Positive where current pixel is on a sunlit upper/left crest; negative on shaded cloud belly!
    crest_diff = raw_density - sun_occluder
    belly_depth = smoothstep(0.32, 0.85, vv) * 0.28
    lit_factor = smoothstep(-0.14, 0.14, crest_diff + 0.05 - belly_depth * 0.35 + w_billow * 0.06)

    # 3-stop painterly 90s anime cloud palette:
    # Cool soft sky-periwinkle belly (#97BCE0) -> Luminous cool white (#E8F4FC) -> Sunlit warm cream crown (#FFFDF7)
    cl_shadow = np.array(hex_to_rgb01("#93BBE2"), dtype=np.float32)
    cl_mid = np.array(hex_to_rgb01("#EBF5FC"), dtype=np.float32)
    cl_top = np.array(hex_to_rgb01("#FFFDF8"), dtype=np.float32)

    t_cl1 = smoothstep(0.0, 0.52, lit_factor)[:, :, None]
    t_cl2 = smoothstep(0.42, 0.96, lit_factor)[:, :, None]
    cloud_col = cl_shadow * (1.0 - t_cl1) + cl_mid * t_cl1
    cloud_col = cloud_col * (1.0 - t_cl2) + cl_top * t_cl2

    # Composite hand-painted summer clouds cleanly onto vivid cerulean->turquoise sky
    out = sky * (1.0 - total_alpha[:, :, None] * 0.95) + cloud_col * (total_alpha[:, :, None] * 0.95)
    return np.clip(out, 0.04, 0.995)


def make_sky_and_ocean():
    w, h = 2048, 1024

    # 10A) Upper-hemisphere dome map (v=0 zenith -> v=1 horizon)
    dome_sky = _render_shonan_sky_band(w, h)
    save_rgb(dome_sky, "shonan_sky_dome_albedo.png")

    # 10B) Full Equirectangular Sky Map (v=0..0.52 upper sky, v=0.52..1.0 luminous Shonan sea reflection)
    h_top = int(h * 0.52)
    h_bot = h - h_top
    top_sky = _render_shonan_sky_band(w, h_top)

    # Smooth sunlit horizon-to-Shonan-turquoise lower hemisphere (prevents dark lower horizon reflections!)
    v_bot = np.linspace(0.0, 1.0, h_bot, dtype=np.float32)[:, None]
    c_hor = np.array(hex_to_rgb01("#E6F8FC"), dtype=np.float32)
    c_sea_near = np.array(hex_to_rgb01("#4FAED2"), dtype=np.float32)
    c_sea_deep = np.array(hex_to_rgb01("#2373A8"), dtype=np.float32)

    tb1 = smoothstep(0.0, 0.28, v_bot)[:, :, None]
    tb2 = smoothstep(0.22, 1.0, v_bot)[:, :, None]
    bot = c_hor * (1.0 - tb1) + c_sea_near * tb1
    bot = bot * (1.0 - tb2) + c_sea_deep * tb2
    bot = np.broadcast_to(bot, (h_bot, w, 3)).copy()

    equirect = np.concatenate([top_sky, bot], axis=0)
    save_rgb(equirect, "shonan_sky_albedo.png")

    # 10C) Seamless Coastal Shonan Ocean Wave Ripple Normal Map (1024x1024)
    ow, oh = 1024, 1024
    ou = np.linspace(0.0, 1.0, ow, endpoint=False, dtype=np.float32)
    ov = np.linspace(0.0, 1.0, oh, endpoint=False, dtype=np.float32)
    ouu, ovv = np.meshgrid(ou, ov)

    # Anisotropic horizontal coastal swells + sparkling summer wind ripples (seamless!)
    swell1 = np.sin(ovv * math.tau * 8.0 + np.sin(ouu * math.tau * 2.0) * 0.9) * 0.32
    swell2 = np.sin(ovv * math.tau * 18.0 - ouu * math.tau * 3.0 + 0.8) * 0.18
    chop_h = tileable_fbm(oh, ow, base_fx=12, base_fy=32, octaves=4, persistence=0.55, seed=1103) * 0.34
    sparkle = tileable_fbm(oh, ow, base_fx=32, base_fy=64, octaves=3, persistence=0.52, seed=1117) * 0.18

    wave_h = 0.50 + swell1 + swell2 + chop_h + sparkle
    save_rgb(height_to_normal(wave_h, strength=2.4, wrap_x=True, wrap_y=True), "ocean_water_normal.png")


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    print(f"[START] Generating Kamakura Crossing Hand-Painted Anime PBR Suite -> {TEX_DIR}")
    make_asphalt_pbr()
    make_stone_wall_pbr()
    make_enoden_body_pbr()
    make_crossing_stripes_pbr()
    make_signs()
    make_railway_pbr()
    make_house_pbr()
    make_seawall_concrete_pbr()
    make_foliage_pbr()
    make_sky_and_ocean()
    print("[DONE] All Kamakura Crossing PBR textures generated successfully.")
