export type Format = "mp4" | "mkv" | "mp3" | "m4a";
export type Theme = "system" | "light" | "dark";

export type Status =
  | "resolving"
  | "queued"
  | "starting"
  | "downloading"
  | "processing"
  | "done"
  | "failed"
  | "cancelled";

export interface Preset {
  format: Format;
  quality: string;
  thumbnail: boolean;
  metadata: boolean;
  subtitles: boolean;
  sponsorblock: boolean;
  playlists: boolean;
  cookies: string;
  outDir: string;
  subdir?: string;
}

export interface Job {
  id: number;
  url: string;
  title: string;
  thumbnail?: string;
  status: Status;
  preset: Preset;
  fraction: number;
  downloaded?: number;
  total?: number;
  speed?: number;
  eta?: number;
  stream?: string;
  part?: number;
  parts?: number;
  stage?: string;
  error?: string;
  path?: string;
}

export interface Settings {
  format: Format;
  videoQuality: string;
  audioQuality: string;
  thumbnail: boolean;
  metadata: boolean;
  subtitles: boolean;
  sponsorblock: boolean;
  playlists: boolean;
  cookies: string;
  parallel: number;
  clipboard: boolean;
  theme: Theme;
  outDir: string;
}

export interface HistoryEntry {
  id: number;
  title: string;
  url: string;
  path: string;
  label: string;
  date: number;
  thumbnail?: string;
}

export interface EnvInfo {
  ytdlpVersion: string | null;
  ytdlpPath: string | null;
  ffmpeg: boolean;
  deno: boolean;
}

export type ResolveResult =
  | { kind: "single"; title: string; thumbnail: string | null }
  | {
      kind: "playlist";
      title: string;
      entries: { url: string; title: string; thumbnail: string | null }[];
    };

export type JobEvent =
  | { kind: "info"; id: number; title: string; thumbnail: string | null; videoId: string | null; extractor: string | null }
  | {
      kind: "progress";
      id: number;
      fraction: number;
      downloaded: number | null;
      total: number | null;
      speed: number | null;
      eta: number | null;
      stream: string | null;
      part: number;
      parts: number;
    }
  | { kind: "stage"; id: number; stage: string }
  | { kind: "done"; id: number; path: string | null }
  | { kind: "failed"; id: number; message: string }
  | { kind: "cancelled"; id: number };
