import type { Format, Job, Preset } from "./types";

export const VIDEO_QUALITIES = [
  { value: "best", label: "Best available" },
  { value: "2160", label: "2160p · 4K" },
  { value: "1440", label: "1440p" },
  { value: "1080", label: "1080p" },
  { value: "720", label: "720p" },
  { value: "480", label: "480p" },
  { value: "360", label: "360p" },
];

export const AUDIO_QUALITIES = [
  { value: "best", label: "Best available" },
  { value: "320", label: "320 kbps" },
  { value: "256", label: "256 kbps" },
  { value: "192", label: "192 kbps" },
  { value: "128", label: "128 kbps" },
];

export const isAudio = (f: Format) => f === "mp3" || f === "m4a";

export function qualityLabel(format: Format, quality: string, short = true) {
  if (quality === "best") return "Best";
  if (isAudio(format)) return `${quality} kbps`;
  return short ? `${quality}p` : VIDEO_QUALITIES.find((q) => q.value === quality)?.label ?? quality;
}

export const presetLabel = (p: Pick<Preset, "format" | "quality">) =>
  `${p.format.toUpperCase()} · ${qualityLabel(p.format, p.quality)}`;

export function bytes(n?: number | null) {
  if (n == null) return "";
  if (n < 1e3) return `${Math.round(n)} B`;
  if (n < 1e6) return `${Math.round(n / 1e3)} KB`;
  if (n < 1e9) return `${(n / 1e6).toFixed(1)} MB`;
  return `${(n / 1e9).toFixed(2)} GB`;
}

export function duration(sec?: number | null) {
  if (sec == null) return "";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

const STAGES: Record<string, string> = {
  Merger: "Merging video and audio",
  ExtractAudio: "Converting audio",
  EmbedThumbnail: "Adding thumbnail",
  Metadata: "Writing tags",
  FFmpegMetadata: "Writing tags",
  EmbedSubtitle: "Adding subtitles",
  FFmpegEmbedSubtitle: "Adding subtitles",
  SponsorBlock: "Finding sponsor segments",
  ModifyChapters: "Cutting sponsor segments",
  FFmpegThumbnailsConvertor: "Preparing thumbnail",
  MoveFiles: "Finishing",
};

export function statusLine(job: Job): string {
  switch (job.status) {
    case "resolving":
      return "Reading link…";
    case "queued":
      return "Waiting";
    case "starting":
      return "Starting…";
    case "processing":
      return `${STAGES[job.stage ?? ""] ?? "Processing"}…`;
    case "done":
      return "Saved";
    case "failed":
      return job.error ?? "Something went wrong.";
    case "cancelled":
      return "Cancelled";
    case "downloading": {
      const bits: string[] = [];
      if ((job.parts ?? 1) > 1 && job.stream) {
        bits.push(`${job.stream === "audio" ? "Audio" : "Video"} ${job.part} of ${job.parts}`);
      }
      bits.push(`${Math.round(job.fraction * 100)}%`);
      if (job.total) bits.push(`${bytes(job.downloaded)} of ${bytes(job.total)}`);
      if (job.speed) bits.push(`${bytes(job.speed)}/s`);
      if (job.eta != null) bits.push(`${duration(job.eta)} left`);
      return bits.join(" · ");
    }
  }
}

/** Turn yt-dlp's errors into something a person can act on. */
export function friendlyError(raw: string): string {
  const msg = raw.replace(/^ERROR:\s*/, "").replace(/^\[[^\]]+\]\s*[\w-]+:\s*/, "");
  const rules: [RegExp, string][] = [
    [/confirm (your age|you.?re not a bot)|sign in to/i, "This video needs you signed in. Choose your browser under Settings, then retry."],
    [/private video/i, "This video is private."],
    [/members[- ]only|join this channel/i, "This video is for channel members only. Use browser cookies in Settings, then retry."],
    [/video unavailable|is unavailable|has been removed|not available/i, "This video isn't available."],
    [/unsupported url/i, "Snag doesn't recognize this link."],
    [/requested format is not available/i, "That quality isn't available. Try Best."],
    [/unable to download webpage|getaddrinfo|timed out|connection/i, "Couldn't reach the site. Check your connection, then retry."],
    [/could not (copy|find).*cookie|cookie.*(database|decrypt)/i, "Couldn't read your browser's cookies. Close the browser or pick another one in Settings."],
    [/ffmpeg.*not (found|installed)/i, "FFmpeg is missing, so this file can't be converted."],
    [/missing/i, msg],
  ];
  for (const [re, text] of rules) if (re.test(raw)) return text;
  return msg.length > 180 ? msg.slice(0, 179) + "…" : msg;
}

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;

export function extractUrls(text: string): string[] {
  const found = (text.match(URL_RE) ?? []).map((u) => u.replace(/[),.;]+$/, ""));
  return [...new Set(found)];
}

/** Links that point at many videos are expanded first, so each video gets its own row. */
export function isCollection(url: string, playlists: boolean): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, "");
    if (host === "youtube.com") {
      if (u.pathname === "/playlist") return true;
      if (/^\/(@[^/]+|channel\/|c\/|user\/)/.test(u.pathname) && !/\/shorts\/[\w-]{6,}/.test(u.pathname)) return true;
      return playlists && u.searchParams.has("list");
    }
    if (host === "youtu.be") return playlists && u.searchParams.has("list");
    return /\/(playlist|sets|album)s?\b/i.test(u.pathname);
  } catch {
    return false;
  }
}

export function youtubeThumb(id?: string | null) {
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : undefined;
}

/** The video id in a YouTube watch, shorts, live, embed, or youtu.be link. */
export function youtubeId(url: string): string | undefined {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, "");
    if (host === "youtu.be") return u.pathname.split("/")[1] || undefined;
    if (host !== "youtube.com") return undefined;
    if (u.pathname === "/watch") return u.searchParams.get("v") ?? undefined;
    return u.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/)?.[2];
  } catch {
    return undefined;
  }
}

/** "https://www.youtube.com/watch?v=abc" → "youtube.com/watch?v=abc" */
export function displayUrl(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname}${u.search}`.replace(/\/$/, "");
  } catch {
    return url;
  }
}
