# KODO Studio — Local Python Audio-to-Drum & Sheet Preprocessor Worker

FastAPI + Uvicorn local microservice (`127.0.0.1:3081`) powering:
1. **Local Audio-to-Drum Transcription (ADT)**:
   - Optional **Demucs v4 (`htdemucs --two-stems=drums`)** drum stem isolation on RTX 5080 CUDA (with automatic CPU / direct `ffmpeg` PCM fallback if GPU/weights are unavailable).
   - Beat & downbeat tracking (`librosa` when available, pure `numpy/scipy` spectral-flux autocorrelation fallback) outputting measure-aligned `warpMarkers`.
   - 5-piece multi-band transient & spectral drum classifier (`kick`, `snare`, `hihat_closed`, `hihat_open`, `tom_high`, `tom_mid`, `tom_floor`, `crash_1`, `ride`).
   - 16th-note musical grid quantization + rolling RMS energy section segmentation (`前奏` / `主歌` / `副歌`) producing canonical `DrumScoreJSON`.
   - Pluggable `ExternalAPITranscriber` adapter for Klangio / Moises commercial drum transcription APIs.
2. **PDF / PNG Drum Sheet Preprocessor**:
   - High-DPI PDF rasterization (`PyMuPDF` / `fitz`, optional graceful fallback) and PNG/JPG loading via Pillow.
   - Automatic detection & cropping of dark mobile app sidebars on the right edge (e.g., `SLAMDUNK.pdf` and mobile app screenshots).
   - Orange/colored watermark suppression (high-saturation channel removal for watermarks like `"诺爱鼓谱"` in `2.pdf`) + faint gray watermark adaptive cleanup.
   - Horizontal ink-projection staff system row detection & slicing into clean PNG strips for Vision LLM ingestion.

## Quick Start (Windows / RTX 5080)

```powershell
# Recommended: creates .venv with CUDA 12.8 PyTorch (Blackwell sm_120) + Demucs + PyMuPDF
.\setup_venv.ps1

# Start FastAPI server on http://127.0.0.1:3081
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 3081
```

You can also run directly with system Python 3.10+ (all heavy ML / PDF dependencies import gracefully):

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 3081
```

## HTTP Endpoints

- `GET /health` — capability & CUDA probe (`ok`, `cuda`, `device`, `demucsAvailable`, `librosaAvailable`, `pymupdfAvailable`, `ffmpegAvailable`, `cudaNote`).
- `POST /transcribe` — accepts `multipart/form-data` (`file`, `title`, `artist`, `animeOrGame`, `mode`, `useDemucs`, `apiKey`, `provider`) **or** JSON `{ "audioPath", "title", "artist", "animeOrGame", "mode" }`. Returns `{ "score": DrumScoreJSON, "engineUsed", "device", "diagnostics" }`.
- `POST /preprocess-sheet` — accepts `multipart/form-data` (`file`, `outputDir`, `dpi`) **or** JSON `{ "filePath", "outputDir", "dpi" }`. Returns `{ "pages", "systemSlices", "removedWatermark", "croppedSidebar", "diagnostics" }`.

## CLI Usage

```powershell
python -m app.cli health
python -m app.cli transcribe path\to\song.mp3 --title "好想大声说爱你" --anime "灌篮高手" --out score.json
python -m app.cli preprocess path\to\sheet.png --out-dir .\out_slices
python -m app.cli serve --host 127.0.0.1 --port 3081
```

## Tests

```powershell
python tests/test_worker.py
# or if pytest is installed:
python -m pytest -v
```
