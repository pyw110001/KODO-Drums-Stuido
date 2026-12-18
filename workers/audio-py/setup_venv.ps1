<#
.SYNOPSIS
    Sets up the KODO Studio Python Audio-to-Drum & Sheet Preprocessor virtual environment
    with CUDA 12.8 PyTorch (for NVIDIA RTX 5080 Blackwell sm_120) + Demucs v4 + Audio/PDF libs.

.PARAMETER CpuOnly
    Skip CUDA PyTorch wheel installation and install standard CPU PyTorch instead.

.PARAMETER SkipML
    Install only core FastAPI/NumPy/SciPy/Pillow/PyMuPDF packages (fast lightweight setup).
#>
param(
    [switch]$CpuOnly,
    [switch]$SkipML
)

$ErrorActionPreference = "Stop"
$WorkerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $WorkerDir

$VenvDir = Join-Path $WorkerDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$HasUv = [bool](Get-Command uv -ErrorAction SilentlyContinue)

Write-Host "==> KODO Studio Audio Worker Setup ($WorkerDir)" -ForegroundColor Cyan

if ($HasUv) {
    Write-Host "Using uv for fast environment provisioning..." -ForegroundColor Green
    if (-not (Test-Path $VenvPython)) {
        uv venv $VenvDir --python 3.10
    }
    $PipInstall = {
        param([string[]]$ArgsList)
        uv pip install --python $VenvPython @ArgsList
    }
} else {
    Write-Host "uv not found; falling back to python -m venv..." -ForegroundColor Yellow
    if (-not (Test-Path $VenvPython)) {
        python -m venv $VenvDir
    }
    & $VenvPython -m pip install --upgrade pip setuptools wheel
    $PipInstall = {
        param([string[]]$ArgsList)
        & $VenvPython -m pip install @ArgsList
    }
}

Write-Host "==> Installing core FastAPI, DSP, Pillow, and PyMuPDF dependencies..." -ForegroundColor Cyan
& $PipInstall @(
    "fastapi>=0.111.0",
    "uvicorn[standard]>=0.30.0",
    "python-multipart>=0.0.9",
    "pydantic>=2.6.0",
    "numpy>=1.26.0",
    "scipy>=1.11.0",
    "pillow>=10.2.0",
    "httpx>=0.27.0",
    "pymupdf>=1.24.0",
    "librosa>=0.10.2",
    "soundfile>=0.12.1",
    "pytest>=8.0.0"
)

if (-not $SkipML) {
    if ($CpuOnly) {
        Write-Host "==> Installing CPU PyTorch + Demucs v4..." -ForegroundColor Cyan
        & $PipInstall @("torch", "torchaudio", "demucs>=4.0.1")
    } else {
        Write-Host "==> Installing CUDA 12.8 PyTorch (RTX 5080 / sm_120 compatible) + Demucs v4..." -ForegroundColor Cyan
        & $PipInstall @(
            "torch",
            "torchaudio",
            "--index-url",
            "https://download.pytorch.org/whl/cu128"
        )
        & $PipInstall @("demucs>=4.0.1")
    }
}

Write-Host "==> Verifying worker capabilities..." -ForegroundColor Cyan
& $VenvPython -m app.cli health

Write-Host ""
Write-Host "Setup complete! Start the worker with:" -ForegroundColor Green
Write-Host "  .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 3081" -ForegroundColor White
