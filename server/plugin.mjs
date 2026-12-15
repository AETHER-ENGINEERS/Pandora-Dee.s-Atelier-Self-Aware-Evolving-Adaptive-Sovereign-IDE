// The desktop's local server, mounted into Vite (dev and preview).
//   http://localhost:PORT      the desktop, plus /api for the library and shared game state
//   http://127.0.0.1:PORT      apps and games, on their own origin so they can't read the desktop's keys

import fs from "node:fs";
import path from "node:path";
import * as WG from "./webgame.mjs";
import * as AN from "./appNet.mjs";
import * as OV from "./omargVoices.mjs";
import { zipSync } from "fflate";
import { createLibrary } from "./xdc.mjs";
import { classicRelayScript, helperScript, webxdcScript } from "./inject.mjs";
import { sshOp } from "./ssh.mjs";
import { inbound } from "./inbound.mjs";
import { relay } from "./relay.mjs";
import { createMusic, knownPlace, listFolders } from "./music.mjs";
import { createLibrary as createLinked } from "./library.mjs";
import { createAvatars } from "./avatars.mjs";
import { createCreative } from "./creative.mjs";
import { createBrowser } from "./browse.mjs";
import { createVector } from "./vector.mjs";
import { createVectorHost } from "./vectorHost.mjs";
import { createFiles } from "./files.mjs";
import { createDevShare, isDevicePath } from "./devshare.mjs";
import { createTravel } from "./travel.mjs";
import { createEngine } from "./engine.mjs";
import { createUngoogled, DOWNLOADS } from "./ungoogled.mjs";
import { createVecMem } from "./vecmem.mjs";
import { createMcpStdio } from "./mcpstdio.mjs";
import { createNgit } from "./ngit.mjs";
import { createResidentKeys } from "./residentKeys.mjs";
import { createHeart } from "./heart.mjs";
import { createDeskState } from "./deskState.mjs";
import { createLan } from "./lan.mjs";
import { createBodies } from "./bodies.mjs";
import { createModules } from "./modules.mjs";
import { parseDtModels } from "./dtModels.mjs";
import { createStudioVideo } from "./studioVideo.mjs";
import { KID_HEADER, kidClosed, kidFiles, kidTheater } from "./kidGuard.mjs";
import { createTheater, PIECE_MAX, VIDEO_EXT } from "./theater.mjs";
import { createJellyfin } from "./jellyfin.mjs";
import { createPairs, pairedCors } from "./pairs.mjs";
import { acceptSocket } from "./wsframes.mjs";
import { createPads } from "./pads.mjs";
import { createMemory } from "./memory.mjs";
import { createLuanti } from "./luanti.mjs";
import { createLuantiWeb } from "./luantiWeb.mjs";
import { createLuantiRelay } from "./luantiRelay.mjs";
import { openDuplex } from "./wsduplex.mjs";
import { createTerminals } from "./terminal.mjs";
import { ensureKey, sshShell } from "./terminalSsh.mjs";
import { createPadsWire } from "./padsWire.mjs";
import { createRequire } from "node:module";
import { createPeers } from "./peers.mjs";
import { createGameLinks } from "./gameLinks.mjs";
import { createPadsLink } from "./padsLink.mjs";
import { createSongFetch } from "./songFetch.mjs";
import { createEngineStream } from "./engineStream.mjs";
import os from "node:os";
import dns from "node:dns";
import { createHash } from "node:crypto";
import { checkUpdates, download } from "./upstreams.mjs";
import * as aicordAuth from "./oauth.mjs";
import { findCurl, findPython, forgetPrograms } from "./programs.mjs";
import { createHomeLink } from "./homeLink.mjs";

