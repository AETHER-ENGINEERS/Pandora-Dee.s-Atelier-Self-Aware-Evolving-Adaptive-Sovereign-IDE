// The Media Theatre (/api/theater, theater.mjs): videos, shelves, playlists, collections, thumbnails, uploads, a device's shared folder, and Jellyfin (jellyfin.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { KID_HEADER, kidTheater } from "../kidGuard.mjs";
import { PIECE_MAX, VIDEO_EXT } from "../theater.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { whereReply, devices, theater, jellyfin, files, onThisPc } = c;
  const kid = Boolean(req.headers[KID_HEADER]);
  if (parts[0] === "theater") {
    const p = Object.fromEntries(url.searchParams.entries());
    try {
      if (parts[1] === "list" && m === "GET") return send(res, 200, { ...theater.list(Boolean(p.fresh)), canAddFolders: onThisPc(req) });
      // a device's shared folder, as videos (its page lists each folder; up to three folders down)
      if (parts[1] === "device" && m === "GET") {
        const out = [];
        const walk = async (dir, depth) => {
          for (const e of (await devices.list(dir)).entries) {
            if (out.length >= 2000) return;
            if (e.dir) {
              if (depth < 3) await walk(e.path, depth + 1);
            } else if (VIDEO_EXT.has(e.ext))
              out.push({ id: `d${e.size.toString(36)}-${Math.round(e.mtime / 1000).toString(36)}`, path: e.path, name: e.name.replace(/\.[^.]+$/, ""), ext: e.ext, shelf: "", size: e.size, mtime: e.mtime, seconds: 0, thumb: 0, fav: false, device: true });
          }
        };
        await walk(String(p.path || ""), 0);
        return send(res, 200, { videos: out.sort((a, b) => b.mtime - a.mtime) });
      }
      // a folder watched where it is (a network share, a folder on this computer): added on the computer itself
      if (parts[1] === "folder" && m === "POST") {
        if (!onThisPc(req)) return send(res, 403, { error: "Folders are added to the Theatre on the desktop's own computer." });
        const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
        return send(res, 200, b.drop ? theater.dropFolder(b.path) : theater.addFolder(files().allowed(b.path, true), b.name));
      }
      if (parts[1] === "where" && m === "GET") return send(res, 200, whereReply(req, theater.where(p.shelf, p.rel)));
      if (parts[1] === "jellyfin") {
        const what = parts[2];
        if (what === "status" && m === "GET") return send(res, 200, { ...jellyfin.status(), canConnect: onThisPc(req) });
        if (what === "views" && m === "GET") return send(res, 200, await jellyfin.views({ fresh: p.fresh === "1" }));
        if (what === "browse" && m === "GET") return send(res, 200, await jellyfin.browse({ parent: p.parent, search: p.q, start: p.start, limit: p.limit, fresh: p.fresh === "1" }));
        if (what === "playlists" && m === "GET") return send(res, 200, await jellyfin.playlists());
        if (what === "playlist" && m === "POST") {
          // from any of the household's devices (phones, the Xbox): it's the desktop's own sign-in being used, as for browsing
          return send(res, 200, await jellyfin.addToPlaylist(JSON.parse((await readBody(req, 400_000)).toString("utf8") || "{}")));
        }
        if (what === "expand" && m === "GET") return send(res, 200, await jellyfin.expand(p.id));
        if (what === "image" && m === "GET") return await jellyfin.image(p.id, res);
        if (what === "stream" && m === "GET") return await jellyfin.stream(p.id, req, res, p.convert === "1", { kbps: p.kbps, audio: p.audio, start: p.start });
        if (what === "info" && m === "GET") return send(res, 200, await jellyfin.info(p.id));
        if (what === "subtitle" && m === "GET") return await jellyfin.subtitle(p.id, p.index, p.start, res);
        if ((what === "login" || what === "logout") && m === "POST") {
          if (!onThisPc(req)) return send(res, 403, { error: "Jellyfin is connected on the desktop's own computer." });
          const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
          return send(res, 200, what === "login" ? await jellyfin.login(b.url, b.username, b.password) : jellyfin.logout());
        }
      }
      if (parts[1] === "thumb" && m === "GET") {
        const f = theater.thumbFile(p.id);
        if (!fs.existsSync(f)) return send(res, 404, "No thumbnail yet", "text/plain");
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Cache-Control", "max-age=31536000, immutable");
        return fs.createReadStream(f).pipe(res);
      }
      if (parts[1] === "thumb" && m === "POST") return send(res, 200, (theater.setThumb(p.id, await readBody(req, 2_000_000), p.seconds), { ok: true }));
      if (parts[1] === "upload") {
        if (m === "GET") return send(res, 200, theater.uploadState(p));
        if (m === "DELETE") return send(res, 200, (theater.dropUpload(p), { ok: true }));
        if (m === "POST" && kid && kidTheater("upload", {}, p, theater.kidOwn())) return send(res, 403, { error: kidTheater("upload", {}, p, theater.kidOwn()) });
        if (m === "POST" && p.whole) return send(res, 200, await theater.uploadWhole(p, req));
        if (m === "POST") return send(res, 200, theater.uploadPiece({ ...p, sha256: req.headers["x-sha256"] }, await readBody(req, PIECE_MAX)));
      }
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 2_000_000)).toString("utf8") || "{}");
        const no = kid ? kidTheater(parts[1], b, p, theater.kidOwn()) : "";
        if (no) return send(res, 403, { error: no });
        if (parts[1] === "have") return send(res, 200, { have: theater.have(b.items) });
        if (parts[1] === "shelf") return send(res, 200, { shelf: theater.mkShelf(b.name, b.device, b.kids === true) });
        // a shelf, or a show inside one, added to another shelf (moved there); a shelf renamed
        if (parts[1] === "add-to-shelf") return send(res, 200, theater.addToShelf(String(b.shelf ?? ""), String(b.folder ?? ""), String(b.to ?? "")));
        if (parts[1] === "rename-shelf") return send(res, 200, theater.renameShelf(String(b.shelf ?? ""), b.name));
        if (parts[1] === "rename-folder") return send(res, 200, theater.renameFolder(String(b.shelf ?? ""), String(b.folder ?? ""), b.name));
        if (parts[1] === "fav") return send(res, 200, theater.setFav(b.id, Boolean(b.on)));
        if (parts[1] === "playlist") return send(res, 200, b.drop ? theater.dropPlaylist(String(b.id || "")) : theater.savePlaylist(b));
        if (parts[1] === "collection") return send(res, 200, b.drop ? theater.dropCollection(String(b.id || "")) : theater.saveCollection(b));
        if (parts[1] === "move") return send(res, 200, { path: theater.moveTo(b.path, b.shelf) });
        // a YouTube link onto a shelf (its title and thumbnail fetched once), or taken out
        if (parts[1] === "link") return send(res, 200, b.drop ? theater.dropLink(String(b.id || "")) : await theater.addLink(String(b.url ?? ""), String(b.shelf ?? "")));
      }
    } catch (e) {
      return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
