"""Runtime capability probing (CUDA / Demucs / Librosa / PyMuPDF / FFmpeg)."""

from __future__ import annotations

import importlib.util
import shutil
import warnings
from dataclasses import dataclass
from functools import lru_cache
from typing import Any


@dataclass(frozen=True)
class WorkerCapabilities:
    cuda: bool
    device: str
    gpu_name: str | None
    cuda_note: str | None
    torch_available: bool
    demucs_available: bool
    librosa_available: bool
    pymupdf_available: bool
    ffmpeg_available: bool
    ffmpeg_path: str | None


def _has_module(name: str) -> bool:
    try:
        return importlib.util.find_spec(name) is not None
    except Exception:
        return False


def _probe_cuda() -> tuple[bool, str, str | None, str | None, bool]:
    if not _has_module("torch"):
        return False, "cpu", None, "PyTorch is not installed; using NumPy/SciPy CPU DSP.", False

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            import torch

        if not torch.cuda.is_available():
            return False, "cpu", None, "CUDA not available in current PyTorch build.", True

        gpu_name = torch.cuda.get_device_name(0)
        major, minor = torch.cuda.get_device_capability(0)
        # Verify an actual CUDA kernel executes (guards RTX 5080 sm_120 on older cu126 builds)
        try:
            probe = torch.zeros((2, 2), device="cuda", dtype=torch.float32)
            _ = float((probe + 1.0).sum().item())
            return True, "cuda", gpu_name, None, True
        except Exception as exc:
            note = (
                f"{gpu_name} (sm_{major}{minor}) detected, but installed PyTorch "
                f"({getattr(torch, '__version__', 'unknown')}) cannot execute kernels on it "
                f"({type(exc).__name__}). Falling back to CPU; run setup_venv.ps1 for CUDA 12.8."
            )
            return False, "cpu", gpu_name, note, True
    except Exception as exc:
        return False, "cpu", None, f"PyTorch probe error: {exc}", False


@lru_cache(maxsize=1)
def get_capabilities() -> WorkerCapabilities:
    cuda, device, gpu_name, cuda_note, torch_ok = _probe_cuda()
    demucs_ok = torch_ok and _has_module("demucs")
    librosa_ok = _has_module("librosa")
    pymupdf_ok = _has_module("fitz")
    ffmpeg_path = shutil.which("ffmpeg")
    return WorkerCapabilities(
        cuda=cuda,
        device=device,
        gpu_name=gpu_name,
        cuda_note=cuda_note,
        torch_available=torch_ok,
        demucs_available=demucs_ok,
        librosa_available=librosa_ok,
        pymupdf_available=pymupdf_ok,
        ffmpeg_available=ffmpeg_path is not None,
        ffmpeg_path=ffmpeg_path,
    )


def get_health_payload() -> dict[str, Any]:
    caps = get_capabilities()
    payload: dict[str, Any] = {
        "ok": True,
        "cuda": caps.cuda,
        "device": caps.device,
        "demucsAvailable": caps.demucs_available,
        "librosaAvailable": caps.librosa_available,
        "pymupdfAvailable": caps.pymupdf_available,
        "ffmpegAvailable": caps.ffmpeg_available,
    }
    if caps.gpu_name:
        payload["gpuName"] = caps.gpu_name
    if caps.cuda_note:
        payload["cudaNote"] = caps.cuda_note
    return payload
