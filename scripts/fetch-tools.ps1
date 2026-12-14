# Downloads the programs Snag bundles into src-tauri/bin:
#   yt-dlp.exe              https://github.com/yt-dlp/yt-dlp (Unlicense)
#   ffmpeg.exe, ffprobe.exe https://github.com/BtbN/FFmpeg-Builds, LGPL build (LGPL 2.1+)
#   deno.exe                https://github.com/denoland/deno (MIT)
# Run from the repository root:  pwsh scripts/fetch-tools.ps1
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$bin = Join-Path $PSScriptRoot "..\src-tauri\bin" | Resolve-Path
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("snag-tools-" + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
$headers = @{ "User-Agent" = "snag-build" }
if ($env:GITHUB_TOKEN) { $headers["Authorization"] = "Bearer $env:GITHUB_TOKEN" }

function Get-File($url, $out) {
    Write-Host "Downloading $url"
    Invoke-WebRequest -Uri $url -OutFile $out -Headers $headers -UseBasicParsing
}

try {
    # yt-dlp
    Get-File "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" (Join-Path $bin "yt-dlp.exe")

    # FFmpeg: newest stable LGPL static build
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest" -Headers $headers
    $asset = $release.assets |
        Where-Object { $_.name -match '^ffmpeg-n(\d+)\.(\d+)-latest-win64-lgpl-[\d.]+\.zip$' } |
        Sort-Object { [version]("{0}.{1}" -f ($_.name -replace '^ffmpeg-n(\d+)\.(\d+).*', '$1'), ($_.name -replace '^ffmpeg-n(\d+)\.(\d+).*', '$2')) } -Descending |
        Select-Object -First 1
    if (-not $asset) { throw "No LGPL FFmpeg build found in BtbN/FFmpeg-Builds." }
    $zip = Join-Path $tmp "ffmpeg.zip"
    Get-File $asset.browser_download_url $zip
    Expand-Archive $zip (Join-Path $tmp "ffmpeg")
    $ffbin = Get-ChildItem (Join-Path $tmp "ffmpeg") -Recurse -Filter ffmpeg.exe | Select-Object -First 1
    Copy-Item $ffbin.FullName, (Join-Path $ffbin.DirectoryName "ffprobe.exe") $bin
    $license = Get-ChildItem (Join-Path $tmp "ffmpeg") -Recurse -Filter "LICENSE*" | Select-Object -First 1
    if ($license) { Copy-Item $license.FullName (Join-Path $bin "FFMPEG-LICENSE.txt") }

    # Deno
    $zip = Join-Path $tmp "deno.zip"
    Get-File "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip" $zip
    Expand-Archive $zip (Join-Path $tmp "deno")
    Copy-Item (Join-Path $tmp "deno\deno.exe") $bin

    Get-ChildItem $bin | Format-Table Name, @{ n = "MB"; e = { [math]::Round($_.Length / 1MB, 1) } }
}
finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
