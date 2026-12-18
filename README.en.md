<p align="right">
  <a href="./README.md">中文</a> | <b>English</b>
</p>

# KODŌ Studio

> **Web-Based 2.5D Anime 3D Drum Score Animation & Offline Rendering Studio (Bilingual ZH / EN)**  
> Built with **Blender 5.1 + Three.js NPR + Remotion + React 19 + Fastify + Python (Demucs / Librosa)** to transform drum sheets or studio audio tracks into 16:9 1080p60 / 4K60 performance animations featuring a **1990s hand-painted anime 3D gymnasium**, **flowing golden silk Rhythm Flow notation**, and **animated Shohoku 5 chibi cymbal sprites**.

![KODŌ Studio 2.5D Anime NPR & Shohoku Chibi Cymbals — Chorus](docs/images/rhythm_flow_chorus.jpg)

---

## Key Features

### 1. Real-Time 2.5D 90s Anime Gymnasium NPR Pipeline (Blender → Three.js)
Preserves the complete 3D architectural Shohoku High School Gymnasium model and free 360° camera orbit while rendering with a nostalgic hand-painted 1990s cel-animation background aesthetic:
- **Dual-Layer Flicker-Free Architectural Ink Linework (`AnimeLinework`)**: Combines 3D structural crease extraction (using a physical `1–4.5 mm` view-space pull-forward to eliminate X-ray wireframe bleed) with an environment-only Normal + Linear Depth contour pass (`1–2px` main contours, `0.5–1px` internal seams in warm slate-blue & umber ink) covering steel roof trusses, gusset plates, roof planks, window mullions, railings, hoops, and wall seams.
- **Soft 3–5 Level Cel & Painterly Materials (`AnimeEnvMaterials`)**: Suppresses plastic/metallic specular sheen, applies smooth 3–5 level cel shading with cool blue-grey shadow tint vs warm afternoon sunlit bounce, world-space-locked gouache micro-variation, and radiant afternoon window daylight with soft diagonal mullion shadows.
- **Foreground-Isolated 8-Stage Post-Processing (`AnimePostPipeline`)**: Applies ink contours, paper micro-grain, color grading, and frame-seeded film grain strictly to the 3D environment layer so rhythm notes, chibi sprites, and HUD stay razor-sharp. Includes an instant **`Anime / Original` A/B toggle** and **14 real-time stylization sliders**.

| Intro — Shohoku 5 Chibi Perfect Hit Star Burst | 2.5D Anime Gymnasium (Balcony Overview) |
| :---: | :---: |
| ![Intro Shohoku Chibi Perfect Hit](docs/images/rhythm_flow_solo.jpg) | ![2.5D Anime Gym Balcony](docs/images/gym_env_balcony.jpg) |

### 2. Rhythm Flow Staff & Shohoku 5 Chibi Cymbal System
- **Unified Curved Spatial Mapping (`RhythmPathMapping`)**: Flowing silk ribbons, basketball notes, curved motion trails, chibi cymbal heads, and hit ripples share a single camera-local curve evaluator with strict musical timing invariance.
- **Shohoku Starting 5 Chibi Sprites (`ChibiHihatLayer`)**: Clean alpha-cutout 5×3 expression atlas (Sakuragi, Rukawa, Akagi, Mitsui, Miyagi × Default / Hit / Perfect Hit) with zero rectangular card backing, silhouette-hugging warm golden contour, and Remotion frame-deterministic elastic bounce, expanding golden halos, and 4/5-point anime star bursts (switchable back to wireframe coach playbook cards at any time).
- **Champagne-Gold Silk Ribbons & Rim-Lit Anime Basketballs**: Custom GLSL 4-layer silk ribbons and glossy anime orange leather basketballs with golden Fresnel rims (never washing out white under AgX), plus 3 switchable visual presets (`CLEAN`, `CINEMATIC`, `ENERGETIC`).
- **Sporty Borderless Anime HUD**: Top-left tapered ribbon title & BPM/section pill, top-right live played-note counter, ultra-thin bottom progress bar, and 24-bar deterministic micro-spectrum.

### 3. Precision Audio Sync & Deterministic Remotion Rendering
- **Frame-Deterministic Offline Rendering**: Driven purely by `useCurrentFrame()`, `interpolate()`, and seeded hashes—standalone random-seek frames match sequential video frames pixel-for-pixel (`SSIM = 1.000000`).
- **Piecewise `WarpMarker` Alignment**: Ships with both a full-song 133-measure / 1,347-hit arrangement (18 transient-calibrated `WarpMarker` pins, `7.2 ms` std residual) and a 32-measure demo showcase.
- **GPU Acceleration & Lossless Audio Muxing**: Renders `1080p60` / `4K60` H.264 video via `--gl=angle` and muxes original audio or built-in synthesized drum WAV tracks via FFmpeg.

### 4. Dark-Obsidian Bilingual Web Studio (中 / EN) & Local Python Worker
- **Web Studio (`apps/web`)**: One-click **`中 / EN` language switcher** in the top navigation bar (persisted in `localStorage`) covering Projects Hub, Import & Extraction Wizard, 16th-Note Score & WarpMarker Editor, 16:9 Stage with the **14-Parameter Anime Style Panel**, AI Theme Director, and SSE Render Queue.
- **Python Audio Worker (`workers/audio-py`, Optional)**: Local Demucs v4 + Librosa 5-piece drum transcription and PDF/PNG sheet watermark preprocessing.

---

## Project Structure

```text
kodo-studio/
├── apps/
│   ├── web/                      # Dark-obsidian bilingual Web Studio (Vite + React 19 + Tailwind v4 + GSAP)
│   └── server/                   # Fastify API, SSE background render queue & FFmpeg audio muxing
├── packages/
│   ├── shared/                   # Canonical score/theme schemas, AnimeStyleConfig, WarpMarkers & presets
│   └── remotion-engine/          # Three.js 2.5D Anime NPR engine, Rhythm Flow, Chibi sprites & Remotion root
├── workers/
│   ├── blender-assets/           # Blender 5.1 bpy gym modeling, painterly PBR textures & UV2 lightmap bake
│   └── audio-py/                 # Optional Python audio drum extraction & sheet preprocessing worker
├── docs/images/                  # 2.5D Anime NPR & gameplay showcase captures
└── start-kodo.ps1                # Windows one-click launch script
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 20` & **pnpm** `>= 10`
- **FFmpeg** on system `PATH`
- **GPU (Recommended)**: ANGLE / WebGL hardware acceleration for fast Remotion 3D rendering
- **Blender 5.1 / 4.2** & **Python 3.10+** (optional, for rebuilding `.glb` assets or running local Demucs extraction)

```powershell
# 1. Install dependencies
pnpm install

# 2. Launch Web Studio (http://localhost:5173) + Fastify Render Server (http://127.0.0.1:3080)
.\start-kodo.ps1
# or run: pnpm dev

# 3. Full monorepo typecheck & build
pnpm build

# 4. Render via Remotion CLI (1080p60 with GPU ANGLE)
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

---

## 2.5D Anime Gymnasium Showcase (Courtside — Environment Preview Mode)

![2.5D Anime Gym Courtside](docs/images/gym_env_courtside.jpg)

---

## Notice

This repository contains source code, procedural Blender 3D architecture scripts, texture generators, and drum score data structures only. It does **not** include copyrighted commercial audio recordings or full rendered video exports—import your own local audio inside Web Studio to render full tracks.
