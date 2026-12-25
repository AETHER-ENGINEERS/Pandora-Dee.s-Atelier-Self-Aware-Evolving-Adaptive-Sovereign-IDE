// Where the desktop's /api routes live: one file per feature, each answering its own groups. server/plugin.mjs asks
// them in this order and the first one that answers wins; a file answers NEXT for anything that isn't its own.
// The route table (server/routes.mjs, served at GET /api/) names the file behind every group.
//
//   system.mjs      /api/watch, /api/info, /api/storage, /api/memory: the desktop itself
//   studio.mjs      /api/letter-studio: Letter Studio and the Animation Studio
//   voices.mjs      /api/voices/v1, /api/voice-sample: SEASIDE's own voices, characters' voice samples
//   modules.mjs     /api/modules: the module door
//   terminal.mjs    /api/terminal, /api/ssh: the real terminal, SSH commands
//   characters.mjs  /api/bodies, /api/home-link, /api/resident-keys, /api/vecmem, /api/avatar: each character's own things
//   mcp.mjs         /api/mcp-stdio: MCP servers that are programs
//   ngit.mjs        /api/ngit: ngit-reader, Nostr-hosted git repos
//   signin.mjs      /api/oauth/aicord: AICord sign-in
//   relay.mjs       /api/relay, /api/relay/programs: the general relay
//   create.mjs      /api/create: creative apps
//   vault.mjs       /api/vault: characters' vaults
//   vector.mjs      /api/vector, /api/vector-host: Vector's bridge, and Vector's own app
//   engine.mjs      /api/engine, /api/browse: the full browser
//   desk.mjs        /api/desk, /api/travel: the shared desk, accounts that travel
//   devices.mjs     /api/devshare, /api/pads, /api/pairs, /api/lan: devices, PADS, Classic pairings, the local network
//   theater.mjs     /api/theater: the Media Theatre and Jellyfin
//   library.mjs     /api/library: folders linked for the characters, and the fserve
//   files.mjs       /api/files, /api/folders: Explorer and the folder picker
//   mac.mjs         /api/mac, and /mac, /mac/report, /mac/dt-models outside /api: the Mac
//   music.mjs       /api/music: Music
//   luanti.mjs      /api/luanti: Luanti
//   heart.mjs       /api/heart, /api/heartbeat: the heart and characters' heartbeats
//   games.mjs       /api/xdc, /api/state, /api/state-app, /api/game-links, /api/rt: Games & Apps
//   inbound.mjs     /api/inbound: the inbound API for other programs
//   mediaShare.mjs  /api/media-share: the shared media folder (an SMB share on the Mac, or a folder served from this PC)
//   canvas.mjs      /api/canvas: Draw Things' canvas question, held until the person at the desktop answers
//   hearth.mjs      /api/hearth, and /hearth/* outside /api: HEARTH, Pandora's disk-native Atelier home, when set up
//   run.mjs         /run/<id>/…, /games/…, /game-adapters/… on the apps' own address (outside /api)
//
// Every route is handed c, the server's shared context (made in plugin.mjs): its parts (music, theater, files, …),
// the data folder, and who is asking (onThisPc, viaTailnet, fromOwnPage). Replies go out through ../respond.mjs.

import * as system from "./system.mjs";
import * as studio from "./studio.mjs";
import * as voices from "./voices.mjs";
import * as modules from "./modules.mjs";
import * as terminal from "./terminal.mjs";
import * as characters from "./characters.mjs";
import * as mcp from "./mcp.mjs";
import * as ngit from "./ngit.mjs";
import * as signin from "./signin.mjs";
import * as relay from "./relay.mjs";
import * as create from "./create.mjs";
import * as vault from "./vault.mjs";
import * as vector from "./vector.mjs";
import * as engine from "./engine.mjs";
import * as desk from "./desk.mjs";
import * as devices from "./devices.mjs";
import * as theater from "./theater.mjs";
import * as library from "./library.mjs";
import * as files from "./files.mjs";
import * as mac from "./mac.mjs";
import * as music from "./music.mjs";
import * as luanti from "./luanti.mjs";
import * as heart from "./heart.mjs";
import * as games from "./games.mjs";
import * as inbound from "./inbound.mjs";
import * as canvas from "./canvas.mjs";
import * as mediaShare from "./mediaShare.mjs";
import * as hearth from "./hearth.mjs";

/** The /api route files, in the order they're asked. */
export const API_ROUTES = [system, studio, voices, modules, terminal, characters, mcp, ngit, signin, relay, create, vault, vector, engine, desk, devices, theater, library, files, mac, music, luanti, heart, games, inbound, canvas, mediaShare, hearth];

export { outside as macOutside } from "./mac.mjs";
export { outside as mediaOutside } from "./mediaShare.mjs";
export { outside as hearthOutside } from "./hearth.mjs";
export { run } from "./run.mjs";
