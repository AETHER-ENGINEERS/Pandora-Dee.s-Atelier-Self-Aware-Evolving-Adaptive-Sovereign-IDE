// The inbound API for other programs (/api/inbound, inbound.mjs): config, status, next, reply.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { inbound } from "../inbound.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  if (parts[0] === "inbound") {
    if (parts[1] === "config" && m === "POST") return send(res, 200, await inbound.configure(JSON.parse((await readBody(req)).toString("utf8") || "{}")));
    if (parts[1] === "status") return send(res, 200, inbound.status());
    if (parts[1] === "next") return send(res, 200, (await inbound.next()) ?? { idle: true });
    if (parts[1] === "hello" && m === "POST") return send(res, 200, inbound.hello());
    if (parts[1] === "reply" && m === "POST") {
      const b = JSON.parse((await readBody(req, 5_000_000)).toString("utf8") || "{}");
      return send(res, 200, { ok: inbound.reply(String(b.id), Number(b.status) || 200, b.body ?? {}) });
    }
  }
  return NEXT;
}
