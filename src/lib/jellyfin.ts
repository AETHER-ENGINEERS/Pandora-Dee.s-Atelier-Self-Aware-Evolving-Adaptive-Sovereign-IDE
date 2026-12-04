// Jellyfin in the Theatre (server/jellyfin.mjs): what the page can ask. The sign-in token never comes here; pictures and
// videos are fetched through the desktop's own address, which passes them on.

import type { Video } from "./theater.ts";

export type JfStatus = { connected: boolean; url?: string; user?: string; canConnect?: boolean };
export type JfItem = { id: string; jf: string; name: string; folder?: boolean; kind?: string; thumb: boolean | 0 | 1; seconds?: number; ext?: string; year?: number };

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
  browse: (parent: string, q = "") => call<{ items: JfItem[]; total: number }>(`/api/theater/jellyfin/browse?${new URLSearchParams(q ? { q } : { parent })}`),
};

export const jfImage = (id: string) => `/api/theater/jellyfin/image?id=${encodeURIComponent(id)}`;
export const jfStream = (id: string, convert = false) => `/api/theater/jellyfin/stream?id=${encodeURIComponent(id)}${convert ? "&convert=1" : ""}`;

/** A playable Jellyfin item as the Theatre's own kind of video, so its player, resume and queue work as they do. */
export function jfVideo(it: JfItem): Video {
  return { id: it.id, path: jfStream(it.jf), name: it.name, ext: it.ext || "mp4", shelf: "Jellyfin", size: 0, mtime: 0, seconds: it.seconds ?? 0, thumb: it.thumb ? 1 : 0, fav: false, jf: it.jf };
}
