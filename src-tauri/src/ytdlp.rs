//! Everything that knows about yt-dlp's command line: finding the tools,
//! building arguments, and reading its JSON.

use serde::Deserialize;
use serde_json::{Value, json};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Clone, Default)]
pub struct Tools {
    pub ytdlp: Option<PathBuf>,
    pub ffmpeg: Option<PathBuf>,
    pub deno: Option<PathBuf>,
}

impl Tools {
    /// Bundled binaries win; then `SNAG_BIN_DIR`; then whatever is on PATH.
    pub fn discover(app: &AppHandle) -> Self {
        let mut dirs: Vec<PathBuf> = Vec::new();
        if let Ok(d) = std::env::var("SNAG_BIN_DIR") {
            dirs.push(PathBuf::from(d));
        }
        if let Ok(r) = app.path().resource_dir() {
            dirs.push(r.join("bin"));
        }
        if let Some(d) = std::env::current_exe()
            .ok()
            .and_then(|e| e.parent().map(|p| p.join("bin")))
        {
            dirs.push(d);
        }
        let find = |name: &str| -> Option<PathBuf> {
            let file = format!("{name}{}", std::env::consts::EXE_SUFFIX);
            dirs.iter()
                .map(|d| d.join(&file))
                .find(|p| p.is_file())
                .or_else(|| which::which(name).ok())
        };
        Tools {
            ytdlp: find("yt-dlp"),
            ffmpeg: find("ffmpeg"),
            deno: find("deno"),
        }
    }

