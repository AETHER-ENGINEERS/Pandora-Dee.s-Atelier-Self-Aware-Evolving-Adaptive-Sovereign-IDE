// Vector: the bridge for the people using the desktop (/api/vector, vector.mjs) and Vector's own app inside the desktop (/api/vector-host, vectorHost.mjs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { MIME, NEXT, readBody, send, serveRange } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { vector, vectorHost, library } = c;
  // Vector for the people using the desktop (vector-agent per account; see vector.mjs)
  if (parts[0] === "vector") {
    const V = vector();
    try {
      if (parts[1] === "status" && m === "GET") return send(res, 200, V.status());
      if (parts[1] === "file" && m === "POST") {
        const r = await V.sendFile(req.headers["x-vector-token"], String(url.searchParams.get("to") || ""), decodeURIComponent(String(req.headers["x-filename"] || "file")), await readBody(req, 200_000_000));
        return send(res, 200, { ok: true, result: r });
      }
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 2_000_000)).toString("utf8") || "{}");
        const token = req.headers["x-vector-token"];
        if (parts[1] === "start") return send(res, 200, await V.start(b.nsec, b.password));
        if (parts[1] === "stop") return send(res, 200, (V.stop(token), { ok: true }));
        if (parts[1] === "call") return send(res, 200, { result: await V.call(token, String(b.name), b.args) });
        if (parts[1] === "attachment") {
          const bytes = await V.attachment(token, b.attachment ?? {});
          const ext = String(b.attachment?.extension || "").toLowerCase();
          return send(res, 200, bytes, MIME[ext] || "application/octet-stream");
        }
        if (parts[1] === "open-app") {
          // a Mini App someone sent: into Games & Apps (it runs on the apps' address like any other)
          const bytes = await V.attachment(token, b.attachment ?? {});
          const name = /\.xdc$/i.test(String(b.attachment?.name || "")) ? String(b.attachment.name) : `${String(b.attachment?.name || "app").replace(/\.[^.]*$/, "")}.xdc`;
          const r = library().importAny(bytes, name);
          return send(res, 200, { ok: true, added: r.added.length, duplicates: r.duplicates, id: r.found[0]?.id ?? null, errors: r.errors });
        }
      }
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  // Vector's own app inside the desktop (Vector built in host mode; see vectorHost.mjs)
  if (parts[0] === "vector-host") {
    const H = vectorHost();
    try {
      if (parts[1] === "status" && m === "GET") return send(res, 200, H.status());
      if (parts[1] === "events" && m === "GET") return void H.connect(req, res);
      if (parts[1] === "media" && m === "GET") return void (await H.media(req, res, url.pathname.split("/vector-host/media/")[1] || ""));
      if (parts[1] === "asset" && m === "GET") return serveRange(req, res, H.assetPath(url.searchParams.get("p")));
      // a Mini App from Vector's own folders, into Games & Apps (the same file is found again, a new version added)
      if (parts[1] === "import-xdc" && m === "POST") {
        const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
        const file = H.assetPath(b.path);
        if (!file || !fs.existsSync(file)) return send(res, 404, { error: "That Mini App isn't in Vector's folders." });
        const r = library().importAny(fs.readFileSync(file), path.basename(file));
        return send(res, 200, { id: r.found[0]?.id ?? null, added: r.added.length, errors: r.errors });
      }
      if (parts[1] === "upload" && m === "POST") return send(res, 200, { path: H.upload(decodeURIComponent(String(req.headers["x-filename"] || "file")), await readBody(req, 500_000_000)) });
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 300_000_000)).toString("utf8") || "{}");
        if (parts[1] === "start") return send(res, 200, H.start(req.socket.localPort));
        if (parts[1] === "stop") return send(res, 200, H.stop());
        if (parts[1] === "sub") return send(res, 200, (H.subscribe(String(b.client), String(b.event)), {}));
        if (parts[1] === "emit") return send(res, 200, (H.emit(b.event, b.payload), {}));
        if (parts[1] === "invoke") {
          try {
            return send(res, 200, { ok: (await H.invoke(String(b.cmd), b.args ?? {})) ?? null });
          } catch (e) {
            // Vector's own errors go back as Vector gave them (often plain strings its interface shows)
            if (e?.fromVector) return send(res, 400, { error: e.value });
            throw e;
          }
        }
      }
    } catch (e) {
      return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  return NEXT;
}
