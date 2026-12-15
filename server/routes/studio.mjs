// Symbol Land's Letter Studio and Animation Studio (/api/letter-studio): this desktop's own letters and cast, and saving recorded videos onto a Theatre shelf (studioVideo.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { KID_HEADER } from "../kidGuard.mjs";
import { NEXT, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { dataDir, studioVideo } = c;
  const kid = Boolean(req.headers[KID_HEADER]);
  // Symbol Land Animation Studio's own characters, if this desktop has any: kept in the data folder, never in the code
  if (parts[0] === "letter-studio" && parts[1] === "video" && m === "POST") {
    try {
      const q = Object.fromEntries(url.searchParams.entries());
      return send(res, 200, await studioVideo.save(req, { ...q, kid }));
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (parts[0] === "letter-studio" && (parts[1] === "letters.js" || parts[1] === "cast.js") && m === "GET") {
    let js = parts[1] === "cast.js" ? "window.CAST = [];" : "window.HER_LETTERS = [];\n";
    try {
      js = fs.readFileSync(path.join(dataDir, "letter-studio", parts[1]), "utf8");
    } catch {
      /* none here */
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    return res.end(js);
  }
  return NEXT;
}
