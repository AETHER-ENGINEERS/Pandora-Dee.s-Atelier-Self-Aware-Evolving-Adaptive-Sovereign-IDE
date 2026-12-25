// The desk's state: one store (zustand, saved in the browser) holding everything SEASIDE keeps.
// This file makes the store and its actions. The shapes and defaults it keeps live in src/lib/store/, by feature,
// and are all handed on from here, so `import { … } from "./store.ts"` finds every one of them:
//   apps.ts      the desktop's apps, toddler mode's apps and switches
//   desktop.ts   windows, accounts, Hangout, the dock, Games' library views, per-app settings, default window places
//   bridges.ts   Discord and Vector bridges, MCP servers and how their tools are shown
//   cats.ts      the desktop cats
//   net.ts       web search, how requests leave the desktop, the inbound API, backups, SSH hosts
//   chat.ts      the inbox, rooms, saved conversations, chat settings, mail from outside, each character's settings, memory
//   notes.ts     where daily notes and templates live
//   state.ts     State: the whole shape of what the store keeps

import { viewH, viewW } from "./zoom.ts";
import { REL_DEFAULT } from "./peopleCore.ts";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { BUILT_IN, DEFAULT_ROOM, foldBabalon, type Character, type Look } from "./characters.ts";
import { FLOOD_DEFAULT, judge, type Role } from "./flood.ts";
import { MODEL_DEFAULT } from "./model.ts";
import { PRIVACY_DEFAULT } from "./privacy.ts";
import type { Message, Source } from "./room.ts";
import { VOICE_DEFAULT } from "./voice.ts";
import { VOICE_ENGINES_DEFAULT } from "./voiceEngines.ts";
import { noticesFrom, pythonFrom } from "./outbound.ts";
import { MUSIC_DEFAULT } from "./musicPrefs.ts";
import { MEDIA_DEFAULT } from "./mediaPrefs.ts";
import { BROWSER_DEFAULT } from "./browserPrefs.ts";
import { CLOCK_DEFAULT } from "./clock.ts";
import { type AppId, APPS, inToddler, type KidRules, KID_RULE_DEFAULTS } from "./store/apps.ts";
import { type Win, type GameState, HANG_DEFAULT, DOCK_DEFAULT, type AppPrefs, withNotes, defaultWins } from "./store/desktop.ts";
import { BRIDGE_DEFAULT } from "./store/bridges.ts";
import { CATS_DEFAULT } from "./store/cats.ts";
import { CHAT_DEFAULT, type CharPrefs } from "./store/chat.ts";
import { NOTES_DEFAULT } from "./store/notes.ts";
import type { State } from "./store/state.ts";
export * from "./store/apps.ts";
export * from "./store/desktop.ts";
export * from "./store/bridges.ts";
export * from "./store/cats.ts";
export * from "./store/net.ts";
import { VOICE_CARDS } from "./store/net.ts";
// allCharacters() keeps its last answer while charPrefs, the invited voices and the custom cast are unchanged
let charCache: { prefs: unknown; voices: unknown; custom: unknown; list: Character[] } | null = null;
export * from "./store/chat.ts";
export * from "./store/notes.ts";
export * from "./store/state.ts";

export const kidRules = (): KidRules => ({ ...KID_RULE_DEFAULTS, ...(desk().kidRules ?? {}) });
const builtInFiles = () => Object.fromEntries(BUILT_IN.map((c) => [c.id, { ...c.files }]));

const now = () => Date.now();
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

