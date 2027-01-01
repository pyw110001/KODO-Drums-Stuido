<p align="right">
  <a href="./README.md">中文</a> | <b>English</b>
</p>

# KODŌ Studio

[Summer scenes and camera guide (Chinese)](docs/summer-scenes.md) · [Avatar size comparison](docs/images/summer-avatars.png)

> **Web-Based 2.5D Anime 3D Drum Score Animation & Offline Rendering Studio (Bilingual ZH / EN)**  
> Built with **Blender 5.1 + Three.js NPR + Remotion + React 19 + Fastify + Python (Demucs / Librosa)** to transform drum sheets or studio audio tracks into 16:9 1080p60 / 4K60 performance animations featuring **hand-painted 1990s anime 3D environments**, **dynamic animated coastal crossings**, **flowing golden silk Rhythm Flow notation**, and **scene-aware chibi cymbal avatars**.

![KODŌ Studio Kamakura Crossing — Enoden Train & Kamakura 6 Chibi Cymbals](docs/images/kamakura_chibi_verse.jpg)

---

## Key Features

### 1. Dual Slam Dunk 2.5D Anime 3D Scenes & Live Crossing Animation
Both scenes use hand-painted summer materials. Choose section-based shots, continuous camera movement, or manual framing. Hit effects stay on the notes and avatars, keeping the camera steady across drum hits and bar lines.
- **Shohoku High School Gymnasium (`shohoku_gym_summer.glb`)**: Detailed steel roof trusses, gusset plates, timber plank decking, radiant afternoon window daylight with diagonal mullion shadows, hanging hoops, and baked UV2 GI/AO lightmaps.
- **Kamakura Kōkō-mae Coastal Crossing (`kamakura_crossing_summer.glb`)**:
  - Unified 3D coastal crossing reconstructed from a 3-panel reference: sloped asphalt road & zebra crosswalk, cut-stone retaining wall with hydrangeas & overhanging dappled-shadow tree canopy, Japanese kawara-eave house, orange convex road mirror, yellow-black crossing masts, overhead catenary wires, sparkling Shonan sea, distant Enoshima Island with Sea Candle tower, and summer cumulus sky dome.
  - **100% Deterministic Crossing Animation (`KamakuraCrossingAnimator`, 16s loop)**: Articulated **Enoden `356 + 305` two-car tram** gliding along the rails (with physical wheel roll & subtle suspension bob), **alternating `1.0 Hz` flashing red crossing lights** + glowing `←` direction arrow, **synchronized yellow-black barrier gates** (lower → hold → raise), custom GLSL **animated Shonan ocean sparkle shader**, breeze-swaying hydrangeas/foliage, and gentle cloud drift.
  - **Scene-Aware 4-Camera Verification Switcher**: `Slope Wide / Crossing Center / Signal Closeup / Game Orbit` (Shohoku Gym keeps `Balcony / Courtside / Baseline / Game Orbit`).

| Kamakura Dynamic Cycle (Gates → Train → Lights → Open) | Chorus — Haruko Perfect Hit & Shonan Sea |
| :---: | :---: |
| ![Kamakura Crossing Dynamic Motion Cycle](docs/images/kamakura_motion_cycle.jpg) | ![Kamakura Chorus Haruko Perfect Hit](docs/images/kamakura_chibi_chorus.jpg) |

### 2. Real-Time 2.5D 90s Anime NPR Pipeline (Blender → Three.js)
- **Dual-Layer Flicker-Free Architectural Ink Linework (`AnimeLinework`)**: Combines 3D structural crease extraction (physical `1–4.5 mm` view-space pull-forward to prevent X-ray bleed) with an environment-only Normal + Linear Depth contour pass (`1–2px` main contours, `0.5–1px` internal seams in warm slate-blue & umber ink), cleanly excluding alpha-cut foliage cards, ocean, and sky domes (`CV = 0.1187%` across moving frames).
- **Soft 3–5 Level Cel & Painterly Materials (`AnimeEnvMaterials`)**: Suppresses plastic/metallic specular sheen, applies smooth 3–5 level cel shading with cool shadow tint vs warm sunlit bounce, world-space gouache micro-variation, and luminous AgX sky/window highlights.
- **Environment post-processing (`AnimePostPipeline`)** adds ink contours, paper texture, and color grading to the scenery. Notes, avatars, and the HUD stay clear. Adjust the look in the anime style panel.

