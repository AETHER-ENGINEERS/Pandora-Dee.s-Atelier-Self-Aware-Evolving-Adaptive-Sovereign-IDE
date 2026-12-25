// Listens for the desk's moments and plays their sounds (lib/deskSounds.ts), when this device has sounds on: a
// character's own chime when she speaks, someone coming in or stepping out, a picture made, a song ready, a desk note.
// Renders nothing.

import { useEffect, useRef } from "react";
import { desk, useDesk } from "../lib/store.ts";
import { useNotes } from "../lib/notes.ts";
import { parseSounds, play, SOUNDS_FILE, type Moment, type Sounds } from "../lib/deskSounds.ts";

export function DeskSounds() {
  const stamp = useNotes((s) => s.files.find((f) => f.path === SOUNDS_FILE)?.mtime ?? 0);
  const sounds = useRef<Sounds>({ voices: {}, moments: {} });
  // the vault file, read again whenever it changes (the characters write it)
  useEffect(() => {
    let live = true;
    if (!stamp) sounds.current = { voices: {}, moments: {} };
    else
      void fetch(`/api/vault/file?path=${encodeURIComponent(SOUNDS_FILE)}`)
        .then((r) => (r.ok ? r.text() : ""))
        .then((t) => live && (sounds.current = parseSounds(t)))
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [stamp]);

  // new messages: a chime for whoever spoke, or the moment a desk note marks
  const seen = useRef<string | null>(null);
  const messages = useDesk((s) => s.messages);
  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.id === seen.current) return;
    const first = seen.current === null;
    seen.current = last.id;
    if (first) return; // what was already there when the desk opened makes no sound
    const moment = (m: Moment) => void play(sounds.current.moments[m], m);
    if (last.kind === "character" && !last.pass && last.text?.trim()) void play(sounds.current.voices[last.who], `voice:${last.who}`);
    else if (last.kind === "notice") {
      if (/ joined the room\.$/.test(last.text)) moment("join");
      else if (/ stepped out\.$/.test(last.text)) moment("leave");
      else moment("notice");
    }
  }, [messages]);

  // a song is ready (it says so in a toast)
  const toast = useDesk((s) => s.toast);
  useEffect(() => {
    if (/” is ready/.test(toast)) void play(sounds.current.moments.song, "song");
  }, [toast]);

  // a picture made: a new one in the made pictures
  const made = useNotes((s) => s.files.filter((f) => /^pictures\/made\/.+\.(png|jpe?g|webp|gif)$/i.test(f.path)).length);
  const madeWas = useRef<number | null>(null);
  useEffect(() => {
    if (madeWas.current !== null && made > madeWas.current) void play(sounds.current.moments.picture, "picture");
    madeWas.current = made;
  }, [made]);

  void desk;
  return null;
}
