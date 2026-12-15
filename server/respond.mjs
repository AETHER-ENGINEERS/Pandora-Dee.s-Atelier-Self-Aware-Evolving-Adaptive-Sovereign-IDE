// How the desktop's server answers: the file types it knows, sending a reply, reading a request's body, and serving
// files (whole, or in pieces for audio and video). Shared by server/plugin.mjs and every route in server/routes/.

import fs from "node:fs";
import path from "node:path";

/** What a route answers when a request isn't one of its own: the next route file looks at it. */
export const NEXT = Symbol("next route");

export const MIME = {
  html: "text/html; charset=utf-8",
  apng: "image/apng",
  avif: "image/avif",
  mov: "video/quicktime",
  vrm: "model/gltf-binary",
  glb: "model/gltf-binary",
  moc3: "application/octet-stream",
  htm: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  wasm: "application/wasm",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  opus: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  aac: "audio/aac",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mkv: "video/x-matroska",
  "3gp": "video/3gpp",
  ogv: "video/ogg",
  avi: "video/x-msvideo",
  webm: "video/webm",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  toml: "text/plain; charset=utf-8",
  xml: "application/xml",
  data: "application/octet-stream",
};

export const send = (res, code, body, type = "application/json") => {
  res.statusCode = code;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

export const readBody = (req, limit = 1_200_000_000) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

/** A file in pieces when asked (Range), so audio and video can seek. */
export function serveRange(req, res, file) {
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not found", "text/plain");
  const size = fs.statSync(file).size;
  res.setHeader("Content-Type", MIME[path.extname(file).slice(1).toLowerCase()] || "application/octet-stream");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "no-cache");
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  if (r && size) {
    const start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]));
    const end = r[1] && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
    if (start > end || start >= size) return (res.statusCode = 416), res.setHeader("Content-Range", `bytes */${size}`), void res.end();
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    res.setHeader("Content-Length", end - start + 1);
    return void fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.statusCode = 200;
  res.setHeader("Content-Length", size);
  fs.createReadStream(file).pipe(res);
}

export function serveFile(res, file, inject) {
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, "Not found", "text/plain");
  const ext = path.extname(file).slice(1).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  let body = fs.readFileSync(file);
  if (inject && (ext === "html" || ext === "htm")) {
    const html = body.toString("utf8");
    const tag = `<script>${inject}</script>`;
    // only a <head> before any script is the real one (inlined libraries can contain "<head>" in their code);
    // otherwise the tag goes first, after a doctype if there is one so the page keeps its rendering mode
    const head = html.search(/<head[^>]*>/i);
    const script = html.search(/<script/i);
    const doctype = html.match(/^\s*<!doctype[^>]*>/i);
    body = Buffer.from(
      head >= 0 && (script < 0 || head < script)
        ? html.slice(0, head) + html.slice(head).replace(/<head[^>]*>/i, (m) => m + tag)
        : doctype ? doctype[0] + tag + html.slice(doctype[0].length) : tag + html,
      "utf8",
    );
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-cache");
  res.end(body);
}
