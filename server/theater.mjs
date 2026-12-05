// Media Theatre: a home for videos on the desktop, so phones can let go of them and still watch them anywhere.
// Videos live in the vault's "Videos" folder (each folder inside it is a shelf), plus any video that came in through
// the phone's share menu (Vault › From devices). Uploads arrive in checked pieces and can pick up where they stopped,
// so a big video survives a dropped Wi-Fi connection. Thumbnails and favourites are kept in the vault's .pandora
// folder, keyed by size and date so they follow a video when it's renamed or moved.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { typedName } from "./names.mjs";
import { parseYouTube, watchUrl, youTubeInfo, youTubeThumb } from "./youtube.mjs";

export const VIDEO_EXT = new Set(["mp4", "m4v", "mov", "webm", "mkv", "3gp", "avi", "ogv"]);
/** The most one upload piece may be; the desktop's page sends 8 MB. */
export const PIECE_MAX = 16 * 1024 * 1024;

export function createTheater({ vaultDir }) {
  const root = () => path.join(vaultDir(), "Videos");
  const fromDevices = () => path.join(vaultDir(), "From devices");
  const meta = () => path.join(vaultDir(), ".pandora", "theater");
  const metaFile = () => path.join(meta(), "theater.json");
  const thumbs = () => path.join(meta(), "thumbs");
  const parts = () => path.join(meta(), "parts");

  const fail = (status, message) => Object.assign(new Error(message), { status });
  // shelf and folder names read the way they were typed (names.mjs)
  const safe = typedName;
  /** A file sent from a device: its own name, and only that (a path that came with it counts for nothing). */
  const fileName = (n) => safe(path.basename(String(n || "").replace(/\\/g, "/")), "video.mp4");
  /** A video's id: its size and modified time, which stay the same through a rename or a move. */
  const idOf = (st) => `${st.size.toString(36)}-${Math.round(st.mtimeMs / 1000).toString(36)}`;

  function readMeta() {
    try {
      const j = JSON.parse(fs.readFileSync(metaFile(), "utf8"));
      return { favs: j.favs ?? {}, seconds: j.seconds ?? {}, playlists: Array.isArray(j.playlists) ? j.playlists : [], folders: Array.isArray(j.folders) ? j.folders.filter((f) => f && typeof f.path === "string") : [], collections: Array.isArray(j.collections) ? j.collections : [], from: j.from && typeof j.from === "object" ? j.from : {}, links: Array.isArray(j.links) ? j.links.filter((l) => l && typeof l.yt === "string") : [], kidShelves: Array.isArray(j.kidShelves) ? j.kidShelves.map(String) : [] };
    } catch {
      return { favs: {}, seconds: {}, playlists: [], folders: [], collections: [], from: {}, links: [], kidShelves: [] };
    }
  }

  // Folders watched where they are (a network share like \\MEDIA-PC\movies, or a folder on this computer): each is
  // a shelf of its own, played from there; nothing is copied into the vault, and nothing in them is moved or changed.
  const folders = () => readMeta().folders;
  function addFolder(p, name) {
    const full = path.resolve(String(p || ""));
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) throw fail(400, "Only a folder can be added.");
    const m = readMeta();
    const others = m.folders.filter((f) => path.resolve(f.path).toLowerCase() !== full.toLowerCase());
    const base = safe(name || path.basename(full) || full.replace(/^\\\\/, ""), "Videos");
    const taken = new Set([...others.map((f) => f.name.toLowerCase()), "from devices"]);
    let n = base;
    for (let i = 2; taken.has(n.toLowerCase()); i++) n = `${base} ${i}`;
    writeMeta({ ...m, folders: [...others, { path: full, name: n }] });
    void scanWatched(full);
    return { path: full, name: n };
  }
  function dropFolder(p) {
    const m = readMeta();
    const full = path.resolve(String(p || "")).toLowerCase();
    writeMeta({ ...m, folders: m.folders.filter((f) => path.resolve(f.path).toLowerCase() !== full) });
    return { ok: true };
  }
  function writeMeta(m) {
    fs.mkdirSync(meta(), { recursive: true });
    const tmp = `${metaFile()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(m));
    fs.renameSync(tmp, metaFile());
  }

  const shelfDir = (shelf) => {
    const s = String(shelf || "").trim();
    return s ? path.join(root(), safe(s, "Videos")) : root();
  };

  /** Every video, newest first, with its shelf (the folder under Videos, or "From devices"). */
  function list(fresh = false) {
    fs.mkdirSync(root(), { recursive: true });
    const m = readMeta();
    // which thumbnails there are, read once (not two looks per video: thousands on a big library)
    let have = new Set();
    try {
      have = new Set(fs.readdirSync(thumbs()));
    } catch {
      /* none made yet */
    }
    const thumbOf = (id) => (have.has(`${id}.jpg`) ? 1 : have.has(`${id}.none`) ? -1 : 0);
    const out = [];
    const shelves = [];
    // (rel: the folder inside the shelf a video is in, "Show/Season 1", so shelves can be browsed show by show)
    const walk = (dir, shelf, depth, rel = "") => {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.name.startsWith(".")) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (depth === 0) shelves.push(e.name);
          if (depth < 5) walk(full, shelf ?? e.name, depth + 1, depth === 0 ? "" : rel ? `${rel}/${e.name}` : e.name);
          continue;
        }
        const ext = path.extname(e.name).slice(1).toLowerCase();
        if (!VIDEO_EXT.has(ext)) continue;
        let st;
        try {
          st = fs.statSync(full);
        } catch {
          continue;
        }
        const id = idOf(st);
        out.push({
          id,
          path: full,
          name: e.name.slice(0, e.name.length - ext.length - 1),
          ext,
          shelf: shelf ?? "",
          folder: rel,
          size: st.size,
          mtime: st.mtimeMs,
          seconds: m.seconds[id] ?? 0,
          thumb: thumbOf(id),
          fav: Boolean(m.favs[id]),
        });
      }
    };
    walk(root(), null, 0);
    // watched folders: a shelf each, after the vault's own, from what was last read there (read again in the
    // background when it's ten minutes old, or when asked to look again)
    const watchedShelves = [];
    const scanning = [];
    for (const f of m.folders) {
      watchedShelves.push(f.name);
      const c = watchedCache.get(f.path);
      if (!c || fresh || Date.now() - c.at > STALE) void scanWatched(f.path);
      if (!c?.at) scanning.push(f.name);
      for (const v of c?.items ?? [])
        out.push({
          ...v,
          shelf: f.name,
          seconds: m.seconds[v.id] ?? 0,
          thumb: thumbOf(v.id),
          fav: Boolean(m.favs[v.id]),
          watched: true,
        });
    }
    if (fs.existsSync(fromDevices())) {
      const before = out.length;
      walk(fromDevices(), "From devices", 1);
      if (out.length > before) shelves.push("From devices");
    }
    // YouTube links, each on its shelf (youtube.mjs): played from YouTube, with the title and thumbnail kept here
    for (const l of m.links) {
      out.push({ id: l.id, path: watchUrl(l.yt), name: l.title || "A YouTube video", ext: "youtube", shelf: l.shelf ?? "", folder: "", size: 0, mtime: l.added ?? 0, seconds: m.seconds[l.id] ?? 0, thumb: thumbOf(l.id), fav: Boolean(m.favs[l.id]), link: "youtube", yt: l.yt, start: l.start || 0, author: l.author || "" });
      if (l.shelf && !shelves.includes(l.shelf)) shelves.push(l.shelf);
    }
    out.sort((a, b) => b.mtime - a.mtime);
    shelves.sort((a, b) => (a === "From devices") - (b === "From devices") || a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    return { root: root(), shelves: [...shelves, ...watchedShelves.filter((s) => !shelves.includes(s))], videos: out, playlists: m.playlists, folders: m.folders, collections: m.collections, from: m.from, kidShelves: m.kidShelves, scanning };
  }

  // What's in each watched folder, read without holding the server up (a network share can take seconds).
  const STALE = 10 * 60_000;
  const watchedCache = new Map(); // folder path → { at, items }
  const scans = new Map(); // folder path → the read in progress
  function scanWatched(dir) {
    if (scans.has(dir)) return scans.get(dir);
    const items = [];
    let budget = 20_000; // entries looked at (a very big share is read a part at a time)
    const walk = async (d, depth, rel = "") => {
      let entries;
      try {
        entries = await fs.promises.readdir(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.name.startsWith(".") || e.name === "$RECYCLE.BIN" || e.name === "System Volume Information") continue;
        if (--budget <= 0) return;
        const full = path.join(d, e.name);
        if (e.isDirectory()) {
          if (depth < 6) await walk(full, depth + 1, rel ? `${rel}/${e.name}` : e.name);
          continue;
        }
        const ext = path.extname(e.name).slice(1).toLowerCase();
        if (!VIDEO_EXT.has(ext)) continue;
        try {
          const st = await fs.promises.stat(full);
          items.push({ id: idOf(st), path: full, name: e.name.slice(0, e.name.length - ext.length - 1), ext, folder: rel, size: st.size, mtime: st.mtimeMs });
        } catch {
          /* gone, or not ours to read */
        }
      }
    };
    const run = walk(dir, 1)
      .then(() => watchedCache.set(dir, { at: Date.now(), items }))
      .finally(() => scans.delete(dir));
    scans.set(dir, run);
    return run;
  }

  /** Which of these (name and size, from a phone) are already kept here, anywhere in the Theatre. */
  function have(items) {
    const all = list().videos;
    const key = (name, size) => `${String(name).toLowerCase()}\u0000${size}`;
    const known = new Map(all.map((v) => [key(`${v.name}.${v.ext}`, v.size), v.path]));
    const bySize = new Map(all.map((v) => [v.size, v.path]));
    return (Array.isArray(items) ? items : []).map((it) => {
      const size = Number(it?.size) || 0;
      // a renamed copy still counts when the size matches to the byte and it's big enough to be unmistakable
      return known.get(key(it?.name ?? "", size)) ?? (size > 5_000_000 ? bySize.get(size) : undefined) ?? null;
    });
  }

  /** Which things were made in toddler mode (for server/kidGuard.mjs). */
  function kidOwn() {
    const m = readMeta();
    const shelf = (name) => m.kidShelves.includes(String(name ?? ""));
    const inside = (p) => {
      const rel = path.relative(root(), path.resolve(String(p || "")));
      return Boolean(p) && !rel.startsWith("..") && !path.isAbsolute(rel) && shelf(rel.split(path.sep)[0]);
    };
    return { shelf, path: inside, playlist: (id) => m.playlists.some((x) => x.id === id && x.kids), link: (id) => m.links.some((x) => x.id === id && shelf(x.shelf)) };
  }

  /** A shelf; `kids` marks it as made in toddler mode (🧸), so what a child makes stays apart from the grown-ups' shelves. */
  function mkShelf(name, device, kids) {
    // from toddler mode, a shelf that's already a grown-up's is never taken over by naming it
    if (kids === true && fs.existsSync(path.join(root(), safe(name, "New shelf"))) && !readMeta().kidShelves.includes(safe(name, "New shelf")))
      throw fail(409, "There's a shelf with that name already; choose another.");
    const dir = path.join(root(), safe(name, "New shelf"));
    fs.mkdirSync(dir, { recursive: true });
    noteFrom(path.basename(dir), device);
    if (kids === true) {
      const m = readMeta();
      if (!m.kidShelves.includes(path.basename(dir))) {
        m.kidShelves.push(path.basename(dir));
        writeMeta(m);
      }
    }
    return path.basename(dir);
  }

  /** Which device a shelf came from (the one that made it, or first backed videos up to it), for grouping shelves
   *  by device. Only the first is kept. */
  function noteFrom(shelf, device) {
    const d = String(device ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!shelf || !d) return;
    const m = readMeta();
    if (m.from[shelf]) return;
    m.from[shelf] = d;
    writeMeta(m);
  }

  /** Where a vault shelf (or the phone's share-menu "From devices") is, and a folder inside it; never a watched
   *  folder, which stays as it is where it is. */
  function placeOf(shelf, rel = "") {
    const s = String(shelf ?? "");
    if (readMeta().folders.some((f) => f.name === s)) throw fail(400, "A watched folder stays as it is where it is; add its shows to a collection instead.");
    const base = s === "From devices" ? fromDevices() : shelfDir(s);
    const segs = String(rel || "").split(/[\\/]+/).filter(Boolean);
    if (segs.some((x) => x === ".." || x === ".")) throw fail(400, "Which folder?");
    return path.join(base, ...segs);
  }

  /** Keys in collections ("<shelf>/<folder>") under one place, moved to another. */
  function rekey(m, from, to) {
    for (const c of m.collections) c.items = [...new Set(c.items.map((k) => (k === from ? to : k.startsWith(`${from}/`) ? to + k.slice(from.length) : k)))];
  }

  /** A shelf, or a show folder inside one, added to another shelf (moved there, as a folder of its own: Kids/Elsa).
   *  To "" it becomes a shelf of its own. Ids stay (size and date), so favourites and playlists follow. */
  function addToShelf(shelf, rel, to) {
    const from = placeOf(shelf, rel);
    if (!rel && (shelf === "" || shelf === "From devices") && !to) throw fail(400, "That's already where it is.");
    if (!fs.existsSync(from) || !fs.statSync(from).isDirectory()) throw fail(404, "That folder isn't there any more.");
    const into = to ? placeOf(to) : root();
    const fromKey = rel ? `${shelf}/${rel}` : shelf;
    if (path.resolve(into).toLowerCase() === path.resolve(path.dirname(from)).toLowerCase()) throw fail(400, `It's already on ${to || "its own shelf"}.`);
    if ((path.resolve(into) + path.sep).toLowerCase().startsWith((path.resolve(from) + path.sep).toLowerCase())) throw fail(400, "A shelf can't go inside itself.");
    fs.mkdirSync(into, { recursive: true });
    const name = path.basename(from);
    let k = 1, target = path.join(into, name);
    while (fs.existsSync(target)) target = path.join(into, `${name} ${++k}`);
    fs.renameSync(from, target);
    const m = readMeta();
    const toKey = to ? `${to}/${path.basename(target)}` : path.basename(target);
    rekey(m, fromKey, toKey);
    // where it came from follows it (Kids/Elsa stuff is still from her phone)
    for (const k of Object.keys(m.from))
      if (k === fromKey || k.startsWith(`${fromKey}/`)) {
        m.from[toKey + k.slice(fromKey.length)] = m.from[k];
        delete m.from[k];
      }
    writeMeta(m);
    return { shelf: to || path.basename(target), folder: to ? path.basename(target) : "" };
  }

  /** Rename a folder. Windows won't while something has a file in it open (a video playing, a thumbnail being made), so
   *  it's tried again for a moment, and when it still can't, the reason is said plainly. */
  function renameDir(from, target) {
    for (let i = 0; ; i++) {
      try {
        fs.renameSync(from, target);
        return;
      } catch (e) {
        if (!["EPERM", "EBUSY", "EACCES"].includes(e?.code)) throw e;
        if (i >= 6) throw fail(409, "Something is using that folder right now (a video playing from it, or a picture being made). Stop it, or wait a moment, and try again.");
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
      }
    }
  }

  /** A show or season folder on a vault shelf, renamed where it is (collections and where it came from follow). */
  function renameFolder(shelf, rel, name) {
    if (!rel) return renameShelf(shelf, name);
    const from = placeOf(shelf, rel);
    if (!fs.existsSync(from) || !fs.statSync(from).isDirectory()) throw fail(404, "That folder isn't there any more.");
    const n = safe(name, "");
    if (!n) throw fail(400, "What should it be called?");
    const target = path.join(path.dirname(from), n);
    if (target === from) return { folder: rel };
    if (fs.existsSync(target) && target.toLowerCase() !== from.toLowerCase()) throw fail(409, `There's a folder called ${n} there already.`);
    renameDir(from, target);
    const parent = rel.split("/").slice(0, -1).join("/");
    const nrel = parent ? `${parent}/${n}` : n;
    const m = readMeta();
    rekey(m, `${shelf}/${rel}`, `${shelf}/${nrel}`);
    for (const k of Object.keys(m.from))
      if (k === `${shelf}/${rel}` || k.startsWith(`${shelf}/${rel}/`)) {
        m.from[`${shelf}/${nrel}` + k.slice(`${shelf}/${rel}`.length)] = m.from[k];
        delete m.from[k];
      }
    writeMeta(m);
    return { folder: nrel };
  }

  /** A vault shelf under a new name (its folder renamed; collections and where it came from follow). */
  function renameShelf(shelf, name) {
    const from = placeOf(shelf);
    if (!shelf || shelf === "From devices" || !fs.existsSync(from)) throw fail(400, "Which shelf?");
    const n = safe(name, "");
    if (!n) throw fail(400, "What should it be called?");
    const target = path.join(root(), n);
    if (target === from) return { shelf: n };
    if (fs.existsSync(target) && target.toLowerCase() !== from.toLowerCase()) throw fail(409, `There's a shelf called ${n} already; add this one to it instead.`);
    renameDir(from, target);
    const m = readMeta();
    rekey(m, shelf, n);
    for (const l of m.links) if (l.shelf === shelf) l.shelf = n;
    m.kidShelves = m.kidShelves.map((k) => (k === shelf ? n : k));
    for (const k of Object.keys(m.from))
      if (k === shelf || k.startsWith(`${shelf}/`)) {
        m.from[n + k.slice(shelf.length)] = m.from[k];
        delete m.from[k];
      }
    writeMeta(m);
    return { shelf: n };
  }

  // ---- uploads, in pieces ----

  const partFile = (shelf, name, size) => path.join(parts(), `${crypto.createHash("sha1").update(`${shelfDir(shelf)}\u0000${name}\u0000${size}`).digest("hex")}.part`);

  /** How much of this upload is here already (to carry on after a dropped connection). */
  function uploadState({ shelf, name, size }) {
    const n = fileName(name);
    const p = partFile(shelf, n, Number(size));
    return { have: fs.existsSync(p) ? fs.statSync(p).size : 0 };
  }

  /** One piece of an upload, checked against the SHA-256 the phone sent with it. The last piece files the video. */
  function uploadPiece({ shelf, name, size, offset, sha256, modified, device }, bytes) {
    const total = Number(size), at = Number(offset);
    if (!Number.isFinite(total) || total <= 0) throw fail(400, "How big is it?");
    if (!Number.isFinite(at) || at < 0) throw fail(400, "Where does this piece go?");
    if (bytes.length > PIECE_MAX) throw fail(413, "That piece is too big.");
    const n = fileName(name);
    if (!VIDEO_EXT.has(path.extname(n).slice(1).toLowerCase())) throw fail(400, `${n} isn't a video the Theatre keeps (mp4, mov, webm, mkv…).`);
    if (sha256 && crypto.createHash("sha256").update(bytes).digest("hex") !== String(sha256).toLowerCase()) throw fail(422, "That piece arrived damaged; sending it again.");
    fs.mkdirSync(parts(), { recursive: true });
    const p = partFile(shelf, n, total);
    const have = fs.existsSync(p) ? fs.statSync(p).size : 0;
    if (at !== have) return { have, done: false, path: null };
    if (at + bytes.length > total) throw fail(400, "That's more than the whole video.");
    fs.appendFileSync(p, bytes);
    const now = have + bytes.length;
    if (now < total) return { have: now, done: false, path: null };
    return fileUpload(p, { shelf, n, total, modified, device });
  }

  /** The whole video in one go, streamed to disk: for a phone that won't let the page read a chosen file in pieces
   *  (the way the Explorer uploads, which such phones still allow). It starts over rather than carrying on. */
  async function uploadWhole({ shelf, name, size, modified, device }, stream) {
    const total = Number(size);
    if (!Number.isFinite(total) || total <= 0) throw fail(400, "How big is it?");
    const n = fileName(name);
    if (!VIDEO_EXT.has(path.extname(n).slice(1).toLowerCase())) throw fail(400, `${n} isn't a video the Theatre keeps (mp4, mov, webm, mkv…).`);
    fs.mkdirSync(parts(), { recursive: true });
    const p = partFile(shelf, n, total);
    let got = 0;
    const count = new Transform({
      transform(chunk, _e, done) {
        got += chunk.length;
        done(got > total ? fail(400, "That's more than the whole video.") : null, chunk);
      },
    });
    await pipeline(stream, count, fs.createWriteStream(p));
    if (got !== total) return { have: got, done: false, path: null };
    return fileUpload(p, { shelf, n, total, modified, device });
  }

  function fileUpload(p, { shelf, n, total, modified, device }) {
    // all here: into its shelf, under a free name, with the phone's own date so it sorts where it belongs
    const dir = shelfDir(shelf);
    fs.mkdirSync(dir, { recursive: true });
    const ext = path.extname(n), stem = n.slice(0, n.length - ext.length);
    let k = 1, target = path.join(dir, n);
    while (fs.existsSync(target)) target = path.join(dir, `${stem} (${++k})${ext}`);
    fs.renameSync(p, target);
    if (shelf) noteFrom(path.basename(dir), device);
    const when = Number(modified);
    if (when > 0) fs.utimesSync(target, new Date(), new Date(when));
    if (fs.statSync(target).size !== total) throw fail(500, "The finished video isn't the right size.");
    return { have: total, done: true, path: target };
  }

  /** Throw away an unfinished upload. */
  function dropUpload({ shelf, name, size }) {
    fs.rmSync(partFile(shelf, fileName(name), Number(size)), { force: true });
  }

  /** Unfinished uploads nobody came back to for a week. */
  function sweep() {
    try {
      for (const f of fs.readdirSync(parts())) {
        const p = path.join(parts(), f);
        if (Date.now() - fs.statSync(p).mtimeMs > 7 * 86400_000) fs.rmSync(p, { force: true });
      }
    } catch {
      /* nothing there yet */
    }
  }

  // ---- thumbnails and favourites ----

  const checkId = (id) => {
    if (!/^[a-z0-9]{1,14}-[a-z0-9]{1,10}$/.test(String(id))) throw fail(400, "Which video?");
    return String(id);
  };
  const thumbFile = (id) => path.join(thumbs(), `${checkId(id)}.jpg`);

  /** A picture from the video (made by whichever page could play it); an empty one means "couldn't make one". */
  function setThumb(id, bytes, seconds) {
    fs.mkdirSync(thumbs(), { recursive: true });
    if (!bytes.length) fs.writeFileSync(path.join(thumbs(), `${checkId(id)}.none`), "");
    else {
      if (bytes.length > 2_000_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw fail(400, "Send the thumbnail as a JPEG.");
      fs.writeFileSync(thumbFile(id), bytes);
    }
    const s = Number(seconds);
    if (s > 0) {
      const m = readMeta();
      m.seconds[id] = Math.round(s * 10) / 10;
      writeMeta(m);
    }
  }

  /** Playlists: a name and videos in order (by id, which stays the same through a rename or a move). Kept with the
   *  favourites, so every device has the same ones. A video that's gone simply isn't shown. */
  function savePlaylist({ id, name, items, kids }) {
    const m = readMeta();
    const clean = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const list = (Array.isArray(items) ? items : []).map(String).filter((x) => /^[a-z0-9]{1,14}-[a-z0-9]{1,10}$/.test(x)).slice(0, 2000);
    const at = m.playlists.findIndex((p) => p.id === id);
    if (at < 0) {
      if (!clean) throw fail(400, "A playlist needs a name.");
      const p = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: clean, items: [...new Set(list)], made: Date.now(), ...(kids === true ? { kids: true } : {}) };
      m.playlists.push(p);
      writeMeta(m);
      return p;
    }
    const p = m.playlists[at];
    if (clean) p.name = clean;
    if (Array.isArray(items)) p.items = [...new Set(list)];
    writeMeta(m);
    return p;
  }
  // Collections: shows (folders, from any shelf) gathered under a name, "Kids", in an order of one's own. An item is
  // "<shelf>/<folder inside it>"; collections themselves are kept in order too.
  function saveCollection({ id, name, items, at, kids }) {
    const m = readMeta();
    const clean = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    const list = (Array.isArray(items) ? items : []).map((x) => String(x).slice(0, 600)).filter(Boolean).slice(0, 2000);
    let i = m.collections.findIndex((c) => c.id === id);
    if (i < 0) {
      if (!clean) throw fail(400, "A collection needs a name.");
      m.collections.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: clean, items: [...new Set(list)] });
      i = m.collections.length - 1;
    } else {
      if (clean) m.collections[i].name = clean;
      if (Array.isArray(items)) m.collections[i].items = [...new Set(list)];
    }
    const c = m.collections[i];
    // what toddler mode shows in the Theatre (only collections marked for it)
    if (typeof kids === "boolean") c.kids = kids;
    // moved among the collections
    if (Number.isInteger(at)) {
      m.collections.splice(i, 1);
      m.collections.splice(Math.max(0, Math.min(m.collections.length, at)), 0, c);
    }
    writeMeta(m);
    return c;
  }
  function dropCollection(id) {
    const m = readMeta();
    m.collections = m.collections.filter((c) => c.id !== id);
    writeMeta(m);
    return { ok: true };
  }

  function dropPlaylist(id) {
    const m = readMeta();
    m.playlists = m.playlists.filter((p) => p.id !== id);
    writeMeta(m);
    return { ok: true };
  }

  function setFav(id, on) {
    const m = readMeta();
    if (on) m.favs[checkId(id)] = Date.now();
    else delete m.favs[checkId(id)];
    writeMeta(m);
    return { fav: Boolean(on) };
  }

  /** May this request touch this file? Only videos inside the Theatre's own folders. */
  // ---- YouTube links ----
  const linkId = (yt) => `yt-${crypto.createHash("sha1").update(yt).digest("hex").slice(0, 10)}`;
  /** A YouTube link added to a shelf ("YouTube" unless another is chosen). Its title and thumbnail are fetched once
   *  and kept; the same video added again just moves to that shelf. */
  async function addLink(text, shelf, fetchFn = fetch) {
    const p = parseYouTube(text);
    if (!p) throw fail(400, "That isn't a YouTube video link.");
    const to = safe(shelf, "YouTube");
    const id = linkId(p.yt);
    const m0 = readMeta();
    const had = m0.links.find((l) => l.yt === p.yt);
    const [info, thumb] = had ? [{}, null] : await Promise.all([youTubeInfo(p.yt, fetchFn), youTubeThumb(p.yt, fetchFn)]);
    if (thumb) setThumb(id, thumb);
    mkShelf(to);
    const m = readMeta();
    const l = m.links.find((x) => x.yt === p.yt);
    if (l) l.shelf = to;
    else m.links.push({ id, yt: p.yt, start: p.start, title: info.title || "", author: info.author || "", shelf: to, added: Date.now() });
    writeMeta(m);
    return { id, shelf: to, title: l?.title || info.title || "", again: Boolean(l) };
  }
  /** A link taken out of the Theatre (its kept thumbnail, place and favourite go with it). */
  function dropLink(id) {
    const m = readMeta();
    const l = m.links.find((x) => x.id === checkId(id));
    if (!l) throw fail(404, "That link isn't in the Theatre any more.");
    m.links = m.links.filter((x) => x !== l);
    delete m.favs[l.id];
    delete m.seconds[l.id];
    for (const pl of m.playlists) if (Array.isArray(pl.items)) pl.items = pl.items.filter((x) => x !== l.id);
    writeMeta(m);
    fs.rmSync(thumbFile(l.id), { force: true });
    return { ok: true };
  }

  function owns(p) {
    const full = path.resolve(String(p || ""));
    const inside = (r) => full.toLowerCase().startsWith(path.resolve(r).toLowerCase() + path.sep);
    return (inside(root()) || inside(fromDevices())) && VIDEO_EXT.has(path.extname(full).slice(1).toLowerCase()) ? full : null;
  }

  /** Onto another shelf ("" = straight in Videos). */
  function moveTo(p, shelf) {
    const link = parseYouTube(p);
    if (link && /^https:\/\//.test(String(p))) {
      const m = readMeta();
      const l = m.links.find((x) => x.yt === link.yt);
      if (!l) throw fail(404, "That link isn't in the Theatre any more.");
      l.shelf = String(shelf ?? "") ? safe(shelf, "") : "";
      if (l.shelf) mkShelf(l.shelf);
      writeMeta(m);
      return watchUrl(l.yt);
    }
    const from = owns(p);
    if (!from || !fs.existsSync(from)) throw fail(404, "That video isn't there any more.");
    const dir = shelfDir(shelf);
    fs.mkdirSync(dir, { recursive: true });
    const name = path.basename(from), ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
    let k = 1, target = path.join(dir, name);
    if (path.resolve(target).toLowerCase() === from.toLowerCase()) return from;
    while (fs.existsSync(target)) target = path.join(dir, `${stem} (${++k})${ext}`);
    fs.renameSync(from, target);
    return target;
  }

  /** Where a shelf (or a show folder on it) is on disk. */
  const where = (shelf, rel = "") => placeOf(String(shelf || ""), rel);
  return { where, root, list, folders, addFolder, addLink, dropLink, dropFolder, addToShelf, renameShelf, renameFolder, saveCollection, dropCollection, have, kidOwn, mkShelf, uploadState, uploadPiece, uploadWhole, dropUpload, sweep, thumbFile, setThumb, setFav, owns, moveTo, savePlaylist, dropPlaylist };
}
