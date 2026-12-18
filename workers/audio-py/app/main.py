"""FastAPI server for KODO Studio Local Python Audio-to-Drum & Sheet Preprocessor Worker.

Runs on `127.0.0.1:3081` by default:
- `GET /health`
- `POST /transcribe` (multipart audio upload OR JSON `{ audioPath, title, artist, animeOrGame, mode }`)
- `POST /preprocess-sheet` (multipart PDF/PNG upload OR JSON `{ filePath, outputDir, dpi }`)
"""

from __future__ import annotations

import base64
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Any

from starlette.applications import Starlette
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

from app import __version__
from app.runtime import get_health_payload
from app.sheet_preprocessor import preprocess_drum_sheet
from app.transcriber import ExternalAPITranscriber, LocalDemucsADTTranscriber


def _create_app() -> Any:
    """Create FastAPI app, falling back cleanly to Starlette if system FastAPI/Starlette versions conflict."""
    try:
        from fastapi import FastAPI

        application: Any = FastAPI(
            title="KODO Studio Audio & Sheet Worker",
            version=__version__,
            description="Local RTX 5080 CUDA Python Audio-to-Drum Transcriber & PDF/PNG Drum Sheet Preprocessor",
        )
        application.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
        return application
    except Exception:
        application = Starlette()
        application.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
        return application


app = _create_app()


def _parse_bool(value: Any, default: bool) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    s = str(value).strip().lower()
    if s in {"1", "true", "yes", "on"}:
        return True
    if s in {"0", "false", "no", "off"}:
        return False
    return default


def _save_upload_to_temp(upload: UploadFile, prefix: str) -> tuple[Path, tempfile.TemporaryDirectory[str]]:
    tmp_dir = tempfile.TemporaryDirectory(prefix=prefix)
    orig_name = Path(upload.filename or "upload.bin").name
    safe_name = orig_name or f"file_{uuid.uuid4().hex[:8]}.bin"
    dest = Path(tmp_dir.name) / safe_name
    with dest.open("wb") as out_fh:
        shutil.copyfileobj(upload.file, out_fh)
    return dest, tmp_dir


async def health(request: Request) -> JSONResponse:
    return JSONResponse(get_health_payload())


async def transcribe_audio(request: Request) -> JSONResponse:
    content_type = (request.headers.get("content-type") or "").lower()
    tmp_ctx: tempfile.TemporaryDirectory[str] | None = None

    try:
        if "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
            form = await request.form()
            upload = form.get("file") or form.get("audio")
            audio_path_str = str(form.get("audioPath") or form.get("audio_path") or "").strip()

            if isinstance(upload, UploadFile):
                audio_path, tmp_ctx = _save_upload_to_temp(upload, prefix="kodo_audio_upload_")
            elif audio_path_str:
                audio_path = Path(audio_path_str)
            else:
                raise HTTPException(
                    status_code=400,
                    detail="Provide either multipart `file` upload or `audioPath`.",
                )

            title = str(form.get("title") or "").strip() or audio_path.stem
            artist = str(form.get("artist") or "Unknown Artist").strip()
            anime_or_game = str(form.get("animeOrGame") or form.get("anime_or_game") or "").strip()
            mode = str(form.get("mode") or "local_demucs_adt").strip()
            use_demucs = _parse_bool(form.get("useDemucs"), default=True)
            api_key = str(form.get("apiKey") or form.get("externalAudioApiKey") or "").strip()
            provider = str(form.get("provider") or "klangio").strip()
            base_url = str(form.get("baseUrl") or "").strip() or None
        else:
            try:
                body = await request.json()
            except Exception as exc:
                raise HTTPException(status_code=400, detail=f"Invalid JSON payload: {exc}") from exc

            if not isinstance(body, dict):
                raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

            audio_path_str = str(body.get("audioPath") or body.get("audio_path") or "").strip()
            if not audio_path_str:
                raise HTTPException(status_code=400, detail="Missing required field `audioPath`.")
            audio_path = Path(audio_path_str)
            title = str(body.get("title") or "").strip() or audio_path.stem
            artist = str(body.get("artist") or "Unknown Artist").strip()
            anime_or_game = str(body.get("animeOrGame") or body.get("anime_or_game") or "").strip()
            mode = str(body.get("mode") or "local_demucs_adt").strip()
            use_demucs = _parse_bool(body.get("useDemucs"), default=True)
            api_key = str(body.get("apiKey") or body.get("externalAudioApiKey") or "").strip()
            provider = str(body.get("provider") or "klangio").strip()
            base_url = str(body.get("baseUrl") or "").strip() or None

        if not audio_path.exists():
            raise HTTPException(status_code=404, detail=f"Audio file not found: {audio_path}")

        if mode == "external_api":
            transcriber = ExternalAPITranscriber(
                provider=provider,
                api_key=api_key,
                base_url=base_url,
            )
            result = transcriber.transcribe_with_diagnostics(
                audio_path,
                title=title,
                anime_or_game=anime_or_game,
                artist=artist,
            )
        else:
            transcriber = LocalDemucsADTTranscriber(use_demucs=use_demucs)
            result = transcriber.transcribe_with_diagnostics(
                audio_path,
                title=title,
                anime_or_game=anime_or_game,
                artist=artist,
            )

        return JSONResponse(result.to_api_dict())

    except HTTPException:
        raise
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}") from exc
    finally:
        if tmp_ctx is not None:
            tmp_ctx.cleanup()


