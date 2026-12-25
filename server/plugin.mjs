// The desktop's local server, mounted into Vite (dev and preview).
//   http://localhost:PORT      the desktop, plus /api for the library and shared game state
//   http://127.0.0.1:PORT      apps and games, on their own origin so they can't read the desktop's keys
//
// This file is the wiring: it makes the server's parts (music, theater, files, …), builds the shared context every
// route is handed, and answers each request by asking the route files in server/routes/ (see routes/index.mjs for
// where each /api group lives). Replies, bodies and file serving are in respond.mjs; the route table, served at
// GET /api/, is in routes.mjs.

import fs from "node:fs";
import path from "node:path";
import * as AN from "./appNet.mjs";
import * as OV from "./omargVoices.mjs";
import { createLibrary } from "./xdc.mjs";
import { classicRelayScript } from "./inject.mjs";
import { inbound } from "./inbound.mjs";
import { relay } from "./relay.mjs";
import { createMusic } from "./music.mjs";
import { createLibrary as createLinked } from "./library.mjs";
import { createCreative } from "./creative.mjs";
import { createBrowser } from "./browse.mjs";
import { createVector } from "./vector.mjs";
import { createVectorHost } from "./vectorHost.mjs";
import { createFiles } from "./files.mjs";
import { createDevShare } from "./devshare.mjs";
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
import { createStudioVideo } from "./studioVideo.mjs";
import { KID_HEADER, kidClosed } from "./kidGuard.mjs";
import { createTheater } from "./theater.mjs";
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
import { createMediaShare } from "./mediaShare.mjs";
import { createEngineStream } from "./engineStream.mjs";
import os from "node:os";
import dns from "node:dns";
import * as aicordAuth from "./oauth.mjs";
import { createHomeLink } from "./homeLink.mjs";
import { createWatch } from "./watch.mjs";
import { routeIndex } from "./routes.mjs";
import { MIME, NEXT, readBody, send, serveFile } from "./respond.mjs";
import { API_ROUTES, hearthOutside, macOutside, mediaOutside, run } from "./routes/index.mjs";
import { createHearthMount } from "./hearthMount.mjs";

