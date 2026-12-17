// HEARTH, mounted: /hearth/* outside /api is handed to HEARTH's own handler (server/hearthMount.mjs), and
// /api/hearth tells SEASIDE's page whether HEARTH is set up, where, and which version.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { NEXT, send } from "../respond.mjs";

/** GET /api/hearth: is HEARTH here? (SEASIDE's own pages only: it names folders on this computer.) */
export async function handle(c, req, res, url, parts) {
  if (parts[0] !== "hearth") return NEXT;
  if (req.method !== "GET") return send(res, 405, { error: "GET /api/hearth tells whether HEARTH is set up." });
  if (!c.fromOwnPage(req)) return send(res, 403, { error: "Only SEASIDE's own pages may ask where HEARTH lives." });
  const h = await c.hearth.get();
  return send(res, 200, { mounted: Boolean(h.hearth), at: "/hearth/", version: h.version || null, dir: h.dir || null, root: h.root || null, error: h.error || null });
}

/** /hearth and everything under it: HEARTH answers, or says how to set it up. */
export async function outside(c, req, res, url) {
  if (url.pathname !== "/hearth" && !url.pathname.startsWith("/hearth/")) return NEXT;
  const h = await c.hearth.get();
  if (!h.hearth) return send(res, 404, { error: h.error });
  if (await h.hearth.handle(req, res)) return;
  return send(res, 404, { error: "HEARTH has no such route." });
}
