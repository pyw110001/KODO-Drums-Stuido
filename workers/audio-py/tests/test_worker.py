"""Unit & smoke test suite for KODO Studio Python Audio-to-Drum & Sheet Preprocessor Worker.

Runs directly via `python tests/test_worker.py` or `python -m pytest`.
"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.io import wavfile
from scipy.signal import butter, filtfilt

# Ensure `workers/audio-py` is on sys.path when invoked as `python tests/test_worker.py`
WORKER_ROOT = Path(__file__).resolve().parent.parent
if str(WORKER_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKER_ROOT))

from starlette.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.runtime import get_health_payload  # noqa: E402
from app.sheet_preprocessor import preprocess_drum_sheet  # noqa: E402
from app.transcriber import (  # noqa: E402
    ExternalAPITranscriber,
    LocalDemucsADTTranscriber,
    validate_drum_score,
)


WORKSPACE_SAMPLE_PNG = Path(
    r"d:\01_AIGC\03_Antigravity\Drums Note\微信图片_20251210173643_328_57.png"
)


def synthesize_4bar_rock_drum_wav(out_path: Path, bpm: float = 120.0, sr: int = 44100) -> Path:
    """Synthesize a crisp 4-bar 4/4 rock drum beat WAV (kick, snare, hi-hat, crash, toms)."""
    rng = np.random.default_rng(42)
    sec_per_beat = 60.0 / bpm
    total_beats = 16.0  # 4 bars of 4/4
    start_offset = 0.20
    duration_sec = start_offset + (total_beats + 1.5) * sec_per_beat
    buf = np.zeros(int(duration_sec * sr), dtype=np.float64)

    def mix_at(t_sec: float, sig: np.ndarray, gain: float = 1.0) -> None:
        i0 = int(round(t_sec * sr))
        i1 = min(len(buf), i0 + len(sig))
        if i1 > i0 >= 0:
            buf[i0:i1] += gain * sig[: i1 - i0]

    def make_kick() -> np.ndarray:
        t = np.arange(int(0.24 * sr)) / sr
        freq = 50.0 + 95.0 * np.exp(-t * 36.0)
        phase = 2.0 * np.pi * np.cumsum(freq) / sr
        env = np.exp(-t * 14.0)
        click = 0.25 * np.exp(-t * 240.0) * rng.standard_normal(len(t))
        return np.sin(phase) * env + click

    def make_snare() -> np.ndarray:
        t = np.arange(int(0.18 * sr)) / sr
        body = 0.75 * np.sin(2.0 * np.pi * 205.0 * t) * np.exp(-t * 24.0)
        noise = rng.standard_normal(len(t))
        b, a = butter(4, [1600.0 / (sr / 2), 5400.0 / (sr / 2)], btype="bandpass")
        wire = filtfilt(b, a, noise) * np.exp(-t * 22.0) * 1.15
        return body + wire

    def make_hihat_closed() -> np.ndarray:
        t = np.arange(int(0.055 * sr)) / sr
        noise = rng.standard_normal(len(t))
        b, a = butter(4, 7800.0 / (sr / 2), btype="highpass")
        hh = filtfilt(b, a, noise) * np.exp(-t * 78.0)
        return hh * 0.75

    def make_crash() -> np.ndarray:
        t = np.arange(int(0.65 * sr)) / sr
        noise = rng.standard_normal(len(t))
        b, a = butter(4, [3200.0 / (sr / 2), 14500.0 / (sr / 2)], btype="bandpass")
        cym = filtfilt(b, a, noise) * np.exp(-t * 3.8)
        return cym * 1.15

    def make_tom(f0: float) -> np.ndarray:
        t = np.arange(int(0.22 * sr)) / sr
        freq = f0 * (1.0 + 0.22 * np.exp(-t * 30.0))
        phase = 2.0 * np.pi * np.cumsum(freq) / sr
        return np.sin(phase) * np.exp(-t * 13.0) * 0.90

    kick = make_kick()
    snare = make_snare()
    hh_closed = make_hihat_closed()
    crash = make_crash()
    tom_high = make_tom(225.0)
    tom_floor = make_tom(105.0)

    for bar in range(4):
        bar_beat = bar * 4.0
        # 8th-note hi-hats (skip bar 0 beat 0 for crash, and bar 3 beat 3+ for tom fill)
        for step in range(8):
            gb = bar_beat + step * 0.5
            t_sec = start_offset + gb * sec_per_beat
            if bar == 0 and step == 0:
                mix_at(t_sec, crash, gain=0.95)
            elif bar == 3 and step >= 6:
                continue
            else:
                mix_at(t_sec, hh_closed, gain=0.55 if step % 2 == 0 else 0.42)

        # Kick on beats 1 and 3
        mix_at(start_offset + (bar_beat + 0.0) * sec_per_beat, kick, gain=0.95)
        mix_at(start_offset + (bar_beat + 2.0) * sec_per_beat, kick, gain=0.90)

        # Snare on beats 2 and 4 (except bar 4 beat 4 is tom fill)
        mix_at(start_offset + (bar_beat + 1.0) * sec_per_beat, snare, gain=0.90)
        if bar < 3:
            mix_at(start_offset + (bar_beat + 3.0) * sec_per_beat, snare, gain=0.92)
        else:
            mix_at(start_offset + (bar_beat + 3.0) * sec_per_beat, tom_high, gain=0.92)
            mix_at(start_offset + (bar_beat + 3.5) * sec_per_beat, tom_floor, gain=0.95)

    peak = np.max(np.abs(buf))
    if peak > 0:
        buf = buf / peak * 0.92
    pcm16 = np.clip(np.round(buf * 32767.0), -32768, 32767).astype(np.int16)
    wavfile.write(str(out_path), sr, pcm16)
    return out_path


def test_health_payload() -> None:
    payload = get_health_payload()
    assert payload["ok"] is True
    for key in ("cuda", "device", "demucsAvailable", "librosaAvailable", "pymupdfAvailable"):
        assert key in payload, f"Missing health key: {key}"
    assert isinstance(payload["cuda"], bool)
    assert isinstance(payload["device"], str)
    print(f"[PASS] health payload: {payload}")


def test_local_adt_transcriber() -> None:
    with tempfile.TemporaryDirectory(prefix="kodo_test_adt_") as tmp:
        wav_path = synthesize_4bar_rock_drum_wav(Path(tmp) / "rock_4bar_120bpm.wav", bpm=120.0)

        for prefer_librosa in (True, False):
            transcriber = LocalDemucsADTTranscriber(
                use_demucs=False,
                prefer_librosa=prefer_librosa,
            )
            res = transcriber.transcribe_with_diagnostics(
                wav_path,
                title="Synthetic 4-Bar Rock",
                anime_or_game="KODO Test Suite",
                artist="Synth Drummer",
            )
            score = res.score
            errors = validate_drum_score(score)
            assert not errors, f"Schema validation errors (prefer_librosa={prefer_librosa}): {errors}"

            # Verify canonical camelCase keys
            assert score["version"] == "1.0"
            assert score["meta"]["title"] == "Synthetic 4-Bar Rock"
            assert score["meta"]["animeOrGame"] == "KODO Test Suite"
            assert score["meta"]["timeSignature"] == [4, 4]
            assert 105.0 <= score["meta"]["bpm"] <= 135.0, (
                f"Expected BPM near 120, got {score['meta']['bpm']}"
            )
            assert len(score["audio"]["warpMarkers"]) >= 1
            assert len(score["sections"]) >= 1

            pieces = {h["piece"] for h in score["hits"]}
            assert "kick" in pieces, f"Expected kicks in detected pieces: {pieces}"
            assert "snare" in pieces, f"Expected snares in detected pieces: {pieces}"
            assert ("hihat_closed" in pieces) or ("hihat_open" in pieces) or ("crash_1" in pieces), (
                f"Expected hi-hat/cymbal hits in detected pieces: {pieces}"
            )
            print(
                f"[PASS] LocalDemucsADTTranscriber (tracker={res.diagnostics['beatTrackerUsed']}): "
                f"bpm={score['meta']['bpm']}, measures={score['meta']['totalMeasures']}, "
                f"hits={len(score['hits'])}, pieces={res.diagnostics['pieceCounts']}"
            )


def test_external_adapter_mapping() -> None:
    ext = ExternalAPITranscriber(provider="klangio", api_key="")
    try:
        ext.transcribe_with_diagnostics(Path(__file__))
        raise AssertionError("Expected ValueError when api_key is empty")
    except ValueError:
        pass

    mapped = ExternalAPITranscriber.map_external_payload_to_score(
        {
            "bpm": 142,
            "notes": [
                {"time": 0.0, "midi": 36, "velocity": 118},
                {"time": 0.4225, "midi": 38, "velocity": 110},
                {"time": 0.211, "midi": 42, "velocity": 90},
            ],
        },
        audio_path=Path("demo.mp3"),
        title="External Test",
        artist="BAAD",
        anime_or_game="Slam Dunk",
    )
    errors = validate_drum_score(mapped)
    assert not errors, f"External mapped score invalid: {errors}"
    assert [h["piece"] for h in mapped["hits"]] == ["kick", "hihat_closed", "snare"] or set(
        h["piece"] for h in mapped["hits"]
    ) == {"kick", "hihat_closed", "snare"}
    print("[PASS] ExternalAPITranscriber validation & payload mapping")


def test_png_sheet_preprocessor_workspace_sample() -> None:
    assert WORKSPACE_SAMPLE_PNG.exists(), f"Workspace PNG sample missing: {WORKSPACE_SAMPLE_PNG}"

    with tempfile.TemporaryDirectory(prefix="kodo_test_sheet_") as tmp:
        res = preprocess_drum_sheet(WORKSPACE_SAMPLE_PNG, output_dir=tmp)
        assert res["croppedSidebar"] is True, "Expected right-edge dark mobile sidebar to be cropped!"
        assert len(res["pages"]) == 1
        page = res["pages"][0]
        assert page["width"] < page["originalWidth"], "Cropped width should be smaller than original"
        assert Path(page["cleanImagePath"]).exists()

        slices = res["systemSlices"]
        assert len(slices) == 6, f"Expected 6 staff systems in Luv(sic.) Pt. 3 PNG, got {len(slices)}"
        for sl in slices:
            p = Path(sl["imagePath"])
            assert p.exists(), f"Missing slice PNG: {p}"
            assert sl["bbox"]["height"] >= 40
            assert sl["bbox"]["width"] >= 400

        print(
            f"[PASS] Workspace PNG preprocessor: orig={page['originalWidth']}x{page['originalHeight']} "
            f"-> cropped={page['width']}x{page['height']} (cropX={page['cropX']}), "
            f"systems={len(slices)}, removedWatermark={res['removedWatermark']}"
        )


def test_watermark_suppression_synthetic() -> None:
    """Verify orange watermark (like '诺爱鼓谱' in 2.pdf) is cleanly removed while staff lines remain."""
    with tempfile.TemporaryDirectory(prefix="kodo_test_wm_") as tmp:
        w, h = 1200, 700
        img = Image.new("RGB", (w, h), (255, 255, 255))
        draw = ImageDraw.Draw(img)

        # Draw 2 crisp 5-line black drum staves
        for base_y in (180, 460):
            for i in range(5):
                y = base_y + i * 14
                draw.line([(90, y), (1110, y)], fill=(10, 10, 10), width=2)
            # Draw noteheads
            for nx in range(180, 1040, 110):
                draw.ellipse([(nx - 7, base_y + 18), (nx + 7, base_y + 30)], fill=(12, 12, 12))

        # Overlay big orange watermark rectangles/text bands across the sheet
        for wy in range(100, 600, 140):
            draw.rectangle([(240, wy), (960, wy + 28)], fill=(255, 165, 60))

        src = Path(tmp) / "watermarked_sheet.png"
        img.save(src)

        out_dir = Path(tmp) / "out"
        res = preprocess_drum_sheet(src, output_dir=out_dir)
        assert res["removedWatermark"] is True, "Expected orange watermark detection & removal"
        assert len(res["systemSlices"]) == 2, f"Expected 2 staves preserved, got {len(res['systemSlices'])}"

        # Confirm orange watermark area between staves is now pure white
        clean = np.asarray(Image.open(res["pages"][0]["cleanImagePath"]), dtype=np.uint8)
        wm_sample = clean[380:408, 300:900]
        assert float(np.mean(wm_sample)) > 250.0, "Orange watermark was not cleanly erased!"
        print(
            f"[PASS] Colored watermark removal: removedWatermark={res['removedWatermark']}, "
            f"systems={len(res['systemSlices'])}"
        )


def test_fastapi_endpoints() -> None:
    client = TestClient(app)

    # 1. GET /health
    r_health = client.get("/health")
    assert r_health.status_code == 200
    h_json = r_health.json()
    assert h_json["ok"] is True
    assert "cuda" in h_json and "demucsAvailable" in h_json

    with tempfile.TemporaryDirectory(prefix="kodo_test_api_") as tmp:
        wav_path = synthesize_4bar_rock_drum_wav(Path(tmp) / "api_test.wav", bpm=120.0)

        # 2. POST /transcribe via JSON
        r_tx_json = client.post(
            "/transcribe",
            json={
                "audioPath": str(wav_path),
                "title": "API JSON Test",
                "artist": "Test Band",
                "animeOrGame": "Slam Dunk",
                "mode": "local_demucs_adt",
                "useDemucs": False,
            },
        )
        assert r_tx_json.status_code == 200, r_tx_json.text
        tx_data = r_tx_json.json()
        assert not validate_drum_score(tx_data["score"])
        assert tx_data["engineUsed"] in ("local_demucs_adt", "local_adt_direct")

        # 3. POST /transcribe via multipart upload
        with wav_path.open("rb") as fh:
            r_tx_mp = client.post(
                "/transcribe",
                files={"file": ("upload.wav", fh, "audio/wav")},
                data={"title": "API Multipart Test", "useDemucs": "false"},
            )
        assert r_tx_mp.status_code == 200, r_tx_mp.text
        assert not validate_drum_score(r_tx_mp.json()["score"])

        # 4. POST /preprocess-sheet via JSON on workspace PNG
        out_dir = Path(tmp) / "sheet_out"
        r_sheet = client.post(
            "/preprocess-sheet",
            json={"filePath": str(WORKSPACE_SAMPLE_PNG), "outputDir": str(out_dir)},
        )
        assert r_sheet.status_code == 200, r_sheet.text
        sheet_data = r_sheet.json()
        assert sheet_data["croppedSidebar"] is True
        assert len(sheet_data["systemSlices"]) == 6

    print("[PASS] FastAPI endpoints (/health, /transcribe JSON & multipart, /preprocess-sheet)")


def run_all() -> None:
    test_health_payload()
    test_local_adt_transcriber()
    test_external_adapter_mapping()
    test_png_sheet_preprocessor_workspace_sample()
    test_watermark_suppression_synthetic()
    test_fastapi_endpoints()
    print("\nALL KODO AUDIO WORKER TESTS PASSED!")


if __name__ == "__main__":
    run_all()
