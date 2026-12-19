<p align="right">
  <a href="./README.md">中文</a> | <b>English</b>
</p>

# KODŌ Studio

> **Web-Based 2.5D Anime 3D Drum Score Animation & Offline Rendering Studio (Bilingual ZH / EN)**  
> Built with **Blender 5.1 + Three.js NPR + Remotion + React 19 + Fastify + Python (Demucs / Librosa)** to transform drum sheets or studio audio tracks into 16:9 1080p60 / 4K60 performance animations featuring **hand-painted 1990s anime 3D environments**, **dynamic animated coastal crossings**, **flowing golden silk Rhythm Flow notation**, and **scene-aware chibi cymbal avatars**.

![KODŌ Studio Kamakura Crossing — Enoden Train & Kamakura 6 Chibi Cymbals](docs/images/kamakura_chibi_verse.jpg)

---

## Key Features

### 1. Dual Slam Dunk 2.5D Anime 3D Scenes & Live Crossing Animation
Preserves full Blender-built architectural 3D models and free camera motion while rendering with a nostalgic 1990s hand-painted cel-animation background aesthetic:
- **Shohoku High School Gymnasium (`shohoku_gym`)**: Detailed steel roof trusses, gusset plates, timber plank decking, radiant afternoon window daylight with diagonal mullion shadows, hanging hoops, and baked UV2 GI/AO lightmaps.
- **Kamakura Kōkō-mae Coastal Crossing (`kamakura_crossing`)**:
  - Unified 3D coastal crossing reconstructed from a 3-panel reference: sloped asphalt road & zebra crosswalk, cut-stone retaining wall with hydrangeas & overhanging dappled-shadow tree canopy, Japanese kawara-eave house, orange convex road mirror, yellow-black crossing masts, overhead catenary wires, sparkling Shonan sea, distant Enoshima Island with Sea Candle tower, and summer cumulus sky dome.
  - **100% Deterministic Crossing Animation (`KamakuraCrossingAnimator`, 16s loop)**: Articulated **Enoden `356 + 305` two-car tram** gliding along the rails (with physical wheel roll & subtle suspension bob), **alternating `1.0 Hz` flashing red crossing lights** + glowing `←` direction arrow, **synchronized yellow-black barrier gates** (lower → hold → raise), custom GLSL **animated Shonan ocean sparkle shader**, breeze-swaying hydrangeas/foliage, and gentle cloud drift.
  - **Scene-Aware 4-Camera Verification Switcher**: `Slope Wide / Crossing Center / Signal Closeup / Game Orbit` (Shohoku Gym keeps `Balcony / Courtside / Baseline / Game Orbit`).

| Kamakura Dynamic Cycle (Gates → Train → Lights → Open) | Chorus — Haruko Perfect Hit & Shonan Sea |
| :---: | :---: |
| ![Kamakura Crossing Dynamic Motion Cycle](docs/images/kamakura_motion_cycle.jpg) | ![Kamakura Chorus Haruko Perfect Hit](docs/images/kamakura_chibi_chorus.jpg) |

### 2. Real-Time 2.5D 90s Anime NPR Pipeline (Blender → Three.js)
- **Dual-Layer Flicker-Free Architectural Ink Linework (`AnimeLinework`)**: Combines 3D structural crease extraction (physical `1–4.5 mm` view-space pull-forward to prevent X-ray bleed) with an environment-only Normal + Linear Depth contour pass (`1–2px` main contours, `0.5–1px` internal seams in warm slate-blue & umber ink), cleanly excluding alpha-cut foliage cards, ocean, and sky domes (`CV = 0.1187%` across moving frames).
- **Soft 3–5 Level Cel & Painterly Materials (`AnimeEnvMaterials`)**: Suppresses plastic/metallic specular sheen, applies smooth 3–5 level cel shading with cool shadow tint vs warm sunlit bounce, world-space gouache micro-variation, and luminous AgX sky/window highlights.
- **Foreground-Isolated 8-Stage Post-Processing (`AnimePostPipeline`)**: Applies ink contours, paper micro-grain, color grading, and frame-seeded film grain strictly to the 3D environment layer so notes, chibi sprites, and HUD stay razor-sharp. Includes an instant **`Anime / Original` A/B toggle** and **14 real-time stylization sliders**.

![Kamakura Crossing Original vs Anime A/B](docs/images/kamakura_env_ab.jpg)

