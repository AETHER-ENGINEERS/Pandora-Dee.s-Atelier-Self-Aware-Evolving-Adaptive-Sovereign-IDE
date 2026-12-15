// Terminals: the real terminal (/api/terminal, terminal.mjs; its window's socket is wired in plugin.mjs) and SSH commands to a known host (/api/ssh, ssh.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import { sshOp } from "../ssh.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { terminals, onThisPc, viaTailnet } = c;
  // real terminals: from this computer or Tailscale's https only; switching them on only from this computer
  if (parts[0] === "terminal") {
    try {
      if (!onThisPc(req) && !viaTailnet(req)) return send(res, 403, { error: "The real terminal opens on the desktop's own computer or over your tailnet." });
      const b = m === "POST" ? JSON.parse((await readBody(req, 20_000)).toString("utf8") || "{}") : {};
      if (!parts[1] && m === "GET") return send(res, 200, { ...terminals.settings(), sessions: terminals.list(), workspaces: terminals.workspaces(), here: onThisPc(req) });
      if (parts[1] === "on" && m === "POST") {
        if (b.on && !onThisPc(req)) return send(res, 403, { error: "Switch the real terminal on from the desktop's own computer." });
        return send(res, 200, terminals.setOn(Boolean(b.on)));
      }
      if (parts[1] === "open" && m === "POST") return send(res, 200, terminals.open({ workspace: b.workspace, cols: b.cols, rows: b.rows, as: b.as === "separate" ? "separate" : "you" }));
      // which separate account shells may run as, and forgetting its pinned host key: on this computer only
      if ((parts[1] === "separate" || parts[1] === "forget-host-key") && m === "POST") {
        if (!onThisPc(req)) return send(res, 403, { error: "The separate account is set up on the desktop's own computer." });
        if (parts[1] === "separate") terminals.setSeparate({ user: b.user, port: b.port });
        else terminals.forgetHostKey();
        return send(res, 200, terminals.settings());
      }
      if (parts[1] === "close" && m === "POST") return send(res, 200, { ok: terminals.close(String(b.id || "")) });
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
    }
  }
  if (parts[0] === "ssh" && parts[1] && m === "POST") {
    const args = JSON.parse((await readBody(req, 2_000_000)).toString("utf8") || "{}");
    try {
      return send(res, 200, await sshOp(parts[1], args));
    } catch (e) {
      return send(res, 200, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
