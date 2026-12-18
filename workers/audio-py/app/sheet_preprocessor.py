"""PDF / PNG Drum Sheet Preprocessor for Vision LLM & OMR Ingestion.

Tailored for real-world drum sheet PDFs & mobile app screenshots:
- Renders PDF pages at 250-300 DPI via PyMuPDF (`fitz`) when available (with optional
  `pdftoppm` fallback), or opens PNG/JPG images directly via Pillow.
- Auto-detects and crops dark mobile app sidebars on the right edge (both full-height
  sidebars like `SLAMDUNK.pdf` and floating dark toolbars like mobile screenshots).
- Suppresses colored watermarks (e.g., orange "诺爱鼓谱" in `2.pdf`) via high-chroma
  channel suppression and cleans faint gray watermarks while preserving crisp black
  staff lines, stems, beams, and noteheads.
- Detects horizontal 5-line percussion staff systems via horizontal ink-projection
  profiles and exports cleaned full pages + individual system row PNG slices.
"""

from __future__ import annotations

import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, binary_dilation

from app.runtime import get_capabilities


IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def preprocess_drum_sheet(
    file_path: str | Path,
    output_dir: str | Path | None = None,
    *,
    dpi: int = 260,
    max_pages: int = 20,
) -> dict[str, Any]:
    """Run full cleaning & staff-system slicing pipeline on a PDF or image drum sheet."""
    t0 = time.perf_counter()
    src = Path(file_path)
    if not src.exists():
        raise FileNotFoundError(f"Sheet file not found: {src}")

    dpi = int(max(150, min(350, dpi)))
    if output_dir is None:
        out_root = Path(tempfile.mkdtemp(prefix="kodo_sheet_"))
    else:
        out_root = Path(output_dir)
        out_root.mkdir(parents=True, exist_ok=True)

    ext = src.suffix.lower()
    raw_pages: list[Image.Image]
    render_engine: str

    if ext == ".pdf":
        raw_pages, render_engine = _render_pdf_pages(src, dpi=dpi, max_pages=max_pages)
    elif ext in IMAGE_EXTENSIONS:
        with Image.open(src) as im:
            raw_pages = [im.convert("RGB")]
        render_engine = "pillow"
    else:
        raise ValueError(f"Unsupported sheet format '{ext}'. Expected PDF or PNG/JPG image.")

    pages_out: list[dict[str, Any]] = []
    slices_out: list[dict[str, Any]] = []
    any_watermark = False
    any_sidebar = False

    for page_idx, pil_img in enumerate(raw_pages, start=1):
        rgb = np.asarray(pil_img, dtype=np.uint8)
        orig_h, orig_w = rgb.shape[:2]

        # 1. Detect & crop dark mobile app sidebar on the right edge
        rgb_cropped, cropped_sidebar, crop_x = _detect_and_crop_right_sidebar(rgb)
        if cropped_sidebar:
            any_sidebar = True

        # 2. Suppress colored watermarks & faint gray watermarks
        clean_gray, removed_wm, wm_diag = _suppress_watermarks(rgb_cropped)
        if removed_wm:
            any_watermark = True

        clean_h, clean_w = clean_gray.shape[:2]
        clean_page_path = out_root / f"page_{page_idx:03d}_clean.png"
        Image.fromarray(clean_gray, mode="L").save(clean_page_path, optimize=True)

        # 3. Detect horizontal staff system rows via horizontal ink projection
        system_boxes = _detect_staff_systems(clean_gray)

        for sys_idx, (y0, y1) in enumerate(system_boxes, start=1):
            crop_arr = clean_gray[y0:y1, :]
            # Trim generous empty left/right margins slightly while preserving measure numbers
            x0, x1 = _tight_horizontal_bounds(crop_arr)
            slice_arr = crop_arr[:, x0:x1]
            slice_path = out_root / f"page_{page_idx:03d}_system_{sys_idx:02d}.png"
            Image.fromarray(slice_arr, mode="L").save(slice_path, optimize=True)
            slices_out.append(
                {
                    "pageNumber": page_idx,
                    "systemIndex": sys_idx,
                    "bbox": {
                        "x": int(x0),
                        "y": int(y0),
                        "width": int(x1 - x0),
                        "height": int(y1 - y0),
                    },
                    "imagePath": str(slice_path),
                }
            )

        pages_out.append(
            {
                "pageNumber": page_idx,
                "width": int(clean_w),
                "height": int(clean_h),
                "originalWidth": int(orig_w),
                "originalHeight": int(orig_h),
                "cleanImagePath": str(clean_page_path),
                "croppedSidebar": bool(cropped_sidebar),
                "cropX": int(crop_x) if crop_x is not None else None,
                "removedWatermark": bool(removed_wm),
                "watermarkDetails": wm_diag,
                "systemCount": len(system_boxes),
            }
        )

    return {
        "pages": pages_out,
        "systemSlices": slices_out,
        "removedWatermark": bool(any_watermark),
        "croppedSidebar": bool(any_sidebar),
        "diagnostics": {
            "sourcePath": str(src),
            "outputDir": str(out_root),
            "renderEngine": render_engine,
            "dpi": dpi,
            "pageCount": len(pages_out),
            "totalSystemSlices": len(slices_out),
            "elapsedSec": round(time.perf_counter() - t0, 3),
        },
    }


