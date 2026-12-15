// Explorer (/api/files, files.mjs): the desktop's places, the computer when that's allowed, files shared by other devices; and the folder picker (/api/folders).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { listFolders } from "../music.mjs";
import { isDevicePath } from "../devshare.mjs";
import { KID_HEADER, kidFiles } from "../kidGuard.mjs";
import { NEXT, readBody, send, serveRange } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { dataDir, library, devices, withDevices, theater, files, onThisPc } = c;
  const kid = Boolean(req.headers[KID_HEADER]);
  // Explorer: the desktop's places, and the computer when that's allowed (see files.mjs)
  if (parts[0] === "files") {
    const F = files();
    const local = onThisPc(req);
    try {
      const asked = url.searchParams.get("path");
      if (m === "GET" && isDevicePath(asked)) {
        // shared by another device: listed and sent by that device's page
        if (parts[1] === "list") return send(res, 200, await devices.list(asked));
        if (parts[1] === "raw") return devices.raw(asked, res, Boolean(url.searchParams.get("download")), req.headers.range);
        if (parts[1] === "stat") {
          const up = asked.includes("/") ? asked.slice(0, asked.lastIndexOf("/")) : asked;
          if (up === asked) return send(res, 200, { path: asked, name: asked, dir: true, size: 0, mtime: 0, ctime: 0, ext: "" });
          const hit = (await devices.list(up)).entries.find((e) => e.path === asked);
          if (!hit) return send(res, 404, { error: "That isn't there any more." });
          return send(res, 200, { ...hit, ctime: hit.mtime });
        }
      }
      if (m === "POST" && isDevicePath(asked)) return send(res, 403, { error: "Files shared from another device can be opened and downloaded here, not changed." });
      if (m === "GET") {
        if (parts[1] === "places") return send(res, 200, { ...F.overview(local), network: await F.network(local), devices: devices.places() });
        if (parts[1] === "list") return send(res, 200, await F.listAny(url.searchParams.get("path"), local));
        if (parts[1] === "stat") return send(res, 200, F.stat(url.searchParams.get("path"), local));
        if (parts[1] === "trash") return send(res, 200, F.trashList());
        if (parts[1] === "raw") {
          const file = F.allowed(url.searchParams.get("path"), local);
          // "download": saved on the device asking, under its own name
          if (url.searchParams.get("download")) res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`);
          return serveRange(req, res, file);
        }
      }
      if (m === "POST" && parts[1] === "upload")
        return send(res, 200, { path: F.upload(url.searchParams.get("dir"), decodeURIComponent(String(req.headers["x-filename"] || "file")), await readBody(req, 4_000_000_000), local) });
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
        if ([b.path, b.into].some(isDevicePath)) return send(res, 403, { error: "Files shared from another device can be opened and downloaded here, not changed." });
        const no = kid ? kidFiles(parts[1], b, theater.kidOwn().path) : "";
        if (no) return send(res, 403, { error: no });
        if (parts[1] === "mkdir") return send(res, 200, { path: F.mkdir(b.path, b.name, local) });
        if (parts[1] === "unzip") return send(res, 200, F.unzip(b.path, local));
        if (parts[1] === "move") return send(res, 200, { path: F.move(b.path, { name: b.name, into: b.into }, local) });
        if (parts[1] === "trash") return send(res, 200, F.trash(b.path, local));
        if (parts[1] === "restore") return send(res, 200, { path: F.restore(String(b.id), local) });
        if (parts[1] === "reveal-device") return send(res, 200, (F.revealOnDevice(b.path, local), { ok: true }));
        if (parts[1] === "whole-pc") return send(res, 200, { ...F.setWhole(b.on, local), devices: devices.places() });
        if (parts[1] === "share") return send(res, 200, withDevices(F.share({ path: b.path, on: Boolean(b.on), wholePc: typeof b.wholePc === "boolean" ? b.wholePc : undefined }, local)));
        // a Mini App (.xdc) from anywhere Explorer reaches, into Games & Apps
        if (parts[1] === "import-xdc") {
          const file = F.allowed(b.path, local);
          const r = library().importAny(fs.readFileSync(file), path.basename(file));
          return send(res, 200, { added: r.added.length, duplicates: r.duplicates, id: r.found[0]?.id ?? null, errors: r.errors });
        }
      }
    } catch (e) {
      return send(res, e?.status || (e?.code === "ENOENT" ? 404 : 400), { error: e?.code === "ENOENT" ? "That isn't there any more." : e instanceof Error ? e.message : String(e) });
    }
  }
  // folders on this computer, for picking music folders (names only)
  if (parts[0] === "folders" && m === "GET") {
    try {
      return send(res, 200, await listFolders(url.searchParams.get("path") || "", path.join(dataDir, "network-places.json"), { newPlaces: onThisPc(req) }));
    } catch (e) {
      return send(res, 400, { error: e instanceof Error ? e.message.replace(/^\w+: /, "") : String(e) });
    }
  }
  return NEXT;
}
