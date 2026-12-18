"""Local RTX 5080 CUDA Demucs v4 + Multi-Band 5-Piece Drum Kit Transcriber (ADT).

Pipeline:
1. Optional Demucs v4 (`htdemucs --two-stems=drums`) drum stem separation on CUDA/CPU,
   with automatic graceful fallback to direct FFmpeg/SciPy PCM decode.
2. Beat, tempo & downbeat tracking (`librosa.beat.beat_track` when available, or
   pure NumPy/SciPy spectral-flux autocorrelation fallback) producing `warpMarkers`.
3. Polyphonic multi-band spectral & transient 5-piece drum classifier:
   - Kick (40-130 Hz sub-bass punch + low centroid)
   - Snare (160-400 Hz body + 1.5-6 kHz noise burst)
   - Toms (80-320 Hz narrow resonant tonal peak -> tom_floor / tom_mid / tom_high)
   - Hi-Hat Closed vs Open (6-16 kHz crisp transient, fast vs sustained decay)
   - Crash / Ride (3-16 kHz broad metallic wash + long sustain + high RMS)
4. 16th-note musical grid quantization + rolling RMS energy section labeling
   (`前奏 INTRO` / `主歌` / `副歌 CHORUS`), returning canonical `DrumScoreJSON`.
"""

from __future__ import annotations

import math
import subprocess
import sys
import tempfile
import time
import warnings
from pathlib import Path
from typing import Any

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import median_filter
from scipy.signal import find_peaks, resample_poly, stft

from app.runtime import get_capabilities
from app.transcriber.base import DrumTranscriber, TranscriptionResult, validate_drum_score


TARGET_SR = 44100
STFT_NPERSEG = 1024
STFT_HOP = 256  # ~5.805 ms at 44.1kHz


