Write-Host "Starting AI Career Intelligence Assistant (Backend + Frontend)..." -ForegroundColor Cyan

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$pythonExe = Join-Path $backendDir ".venv\Scripts\python.exe"
$backendLog = Join-Path $backendDir "storage\uvicorn.log"
$backendErr = Join-Path $backendDir "storage\uvicorn.err.log"

if (-not (Test-Path $pythonExe)) {
    Write-Error "Virtual environment not found at $pythonExe."
    exit 1
}

New-Item -ItemType Directory -Force -Path (Join-Path $backendDir "storage") | Out-Null

# Stop any existing processes bound to port 8000 (and any child/reloader tree)
$existing = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($existing) {
    foreach ($conn in $existing) {
        $pidToStop = $conn.OwningProcess
        if ($pidToStop -and $pidToStop -ne 0) {
            Write-Host "Stopping existing process tree on port 8000 (PID $pidToStop)..." -ForegroundColor Yellow
            cmd.exe /c "taskkill /PID $pidToStop /T /F" 2>$null | Out-Null
        }
    }
    Start-Sleep -Seconds 1
}

# Start single-process uvicorn (no --reload parent/child orphan issues on Windows)
$backendProc = Start-Process -FilePath $pythonExe `
    -ArgumentList "-u", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory $backendDir `
    -RedirectStandardOutput $backendLog `
    -RedirectStandardError $backendErr `
    -WindowStyle Hidden `
    -PassThru
Write-Host "Waiting for FastAPI backend on http://127.0.0.1:8000 (PID: $($backendProc.Id))..." -ForegroundColor Yellow

$ready = $false
for ($i = 1; $i -le 120; $i++) {
    if ($backendProc -and $backendProc.HasExited) {
        Write-Host "Backend exited unexpectedly with code $($backendProc.ExitCode)." -ForegroundColor Red
        if (Test-Path $backendErr) { Get-Content $backendErr }
        if (Test-Path $backendLog) { Get-Content $backendLog }
        exit 1
    }
    try {
        $resp = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 2 -ErrorAction Stop
        if ($resp.status -eq "healthy") {
            $ready = $true
            Write-Host "Backend API is READY ($($resp.llm.provider): $($resp.llm.model))" -ForegroundColor Green
            break
        }
    } catch {
        if ($i % 10 -eq 0) {
            Write-Host "  Still waiting for backend imports ($i s)..." -ForegroundColor DarkGray
        }
        Start-Sleep -Seconds 1
    }
}

if (-not $ready) {
    Write-Host "Backend did not become healthy on port 8000 within 120s. Check logs:" -ForegroundColor Red
    if (Test-Path $backendErr) { Get-Content $backendErr }
    if (Test-Path $backendLog) { Get-Content $backendLog }
    if ($backendProc -and -not $backendProc.HasExited) {
        cmd.exe /c "taskkill /PID $($backendProc.Id) /T /F" 2>$null | Out-Null
    }
    exit 1
}

Write-Host "Starting Frontend on http://localhost:5173 ..." -ForegroundColor Cyan

try {
    Set-Location $frontendDir
    npm run dev
} finally {
    if ($backendProc -and -not $backendProc.HasExited) {
        Write-Host "Stopping Backend (PID: $($backendProc.Id))..." -ForegroundColor Yellow
        cmd.exe /c "taskkill /PID $($backendProc.Id) /T /F" 2>$null | Out-Null
    }
}
