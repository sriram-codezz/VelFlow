@echo off
setlocal EnableExtensions

set "HERE=%~dp0"
set "SRC=%HERE%extension"
if not exist "%SRC%\manifest.json" set "SRC=%HERE%"
if not exist "%SRC%\manifest.json" (
    echo [ERROR] Could not find manifest.json next to 1-Click-Setup.bat.
    pause
    exit /b 1
)

set "DEST=%LOCALAPPDATA%\VelFlow\yt-extension"
echo ============================================================
echo   VelFlow YouTube Extension - 1-Click Browser Setup
echo ============================================================
echo.
echo Copying extension to permanent folder:
echo   %DEST%
echo.

if exist "%DEST%" rmdir /S /Q "%DEST%" >nul 2>&1
mkdir "%DEST%" >nul 2>&1
xcopy /E /I /Y /Q "%SRC%\*" "%DEST%\" >nul
if errorlevel 1 (
    echo [ERROR] Failed to copy extension files to %DEST%.
    pause
    exit /b 1
)

:: Copy permanent folder path to clipboard so the user only presses Ctrl+V
powershell -NoProfile -Command "Set-Clipboard -Value $env:DEST" >nul 2>&1

:: Detect browser and open its Extensions page directly
set "BROWSER="
set "EXT_URL=chrome://extensions"
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"

if not defined BROWSER if exist "%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe" (
    set "BROWSER=%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe"
    set "EXT_URL=brave://extensions"
)
if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
    set "EXT_URL=edge://extensions"
)
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
    set "EXT_URL=edge://extensions"
)

if defined BROWSER (
    echo Opening your browser's Extensions page...
    start "" "%BROWSER%" "%EXT_URL%"
)

echo.
echo [READY!] The extension folder path is ALREADY copied to your clipboard:
echo   %DEST%
echo.
echo Just do these 2 clicks in the browser window that opened:
echo   1. Turn ON "Developer mode" (top-right toggle).
echo   2. Click "Load unpacked", press Ctrl+V, and hit Enter!
echo.
echo (Safe to delete the downloaded ZIP now — VelFlow is stored in %DEST%.)
echo.
pause
