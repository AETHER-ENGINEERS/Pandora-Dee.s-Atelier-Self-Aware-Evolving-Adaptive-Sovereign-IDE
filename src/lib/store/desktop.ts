// The desktop's own shapes: windows, accounts, Classic, game seats, Hangout, the dock, Games' library views,
// per-app settings, and where windows open by default. Handed on by src/lib/store.ts.

import { viewH, viewW } from "../zoom.ts";
import type { Role } from "../flood.ts";
import type { Sealed } from "../secure.ts";
import type { AppId } from "./apps.ts";

export type Win = { open: boolean; min: boolean; max: boolean; x: number; y: number; w: number; h: number; z: number };

/** `travels`: this account's desktop is kept on the desktop's server, to pick up on the person's other devices (lib/travel.ts). */
export type Account = { name: string; role: Role; picture: string; sealed: Sealed | null; travels?: boolean };

export type ClassicApp = "pandora" | "jade";

export type GameState = {
  kind: "game" | "xdc";
  /** Built-in game slug, or the app's group key for webxdc. */
  slug: string;
  title: string;
  players: string[];
  /** webxdc only: which version is open and whose shared state it uses. */
  pkgId?: string;
  scope?: string;
  /** Path of the built-in game version being played. */
  path?: string;
};

export type HangPrefs = {
  /** How the characters appear in the scene. */
  style: "chibi" | "talking";
  /** Height of a character, as a share of the screen height. */
  size: number;
  bubbles: boolean;
  bubbleSeconds: number;
  wander: boolean;
  /** Also stand the characters on the normal desktop, behind the windows. */
  onDesktop: boolean;
  /** Whose scene fills the background: the character in focus, or one picked. */
  scene: "focus" | string;
  /** A picture from this device, used instead of a character's scene. */
  customScene: string;
  /** How many recent lines float above the chat bar. */
  lines: number;
  /** The chat in hangout mode: the conversation and the typing bar, only the bar, or neither (right-click the scene). */
  chat: "full" | "bar" | "off";
  /** Keep the controls on screen instead of hiding them when idle. */
  pinControls: boolean;
  /** How dark the scene is, 0 (bright) to 0.8, in Hangout and behind the desktop's windows alike. */
  dim: number;
  /** Windows shown over the scene in Hangout (picked from its right-click menu); the rest stay out of the way. */
  windows: AppId[];
};

export const HANG_DEFAULT: HangPrefs = {
  style: "chibi",
  size: 0.42,
  bubbles: true,
  bubbleSeconds: 14,
  wander: true,
  onDesktop: false,
  scene: "focus",
  customScene: "",
  lines: 4,
  chat: "full",
  pinControls: false,
  dim: 0.15,
  windows: [],
};

export type DockItem = AppId | "hangout" | "classic" | "|";

export type DockPrefs = {
  /** An edge, or "float": wherever it was dropped. */
  edge: "bottom" | "top" | "left" | "right" | "float";
  /** Where a floating dock sits (its top-left corner) and whether it stands upright. */
  float?: { x: number; y: number; vertical: boolean };
  /** Hidden until the pointer reaches its edge (or a swipe from it). */
  autoHide: boolean;
  /** Icon size in pixels. */
  size: number;
  /** Names under the icons. */
  labels: boolean;
  /** Painted pictures for icons (the default); false for line icons. */
  painted?: boolean;
  items: DockItem[];
  /** Set once Notes has been offered a place in the dock. */
  notesAdded?: boolean;
  musicAdded?: boolean;
  createAdded?: boolean;
  lettersAdded?: boolean;
  browserAdded?: boolean;
  vectorAdded?: boolean;
  explorerAdded?: boolean;
  mapAdded?: boolean;
  theaterAdded?: boolean;
};

export const DOCK_DEFAULT: DockPrefs = {
  edge: "bottom",
  autoHide: false,
  size: 46,
  labels: false,
  items: ["room", "presence", "map", "cast", "|", "notes", "music", "files", "journal", "terminal", "games", "letters", "studio", "|", "connections", "sentry", "keys", "settings", "|", "hangout", "classic"],
};

export type LibView = "grid" | "covers" | "list" | "compact";
export type LibSort = "name" | "played" | "added" | "size";
export type LibSection = "all" | "games" | "xdc" | "favourites" | "recent";

/** Per app (keyed by game slug or webxdc app key). */
/** wake: the characters playing answer when a person makes a move (default on for Jade Link). */
export type AppPrefs = { fav?: boolean; version?: string; separate?: boolean; played?: number; plays?: number; wake?: boolean; seats?: boolean };
const W = (x: number, y: number, w: number, h: number, open = false): Win => ({ open, min: false, max: false, x, y, w, h, z: 1 });

