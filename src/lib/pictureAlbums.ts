// Albums for made pictures: each batch goes into a folder under the vault's made-pictures folder (Settings →
// Engines; pictures/made unless changed). The album is named from the date and the prompt ("2026-12-15 red rock
// desert island"), so the same prompt on the same day keeps adding to one album; or it's the album asked for in
// Create → Imagine, which may have parts for a project ("Harbor manga/Chapter 01/Panels"), so a manga, its
// animation and its live-action stills can each keep their own shelf. Pictures saved before albums sit loose in the
// made folder; the Gallery shows them as one album of their own ("Earlier").
// Used by savePictures (src/lib/media.ts) and the Gallery's albums (src/apps/CreateAlbums.tsx).

const two = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** The first words of a prompt, as a file-friendly name. */
export const slugOf = (prompt: string, words = 6) =>
  prompt.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, words).join(" ") || "picture";

/** A name made safe for a folder (Windows, macOS, network shares): no reserved characters, no dots at the ends. */
const safePart = (s: string) => s.replace(/[<>:"\\|?*\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").slice(0, 80);

/** The album folder for a batch: the one asked for (up to three parts, split by /), or the date and the prompt. */
export function albumFor(prompt: string, d: Date, asked?: string): string {
  // an album given as a path to the pictures folder ("Pictures/made/paper-theatre") means the album inside it, not a
  // second Pictures/made in the first (Jade, 2026-12-25: her hares landed in Pictures/made/Pictures/made/…)
  const parts = (asked ?? "").replace(/^[\s/]*pictures\/made(?:\/|$)/i, "").split("/").map(safePart).filter(Boolean).slice(0, 3);
  return parts.length ? parts.join("/") : `${dayOf(d)} ${slugOf(prompt)}`;
}

/** A made picture's file name in its album: the time (to the second, so batches never overwrite), the prompt's
 *  first words, its number in the batch when there's more than one. */
export function madeFile(prompt: string, d: Date, n: number, type: string): string {
  const ext = /jpeg/.test(type) ? "jpg" : /webp/.test(type) ? "webp" : "png";
  return `${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())} ${slugOf(prompt, 5)}${n ? ` ${n}` : ""}.${ext}`;
}

export type MadePic = { path: string; mtime: number };
export type PictureAlbum = { name: string; folder: string; pics: MadePic[]; newest: number };
export const EARLIER = "Earlier";

/** The made pictures, by album, newest album first; pictures inside newest first. */
export function groupAlbums(pics: MadePic[], madeRoot: string): PictureAlbum[] {
  // the vault's folders keep their own capitals (Pictures/made), whatever the setting says: compared without case
  const want = `${madeRoot.replace(/^\/+|\/+$/g, "").toLowerCase()}/`;
  const by = new Map<string, PictureAlbum>();
  for (const p of pics) {
    if (!p.path.toLowerCase().startsWith(want)) continue;
    const root = p.path.slice(0, want.length - 1);
    const rest = p.path.slice(want.length);
    const cut = rest.lastIndexOf("/");
    const folder = cut < 0 ? "" : rest.slice(0, cut);
    const a = by.get(folder) ?? { name: folder || EARLIER, folder: folder ? `${root}/${folder}` : root, pics: [], newest: 0 };
    a.pics.push(p);
    a.newest = Math.max(a.newest, p.mtime);
    by.set(folder, a);
  }
  for (const a of by.values()) a.pics.sort((x, y) => y.mtime - x.mtime);
  return [...by.values()].sort((x, y) => y.newest - x.newest);
}
