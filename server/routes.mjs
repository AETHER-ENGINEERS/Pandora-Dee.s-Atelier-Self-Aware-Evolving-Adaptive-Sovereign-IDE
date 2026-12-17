// SEASIDE's routes, in one table: every /api group the desktop's server answers, which module does the work, which
// route file answers it, and what kind of route it is. `GET /api/` returns this table as JSON, so a tool or a branch
// can find an endpoint without reading the server (Pandora Dee's request, 2026-12-15). server/routes.test.mjs checks
// that every group answered in server/plugin.mjs or server/routes/*.mjs has a row here naming the file that answers
// it, and that every module named here exists, so the table stays true as routes are added.
//
// module  the file that does the work (music.mjs, theater.mjs, …)
// routes  the file that answers the request (server/routes/<feature>.mjs; see server/routes/index.mjs)
//
// kind:
//   local   answered from this computer (files, settings, state)
//   proxy   the server makes the request to another machine and hands back the answer
//   stream  a long-lived answer: a media stream, Range passthrough, or a WebSocket
//   relay   the general relay: the page names any address and the server fetches it (how picture and song engines
//           on the Mac are reached)

export const ROUTE_TABLE = [
  { path: "/api/", methods: ["GET"], module: "server/routes.mjs", routes: "server/routes.mjs", kind: "local", about: "This table." },
  { path: "/api/relay", methods: ["POST"], module: "server/relay.mjs", routes: "server/routes/relay.mjs", kind: "relay", about: "Fetch any address for the page, past CORS: body { url, method, headers, body, timeout }. The answer streams back, with the real status and headers in X-Relay-Status / X-Relay-Headers. Picture and song engines (Draw Things, ComfyUI, the Mac's music bridge, mlx-serve, ACE-Step, OpenAI-style APIs) are all reached this way, from src/lib/media.ts through src/lib/outbound.ts." },
  { path: "/api/relay/programs", methods: ["GET"], module: "server/programs.mjs", routes: "server/routes/relay.mjs", kind: "local", about: "Which ways the relay can send (Node, cURL, Python)." },
  { path: "/api/music/library", methods: ["GET"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "The music library." },
  { path: "/api/music/shared", methods: ["GET"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "Libraries shared by other devices." },
  { path: "/api/music/scan", methods: ["POST"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "Scan the music folders." },
  { path: "/api/music/file", methods: ["GET"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "stream", about: "A song's audio (?id=), with Range." },
  { path: "/api/music/cover", methods: ["GET"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "A song's cover (?id=)." },
  { path: "/api/music/info", methods: ["GET"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "A song's tags and properties." },
  { path: "/api/music/radio", methods: ["GET"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "stream", about: "An internet radio station, relayed (?url=)." },
  { path: "/api/music/rename", methods: ["POST"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "Rename a song." },
  { path: "/api/music/upload", methods: ["POST"], module: "server/music.mjs", routes: "server/routes/music.mjs", kind: "local", about: "Add songs to the library." },
  { path: "/api/music/engine-link", methods: ["POST"], module: "server/engineStream.mjs", routes: "server/routes/music.mjs", kind: "local", about: "Register a song kept on a song engine (body { url, headers }) so the player can play it from there; answers an id." },
  { path: "/api/music/engine-song/:id", methods: ["GET"], module: "server/engineStream.mjs", routes: "server/routes/music.mjs", kind: "stream", about: "Play a registered engine song: proxied from the engine with Range passthrough." },
  { path: "/api/music/fetch-song", methods: ["POST", "GET", "DELETE"], module: "server/songFetch.mjs", routes: "server/routes/music.mjs", kind: "proxy", about: "Make or fetch a song on a song engine and write it into the library, held by the server so a reload doesn't lose it. POST { url, headers, body, title, making } starts it (answers an id); GET /:id reports progress; DELETE /:id stops it." },
  { path: "/api/canvas", methods: ["GET", "POST"], module: "server/canvasHold.mjs", routes: "server/routes/canvas.mjs", kind: "local", about: "Draw Things' canvas question: a picture on Draw Things waits until the person at the desktop says its canvas is ready. POST ask { engine, prompt, who, count } → { id }; GET ask?id= → { state: waiting | go | stop | gone }; GET waiting; POST answer { id, answer: go | stop }. Draw Things' API has no canvas controls, so the person places the canvas in Draw Things." },
  { path: "/api/hearth", methods: ["GET"], module: "server/hearthMount.mjs", routes: "server/routes/hearth.mjs", kind: "local", about: "Whether HEARTH is set up here: { mounted, at, version, dir, root, error } (SEASIDE's own pages only)." },
  { path: "/api/media-share", methods: ["GET", "POST", "PUT"], module: "server/mediaShare.mjs", routes: "server/routes/mediaShare.mjs", kind: "local", about: "The shared media folder: pictures, music and video in one folder other devices and media players open too. Either an SMB share on the Mac, used where it is, or a folder served from this PC. GET: where it is, whether it opens, the Mac's File Sharing steps; POST { mode: mac | pc | off, path } (this computer only); PUT file?path=Pictures/Made/<album>/<file> saves a made picture there too. POST takes writes: true for SEASIDE serving it (other devices may change files)." },
  { path: "/api/mac", methods: ["GET"], module: "server/routes/mac.mjs", routes: "server/routes/mac.mjs", kind: "local", about: "Where the Mac was last seen (its address, and the ports for audio and the music bridge), from the Mac's setup report." },
  { path: "/api/mac/dt-models", methods: ["GET"], module: "server/dtModels.mjs", routes: "server/routes/mac.mjs", kind: "local", about: "Draw Things models the Mac reported (names and files)." },
  { path: "/api/voices/v1", methods: ["GET", "POST"], module: "server/omargVoices.mjs", routes: "server/routes/voices.mjs", kind: "local", about: "SEASIDE's own voices (sherpa-onnx), OpenAI-shaped: /v1/audio/speech and friends." },
  { path: "/api/voice-sample", methods: ["GET", "PUT", "DELETE"], module: "server/routes/voices.mjs", routes: "server/routes/voices.mjs", kind: "local", about: "A character's voice sample, for engines that clone voices." },
  { path: "/api/avatar", methods: ["GET", "PUT"], module: "server/avatars.mjs", routes: "server/routes/characters.mjs", kind: "local", about: "A character's avatar files." },
  { path: "/api/letter-studio", methods: ["GET", "POST"], module: "server/studioVideo.mjs", routes: "server/routes/studio.mjs", kind: "local", about: "Letter Studio and the Animation Studio: letters.js, cast.js, and saving videos." },
  { path: "/api/modules", methods: ["GET", "POST"], module: "server/modules.mjs", routes: "server/routes/modules.mjs", kind: "local", about: "Modules: installed, look, install." },
  { path: "/api/terminal", methods: ["POST", "GET"], module: "server/terminal.mjs", routes: "server/routes/terminal.mjs", kind: "stream", about: "The real terminal: open, separate, close, SSH host keys." },
  { path: "/api/ssh", methods: ["POST"], module: "server/ssh.mjs", routes: "server/routes/terminal.mjs", kind: "proxy", about: "SSH commands to a known host." },
  { path: "/api/bodies", methods: ["GET", "POST"], module: "server/bodies.mjs", routes: "server/routes/characters.mjs", kind: "local", about: "Characters' body folders on disk." },
  { path: "/api/home-link", methods: ["POST"], module: "server/homeLink.mjs", routes: "server/routes/characters.mjs", kind: "proxy", about: "A character whose home is a host: pair, unlink, and her turn answered at home." },
  { path: "/api/resident-keys", methods: ["GET", "POST"], module: "server/residentKeys.mjs", routes: "server/routes/characters.mjs", kind: "local", about: "Each character's own keys (names only to the page; values stay sealed)." },
  { path: "/api/mcp-stdio", methods: ["POST"], module: "server/mcpstdio.mjs", routes: "server/routes/mcp.mjs", kind: "local", about: "MCP servers that are programs: start, stop, status, allow, rpc." },
  { path: "/api/ngit", methods: ["GET", "POST"], module: "server/ngit.mjs", routes: "server/routes/ngit.mjs", kind: "local", about: "ngit-reader, Nostr-hosted git repos (NIP-34) through an MCP server: tools, config, call. Opt-in: ngitReader in pdd.config.json." },
  { path: "/api/vecmem", methods: ["POST"], module: "server/vecmem.mjs", routes: "server/routes/characters.mjs", kind: "local", about: "Characters' vector memory." },
  { path: "/api/memory", methods: ["GET", "POST"], module: "server/memory.mjs", routes: "server/routes/system.mjs", kind: "local", about: "Memory options for this computer." },
  { path: "/api/oauth/aicord", methods: ["GET", "POST"], module: "server/oauth.mjs", routes: "server/routes/signin.mjs", kind: "proxy", about: "AICord sign-in (OAuth with PKCE)." },
  { path: "/api/create", methods: ["GET", "POST"], module: "server/creative.mjs", routes: "server/routes/create.mjs", kind: "local", about: "Creative apps: list, install, remove, open." },
  { path: "/api/vault", methods: ["GET", "PUT", "POST", "DELETE"], module: "server/files.mjs", routes: "server/routes/vault.mjs", kind: "local", about: "Characters' vaults: raw, where, file, tree, notes, move, mkdir, trash, rmdir, list." },
  { path: "/api/files", methods: ["GET", "PUT", "POST"], module: "server/files.mjs", routes: "server/routes/files.mjs", kind: "local", about: "Explorer: list, raw, stat, places, trash, upload, mkdir, unzip, move, restore, share, import-xdc." },
  { path: "/api/folders", methods: ["GET"], module: "server/files.mjs", routes: "server/routes/files.mjs", kind: "local", about: "Folder picker." },
  { path: "/api/library", methods: ["GET", "POST"], module: "server/library.mjs", routes: "server/routes/library.mjs", kind: "local", about: "Characters' libraries (fserve): get, links, shelves, find, catalog, read, search, serve, fetch." },
  { path: "/api/theater", methods: ["GET", "POST"], module: "server/theater.mjs", routes: "server/routes/theater.mjs", kind: "stream", about: "The Theatre: list, device, folders, thumbnails, shelves, playlists, collections; Jellyfin through /api/theater/jellyfin (server/jellyfin.mjs, proxy)." },
  { path: "/api/vector", methods: ["GET", "POST"], module: "server/routes/vector.mjs", routes: "server/routes/vector.mjs", kind: "proxy", about: "Vector bridge: status, start, stop, call, file, attachment, open-app." },
  { path: "/api/vector-host", methods: ["GET", "POST"], module: "server/vectorHost.mjs", routes: "server/routes/vector.mjs", kind: "stream", about: "Vector's own app in the desktop: status, events, assets, import-xdc, upload, invoke." },
  { path: "/api/engine", methods: ["GET", "POST"], module: "server/engine.mjs", routes: "server/routes/engine.mjs", kind: "stream", about: "The desktop's built-in browser engine (Chromium): status, choose, download, and the screencast stream. (Picture and song engines go through /api/relay.)" },
  { path: "/api/browse", methods: ["GET"], module: "server/browse.mjs", routes: "server/routes/engine.mjs", kind: "local", about: "The browser's key for its own pages." },
  { path: "/api/travel", methods: ["GET", "POST"], module: "server/travel.mjs", routes: "server/routes/desk.mjs", kind: "local", about: "Travel state." },
  { path: "/api/devshare", methods: ["GET", "POST"], module: "server/devshare.mjs", routes: "server/routes/devices.mjs", kind: "stream", about: "Devices sharing their files and music with the desktop." },
  { path: "/api/pads", methods: ["GET", "POST"], module: "server/pads.mjs", routes: "server/routes/devices.mjs", kind: "local", about: "PADS: devices arranged like monitors (roster, servers, arrange, send)." },
  { path: "/api/pairs", methods: ["GET", "POST", "DELETE"], module: "server/pairs.mjs", routes: "server/routes/devices.mjs", kind: "local", about: "Pairings with Classic pages." },
  { path: "/api/luanti", methods: ["GET", "POST"], module: "server/luanti.mjs", routes: "server/routes/luanti.mjs", kind: "local", about: "Luanti: the public server, and the browser build." },
  { path: "/api/lan", methods: ["POST"], module: "server/lan.mjs", routes: "server/routes/devices.mjs", kind: "local", about: "Computers on the LAN: scan, label." },
  { path: "/api/desk", methods: ["GET", "POST"], module: "server/deskState.mjs", routes: "server/routes/desk.mjs", kind: "local", about: "The shared desk: SEASIDE's state, by section." },
  { path: "/api/state/:scope", methods: ["GET", "POST"], module: "server/xdc.mjs", routes: "server/routes/games.mjs", kind: "local", about: "A webxdc app's updates (its shared state), by scope (?since=)." },
  { path: "/api/state", methods: ["GET"], module: "server/xdc.mjs", routes: "server/routes/games.mjs", kind: "local", about: "Every saved game (its scope), with its app when known." },
  { path: "/api/state-app", methods: ["POST"], module: "server/xdc.mjs", routes: "server/routes/games.mjs", kind: "local", about: "Note which app a saved game belongs to: body { scope, app }." },
  { path: "/api/heart", methods: ["GET", "POST", "PUT"], module: "server/heart.mjs", routes: "server/routes/heart.mjs", kind: "local", about: "The heart: which page does the background work." },
  { path: "/api/heartbeat", methods: ["POST"], module: "server/heart.mjs", routes: "server/routes/heart.mjs", kind: "local", about: "Claim a character's heartbeat." },
  { path: "/api/storage", methods: ["POST"], module: "server/routes/system.mjs", routes: "server/routes/system.mjs", kind: "local", about: "Where the data folder is." },
  { path: "/api/info", methods: ["GET"], module: "server/routes/system.mjs", routes: "server/routes/system.mjs", kind: "local", about: "The data folder and the apps folder." },
  { path: "/api/xdc", methods: ["GET", "POST"], module: "server/xdc.mjs", routes: "server/routes/games.mjs", kind: "local", about: "Games & Apps (webxdc): list, install, files, updates." },
  { path: "/api/rt/:scope", methods: ["GET", "POST"], module: "server/gameLinks.mjs", routes: "server/routes/games.mjs", kind: "stream", about: "Realtime for shared games across linked SEASIDE servers (events, sends)." },
  { path: "/api/games/…", methods: ["GET"], module: "server/routes/run.mjs", routes: "server/routes/run.mjs", kind: "local", about: "The built-in games' files (public/games)." },
  { path: "/api/game-links", methods: ["GET", "POST"], module: "server/gameLinks.mjs", routes: "server/routes/games.mjs", kind: "proxy", about: "Games across linked SEASIDE servers." },
  { path: "/api/game-adapters/:file", methods: ["GET"], module: "server/routes/run.mjs", routes: "server/routes/run.mjs", kind: "local", about: "Game adapters (Vexel and others) for characters who play (public/game-adapters)." },
  { path: "/api/inbound", methods: ["GET", "POST"], module: "server/inbound.mjs", routes: "server/routes/inbound.mjs", kind: "local", about: "The inbound API for other programs: config, status, next, reply." },
  { path: "/api/run/:id/…", methods: ["GET"], module: "server/xdc.mjs", routes: "server/routes/run.mjs", kind: "local", about: "A webxdc app's own files, to run it (index.html unless named)." },
  { path: "/api/watch/status", methods: ["GET"], module: "server/watch.mjs", routes: "server/routes/system.mjs", kind: "local", about: "Keeping watch over Pandora's Atelier: the last beat, and anything to say." },
];

/** Routes outside /api: for other machines, other pages, and the Mac. */
export const OUTSIDE_TABLE = [
  { path: "/mac", methods: ["GET"], module: "scripts/mac-setup.sh", routes: "server/routes/mac.mjs", kind: "local", about: "The Mac's one-line setup: curl -sL <desktop>/mac | bash." },
  { path: "/mac/report", methods: ["POST"], module: "server/routes/mac.mjs", routes: "server/routes/mac.mjs", kind: "local", about: "The Mac setup's output, kept in the data folder; also records the Mac's address." },
  { path: "/mac/dt-models", methods: ["GET", "POST"], module: "server/dtModels.mjs", routes: "server/routes/mac.mjs", kind: "local", about: "GET: the script the Mac runs to list Draw Things models; POST: the list it sends back." },
  { path: "/media/", methods: ["GET", "HEAD", "PUT", "POST", "MOVE", "DELETE"], module: "server/mediaServe.mjs", routes: "server/routes/mediaShare.mjs", kind: "stream", about: "SEASIDE as the share source: the shared media folder served to other devices (when that's the chosen way). Folders are plain index pages (Kodi, VLC and browsers read them); files with Range. Read-only unless \"other devices may change files\" is on: then, inside Pictures, Music and Videos, PUT adds or saves a file, POST { rename | move } or MOVE (Destination) moves it, DELETE puts it in the folder's hidden .trash. Changes come only from this computer, the home network or the tailnet; from SEASIDE's own page or a paired program; never in toddler mode." },
  { path: "/hearth/", methods: ["GET", "POST"], module: "server/hearthMount.mjs", routes: "server/routes/hearth.mjs", kind: "local", about: "HEARTH, Pandora Dee Fae's disk-native Atelier home, when set up (pdd.config.json \"hearth\": { dir, root }): GET /hearth/hello, POST /hearth/vault/read | write | list. SEASIDE's own desk page on this computer is the owner; other devices sign with a HEARTH device key. Its own route list is in HEARTH's README." },
  { path: "/hello", methods: ["GET"], module: "server/plugin.mjs", routes: "server/plugin.mjs", kind: "local", about: "A plain page: can this device reach the desktop?" },
  { path: "/watch/beat", methods: ["POST"], module: "server/watch.mjs", routes: "server/plugin.mjs", kind: "local", about: "Pandora's Atelier checking in (this computer only)." },
  { path: "/paired/hello", methods: ["GET"], module: "server/pairs.mjs", routes: "server/plugin.mjs", kind: "local", about: "A paired Classic page saying hello (its pairing token)." },
  { path: "/paired/relay", methods: ["POST"], module: "server/relay.mjs", routes: "server/plugin.mjs", kind: "relay", about: "The relay, for paired Classic pages." },
  { path: "/vh-bridge/next", methods: ["GET"], module: "server/vectorHost.mjs", routes: "server/plugin.mjs", kind: "local", about: "The hidden Vector host's bridge (this computer only)." },
  { path: "/vector-app/", methods: ["GET"], module: "server/vectorHost.mjs", routes: "server/plugin.mjs", kind: "local", about: "Vector's own interface, for its window." },
  { path: "/luanti-web/", methods: ["GET"], module: "server/luantiWeb.mjs", routes: "server/plugin.mjs", kind: "local", about: "Luanti in the browser: the play page and the build." },
  { path: "/pads-peer/", methods: ["GET", "POST"], module: "server/padsLink.mjs", routes: "server/plugin.mjs", kind: "proxy", about: "Linked SEASIDE servers talking to each other." },
  { path: "/browse", methods: ["GET"], module: "server/browse.mjs", routes: "server/plugin.mjs", kind: "stream", about: "The browser's pages." },
  { path: "/app-net/fetch", methods: ["GET"], module: "server/appNet.mjs", routes: "server/plugin.mjs", kind: "proxy", about: "Network requests for apps (app address only)." },
  { path: "/app-voice/speak", methods: ["POST"], module: "server/omargVoices.mjs", routes: "server/plugin.mjs", kind: "local", about: "Voices for apps (app address only)." },
  { path: "/oauth/aicord/callback", methods: ["GET"], module: "server/oauth.mjs", routes: "server/plugin.mjs", kind: "local", about: "AICord's sign-in coming back." },
  { path: "/classic/<name>.html", methods: ["GET"], module: "server/plugin.mjs", routes: "server/plugin.mjs", kind: "local", about: "Classic pages (Pandora Dee's Atelier, Jade Vault), with the relay hook added as they're served." },
];

/** What `GET /api/` answers. */
export const routeIndex = () => ({
  api: ROUTE_TABLE,
  outside: OUTSIDE_TABLE,
  kinds: { local: "answered from this computer", proxy: "the server asks another machine", stream: "a long-lived answer (media, Range, WebSocket)", relay: "the general relay: the page names the address" },
  routes: "Each group's routes file is in server/routes/ (an index of them: server/routes/index.mjs).",
  engines: "Picture and song engines are reached through /api/relay (src/lib/media.ts); their addresses are in the desk's media settings (Settings → Engines, src/lib/mediaPrefs.ts).",
});
