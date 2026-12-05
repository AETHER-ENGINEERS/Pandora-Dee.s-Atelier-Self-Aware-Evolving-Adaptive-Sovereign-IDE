// "Open in…" from Explorer: a file handed to the app made for its kind. Audio goes to Music (the library's own copy
// when the file is in a music folder, so its cover, tags and .wma conversion come with it), video to the Theatre,
// and any file can open in a new tab of this device's browser, which shows PDFs, pictures and text itself.

import { desk } from "./store.ts";
import { rawUrl, baseName } from "./explorer.ts";
import { loadLibrary, playList, queueAs, shuffled, useMusic, type Item, type Track } from "./music.ts";
import type { QueueWhere } from "./queueOps.ts";
import { askTheater, libraryVideoAt, queueInTheatre } from "./theater.ts";
import { fileApi } from "./explorer.ts";

const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
const pathOf = (t: Track) => (t.rel ? `${t.folder}/${t.rel}` : "");

/** The song for this file: the library's when it's in a music folder, or the file played as it is. */
export async function songFor(path: string): Promise<Item> {
  if (!useMusic.getState().loaded) await loadLibrary().catch(() => {});
  const want = norm(path);
  const t = useMusic.getState().tracks.find((x) => !x.src && norm(pathOf(x)) === want);
  if (t) return { kind: "track", ...t };
  const name = baseName(path);
  return { kind: "track", id: `file:${path}`, title: name.replace(/\.[^.]+$/, ""), artist: "", album: "", year: 0, track: 0, genre: "", duration: 0, cover: false, bitrate: 0, size: 0, folder: "", file: name, src: rawUrl(path) };
}

export async function openInMusic(path: string, how: "play" | "next" | "queue" | QueueWhere = "play") {
  const it = await songFor(path);
  if (how === "play") playList([it], 0, true);
  else queueAs([it], how === "queue" ? "last" : how === "next" ? "next" : how);
  desk().openApp("music");
}

/** A video file put in the Theatre's queue (it must be on a shelf or in a watched folder; otherwise it just plays). */
export async function queueInTheaterFile(path: string, where: QueueWhere) {
  const v = await libraryVideoAt(path);
  if (!v) {
    desk().say("That video isn't on a Theatre shelf, so it can't be queued; playing it instead.");
    return openInTheater(path);
  }
  queueInTheatre([v.id], where);
  desk().openApp("theater");
}

const SONG = /\.(mp3|wav|ogg|opus|flac|m4a|aac|wma)$/i;
/** Every song in a folder (and the folders inside it, a few levels down), played in order or shuffled. */
export async function songPathsIn(dir: string): Promise<string[]> {
  const found: string[] = [];
  const walk = async (d: string, depth: number) => {
    if (found.length >= 1500 || depth > 4) return;
    const l = await fileApi.list(d).catch(() => null);
    if (!l) return;
    for (const e of l.entries.filter((x) => !x.dir).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) if (SONG.test(e.name)) found.push(e.path);
    for (const e of l.entries.filter((x) => x.dir)) await walk(e.path, depth + 1);
  };
  await walk(dir, 0);
  return found.slice(0, 1500);
}

/** The library's own song ids for the music in a folder (only songs that are in a music folder have one). */
export async function songIdsIn(dir: string): Promise<string[]> {
  const items = await Promise.all((await songPathsIn(dir)).map(songFor));
  return items.flatMap((i) => (i.kind === "track" && !i.id.startsWith("file:") ? [i.id] : []));
}

export async function playFolderInMusic(dir: string, shuffle = false) {
  const found = await songPathsIn(dir);
  if (!found.length) return desk().say("There's no music in that folder.");
  const items = await Promise.all(found.map(songFor));
  playList(shuffle ? shuffled(items) : items, 0, shuffle);
  desk().openApp("music");
}

export function openInTheater(path: string) {
  askTheater(path);
  desk().openApp("theater");
}

export function openInTab(path: string) {
  window.open(rawUrl(path), "_blank", "noopener");
}
