// Draw Things' canvas question: before a picture is made on Draw Things, SEASIDE asks the person at the desktop
// whether its canvas is ready (it's ready / hold while I place it / new canvas). Draw Things' API has no canvas
// controls (its HTTP server answers txt2img, img2img, GET / and options only), so the person places the canvas in
// Draw Things and SEASIDE waits. The asks are held here, on the server, so every open desktop page shows the
// question, including when a character started the picture from another page. The first answer wins.
// Routes: server/routes/canvas.mjs (/api/canvas). The page's side: src/lib/canvasHold.ts, src/ui/CanvasAsk.tsx.

/** An ask whose page stopped checking for this long has gone (closed, reloaded): it's let go. */
export const GONE_MS = 90_000;

export function canvasHold(now = () => Date.now()) {
  /** id → { id, engine, prompt, who, count, at, seen, answer } */
  const asks = new Map();
  let seq = 0;
  const tidy = () => {
    for (const [id, a] of asks) if (now() - a.seen > GONE_MS || (a.answer && now() - a.seen > 10_000)) asks.delete(id);
  };
  const clip = (s, n) => String(s ?? "").slice(0, n);
  return {
    /** A picture wants making: hold it until someone answers. */
    ask(b) {
      tidy();
      const id = `c${now().toString(36)}${(++seq).toString(36)}`;
      const t = now();
      asks.set(id, { id, engine: clip(b.engine, 80), prompt: clip(b.prompt, 600), who: clip(b.who, 80), count: Math.max(1, Math.min(8, Number(b.count) || 1)), at: t, seen: t, answer: "" });
      return id;
    },
    /** The asking page checks in: "waiting", "go", "stop", or "gone" when there's no such ask. */
    state(id) {
      const a = asks.get(id);
      if (!a) return "gone";
      a.seen = now();
      return a.answer || "waiting";
    },
    /** Everything still waiting, oldest first (what the dialog shows). */
    waiting() {
      tidy();
      return [...asks.values()].filter((a) => !a.answer).map(({ id, engine, prompt, who, count, at }) => ({ id, engine, prompt, who, count, at }));
    },
    /** The person's answer: "go" makes it, "stop" lets it go. The first answer stands. */
    answer(id, answer) {
      const a = asks.get(id);
      if (!a || a.answer || !["go", "stop"].includes(answer)) return false;
      a.answer = answer;
      return true;
    },
  };
}

/** The desktop's one queue. */
export const hold = canvasHold();
