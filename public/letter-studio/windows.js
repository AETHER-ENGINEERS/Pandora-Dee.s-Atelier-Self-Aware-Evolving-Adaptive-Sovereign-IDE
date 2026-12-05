// The studio's pop-ups as little windows: dragged by their top bar (mouse or finger), resized from the corner.
(function () {
  const css = document.createElement("style");
  css.textContent = `
    dialog[open] { resize: both; overflow: auto; max-width: 98vw !important; max-height: 96vh !important; min-width: 260px; min-height: 160px; padding-top: 0; }
    .win-grip { position: sticky; top: 0; z-index: 3; margin: 0 -1em 8px; padding: 5px; text-align: center; cursor: move; touch-action: none; user-select: none;
      background: var(--line); opacity: .95; letter-spacing: 3px; font-size: 13px; }`;
  document.head.append(css);
  function hold(dlg) {
    let from = null;
    const grip = () => {
      if (!dlg.open || dlg.querySelector(":scope > .win-grip")) return;
      const g = document.createElement("div");
      g.className = "win-grip";
      g.textContent = "⠿ drag ⠿";
      g.onpointerdown = (e) => {
        const r = dlg.getBoundingClientRect();
        from = { x: e.clientX - r.left, y: e.clientY - r.top };
        g.setPointerCapture(e.pointerId);
        // where it is now, and its size kept, before it leaves the middle
        Object.assign(dlg.style, { position: "fixed", margin: "0", inset: "auto", left: r.left + "px", top: r.top + "px", width: r.width + "px" });
      };
      g.onpointermove = (e) => {
        if (!from) return;
        dlg.style.left = Math.max(60 - dlg.offsetWidth, Math.min(innerWidth - 60, e.clientX - from.x)) + "px";
        dlg.style.top = Math.max(0, Math.min(innerHeight - 40, e.clientY - from.y)) + "px";
      };
      g.onpointerup = g.onpointercancel = () => (from = null);
      dlg.prepend(g);
    };
    new MutationObserver(grip).observe(dlg, { attributes: true, childList: true });
    grip();
  }
  document.querySelectorAll("dialog").forEach(hold);
  // Questions: SEASIDE's own windows and fields when the page is inside the desktop; the same sort of window in the page
  // otherwise. Never the browser's pop-ups, which leave some phones' keyboards stuck open.
  const desktop = () => { for (const w of [window.parent, window.parent?.parent, window.top]) { try { if (w?.seasideAsk) return w.seasideAsk; } catch { /* not ours */ } } return null; };
  function asking(title, body, input, buttons) {
    return new Promise((done) => {
      const d = document.createElement("dialog"), f = document.createElement("form"), h = document.createElement("h3");
      d.style.cssText = "background:#27203f;color:#f3efff;border:1px solid #bd72f3;border-radius:14px;width:min(380px,94vw)";
      f.method = "dialog"; h.textContent = title; h.style.margin = "4px 0 8px"; f.append(h);
      if (body) { const p = document.createElement("p"); p.textContent = body; p.style.margin = "0 0 8px"; f.append(p); }
      let i = null;
      if (input !== null) { i = document.createElement("input"); i.value = input; i.maxLength = 90; i.enterKeyHint = "done"; i.style.width = "100%"; f.append(i); }
      const row = document.createElement("div"); row.style.cssText = "display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;margin-top:10px";
      for (const [v, label] of buttons) { const b = document.createElement("button"); b.value = v; b.textContent = label; row.append(b); }
      f.append(row); d.append(f); document.body.append(d);
      d.onclose = () => { const words = i?.value.trim() ?? ""; i?.blur(); d.remove(); done([d.returnValue, words]); };
      d.showModal(); if (i) { i.focus(); i.select(); }
    });
  }
  window.askWords = async (title, first = "") => {
    const d = desktop(); if (d) return ((await d.text(title, first, { yes: "Done" })) ?? "").trim();
    const [v, words] = await asking(title, "", first, [["ok", "Done"], ["no", "Cancel"]]); return v === "ok" ? words : "";
  };
  window.askYes = async (title, body = "", yes = "Yes", no = "Cancel") => {
    const d = desktop(); if (d) return Boolean(await d.yes(title, body, yes, no));
    return (await asking(title, body, null, [["ok", yes], ["no", no]]))[0] === "ok";
  };
  // one of several: gives back its number, or -1
  window.askPick = async (title, body, choices, none) => {
    const [v] = await asking(title, body, null, [...choices.map((c, i) => [String(i), c]), ["-1", none]]); return v === "" ? -1 : Number(v);
  };
  // a phone's keyboard goes away when it should: on Enter, and on touching or pressing anything that isn't for typing
  const typing = (el) => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(range|checkbox|radio|color|file|button)$/.test(el.type)));
  const away = () => { const el = document.activeElement; if (typing(el)) el.blur(); };
  addEventListener("pointerdown", (e) => { if (!typing(e.target) && !e.target.closest?.("label")) away(); }, true);
  addEventListener("click", (e) => { if (e.target.closest?.("button")) away(); });
  addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT" && typing(e.target)) { if (e.target.id === "line") document.getElementById("say")?.click(); setTimeout(away, 0); } });
})();
