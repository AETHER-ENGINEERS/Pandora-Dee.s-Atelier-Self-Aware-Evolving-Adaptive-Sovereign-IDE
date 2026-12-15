// Devices: a device sharing its files and music (/api/devshare), PADS and linked servers (/api/pads), pairings with Classic pages (/api/pairs), and the local network's computers (/api/lan).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import os from "node:os";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { devices, padsLink, peers, pads, addressesOf, lan, pairs, lanWatch, onThisPc } = c;
  // a device sharing its own files: its page opens a share, waits for requests, and answers them
  if (parts[0] === "devshare") {
    try {
      const id = url.searchParams.get("id"), token = url.searchParams.get("token");
      if (parts[1] === "next" && m === "GET") return devices.next(id, token, res);
      if (parts[1] === "reply" && m === "POST") return send(res, 200, { ok: await devices.reply(id, token, url.searchParams.get("rid"), req) });
      // a device sharing its music library: the list of songs Music shows the other devices (files stay there).
      // Before the general POST below, which reads the body (a body can only be read once).
      if (parts[1] === "music" && m === "POST") {
        const b = JSON.parse((await readBody(req, 20_000_000)).toString("utf8") || "{}");
        return send(res, 200, devices.setMusic(id, token, b.tracks));
      }
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        if (parts[1] === "open") return send(res, 200, devices.open(b));
        if (parts[1] === "close") return send(res, 200, (devices.close(b.id, b.token), { ok: true }));
      }
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (parts[0] === "pads") {
    try {
      if (parts[1] === "roster" && m === "GET") return send(res, 200, await padsLink.roster(String(url.searchParams.get("account") || "")));
      // linked servers: this one's name, the others, and (on this computer only) linking, unlinking, renaming
      if (parts[1] === "servers") {
        if (m === "GET") return send(res, 200, { me: peers.me(), servers: peers.list(), canChange: onThisPc(req), addresses: addressesOf(req.socket.localPort), lan: lan() });
        if (!onThisPc(req)) return send(res, 403, { error: "Servers are linked and unlinked on each server's own computer." });
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        if (b.op === "invite") return send(res, 200, peers.invite());
        if (b.op === "link") return send(res, 200, await padsLink.link(String(b.address || ""), String(b.code || ""), { port: req.socket.localPort, url: String(b.url || "") }));
        if (b.op === "unlink") return send(res, 200, peers.remove(String(b.id || "")));
        if (b.op === "rename") return send(res, 200, peers.rename(String(b.name || "")));
        return send(res, 400, { error: "Which change?" });
      }
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}");
        // the roster that comes back includes linked servers' devices, as last known (it doesn't wait for them)
        if (parts[1] === "hello") {
          const here = pads.hello(b);
          return send(res, 200, { ...here, ...(await padsLink.roster(String(b.account || ""), { wait: false })) });
        }
        if (parts[1] === "arrange") return send(res, 200, pads.arrange(String(b.account || ""), b.positions));
        if (parts[1] === "forget") return send(res, 200, pads.forget(String(b.account || ""), String(b.id || "")));
        if (parts[1] === "send") return send(res, 200, await padsLink.send(String(b.account || ""), b));
      }
    } catch (e) {
      return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  // pairings for Classic opened elsewhere: listed here; made and removed only on the desktop's own computer
  if (parts[0] === "pairs") {
    if (m === "GET") {
      // where a paired Classic can find the desktop: this computer, and its home-network addresses (those answer
      // only when the desktop is shared on the network)
      const port = req.socket.localPort;
      const lanIps = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.)/.test(i.address)).map((i) => `http://${i.address}:${port}`);
      return send(res, 200, { pairs: pairs.list(), canChange: onThisPc(req), addresses: [`http://localhost:${port}`, ...lanIps], lan: lan() });
    }
    if (m === "POST") {
      if (!onThisPc(req)) return send(res, 403, { error: "Pairings are made and removed on the desktop's own computer." });
      const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
      if (b.op === "add") return send(res, 200, pairs.add(b.name));
      if (b.op === "remove") return send(res, 200, pairs.remove(b.id));
    }
  }
  // the local network's devices: seen and looked for only on this computer (a map of the household isn't for every page)
  if (parts[0] === "lan") {
    try {
      if (!onThisPc(req)) return send(res, 403, { error: "The network watch is on the desktop's own computer." });
      if (m === "GET" && !parts[1]) return send(res, 200, lanWatch.list());
      if (m === "POST" && parts[1] === "scan") return send(res, 200, await lanWatch.scan());
      if (m === "POST" && parts[1] === "label") {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        return send(res, 200, lanWatch.label(String(b.mac || ""), b.label));
      }
      return send(res, 404, { error: "Not found" });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  }
  return NEXT;
}