export function deskServer() {
  let root = process.cwd();
  let dataDir = "";
  let voiceEngine = null; // SEASIDE's own voices (omargVoices.mjs), made when first asked for
  let publicDir = "";
  let lib;
  let mus;
  const music = () => (mus ??= createMusic(dataDir));
  let sf;
  // songs fetched by this server straight from a song engine into the library (songFetch.mjs)
  // the shared media folder (mediaShare.mjs): made songs are copied into its Music/Made too
  const mediaShare = createMediaShare({ dataDir: () => dataDir });
  const songFetch = () => (sf ??= createSongFetch({ dir: () => music().ownDir(), onSaved: (file) => mediaShare.copyIn(file, "Music/Made") }));
  // songs played straight from a song engine, not copied (engineStream.mjs)
  const engineStream = createEngineStream();
  let crt;
  const creative = () => (crt ??= createCreative(() => dataDir));
  const browser = createBrowser();
  let vec;
  const vector = () => (vec ??= createVector(() => dataDir));
  let vh;
  const vectorHost = () => (vh ??= createVectorHost(() => dataDir));
  // keeping watch over Pandora's Atelier: its beats come in on /watch/beat (this computer only), the desktop reads /api/watch/status
  const watch = createWatch(() => dataDir);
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
  // ngit-reader: Nostr-hosted git repos read through an MCP server (see ngit.mjs, routes/ngit.mjs)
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
  // HEARTH, Pandora's disk-native Atelier home, at /hearth/* when set up (server/hearthMount.mjs). SEASIDE vouches only
  // for its own desk page on this computer: not the apps' address, not a page in toddler mode, not another program.
  const hearth = createHearthMount({
    readConfig,
    trust: (req) => (onThisPc(req) && !isAppHost(req) && fromOwnPage(req) && !req.headers[KID_HEADER] ? "owner" : null),
  });

  // what every route in server/routes/ is handed: the server's parts, the data folder, and who is asking
  const ctx = {
    get dataDir() {
      return dataDir;
    },
    get publicDir() {
      return publicDir;
    },
    get root() {
      return root;
    },
    /** A new data folder (/api/storage): the apps' library is opened afresh from it. */
    setDataDir: (dir) => {
      dataDir = dir;
      lib = undefined;
    },
    voices: () => (voiceEngine ??= OV.createVoices(path.join(dataDir, "voices"))),
    studioVideo,
    modules,
    terminals,
    bodies,
    homeLink,
    residentKeys,
    stdio,
    ngit,
    vecmem,
    creative,
    vaultFile,
    vaultDir,
    whereReply,
    vector,
    vectorHost,
    library,
    engine,
    ungoogled,
    downloads,
    deskPorts,
    readConfig,
    writeConfig,
    travel,
    devices,
    withDevices,
    padsLink,
    peers,
    pads,
    addressesOf,
    lan,
    pairs,
    theater,
    jellyfin,
    files,
    linked,
    browser,
    music,
    engineStream,
    songFetch,
    mediaShare,
    luanti,
    luantiWeb,
    lanWatch,
    desk,
    heart,
    beats,
    memory,
    gameLinks,
    watch,
    onThisPc,
    viaTailnet,
    fromOwnPage,
    PAGES_ONLY,
    hearth,
  };

  async function api(req, res, url) {
    const parts = url.pathname.split("/").filter(Boolean).slice(1); // after "api"
    const m = req.method;
    library(); // the apps' library is ready from the first request on
    // a page in toddler mode: some things are refused outright, more in the route files where they're about particular things
    const kid = Boolean(req.headers[KID_HEADER]);
    if (kid && kidClosed(parts)) return send(res, 403, { error: kidClosed(parts) });
    // the route table (server/routes.mjs): every /api group, its module and its kind
    if (!parts.length && m === "GET") return send(res, 200, routeIndex());
    // each feature's routes (server/routes/): the first file whose group this is answers
    for (const route of API_ROUTES) {
      const out = await route.handle(ctx, req, res, url, parts);
      if (out !== NEXT) return out;
    }
    return send(res, 404, { error: "Unknown request." });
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
      // the Mac's one-line setup, its report, and its Draw Things models (routes/mac.mjs)
      if ((await macOutside(ctx, req, res, url)) !== NEXT) return;
      // SEASIDE as the share source: the shared media folder at /media/ for other devices (routes/mediaShare.mjs)
      if ((await mediaOutside(ctx, req, res, url)) !== NEXT) return;
      // HEARTH at /hearth/*: its own handler, its own keys (routes/hearth.mjs)
      if ((await hearthOutside(ctx, req, res, url)) !== NEXT) return;
      // a plain page with no scripts: can this device reach the desktop at all? (for phones that can't open it)
      if (url.pathname === "/hello") {
        const ua = String(req.headers["user-agent"] || "").replace(/</g, "&lt;");
        const from = String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
        return send(res, 200, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body style="font:17px system-ui;padding:24px;background:#0b0912;color:#eee"><h2>This device reaches PDA SEASIDE.</h2><p>If the desktop itself doesn't open here, it's the browser: update it, or try another.</p><p style="opacity:.7;font-size:14px">From ${from}<br>${ua}</p><p><a style="color:#b48cff" href="/">Open the desktop</a></p></body>`, "text/html; charset=utf-8");
      }
      if (url.pathname === "/watch/beat") return void (await watch.beat(req, res, readBody, send));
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
        const voices = ctx.voices();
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
        if (run(ctx, req, res, url) !== null) return;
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
        if (home && run(ctx, req, res, new URL(home + url.pathname.slice(1) + url.search, url)) !== null) return;
      }
      if (url.pathname.startsWith("/run/") || (url.pathname.startsWith("/games/") && isAppHost(req))) {
        if (isDeskHost(req) && !lan()) return send(res, 403, "Apps run on their own address.", "text/plain");
        if (run(ctx, req, res, url) !== null) return;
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
      // Vector was running when this server reloaded (a server file changed, or an update): the reload stopped it
      // (vectorHost.mjs), so start it again instead of leaving it off until someone opens its window
      const vhPort = globalThis.__pddVectorHostPort;
      if (vhPort) setTimeout(() => { try { vectorHost().start(vhPort, true); } catch (e) { console.warn("[pandora] Vector didn't start again:", e?.message || e); } }, 300);
    },
    configurePreviewServer(server) {
      server.httpServer?.on("upgrade", pictureSocket);
      server.middlewares.use(handle);
    },
  };
}