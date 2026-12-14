import { useVirtualizer } from "@tanstack/react-virtual";
import { Check, ClipboardPaste, Film, FolderOpen, Music, MousePointer2, Play, RotateCw, Trash2, X } from "lucide-react";
import { memo, useRef, useState } from "react";
import { backend } from "../lib/backend";
import { displayUrl, isAudio, presetLabel, statusLine } from "../lib/format";
import { isActive, isFinished, useStore } from "../lib/store";
import type { Job } from "../lib/types";

export function Thumb({ src, audio }: { src?: string; audio?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="thumb">
      {src && !broken ? (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : audio ? (
        <Music size={20} />
      ) : (
        <Film size={20} />
      )}
    </div>
  );
}

const JobRow = memo(function JobRow({ job }: { job: Job }) {
  const { cancel, retry, remove } = useStore.getState();
  const busy = ["resolving", "starting", "processing"].includes(job.status);
  const showBar = busy || job.status === "downloading";
  const metaClass = job.status === "failed" ? "error" : job.status === "done" ? "done" : "";

  return (
    <div className="row">
      <Thumb src={job.thumbnail} audio={isAudio(job.preset.format)} />
      <div style={{ minWidth: 0 }}>
        <div className="row-title" title={job.title || job.url}>
          {job.title || <span style={{ color: "var(--text-2)" }}>{displayUrl(job.url)}</span>}
        </div>
        <div className={`row-meta ${metaClass}`} title={job.status === "failed" ? job.error : undefined}>
          {job.status === "done" && <Check size={13} />}
          <span className="fmt">{presetLabel(job.preset)}</span>
          <span>·</span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{statusLine(job)}</span>
        </div>
        <div className={`bar ${busy ? "busy" : ""}`} style={{ visibility: showBar ? "visible" : "hidden" }}>
          <div style={{ width: `${Math.round(job.fraction * 100)}%` }} />
        </div>
      </div>
      <div className="row-actions">
        {job.status === "done" && job.path && (
          <>
            <button className="icon-btn" title="Play" aria-label="Play" onClick={() => backend.open(job.path!)}>
              <Play size={16} />
            </button>
            <button className="icon-btn" title="Show in folder" aria-label="Show in folder" onClick={() => backend.reveal(job.path!)}>
              <FolderOpen size={16} />
            </button>
          </>
        )}
        {(job.status === "failed" || job.status === "cancelled") && (
          <>
            <button className="icon-btn" title="Retry" aria-label="Retry" onClick={() => retry(job.id)}>
              <RotateCw size={16} />
            </button>
            <button className="icon-btn" title="Remove" aria-label="Remove" onClick={() => remove(job.id)}>
              <Trash2 size={16} />
            </button>
          </>
        )}
        {!isFinished(job) && (
          <button className="icon-btn" title="Cancel" aria-label="Cancel" onClick={() => cancel(job.id)}>
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
});

function Summary({ jobs }: { jobs: Job[] }) {
  const count = (pred: (j: Job) => boolean) => jobs.filter(pred).length;
  const parts = [
    [count(isActive), "downloading"],
    [count((j) => j.status === "queued" || j.status === "resolving"), "waiting"],
    [count((j) => j.status === "done"), "saved"],
    [count((j) => j.status === "failed"), "failed"],
  ] as const;
  return <>{parts.filter(([n]) => n).map(([n, label]) => `${n} ${label}`).join(" · ")}</>;
}

export function Downloads() {
  const jobs = useStore((s) => s.jobs);
  const clearFinished = useStore((s) => s.clearFinished);
  const cancelAll = useStore((s) => s.cancelAll);
  const listRef = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: jobs.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => 84,
    overscan: 8,
  });

  if (!jobs.length) {
    return (
      <div className="empty">
        <h2>What would you like to save?</h2>
        <p>Paste a link from YouTube or 1,800+ other sites. Playlists and channels work too.</p>
        <div className="hints">
          <span>
            <MousePointer2 size={14} /> Drop links anywhere
          </span>
          <span>
            <ClipboardPaste size={14} /> Or press Ctrl+V
          </span>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="list-head">
        <div className="summary">
          <Summary jobs={jobs} />
        </div>
        {jobs.some(isFinished) && (
          <button className="btn ghost" onClick={clearFinished}>
            Clear finished
          </button>
        )}
        {jobs.some((j) => !isFinished(j)) && (
          <button className="btn ghost" onClick={cancelAll}>
            Cancel all
          </button>
        )}
      </div>
      <div className="list" ref={listRef}>
        <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
          {virtual.getVirtualItems().map((item) => {
            const job = jobs[item.index];
            return (
              <div key={job.id} style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)` }}>
                <JobRow job={job} />
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
