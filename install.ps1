# PowerShell installer for Caption Positioner (After Effects & Premiere Pro)
$ErrorActionPreference = "Stop"

Write-Host "=======================================================" -ForegroundColor Cyan
Write-Host "  Installing Caption Positioner Extension" -ForegroundColor Cyan
Write-Host "=======================================================" -ForegroundColor Cyan

# 1. Enable CEP Debug Mode in Registry
Write-Host "`n[1/2] Enabling Adobe CEP Debug Mode..." -ForegroundColor Yellow
$versions = @("9", "10", "11", "12", "13", "14", "15")
foreach ($v in $versions) {
    $path = "HKCU:\Software\Adobe\CSXS.$v"
    if (-not (Test-Path $path)) {
        New-Item -Path $path -Force | Out-Null
    }
    Set-ItemProperty -Path $path -Name "PlayerDebugMode" -Value "1" -Force
}
Write-Host "      Debug mode enabled for all recent Adobe versions." -ForegroundColor Green

# 2. Link Extension to User APPDATA
$appData = [Environment]::GetFolderPath("ApplicationData")
$targetDir = Join-Path $appData "Adobe\CEP\extensions\CaptionPositioner"
$sourceDir = Join-Path $PSScriptRoot "packages\ae-extension"

Write-Host "`n[2/2] Linking extension to:" -ForegroundColor Yellow
Write-Host "      $targetDir" -ForegroundColor Gray

$parentDir = Split-Path $targetDir -Parent
if (-not (Test-Path $parentDir)) {
    New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
}

if (Test-Path $targetDir) {
    Remove-Item -Path $targetDir -Recurse -Force
}

# Create Junction
cmd /c mklink /J "$targetDir" "$sourceDir" | Out-Null
if (-not (Test-Path $targetDir)) {
    Copy-Item -Path $sourceDir -Destination $targetDir -Recurse -Force
}

Write-Host "`n=======================================================" -ForegroundColor Green
Write-Host "  SUCCESS! Extension is now installed." -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Green
Write-Host "`nHow to open it:"
Write-Host "1. Restart After Effects or Premiere Pro if already open."
Write-Host "2. Go to: Window > Extensions > Caption Positioner" -ForegroundColor Cyan