### 3. Rhythm Flow Staff & Scene-Aware Chibi Cymbal System
- **Unified Curved Spatial Mapping (`RhythmPathMapping`)**: Flowing silk ribbons, basketball notes, curved trails, chibi cymbal heads, and hit ripples share a single camera-local curve evaluator with strict musical timing invariance.
- **Chibi cymbal avatars (`ChibiHihatLayer`)** keep the same visible height across characters and expressions, 75 pixels at 1080p and 150 pixels at 4K. Closely spaced hits use separate rows while keeping their original timing. Choose either cast or tactical symbols.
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
  - *Kimi ga Suki da to Sakebitai* (`好想大声说爱你`) full 133-measure / 1,347-hit chart (`7.2 ms` std residual).
- **GPU Acceleration & Lossless Audio Muxing**: Renders `1080p60` / `4K60` H.264 via `--gl=angle` and muxes user-provided audio or synthesized drum WAV tracks via FFmpeg.

### 5. Dark-Obsidian Bilingual Web Studio (中 / EN) & Local Python Worker
- **Web Studio (`apps/web`)**: One-click **`中 / EN` switcher** covering Projects Hub, Import & Extraction Wizard, 16th-Note Score & WarpMarker Editor, multi-scene 16:9 Stage with the **14-Parameter Anime Style Panel**, AI Theme Director, and SSE Render Queue.
- **Python Audio Worker (`workers/audio-py`, Optional)**: Local Demucs v4 + Librosa 5-piece drum transcription and PDF/PNG sheet watermark preprocessing.

---

### Library and playback

- Select a song to loop up to eight seconds of the actual stage without loading its audio. Use the pause button on the cover. Reduced motion and data saver default to a still until you press play.
- **Scene** saves the selected pairing for that project. The stage and new render jobs use the saved choice. **Reset scene** restores the original pairing without changing the recording, hits or warp markers.
- Filter by series, search by song, artist or scene, and click a heart to save a favorite. Only stage playback updates Recent. Favorites, recents and playback mode live in the current browser.
- Choose Repeat one (default), Continuous or Shuffle. Playing a filtered result keeps that list in order until you clear **Filtered** with **×**. Each shuffle pass visits the playlist once. Previous retraces recent choices. Press **F** for theater mode. The controls fade after 2.6 seconds of idle playback. Move the pointer, tap or press a key to reveal them. Press **Esc** to exit.
- Dense passages get extra space between notes and look-ahead positioning of cymbal portraits. Chords stay aligned, with unchanged speed at contact. Preview and export share the same layout.

### Recovery

- The score editor writes a draft to IndexedDB after a 0.5-second pause or about every 4 seconds during continuous editing. Once “Draft saved” appears, reopen the editor in the same browser at the same address to recover or discard changes. Clearing site data removes drafts. Temporary audio links only work during the current session.
- Use **Save Score** or **Ctrl / Cmd + S** to commit a score. Export also saves the project first. The server keeps ten previous score versions per project and skips identical saves. **Versions** loads an earlier score for review and undo before committing it. Restoring a score leaves the selected scene intact.
- **Trash** restores the project, score history, scene and audio link. Back up both `data/db.json` and `data/assets/`. In standalone preview, the scene selection and trash last only for the current page session.

### Note speed for the two faster songs

**Knights Errant** and **Beyond the Bounds** use the Konoha stage as their reference for note travel. Under **Stage settings → Note speed**, choose 60% to 100% or select **Auto** to follow the song tempo. The automatic values are about 65% and 80%, respectively. Set 100% to restore the original motion. Each stage saves its own setting for preview and export. Audio speed, hit times, background timing and the separate metronome drill stay unchanged.

Run `pnpm check:center` to check the playhead alignment, scroll rates and manual adjustment range.

### Knights Errant · Forest Charge

The recording opens on **HD-2D Charge**. A lone knight raises his sword by the blue standard. Three fading blue afterimages trace his charge. Only the rider kicks up dust, strikes shields and knocks back infantry. The first clash lands about 1.78 seconds into the song. Once the cape and tail clear the last shield, the knight returns along the far side of the clearing. Four different approaches alternate every four measures. The knight’s health stays at 10 on the left. The right counter tracks standing infantry. Impact motion stays above the score.

Choose **Stage settings → Battle style → Classic 3D** to return to the previous scene. Changing the style also updates the library preview and preserves the recording, note timing and scroll speed. The metronome drill keeps its original 3D stage.

