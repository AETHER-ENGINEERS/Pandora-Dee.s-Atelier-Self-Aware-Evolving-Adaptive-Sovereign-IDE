// The shared media folder (/api/media-share, mediaShare.mjs): one folder for pictures, music and video, on the Mac
// (an SMB share, used where it is), on this PC (a Windows share), or served by SEASIDE itself at /media/ (outside
// /api, mediaServe.mjs). The Theatre and Music watch it once it's chosen.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { KID_HEADER } from "../kidGuard.mjs";
import { indexPage, moveIn, resolveIn, saveBody, trashIn, writablePath, writeRefusal } from "../mediaServe.mjs";
import { NEXT, readBody, send, serveRange } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  if (parts[0] === "media-share") return mediaShare(c, req, res, url, parts, m);
  return NEXT;
}

async function mediaShare(c, req, res, url, parts, m) {
  const { mediaShare: share, theater, music, files, onThisPc } = c;
  try {
    if (!parts[1] && m === "GET") return send(res, 200, { ...share.status(), served: served(c, req) });
    // choosing it, on the desktop's own computer: then the Theatre and Music watch it where it is
    if (!parts[1] && m === "POST") {
      if (!onThisPc(req)) return send(res, 403, { error: "The shared media folder is chosen on the desktop's own computer." });
      const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
      const before = share.read();
      const st = share.set({ mode: String(b.mode || ""), path: String(b.path || ""), writes: b.writes === true });
      watch(c, before, st);
      return send(res, 200, { ...share.status(), served: served(c, req) });
    }
    // a made picture (or later a video), saved into the share as well as the vault: PUT ?path=Pictures/Made/<album>/<file>
    if (parts[1] === "file" && m === "PUT") {
      const rel = String(url.searchParams.get("path") || "");
      if (!share.where(rel)) return send(res, 409, { error: "The shared media folder is off, or that path isn't inside it." });
      const saved = share.save(rel, await readBody(req, 200_000_000));
      return send(res, 200, { saved });
    }
  } catch (e) {
    return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
  }
  return NEXT;
}

/** The Theatre watches Videos and Music reads Music, where they are; a folder chosen before is let go. On this PC,
 *  SEASIDE's devices can open the folder too (Explorer's sharing). */
function watch({ theater, music, files }, before, now) {
  const join = (root, k) => path.join(root, k);
  if (before.path && before.path !== now.path) {
    try {
      theater.dropFolder(join(before.path, "Videos"));
    } catch {
      /* it wasn't watched */
    }
  }
  if (now.mode === "off" || !now.open) return;
  try {
    theater.addFolder(join(now.path, "Videos"), "Shared videos");
  } catch {
    /* not there (a read-only share without Videos) */
  }
  const M = music();
  const keep = M.folders().filter((f) => !before.path || !f.toLowerCase().startsWith(before.path.toLowerCase()));
  void M.scan([...keep, join(now.path, "Music")]).catch(() => undefined);
  if (now.mode === "pc") {
    try {
      files().share({ path: now.path, on: true }, true);
    } catch {
      /* sharing with devices stays as it was */
    }
  }
}

/** Where other devices open it when SEASIDE serves it: this computer's network addresses, then /media/. */
function served({ mediaShare: share, addressesOf }, req) {
  if (share.read().mode !== "seaside") return [];
  const port = req.socket.localPort;
  return addressesOf(port).filter((a) => !a.includes("localhost")).map((a) => `${a}/media/`);
}

/** Why this request may not change files in the served folder, or "" (mediaServe.mjs writeRefusal, with SEASIDE's own
 *  guards: the toddler header or the desk's toddler mode, the address, the page or a pairing token). */
function refusal(c, req, st) {
  let toddler = false;
  try {
    toddler = c.desk.get().sections.toddler?.value === true;
  } catch {
    /* no shared desk yet */
  }
  return writeRefusal({
    writes: st.writes,
    kid: Boolean(req.headers[KID_HEADER]),
    toddler,
    remote: req.socket.remoteAddress,
    site: String(req.headers["sec-fetch-site"] || ""),
    paired: Boolean(c.pairs.check(req)),
  });
}

/** SEASIDE as the share source: /media/ on its own address, for other devices (mode "seaside" only). Folders are
 *  index pages, files come in pieces. Changes (add, rename, move, delete) only when "other devices may change
 *  files" is on, and only past refusal() above. */
export async function outside(c, req, res, url) {
  if (url.pathname !== "/media" && !url.pathname.startsWith("/media/")) return NEXT;
  const st = c.mediaShare.read();
  if (st.mode !== "seaside" || !st.path) return send(res, 404, "SEASIDE isn't serving a media folder. (Settings → Engines → Shared media folder)", "text/plain; charset=utf-8");
  const rel = url.pathname.slice("/media".length);
  const m = req.method;
  if (["PUT", "POST", "DELETE", "MOVE"].includes(m)) {
    const why = refusal(c, req, st);
    if (why) return send(res, 403, { error: why });
    const full = writablePath(st.path, rel);
    if (!full) return send(res, 403, { error: "Changes go inside Pictures, Music or Videos (not those folders themselves)." });
    try {
      if (m === "PUT") {
        if (fs.existsSync(full) && fs.statSync(full).isDirectory()) return send(res, 409, { error: "That's a folder." });
        await saveBody(req, full);
        return send(res, 201, { saved: rel });
      }
      if (m === "DELETE") return send(res, 200, { trashed: rel, kept: path.relative(st.path, trashIn(st.path, full)).replace(/\\/g, "/") });
      // rename or move: { rename } / { move } in a POST, or WebDAV's Destination header
      let to = "";
      if (m === "MOVE") {
        let dest = String(req.headers.destination || "");
        try {
          dest = new URL(dest, "http://x").pathname;
        } catch {
          dest = "";
        }
        to = dest.startsWith("/media/") ? writablePath(st.path, dest.slice("/media".length)) : "";
      } else {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        if (typeof b.rename === "string") to = /[\\/]/.test(b.rename) ? "" : writablePath(st.path, `${path.posix.dirname(decodeURIComponent(rel))}/${b.rename}`);
        else if (typeof b.move === "string") to = writablePath(st.path, `/${b.move}`);
      }
      const moved = moveIn(st.path, full, to);
      return send(res, 200, { moved: `/media/${path.relative(st.path, moved).split(path.sep).join("/")}` });
    } catch (e) {
      return send(res, e?.status ?? 500, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (m !== "GET" && m !== "HEAD") return send(res, 405, "Not something this folder does.", "text/plain");
  const full = resolveIn(st.path, rel);
  if (!full || !fs.existsSync(full)) return send(res, 404, "Not here.", "text/plain");
  if (fs.statSync(full).isDirectory()) {
    // a folder's address ends in /, so the links in its page are relative to it
    if (!url.pathname.endsWith("/")) return (res.statusCode = 301), res.setHeader("Location", `${url.pathname}/`), void res.end();
    // the add / rename / delete buttons, for a browser that may use them
    const tools = st.writes && !refusal(c, { ...req, headers: { ...req.headers, "sec-fetch-site": "same-origin" }, socket: req.socket }, st);
    return send(res, 200, indexPage(full, decodeURIComponent(url.pathname), tools), "text/html; charset=utf-8");
  }
  return serveRange(req, res, full);
}
