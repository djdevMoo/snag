import { open } from "@tauri-apps/plugin-dialog";
import { ArrowDown, Check, ChevronDown, Folder, SlidersHorizontal } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AUDIO_QUALITIES, extractUrls, isAudio, presetLabel, VIDEO_QUALITIES } from "../lib/format";
import { useStore } from "../lib/store";
import type { Format } from "../lib/types";
import { Popover, Segmented, shortPath, ToggleRow } from "./ui";

export function Composer() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const addUrls = useStore((s) => s.addUrls);
  const notice = useStore((s) => s.notice);
  const notify = useStore((s) => s.notify);
  const env = useStore((s) => s.env);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  const audio = isAudio(settings.format);
  const quality = audio ? settings.audioQuality : settings.videoQuality;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => notify(null), 5000);
    return () => clearTimeout(t);
  }, [notice, notify]);

  const submit = () => {
    const urls = extractUrls(text);
    if (!urls.length) {
      setError(text.trim() ? "That doesn't look like a link. Links start with http." : "Paste a link first.");
      ref.current?.focus();
      return;
    }
    addUrls(urls);
    setText("");
    setError(null);
  };

  const chooseFolder = async () => {
    const dir = await open({ directory: true, defaultPath: settings.outDir || undefined, title: "Save downloads to" });
    if (typeof dir === "string") setSettings({ outDir: dir });
  };

  const missing =
    env && !env.ytdlpVersion
      ? "The download engine is missing, so nothing can download. Reinstall Snag."
      : env && !env.ffmpeg
        ? "FFmpeg is missing, so videos can't be merged or converted."
        : null;

  const line = error ?? missing ?? notice;

  return (
    <div>
      <div className="composer" onClick={(e) => e.target === e.currentTarget && ref.current?.focus()}>
        <textarea
          ref={ref}
          rows={1}
          value={text}
          autoFocus
          spellCheck={false}
          placeholder="Paste a link, a playlist, or several at once"
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-bar">
          <Popover
            className="chip filled"
            title="Format and quality"
            button={
              <>
                {presetLabel({ format: settings.format, quality })}
                <ChevronDown size={14} />
              </>
            }
          >
            {(close) => (
              <div style={{ width: 260 }}>
                <div className="pop-label">Video</div>
                <Segmented<Format>
                  value={audio ? ("" as Format) : settings.format}
                  onChange={(format) => setSettings({ format })}
                  options={[
                    { value: "mp4", label: "MP4" },
                    { value: "mkv", label: "MKV" },
                  ]}
                />
                <div className="pop-label">Audio only</div>
                <Segmented<Format>
                  value={audio ? settings.format : ("" as Format)}
                  onChange={(format) => setSettings({ format })}
                  options={[
                    { value: "mp3", label: "MP3" },
                    { value: "m4a", label: "M4A" },
                  ]}
                />
                <div className="pop-sep" />
                <div className="pop-label">Quality</div>
                {(audio ? AUDIO_QUALITIES : VIDEO_QUALITIES).map((q) => (
                  <button
                    key={q.value}
                    type="button"
                    className="pop-item"
                    onClick={() => {
                      setSettings(audio ? { audioQuality: q.value } : { videoQuality: q.value });
                      close();
                    }}
                  >
                    <span className="check">{q.value === quality && <Check size={15} />}</span>
                    {q.label}
                    {q.value === "best" && <span className="hint">{audio ? "original" : "largest file"}</span>}
                  </button>
                ))}
              </div>
            )}
          </Popover>

          <Popover
            title="Download options"
            button={
              <>
                <SlidersHorizontal size={14} />
                Options
              </>
            }
          >
            {() => (
              <div style={{ width: 300 }}>
                <ToggleRow title="Embed thumbnail" sub="Cover art in the file" on={settings.thumbnail} onChange={(thumbnail) => setSettings({ thumbnail })} />
                <ToggleRow title="Tags and chapters" sub="Title, artist, date, chapters" on={settings.metadata} onChange={(metadata) => setSettings({ metadata })} />
                <ToggleRow
                  title="English subtitles"
                  sub={audio ? "Video formats only" : "When the video has them"}
                  on={settings.subtitles}
                  disabled={audio}
                  onChange={(subtitles) => setSettings({ subtitles })}
                />
                <ToggleRow title="Cut sponsor segments" sub="Uses SponsorBlock" on={settings.sponsorblock} onChange={(sponsorblock) => setSettings({ sponsorblock })} />
                <ToggleRow title="Whole playlists" sub="When a video link is part of one" on={settings.playlists} onChange={(playlists) => setSettings({ playlists })} />
              </div>
            )}
          </Popover>

          <button type="button" className="chip" title={`Save to ${settings.outDir}\nClick to change`} onClick={chooseFolder}>
            <Folder size={14} />
            <span className="truncate">{shortPath(settings.outDir || "Downloads")}</span>
          </button>

          <span style={{ flex: 1 }} />
          <button type="button" className={`send ${text.trim() ? "" : "idle"}`} title="Download (Enter)" aria-label="Download" onClick={submit}>
            <ArrowDown size={18} strokeWidth={2.25} />
          </button>
        </div>
      </div>
      <div className={`notice ${error || missing ? "error" : ""}`}>{line}</div>
    </div>
  );
}