### 3. Rhythm Flow Staff & Scene-Aware Chibi Cymbal System
- **Unified Curved Spatial Mapping (`RhythmPathMapping`)**: Flowing silk ribbons, basketball notes, curved trails, chibi cymbal heads, and hit ripples share a single camera-local curve evaluator with strict musical timing invariance.
- **Scene-Aware Chibi Cymbal Avatars (`ChibiHihatLayer`)**: Clean alpha-cutout expression atlases with zero rectangular card backing, silhouette-hugging warm golden contours, and frame-deterministic elastic bounce, expanding golden halos, and 4/5-point star bursts (switchable between **Shohoku 5 / Kamakura 6 / Tactical Wireframe**):
  - **Shohoku Gym default (`chibi_shohoku`, 3×5)**: Sakuragi, Rukawa, Akagi, Mitsui, Miyagi.
  - **Kamakura Crossing default (`chibi_kamakura`, 3×6)**: Haruko, Sendoh, Shonan rival chibi, Maki, Hanagata, Fujima.
- **Champagne-Gold Silk Ribbons & Rim-Lit Anime Basketballs**: 3 visual presets (`CLEAN`, `CINEMATIC`, `ENERGETIC`) paired with a borderless sporty anime HUD.

| Shohoku Gym — Shohoku 5 Chibi Cymbals | 2.5D Anime Gymnasium (Balcony Overview) |
| :---: | :---: |
| ![Shohoku Chorus Chibi Cymbals](docs/images/rhythm_flow_chorus.jpg) | ![2.5D Anime Gym Balcony](docs/images/gym_env_balcony.jpg) |

### 4. Precision Audio Sync & Deterministic Remotion Rendering
- **Frame-Deterministic Offline Rendering**: Driven purely by `useCurrentFrame()` and seeded hashes—standalone random-seek frames match sequential video frames pixel-for-pixel (`SSIM = 1.000000`).
- **Built-in Piecewise `WarpMarker` Full-Song Drum Charts** (no copyrighted audio committed):
  - *Kirameku Toki ni Torawarete* (`捕捉闪耀的瞬间`) full 138-measure / **1,961-hit** / 13-section chart (`128 BPM`, 18 transient-locked `WarpMarker`s, `5.84 ms` median error).
  - *Kimi ga Suki da to Sakebitai* (`好想大声说爱你`) full 133-measure / 1,347-hit chart (`7.2 ms` std residual) plus a 32-measure demo.
- **GPU Acceleration & Lossless Audio Muxing**: Renders `1080p60` / `4K60` H.264 via `--gl=angle` and muxes user-provided audio or synthesized drum WAV tracks via FFmpeg.

### 5. Dark-Obsidian Bilingual Web Studio (中 / EN) & Local Python Worker
- **Web Studio (`apps/web`)**: One-click **`中 / EN` switcher** covering Projects Hub, Import & Extraction Wizard, 16th-Note Score & WarpMarker Editor, multi-scene 16:9 Stage with the **14-Parameter Anime Style Panel**, AI Theme Director, and SSE Render Queue.
- **Python Audio Worker (`workers/audio-py`, Optional)**: Local Demucs v4 + Librosa 5-piece drum transcription and PDF/PNG sheet watermark preprocessing.

---

## Project Structure

```text
kodo-studio/
├── apps/
│   ├── web/                      # Dark-obsidian bilingual Web Studio (Vite + React 19 + Tailwind v4 + GSAP)
│   └── server/                   # Fastify API, SSE background render queue & FFmpeg audio muxing
├── packages/
│   ├── shared/                   # Canonical score/theme schemas, Scene3DId, AnimeStyleConfig & presets
│   └── remotion-engine/          # Three.js NPR engine, Kamakura animator, scene-aware Chibi sprites & Remotion root
├── workers/
│   ├── blender-assets/           # Shohoku & Kamakura modeling, PBR textures, UV2 bakes & chibi atlas builder
│   └── audio-py/                 # Optional Python audio drum extraction & sheet preprocessing worker
├── docs/images/                  # Showcase renders, motion cycle & A/B verification sheets
└── start-kodo.ps1                # Windows one-click launch script
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 20` & **pnpm** `>= 10`
- **FFmpeg** on system `PATH`
- **GPU (Recommended)**: ANGLE / WebGL hardware acceleration for fast Remotion 3D rendering
- **Blender 5.1 / 4.2** & **Python 3.10+** (optional, for rebuilding `.glb` assets, chibi atlases, or running local Demucs extraction)

```powershell
# 1. Install dependencies
pnpm install

# 2. Launch Web Studio (http://localhost:5173) + Fastify Render Server (http://127.0.0.1:3080)
.\start-kodo.ps1
# or run: pnpm dev

# 3. Full monorepo typecheck & build
pnpm -r typecheck
pnpm build

# 4. Render via Remotion CLI (1080p60 with GPU ANGLE)
# Shohoku Gymnasium
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 shohoku_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4

# Kamakura Crossing (moving Enoden train + flashing signals + gates + Kamakura 6 chibi)
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KamakuraCrossing16x9 kamakura_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

---

## Notice

This repository contains source code, procedural Blender 3D architecture scripts, texture generators, chibi sprite atlases, and drum score data structures only. It does **not** include copyrighted commercial audio recordings or full rendered video exports—import your own local audio inside Web Studio to render full tracks.
