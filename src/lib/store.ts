import { create } from "zustand";
import { backend } from "./backend";
import { friendlyError, isAudio, isCollection, presetLabel, youtubeId, youtubeThumb } from "./format";
import type { EnvInfo, HistoryEntry, Job, JobEvent, Preset, Settings, Status } from "./types";

const SETTINGS_KEY = "snag.settings";
const HISTORY_KEY = "snag.history";
const HISTORY_LIMIT = 1000;

export const DEFAULT_SETTINGS: Settings = {
  format: "mp4",
  videoQuality: "1080",
  audioQuality: "best",
  thumbnail: true,
  metadata: true,
  subtitles: false,
  sponsorblock: false,
  playlists: true,
  cookies: "none",
  parallel: 2,
  clipboard: false,
  theme: "system",
  outDir: "",
};

const ACTIVE: Status[] = ["starting", "downloading", "processing"];
const FINISHED: Status[] = ["done", "failed", "cancelled"];
export const isActive = (j: Job) => ACTIVE.includes(j.status);
export const isFinished = (j: Job) => FINISHED.includes(j.status);

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

let nextId = Date.now();

function presetFrom(s: Settings): Preset {
  const audio = isAudio(s.format);
  return {
    format: s.format,
    quality: audio ? s.audioQuality : s.videoQuality,
    thumbnail: s.thumbnail,
    metadata: s.metadata,
    subtitles: s.subtitles && !audio,
    sponsorblock: s.sponsorblock,
    playlists: s.playlists,
    cookies: s.cookies,
    outDir: s.outDir,
  };
}

const newJob = (url: string, preset: Preset, extra: Partial<Job> = {}): Job => ({
  id: nextId++,
  url,
  title: "",
  status: "queued",
  preset,
  fraction: 0,
  ...extra,
});

interface Store {
  settings: Settings;
  jobs: Job[];
  history: HistoryEntry[];
  env: EnvInfo | null;
  notice: string | null;
  setSettings: (patch: Partial<Settings>) => void;
  setEnv: (env: EnvInfo) => void;
  notify: (text: string | null) => void;
  addUrls: (urls: string[]) => number;
  applyEvent: (ev: JobEvent) => void;
  cancel: (id: number) => void;
  cancelAll: () => void;
  retry: (id: number) => void;
  remove: (id: number) => void;
  clearFinished: () => void;
  removeHistory: (id: number) => void;
  clearHistory: () => void;
}

