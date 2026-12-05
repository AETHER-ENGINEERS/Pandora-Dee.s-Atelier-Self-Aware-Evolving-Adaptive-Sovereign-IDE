// Jellyfin in the Theatre (server/jellyfin.mjs): what the page can ask. The sign-in token never comes here; pictures and
// videos are fetched through the desktop's own address, which passes them on.

import type { Video } from "./theater.ts";

export type JfStatus = { connected: boolean; url?: string; user?: string; canConnect?: boolean };
export type JfItem = { id: string; jf: string; name: string; folder?: boolean; kind?: string; thumb: boolean | 0 | 1; seconds?: number; ext?: string; year?: number; seriesId?: string; series?: string; seasonId?: string; seasonName?: string; seasonNo?: number; count?: number };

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
  views: (fresh = false) => call<{ items: JfItem[]; savedAt?: number }>(`/api/theater/jellyfin/views${fresh ? "?fresh=1" : ""}`),
  playlists: () => call<{ items: { id: string; name: string }[] }>("/api/theater/jellyfin/playlists"),
  addToPlaylist: (b: { id?: string; name?: string; ids: string[] }) => call<{ id: string; added: number }>("/api/theater/jellyfin/playlist", b),
  expand: (id: string) => call<{ items: JfItem[]; partial?: boolean }>(`/api/theater/jellyfin/expand?id=${encodeURIComponent(id)}`),
  info: (id: string) => call<JfInfo>(`/api/theater/jellyfin/info?id=${encodeURIComponent(id)}`),
  browse: (parent: string, q = "", start = 0, fresh = false) => call<{ items: JfItem[]; total: number; playlist?: boolean; savedAt?: number }>(`/api/theater/jellyfin/browse?${new URLSearchParams({ ...(q ? { q } : { parent }), start: String(start), ...(fresh ? { fresh: "1" } : {}) })}`),
};

export const jfImage = (id: string) => `/api/theater/jellyfin/image?id=${encodeURIComponent(id)}`;
export const jfStream = (id: string, convert = false) => `/api/theater/jellyfin/stream?id=${encodeURIComponent(id)}${convert ? "&convert=1" : ""}`;

/** A playable Jellyfin item as the Theatre's own kind of video, so its player, resume and queue work as they do. */
export function jfVideo(it: JfItem): Video {
  return { id: it.id, path: jfStream(it.jf), name: it.name, ext: it.ext || "mp4", shelf: "Jellyfin", size: 0, mtime: 0, seconds: it.seconds ?? 0, thumb: it.thumb ? 1 : 0, fav: false, jf: it.jf };
}

// What's remembered on this device: whether subtitles were on (and which language) so a series carries on the same way,
// and the timing offset for each video that was played (a new file always starts at 0).
const SUB_KEY = "pandora.jf.subs";
const SHIFT_KEY = "pandora.jf.shift";
export type SubPref = { on: boolean; label: string };

export function readSubPref(): SubPref {
  try {
    const j = JSON.parse(localStorage.getItem(SUB_KEY) || "{}") as Partial<SubPref>;
    return { on: Boolean(j.on), label: String(j.label ?? "") };
  } catch {
    return { on: false, label: "" };
  }
}
/** `null` = turned off (the language stays remembered); else the label of the track chosen. */
export function saveSubPref(label: string | null) {
  try {
    const old = readSubPref();
    localStorage.setItem(SUB_KEY, JSON.stringify(label === null ? { on: false, label: old.label } : { on: true, label }));
  } catch {
    /* not kept */
  }
}
/** The track that matches what was on last time: same name, else same language word, else the first. -1 if off. */
export function pickSub(subs: { index: number; label: string }[], pref: SubPref): number {
  if (!pref.on || !subs.length) return -1;
  const same = subs.find((s) => s.label === pref.label);
  if (same) return same.index;
  const word = pref.label.toLowerCase().split(/[\s\-–(]/)[0];
  return (word ? subs.find((s) => s.label.toLowerCase().startsWith(word)) : undefined)?.index ?? subs[0].index;
}
export function savedShift(id: string): number {
  try {
    const n = Number((JSON.parse(localStorage.getItem(SHIFT_KEY) || "{}") as Record<string, number>)[id]);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}
export function saveShift(id: string, n: number) {
  try {
    const all = JSON.parse(localStorage.getItem(SHIFT_KEY) || "{}") as Record<string, number>;
    delete all[id];
    if (n) all[id] = n;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete all[k];
    localStorage.setItem(SHIFT_KEY, JSON.stringify(all));
  } catch {
    /* not kept */
  }
}
