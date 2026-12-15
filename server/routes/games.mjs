// Games & Apps (webxdc): the apps (/api/xdc, xdc.mjs), their shared state and saved games (/api/state, /api/state-app), games across linked SEASIDEs (/api/game-links) and their realtime channel (/api/rt) (gameLinks.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
import * as WG from "../webgame.mjs";
import { checkUpdates, download } from "../upstreams.mjs";
import { NEXT, readBody, send, serveFile } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { publicDir, peers, files, gameLinks, onThisPc } = c;
  const L = c.library();
  if (parts[0] === "xdc") {
    const [, id, what] = parts;
    if (!id && m === "GET") return send(res, 200, L.list());
    // Newer releases where the apps are made (GitHub, Codeberg), checked only when asked
    if (id === "updates" && m === "POST") return send(res, 200, await checkUpdates(L.list()));
    if (id === "fetch-update" && m === "POST") {
      const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
      try {
        const f = await download(String(b.url || ""));
        return send(res, 200, L.importAny(f.bytes, f.name));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // a web game (its folder or .zip or page, sent or on the desktop) made into a Mini App, opened as a draft to edit
    if (id === "import-web" && m === "POST") {
      try {
        let got;
        let web = true;
        if (String(req.headers["content-type"] || "").startsWith("application/json")) {
          const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
          // one of the built-in games (Games' own folder), or a path Explorer reaches
          const games = path.join(publicDir, "games");
          const p = b.game ? path.resolve(games, String(b.game)) : files().allowed(String(b.path || ""), onThisPc(req));
          if (b.game && !p.startsWith(games + path.sep)) return send(res, 403, { error: "That isn't one of the games." });
          web = b.web !== false;
          got = fs.statSync(p).isDirectory() ? WG.readFolder(p) : WG.fromUpload(fs.readFileSync(p), path.basename(p));
        } else {
          web = req.headers["x-web"] !== "0";
          got = WG.fromUpload(await readBody(req), decodeURIComponent(String(req.headers["x-filename"] || "game.zip")));
        }
        const made = WG.makeMiniApp(got.files, got.stem);
        const fetched = web ? await WG.fetchLinked(made.files) : { kept: 0, bytes: 0 };
        const still = WG.remoteRefs(made.files);
        const r = L.importXdc(Buffer.from(zipSync(made.files, { level: 6 })), `${made.name}.xdc`);
        const draft = L.fork(r.pkg.id, "0.1.0-draft");
        return send(res, 200, { pkg: draft, base: r.pkg.id, name: made.name, done: made.done, fetched, still });
      } catch (e) {
        return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (id === "import" && m === "POST") {
      const name = decodeURIComponent(String(req.headers["x-filename"] || "upload.xdc"));
      const bytes = await readBody(req);
      try {
        return send(res, 200, L.importAny(bytes, name));
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    const pkg = L.get(id);
    if (!pkg) return send(res, 404, { error: "No such app version." });
    if (!what) {
      if (m === "PATCH") return send(res, 200, L.update(id, JSON.parse((await readBody(req)).toString("utf8") || "{}")));
      if (m === "DELETE") return send(res, 200, { ok: L.remove(id) });
      return send(res, 200, pkg);
    }
    if (what === "fork" && m === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      return send(res, 200, L.fork(id, String(body.version || "")));
    }
    if (what === "export") {
      const zip = L.exportZip(id);
      res.setHeader("Content-Disposition", `attachment; filename="${(pkg.appKey || "app") + (pkg.version ? `-${pkg.version.replace(/[^\w.-]+/g, "_")}` : "")}.xdc"`);
      return send(res, 200, zip, "application/zip");
    }
    if (what === "icon") return pkg.icon ? serveFile(res, L.fileOf(id, pkg.icon)) : send(res, 404, "");
    if (what === "files") return send(res, 200, L.listFiles(id));
    if (what === "file") {
      const rel = url.searchParams.get("path") || "";
      const file = L.fileOf(id, rel);
      if (!file || !rel) return send(res, 400, { error: "Bad path." });
      if (m === "GET") return serveFile(res, file);
      if (m === "PUT") {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, await readBody(req, 50_000_000));
        return send(res, 200, { ok: true });
      }
      if (m === "DELETE") {
        fs.rmSync(file, { force: true });
        return send(res, 200, { ok: true });
      }
    }
  }
  // games shared with linked SEASIDEs: the links, offering one, and answering an offer (see gameLinks.mjs)
  if (parts[0] === "game-links") {
    try {
      if (m === "GET") return send(res, 200, { links: gameLinks.list(), servers: peers.list() });
      const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
      if (b.op === "offer") return send(res, 200, await gameLinks.offer(b));
      if (b.op === "accept") return send(res, 200, await gameLinks.accept(String(b.id || "")));
      if (b.op === "decline") return send(res, 200, await gameLinks.decline(String(b.id || "")));
      if (b.op === "close") return send(res, 200, await gameLinks.close(String(b.id || "")));
      return send(res, 400, { error: "Which change?" });
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  // a game's realtime channel, across this SEASIDE's devices and any linked SEASIDE playing it
  if (parts[0] === "rt" && parts[1]) {
    const scope = decodeURIComponent(parts[1]);
    if (parts[2] === "events" && m === "GET") return void gameLinks.listen(scope, String(url.searchParams.get("page") || ""), res);
    if (m === "POST") {
      const b = JSON.parse((await readBody(req, 8_000_000)).toString("utf8") || "{}");
      gameLinks.realtime(scope, String(b.page || ""), b.msgs);
      return send(res, 200, { ok: true });
    }
  }
  // every saved game, with its app when known; and noting which app a game belongs to
  if (parts[0] === "state" && !parts[1] && m === "GET") return send(res, 200, L.listScopes());
  if (parts[0] === "state-app" && m === "POST") {
    const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
    return send(res, 200, { ok: L.noteScopeApp(b.scope, b.app) });
  }
  if (parts[0] === "state" && parts[1]) {
    const scope = parts[1];
    if (m === "GET") return send(res, 200, L.readUpdates(scope, Number(url.searchParams.get("since") || 0)));
    if (m === "POST") {
      const entry = JSON.parse((await readBody(req, 2_000_000)).toString("utf8"));
      // a game linked from another SEASIDE: the move goes to its host, and comes back in the host's order
      if (gameLinks.guestLink(scope)) {
        try {
          return send(res, 200, await gameLinks.sendAsGuest(scope, entry));
        } catch (e) {
          return send(res, 502, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      return send(res, 200, L.appendUpdate(scope, entry));
    }
    if (m === "DELETE") {
      L.clearUpdates(scope);
      return send(res, 200, { ok: true });
    }
  }
  return NEXT;
}
