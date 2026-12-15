// State: the whole shape of what the desk's store keeps. Handed on by src/lib/store.ts.

import type { RelLabels } from "../peopleCore.ts";
import type { Ledger } from "../meterCore.ts";
import type { OwnLog } from "../ownTimeCore.ts";
import type { Character } from "../characters.ts";
import type { FloodState, Role } from "../flood.ts";
import type { ModelPrefs } from "../model.ts";
import type { Privacy } from "../privacy.ts";
import type { Message, Source } from "../room.ts";
import type { VoicePrefs } from "../voice.ts";
import type { VoiceEnginePrefs } from "../voiceEngines.ts";
import type { Sealed } from "../secure.ts";
import type { SavedLook } from "../kidLook.ts";
import type { Via } from "../outbound.ts";
import type { MusicPrefs } from "../musicPrefs.ts";
import type { MediaPrefs } from "../mediaPrefs.ts";
import type { BrowserPrefs } from "../browserPrefs.ts";
import type { ClockPrefs } from "../clock.ts";
import type { AppId, KidRules } from "./apps.ts";
import type { Win, Account, ClassicApp, GameState, HangPrefs, DockPrefs, LibView, LibSort, LibSection, AppPrefs } from "./desktop.ts";
import type { BridgeId, Bridge, McpServer } from "./bridges.ts";
import type { Cat } from "./cats.ts";
import type { WebPrefs, NetPrefs, ApiPrefs, BackupPrefs, SshHost } from "./net.ts";
import type { InboxItem, RoomMeta, ChatMeta, ChatPrefs, OutsideMail, CharPrefs } from "./chat.ts";
import type { NotesPrefs } from "./notes.ts";

export type State = {
  // desktop
  wins: Record<AppId, Win>;
  zTop: number;
  menuBar: boolean;
  /** Where the menu bar sits, and whether it hides until the pointer reaches its edge. */
  bar: { edge: "top" | "bottom"; autoHide: boolean };
  clock: ClockPrefs;
  wallpaper: boolean;
  fontSize: number;
  uiScale: number;
  classic: boolean;
  classicApp: ClassicApp;
  /** Chosen version per app; empty means the latest. */
  classicVersion: Record<ClassicApp, string>;
  firstRun: boolean;
  // characters
  custom: Character[];
  files: Record<string, Record<string, string>>;
  charPrefs: Record<string, CharPrefs>;
  /** Each character's measurements: what every model call cost her (lib/meterCore.ts). */
  meter: Record<string, Ledger>;
  /** When each character last had time of her own, and what she did (lib/ownTimeCore.ts). */
  ownLog: Record<string, OwnLog>;
  // room
  members: string[];
  focus: string;
  messages: Message[];
  /** Messages removed from this room's conversation lately, so a device that still has them doesn't bring them back. */
  gone: string[];
  /** The rooms besides Home (every device sees the list). */
  rooms: RoomMeta[];
  /** The room this device is in ("" = Home), and the rooms it keeps as tabs. Each device's own. */
  roomId: string;
  roomTabs: string[];
  loopBreak: boolean;
  freeTalk: boolean;
  // AI
  model: ModelPrefs;
  mcp: McpServer[];
  bridges: Record<BridgeId, Bridge>;
  env: Record<string, string>;
  // people and safety
  accounts: Account[];
  kept: string | null;
  adult: Sealed | null;
  privacy: Privacy;
  flood: FloodState;
  wake: Record<Source, Role[]>;
  voice: VoicePrefs;
  /** Voice engines (speaking and listening) and which one turns your speech into text. */
  voices: VoiceEnginePrefs;
  sentryLog: string[];
  /** The fserve (lib/fserve.ts): where links to big files point, and how big a file goes as an attachment. */
  fserve: { linkBase: string; attachMB: number };
  sensors: { battery: boolean; network: boolean; screen: boolean; tellRoom: boolean; /** new devices on the local network (watched from the desktop's own computer) */ lan?: boolean };
  hangout: boolean;
  hang: HangPrefs;
  dock: DockPrefs;
  chats: ChatMeta[];
  chatId: string;
  chat: ChatPrefs;
  notes: NotesPrefs;
  music: MusicPrefs;
  /** Engines for making pictures and songs, and the songs made. */
  media: MediaPrefs;
  /** The Browser's tabs, bookmarks and start page. */
  browser: BrowserPrefs;
  /** Shortcut bindings the person changed, by action id. */
  keys: Record<string, string>;
  touch: { edgeSwipe: boolean; doubleTapScene: boolean; longPress: boolean };
  /** Cats on the desktop; the first one listed is the senior cat. */
  cats: { on: boolean; size: number; list: Cat[]; follow: boolean };
  /** Memory on this device (Settings → Memory; off until switched on). */
  memory: { unloadMinimizedMin: number; freeHiddenMin: number };
  /** How the characters refer to people when there's no name to use (the People layer, lib/peopleCore.ts). */
  people: RelLabels;
  /** Where each character stands in the scene, as shares of the screen (feet position). */
  spots: Record<string, { x: number; y: number }>;
  web: WebPrefs;
  net: NetPrefs;
  /** How the Classic apps' outside requests are sent. */
  classicVia: Via;
  api: ApiPrefs;
  backup: BackupPrefs;
  sshHosts: SshHost[];
  sshOn: boolean;
  inbox: InboxItem[];
  /** Bridge messages (Vector, Discord) for characters voiced from outside, waiting until whoever speaks for them reads
   *  them through the inbound API (/v1/inbox) and answers (/v1/reply). By character id. */
  outsideMail: Record<string, OutsideMail[]>;
  libView: LibView;
  libSort: LibSort;
  libSection: LibSection;
  appPrefs: Record<string, AppPrefs>;
  /** The webxdc version open in XDC Studio. */
  studioPkg: string;
  /** Toddler mode (kept across restarts until the passcode turns it off). */
  toddler: boolean;
  /** What toddler mode allows beyond its defaults (shared, so every device follows the same rules). */
  kidRules: Partial<KidRules>;
  /** This device's looks: the grown-ups' one put by while toddler mode is on, and toddler mode's own (kidLook.ts). */
  hostLook: SavedLook;
  kidLook: SavedLook;

  // memory only (not saved)
  session: string | null;
  adultOpen: boolean;
  sensorPass: boolean;
  busy: Record<string, string>;
  game: GameState | null;
  toast: string;
};
