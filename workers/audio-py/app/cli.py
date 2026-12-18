"""CLI entry point for KODO Studio Python Audio-to-Drum & Sheet Preprocessor Worker."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from app.runtime import get_health_payload
from app.sheet_preprocessor import preprocess_drum_sheet
from app.transcriber import ExternalAPITranscriber, LocalDemucsADTTranscriber


def _cmd_health(_args: argparse.Namespace) -> int:
    print(json.dumps(get_health_payload(), indent=2, ensure_ascii=False))
    return 0


def _cmd_serve(args: argparse.Namespace) -> int:
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
        log_level="info",
    )
    return 0


def _cmd_transcribe(args: argparse.Namespace) -> int:
    audio_path = Path(args.audio)
    if args.mode == "external_api":
        transcriber = ExternalAPITranscriber(
            provider=args.provider,
            api_key=args.api_key or "",
        )
    else:
        transcriber = LocalDemucsADTTranscriber(use_demucs=not args.no_demucs)

    result = transcriber.transcribe_with_diagnostics(
        audio_path,
        title=args.title or audio_path.stem,
        anime_or_game=args.anime or "",
        artist=args.artist or "Unknown Artist",
    )
    payload = result.to_api_dict()
    output_json = json.dumps(payload["score"] if args.score_only else payload, indent=2, ensure_ascii=False)

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(output_json, encoding="utf-8")
        print(f"Wrote DrumScoreJSON to {out_path} ({len(payload['score']['hits'])} hits)")
    else:
        print(output_json)
    return 0


def _cmd_preprocess(args: argparse.Namespace) -> int:
    result = preprocess_drum_sheet(
        Path(args.file),
        output_dir=Path(args.out_dir) if args.out_dir else None,
        dpi=args.dpi,
    )
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="kodo-audio",
        description="KODO Studio Local Python Audio-to-Drum & Sheet Preprocessor Worker CLI",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_health = sub.add_parser("health", help="Print worker capability and CUDA probe JSON")
    p_health.set_defaults(func=_cmd_health)

    p_serve = sub.add_parser("serve", help="Run the FastAPI HTTP server")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=3081)
    p_serve.add_argument("--reload", action="store_true")
    p_serve.set_defaults(func=_cmd_serve)

    p_tx = sub.add_parser("transcribe", help="Transcribe an audio file into DrumScoreJSON")
    p_tx.add_argument("audio", help="Path to audio file (WAV/MP3/FLAC/M4A)")
    p_tx.add_argument("--title", default="", help="Song title")
    p_tx.add_argument("--artist", default="Unknown Artist", help="Artist name")
    p_tx.add_argument("--anime", default="", help="Anime or game IP name")
    p_tx.add_argument("--mode", choices=["local_demucs_adt", "external_api"], default="local_demucs_adt")
    p_tx.add_argument("--no-demucs", action="store_true", help="Skip Demucs stem separation")
    p_tx.add_argument("--provider", default="klangio", help="External API provider")
    p_tx.add_argument("--api-key", default="", help="External API key")
    p_tx.add_argument("--score-only", action="store_true", help="Output only DrumScoreJSON")
    p_tx.add_argument("--out", default="", help="Optional output JSON file path")
    p_tx.set_defaults(func=_cmd_transcribe)

    p_pre = sub.add_parser("preprocess", help="Clean watermarks/sidebars and slice staff rows from PDF/PNG")
    p_pre.add_argument("file", help="Path to PDF or PNG/JPG drum sheet")
    p_pre.add_argument("--out-dir", default="", help="Output directory for cleaned PNGs and slices")
    p_pre.add_argument("--dpi", type=int, default=260, help="PDF rasterization DPI (150-350)")
    p_pre.set_defaults(func=_cmd_preprocess)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
