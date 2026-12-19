@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "HERE=%~dp0"
set "DLL=%HERE%libsmooth_plugin.dll"

if not exist "%DLL%" (
    echo [ERROR] libsmooth_plugin.dll not found next to install.bat.
    pause
    exit /b 1
)

:: Check for Administrator privileges; self-elevate if needed
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Requesting Administrator permission to install into VLC...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

:: Locate VLC 3.0.x installation
set "VLC_DIR="
if exist "%ProgramFiles%\VideoLAN\VLC\vlc.exe" set "VLC_DIR=%ProgramFiles%\VideoLAN\VLC"
if not defined VLC_DIR if exist "%ProgramFiles(x86)%\VideoLAN\VLC\vlc.exe" set "VLC_DIR=%ProgramFiles(x86)%\VideoLAN\VLC"

if not defined VLC_DIR (
    echo [ERROR] VLC Media Player was not found in Program Files.
    echo Please install VLC 3.0.x from https://www.videolan.org/vlc/ and run install.bat again.
    pause
    exit /b 1
)

echo Installing Smooth Motion ^& HDR plugin into:
echo   %VLC_DIR%\plugins\video_filter\
echo.

if not exist "%VLC_DIR%\plugins\video_filter" mkdir "%VLC_DIR%\plugins\video_filter"
copy /Y "%DLL%" "%VLC_DIR%\plugins\video_filter\libsmooth_plugin.dll" >nul
if %errorlevel% neq 0 (
    echo [ERROR] Failed to copy libsmooth_plugin.dll. Close VLC first and try again.
    pause
    exit /b 1
)

if exist "%VLC_DIR%\vlc-cache-gen.exe" (
    echo Updating VLC plugin cache...
    "%VLC_DIR%\vlc-cache-gen.exe" "%VLC_DIR%\plugins" >nul 2>&1
)

:: Enable the filter automatically in the current user's VLC config (vlcrc)
echo Enabling Smooth Motion ^& HDR in VLC settings...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$dir = Join-Path $env:APPDATA 'vlc'; New-Item -ItemType Directory -Force -Path $dir | Out-Null; " ^
  "$rc = Join-Path $dir 'vlcrc'; " ^
  "$lines = if (Test-Path $rc) { [System.IO.File]::ReadAllLines($rc) } else { @() }; " ^
  "$found = $false; " ^
  "$out = @(foreach ($line in $lines) { " ^
  "  if ($line -match '^\s*#?\s*video-filter\s*=\s*(.*)$') { " ^
  "    $found = $true; $val = $Matches[1].Trim(); " ^
  "    if ($val -eq '') { 'video-filter=postproc' } " ^
  "    elseif (($val -split ':') -contains 'postproc') { 'video-filter=' + $val } " ^
  "    else { 'video-filter=' + $val + ':postproc' } " ^
  "  } else { $line } " ^
  "}); " ^
  "if (-not $found) { $out += 'video-filter=postproc' }; " ^
  "[System.IO.File]::WriteAllLines($rc, [string[]]@($out), (New-Object System.Text.UTF8Encoding $false))"

echo.
echo [DONE] Smooth Motion ^& HDR is installed and enabled!
echo Just open any video in VLC normally.
echo To customize settings in VLC: Tools -^> Preferences -^> Show settings: All -^> Video -^> Filters -^> Smooth
echo.
pause
