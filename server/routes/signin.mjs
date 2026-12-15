// AICord sign-in (/api/oauth/aicord, oauth.mjs): starting it, and its result. The browser's return visit is /oauth/aicord/callback, in plugin.mjs.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import * as aicordAuth from "../oauth.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  if (parts[0] === "oauth" && parts[1] === "aicord") {
    if (parts[2] === "start" && m === "POST") {
      const b = JSON.parse((await readBody(req, 20_000)).toString("utf8") || "{}");
      try {
        return send(res, 200, aicordAuth.begin({ clientId: String(b.clientId || ""), redirectUri: String(b.redirectUri || ""), scopes: Array.isArray(b.scopes) ? b.scopes : [] }));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[2] === "result") return send(res, 200, aicordAuth.result(url.searchParams.get("state")));
  }
  return NEXT;
}
