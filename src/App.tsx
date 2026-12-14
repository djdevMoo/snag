import { listen } from "@tauri-apps/api/event";
import { downloadDir, join } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { ask } from "@tauri-apps/plugin-dialog";
import { Settings as SettingsIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Composer } from "./components/Composer";
import { Downloads } from "./components/Downloads";
import { History } from "./components/History";
import { SettingsDialog } from "./components/SettingsDialog";
import { backend } from "./lib/backend";
import { extractUrls } from "./lib/format";
import { isActive, isFinished, useStore } from "./lib/store";
import type { JobEvent } from "./lib/types";

type Tab = "downloads" | "history";

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    getCurrentWindow().setTheme(theme === "system" ? null : theme).catch(() => {});
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}

export default function App() {
  const [tab, setTab] = useState<Tab>("downloads");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const pending = useStore((s) => s.jobs.filter((j) => !isFinished(j)).length);
  const clipboardOn = useStore((s) => s.settings.clipboard);
  const lastClip = useRef<string | null>(null);
  useTheme();

  // Startup: find the tools, pick a default folder, and listen for job events.
  useEffect(() => {
    const { setEnv, settings, setSettings } = useStore.getState();
    backend.environment().then(setEnv).catch(() => {});
    if (!settings.outDir) {
      downloadDir()
        .then((d) => join(d, "Snag"))
        .then((outDir) => setSettings({ outDir }));
    }
    const unlisten = listen<JobEvent>("job-event", (e) => useStore.getState().applyEvent(e.payload));
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  // Ask before quitting with downloads running.
  useEffect(() => {
    const win = getCurrentWindow();
    const unlisten = win.onCloseRequested(async (event) => {
      const running = useStore.getState().jobs.filter(isActive).length;
      if (!running) return;
      const quit = await ask("Partial downloads pick up where they left off next time.", {
        title: `Quit with ${running} ${running === 1 ? "download" : "downloads"} running?`,
        kind: "warning",
        okLabel: "Quit",
        cancelLabel: "Keep downloading",
      });
      if (!quit) event.preventDefault();
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  // Paste links anywhere, or drop them on the window.
  useEffect(() => {
    const add = (text: string) => {
      const urls = extractUrls(text);
      if (urls.length) {
        useStore.getState().addUrls(urls);
        setTab("downloads");
      }
      return urls.length > 0;
    };
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("textarea, input")) return;
      if (add(e.clipboardData?.getData("text") ?? "")) e.preventDefault();
    };
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const onLeave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const dt = e.dataTransfer;
      if (dt) add(dt.getData("text/uri-list") || dt.getData("text/plain") || dt.getData("text"));
    };
    document.addEventListener("paste", onPaste);
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("paste", onPaste);
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // Auto-add copied links. Whatever was on the clipboard when it was turned on is ignored.
  useEffect(() => {
    if (!clipboardOn) {
      lastClip.current = null;
      return;
    }
    let stopped = false;
    const tick = async () => {
      const text = ((await readText().catch(() => "")) ?? "").trim();
      if (stopped) return;
      if (lastClip.current === null) {
        lastClip.current = text;
      } else if (text !== lastClip.current) {
        lastClip.current = text;
        const urls = extractUrls(text);
        if (urls.length === 1 && urls[0] === text) {
          useStore.getState().addUrls(urls);
          setTab("downloads");
        }
      }
    };
    tick();
    const id = setInterval(tick, 1200);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [clipboardOn]);

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <h1>Snag</h1>
          <span>video and audio downloader</span>
        </div>
        <div className="header-spacer" />
        <div className="tabs" role="tablist">
          <button className="tab" role="tab" aria-selected={tab === "downloads"} onClick={() => setTab("downloads")}>
            Downloads{pending > 0 && <span className="count">{pending}</span>}
          </button>
          <button className="tab" role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>
            History
          </button>
        </div>
        <button className="icon-btn" title="Settings" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
          <SettingsIcon size={18} />
        </button>
      </header>

      <Composer />
      {tab === "downloads" ? <Downloads /> : <History />}

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {dragging && <div className="dropzone">Drop to download</div>}
    </div>
  );
}
