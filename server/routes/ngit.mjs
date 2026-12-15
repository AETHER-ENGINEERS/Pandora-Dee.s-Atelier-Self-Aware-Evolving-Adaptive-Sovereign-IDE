// ngit-reader (/api/ngit, ngit.mjs): Nostr-hosted git repos (NIP-34 / gitworkshop.dev) read through an MCP server:
// its tools, its settings, and calling a tool. Only SEASIDE's own pages use it.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { ngit, fromOwnPage, PAGES_ONLY } = c;
  if (parts[0] === "ngit") {
    if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
    try {
      if (parts[1] === "tools" && m === "GET") return send(res, 200, await ngit.tools());
      if (parts[1] === "config" && m === "GET") return send(res, 200, ngit.config());
      if (parts[1] === "call" && m === "POST") {
        const b = JSON.parse((await readBody(req, 20_000_000)).toString("utf8") || "{}");
        return send(res, 200, await ngit.call(String(b.name || ""), b.args ?? {}));
      }
      return send(res, 404, { error: "No such ngit route." });
    } catch (e) {
      return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
