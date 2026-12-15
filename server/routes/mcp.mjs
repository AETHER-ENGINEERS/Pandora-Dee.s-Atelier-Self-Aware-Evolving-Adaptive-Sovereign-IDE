// MCP servers that are programs (/api/mcp-stdio, mcpstdio.mjs): allowed by fingerprint on this computer, started with their owner's keys filled in here.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { NEXT, readBody, send } from "../respond.mjs";

// the tool-server programs the locksmith allowed, by fingerprint (what runs, never the keys' values)
const allowedFile = (dataDir) => path.join(dataDir, "mcp-commands.json");
const readAllowed = (dataDir) => {
  try {
    return JSON.parse(fs.readFileSync(allowedFile(dataDir), "utf8"));
  } catch {
    return {};
  }
};
const stdioPrint = (b) => createHash("sha256").update(JSON.stringify([String(b.command || ""), (b.args ?? []).map(String), String(b.cwd || ""), Object.entries(b.env ?? {}).map(([k, v]) => [k, String(v)]).sort()])).digest("hex").slice(0, 32);

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { dataDir, residentKeys, stdio, onThisPc, fromOwnPage, PAGES_ONLY } = c;
  const stdioFile = () => allowedFile(dataDir);
  const stdioAllowed = () => readAllowed(dataDir);
  if (parts[0] === "mcp-stdio") {
    // (a character's own server starts with her keys: only her pages start, stop or talk to it)
    if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
    try {
      if (parts[1] === "rpc" && m === "POST") {
        const msg = JSON.parse((await readBody(req, 20_000_000)).toString("utf8") || "{}");
        const one = (x) => stdio.send(String(parts[2] || ""), x);
        const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
        if (out == null || (Array.isArray(out) && !out.length)) return send(res, 202, "", "text/plain");
        return send(res, 200, out);
      }
      if (parts[1] === "rpc") return send(res, 405, { error: "Use POST." });
      if (m === "GET") return send(res, 200, { running: stdio.list(), allowed: stdioAllowed() });
      const b = JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}");
      // what she asked to run, as she wrote it (${NAME} still in place): that's what gets allowed
      const asked = { command: b.command, args: b.args ?? [], cwd: b.cwd ?? "", env: b.env ?? {} };
      const print = stdioPrint(asked);
      if (parts[1] === "allow" && m === "POST") {
        if (!onThisPc(req)) return send(res, 403, { error: "Programs are allowed from the desktop's own computer." });
        const all = stdioAllowed();
        if (b.allow === false) delete all[print];
        else all[print] = { ...asked, name: String(b.name || ""), owner: String(b.owner || ""), at: Date.now() };
        fs.writeFileSync(stdioFile(), JSON.stringify(all, null, 2));
        return send(res, 200, { print, allowed: b.allow !== false });
      }
      if (parts[1] === "start" && m === "POST") {
        if (!stdioAllowed()[print]) return send(res, 403, { error: "This program hasn't been allowed yet.", print });
        // the keys' values replace their ${NAME}s only now: a character's own server gets her own keys first, read
        // here from her sealed vault (they never pass through a page), then the household's Keys the page sent
        // (whose it is was settled when it was allowed: a page can't claim it for someone else when starting it)
        const owner = String(stdioAllowed()[print].owner || "");
        let own = {};
        try {
          own = owner ? residentKeys.values(owner) : {};
        } catch {
          own = {};
        }
        const values = { ...(b.values ?? {}), ...own };
        const fill = (v) => String(v).replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, n) => String(values[n] ?? process.env[n] ?? ""));
        return send(res, 200, stdio.start({ id: String(b.id || ""), command: asked.command, args: asked.args.map(fill), cwd: asked.cwd, env: Object.fromEntries(Object.entries(asked.env).map(([k, v]) => [k, fill(v)])) }));
      }
      if (parts[1] === "stop" && m === "POST") return send(res, 200, { stopped: stdio.stop(String(b.id || "")) });
      if (parts[1] === "status" && m === "POST") return send(res, 200, { ...stdio.status(String(b.id || "")), print, allowed: Boolean(stdioAllowed()[print]) });
    } catch (e) {
      return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
