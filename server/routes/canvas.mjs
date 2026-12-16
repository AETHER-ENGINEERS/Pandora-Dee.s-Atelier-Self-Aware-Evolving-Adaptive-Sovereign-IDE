// Draw Things' canvas question (/api/canvas, canvasHold.mjs): a picture on Draw Things waits here until the person
// at the desktop says the canvas is ready.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { hold } from "../canvasHold.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

const body = async (req) => JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  if (parts[0] === "canvas") return canvas(req, res, url, parts, m);
  return NEXT;
}

async function canvas(req, res, url, parts, m) {
  // POST /api/canvas/ask { engine, prompt, who, count } → { id }; GET /api/canvas/ask?id= → { state }
  if (parts[1] === "ask" && m === "POST") return send(res, 200, { id: hold.ask(await body(req)) });
  if (parts[1] === "ask" && m === "GET") return send(res, 200, { state: hold.state(url.searchParams.get("id") || "") });
  if (parts[1] === "waiting" && m === "GET") return send(res, 200, { waiting: hold.waiting() });
  if (parts[1] === "answer" && m === "POST") {
    const b = await body(req);
    return send(res, 200, { ok: hold.answer(String(b.id || ""), String(b.answer || "")) });
  }
  return NEXT;
}
