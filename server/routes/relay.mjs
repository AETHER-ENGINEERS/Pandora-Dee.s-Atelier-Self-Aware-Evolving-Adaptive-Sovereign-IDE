// The general relay (/api/relay, relay.mjs): the page names an address and the server fetches it; and which ways it can send (/api/relay/programs).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import path from "node:path";
import { relay } from "../relay.mjs";
import { findCurl, findPython, forgetPrograms } from "../programs.mjs";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  if (parts[0] === "relay" && parts[1] === "programs") {
    if (url.searchParams.get("refresh")) forgetPrograms();
    const py = findPython(url.searchParams.get("python") || "");
    const curl = findCurl();
    return send(res, 200, { python: py && { path: py.cmd + (py.args.length ? ` ${py.args.join(" ")}` : ""), version: py.version }, curl: curl && { path: curl.cmd, version: curl.version } });
  }
  if (parts[0] === "relay" && m === "POST") return relay(req, res, JSON.parse((await readBody(req, 60_000_000)).toString("utf8") || "{}"));
  return NEXT;
}
