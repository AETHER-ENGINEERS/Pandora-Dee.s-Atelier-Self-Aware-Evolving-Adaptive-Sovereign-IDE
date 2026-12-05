// Jellyfin in the Theatre (server/jellyfin.mjs): what the page can ask. The sign-in token never comes here; pictures and
// videos are fetched through the desktop's own address, which passes them on.

import type { Video } from "./theater.ts";

export type JfStatus = { connected: boolean; url?: string; user?: string; canConnect?: boolean };
export type JfItem = { id: string; jf: string; name: string; folder?: boolean; kind?: string; thumb: boolean | 0 | 1; seconds?: number; ext?: string; year?: number };

export type JfInfo = { subs: { index: number; label: string }[]; pictureSubs: number; audio: { index: number; label: string; isDefault: boolean; codec: string }[] };
/** What the player asks Jellyfin to make: a lower quality (kbps), another sound track, a start part-way in (seconds). */
export type JfPlay = { kbps?: number; audio?: number | null; start?: number };

/** Whether this browser can play a sound codec. An unknown one counts as no, so Jellyfin remakes it as AAC (cheap). */
export function soundPlays(codec: string): boolean {
  if (!codec) return true;
  const known: Record<string, string> = { aac: "mp4a.40.2", mp3: "mp3", ac3: "ac-3", eac3: "ec-3", opus: "opus", flac: "flac", vorbis: "vorbis" };
  const c = known[codec];
  if (!c) return false;
  const a = document.createElement("audio");
  return ["audio/mp4", "audio/webm", "audio/ogg", "audio/mpeg"].some((m) => a.canPlayType(`${m}; codecs="${c}"`) !== "");
}

export const jfSubtitle = (id: string, index: number, start = 0) => `/api/theater/jellyfin/subtitle?id=${encodeURIComponent(id)}&index=${index}&start=${Math.floor(start)}`;

async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || `It answered ${r.status}.`);
  return j as T;
}

export const jfApi = {
  status: () => call<JfStatus>("/api/theater/jellyfin/status"),
  login: (url: string, username: string, password: string) => call<JfStatus>("/api/theater/jellyfin/login", { url, username, password }),
  logout: () => call<JfStatus>("/api/theater/jellyfin/logout", {}),
  views: () => call<{ items: JfItem[] }>("/api/theater/jellyfin/views"),
  info: (id: string) => call<JfInfo>(`/api/theater/jellyfin/info?id=${encodeURIComponent(id)}`),
  browse: (parent: string, q = "", start = 0) => call<{ items: JfItem[]; total: number }>(`/api/theater/jellyfin/browse?${new URLSearchParams({ ...(q ? { q } : { parent }), start: String(start) })}`),
};

export const jfImage = (id: string) => `/api/theater/jellyfin/image?id=${encodeURIComponent(id)}`;
export const jfStream = (id: string, convert = false) => `/api/theater/jellyfin/stream?id=${encodeURIComponent(id)}${convert ? "&convert=1" : ""}`;

/** A playable Jellyfin item as the Theatre's own kind of video, so its player, resume and queue work as they do. */
export function jfVideo(it: JfItem): Video {
  return { id: it.id, path: jfStream(it.jf), name: it.name, ext: it.ext || "mp4", shelf: "Jellyfin", size: 0, mtime: 0, seconds: it.seconds ?? 0, thumb: it.thumb ? 1 : 0, fav: false, jf: it.jf };
}
