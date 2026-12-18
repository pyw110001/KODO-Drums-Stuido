"""Abstract base class & canonical DrumScoreJSON contract helpers.

Matches `packages/shared/src/types.ts` 100% identically (camelCase keys).
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

VALID_DRUM_PIECES: frozenset[str] = frozenset(
    {
        "kick",
        "snare",
        "hihat_closed",
        "hihat_open",
        "hihat_pedal",
        "tom_high",
        "tom_mid",
        "tom_floor",
        "crash_1",
        "crash_2",
        "ride",
        "ride_bell",
    }
)

VALID_ARTICULATIONS: frozenset[str] = frozenset(
    {"normal", "accent", "ghost", "flam", "choke", "open", "closed"}
)

VALID_MOOD_TAGS: frozenset[str] = frozenset(
    {"calm_build", "groove", "explosive_chorus", "drum_solo", "outro"}
)

MIDI_TO_DRUM_PIECE: dict[int, str] = {
    35: "kick",
    36: "kick",
    37: "snare",
    38: "snare",
    39: "snare",
    40: "snare",
    41: "tom_floor",
    42: "hihat_closed",
    43: "tom_floor",
    44: "hihat_pedal",
    45: "tom_mid",
    46: "hihat_open",
    47: "tom_mid",
    48: "tom_high",
    49: "crash_1",
    50: "tom_high",
    51: "ride",
    52: "crash_2",
    53: "ride_bell",
    55: "crash_1",
    57: "crash_2",
    59: "ride",
}


@dataclass
class TranscriptionResult:
    score: dict[str, Any]
    engine_used: str
    device: str
    diagnostics: dict[str, Any] = field(default_factory=dict)

    def to_api_dict(self) -> dict[str, Any]:
        return {
            "score": self.score,
            "engineUsed": self.engine_used,
            "device": self.device,
            "diagnostics": self.diagnostics,
        }


class DrumTranscriber(ABC):
    """Abstract interface for local or remote audio-to-drum transcribers."""

    engine_name: str = "base"

    @abstractmethod
    def transcribe_with_diagnostics(
        self,
        audio_path: str | Path,
        title: str = "Untitled",
        anime_or_game: str = "",
        *,
        artist: str = "Unknown Artist",
        **kwargs: Any,
    ) -> TranscriptionResult:
        """Transcribe an audio file and return score + engine diagnostics."""

    def transcribe(
        self,
        audio_path: str | Path,
        title: str = "Untitled",
        anime_or_game: str = "",
        *,
        artist: str = "Unknown Artist",
        **kwargs: Any,
    ) -> dict[str, Any]:
        """Transcribe an audio file and return a canonical DrumScoreJSON dict."""
        result = self.transcribe_with_diagnostics(
            audio_path,
            title=title,
            anime_or_game=anime_or_game,
            artist=artist,
            **kwargs,
        )
        return result.score


def validate_drum_score(score: dict[str, Any]) -> list[str]:
    """Validate a dict against the canonical DrumScoreJSON TypeScript contract.

    Returns a list of error strings (empty list means valid).
    """
    errors: list[str] = []
    if score.get("version") != "1.0":
        errors.append(f"version must be '1.0', got {score.get('version')!r}")

    meta = score.get("meta")
    if not isinstance(meta, dict):
        errors.append("meta must be an object")
    else:
        for key in ("title", "artist", "animeOrGame"):
            if not isinstance(meta.get(key), str):
                errors.append(f"meta.{key} must be a string")
        bpm = meta.get("bpm")
        if not isinstance(bpm, (int, float)) or bpm <= 0:
            errors.append(f"meta.bpm must be positive number, got {bpm!r}")
        ts = meta.get("timeSignature")
        if not (isinstance(ts, list) and len(ts) == 2 and all(isinstance(v, int) and v > 0 for v in ts)):
            errors.append(f"meta.timeSignature must be [int, int], got {ts!r}")
        total_m = meta.get("totalMeasures")
        if not isinstance(total_m, int) or total_m < 1:
            errors.append(f"meta.totalMeasures must be int >= 1, got {total_m!r}")

    audio = score.get("audio")
    if not isinstance(audio, dict):
        errors.append("audio must be an object")
    else:
        if not isinstance(audio.get("startOffsetSec"), (int, float)):
            errors.append("audio.startOffsetSec must be numeric")
        markers = audio.get("warpMarkers")
        if not isinstance(markers, list):
            errors.append("audio.warpMarkers must be a list")
        else:
            for idx, m in enumerate(markers):
                if not isinstance(m, dict):
                    errors.append(f"audio.warpMarkers[{idx}] must be an object")
                    continue
                for k in ("id", "measure", "beat", "audioTimeSec"):
                    if k not in m:
                        errors.append(f"audio.warpMarkers[{idx}] missing {k}")
        mix = audio.get("mix")
        if not isinstance(mix, dict):
            errors.append("audio.mix must be an object")
        else:
            for k in ("originalGain", "synthDrumGain", "clickGain"):
                if not isinstance(mix.get(k), (int, float)):
                    errors.append(f"audio.mix.{k} must be numeric")

    sections = score.get("sections")
    if not isinstance(sections, list):
        errors.append("sections must be a list")
    else:
        for idx, s in enumerate(sections):
            if not isinstance(s, dict):
                errors.append(f"sections[{idx}] must be an object")
                continue
            for k in ("id", "label", "startMeasure", "endMeasure", "energy"):
                if k not in s:
                    errors.append(f"sections[{idx}] missing {k}")
            mood = s.get("moodTag")
            if mood is not None and mood not in VALID_MOOD_TAGS:
                errors.append(f"sections[{idx}].moodTag invalid: {mood!r}")

    hits = score.get("hits")
    if not isinstance(hits, list):
        errors.append("hits must be a list")
    else:
        for idx, h in enumerate(hits):
            if not isinstance(h, dict):
                errors.append(f"hits[{idx}] must be an object")
                continue
            for k in ("id", "measure", "beat", "piece", "velocity"):
                if k not in h:
                    errors.append(f"hits[{idx}] missing {k}")
            if h.get("piece") not in VALID_DRUM_PIECES:
                errors.append(f"hits[{idx}].piece invalid: {h.get('piece')!r}")
            vel = h.get("velocity")
            if not isinstance(vel, (int, float)) or not (0.0 <= float(vel) <= 1.0):
                errors.append(f"hits[{idx}].velocity out of [0,1]: {vel!r}")
            art = h.get("articulation")
            if art is not None and art not in VALID_ARTICULATIONS:
                errors.append(f"hits[{idx}].articulation invalid: {art!r}")

    return errors
