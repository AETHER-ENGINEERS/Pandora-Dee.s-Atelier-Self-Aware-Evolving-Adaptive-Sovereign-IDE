// The Mac: where it was last seen and the Draw Things models it reported (/api/mac); outside /api, its one-line setup (/mac), its report (/mac/report) and the Draw Things model list (/mac/dt-models).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { parseDtModels } from "../dtModels.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { dataDir } = c;
  if (parts[0] === "mac" && parts[1] === "dt-models" && m === "GET") {
    try {
      return send(res, 200, { models: JSON.parse(fs.readFileSync(path.join(dataDir, "draw-things-models.json"), "utf8")) });
    } catch {
      return send(res, 200, { models: [] });
    }
  }
  // the Mac that last ran the setup (curl …/mac | bash), for filling in engine addresses
  if (parts[0] === "mac" && m === "GET") {
    try {
      return send(res, 200, JSON.parse(fs.readFileSync(path.join(dataDir, "mac.json"), "utf8")));
    } catch {
      return send(res, 200, {});
    }
  }
  return NEXT;
}
/** The Mac's routes outside /api: its setup script and helpers, its report, and the Draw Things model list. */
export async function outside(c, req, res, url) {
  const { dataDir, root } = c;
  // the Mac's engines in one line: curl -sL <this address>/mac | bash (scripts from this project, nothing else)
  const MAC = { "/mac": "mac-setup.sh", "/mac/mlx-music-bridge.py": "mlx-music-bridge.py", "/mac/mac-autostart.sh": "mac-autostart.sh" };
  // the Mac setup sends its output here, so problems can be read on this computer (kept in the data folder)
  if (url.pathname === "/mac/report" && req.method === "POST") {
    const body = await readBody(req, 4_000_000);
    const dir = path.join(dataDir, "mac-reports");
    fs.mkdirSync(dir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(url.searchParams.get("name") || "report").replace(/[^\w-]+/g, "_").slice(0, 40)}.txt`;
    fs.writeFileSync(path.join(dir, name), body);
    // where the Mac is, so its engines can be added without typing the address
    const from = String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
    if (from && !/^(127\.|::1$)/.test(from)) fs.writeFileSync(path.join(dataDir, "mac.json"), JSON.stringify({ address: from, at: Date.now(), audioPort: 15666, musicPort: 11235 }));
    return send(res, 200, `Sent to the desktop (${name}).\n`, "text/plain; charset=utf-8");
  }
  // Draw Things' models: GET is the little script run on the Mac, POST is what it sends back (names only)
  if (url.pathname === "/mac/dt-models") {
    if (req.method === "POST") {
      const found = parseDtModels((await readBody(req, 500_000)).toString("utf8"));
      if (!found.length) return send(res, 400, "No models were found in that folder, so nothing changed.\n", "text/plain; charset=utf-8");
      fs.writeFileSync(path.join(dataDir, "draw-things-models.json"), JSON.stringify(found));
      return send(res, 200, `PDA SEASIDE now knows ${found.length} Draw Things model${found.length === 1 ? "" : "s"}.\n`, "text/plain; charset=utf-8");
    }
    const script = fs.readFileSync(path.join(root, "scripts", "mac-dt-models.sh"), "utf8").replace(/\r\n/g, "\n");
    const origin = `${String(req.headers["x-forwarded-proto"] || "http").split(",")[0]}://${String(req.headers.host || "").replace(/[^\w.:\[\]-]/g, "")}`;
    return send(res, 200, script.replaceAll("__DESKTOP__", origin), "text/plain; charset=utf-8");
  }
  if (MAC[url.pathname] && req.method === "GET") {
    // Unix line endings whatever this computer's copy has (bash on the Mac stops at a stray \r)
    let text = fs.readFileSync(path.join(root, "scripts", MAC[url.pathname]), "utf8").replace(/\r\n/g, "\n");
    if (url.pathname === "/mac") text = text.replace("__DESKTOP__", `${String(req.headers["x-forwarded-proto"] || "http").split(",")[0]}://${String(req.headers.host || "")}`);
    return send(res, 200, text, "text/plain; charset=utf-8");
  }
  return NEXT;
}