async def preprocess_sheet_endpoint(request: Request) -> JSONResponse:
    content_type = (request.headers.get("content-type") or "").lower()
    tmp_ctx: tempfile.TemporaryDirectory[str] | None = None

    try:
        if "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
            form = await request.form()
            upload = form.get("file") or form.get("sheet")
            file_path_str = str(form.get("filePath") or form.get("file_path") or "").strip()

            if isinstance(upload, UploadFile):
                sheet_path, tmp_ctx = _save_upload_to_temp(upload, prefix="kodo_sheet_upload_")
            elif file_path_str:
                sheet_path = Path(file_path_str)
            else:
                raise HTTPException(
                    status_code=400,
                    detail="Provide either multipart `file` upload or `filePath`.",
                )

            output_dir = str(form.get("outputDir") or form.get("output_dir") or "").strip() or None
            dpi = int(form.get("dpi") or 260)
            include_b64 = _parse_bool(form.get("includeBase64"), default=False)
        else:
            try:
                body = await request.json()
            except Exception as exc:
                raise HTTPException(status_code=400, detail=f"Invalid JSON payload: {exc}") from exc

            if not isinstance(body, dict):
                raise HTTPException(status_code=400, detail="Request body must be a JSON object.")

            file_path_str = str(body.get("filePath") or body.get("file_path") or "").strip()
            if not file_path_str:
                raise HTTPException(status_code=400, detail="Missing required field `filePath`.")
            sheet_path = Path(file_path_str)
            output_dir = str(body.get("outputDir") or body.get("output_dir") or "").strip() or None
            dpi = int(body.get("dpi") or 260)
            include_b64 = _parse_bool(body.get("includeBase64"), default=False)

        if not sheet_path.exists():
            raise HTTPException(status_code=404, detail=f"Sheet file not found: {sheet_path}")

        result = preprocess_drum_sheet(
            sheet_path,
            output_dir=output_dir,
            dpi=dpi,
        )

        if include_b64:
            for page in result["pages"]:
                p = Path(page["cleanImagePath"])
                if p.exists():
                    page["imageBase64"] = base64.b64encode(p.read_bytes()).decode("ascii")
            for sl in result["systemSlices"]:
                p = Path(sl["imagePath"])
                if p.exists():
                    sl["imageBase64"] = base64.b64encode(p.read_bytes()).decode("ascii")

        return JSONResponse(result)

    except HTTPException:
        raise
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Sheet preprocessing failed: {exc}") from exc
    finally:
        if tmp_ctx is not None:
            tmp_ctx.cleanup()


def _register_routes(application: Any) -> None:
    if hasattr(application, "add_api_route"):
        application.add_api_route("/health", health, methods=["GET"])
        application.add_api_route("/transcribe", transcribe_audio, methods=["POST"])
        application.add_api_route("/preprocess-sheet", preprocess_sheet_endpoint, methods=["POST"])
    else:
        application.routes.extend(
            [
                Route("/health", health, methods=["GET"]),
                Route("/transcribe", transcribe_audio, methods=["POST"]),
                Route("/preprocess-sheet", preprocess_sheet_endpoint, methods=["POST"]),
            ]
        )


_register_routes(app)