const MIME = {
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

// webxdc apps must not reach the network; this keeps them on their own files.
const XDC_CSP = [
  "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "connect-src 'self' data: blob:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob: data:",
].join("; ");

export function deskServer() {
  let root = process.cwd();
  let dataDir = "";
  let voices = null; // SEASIDE's own voices (omargVoices.mjs), made when first asked for
  let publicDir = "";
  let lib;
  let mus;
  const music = () => (mus ??= createMusic(dataDir));
  let sf;
  // songs fetched by this server straight from a song engine into the library (songFetch.mjs)
  const songFetch = () => (sf ??= createSongFetch({ dir: () => music().ownDir() }));
  // songs played straight from a song engine, not copied (engineStream.mjs)
  const engineStream = createEngineStream();
  let crt;
  const creative = () => (crt ??= createCreative(() => dataDir));
  const browser = createBrowser();
  let vec;
  const vector = () => (vec ??= createVector(() => dataDir));
  let vh;
  const vectorHost = () => (vh ??= createVectorHost(() => dataDir));
  // PDD_CONFIG: another settings file (a test copy keeps its own, so it never changes the real desktop's)
  const configFile = () => process.env.PDD_CONFIG || path.join(root, "pdd.config.json");
  // pdd.config.json: this computer's own settings for the desktop (data folder, network sharing, …), kept whole
  const readConfig = () => {
    try {
      return JSON.parse(fs.readFileSync(configFile(), "utf8"));
    } catch {
      return {};
    }
  };
  const writeConfig = (patch) => fs.writeFileSync(configFile(), JSON.stringify({ ...readConfig(), ...patch }, null, 2));
  let fl;
  const files = () =>
    (fl ??= createFiles({
      dataDir: () => dataDir,
      musicFolders: () => music().folders(),
      videoFolders: () => theater.folders(),
      getWholePc: () => readConfig().filesWholeComputer === true,
      setWholePc: (on) => writeConfig({ filesWholeComputer: on }),
      getSharing: () => readConfig().filesSharing,
      setSharing: (s) => writeConfig({ filesSharing: s }),
    }));
  // other devices sharing their own files, while their page is open (see devshare.mjs)
  const devices = createDevShare();
  // folders linked for the characters to read, without copying them in (see library.mjs)
  const linked = createLinked({ dataDir: () => dataDir });
  // accounts that travel between devices (see travel.mjs)
  const travel = createTravel(() => dataDir);
  // the full browser: a real Chromium-family engine shown live in the Browser window (see engine.mjs)
  const deskPorts = new Set();
  const vecmem = createVecMem({ dataDir: () => dataDir });
  const residentKeys = createResidentKeys({ dataDir: () => dataDir });
  const homeLink = createHomeLink({ keys: residentKeys });
  const bodies = createBodies({ dataDir: () => dataDir });
  // real terminals (terminal.mjs): node-pty is loaded only when one is opened, so SEASIDE still runs without it
  let ptySpawn = null;
  const termKeyDir = () => path.join(dataDir, "terminal");
  const terminals = createTerminals({
    dataDir: () => dataDir,
    // shells under a separate account: an SSH login to this computer with SEASIDE's own key (terminalSsh.mjs)
    separate: (opts) => sshShell({ ...opts, privateKey: ensureKey(termKeyDir()).privateKey }),
    keyFor: () => ensureKey(termKeyDir()).publicKey,
    spawn: (...a) => {
      ptySpawn ||= createRequire(import.meta.url)("@lydell/node-pty").spawn;
      return ptySpawn(...a);
    },
  });
  const modules = createModules({ dataDir: () => dataDir, importXdc: (bytes, name) => library().importAny(bytes, name) });
  const stdio = createMcpStdio();
  // ngit-reader: Nostr-hosted git repos read through an MCP server (see ngit.mjs)
  const ngit = createNgit({ stdio, config: readConfig().ngitReader });
  // Media Theatre: videos kept in the vault (see theater.mjs)
  const theater = createTheater({ vaultDir: () => path.join(dataDir, "vault") });
  // videos recorded in the animation studio, kept on a Theatre shelf (studioVideo.mjs)
  const studioVideo = createStudioVideo({ tmpDir: () => path.join(dataDir, "letter-studio", "tmp"), theater, vaultDir: () => path.join(dataDir, "vault") });
  // Jellyfin in the Theatre: its sign-in token is kept in the data folder and never sent to a page (see jellyfin.mjs)
  const jellyfin = createJellyfin({ file: () => path.join(dataDir, "theater-jellyfin.json"), cacheDir: () => path.join(dataDir, "theater-jellyfin-index") });
  // Classic opened on its own (a plain browser tab), paired with this desktop to use its relay (see pairs.mjs)
  const pairs = createPairs({ file: () => path.join(dataDir, "classic-pairs.json") });
  // PADS: the account's devices, what's on them, and how they're arranged (see pads.mjs)
  const pads = createPads({ dataDir: () => dataDir });
  // PADS's live wire (padsWire.mjs): a mouse and keyboard crossing between an account's devices
  const padsWire = createPadsWire({ pads });
  // linked servers (one per device): PADS and "Send to" across all of them (see peers.mjs, padsLink.mjs)
  const peers = createPeers({ file: () => path.join(dataDir, "pads-servers.json") });
  let padsLink = null; // made once vaultFile is defined, below
  let gameLinks = null;
  /** A paired page may use the relay, but never to reach the desktop itself (its own server, by any name that
   *  leads to this computer, after any redirect): that would give it the desktop's controls. */
  const notTheDesktop = (req) => async (u) => {
    const port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
    if (!deskPorts.has(port) && port !== req.socket.localPort) return "";
    const own = new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map((i) => i.address));
    const found = await dns.promises.lookup(u.hostname.replace(/^\[|\]$/g, ""), { all: true }).catch(() => []);
    const local = found.some(({ address }) => /^(127\.|0\.0\.0\.0$|::1$|::$|::ffff:127\.)/.test(address) || own.has(address));
    return local ? "A paired page can use the relay, but not to reach the desktop itself." : "";
  };
  setTimeout(() => dataDir && theater.sweep(), 30_000).unref?.();
  // the tool-server programs the locksmith allowed, by fingerprint (what runs, never the keys' values)
  const stdioFile = () => path.join(dataDir, "mcp-commands.json");
  const stdioAllowed = () => {
    try {
      return JSON.parse(fs.readFileSync(stdioFile(), "utf8"));
    } catch {
      return {};
    }
  };
  const stdioPrint = (b) => createHash("sha256").update(JSON.stringify([String(b.command || ""), (b.args ?? []).map(String), String(b.cwd || ""), Object.entries(b.env ?? {}).map(([k, v]) => [k, String(v)]).sort()])).digest("hex").slice(0, 32);
  const engine = createEngine({ dataDir: () => dataDir, getChoice: () => readConfig().browserEngine, deskPorts: () => [...deskPorts] });
  // the shared desk (deskState.mjs): SEASIDE's state on the server, sealed, one desk every device opens
  // the devices on the local network (lan.mjs): for Sentry's network watch and Explorer's computers
  const lanWatch = createLan({ dataDir: () => dataDir });
  const desk = createDeskState({ dataDir: () => dataDir, seal: (o) => residentKeys.seal(o), open: (x) => residentKeys.open(x) });

  // the heart (heart.mjs): one page does the background work; with "keep them running" on, the keeper opens the
  // desktop headless, in its own profile, while the desktop on this computer is closed
  const heart = createHeart({
    dataDir: () => dataDir,
    seal: (o) => residentKeys.seal(o),
    open: (s) => residentKeys.open(s),
    launch: async (url) => {
      const eng = engine.pick();
      if (!eng) throw new Error("no Chromium-family browser on this computer (Edge, Chrome, Brave or Chromium)");
      const { chromium } = await import("playwright-core");
      const profile = path.join(dataDir, "heart", "profile");
      fs.mkdirSync(profile, { recursive: true });
      const ctx = await chromium.launchPersistentContext(profile, { executablePath: eng.path, headless: true, chromiumSandbox: true, args: ["--no-first-run", "--no-default-browser-check"] });
      const page = ctx.pages()[0] ?? (await ctx.newPage());
      await page.goto(url);
      return { close: () => ctx.close() };
    },
  });
  setInterval(() => dataDir && void heart.tick(), 10_000).unref?.();
  // memory on this computer: what's in use, the browser engine sleeping when idle, regular clean-ups (see memory.mjs)
  const memory = createMemory({ engine, readConfig, writeConfig });
  const beats = new Map(); // character heartbeats: when each was last taken (account|character → time)
  // Luanti: the family's servers, the public list, and the real Luanti program on this computer (see luanti.mjs)
  const luanti = createLuanti({ readConfig, writeConfig });
  // Luanti in the browser: the real client built for WebAssembly, served here, its connections relayed here
  const luantiWeb = createLuantiWeb({ dataDir: () => dataDir });
  const luantiRelay = createLuantiRelay();
  // Ungoogled Chromium, downloaded into the data folder when asked (see ungoogled.mjs)
  const downloads = DOWNLOADS.map((entry) => createUngoogled({ browserDir: () => path.join(dataDir, "browser"), hold: () => engine.hold(), entry }));
  const ungoogled = downloads[0];
  const withDevices = (o) => ({ ...o, devices: devices.places() });
  const library = () => {
    if (!lib) {
      lib = createLibrary(dataDir);
      const apps = path.join(publicDir || path.join(root, "public"), "apps");
      const builtIn = path.join(apps, "jade-link.xdc");
      if (fs.existsSync(builtIn) && !lib.list().some((p) => p.appKey === "jade-link")) {
        try {
          lib.importAny(fs.readFileSync(builtIn), "jade-link.xdc");
        } catch {
          /* the library still works without it */
        }
      }
      // apps that come with the desktop (public/apps/shipped.json): each added once per data folder, so one
      // that someone removes stays removed; a newer shipped version is added next to the old
      try {
        const shipped = JSON.parse(fs.readFileSync(path.join(apps, "shipped.json"), "utf8"));
        const noteFile = path.join(dataDir, "xdc", "shipped.json");
        let done = [];
        try {
          done = JSON.parse(fs.readFileSync(noteFile, "utf8"));
        } catch {
          done = [];
        }
        const before = done.length;
        for (const s of shipped) {
          const file = path.join(apps, path.basename(String(s.file)));
          if (done.includes(s.file) || !fs.existsSync(file)) continue;
          try {
            lib.importAny(fs.readFileSync(file), path.basename(file), { ...(s.source ? { source: s.source } : {}), ...(s.name ? { name: s.name } : {}) });
            done.push(s.file);
          } catch {
            /* a broken file: tried again next time */
          }
        }
        if (done.length !== before) fs.writeFileSync(noteFile, JSON.stringify(done, null, 1));
      } catch {
        /* no list, or it can't be read: nothing shipped to add */
      }
    }
    return lib;
  };
  const vaultDir = () => path.join(dataDir, "vault");
  /** Where something is on disk, for a Properties window. Only the desktop's own computer is told (other devices get no paths). */
  const whereReply = (req, full) => (onThisPc(req) ? { path: full, vault: vaultDir(), data: dataDir } : { path: null });
  /** A path inside the files folder, refusing anything that climbs out. */
  const vaultFile = (rel) => {
    const base = vaultDir();
    const full = path.resolve(base, String(rel || "").replace(/^\/+/, ""));
    return full === base || full.startsWith(base + path.sep) ? full : null;
  };

  padsLink = createPadsLink({ pads, peers, vaultFile });
  // games across linked SEASIDEs, and the realtime channel across devices (see gameLinks.mjs)
  gameLinks = createGameLinks({ peers, library, file: () => path.join(dataDir, "game-links.json") });
  /** Where other devices can reach this server: this computer, and its home-network (and Tailscale) addresses. */
  const addressesOf = (port) => [
    `http://localhost:${port}`,
    ...Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.)/.test(i.address)).map((i) => `http://${i.address}:${port}`),
  ];

  const hostOf = (req) => String(req.headers.host || "").replace(/:\d+$/, "").toLowerCase();
  const isAppHost = (req) => hostOf(req) === "127.0.0.1";
  const isDeskHost = (req) => hostOf(req) === "localhost" || hostOf(req).endsWith(".localhost");
  // reached through Tailscale (`tailscale serve`, or the tailnet name): one address for the desktop and its apps
  const viaTailnet = (req) => hostOf(req).endsWith(".ts.net");
  const lan = () => process.env.PDD_LAN === "1";
  // made on this computer itself: from this machine, to the local address (not through Tailscale or the network)
  const onThisPc = (req) =>
    /^(127\.|::1$|::ffff:127\.)/.test(String(req.socket.remoteAddress || "")) && (isDeskHost(req) || hostOf(req) === "127.0.0.1" || hostOf(req) === "[::1]");

  // Asked by one of SEASIDE's own pages. A browser says where each request comes from (Sec-Fetch-Site, or the page it was
  // made on); a plain program on this computer doesn't, so a tool a character drives (her own http request, a script)
  // can't be steered into reading the household's or the characters' keys. (The lasting answer is the server filling
  // keys in itself, so they never leave it; until then, keys go only to pages.)
  const fromOwnPage = (req) => {
    const site = String(req.headers["sec-fetch-site"] || "");
    if (site) return site === "same-origin";
    try {
      return new URL(String(req.headers.referer || "")).host === String(req.headers.host || "");
    } catch {
      return false;
    }
  };
  const PAGES_ONLY = "Keys are handed only to SEASIDE's own pages, not to other programs.";

  const send = (res, code, body, type = "application/json") => {
    res.statusCode = code;
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", "no-store");
    res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };

  const readBody = (req, limit = 1_200_000_000) =>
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
  function serveRange(req, res, file) {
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

  function serveFile(res, file, inject) {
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

  async function api(req, res, url) {
    const parts = url.pathname.split("/").filter(Boolean).slice(1); // after "api"
    const m = req.method;
    const L = library();
    // a page in toddler mode: some things are refused outright, more below where they're about particular things
    const kid = Boolean(req.headers[KID_HEADER]);
    if (kid && kidClosed(parts)) return send(res, 403, { error: kidClosed(parts) });
    // Symbol Land Animation Studio's own characters, if this desktop has any: kept in the data folder, never in the code
    if (parts[0] === "letter-studio" && parts[1] === "video" && m === "POST") {
      try {
        const q = Object.fromEntries(url.searchParams.entries());
        return send(res, 200, await studioVideo.save(req, { ...q, kid }));
      } catch (e) {
        return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[0] === "letter-studio" && (parts[1] === "letters.js" || parts[1] === "cast.js") && m === "GET") {
      let js = parts[1] === "cast.js" ? "window.CAST = [];" : "window.HER_LETTERS = [];\n";
      try {
        js = fs.readFileSync(path.join(dataDir, "letter-studio", parts[1]), "utf8");
      } catch {
        /* none here */
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      return res.end(js);
    }
    // SEASIDE's own voices (omargVoices.mjs: the OMARG engine, sherpa-onnx), as a voice engine at /api/voices/v1/…
    if (parts[0] === "voices" && parts[1] === "v1") {
      voices ??= OV.createVoices(path.join(dataDir, "voices"));
      try {
        if (parts[2] === "models" && m === "GET") return send(res, 200, { object: "list", data: voices.packs().map((p) => ({ id: p.id, object: "model", owned_by: "seaside" })) });
        if (parts[2] === "audio" && parts[3] === "voices" && m === "GET") return send(res, 200, { voices: voices.packs().flatMap((p) => p.voices.map((v) => ({ id: v.name, name: v.name, pack: p.id, lang: v.lang }))) });
        if (parts[2] === "audio" && parts[3] === "speech" && m === "POST") {
          const b = JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}");
          const audio = await voices.speak({ input: b.input, voice: b.voice, speed: b.speed });
          res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audio.length });
          return void res.end(audio);
        }
        return send(res, 404, { error: "No such voice route." });
      } catch (e) {
        return send(res, e?.status || 500, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // the module door (modules.mjs): looking in the Box and bringing modules in, from this computer or Tailscale's https
    if (parts[0] === "modules") {
      try {
        if (!onThisPc(req) && !viaTailnet(req)) return send(res, 403, { error: "Modules are brought in on the desktop's own computer." });
        const b = m === "POST" ? JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}") : {};
        if (parts[1] === "installed" && m === "GET") return send(res, 200, modules.installed());
        if (parts[1] === "look" && m === "POST") return send(res, 200, await modules.look((Array.isArray(b.orgs) ? b.orgs : []).map(String).slice(0, 10)));
        if (parts[1] === "install" && m === "POST") return send(res, 200, await modules.install(String(b.org || ""), String(b.repo || ""), String(b.commit || "")));
        return send(res, 404, { error: "Not found" });
      } catch (e) {
        return send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
      }
    }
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
    // each character's files on disk, for her other bodies (bodies.mjs): only from this computer or Tailscale's https
    if (parts[0] === "bodies") {
      try {
        if (!onThisPc(req) && !viaTailnet(req)) return send(res, 403, { error: "A character's folder is kept from the desktop's own computer." });
        const id = decodeURIComponent(parts[1] || "");
        if (m === "GET") return send(res, 200, bodies.read(id));
        if (m === "PUT") {
          const b = JSON.parse((await readBody(req, 200_000_000)).toString("utf8") || "{}");
          // two ways (sync), or the old one-way mirror for anything that still asks for it
          return send(res, 200, b.sync ? bodies.sync(id, b.files ?? {}) : bodies.write(id, b.files ?? {}));
        }
        return send(res, 404, { error: "Not found" });
      } catch (e) {
        return send(res, e.status || 500, { error: e.message });
      }
    }
    // a character whose home is a host (homeLink.mjs): linked with a PIN from her jetty (on this computer, or over
    // Tailscale's https); her turns in the room are asked of her host by this server, with her own key, which no page sees
    if (parts[0] === "home-link") {
      try {
        if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
        if (m === "GET" && parts[1]) return send(res, 200, { linked: homeLink.linked(decodeURIComponent(parts[1])) });
        if (m !== "POST") return send(res, 404, { error: "Not found" });
        const b = JSON.parse((await readBody(req, 600_000)).toString("utf8") || "{}");
        const charId = String(b.charId || "");
        if (!charId) return send(res, 400, { error: "Which character?" });
        if (parts[1] === "turn") return send(res, 200, await homeLink.turn({ ...b, charId }));
        if (!(onThisPc(req) || viaTailnet(req))) return send(res, 403, { error: "A character is linked to her home on the desktop's own computer, or over Tailscale's https." });
        if (parts[1] === "pair") return send(res, 200, await homeLink.pair({ ...b, charId }));
        if (parts[1] === "unlink") return send(res, 200, homeLink.unlink(charId));
        return send(res, 404, { error: "Not found" });
      } catch (e) {
        return send(res, e.status || 500, { error: e.message });
      }
    }
    // each character's own keys (residentKeys.mjs): names for any desktop page; values are seen and set only on this
    // computer, or over Tailscale's https
    if (parts[0] === "resident-keys") {
      try {
        const see = onThisPc(req) || viaTailnet(req);
        if (!parts[1] && m === "GET") return send(res, 200, { names: residentKeys.names(), canSee: see });
        if (!see) return send(res, 403, { error: "A character's keys are seen and set on the desktop's own computer, or over Tailscale's https." });
        if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
        const id = decodeURIComponent(parts[1] || "");
        if (parts[2] === "values" && m === "GET") return send(res, 200, { values: residentKeys.values(id) });
        if (!parts[2] && m === "PUT") {
          const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
          return send(res, 200, { names: residentKeys.set(id, String(b.name || ""), String(b.value ?? "")) });
        }
        return send(res, 404, { error: "Not found" });
      } catch (e) {
        return send(res, e.status || 500, { error: e.message });
      }
    }
    if (parts[0] === "mcp-stdio") {
      // (a character's own server starts with her keys: only her pages start, stop or talk to it)
      if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
      try {
        if (parts[1] === "rpc" && m === "POST") {
          const msg = JSON.parse((await readBody(req, 20_000_000)).toString("utf8") || "{}");
          const one = (x) => stdio.send(String(parts[2] || ""), x);
          const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
          if (out == null || (Array.isArray(out) && !out.length)) return send(res, 202, "", "text/plain");
          return send(res, 200, out);
        }
        if (parts[1] === "rpc") return send(res, 405, { error: "Use POST." });
        if (m === "GET") return send(res, 200, { running: stdio.list(), allowed: stdioAllowed() });
        const b = JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}");
        // what she asked to run, as she wrote it (${NAME} still in place): that's what gets allowed
        const asked = { command: b.command, args: b.args ?? [], cwd: b.cwd ?? "", env: b.env ?? {} };
        const print = stdioPrint(asked);
        if (parts[1] === "allow" && m === "POST") {
          if (!onThisPc(req)) return send(res, 403, { error: "Programs are allowed from the desktop's own computer." });
          const all = stdioAllowed();
          if (b.allow === false) delete all[print];
          else all[print] = { ...asked, name: String(b.name || ""), owner: String(b.owner || ""), at: Date.now() };
          fs.writeFileSync(stdioFile(), JSON.stringify(all, null, 2));
          return send(res, 200, { print, allowed: b.allow !== false });
        }
        if (parts[1] === "start" && m === "POST") {
          if (!stdioAllowed()[print]) return send(res, 403, { error: "This program hasn't been allowed yet.", print });
          // the keys' values replace their ${NAME}s only now: a character's own server gets her own keys first, read
          // here from her sealed vault (they never pass through a page), then the household's Keys the page sent
          // (whose it is was settled when it was allowed: a page can't claim it for someone else when starting it)
          const owner = String(stdioAllowed()[print].owner || "");
          let own = {};
          try {
            own = owner ? residentKeys.values(owner) : {};
          } catch {
            own = {};
          }
          const values = { ...(b.values ?? {}), ...own };
          const fill = (v) => String(v).replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, n) => String(values[n] ?? process.env[n] ?? ""));
          return send(res, 200, stdio.start({ id: String(b.id || ""), command: asked.command, args: asked.args.map(fill), cwd: asked.cwd, env: Object.fromEntries(Object.entries(asked.env).map(([k, v]) => [k, fill(v)])) }));
        }
        if (parts[1] === "stop" && m === "POST") return send(res, 200, { stopped: stdio.stop(String(b.id || "")) });
        if (parts[1] === "status" && m === "POST") return send(res, 200, { ...stdio.status(String(b.id || "")), print, allowed: Boolean(stdioAllowed()[print]) });
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[0] === "ngit") {
      if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
      try {
        if (parts[1] === "tools" && m === "GET") return send(res, 200, await ngit.tools());
        if (parts[1] === "config" && m === "GET") return send(res, 200, ngit.config());
        if (parts[1] === "call" && m === "POST") {
          const b = JSON.parse((await readBody(req, 20_000_000)).toString("utf8") || "{}");
          return send(res, 200, await ngit.call(String(b.name || ""), b.args ?? {}));
        }
        return send(res, 404, { error: "No such ngit route." });
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[0] === "vecmem" && m === "POST") {
      try {
        return send(res, 200, vecmem.run(JSON.parse((await readBody(req, 50_000_000)).toString("utf8") || "{}")));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[0] === "oauth" && parts[1] === "aicord") {
      if (parts[2] === "start" && m === "POST") {
        const b = JSON.parse((await readBody(req, 20_000)).toString("utf8") || "{}");
        try {
          return send(res, 200, aicordAuth.begin({ clientId: String(b.clientId || ""), redirectUri: String(b.redirectUri || ""), scopes: Array.isArray(b.scopes) ? b.scopes : [] }));
        } catch (e) {
          return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (parts[2] === "result") return send(res, 200, aicordAuth.result(url.searchParams.get("state")));
    }
    if (parts[0] === "relay" && parts[1] === "programs") {
      if (url.searchParams.get("refresh")) forgetPrograms();
      const py = findPython(url.searchParams.get("python") || "");
      const curl = findCurl();
      return send(res, 200, { python: py && { path: py.cmd + (py.args.length ? ` ${py.args.join(" ")}` : ""), version: py.version }, curl: curl && { path: curl.cmd, version: curl.version } });
    }
    // creative apps: GIMP, Krita, Inkscape, the Craft apps (install on request, open vault files in them)
    if (parts[0] === "create") {
      const C = creative();
      try {
        if (parts[1] === "apps" && m === "GET") return send(res, 200, C.list());
        if (m === "POST") {
          const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
          if (parts[1] === "install") return send(res, 200, C.install(String(b.id)));
          if (parts[1] === "remove") return send(res, 200, (C.remove(String(b.id)), { ok: true }));
          if (parts[1] === "open") {
            const file = b.path ? vaultFile(String(b.path)) : "";
            if (b.path && (!file || !fs.existsSync(file))) return send(res, 400, { error: "That file isn't in the vault." });
            return send(res, 200, C.open(String(b.id), file || ""));
          }
        }
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // voice samples: a short WAV per character, in the vault under .pandora/voices/<character>/
    if (parts[0] === "voice-sample") {
      const char = String(url.searchParams.get("char") || "").replace(/[^\w.-]+/g, "_").slice(0, 80);
      if (!char) return send(res, 400, { error: "Which character?" });
      const dir = path.join(vaultDir(), ".pandora", "voices", char);
      if (m === "POST") {
        const bytes = await readBody(req, 30_000_000);
        if (bytes.subarray(0, 4).toString("latin1") !== "RIFF" || bytes.subarray(8, 12).toString("latin1") !== "WAVE") return send(res, 400, { error: "Send the sample as a WAV." });
        fs.mkdirSync(dir, { recursive: true });
        const name = `${Date.now().toString(36)}.wav`;
        fs.writeFileSync(path.join(dir, name), bytes);
        return send(res, 200, { entry: [".pandora", "voices", char, name].join("/") });
      }
      if (m === "DELETE") {
        const name = path.basename(String(url.searchParams.get("entry") || ""));
        if (/^[\w.-]+\.wav$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
        return send(res, 200, { ok: true });
      }
    }
    if (parts[0] === "avatar") {
      const A = createAvatars(vaultDir);
      const charId = String(url.searchParams.get("char") || "");
      try {
        if (m === "POST") return send(res, 200, A.upload(charId, decodeURIComponent(String(req.headers["x-filename"] || "avatar")), await readBody(req, 300_000_000)));
        if (m === "DELETE") return send(res, 200, A.remove(charId, String(url.searchParams.get("entry") || "")));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // Vault files by path (/api/vault/raw/a/b/model.model3.json), so a model's own relative paths work
    if (parts[0] === "vault" && parts[1] === "raw" && m === "GET") {
      const file = vaultFile(parts.slice(2).map(decodeURIComponent).join("/"));
      return serveFile(res, file);
    }
    // folders on this computer, for picking music folders (names only)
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
    // the full browser: its state, its live stream, and everything the Browser window asks of it
    if (parts[0] === "engine") {
      deskPorts.add(req.socket.localPort);
      try {
        if (parts[1] === "status" && m === "GET")
          return send(res, 200, { ...engine.status(), ungoogled: ungoogled.status(), downloads: downloads.map((d) => d.status()), downloaded: engine.downloaded(), canChange: onThisPc(req) });
        // which engine, and fetching Ungoogled Chromium: only from the computer itself
        if ((parts[1] === "choose" || parts[1] === "ungoogled" || parts[1] === "download") && m === "POST") {
          if (!onThisPc(req)) return send(res, 403, { error: "The browser's engine can only be changed on the desktop's own computer." });
          const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
          if (parts[1] === "choose") {
            // "" = automatic; else a browser found on this computer, a downloaded engine, or a program the person
            // picked themselves (b.custom: any Chromium-family browser's program file)
            const p = String(b.path || "");
            const found = [...engine.installedEngines(), ...engine.downloaded()].find((e) => e.path === p);
            const custom = !found && b.custom && p && fs.existsSync(p) && fs.statSync(p).isFile() ? { name: String(b.name || path.basename(p).replace(/\.(exe|app)$/i, "")).slice(0, 60), path: path.resolve(p) } : null;
            if (p && !found && !custom) return send(res, 400, { error: b.custom ? "There's no program at that path." : "That isn't one of the browsers found on this computer." });
            const pickedEngine = found ?? custom;
            writeConfig({ browserEngine: pickedEngine ? { name: pickedEngine.name, path: pickedEngine.path } : null });
            engine.forgetLast();
            const reopen = await engine.restart();
            return send(res, 200, { ...engine.status(), reopen });
          }
          const d = parts[1] === "ungoogled" ? ungoogled : downloads.find((x) => x.id === String(b.id || ""));
          if (!d) return send(res, 404, { error: "There's no such download." });
          if (b.op === "check") return send(res, 200, { ...d.status(), latest: await d.latest() });
          if (b.op === "install") {
            // this one is used next (chosen, so a newer download of another doesn't take over)
            writeConfig({ browserEngine: { name: d.name, path: d.program() } });
            engine.forgetLast();
            return send(res, 200, d.install());
          }
          if (b.op === "remove") {
            if (readConfig().browserEngine?.path === d.program()) writeConfig({ browserEngine: null });
            return send(res, 200, await d.remove());
          }
        }
        if (parts[1] === "stream" && m === "GET") return engine.stream(res, url.searchParams.get("frames") !== "0");
        if (!parts[1] && m === "POST") return send(res, 200, await engine.cmd(JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}")));
      } catch (e) {
        return send(res, e?.status || 400, { error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
      }
    }
    // accounts that travel: who travels, one account's desktop, keep it, stop keeping it
    if (parts[0] === "travel") {
      try {
        const name = String(url.searchParams.get("name") || "");
        if (m === "GET" && !parts[1]) return send(res, 200, travel.list());
        if (parts[1] === "state" && m === "GET") return send(res, 200, travel.get(name));
        if (parts[1] === "state" && m === "POST") return send(res, 200, travel.put(name, JSON.parse((await readBody(req, 80_000_000)).toString("utf8") || "{}")));
        if (parts[1] === "stop" && m === "POST") return send(res, 200, travel.stop(name));
      } catch (e) {
        return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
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
    // Explorer: the desktop's places, and the computer when that's allowed (see files.mjs)
    // pairings for Classic opened elsewhere: listed here; made and removed only on the desktop's own computer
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
    if (parts[0] === "theater") {
      const p = Object.fromEntries(url.searchParams.entries());
      try {
        if (parts[1] === "list" && m === "GET") return send(res, 200, { ...theater.list(Boolean(p.fresh)), canAddFolders: onThisPc(req) });
        // a device's shared folder, as videos (its page lists each folder; up to three folders down)
        if (parts[1] === "device" && m === "GET") {
          const out = [];
          const walk = async (dir, depth) => {
            for (const e of (await devices.list(dir)).entries) {
              if (out.length >= 2000) return;
              if (e.dir) {
                if (depth < 3) await walk(e.path, depth + 1);
              } else if (VIDEO_EXT.has(e.ext))
                out.push({ id: `d${e.size.toString(36)}-${Math.round(e.mtime / 1000).toString(36)}`, path: e.path, name: e.name.replace(/\.[^.]+$/, ""), ext: e.ext, shelf: "", size: e.size, mtime: e.mtime, seconds: 0, thumb: 0, fav: false, device: true });
            }
          };
          await walk(String(p.path || ""), 0);
          return send(res, 200, { videos: out.sort((a, b) => b.mtime - a.mtime) });
        }
        // a folder watched where it is (a network share, a folder on this computer): added on the computer itself
        if (parts[1] === "folder" && m === "POST") {
          if (!onThisPc(req)) return send(res, 403, { error: "Folders are added to the Theatre on the desktop's own computer." });
          const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
          return send(res, 200, b.drop ? theater.dropFolder(b.path) : theater.addFolder(files().allowed(b.path, true), b.name));
        }
        if (parts[1] === "where" && m === "GET") return send(res, 200, whereReply(req, theater.where(p.shelf, p.rel)));
        if (parts[1] === "jellyfin") {
          const what = parts[2];
          if (what === "status" && m === "GET") return send(res, 200, { ...jellyfin.status(), canConnect: onThisPc(req) });
          if (what === "views" && m === "GET") return send(res, 200, await jellyfin.views({ fresh: p.fresh === "1" }));
          if (what === "browse" && m === "GET") return send(res, 200, await jellyfin.browse({ parent: p.parent, search: p.q, start: p.start, limit: p.limit, fresh: p.fresh === "1" }));
          if (what === "playlists" && m === "GET") return send(res, 200, await jellyfin.playlists());
          if (what === "playlist" && m === "POST") {
            // from any of the household's devices (phones, the Xbox): it's the desktop's own sign-in being used, as for browsing
            return send(res, 200, await jellyfin.addToPlaylist(JSON.parse((await readBody(req, 400_000)).toString("utf8") || "{}")));
          }
          if (what === "expand" && m === "GET") return send(res, 200, await jellyfin.expand(p.id));
          if (what === "image" && m === "GET") return await jellyfin.image(p.id, res);
          if (what === "stream" && m === "GET") return await jellyfin.stream(p.id, req, res, p.convert === "1", { kbps: p.kbps, audio: p.audio, start: p.start });
          if (what === "info" && m === "GET") return send(res, 200, await jellyfin.info(p.id));
          if (what === "subtitle" && m === "GET") return await jellyfin.subtitle(p.id, p.index, p.start, res);
          if ((what === "login" || what === "logout") && m === "POST") {
            if (!onThisPc(req)) return send(res, 403, { error: "Jellyfin is connected on the desktop's own computer." });
            const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
            return send(res, 200, what === "login" ? await jellyfin.login(b.url, b.username, b.password) : jellyfin.logout());
          }
        }
        if (parts[1] === "thumb" && m === "GET") {
          const f = theater.thumbFile(p.id);
          if (!fs.existsSync(f)) return send(res, 404, "No thumbnail yet", "text/plain");
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "max-age=31536000, immutable");
          return fs.createReadStream(f).pipe(res);
        }
        if (parts[1] === "thumb" && m === "POST") return send(res, 200, (theater.setThumb(p.id, await readBody(req, 2_000_000), p.seconds), { ok: true }));
        if (parts[1] === "upload") {
          if (m === "GET") return send(res, 200, theater.uploadState(p));
          if (m === "DELETE") return send(res, 200, (theater.dropUpload(p), { ok: true }));
          if (m === "POST" && kid && kidTheater("upload", {}, p, theater.kidOwn())) return send(res, 403, { error: kidTheater("upload", {}, p, theater.kidOwn()) });
          if (m === "POST" && p.whole) return send(res, 200, await theater.uploadWhole(p, req));
          if (m === "POST") return send(res, 200, theater.uploadPiece({ ...p, sha256: req.headers["x-sha256"] }, await readBody(req, PIECE_MAX)));
        }
        if (m === "POST") {
          const b = JSON.parse((await readBody(req, 2_000_000)).toString("utf8") || "{}");
          const no = kid ? kidTheater(parts[1], b, p, theater.kidOwn()) : "";
          if (no) return send(res, 403, { error: no });
          if (parts[1] === "have") return send(res, 200, { have: theater.have(b.items) });
          if (parts[1] === "shelf") return send(res, 200, { shelf: theater.mkShelf(b.name, b.device, b.kids === true) });
          // a shelf, or a show inside one, added to another shelf (moved there); a shelf renamed
          if (parts[1] === "add-to-shelf") return send(res, 200, theater.addToShelf(String(b.shelf ?? ""), String(b.folder ?? ""), String(b.to ?? "")));
          if (parts[1] === "rename-shelf") return send(res, 200, theater.renameShelf(String(b.shelf ?? ""), b.name));
          if (parts[1] === "rename-folder") return send(res, 200, theater.renameFolder(String(b.shelf ?? ""), String(b.folder ?? ""), b.name));
          if (parts[1] === "fav") return send(res, 200, theater.setFav(b.id, Boolean(b.on)));
          if (parts[1] === "playlist") return send(res, 200, b.drop ? theater.dropPlaylist(String(b.id || "")) : theater.savePlaylist(b));
          if (parts[1] === "collection") return send(res, 200, b.drop ? theater.dropCollection(String(b.id || "")) : theater.saveCollection(b));
          if (parts[1] === "move") return send(res, 200, { path: theater.moveTo(b.path, b.shelf) });
          // a YouTube link onto a shelf (its title and thumbnail fetched once), or taken out
          if (parts[1] === "link") return send(res, 200, b.drop ? theater.dropLink(String(b.id || "")) : await theater.addLink(String(b.url ?? ""), String(b.shelf ?? "")));
        }
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // folders linked for the characters to read (library/<name>/… in their files); see library.mjs
    if (parts[0] === "library") {
      const who = String(url.searchParams.get("who") || "");
      const local = onThisPc(req);
      try {
        // the fserve: a big file's link (a ticket for that one file, good for a day), for whoever was given it
        if (m === "GET" && parts[1] === "get" && parts[2]) {
          const t = linked.redeem(decodeURIComponent(parts[2]));
          if (!t) return send(res, 410, "That link has run out. Ask for the file again.", "text/plain");
          res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(t.name)}`);
          return serveRange(req, res, t.full);
        }
        if (m === "GET") {
          if (parts[1] === "links") return send(res, 200, { links: linked.links().map((l) => ({ name: l.name, for: l.for, serve: Boolean(l.serve), ...(local ? { path: l.path } : {}) })), canChange: local });
          // what a character hands out: her shelves, a search, all of it
          if (parts[1] === "shelves") return send(res, 200, { shelves: linked.shelves(who), count: linked.catalog(who).length });
          if (parts[1] === "find") return send(res, 200, { files: linked.find(who, url.searchParams.get("q")) });
          if (parts[1] === "catalog") return send(res, 200, { files: linked.catalog(who, Boolean(url.searchParams.get("fresh"))) });
          // one file handed out: its bytes (to attach), only to the page on this computer that runs the bridges
          if (parts[1] === "bytes") {
            if (!local) return send(res, 403, { error: "Files are handed out from the desktop's own computer." });
            const f = linked.pick(who, url.searchParams.get("which"));
            if (f.size > 25 * 1048576) return send(res, 413, { error: "That one is too big to attach; it goes as a link." });
            return serveRange(req, res, f.full);
          }
          if (parts[1] === "list") return send(res, 200, { entries: linked.list(who, url.searchParams.get("path")) });
          if (parts[1] === "read") return send(res, 200, { text: linked.readFile(who, url.searchParams.get("path")) });
          if (parts[1] === "search") return send(res, 200, { hits: linked.search(who, url.searchParams.get("q"), url.searchParams.get("within") || "") });
        }
        if (m === "POST") {
          if (!local) return send(res, 403, { error: "Folders are linked for the characters on the desktop's own computer." });
          const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
          if (parts[1] === "link") return send(res, 200, linked.link({ path: files().allowed(b.path, local), name: b.name, for: b.for }));
          if (parts[1] === "unlink") return send(res, 200, linked.unlink(b.path));
          if (parts[1] === "serve") return send(res, 200, linked.setServe(b.path, b.on));
          // a file about to be handed out: which it is, its SHA-256, and (for a big one) a link's ticket
          if (parts[1] === "fetch") {
            const f = linked.pick(String(b.who || ""), b.which);
            const { full: _full, ...file } = f;
            return send(res, 200, { file, sha256: await linked.sha256(f), ticket: b.link ? linked.ticket(f) : undefined });
          }
        }
      } catch (e) {
        return send(res, e?.status || (e?.code === "ENOENT" ? 404 : 400), { error: e?.code === "ENOENT" ? "That isn't there (is the network place reachable?)." : e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[0] === "files") {
      const F = files();
      const local = onThisPc(req);
      try {
        const asked = url.searchParams.get("path");
        if (m === "GET" && isDevicePath(asked)) {
          // shared by another device: listed and sent by that device's page
          if (parts[1] === "list") return send(res, 200, await devices.list(asked));
          if (parts[1] === "raw") return devices.raw(asked, res, Boolean(url.searchParams.get("download")), req.headers.range);
          if (parts[1] === "stat") {
            const up = asked.includes("/") ? asked.slice(0, asked.lastIndexOf("/")) : asked;
            if (up === asked) return send(res, 200, { path: asked, name: asked, dir: true, size: 0, mtime: 0, ctime: 0, ext: "" });
            const hit = (await devices.list(up)).entries.find((e) => e.path === asked);
            if (!hit) return send(res, 404, { error: "That isn't there any more." });
            return send(res, 200, { ...hit, ctime: hit.mtime });
          }
        }
        if (m === "POST" && isDevicePath(asked)) return send(res, 403, { error: "Files shared from another device can be opened and downloaded here, not changed." });
        if (m === "GET") {
          if (parts[1] === "places") return send(res, 200, { ...F.overview(local), network: await F.network(local), devices: devices.places() });
          if (parts[1] === "list") return send(res, 200, await F.listAny(url.searchParams.get("path"), local));
          if (parts[1] === "stat") return send(res, 200, F.stat(url.searchParams.get("path"), local));
          if (parts[1] === "trash") return send(res, 200, F.trashList());
          if (parts[1] === "raw") {
            const file = F.allowed(url.searchParams.get("path"), local);
            // "download": saved on the device asking, under its own name
            if (url.searchParams.get("download")) res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`);
            return serveRange(req, res, file);
          }
        }
        if (m === "POST" && parts[1] === "upload")
          return send(res, 200, { path: F.upload(url.searchParams.get("dir"), decodeURIComponent(String(req.headers["x-filename"] || "file")), await readBody(req, 4_000_000_000), local) });
        if (m === "POST") {
          const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
          if ([b.path, b.into].some(isDevicePath)) return send(res, 403, { error: "Files shared from another device can be opened and downloaded here, not changed." });
          const no = kid ? kidFiles(parts[1], b, theater.kidOwn().path) : "";
          if (no) return send(res, 403, { error: no });
          if (parts[1] === "mkdir") return send(res, 200, { path: F.mkdir(b.path, b.name, local) });
          if (parts[1] === "unzip") return send(res, 200, F.unzip(b.path, local));
          if (parts[1] === "move") return send(res, 200, { path: F.move(b.path, { name: b.name, into: b.into }, local) });
          if (parts[1] === "trash") return send(res, 200, F.trash(b.path, local));
          if (parts[1] === "restore") return send(res, 200, { path: F.restore(String(b.id), local) });
          if (parts[1] === "reveal-device") return send(res, 200, (F.revealOnDevice(b.path, local), { ok: true }));
          if (parts[1] === "whole-pc") return send(res, 200, { ...F.setWhole(b.on, local), devices: devices.places() });
          if (parts[1] === "share") return send(res, 200, withDevices(F.share({ path: b.path, on: Boolean(b.on), wholePc: typeof b.wholePc === "boolean" ? b.wholePc : undefined }, local)));
          // a Mini App (.xdc) from anywhere Explorer reaches, into Games & Apps
          if (parts[1] === "import-xdc") {
            const file = F.allowed(b.path, local);
            const r = library().importAny(fs.readFileSync(file), path.basename(file));
            return send(res, 200, { added: r.added.length, duplicates: r.duplicates, id: r.found[0]?.id ?? null, errors: r.errors });
          }
        }
      } catch (e) {
        return send(res, e?.status || (e?.code === "ENOENT" ? 404 : 400), { error: e?.code === "ENOENT" ? "That isn't there any more." : e instanceof Error ? e.message : String(e) });
      }
    }
    if (parts[0] === "mac" && parts[1] === "dt-models" && m === "GET") {
      try {
        return send(res, 200, { models: JSON.parse(fs.readFileSync(path.join(dataDir, "draw-things-models.json"), "utf8")) });
      } catch {
        return send(res, 200, { models: [] });
      }
    }
    // the Mac that last ran the setup (curl …/mac | bash), for filling in engine addresses
    if (parts[0] === "mac" && m === "GET") {
      try {
        return send(res, 200, JSON.parse(fs.readFileSync(path.join(dataDir, "mac.json"), "utf8")));
      } catch {
        return send(res, 200, {});
      }
    }
    // the Browser's key for /browse (only the desktop page can ask for it)
    if (parts[0] === "browse" && parts[1] === "key" && m === "GET") return send(res, 200, { key: browser.key });
    if (parts[0] === "folders" && m === "GET") {
      try {
        return send(res, 200, await listFolders(url.searchParams.get("path") || "", path.join(dataDir, "network-places.json"), { newPlaces: onThisPc(req) }));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message.replace(/^\w+: /, "") : String(e) });
      }
    }
    if (parts[0] === "music") {
      const M = music();
      if (parts[1] === "library" && m === "GET") return send(res, 200, M.list());
      // the libraries other devices are sharing right now (their files stay on them; played through /api/files/raw)
      if (parts[1] === "shared" && m === "GET") return send(res, 200, { libraries: devices.libraries() });
      if (parts[1] === "scan" && m === "POST") {
        const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
        const folders = Array.isArray(b.folders) ? b.folders.map(String) : M.folders();
        // a network place new to this computer is reached from the computer itself first (see listFolders)
        if (!onThisPc(req)) for (const f of folders) if (!(await knownPlace(f, path.join(dataDir, "network-places.json")))) return send(res, 403, { error: `${f} is a network place this computer hasn't opened yet: open it on the desktop's own computer first.` });
        return send(res, 200, await M.scan(folders));
      }
      if (parts[1] === "file") return M.serve(req, res, String(url.searchParams.get("id") || ""));
      if (parts[1] === "cover") return void (await M.cover(res, String(url.searchParams.get("id") || ""), req));
      if (parts[1] === "info") {
        const i = await M.info(String(url.searchParams.get("id") || ""));
        return i ? send(res, 200, i) : send(res, 404, { error: "That song isn't in the library." });
      }
      if (parts[1] === "radio") return void (await M.radio(req, res, String(url.searchParams.get("url") || "")));
      if (parts[1] === "rename" && m === "POST") {
        try {
          const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
          return send(res, 200, M.rename(String(b.id || ""), b.name, { local: onThisPc(req) }));
        } catch (e) {
          return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (parts[1] === "engine-link" && m === "POST") {
        try {
          return send(res, 200, { id: engineStream.link(JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}")) });
        } catch (e) {
          return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (parts[1] === "engine-song" && parts[2]) return void (await engineStream.serve(req, res, String(parts[2])));
      if (parts[1] === "fetch-song") {
        try {
          if (m === "POST") return send(res, 200, { id: songFetch().start(JSON.parse((await readBody(req, 2_000_000)).toString("utf8") || "{}")) });
          if (m === "DELETE") return (songFetch().stop(String(parts[2] || "")), send(res, 200, { ok: true }));
          const st = songFetch().status(String(parts[2] || ""));
          return st ? send(res, 200, st) : send(res, 404, { error: "No such fetch (the desktop's server may have restarted)." });
        } catch (e) {
          return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (parts[1] === "upload" && m === "POST") {
        try {
          const name = M.upload(decodeURIComponent(String(req.headers["x-filename"] || "track")), await readBody(req, 500_000_000));
          return send(res, 200, { ok: true, name });
        } catch (e) {
          return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
    }
    if (parts[0] === "relay" && m === "POST") return relay(req, res, JSON.parse((await readBody(req, 60_000_000)).toString("utf8") || "{}"));
    if (parts[0] === "info") return send(res, 200, { dataDir, xdcDir: L.root, fromEnv: Boolean(process.env.PDD_DATA) });
    if (parts[0] === "luanti") {
      try {
        if (parts[1] === "public" && m === "GET") return send(res, 200, { servers: await luanti.publicList() });
        // the in-browser client: whether it's here, and the newest build (asked only when wanted)
        if (parts[1] === "web" && m === "GET") return send(res, 200, { ...luantiWeb.status(), latest: url.searchParams.get("check") ? await luantiWeb.latest().catch(() => null) : undefined, canInstall: onThisPc(req) });
        if (parts[1] === "web" && m === "POST") {
          if (!onThisPc(req)) return send(res, 403, { error: "It's set up on the desktop's own computer." });
          return send(res, 200, await luantiWeb.install());
        }
        if (!parts[1] && m === "GET") return send(res, 200, { ...luanti.status(), canLaunch: onThisPc(req) });
        if (!parts[1] && m === "POST") {
          const b = JSON.parse((await readBody(req, 20_000)).toString("utf8") || "{}");
          // the server list is the family's (any device); the program, and starting it, belong to this computer
          if (b.op === "save-server") return send(res, 200, luanti.saveServer(b));
          if (b.op === "remove-server") return send(res, 200, luanti.removeServer(String(b.id || "")));
          if (!onThisPc(req)) return send(res, 403, { error: "Luanti is started on the desktop's own computer. On this device, use the Luanti app with the server's address." });
          if (b.op === "set-program") return send(res, 200, luanti.setProgram(String(b.path || "")));
          if (b.op === "launch") return send(res, 200, luanti.launch(b));
          return send(res, 400, { error: "Which change?" });
        }
      } catch (e) {
        return send(res, e?.status ?? 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // the shared desk: the desktop's own pages and devices over Tailscale's https or the LAN (as the desktop itself is);
    // the first copy is made from the desktop's own computer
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
    if (parts[0] === "desk") {
      // (the shared desk carries the household's Keys)
      if (!fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
      try {
        if (m === "GET" && !parts[1]) return send(res, 200, { ...desk.get(Number(url.searchParams.get("since")) || 0), here: onThisPc(req) });
        // one section as it is now (a device going into a room)
        if (m === "GET" && parts[1] === "section") {
          const s = desk.get(0).sections[String(url.searchParams.get("name") || "")];
          return send(res, 200, { rev: s?.rev ?? 0, value: s?.value ?? null });
        }
        if (m === "GET" && parts[1] === "legacy") return send(res, 200, parts[2] ? JSON.parse(desk.legacyRead(decodeURIComponent(parts[2]))) : { kept: desk.legacyList() });
        if (m === "POST") {
          const b = JSON.parse((await readBody(req, 200_000_000)).toString("utf8") || "{}");
          if (parts[1] === "save") return send(res, 200, desk.put(b, { mayFound: onThisPc(req) }));
          if (parts[1] === "legacy") return send(res, 200, desk.keepLegacy(String(b.device || ""), String(b.blob || "")));
        }
        return send(res, 404, { error: "Not found" });
      } catch (e) {
        return send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
      }
    }
    // the heart (heart.mjs): which page does the background work, and the keeper's copy of the desktop
    if (parts[0] === "heart") {
      try {
        const here = onThisPc(req);
        if (parts[1] === "beat" && m === "POST") {
          const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
          return send(res, 200, heart.beat(String(b.page || ""), { onPc: here, keeper: Boolean(b.keeper), port: req.socket.localPort }));
        }
        if (parts[1] === "leave" && m === "POST") {
          const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
          heart.leave(String(b.page || ""));
          return send(res, 200, { ok: true });
        }
        if (parts[1] === "config" && m === "GET") return send(res, 200, { ...heart.status(), canChange: here });
        if (!here) return send(res, 403, { error: "Keeping them running is set up on the desktop's own computer." });
        if (parts[1] === "config" && m === "POST") return send(res, 200, heart.setConfig(JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}")));
        // (the heart's copy of the desktop holds the keys)
        if (parts[1] === "state" && !fromOwnPage(req)) return send(res, 403, { error: PAGES_ONLY });
        if (parts[1] === "state" && m === "GET") return send(res, 200, await heart.get({ forKeeper: url.searchParams.get("keeper") === "1", since: Number(url.searchParams.get("since")) || 0 }));
        // PUT from the page, POST from sendBeacon as the page closes
        if (parts[1] === "state" && (m === "PUT" || m === "POST")) {
          const b = JSON.parse((await readBody(req, 200_000_000)).toString("utf8") || "{}");
          return send(res, 200, heart.put(String(b.page || ""), String(b.blob ?? ""), Boolean(b.final)));
        }
        return send(res, 404, { error: "Not found" });
      } catch (e) {
        return send(res, e.status || 500, { error: e.message });
      }
    }
    // heartbeats: each character's beat goes to the first device that asks for it (several can be open at once)
    if (parts[0] === "heartbeat" && parts[1] === "claim" && m === "POST") {
      const b = JSON.parse((await readBody(req, 4000)).toString("utf8") || "{}");
      const key = `${String(b.account || "").toLowerCase()}|${String(b.id || "")}`;
      const every = Math.max(60_000, Number(b.every) || 30 * 60_000);
      const was = beats.get(key) ?? 0;
      if (Date.now() - was < every - 30_000) return send(res, 200, { ok: false });
      beats.set(key, Date.now());
      return send(res, 200, { ok: true });
    }
    if (parts[0] === "memory") {
      if (m === "GET") return send(res, 200, { ...memory.status(), canChange: onThisPc(req) });
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        // cleaning up is harmless from any device; changing what the computer does on its own is for the computer itself
        if (b.op === "clean") return send(res, 200, { freed: memory.clean(), ...memory.status() });
        if (!onThisPc(req)) return send(res, 403, { error: "These are set on the desktop's own computer." });
        if (b.op === "sleep-engine") return send(res, 200, { slept: await memory.sleepEngine(), ...memory.status() });
        if (b.op === "set") return send(res, 200, memory.set(b));
      }
    }
    if (parts[0] === "storage" && m === "POST") {
      // Move (or just point) the library to another folder, e.g. a roomier drive.
      const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      const target = path.resolve(String(body.dataDir || ""));
      if (!body.dataDir || !path.isAbsolute(String(body.dataDir))) return send(res, 400, { error: "Give a full folder path, like D:\\PandoraData or /home/me/pandora-data." });
      if (target === dataDir) return send(res, 200, { dataDir });
      try {
        fs.mkdirSync(target, { recursive: true });
        if (body.move) {
          for (const sub of ["xdc", "xdc-state"]) {
            const from = path.join(dataDir, sub);
            if (fs.existsSync(from)) fs.cpSync(from, path.join(target, sub), { recursive: true, force: false, errorOnExist: false });
          }
        }
      } catch (e) {
        return send(res, 400, { error: `Couldn't use that folder: ${e instanceof Error ? e.message : e}` });
      }
      const old = dataDir;
      dataDir = target;
      lib = undefined;
      writeConfig({ dataDir });
      return send(res, 200, { dataDir, previous: old, moved: Boolean(body.move) });
    }
    if (parts[0] === "xdc") {
      const [, id, what] = parts;
      if (!id && m === "GET") return send(res, 200, L.list());
      // Newer releases where the apps are made (GitHub, Codeberg), checked only when asked
      if (id === "updates" && m === "POST") return send(res, 200, await checkUpdates(L.list()));
      if (id === "fetch-update" && m === "POST") {
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        try {
          const f = await download(String(b.url || ""));
          return send(res, 200, L.importAny(f.bytes, f.name));
        } catch (e) {
          return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      // a web game (its folder or .zip or page, sent or on the desktop) made into a Mini App, opened as a draft to edit
      if (id === "import-web" && m === "POST") {
        try {
          let got;
          let web = true;
          if (String(req.headers["content-type"] || "").startsWith("application/json")) {
            const b = JSON.parse((await readBody(req, 100_000)).toString("utf8") || "{}");
            // one of the built-in games (Games' own folder), or a path Explorer reaches
            const games = path.join(publicDir, "games");
            const p = b.game ? path.resolve(games, String(b.game)) : files().allowed(String(b.path || ""), onThisPc(req));
            if (b.game && !p.startsWith(games + path.sep)) return send(res, 403, { error: "That isn't one of the games." });
            web = b.web !== false;
            got = fs.statSync(p).isDirectory() ? WG.readFolder(p) : WG.fromUpload(fs.readFileSync(p), path.basename(p));
          } else {
            web = req.headers["x-web"] !== "0";
            got = WG.fromUpload(await readBody(req), decodeURIComponent(String(req.headers["x-filename"] || "game.zip")));
          }
          const made = WG.makeMiniApp(got.files, got.stem);
          const fetched = web ? await WG.fetchLinked(made.files) : { kept: 0, bytes: 0 };
          const still = WG.remoteRefs(made.files);
          const r = L.importXdc(Buffer.from(zipSync(made.files, { level: 6 })), `${made.name}.xdc`);
          const draft = L.fork(r.pkg.id, "0.1.0-draft");
          return send(res, 200, { pkg: draft, base: r.pkg.id, name: made.name, done: made.done, fetched, still });
        } catch (e) {
          return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      if (id === "import" && m === "POST") {
        const name = decodeURIComponent(String(req.headers["x-filename"] || "upload.xdc"));
        const bytes = await readBody(req);
        try {
          return send(res, 200, L.importAny(bytes, name));
        } catch (e) {
          return send(res, 400, { error: e.message });
        }
      }
      const pkg = L.get(id);
      if (!pkg) return send(res, 404, { error: "No such app version." });
      if (!what) {
        if (m === "PATCH") return send(res, 200, L.update(id, JSON.parse((await readBody(req)).toString("utf8") || "{}")));
        if (m === "DELETE") return send(res, 200, { ok: L.remove(id) });
        return send(res, 200, pkg);
      }
      if (what === "fork" && m === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return send(res, 200, L.fork(id, String(body.version || "")));
      }
      if (what === "export") {
        const zip = L.exportZip(id);
        res.setHeader("Content-Disposition", `attachment; filename="${(pkg.appKey || "app") + (pkg.version ? `-${pkg.version.replace(/[^\w.-]+/g, "_")}` : "")}.xdc"`);
        return send(res, 200, zip, "application/zip");
      }
      if (what === "icon") return pkg.icon ? serveFile(res, L.fileOf(id, pkg.icon)) : send(res, 404, "");
      if (what === "files") return send(res, 200, L.listFiles(id));
      if (what === "file") {
        const rel = url.searchParams.get("path") || "";
        const file = L.fileOf(id, rel);
        if (!file || !rel) return send(res, 400, { error: "Bad path." });
        if (m === "GET") return serveFile(res, file);
        if (m === "PUT") {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, await readBody(req, 50_000_000));
          return send(res, 200, { ok: true });
        }
        if (m === "DELETE") {
          fs.rmSync(file, { force: true });
          return send(res, 200, { ok: true });
        }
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
    if (parts[0] === "inbound") {
      if (parts[1] === "config" && m === "POST") return send(res, 200, await inbound.configure(JSON.parse((await readBody(req)).toString("utf8") || "{}")));
      if (parts[1] === "status") return send(res, 200, inbound.status());
      if (parts[1] === "next") return send(res, 200, (await inbound.next()) ?? { idle: true });
      if (parts[1] === "reply" && m === "POST") {
        const b = JSON.parse((await readBody(req, 5_000_000)).toString("utf8") || "{}");
        return send(res, 200, { ok: inbound.reply(String(b.id), Number(b.status) || 200, b.body ?? {}) });
      }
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
    // games shared with linked SEASIDEs: the links, offering one, and answering an offer (see gameLinks.mjs)
    if (parts[0] === "game-links") {
      try {
        if (m === "GET") return send(res, 200, { links: gameLinks.list(), servers: peers.list() });
        const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
        if (b.op === "offer") return send(res, 200, await gameLinks.offer(b));
        if (b.op === "accept") return send(res, 200, await gameLinks.accept(String(b.id || "")));
        if (b.op === "decline") return send(res, 200, await gameLinks.decline(String(b.id || "")));
        if (b.op === "close") return send(res, 200, await gameLinks.close(String(b.id || "")));
        return send(res, 400, { error: "Which change?" });
      } catch (e) {
        return send(res, e?.status || 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    // a game's realtime channel, across this SEASIDE's devices and any linked SEASIDE playing it
    if (parts[0] === "rt" && parts[1]) {
      const scope = decodeURIComponent(parts[1]);
      if (parts[2] === "events" && m === "GET") return void gameLinks.listen(scope, String(url.searchParams.get("page") || ""), res);
      if (m === "POST") {
        const b = JSON.parse((await readBody(req, 8_000_000)).toString("utf8") || "{}");
        gameLinks.realtime(scope, String(b.page || ""), b.msgs);
        return send(res, 200, { ok: true });
      }
    }
    // every saved game, with its app when known; and noting which app a game belongs to
    if (parts[0] === "state" && !parts[1] && m === "GET") return send(res, 200, L.listScopes());
    if (parts[0] === "state-app" && m === "POST") {
      const b = JSON.parse((await readBody(req, 10_000)).toString("utf8") || "{}");
      return send(res, 200, { ok: L.noteScopeApp(b.scope, b.app) });
    }
    if (parts[0] === "state" && parts[1]) {
      const scope = parts[1];
      if (m === "GET") return send(res, 200, L.readUpdates(scope, Number(url.searchParams.get("since") || 0)));
      if (m === "POST") {
        const entry = JSON.parse((await readBody(req, 2_000_000)).toString("utf8"));
        // a game linked from another SEASIDE: the move goes to its host, and comes back in the host's order
        if (gameLinks.guestLink(scope)) {
          try {
            return send(res, 200, await gameLinks.sendAsGuest(scope, entry));
          } catch (e) {
            return send(res, 502, { error: e instanceof Error ? e.message : String(e) });
          }
        }
        return send(res, 200, L.appendUpdate(scope, entry));
      }
      if (m === "DELETE") {
        L.clearUpdates(scope);
        return send(res, 200, { ok: true });
      }
    }
    return send(res, 404, { error: "Unknown request." });
  }

  /** Apps and games, on the app origin only. */
  function run(req, res, url) {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "run") {
      const [, id, ...rest] = parts;
      const rel = decodeURIComponent(rest.join("/")) || "index.html";
      const L = library();
      const pkg = L.get(id);
      if (!pkg) return send(res, 404, "Not found", "text/plain");
      res.setHeader("Content-Security-Policy", XDC_CSP);
      if (rel === "webxdc.js") return send(res, 200, "/* webxdc is provided by PDA SEASIDE */", MIME.js);
      const q = url.searchParams;
      const inject = rel.endsWith(".html") || rel.endsWith(".htm")
        ? webxdcScript({ scope: q.get("scope") || pkg.appKey, addr: q.get("addr") || "you", name: q.get("name") || "You", lan: lan(), app: pkg.appKey })
        : "";
      return serveFile(res, L.fileOf(id, rel), inject);
    }
    // a game's adapter for characters' seats (public/game-adapters/<app>.js): served from the apps' own address
    if (parts[0] === "game-adapters" && parts[1]) {
      const file = path.resolve(publicDir, "game-adapters", path.basename(decodeURIComponent(parts[1])));
      if (!file.endsWith(".js") || !fs.existsSync(file)) return send(res, 404, "", "text/plain");
      return serveFile(res, file);
    }
    if (parts[0] === "games") {
      const rel = decodeURIComponent(parts.join("/"));
      const file = path.resolve(publicDir, rel);
      if (!file.startsWith(path.join(publicDir, "games"))) return send(res, 403, "", "text/plain");
      return serveFile(res, file, /\.html?$/i.test(file) ? helperScript() : "");
    }
    return null;
  }

  /**
   * True when another website (or another local page) sent the request. Browsers mark every request
   * with where it came from; only the desktop's own page may use /api, so a site open in another tab
   * can't move files or start requests through it.
   */
  function fromElsewhere(req) {
    const site = String(req.headers["sec-fetch-site"] || "");
    if (site && site !== "same-origin" && site !== "none") return true;
    const origin = req.headers.origin;
    if (!origin) return false;
    try {
      return new URL(origin).host !== String(req.headers.host || "");
    } catch {
      return true;
    }
  }

  /** The full browser's pictures as binary (wsframes.mjs): the desktop's own page only, as with /api. Other
   *  upgrades (Vite's own live reload) are left alone. */
  function pictureSocket(req, socket) {
    const where = new URL(req.url || "/", "http://x").pathname;
    // Luanti in the browser: its game traffic, name lookups and web fetches, relayed (luantiRelay.mjs)
    if (where === "/api/luanti/relay") {
      if (fromElsewhere(req)) return void socket.destroy();
      const conn = openDuplex(req, socket);
      return void (conn ? luantiRelay.attach(conn) : socket.destroy());
    }
    // PADS's live wire: the desktop's own page only, as with /api
    if (where === "/api/pads/ws") {
      if (fromElsewhere(req)) return void socket.destroy();
      const q = new URL(req.url || "/", "http://x").searchParams;
      const conn = openDuplex(req, socket);
      return void (conn ? padsWire.attach(conn, { account: q.get("account") || "", device: q.get("device") || "" }) : socket.destroy());
    }
    // a real terminal's window: same rules as its routes
    if (where === "/api/terminal/ws") {
      if (fromElsewhere(req) || (!onThisPc(req) && !viaTailnet(req))) return void socket.destroy();
      const conn = openDuplex(req, socket);
      return void (conn ? terminals.attach(new URL(req.url || "/", "http://x").searchParams.get("id") || "", conn) : socket.destroy());
    }
    if (where !== "/api/engine/ws") return;
    if (fromElsewhere(req)) return void socket.destroy();
    deskPorts.add(socket.localPort);
    if (acceptSocket(req, socket)) engine.attachSocket(socket);
    else socket.destroy();
  }

  async function handle(req, res, next) {
    const url = new URL(req.url || "/", "http://x");
    try {
      // the Mac's engines in one line: curl -sL <this address>/mac | bash (scripts from this project, nothing else)
      const MAC = { "/mac": "mac-setup.sh", "/mac/mlx-music-bridge.py": "mlx-music-bridge.py", "/mac/mac-autostart.sh": "mac-autostart.sh" };
      // the Mac setup sends its output here, so problems can be read on this computer (kept in the data folder)
      if (url.pathname === "/mac/report" && req.method === "POST") {
        const body = await readBody(req, 4_000_000);
        const dir = path.join(dataDir, "mac-reports");
        fs.mkdirSync(dir, { recursive: true });
        const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(url.searchParams.get("name") || "report").replace(/[^\w-]+/g, "_").slice(0, 40)}.txt`;
        fs.writeFileSync(path.join(dir, name), body);
        // where the Mac is, so its engines can be added without typing the address
        const from = String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
        if (from && !/^(127\.|::1$)/.test(from)) fs.writeFileSync(path.join(dataDir, "mac.json"), JSON.stringify({ address: from, at: Date.now(), audioPort: 15666, musicPort: 11235 }));
        return send(res, 200, `Sent to the desktop (${name}).\n`, "text/plain; charset=utf-8");
      }
      // Draw Things' models: GET is the little script run on the Mac, POST is what it sends back (names only)
      if (url.pathname === "/mac/dt-models") {
        if (req.method === "POST") {
          const found = parseDtModels((await readBody(req, 500_000)).toString("utf8"));
          if (!found.length) return send(res, 400, "No models were found in that folder, so nothing changed.\n", "text/plain; charset=utf-8");
          fs.writeFileSync(path.join(dataDir, "draw-things-models.json"), JSON.stringify(found));
          return send(res, 200, `PDA SEASIDE now knows ${found.length} Draw Things model${found.length === 1 ? "" : "s"}.\n`, "text/plain; charset=utf-8");
        }
        const script = fs.readFileSync(path.join(root, "scripts", "mac-dt-models.sh"), "utf8").replace(/\r\n/g, "\n");
        const origin = `${String(req.headers["x-forwarded-proto"] || "http").split(",")[0]}://${String(req.headers.host || "").replace(/[^\w.:\[\]-]/g, "")}`;
        return send(res, 200, script.replaceAll("__DESKTOP__", origin), "text/plain; charset=utf-8");
      }
      if (MAC[url.pathname] && req.method === "GET") {
        // Unix line endings whatever this computer's copy has (bash on the Mac stops at a stray \r)
        let text = fs.readFileSync(path.join(root, "scripts", MAC[url.pathname]), "utf8").replace(/\r\n/g, "\n");
        if (url.pathname === "/mac") text = text.replace("__DESKTOP__", `${String(req.headers["x-forwarded-proto"] || "http").split(",")[0]}://${String(req.headers.host || "")}`);
        return send(res, 200, text, "text/plain; charset=utf-8");
      }
      // a plain page with no scripts: can this device reach the desktop at all? (for phones that can't open it)
      if (url.pathname === "/hello") {
        const ua = String(req.headers["user-agent"] || "").replace(/</g, "&lt;");
        const from = String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
        return send(res, 200, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="font:17px system-ui;padding:24px;background:#0b0912;color:#eee"><h2>This device reaches PDA SEASIDE.</h2><p>If the desktop itself doesn't open here, it's the browser: update it, or try another.</p><p style="opacity:.7;font-size:14px">From ${from}<br>${ua}</p><p><a style="color:#b48cff" href="/">Open the desktop</a></p></body>`, "text/html; charset=utf-8");
      }
      // the hidden Vector host's bridge (this computer only, with its run's token; see vectorHost.mjs)
      if (url.pathname === "/vh-bridge/next" || url.pathname === "/vh-bridge/reply") return void (await vectorHost().bridge(req, res, url, readBody));
      // linked SEASIDE servers asking this one (with their token; joining with an invite code made here)
      // Luanti in the browser: SEASIDE's play page and the build's own files, cross-origin isolated
      if (url.pathname.startsWith("/luanti-web/")) return void luantiWeb.serve(req, res, url, send);
      if (url.pathname.startsWith("/pads-peer/")) {
        deskPorts.add(req.socket.localPort);
        if (await gameLinks.handle(req, res, url, { readBody, send })) return;
        if (await padsLink.handle(req, res, url, { readBody, send })) return;
      }
      // paired Classic pages (other origins, with their pairing token): hello, and the relay
      if (url.pathname === "/paired/hello" || url.pathname === "/paired/relay") {
        pairedCors(req, res);
        if (req.method === "OPTIONS") return (res.statusCode = 204), void res.end();
        deskPorts.add(req.socket.localPort);
        const who = pairs.check(req);
        if (!who) return send(res, 401, { error: "This page isn't paired with the desktop, or its pairing was removed. Pair it again from the desktop: Settings → Classic." });
        if (url.pathname === "/paired/hello") return send(res, 200, { ok: true, desktop: "PDA SEASIDE", pairing: who.name });
        if (req.method !== "POST") return send(res, 405, { error: "POST a request for the relay." });
        return void (await relay(req, res, JSON.parse((await readBody(req, 60_000_000)).toString("utf8") || "{}"), notTheDesktop(req)));
      }
      // Vector's own interface, for its window in the desktop (on the desktop's address: it uses the API)
      if (url.pathname.startsWith("/vector-app/") && (!isAppHost(req) || lan())) {
        const rel = decodeURIComponent(url.pathname.slice("/vector-app/".length));
        if (rel === "__pda/shim.js") return send(res, 200, fs.readFileSync(path.join(root, "vector-host", "shim.js"), "utf8"), "text/javascript; charset=utf-8");
        const f = vectorHost().uiFile(rel);
        if (!f) return send(res, 404, "Vector's interface isn't built here yet.", "text/plain");
        if (f.file) return serveFile(res, f.file);
        return send(res, 200, f.text, MIME[f.ext]);
      }
      if (url.pathname.startsWith("/api/")) {
        if (isAppHost(req) && !lan()) return send(res, 403, { error: "Not available to apps." });
        // (a character's link to a big file is clicked from Discord, Vector or anywhere: the ticket in it is the
        // permission, for that one file, for a day, and fetching it changes nothing)
        const ticketLink = req.method === "GET" && url.pathname.startsWith("/api/library/get/");
        if (fromElsewhere(req) && !ticketLink) return send(res, 403, { error: "Only the desktop's own page can use this." });
        return await api(req, res, url);
      }
      // AICord's sign-in sends the browser back here (a top-level visit from aicordapp.com, so not under /api;
      // it's only accepted with the state this desktop made)
      if (url.pathname === "/oauth/aicord/callback" && !isAppHost(req)) return send(res, 200, await aicordAuth.callback(url), "text/html; charset=utf-8");
      // Classic pages, with the relay hook added as they're served (the files themselves stay as built)
      if (/^\/classic\/[^/]+\.html$/.test(url.pathname) && !isAppHost(req)) {
        const file = path.resolve(publicDir, url.pathname.slice(1));
        if (file.startsWith(path.join(publicDir, "classic")) && fs.existsSync(file)) return serveFile(res, file, classicRelayScript());
      }
      // web pages for the Browser, on the apps' address (and in a sandboxed frame there)
      // (when shared on the network there's no separate apps' address; the page's own sandbox policy still holds)
      if (url.pathname === "/browse" && (isAppHost(req) || lan() || viaTailnet(req))) return void (await browser.serve(req, res, url));
      // An app built to sit at the root of its own address (Vite's "/assets/…", as most Vector apps are) asks for root
      // paths. Here every app shares one address under /run/<id>/, so those come from the app whose page asked (its
      // Referer), and only ever from that app's own files; anything else on the apps' address stays as it was.
      // the few things a few Mini Apps are made to fetch (appNet.mjs: the Learning Lab's courses), for those apps alone
      if (isAppHost(req) && url.pathname === "/app-net/fetch" && req.method === "GET") {
        const pkg = library().get(AN.askingPkg(req.headers.referer));
        try {
          const r = await AN.fetchFor(pkg?.appKey, String(url.searchParams.get("url") || ""));
          return void send(res, r.status, r.text, "text/plain; charset=utf-8");
        } catch (e) {
          return void send(res, 502, e instanceof Error ? e.message : String(e), "text/plain; charset=utf-8");
        }
      }
      // an app's voice through SEASIDE's own voices (omargVoices.mjs), for the apps given a voice (the Learning Lab's
      // Lilith): the line comes back as WAV; which voice is the app's setting in voices/app-voices.json
      if (isAppHost(req) && url.pathname === "/app-voice/speak" && req.method === "POST") {
        const pkg = library().get(AN.askingPkg(req.headers.referer));
        const voiceFor = OV.appVoice(path.join(dataDir, "voices"), pkg?.appKey);
        if (!voiceFor) return void send(res, 403, { error: "This app has no voice." });
        voices ??= OV.createVoices(path.join(dataDir, "voices"));
        try {
          const b = JSON.parse((await readBody(req, 50_000)).toString("utf8") || "{}");
          const audio = await voices.speak({ input: b.text, voice: voiceFor, speed: b.rate });
          res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audio.length });
          return void res.end(audio);
        } catch (e) {
          return void send(res, e?.status || 500, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      // a game's adapter for characters' seats is SEASIDE's own, not the app's: served before an app's root paths
      if (isAppHost(req) && url.pathname.startsWith("/game-adapters/")) {
        if (run(req, res, url) !== null) return;
      }
      if (isAppHost(req) && !url.pathname.startsWith("/run/") && !url.pathname.startsWith("/games/") && !url.pathname.startsWith("/game-adapters/") && url.pathname !== "/browse") {
        // the folder the asking page lives in: "/run/<id>/", or a built-in game's "/games/<set>/<slug>/"
        let home = "";
        try {
          const from = new URL(String(req.headers.referer || "")).pathname;
          const app = /^\/run\/([^/]+)\//.exec(from);
          const game = /^\/games\/([^/]+)\/([^/]+)\//.exec(from);
          home = app ? `/run/${app[1]}/` : game ? `/games/${game[1]}/${game[2]}/` : "";
        } catch {
          /* no page, or not an address */
        }
        if (home && run(req, res, new URL(home + url.pathname.slice(1) + url.search, url)) !== null) return;
      }
      if (url.pathname.startsWith("/run/") || (url.pathname.startsWith("/games/") && isAppHost(req))) {
        if (isDeskHost(req) && !lan()) return send(res, 403, "Apps run on their own address.", "text/plain");
        if (run(req, res, url) !== null) return;
      }
    } catch (e) {
      return send(res, 500, { error: e instanceof Error ? e.message : String(e) });
    }
    next();
  }

  return {
    name: "pandora-desk-server",
    configResolved(config) {
      root = config.root;
      let saved = "";
      try {
        saved = JSON.parse(fs.readFileSync(configFile(), "utf8")).dataDir || "";
      } catch {
        saved = "";
      }
      // a folder saved on another kind of computer (a Windows D:\... copied over to a Mac) means nothing here: use the default
      if (process.platform !== "win32" && /^[a-zA-Z]:[\\/]/.test(saved)) {
        console.warn(`[pandora] The saved data folder ${saved} is a Windows path; using ./data instead (choose another in Settings).`);
        saved = "";
      }
      dataDir = path.resolve(process.env.PDD_DATA || saved || path.join(root, "data"));
      publicDir = config.publicDir || path.join(root, "public");
    },
    configureServer(server) {
      server.httpServer?.on("upgrade", pictureSocket);
      // the full browser closes with the desktop, so its profile is free next time
      server.httpServer?.once("close", () => (void engine.close(), stdio.closeAll(), inbound.close()));
      // (a listener here replaces Node's own exit on Ctrl+C, so it exits itself once the engine is closed)
      for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => (stdio.closeAll(), void Promise.resolve(engine.close()).finally(() => process.exit(130))));
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.httpServer?.on("upgrade", pictureSocket);
      server.middlewares.use(handle);
    },
  };
}
