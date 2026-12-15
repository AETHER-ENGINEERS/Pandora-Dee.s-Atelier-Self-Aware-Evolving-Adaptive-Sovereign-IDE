// The heart (/api/heart, heart.mjs): which page does the background work, and the keeper's copy of the desktop; and each character's heartbeat (/api/heartbeat).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { heart, beats, onThisPc, fromOwnPage, PAGES_ONLY } = c;
  // the heart (heart.mjs): which page does the background work, and the keeper's copy of the desktop
  if (parts[0] === "heart") {
    try {
      const here = onThisPc(req);
      if (parts[1] === "beat" && m === "POST") {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        return send(res, 200, heart.beat(String(b.page || ""), { onPc: here, keeper: Boolean(b.keeper), port: req.socket.localPort }));
      }
      if (parts[1] === "leave" && m === "POST") {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        heart.leave(String(b.page || ""));
        return send(res, 200, { ok: true });
      }
      if (parts[1] === "config" && m === "GET") return send(res, 200, { ...heart.status(), canChange: here });
      if (!here) return send(res, 403, { error: "Keeping them running is set up on the desktop's own computer." });
      if (parts[1] === "config" && m === "POST") return send(res, 200, heart.setConfig(JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}")));
      // (the heart's copy of the desktop holds the keys)
      if (parts[1] === "state" && !fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
      if (parts[1] === "state" && m === "GET") return send(res, 200, await heart.get({ forKeeper: url.searchParams.get("keeper") === "1", since: Number(url.searchParams.get("since")) || 0 }));
      // PUT from the page, POST from sendBeacon as the page closes
      if (parts[1] === "state" && (m === "PUT" || m === "POST")) {
        const b = JSON.parse((await readBody(req, 200_000_000)).toString("utf8") || "{}");
        return send(res, 200, heart.put(String(b.page || ""), String(b.blob ?? ""), Boolean(b.final)));
      }
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  }
  // heartbeats: each character's beat goes to the first device that asks for it (several can be open at once)
  if (parts[0] === "heartbeat" && parts[1] === "claim" && m === "POST") {
    const b = JSON.parse((await readBody(req, 4000)).toString("utf8") || "{}");
    const key = `${String(b.account || "").toLowerCase()}|${String(b.id || "")}`;
    const every = Math.max(60_000, Number(b.every) || 30 * 60_000);
    const was = beats.get(key) ?? 0;
    if (Date.now() - was < every - 30_000) return send(res, 200, { ok: false });
    beats.set(key, Date.now());
    return send(res, 200, { ok: true });
  }
  return NEXT;
}
