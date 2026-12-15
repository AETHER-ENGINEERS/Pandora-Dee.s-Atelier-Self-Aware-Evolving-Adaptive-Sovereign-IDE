// Luanti (/api/luanti, luanti.mjs): the public server list, the family's servers, the program on this computer, and the in-browser build (luantiWeb.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { luanti, luantiWeb, onThisPc } = c;
  if (parts[0] === "luanti") {
    try {
      if (parts[1] === "public" && m === "GET") return send(res, 200, { servers: await luanti.publicList() });
      // the in-browser client: whether it's here, and the newest build (asked only when wanted)
      if (parts[1] === "web" && m === "GET") return send(res, 200, { ...luantiWeb.status(), latest: url.searchParams.get("check") ? await luantiWeb.latest().catch(() => null) : undefined, canInstall: onThisPc(req) });
      if (parts[1] === "web" && m === "POST") {
        if (!onThisPc(req)) return send(res, 403, { error: "It's set up on the desktop's own computer." });
        return send(res, 200, await luantiWeb.install());
      }
      if (!parts[1] && m === "GET") return send(res, 200, { ...luanti.status(), canLaunch: onThisPc(req) });
      if (!parts[1] && m === "POST") {
        const b = JSON.parse((await readBody(req, 20_000)).toString("utf8") || "{}");
        // the server list is the family's (any device); the program, and starting it, belong to this computer
        if (b.op === "save-server") return send(res, 200, luanti.saveServer(b));
        if (b.op === "remove-server") return send(res, 200, luanti.removeServer(String(b.id || "")));
        if (!onThisPc(req)) return send(res, 403, { error: "Luanti is started on the desktop's own computer. On this device, use the Luanti app with the server's address." });
        if (b.op === "set-program") return send(res, 200, luanti.setProgram(String(b.path || "")));
        if (b.op === "launch") return send(res, 200, luanti.launch(b));
        return send(res, 400, { error: "Which change?" });
      }
    } catch (e) {
      return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