[Open the original recording on stage](http://127.0.0.1:5173/?project=langressia1#stage). Use **Battle HUD** to switch between the score and combat stats during playback. **Charge 10s** exports a scored excerpt with the original audio.

Web Studio and the render queue read `data/assets/knights-errant.m4a`. Remotion Studio uses a copy at `packages/remotion-engine/public/local-audio/knights-errant.m4a` for `LionLangressia16x9`. Both files stay local. When the server first finds the new recording, it keeps the original stage link and preserves edited versions of the previous score as separate projects.

Select `LionCharge16x9` in Remotion Studio for the independent 120 BPM drill. Run `pnpm check:lion` to test timing, migration and rendering with a temporary database.

### Final Fantasy X · Zanarkand

![Three screens showing aeons above the Zanarkand fountain plaza](apps/web/public/previews/ff10-zanarkand.webp)

Open the [FF10 · Battle Theme stage](http://127.0.0.1:5173/?project=ff10-battle-theme#stage) and jump to 44 seconds to see six characters change expressions on cymbal hits. Bahamut, Ifrit and Shiva mark the drums. The fountain responds to accents. The three screens cycle between heroes and aeons every 12 seconds. Use **Plaza screens** to hold either set.

Audio stays local. Place the matching 201.8985-second recording at `data/assets/ff10-battle-theme.m4a` and restart the server to load the project. For the Remotion composition `FF10BattleTheme16x9`, place an identical copy at `packages/remotion-engine/public/local-audio/ff10-battle-theme.m4a`. Remotion can preview the stage and score without the recording.

Run `pnpm check:ff10` to check 765 cymbal hits, 629 drum hits and matching models and sprite sheets across the web and Remotion builds. With both audio files present, the test also verifies the recording and checks that edits survive reopening the project.

### Record of Lodoss War · Sea of Clouds

![Two riders and a golden dragon above the clouds](apps/web/public/previews/lodoss-clouds.webp)

Open the [Adesso e fortuna stage](http://127.0.0.1:5173/?project=adesso-e-fortuna#stage) and jump to the drum solo at 1:49 to see the dragon rise through the clouds. Five dragon portraits mark the kick, snare and three toms. Six character portraits follow the curve of the cymbal lane. Switch to the riding close-up to see the horse complete two strides every three beats, or 88 strides per minute.

The score follows the 132 BPM drum showcase recording, about 3 minutes and 43.33 seconds long. Place the matching recording at `data/assets/adesso-e-fortuna-132.mp3` and restart the server. For the Remotion composition `LodossAdesso16x9`, put an identical copy at `packages/remotion-engine/public/local-audio/adesso-e-fortuna-132.mp3`. Both files stay local.

Without audio, Remotion can preview the score or play the 28-second silent loop in `LodossCloudSea16x9`. Run `pnpm check:lodoss` to check all 1,320 hits, portrait angles, leg motion, matching assets and migration of existing projects.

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

# 3. Typecheck, run runtime checks and build the workspace
pnpm -r typecheck
pnpm check:runtime
pnpm check:scenes
pnpm check:center
pnpm build

# 4. Render via Remotion CLI (1080p60 with GPU ANGLE)
# Shohoku Gymnasium
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KodoDrumScore16x9 shohoku_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4

# Kamakura Crossing (moving Enoden train + flashing signals + gates + Kamakura 6 chibi)
pnpm --filter @kodo/remotion-engine exec remotion render src/index.ts KamakuraCrossing16x9 kamakura_out.mp4 `
  --gl=angle --codec=h264 --crf=18 --pixel-format=yuv420p --concurrency=4
```

The hub fetches `GET /api/projects?view=summary`. Only the selected animated preview, stage or editor needs the full score. Playback, measure seeks and loops use the same warp markers as the stage.

Queue clients can subscribe to individual job updates at `/api/renders/stream?updates=delta`. Connections, reconnections and removals receive the full queue. Both endpoints still return full data without query parameters. The `pnpm check:runtime` command uses a temporary database to check both API formats, save ordering, timing and sustained notes.

---

### Open Studio on another device on your LAN

1. Start Studio on the host computer, or run `pnpm dev:server` if you only need the API. Skip this step if Studio is running.
2. In a second terminal at the repository root, run `pnpm studio:lan`. If several adapters are available, select the host address on the same subnet as your device with `pnpm studio:lan <private IPv4 address>`.
3. On that device, open the direct link from the terminal or use the home page address and enter the eight-digit code. Both methods support reloading the project without cookies.

The standard scripts use port 5173 on the host. LAN sharing defaults to port 5174 over HTTP. **Anyone with the link or code can edit projects.** Use only trusted devices and networks. Manage AI settings on the host. Press Ctrl+C to stop sharing. Each launch generates a new link and code. Run `pnpm check:lan` to test the flow against a mock API.

---

## Notice

This repository contains source code, procedural Blender 3D architecture scripts, texture generators, chibi sprite atlases, and drum score data structures only. It does **not** include copyrighted commercial audio recordings or full rendered video exports—import your own local audio inside Web Studio to render full tracks.
