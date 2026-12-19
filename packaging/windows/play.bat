@echo off
setlocal EnableExtensions

:: Portable zero-install launcher: drag and drop a video onto play.bat,
:: or run: play.bat [--anime] [--look] [--debug] VIDEO [VLC options]

set "HERE=%~dp0"
if "%HERE:~-1%"=="\" set "HERE=%HERE:~0,-1%"

if not exist "%HERE%\libsmooth_plugin.dll" (
    echo [ERROR] libsmooth_plugin.dll not found next to play.bat.
    pause
    exit /b 1
)

set "VLC="
if exist "%ProgramFiles%\VideoLAN\VLC\vlc.exe" set "VLC=%ProgramFiles%\VideoLAN\VLC\vlc.exe"
if not defined VLC if exist "%ProgramFiles(x86)%\VideoLAN\VLC\vlc.exe" set "VLC=%ProgramFiles(x86)%\VideoLAN\VLC\vlc.exe"
if not defined VLC (
    for /f "delims=" %%I in ('where vlc.exe 2^>nul') do if not defined VLC set "VLC=%%I"
)

if not defined VLC (
    echo [ERROR] VLC 3.0.x was not found. Install VLC from https://www.videolan.org/vlc/
    pause
    exit /b 1
)

set "LOG=--quiet"
set "EXTRA="

:parse
if "%~1"=="--anime" (
    set "EXTRA=%EXTRA% --smooth-motion=anime --audio-desync=50"
    shift
    goto parse
)
if "%~1"=="--look" (
    set "EXTRA=%EXTRA% --smooth-look=0.6"
    shift
    goto parse
)
if "%~1"=="--debug" (
    set "LOG=--verbose=1"
    shift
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
set ARGS=%ARGS% %1
shift
goto collect

:launch
if defined VLC_PLUGIN_PATH (
    set "VLC_PLUGIN_PATH=%HERE%;%VLC_PLUGIN_PATH%"
) else (
    set "VLC_PLUGIN_PATH=%HERE%"
)

start "" "%VLC%" %LOG% --video-filter=postproc %EXTRA%%ARGS%
