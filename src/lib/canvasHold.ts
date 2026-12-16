// Draw Things' canvas question, the page's side. Before a picture is made on Draw Things, SEASIDE asks the person
// at the desktop whether Draw Things' canvas is ready, and waits for the answer. Draw Things' API has no canvas
// controls, so placing the canvas (or pressing New Canvas) happens in Draw Things, by the person.
// Every picture on Draw Things comes through here (src/lib/media.ts calls canvasReady), whoever started it: Create,
// the Studio, games, and characters' make_picture tool. The asks are held on the server (server/canvasHold.mjs,
// /api/canvas) so any open desktop shows the question (src/ui/CanvasAsk.tsx).
// Settings → Engines → pictures has "don't ask, just generate" for unattended runs (media.canvasQuestion = "skip").

import { desk } from "./store.ts";
import type { ImageEngine } from "./mediaPrefs.ts";
import { looksLikeDrawThings } from "./canvasHoldCore.ts";

export type CanvasAsk = { prompt: string; who?: string; count?: number };
export type CanvasWaiting = { id: string; engine: string; prompt: string; who: string; count: number; at: number };

// remembered across visits, so a Draw Things whose API server is off is still named as Draw Things
const KEPT = "pdd-draw-things-engines";
const known = new Map<string, boolean>(
  (() => {
    try {
      return Object.entries(JSON.parse(localStorage.getItem(KEPT) || "{}") as Record<string, boolean>);
    } catch {
      return [];
    }
  })(),
);
const keep = (url: string, yes: boolean) => {
  known.set(url, yes);
  try {
    localStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(known)));
  } catch {
    /* private window: this visit only */
  }
};
/** Whether this engine is Draw Things (asked once per address; a name with "Draw Things" in it counts too). */
/** Whether this engine answered as Draw Things before (for plain error messages; no request). */
export const knownDrawThings = (e: { url: string; name: string }) => known.get(e.url) === true || /draw ?things/i.test(e.name);

export async function isDrawThings(e: ImageEngine, options: () => Promise<unknown>): Promise<boolean> {
  if (e.kind !== "a1111") return false;
  if (/draw ?things/i.test(e.name)) return true;
  const hit = known.get(e.url);
  if (hit !== undefined) return hit;
  // remembered only once it answers: with its API server off it can't say, and asking again later is right
  const yes = await options().then(looksLikeDrawThings, () => undefined);
  if (yes !== undefined) keep(e.url, yes);
  return yes ?? false;
}

/** Whether to ask at all: on unless the person chose "don't ask, just generate". */
export const asking = () => desk().media.canvasQuestion !== "skip";

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const post = (path: string, body: unknown) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/**
 * Wait until the person says Draw Things' canvas is ready for this picture. Resolves at once for other engines, or
 * when asking is switched off. Throws when they choose not to make it, or when `signal` stops it.
 */
export async function canvasReady(e: ImageEngine, a: CanvasAsk, progress: (t: string) => void, signal: AbortSignal | undefined, options: () => Promise<unknown>): Promise<void> {
  if (!asking() || !(await isDrawThings(e, options))) return;
  const r = await post("/api/canvas/ask", { engine: e.name, prompt: a.prompt, who: a.who || "", count: a.count || 1 }).catch(() => null);
  // an older desktop server without the question: make it as before
  if (!r?.ok) return;
  const { id } = (await r.json()) as { id: string };
  progress("Waiting for the go-ahead: Draw Things' canvas question is on the desktop.");
  for (;;) {
    if (signal?.aborted) {
      void post("/api/canvas/answer", { id, answer: "stop" });
      throw new DOMException("Stopped", "AbortError");
    }
    const state = await fetch(`/api/canvas/ask?id=${encodeURIComponent(id)}`)
      .then((x) => x.json() as Promise<{ state: string }>)
      .then((x) => x.state, () => "waiting");
    if (state === "go") return progress("Asking…");
    if (state === "stop" || state === "gone") throw new Error("Left for now: the canvas question was answered with Not now.");
    await sleep(1000);
  }
}

/** For the dialog: what's waiting, and answering it. */
export const canvasWaiting = (): Promise<CanvasWaiting[]> =>
  fetch("/api/canvas/waiting").then((r) => (r.ok ? (r.json() as Promise<{ waiting: CanvasWaiting[] }>) : { waiting: [] })).then((j) => j.waiting, () => []);
export const answerCanvas = (id: string, answer: "go" | "stop") => post("/api/canvas/answer", { id, answer }).then(() => undefined, () => undefined);
