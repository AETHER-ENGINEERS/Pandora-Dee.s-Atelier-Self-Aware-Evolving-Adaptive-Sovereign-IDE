// Jellyfin for the Theatre: sign in once on the desktop's own computer, then browse a Jellyfin server's libraries and
// play from it. The sign-in token stays here (a file in the data folder, owner-only); pages only ever get the
// server's address and the user's name, and play through this server, so a phone on the same network needs no
// access to Jellyfin itself and the token never reaches a page. The password is used for the one sign-in and never
// kept (jellyfin.test.mjs).

import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import crypto from "node:crypto";

const PLAYABLE = new Set(["Movie", "Episode", "Video", "MusicVideo"]);
const FOLDERS = new Set(["Series", "Season", "BoxSet", "Folder", "CollectionFolder", "UserView", "PlaylistsFolder", "Playlist"]);
const fail = (status, message) => Object.assign(new Error(message), { status });

/** "jelly.lan:8096" / "http://x/" → "http://jelly.lan:8096" (no trailing slash, no path-less junk), or null. */
export function cleanUrl(text) {
  const s = String(text ?? "").trim();
  if (!s) return null;
  let u;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `http://${s}`);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

/** The Theatre's shape for one Jellyfin item. Playable ones carry `jf` (their id); folders carry `folder`. */
export function shapeItem(it) {
  const ticks = Number(it.RunTimeTicks ?? 0);
  const seconds = Math.round(ticks / 10_000_000);
  if (FOLDERS.has(it.Type) || it.IsFolder) return { id: `jf:${it.Id}`, folder: true, jf: it.Id, name: String(it.Name ?? ""), kind: it.Type, thumb: Boolean(it.ImageTags?.Primary) };
  if (!PLAYABLE.has(it.Type)) return null;
  let name = String(it.Name ?? "");
  if (it.Type === "Episode") {
    const n = (v) => String(v).padStart(2, "0");
    const code = it.ParentIndexNumber != null && it.IndexNumber != null ? `S${n(it.ParentIndexNumber)}E${n(it.IndexNumber)}` : it.IndexNumber != null ? `E${n(it.IndexNumber)}` : "";
    name = [it.SeriesName, code, name].filter(Boolean).join(" - ").replace(/ - (S\d+E\d+) - /, " $1 - ");
  }
  return { id: `jf:${it.Id}`, jf: it.Id, name, ext: String(it.Container ?? "mp4").split(",")[0], shelf: "Jellyfin", size: 0, mtime: 0, seconds, thumb: Boolean(it.ImageTags?.Primary) ? 1 : 0, fav: false, kind: it.Type, year: it.ProductionYear };
}

