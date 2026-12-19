@echo off
setlocal EnableExtensions EnableDelayedExpansion

:: Check for Administrator privileges; self-elevate if needed
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Requesting Administrator permission to uninstall from VLC...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

set "VLC_DIR="
if exist "%ProgramFiles%\VideoLAN\VLC\vlc.exe" set "VLC_DIR=%ProgramFiles%\VideoLAN\VLC"
if not defined VLC_DIR if exist "%ProgramFiles(x86)%\VideoLAN\VLC\vlc.exe" set "VLC_DIR=%ProgramFiles(x86)%\VideoLAN\VLC"

if defined VLC_DIR (
    set "TARGET=%VLC_DIR%\plugins\video_filter\libsmooth_plugin.dll"
    if exist "!TARGET!" (
        del /F /Q "!TARGET!"
        echo Removed !TARGET!
    ) else (
        echo Plugin DLL was not installed in !VLC_DIR!.
    )
    if exist "%VLC_DIR%\vlc-cache-gen.exe" (
        echo Updating VLC plugin cache...
        "%VLC_DIR%\vlc-cache-gen.exe" "%VLC_DIR%\plugins" >nul 2>&1
    )
)

:: Remove postproc from user's vlcrc
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$rc = Join-Path $env:APPDATA 'vlc\vlcrc'; " ^
  "if (Test-Path $rc) { " ^
  "  $out = @(foreach ($line in [System.IO.File]::ReadAllLines($rc)) { " ^
  "    if ($line -match '^\s*video-filter\s*=\s*(.*)$') { " ^
  "      $vals = @(($Matches[1].Trim() -split ':') | Where-Object { $_ -and $_ -ne 'postproc' }); " ^
  "      if ($vals.Count -gt 0) { 'video-filter=' + ($vals -join ':') } else { '#video-filter=' } " ^
  "    } else { $line } " ^
  "  }); " ^
  "  [System.IO.File]::WriteAllLines($rc, [string[]]@($out), (New-Object System.Text.UTF8Encoding $false)) " ^
  "}"

echo.
echo [DONE] Smooth Motion ^& HDR has been uninstalled.
echo.
pause
