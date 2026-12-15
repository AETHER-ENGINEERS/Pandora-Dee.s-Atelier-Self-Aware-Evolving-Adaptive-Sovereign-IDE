// The full browser (/api/engine, engine.mjs): its state, which engine, downloads of Ungoogled Chromium, its live stream; and the Browser's key for /browse (/api/browse).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { engine, ungoogled, downloads, deskPorts, readConfig, writeConfig, browser, onThisPc } = c;
  // the full browser: its state, its live stream, and everything the Browser window asks of it
  if (parts[0] === "engine") {
    deskPorts.add(req.socket.localPort);
    try {
      if (parts[1] === "status" && m === "GET")
        return send(res, 200, { ...engine.status(), ungoogled: ungoogled.status(), downloads: downloads.map((d) => d.status()), downloaded: engine.downloaded(), canChange: onThisPc(req) });
      // which engine, and fetching Ungoogled Chromium: only from the computer itself
      if ((parts[1] === "choose" || parts[1] === "ungoogled" || parts[1] === "download") && m === "POST") {
        if (!onThisPc(req)) return send(res, 403, { error: "The browser's engine can only be changed on the desktop's own computer." });
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        if (parts[1] === "choose") {
          // "" = automatic; else a browser found on this computer, a downloaded engine, or a program the person
          // picked themselves (b.custom: any Chromium-family browser's program file)
          const p = String(b.path || "");
          const found = [...engine.installedEngines(), ...engine.downloaded()].find((e) => e.path === p);
          const custom = !found && b.custom && p && fs.existsSync(p) && fs.statSync(p).isFile() ? { name: String(b.name || path.basename(p).replace(/\.(exe|app)$/i, "")).slice(0, 60), path: path.resolve(p) } : null;
          if (p && !found && !custom) return send(res, 400, { error: b.custom ? "There's no program at that path." : "That isn't one of the browsers found on this computer." });
          const pickedEngine = found ?? custom;
          writeConfig({ browserEngine: pickedEngine ? { name: pickedEngine.name, path: pickedEngine.path } : null });
          engine.forgetLast();
          const reopen = await engine.restart();
          return send(res, 200, { ...engine.status(), reopen });
        }
        const d = parts[1] === "ungoogled" ? ungoogled : downloads.find((x) => x.id === String(b.id || ""));
        if (!d) return send(res, 404, { error: "There's no such download." });
        if (b.op === "check") return send(res, 200, { ...d.status(), latest: await d.latest() });
        if (b.op === "install") {
          // this one is used next (chosen, so a newer download of another doesn't take over)
          writeConfig({ browserEngine: { name: d.name, path: d.program() } });
          engine.forgetLast();
          return send(res, 200, d.install());
        }
        if (b.op === "remove") {
          if (readConfig().browserEngine?.path === d.program()) writeConfig({ browserEngine: null });
          return send(res, 200, await d.remove());
        }
      }
      if (parts[1] === "stream" && m === "GET") return engine.stream(res, url.searchParams.get("frames") !== "0");
      if (!parts[1] && m === "POST") return send(res, 200, await engine.cmd(JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}")));
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
    }
  }
  // the Browser's key for /browse (only the desktop page can ask for it)
  if (parts[0] === "browse" && parts[1] === "key" && m === "GET") return send(res, 200, { key: browser.key });
  return NEXT;
}
