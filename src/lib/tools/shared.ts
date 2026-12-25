// Shared by every tool file in src/lib/tools/: who is asking (Scope), one turn (TurnCtx), the Tool shape,
// and small helpers. The index of the tools is src/lib/tools.ts.

import type { ToolSpec } from "../model.ts";

/** Who is asking: the locksmith (the person who holds the keys: everything), an admin (messenger powers) or the public (their own chat). */
export type Scope = "locksmith" | "admin" | "public";

/** One character's turn: who it's for and where it came from. */
export type TurnCtx = {
  charId: string;
  scope: Scope;
  source: "desk" | "discord" | "vector";
  chatId?: string;
  msgId?: string;
  isGroup?: boolean;
  senderName?: string;
  /** Deferred MCP tools loaded with tool_search during this turn. */
  loaded: Set<string>;
  /** The connection and model she's thinking with this turn (for her adventure log). */
  model?: string;
  /** Pictures a tool took for her to see (her browser tab): shown to the model after the tool's result. */
  seen?: { data: string; mime: string }[];
  /** What that picture is, when it isn't her browser tab ("The picture you made"). */
  seenAs?: string;
};

export type Tool = ToolSpec & { run: (charId: string, args: Record<string, unknown>, ctx: TurnCtx) => Promise<string> };

export const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : v == null ? fallback : String(v));

export function cleanPath(p: string) {
  return p
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
}

export function obj(props: Record<string, { type: string; description: string }>, required: string[] = []) {
  return { type: "object", properties: props, required };
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const n = (v: unknown) => Math.round(Number(v) || 0);
export const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
