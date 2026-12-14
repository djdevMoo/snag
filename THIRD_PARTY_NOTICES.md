# Third-party software

Snag's own code is MIT licensed (see `LICENSE`). The installer also ships these separate programs unchanged. Each keeps its own license.

## yt-dlp

- Source: https://github.com/yt-dlp/yt-dlp
- License: [The Unlicense](https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE) (public domain)
- Used as `bin/yt-dlp.exe`, run as a separate process.

## FFmpeg

- Source: https://ffmpeg.org, built by https://github.com/BtbN/FFmpeg-Builds
- License: [GNU LGPL 2.1 or later](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html). Snag uses the LGPL build, which leaves out GPL-only parts.
- Used as `bin/ffmpeg.exe` and `bin/ffprobe.exe`, run as separate processes. The license text ships as `bin/FFMPEG-LICENSE.txt`.
- You can replace these files with any other FFmpeg build. Source code for the exact build is linked from the BtbN release page.

## Deno

- Source: https://github.com/denoland/deno
- License: [MIT](https://github.com/denoland/deno/blob/main/LICENSE.md)
- Used as `bin/deno.exe`. yt-dlp runs it to solve YouTube's JavaScript checks.

## Libraries in the app

Snag's interface and backend use open-source libraries under permissive licenses (MIT, Apache 2.0, ISC, or OFL for the Source Serif 4 font), including Tauri, React, Zustand, TanStack Virtual, and Lucide icons. See `package.json` and `src-tauri/Cargo.toml` for the full lists.
