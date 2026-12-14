# Bundled tools

The installer ships these programs from this folder. They aren't checked into git.

| File | Project | License |
|---|---|---|
| `yt-dlp.exe` | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Unlicense |
| `ffmpeg.exe`, `ffprobe.exe` | [FFmpeg](https://ffmpeg.org), LGPL build from [yt-dlp/FFmpeg-Builds](https://github.com/yt-dlp/FFmpeg-Builds) | LGPL 2.1+ |
| `deno.exe` | [Deno](https://github.com/denoland/deno) | MIT |

To fill it, run `scripts/fetch-tools.ps1` from the repository root. The release workflow does this for you.

During development you can instead point Snag at another folder with the `SNAG_BIN_DIR` environment variable. If a tool isn't in either place, Snag looks on your `PATH`.