export function createJellyfin({ file }) {
  const read = () => {
    try {
      const j = JSON.parse(fs.readFileSync(file(), "utf8"));
      return j && typeof j.url === "string" && typeof j.token === "string" ? j : null;
    } catch {
      return null;
    }
  };
  const write = (j) => {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(j), { mode: 0o600 });
  };
  const deviceId = () => {
    const j = read();
    return j?.deviceId || crypto.createHash("sha1").update(file()).digest("hex").slice(0, 16);
  };
  const authHeader = (token) =>
    `MediaBrowser Client="Pandora Dee Desktop", Device="SEASIDE", DeviceId="${deviceId()}", Version="1"${token ? `, Token="${token}"` : ""}`;

  /** One request to the Jellyfin server; the answer as a stream (for playing) or parsed (for browsing). */
  function open(method, rel, { body, headers, token, base } = {}) {
    const root = base ?? read()?.url;
    if (!root) return Promise.reject(fail(409, "Jellyfin isn't connected yet."));
    const url = new URL(root + rel);
    const lib = url.protocol === "https:" ? https : http;
    return new Promise((resolve, reject) => {
      const req = lib.request(url, { method, headers: { "X-Emby-Authorization": authHeader(token ?? read()?.token), ...(body ? { "Content-Type": "application/json" } : {}), ...headers } }, resolve);
      req.on("error", (e) => reject(fail(502, `Couldn't reach Jellyfin (${e.code || e.message}).`)));
      req.setTimeout(15_000, () => req.destroy(Object.assign(new Error("timed out"), { code: "ETIMEDOUT" })));
      req.end(body ? JSON.stringify(body) : undefined);
    });
  }
  async function json(method, rel, opts) {
    const res = await open(method, rel, opts);
    const chunks = [];
    for await (const c of res) {
      chunks.push(c);
      if (chunks.reduce((n, x) => n + x.length, 0) > 8_000_000) break;
    }
    if (res.statusCode === 401) throw fail(401, "Jellyfin didn't accept the sign-in. Connect it again.");
    if (res.statusCode >= 400) throw fail(res.statusCode === 404 ? 404 : 502, `Jellyfin answered ${res.statusCode}.`);
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      throw fail(502, "That didn't look like a Jellyfin server.");
    }
  }

  const status = () => {
    const j = read();
    return j ? { connected: true, url: j.url, user: j.user } : { connected: false };
  };

  async function login(urlText, username, password) {
    let base = cleanUrl(urlText);
    if (!base) throw fail(400, "That doesn't look like a server address (try http://192.168.1.20:8096).");
    if (!String(username ?? "").trim()) throw fail(400, "What's the Jellyfin user name?");
    // A server on a dynamic-DNS name often answers http:// with a redirect to https:// (or to a sub-path); follow it
    // and keep the address it lands on.
    const body = { Username: String(username).trim(), Pw: String(password ?? "") };
    const tail = "/Users/AuthenticateByName";
    let r = null;
    let at = base;
    for (let hop = 0; hop < 5; hop++) {
      const res = await open("POST", tail, { base: at, token: "", body });
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        const next = new URL(res.headers.location, at + tail).href;
        const cut = next.indexOf(tail);
        const nb = cleanUrl(cut > 0 ? next.slice(0, cut) : next);
        if (!nb) break;
        at = nb;
        continue;
      }
      const chunks = [];
      for await (const c of res) chunks.push(c);
      if (res.statusCode === 401) throw fail(401, "Jellyfin said no to that name and password.");
      if (res.statusCode >= 400) throw fail(502, `That server answered ${res.statusCode} (is the address right, and does it need a port like :8096?).`);
      try {
        r = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        r = null;
      }
      break;
    }
    if (!r?.AccessToken || !r.User?.Id) throw fail(502, "That address answered, but not like a Jellyfin sign-in. Check the address (http or https, and the port, e.g. :8096).");
    base = at;
    write({ url: base, token: r.AccessToken, userId: r.User.Id, user: r.User.Name || String(username).trim(), deviceId: deviceId() });
    return status();
  }

  function logout() {
    const j = read();
    if (j) {
      // the server forgets the token too (best effort)
      void open("POST", "/Sessions/Logout").then((r) => r.resume(), () => {});
      try {
        fs.rmSync(file(), { force: true });
      } catch {
        /* gone already */
      }
    }
    return { connected: false };
  }

  const me = () => {
    const j = read();
    if (!j) throw fail(409, "Jellyfin isn't connected yet.");
    return j;
  };

  /** The libraries (Movies, Shows…). */
  async function views() {
    const j = me();
    const r = await json("GET", `/Users/${j.userId}/Views`);
    return { items: (r.Items ?? []).map(shapeItem).filter(Boolean) };
  }

  /** What's inside a library, show or season (folders and playable videos), or a search across everything. */
  async function browse({ parent, search, start, limit } = {}) {
    const j = me();
    const q = new URLSearchParams({ Fields: "ProductionYear,Container", EnableImageTypes: "Primary", SortBy: "SortName", SortOrder: "Ascending", StartIndex: String(Math.max(0, Number(start) || 0)), Limit: String(Math.min(500, Math.max(1, Number(limit) || 200))) });
    if (search) {
      q.set("SearchTerm", String(search).slice(0, 100));
      q.set("Recursive", "true");
      q.set("IncludeItemTypes", "Movie,Episode,Video,MusicVideo,Series");
    } else if (parent) {
      q.set("ParentId", String(parent));
      // a playlist keeps the order it was made in; a show's seasons and episodes go by their numbers; the rest by name
      const kind = /^[0-9a-f]{32}$/i.test(String(parent)) ? (await json("GET", `/Users/${j.userId}/Items/${parent}`).catch(() => ({}))).Type : "";
      if (kind === "Playlist") q.delete("SortBy"), q.delete("SortOrder");
      else if (kind === "Series" || kind === "Season") q.set("SortBy", "ParentIndexNumber,IndexNumber,SortName");
    }
    const r = await json("GET", `/Users/${j.userId}/Items?${q}`);
    return { items: (r.Items ?? []).map(shapeItem).filter(Boolean), total: r.TotalRecordCount ?? 0 };
  }

  /** The poster picture, passed through (the token stays here). */
  async function image(id, res) {
    me();
    if (!/^[0-9a-f]{32}$/i.test(String(id))) throw fail(400, "Which picture?");
    const r = await open("GET", `/Items/${id}/Images/Primary?maxWidth=360&quality=80`);
    res.writeHead(r.statusCode, { "Content-Type": r.headers["content-type"] || "image/jpeg", "Cache-Control": "private, max-age=86400" });
    r.pipe(res);
  }

  /** The video, passed through with its range requests (seeking). `convert` asks Jellyfin to make an MP4 any browser
   *  plays (H.264 and AAC) when the file as it is won't play in this one. */
  async function stream(id, req, res, convert, opts = {}) {
    me();
    if (!/^[0-9a-f]{32}$/i.test(String(id))) throw fail(400, "Which video?");
    // a lower quality, another sound track, or a start part-way in all mean Jellyfin makes the MP4 as it goes
    const kbps = Math.min(100_000, Math.max(0, Math.floor(Number(opts.kbps)) || 0));
    const audio = opts.audio !== undefined && opts.audio !== "" && Number.isInteger(Number(opts.audio)) ? Number(opts.audio) : null;
    const start = Math.max(0, Math.floor(Number(opts.start)) || 0);
    // only the sound is the trouble (a codec this browser can't play): keep the picture as it is, remake just the sound as AAC
    const soundOnly = !convert && kbps === 0 && audio !== null;
    convert = Boolean(convert) || kbps > 0 || audio !== null;
    const rel = convert
      ? `/Videos/${id}/stream.mp4?VideoCodec=${soundOnly ? "copy" : "h264"}&AudioCodec=aac&TranscodingMaxAudioChannels=2${soundOnly ? "" : `&MaxStreamingBitrate=${(kbps || 12_000) * 1000}`}&SubtitleMethod=Hide${audio !== null ? `&AudioStreamIndex=${audio}` : ""}${start ? `&StartTimeTicks=${start * 10_000_000}` : ""}`
      : `/Videos/${id}/stream?static=true`;
    const r = await open("GET", rel, { headers: req.headers.range && !convert ? { Range: req.headers.range } : {} });
    const keep = ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"];
    const out = {};
    for (const k of keep) if (r.headers[k] && !(convert && k === "content-length")) out[k] = r.headers[k];
    res.writeHead(r.statusCode, out);
    res.on("close", () => r.destroy());
    r.pipe(res);
  }

  /** A video's sound tracks and the subtitles that can be shown as text (picture-based ones, like DVD subtitles, can't). */
  async function info(id) {
    const j = me();
    if (!/^[0-9a-f]{32}$/i.test(String(id))) throw fail(400, "Which video?");
    const r = await json("GET", `/Users/${j.userId}/Items/${id}`);
    const src = r.MediaSources?.[0] ?? {};
    const streams = src.MediaStreams ?? r.MediaStreams ?? [];
    const label = (s) => String(s.DisplayTitle || s.Title || s.Language || `Track ${s.Index}`).slice(0, 80);
    return {
      subs: streams.filter((s) => s.Type === "Subtitle" && s.IsTextSubtitleStream).map((s) => ({ index: s.Index, label: label(s) })),
      pictureSubs: streams.filter((s) => s.Type === "Subtitle" && !s.IsTextSubtitleStream).length,
      audio: streams.filter((s) => s.Type === "Audio").map((s) => ({ index: s.Index, label: label(s), isDefault: Boolean(s.IsDefault), codec: String(s.Codec || "").toLowerCase() })),
      sourceId: src.Id || id,
    };
  }

  /** One subtitle track as WebVTT; `start` seconds is where a made-as-it-goes MP4 begins, so the words line up. */
  async function subtitle(id, index, start, res) {
    const { sourceId } = await info(id);
    if (!/^\d{1,4}$/.test(String(index))) throw fail(400, "Which subtitles?");
    if (!/^[\w-]{1,64}$/.test(String(sourceId))) throw fail(502, "Jellyfin sent something unexpected.");
    const ticks = Math.max(0, Math.floor(Number(start)) || 0) * 10_000_000;
    const r = await open("GET", `/Videos/${id}/${sourceId}/Subtitles/${index}/${ticks}/Stream.vtt`);
    if (r.statusCode >= 400) {
      r.resume();
      throw fail(r.statusCode === 404 ? 404 : 502, "Jellyfin couldn't give those subtitles.");
    }
    res.writeHead(200, { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=3600" });
    r.pipe(res);
  }

  return { status, login, logout, views, browse, image, stream, info, subtitle };
}
