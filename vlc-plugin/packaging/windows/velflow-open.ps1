# VelFlow URL protocol handler (velflow://play?url=...&mode=motion|anime&t=seconds)
# Launched automatically when clicking "Open in VLC" in the VelFlow YouTube extension.
param([string]$Uri)

$ErrorActionPreference = 'SilentlyContinue'
if (-not $Uri -or -not ($Uri -match '^velflow://')) { exit 0 }

$query = ''
$qIdx = $Uri.IndexOf('?')
if ($qIdx -ge 0) { $query = $Uri.Substring($qIdx + 1) }

$params = @{}
foreach ($pair in ($query -split '&')) {
    if ($pair -match '^([^=]+)=(.*)$') {
        $params[$Matches[1]] = [System.Uri]::UnescapeDataString($Matches[2])
    }
}

$targetUrl = $params['url']
if (-not $targetUrl -or -not ($targetUrl -match '^https?://')) { exit 1 }

$mode = if ($params['mode'] -eq 'anime') { 'anime' } else { 'motion' }
$startSec = 0
if ($params['t'] -match '^\d+$') { $startSec = [int]$params['t'] }

# Locate 64-bit VLC
$pf64 = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }
$vlc = Join-Path $pf64 'VideoLAN\VLC\vlc.exe'
if (-not (Test-Path $vlc)) {
    $reg = (Get-ItemProperty 'HKLM:\SOFTWARE\VideoLAN\VLC' -ErrorAction SilentlyContinue).InstallDir
    if ($reg -and (Test-Path (Join-Path $reg 'vlc.exe'))) {
        $vlc = Join-Path $reg 'vlc.exe'
    }
}
if (-not (Test-Path $vlc)) { exit 1 }

$vlcArgs = @('--video-filter=postproc')
if ($mode -eq 'anime') {
    $vlcArgs += '--smooth-motion=anime'
    $vlcArgs += '--audio-desync=50'
}
if ($startSec -gt 0) {
    $vlcArgs += "--start-time=$startSec"
}

# If yt-dlp is installed, resolve a direct stream URL for reliable YouTube playback in VLC 3.0.x
$ytdlp = Get-Command yt-dlp.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
$streamUrl = $targetUrl
if ($ytdlp) {
    $resolved = & $ytdlp -f "best[height<=1440][ext=mp4]/best[ext=mp4]/best" -g --no-playlist $targetUrl 2>$null | Select-Object -First 1
    if ($resolved -and ($resolved -match '^https?://')) {
        $streamUrl = $resolved
    }
}

$vlcArgs += $streamUrl
Start-Process -FilePath $vlc -ArgumentList $vlcArgs
