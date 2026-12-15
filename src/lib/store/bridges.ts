// Bridges (Discord, Vector) and MCP servers: their settings and how their tools are shown. Handed on by src/lib/store.ts.

import type { Via } from "../outbound.ts";

export type BridgeId = "discord" | "vector";

export type Bridge = {
  enabled: boolean;
  url: string;
  keyName: string;
  /** Your own user id (Discord) or npub (Vector): gets keyholder treatment. */
  owner: string;
  /** Admin ids (residents): messenger powers, no files. Everyone else is the public. */
  residents: string;
  /** What the characters call you to other people. */
  ownerName: string;
  /** Which character answers there by default. Naming another character in the message works too. */
  answerAs: string;
  /** When to answer in group channels: mentioned or replied to, a trigger word, or every message. */
  trigger: "mention" | "name" | "all";
  /** Trigger words, besides the characters' names (comma separated). */
  words: string;
  /** Channel ids or names to take part in. Empty = only DMs and mentions. */
  channels: string;
  dms: "anyone" | "residents" | "owner" | "off";
  pollSeconds: number;
  /** Secretary: where messages for you go. "inbox" files them; "now" also messages you straight away. */
  notify: "inbox" | "now";
  /** File messages the characters didn't answer (DM policy) in the inbox too. */
  inboxUnanswered: boolean;
  /** Let the characters see pictures people send (needs a vision model). */
  images: boolean;
  /** Wake the characters when a Mini App they joined gets new moves. */
  xdcWake: boolean;
  /** Vector: accept community invites from admins only, or from anyone. */
  autoJoin: "admins" | "anyone";
  /** Discord: what you call the server archive. */
  archiveName: string;
};

export const BRIDGE_DEFAULT = (id: BridgeId): Bridge => ({
  enabled: false,
  url: id === "discord" ? "http://localhost:8788/mcp" : "http://localhost:8787/mcp",
  keyName: id === "discord" ? "DISCORD_BRIDGE_TOKEN" : "VECTOR_BRIDGE_TOKEN",
  owner: "",
  residents: "",
  answerAs: "dee",
  trigger: "name",
  channels: "",
  dms: "anyone",
  pollSeconds: 5,
  ownerName: "",
  words: "",
  notify: "inbox",
  inboxUnanswered: true,
  images: true,
  xdcWake: true,
  autoJoin: "admins",
  archiveName: "",
});

export type Exposure = "codemode" | "deferred" | "direct" | "hidden";

export type McpServer = {
  id: string;
  name: string;
  url: string;
  /** Sent as Authorization: Bearer, from Keys. */
  keyName: string;
  enabled: boolean;
  /** How its tools reach the characters. */
  exposure?: Exposure;
  /** Per tool (exact name or * pattern) overrides of exposure. */
  toolExposure?: Record<string, Exposure>;
  /** Extra headers; values may use ${KEY_NAME} from Keys. */
  headers?: Record<string, string>;
  timeout?: number;
  description?: string;
  /** How requests are sent; empty follows Connections → Web's default. */
  via?: Via;
  /** A character's own server (from her mcp.json): only she gets its tools. Empty: every character. */
  owner?: string;
  /** A program the desktop runs and talks to over its stdin/stdout (mcp.json "command"), once the locksmith allows it.
   *  ${KEY_NAME} in args and env come from Keys. */
  stdio?: StdioSpec;
};

export type StdioSpec = { command: string; args?: string[]; env?: Record<string, string>; cwd?: string };
