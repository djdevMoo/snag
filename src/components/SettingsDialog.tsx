import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { backend } from "../lib/backend";
import { useStore } from "../lib/store";
import type { Theme } from "../lib/types";
import { Segmented, ToggleRow } from "./ui";

const BROWSERS = ["none", "firefox", "chrome", "edge", "brave", "opera", "vivaldi"];
const label = (b: string) => (b === "none" ? "Don't use cookies" : b[0].toUpperCase() + b.slice(1));

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const env = useStore((s) => s.env);
  const setEnv = useStore((s) => s.setEnv);
  const [updating, setUpdating] = useState(false);
  const [log, setLog] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chooseFolder = async () => {
    const dir = await open({ directory: true, defaultPath: settings.outDir || undefined, title: "Save downloads to" });
    if (typeof dir === "string") setSettings({ outDir: dir });
  };

  const update = async () => {
    setUpdating(true);
    setLog(null);
    try {
      setLog(await backend.updateEngine());
      setEnv(await backend.environment());
    } catch (e) {
      setLog(String(e));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="dialog-head">
          <h2 id="settings-title">Settings</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="setting">
          <div className="text">
            <div className="title">Appearance</div>
          </div>
          <Segmented<Theme>
            value={settings.theme}
            onChange={(theme) => setSettings({ theme })}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </div>

        <div className="setting">
          <div className="text">
            <div className="title">Save downloads to</div>
            <div className="sub">{settings.outDir}</div>
          </div>
          <button className="btn" onClick={() => backend.openFolder(settings.outDir)}>
            Open
          </button>
          <button className="btn" onClick={chooseFolder}>
            Change
          </button>
        </div>

        <div className="setting">
          <div className="text">
            <div className="title">Downloads at once</div>
            <div className="sub">More is faster for playlists, but some sites slow you down.</div>
          </div>
          <Segmented<number>
            value={settings.parallel}
            onChange={(parallel) => setSettings({ parallel })}
            options={[1, 2, 3, 4, 6].map((n) => ({ value: n, label: String(n) }))}
          />
        </div>

        <div className="setting">
          <div className="text">
            <div className="title">Sign in with your browser</div>
            <div className="sub">For age-restricted or members-only videos. Firefox works best on Windows.</div>
          </div>
          <select className="select" value={settings.cookies} onChange={(e) => setSettings({ cookies: e.target.value })}>
            {BROWSERS.map((b) => (
              <option key={b} value={b}>
                {label(b)}
              </option>
            ))}
          </select>
        </div>

        <div className="setting" style={{ padding: "6px 0" }}>
          <div style={{ flex: 1, margin: "0 -10px" }}>
            <ToggleRow
              title="Auto-add copied links"
              sub="Copy a link anywhere and Snag starts downloading it."
              on={settings.clipboard}
              onChange={(clipboard) => setSettings({ clipboard })}
            />
          </div>
        </div>

        <div className="setting" style={{ flexWrap: "wrap" }}>
          <div className="text">
            <div className="title">Download engine</div>
            <div className="sub">
              yt-dlp {env?.ytdlpVersion ?? <span className="bad">missing</span>} · FFmpeg{" "}
              {env?.ffmpeg ? <span className="ok">ready</span> : <span className="bad">missing</span>} · Deno{" "}
              {env?.deno ? <span className="ok">ready</span> : <span className="bad">missing</span>}
            </div>
          </div>
          <button className="btn" onClick={update} disabled={updating}>
            {updating ? "Updating…" : "Update"}
          </button>
          {log && <div className="engine-log" style={{ flexBasis: "100%" }}>{log}</div>}
        </div>

        <div className="about">
          Snag 0.1.0 · MIT License · Sites change often, so update the engine if downloads stop working. Built on{" "}
          <a href="#" onClick={(e) => { e.preventDefault(); openUrl("https://github.com/yt-dlp/yt-dlp"); }}>yt-dlp</a>,{" "}
          <a href="#" onClick={(e) => { e.preventDefault(); openUrl("https://ffmpeg.org"); }}>FFmpeg</a>, and{" "}
          <a href="#" onClick={(e) => { e.preventDefault(); openUrl("https://deno.com"); }}>Deno</a>. Only download what you have the right to.
        </div>
      </div>
    </div>
  );
}
