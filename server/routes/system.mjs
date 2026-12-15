// The desktop itself: keeping watch over Pandora's Atelier (/api/watch), where the data folder is (/api/info, /api/storage), and memory on this computer (/api/memory).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { dataDir, writeConfig, memory, watch, onThisPc } = c;
  const L = c.library();
  if (parts[0] === "watch" && parts[1] === "status" && m === "GET") return send(res, 200, watch.status());
  if (parts[0] === "info") return send(res, 200, { dataDir, xdcDir: L.root, fromEnv: Boolean(process.env.PDD_DATA) });
  if (parts[0] === "memory") {
    if (m === "GET") return send(res, 200, { ...memory.status(), canChange: onThisPc(req) });
    if (m === "POST") {
      const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
      // cleaning up is harmless from any device; changing what the computer does on its own is for the computer itself
      if (b.op === "clean") return send(res, 200, { freed: memory.clean(), ...memory.status() });
      if (!onThisPc(req)) return send(res, 403, { error: "These are set on the desktop's own computer." });
      if (b.op === "sleep-engine") return send(res, 200, { slept: await memory.sleepEngine(), ...memory.status() });
      if (b.op === "set") return send(res, 200, memory.set(b));
    }
  }
  if (parts[0] === "storage" && m === "POST") {
    // Move (or just point) the library to another folder, e.g. a roomier drive.
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const target = path.resolve(String(body.dataDir || ""));
    if (!body.dataDir || !path.isAbsolute(String(body.dataDir))) return send(res, 400, { error: "Give a full folder path, like D:\\PandoraData or /home/me/pandora-data." });
    if (target === dataDir) return send(res, 200, { dataDir });
    try {
      fs.mkdirSync(target, { recursive: true });
      if (body.move) {
        for (const sub of ["xdc", "xdc-state"]) {
          const from = path.join(dataDir, sub);
          if (fs.existsSync(from)) fs.cpSync(from, path.join(target, sub), { recursive: true, force: false, errorOnExist: false });
        }
      }
    } catch (e) {
      return send(res, 400, { error: `Couldn't use that folder: ${e instanceof Error ? e.message : e}` });
    }
    const old = dataDir;
    // the new folder, and the apps' library opened afresh from it (see setDataDir in plugin.mjs)
    c.setDataDir(target);
    writeConfig({ dataDir: target });
    return send(res, 200, { dataDir: target, previous: old, moved: Boolean(body.move) });
  }
  return NEXT;
}