    fn common_args(&self, args: &mut Vec<String>) {
        args.push("--ignore-config".into());
        if let Some(dir) = self.ffmpeg.as_ref().and_then(|f| f.parent()) {
            args.extend(["--ffmpeg-location".into(), dir.display().to_string()]);
        }
        if let Some(deno) = &self.deno {
            args.extend(["--js-runtimes".into(), format!("deno:{}", deno.display())]);
        }
    }
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct JobSpec {
    pub id: u64,
    pub url: String,
    pub format: String,  // mp4 | mkv | mp3 | m4a
    pub quality: String, // best | 2160 | 1440 | ... | 320 | 192 ...
    pub thumbnail: bool,
    pub metadata: bool,
    pub subtitles: bool,
    pub sponsorblock: bool,
    pub playlists: bool,
    pub cookies: String,
    pub out_dir: String,
    pub subdir: Option<String>,
}

fn sanitize_dir(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if "<>:\"/\\|?*".contains(c) || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches(['.', ' ']);
    trimmed
        .chars()
        .take(80)
        .collect::<String>()
        .trim()
        .to_string()
}

fn cookie_args(cookies: &str, args: &mut Vec<String>) {
    if !cookies.is_empty() && cookies != "none" {
        args.extend(["--cookies-from-browser".into(), cookies.to_lowercase()]);
    }
}

pub fn job_args(s: &JobSpec, t: &Tools) -> Vec<String> {
    let mut a: Vec<String> = Vec::new();
    t.common_args(&mut a);
    let name = "%(title).150B [%(id)s].%(ext)s";
    let template = match s.subdir.as_deref().map(sanitize_dir) {
        Some(d) if !d.is_empty() => format!("{d}/{name}"),
        _ => name.to_string(),
    };
    let push = |a: &mut Vec<String>, items: &[&str]| a.extend(items.iter().map(|s| s.to_string()));
    a.extend(["-P".into(), s.out_dir.clone(), "-o".into(), template]);
    push(
        &mut a,
        &[
            if s.playlists {
                "--yes-playlist"
            } else {
                "--no-playlist"
            },
            "--no-mtime",
            "--windows-filenames",
            "--concurrent-fragments",
            "4",
            "--retries",
            "10",
            "--fragment-retries",
            "10",
        ],
    );

    match s.format.as_str() {
        "mp3" | "m4a" => {
            let q = if s.quality == "best" {
                "0".to_string()
            } else {
                format!("{}K", s.quality)
            };
            push(
                &mut a,
                &[
                    "-f",
                    "ba/b",
                    "-x",
                    "--audio-format",
                    &s.format,
                    "--audio-quality",
                    &q,
                ],
            );
        }
        container => {
            let mut sort = if s.quality == "best" {
                "res".to_string()
            } else {
                format!("res:{}", s.quality)
            };
            if container == "mp4" {
                sort.push_str(",ext:mp4:m4a");
            }
            let merge = if container == "mkv" { "mkv" } else { "mp4" };
            push(
                &mut a,
                &[
                    "-f",
                    "bv*+ba/b",
                    "-S",
                    &sort,
                    "--merge-output-format",
                    merge,
                    "--embed-chapters",
                ],
            );
            if s.subtitles {
                push(
                    &mut a,
                    &["--write-subs", "--sub-langs", "en.*,en", "--embed-subs"],
                );
            }
        }
    }
    if s.thumbnail {
        a.push("--embed-thumbnail".into());
    }
    if s.metadata {
        a.push("--embed-metadata".into());
    }
    if s.sponsorblock {
        push(
            &mut a,
            &["--sponsorblock-remove", "sponsor,selfpromo,interaction"],
        );
    }
    cookie_args(&s.cookies, &mut a);

    // Machine-readable output that lib.rs parses.
    push(
        &mut a,
        &[
            "--newline",
            "--progress",
            "--no-simulate",
            "--color",
            "never",
            "--print",
            "video:SNAGI %(.{title,id,thumbnail,extractor_key,format_id})j",
            "--print",
            "after_move:SNAGF %(filepath)j",
            "--progress-template",
            "download:SNAGP|%(progress.status)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s|%(progress.fragment_index)s|%(progress.fragment_count)s|%(info.vcodec)s",
            "--progress-template",
            "postprocess:SNAGPP|%(progress.status)s|%(progress.postprocessor)s",
        ],
    );
    a
}

pub fn resolve_args(t: &Tools, cookies: &str) -> Vec<String> {
    let mut a = Vec::new();
    t.common_args(&mut a);
    a.extend([
        "--flat-playlist".into(),
        "-J".into(),
        "--yes-playlist".into(),
    ]);
    cookie_args(cookies, &mut a);
    a
}

fn pick_thumb(e: &Value) -> Option<String> {
    let thumbs = e.get("thumbnails").and_then(Value::as_array);
    if let Some(list) = thumbs {
        let mut urls = list
            .iter()
            .filter_map(|t| t.get("url").and_then(Value::as_str));
        if let Some(u) = urls
            .clone()
            .find(|u| u.contains("mqdefault") || u.contains("hqdefault"))
        {
            return Some(u.to_string());
        }
        if let Some(u) = urls.next_back() {
            return Some(u.to_string());
        }
    }
    e.get("thumbnail")
        .and_then(Value::as_str)
        .map(str::to_string)
}

/// Reduce `yt-dlp -J --flat-playlist` output to what the queue needs.
pub fn summarize(info: &Value) -> Value {
    let title = info
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("Playlist");
    let is_list = matches!(
        info.get("_type").and_then(Value::as_str),
        Some("playlist" | "multi_video")
    );
    if !is_list {
        return json!({ "kind": "single", "title": title, "thumbnail": pick_thumb(info) });
    }
    let entries: Vec<Value> = info
        .get("entries")
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter(|e| !e.is_null())
                .filter_map(|e| {
                    let url = e
                        .get("webpage_url")
                        .or_else(|| e.get("url"))
                        .and_then(Value::as_str)?;
                    Some(json!({
                        "url": url,
                        "title": e.get("title").and_then(Value::as_str).unwrap_or(""),
                        "thumbnail": pick_thumb(e),
                    }))
                })
                .collect()
        })
        .unwrap_or_default();
    json!({ "kind": "playlist", "title": title, "entries": entries })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(format: &str, quality: &str) -> JobSpec {
        JobSpec {
            id: 1,
            url: "https://example.com/v".into(),
            format: format.into(),
            quality: quality.into(),
            thumbnail: true,
            metadata: true,
            subtitles: true,
            sponsorblock: false,
            playlists: false,
            cookies: "none".into(),
            out_dir: "C:\\Downloads".into(),
            subdir: None,
        }
    }

    fn has_pair(args: &[String], flag: &str, value: &str) -> bool {
        args.windows(2).any(|w| w[0] == flag && w[1] == value)
    }

    #[test]
    fn mp4_prefers_compatible_streams_at_chosen_height() {
        let a = job_args(&spec("mp4", "1080"), &Tools::default());
        assert!(has_pair(&a, "-S", "res:1080,ext:mp4:m4a"));
        assert!(has_pair(&a, "--merge-output-format", "mp4"));
        assert!(a.contains(&"--embed-subs".to_string()));
        assert!(a.contains(&"--no-playlist".to_string()));
    }

    #[test]
    fn mp3_extracts_audio_and_skips_video_options() {
        let a = job_args(&spec("mp3", "192"), &Tools::default());
        assert!(has_pair(&a, "--audio-format", "mp3"));
        assert!(has_pair(&a, "--audio-quality", "192K"));
        assert!(!a.contains(&"--embed-subs".to_string()));
    }

    #[test]
    fn best_audio_uses_top_quality() {
        let a = job_args(&spec("m4a", "best"), &Tools::default());
        assert!(has_pair(&a, "--audio-quality", "0"));
    }

    #[test]
    fn cookies_only_when_a_browser_is_chosen() {
        let mut s = spec("mp4", "best");
        assert!(!job_args(&s, &Tools::default()).contains(&"--cookies-from-browser".to_string()));
        s.cookies = "Firefox".into();
        assert!(has_pair(
            &job_args(&s, &Tools::default()),
            "--cookies-from-browser",
            "firefox"
        ));
    }

    #[test]
    fn playlist_folder_names_are_safe() {
        assert_eq!(sanitize_dir("Mix: best/worst?"), "Mix_ best_worst_");
        assert_eq!(sanitize_dir("  trailing dots... "), "trailing dots");
        let mut s = spec("mp4", "best");
        s.subdir = Some("A/B".into());
        assert!(has_pair(
            &job_args(&s, &Tools::default()),
            "-o",
            "A_B/%(title).150B [%(id)s].%(ext)s"
        ));
    }

    #[test]
    fn summarize_flattens_playlists() {
        let info = json!({
            "_type": "playlist",
            "title": "Trip",
            "entries": [
                { "url": "https://youtu.be/a", "title": "One", "thumbnails": [{ "url": "https://i.ytimg.com/vi/a/hqdefault.jpg" }] },
                null,
                { "title": "no url" }
            ]
        });
        let out = summarize(&info);
        assert_eq!(out["kind"], "playlist");
        assert_eq!(out["entries"].as_array().unwrap().len(), 1);
        assert_eq!(
            out["entries"][0]["thumbnail"],
            "https://i.ytimg.com/vi/a/hqdefault.jpg"
        );
    }

    #[test]
    fn summarize_single_video() {
        let out = summarize(&json!({ "title": "Solo", "thumbnail": "t.jpg" }));
        assert_eq!(out["kind"], "single");
        assert_eq!(out["title"], "Solo");
    }
}
