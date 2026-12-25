// Desk sounds: SEASIDE's own little sounds, each one switchable, made by the people who live here.
//
// What each sound is lives in the vault, in Sounds/sounds.json, so the characters design them themselves (note_write,
// note_read) and anyone can change them:
//
//   { "voices":  { "dee": { "kind": "coin", "from": 660 },          // a character's own chime, when she speaks
//                  "fae": { "notes": [ { "wave": "sine", "from": 523 }, { "wave": "sine", "from": 784 } ] } },
//     "moments": { "join": "powerup", "leave": { "kind": "lose", "volume": 0.3 }, "picture": "Sounds/shutter.wav" } }
//
// A sound is a kind from the synthesizer (lib/sfx.ts: coin, jump, laser, explosion, hit, powerup, blip, select, lose),
// an object of its settings (wave, from, to, attack, hold, fade, wobble, wobbleDepth, jump, jumpAt, duty, volume; a
// "kind" to start from and a "seed" for its variation), a few of those played one after another ("notes"), or a WAV
// in the vault. Whether they play is each device's own choice (Settings › Look › Sounds): off until switched on, with
// a switch for every moment and every voice. No DOM here except play() (deskSounds.test.ts).

import { KINDS, RATE, render, sfxOf, wav, type Sfx, type SfxKind } from "./sfx.ts";

export const SOUNDS_FILE = "Sounds/sounds.json";
/** The desk's moments that can have a sound, and what they're called in Settings. */
export const MOMENTS = { join: "Someone comes into the room", leave: "Someone leaves the room", picture: "A picture is made", song: "A song is ready", turn: "A game's turn comes round", notice: "A desk note" } as const;
export type Moment = keyof typeof MOMENTS;

type One = Partial<Sfx> & { kind?: string; seed?: number };
export type Sound = { notes: One[] } | { file: string };
export type Sounds = { voices: Record<string, Sound>; moments: Partial<Record<Moment, Sound>> };

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const WAVES = ["square", "saw", "sine", "triangle", "noise"];

/** One note's settings, kept within what sounds right (a typo never costs anyone their ears). */
function oneOf(v: unknown): One | null {
  if (typeof v === "string") return (KINDS as readonly string[]).includes(v) ? { kind: v } : null;
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const out: One = {};
  if (typeof o.kind === "string" && (KINDS as readonly string[]).includes(o.kind)) out.kind = o.kind;
  if (typeof o.wave === "string" && WAVES.includes(o.wave)) out.wave = o.wave as Sfx["wave"];
  const ranges: [keyof Sfx | "seed", number, number][] = [["from", 20, 8000], ["to", 20, 8000], ["attack", 0, 1], ["hold", 0, 2], ["fade", 0, 2], ["wobble", 0, 40], ["wobbleDepth", 0, 1], ["jump", 0.25, 4], ["jumpAt", 0, 1], ["duty", 0.05, 0.5], ["volume", 0, 1], ["seed", 0, 1e9]];
  for (const [k, lo, hi] of ranges) {
    const n = num(o[k], lo, hi);
    if (n !== undefined) (out as Record<string, number>)[k] = n;
  }
  return Object.keys(out).length ? out : null;
}

/** A sound from what the file says, or null. */
export function soundOf(v: unknown): Sound | null {
  if (typeof v === "string" && /\.wav$/i.test(v) && !v.includes(":") && !v.split(/[\\/]/).includes("..")) return { file: v.replace(/\\/g, "/").replace(/^\/+/, "") };
  if (v && typeof v === "object" && Array.isArray((v as { notes?: unknown }).notes)) {
    const notes = ((v as { notes: unknown[] }).notes).slice(0, 8).map(oneOf).filter((x): x is One => Boolean(x));
    return notes.length ? { notes } : null;
  }
  const one = oneOf(v);
  return one ? { notes: [one] } : null;
}

/** The whole file. Anything that isn't right is left out. */
export function parseSounds(text: string): Sounds {
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(text) as Record<string, unknown>;
  } catch {
    /* an unreadable file is an empty one */
  }
  const voices: Record<string, Sound> = {};
  const moments: Partial<Record<Moment, Sound>> = {};
  for (const [id, v] of Object.entries((j.voices as Record<string, unknown>) ?? {})) {
    const s = soundOf(v);
    if (s && /^[\w-]{1,40}$/.test(id)) voices[id] = s;
  }
  for (const [m, v] of Object.entries((j.moments as Record<string, unknown>) ?? {})) {
    const s = soundOf(v);
    if (s && m in MOMENTS) moments[m as Moment] = s;
  }
  return { voices, moments };
}

/** The samples of a synthesized sound: its notes one after another, each from its kind (if any) with its own settings. */
export function samplesOf(s: { notes: One[] }, seed = 1): Float32Array {
  const parts = s.notes.map((n, i) => {
    const start: Sfx = n.kind ? sfxOf(n.kind as SfxKind, n.seed ?? seed + i) : sfxOf("blip", n.seed ?? seed + i);
    const { kind: _k, seed: _s, ...own } = n;
    return render({ ...start, ...own }, (n.seed ?? seed) + i);
  });
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) (out.set(p, at), (at += p.length));
  return out;
}

// ---------- each device's own switches (localStorage: one person may want sounds, another at the same desk not) ----------

const KEY = "pdd-desk-sounds";
export type SoundPrefs = { on: boolean; volume: number; off: string[] };
export function soundPrefs(): SoundPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SoundPrefs>;
    return { on: Boolean(p.on), volume: typeof p.volume === "number" ? Math.min(1, Math.max(0, p.volume)) : 0.5, off: Array.isArray(p.off) ? p.off.filter((x) => typeof x === "string") : [] };
  } catch {
    return { on: false, volume: 0.5, off: [] };
  }
}
export function setSoundPrefs(p: Partial<SoundPrefs>) {
  localStorage.setItem(KEY, JSON.stringify({ ...soundPrefs(), ...p }));
  window.dispatchEvent(new Event(KEY));
}
export const SOUND_PREFS_EVENT = KEY;

// ---------- playing ----------

let ctx: AudioContext | null = null;
let lastAt = 0;
/** Play a sound (a moment's or a voice's) if this device has sounds on and that one isn't switched off. `key` is
 *  "voice:<id>" or the moment's name. Quiet ones are skipped when two come too close together. */
export async function play(sound: Sound | undefined, key: string, opts: { force?: boolean } = {}) {
  const prefs = soundPrefs();
  if (!sound || (!opts.force && (!prefs.on || prefs.off.includes(key)))) return;
  if (!opts.force && Date.now() - lastAt < 120) return;
  lastAt = Date.now();
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") await ctx.resume();
    let buf: AudioBuffer;
    if ("file" in sound) {
      const r = await fetch(`/api/vault/file?path=${encodeURIComponent(sound.file)}`);
      if (!r.ok) return;
      buf = await ctx.decodeAudioData(await r.arrayBuffer());
    } else {
      const samples = samplesOf(sound);
      buf = await ctx.decodeAudioData(wav(samples, RATE).buffer.slice(0) as ArrayBuffer);
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = prefs.volume;
    src.buffer = buf;
    src.connect(gain).connect(ctx.destination);
    src.start();
  } catch {
    /* no sound is better than an error */
  }
}