def _render_pdf_pages(
    pdf_path: Path,
    *,
    dpi: int,
    max_pages: int,
) -> tuple[list[Image.Image], str]:
    caps = get_capabilities()
    if caps.pymupdf_available:
        import fitz  # type: ignore

        pages: list[Image.Image] = []
        doc = fitz.open(str(pdf_path))
        try:
            scale = dpi / 72.0
            mat = fitz.Matrix(scale, scale)
            for idx, page in enumerate(doc):
                if idx >= max_pages:
                    break
                pix = page.get_pixmap(matrix=mat, alpha=False)
                im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                pages.append(im)
        finally:
            doc.close()
        return pages, "pymupdf"

    # Optional Poppler `pdftoppm` fallback when PyMuPDF is not installed
    pdftoppm = shutil.which("pdftoppm")
    if pdftoppm:
        with tempfile.TemporaryDirectory(prefix="kodo_pdf_") as tmp:
            prefix = Path(tmp) / "page"
            cmd = [
                pdftoppm,
                "-png",
                "-r",
                str(dpi),
                "-f",
                "1",
                "-l",
                str(max_pages),
                str(pdf_path),
                str(prefix),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
            if proc.returncode == 0:
                pngs = sorted(Path(tmp).glob("page-*.png"))
                if pngs:
                    pages = [Image.open(p).convert("RGB") for p in pngs]
                    return pages, "pdftoppm"

    raise RuntimeError(
        "PyMuPDF (`fitz`) is not installed, so PDF rendering is unavailable. "
        "Install with `pip install pymupdf` or run `setup_venv.ps1`."
    )


def _detect_and_crop_right_sidebar(
    rgb: np.ndarray,
) -> tuple[np.ndarray, bool, int | None]:
    """Detect dark mobile app toolbars/sidebars on the right edge and crop them cleanly."""
    h, w = rgb.shape[:2]
    if w < 200 or h < 200:
        return rgb, False, None

    # Inspect rightmost 24% of the page
    search_start = int(w * 0.76)
    roi = rgb[:, search_start:, :]
    lum = (
        0.299 * roi[:, :, 0].astype(np.float32)
        + 0.587 * roi[:, :, 1].astype(np.float32)
        + 0.114 * roi[:, :, 2].astype(np.float32)
    )

    # Dark UI surface pixels (charcoal/black sidebar background, plus icons inside it)
    dark_mask = lum < 110.0
    # Close small vertical gaps caused by colored UI icons/text inside the dark sidebar
    closed_dark = binary_closing(dark_mask, structure=np.ones((max(9, h // 40), 1), dtype=bool))

    # Measure fraction of column height covered by dark UI surface
    col_dark_frac = closed_dark.mean(axis=0)

    # A dark sidebar (full-height or floating pill like 微信图片 screenshot) covers >= 22%
    # of column height across a contiguous horizontal run >= 2.2% of total image width.
    is_sidebar_col = col_dark_frac >= 0.22
    min_sidebar_width = max(16, int(w * 0.022))

    # Scan from the right edge inward to find a dark sidebar near the right border
    n_cols = len(is_sidebar_col)
    right_margin_tol = max(12, int(w * 0.025))

    # Find rightmost sidebar column within right_margin_tol of right edge
    right_end = -1
    for c in range(n_cols - 1, max(-1, n_cols - 1 - right_margin_tol), -1):
        if is_sidebar_col[c]:
            right_end = c
            break

    if right_end < 0:
        return rgb, False, None

    # Walk leftward across the contiguous dark sidebar (tolerating 2px anti-aliased edge)
    left_start = right_end
    gap = 0
    for c in range(right_end, -1, -1):
        if is_sidebar_col[c]:
            left_start = c
            gap = 0
        else:
            gap += 1
            if gap > 3:
                break

    sidebar_width = right_end - left_start + 1
    if sidebar_width < min_sidebar_width:
        return rgb, False, None

    # Verify there is a clean bright gutter immediately to the left of the sidebar
    # (prevents ever cropping dark scanned margins connected directly to staff ink)
    gutter_start = max(0, left_start - max(12, int(w * 0.015)))
    gutter_slice = col_dark_frac[gutter_start:left_start]
    if len(gutter_slice) > 0 and float(np.median(gutter_slice)) > 0.12:
        return rgb, False, None

    # Crop just before the rounded edge of the sidebar
    pad_px = max(4, int(w * 0.004))
    crop_x = max(int(w * 0.65), search_start + left_start - pad_px)
    return rgb[:, :crop_x, :], True, crop_x


def _suppress_watermarks(
    rgb: np.ndarray,
) -> tuple[np.ndarray, bool, dict[str, Any]]:
    """Remove colored watermarks (e.g. orange '诺爱鼓谱') and faint gray watermarks."""
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)

    cmax = np.maximum(np.maximum(r, g), b)
    cmin = np.minimum(np.minimum(r, g), b)
    chroma = cmax - cmin
    sat = chroma / (cmax + 1e-6)

    # 1. Colored watermark mask: clearly chromatic pixels that are not dark black ink
    colored_mask = (chroma >= 26.0) & (sat >= 0.18) & (cmax >= 55.0)
    # Dilate 1px to clean colored fringe halos without hurting black ink
    colored_fringe = binary_dilation(colored_mask, iterations=1) & (cmax >= 95.0) & (chroma >= 14.0)
    full_colored_mask = colored_mask | colored_fringe

    colored_ratio = float(np.mean(colored_mask))
    removed_colored = colored_ratio >= 0.0008

    # Replace chromatic watermark pixels with clean white background
    cleaned_rgb = rgb.copy()
    if np.any(full_colored_mask):
        cleaned_rgb[full_colored_mask] = 255

    # Convert to luminance grayscale
    gray = (
        0.299 * cleaned_rgb[:, :, 0].astype(np.float32)
        + 0.587 * cleaned_rgb[:, :, 1].astype(np.float32)
        + 0.114 * cleaned_rgb[:, :, 2].astype(np.float32)
    )

    # 2. Detect & suppress faint gray watermarks (gray in [172, 246] away from crisp dark ink)
    dark_ink = gray < 135.0
    near_dark_ink = binary_dilation(dark_ink, iterations=2)
    faint_gray_mask = (gray >= 168.0) & (gray <= 246.0) & (~near_dark_ink)
    faint_gray_ratio = float(np.mean(faint_gray_mask))
    removed_gray = faint_gray_ratio >= 0.008

    # Adaptive contrast cleanup preserving sharp black staff lines & noteheads:
    # - Push anything >= 178 to pure white (255), wiping faint gray watermarks
    # - Keep dark ink (< 145) rich and crisp via smooth tone mapping
    white_cut = 178.0
    black_cut = 30.0
    out = np.clip((gray - black_cut) / (white_cut - black_cut), 0.0, 1.0)
    # Mild S-curve / gamma < 1 slightly darkens thin 1px staff lines so they never break
    out = np.power(out, 1.15)
    out_u8 = np.clip(np.round(out * 255.0), 0, 255).astype(np.uint8)

    # Extra wipe for isolated faint-gray regions
    if removed_gray:
        out_u8[faint_gray_mask] = 255

    diag = {
        "coloredPixelRatio": round(colored_ratio, 5),
        "faintGrayPixelRatio": round(faint_gray_ratio, 5),
        "removedColoredWatermark": bool(removed_colored),
        "removedFaintGrayWatermark": bool(removed_gray),
    }
    return out_u8, bool(removed_colored or removed_gray), diag


def _detect_staff_systems(clean_gray: np.ndarray) -> list[tuple[int, int]]:
    """Detect horizontal percussion staff system rows via horizontal ink projection."""
    h, w = clean_gray.shape[:2]
    ink = clean_gray < 160
    row_ink = ink.mean(axis=1)

    # Staff lines are long horizontal lines spanning >= 28% of page width
    staff_line_rows = np.where(row_ink >= 0.28)[0]

    cores: list[tuple[int, int]] = []
    if len(staff_line_rows) >= 3:
        # Cluster staff-line rows belonging to the same 5-line staff system.
        # Within a 5-line staff, adjacent lines are separated by ~0.5%-1.8% of image height.
        # Between different systems, the gap is much larger (~6%-15% of image height).
        max_intra_gap = max(18, int(h * 0.032))
        cluster_start = int(staff_line_rows[0])
        cluster_end = int(staff_line_rows[0])
        line_count = 1

        def flush_cluster(c0: int, c1: int, count: int) -> None:
            # Verify cluster looks like a real staff (multiple lines or reasonable vertical span)
            span = c1 - c0 + 1
            if span >= max(8, int(h * 0.010)) and count >= 3:
                cores.append((c0, c1))

        prev_y = int(staff_line_rows[0])
        for y in staff_line_rows[1:]:
            yi = int(y)
            if yi - prev_y <= max_intra_gap:
                if yi - prev_y > 2:
                    line_count += 1
                cluster_end = yi
            else:
                flush_cluster(cluster_start, cluster_end, line_count)
                cluster_start = yi
                cluster_end = yi
                line_count = 1
            prev_y = yi
        flush_cluster(cluster_start, cluster_end, line_count)

    # Fallback if staff lines are faint/tilted (e.g. low-contrast phone photo)
    if not cores:
        return _detect_systems_fallback_bands(row_ink, h)

    # Expand each 5-line staff core upward & downward to capture hi-hat/crash symbols,
    # beams, measure numbers above, and kick/tom stems & beams below!
    systems: list[tuple[int, int]] = []
    n_cores = len(cores)

    for idx, (c0, c1) in enumerate(cores):
        core_h = max(16, c1 - c0)
        # Upper limit: never cross midpoint to previous system
        prev_limit = (cores[idx - 1][1] + c0) // 2 if idx > 0 else 0
        # Lower limit: never cross midpoint to next system
        next_limit = (c1 + cores[idx + 1][0]) // 2 if idx + 1 < n_cores else h

        # Walk upward from c0 across connected notation ink (cymbals, beams, measure numbers)
        # stopping when hitting a clean white band (>= blank_tol consecutive blank rows)
        blank_tol = max(10, int(core_h * 0.55))
        max_up_reach = max(int(core_h * 2.4), int(h * 0.075))
        search_top = max(prev_limit, c0 - max_up_reach)

        y_top = c0
        blanks = 0
        for y in range(c0 - 1, search_top - 1, -1):
            if row_ink[y] > 0.0025:
                y_top = y
                blanks = 0
            else:
                blanks += 1
                if blanks >= blank_tol:
                    break

        # Walk downward from c1 across kick stems & lower beams
        max_down_reach = max(int(core_h * 1.8), int(h * 0.055))
        search_bot = min(next_limit, c1 + max_down_reach)

        y_bot = c1
        blanks = 0
        for y in range(c1 + 1, search_bot):
            if row_ink[y] > 0.0025:
                y_bot = y
                blanks = 0
            else:
                blanks += 1
                if blanks >= blank_tol:
                    break

        pad = max(8, int(core_h * 0.20))
        y0 = max(prev_limit, y_top - pad)
        y1 = min(next_limit, y_bot + pad + 1)

        if y1 - y0 >= max(24, int(h * 0.03)):
            systems.append((int(y0), int(y1)))

    return systems


def _detect_systems_fallback_bands(row_ink: np.ndarray, h: int) -> list[tuple[int, int]]:
    """Fallback ink-band grouping when horizontal staff lines are too faint or skewed."""
    active = row_ink >= 0.012
    min_gap = max(12, int(h * 0.015))
    min_band_h = max(32, int(h * 0.04))

    bands: list[tuple[int, int]] = []
    in_band = False
    start_y = 0
    gap = 0

    for y, is_on in enumerate(active):
        if is_on:
            if not in_band:
                start_y = y
                in_band = True
            gap = 0
        elif in_band:
            gap += 1
            if gap >= min_gap:
                end_y = y - gap + 1
                if end_y - start_y >= min_band_h:
                    bands.append((max(0, start_y - 8), min(h, end_y + 8)))
                in_band = False

    if in_band:
        end_y = h
        if end_y - start_y >= min_band_h:
            bands.append((max(0, start_y - 8), min(h, end_y + 8)))

    return bands


def _tight_horizontal_bounds(slice_gray: np.ndarray) -> tuple[int, int]:
    """Compute clean horizontal crop bounds with a small white margin around staff content."""
    w = slice_gray.shape[1]
    col_ink = (slice_gray < 170).mean(axis=0)
    active = np.where(col_ink > 0.005)[0]
    if len(active) == 0:
        return 0, w
    pad = max(12, int(w * 0.012))
    x0 = max(0, int(active[0]) - pad)
    x1 = min(w, int(active[-1]) + pad + 1)
    return x0, x1
