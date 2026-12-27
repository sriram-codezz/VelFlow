@echo off
setlocal EnableExtensions

set "HERE=%~dp0"
set "SELF_PATH=%~f0"
set "DLL=%HERE%libvelflow_plugin.dll"
set "LUA_SRC=%HERE%velflow.lua"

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

if not exist "%DLL%" (
    echo [ERROR] libvelflow_plugin.dll not found next to install.bat.
    call :maybe_pause
    exit /b 1
)

:: Refuse to modify plugins or vlcrc while VLC is running
tasklist /FI "IMAGENAME eq vlc.exe" 2>nul | find /I "vlc.exe" >nul
if not errorlevel 1 (
    echo [ERROR] VLC Media Player is currently running.
    echo Please close VLC completely and run install.bat again.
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
if defined VLC_DIR goto vlc_found

set "HAS_32BIT=0"
if exist "%ProgramFiles(x86)%\VideoLAN\VLC\vlc.exe" set "HAS_32BIT=1"
if "%HAS_32BIT%"=="0" (
    for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\VideoLAN\VLC" /v InstallDir /reg:32 2^>nul ^| find /I "InstallDir"') do (
        if exist "%%~B\vlc.exe" set "HAS_32BIT=1"
    )
)
if "%HAS_32BIT%"=="1" goto err_32bit
echo [ERROR] 64-bit VLC Media Player 3.0.x was not found.
echo Please install 64-bit VLC 3.0.x from https://www.videolan.org/vlc/ and run install.bat again.
call :maybe_pause
exit /b 1

:vlc_found

:: Check for Administrator privileges; self-elevate for system-only step if needed
net session >nul 2>&1
if not errorlevel 1 goto system_step
if "%SYSTEM_ONLY%"=="1" (
    echo [ERROR] Administrator privileges are required for the system installation step.
    call :maybe_pause
    exit /b 1
)
echo Requesting Administrator permission to install into VLC...
set "CHILD_ARGS=--system-only"
if "%NO_PAUSE%"=="1" set "CHILD_ARGS=--system-only --no-pause"
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $p = Start-Process -FilePath $env:SELF_PATH -ArgumentList $env:CHILD_ARGS -Verb RunAs -Wait -PassThru; if ($null -eq $p) { exit 1 }; exit $p.ExitCode } catch { Write-Error $_.Exception.Message; exit 1 }"
set "ELEV_RC=%errorlevel%"
if not "%ELEV_RC%"=="0" (
    echo [ERROR] Elevated installation step failed ^(exit code %ELEV_RC%^).
    call :maybe_pause
    exit /b %ELEV_RC%
)
goto user_config

:system_step
echo Installing VelFlow plugin into:
echo   %VLC_DIR%\plugins\video_filter\
echo.

if not exist "%VLC_DIR%\plugins\video_filter" (
    mkdir "%VLC_DIR%\plugins\video_filter"
    if errorlevel 1 (
        echo [ERROR] Failed to create "%VLC_DIR%\plugins\video_filter".
        call :maybe_pause
        exit /b 1
    )
)

if exist "%VLC_DIR%\plugins\video_filter\libsmooth_plugin.dll" del /F /Q "%VLC_DIR%\plugins\video_filter\libsmooth_plugin.dll" >nul 2>&1
copy /Y "%DLL%" "%VLC_DIR%\plugins\video_filter\libvelflow_plugin.dll" >nul
if errorlevel 1 (
    echo [ERROR] Failed to copy libvelflow_plugin.dll. Close VLC first and try again.
    call :maybe_pause
    exit /b 1
)

