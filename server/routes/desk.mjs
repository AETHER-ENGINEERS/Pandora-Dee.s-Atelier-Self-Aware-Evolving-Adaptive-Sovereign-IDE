// State that follows people: the shared desk (/api/desk, deskState.mjs) and accounts that travel between devices (/api/travel, travel.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { travel, desk, onThisPc, fromOwnPage, PAGES_ONLY } = c;
  // accounts that travel: who travels, one account's desktop, keep it, stop keeping it
  if (parts[0] === "travel") {
    try {
      const name = String(url.searchParams.get("name") || "");
      if (m === "GET" && !parts[1]) return send(res, 200, travel.list());
      if (parts[1] === "state" && m === "GET") return send(res, 200, travel.get(name));
      if (parts[1] === "state" && m === "POST") return send(res, 200, travel.put(name, JSON.parse((await readBody(req, 80_000_000)).toString("utf8") || "{}")));
      if (parts[1] === "stop" && m === "POST") return send(res, 200, travel.stop(name));
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  // the shared desk: the desktop's own pages and devices over Tailscale's https or the LAN (as the desktop itself is);
  // the first copy is made from the desktop's own computer
  if (parts[0] === "desk") {
    // (the shared desk carries the household's Keys)
    if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
    try {
      if (m === "GET" && !parts[1]) return send(res, 200, { ...desk.get(Number(url.searchParams.get("since")) || 0), here: onThisPc(req) });
      // one section as it is now (a device going into a room)
      if (m === "GET" && parts[1] === "section") {
        const s = desk.get(0).sections[String(url.searchParams.get("name") || "")];
        return send(res, 200, { rev: s?.rev ?? 0, value: s?.value ?? null });
      }
      if (m === "GET" && parts[1] === "legacy") return send(res, 200, parts[2] ? JSON.parse(desk.legacyRead(decodeURIComponent(parts[2]))) : { kept: desk.legacyList() });
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 200_000_000)).toString("utf8") || "{}");
        if (parts[1] === "save") return send(res, 200, desk.put(b, { mayFound: onThisPc(req) }));
        if (parts[1] === "legacy") return send(res, 200, desk.keepLegacy(String(b.device || ""), String(b.blob || "")));
      }
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
    }
  }
  return NEXT;
}
