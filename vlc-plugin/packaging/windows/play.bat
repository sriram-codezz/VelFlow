@echo off
setlocal EnableExtensions

:: Portable zero-install launcher: drag and drop a video onto play.bat,
:: or run: play.bat [--anime] [--look] [--debug] VIDEO [VLC options]

set "HERE=%~dp0"
if "%HERE:~-1%"=="\" set "HERE=%HERE:~0,-1%"

if not exist "%HERE%\libvelflow_plugin.dll" (
    echo [ERROR] libvelflow_plugin.dll not found next to play.bat.
    pause
    exit /b 1
)

:: Locate 64-bit VLC 3.0.x only
set "VLC="
set "PF64=%ProgramFiles%"
if defined ProgramW6432 set "PF64=%ProgramW6432%"
if exist "%PF64%\VideoLAN\VLC\vlc.exe" set "VLC=%PF64%\VideoLAN\VLC\vlc.exe"
if not defined VLC (
    for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\VideoLAN\VLC" /v InstallDir /reg:64 2^>nul ^| find /I "InstallDir"') do (
        if not defined VLC if exist "%%~B\vlc.exe" set "VLC=%%~B\vlc.exe"
    )
)
if not defined VLC (
    for /f "delims=" %%I in ('where vlc.exe 2^>nul') do (
        if not defined VLC (
            echo "%%I" | find /I "%ProgramFiles(x86)%" >nul
            if errorlevel 1 set "VLC=%%I"
        )
    )
)

if defined VLC goto vlc_found

set "HAS_32BIT=0"
if exist "%ProgramFiles(x86)%\VideoLAN\VLC\vlc.exe" set "HAS_32BIT=1"
if "%HAS_32BIT%"=="0" (
    for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\VideoLAN\VLC" /v InstallDir /reg:32 2^>nul ^| find /I "InstallDir"') do (
        if exist "%%~B\vlc.exe" set "HAS_32BIT=1"
    )
)
if "%HAS_32BIT%"=="1" (
    echo [ERROR] Only 32-bit VLC was found. This plugin requires 64-bit VLC 3.0.x.
    echo Install 64-bit VLC 3.0.x from https://www.videolan.org/vlc/ first.
    pause
    exit /b 1
)
echo [ERROR] 64-bit VLC 3.0.x was not found. Install VLC from https://www.videolan.org/vlc/
pause
exit /b 1

:vlc_found
set "LOG=--quiet"
set "EXTRA="

:parse
if "%~1"=="--anime" (
    set "EXTRA=%EXTRA% --smooth-motion=anime --audio-desync=75"
    shift /1
    goto parse
)
if "%~1"=="--look" (
    set "EXTRA=%EXTRA% --smooth-look=0.6"
    shift /1
    goto parse
)
if "%~1"=="--debug" (
    set "LOG=--verbose=1"
    shift /1
    goto parse
)

if "%~1"=="" (
    echo Drag and drop any video onto play.bat, or run:
    echo   play.bat [--anime] [--look] [--debug] "path\to\video.mkv" [VLC options]
    pause
    exit /b 1
)

set "ARGS="
:collect
if "%~1"=="" goto launch
set ARGS=%ARGS% "%~1"
shift /1
goto collect

:launch
if defined VLC_PLUGIN_PATH (
    set "VLC_PLUGIN_PATH=%HERE%;%VLC_PLUGIN_PATH%"
) else (
    set "VLC_PLUGIN_PATH=%HERE%"
)

start "" "%VLC%" %LOG% --video-filter=postproc %EXTRA%%ARGS%
