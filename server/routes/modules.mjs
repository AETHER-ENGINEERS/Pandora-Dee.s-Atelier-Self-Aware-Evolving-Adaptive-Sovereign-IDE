// The module door (/api/modules, modules.mjs): looking in the Box and bringing modules in.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { modules, onThisPc, viaTailnet } = c;
  // the module door (modules.mjs): looking in the Box and bringing modules in, from this computer or Tailscale's https
  if (parts[0] === "modules") {
    try {
      if (!onThisPc(req) && !viaTailnet(req)) return send(res, 403, { error: "Modules are brought in on the desktop's own computer." });
      const b = m === "POST" ? JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}") : {};
      if (parts[1] === "installed" && m === "GET") return send(res, 200, modules.installed());
      if (parts[1] === "look" && m === "POST") return send(res, 200, await modules.look((Array.isArray(b.orgs) ? b.orgs : []).map(String).slice(0, 10)));
      if (parts[1] === "install" && m === "POST") return send(res, 200, await modules.install(String(b.org || ""), String(b.repo || ""), String(b.commit || "")));
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
    }
  }
  return NEXT;
}
