// Apps and games, served on the apps' own address (127.0.0.1): a webxdc app's files with webxdc added to its pages
// (/run/<id>/…), game adapters for characters' seats (/game-adapters/<file>), and the built-in games (/games/…).
// Wired in by server/plugin.mjs's request handler; listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { helperScript, webxdcScript } from "../inject.mjs";
import { MIME, send, serveFile } from "../respond.mjs";

// webxdc apps must not reach the network; this keeps them on their own files.
const XDC_CSP = [
  "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "connect-src 'self' data: blob:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob: data:",
].join("; ");

/** Apps and games, on the app origin only. Answers null when the address isn't one of them. */
export function run(c, req, res, url) {
  const { publicDir, library, lan } = c;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "run") {
    const [, id, ...rest] = parts;
    const rel = decodeURIComponent(rest.join("/")) || "index.html";
    const L = library();
    const pkg = L.get(id);
    if (!pkg) return send(res, 404, "Not found", "text/plain");
    res.setHeader("Content-Security-Policy", XDC_CSP);
    if (rel === "webxdc.js") return send(res, 200, "/* webxdc is provided by PDA SEASIDE */", MIME.js);
    const q = url.searchParams;
    const inject = rel.endsWith(".html") || rel.endsWith(".htm")
      ? webxdcScript({ scope: q.get("scope") || pkg.appKey, addr: q.get("addr") || "you", name: q.get("name") || "You", lan: lan(), app: pkg.appKey })
      : "";
    return serveFile(res, L.fileOf(id, rel), inject);
  }
  // a game's adapter for characters' seats (public/game-adapters/<app>.js): served from the apps' own address
  if (parts[0] === "game-adapters" && parts[1]) {
    const file = path.resolve(publicDir, "game-adapters", path.basename(decodeURIComponent(parts[1])));
    if (!file.endsWith(".js") || !fs.existsSync(file)) return send(res, 404, "", "text/plain");
    return serveFile(res, file);
  }
  if (parts[0] === "games") {
    const rel = decodeURIComponent(parts.join("/"));
    const file = path.resolve(publicDir, rel);
    if (!file.startsWith(path.join(publicDir, "games"))) return send(res, 403, "", "text/plain");
    return serveFile(res, file, /\.html?$/i.test(file) ? helperScript() : "");
  }
  return null;
}
