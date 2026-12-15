// The timeline and the pause button. The timeline lays the scene's moments out in time, one row for each character,
// with the voice clips drawn as their loudness so a walk or an action can be lined up with what is said.
// The timing is a plan: a walk's length comes from its path and pace, a voice line's from its clip.
(function () {
  const panel = $("#timeline"), scroller = $("#tlscroll"), cv = $("#tlc"), head = $("#tlhead"), zoom = $("#tlzoom");
  const G = cv.getContext("2d"), LEFT = 92, TOP = 22, LANE = 34;
  let open = false, pps = +zoom.value, rects = [], total = 10, drag = null;
  const envs = new Map();
  const COLOR = { walk: "#4aa3ff", say: "#d98cff", act: "#ffc857", wait: "#58d6a0" };

  // ---- pause ----
  window.paused = false;
  window.setPaused = (on) => {
    if (window.paused === on) return;
    window.paused = on;
    try { const c = Sound.audio(); if (on) void c.suspend(); else void c.resume(); } catch { /* no sound yet */ }
    try { if (recorder) { if (on) recorder.pause(); else recorder.resume(); } } catch { /* not recording */ }
    for (const b of document.querySelectorAll("#pausebtn,#eppause")) { b.textContent = on ? "▶ Continue" : "⏸ Pause"; b.classList.toggle("on", on); }
    hint(on ? "Paused. Add or change moves, then press Continue." : "");
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#pausebtn,#eppause")) return;
    if (!window.paused && running < 0 && !window.episode?.showing) return hint("Play the scene first, then pause it.");
    window.setPaused(!window.paused);
  });

  // ---- planning the time ----
  const pathSecs = (m) => {
    const pace = m.tune?.pace || 150; let s = 0;
    for (let i = 1; i < m.path.length; i++) { const a = m.path[i - 1], b = m.path[i]; s += Math.hypot(b.x - a.x, b.y - a.y) / (pace * (0.55 + 0.45 * ((a.y + b.y) / 2 / H))); }
    return Math.max(0.3, s);
  };
  function dur(m) {
    if (m.type === "walk") return pathSecs(m);
    if (m.type === "act") return LONG[m.act] || 1.5;
    if (m.type === "wait") return m.s;
    if (m.type !== "say") return 0;
    if (m.voice) {
      if (m.dur) return m.dur + 0.35;
      m.dur = 2; Sound.buffer(m.voice).then((b) => { m.dur = b.duration; draw(); }).catch(() => {});
      return 2;
    }
    const t = m.times > 0 ? Math.min(60, Math.round(m.times)) : beats(m.text);
    return Math.max(1.6, t * BEAT + 0.8);
  }
  function plan() {
    const items = [], meets = [], rowOf = new Map(), sayEnd = new Map();
    for (const m of moments) if (m.type !== "meet") { const a = onStage(m); if (!rowOf.has(a)) rowOf.set(a, rowOf.size); }
    const add = (m, i, t0) => { const a = onStage(m), t1 = t0 + dur(m); items.push({ m, i, row: rowOf.get(a), t0, t1 }); if (m.type === "say") sayEnd.set(a, t1); return t1; };
    if (turns) {
      let at = 0, i = 0;
      while (i < moments.length) {
        let j = i; while (moments[j + 1]?.together) j++;
        let start = at;
        for (let n = i; n <= j; n++) { const m = moments[n]; if (m.type === "say" && !m.over) start = Math.max(start, sayEnd.get(onStage(m)) || 0); }
        let end = start;
        for (let n = i; n <= j; n++) { const m = moments[n]; if (m.type === "meet") { meets.push(start); continue; } const t1 = add(m, n, start); if (!(m.type === "say" && m.along)) end = Math.max(end, t1); }
        at = end; i = j + 1;
      }
    } else {
      const cur = new Map(), now = (a) => cur.get(a) || 0;
      moments.forEach((m, i) => {
        if (m.type === "meet") { const t = Math.max(0, ...[...rowOf.keys()].map(now)); for (const a of rowOf.keys()) cur.set(a, t); meets.push(t); return; }
        const a = onStage(m); let t0 = now(a);
        if (m.type === "say" && !m.over) t0 = Math.max(t0, sayEnd.get(a) || 0);
        const t1 = add(m, i, t0); cur.set(a, m.type === "say" && m.along ? t0 : t1);
      });
    }
    return { items, meets, rows: [...rowOf.keys()] };
  }

  // ---- drawing ----
  function voiceEnv(id) {
    if (envs.has(id)) return envs.get(id);
    envs.set(id, null);
    Sound.buffer(id).then((b) => { envs.set(id, Sound.loudness(b)); draw(); }).catch(() => {});
    return null;
  }
  function label(text, x, y, w) {
    G.save(); G.beginPath(); G.rect(x, y, w, LANE - 8); G.clip(); G.fillStyle = "#111"; G.font = "12px system-ui, sans-serif"; G.textBaseline = "middle"; G.fillText(text, x + 5, y + (LANE - 8) / 2); G.restore();
  }
  function text(m) {
    if (m.type === "walk") return "Walk (" + m.walk + ")";
    if (m.type === "act") return NAMES[m.act] || m.act;
    if (m.type === "wait") return (m.sound ? "♪ " + (m.label || "Sound") : "Wait") + " " + m.s + "s";
    return m.voice && !m.text ? "🎤 voice" : "“" + m.text + "”";
  }
  function draw() {
    if (!open) return;
    const p = plan(); rects = [];
    total = Math.max(5, ...p.items.map((x) => x.t1)) + 1;
    // each character has a row for moving and, if they speak, a row for speaking, so a line said while walking stays visible
    const laneOf = new Map(), names = []; let n = 0;
    p.rows.forEach((a, r) => { laneOf.set(r + ":m", n++); names.push([a.rig.name, n - 1]); if (p.items.some((x) => x.row === r && x.m.type === "say")) laneOf.set(r + ":s", n++); });
    const music = window.episode?.musicName || "", lanes = n + (music ? 1 : 0);
    cv.width = Math.max(scroller.clientWidth - 4, LEFT + total * pps + 30); cv.height = TOP + Math.max(1, lanes) * LANE + 6;
    G.clearRect(0, 0, cv.width, cv.height);
    G.fillStyle = "#b7abd8"; G.font = "11px system-ui, sans-serif"; G.textBaseline = "alphabetic";
    const every = pps >= 60 ? 1 : pps >= 30 ? 2 : 5;
    for (let s = 0; s <= total; s += every) { const x = LEFT + s * pps; G.fillRect(x, TOP - 6, 1, 6); G.fillText(s + "s", x + 3, TOP - 8); G.fillStyle = "#3d336044"; G.fillRect(x, TOP, 1, cv.height); G.fillStyle = "#b7abd8"; }
    let lane = 0;
    if (music) { const y = TOP + 4; G.fillStyle = "#8b7cf6"; G.globalAlpha = 0.55; G.fillRect(LEFT, y, total * pps, LANE - 8); G.globalAlpha = 1; label("♪ " + music, LEFT, y, total * pps); G.fillStyle = "#f3efff"; G.font = "12px system-ui"; G.fillText("Music", 6, y + 17); lane = 1; }
    for (const [name, l] of names) { G.fillStyle = "#f3efff"; G.font = "12px system-ui"; G.fillText(name.slice(0, 12), 6, TOP + (l + lane) * LANE + 21); }
    for (const [k, l] of laneOf) if (k.endsWith(":s")) { G.fillStyle = "#b7abd8"; G.font = "11px system-ui"; G.fillText("speaking", 6, TOP + (l + lane) * LANE + 21); }
    for (const it of p.items) {
      const y = TOP + (laneOf.get(it.row + (it.m.type === "say" ? ":s" : ":m")) + lane) * LANE + 4, x = LEFT + it.t0 * pps, w = Math.max(6, (it.t1 - it.t0) * pps), m = it.m;
      const kind = m.type === "say" ? "say" : m.type;
      G.fillStyle = COLOR[kind] || "#999"; G.globalAlpha = m.type === "say" && m.along ? 0.8 : 1; G.beginPath(); G.roundRect(x, y, w, LANE - 8, 5); G.fill(); G.globalAlpha = 1;
      if (m.type === "say" && m.voice) {
        const env = voiceEnv(m.voice);
        if (env) { G.fillStyle = "#4a1d63"; for (let px = 0; px < w; px += 2) { const v = env[Math.floor((px / pps) * 30)] || 0; if (v > 0) { const h = Math.max(2, v * (LANE - 12)); G.fillRect(x + px, y + (LANE - 8) / 2 - h / 2, 1.5, h); } } }
      } else label(text(m), x, y, w);
      if (m.type === "say" && m.voice && m.text) label("“" + m.text + "”", x, y, w);
      if (m.type === "say" && m.along) { G.strokeStyle = "#fff"; G.setLineDash([4, 3]); G.strokeRect(x + 0.5, y + 0.5, w - 1, LANE - 9); G.setLineDash([]); }
      rects.push({ x, y, w, h: LANE - 8, it });
    }
    G.strokeStyle = "#fff8"; G.setLineDash([5, 4]);
    for (const t of p.meets) { const x = LEFT + t * pps; G.beginPath(); G.moveTo(x, TOP); G.lineTo(x, cv.height); G.stroke(); }
    G.setLineDash([]);
    updateHead();
  }
  window.timelineRefresh = draw;
  function updateHead() {
    if (!open) return;
    const on = running >= 0 || window.paused;
    head.hidden = !on; if (!on) return;
    const x = LEFT + tclock * pps; head.style.left = x + "px";
    if (running >= 0 && !window.paused && x > scroller.scrollLeft + scroller.clientWidth - 60) scroller.scrollLeft = x - 120;
  }
  window.timelineHead = () => {
    if (window.paused && running < 0 && !window.episode?.showing) window.setPaused(false);
    updateHead();
  };

  // ---- using it ----
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = (pt) => rects.find((r) => pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h);
  const edge = (pt) => rects.find((r) => r.it.m.type === "wait" && Math.abs(pt.x - (r.x + r.w)) < 9 && pt.y >= r.y && pt.y <= r.y + r.h);
  // jumping: the ruler and any empty space go to that time (the ruler can be dragged to scrub); a block goes to its start
  const timeAt = (pt) => Math.max(0, (pt.x - LEFT) / pps);
  let scrub = false, jumpTimer = 0, jumpAt = -1;
  const jumpTo = (t) => { if (!window.episode?.jump) return; jumpAt = t; window.episode.jump(t); };
  cv.onpointerdown = (e) => {
    const pt = at(e), ed = edge(pt);
    if (ed) { drag = ed; cv.setPointerCapture(e.pointerId); return; }
    const r = hit(pt);
    if (!r) { if (pt.x < LEFT) return; scrub = true; cv.setPointerCapture(e.pointerId); jumpTo(timeAt(pt)); return; }
    document.querySelectorAll("#moments .moment").forEach((d) => d.classList.toggle("pick", +d.dataset.i === r.it.i));
    document.querySelector('#moments .moment.pick')?.scrollIntoView({ block: "nearest" });
    // a double-click edits a wait instead, so the jump waits a moment to see whether one comes
    clearTimeout(jumpTimer); jumpTimer = setTimeout(() => jumpTo(r.it.t0), r.it.m.type === "wait" ? 280 : 0);
  };
  cv.onpointermove = (e) => {
    const pt = at(e);
    if (scrub) { const t = timeAt(pt); if (Math.abs(t - jumpAt) > 0.25) jumpTo(t); return; }
    if (drag) { drag.it.m.s = Math.min(600, Math.max(0.1, Math.round(((pt.x - drag.x) / pps) * 10) / 10)); draw(); return; }
    cv.style.cursor = edge(pt) ? "ew-resize" : hit(pt) ? "pointer" : "default";
  };
  cv.onpointerup = cv.onpointercancel = () => { scrub = false; if (!drag) return; drag = null; changedScene(); };
  cv.ondblclick = async (e) => {
    clearTimeout(jumpTimer);
    const r = hit(at(e)); if (!r || r.it.m.type !== "wait") return;
    const t = parseFloat((await askWords("How many seconds?", String(r.it.m.s))).replace(",", "."));
    if (t > 0) { r.it.m.s = Math.min(600, Math.round(t * 10) / 10); changedScene(); }
  };
  zoom.oninput = () => { pps = +zoom.value; draw(); };
  const toggle = (on) => { open = on; panel.hidden = !on; $("#tlbtn").classList.toggle("on", on); if (on) draw(); };
  $("#tlbtn").onclick = () => toggle(!open);
  $("#tlclose").onclick = () => toggle(false);
})();
