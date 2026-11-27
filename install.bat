@echo off
setlocal enabledelayedexpansion

echo =======================================================
echo   Installing Caption Positioner for AE and Premiere Pro
echo =======================================================
echo.

:: 1. Enable PlayerDebugMode for CEP across all recent Adobe versions
echo [1/2] Enabling Adobe CEP Debug Mode...
for %%v in (9 10 11 12 13 14 15) do (
    reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
)
echo       Debug mode enabled successfully.

:: 2. Target folder in user APPDATA (requires no admin privileges)
set "TARGET_DIR=%APPDATA%\Adobe\CEP\extensions\CaptionPositioner"
set "SOURCE_DIR=%~dp0packages\ae-extension"

echo.
echo [2/2] Linking extension to Adobe CEP directory:
echo       %TARGET_DIR%

if not exist "%APPDATA%\Adobe\CEP\extensions" (
    mkdir "%APPDATA%\Adobe\CEP\extensions"
)

if exist "%TARGET_DIR%" (
    echo       Removing previous installation...
    rmdir /s /q "%TARGET_DIR%" >nul 2>&1
)

:: Create directory junction (symlink) so code changes reflect instantly
mklink /J "%TARGET_DIR%" "%SOURCE_DIR%" >nul 2>&1
if errorlevel 1 (
    echo       Junction failed, copying files instead...
    xcopy /E /I /Y "%SOURCE_DIR%" "%TARGET_DIR%" >nul 2>&1
)

echo.
echo =======================================================
echo   SUCCESS! Installation Complete.
echo =======================================================
echo.
echo How to use:
echo 1. Launch After Effects or Premiere Pro.
echo 2. Open any project with an active Comp or Sequence.
echo 3. Go to top menu: Window ^> Extensions ^> Caption Positioner
echo.
pause