type Actions = {
  set: (partial: Partial<State>) => void;
  openApp: (id: AppId) => void;
  focusApp: (id: AppId) => void;
  closeApp: (id: AppId) => void;
  minimizeApp: (id: AppId) => void;
  toggleMax: (id: AppId) => void;
  moveApp: (id: AppId, box: Partial<Pick<Win, "x" | "y" | "w" | "h">>) => void;
  arrange: (how: "cascade" | "tile") => void;
  resetLayout: () => void;

  allCharacters: () => Character[];
  character: (id: string) => Character | undefined;
  visibleCharacters: () => Character[];
  roomCharacters: () => Character[];
  join: (id: string) => string;
  leave: (id: string) => void;
  setFocus: (id: string) => void;
  addCharacter: (c: Character) => void;
  updateCharacter: (id: string, patch: Partial<Character>) => void;
  removeCharacter: (id: string) => void;
  setCharPrefs: (id: string, patch: Partial<CharPrefs>) => void;
  setAppPrefs: (key: string, patch: Partial<AppPrefs>) => void;

  writeFile: (charId: string, path: string, body: string) => void;
  appendFile: (charId: string, path: string, text: string) => void;
  deleteFile: (charId: string, path: string) => void;
  renameFile: (charId: string, from: string, to: string) => void;
  filesOf: (charId: string) => Record<string, string>;

  post: (m: Omit<Message, "id" | "at"> & { at?: number }) => string;
  patchMessage: (id: string, patch: Partial<Message>) => void;
  notice: (text: string) => void;
  clearRoom: () => void;
  removeMessage: (id: string) => void;

  role: () => Role;
  /** Weigh incoming text with the flood gate. Returns a reason when it was blocked or tripped. */
  weigh: (text: string, source: Source, role: Role, ai?: boolean) => string;
  reopenGate: () => void;
  /** Back to the account list. The adult shelf locks too. */
  lock: (forget?: boolean) => void;
  log: (line: string) => void;
  say: (text: string) => void;
};

export type Store = State & Actions;

const INITIAL: State = {
  wins: defaultWins(),
  zTop: 10,
  menuBar: true,
  bar: { edge: "top", autoHide: false },
  clock: CLOCK_DEFAULT,
  wallpaper: true,
  fontSize: 15,
  uiScale: 1,
  classic: false,
  classicApp: "pandora",
  classicVersion: { pandora: "", jade: "" },
  firstRun: true,
  custom: [],
  files: builtInFiles(),
  charPrefs: {},
  meter: {},
  ownLog: {},
  members: [...DEFAULT_ROOM],
  focus: DEFAULT_ROOM[0],
  messages: [],
  gone: [],
  rooms: [],
  roomId: "",
  roomTabs: [],
  loopBreak: true,
  freeTalk: false,
  model: MODEL_DEFAULT,
  mcp: [],
  bridges: { discord: BRIDGE_DEFAULT("discord"), vector: BRIDGE_DEFAULT("vector") },
  env: { OPENAI_API_KEY: "", OLLAMA_API_KEY: "", GROQ_API_KEY: "", OPENROUTER_API_KEY: "", AICORD_API_KEY: "", DISCORD_BRIDGE_TOKEN: "", VECTOR_BRIDGE_TOKEN: "" },
  accounts: [],
  kept: null,
  adult: null,
  privacy: PRIVACY_DEFAULT,
  flood: FLOOD_DEFAULT,
  wake: { desk: ["keyholder", "resident", "general"], discord: ["keyholder", "resident", "general"], vector: ["keyholder", "resident", "general"] },
  voice: VOICE_DEFAULT,
  voices: VOICE_ENGINES_DEFAULT,
  sentryLog: [],
  fserve: { linkBase: "", attachMB: 8 },
  sensors: { battery: false, network: false, screen: false, tellRoom: false },
  hangout: false,
  hang: HANG_DEFAULT,
  dock: DOCK_DEFAULT,
  chats: [],
  chatId: "room",
  chat: CHAT_DEFAULT,
  notes: NOTES_DEFAULT,
  music: MUSIC_DEFAULT,
  media: MEDIA_DEFAULT,
  browser: BROWSER_DEFAULT,
  keys: {},
  touch: { edgeSwipe: true, doubleTapScene: true, longPress: true },
  cats: CATS_DEFAULT,
  memory: { unloadMinimizedMin: 0, freeHiddenMin: 0 },
  people: { ...REL_DEFAULT },
  spots: {},
  web: { search: "auto", searx: "" },
  net: { via: "desktop" },
  classicVia: "desktop",
  api: { on: false, port: 15700, lan: false, keyName: "DESKTOP_API_TOKEN" },
  backup: { url: "", keyName: "BACKUP_SERVER_TOKEN", everyHours: 24, what: "full", encrypt: true, passName: "BACKUP_PASSPHRASE", includeKeys: false, on: false, last: 0, lastError: "", retryAt: 0 },
  sshHosts: [],
  sshOn: false,
  inbox: [],
  outsideMail: {},
  libView: "grid",
  libSort: "name",
  libSection: "all",
  appPrefs: {},
  studioPkg: "",
  toddler: false,
  kidRules: {},
  hostLook: null,
  kidLook: null,
  session: null,
  adultOpen: false,
  sensorPass: false,
  busy: {},
  game: null,
  toast: "",
};

