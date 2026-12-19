"""Extract the 6x3 Kamakura / Slam Dunk chibi avatar sheet into a clean
transparent 1536x3072 sprite atlas matching `shohoku_chibi_atlas.png` conventions.

Output:
  - packages/remotion-engine/public/sprites/kamakura_chibi_atlas.png
  - apps/web/public/sprites/kamakura_chibi_atlas.png
  - preview composite in scratch/kamakura_chibi_atlas_preview.png (optional arg)
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

SRC_IMAGE = Path(
    r"C:/Users/123/.gemini/antigravity/brain/6a95f53f-6093-42c8-a1b5-0ad1a956b6db/.user_uploaded/media_1797642706009_97fa5c95.jpg"
)
REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_REMOTION = REPO_ROOT / "packages/remotion-engine/public/sprites/kamakura_chibi_atlas.png"
OUT_WEB = REPO_ROOT / "apps/web/public/sprites/kamakura_chibi_atlas.png"

ATLAS_COLS = 3
ATLAS_ROWS = 6
CELL_SIZE = 512
HEAD_ANCHOR_X = 234  # Matches shohoku_chibi_atlas.png convention
HEAD_ANCHOR_Y = 262
TARGET_HEAD_HEIGHT = 368
TARGET_MAX_WIDTH = 446  # Guarantees generous transparent margin for Col 2 star + sparks


def fit_bg_field(rgb: np.ndarray) -> np.ndarray:
    """Fit a smooth linear RGB plane to the neutral warm-grey background corners/borders."""
    h, w, _ = rgb.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Sample thin outer margin strips where background is guaranteed (exclude top hair of row 0)
    mask = np.zeros((h, w), dtype=bool)
    mask[:, :8] = True
    mask[:, w - 8 :] = True
    mask[h - 6 :, :] = True
    mask[:3, :40] = True
    mask[:3, w - 40 :] = True

    pts = rgb[mask].astype(np.float32)
    # Keep only neutral bright-grey samples (reject any stray hair pixels touching edge)
    lum = pts.mean(axis=1)
    sat = pts.max(axis=1) - pts.min(axis=1)
    keep = (lum > 165) & (lum < 225) & (sat < 22)

    xs = xx[mask][keep]
    ys = yy[mask][keep]
    ys_rgb = pts[keep]

    A = np.stack([np.ones_like(xs), xs / w, ys / h], axis=1)
    coeffs, _, _, _ = np.linalg.lstsq(A, ys_rgb, rcond=None)

    bg = (
        coeffs[0]
        + (xx / w)[..., None] * coeffs[1]
        + (yy / h)[..., None] * coeffs[2]
    )
    return bg.astype(np.float32)


def find_cell_bounds(fg_mask: np.ndarray) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    """Find clean row/col ranges for the 6x3 grid using smoothed axis projections."""
    h, w = fg_mask.shape

    # Row boundaries: 6 evenly spaced bands refined by local minimum density
    row_proj = fg_mask.sum(axis=1).astype(np.float32)
    row_splits = [0]
    for r in range(1, ATLAS_ROWS):
        nominal = int(round(r * h / ATLAS_ROWS))
        lo = max(1, nominal - 18)
        hi = min(h - 1, nominal + 18)
        split = lo + int(np.argmin(row_proj[lo:hi]))
        row_splits.append(split)
    row_splits.append(h)

    col_proj = fg_mask.sum(axis=0).astype(np.float32)
    col_splits = [0]
    for c in range(1, ATLAS_COLS):
        nominal = int(round(c * w / ATLAS_COLS))
        lo = max(1, nominal - 24)
        hi = min(w - 1, nominal + 24)
        split = lo + int(np.argmin(col_proj[lo:hi]))
        col_splits.append(split)
    col_splits.append(w)

    row_ranges = [(row_splits[r], row_splits[r + 1]) for r in range(ATLAS_ROWS)]
    col_ranges = [(col_splits[c], col_splits[c + 1]) for c in range(ATLAS_COLS)]
    return row_ranges, col_ranges


def compute_cell_alpha(cell_rgb: np.ndarray, cell_bg: np.ndarray) -> np.ndarray:
    """Remove exterior + tiny enclosed warm-grey background pockets while preserving
    all skin, hair, eyes, white sclera, teeth, glasses, and yellow stars."""
    h, w, _ = cell_rgb.shape
    diff = np.linalg.norm(cell_rgb.astype(np.float32) - cell_bg, axis=2)
    max_c = cell_rgb.max(axis=2).astype(np.float32)
    min_c = cell_rgb.min(axis=2).astype(np.float32)
    sat = max_c - min_c
    # Neutral warm grey matching local background closely
    bg_like = (diff < 28.0) & (sat < 22.0)

    # Also allow slightly softer edge anti-aliased bg pixels during flood-fill
    bg_flood_candidate = (diff < 36.0) & (sat < 26.0)

    # Flood-fill from all 4 cell borders to detect exterior background
    border_seed = np.zeros((h, w), dtype=bool)
    border_seed[0, :] = True
    border_seed[-1, :] = True
    border_seed[:, 0] = True
    border_seed[:, -1] = True

    structure = np.ones((3, 3), dtype=bool)
    ext_bg = ndimage.binary_propagation(border_seed & bg_flood_candidate, mask=bg_flood_candidate, structure=structure)

    # Detect enclosed interior background pockets (e.g., hair gaps, between star sparks, hair-neck corner)
    # Require VERY tight match to the warm-grey background so white eyes/teeth (which are much brighter, lum~245+)
    # and skin (much higher saturation, sat~30+) are NEVER touched.
    cell_lum = cell_rgb.astype(np.float32).mean(axis=2)
    bg_lum = cell_bg.mean(axis=2)
    tight_bg = (diff < 14.0) & (sat < 13.0) & (np.abs(cell_lum - bg_lum) < 10.0) & (~ext_bg)
    labeled, num = ndimage.label(tight_bg, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]]))
    pocket_bg = np.zeros((h, w), dtype=bool)
    for lbl in range(1, num + 1):
        comp = labeled == lbl
        area = int(comp.sum())
        if area >= 2:
            pocket_bg |= comp

    # Soften boundary by 1px where pixels blend between ink outline and background
    hard_bg = ext_bg | pocket_bg
    alpha = (~hard_bg).astype(np.float32)

    # Smooth feather only on immediate 1-px exterior/pocket edge matching bg tint
    near_bg = ndimage.binary_dilation(hard_bg, structure=structure, iterations=1) & (~hard_bg)
    # Ink/outline pixels are much darker than bg; leave them opaque. Blend only semi-grey edge halo.
    edge_blend = np.clip((diff - 10.0) / 34.0, 0.0, 1.0)
    # Stronger opacity for darker ink pixels so black outlines stay razor-crisp
    ink_keep = np.clip((bg_lum - cell_lum - 18.0) / 70.0, 0.0, 1.0)
    edge_alpha = np.maximum(edge_blend, ink_keep)
    # Also keep saturated yellow star edges crisp
    sat_keep = np.clip((sat - 22.0) / 35.0, 0.0, 1.0)
    edge_alpha = np.maximum(edge_alpha, sat_keep)

    alpha[near_bg] = np.minimum(alpha[near_bg], edge_alpha[near_bg])

    # Remove tiny isolated 1-2px JPEG dust specks
    fg_bin = alpha > 0.25
    lbl_fg, n_fg = ndimage.label(fg_bin, structure=structure)
    for l_idx in range(1, n_fg + 1):
        comp = lbl_fg == l_idx
        if int(comp.sum()) < 8:
            alpha[comp] = 0.0

    return np.clip(alpha, 0.0, 1.0)


def bleed_rgb_into_transparent(rgb: np.ndarray, alpha: np.ndarray, iterations: int = 8) -> np.ndarray:
    """Propagate crisp edge foreground RGB into transparent pixels so bilinear upscaling
    and GPU mipmaps NEVER pull warm-grey background color into the silhouette."""
    out = rgb.astype(np.float32).copy()
    valid = alpha > 0.35
    structure = np.ones((3, 3), dtype=float)
    structure[1, 1] = 0.0

    for _ in range(iterations):
        if valid.all():
            break
        v_f = valid.astype(np.float32)
        count = ndimage.convolve(v_f, structure, mode="constant", cval=0.0)
        fill = (~valid) & (count > 0)
        if not fill.any():
            break
        for ch in range(3):
            s = ndimage.convolve(out[:, :, ch] * v_f, structure, mode="constant", cval=0.0)
            out[:, :, ch][fill] = s[fill] / count[fill]
        valid |= fill

    return np.clip(out, 0, 255).astype(np.uint8)


def find_head_component_center_x(alpha: np.ndarray) -> float:
    """Find the horizontal center of the main head silhouette (ignoring Col 2's star/sparks)."""
    fg = alpha > 0.35
    labeled, num = ndimage.label(fg, structure=np.ones((3, 3), dtype=bool))
    if num == 0:
        return alpha.shape[1] * 0.5
    # Main head is always the largest connected component
    counts = np.bincount(labeled.ravel())[1:]
    head_label = 1 + int(np.argmax(counts))
    head_mask = labeled == head_label
    xs = np.nonzero(head_mask)[1]
    return float(xs.min() + xs.max()) * 0.5


def build_atlas(preview_path: Path | None = None) -> dict:
    im = Image.open(SRC_IMAGE).convert("RGB")
    rgb = np.array(im)
    bg_field = fit_bg_field(rgb)

    diff_all = np.linalg.norm(rgb.astype(np.float32) - bg_field, axis=2)
    fg_coarse = diff_all > 30.0
    row_ranges, col_ranges = find_cell_bounds(fg_coarse)

    print("Row splits:", row_ranges)
    print("Col splits:", col_ranges)

    atlas = Image.new("RGBA", (ATLAS_COLS * CELL_SIZE, ATLAS_ROWS * CELL_SIZE), (0, 0, 0, 0))
    head_heights = []
    min_margins = []

    for r in range(ATLAS_ROWS):
        y0, y1 = row_ranges[r]
        # Compute uniform row scale from Col 0 & Col 1 head heights so all 3 expressions match scale
        row_cells = []
        row_alphas = []
        for c in range(ATLAS_COLS):
            x0, x1 = col_ranges[c]
            pad_y0 = max(0, y0 - 2)
            pad_y1 = min(rgb.shape[0], y1 + 2)
            pad_x0 = max(0, x0 - 2)
            pad_x1 = min(rgb.shape[1], x1 + 2)
            # Only keep pixels belonging to this cell's rough bounds when clearing border leaks
            cell_rgb = rgb[pad_y0:pad_y1, pad_x0:pad_x1].copy()
            cell_bg = bg_field[pad_y0:pad_y1, pad_x0:pad_x1]
            alpha = compute_cell_alpha(cell_rgb, cell_bg)

            # Remove tiny neighbor intrusions on very top/bottom/left/right 2px padding
            # by keeping components whose centroid lies inside the cell body
            fg = alpha > 0.20
            lbl, n_lbl = ndimage.label(fg, structure=np.ones((3, 3), dtype=bool))
            if n_lbl > 1:
                counts = np.bincount(lbl.ravel())[1:]
                main_lbl = 1 + int(np.argmax(counts))
                main_mask = lbl == main_lbl
                mys, mxs = np.nonzero(main_mask)
                mh0, mh1 = int(mys.min()), int(mys.max())
                mw0, mw1 = int(mxs.min()), int(mxs.max())
                for l_i in range(1, n_lbl + 1):
                    if l_i == main_lbl:
                        continue
                    comp = lbl == l_i
                    cys, cxs = np.nonzero(comp)
                    cy, cx = float(cys.mean()), float(cxs.mean())
                    # On Col 2, preserve star + spark lines on upper-right of the head
                    is_col2_star = (
                        c == 2
                        and cx > mw1 - 18
                        and cy < (mh0 + (mh1 - mh0) * 0.65)
                        and int(comp.sum()) >= 12
                    )
                    if not is_col2_star:
                        # Also reject slivers stuck to top/bottom/left cell borders
                        if int(comp.sum()) < 220 or cys.min() <= 1 or cys.max() >= cell_rgb.shape[0] - 2:
                            alpha[comp] = 0.0

            row_cells.append(cell_rgb)
            row_alphas.append(alpha)

        # Measure main head height & width across all 3 expressions in this row
        row_head_hs = []
        row_head_ys = []
        row_head_cxs = []
        row_total_widths_from_anchor = []

        for c in range(ATLAS_COLS):
            a = row_alphas[c]
            fg = a > 0.25
            lbl, _ = ndimage.label(fg, structure=np.ones((3, 3), dtype=bool))
            counts = np.bincount(lbl.ravel())[1:]
            main_mask = lbl == (1 + int(np.argmax(counts)))
            mys, mxs = np.nonzero(main_mask)
            row_head_hs.append(float(mys.max() - mys.min() + 1))
            row_head_ys.append(0.5 * (float(mys.min()) + float(mys.max())))
            hcx = 0.5 * (float(mxs.min()) + float(mxs.max()))
            row_head_cxs.append(hcx)

            ays, axs = np.nonzero(fg)
            left_span = hcx - float(axs.min())
            right_span = float(axs.max()) - hcx
            row_total_widths_from_anchor.append((left_span, right_span))

        median_h = float(np.median(row_head_hs))
        scale = TARGET_HEAD_HEIGHT / median_h
        # Clamp scale if any expression (e.g. Col 2 star) would exceed cell margins
        max_left = max(ls for ls, _ in row_total_widths_from_anchor)
        max_right = max(rs for _, rs in row_total_widths_from_anchor)
        safe_left_limit = HEAD_ANCHOR_X - 34
        safe_right_limit = (CELL_SIZE - 34) - HEAD_ANCHOR_X
        scale = min(scale, safe_left_limit / max(max_left, 1.0), safe_right_limit / max(max_right, 1.0))

        # Slight extra safety clamp if total head height exceeds target
        head_heights.append(round(median_h * scale, 1))

        for c in range(ATLAS_COLS):
            cell_rgb = row_cells[c]
            alpha = row_alphas[c]
            hcx = row_head_cxs[c]
            hcy = row_head_ys[c]

            # Bleed foreground RGB into transparent regions before resizing (zero grey fringe!)
            defringed_rgb = bleed_rgb_into_transparent(cell_rgb, alpha, iterations=10)
            a_u8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
            rgba = np.dstack([defringed_rgb, a_u8])
            # Premultiply-safe Lanczos resize via Pillow
            src_rgba = Image.fromarray(rgba, mode="RGBA")
            new_w = max(1, int(round(src_rgba.width * scale)))
            new_h = max(1, int(round(src_rgba.height * scale)))
            resized = src_rgba.resize((new_w, new_h), Image.Resampling.LANCZOS)

            # Tighten slightly so Lanczos alpha ringing doesn't create haze
            res_arr = np.array(resized).astype(np.float32)
            a_res = res_arr[:, :, 3] / 255.0
            a_res = np.clip((a_res - 0.04) / 0.94, 0.0, 1.0)
            res_arr[:, :, 3] = a_res * 255.0
            # Re-defringe slightly on very faint edge pixels
            resized = Image.fromarray(np.clip(res_arr, 0, 255).astype(np.uint8), mode="RGBA")

            paste_x = int(round(HEAD_ANCHOR_X - hcx * scale))
            paste_y = int(round(HEAD_ANCHOR_Y - hcy * scale))

            cell_canvas = Image.new("RGBA", (CELL_SIZE, CELL_SIZE), (0, 0, 0, 0))
            cell_canvas.alpha_composite(resized, dest=(paste_x, paste_y))

            # Measure transparent safety margins inside cell
            ca = np.array(cell_canvas)[:, :, 3] > 20
            cys, cxs = np.nonzero(ca)
            margin_l = int(cxs.min())
            margin_r = CELL_SIZE - 1 - int(cxs.max())
            margin_t = int(cys.min())
            margin_b = CELL_SIZE - 1 - int(cys.max())
            min_margins.append((r, c, margin_l, margin_r, margin_t, margin_b))

            atlas.paste(cell_canvas, (c * CELL_SIZE, r * CELL_SIZE))

    OUT_REMOTION.parent.mkdir(parents=True, exist_ok=True)
    OUT_WEB.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(OUT_REMOTION, format="PNG", optimize=True)
    shutil.copy2(OUT_REMOTION, OUT_WEB)

    if preview_path is not None:
        preview_path.parent.mkdir(parents=True, exist_ok=True)
        # Side-by-side composite on sky-blue & dark-navy to spot ANY grey halo or missing pixel
        pw, ph = 900, 1800
        scaled_atlas = atlas.resize((pw, ph), Image.Resampling.LANCZOS)
        sheet = Image.new("RGB", (pw * 2 + 24, ph), (20, 24, 34))
        sky = Image.new("RGBA", (pw, ph), (92, 168, 214, 255))
        sky.alpha_composite(scaled_atlas)
        navy = Image.new("RGBA", (pw, ph), (16, 28, 44, 255))
        navy.alpha_composite(scaled_atlas)
        sheet.paste(sky.convert("RGB"), (0, 0))
        sheet.paste(navy.convert("RGB"), (pw + 24, 0))
        sheet.save(preview_path, format="PNG")

    worst_margin = min(min(m[2:]) for m in min_margins)
    return {
        "out_remotion": str(OUT_REMOTION),
        "out_web": str(OUT_WEB),
        "size": atlas.size,
        "head_heights": head_heights,
        "worst_margin_px": worst_margin,
        "margins": min_margins,
    }


if __name__ == "__main__":
    prev = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    info = build_atlas(prev)
    print("Built Kamakura chibi atlas:", info["size"], "worst_margin_px:", info["worst_margin_px"])
    print("Head heights per row:", info["head_heights"])
    print("Min margins (r, c, L, R, T, B):")
    for m in info["margins"]:
        if min(m[2:]) < 32:
            print("  TIGHT:", m)
