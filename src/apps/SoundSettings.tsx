// Settings › Look › Sounds: this device's switches for the desk's sounds (lib/deskSounds.ts). The sounds themselves
// are in the vault (Sounds/sounds.json), designed by the people who live here.

import { useEffect, useState, useSyncExternalStore } from "react";
import { useDesk } from "../lib/store.ts";
import { useNotes } from "../lib/notes.ts";
import { MOMENTS, parseSounds, play, setSoundPrefs, SOUND_PREFS_EVENT, soundPrefs, SOUNDS_FILE, type Moment, type Sounds } from "../lib/deskSounds.ts";

const subscribe = (f: () => void) => (window.addEventListener(SOUND_PREFS_EVENT, f), () => window.removeEventListener(SOUND_PREFS_EVENT, f));
let snap = JSON.stringify(soundPrefs());
const getSnap = () => {
  const now = JSON.stringify(soundPrefs());
  if (now !== snap) snap = now;
  return snap;
};

export function SoundSettings() {
  const prefs = JSON.parse(useSyncExternalStore(subscribe, getSnap)) as ReturnType<typeof soundPrefs>;
  const stamp = useNotes((s) => s.files.find((f) => f.path === SOUNDS_FILE)?.mtime ?? 0);
  const cast = useDesk((s) => s.allCharacters());
  const [sounds, setSounds] = useState<Sounds>({ voices: {}, moments: {} });
  useEffect(() => {
    if (!stamp) return setSounds({ voices: {}, moments: {} });
    void fetch(`/api/vault/file?path=${encodeURIComponent(SOUNDS_FILE)}`)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setSounds(parseSounds(t)))
      .catch(() => undefined);
  }, [stamp]);
  const toggle = (key: string, on: boolean) => setSoundPrefs({ off: on ? prefs.off.filter((k) => k !== key) : [...new Set([...prefs.off, key])] });
  const voices = cast.filter((c) => sounds.voices[c.id]);
  const moments = (Object.keys(MOMENTS) as Moment[]).filter((m) => sounds.moments[m]);
  return (
    <>
      <h3>Sounds</h3>
      <label className="check">
        <input type="checkbox" checked={prefs.on} onChange={(e) => setSoundPrefs({ on: e.target.checked })} />
        <span>Play the desk's sounds on this device: each character's own chime when she speaks, and sounds for the desk's moments</span>
      </label>
      <label className="field" style={{ maxWidth: 380 }}>
        <span>Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => setSoundPrefs({ volume: Number(e.target.value) })} />
      </label>
      {voices.length || moments.length ? (
        <div className="sound-list">
          {voices.map((c) => (
            <label key={c.id} className="check">
              <input type="checkbox" checked={!prefs.off.includes(`voice:${c.id}`)} onChange={(e) => toggle(`voice:${c.id}`, e.target.checked)} />
              <span>{c.short}'s chime</span>
              <button type="button" className="btn small" onClick={() => void play(sounds.voices[c.id], `voice:${c.id}`, { force: true })}>
                ▶
              </button>
            </label>
          ))}
          {moments.map((m) => (
            <label key={m} className="check">
              <input type="checkbox" checked={!prefs.off.includes(m)} onChange={(e) => toggle(m, e.target.checked)} />
              <span>{MOMENTS[m]}</span>
              <button type="button" className="btn small" onClick={() => void play(sounds.moments[m], m, { force: true })}>
                ▶
              </button>
            </label>
          ))}
        </div>
      ) : (
        <p className="small muted">No sounds are made yet. They live in the vault, in {SOUNDS_FILE}: the characters can design them there.</p>
      )}
    </>
  );
}
