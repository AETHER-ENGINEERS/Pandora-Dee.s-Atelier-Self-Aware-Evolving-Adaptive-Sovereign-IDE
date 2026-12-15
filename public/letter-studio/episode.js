// Episodes: several scenes, each with its own background, cast, moments and music; voices, effects and music in the
// Director; and playing or recording the whole thing. Works on the stage that animate.html runs (its globals).
(function () {
  const $ = (s) => document.querySelector(s);
  const uid = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let ep = null, at = 0, showing = false, ready = false, fade = 0, music = null, pending = null, stopMic = null;
  const title = (s) => s[0].toUpperCase() + s.slice(1);

  // ---- the panel ----
  const box = document.createElement("div");
  box.innerHTML = `
    <h3 style="margin-top:12px">Scenes</h3>
    <select id="eps" style="width:100%" aria-label="Scene"></select>
    <div class="row" style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px"><button id="epnew" title="A new, empty scene">+ Scene</button><button id="epcopy" title="A copy of this scene">⧉</button><button id="epname" title="Rename this scene">✎</button><button id="epup" title="Earlier">↑</button><button id="epdown" title="Later">↓</button><button id="epdel" title="Remove this scene">✕</button></div>
    <h3 style="margin-top:12px">Sound</h3>
    <div style="display:flex;gap:5px;flex-wrap:wrap"><button id="mic">🎤 Record a voice</button><button id="voicefile">⤓ Audio file</button></div>
    <p class="soft" id="voicenote" style="margin:4px 0">A voice recorded here goes with the next “Say it”. The mouth follows it.</p>
    <select id="addfx" style="width:100%" aria-label="Add a sound"></select>
    <button id="sounds" style="margin-top:5px">Manage my sounds…</button>
    <label style="margin-top:6px">Music <select id="music" style="max-width:150px"></select></label>
    <label>Music volume <input type="range" id="musicvol" min="0" max="1" step="0.05" value="0.5"></label>
    <label>Repeat the music <input type="checkbox" id="musicloop" checked></label>
    <h3 style="margin-top:12px">Episode</h3>
    <div style="display:flex;gap:5px;flex-wrap:wrap"><button id="epplay" class="on">▶ Play episode</button><button id="eprec">● Record episode</button><button id="epstop">■ Stop</button><button id="eppause" title="Freeze the scene and its sound">⏸ Pause</button></div>
    <input type="file" id="audiofile" accept="audio/*" hidden>`;
  $("#director").append(box);
  for (const [v, t] of [["sit", "Sit (if they can)"], ["loaf", "Lie down (if they can)"], ["stand", "Stand up"]]) {
    const o = document.createElement("option"); o.value = v; o.textContent = t; $("#addact").append(o); NAMES[v] = t.split(" (")[0]; LONG[v] = 0.4;
  }

  // sounds that are somebody's voice: kept out of the music list, and never repeated
  const voices = () => new Set((ep?.scenes || []).flatMap((s) => (s.moments || []).map((m) => m.voice).filter(Boolean)));
  const repeats = (s) => s.loop !== false && !voices().has(s.music);
  async function options() {
    const mine = await Sound.list(), spoken = voices(), tunes = mine.filter((s) => s.id === ep?.scenes[at].music || (s.kind !== "voice" && !spoken.has(s.id)));
    const fill = (sel, groups, value) => { sel.textContent = ""; for (const [v, t] of groups) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.append(o); } sel.value = value; if (sel.selectedIndex < 0) sel.value = ""; };
    voiceIds = new Set(mine.filter((s) => s.kind === "voice").map((s) => s.id));
    fill($("#addfx"), [["", "+ A sound here…"], ...Sound.effects.map((e) => ["fx:" + e, title(e)]), ...mine.map((s) => [s.id, (s.kind === "voice" ? "🎤 " : "") + s.name]), ["file", "From a file…"]], "");
    fill($("#music"), [["", "None"], ...Sound.tunes.map((t) => ["tune:" + t, title(t) + " (made here)"]), ...tunes.map((s) => [s.id, s.name]), ["library", "From my music library…"], ["make", "Make a new song…"], ["file", "From a file…"]], ep?.scenes[at].music ?? "");
  }
  const soundName = (id) => (id.startsWith("fx:") ? title(id.slice(3)) : (soundNames.get(id) || "a sound"));
  const soundNames = new Map();
  const remember = async () => { for (const s of await Sound.list()) soundNames.set(s.id, s.name); };

  // ---- keeping scenes ----
  const snapshot = () => ({ ...ep.scenes[at], bg: $("#scene").value, own: $("#scene").value === "own" && own ? ownData : ep.scenes[at].own, turns, moments: JSON.parse(JSON.stringify(moments)),
    cast: actors.map((a) => ({ id: a.id, rig: a.rig.name, x: Math.round(a.x), y: Math.round(a.y), size: a.size, face: a.face, mood: a.mood })) });
  let ownData = null, ownFrom = null;
  function ownPicture() {
    // the stage's own background picture, kept small enough to go in a scene
    if (own && own !== ownFrom) { const c = document.createElement("canvas"), k = Math.min(1, 1280 / own.width); c.width = own.width * k; c.height = own.height * k; c.getContext("2d").drawImage(own, 0, 0, c.width, c.height); ownData = c.toDataURL("image/jpeg", 0.88); ownFrom = own; }
  }
  async function keep() {
    if (!ready || showing || running >= 0 || !actors.length) return;
    ownPicture(); ep.scenes[at] = snapshot();
    try { await Sound.set("episode", { ...ep, at }); } catch { /* it just isn't remembered */ }
  }
  setInterval(keep, 2500);
  function scenes() {
    const sel = $("#eps"); sel.textContent = "";
    ep.scenes.forEach((s, i) => { const o = document.createElement("option"); o.value = i; o.textContent = (i + 1) + ". " + s.name; sel.append(o); });
    sel.value = at; $("#musicvol").value = ep.scenes[at].volume ?? 0.5; $("#musicloop").checked = ep.scenes[at].loop !== false;
  }
  async function show(i) {
    ready = false; at = Math.max(0, Math.min(ep.scenes.length - 1, i));
    const s = ep.scenes[at], on = [];
    for (const c of s.cast) { const r = await rigOf(c.rig); if (!r) continue; const a = performer(c.x); Object.assign(a, { id: c.id, y: c.y, size: c.size, face: c.face, mood: c.mood, rig: r, walk: { ...WALKS.Stroll } }); on.push(a); }
    if (on.length) { actors = on; me = actors[0]; rig = me.rig; walk = me.walk; choose(me); }
    if (s.own) { own = await load(s.own); ownData = s.own; ownFrom = own; }
    $("#scene").value = s.bg || "park";
    window.setPaused?.(false); running = -1; turns = Boolean(s.turns); moments = JSON.parse(JSON.stringify(s.moments || []));
    $("#taketurns").classList.toggle("on", turns); $("#atonce").classList.toggle("on", !turns);
    store.set("moments", moments); list(); scenes(); await options(); ready = true;
  }
  const blank = (name) => ({ id: uid(), name, bg: "park", own: null, music: "", volume: 0.5, turns: false, moments: [], cast: actors.map((a) => ({ id: a.id, rig: a.rig.name, x: Math.round(a.x), y: Math.round(a.y), size: a.size, face: a.face, mood: a.mood })) });
  $("#eps").onchange = async (e) => { const to = +e.target.value; await keep(); await show(to); };
  $("#epnew").onclick = async () => { await keep(); ep.scenes.splice(at + 1, 0, blank("Scene " + (ep.scenes.length + 1))); await show(at + 1); };
  $("#epcopy").onclick = async () => { await keep(); const s = JSON.parse(JSON.stringify(ep.scenes[at])); s.id = uid(); s.name += " again"; ep.scenes.splice(at + 1, 0, s); await show(at + 1); };
  $("#epname").onclick = async () => { const n = await askWords("What is this scene called?", ep.scenes[at].name); if (n) { ep.scenes[at].name = n.slice(0, 40); scenes(); await keep(); } };
  const shift = async (d) => { const to = at + d; if (to < 0 || to >= ep.scenes.length) return; await keep(); [ep.scenes[at], ep.scenes[to]] = [ep.scenes[to], ep.scenes[at]]; at = to; scenes(); await keep(); };
  $("#epup").onclick = () => shift(-1); $("#epdown").onclick = () => shift(1);
  $("#epdel").onclick = async () => { if (ep.scenes.length < 2) return hint("An episode needs at least one scene."); if (!(await askYes("Remove “" + ep.scenes[at].name + "”?", "Its moments go with it.", "Remove it"))) return; ep.scenes.splice(at, 1); await show(Math.max(0, at - 1)); await keep(); };

  // ---- voices, effects, music ----
  let fileFor = "voice";
  const note = (t) => ($("#voicenote").textContent = t);
  async function gotVoice(blob, name) {
    try { const id = await Sound.add(name, blob, "voice"), b = await Sound.buffer(id); pending = { id, seconds: b.duration }; await remember(); await options(); note("Voice ready (" + b.duration.toFixed(1) + " s). Press “Say it”; type words first only if you want a speech bubble."); }
    catch (e) { note("That sound couldn't be used: " + (e.message || e)); }
  }
  $("#mic").onclick = async () => {
    if (stopMic) { const done = stopMic; stopMic = null; $("#mic").textContent = "🎤 Record a voice"; $("#mic").classList.remove("on"); return gotVoice(await done(), "Voice " + StudioVideo.stamp()); }
    try { stopMic = await Sound.record(); $("#mic").textContent = "■ Stop"; $("#mic").classList.add("on"); note("Listening…"); } catch (e) { note(e.message || String(e)); }
  };
  $("#voicefile").onclick = () => { fileFor = "voice"; $("#audiofile").click(); };
  $("#audiofile").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const name = f.name.replace(/\.[^.]+$/, "");
    if (fileFor === "voice") return gotVoice(f, name);
    try { const id = await Sound.add(name, f); await Sound.buffer(id); await remember(); if (fileFor === "music") { ep.scenes[at].music = id; await keep(); } else await effect(id); await options(); }
    catch (x) { hint("That sound couldn't be used: " + (x.message || x)); }
  };
  // a sound kept as a voice goes in as a spoken line (the mouth moves, no bubble) and the character can walk while it plays
  let voiceIds = new Set();
  async function voiceLine(id) { const b = await Sound.buffer(id); moments.push({ type: "say", text: "", times: 0, voice: id, dur: b.duration, along: true, mood: me.mood, who: me.id, name: me.rig.name }); changedScene(); }
  async function effect(id) {
    const b = await Sound.buffer(id);
    moments.push({ type: "wait", s: Math.min(8, b.duration), sound: id, label: soundName(id), who: me.id, name: me.rig.name }); changedScene(); void Sound.play(id);
  }
  $("#addfx").onchange = (e) => { const v = e.target.value; e.target.value = ""; if (v === "file") { fileFor = "fx"; $("#audiofile").click(); } else if (v) { const known = voiceIds.has(v); (known ? voiceLine(v) : effect(v)).catch((x) => hint(x.message)); } };
  $("#music").onchange = async (e) => {
    const v = e.target.value;
    if (v === "file") { fileFor = "music"; $("#audiofile").click(); return; }
    if (v === "library" || v === "make") { e.target.value = ep.scenes[at].music || ""; return v === "library" ? fromLibrary() : makeNew(); }
    ep.scenes[at].music = v; await keep(); music?.stop(); music = null;
    if (v) { const h = await Sound.play(v, { volume: +$("#musicvol").value }); setTimeout(() => h.stop(), 4000); }
  };
  // a song from the desktop's music library, or a new one from its song maker, becomes this scene's music
  async function useSong(name, blob) {
    const id = await Sound.add(name, blob); await Sound.buffer(id); await remember(); ep.scenes[at].music = id; await options(); await keep();
    music?.stop(); music = await Sound.play(id, { volume: +$("#musicvol").value }); setTimeout(() => music?.stop(), 5000);
    hint("“" + name + "” is this scene's music.");
  }
  async function fromLibrary() {
    let tracks = [];
    try { const j = await (await fetch("/api/music/library")).json(); tracks = j.tracks || j.items || (Array.isArray(j) ? j : []); } catch { /* none */ }
    if (!tracks.length) return hint("The music library is empty, or can't be reached from here.");
    const d = document.createElement("dialog"), find = document.createElement("input"), got = document.createElement("div"), shut = document.createElement("button");
    d.style.cssText = "background:#27203f;color:#f3efff;border:1px solid #bd72f3;border-radius:14px;width:min(460px,96vw)";
    find.placeholder = "Find a song (" + tracks.length + ")"; find.style.width = "100%";
    got.style.cssText = "display:flex;flex-direction:column;gap:4px;max-height:50vh;overflow-y:auto;margin:8px 0"; shut.textContent = "Cancel"; shut.onclick = () => d.close();
    const fill = () => {
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean); got.textContent = "";
      for (const t of tracks.filter((t) => words.every((w) => (t.title + " " + t.artist + " " + t.album).toLowerCase().includes(w))).slice(0, 60)) {
        const b = document.createElement("button"); b.textContent = t.title + (t.artist ? " · " + t.artist : ""); b.style.textAlign = "left";
        b.onclick = async () => {
          d.close(); hint("Bringing “" + t.title + "” in…", true);
          try { const r = await fetch("/api/music/file?id=" + encodeURIComponent(t.id)); if (!r.ok) throw new Error("It couldn't be read."); await useSong(t.title.slice(0, 40), await r.blob()); }
          catch (x) { hint("That song couldn't be used here: " + (x.message || x)); }
        };
        got.append(b);
      }
    };
    find.oninput = fill; d.append(find, got, shut); d.onclose = () => d.remove(); document.body.append(d); fill(); d.showModal();
  }
  const songMaker = () => { for (const w of [window.parent, window.parent?.parent, window.top]) { try { if (w?.seasideMusic) return w.seasideMusic; } catch { /* not ours */ } } return null; };
  async function makeNew() {
    const m = songMaker(); if (!m) return hint("Open the studio inside SEASIDE to use the song maker.");
    const words = await askWords("What should the music be like?", "happy playful cartoon tune"); if (!words) return;
    const seconds = Math.max(10, Math.min(180, Number(await askWords("About how many seconds?", "30")) || 30)), from = Date.now();
    const tick = setInterval(() => note("♪ Making “" + words.slice(0, 30) + "”… " + Math.round((Date.now() - from) / 1000) + " s " + "♫♪♬♩"[((Date.now() - from) / 700 | 0) % 4]), 700);
    try { const r = await m.make({ words, seconds }, (t) => hint(t, true)); await useSong(r.title.slice(0, 40), r.audio); note("The new music is in this scene, and in your music library."); }
    catch (x) { note(x.message || String(x)); hint(""); }
    finally { clearInterval(tick); }
  }
  $("#musicvol").oninput = (e) => { ep.scenes[at].volume = +e.target.value; music?.volume(+e.target.value); };
  $("#musicloop").onchange = async (e) => { ep.scenes[at].loop = e.target.checked; await keep(); };
  // a "Say it" takes the voice that's waiting
  const plainSay = $("#addsay").onclick;
  const sayWithVoice = () => {
    if (!pending) return plainSay();
    // no words typed: the voice line has no speech bubble, only the moving mouth
    const words = $("#dline").value.trim();
    moments.push({ type: "say", text: words.slice(0, 90), mood: me.mood, times: 0, voice: pending.id, dur: pending.seconds, along: true, who: me.id, name: me.rig.name });
    pending = null; $("#dline").value = ""; document.activeElement?.blur(); note("Added, with its voice."); changedScene();
  };
  $("#addsay").onclick = sayWithVoice;
  $("#dline").addEventListener("keydown", (e) => { if (e.key === "Enter" && pending) { e.stopImmediatePropagation(); sayWithVoice(); } }, true);

  // what a moment does with sound, and sitting down and getting up
  const plainStart = start;
  start = function (m) {
    plainStart(m);
    const a = onStage(m);
    // jumping through the scene: nothing is played, only noted, and the lines count their time at once
    const jumping = window.jumping, known = jumping && m.voice ? Sound.have(m.voice) : null;
    if (jumping && m.type === "say") jumping.plays = jumping.plays.filter((p) => !(p.voice && p.a === a));
    if (jumping && m.type === "say" && known) {
      a.recorded = true;
      const env = Sound.loudness(known);
      a.env = env.some((v) => v > 0) ? env : null; a.said = 0; a.wordsT = known.duration + 0.35;
      if (!a.env) a.times = Math.max(1, Math.round(known.duration * 3.5));
      jumping.plays.push({ id: m.voice, voice: true, a });
    } else if (m.type === "say" && m.voice) {
      a.recorded = true;
      Promise.all([Sound.buffer(m.voice), Sound.play(m.voice)]).then(([b]) => {
        const env = Sound.loudness(b);
        // a clip the mouth can't follow (all one level, or silent) gets mouth movements by its length instead
        a.env = env.some((v) => v > 0) ? env : null; a.said = 0; a.wordsT = b.duration + 0.35;
        if (!a.env) { a.times = Math.max(1, Math.round(b.duration * 3.5)); }
        const open = env.filter((v) => v > 0).length;
        hint("Voice line: " + Math.round(b.duration) + " s long; " + (a.env ? "the mouth follows it (" + Math.round((open / env.length) * 100) + "% open)" : "the mouth moves by its length (the clip is too even to follow)") + ".");
      }, (e) => hint("That voice couldn't be played: " + (e.message || String(e))));
      a.wordsT = Math.max(a.wordsT, 2);
    } else if (m.type === "say") a.env = null;
    if (m.sound && jumping) jumping.plays.push({ id: m.sound, at: tclock });
    else if (m.sound) Sound.play(m.sound).catch((e) => hint(e.message || String(e)));
    if (m.type === "act" && ["sit", "loaf", "stand"].includes(m.act)) {
      const home = a.rig.poseOf || a.rig.name, base = everyone().find((c) => c.name === home), to = m.act === "stand" ? home : base?.poses?.[m.act];
      if (to) rigOf(to).then((r) => { a.rig = r; a.joints = {}; if (a === me) { rig = r; poseUI(); } });
    }
  };

  // ---- looking after the sounds kept on this device: preview, remove, and merge copies of the same file ----
  const used = (id) => ep.scenes.reduce((n, s) => n + (s.music === id ? 1 : 0) + (s.moments || []).filter((m) => m.voice === id || m.sound === id).length, 0);
  // (the scene on the stage keeps its moments in `moments`, which the next save would write back over a change made only to the saved copy)
  const swap = (from, to) => { for (const m of moments) { if (m.voice === from) m.voice = to; if (m.sound === from) m.sound = to; } if (ep.scenes[at].music === from) ep.scenes[at].music = to; for (const s of ep.scenes) { if (s.music === from) s.music = to; for (const m of s.moments || []) { if (m.voice === from) m.voice = to; if (m.sound === from) m.sound = to; } } };
  async function sameFiles() {
    const all = await Sound.list(), seen = new Map(), copies = [];
    for (const s of all) {
      const blob = await Sound.get("sound:" + s.id), key = s.name + "|" + (blob ? blob.size : s.id);
      if (seen.has(key)) copies.push([s.id, seen.get(key)]); else seen.set(key, s.id);
    }
    return copies;
  }
  async function manageSounds() {
    await keep();
    const d = document.createElement("dialog"), box = document.createElement("div"), top = document.createElement("div");
    d.style.cssText = "background:#27203f;color:#f3efff;border:1px solid #bd72f3;border-radius:14px;width:min(460px,96vw)";
    top.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin:6px 0"; box.style.cssText = "display:flex;flex-direction:column;gap:4px;max-height:50vh;overflow-y:auto";
    const finish = async () => { d.close(); await show(at); };
    const paint = async () => {
      const all = await Sound.list(), copies = await sameFiles(); box.textContent = ""; top.textContent = "";
      const b = (t, fn, host) => { const x = document.createElement("button"); x.textContent = t; x.onclick = fn; host.append(x); return x; };
      if (copies.length) b("Merge " + copies.length + " copies of the same file", async () => { for (const [dup, keep_] of copies) { swap(dup, keep_); await Sound.remove(dup); } await paint(); }, top);
      b("Done", finish, top);
      if (!all.length) box.textContent = "No sounds are kept here yet.";
      for (const s of all) {
        const row = document.createElement("div"), name = document.createElement("span"), n = used(s.id), dup = copies.some(([x]) => x === s.id);
        row.style.cssText = "display:flex;gap:5px;align-items:center"; name.style.cssText = "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
        name.textContent = s.name + (s.kind === "voice" ? " (voice)" : "") + (dup ? " · copy" : "") + (n ? " · in use" : "");
        row.append(name);
        b("▶", () => Sound.play(s.id).catch((e) => hint(e.message)), row);
        b("🎤", async () => { s.kind = s.kind === "voice" ? "" : "voice"; await Sound.set("sounds", all); await options(); await paint(); }, row).title = s.kind === "voice" ? "This is a voice: the mouth follows it. Click to make it an ordinary sound." : "Make this a voice, so the mouth follows it";
        b("✕", async () => { if (n && !(await askYes("Remove “" + s.name + "”?", "It is used in " + n + " place" + (n > 1 ? "s" : "") + ", which will go silent.", "Remove it"))) return; swap(s.id, s.kind === "voice" ? undefined : ""); await Sound.remove(s.id); await paint(); }, row);
        box.append(row);
      }
    };
    d.append(top, box); d.onclose = () => d.remove(); document.body.append(d); await paint(); d.showModal();
  }
  $("#sounds").onclick = manageSounds;

  // ---- the whole episode ----
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.overlay = (g) => { if (fade > 0) { g.fillStyle = "rgba(8,6,16," + fade + ")"; g.fillRect(0, 0, W, H); } };
  const dim = async (to) => { const from = fade; for (let i = 1; i <= 10; i++) { fade = from + ((to - from) * i) / 10; await wait(35); } };
  async function playAll(record) {
    if (showing) return;
    await keep(); const back = at; showing = true; Sound.audio();
    try {
      fade = 1;
      if (record && !recorder) $("#rec").click();
      for (let i = 0; i < ep.scenes.length && showing; i++) {
        await show(i); ready = false;
        const s = ep.scenes[i];
        music?.stop(); music = s.music ? await Sound.play(s.music, { volume: s.volume ?? 0.5, loop: repeats(s) }).catch(() => null) : null;
        await dim(0);
        if (moments.length) { begin(0); while (showing && (running >= 0 || actors.some((a) => a.wordsT > 0 || a.path.length))) await wait(100); } else await wait(3000);
        await wait(600);
        if (showing) await dim(1);
      }
    } finally {
      window.setPaused?.(false); music?.stop(); music = null; Sound.hush(); running = -1;
      if (record && recorder) recorder.stop();
      fade = 0; showing = false; await show(back);
    }
  }
  $("#epplay").onclick = () => playAll(false);
  $("#eprec").onclick = () => playAll(true);
  $("#epstop").onclick = () => { window.setPaused?.(false); showing = false; running = -1; actors.forEach((a) => { a.path = []; a.wordsT = 0; }); Sound.hush(); };
  // playing one scene brings its music in too
  const playScene = $("#playall").onclick;
  $("#playall").onclick = async () => {
    await keep(); Sound.audio(); music?.stop();
    const s = ep.scenes[at]; music = s.music ? await Sound.play(s.music, { volume: s.volume ?? 0.5, loop: repeats(s) }).catch(() => null) : null;
    await playScene();
    const end = setInterval(() => { if (running < 0 && !actors.some((a) => a.wordsT > 0)) { clearInterval(end); music?.stop(); music = null; } }, 400);
  };

  // ---- jumping to a moment in time (from the timeline) ----
  // The scene is run again from its start, unseen and silent, up to that time; then its music and whatever voice or
  // effect is still sounding start from the right place. Left paused if it was paused, or wasn't playing at all.
  let jumpBusy = false;
  async function jump(T) {
    if (jumpBusy) return;
    if (showing) return hint("Jumping works while a single scene plays. Stop the episode first.");
    if (!moments.length) return;
    jumpBusy = true;
    try {
      const wasPaused = window.paused, wasRunning = running >= 0;
      await keep(); Sound.audio();
      const s = ep.scenes[at];
      // everything this scene sounds, decoded now so the jump itself never waits
      await Promise.all([...new Set([...moments.flatMap((m) => [m.voice, m.sound]).filter(Boolean), s.music].filter(Boolean))].map((id) => Sound.buffer(id).catch(() => null)));
      window.setPaused?.(false); Sound.hush(); music?.stop(); music = null;
      // the cast back where the scene starts
      for (const c of s.cast || []) {
        const a = actors.find((x) => x.id === c.id); if (!a) continue;
        const r = await rigOf(c.rig); if (r) { a.rig = r; a.joints = {}; }
        Object.assign(a, { x: c.x, y: c.y, size: c.size, face: c.face, mood: c.mood, path: [], wordsT: 0, said: 0, env: null });
      }
      const sp = Math.max(0.05, +$("#speed").value), plan = { plays: [] };
      window.jumping = plan; begin(0);
      const to = Math.max(0, T);
      for (let n = 0; running >= 0 && tclock < to && n < 60 * 3600; n++) { for (const a of actors) as(a, () => advance(1 / 60)); direct(1 / 60); }
      window.jumping = null;
      if (running < 0) { hint("That is past the end of the scene."); return; }
      for (const a of actors) { as(a, () => settle(pose(), 1)); as(a, () => settle(pose(), 1)); }
      const real = tclock / sp;
      const music_ = s.music && Sound.have(s.music);
      if (music_ && (repeats(s) || real < music_.duration)) music = await Sound.play(s.music, { volume: s.volume ?? 0.5, loop: repeats(s), offset: real }).catch(() => null);
      for (const p of plan.plays) {
        const b = Sound.have(p.id); if (!b) continue;
        const off = p.voice ? p.a.said : (tclock - p.at) / sp;
        if (p.voice ? p.a.wordsT > 0 && off < b.duration : off < b.duration) Sound.play(p.id, { offset: off }).catch(() => {});
      }
      if (music) { const mine = music; const end = setInterval(() => { if (music !== mine) clearInterval(end); else if (running < 0 && !window.paused && !actors.some((a) => a.wordsT > 0)) { clearInterval(end); mine.stop(); music = null; } }, 400); }
      if (wasPaused || !wasRunning) window.setPaused?.(true);
      hint("Jumped to " + (Math.round(tclock * 10) / 10) + " s." + (wasPaused || !wasRunning ? " Paused there; add moves, then Continue." : ""));
    } finally { window.jumping = null; jumpBusy = false; }
  }

  // ---- starting up: once the first character is on stage ----
  const begun = setInterval(async () => {
    if (!actors.length || !actors[0].rig) return;
    clearInterval(begun);
    await remember();
    const saved = await Sound.get("episode");
    if (saved?.scenes?.length) { ep = { scenes: saved.scenes }; await show(saved.at || 0); }
    else { ep = { scenes: [blank("Scene 1")] }; ep.scenes[0].moments = JSON.parse(JSON.stringify(moments)); ep.scenes[0].turns = turns; scenes(); await options(); ready = true; }
    window.episode = { get scenes() { return ep.scenes; }, get showing() { return showing; }, get musicName() { const m = ep.scenes[at]?.music; return m ? soundName(m) : ""; }, show, playAll, keep, jump };
  }, 200);
})();
