// Scene music for the animation studio, made by the desktop's own song engine (the same one Music uses), so its settings,
// privacy choices and toddler mode apply. The song is kept in the music library too.
import { audioOf, keepSong, makeSong } from "./media.ts";
import { desk } from "./store.ts";

const engine = () => {
  const e = desk().media.songs.find((x) => x.enabled);
  if (!e) throw new Error("No song maker is set up yet: add one in Music → Make a song.");
  return e;
};

export const studioMusic = {
  name: () => engine().name,
  async make(ask: { words: string; seconds: number }, say: (t: string) => void): Promise<{ title: string; audio: Blob }> {
    const e = engine();
    const song = { title: ask.words.slice(0, 50) || "Scene music", style: ask.words, lyrics: "", seconds: ask.seconds, instrumental: true };
    const made = await makeSong(e, song, say);
    const audio = audioOf(made);
    await keepSong(song, made, e).catch(() => say("Made; it couldn't be added to the music library."));
    return { title: song.title, audio };
  },
};
