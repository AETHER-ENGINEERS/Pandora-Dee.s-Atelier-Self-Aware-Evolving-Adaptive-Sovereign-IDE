// Characters' vaults (/api/vault): files by path, where a file is, reading and writing, the tree and notes, moving, folders, the trash.
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { NEXT, readBody, send, serveFile } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { vaultFile, vaultDir, whereReply } = c;
  // Vault files by path (/api/vault/raw/a/b/model.model3.json), so a model's own relative paths work
  if (parts[0] === "vault" && parts[1] === "raw" && m === "GET") {
    const file = vaultFile(parts.slice(2).map(decodeURIComponent).join("/"));
    return serveFile(res, file);
  }
  if (parts[0] === "vault") {
    const rel = url.searchParams.get("path") || "";
    if (parts[1] === "where" && m === "GET") {
      const full = vaultFile(rel);
      return full ? send(res, 200, whereReply(req, full)) : send(res, 400, { error: "Bad path." });
    }
    if (parts[1] === "file") {
      const file = vaultFile(rel);
      if (!file || !rel) return send(res, 400, { error: "Bad path." });
      if (m === "GET") return serveFile(res, file);
      if (m === "PUT") {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, await readBody(req, 200_000_000));
        return send(res, 200, { ok: true, path: rel });
      }
      if (m === "DELETE") {
        fs.rmSync(file, { force: true });
        return send(res, 200, { ok: true });
      }
    }
    // Notes: everything in the vault (but the desktop's own .pandora, the trash and tool folders).
    const skip = (name) => name === ".pandora" || name === ".trash" || name === "node_modules" || name === ".git";
    const walk = (dir, rel, out, depth = 0) => {
      if (depth > 24 || !fs.existsSync(dir)) return out;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skip(e.name)) continue;
        const r = rel ? `${rel}/${e.name}` : e.name;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          out.push({ path: r, dir: true, size: 0, mtime: 0 });
          walk(full, r, out, depth + 1);
        } else {
          const st = fs.statSync(full);
          out.push({ path: r, dir: false, size: st.size, mtime: st.mtimeMs });
        }
      }
      return out;
    };
    if (parts[1] === "tree") return send(res, 200, walk(vaultDir(), "", []));
    if (parts[1] === "notes") {
      const out = {};
      for (const f of walk(vaultDir(), "", [])) if (!f.dir && /\.(md|markdown)$/i.test(f.path) && f.size < 4_000_000) out[f.path] = fs.readFileSync(vaultFile(f.path), "utf8");
      return send(res, 200, out);
    }
    if (m === "POST" && (parts[1] === "move" || parts[1] === "mkdir" || parts[1] === "trash")) {
      const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
      if (parts[1] === "mkdir") {
        const dir = vaultFile(b.path);
        if (!dir || !b.path) return send(res, 400, { error: "Bad path." });
        fs.mkdirSync(dir, { recursive: true });
        return send(res, 200, { ok: true });
      }
      const from = vaultFile(b.from);
      if (!from || !b.from || !fs.existsSync(from)) return send(res, 404, { error: "Nothing at that path." });
      // Deleting moves to .trash, so nothing a person or a character deletes is gone for good.
      const toRel = parts[1] === "trash" ? `.trash/${Date.now().toString(36)}-${String(b.from).replace(/[\\/]+/g, "~")}` : b.to;
      const to = vaultFile(toRel);
      if (!to || !toRel) return send(res, 400, { error: "Bad path." });
      if (fs.existsSync(to) && path.resolve(to).toLowerCase() !== path.resolve(from).toLowerCase()) return send(res, 409, { error: "Something already has that name." });
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(from, to);
      return send(res, 200, { ok: true, path: toRel });
    }
    if (parts[1] === "rmdir" && m === "POST") {
      const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
      const dir = vaultFile(b.path);
      if (!dir || !b.path || !fs.existsSync(dir)) return send(res, 404, { error: "No such folder." });
      if (fs.readdirSync(dir).length) return send(res, 409, { error: "That folder isn't empty." });
      fs.rmdirSync(dir);
      return send(res, 200, { ok: true });
    }
    if (parts[1] === "list") {
      const dir = vaultFile(rel || ".") ?? vaultDir();
      if (!fs.existsSync(dir)) return send(res, 200, []);
      return send(res, 200, fs.readdirSync(dir, { withFileTypes: true }).map((e) => ({ name: e.name, dir: e.isDirectory(), size: e.isFile() ? fs.statSync(path.join(dir, e.name)).size : 0 })));
    }
  }
  return NEXT;
}