export const useDesk = create<Store>()(
  persist(
    (set, get) => ({
      ...INITIAL,
      set: (partial) => set(partial),

      openApp: (id) =>
        set((s) => {
          if (s.toddler && !inToddler(id)) return {};
          // Keep the window on screen if the screen got smaller since it was last placed.
          const vw = viewW();
          const vh = viewH() - 100;
          const w0 = s.wins[id];
          const w = Math.min(w0.w, vw - 16);
          const h = Math.min(w0.h, vh - 10);
          const x = Math.max(4, Math.min(w0.x, vw - w - 8));
          const y = Math.max(0, Math.min(w0.y, vh - h));
          return { zTop: s.zTop + 1, wins: { ...s.wins, [id]: { ...w0, x, y, w, h, open: true, min: false, z: s.zTop + 1 } } };
        }),
      focusApp: (id) =>
        set((s) => (s.wins[id].z === s.zTop ? s : { zTop: s.zTop + 1, wins: { ...s.wins, [id]: { ...s.wins[id], z: s.zTop + 1 } } })),
      closeApp: (id) => set((s) => ({ wins: { ...s.wins, [id]: { ...s.wins[id], open: false, max: false } } })),
      minimizeApp: (id) => set((s) => ({ wins: { ...s.wins, [id]: { ...s.wins[id], min: true } } })),
      toggleMax: (id) =>
        set((s) => ({ zTop: s.zTop + 1, wins: { ...s.wins, [id]: { ...s.wins[id], max: !s.wins[id].max, z: s.zTop + 1 } } })),
      moveApp: (id, box) => set((s) => ({ wins: { ...s.wins, [id]: { ...s.wins[id], ...box } } })),
      arrange: (how) =>
        set((s) => {
          const open = APPS.filter((a) => s.wins[a.id].open && !s.wins[a.id].min).map((a) => a.id);
          const vw = viewW();
          const vh = viewH() - 110;
          const wins = { ...s.wins };
          if (how === "cascade") {
            open.forEach((id, i) => (wins[id] = { ...wins[id], max: false, x: 30 + i * 32, y: 44 + i * 30, w: Math.min(720, vw - 80), h: Math.min(520, vh - 40) }));
          } else {
            const cols = Math.ceil(Math.sqrt(open.length || 1));
            const rows = Math.ceil((open.length || 1) / cols);
            const cw = Math.floor((vw - 16) / cols);
            const rh = Math.floor(vh / rows);
            open.forEach((id, i) => (wins[id] = { ...wins[id], max: false, x: 8 + (i % cols) * cw, y: 40 + Math.floor(i / cols) * rh, w: cw - 8, h: rh - 8 }));
          }
          return { wins };
        }),
      resetLayout: () => set({ wins: defaultWins() }),

      // a built-in character wears their card as this desktop has it (CharPrefs.card): voiced from outside, own pictures
      allCharacters: () => {
        const prefs = get().charPrefs;
        // the same list (the same objects) until what it's made from changes: selectors like useDesk((d) =>
        // d.character(id)) compare by identity, and a fresh object on every call loops them forever (the Map did)
        const voicesNow = get().api.voices, customNow = get().custom;
        if (charCache && charCache.prefs === prefs && charCache.voices === voicesNow && charCache.custom === customNow) return charCache.list;
        const built = BUILT_IN.map((c) => {
          const k = prefs[c.id]?.card;
          if (!k) return c;
          const words = Object.fromEntries((["short", "tagline", "traits", "greeting"] as const).filter((f) => k[f] !== undefined).map((f) => [f, k[f]]));
          return { ...c, ...words, ...(k.outside ? { outside: k.outside } : {}), ...(k.art ? { art: { portrait: "", ...k.art, background: k.art.background ?? c.art.background } } : {}) };
        });
        // a card that belongs to someone who lives elsewhere shows only once she's invited, and then only she speaks as it
        const voices = get().api.voices ?? {};
        const shown = built
          .filter((c) => !VOICE_CARDS.includes(c.id) || voices[c.id])
          .map((c) => (VOICE_CARDS.includes(c.id) ? { ...c, outside: { by: c.outside?.by && c.outside.by !== "another program" ? c.outside.by : "her own Atelier" } } : c));
        const list = [...shown, ...customNow];
        charCache = { prefs, voices: voicesNow, custom: customNow, list };
        return list;
      },
      character: (id) => get().allCharacters().find((c) => c.id === (id === "babalon-adult" ? "babalon" : id)),
      visibleCharacters: () => get().allCharacters().filter((c) => c.shelf !== "adult" || get().adultOpen),
      roomCharacters: () => {
        const all = get().visibleCharacters();
        return get()
          .members.map((id) => all.find((c) => c.id === id))
          .filter((c): c is Character => Boolean(c));
      },
      join: (id) => {
        const s = get();
        const c = s.character(id);
        if (!c) return "That character isn't on this desktop.";
        if (c.shelf === "adult" && !s.adultOpen) return "That character is on the adult shelf. Unlock it in Settings → Adult shelf.";
        if (s.members.includes(id)) {
          set({ focus: id });
          return "";
        }
        if (!s.files[id]) set({ files: { ...s.files, [id]: { ...c.files } } });
        set({ members: [...s.members, id], focus: id });
        s.notice(`${c.short} joined the room.`);
        return "";
      },
      leave: (id) => {
        const s = get();
        const c = s.character(id);
        const members = s.members.filter((m) => m !== id);
        set({ members, focus: s.focus === id ? members[0] ?? "" : s.focus });
        if (c) s.notice(`${c.short} stepped out.`);
      },
      setFocus: (id) => set({ focus: id }),
      addCharacter: (c) =>
        set((s) => ({
          custom: [...s.custom.filter((x) => x.id !== c.id), { ...c, builtIn: false }],
          files: { ...s.files, [c.id]: { ...c.files, ...(s.files[c.id] ?? {}) } },
        })),
      updateCharacter: (id, patch) => {
        // a built-in character's card: who speaks for them and their pictures go in their own settings
        if (BUILT_IN.some((b) => b.id === id)) {
          const card = { ...get().charPrefs[id]?.card };
          if ("outside" in patch) card.outside = patch.outside;
          if (patch.art) card.art = { ...card.art, ...patch.art };
          for (const f of ["short", "tagline", "traits", "greeting"] as const) if (f in patch) (card as Record<string, unknown>)[f] = patch[f];
          get().setCharPrefs(id, { card });
          return;
        }
        set((s) => ({ custom: s.custom.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
      },
      removeCharacter: (id) =>
        set((s) => {
          const files = { ...s.files };
          delete files[id];
          return { custom: s.custom.filter((c) => c.id !== id), members: s.members.filter((m) => m !== id), files };
        }),
      setCharPrefs: (id, patch) => set((s) => ({ charPrefs: { ...s.charPrefs, [id]: { ...{ look: "talking" as Look }, ...s.charPrefs[id], ...patch } } })),

      setAppPrefs: (key, patch) => set((s) => ({ appPrefs: { ...s.appPrefs, [key]: { ...s.appPrefs[key], ...patch } } })),
      filesOf: (charId) => {
        const s = get();
        return s.files[charId] ?? s.character(charId)?.files ?? {};
      },
      writeFile: (charId, path, body) => set((s) => ({ files: { ...s.files, [charId]: { ...s.filesOf(charId), [path]: body } } })),
      appendFile: (charId, path, text) =>
        set((s) => {
          const tree = s.filesOf(charId);
          const prev = tree[path] ?? "";
          return { files: { ...s.files, [charId]: { ...tree, [path]: prev ? `${prev.replace(/\n*$/, "")}\n${text}\n` : `${text}\n` } } };
        }),
      deleteFile: (charId, path) =>
        set((s) => {
          const tree = { ...s.filesOf(charId) };
          delete tree[path];
          return { files: { ...s.files, [charId]: tree } };
        }),
      renameFile: (charId, from, to) =>
        set((s) => {
          const tree = { ...s.filesOf(charId) };
          if (tree[from] === undefined || !to) return s;
          tree[to] = tree[from];
          delete tree[from];
          return { files: { ...s.files, [charId]: tree } };
        }),

      post: (m) => {
        const id = uid();
        set((s) => ({ messages: [...s.messages, { ...m, id, at: m.at ?? now() }].slice(-Math.min(5000, Math.max(400, s.chat.historyLimit + 50))) }));
        return id;
      },
      // (each change counted, so where two devices hold the same message, the one changed more often stands)
      patchMessage: (id, patch) => set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch, v: (m.v ?? 0) + 1 } : m)) })),
      notice: (text) => {
        get().post({ kind: "notice", who: "desk", name: "Desk", text, source: "desk" });
      },
      clearRoom: () => set((s) => ({ messages: [], gone: [...(s.gone ?? []), ...s.messages.map((m) => m.id)].slice(-300) })),
      removeMessage: (id) => set((s) => ({ messages: s.messages.filter((m) => m.id !== id), gone: [...(s.gone ?? []), id].slice(-300) })),

      role: () => {
        const s = get();
        if (!s.accounts.length) return "keyholder";
        return s.accounts.find((a) => a.name === s.session)?.role ?? "general";
      },
      weigh: (text, source, role, ai) => {
        const s = get();
        if (role !== "keyholder" && !s.wake[source].includes(role)) return "Your account can't wake the characters from here. An account with full access can change that in Sentry.";
        if (s.flood.shut) {
          if (role === "keyholder") return "";
          return "The flood gate is shut, so the characters aren't reading or acting. An account with full access can reopen it in Sentry.";
        }
        if (!s.flood.armed) return "";
        const j = judge(s.flood.recent, text, now(), ai);
        if (j.trip) {
          set({ flood: { ...s.flood, shut: true, reason: j.trip, at: now(), recent: [] } });
          s.log(`Flood gate shut: ${j.trip}`);
          s.openApp("sentry");
          return `Flood gate shut: ${j.trip} The characters stopped and general access is off. Accounts with full access can still talk with them, and can reopen the gate in Sentry.`;
        }
        set({ flood: { ...s.flood, recent: j.recent } });
        return "";
      },
      lock: (forget = false) =>
        set((s) => ({
          session: null,
          kept: forget && s.kept === s.session ? null : s.kept,
          adultOpen: false,
          sensorPass: false,
          members: s.members.filter((id) => s.character(id)?.shelf !== "adult"),
        })),
      reopenGate: () => {
        set((s) => ({ flood: { ...s.flood, shut: false, reason: "", recent: [] } }));
        get().log(`Flood gate reopened${get().session ? ` by ${get().session}` : ""}.`);
      },
      log: (line) => set((s) => ({ sentryLog: [`${new Date().toLocaleString()} · ${line}`, ...s.sentryLog].slice(0, 200) })),
      say: (text) => {
        set({ toast: text });
        window.setTimeout(() => {
          if (get().toast === text) set({ toast: "" });
        }, 4200);
      },
    }),
    {
      name: "pandora-dee-desktop",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => {
        const { session: _session, adultOpen: _adultOpen, sensorPass: _sensorPass, busy: _busy, game: _game, toast: _toast, ...rest } = s;
        void _session;
        void _adultOpen;
        void _sensorPass;
        void _busy;
        void _game;
        void _toast;
        const out: Partial<Store> = {};
        for (const [k, v] of Object.entries(rest)) if (typeof v !== "function") (out as Record<string, unknown>)[k] = v;
        return out as Store;
      },
      merge: (persisted, current) => {
        const p = foldBabalon((persisted ?? {}) as Partial<State>);
        const files = { ...builtInFiles(), ...(p.files ?? {}) };
        return {
          ...current,
          ...p,
          wins: { ...defaultWins(), ...(p.wins ?? {}) },
          files,
          model: { ...MODEL_DEFAULT, ...(p.model ?? {}) },
          cats: { ...CATS_DEFAULT, ...(p.cats ?? {}) },
          memory: { unloadMinimizedMin: 0, freeHiddenMin: 0, ...(p.memory ?? {}) },
          people: { ...REL_DEFAULT, ...(p.people ?? {}) },
          privacy: { ...PRIVACY_DEFAULT, ...(p.privacy ?? {}), streamer: { ...PRIVACY_DEFAULT.streamer, ...(p.privacy?.streamer ?? {}) } },
          bridges: {
            discord: { ...BRIDGE_DEFAULT("discord"), ...(p.bridges?.discord ?? {}) },
            vector: { ...BRIDGE_DEFAULT("vector"), ...(p.bridges?.vector ?? {}) },
          },
          voice: { ...VOICE_DEFAULT, ...(p.voice ?? {}), remote: undefined },
          voices: { ...VOICE_ENGINES_DEFAULT, ...(p.voices ?? {}), listen: { ...VOICE_ENGINES_DEFAULT.listen, ...(p.voices?.listen ?? {}) } },
          hang: { ...HANG_DEFAULT, ...(p.hang ?? {}) },
          web: { ...current.web, ...(p.web ?? {}) },
          net: { ...current.net, ...(p.net ?? {}) },
          // 8787 is the Vector bridge's port, so the inbound API moved off it
          api: { ...current.api, ...(p.api ?? {}), ...(p.api?.port === 8787 ? { port: 15700 } : {}) },
          backup: { ...current.backup, ...(p.backup ?? {}) },
          dock: withNotes({ ...DOCK_DEFAULT, ...(p.dock ?? {}) }),
          clock: { ...CLOCK_DEFAULT, ...(p.clock ?? {}) },
          bar: { edge: "top", autoHide: false, ...(p.bar ?? {}) },
          chat: { ...CHAT_DEFAULT, ...(p.chat ?? {}) },
          notes: { ...NOTES_DEFAULT, ...(p.notes ?? {}) },
          music: { ...MUSIC_DEFAULT, ...(p.music ?? {}) },
          media: { ...MEDIA_DEFAULT, ...(p.media ?? {}) },
          browser: { ...BROWSER_DEFAULT, ...(p.browser ?? {}) },
          flood: { ...FLOOD_DEFAULT, ...(p.flood ?? {}) },
        };
      },
    },
  ),
);

export const desk = () => useDesk.getState();

// The open game outlives a reload of this window (not a fresh start), so characters mid-game keep their game tools
// and the board comes back where it was.
if (typeof sessionStorage !== "undefined") {
  try {
    const g = JSON.parse(sessionStorage.getItem("pdd-open-game") ?? "null") as GameState | null;
    if (g && typeof g === "object" && g.kind && g.slug) useDesk.setState({ game: g });
  } catch {
    /* nothing to bring back */
  }
  useDesk.subscribe((s, prev) => {
    if (s.game === prev.game) return;
    try {
      if (s.game) sessionStorage.setItem("pdd-open-game", JSON.stringify(s.game));
      else sessionStorage.removeItem("pdd-open-game");
    } catch {
      /* storage full or blocked: the game just won't come back after a reload */
    }
  });
}

// The relay needs to know where Python is, when it was set in Connections → Web.
pythonFrom(() => useDesk.getState().net.python);
noticesFrom((text) => useDesk.getState().say(text));
