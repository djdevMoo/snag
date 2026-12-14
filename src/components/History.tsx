import { ask } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Play, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { backend } from "../lib/backend";
import { useStore } from "../lib/store";
import { Thumb } from "./Downloads";

const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function History() {
  const history = useStore((s) => s.history);
  const removeHistory = useStore((s) => s.removeHistory);
  const clearHistory = useStore((s) => s.clearHistory);
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState<Set<string>>(new Set());

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? history.filter((h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)) : history;
    return list.slice(0, 300);
  }, [history, query]);

  useEffect(() => {
    const paths = items.map((h) => h.path);
    backend.pathsExist(paths).then((exists) => setMissing(new Set(paths.filter((_, i) => !exists[i]))));
  }, [items]);

  const confirmClear = async () => {
    if (await ask("Your files stay where they are.", { title: "Clear your download history?", kind: "warning", okLabel: "Clear history" })) {
      clearHistory();
    }
  };

  if (!history.length) {
    return (
      <div className="empty">
        <h2>Nothing saved yet</h2>
        <p>Your finished downloads will show up here, so you can find them again.</p>
      </div>
    );
  }

  return (
    <>
      <div className="list-head">
        <label className="search">
          <Search size={15} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your downloads" spellCheck={false} />
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={confirmClear}>
          Clear history
        </button>
      </div>
      <div className="list">
        {items.map((h) => {
          const gone = missing.has(h.path);
          return (
            <div className="row" key={h.id}>
              <Thumb src={h.thumbnail} audio={/MP3|M4A/.test(h.label)} />
              <div style={{ minWidth: 0 }}>
                <div className="row-title" title={h.title}>
                  {h.title}
                </div>
                <div className="row-meta">
                  <span className="fmt">{h.label}</span>
                  <span>·</span>
                  {gone ? <span className="missing">File moved or deleted</span> : <span>{dateFmt.format(h.date)}</span>}
                </div>
              </div>
              <div className="row-actions">
                {!gone && (
                  <>
                    <button className="icon-btn" title="Play" aria-label="Play" onClick={() => backend.open(h.path)}>
                      <Play size={16} />
                    </button>
                    <button className="icon-btn" title="Show in folder" aria-label="Show in folder" onClick={() => backend.reveal(h.path)}>
                      <FolderOpen size={16} />
                    </button>
                  </>
                )}
                <button className="icon-btn" title="Remove from history" aria-label="Remove from history" onClick={() => removeHistory(h.id)}>
                  <X size={16} />
                </button>
              </div>
            </div>
          );
        })}
        {!items.length && <div className="empty" style={{ paddingTop: 40 }}>No downloads match “{query}”.</div>}
      </div>
    </>
  );
}
