// A video's menus in the Theatre: renaming its file, and the "Add to playlist" lines. Used by src/apps/Theater.tsx and its parts.

import { ListMusic, ListPlus } from "lucide-react";
import { desk } from "../../lib/store.ts";
import { fileApi } from "../../lib/explorer.ts";
import { changePlaylist, refreshLibrary, type Playlist, type Video } from "../../lib/theater.ts";
import type { MenuItem } from "../../ui/ContextMenu.tsx";
import { askText } from "../../ui/Ask.tsx";

/** A video's file renamed where it is (its kind kept: .mp4 stays .mp4). Its id stays (size and date), so favourites,
 *  playlists and where it was left off all follow. Returns the new path. */
export async function renameVideo(p: string, current: string): Promise<string | null> {
  const name = (await askText("Rename", current, { yes: "Rename" }))?.trim();
  if (!name || name === current) return null;
  const ext = p.match(/\.[^.\\/]+$/)?.[0] ?? "";
  try {
    const r = await fileApi.rename(p, name.toLowerCase().endsWith(ext.toLowerCase()) ? name : `${name}${ext}`);
    await refreshLibrary();
    desk().say(`Renamed to ${name}.`);
    return r.path;
  } catch (e) {
    desk().say(e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** "Add to playlist" lines for a video's menus: each playlist (ticked where it already is), and a new one. */
export function addToPlaylistItems(v: Video, playlists: Playlist[]): MenuItem[] {
  const fail = (e: unknown) => desk().say(e instanceof Error ? e.message : String(e));
  return [
    { heading: "Add to playlist" },
    ...playlists.map(
      (p): MenuItem => ({
        label: p.name,
        checked: p.items.includes(v.id),
        icon: <ListMusic size={14} />,
        run: () =>
          void changePlaylist({ id: p.id, items: p.items.includes(v.id) ? p.items.filter((x) => x !== v.id) : [...p.items, v.id] }).then(
            () => desk().say(p.items.includes(v.id) ? `Taken off ${p.name}.` : `Added to ${p.name}.`),
            fail,
          ),
      }),
    ),
    {
      label: "New playlist…",
      icon: <ListPlus size={14} />,
      run: () =>
        void askText("A new playlist", "", { placeholder: "Saturday cartoons", yes: "Make it" }).then((name) => {
          if (name?.trim()) void changePlaylist({ name: name.trim(), items: [v.id] }).then((p) => desk().say(`${p.name}: made, with ${v.name} in it.`), fail);
        }),
    },
  ];
}
