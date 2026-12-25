// Conversations: the inbox, rooms, saved chats, chat settings, mail from outside, each character's own settings,
// and memory settings. Handed on by src/lib/store.ts.

import type { OwnTime } from "../ownTimeCore.ts";
import type { Character, Look } from "../characters.ts";
import type { AvatarAsset } from "../../ui/FullAvatar.tsx";

export type InboxItem = { id: string; at: number; from: string; where: string; via: "vector" | "discord" | "desk"; text: string; note?: string; urgent?: boolean; done?: boolean };

/** A saved conversation. The open one's messages live in `messages`; the others are files in the vault. */
/** A room of its own (lib/rooms.ts): a device's, which others can join. The Home room is the one every desk had. */
export type RoomMeta = { id: string; name: string; device: string; made: number };

export type ChatMeta = {
  id: string;
  title: string;
  created: number;
  updated: number;
  count: number;
  /** Summary of the earlier part, after compacting. */
  summary?: string;
  /** Messages up to this time are covered by the summary and no longer sent. */
  summaryUpTo?: number;
};

/** How conversations are handled. Everything beyond the basics starts off. */
export type ChatPrefs = {
  /** Most recent messages sent with each turn. */
  historyLimit: number;
  /** Ollama context window (num_ctx); 0 leaves the model's own. */
  numCtx: number;
  /** Compact once this many messages have built up since the last summary; 0 = never. */
  compactAfter: number;
  /** Messages kept word for word when compacting. */
  keepRecent: number;
  /** Compact when the conversation is about this % of the context window; 0 = never. */
  compactAtPct: number;
  /** Connection and model that write summaries; empty = the character's own. */
  compactConn: string;
  compactModel: string;
  /** Put the date and time on every message the characters read. */
  stampTimes: boolean;
  /** When a chat ends (new chat, switching away), characters journal it. */
  autoJournal: boolean;
  /** ...and keep what they learned in memory. */
  learnFacts: boolean;
  /** ...and write the chat as the next scene of its branch's book, in two voices (lib/storybook.ts). */
  storybook: boolean;
  /** Log each reply for fine-tuning (kept on this computer). */
  trajectories: boolean;
  /** With many skills: hide the list and let characters look skills up with find. */
  skillRouter: boolean;
  /** A reasoning model's thinking: folded above the reply, open, or not shown. */
  thinking: "collapsed" | "open" | "hidden";
  /** Ask Ollama's reasoning models to think (think: true). */
  askThink: boolean;
  /** Only the MEMORY.md lines that fit what's being talked about go in the prompt. */
  rankMemory: boolean;
  /** How many lines when ranking. */
  memoryTopK: number;
};

export const CHAT_DEFAULT: ChatPrefs = {
  historyLimit: 40,
  numCtx: 0,
  compactAfter: 0,
  keepRecent: 12,
  compactAtPct: 0,
  compactConn: "",
  compactModel: "",
  stampTimes: false,
  autoJournal: false,
  learnFacts: false,
  storybook: false,
  trajectories: false,
  skillRouter: false,
  thinking: "collapsed",
  askThink: false,
  rankMemory: false,
  memoryTopK: 12,
};

/** One character's own settings. Anything left out follows the shared defaults. */
export type OutsideMail = { id: string; source: "discord" | "vector"; chatId: string; msgId?: string; author: string; text: string; at: number; isGroup: boolean };

export type CharPrefs = {
  look: Look;
  /** A built-in character's card as this desktop has it (store.ts allCharacters): voiced from outside, and pictures
   *  of their own, which take the place of the built-in set (all but the background). Custom characters keep these
   *  on themselves. */
  card?: { outside?: { by: string }; art?: Partial<Character["art"]> } & Partial<Pick<Character, "short" | "tagline" | "traits" | "greeting">>;
  /** Her home is a host (Pandora Dee's home host): she visits this desktop as herself, and her turns here are answered
   *  by her one loop at home, with her own SOUL, memory and tools (server/homeLink.mjs). Her key for it is in her own keys. */
  home?: { host: string; resident: string; as?: string };
  connection?: string;
  model?: string;
  temperature?: number;
  tools?: boolean;
  maxSteps?: number;
  /** How much they tend to say. */
  length?: "short" | "normal" | "long";
  /** volume here is relative to the master voice volume, 0..1.5. */
  voice?: {
    on?: boolean;
    voiceName?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    engine?: string;
    engineVoice?: string;
    /** A recording of how they should sound (a vault path), what's said in it, and how long it is: for engines that clone. */
    sample?: string;
    sampleText?: string;
    sampleSeconds?: number;
  };
  /** Their full avatar (Live2D, VRM, or an animated picture), kept in the vault. */
  avatar?: AvatarAsset;
  /** Vector memory, as in Classic (Config → Embeddings): her memory, journal and notes searchable by meaning. */
  memory?: MemoryPrefs;
  /** Classic's thinkOn: she thinks before answering (models that can). Unset: everyone's setting. */
  think?: boolean;
  /** Classic's journalOn and memoryOn: after a chat, she writes in her journal / keeps what she learned. Unset: everyone's. */
  journal?: boolean;
  learn?: boolean;
  /** Classic's Storybook: after a chat, she writes its next scene. Unset: everyone's. */
  storybook?: boolean;
  /** Classic's helper model (auxProv/auxModel): what her background work runs on (journal, memory, heartbeat). */
  helper?: { connection?: string; model?: string };
  /** Her quick decisions (lib/decide.ts: game steps, quick checks): tried before her helper and her own models. */
  decider?: { connection?: string; model?: string };
  /** Her playing model (games and apps where she has a seat): tried first while she plays (agent.ts chainFor). */
  player?: { connection?: string; model?: string };
  /** Her own budget for work she starts herself (heartbeats, her own time), in tokens: lib/meterCore.ts. She can set it with the usage tool. */
  budget?: { hourTokens?: number; dayTokens?: number };
  /** Time of her own while the house is quiet (lib/ownTimeCore.ts). Off until switched on. */
  ownTime?: OwnTime;
  /** Her files on disk too (lib/bodies.ts), in Classic's layout, so her other bodies share them. Off until switched on. */
  body?: boolean;
  /** Classic's heartbeat: she checks in on her own, every so often, within her hours (lib/heartbeat.ts). */
  heartbeat?: { on: boolean; everyMin: number; from: string; to: string; prompt: string };
};

export type MemoryPrefs = {
  /** Keep her index of memory, journal (and notes) with embeddings. Off: keyword search only. */
  vectors?: boolean;
  /** Only the memory lines that fit the conversation go in the prompt, ranked by meaning and keywords. */
  rag?: boolean;
  /** How many lines when ranking. */
  ragK?: number;
  /** Index her other notes too, not only memory and journal. */
  notes?: boolean;
  /** The connection and model that make the embeddings (empty: her own connection, then Ollama on this computer). */
  connection?: string;
  model?: string;
};
