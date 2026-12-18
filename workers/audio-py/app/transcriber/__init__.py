"""Pluggable drum transcription engines."""

from .base import (
    MIDI_TO_DRUM_PIECE,
    VALID_ARTICULATIONS,
    VALID_DRUM_PIECES,
    VALID_MOOD_TAGS,
    DrumTranscriber,
    TranscriptionResult,
    validate_drum_score,
)
from .external_adapter import ExternalAPITranscriber
from .local_demucs_adt import LocalDemucsADTTranscriber

__all__ = [
    "DrumTranscriber",
    "TranscriptionResult",
    "LocalDemucsADTTranscriber",
    "ExternalAPITranscriber",
    "MIDI_TO_DRUM_PIECE",
    "VALID_DRUM_PIECES",
    "VALID_ARTICULATIONS",
    "VALID_MOOD_TAGS",
    "validate_drum_score",
]
