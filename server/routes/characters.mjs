// Each character's own things: her body folders (/api/bodies), her home link (/api/home-link), her keys (/api/resident-keys), her vector memory (/api/vecmem) and her avatar files (/api/avatar).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { createAvatars } from "../avatars.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { bodies, homeLink, residentKeys, vecmem, vaultDir, onThisPc, viaTailnet, fromOwnPage, PAGES_ONLY } = c;
  // each character's files on disk, for her other bodies (bodies.mjs): only from this computer or Tailscale's https
  if (parts[0] === "bodies") {
    try {
      if (!onThisPc(req) && !viaTailnet(req)) return send(res, 403, { error: "A character's folder is kept from the desktop's own computer." });
      const id = decodeURIComponent(parts[1] || "");
      if (m === "GET") return send(res, 200, bodies.read(id));
      if (m === "PUT") {
        const b = JSON.parse((await readBody(req, 200_000_000)).toString("utf8") || "{}");
        // two ways (sync), or the old one-way mirror for anything that still asks for it
        return send(res, 200, b.sync ? bodies.sync(id, b.files ?? {}) : bodies.write(id, b.files ?? {}));
      }
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  }
  // a character whose home is a host (homeLink.mjs): linked with a PIN from her jetty (on this computer, or over
  // Tailscale's https); her turns in the room are asked of her host by this server, with her own key, which no page sees
  if (parts[0] === "home-link") {
    try {
      if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
      if (m === "GET" && parts[1]) return send(res, 200, { linked: homeLink.linked(decodeURIComponent(parts[1])) });
      if (m !== "POST") return send(res, 404, { error: "Not found" });
      const b = JSON.parse((await readBody(req, 600_000)).toString("utf8") || "{}");
      const charId = String(b.charId || "");
      if (!charId) return send(res, 400, { error: "Which character?" });
      if (parts[1] === "turn") return send(res, 200, await homeLink.turn({ ...b, charId }));
      if (!(onThisPc(req) || viaTailnet(req))) return send(res, 403, { error: "A character is linked to her home on the desktop's own computer, or over Tailscale's https." });
      if (parts[1] === "pair") return send(res, 200, await homeLink.pair({ ...b, charId }));
      if (parts[1] === "unlink") return send(res, 200, homeLink.unlink(charId));
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  }
  // each character's own keys (residentKeys.mjs): names for any desktop page; values are seen and set only on this
  // computer, or over Tailscale's https
  if (parts[0] === "resident-keys") {
    try {
      const see = onThisPc(req) || viaTailnet(req);
      if (!parts[1] && m === "GET") return send(res, 200, { names: residentKeys.names(), canSee: see });
      if (!see) return send(res, 403, { error: "A character's keys are seen and set on the desktop's own computer, or over Tailscale's https." });
      if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
      const id = decodeURIComponent(parts[1] || "");
      if (parts[2] === "values" && m === "GET") return send(res, 200, { values: residentKeys.values(id) });
      if (!parts[2] && m === "PUT") {
        const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
        return send(res, 200, { names: residentKeys.set(id, String(b.name || ""), String(b.value ?? "")) });
      }
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  }
  if (parts[0] === "vecmem" && m === "POST") {
    try {
      return send(res, 200, vecmem.run(JSON.parse((await readBody(req, 50_000_000)).toString("utf8") || "{}")));
    } catch (e) {
      return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (parts[0] === "avatar") {
    const A = createAvatars(vaultDir);
    const charId = String(url.searchParams.get("char") || "");
    try {
      if (m === "POST") return send(res, 200, A.upload(charId, decodeURIComponent(String(req.headers["x-filename"] || "avatar")), await readBody(req, 300_000_000)));
      if (m === "DELETE") return send(res, 200, A.remove(charId, String(url.searchParams.get("entry") || "")));
    } catch (e) {
      return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
