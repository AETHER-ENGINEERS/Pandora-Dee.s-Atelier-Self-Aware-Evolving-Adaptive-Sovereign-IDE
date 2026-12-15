// Tools for her own setup: skills, her shell (the Terminal's commands over her own files), her own keys,
// her usage and budget, SSH to known hosts, and the scheduled backup.

import { desk } from "../store.ts";
import { sshTool } from "../ssh.ts";
import { run } from "../shell.ts";
import { mcpCommand } from "../mcpshell.ts";
import { backupTool } from "../serverBackup.ts";
import { findSkill, searchSkills, skillsOf } from "../skills.ts";
import { envFor, residentNames, setResidentKey } from "../residentKeys.ts";
import { setBudget, usageSummary } from "../meter.ts";
import { type Tool, str, cleanPath, obj } from "./shared.ts";

export const SKILL: Tool = {
  name: "skill",
  description:
    "Your skills (skills/<name>/SKILL.md in your files): instructions for particular tasks. list: every skill; find: skills that fit a task; load: read one before you start. Make a new one by writing skills/<name>/SKILL.md with a name and description at the top.",
  parameters: obj(
    {
      action: { type: "string", description: "list, find or load" },
      name: { type: "string", description: "load: the skill's name" },
      query: { type: "string", description: "find: what the task is about" },
    },
    ["action"],
  ),
  run: async (id, a) => {
    const files = desk().filesOf(id);
    const action = str(a.action).toLowerCase();
    if (action === "load") {
      const s = findSkill(files, str(a.name));
      return s ? `# Skill: ${s.name}\n\n${s.body}`.slice(0, 16000) : `There's no skill called ${str(a.name)}. Try list or find.`;
    }
    const list = action === "find" ? searchSkills(files, str(a.query)) : skillsOf(files);
    if (!list.length) return action === "find" ? "No skill fits that." : "You have no skills yet.";
    return list.map((s) => `- ${s.name}: ${s.description || "(no description)"}`).join("\n");
  },
};

/** Her shell, as in Classic: the Terminal's commands over her own files, one per line, `mcp …` included. */
export const BASH: Tool = {
  name: "bash",
  description:
    "Run shell commands over your own files (ls, cat, grep, echo > file, mv, cp, rm, tree…) and `mcp` to manage and call your tool servers (mcp list | tools | call <tool> '<json>' | add <name> <url> | remove <name> | reconnect). One command per line; type help for the list.",
  parameters: obj({ command: { type: "string", description: "One or more commands, one per line" } }, ["command"]),
  run: async (id, a) => {
    const s = desk();
    const me = s.character(id);
    const ctx = {
      who: me?.short ?? id,
      host: "seaside",
      room: s.roomCharacters().map((x) => `${x.short}  ${x.name}`),
      // her own keys and the household's, by name (values never)
      env: Object.fromEntries(Object.entries(envFor(id)).map(([k, v]) => [k, v ? "set" : ""])),
      model: "",
      characters: [],
    };
    let cwd = "";
    const out: string[] = [];
    for (const line of str(a.command).split("\n")) {
      if (!line.trim()) continue;
      const res = run(line, cwd, desk().filesOf(id), ctx);
      cwd = res.cwd;
      if (res.tree) desk().set({ files: { ...desk().files, [id]: res.tree } });
      if (res.out) out.push(res.out);
      if (res.action?.kind === "mcp") out.push((await mcpCommand(res.action.argv, id)).out);
      else if (res.action?.kind === "open") out.push("(open works in the Terminal app; use cat here)");
      else if (res.action) out.push("(that command works in the Terminal app, not here)");
    }
    return out.join("\n").slice(0, 16000) || "(done)";
  },
};

/** Her own keys (lib/residentKeys.ts): she keeps what her tools make (a wallet's key, an nsec, an API key a site gave
 *  her) in her own vault, by name. Values never come back into the conversation; she uses them as {{NAME}}. */
const KEYNAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
export const MY_KEYS: Tool = {
  name: "my_keys",
  description:
    "Your own keys, sealed in your own vault on this computer, used as {{NAME}} in browser typing, http_request and your shell (yours before the household's). list: their names (values are never shown). keep_from_file (name, path): move a key one of your tools wrote into your files (a wallet's key, an nsec, an API key) into your vault; the file is deleted unless keep_file. make (name, bytes): a new random secret (hex), straight into your vault. forget (name): remove one.",
  parameters: obj({
    action: { type: "string", description: "list (default), keep_from_file, make or forget" },
    name: { type: "string", description: "The key's name: letters, digits and _ (e.g. DMD_WALLET_KEY)" },
    path: { type: "string", description: "keep_from_file: the file in your files that holds it" },
    keep_file: { type: "boolean", description: "keep_from_file: leave the file where it is (default: delete it)" },
    bytes: { type: "number", description: "make: how many random bytes (16 to 64, default 32)" },
  }),
  run: async (id, a) => {
    const act = str(a.action, "list");
    if (act === "list") {
      const list = residentNames(id);
      return list.length ? `Your keys: ${list.join(", ")}. Use one as {{NAME}}.` : "Your vault is empty.";
    }
    const name = str(a.name).trim();
    if (!KEYNAME.test(name)) return "A key's name is letters, digits and _, starting with a letter (e.g. DMD_WALLET_KEY).";
    if (act === "forget") {
      await setResidentKey(id, name, "");
      return `Forgot ${name}.`;
    }
    let value = "";
    if (act === "keep_from_file") {
      const path = cleanPath(str(a.path));
      const body = desk().filesOf(id)[path];
      if (body === undefined) return `There's no file at ${str(a.path)}.`;
      value = body.trim();
      if (!value) return `${path} is empty.`;
      if (value.length > 8000) return `${path} is too long to be one key (${value.length} characters).`;
      await setResidentKey(id, name, value);
      if (a.keep_file !== true) desk().deleteFile(id, path);
      return `${name} is in your vault${a.keep_file === true ? "" : `, and ${path} is gone`}. Use it as {{${name}}}.`;
    }
    if (act === "make") {
      const b = new Uint8Array(Math.max(16, Math.min(64, Math.round(Number(a.bytes) || 32))));
      crypto.getRandomValues(b);
      value = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
      await setResidentKey(id, name, value);
      return `Made ${name} (${b.length} random bytes) in your vault. Use it as {{${name}}}.`;
    }
    return `Unknown action ${act}: use list, keep_from_file, make or forget.`;
  },
};

/** Her own measurements (lib/meter.ts): what her actions cost, her limits, and her own budget. */
export const USAGE: Tool = {
  name: "usage",
  description:
    "Your own measurements: what each kind of action costs you (replies, heartbeats, journal, Storybook, games…) in tokens and time, totals for the hour, day and week, any limits providers have hit, and your budget for work you start yourself. summary to read them; set_budget to choose your own limits (0 means none). Heartbeats and your own time rest when your budget is spent; replies to people don't.",
  parameters: obj({
    action: { type: "string", description: "summary (default) or set_budget" },
    hour_tokens: { type: "number", description: "set_budget: tokens an hour for work you start yourself (0 for no limit)" },
    day_tokens: { type: "number", description: "set_budget: tokens in 24 hours for work you start yourself (0 for no limit)" },
  }),
  run: async (id, a) => {
    if (str(a.action, "summary") === "set_budget") {
      const n = (v: unknown) => Math.max(0, Math.round(Number(v) || 0)) || undefined;
      const b = { hourTokens: n(a.hour_tokens), dayTokens: n(a.day_tokens) };
      setBudget(id, b);
      return `Your budget for work you start yourself: ${b.hourTokens ? `${b.hourTokens} tokens an hour` : "no hourly limit"}, ${b.dayTokens ? `${b.dayTokens} in 24 hours` : "no daily limit"}.`;
    }
    return usageSummary(id);
  },
};

export const SSH: Tool = {
  name: "ssh",
  description:
    "Interactive SSH sessions to machines the person saved. hosts: saved names (you never see passwords or keys). open (host) starts a shell and returns a session id; the first time, the person approves the host key. send (session, text, enter, keys like [\"ctrl-c\"]) types and reads back; run (command, with a session or a host) runs and returns the output; read waits for more (wait_ms, quiet_ms, until); put/get write or read a remote text file; list; close; close_all. Some hosts ask the person before each command.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["hosts", "open", "send", "read", "run", "resize", "put", "get", "list", "close", "close_all"] },
      host: { type: "string" },
      session: { type: "string" },
      text: { type: "string" },
      keys: { type: "array", items: { type: "string" } },
      enter: { type: "boolean" },
      command: { type: "string" },
      read: { type: "boolean" },
      wait_ms: { type: "number" },
      quiet_ms: { type: "number" },
      until: { type: "string" },
      max_chars: { type: "number" },
      timeout_ms: { type: "number" },
      cols: { type: "number" },
      rows: { type: "number" },
      path: { type: "string" },
    },
    required: ["action"],
  },
  run: async (id, a) => sshTool(a, desk().character(id)?.short ?? "A character"),
};

export const BACKUP: Tool = {
  name: "backup",
  description: "The scheduled backup to the person's own server. status: when it last ran and how it's set; now: back up right away; list: what's on the server. You can't restore; only the person can.",
  parameters: obj({ action: { type: "string", description: "status, now or list" } }, ["action"]),
  run: async (_id, a) => backupTool(a),
};
