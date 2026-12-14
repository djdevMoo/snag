//! Snag backend: runs yt-dlp as a child process per download and streams
//! structured progress events to the window.

mod ytdlp;

use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::mpsc;
use ytdlp::{JobSpec, Tools};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Default)]
struct AppState {
    tools: Mutex<Tools>,
    pids: Mutex<HashMap<u64, u32>>,
    cancelled: Mutex<HashSet<u64>>,
}

#[derive(Serialize, Clone)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum JobEvent {
    Info {
        id: u64,
        title: String,
        thumbnail: Option<String>,
        video_id: Option<String>,
        extractor: Option<String>,
    },
    Progress {
        id: u64,
        fraction: f64,
        downloaded: Option<f64>,
        total: Option<f64>,
        speed: Option<f64>,
        eta: Option<f64>,
        stream: Option<String>,
        part: usize,
        parts: usize,
    },
    Stage {
        id: u64,
        stage: String,
    },
    Done {
        id: u64,
        path: Option<String>,
    },
    Failed {
        id: u64,
        message: String,
    },
    Cancelled {
        id: u64,
    },
}

fn emit(app: &AppHandle, ev: JobEvent) {
    let _ = app.emit("job-event", ev);
}

fn command(program: &Path) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(program);
    cmd.env("PYTHONIOENCODING", "utf-8")
        .env("PYTHONUTF8", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("kill")
            .arg(pid.to_string())
            .status();
    }
}

fn tools(state: &State<'_, AppState>) -> Tools {
    state.tools.lock().unwrap().clone()
}

fn opt_num(s: &str) -> Option<f64> {
    s.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn clean_error(line: &str) -> String {
    line.trim_start_matches("ERROR:").trim().to_string()
}

// ------------------------------------------------------------------ commands

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EnvInfo {
    ytdlp_version: Option<String>,
    ytdlp_path: Option<String>,
    ffmpeg: bool,
    deno: bool,
}

#[tauri::command]
async fn get_environment(app: AppHandle, state: State<'_, AppState>) -> Result<EnvInfo, String> {
    let t = Tools::discover(&app);
    *state.tools.lock().unwrap() = t.clone();
    let mut version = None;
    if let Some(p) = &t.ytdlp
        && let Ok(out) = command(p).arg("--version").output().await
    {
        let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !v.is_empty() {
            version = Some(v);
        }
    }
    Ok(EnvInfo {
        ytdlp_version: version,
        ytdlp_path: t.ytdlp.as_ref().map(|p| p.display().to_string()),
        ffmpeg: t.ffmpeg.is_some(),
        deno: t.deno.is_some(),
    })
}

/// Look at a link without downloading. Playlists and channels come back as a
/// flat list of entries so each video can be queued separately.
#[tauri::command]
async fn resolve(
    state: State<'_, AppState>,
    url: String,
    cookies: String,
) -> Result<Value, String> {
    let t = tools(&state);
    let ytdlp = t
        .ytdlp
        .clone()
        .ok_or("The download engine (yt-dlp) is missing.")?;
    let out = command(&ytdlp)
        .args(ytdlp::resolve_args(&t, &cookies))
        .arg("--")
        .arg(&url)
        .output()
        .await
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let line = err
            .lines()
            .rev()
            .find(|l| l.starts_with("ERROR"))
            .unwrap_or("Couldn't read that link.");
        return Err(clean_error(line));
    }
    let info: Value = serde_json::from_slice(&out.stdout).map_err(|e| e.to_string())?;
    Ok(ytdlp::summarize(&info))
}

