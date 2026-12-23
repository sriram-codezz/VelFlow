# Plays videos in VLC with the development build of the plugin on Windows.
# Works from any folder and installs nothing.
#
#   .\play.ps1 [--anime] [--look] [--debug] VIDEO [VLC options]
#
#   --anime   for anime and cartoons: skips repeated drawings
#   --look    adds contrast and colour to normal (non-HDR) videos
#   --debug   shows what the plugin is doing

$ErrorActionPreference = 'Stop'

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginDir = Join-Path $Here 'build\plugins'
$PluginDll = Join-Path $PluginDir 'libvelflow_plugin.dll'

if (-not (Test-Path $PluginDll)) {
    Write-Error "Plugin not built. Build it first so '$PluginDll' exists."
    exit 1
}

$Vlc = Get-Command vlc.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
if (-not $Vlc) {
    foreach ($candidate in @(
        (Join-Path $env:ProgramFiles 'VideoLAN\VLC\vlc.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'VideoLAN\VLC\vlc.exe')
    )) {
        if ($candidate -and (Test-Path $candidate)) {
            $Vlc = $candidate
            break
        }
    }
}
if (-not $Vlc) {
    Write-Error "VLC not found. Install VLC 3.0.x or add vlc.exe to PATH."
    exit 1
}

$LogArg = '--quiet'
$ExtraArgs = @()
$Idx = 0
$ParsingFlags = $true

while ($ParsingFlags -and $Idx -lt $args.Count) {
    switch ($args[$Idx]) {
        '--anime' {
            $ExtraArgs += '--smooth-motion=anime'
            $ExtraArgs += '--audio-desync=75'
            $Idx++
        }
        '--look' {
            $ExtraArgs += '--smooth-look=0.6'
            $Idx++
        }
        '--debug' {
            $LogArg = '--verbose=1'
            $Idx++
        }
        default {
            $ParsingFlags = $false
        }
    }
}

$Remaining = if ($Idx -lt $args.Count) { $args[$Idx..($args.Count - 1)] } else { @() }
if ($Remaining.Count -eq 0) {
    Write-Host "Usage: .\play.ps1 [--anime] [--look] [--debug] VIDEO [VLC options]"
    Write-Host "  --anime   for anime and cartoons: skips repeated drawings"
    Write-Host "  --look    adds contrast and colour to normal (non-HDR) videos"
    Write-Host "  --debug   shows what the plugin is doing"
    exit 1
}

$OldPluginPath = $env:VLC_PLUGIN_PATH
try {
    if ($OldPluginPath) {
        $env:VLC_PLUGIN_PATH = "$PluginDir;$OldPluginPath"
    } else {
        $env:VLC_PLUGIN_PATH = $PluginDir
    }
    & $Vlc $LogArg '--video-filter=postproc' @ExtraArgs @Remaining
} finally {
    $env:VLC_PLUGIN_PATH = $OldPluginPath
}
