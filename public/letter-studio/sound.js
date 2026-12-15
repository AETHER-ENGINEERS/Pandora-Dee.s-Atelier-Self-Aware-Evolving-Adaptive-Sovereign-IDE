// The studio's sound: recorded voices and audio files kept on this device, a few effects and little tunes made here
// from nothing, and one mix that both the speakers and a video recording hear.
window.Sound = (function () {
  let ctx = null, master = null, tape = null;
  const live = new Set(), decoded = new Map();
  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.connect(ctx.destination);
      tape = ctx.createMediaStreamDestination();
      master.connect(tape);
    }
    if (ctx.state === "suspended" && !window.paused) void ctx.resume();
    return ctx;
  }
  // ---- kept on this device ----
  const db = new Promise((ok) => {
    try {
      const r = indexedDB.open("seaside-studio", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  async function kv(mode, fn) {
    const d = await db;
    if (!d) throw new Error("This browser won't keep sounds.");
    return new Promise((ok, no) => { const t = d.transaction("kv", mode), r = fn(t.objectStore("kv")); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); });
  }
  const get = (k) => kv("readonly", (s) => s.get(k)).catch(() => undefined);
  const set = (k, v) => kv("readwrite", (s) => s.put(v, k));
  let names = null;
  const list = async () => (names ??= (await get("sounds")) || []);
  // the same file brought in again is the same sound, not another entry in the lists
  async function add(name, blob, kind = "") {
    const known = (await list()).find((s) => s.name === name.slice(0, 40) && s.size === blob.size);
    if (known) return known.id;
    const id = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await set("sound:" + id, blob);
    const all = [...(await list()), { id, name: name.slice(0, 40), size: blob.size, ...(kind ? { kind } : {}) }];
    await set("sounds", all);
    names = all;
    return id;
  }

  // ---- effects and tunes made here ----
  function made(seconds, wave) {
    const a = audio(), n = Math.round(seconds * a.sampleRate), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = wave(i / a.sampleRate, seconds);
    return b;
  }
  const sine = (f, t) => Math.sin(2 * Math.PI * f * t);
  const glide = (from, to, seconds, shape = (t, s) => Math.sin((Math.PI * t) / s)) => { let phase = 0, last = 0; return made(seconds, (t, s) => { const f = from + (to - from) * (t / s); phase += 2 * Math.PI * f * (t - last); last = t; return Math.sin(phase) * 0.35 * shape(t, s); }); };
  const EFFECTS = {
    pop: () => glide(260, 900, 0.12),
    boing: () => made(0.6, (t) => sine(180 + 90 * Math.sin(t * 40) * (1 - t / 0.6), t) * 0.35 * (1 - t / 0.6)),
    ding: () => made(0.9, (t) => (sine(1320, t) + 0.5 * sine(1980, t)) * 0.22 * Math.exp(-t * 4.5)),
    whoosh: () => made(0.5, (t, s) => (Math.random() * 2 - 1) * 0.22 * Math.sin((Math.PI * t) / s) ** 2),
    squeak: () => glide(1400, 900, 0.18),
    thud: () => made(0.35, (t) => (sine(70, t) + (Math.random() - 0.5) * 0.3) * 0.55 * Math.exp(-t * 13)),
  };
  const note = (n) => 440 * 2 ** ((n - 69) / 12);
  function tune(steps, beat, voice, bass) {
    return made(steps.length * beat, (t) => {
      const i = Math.floor(t / beat), q = (t % beat) / beat, n = steps[i % steps.length], low = bass[Math.floor(i / 4) % bass.length];
      const env = Math.min(1, q * 25) * Math.exp(-q * 2.6);
      return (n ? voice(note(n), t) * env * 0.14 : 0) + sine(note(low), t) * 0.07 * Math.min(1, ((i % 4) + q) * 6) * Math.exp(-((i % 4) + q) * 0.4);
    });
  }
  const soft = (f, t) => sine(f, t) + 0.3 * sine(2 * f, t);
  const TUNES = {
    sunny: () => tune([72, 76, 79, 76, 74, 77, 81, 77, 76, 79, 84, 79, 74, 77, 79, 0], 0.24, soft, [48, 53, 55, 43]),
    sleepy: () => tune([69, 0, 72, 0, 76, 0, 74, 0, 67, 0, 71, 0, 72, 0, 0, 0], 0.46, (f, t) => sine(f, t), [45, 41, 43, 45]),
    bouncy: () => tune([60, 64, 67, 64, 60, 64, 67, 72, 62, 65, 69, 65, 59, 62, 67, 71], 0.18, (f, t) => Math.sign(sine(f, t)) * 0.5, [36, 36, 38, 43]),
  };
  async function buffer(id) {
    if (decoded.has(id)) return decoded.get(id);
    let b;
    if (id.startsWith("fx:")) b = EFFECTS[id.slice(3)]?.();
    else if (id.startsWith("tune:")) b = TUNES[id.slice(5)]?.();
    else { const blob = await get("sound:" + id); if (blob) b = await audio().decodeAudioData(await blob.arrayBuffer()); }
    if (!b) throw new Error("That sound isn't on this device.");
    decoded.set(id, b);
    return b;
  }
  // how loud it is, thirty times a second (0..1), for a mouth to follow
  function loudness(b) {
    const d = b.getChannelData(0), step = Math.max(1, Math.floor(b.sampleRate / 30)), out = [];
    for (let i = 0; i < d.length; i += step) { let s = 0; const end = Math.min(d.length, i + step); for (let j = i; j < end; j++) s += d[j] * d[j]; out.push(Math.sqrt(s / (end - i))); }
    // measured against the speech itself, not the loudest click or sting: the 95th loudest of a hundred is "full"
    const sorted = [...out].sort((a, b) => a - b), top = Math.max(0.01, sorted[Math.floor(sorted.length * 0.95)] ?? 0), quiet = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
    // quiet clips count too: the mouth is judged against the clip's own level, never against a fixed one
    const shut = Math.max(top * 0.12, quiet * 1.6);
    return out.map((v) => (v <= shut ? 0 : Math.min(1, (v / top) * 1.2)));
  }
  // a sound that is already decoded, or nothing (so a jump through the scene needn't wait)
  const have = (id) => decoded.get(id) || null;
  // `offset`: start part-way in, for jumping into the middle of a scene
  async function play(id, { volume = 1, loop = false, offset = 0 } = {}) {
    const a = audio(), b = await buffer(id), src = a.createBufferSource(), gain = a.createGain();
    src.buffer = b; src.loop = loop; gain.gain.value = volume; src.connect(gain); gain.connect(master);
    const handle = { duration: b.duration, started: a.currentTime, ended: false, stop: () => { try { src.stop(); } catch { /* done already */ } handle.ended = true; live.delete(handle); }, volume: (v) => (gain.gain.value = v) };
    src.onended = () => { handle.ended = true; live.delete(handle); };
    live.add(handle); src.start(0, offset > 0 ? offset % b.duration : 0);
    return handle;
  }
  const hush = () => [...live].forEach((h) => h.stop());
  const clock = () => audio().currentTime;
  async function remove(id) {
    const all = (await list()).filter((s) => s.id !== id);
    await kv("readwrite", (s) => s.delete("sound:" + id));
    await set("sounds", all); names = all; decoded.delete(id);
  }
  async function rename(id, name) { const all = (await list()).map((s) => (s.id === id ? { ...s, name: name.slice(0, 40) } : s)); await set("sounds", all); names = all; }
  const withAudio = (stream) => { audio(); for (const t of tape.stream.getAudioTracks()) stream.addTrack(t.clone()); return stream; };
  // ---- the microphone (browsers allow it on this computer and on https addresses) ----
  async function record() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("This browser won't let the page use a microphone here. Use “Audio file” instead: on a phone it can record.");
    audio();
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true }), parts = [], r = new MediaRecorder(mic);
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.start();
    return () => new Promise((ok) => { r.onstop = () => { mic.getTracks().forEach((t) => t.stop()); ok(new Blob(parts, { type: r.mimeType })); }; r.stop(); });
  }
  return { audio, list, add, get, set, buffer, have, loudness, play, hush, clock, remove, rename, withAudio, record, effects: Object.keys(EFFECTS), tunes: Object.keys(TUNES) };
})();