export const useStore = create<Store>((set, get) => {
  /** start_job calls still in flight. Cancelling waits for these so the process is registered first. */
  const launches = new Map<number, Promise<unknown>>();
  const stopProcess = (id: number) => {
    (launches.get(id) ?? Promise.resolve()).then(() => backend.cancel(id));
  };

  const patchJob = (id: number, patch: Partial<Job>) =>
    set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) }));

  /** Start queued jobs until the parallel limit is reached. */
  const pump = () => {
    const { jobs, settings } = get();
    let running = jobs.filter(isActive).length;
    const starting: Job[] = [];
    for (const j of jobs) {
      if (running >= settings.parallel) break;
      if (j.status === "queued") {
        starting.push(j);
        running++;
      }
    }
    if (!starting.length) return;
    const ids = new Set(starting.map((j) => j.id));
    set((s) => ({
      jobs: s.jobs.map((j) => (ids.has(j.id) ? { ...j, status: "starting", fraction: 0, error: undefined } : j)),
    }));
    for (const j of starting) {
      const launch = backend
        .start(j)
        .catch((err) => get().applyEvent({ kind: "failed", id: j.id, message: String(err) }))
        .finally(() => launches.delete(j.id));
      launches.set(j.id, launch);
    }
  };

  const resolve = async (job: Job) => {
    try {
      const r = await backend.resolve(job.url, job.preset.cookies);
      const current = get().jobs.find((j) => j.id === job.id);
      if (!current || current.status !== "resolving") return;
      if (r.kind === "single") {
        patchJob(job.id, { status: "queued", title: r.title, thumbnail: r.thumbnail ?? undefined });
      } else if (!r.entries.length) {
        patchJob(job.id, { status: "failed", error: "No videos found at this link." });
      } else {
        const preset = { ...job.preset, subdir: r.title, playlists: false };
        const children = r.entries.map((e) =>
          newJob(e.url, preset, { title: e.title, thumbnail: e.thumbnail ?? undefined }),
        );
        set((s) => {
          const jobs = [...s.jobs];
          const i = jobs.findIndex((j) => j.id === job.id);
          if (i >= 0) jobs.splice(i, 1, ...children);
          const n = children.length;
          return { jobs, notice: `Added ${n} ${n === 1 ? "video" : "videos"} from “${r.title}”` };
        });
      }
    } catch (err) {
      patchJob(job.id, { status: "failed", error: friendlyError(String(err)) });
    }
    pump();
  };

  return {
    settings: { ...DEFAULT_SETTINGS, ...load<Partial<Settings>>(SETTINGS_KEY, {}) },
    jobs: [],
    history: load<HistoryEntry[]>(HISTORY_KEY, []),
    env: null,
    notice: null,

    setSettings: (patch) => {
      set((s) => ({ settings: { ...s.settings, ...patch } }));
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(get().settings));
      if (patch.parallel) pump();
    },
    setEnv: (env) => set({ env }),
    notify: (notice) => set({ notice }),

    addUrls: (urls) => {
      const { settings, jobs } = get();
      const pending = new Set(jobs.filter((j) => !isFinished(j)).map((j) => j.url));
      const fresh = urls.filter((u) => !pending.has(u));
      if (!fresh.length) {
        set({ notice: "That's already in your downloads" });
        return 0;
      }
      const preset = presetFrom(settings);
      const added = fresh.map((url) =>
        newJob(url, preset, {
          status: isCollection(url, settings.playlists) ? "resolving" : "queued",
          thumbnail: youtubeThumb(youtubeId(url)),
        }),
      );
      set((s) => ({ jobs: [...s.jobs, ...added], notice: null }));
      added.filter((j) => j.status === "resolving").forEach(resolve);
      pump();
      return added.length;
    },

    applyEvent: (ev) => {
      const job = get().jobs.find((j) => j.id === ev.id);
      if (!job) return;
      // A cancelled job may still report a few lines while its process shuts down.
      if (job.status === "cancelled" && ev.kind !== "cancelled") return;
      switch (ev.kind) {
        case "info":
          patchJob(ev.id, {
            status: "downloading",
            title: ev.title || job.title,
            thumbnail: (ev.extractor === "Youtube" ? youtubeThumb(ev.videoId) : ev.thumbnail) ?? job.thumbnail,
          });
          break;
        case "progress": {
          // yt-dlp sometimes omits speed or ETA on a line; keep the last value for the same stream.
          const samePart = job.part === ev.part;
          patchJob(ev.id, {
            status: "downloading",
            fraction: ev.fraction,
            downloaded: ev.downloaded ?? undefined,
            total: ev.total ?? undefined,
            speed: ev.speed ?? (samePart ? job.speed : undefined),
            eta: ev.eta ?? (samePart ? job.eta : undefined),
            stream: ev.stream ?? undefined,
            part: ev.part,
            parts: ev.parts,
          });
          break;
        }
        case "stage":
          patchJob(ev.id, { status: "processing", stage: ev.stage, fraction: 1 });
          break;
        case "done": {
          patchJob(ev.id, { status: "done", fraction: 1, path: ev.path ?? undefined });
          if (ev.path) {
            const entry: HistoryEntry = {
              id: ev.id,
              title: job.title || job.url,
              url: job.url,
              path: ev.path,
              label: presetLabel(job.preset),
              date: Date.now(),
              thumbnail: job.thumbnail,
            };
            const history = [entry, ...get().history.filter((h) => h.id !== ev.id)].slice(0, HISTORY_LIMIT);
            set({ history });
            localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
          }
          pump();
          break;
        }
        case "failed":
          patchJob(ev.id, { status: "failed", error: friendlyError(ev.message) });
          pump();
          break;
        case "cancelled":
          patchJob(ev.id, { status: "cancelled" });
          pump();
          break;
      }
    },

    cancel: (id) => {
      const job = get().jobs.find((j) => j.id === id);
      if (!job || isFinished(job)) return;
      if (isActive(job)) stopProcess(id);
      patchJob(id, { status: "cancelled" });
      pump();
    },
    cancelAll: () => {
      // Mark everything first so nothing queued gets started in between.
      const open = get().jobs.filter((j) => !isFinished(j));
      const ids = new Set(open.map((j) => j.id));
      set((s) => ({ jobs: s.jobs.map((j) => (ids.has(j.id) ? { ...j, status: "cancelled" } : j)) }));
      open.filter(isActive).forEach((j) => stopProcess(j.id));
    },
    retry: (id) => {
      const job = get().jobs.find((j) => j.id === id);
      if (!job) return;
      const status = isCollection(job.url, job.preset.playlists) && !job.preset.subdir ? "resolving" : "queued";
      patchJob(id, { status, fraction: 0, error: undefined, stage: undefined, speed: undefined, eta: undefined });
      if (status === "resolving") resolve({ ...job, status });
      pump();
    },
    remove: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id || isActive(j)) })),
    clearFinished: () => set((s) => ({ jobs: s.jobs.filter((j) => !isFinished(j)) })),

    removeHistory: (id) => {
      const history = get().history.filter((h) => h.id !== id);
      set({ history });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    },
    clearHistory: () => {
      set({ history: [] });
      localStorage.setItem(HISTORY_KEY, "[]");
    },
  };
});
