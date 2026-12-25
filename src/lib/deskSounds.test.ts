// Desk sounds (deskSounds.ts): the vault file the characters write, read safely.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSounds, samplesOf, soundOf } from "./deskSounds.ts";

test("a chime of a few notes, a kind, a setting object and a vault WAV are all sounds", () => {
  const s = parseSounds(
    JSON.stringify({
      voices: { dee: { notes: [{ wave: "triangle", from: 131, to: 392, wobble: 5, wobbleDepth: 0.05 }, { kind: "blip", volume: 0.3 }] }, jade: { wave: "sine", from: 659, to: 330 } },
      moments: { join: "powerup", picture: "Sounds/shutter.wav", nonsense: "coin" },
    }),
  );
  assert.equal(s.voices.dee && "notes" in s.voices.dee ? s.voices.dee.notes.length : 0, 2);
  assert.deepEqual(s.moments.join, { notes: [{ kind: "powerup" }] });
  assert.deepEqual(s.moments.picture, { file: "Sounds/shutter.wav" });
  assert.equal("nonsense" in s.moments, false, "only the desk's own moments");
});

test("anything out of range is kept within what sounds right, and junk is left out", () => {
  assert.deepEqual(soundOf({ wave: "sine", from: 99999, volume: 9 }), { notes: [{ wave: "sine", from: 8000, volume: 1 }] });
  assert.equal(soundOf({ wave: "kazoo" }), null);
  assert.equal(soundOf("../secrets.wav"), null);
  assert.equal(soundOf("C:/x.wav"), null);
  assert.deepEqual(parseSounds("not json"), { voices: {}, moments: {} });
});

test("a chime's notes play one after another", () => {
  const one = samplesOf({ notes: [{ wave: "sine", from: 440, attack: 0, hold: 0.1, fade: 0 }] });
  const two = samplesOf({ notes: [{ wave: "sine", from: 440, attack: 0, hold: 0.1, fade: 0 }, { wave: "sine", from: 660, attack: 0, hold: 0.1, fade: 0 }] });
  assert.ok(two.length >= one.length * 2 - 2 && one.length > 1000);
});
