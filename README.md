<p align="center">
  <img src="app-icon.png" width="96" alt="" />
</p>

<h1 align="center">Snag</h1>

<p align="center">A calm desktop app for saving video and audio, built on <a href="https://github.com/yt-dlp/yt-dlp">yt-dlp</a>.</p>

<p align="center">
  <a href="https://github.com/djdevMoo/snag/releases/latest"><img src="https://img.shields.io/badge/Download-Windows-C96442?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows" /></a>
</p>

<p align="center">
  <a href="https://github.com/djdevMoo/snag/actions/workflows/ci.yml"><img src="https://github.com/djdevMoo/snag/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/license-MIT-87867F" alt="MIT license" />
  <img src="https://img.shields.io/badge/Tauri-2-87867F?logo=tauri&logoColor=white" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/engine-yt--dlp-87867F" alt="Powered by yt-dlp" />
</p>

<p align="center">
  <img src="docs/screenshot.png" width="760" alt="Snag downloading two videos, with the link box at the top and progress bars below" />
</p>

## Features

- **Paste and go.** Paste one link or several, drop them on the window, or press Ctrl+V anywhere. Works with YouTube and [1,800+ other sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md).
- **Playlists and channels** become one row per video, saved together in a folder named after the playlist.
- **Video** as MP4 (plays everywhere) or MKV, from 360p up to 4K. **Audio** as MP3 or M4A.
- **A real queue.** Live speed and time left, 1–6 downloads at once, cancel and retry. It stays fast with thousands of items.
- **Tidy files.** Cover art, tags and chapters are embedded. English subtitles are optional.
- **Skip the ads read.** Optionally cut sponsor segments with [SponsorBlock](https://sponsor.ajay.app).
- **Signed-in videos.** Use your browser's cookies for age-restricted or members-only videos.
- **Auto-add copied links.** Copy a link anywhere and Snag starts downloading it.
- **History** you can search, with Play and Show in folder buttons.
- **Light and dark themes**, following Windows by default.
- **Everything included.** yt-dlp, FFmpeg and Deno ship inside the installer. Update the engine from Settings when a site changes.

## Install

Download `Snag_x.y.z_x64-setup.exe` from [Releases](../../releases) and run it. It installs for your user only, so it doesn't need admin rights.

> Windows may say it can't verify the publisher, because Snag isn't code-signed yet. Choose **More info → Run anyway**. On PCs with Smart App Control turned on, unsigned apps can't run at all.

## Build from source

You need [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for Windows.

```powershell
npm install
npm run fetch-tools      # downloads yt-dlp, FFmpeg (LGPL) and Deno into src-tauri/bin
npm run tauri dev        # run with live reload
npm run tauri build      # build the installer
```

The installer ends up in `src-tauri/target/release/bundle/nsis/`.

Tip: if the build fails with `LNK1104` because the path is too long, set `CARGO_TARGET_DIR` to a short folder such as `C:\snag-target`.

### Releasing

Push a tag like `v0.2.0`. GitHub Actions builds the installer and attaches it to a draft release for you to review and publish.

## How it works

```
React interface  ──invoke──▶  Rust backend  ──spawns──▶  yt-dlp.exe ──▶ ffmpeg.exe / deno.exe
       ▲                            │
       └──────── job events ◀───────┘  (progress parsed from yt-dlp's output templates)
```

- `src/`: the interface (React, TypeScript, Zustand). `lib/store.ts` holds the queue and scheduling.
- `src-tauri/src/lib.rs`: the commands the interface calls, plus process management. Cancelling kills the whole process tree, including FFmpeg.
- `src-tauri/src/ytdlp.rs`: finding the tools, building yt-dlp arguments, and reading its JSON, with unit tests.

Settings and history stay on your computer. Snag has no accounts, analytics or telemetry. It only connects to the sites you download from, plus SponsorBlock if you turn that on.

## Responsible use

Snag is a general-purpose tool. Only download content you own, that's openly licensed, or that you otherwise have the right to save, and follow each site's terms.

## License

MIT. Bundled tools keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
