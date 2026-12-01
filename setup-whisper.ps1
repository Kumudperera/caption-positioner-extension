# Automated setup script for local whisper.cpp transcription (Windows)
$ErrorActionPreference = "Stop"

Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host "  Setting up Local whisper.cpp & FFmpeg" -ForegroundColor Cyan
Write-Host "=======================================================" -ForegroundColor Cyan

$rootDir = $PSScriptRoot
$binDir = Join-Path $rootDir "bin"
$modelsDir = Join-Path $rootDir "models"

New-Item -ItemType Directory -Path $binDir -Force | Out-Null
New-Item -ItemType Directory -Path $modelsDir -Force | Out-Null

# 1. Download whisper.cpp Windows x64 binary from official GitHub releases
$whisperExe = Join-Path $binDir "whisper-cli.exe"
if (-not (Test-Path $whisperExe)) {
    Write-Host "`n[1/3] Fetching latest whisper.cpp Windows release..." -ForegroundColor Yellow
    $releases = Invoke-RestMethod -Uri "https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=10"
    $asset = $null
    foreach ($rel in $releases) {
        $asset = $rel.assets | Where-Object { $_.name -eq "whisper-bin-x64.zip" } | Select-Object -First 1
        if ($asset) { break }
    }

    if (-not $asset) {
        throw "Could not find whisper-bin-x64.zip in latest GitHub release."
    }

    $zipPath = Join-Path $env:TEMP "whisper-bin-x64.zip"
    Write-Host "      Downloading $($asset.name)..." -ForegroundColor Gray
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath

    $extractDir = Join-Path $env:TEMP "whisper-bin-extract"
    if (Test-Path $extractDir) { Remove-Item $extractDir -Recurse -Force }
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

    # Copy executables and DLLs into bin/
    Get-ChildItem -Path $extractDir -Recurse -Include "*.exe", "*.dll" | ForEach-Object {
        Copy-Item $_.FullName -Destination $binDir -Force
    }

    Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
    Remove-Item $extractDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "      Installed whisper-cli.exe to $binDir" -ForegroundColor Green
} else {
    Write-Host "`n[1/3] whisper-cli.exe already exists in $binDir" -ForegroundColor Green
}

# 2. Download ggml-base.bin model
$modelFile = Join-Path $modelsDir "ggml-base.bin"
if (-not (Test-Path $modelFile)) {
    Write-Host "`n[2/3] Downloading ggml-base.bin model (~142 MB)..." -ForegroundColor Yellow
    $modelUrl = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin"
    Invoke-WebRequest -Uri $modelUrl -OutFile $modelFile
    Write-Host "      Downloaded model to $modelFile" -ForegroundColor Green
} else {
    Write-Host "`n[2/3] Model already exists at $modelFile" -ForegroundColor Green
}

# 3. Check / Install FFmpeg via winget
Write-Host "`n[3/3] Checking FFmpeg..." -ForegroundColor Yellow
$ffmpegCmd = Get-Command "ffmpeg" -ErrorAction SilentlyContinue
if (-not $ffmpegCmd) {
    Write-Host "      FFmpeg not found in PATH. Installing Gyan.FFmpeg via winget..." -ForegroundColor Yellow
    winget install --id Gyan.FFmpeg -e --accept-package-agreements --accept-source-agreements
    Write-Host "      FFmpeg installed! Restart Premiere Pro / After Effects so PATH updates." -ForegroundColor Green
} else {
    Write-Host "      FFmpeg is already installed at $($ffmpegCmd.Source)" -ForegroundColor Green
}

Write-Host "`n=======================================================" -ForegroundColor Green
Write-Host "  SETUP COMPLETE!" -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Green
Write-Host "Restart Premiere Pro / After Effects, reload the panel,"
Write-Host "and use 'Local Audio Transcription (whisper.cpp)'!"