class LocalDemucsADTTranscriber(DrumTranscriber):
    """Local CUDA/CPU audio-to-drum transcriber with graceful fallbacks."""

    engine_name = "local_demucs_adt"

    def __init__(
        self,
        *,
        use_demucs: bool = True,
        demucs_model: str = "htdemucs",
        demucs_timeout_sec: int = 300,
        prefer_librosa: bool = True,
    ) -> None:
        self.use_demucs = use_demucs
        self.demucs_model = demucs_model
        self.demucs_timeout_sec = demucs_timeout_sec
        self.prefer_librosa = prefer_librosa

    def transcribe_with_diagnostics(
        self,
        audio_path: str | Path,
        title: str = "Untitled",
        anime_or_game: str = "",
        *,
        artist: str = "Unknown Artist",
        use_demucs: bool | None = None,
        prefer_librosa: bool | None = None,
        **kwargs: Any,
    ) -> TranscriptionResult:
        t0 = time.perf_counter()
        path = Path(audio_path)
        if not path.exists():
            raise FileNotFoundError(f"Audio file not found: {path}")

        caps = get_capabilities()
        run_demucs = self.use_demucs if use_demucs is None else bool(use_demucs)
        use_librosa = (
            (self.prefer_librosa if prefer_librosa is None else bool(prefer_librosa))
            and caps.librosa_available
        )

        diagnostics: dict[str, Any] = {
            "inputPath": str(path),
            "demucsRequested": run_demucs,
            "demucsUsed": False,
            "beatTracker": "librosa" if use_librosa else "numpy_scipy",
            "warnings": [],
        }

        active_audio_path = path
        tmp_demucs_ctx: tempfile.TemporaryDirectory[str] | None = None

        try:
            # Step 1: Optional Demucs v4 drum stem separation
            if run_demucs and caps.demucs_available:
                tmp_demucs_ctx = tempfile.TemporaryDirectory(prefix="kodo_demucs_")
                stem_path, demucs_err = self._separate_drums_demucs(
                    path,
                    Path(tmp_demucs_ctx.name),
                    device=caps.device,
                )
                if stem_path is not None:
                    active_audio_path = stem_path
                    diagnostics["demucsUsed"] = True
                    diagnostics["demucsModel"] = self.demucs_model
                elif demucs_err:
                    diagnostics["warnings"].append(f"Demucs fallback: {demucs_err}")
            elif run_demucs and not caps.demucs_available:
                diagnostics["warnings"].append(
                    "Demucs/PyTorch unavailable; analyzing input audio directly."
                )

            # Decode audio to mono float32 @ 44.1kHz
            y, sr, decode_method = self._load_mono_audio(active_audio_path, TARGET_SR)
            diagnostics["decodeMethod"] = decode_method
            diagnostics["sampleRate"] = sr
            diagnostics["durationSec"] = round(len(y) / float(sr), 3)

            if len(y) < sr // 4:
                raise ValueError(f"Audio is too short ({len(y) / sr:.3f}s) for drum transcription.")

            # Normalize peak amplitude safely
            peak = float(np.max(np.abs(y)))
            if peak > 1e-6:
                y = (y / peak).astype(np.float32)

            # Compute STFT once for both beat/energy analysis & multi-band ADT
            freqs, times, zxx = stft(
                y,
                fs=sr,
                window="hann",
                nperseg=STFT_NPERSEG,
                noverlap=STFT_NPERSEG - STFT_HOP,
                boundary="zeros",
                padded=True,
            )
            mag = np.abs(zxx).astype(np.float32)
            power = (mag * mag).astype(np.float32)

            # Step 2: Beat, Tempo & Downbeat Tracking -> bpm, startOffsetSec, warpMarkers
            bpm, start_offset_sec, warp_markers, total_measures, beat_diag = self._estimate_rhythm_grid(
                y=y,
                sr=sr,
                freqs=freqs,
                times=times,
                mag=mag,
                use_librosa=use_librosa,
            )
            diagnostics.update(beat_diag)

            # Step 3: Multi-band Spectral & Transient 5-Piece Drum Kit Classification
            raw_hits = self._detect_and_classify_hits(
                y=y,
                sr=sr,
                freqs=freqs,
                times=times,
                mag=mag,
                power=power,
            )
            diagnostics["rawOnsetCount"] = len(raw_hits)

            # Step 4: Quantize to 16th-note grid & compute musical sections
            hits = self._quantize_hits(
                raw_hits=raw_hits,
                bpm=bpm,
                start_offset_sec=start_offset_sec,
                warp_markers=warp_markers,
                beats_per_measure=4,
            )

            # Ensure totalMeasures covers all quantized hits
            if hits:
                max_hit_measure = max(h["measure"] for h in hits)
                total_measures = max(total_measures, max_hit_measure)

            sections = self._estimate_sections(
                y=y,
                sr=sr,
                bpm=bpm,
                start_offset_sec=start_offset_sec,
                warp_markers=warp_markers,
                total_measures=total_measures,
                beats_per_measure=4,
            )

            piece_counts: dict[str, int] = {}
            for h in hits:
                piece_counts[h["piece"]] = piece_counts.get(h["piece"], 0) + 1
            diagnostics["quantizedHitCount"] = len(hits)
            diagnostics["pieceCounts"] = piece_counts
            diagnostics["elapsedSec"] = round(time.perf_counter() - t0, 3)

            score: dict[str, Any] = {
                "version": "1.0",
                "meta": {
                    "title": title or path.stem,
                    "artist": artist or "Unknown Artist",
                    "animeOrGame": anime_or_game or "",
                    "bpm": round(float(bpm), 2),
                    "timeSignature": [4, 4],
                    "totalMeasures": int(total_measures),
                },
                "audio": {
                    "originalAudioPath": str(path),
                    "startOffsetSec": round(float(start_offset_sec), 4),
                    "warpMarkers": warp_markers,
                    "mix": {
                        "originalGain": 0.9,
                        "synthDrumGain": 0.85,
                        "clickGain": 0.0,
                    },
                },
                "sections": sections,
                "hits": hits,
            }

            errors = validate_drum_score(score)
            if errors:
                raise RuntimeError(f"Generated invalid DrumScoreJSON: {errors}")

            engine_label = (
                "local_demucs_adt"
                if diagnostics["demucsUsed"]
                else "local_adt_direct"
            )
            return TranscriptionResult(
                score=score,
                engine_used=engine_label,
                device=caps.device,
                diagnostics=diagnostics,
            )
        finally:
            if tmp_demucs_ctx is not None:
                tmp_demucs_ctx.cleanup()

    # ------------------------------------------------------------------
    # Step 1: Demucs separation & audio loading
    # ------------------------------------------------------------------
    def _separate_drums_demucs(
        self,
        audio_path: Path,
        out_dir: Path,
        device: str,
    ) -> tuple[Path | None, str | None]:
        cmd = [
            sys.executable,
            "-m",
            "demucs.separate",
            "-n",
            self.demucs_model,
            "--two-stems=drums",
            "-d",
            device,
            "-o",
            str(out_dir),
            str(audio_path),
        ]
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=self.demucs_timeout_sec,
                check=False,
            )
            if proc.returncode != 0:
                err_tail = (proc.stderr or proc.stdout or "").strip().splitlines()[-3:]
                return None, f"exit {proc.returncode}: {' | '.join(err_tail)}"

            expected = out_dir / self.demucs_model / audio_path.stem / "drums.wav"
            if expected.exists():
                return expected, None

            found = list(out_dir.rglob("drums.wav"))
            if found:
                return found[0], None
            return None, "Demucs completed but drums.wav was not found."
        except subprocess.TimeoutExpired:
            return None, f"Demucs timed out after {self.demucs_timeout_sec}s."
        except Exception as exc:
            return None, str(exc)

    def _load_mono_audio(
        self,
        audio_path: Path,
        target_sr: int,
    ) -> tuple[np.ndarray, int, str]:
        # Fast path for standard WAV files via SciPy
        if audio_path.suffix.lower() == ".wav":
            try:
                sr, data = wavfile.read(str(audio_path))
                y = self._pcm_to_float32_mono(data)
                if sr != target_sr:
                    g = math.gcd(int(sr), int(target_sr))
                    y = resample_poly(y, target_sr // g, sr // g).astype(np.float32)
                return y, target_sr, "scipy_wav"
            except Exception:
                pass

        # FFmpeg PCM decode fallback (supports MP3, FLAC, M4A, OGG, 24-bit WAV, MP4, etc.)
        caps = get_capabilities()
        if caps.ffmpeg_path:
            with tempfile.TemporaryDirectory(prefix="kodo_ffmpeg_") as tmp:
                tmp_wav = Path(tmp) / "decoded.wav"
                cmd = [
                    caps.ffmpeg_path,
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(audio_path),
                    "-ac",
                    "1",
                    "-ar",
                    str(target_sr),
                    "-f",
                    "wav",
                    str(tmp_wav),
                ]
                proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
                if proc.returncode == 0 and tmp_wav.exists():
                    sr, data = wavfile.read(str(tmp_wav))
                    y = self._pcm_to_float32_mono(data)
                    return y, sr, "ffmpeg_wav"

        # Librosa fallback if installed
        if caps.librosa_available:
            import librosa

            y, sr = librosa.load(str(audio_path), sr=target_sr, mono=True)
            return y.astype(np.float32), int(sr), "librosa"

        raise RuntimeError(
            f"Unable to decode '{audio_path}'. Install ffmpeg or provide a standard PCM WAV file."
        )

    @staticmethod
    def _pcm_to_float32_mono(data: np.ndarray) -> np.ndarray:
        arr = np.asarray(data)
        if arr.ndim == 2:
            arr = arr.mean(axis=1)
        if np.issubdtype(arr.dtype, np.floating):
            return arr.astype(np.float32)
        if arr.dtype == np.uint8:
            return ((arr.astype(np.float32) - 128.0) / 128.0).astype(np.float32)
        info = np.iinfo(arr.dtype)
        scale = float(max(abs(info.min), abs(info.max)))
        return (arr.astype(np.float32) / scale).astype(np.float32)

    # ------------------------------------------------------------------
    # Step 2: Beat, Tempo, Downbeat & Warp Markers
    # ------------------------------------------------------------------
    def _estimate_rhythm_grid(
        self,
        *,
        y: np.ndarray,
        sr: int,
        freqs: np.ndarray,
        times: np.ndarray,
        mag: np.ndarray,
        use_librosa: bool,
    ) -> tuple[float, float, list[dict[str, Any]], int, dict[str, Any]]:
        duration_sec = len(y) / float(sr)
        beats_per_measure = 4

        # Compute broadband & low-band flux for downbeat scoring and fallback tracking
        log_mag = np.log1p(10.0 * mag)
        full_flux = np.maximum(0.0, np.diff(log_mag, axis=1, prepend=log_mag[:, :1])).sum(axis=0)
        low_mask = (freqs >= 35.0) & (freqs <= 140.0)
        low_flux = np.maximum(
            0.0, np.diff(log_mag[low_mask], axis=1, prepend=log_mag[low_mask, :1])
        ).sum(axis=0)

        beat_times: np.ndarray
        bpm: float
        tracker_used = "numpy_scipy"

        if use_librosa:
            try:
                import librosa

                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=512)
                    tempo_est, beat_frames = librosa.beat.beat_track(
                        onset_envelope=onset_env,
                        sr=sr,
                        hop_length=512,
                        units="frames",
                    )
                    if np.ndim(tempo_est) > 0:
                        bpm = float(np.asarray(tempo_est).flat[0])
                    else:
                        bpm = float(tempo_est)
                    beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=512)
                tracker_used = "librosa"
            except Exception:
                bpm, beat_times = self._track_beats_scipy(full_flux, times)
                tracker_used = "numpy_scipy"
        else:
            bpm, beat_times = self._track_beats_scipy(full_flux, times)

        # Normalize BPM into realistic drum tempo window [68, 195]
        if not np.isfinite(bpm) or bpm <= 10.0:
            bpm = 120.0
        while bpm < 68.0:
            bpm *= 2.0
        while bpm > 195.0:
            bpm /= 2.0

        sec_per_beat = 60.0 / bpm

        # Find first strong acoustic transient to anchor Measure 1 Beat 1 cleanly
        flux_smooth = full_flux / (float(np.max(full_flux)) + 1e-8)
        strong_frames = np.where(flux_smooth >= 0.20)[0]
        first_onset_sec = float(times[strong_frames[0]]) if len(strong_frames) > 0 else 0.0

        # Refine beat_times if tracker skipped early beats or returned too few beats
        beat_list = [float(t) for t in beat_times if np.isfinite(t) and t >= 0.0]
        if len(beat_list) < 2:
            # Synthesize uniform beat grid anchored at first strong onset
            beat_list = []
            t = first_onset_sec
            while t <= duration_sec:
                beat_list.append(t)
                t += sec_per_beat
        else:
            # Check if librosa tracked half-time or double-time relative to normalized bpm
            median_ibi = float(np.median(np.diff(beat_list)))
            if median_ibi > 1.5 * sec_per_beat:
                # Subdivide half-time beat intervals
                refined: list[float] = []
                for i in range(len(beat_list) - 1):
                    refined.append(beat_list[i])
                    refined.append(0.5 * (beat_list[i] + beat_list[i + 1]))
                refined.append(beat_list[-1])
                beat_list = refined
            elif median_ibi < 0.65 * sec_per_beat:
                beat_list = beat_list[::2]

            # Backfill missing leading beats down to first_onset_sec
            while beat_list[0] - sec_per_beat >= max(0.0, first_onset_sec - 0.12 * sec_per_beat):
                beat_list.insert(0, max(0.0, beat_list[0] - sec_per_beat))

            # Snap first beat to exact first_onset_sec if very close
            if abs(beat_list[0] - first_onset_sec) <= 0.12 * sec_per_beat:
                shift = first_onset_sec - beat_list[0]
                beat_list = [max(0.0, t + shift) for t in beat_list]

        # Re-estimate precise BPM from refined median inter-beat interval
        if len(beat_list) >= 4:
            ibis = np.diff(beat_list)
            valid_ibis = ibis[(ibis > 0.25) & (ibis < 1.2)]
            if len(valid_ibis) >= 2:
                bpm_from_beats = 60.0 / float(np.median(valid_ibis))
                if 65.0 <= bpm_from_beats <= 200.0:
                    bpm = bpm_from_beats
                    sec_per_beat = 60.0 / bpm

        # Downbeat phase selection (0..3) using kick/low-band flux
        best_phase = 0
        if len(beat_list) >= 8:
            phase_scores = []
            for phase in range(beats_per_measure):
                idxs = beat_list[phase::beats_per_measure]
                score_val = 0.0
                for bt in idxs:
                    fi = int(np.searchsorted(times, bt))
                    lo = max(0, fi - 2)
                    hi = min(len(low_flux), fi + 3)
                    score_val += float(np.max(low_flux[lo:hi])) if hi > lo else 0.0
                avg_score = score_val / max(1, len(idxs))
                # Gentle prior toward phase 0 so clips starting on Beat 1 stay aligned
                if phase == 0:
                    avg_score *= 1.12
                phase_scores.append(avg_score)
            best_phase = int(np.argmax(phase_scores))

        aligned_beats = beat_list[best_phase:]
        if not aligned_beats:
            aligned_beats = [first_onset_sec]

        start_offset_sec = max(0.0, float(aligned_beats[0]))

        # Build strictly increasing measure-aligned WarpMarkers
        warp_markers: list[dict[str, Any]] = []
        measure_idx = 1
        marker_counter = 0
        # Place markers at measure boundaries (every 1 measure up to 32 bars, else every 2)
        est_measures = max(1, int(math.ceil((duration_sec - start_offset_sec) / (beats_per_measure * sec_per_beat))))
        step_measures = 1 if est_measures <= 32 else 2

        last_time = -1.0
        for m_zero in range(0, len(aligned_beats), beats_per_measure * step_measures):
            measure_num = (m_zero // beats_per_measure) + 1
            t_sec = float(aligned_beats[m_zero])
            # Sanity clamp against wild beat-tracker jumps
            expected_t = start_offset_sec + (measure_num - 1) * beats_per_measure * sec_per_beat
            if abs(t_sec - expected_t) > 0.35 * beats_per_measure * sec_per_beat:
                t_sec = expected_t
            if t_sec <= last_time + 0.05:
                continue
            marker_counter += 1
            warp_markers.append(
                {
                    "id": f"wm-{marker_counter}",
                    "measure": int(measure_num),
                    "beat": 1,
                    "audioTimeSec": round(t_sec, 4),
                }
            )
            last_time = t_sec
            measure_idx = measure_num

        if not warp_markers:
            warp_markers.append(
                {
                    "id": "wm-1",
                    "measure": 1,
                    "beat": 1,
                    "audioTimeSec": round(start_offset_sec, 4),
                }
            )

        total_measures = max(est_measures, measure_idx, 1)
        beat_diag = {
            "beatTrackerUsed": tracker_used,
            "estimatedBpm": round(bpm, 2),
            "detectedBeatCount": len(aligned_beats),
            "warpMarkerCount": len(warp_markers),
        }
        return bpm, start_offset_sec, warp_markers, total_measures, beat_diag

    @staticmethod
    def _track_beats_scipy(
        flux: np.ndarray,
        times: np.ndarray,
    ) -> tuple[float, np.ndarray]:
        """Pure NumPy/SciPy spectral-flux autocorrelation tempo & beat tracker."""
        if len(times) < 8:
            return 120.0, np.array([0.0], dtype=np.float64)

        dt = float(times[1] - times[0])
        env = flux.astype(np.float64)
        env = env - median_filter(env, size=max(5, int(0.4 / dt) | 1))
        env = np.maximum(0.0, env)
        if np.max(env) <= 1e-9:
            return 120.0, np.arange(0.0, float(times[-1]), 0.5)

        env /= float(np.max(env))

        # Autocorrelation over 65..195 BPM
        min_lag = max(1, int(round((60.0 / 195.0) / dt)))
        max_lag = min(len(env) - 1, int(round((60.0 / 65.0) / dt)))
        if max_lag <= min_lag:
            return 120.0, np.arange(0.0, float(times[-1]), 0.5)

        ac = np.correlate(env, env, mode="full")[len(env) - 1 :]
        lags = np.arange(min_lag, max_lag + 1)
        bpms = 60.0 / (lags * dt)
        # Mild Gaussian tempo prior centered around 125 BPM (rock/anime drum sweet spot)
        prior = np.exp(-0.5 * ((np.log2(bpms / 125.0)) / 0.55) ** 2)
        weighted = ac[min_lag : max_lag + 1] * prior
        best_lag = int(lags[int(np.argmax(weighted))])
        bpm = float(60.0 / (best_lag * dt))

        # Find best phase offset maximizing onset energy on beat grid
        best_phase = 0
        best_score = -1.0
        for phase in range(best_lag):
            idx = np.arange(phase, len(env), best_lag)
            sc = float(np.sum(env[idx]))
            if sc > best_score:
                best_score = sc
                best_phase = phase

        # Snap each beat slightly (±6 frames) to local onset peak
        beats: list[float] = []
        pos = best_phase
        search_rad = max(2, int(0.045 / dt))
        while pos < len(env):
            lo = max(0, pos - search_rad)
            hi = min(len(env), pos + search_rad + 1)
            local_best = lo + int(np.argmax(env[lo:hi]))
            beats.append(float(times[local_best]))
            pos = local_best + best_lag

        return bpm, np.asarray(beats, dtype=np.float64)

    # ------------------------------------------------------------------
    # Step 3: Polyphonic Multi-Band 5-Piece Drum Kit Classifier (ADT)
    # ------------------------------------------------------------------
    def _detect_and_classify_hits(
        self,
        *,
        y: np.ndarray,
        sr: int,
        freqs: np.ndarray,
        times: np.ndarray,
        mag: np.ndarray,
        power: np.ndarray,
    ) -> list[dict[str, Any]]:
        dt = float(times[1] - times[0]) if len(times) > 1 else STFT_HOP / float(sr)
        log_mag = np.log1p(12.0 * mag)

        def band_mask(f_lo: float, f_hi: float) -> np.ndarray:
            return (freqs >= f_lo) & (freqs <= f_hi)

        m_sub = band_mask(35.0, 130.0)
        m_tom = band_mask(80.0, 320.0)
        m_snare_body = band_mask(150.0, 420.0)
        m_snare_wire = band_mask(1500.0, 6000.0)
        m_cym_broad = band_mask(3000.0, 16000.0)
        m_hihat = band_mask(6000.0, 16000.0)
        m_ultra_hi = band_mask(7500.0, 16000.0)

        def band_flux(mask: np.ndarray) -> np.ndarray:
            sub = log_mag[mask]
            diff = np.maximum(0.0, np.diff(sub, axis=1, prepend=sub[:, :1]))
            return diff.mean(axis=0).astype(np.float32)

        def pick_band_onsets(
            flux: np.ndarray,
            min_dist_sec: float,
            rel_thresh: float,
            abs_floor_ratio: float,
        ) -> list[int]:
            max_val = float(np.max(flux))
            if max_val <= 1e-6:
                return []
            norm = flux / max_val
            win = max(7, int(round(0.35 / dt)) | 1)
            local_med = median_filter(norm, size=win)
            adaptive = np.maximum(local_med * rel_thresh + abs_floor_ratio, abs_floor_ratio)
            distance = max(1, int(round(min_dist_sec / dt)))
            peaks, _ = find_peaks(norm, height=adaptive, distance=distance, prominence=abs_floor_ratio * 0.5)
            return [int(p) for p in peaks]

        flux_kick = band_flux(m_sub)
        flux_tom = band_flux(m_tom)
        flux_snare = 0.45 * band_flux(m_snare_body) + 0.55 * band_flux(m_snare_wire)
        flux_high = 0.65 * band_flux(m_hihat) + 0.35 * band_flux(m_cym_broad)

        kick_frames = pick_band_onsets(flux_kick, min_dist_sec=0.075, rel_thresh=1.7, abs_floor_ratio=0.18)
        snare_frames = pick_band_onsets(flux_snare, min_dist_sec=0.070, rel_thresh=1.65, abs_floor_ratio=0.16)
        tom_frames = pick_band_onsets(flux_tom, min_dist_sec=0.080, rel_thresh=1.8, abs_floor_ratio=0.22)
        high_frames = pick_band_onsets(flux_high, min_dist_sec=0.055, rel_thresh=1.55, abs_floor_ratio=0.14)

        # Helper to extract attack & decay window spectral features at frame `f`
        attack_len = max(2, int(round(0.042 / dt)))
        tail_start = max(attack_len + 1, int(round(0.075 / dt)))
        tail_end = max(tail_start + 3, int(round(0.240 / dt)))
        n_frames = power.shape[1]

        def window_power(f_idx: int, start_off: int, end_off: int) -> np.ndarray:
            a = max(0, f_idx + start_off)
            b = min(n_frames, f_idx + end_off)
            if b <= a:
                return np.zeros(power.shape[0], dtype=np.float32)
            return power[:, a:b].mean(axis=1)

        def spectral_flatness(p_vec: np.ndarray) -> float:
            p = np.maximum(p_vec, 1e-12)
            geo = float(np.exp(np.mean(np.log(p))))
            arith = float(np.mean(p))
            return geo / (arith + 1e-12)

        def band_centroid(p_vec: np.ndarray, mask: np.ndarray) -> float:
            p = p_vec[mask]
            total = float(np.sum(p))
            if total <= 1e-12:
                return 0.0
            return float(np.sum(freqs[mask] * p) / total)

        hits_raw: list[dict[str, Any]] = []

        # --- 1. Classify Kick candidates ---
        kick_accepted_times: list[float] = []
        kick_strengths: list[float] = []
        kick_prelim: list[tuple[float, float]] = []

        for f_idx in kick_frames:
            p_atk = window_power(f_idx, 0, attack_len)
            e_sub = float(np.sum(p_atk[m_sub]))
            e_lowmid = float(np.sum(p_atk[m_snare_body]))
            e_wire = float(np.sum(p_atk[m_snare_wire]))
            # Verify true sub-bass punch (not bleed from snare body or floor tom alone)
            sub_ratio = e_sub / (e_sub + e_lowmid + 1e-10)
            # Dominant frequency in 35..320Hz should sit in kick range (< 125Hz)
            low_region = band_mask(35.0, 320.0)
            f_peak_low = float(freqs[low_region][int(np.argmax(p_atk[low_region]))])
            if sub_ratio >= 0.32 and f_peak_low <= 130.0 and e_sub > e_wire * 0.12:
                t_sec = float(times[f_idx])
                strength = math.sqrt(e_sub)
                kick_prelim.append((t_sec, strength))
                kick_strengths.append(strength)
                kick_accepted_times.append(t_sec)

        kick_ref = float(np.percentile(kick_strengths, 95)) if kick_strengths else 1.0
        for t_sec, strength in kick_prelim:
            vel = float(np.clip(0.32 + 0.65 * (strength / (kick_ref + 1e-9)), 0.25, 1.0))
            hits_raw.append({"timeSec": t_sec, "piece": "kick", "velocity": vel})

        # --- 2. Classify Snare candidates ---
        snare_accepted_times: list[float] = []
        snare_prelim: list[tuple[float, float]] = []
        snare_strengths: list[float] = []

        for f_idx in snare_frames:
            p_atk = window_power(f_idx, 0, attack_len)
            p_tail = window_power(f_idx, tail_start, tail_end)
            e_body = float(np.sum(p_atk[m_snare_body]))
            e_wire = float(np.sum(p_atk[m_snare_wire]))
            e_sub = float(np.sum(p_atk[m_sub]))
            e_hi = float(np.sum(p_atk[m_hihat]))
            wire_flatness = spectral_flatness(p_atk[m_snare_wire])
            wire_sustain = float(np.sum(p_tail[m_snare_wire])) / (e_wire + 1e-10)

            # Snare needs both body (150-420Hz) and snappy wire noise (1.5-6kHz),
            # with faster decay than a crash cymbal
            has_body = e_body > 0.015 * (e_wire + e_body + e_sub + 1e-10)
            has_wire = e_wire > 0.08 * (e_body + 1e-10)
            not_pure_hihat = (e_body + e_wire) > 0.28 * (e_hi + 1e-10)
            not_crash_wash = wire_sustain < 0.45

            if has_body and has_wire and not_pure_hihat and not_crash_wash and wire_flatness >= 0.08:
                t_sec = float(times[f_idx])
                strength = math.sqrt(e_body + e_wire)
                snare_prelim.append((t_sec, strength))
                snare_strengths.append(strength)
                snare_accepted_times.append(t_sec)

        snare_ref = float(np.percentile(snare_strengths, 95)) if snare_strengths else 1.0
        for t_sec, strength in snare_prelim:
            vel = float(np.clip(0.32 + 0.66 * (strength / (snare_ref + 1e-9)), 0.25, 1.0))
            hits_raw.append({"timeSec": t_sec, "piece": "snare", "velocity": vel})

        # --- 3. Classify Tom candidates (High / Mid / Floor) ---
        tom_prelim: list[tuple[float, str, float]] = []
        tom_strengths: list[float] = []

        for f_idx in tom_frames:
            t_sec = float(times[f_idx])
            # Skip if already explained by a kick or snare at the exact same moment
            if any(abs(t_sec - kt) <= 0.032 for kt in kick_accepted_times):
                continue
            if any(abs(t_sec - st) <= 0.032 for st in snare_accepted_times):
                continue

            p_atk = window_power(f_idx, 0, attack_len)
            p_tom = p_atk[m_tom]
            e_tom = float(np.sum(p_tom))
            e_wire = float(np.sum(p_atk[m_snare_wire]))
            e_hi = float(np.sum(p_atk[m_hihat]))

            if e_tom <= 1e-9:
                continue

            # Narrow resonant tonal peak check: peak bin energy much larger than band mean
            peak_bin = int(np.argmax(p_tom))
            peak_ratio = float(p_tom[peak_bin] / (np.mean(p_tom) + 1e-12))
            tom_flatness = spectral_flatness(p_tom)
            f_peak = float(freqs[m_tom][peak_bin])

            # Toms are tonal (low flatness, sharp resonant peak) with minimal snare wire
            if peak_ratio >= 2.8 and tom_flatness < 0.45 and e_wire < 0.45 * e_tom and e_hi < 0.65 * e_tom:
                if f_peak < 125.0:
                    piece = "tom_floor"
                elif f_peak < 195.0:
                    piece = "tom_mid"
                else:
                    piece = "tom_high"
                strength = math.sqrt(e_tom)
                tom_prelim.append((t_sec, piece, strength))
                tom_strengths.append(strength)

        tom_ref = float(np.percentile(tom_strengths, 95)) if tom_strengths else 1.0
        for t_sec, piece, strength in tom_prelim:
            vel = float(np.clip(0.35 + 0.62 * (strength / (tom_ref + 1e-9)), 0.28, 1.0))
            hits_raw.append({"timeSec": t_sec, "piece": piece, "velocity": vel})

        # --- 4. Classify Hi-Hat (Closed / Open) & Cymbals (Crash / Ride) ---
        high_features: list[dict[str, Any]] = []
        cym_energies: list[float] = []

        for f_idx in high_frames:
            t_sec = float(times[f_idx])
            p_atk = window_power(f_idx, 0, attack_len)
            p_tail = window_power(f_idx, tail_start, tail_end)

            e_hi = float(np.sum(p_atk[m_hihat]))
            e_ultra = float(np.sum(p_atk[m_ultra_hi]))
            e_cym = float(np.sum(p_atk[m_cym_broad]))
            e_wire = float(np.sum(p_atk[m_snare_wire]))
            e_tail_cym = float(np.sum(p_tail[m_cym_broad]))
            e_tail_hi = float(np.sum(p_tail[m_hihat]))

            sustain_cym = e_tail_cym / (e_cym + 1e-10)
            sustain_hi = e_tail_hi / (e_hi + 1e-10)
            centroid_cym = band_centroid(p_atk, m_cym_broad)

            # Snare bleed guard: if simultaneous with a Snare, require crisp ultra-high energy
            # or sustained cymbal wash to avoid false hi-hat triggers from snare wire alone.
            near_snare = any(abs(t_sec - st) <= 0.028 for st in snare_accepted_times)
            if near_snare:
                ultra_to_wire = e_ultra / (e_wire + 1e-10)
                if ultra_to_wire < 0.34 and sustain_cym < 0.26:
                    continue

            cym_rms = math.sqrt(e_cym)
            cym_energies.append(cym_rms)
            high_features.append(
                {
                    "timeSec": t_sec,
                    "cymRms": cym_rms,
                    "eHi": e_hi,
                    "eCym": e_cym,
                    "sustainCym": sustain_cym,
                    "sustainHi": sustain_hi,
                    "centroid": centroid_cym,
                    "hiRatio": e_hi / (e_cym + 1e-10),
                }
            )

        cym_p90 = float(np.percentile(cym_energies, 90)) if cym_energies else 1.0
        cym_max = float(max(cym_energies)) if cym_energies else 1.0

        last_crash_t = -10.0
        for feat in high_features:
            t_sec = feat["timeSec"]
            rel_rms = feat["cymRms"] / (cym_max + 1e-9)
            sustain_cym = feat["sustainCym"]
            sustain_hi = feat["sustainHi"]
            centroid = feat["centroid"]
            hi_ratio = feat["hiRatio"]

            if (
                sustain_cym >= 0.28
                and rel_rms >= 0.72
                and hi_ratio < 0.88
                and (t_sec - last_crash_t) >= 0.30
            ):
                piece = "crash_1"
                last_crash_t = t_sec
            elif sustain_cym >= 0.22 and 3200.0 <= centroid <= 7400.0 and hi_ratio < 0.55:
                piece = "ride"
            elif sustain_hi >= 0.20:
                piece = "hihat_open"
            else:
                piece = "hihat_closed"

            vel = float(np.clip(0.30 + 0.68 * (feat["cymRms"] / (cym_p90 + 1e-9)), 0.25, 1.0))
            hits_raw.append({"timeSec": t_sec, "piece": piece, "velocity": vel})

        hits_raw.sort(key=lambda h: (h["timeSec"], h["piece"]))
        return hits_raw

    # ------------------------------------------------------------------
    # Step 4: 16th-Note Musical Grid Quantization & Section Energy
    # ------------------------------------------------------------------
    @staticmethod
    def _time_to_global_beat(
        time_sec: float,
        bpm: float,
        start_offset_sec: float,
        warp_markers: list[dict[str, Any]],
        beats_per_measure: int,
    ) -> float:
        """Exact inverse of `globalBeatToTimeSec` in `packages/shared/src/timing.ts`."""
        beats_per_sec = max(20.0, bpm) / 60.0
        anchors: list[tuple[float, float]] = [(0.0, start_offset_sec)]
        for wm in warp_markers:
            gb = (wm["measure"] - 1) * beats_per_measure + (wm["beat"] - 1)
            ts = float(wm["audioTimeSec"])
            if gb <= 0.0001:
                anchors[0] = (0.0, ts)
            elif gb > anchors[-1][0] + 0.0001 and ts > anchors[-1][1] + 0.0001:
                anchors.append((float(gb), ts))

        if time_sec <= anchors[0][1]:
            return anchors[0][0] + (time_sec - anchors[0][1]) * beats_per_sec

        for i in range(len(anchors) - 1):
            gb_a, t_a = anchors[i]
            gb_b, t_b = anchors[i + 1]
            if t_a <= time_sec <= t_b:
                frac = (time_sec - t_a) / max(1e-4, t_b - t_a)
                return gb_a + frac * (gb_b - gb_a)

        gb_last, t_last = anchors[-1]
        return gb_last + (time_sec - t_last) * beats_per_sec

    @staticmethod
    def _global_beat_to_time(
        global_beat: float,
        bpm: float,
        start_offset_sec: float,
        warp_markers: list[dict[str, Any]],
        beats_per_measure: int,
    ) -> float:
        sec_per_beat = 60.0 / max(20.0, bpm)
        anchors: list[tuple[float, float]] = [(0.0, start_offset_sec)]
        for wm in warp_markers:
            gb = (wm["measure"] - 1) * beats_per_measure + (wm["beat"] - 1)
            ts = float(wm["audioTimeSec"])
            if gb <= 0.0001:
                anchors[0] = (0.0, ts)
            elif gb > anchors[-1][0] + 0.0001 and ts > anchors[-1][1] + 0.0001:
                anchors.append((float(gb), ts))

        if global_beat <= anchors[0][0]:
            return anchors[0][1] + (global_beat - anchors[0][0]) * sec_per_beat

        for i in range(len(anchors) - 1):
            gb_a, t_a = anchors[i]
            gb_b, t_b = anchors[i + 1]
            if gb_a <= global_beat <= gb_b:
                frac = (global_beat - gb_a) / max(1e-4, gb_b - gb_a)
                return t_a + frac * (t_b - t_a)

        gb_last, t_last = anchors[-1]
        return t_last + (global_beat - gb_last) * sec_per_beat

    def _quantize_hits(
        self,
        *,
        raw_hits: list[dict[str, Any]],
        bpm: float,
        start_offset_sec: float,
        warp_markers: list[dict[str, Any]],
        beats_per_measure: int,
    ) -> list[dict[str, Any]]:
        # Deduplicate onto 16th-note grid (0.25 beat step)
        grid_map: dict[tuple[int, float, str], dict[str, Any]] = {}

        for rh in raw_hits:
            gb = self._time_to_global_beat(
                rh["timeSec"], bpm, start_offset_sec, warp_markers, beats_per_measure
            )
            q_gb = round(gb * 4.0) / 4.0
            if q_gb < 0.0:
                q_gb = 0.0

            measure = int(math.floor(q_gb / beats_per_measure)) + 1
            beat_in_measure = round((q_gb - (measure - 1) * beats_per_measure) + 1.0, 2)
            # Guard floating-point edge where beat rounds to 5.0
            if beat_in_measure >= beats_per_measure + 1.0 - 1e-6:
                measure += 1
                beat_in_measure = 1.0

            key = (measure, beat_in_measure, rh["piece"])
            existing = grid_map.get(key)
            if existing is None or rh["velocity"] > existing["velocity"]:
                grid_map[key] = {
                    "measure": measure,
                    "beat": beat_in_measure,
                    "piece": rh["piece"],
                    "velocity": round(float(rh["velocity"]), 3),
                    "_qgb": q_gb,
                }

        ordered = sorted(grid_map.values(), key=lambda x: (x["_qgb"], x["piece"]))

        # Compute articulation & durationBeats cleanly
        final_hits: list[dict[str, Any]] = []
        for idx, item in enumerate(ordered, start=1):
            piece = item["piece"]
            vel = item["velocity"]

            if piece == "hihat_open":
                articulation = "open"
            elif piece == "hihat_closed":
                articulation = "closed"
            elif vel >= 0.88:
                articulation = "accent"
            elif vel <= 0.38:
                articulation = "ghost"
            else:
                articulation = "normal"

            # Infer sensible note duration (0.25 / 0.5 / 1.0)
            next_gap = 0.5
            for nxt in ordered[idx:]:
                if nxt["_qgb"] > item["_qgb"] + 1e-6:
                    next_gap = nxt["_qgb"] - item["_qgb"]
                    break
            if next_gap <= 0.30:
                dur = 0.25
            elif next_gap <= 0.75:
                dur = 0.5
            else:
                dur = 1.0

            final_hits.append(
                {
                    "id": f"adt-{idx}",
                    "measure": int(item["measure"]),
                    "beat": float(item["beat"]),
                    "piece": piece,
                    "velocity": float(vel),
                    "articulation": articulation,
                    "durationBeats": float(dur),
                }
            )

        return final_hits

    def _estimate_sections(
        self,
        *,
        y: np.ndarray,
        sr: int,
        bpm: float,
        start_offset_sec: float,
        warp_markers: list[dict[str, Any]],
        total_measures: int,
        beats_per_measure: int,
    ) -> list[dict[str, Any]]:
        # Measure-level RMS energy
        measure_rms: list[float] = []
        n_samples = len(y)
        for m in range(1, total_measures + 1):
            t0 = self._global_beat_to_time(
                (m - 1) * beats_per_measure, bpm, start_offset_sec, warp_markers, beats_per_measure
            )
            t1 = self._global_beat_to_time(
                m * beats_per_measure, bpm, start_offset_sec, warp_markers, beats_per_measure
            )
            s0 = max(0, min(n_samples, int(round(t0 * sr))))
            s1 = max(s0 + 1, min(n_samples, int(round(t1 * sr))))
            seg = y[s0:s1]
            rms = float(np.sqrt(np.mean(seg * seg))) if len(seg) > 0 else 0.0
            measure_rms.append(rms)

        arr = np.asarray(measure_rms, dtype=np.float64)
        p95 = float(np.percentile(arr, 95)) if len(arr) > 0 else 1.0
        norm_energy = np.clip(arr / (p95 + 1e-8), 0.25, 1.0)

        # Short clip (<= 6 measures): concise 1-2 sections
        if total_measures <= 6:
            avg_e = float(np.mean(norm_energy))
            return [
                {
                    "id": "sec-1",
                    "label": "主歌 GROOVE" if avg_e < 0.85 else "副歌 CHORUS",
                    "startMeasure": 1,
                    "endMeasure": int(total_measures),
                    "energy": round(float(np.clip(avg_e, 0.45, 1.0)), 2),
                    "moodTag": "groove" if avg_e < 0.85 else "explosive_chorus",
                }
            ]

        # Group into musical 4- or 8-measure phrases and merge adjacent similar levels
        phrase_len = 4 if total_measures <= 24 else 8
        raw_blocks: list[dict[str, Any]] = []
        for start_m in range(1, total_measures + 1, phrase_len):
            end_m = min(total_measures, start_m + phrase_len - 1)
            blk_e = float(np.mean(norm_energy[start_m - 1 : end_m]))
            if start_m == 1:
                tier = "intro"
            elif end_m == total_measures and blk_e < 0.62:
                tier = "outro"
            elif blk_e >= 0.84:
                tier = "chorus"
            else:
                tier = "verse"

            if raw_blocks and raw_blocks[-1]["tier"] == tier and tier != "intro":
                raw_blocks[-1]["endMeasure"] = end_m
                raw_blocks[-1]["energies"].append(blk_e)
            else:
                raw_blocks.append(
                    {
                        "tier": tier,
                        "startMeasure": start_m,
                        "endMeasure": end_m,
                        "energies": [blk_e],
                    }
                )

        sections: list[dict[str, Any]] = []
        verse_num = 0
        chorus_num = 0
        for idx, blk in enumerate(raw_blocks, start=1):
            tier = blk["tier"]
            avg_e = float(np.mean(blk["energies"]))
            if tier == "intro":
                label = "前奏 INTRO"
                mood = "calm_build"
            elif tier == "chorus":
                chorus_num += 1
                label = "副歌 CHORUS" if chorus_num == 1 else f"副歌 CHORUS {chorus_num}"
                mood = "explosive_chorus"
                avg_e = max(avg_e, 0.90)
            elif tier == "outro":
                label = "尾奏 OUTRO"
                mood = "outro"
            else:
                verse_num += 1
                label = f"主歌 A{verse_num}"
                mood = "groove"

            sections.append(
                {
                    "id": f"sec-{idx}",
                    "label": label,
                    "startMeasure": int(blk["startMeasure"]),
                    "endMeasure": int(blk["endMeasure"]),
                    "energy": round(float(np.clip(avg_e, 0.35, 1.0)), 2),
                    "moodTag": mood,
                }
            )

        return sections