/** New apps (Notes in 3.4, Music in 3.5) join a dock someone already arranged, once each. */
export function withNotes(d: DockPrefs): DockPrefs {
  const items = [...d.items];
  if (!items.includes("notes") && !d.notesAdded) {
    const at = items.indexOf("files");
    items.splice(at < 0 ? items.length : at, 0, "notes");
  }
  if (!items.includes("music") && !d.musicAdded) {
    const at = items.indexOf("notes");
    items.splice(at < 0 ? items.length : at + 1, 0, "music");
  }
  if (!items.includes("create") && !d.createAdded) {
    const at = items.indexOf("music");
    items.splice(at < 0 ? items.length : at + 1, 0, "create");
  }
  if (!items.includes("browser") && !d.browserAdded) {
    const at = items.indexOf("create");
    items.splice(at < 0 ? items.length : at + 1, 0, "browser");
  }
  if (!items.includes("vector") && !d.vectorAdded) {
    const at = items.indexOf("room");
    items.splice(at < 0 ? 0 : at + 1, 0, "vector");
  }
  if (!items.includes("explorer") && !d.explorerAdded) {
    const at = items.indexOf("files");
    items.splice(at < 0 ? items.length : at, 0, "explorer");
  }
  if (!items.includes("theater") && !d.theaterAdded) {
    const at = items.indexOf("music");
    items.splice(at < 0 ? items.length : at + 1, 0, "theater");
  }
  if (!items.includes("letters") && !d.lettersAdded) {
    const at = items.indexOf("games");
    items.splice(at < 0 ? items.length : at + 1, 0, "letters");
  }
  if (!items.includes("map") && !d.mapAdded) {
    const at = items.indexOf("cast");
    items.splice(at < 0 ? Math.min(1, items.length) : at, 0, "map");
  }
  return { ...d, items, mapAdded: true, lettersAdded: true, notesAdded: true, musicAdded: true, createAdded: true, browserAdded: true, vectorAdded: true, explorerAdded: true, theaterAdded: true };
}

export function defaultWins(): Record<AppId, Win> {
  const vw = viewW();
  const vh = viewH() - 110;
  const wide = vw >= 1180;
  const presW = Math.min(360, Math.max(280, Math.round(vw * 0.3)));
  const presX = vw - presW - 16;
  const castW = wide ? 220 : 0;
  const roomX = wide ? castW + 30 : 12;
  const roomW = Math.max(300, presX - roomX - 12);
  const presH = Math.min(440, Math.round(vh * 0.62));
  return {
    room: W(roomX, 12, roomW, Math.max(320, vh - 20), true),
    presence: W(presX, 12, presW, presH, true),
    cast: W(12, 12, castW || 260, Math.max(320, vh - 20), wide),
    files: W(140, 80, 760, 520),
    map: W(130, 24, Math.min(940, vw - 40), Math.min(620, vh - 40)),
    explorer: W(120, 40, Math.min(1000, vw - 40), Math.min(640, vh - 10)),
    notes: W(110, 30, Math.min(1080, vw - 40), Math.min(700, vh - 10)),
    music: W(150, 40, Math.min(960, vw - 40), Math.min(620, vh - 10)),
    theater: W(170, 50, Math.min(980, vw - 40), Math.min(660, vh - 10)),
    visualizer: W(220, 60, Math.min(720, vw - 40), Math.min(440, vh - 10)),
    letters: W(90, 24, Math.min(1100, vw - 40), Math.min(760, vh - 10)),
    create: W(100, 30, Math.min(1120, vw - 40), Math.min(720, vh - 10)),
    browser: W(80, 24, Math.min(1180, vw - 40), Math.min(760, vh - 10)),
    vector: W(140, 40, Math.min(980, vw - 40), Math.min(680, vh - 10)),
    journal: W(180, 90, 640, 520),
    terminal: W(200, 120, 640, 400),
    games: W(160, 40, Math.min(980, vw - 40), Math.min(660, vh - 10)),
    studio: W(120, 50, Math.min(980, vw - 40), Math.min(640, vh - 10)),
    connections: W(200, 70, 660, 580),
    pads: W(140, 50, Math.min(1000, vw - 40), Math.min(640, vh - 10)),
    luanti: W(180, 60, Math.min(760, vw - 40), Math.min(640, vh - 10)),
    sentry: W(220, 80, 620, 560),
    keys: W(240, 90, 520, 460),
    settings: W(180, 60, 760, 600),
    welcome: W(presX, presH + 24, presW, Math.max(180, Math.min(300, vh - presH - 30)), true),
  };
}
