param(
  [switch]$WithPythonWorker
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "========================================" -ForegroundColor DarkGray
Write-Host "  KODŌ Studio — Drum Score Motion Lab   " -ForegroundColor White
Write-Host "========================================" -ForegroundColor DarkGray
Write-Host "  Web Studio : http://localhost:5173" -ForegroundColor Cyan
Write-Host "  API Server : http://127.0.0.1:3080" -ForegroundColor Yellow
if ($WithPythonWorker) {
  Write-Host "  Audio AI   : http://127.0.0.1:3081" -ForegroundColor Magenta
}
Write-Host ""

$procs = @()
try {
  if ($WithPythonWorker) {
    $pyDir = Join-Path $root 'workers\audio-py'
    $venvPy = Join-Path $pyDir '.venv\Scripts\python.exe'
    $pyExe = if (Test-Path $venvPy) { $venvPy } else { 'python' }
    $procs += Start-Process -FilePath $pyExe -ArgumentList '-m', 'app.cli', 'serve', '--port', '3081' -WorkingDirectory $pyDir -PassThru
  }

  $procs += Start-Process -FilePath 'pnpm' -ArgumentList '--filter', '@kodo/server', 'start' -WorkingDirectory $root -PassThru
  $procs += Start-Process -FilePath 'pnpm' -ArgumentList '--filter', '@kodo/web', 'dev' -WorkingDirectory $root -PassThru

  Write-Host "All services launched. Press Ctrl+C to stop." -ForegroundColor Green
  while ($true) {
    Start-Sleep -Seconds 2
  }
} finally {
  foreach ($p in $procs) {
    if ($p -and -not $p.HasExited) {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    }
  }
}