if exist "%LUA_SRC%" (
    if not exist "%VLC_DIR%\lua\extensions" mkdir "%VLC_DIR%\lua\extensions" >nul 2>&1
    copy /Y "%LUA_SRC%" "%VLC_DIR%\lua\extensions\velflow.lua" >nul
    if errorlevel 1 (
        echo [WARN] Failed to copy velflow.lua into "%VLC_DIR%\lua\extensions\".
    ) else (
        echo Installed VelFlow UI panel: View -^> VelFlow
    )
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
:: Enable the filter automatically in the invoking user's VLC config (vlcrc)
echo Enabling VelFlow in VLC settings...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$dir = Join-Path $env:APPDATA 'vlc'; New-Item -ItemType Directory -Force -Path $dir | Out-Null; " ^
  "$rc = Join-Path $dir 'vlcrc'; " ^
  "$utf8 = New-Object System.Text.UTF8Encoding $false; " ^
  "$lines = @(if (Test-Path -LiteralPath $rc) { [System.IO.File]::ReadAllLines($rc, $utf8) }); " ^
  "$hasActive = $false; $lastComment = -1; " ^
  "for ($i = 0; $i -lt $lines.Count; $i++) { " ^
  "  if ($lines[$i] -match '^\s*video-filter\s*=') { $hasActive = $true } " ^
  "  elseif ($lines[$i] -match '^\s*#\s*video-filter\s*=') { $lastComment = $i } " ^
  "}; " ^
  "function Add-Postproc([string]$v) { " ^
  "  $t = @($v.Trim() -split ':' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' }); " ^
  "  if ($t -notcontains 'postproc') { $t += 'postproc' }; " ^
  "  'video-filter=' + ($t -join ':') " ^
  "}; " ^
  "$out = New-Object System.Collections.Generic.List[string]; " ^
  "for ($i = 0; $i -lt $lines.Count; $i++) { " ^
  "  $line = $lines[$i]; " ^
  "  if ($hasActive -and ($line -match '^\s*video-filter\s*=\s*(.*)$')) { $out.Add((Add-Postproc $Matches[1])) } " ^
  "  elseif ((-not $hasActive) -and ($i -eq $lastComment) -and ($line -match '^\s*#\s*video-filter\s*=\s*(.*)$')) { $out.Add((Add-Postproc $Matches[1])) } " ^
  "  else { $out.Add($line) } " ^
  "}; " ^
  "if ((-not $hasActive) -and ($lastComment -lt 0)) { $out.Add('video-filter=postproc') }; " ^
  "[System.IO.File]::WriteAllLines($rc, $out.ToArray(), $utf8)"
if errorlevel 1 (
    echo [ERROR] Failed to update "%APPDATA%\vlc\vlcrc".
    call :maybe_pause
    exit /b 1
)

:: Register velflow:// URL protocol for the VelFlow YouTube extension bridge
if exist "%HERE%velflow-open.ps1" (
    echo Registering velflow:// browser bridge...
    if not exist "%LOCALAPPDATA%\VelFlow" mkdir "%LOCALAPPDATA%\VelFlow"
    copy /Y "%HERE%velflow-open.ps1" "%LOCALAPPDATA%\VelFlow\velflow-open.ps1" >nul
    reg add "HKCU\Software\Classes\velflow" /ve /d "URL:VelFlow Protocol" /f >nul 2>&1
    reg add "HKCU\Software\Classes\velflow" /v "URL Protocol" /d "" /f >nul 2>&1
    reg add "HKCU\Software\Classes\velflow\shell\open\command" /ve /d "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%LOCALAPPDATA%\VelFlow\velflow-open.ps1\" \"%%1\"" /f >nul 2>&1
)

echo.
echo [DONE] VelFlow is installed and enabled!
echo Just open any video in VLC normally, or click "Open in VLC" in the VelFlow YouTube extension.
echo Open the VelFlow panel in VLC: View -^> VelFlow
echo Advanced settings: Tools -^> Preferences -^> Show settings: All -^> Video -^> Filters -^> VelFlow
echo.
call :maybe_pause
exit /b 0

:err_32bit
echo [ERROR] Only 32-bit VLC was found. This plugin requires 64-bit VLC 3.0.x.
echo Please install 64-bit VLC 3.0.x from https://www.videolan.org/vlc/ and run install.bat again.
call :maybe_pause
exit /b 1

:maybe_pause
if "%NO_PAUSE%"=="0" pause
exit /b 0