#[tauri::command]
async fn start_job(
    app: AppHandle,
    state: State<'_, AppState>,
    spec: JobSpec,
) -> Result<(), String> {
    let t = tools(&state);
    let ytdlp = t
        .ytdlp
        .clone()
        .ok_or("The download engine (yt-dlp) is missing.")?;
    let id = spec.id;
    state.cancelled.lock().unwrap().remove(&id);
    let mut child = command(&ytdlp)
        .args(ytdlp::job_args(&spec, &t))
        .arg("--")
        .arg(&spec.url)
        .spawn()
        .map_err(|e| format!("Couldn't start yt-dlp: {e}"))?;
    let pid = child.id().unwrap_or_default();
    state.pids.lock().unwrap().insert(id, pid);

    let (tx, mut rx) = mpsc::unbounded_channel::<(bool, String)>();
    for (is_err, stream) in [
        (
            false,
            child
                .stdout
                .take()
                .map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>),
        ),
        (
            true,
            child
                .stderr
                .take()
                .map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>),
        ),
    ] {
        if let Some(stream) = stream {
            let tx = tx.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(stream).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = tx.send((is_err, line));
                }
            });
        }
    }
    drop(tx);

    tauri::async_runtime::spawn(async move {
        let (mut part, mut parts) = (0usize, 1usize);
        let mut last_emit = Instant::now() - Duration::from_secs(1);
        let mut final_path: Option<String> = None;
        let mut errors: Vec<String> = Vec::new();

        while let Some((is_err, line)) = rx.recv().await {
            if let Some(json) = line.strip_prefix("SNAGI ") {
                if let Ok(v) = serde_json::from_str::<Value>(json) {
                    let s = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_string);
                    parts = s("format_id")
                        .map(|f| f.split('+').count())
                        .unwrap_or(1)
                        .max(1);
                    part = 0;
                    emit(
                        &app,
                        JobEvent::Info {
                            id,
                            title: s("title").unwrap_or_default(),
                            thumbnail: s("thumbnail"),
                            video_id: s("id"),
                            extractor: s("extractor_key"),
                        },
                    );
                }
            } else if let Some(rest) = line.strip_prefix("SNAGP|") {
                let f: Vec<&str> = rest.split('|').collect();
                if f.len() < 9 {
                    continue;
                }
                let (status, done, total) = (f[0], opt_num(f[1]), opt_num(f[2]).or(opt_num(f[3])));
                let stream =
                    (parts > 1).then(|| if f[8] == "none" { "audio" } else { "video" }.to_string());
                if status == "finished" {
                    part = (part + 1).min(parts);
                    emit(
                        &app,
                        JobEvent::Progress {
                            id,
                            fraction: part as f64 / parts as f64,
                            downloaded: done,
                            total,
                            speed: None,
                            eta: None,
                            stream,
                            part,
                            parts,
                        },
                    );
                    continue;
                }
                if last_emit.elapsed() < Duration::from_millis(150) {
                    continue;
                }
                last_emit = Instant::now();
                let frac = match (done, total, opt_num(f[6]), opt_num(f[7])) {
                    (Some(d), Some(t), _, _) if t > 0.0 => (d / t).min(1.0),
                    (_, _, Some(i), Some(c)) if c > 0.0 => (i / c).min(1.0),
                    _ => 0.0,
                };
                emit(
                    &app,
                    JobEvent::Progress {
                        id,
                        fraction: ((part as f64 + frac) / parts as f64).min(1.0),
                        downloaded: done,
                        total,
                        speed: opt_num(f[4]),
                        eta: opt_num(f[5]),
                        stream,
                        part: (part + 1).min(parts),
                        parts,
                    },
                );
            } else if let Some(rest) = line.strip_prefix("SNAGPP|") {
                let mut it = rest.splitn(2, '|');
                if let (Some("started"), Some(pp)) = (it.next(), it.next()) {
                    emit(
                        &app,
                        JobEvent::Stage {
                            id,
                            stage: pp.to_string(),
                        },
                    );
                }
            } else if let Some(json) = line.strip_prefix("SNAGF ") {
                final_path = serde_json::from_str::<String>(json).ok();
            } else if is_err && line.starts_with("ERROR") {
                errors.push(clean_error(&line));
            }
        }

        let status = child.wait().await;
        let state = app.state::<AppState>();
        {
            // If the job was retried, a newer process owns this id now; stay quiet.
            let mut pids = state.pids.lock().unwrap();
            if pids.get(&id) != Some(&pid) {
                return;
            }
            pids.remove(&id);
        }
        let was_cancelled = state.cancelled.lock().unwrap().remove(&id);
        let ev = if was_cancelled {
            JobEvent::Cancelled { id }
        } else if matches!(&status, Ok(s) if s.success()) {
            JobEvent::Done {
                id,
                path: final_path,
            }
        } else {
            let message = errors.pop().unwrap_or_else(|| match status {
                Ok(s) => format!(
                    "yt-dlp stopped unexpectedly (exit code {}).",
                    s.code().unwrap_or(-1)
                ),
                Err(e) => e.to_string(),
            });
            JobEvent::Failed { id, message }
        };
        emit(&app, ev);
    });
    Ok(())
}

#[tauri::command]
fn cancel_job(state: State<'_, AppState>, id: u64) {
    let pid = state.pids.lock().unwrap().get(&id).copied();
    if let Some(pid) = pid {
        state.cancelled.lock().unwrap().insert(id);
        kill_tree(pid);
    }
}

#[tauri::command]
async fn update_engine(state: State<'_, AppState>) -> Result<String, String> {
    let ytdlp = tools(&state)
        .ytdlp
        .ok_or("The download engine (yt-dlp) is missing.")?;
    let out = command(&ytdlp)
        .arg("-U")
        .output()
        .await
        .map_err(|e| e.to_string())?;
    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    Ok(text.trim().to_string())
}

#[tauri::command]
fn paths_exist(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|p| Path::new(p).exists()).collect()
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if p.exists() {
        tauri_plugin_opener::reveal_item_in_dir(&p).map_err(|e| e.to_string())
    } else {
        let dir = p.parent().map(Path::to_path_buf).unwrap_or(p);
        tauri_plugin_opener::open_path(dir.display().to_string(), None::<&str>)
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            let t = Tools::discover(app.handle());
            *app.state::<AppState>().tools.lock().unwrap() = t;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_environment,
            resolve,
            start_job,
            cancel_job,
            update_engine,
            paths_exist,
            open_path,
            reveal_path,
            open_folder
        ])
        .build(tauri::generate_context!())
        .expect("error while building Snag")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                let pids: Vec<u32> = app
                    .state::<AppState>()
                    .pids
                    .lock()
                    .unwrap()
                    .values()
                    .copied()
                    .collect();
                for pid in pids {
                    kill_tree(pid);
                }
            }
        });
}
