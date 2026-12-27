@echo off
setlocal EnableExtensions EnableDelayedExpansion

set "SELF_PATH=%~f0"

set "NO_PAUSE=0"
if "%SMOOTH_NO_PAUSE%"=="1" set "NO_PAUSE=1"
set "SYSTEM_ONLY=0"

:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--no-pause" set "NO_PAUSE=1"
if /I "%~1"=="--system-only" set "SYSTEM_ONLY=1"
shift /1
goto parse_args
:args_done

:: Refuse to modify plugins or vlcrc while VLC is running
tasklist /FI "IMAGENAME eq vlc.exe" 2>nul | find /I "vlc.exe" >nul
if not errorlevel 1 (
    echo [ERROR] VLC Media Player is currently running.
    echo Please close VLC completely and run uninstall.bat again.
    call :maybe_pause
    exit /b 1
)

:: Locate 64-bit VLC 3.0.x installation only
set "VLC_DIR="
set "PF64=%ProgramFiles%"
if defined ProgramW6432 set "PF64=%ProgramW6432%"
if exist "%PF64%\VideoLAN\VLC\vlc.exe" set "VLC_DIR=%PF64%\VideoLAN\VLC"
if not defined VLC_DIR (
    for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\VideoLAN\VLC" /v InstallDir /reg:64 2^>nul ^| find /I "InstallDir"') do (
        if not defined VLC_DIR if exist "%%~B\vlc.exe" set "VLC_DIR=%%~B"
    )
)
if defined VLC_DIR if "%VLC_DIR:~-1%"=="\" set "VLC_DIR=%VLC_DIR:~0,-1%"

if not defined VLC_DIR (
    echo 64-bit VLC was not found; skipping plugin DLL removal.
    if "%SYSTEM_ONLY%"=="1" exit /b 0
    goto user_config
)

:: Check for Administrator privileges; self-elevate for system-only step if needed
net session >nul 2>&1
if not errorlevel 1 goto system_step
if "%SYSTEM_ONLY%"=="1" (
    echo [ERROR] Administrator privileges are required for the system uninstall step.
    call :maybe_pause
    exit /b 1
)
echo Requesting Administrator permission to uninstall from VLC...
set "CHILD_ARGS=--system-only"
if "%NO_PAUSE%"=="1" set "CHILD_ARGS=--system-only --no-pause"
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $p = Start-Process -FilePath $env:SELF_PATH -ArgumentList $env:CHILD_ARGS -Verb RunAs -Wait -PassThru; if ($null -eq $p) { exit 1 }; exit $p.ExitCode } catch { Write-Error $_.Exception.Message; exit 1 }"
set "ELEV_RC=%errorlevel%"
if not "%ELEV_RC%"=="0" (
    echo [ERROR] Elevated uninstall step failed ^(exit code %ELEV_RC%^).
    call :maybe_pause
    exit /b %ELEV_RC%
)
goto user_config

:system_step
set "REMOVED=0"
for %%F in (libvelflow_plugin.dll libsmooth_plugin.dll) do (
    set "TARGET=%VLC_DIR%\plugins\video_filter\%%F"
    if exist "!TARGET!" (
        del /F /Q "!TARGET!"
        if exist "!TARGET!" (
            echo [ERROR] Failed to remove "!TARGET!". Close VLC completely and try again.
            call :maybe_pause
            exit /b 1
        )
        echo Removed !TARGET!
        set "REMOVED=1"
    )
)
if "%REMOVED%"=="0" echo VelFlow plugin DLL was not installed in %VLC_DIR%.

if exist "%VLC_DIR%\lua\extensions\velflow.lua" (
    del /F /Q "%VLC_DIR%\lua\extensions\velflow.lua"
    echo Removed %VLC_DIR%\lua\extensions\velflow.lua
)

if exist "%VLC_DIR%\vlc-cache-gen.exe" (
    echo Updating VLC plugin cache...
    "%VLC_DIR%\vlc-cache-gen.exe" "%VLC_DIR%\plugins" >nul 2>&1
    if errorlevel 1 (
        if exist "%VLC_DIR%\plugins\plugins.dat" (
            echo [ERROR] vlc-cache-gen.exe failed to update "%VLC_DIR%\plugins\plugins.dat".
            call :maybe_pause
            exit /b 1
        )
        echo [WARN] vlc-cache-gen.exe failed, continuing because plugins.dat does not exist.
    )
)

if "%SYSTEM_ONLY%"=="1" exit /b 0

:user_config
:: Remove postproc and smooth from the invoking user's vlcrc
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$rc = Join-Path $env:APPDATA 'vlc\vlcrc'; " ^
  "if (Test-Path -LiteralPath $rc) { " ^
  "  $utf8 = New-Object System.Text.UTF8Encoding $false; " ^
  "  $out = New-Object System.Collections.Generic.List[string]; " ^
  "  foreach ($line in @([System.IO.File]::ReadAllLines($rc, $utf8))) { " ^
  "    if ($line -match '^\s*video-filter\s*=\s*(.*)$') { " ^
  "      $vals = @($Matches[1].Trim() -split ':' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' -and $_ -ne 'postproc' -and $_ -ne 'smooth' }); " ^
  "      if ($vals.Count -gt 0) { $out.Add('video-filter=' + ($vals -join ':')) } else { $out.Add('#video-filter=') } " ^
  "    } else { $out.Add($line) } " ^
  "  }; " ^
  "  [System.IO.File]::WriteAllLines($rc, $out.ToArray(), $utf8) " ^
  "}"
if errorlevel 1 (
    echo [ERROR] Failed to update "%APPDATA%\vlc\vlcrc".
    call :maybe_pause
    exit /b 1
)

:: Remove velflow:// URL protocol registration if present
reg delete "HKCU\Software\Classes\velflow" /f >nul 2>&1
if exist "%LOCALAPPDATA%\VelFlow\velflow-open.ps1" del /F /Q "%LOCALAPPDATA%\VelFlow\velflow-open.ps1" >nul 2>&1
rmdir "%LOCALAPPDATA%\VelFlow" >nul 2>&1

echo.
echo [DONE] VelFlow has been uninstalled.
echo.
call :maybe_pause
exit /b 0

:maybe_pause
if "%NO_PAUSE%"=="0" pause
exit /b 0
