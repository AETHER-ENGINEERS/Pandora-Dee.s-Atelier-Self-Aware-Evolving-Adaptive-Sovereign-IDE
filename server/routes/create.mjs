// Creative apps (/api/create, creative.mjs): GIMP, Krita, Inkscape, the Craft apps: list, install, remove, open a vault file in one.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { creative, vaultFile } = c;
  // creative apps: GIMP, Krita, Inkscape, the Craft apps (install on request, open vault files in them)
  if (parts[0] === "create") {
    const C = creative();
    try {
      if (parts[1] === "apps" && m === "GET") return send(res, 200, C.list());
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
        if (parts[1] === "install") return send(res, 200, C.install(String(b.id)));
        if (parts[1] === "remove") return send(res, 200, (C.remove(String(b.id)), { ok: true }));
        if (parts[1] === "open") {
          const file = b.path ? vaultFile(String(b.path)) : "";
          if (b.path && (!file || !fs.existsSync(file))) return send(res, 400, { error: "That file isn't in the vault." });
          return send(res, 200, C.open(String(b.id), file || ""));
        }
      }
    } catch (e) {
      return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
