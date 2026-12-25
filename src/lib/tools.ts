// What characters can do besides talk. Every tool works on the character's own files
// unless it says otherwise; anything that reaches past this computer checks privacy first.
//
// This file chooses a turn's tools and runs them. Each tool lives in src/lib/tools/, by feature:
//   shared.ts     who is asking (Scope, TurnCtx), the Tool shape, small helpers
//   memory.ts     MEMORY.md and the journal; memory and embeddings (vector memory)
//   system.ts     skills, her shell (bash), her own keys, her usage, SSH, the backup
//   browser.ts    the desktop's real browser, one tab per character
//   base.ts       her files, remembering, the watcher, the journal, and playing games
//   web.ts        web search, web fetch, HTTP requests
//   messaging.ts  Vector, Discord, its history, and passing a message on to the locksmith
//   apps.ts       Games & Apps, and the Workshop log
//   mcp.ts        MCP tools: tool search, codemode, resources
//   notes.ts      the notes in the vault
//   media.ts      cats, music, making pictures and songs

import { desk } from "./store.ts";
import { allowed } from "./privacy.ts";
import { links } from "./connections.ts";
import { type TurnCtx, type Tool, str } from "./tools/shared.ts";
import { MEMORY, EMBEDDINGS } from "./tools/memory.ts";
import { SKILL, BASH, MY_KEYS, USAGE, SSH, BACKUP } from "./tools/system.ts";
import { BROWSER } from "./tools/browser.ts";
import { BASE } from "./tools/base.ts";
import { WEB, HTTP } from "./tools/web.ts";
import { VECTOR_TOOL, DISCORD_TOOL, DISCORD_HISTORY, NOTIFY } from "./tools/messaging.ts";
import { APPS } from "./tools/apps.ts";
import { mcpTools } from "./tools/mcp.ts";
import { NOTES_TOOLS } from "./tools/notes.ts";
import { CATS_TOOL, MUSIC_TOOL, MAKE_PICTURE, MAKE_SONG, LOOK_AT_PICTURE, CUT_OUT_PICTURE, ENGINE_SETTINGS } from "./tools/media.ts";
export { cleanPath, type Scope, type TurnCtx } from "./tools/shared.ts";
export { addJournal, addToMemory, forgetMemory, memoryLines } from "./tools/memory.ts";

/** Classic's names for the note tools. */
const NOTE_ALIASES: Record<string, string> = { read: "note_read", write: "note_write", edit: "note_edit", notify_owner: "notify_locksmith" };

/** For a game turn: only the tools for playing (the screen, the game's updates, sending a move), so a model that
 *  would rather talk than pick from thirty tools sees just what the turn is for. */
const GAME_TOOLS = new Set(["game_screen", "game_seat_act", "game_plan", "app_updates", "app_send_live", "app_send_update"]);
export function gameToolsFor(): Tool[] {
  return BASE.filter((t) => GAME_TOOLS.has(t.name));
}

/** The tools a character gets for this turn, by who is asking. */
export function toolsFor(ctx: TurnCtx): Tool[] {
  const s = desk();
  const web = allowed(s.privacy, "web");
  const vector = Boolean(links.client("bridge:vector"));
  const discord = Boolean(links.client("bridge:discord"));
  if (ctx.scope !== "locksmith") {
    const list: Tool[] = [];
    if (ctx.source === "vector" && vector) list.push(VECTOR_TOOL);
    if (ctx.source === "discord" && discord) list.push(DISCORD_TOOL, DISCORD_HISTORY);
    if (ctx.source !== "desk") list.push(NOTIFY);
    if (web) list.push(WEB[0]);
    return list;
  }
  const list = [...BASE, BASH, MEMORY, EMBEDDINGS, SKILL, USAGE, MY_KEYS, ...NOTES_TOOLS, MUSIC_TOOL, CATS_TOOL, LOOK_AT_PICTURE, CUT_OUT_PICTURE, APPS, NOTIFY];
  if (web) list.push(...WEB, HTTP, BROWSER);
  if (vector) list.push(VECTOR_TOOL);
  if (discord) list.push(DISCORD_TOOL, DISCORD_HISTORY);
  if (s.sshOn && allowed(s.privacy, "ssh")) list.push(SSH);
  if (s.media.characterTools) {
    if (s.media.images.some((e) => e.enabled)) list.push(MAKE_PICTURE);
    if (s.media.songs.some((e) => e.enabled)) list.push(MAKE_SONG);
    if (s.media.images.some((e) => e.enabled) || s.media.songs.some((e) => e.enabled)) list.push(ENGINE_SETTINGS);
  }
  if (s.backup.url) list.push(BACKUP);
  list.push(...mcpTools(ctx));
  return list;
}

export async function runTool(tools: Tool[], ctx: TurnCtx, name: string, args: Record<string, unknown>): Promise<{ ok: boolean; text: string }> {
  // Classic's names (read, write, edit, notify_owner) are understood too.
  const tool = tools.find((t) => t.name === name) ?? tools.find((t) => t.name === NOTE_ALIASES[name]);
  if (!tool) return { ok: false, text: `There's no tool called ${name} available here.` };
  try {
    return { ok: true, text: await tool.run(ctx.charId, args, ctx) };
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : String(e) };
  }
}

export function describeCall(name: string, args: Record<string, unknown>) {
  const target = str(args.path ?? args.query ?? args.url ?? args.folder ?? args.title ?? args.fact ?? args.host ?? args.app ?? "");
  const label: Record<string, string> = {
    files_list: "looked through files",
    file_read: "read",
    file_write: "wrote",
    file_append: "added to",
    files_search: "searched files for",
    remember: "remembered",
    memory: "used memory",
    music: "used the music player",
    make_picture: "made a picture of",
    look_at_picture: "looked at",
    make_song: "started a song:",
    note_read: "read the note",
    note_write: "wrote the note",
    note_edit: "edited the note",
    notes_search: "searched notes for",
    note_links: "looked at the links of",
    open_note: "showed you",
    tasks: "looked at tasks",
    skill: "looked at skills",
    journal_write: "wrote in the journal",
    game_screen: "looked at the screen",
    game_seat_act: "used their own screen",
    game_plan: `planned (${str(args.action)})`,
    watcher: `used the watcher (${str(args.action)})`,
    app_updates: "checked the game state",
    app_send_update: "made a move",
    app_send_live: "spoke to the app",
    web_search: "searched the web for",
    web_fetch: "read",
    http_request: "called",
    vector: `used Vector (${str(args.action)})`,
    discord: `used Discord (${str(args.action)})`,
    discord_history: "searched the Discord archive for",
    notify_locksmith: "passed a message on to you",
    notify_owner: "passed a message on to you",
    ssh: `SSH ${str(args.action)}`,
    backup: `backup ${str(args.action)}`,
    apps: `apps ${str(args.action)}`,
    tool_search: "looked for tools to",
    codemode: "ran a tool script",
    list_mcp_resources: "listed resources",
    read_mcp_resource: "read a resource",
  };
  const verb = label[name] ?? `used ${name.replace(/^mcp__/, "").replace("__", " → ")}`;
  return target ? `${verb} ${target.slice(0, 60)}` : verb;
}
