"""Commercial external drum transcription API adapter (Klangio / Moises).

Provides a clean pluggable `DrumTranscriber` implementation ready for commercial
drum-transcription APIs once the user supplies an API key in AI Settings.
"""

from __future__ import annotations

import math
import time
from pathlib import Path
from typing import Any

from app.transcriber.base import (
    MIDI_TO_DRUM_PIECE,
    VALID_DRUM_PIECES,
    DrumTranscriber,
    TranscriptionResult,
    validate_drum_score,
)


PROVIDER_ENDPOINTS: dict[str, str] = {
    "klangio": "https://api.klang.io/transcription?model=drums",
    "moises": "https://developer-api.moises.ai/api/job",
}


class ExternalAPITranscriber(DrumTranscriber):
    """Adapter for Klangio / Moises / custom HTTP drum transcription APIs."""

    engine_name = "external_api"

    def __init__(
        self,
        *,
        provider: str = "klangio",
        api_key: str = "",
        base_url: str | None = None,
        timeout_sec: float = 120.0,
    ) -> None:
        self.provider = provider.lower().strip() or "klangio"
        self.api_key = api_key.strip()
        self.base_url = (base_url or PROVIDER_ENDPOINTS.get(self.provider, "")).strip()
        self.timeout_sec = timeout_sec

    def transcribe_with_diagnostics(
        self,
        audio_path: str | Path,
        title: str = "Untitled",
        anime_or_game: str = "",
        *,
        artist: str = "Unknown Artist",
        **kwargs: Any,
    ) -> TranscriptionResult:
        path = Path(audio_path)
        if not path.exists():
            raise FileNotFoundError(f"Audio file not found: {path}")

        api_key = str(kwargs.get("api_key") or self.api_key).strip()
        provider = str(kwargs.get("provider") or self.provider).lower().strip()
        endpoint = str(kwargs.get("base_url") or self.base_url or PROVIDER_ENDPOINTS.get(provider, "")).strip()

        if not api_key:
            raise ValueError(
                f"External drum transcription provider '{provider}' requires an API key. "
                "Configure `externalAudioApiKey` in KODO Studio AI Settings or use `local_demucs_adt`."
            )
        if not endpoint:
            raise ValueError(f"No endpoint URL configured for external provider '{provider}'.")

        try:
            import httpx
        except ImportError as exc:
            raise RuntimeError("`httpx` is required for ExternalAPITranscriber.") from exc

        t0 = time.perf_counter()
        headers = self._build_headers(provider, api_key)

        with path.open("rb") as fh:
            files = {"file": (path.name, fh, "application/octet-stream")}
            data = {"outputs": "json,midi", "model": "drums"}
            resp = httpx.post(
                endpoint,
                headers=headers,
                files=files,
                data=data,
                timeout=self.timeout_sec,
            )

        if resp.status_code >= 400:
            raise RuntimeError(
                f"External API ({provider}) returned HTTP {resp.status_code}: {resp.text[:300]}"
            )

        payload = resp.json()
        score = self.map_external_payload_to_score(
            payload,
            audio_path=path,
            title=title,
            artist=artist,
            anime_or_game=anime_or_game,
        )

        errors = validate_drum_score(score)
        if errors:
            raise RuntimeError(f"External API response mapped to invalid DrumScoreJSON: {errors}")

        return TranscriptionResult(
            score=score,
            engine_used=f"external_api:{provider}",
            device="cloud",
            diagnostics={
                "provider": provider,
                "endpoint": endpoint,
                "elapsedSec": round(time.perf_counter() - t0, 3),
                "hitCount": len(score["hits"]),
            },
        )

    @staticmethod
    def _build_headers(provider: str, api_key: str) -> dict[str, str]:
        if provider == "klangio":
            return {"kl-api-key": api_key}
        if provider == "moises":
            return {"Authorization": api_key}
        return {"Authorization": f"Bearer {api_key}"}

    @staticmethod
    def map_external_payload_to_score(
        payload: dict[str, Any],
        *,
        audio_path: Path,
        title: str,
        artist: str,
        anime_or_game: str,
    ) -> dict[str, Any]:
        """Map a Klangio/Moises-style note/event JSON payload to canonical DrumScoreJSON."""
        # If the upstream API already returns canonical DrumScoreJSON, pass through cleanly
        if payload.get("version") == "1.0" and isinstance(payload.get("hits"), list) and "meta" in payload:
            return payload

        bpm = float(payload.get("bpm") or payload.get("tempo") or 120.0)
        ts_raw = payload.get("timeSignature") or payload.get("time_signature") or [4, 4]
        ts = [int(ts_raw[0]), int(ts_raw[1])] if isinstance(ts_raw, list) and len(ts_raw) == 2 else [4, 4]
        beats_per_measure = int(ts[0] * (4 / ts[1]))
        start_offset = float(payload.get("startOffsetSec") or payload.get("start_offset_sec") or 0.0)
        sec_per_beat = 60.0 / max(20.0, bpm)

        raw_events = payload.get("notes") or payload.get("events") or payload.get("hits") or []
        hits: list[dict[str, Any]] = []
        max_measure = 1

        for idx, ev in enumerate(raw_events, start=1):
            piece = ev.get("piece")
            if piece not in VALID_DRUM_PIECES:
                midi_note = int(ev.get("midi") or ev.get("pitch") or 36)
                piece = MIDI_TO_DRUM_PIECE.get(midi_note, "snare")

            if "measure" in ev and "beat" in ev:
                measure = max(1, int(ev["measure"]))
                beat = float(ev["beat"])
            else:
                t_sec = float(ev.get("time") or ev.get("onset") or ev.get("start") or 0.0)
                gb = max(0.0, (t_sec - start_offset) / sec_per_beat)
                q_gb = round(gb * 4.0) / 4.0
                measure = int(math.floor(q_gb / beats_per_measure)) + 1
                beat = round((q_gb - (measure - 1) * beats_per_measure) + 1.0, 2)

            vel_raw = float(ev.get("velocity", 0.85))
            vel = vel_raw / 127.0 if vel_raw > 1.0 else vel_raw
            vel = round(max(0.0, min(1.0, vel)), 3)

            max_measure = max(max_measure, measure)
            hits.append(
                {
                    "id": f"ext-{idx}",
                    "measure": measure,
                    "beat": beat,
                    "piece": piece,
                    "velocity": vel,
                    "articulation": "accent" if vel >= 0.88 else "normal",
                    "durationBeats": float(ev.get("durationBeats") or 0.5),
                }
            )

        total_measures = max(int(payload.get("totalMeasures") or 1), max_measure)
        return {
            "version": "1.0",
            "meta": {
                "title": title or audio_path.stem,
                "artist": artist or "Unknown Artist",
                "animeOrGame": anime_or_game or "",
                "bpm": round(bpm, 2),
                "timeSignature": ts,
                "totalMeasures": total_measures,
            },
            "audio": {
                "originalAudioPath": str(audio_path),
                "startOffsetSec": round(start_offset, 4),
                "warpMarkers": [
                    {
                        "id": "wm-1",
                        "measure": 1,
                        "beat": 1,
                        "audioTimeSec": round(start_offset, 4),
                    }
                ],
                "mix": {
                    "originalGain": 0.9,
                    "synthDrumGain": 0.85,
                    "clickGain": 0.0,
                },
            },
            "sections": [
                {
                    "id": "sec-1",
                    "label": "主歌 A1",
                    "startMeasure": 1,
                    "endMeasure": total_measures,
                    "energy": 0.8,
                    "moodTag": "groove",
                }
            ],
            "hits": hits,
        }
