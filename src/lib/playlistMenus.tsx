// "Add to a playlist" for anything that holds songs or videos but isn't a song or a video itself: a file or folder in the
// Explorer, say. The same wording as in Music and the Theatre (Add to playlist, the playlists, New playlist…), reading
// what to add only when one is picked.

import { ListMusic, ListPlus } from "lucide-react";
import { desk } from "./store.ts";
import { askText } from "../ui/Ask.tsx";
import type { MenuItem } from "../ui/ContextMenu.tsx";
import type { MusicPlaylist } from "./musicPrefs.ts";
import { changePlaylist as changeVideoPlaylist, playlistsOfLibrary } from "./theater.ts";

const say = (e: unknown) => desk().say(e instanceof Error ? e.message : String(e));
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const musicPlaylists = (): MusicPlaylist[] => desk().music.playlists ?? [];
const setMusicPlaylists = (playlists: MusicPlaylist[]) => desk().set({ music: { ...desk().music, playlists } });
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Songs (library song ids, read when picked) onto a Music playlist, or a new one. */
export function musicPlaylistItems(songs: () => Promise<string[]>, what: string): MenuItem[] {
  const add = (target: { id: string } | { name: string }) =>
    void songs().then((all) => {
      const ids = [...new Set(all)];
      if (!ids.length) return desk().say(`There's no music from ${what} in the library yet (put it in a music folder first).`);
      if ("name" in target) {
        const name = target.name.replace(/\s+/g, " ").trim().slice(0, 80) || "Playlist";
        setMusicPlaylists([...musicPlaylists(), { id: newId(), name, items: ids }]);
        return desk().say(`${name}: made, with ${count(ids.length, "song")} from ${what}.`);
      }
      const p = musicPlaylists().find((x) => x.id === target.id);
      if (!p) return;
      const fresh = ids.filter((id) => !p.items.includes(id));
      if (!fresh.length) return desk().say(`Everything from ${what} is on ${p.name} already.`);
      setMusicPlaylists(musicPlaylists().map((x) => (x.id === p.id ? { ...x, items: [...x.items, ...fresh] } : x)));
      desk().say(`${count(fresh.length, "song")} from ${what} added to ${p.name}.`);
    }, say);
  return [
    { heading: "Add to a Music playlist" },
    ...musicPlaylists().map((p): MenuItem => ({ label: p.name, icon: <ListMusic size={14} />, run: () => add({ id: p.id }) })),
    { label: "New playlist…", icon: <ListPlus size={14} />, run: () => void askText("A new playlist", what, { placeholder: "Road trip", yes: "Make it" }).then((n) => n?.trim() && add({ name: n.trim() })) },
  ];
}

/** Videos (Theatre video ids, read when picked) onto a Theatre playlist, or a new one. */
export function videoPlaylistItems(videos: () => Promise<string[]>, what: string): MenuItem[] {
  const add = (target: { id: string } | { name: string }) =>
    void videos().then(async (all) => {
      const ids = [...new Set(all)];
      if (!ids.length) return desk().say(`${what} isn't on a Theatre shelf yet, so it can't go on a playlist.`);
      if ("name" in target) {
        const p = await changeVideoPlaylist({ name: target.name.trim(), items: ids });
        return desk().say(`${p.name}: made, with ${count(ids.length, "video")} from ${what}.`);
      }
      const p = playlistsOfLibrary().find((x) => x.id === target.id);
      if (!p) return;
      const fresh = ids.filter((id) => !p.items.includes(id));
      if (!fresh.length) return desk().say(`Everything from ${what} is on ${p.name} already.`);
      await changeVideoPlaylist({ id: p.id, items: [...p.items, ...fresh] });
      desk().say(`${count(fresh.length, "video")} from ${what} added to ${p.name}.`);
    }, say);
  return [
    { heading: "Add to a Theatre playlist" },
    ...playlistsOfLibrary().map((p): MenuItem => ({ label: p.name, icon: <ListMusic size={14} />, run: () => add({ id: p.id }) })),
    { label: "New playlist…", icon: <ListPlus size={14} />, run: () => void askText("A new playlist", what, { placeholder: "Saturday cartoons", yes: "Make it" }).then((n) => n?.trim() && add({ name: n.trim() })) },
  ];
}
