// SEASIDE as the share source: the shared media folder (mediaShare.mjs, mode "seaside") served at /media/ on
// SEASIDE's own address, so other devices open it with no Windows share or Mac File Sharing. Folders are plain
// index pages (the kind Kodi's and VLC's "web server directory" sources read, and any browser shows); files come in
// pieces (Range), so video and music seek.
//
// Read-only for other devices unless "other devices may change files" is on. Then, inside Pictures, Music and Videos:
//   PUT    /media/<path>                    adds a file, or saves over it (a media app saving)
//   POST   /media/<path>  { rename: "new name" } or { move: "Pictures/elsewhere/name" }
//   MOVE   /media/<path>  Destination: /media/<new path>   (the same, the way WebDAV apps ask)
//   DELETE /media/<path>                    moves it to the folder's own .trash (hidden; nothing is lost)
// Writes pass SEASIDE's own guards (writeRefusal): from this computer, the home network or the tailnet only; from
// SEASIDE's own page or a paired program (Authorization: Bearer <pairing token>), never another website; and never
// in toddler mode (a toddler page, or toddler mode switched on for the desk).
// Answered by server/routes/mediaShare.mjs (outside); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { insidePath } from "./mediaShare.mjs";

/** The file or folder on disk for a /media/ path, kept inside the root; "" when it isn't. Hidden names stay hidden. */
export function resolveIn(root, rel) {
  let parts;
  try {
    parts = decodeURIComponent(String(rel || "")).replace(/\\/g, "/").split("/").filter(Boolean);
  } catch {
    return "";
  }
  if (parts.some((p) => p === ".." || p === "." || p.startsWith(".") || /[<>:"|?*\x00-\x1f]/.test(p))) return "";
  const full = path.resolve(root, ...parts);
  const base = path.resolve(root);
  return full === base || full.startsWith(base + path.sep) ? full : "";
}

/** This computer, the home network, or a tailnet (Tailscale's 100.64.0.0/10): where writes may come from. */
export function trustedAddress(remote) {
  const a = String(remote || "").replace(/^::ffff:/, "");
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(a);
  if (v4) {
    const [x, y] = [Number(v4[1]), Number(v4[2])];
    return x === 127 || x === 10 || (x === 192 && y === 168) || (x === 172 && y >= 16 && y <= 31) || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254);
  }
  return a === "::1" || /^f[cd]/i.test(a) || /^fe[89ab]/i.test(a);
}

/**
 * Why a device may not change files here, or "" when it may.
 * w: { writes, kid, toddler, remote, site (Sec-Fetch-Site), paired }
 */
export function writeRefusal(w) {
  if (!w.writes) return "This shared folder is read-only for other devices. (On the desktop: Settings → Engines → Shared media folder → Other devices may change files.)";
  if (w.kid || w.toddler) return "Toddler mode is on, so the shared folder is read-only for now.";
  if (!trustedAddress(w.remote)) return "Files are changed only from this computer, the home network or the tailnet.";
  if (w.site && w.site !== "same-origin" && w.site !== "none") return "Only SEASIDE's own pages (or a paired program) change files here, not other websites.";
  if (w.site !== "same-origin" && !w.paired) return "A program changing files here needs a pairing token (Authorization: Bearer …): make one on the desktop, Settings → Classic → Pair.";
  return "";
}

/** Where a change may land: inside Pictures, Music or Videos, never one of those folders themselves. Path or "". */
export function writablePath(root, rel) {
  let inside;
  try {
    inside = insidePath(decodeURIComponent(String(rel || "")));
  } catch {
    return "";
  }
  if (!inside || !inside.includes("/")) return "";
  return resolveIn(root, inside);
}

/** Save a request's body as a file (through a .part, so a dropped upload leaves nothing half-written). */
export async function saveBody(req, full) {
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const part = path.join(path.dirname(full), `.${path.basename(full)}.part`);
  try {
    await new Promise((ok, no) => req.pipe(fs.createWriteStream(part)).on("finish", ok).on("error", no));
    fs.renameSync(part, full);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}

/** Rename or move inside the shared kinds; never over something that's there. Answers the new path. */
export function moveIn(root, from, to) {
  if (!from || !fs.existsSync(from)) throw Object.assign(new Error("That isn't there."), { status: 404 });
  if (!to) throw Object.assign(new Error("It can go anywhere inside Pictures, Music or Videos."), { status: 400 });
  if (fs.existsSync(to)) throw Object.assign(new Error("Something with that name is there already."), { status: 409 });
  if (to.startsWith(from + path.sep)) throw Object.assign(new Error("A folder can't go inside itself."), { status: 400 });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  return to;
}

/** "Delete": into the root's own hidden .trash, by date, so it can be brought back by hand. Answers where it went. */
export function trashIn(root, full, now = new Date()) {
  if (!full || !fs.existsSync(full)) throw Object.assign(new Error("That isn't there."), { status: 404 });
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const into = path.join(root, ".trash", stamp);
  fs.mkdirSync(into, { recursive: true });
  const to = path.join(into, path.basename(full));
  fs.renameSync(full, to);
  return to;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const href = (name) => encodeURIComponent(name).replace(/%2F/g, "/");

// the index page's own small script, when changes are allowed: add files, rename, delete (all through this address)
const TOOLS = `<form id="add"><label>Add files here: <input type="file" multiple></label></form><p id="say"></p>
<script>
const say = (t) => (document.getElementById("say").textContent = t);
const go = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); };
document.querySelector("#add input").onchange = async (e) => {
  try { for (const f of e.target.files) { say("Adding " + f.name + "…"); await go(await fetch(encodeURIComponent(f.name), { method: "PUT", body: f })); } location.reload(); } catch (x) { say(x.message); }
};
for (const b of document.querySelectorAll("button[data-do]")) b.onclick = async () => {
  const name = b.dataset.name;
  try {
    if (b.dataset.do === "rename") { const to = prompt("New name", decodeURIComponent(name)); if (!to) return; await go(await fetch(name, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rename: to }) })); }
    else { if (!confirm("Move " + decodeURIComponent(name) + " to the shared folder's trash?")) return; await go(await fetch(name, { method: "DELETE" })); }
    location.reload();
  } catch (x) { say(x.message); }
};
</script>`;

/** A folder as a plain index page (Apache-style links: folders end in /), folders first. With `tools`, it can also
 *  add, rename and delete (inside Pictures, Music and Videos). */
export function indexPage(dir, urlPath, tools = false) {
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && (e.isDirectory() || e.isFile()))
    .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  const top = urlPath.replace(/\/+$/, "") === "/media";
  const inKind = urlPath.replace(/^\/media\/?/, "").split("/").filter(Boolean).length >= 1;
  const up = top ? "" : `<li><a href="../">../</a></li>`;
  const act = (n) => (tools && inKind ? ` <button data-do="rename" data-name="${esc(href(n))}">Rename</button> <button data-do="delete" data-name="${esc(href(n))}">Delete</button>` : "");
  const rows = entries.map((e) => (e.isDirectory() ? `<li><a href="${href(e.name)}/">${esc(e.name)}/</a>${act(e.name)}</li>` : `<li><a href="${href(e.name)}">${esc(e.name)}</a>${act(e.name)}</li>`)).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Index of ${esc(urlPath)}</title><style>body{font:16px system-ui;background:#0b0912;color:#eee;padding:16px}a{color:#bd72f3;text-decoration:none}li{padding:3px 0}button{font:13px system-ui;margin-left:6px}</style></head><body><h1>Index of ${esc(urlPath)}</h1><ul>\n${up}\n${rows}\n</ul>${tools && inKind ? TOOLS : ""}</body></html>`;
}
