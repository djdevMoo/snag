# Contributing to Snag

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Getting set up

1. Install [Node.js](https://nodejs.org) 20+, [Rust](https://rustup.rs), and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for Windows.
2. Run these from the repository root:

   ```powershell
   npm install
   npm run fetch-tools
   npm run tauri dev
   ```

`fetch-tools` downloads yt-dlp, FFmpeg and Deno into `src-tauri/bin`. Those files are never committed.

## Where things live

| Path | What it does |
|---|---|
| `src/lib/store.ts` | The queue: adding links, scheduling downloads, cancel and retry, history |
| `src/lib/format.ts` | Labels, status lines, friendly error messages, link helpers |
| `src/components/` | The interface: link box, download list, history, settings |
| `src/styles.css` | The whole look, including the light and dark palettes |
| `src-tauri/src/lib.rs` | Commands the interface calls, and running and stopping yt-dlp |
| `src-tauri/src/ytdlp.rs` | Finding the tools, building yt-dlp arguments, and reading its JSON |

## Before you open a pull request

```powershell
npm run typecheck
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

CI runs the same checks.

## Style

- Keep the interface calm: one accent color, plenty of space, and no more controls than the task needs.
- Write interface text in sentence case and plain words. Error messages say what happened and what to do next.
- New yt-dlp options go in `ytdlp.rs`, with a unit test.
