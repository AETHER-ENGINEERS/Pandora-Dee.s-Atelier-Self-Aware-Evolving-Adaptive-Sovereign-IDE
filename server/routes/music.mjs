// Music (/api/music, music.mjs): the library, shared libraries, scanning, playing, covers, tags, radio, renaming, uploads, and songs from song engines (engineStream.mjs, songFetch.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import path from "node:path";
import { knownPlace } from "../music.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { dataDir, devices, music, engineStream, songFetch, onThisPc } = c;
  if (parts[0] === "music") {
    const M = music();
    if (parts[1] === "library" && m === "GET") return send(res, 200, M.list());
    // the libraries other devices are sharing right now (their files stay on them; played through /api/files/raw)
    if (parts[1] === "shared" && m === "GET") return send(res, 200, { libraries: devices.libraries() });
    if (parts[1] === "scan" && m === "POST") {
      const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
      const folders = Array.isArray(b.folders) ? b.folders.map(String) : M.folders();
      // a network place new to this computer is reached from the computer itself first (see listFolders)
      if (!onThisPc(req)) for (const f of folders) if (!(await knownPlace(f, path.join(dataDir, "network-places.json")))) return send(res, 403, { error: `${f} is a network place this computer hasn't opened yet: open it on the desktop's own computer first.` });
      return send(res, 200, await M.scan(folders));
    }
    if (parts[1] === "file") return M.serve(req, res, String(url.searchParams.get("id") || ""));
    if (parts[1] === "cover") return void (await M.cover(res, String(url.searchParams.get("id") || ""), req));
    if (parts[1] === "info") {
      const i = await M.info(String(url.searchParams.get("id") || ""));
      return i ? send(res, 200, i) : send(res, 404, { error: "That song isn't in the library." });
    }
    if (parts[1] === "radio") return void (await M.radio(req, res, String(url.searchParams.get("url") || "")));
    if (parts[1] === "rename" && m === "POST") {
      try {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        return send(res, 200, M.rename(String(b.id || ""), b.name, { local: onThisPc(req) }));
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[1] === "engine-link" && m === "POST") {
      try {
        return send(res, 200, { id: engineStream.link(JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}")) });
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[1] === "engine-song" && parts[2]) return void (await engineStream.serve(req, res, String(parts[2])));
    if (parts[1] === "fetch-song") {
      try {
        if (m === "POST") return send(res, 200, { id: songFetch().start(JSON.parse((await readBody(req, 2_000_000)).toString("utf8") || "{}")) });
        if (m === "DELETE") return (songFetch().stop(String(parts[2] || "")), send(res, 200, { ok: true }));
        const st = songFetch().status(String(parts[2] || ""));
        return st ? send(res, 200, st) : send(res, 404, { error: "No such fetch (the desktop's server may have restarted)." });
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[1] === "upload" && m === "POST") {
      try {
        const name = M.upload(decodeURIComponent(String(req.headers["x-filename"] || "track")), await readBody(req, 500_000_000));
        return send(res, 200, { ok: true, name });
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return NEXT;
}
