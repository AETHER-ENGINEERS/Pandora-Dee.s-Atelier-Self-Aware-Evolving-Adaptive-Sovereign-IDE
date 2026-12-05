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
  const of = it.Type === "Episode" && it.SeriesId ? { seriesId: it.SeriesId, series: String(it.SeriesName ?? ""), seasonId: it.SeasonId, seasonName: String(it.SeasonName ?? ""), seasonNo: it.ParentIndexNumber } : {};
  return { ...of, id: `jf:${it.Id}`, jf: it.Id, name, ext: String(it.Container ?? "mp4").split(",")[0], shelf: "Jellyfin", size: 0, mtime: 0, seconds, thumb: Boolean(it.ImageTags?.Primary) ? 1 : 0, fav: false, kind: it.Type, year: it.ProductionYear };
}

export function createJellyfin({ file, cacheDir }) {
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
        if (cacheDir) fs.rmSync(cacheDir(), { recursive: true, force: true });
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
  async function viewsRaw() {
    const j = me();
    const r = await json("GET", `/Users/${j.userId}/Views`);
    return { items: (r.Items ?? []).map(shapeItem).filter(Boolean) };
  }

  /** What's inside a library, show or season (folders and playable videos), or a search across everything. */
  async function browseRaw({ parent, search, start, limit } = {}) {
    const j = me();
    const q = new URLSearchParams({ Fields: "ProductionYear,Container", EnableImageTypes: "Primary", SortBy: "SortName", SortOrder: "Ascending", StartIndex: String(Math.max(0, Number(start) || 0)), Limit: String(Math.min(500, Math.max(1, Number(limit) || 200))) });
    let playlist = false;
    if (search) {
      q.set("SearchTerm", String(search).slice(0, 100));
      q.set("Recursive", "true");
      q.set("IncludeItemTypes", "Movie,Episode,Video,MusicVideo,Series");
    } else if (parent) {
      q.set("ParentId", String(parent));
      // a playlist keeps the order it was made in; a show's seasons and episodes go by their numbers; the rest by name
      const kind = /^[0-9a-f]{32}$/i.test(String(parent)) ? (await json("GET", `/Users/${j.userId}/Items/${parent}`).catch(() => ({}))).Type : "";
      if (kind === "Playlist") (playlist = true), q.delete("SortBy"), q.delete("SortOrder");
      else if (kind === "Series" || kind === "Season") q.set("SortBy", "ParentIndexNumber,IndexNumber,SortName");
    }
    if (playlist) {
      const { all, partial } = await readAll(q);
      const items = all.map(shapeItem).filter(Boolean);
      // movies of one collection (a film series) are marked as a series, so the page can group them
      if (items.some((i) => i.kind === "Movie")) {
        const of = await collectionsOf().catch(() => ({}));
        for (const i of items) if (i.kind === "Movie" && of[i.jf]) Object.assign(i, { seriesId: of[i.jf].id, series: of[i.jf].name });
      }
      return { items, total: items.length, playlist: true, ...(partial ? { partial: true } : {}) };
    }
    const r = await json("GET", `/Users/${j.userId}/Items?${q}`);
    return { items: (r.Items ?? []).map(shapeItem).filter(Boolean), total: r.TotalRecordCount ?? 0 };
  }

  /** Everything under a query, read gently: small pages one after another with a short rest between them, one more try
   *  when the server says it's busy, and what came before is kept (partial) if a later page fails. */
  async function readAll(q, max = 3000) {
    const j = me();
    const all = [];
    let partial = false;
    for (let at = 0; at < max; at += 100) {
      q.set("StartIndex", String(at));
      q.set("Limit", "100");
      let page = null;
      for (let attempt = 0; attempt < 2 && !page; attempt++) {
        page = await json("GET", `/Users/${j.userId}/Items?${q}`).catch((e) => {
          if (attempt === 0 && /^Jellyfin answered 50[234]/.test(e.message)) return null;
          if (!all.length) throw e;
          partial = true;
          return { Items: [], TotalRecordCount: 0, failed: true };
        });
        if (!page) await new Promise((ok) => setTimeout(ok, 1500));
      }
      if (!page) {
        if (!all.length) throw fail(502, "Jellyfin is busy (it answered 502 or 503). Try again in a moment.");
        partial = true;
        break;
      }
      all.push(...(page.Items ?? []));
      if (page.failed || !(page.Items ?? []).length || all.length >= (page.TotalRecordCount ?? 0)) break;
      await new Promise((ok) => setTimeout(ok, 120));
    }
    return { all, partial };
  }

  /** Which collection (boxed set) each movie is in: { movieId: { id, name } }. Read once (a collection at a time,
   *  gently) and kept in the index. */
  const collectionsOf = () =>
    cached("collections", false, async () => {
      const j = me();
      const boxes = await json("GET", `/Users/${j.userId}/Items?IncludeItemTypes=BoxSet&Recursive=true&Limit=80&Fields=`);
      const map = {};
      for (const b of boxes.Items ?? []) {
        await new Promise((ok) => setTimeout(ok, 150));
        const kids = await json("GET", `/Users/${j.userId}/Items?ParentId=${b.Id}&Limit=200&Fields=`).catch(() => ({ Items: [] }));
        for (const k of kids.Items ?? []) if (k.Type === "Movie") map[k.Id] = { id: b.Id, name: String(b.Name ?? "") };
      }
      return map;
    });

  /** Every video inside a show, season, collection, playlist or folder, in the order it plays (a playlist's own order,
   *  a show's by season and episode). For playing or queueing a whole tile. */
  function expand(id) {
    const j = me();
    if (!/^[0-9a-f]{32}$/i.test(String(id))) throw fail(400, "Which one?");
    return cached(`expand|${id}`, false, async () => {
      const kind = (await json("GET", `/Users/${j.userId}/Items/${id}`).catch(() => ({}))).Type;
      const q = new URLSearchParams({ ParentId: id, Recursive: "true", IncludeItemTypes: "Movie,Episode,Video,MusicVideo", Fields: "ProductionYear,Container", EnableImageTypes: "Primary" });
      if (kind === "Playlist") q.delete("Recursive");
      else q.set("SortBy", kind === "Series" || kind === "Season" ? "ParentIndexNumber,IndexNumber,SortName" : kind === "BoxSet" ? "PremiereDate,ProductionYear,SortName" : "SortName");
      const { all, partial } = await readAll(q);
      return { items: all.map(shapeItem).filter(Boolean), ...(partial ? { partial: true } : {}) };
    });
  }

  /** The user's playlists on the server (to add to). */
  async function playlists() {
    const j = me();
    const r = await json("GET", `/Users/${j.userId}/Items?IncludeItemTypes=Playlist&Recursive=true&SortBy=SortName&Fields=&Limit=500`);
    return { items: (r.Items ?? []).map((i) => ({ id: i.Id, name: String(i.Name ?? "") })) };
  }

  /** Put videos on a playlist on the server: a new one by `name`, or one that's there by `id`. A hundred at a time with a
   *  rest between. What's kept of the server's lists is dropped so the next look reads it as it is now. */
  async function addToPlaylist({ id, name, ids }) {
    const j = me();
    const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
    if (!list.length || list.length > 3000 || list.some((x) => !/^[0-9a-f]{32}$/i.test(x))) throw fail(400, "Which videos?");
    let target = id ? String(id) : "";
    if (target && !/^[0-9a-f]{32}$/i.test(target)) throw fail(400, "Which playlist?");
    let from = 0;
    if (!target) {
      const n = String(name ?? "").trim().slice(0, 100);
      if (!n) throw fail(400, "What should the playlist be called?");
      const made = await json("POST", "/Playlists", { body: { Name: n, Ids: list.slice(0, 100), UserId: j.userId, MediaType: "Video" } });
      if (!made.Id) throw fail(502, "Jellyfin didn't make the playlist.");
      target = made.Id;
      from = 100;
    }
    for (let at = from; at < list.length; at += 100) {
      await new Promise((ok) => setTimeout(ok, 150));
      await json("POST", `/Playlists/${target}/Items?Ids=${list.slice(at, at + 100).join(",")}&UserId=${j.userId}`);
    }
    if (cacheDir) fs.rmSync(path.join(cacheDir(), "lists"), { recursive: true, force: true });
    return { id: target, added: list.length };
  }

  /** The poster picture, passed through (the token stays here). */
  async function image(id, res) {
    const j = me();
    if (!/^[0-9a-f]{32}$/i.test(String(id))) throw fail(400, "Which picture?");
    // pictures already seen are kept in the data folder (per server and user) and never asked for again
    const dir = cacheDir ? path.join(cacheDir(), "pictures", crypto.createHash("sha1").update(`${j.url}|${j.userId}`).digest("hex").slice(0, 12)) : "";
    const types = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
    if (dir) {
      for (const [type, ext] of Object.entries(types)) {
        const f = path.join(dir, `${id}.${ext}`);
        if (fs.existsSync(f)) {
          const body = fs.readFileSync(f);
          res.writeHead(200, { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "private, max-age=604800" });
          return void res.end(body);
        }
      }
    }
    const r = await open("GET", `/Items/${id}/Images/Primary?maxWidth=360&quality=80`);
    const type = String(r.headers["content-type"] || "image/jpeg").split(";")[0];
    if (!dir || r.statusCode !== 200 || !types[type]) {
      res.writeHead(r.statusCode, { "Content-Type": r.headers["content-type"] || "image/jpeg", "Cache-Control": "private, max-age=86400" });
      return void r.pipe(res);
    }
    const chunks = [];
    for await (const c of r) {
      chunks.push(c);
      if (chunks.reduce((n, x) => n + x.length, 0) > 4_000_000) break;
    }
    const body = Buffer.concat(chunks);
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${id}.${types[type]}`), body);
      if (Math.random() < 0.02) prune(path.dirname(dir));
    } catch {
      /* the picture still goes to the page */
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "private, max-age=604800" });
    res.end(body);
  }

  /** Keep the saved pictures under ~1 GB: the least recently written go first (only when it grows that large). */
  function prune(root) {
    try {
      const files = [];
      const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const f = path.join(d, e.name);
          if (e.isDirectory()) walk(f);
          else files.push({ f, size: fs.statSync(f).size, t: fs.statSync(f).mtimeMs });
        }
      };
      walk(root);
      let total = files.reduce((n, x) => n + x.size, 0);
      for (const x of files.sort((a, b) => a.t - b.t)) {
        if (total <= 800_000_000) break;
        fs.rmSync(x.f, { force: true });
        total -= x.size;
      }
    } catch {
      /* best effort */
    }
  }

  // An index of what the server has (libraries, shows, playlists) is kept in the data folder, so opening one again
  // doesn't ask the server again. It's read again after a day, or whenever Refresh is pressed. Only whole answers are
  // kept: never searches, never a half-loaded playlist.
  const LIST_TTL = 24 * 3_600_000;
  const listFile = (key) => {
    const j = me();
    return path.join(cacheDir(), "lists", `${crypto.createHash("sha1").update(`${j.url}|${j.userId}|${key}`).digest("hex")}.json`);
  };
  async function cached(key, fresh, make) {
    if (!cacheDir || !key) return make();
    const f = listFile(key);
    if (!fresh) {
      try {
        const saved = JSON.parse(fs.readFileSync(f, "utf8"));
        if (Date.now() - saved.at < LIST_TTL) return { ...saved.data, savedAt: saved.at };
      } catch {
        /* nothing saved yet */
      }
    }
    const data = await make();
    if (!data.partial) {
      try {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, JSON.stringify({ at: Date.now(), data }));
      } catch {
        /* still answered */
      }
    }
    return data;
  }
  const views = ({ fresh } = {}) => cached("views", fresh, () => viewsRaw());
  const browse = (o = {}) => cached(o.search ? "" : `browse|${o.parent ?? ""}|${o.start ?? 0}|${o.limit ?? ""}`, o.fresh, () => browseRaw(o));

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

  return { status, login, logout, views, browse, expand, playlists, addToPlaylist, image, stream, info, subtitle };
}
