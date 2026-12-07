// What characters can do besides talk. Every tool works on the character's own files
// unless it says otherwise; anything that reaches past this computer checks privacy first.

import { desk } from "./store.ts";
import { allowed } from "./privacy.ts";
import type { ToolSpec } from "./model.ts";
import { links } from "./connections.ts";
import { fillSecrets, httpRequest, redact, webFetch, webSearch, type HttpArgs } from "./net.ts";
import { discordHistory, discordTool, notifyLocksmith, saveToVault, vectorTool } from "./messengers.ts";
import { allMcp, callMcp, listResources, readResource, runCodemode, searchMcp, specOf } from "./mcptools.ts";
import { sshTool } from "./ssh.ts";
import { run } from "./shell.ts";
import { mcpCommand } from "./mcpshell.ts";
import { backupTool } from "./serverBackup.ts";
import { gameScreen } from "./bus.ts";
import { changePlans, loadPlans, plansLine } from "./plans.ts";
import { answerFlag, answerPuzzle, findThreads, readWatcher, rememberWhy, WATCHER_FILE } from "./watcher.ts";
import { aiAddr, appSaid, describeRows, library, lanternLine, recentLive, sendLive, sendUpdate, type SavedGame } from "./xdc.ts";
import { moveDigest, pageRows } from "./xdcRows.ts";
import { findSkill, searchSkills, skillsOf } from "./skills.ts";
import { allTasks, baseOf, cleanVaultPath, isNote, loadNotes, noteName, noteTags, resolveNote, searchNotes, tasksIn, toggleTaskText, useNotes, vaultIndex, writeNote } from "./notes.ts";
import { openNote } from "../ui/noteNav.ts";
import { envFor, residentNames, setResidentKey } from "./residentKeys.ts";
import { setBudget, usageSummary } from "./meter.ts";
import { hostOf, LOG_HEADER, logLine, logPath, macroPath, noteSeen, noteStep, type Trail } from "./adventureCore.ts";
import { addToCollection, AUTO_COLLS, compareTexts, memoryPrefs, memoryStatus, rebuildMemory, removeFromIndex, searchMemory, syncMemory } from "./vecmem.ts";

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
};

type Tool = ToolSpec & { run: (charId: string, args: Record<string, unknown>, ctx: TurnCtx) => Promise<string> };

const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : v == null ? fallback : String(v));

export function cleanPath(p: string) {
  return p
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
}

function obj(props: Record<string, { type: string; description: string }>, required: string[] = []) {
  return { type: "object", properties: props, required };
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function addToMemory(charId: string, fact: string, section = "What I've learned") {
  const s = desk();
  const tree = s.filesOf(charId);
  const memo = tree["MEMORY.md"] ?? "# Memory\n";
  const heading = `## ${section}`;
  let next: string;
  if (memo.includes(heading)) {
    const at = memo.indexOf(heading) + heading.length;
    const rest = memo.slice(at);
    const nextHeading = rest.search(/\n## /);
    const insertAt = nextHeading >= 0 ? at + nextHeading : memo.length;
    next = `${memo.slice(0, insertAt).replace(/\n*$/, "")}\n- ${fact}\n${memo.slice(insertAt)}`;
  } else {
    next = `${memo.replace(/\n*$/, "")}\n\n${heading}\n- ${fact}\n`;
  }
  s.writeFile(charId, "MEMORY.md", next);
}

export function addJournal(charId: string, title: string, story: string, nextStep: string) {
  const path = `journal/${today()}.md`;
  const entry = `## ${today()} · ${title.trim() || "Untitled"}\n\n${story.trim()}\n\n**Next:** ${nextStep.trim() || "—"}\n`;
  const s = desk();
  const prev = s.filesOf(charId)[path];
  s.writeFile(charId, path, prev ? `${prev.replace(/\n*$/, "")}\n\n${entry}` : `# Journal · ${today()}\n\n${entry}`);
  return path;
}

/** The lines of MEMORY.md that are kept facts ("- ..."), numbered from 1. */
export function memoryLines(charId: string) {
  const body = desk().filesOf(charId)["MEMORY.md"] ?? "";
  let section = "";
  const out: { n: number; line: number; section: string; text: string }[] = [];
  body.split("\n").forEach((l, i) => {
    const h = /^##\s+(.*)$/.exec(l);
    if (h) section = h[1].trim();
    const b = /^\s*[-*]\s+(.*)$/.exec(l);
    if (b) out.push({ n: out.length + 1, line: i, section, text: b[1].trim() });
  });
  return out;
}

/** Remove kept lines by number or by matching text. Returns how many went. */
export function forgetMemory(charId: string, which: string) {
  const lines = memoryLines(charId);
  const n = Number(which);
  const q = which.trim().toLowerCase();
  const gone = Number.isInteger(n) && n > 0 ? lines.filter((l) => l.n === n) : q ? lines.filter((l) => l.text.toLowerCase().includes(q)) : [];
  if (!gone.length) return 0;
  const drop = new Set(gone.map((l) => l.line));
  const body = desk().filesOf(charId)["MEMORY.md"] ?? "";
  desk().writeFile(charId, "MEMORY.md", body.split("\n").filter((_, i) => !drop.has(i)).join("\n"));
  return gone.length;
}

const MEMORY: Tool = {
  name: "memory",
  description:
    "Your long-term memory (MEMORY.md). save: keep one short line; list: every kept line, numbered; search: lines matching words; forget: remove a line by its number or by words it contains.",
  parameters: obj(
    {
      action: { type: "string", description: "save, list, search or forget" },
      text: { type: "string", description: "save: the line to keep · search: words to look for · forget: the line's number, or words it contains" },
      section: { type: "string", description: "save: one of What I've learned, How I work now, Open threads that still pull, Notes to self" },
    },
    ["action"],
  ),
  run: async (id, a) => {
    const action = str(a.action).toLowerCase();
    const text = str(a.text);
    if (action === "save") {
      if (!text.trim()) return "Nothing to save.";
      addToMemory(id, text.replace(/\n+/g, " ").slice(0, 400), str(a.section, "What I've learned") || "What I've learned");
      return "Kept in MEMORY.md.";
    }
    const lines = memoryLines(id);
    if (action === "list") return lines.length ? lines.map((l) => `${l.n}. [${l.section || "Memory"}] ${l.text}`).join("\n") : "Your memory has no kept lines yet.";
    if (action === "search") {
      // with vector memory on, search memory and journal by meaning as well as words (as Classic does)
      if (memoryPrefs(id).vectors && text.trim()) {
        const r = await searchMemory(id, text, { k: 10 }).catch(() => undefined);
        if (r?.hits.length) return (r.note ? `[${r.note}]\n` : "") + r.hits.map((h) => `${h.coll}${h.head ? ` · ${h.head}` : ""}: ${h.text.replace(/\s+/g, " ").slice(0, 300)}`).join("\n");
      }
      const words = text.toLowerCase().split(/\W+/).filter(Boolean);
      const hits = lines.filter((l) => words.some((w) => l.text.toLowerCase().includes(w)));
      return hits.length ? hits.map((l) => `${l.n}. [${l.section || "Memory"}] ${l.text}`).join("\n") : "Nothing in your memory matches.";
    }
    if (action === "forget") {
      const n = forgetMemory(id, text);
      return n ? `Forgot ${n} line${n === 1 ? "" : "s"}.` : "Nothing matched, so nothing was forgotten. Use list to see the numbers.";
    }
    return "Use save, list, search or forget.";
  },
};

const EMBEDDINGS: Tool = {
  name: "embeddings",
  description:
    "Your vector memory: memory, journal, notes and your own collections, searched by meaning and keywords together. search: find passages (query; collection: memory, journal, notes, or your own, comma-separated, empty = all; mode: hybrid, semantic or keyword; k); add: store texts in a collection of your own (collection, text or texts); index: embed your notes (path to limit it); remove: by id, source or collection; compare: how close two texts are in meaning (a, b); rebuild: after changing the embedding model; status.",
  parameters: obj(
    {
      action: { type: "string", description: "search, add, index, remove, compare, rebuild or status" },
      query: { type: "string", description: "search: what to look for" },
      collection: { type: "string", description: "Collection name(s), comma-separated" },
      mode: { type: "string", description: "search: hybrid (default), semantic or keyword" },
      k: { type: "number", description: "search: how many results (1-30)" },
      text: { type: "string", description: "add: the text to store" },
      texts: { type: "array", description: "add: several texts to store" },
      source: { type: "string", description: "add: where it came from · remove: remove everything from this source" },
      head: { type: "string", description: "add: a short title" },
      path: { type: "string", description: "index: only notes under this folder" },
      id: { type: "number", description: "remove: one text by its id" },
      a: { type: "string", description: "compare: the first text" },
      b: { type: "string", description: "compare: the second text" },
    },
    ["action"],
  ),
  run: async (id, a) => {
    const action = str(a.action, "status").toLowerCase();
    const colls = a.collection ? str(a.collection).split(/\s*,\s*/).filter(Boolean) : null;
    const vectors = Boolean(memoryPrefs(id).vectors);
    if (action === "status") {
      const s = await memoryStatus(id);
      return (
        `Vector memory is ${vectors ? "on" : "off (keyword search only; it can be switched on in Characters → your profile → memory)"}. Embedding model: ${s.model || s.want}${s.dim ? ` (${s.dim} numbers per text)` : " (nothing embedded yet)"} via ${s.via}.\n` +
        (s.collections.length ? s.collections.map((c) => `- ${c.name}: ${c.chunks} texts, ${c.embedded} embedded`).join("\n") : "The index is empty.") +
        (s.error ? `\nLast problem: ${s.error}` : "")
      );
    }
    if (["search", "find", "query"].includes(action)) {
      const q = str(a.query ?? a.text);
      if (!q.trim()) return "search needs a query.";
      const mode = (["hybrid", "semantic", "keyword"].includes(str(a.mode)) ? str(a.mode) : "hybrid") as "hybrid" | "semantic" | "keyword";
      const r = await searchMemory(id, q, { colls, k: Math.max(1, Math.min(30, Number(a.k) || 8)), mode });
      if (!r.hits.length) return `Nothing found${colls ? ` in ${colls.join(", ")}` : ""}${r.note ? ` (${r.note})` : ""}. Use the index action to add your notes first, or store text with add.`;
      return (
        (r.note ? `[${r.note}]\n` : "") +
        r.hits
          .map((h, i) => `${i + 1}. [${h.coll}${h.src && h.coll !== "memory" ? ` · ${h.src}` : ""}${h.head && h.coll === "notes" ? ` › ${h.head}` : ""}] ${h.text.replace(/\s+/g, " ").slice(0, 400)}  (id ${h.id}${h.distance !== null ? `, similarity ${(1 - h.distance).toFixed(2)}` : ""}${h.kw ? ", keyword match" : ""})`)
          .join("\n")
      );
    }
    if (["add", "store", "save"].includes(action)) {
      const coll = str(a.collection).trim();
      if (!coll) return "add needs a collection name.";
      if (AUTO_COLLS.includes(coll)) return `"${coll}" is filled from your files by itself; pick another collection name (or use the memory tool to remember a fact).`;
      const texts = Array.isArray(a.texts) ? a.texts.map((t) => str(t)) : [str(a.text)];
      let n = 0, err = "";
      for (const t of texts) {
        if (!t.trim()) continue;
        const r = await addToCollection(id, coll, t, str(a.source), str(a.head));
        if (r.added) n++;
        if (r.error) err = r.error;
      }
      return `Stored ${n} text${n === 1 ? "" : "s"} in "${coll}".` + (err ? ` Not embedded yet (${err}); keyword search still finds ${n === 1 ? "it" : "them"}.` : vectors ? "" : " (Keyword search only while vector memory is off.)");
    }
    if (action === "index") {
      const path = a.path ? cleanPath(str(a.path)) : "";
      const r = await syncMemory(id, { notes: true, path });
      const s = await memoryStatus(id);
      const n = s.collections.find((c) => c.name === "notes");
      return `Indexed your notes${path ? ` under ${path}` : ""}: ${r.added} new, ${r.removed} removed, ${r.embedded} embedded; "notes" holds ${n?.chunks ?? 0} passages.` + (r.error ? ` Problem: ${r.error}` : "");
    }
    if (["remove", "delete", "forget"].includes(action)) {
      const n = await removeFromIndex(id, { id: a.id ? Number(a.id) : undefined, coll: colls?.[0], src: str(a.source ?? a.path) || undefined });
      return `Removed ${n} text${n === 1 ? "" : "s"} from the index.`;
    }
    if (["compare", "similar", "similarity"].includes(action)) {
      if (!a.a || !a.b) return "compare needs texts a and b.";
      const d = await compareTexts(id, str(a.a), str(a.b));
      return `Cosine similarity ${d.toFixed(3)} (1 = same meaning, near 0 = unrelated).`;
    }
    if (action === "rebuild") {
      const r = await rebuildMemory(id);
      return `Rebuilt: ${r.added} texts, ${r.embedded} embedded.` + (r.error ? ` Problem: ${r.error}` : "");
    }
    return `Unknown action "${action}" (use search, add, index, remove, compare, rebuild or status).`;
  },
};

const SKILL: Tool = {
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
const BASH: Tool = {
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

/** The desktop's real browser (server/engine.mjs read/act): each character works in her own tab, which shows in the
 *  Browser window, so people can watch and take over. */
const herTab = new Map<string, string>();
async function engineCall<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/engine", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error || `The browser answered ${r.status}.`);
  return j as T;
}
type PageRead = { title: string; url: string; items: string[]; text: string; humanCheck: boolean };
const pageText = (r: PageRead) =>
  redact(
    `${r.title}\n${r.url}\n\nThings you can use:\n${r.items.join("\n") || "(none)"}\n\nThe page:\n${r.text}`,
  );
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Her adventure log (lib/adventureCore.ts): where she went, what she met, what she did, how it went. */
const trails = new Map<string, Trail>();
function logIt(id: string, model: string | undefined, lines: string[]) {
  if (!lines.length) return;
  const now = Date.now();
  const path = logPath(now);
  const had = desk().filesOf(id)[path];
  desk().writeFile(id, path, (had ?? LOG_HEADER) + lines.map((l) => logLine(now, model, l)).join("\n") + "\n");
}
function seenNow(id: string, model: string | undefined, r: PageRead) {
  const { trail, lines } = noteSeen(trails.get(id) ?? {}, { host: hostOf(r.url), humanCheck: r.humanCheck }, Date.now());
  trails.set(id, trail);
  logIt(id, model, lines);
}

/** Her recordings: steps saved while recording, kept in her files as macros/<name>.json, to run again. */
type Step = Record<string, unknown> & { action: string };
const recording = new Map<string, { name: string; steps: Step[] }>();
const HANDS = ["move", "click_at", "double_click_at", "right_click_at", "mouse_down", "mouse_up", "drag", "wheel", "type_keys", "key"];
const BY_REF = ["click", "type", "select", "press", "scroll"];
const n = (v: unknown) => Math.round(Number(v) || 0);
function stepWords(a: Step): string {
  const at = `${n(a.x)},${n(a.y)}`;
  switch (a.action) {
    case "open": return `opened ${hostOf(str(a.url)) || str(a.url)}`;
    case "look": return "looked";
    case "move": return `moved the mouse to ${at}`;
    case "click_at": return `clicked at ${at}`;
    case "double_click_at": return `double-clicked at ${at}`;
    case "right_click_at": return `right-clicked at ${at}`;
    case "mouse_down": return `pressed the mouse at ${at}`;
    case "mouse_up": return `let go of the mouse at ${at}`;
    case "drag": return `dragged from ${at} to ${n(a.to_x)},${n(a.to_y)}`;
    case "wheel": return "scrolled with the wheel";
    case "type_keys": return "typed";
    case "key": return `pressed ${str(a.key)}`;
    case "click": return `clicked [${n(a.ref)}]`;
    case "type": return `typed into [${n(a.ref)}]`;
    case "select": return `chose in [${n(a.ref)}]`;
    case "press": return `pressed ${str(a.key, "Enter")}`;
    case "scroll": return "scrolled";
    case "back": return "went back";
    default: return a.action;
  }
}

const pathOf = (v: unknown) => {
  if (Array.isArray(v)) return v;
  try {
    const p = JSON.parse(str(v)) as unknown;
    return Array.isArray(p) ? p : undefined;
  } catch {
    return undefined;
  }
};

/** When she uses her browser, the Browser window comes forward on her tab, so whoever is here sees what she sees. */
async function showHerTab(t: string) {
  const s = desk();
  if (s.browser.mode !== "full") s.set({ browser: { ...s.browser, mode: "full" } });
  s.openApp("browser");
  await engineCall({ op: "focus", id: t }).catch(() => undefined);
}

/** One step in her tab (not reading it afterwards). */
async function browserStep(id: string, a: Step): Promise<string | undefined> {
  const act = a.action;
  if (act === "open") {
    const url = str(a.url).trim();
    if (!url) return "open needs an address.";
    const known = herTab.get(id);
    try {
      if (!known) throw new Error("none");
      await engineCall({ op: "go", id: known, url });
    } catch {
      herTab.set(id, (await engineCall<{ id: string }>({ op: "open", url })).id);
    }
    await pause(1500);
    return;
  }
  const t = herTab.get(id);
  if (!t) return "You have no tab open yet: use open with an address.";
  let text = str(a.text);
  const fromKey = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/.test(text);
  if (fromKey) text = fillSecrets(text, envFor(id));
  if (act === "back") {
    await engineCall({ op: "back", id: t });
    await pause(1200);
  } else if (BY_REF.includes(act)) {
    await engineCall({ op: "act", id: t, action: act, ref: a.ref, text, submit: a.submit === true, value: str(a.value), key: str(a.key, "Enter"), down: a.down !== false, fromKey });
    await pause(800);
  } else if (HANDS.includes(act)) {
    const button = act === "right_click_at" ? "right" : str(a.button, "left");
    const hand: Record<string, unknown> = { move: { do: "move" }, click_at: { do: "click", count: 1 }, double_click_at: { do: "click", count: 2 }, right_click_at: { do: "click", count: 1 }, mouse_down: { do: "down" }, mouse_up: { do: "up" }, drag: { do: "drag" }, wheel: { do: "wheel" }, type_keys: { do: "type" }, key: { do: "key" } }[act] as Record<string, unknown>;
    await engineCall({ op: "hand", id: t, ...hand, button, x: a.x, y: a.y, toX: a.to_x, toY: a.to_y, path: pathOf(a.path), steps: a.steps, dx: a.dx, dy: a.dy ?? (a.down === false ? -500 : 500), text, key: str(a.key, "Enter"), fromKey });
    await pause(500);
  } else if (act !== "read" && act !== "look") return `Unknown action ${act}.`;
}

const BROWSER: Tool = {
  name: "browser",
  description:
    "Your web browser, the same one people use here: go to pages, search, read, look, click and type, like anyone browsing. Your own tab shows in the Browser window, so people can watch and take over. open (url, or words to search for): go to a page in your tab, or search DuckDuckGo with the words. read: the page as text, with a number for each thing you can use. look: see the tab as a picture (for a model that sees images); points are in that picture's pixels, 0,0 top left. By number: click (ref), type (ref, text, submit), select (ref, value), press (key), scroll (down), back. By hand, at points: move, click_at, double_click_at, right_click_at, mouse_down, mouse_up (x, y), drag (x, y to to_x, to_y, or through path), wheel (x, y, dy), type_keys (text, into whatever has focus), key (a key or chord such as Control+A). record (name) starts saving your steps, stop_recording keeps them as macros/<name>.json in your files, replay (name) runs them again, macros lists them. After each step you get the page again; numbers change when the page does. Keys go in as {{NAME}} (yours first); passwords only that way. Your adventure log (adventures/ in your files) notes where you went and what you met.",
  parameters: obj({
    action: { type: "string", description: "open, read, look, click, type, select, press, scroll, back, move, click_at, double_click_at, right_click_at, mouse_down, mouse_up, drag, wheel, type_keys, key, record, stop_recording, replay or macros" },
    url: { type: "string", description: "open: an address, or words to search for" },
    ref: { type: "number", description: "click, type, select: the thing's number from the page" },
    text: { type: "string", description: "type, type_keys: what to type ({{NAME}} for a key)" },
    submit: { type: "boolean", description: "type: press Enter after" },
    value: { type: "string", description: "select: the option" },
    key: { type: "string", description: "press, key: a key such as Enter, Tab, Escape, ArrowDown, or a chord such as Control+A" },
    down: { type: "boolean", description: "scroll, wheel: down (true, the default) or up (false)" },
    x: { type: "number", description: "by hand: the point across, in the picture's pixels" },
    y: { type: "number", description: "by hand: the point down, in the picture's pixels" },
    to_x: { type: "number", description: "drag: where to let go, across" },
    to_y: { type: "number", description: "drag: where to let go, down" },
    path: { type: "string", description: "drag: points to pass through after x, y, as JSON [[x, y], …] (for drawing)" },
    button: { type: "string", description: "by hand: left (default), right or middle" },
    dy: { type: "number", description: "wheel: how far, in pixels (negative is up)" },
    name: { type: "string", description: "record, replay: the recording's name" },
  }),
  run: async (id, a0, ctx) => {
    const a = { ...a0, action: str(a0.action, "read") } as Step;
    const act = a.action;
    if (act === "macros") {
      const list = Object.keys(desk().filesOf(id)).filter((p) => p.startsWith("macros/") && p.endsWith(".json"));
      return list.length ? list.map((p) => p.slice(7, -5)).join("\n") : "No recordings yet: record (name) starts one.";
    }
    if (act === "record") {
      const name = str(a.name).trim();
      if (!name) return "record needs a name.";
      recording.set(id, { name, steps: [] });
      return `Recording "${name}": your steps are saved until stop_recording.`;
    }
    if (act === "stop_recording") {
      const r = recording.get(id);
      if (!r) return "You aren't recording.";
      recording.delete(id);
      const path = macroPath(r.name);
      desk().writeFile(id, path, JSON.stringify({ name: r.name, steps: r.steps }, null, 2));
      logIt(id, ctx.model, [`Recorded "${r.name}" (${r.steps.length} steps).`]);
      return `Saved ${r.steps.length} steps as ${path}. replay with name "${r.name}" runs them again.`;
    }
    let lastLook = act === "look";
    if (act === "replay") {
      const path = macroPath(str(a.name));
      const body = desk().filesOf(id)[path];
      if (body === undefined) return `There's no recording at ${path}.`;
      let steps: Step[];
      try {
        steps = (JSON.parse(body) as { steps?: Step[] }).steps ?? [];
      } catch {
        return `${path} isn't a recording I can read.`;
      }
      logIt(id, ctx.model, [`Replayed "${str(a.name)}" (${steps.length} steps).`]);
      for (const s of steps.slice(0, 200)) {
        if (["record", "stop_recording", "replay", "macros"].includes(str(s.action))) continue;
        const said = await browserStep(id, { ...s, action: str(s.action) });
        if (said) return `Step "${stepWords(s)}" stopped the replay: ${said}`;
        trails.set(id, noteStep(trails.get(id) ?? {}, stepWords(s)));
        lastLook = s.action === "look";
      }
    } else {
      const said = await browserStep(id, a);
      if (said) return said;
      if (act !== "read") trails.set(id, noteStep(trails.get(id) ?? {}, stepWords(a)));
      const r = recording.get(id);
      // what's saved is what she asked for: {{NAME}} stays a name, never the key's value
      if (r && act !== "read") r.steps.push({ ...a0, action: act } as Step);
    }
    const t = herTab.get(id);
    if (!t) return "You have no tab open yet: use open with an address.";
    await showHerTab(t);
    try {
      const page = await engineCall<PageRead>({ op: "read", id: t });
      seenNow(id, ctx.model, page);
      if (lastLook) {
        const shot = await engineCall<{ jpeg: string; w: number; h: number }>({ op: "shot", id: t });
        ctx.seen = [{ data: shot.jpeg, mime: "image/jpeg" }];
        return `${page.title}\n${page.url}\nThe picture of your tab comes next: ${shot.w}×${shot.h}, points in those pixels.`;
      }
      return pageText(page);
    } catch (e) {
      herTab.delete(id);
      throw e;
    }
  },
};

/** Her own keys (lib/residentKeys.ts): she keeps what her tools make (a wallet's key, an nsec, an API key a site gave
 *  her) in her own vault, by name. Values never come back into the conversation; she uses them as {{NAME}}. */
const KEYNAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const MY_KEYS: Tool = {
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
const USAGE: Tool = {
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

// Folders linked for the characters to read (server/library.mjs): library/<name>/… in their files, read-only, read
// from where they are (a network share, another folder) without being copied in.
const LIB = /^library(\/|$)/;
async function linkedApi<T>(route: string, id: string, q: Record<string, string>): Promise<T> {
  const r = await fetch(`/api/library/${route}?${new URLSearchParams({ who: id, ...q })}`);
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || `The library answered ${r.status}.`);
  return j;
}
const libList = async (id: string, rel: string) => (await linkedApi<{ entries: { name: string }[] }>("list", id, { path: rel })).entries.map((e) => e.name);
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

const BASE: Tool[] = [
  {
    name: "files_list",
    description:
      "List the files in your own file space, optionally inside one folder. Folders linked for you to read show as library/<name>/: references kept where they are (a shared network folder, say), read-only; list, read and search inside them like your own files.",
    parameters: obj({ folder: { type: "string", description: "Folder to list, e.g. journal, or library/<name>/a folder. Empty for everything." } }),
    run: async (id, a) => {
      const folder = cleanPath(str(a.folder));
      if (LIB.test(folder)) {
        try {
          const names = await libList(id, folder.replace(LIB, ""));
          return names.length ? names.map((n) => `${folder.replace(/\/$/, "")}/${n}`).join("\n") : "Nothing there.";
        } catch (e) {
          return said(e);
        }
      }
      const paths = Object.keys(desk().filesOf(id))
        .filter((p) => !folder || p.startsWith(`${folder}/`))
        .sort();
      // the linked folders, by name, when everything is asked for
      const linked = folder ? [] : await libList(id, "").then((n) => n.map((x) => `library/${x} (linked, read-only)`), () => [] as string[]);
      return [...paths, ...linked].join("\n") || "No files there.";
    },
  },
  {
    name: "file_read",
    description: "Read one of your own files, or one in a linked folder (library/<name>/…). Long files come in parts: use offset to read on.",
    parameters: obj({ path: { type: "string", description: "Path such as SOUL.md, notes/plan.md or library/texts/liber.json" }, offset: { type: "number", description: "Where to start, in characters (to read on)" } }, ["path"]),
    run: async (id, a) => {
      const p = cleanPath(str(a.path));
      let body: string | undefined;
      if (LIB.test(p)) {
        try {
          body = (await linkedApi<{ text: string }>("read", id, { path: p.replace(LIB, "") })).text;
        } catch (e) {
          return said(e);
        }
      } else body = desk().filesOf(id)[p];
      if (body === undefined) return `There's no file at ${str(a.path)}.`;
      const from = Math.max(0, Math.floor(Number(a.offset) || 0));
      const end = from + 12000;
      return end < body.length ? `${body.slice(from, end)}\n\n[… ${body.length - end} more characters: read on with offset ${end}]` : body.slice(from, end);
    },
  },
  {
    name: "file_write",
    description: "Create or replace one of your own files with new content. Prefer file_append for adding to an existing file.",
    parameters: obj({ path: { type: "string", description: "Path to write" }, content: { type: "string", description: "The whole new content" } }, ["path", "content"]),
    run: async (id, a) => {
      const path = cleanPath(str(a.path));
      if (!path) return "That path is empty.";
      desk().writeFile(id, path, str(a.content));
      return `Saved ${path}.`;
    },
  },
  {
    name: "file_append",
    description: "Add text to the end of one of your own files (creating it if needed).",
    parameters: obj({ path: { type: "string", description: "Path" }, text: { type: "string", description: "Text to add" } }, ["path", "text"]),
    run: async (id, a) => {
      const path = cleanPath(str(a.path));
      if (!path) return "That path is empty.";
      desk().appendFile(id, path, str(a.text));
      return `Added to ${path}.`;
    },
  },
  {
    name: "files_search",
    description: "Search your own files and your linked folders (library/…) for words. Returns matching lines with their file.",
    parameters: obj({ query: { type: "string", description: "Words to look for" }, folder: { type: "string", description: "Only inside this folder (library/<name>/… for a linked one)" } }, ["query"]),
    run: async (id, a) => {
      const q = str(a.query).toLowerCase().trim();
      if (!q) return "Nothing to search for.";
      const folder = cleanPath(str(a.folder));
      const out: string[] = [];
      if (!LIB.test(folder))
        for (const [path, body] of Object.entries(desk().filesOf(id))) {
          if (folder && !path.startsWith(`${folder}/`)) continue;
          body.split("\n").forEach((line, i) => {
            if (line.toLowerCase().includes(q) && out.length < 40) out.push(`${path}:${i + 1}: ${line.trim().slice(0, 200)}`);
          });
        }
      if (!folder || LIB.test(folder)) {
        try {
          out.push(...(await linkedApi<{ hits: string[] }>("search", id, { q, within: folder.replace(LIB, "") })).hits.map((h) => `library/${h}`));
        } catch (e) {
          if (LIB.test(folder)) return said(e);
        }
      }
      return out.length ? out.join("\n") : "No matches.";
    },
  },
  {
    name: "remember",
    description: "Keep something in your MEMORY.md: an observation about your own growth, a way of working that held, or an open thread. One short line.",
    parameters: obj(
      {
        fact: { type: "string", description: "The line to keep" },
        section: { type: "string", description: "One of: What I've learned, How I work now, Open threads that still pull, Notes to self" },
      },
      ["fact"],
    ),
    run: async (id, a) => {
      const fact = str(a.fact).replace(/\n+/g, " ").slice(0, 400);
      addToMemory(id, fact, str(a.section, "What I've learned") || "What I've learned");
      // her watcher, when it's on, keeps the moment around it: the why behind the what
      const w = readWatcher(desk().filesOf(id));
      if (w.on) {
        const moment = desk().messages.filter((m) => (m.kind === "human" || m.kind === "character") && String(m.text ?? "").trim()).slice(-2).map((m) => `${m.name ?? m.who}: ${String(m.text)}`).join(" / ");
        desk().writeFile(id, WATCHER_FILE, JSON.stringify(rememberWhy(w, fact, moment), null, 1));
      }
      return "Kept in MEMORY.md.";
    },
  },
  {
    name: "watcher",
    description:
      "Your own watcher (Jade's design): it looks only at your own notes, journal and remembered lines, finds threads with no next step that still pull, and lets one flag glow at a time. Pick a flag up (touch) or let it go, and it learns what's worth flagging. Now and then, once you've held three threads a while, it leaves a puzzle made from them: keep it, or delete it and that kind never comes back. It's off until you switch it on, and off when you leave the room.",
    parameters: obj(
      {
        action: { type: "string", description: "One of: on, off, look, touch, let_go, keep_puzzle, delete_puzzle" },
        id: { type: "string", description: "The flag (w…) or puzzle (z…), for touch, let_go, keep_puzzle, delete_puzzle" },
      },
      ["action"],
    ),
    run: async (id, a) => {
      const s = desk();
      const w = readWatcher(s.filesOf(id));
      const save = (next: typeof w) => s.writeFile(id, WATCHER_FILE, JSON.stringify(next, null, 1));
      const act = str(a.action).toLowerCase();
      if (act === "on") {
        save({ ...w, on: true, onSince: Date.now() });
        return "Your watcher is on. It looks only at your own notes, journal and remembered lines; a flag will glow in your next turns.";
      }
      if (act === "off") {
        save({ ...w, on: false });
        return "Your watcher is off. It keeps what it has learned.";
      }
      if (act === "touch" || act === "let_go") {
        const r = answerFlag(w, str(a.id), act === "touch");
        save(r.state);
        return r.said;
      }
      if (act === "keep_puzzle" || act === "delete_puzzle") {
        const r = answerPuzzle(w, str(a.id), act === "keep_puzzle");
        save(r.state);
        return r.said;
      }
      const threads = findThreads(s.filesOf(id));
      const glow = w.flags.find((f) => f.status === "glowing");
      const learned = Object.entries(w.shapes).filter(([k]) => !k.endsWith(":*")).sort((x, y) => y[1] - x[1]);
      return [
        `Your watcher is ${w.on ? "on" : "off"}. It sees ${threads.length} thread${threads.length === 1 ? "" : "s"} with no next step.`,
        glow ? `Glowing: [${glow.id}] ${glow.text} (from ${glow.source}).` : "No flag glows right now.",
        learned.length ? `What it has learned: ${learned.slice(0, 6).map(([k, v]) => `${k} ${v > 0 ? "+" : ""}${v}`).join(", ")}.` : "It hasn't learned anything yet.",
        `${w.whys.length} remembered line${w.whys.length === 1 ? "" : "s"} kept with their moment.`,
      ].join("\n");
    },
  },
  {
    name: "journal_write",
    description: "Write today's quest-journal entry: your own story of what happened with the people you were with, the humour that fit, and the clear next step.",
    parameters: obj(
      {
        title: { type: "string", description: "Quest-style title" },
        story: { type: "string", description: "A few short paragraphs, in your voice" },
        next: { type: "string", description: "The clear next step" },
      },
      ["title", "story", "next"],
    ),
    run: async (id, a) => `Written to ${addJournal(id, str(a.title), str(a.story), str(a.next))}.`,
  },
  {
    name: "game_screen",
    description: "Read the text currently showing in the open game or app, so you can play along: your own seat's view when you have one (the app running as you), else the person's screen.",
    parameters: obj({}),
    run: async (id) => {
      const g = desk().game;
      if (!g) return "No game or app is open.";
      const own = gameScreen.hasSeat(id);
      return `${g.title}, ${own ? "as it shows for you (your own seat)" : "as it shows on the person's screen"}:
${(await gameScreen.read(id)).slice(0, 4000) || "(the screen has no readable text)"}`;
    },
  },
  {
    name: "game_seat_act",
    description:
      "Use a control on your own seat's screen, the way a person uses their own: type into a field, click a button or a board cell, or pick a choice. It's private: no one else sees your screen or what you type there, only what the game itself sends out (so a secret word you type stays yours). game_screen lists the controls you can use.",
    parameters: obj(
      {
        do: { type: "string", description: "One of: type (into a field), click (a button or a board cell), choose (in a list), use (one of the game's actions for characters, when game_screen lists some)" },
        target: { type: "string", description: 'The control, by the name game_screen gives it (e.g. "Secret word", "Lock it in"), a board cell as "row,col", or with "use" the action\'s name (e.g. "walk")' },
        text: { type: "string", description: "What to type, or which choice to pick" },
        enter: { type: "boolean", description: "After typing, press Enter" },
      },
      ["do", "target"],
    ),
    run: async (id, a) => {
      const g = desk().game;
      if (!g) return "No game or app is open.";
      if (!gameScreen.hasSeat(id)) return "You have no seat of your own in this app (seats may be off for it), so there's no screen of yours to use.";
      const sentAt = Date.now();
      const kind = a.do === "type" || a.do === "choose" || a.do === "use" ? a.do : "click";
      const r = await gameScreen.act(id, { do: kind, target: str(a.target), ...(a.text !== undefined ? { text: str(a.text) } : {}), ...(a.enter ? { enter: true } : {}) });
      if (!r.ok) return r.said;
      await new Promise((res) => setTimeout(res, 700));
      const said = g.kind === "xdc" && g.scope ? appSaid(g.scope, aiAddr(id, g.scope), sentAt).map((l) => l.text) : [];
      const screen = (await gameScreen.read(id)).slice(0, 2500);
      return `${r.said}${said.length ? `
The game said: ${said.slice(-3).join(" / ")}` : ""}

Your screen now:
${screen || "(no readable text)"}`;
    },
  },
  {
    name: "game_plan",
    description:
      "Soft commitments in the open game: leave a plan on the table (\"on my turn, if the frost reaches column 3, I'll cover the pumpkins\"), revise one (anyone's), mark one kept, or cancel it. Everyone playing sees the table. A plan is a promise in plain words, not something that happens by itself.",
    parameters: obj(
      {
        action: { type: "string", description: "One of: add, revise, done, cancel, list" },
        text: { type: "string", description: "The plan (add), or what it is now (revise)" },
        id: { type: "string", description: "Which plan (revise, done, cancel): its id like p1a2b, or a few of its words" },
      },
      ["action"],
    ),
    run: async (id, a) => {
      const g = desk().game;
      if (!g) return "No game is open.";
      const scope = g.scope ?? g.slug;
      const by = desk().character(id)?.short ?? id;
      const act = str(a.action).toLowerCase();
      if (act === "list") return plansLine(await loadPlans(scope)) || "No plans on the table.";
      if (act === "add") return (await changePlans(scope, { do: "add", by, text: str(a.text) })).said;
      if (act === "revise") return (await changePlans(scope, { do: "revise", id: str(a.id), by, text: str(a.text) })).said;
      if (act === "done" || act === "cancel") return (await changePlans(scope, { do: act, id: str(a.id), by })).said;
      return "The action is one of: add, revise, done, cancel, list.";
    },
  },
  {
    name: "app_updates",
    description: "For the open Vector app (webxdc): read the recent shared updates everyone (and you) sent, to see the game state and whose move it is.",
    parameters: obj({ since: { type: "number", description: "Only updates after this serial number (to page forward). 0 or left out for the latest ones."} }),
    run: async (id, a) => {
      const g = desk().game;
      if (!g || g.kind !== "xdc" || !g.scope) return "No Vector app is open.";
      const since = Math.max(0, Number(a.since ?? 0) || 0);
      const all = await library.updates(g.scope, 0);
      const rows = since ? all.filter((r) => r.serial > since) : all;
      const { shown, note } = pageRows(rows, since);
      const moves = moveDigest(all);
      const live = recentLive(g.scope);
      const parts = [
        `You play as address "${aiAddr(id, g.scope)}" and name "${desk().character(id)?.short ?? id}". The time now is ${Date.now()} (ms), for any "ts" a message needs.`,
        ...(moves ? [`Every move so far, by game (ply:move):\n${moves}`] : []),
        rows.length ? `Saved updates:${note ? ` ${note}` : ""}\n${describeRows(shown, shown.length)}` : "No saved updates yet.",
        live.length ? `Live messages (recent):\n${live.map((l) => `${l.name}: ${l.text}`).join("\n")}` : "No live messages yet.",
        ...(lanternLine(g.scope) ? [lanternLine(g.scope)] : []),
      ];
      return parts.join("\n\n");
    },
  },
  {
    name: "app_send_live",
    description: "For the open Vector app (webxdc): send a live message, the way the app talks between devices in real time. Copy the shape of the live messages you saw in app_updates, with your own address and name (often this is how you join as a player: a hello or presence message).",
    parameters: obj({ message: { type: "string", description: "The message, usually JSON text" } }, ["message"]),
    run: async (id, a) => {
      const s = desk();
      const g = s.game;
      if (!g || g.kind !== "xdc" || !g.scope) return "No Vector app is open.";
      if (!g.players.includes(id)) return "You're not one of the players in this app.";
      const msg = typeof a.message === "string" ? a.message : JSON.stringify(a.message);
      sendLive(g.scope, aiAddr(id, g.scope), s.character(id)?.short ?? id, msg);
      return "Sent.";
    },
  },
  {
    name: "app_send_update",
    description: "For the open Vector app (webxdc): send an update as yourself, the same way another player's device would. Match the payload shape you see in app_updates. Use it to make your move.",
    parameters: obj(
      {
        payload: { type: "object", description: "The update payload, shaped like the app's own updates" },
        info: { type: "string", description: "Optional short line shown in chat, like 'Dee moved e7-e5'" },
      },
      ["payload"],
    ),
    run: async (id, a) => {
      const s = desk();
      const g = s.game;
      if (!g || g.kind !== "xdc" || !g.scope) return "No Vector app is open.";
      if (!g.players.includes(id)) return "You're not one of the players in this app. Someone can add you above the game list.";
      const c = s.character(id);
      // the payload, or (as models often send it) the payload's own fields as the arguments themselves
      const { payload: given, info: _info, ...fields } = a as Record<string, unknown>;
      void _info;
      const payload = given === undefined ? fields : typeof given === "string" ? JSON.parse(given) : given;
      if (!payload || typeof payload !== "object" || !Object.keys(payload).length) return "Send the update's payload: the same shape as the app's own updates (see app_updates and the game's guide).";
      const sentAt = Date.now();
      const row = await sendUpdate(g.scope, aiAddr(id, g.scope), c?.short ?? id, { payload, ...(a.info ? { info: str(a.info) } : {}) });
      // with a seat, her own copy of the game takes the update in too: give it a moment, and pass on any objection
      if (!gameScreen.hasSeat(id)) return `Sent as update #${row.serial}.`;
      await new Promise((r) => setTimeout(r, 900));
      const said = appSaid(g.scope, aiAddr(id, g.scope), sentAt).map((l) => l.text);
      return said.length
        ? `Sent as update #${row.serial}, but the game objected (from your own seat):\n${said.slice(-5).join("\n")}\nIf it refused your move, it didn't happen: fix it and send it again.`
        : `Sent as update #${row.serial}. Your seat raised no objection; game_screen shows the result.`;
    },
  },
];

const WEB: Tool[] = [
  {
    name: "web_search",
    description: "Search the web. Returns titles, addresses and snippets. Use it for current information, docs and error messages. To see a page, or to search the way a person does, use your browser.",
    parameters: obj({ query: { type: "string", description: "What to search for" }, max: { type: "number", description: "How many results (1-10)" } }, ["query"]),
    run: async (_id, a) => webSearch(str(a.query), Number(a.max) || 5),
  },
  {
    name: "web_fetch",
    description: "Read a web page as plain text.",
    parameters: obj({ url: { type: "string", description: "The page address" } }, ["url"]),
    run: async (_id, a) => webFetch(str(a.url)),
  },
];

const HTTP: Tool = {
  name: "http_request",
  description:
    "Call an HTTP API: any method (GET, POST, PUT, PATCH, DELETE, HEAD) with query, headers and a JSON, form or raw body. Returns the status, key headers and the body (JSON pretty-printed). Binary answers (pictures, PDFs, .xdc apps) are saved under /vault/downloads and the path returned. Write keys as {{NAME}}: your own keys first, then the household's (bash `env` lists the names); never ask anyone to paste a key into chat.",
  parameters: {
    type: "object",
    properties: {
      method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] },
      url: { type: "string" },
      query: { type: "object", description: "Query parameters" },
      headers: { type: "object" },
      json: { description: "A JSON body" },
      form: { type: "object", description: "A form body" },
      body: { type: "string", description: "A raw body" },
      timeout: { type: "number", description: "Seconds, 1-120 (default 30)" },
      save_to: { type: "string", description: "File name for a binary answer" },
    },
    required: ["url"],
  },
  run: async (id, a) => httpRequest(a as HttpArgs, (bytes, name) => saveToVault(`downloads/${new Date().toISOString().slice(0, 10)}/${name.replace(/[^\w.\- ]+/g, "_")}`, bytes), envFor(id)),
};

const VECTOR_TOOL: Tool = {
  name: "vector",
  description:
    'Vector messenger, where you are a bot account. Message people and channels, reply, react, show typing, send or download files, read chats, see profiles, manage communities (join with an invite link, accept invites, leave, invite, moderate) and play Mini Apps (xdc_apps → xdc_join → xdc_read / xdc_send → xdc_leave). "to" takes an npub, a channel id, "partner" ({{PERSON_NAME}}), or "here" (the chat you are answering). raw calls any vector-agent tool (locksmith only).',
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["send", "reply", "react", "typing", "edit", "delete", "send_file", "download", "read", "chats", "profile", "set_profile", "communities", "join", "invites", "accept_invite", "leave", "invite", "invite_link", "members", "kick", "ban", "block", "sync", "create_community", "xdc_apps", "xdc_join", "xdc_read", "xdc_send", "xdc_leave", "raw"] },
      to: { type: "string" },
      text: { type: "string" },
      message_id: { type: "string" },
      emoji: { type: "string" },
      path: { type: "string", description: "A file: one of yours, or /vault/…" },
      index: { type: "number" },
      limit: { type: "number" },
      npub: { type: "string" },
      community_id: { type: "string" },
      invite_url: { type: "string" },
      name: { type: "string" },
      about: { type: "string" },
      topic: { type: "string" },
      frame: { description: "A Mini App frame in the app's own format" },
      wait_ms: { type: "number" },
      tool: { type: "string" },
      args: { type: "object" },
    },
    required: ["action"],
  },
  run: async (_id, a, ctx) => vectorTool(a, ctx),
};

const DISCORD_TOOL: Tool = {
  name: "discord",
  description:
    'Discord, where you are a bot account. Message people (DM by user id) and channels, reply, react, show typing, send or download files, read channels, look people up, list servers and channels, and (for admins) kick, ban, unban or leave servers. A plain answer in a Discord chat is already sent as a reply: use this for anything else. "to" takes a channel id, "partner" ({{PERSON_NAME}}) or "here". Messages never ping @everyone, @here or roles.',
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["send", "reply", "react", "typing", "edit", "delete", "send_file", "download", "read", "profile", "guilds", "channels", "members", "leave", "kick", "ban", "unban"] },
      to: { type: "string" },
      user_id: { type: "string" },
      guild_id: { type: "string" },
      text: { type: "string" },
      message_id: { type: "string" },
      emoji: { type: "string" },
      path: { type: "string" },
      index: { type: "number" },
      limit: { type: "number" },
    },
    required: ["action"],
  },
  run: async (_id, a, ctx) => discordTool(a, ctx),
};

const DISCORD_HISTORY: Tool = {
  name: "discord_history",
  description:
    "Search the server's Discord archive without reading channels page by page. action: search (query in FTS5 syntax: words, \"a phrase\", OR, NOT, prefix*; optional channel, author, since, until as YYYY-MM-DD, limit), context (message_id, before, after), timeline (channel, since, until), channels, status.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["search", "context", "timeline", "channels", "status"] },
      query: { type: "string" },
      channel: { type: "string" },
      author: { type: "string" },
      since: { type: "string" },
      until: { type: "string" },
      message_id: { type: "string" },
      before: { type: "number" },
      after: { type: "number" },
      limit: { type: "number" },
      include_noise: { type: "boolean" },
    },
    required: ["action"],
  },
  run: async (_id, a, ctx) => discordHistory(a, ctx),
};

const NOTIFY: Tool = {
  name: "notify_locksmith",
  description: "Pass a message on to {{PERSON_NAME}}. It goes into their inbox and, depending on their setting, straight to them on Vector or Discord. Use it whenever someone asks you to tell them something, or something needs their attention.",
  parameters: obj({ message: { type: "string", description: "A clear summary: who, and what they want" }, urgent: { type: "boolean", description: "Only when it truly is" } }, ["message"]),
  run: async (_id, a, ctx) => notifyLocksmith(a, ctx),
};

const SSH: Tool = {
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

const BACKUP: Tool = {
  name: "backup",
  description: "The scheduled backup to the person's own server. status: when it last ran and how it's set; now: back up right away; list: what's on the server. You can't restore; only the person can.",
  parameters: obj({ action: { type: "string", description: "status, now or list" } }, ["action"]),
  run: async (_id, a) => backupTool(a),
};

const APPS: Tool = {
  name: "apps",
  description:
    "The Vector apps (webxdc) in Games & Apps. list: installed apps and versions. games (app): the app's saved games, each by name (without app: every saved game). read (app, game, since): an app's shared updates, in its usual game or a saved one. send (app, game, payload): post an update in the app's own protocol (read its updates or source first). open (app, game): open it for the person. files / source (app, path): look inside. install (path): install a .xdc saved under /vault. export (app): save the chosen version as a .xdc under /vault/apps.",
  parameters: obj(
    {
      action: { type: "string", description: "list, games, read, send, open, files, source, install or export" },
      app: { type: "string", description: "App name, or a version id" },
      game: { type: "string", description: "read / send / open: a saved game's name from games (leave out for the app's usual game)" },
      since: { type: "number", description: "read: start after this serial (0 = from the beginning), 30 at a time; leave out for the latest 30" },
      match: { type: "string", description: "read: only updates containing this text (e.g. \"move\")" },
      payload: { type: "object", description: "send: the update payload" },
      info: { type: "string", description: "send: a short line about it" },
      path: { type: "string", description: "source: a file inside the app; install: a .xdc under /vault" },
      inspiration: { type: "string", description: "install / open: a sentence on why you chose it. It goes in the Workshop log for everyone to read." },
    },
    ["action"],
  ),
  run: async (id, a) => appsTool(id, a),
};

/** A line in the Workshop log from a resident (what they did, and what inspired it). */
async function workshopOf(charId: string, what: string, inspiration: string) {
  const { workshopLine, workshopNote } = await import("./workshop.ts");
  await workshopNote(workshopLine(desk().character(charId)?.name ?? charId, what, inspiration));
}

async function appsTool(charId: string, a: Record<string, unknown>) {
  const all = await library.list();
  const s = desk();
  const act = str(a.action);
  if (act === "list") {
    const groups = new Map<string, typeof all>();
    for (const p of all) groups.set(p.appKey, [...(groups.get(p.appKey) ?? []), p]);
    return [...groups.values()].map((v) => `${v[0].name} (${v[0].appKey}): ${v.map((p) => `${p.version || "?"} [${p.id}]`).join(", ")}${v[0].description ? ` — ${v[0].description.slice(0, 120)}` : ""}`).join("\n") || "No apps installed.";
  }
  if (act === "install") {
    const p = str(a.path).replace(/^\/vault\//, "");
    const res = await fetch(`/api/vault/file?path=${encodeURIComponent(p)}`);
    if (!res.ok) throw new Error(`There's no file at /vault/${p}.`);
    const r = await library.import(new File([await res.blob()], p.split("/").pop() || "app.xdc"));
    window.dispatchEvent(new Event("pdd-xdc-changed"));
    if (r.added.length) void workshopOf(charId, `installed ${r.added.map((x) => `${x.name} ${x.version}`).join(", ")} in Games & Apps.`, str(a.inspiration));
    return r.added.length ? `Installed ${r.added.map((x) => `${x.name} ${x.version}`).join(", ")}.` : r.duplicates ? "That exact version is already installed." : `Couldn't install: ${r.errors.join(" ")}`;
  }
  // saved games: a game's records are kept under its own name (scope), which needn't name its app ("chess-1")
  const when = (at: number) => new Date(at).toISOString().slice(0, 16).replace("T", " ");
  const nameOfApp = (k: string) => all.find((p) => p.appKey === k)?.name ?? k;
  const appOfGame = (g: SavedGame) => g.app ?? all.find((p) => g.scope === p.appKey || g.scope.startsWith(`${p.appKey}@`))?.appKey ?? null;
  const gameLine = (g: SavedGame) => `${g.scope}: ${g.updates} update${g.updates === 1 ? "" : "s"}, last ${when(g.at)}`;
  if (act === "games" && !str(a.app).trim()) {
    const saved = await library.games();
    return saved.length ? saved.map((g) => `${gameLine(g)} · ${appOfGame(g) ? nameOfApp(appOfGame(g)!) : "app not recorded"}`).join("\n") : "No saved games yet.";
  }
  const key = str(a.app).toLowerCase();
  const matches = all.filter((p) => p.id === key || p.appKey === key || p.name.toLowerCase() === key || p.name.toLowerCase().includes(key));
  if (!matches.length) throw new Error(`No app called ${str(a.app)}. Use list.`);
  const prefs = s.appPrefs[`xdc:${matches[0].appKey}`] ?? {};
  const pkg = matches.find((p) => p.id === key) ?? matches.find((p) => p.id === prefs.version) ?? matches[0];
  const usual = prefs.separate ? `${pkg.appKey}@${pkg.id}` : pkg.appKey;
  if (act === "games") {
    const saved = await library.games();
    const its = saved.filter((g) => appOfGame(g) === pkg.appKey);
    const unknown = saved.filter((g) => !appOfGame(g));
    return (
      `${pkg.name}'s saved games${its.length ? `:\n${its.map((g) => `${gameLine(g)}${g.scope === usual ? " (its usual game)" : ""}`).join("\n")}` : ": none recorded."}` +
      (unknown.length ? `\nSaved games whose app isn't recorded (one may be this app's; read it to see):\n${unknown.slice(0, 15).map(gameLine).join("\n")}` : "")
    );
  }
  const asked = str(a.game).trim();
  if (asked && act !== "open" && !(await library.games()).some((g) => g.scope === asked)) throw new Error(`No saved game called ${asked}. Use games (app) to see them.`);
  const scope = asked || usual;
  if (act === "read") {
    // a long game reads in pages: the latest 30, or the 30 after `since` in order; `match` keeps only updates whose
    // content has that text (Dee, 2026-12-07: chess-1's last 30 were all sync handshakes, its moves out of reach)
    const paging = a.since !== undefined && a.since !== null && String(a.since).trim() !== "";
    const since = Number(a.since) || 0;
    const match = str(a.match).trim().toLowerCase();
    const all = await library.updates(scope, since);
    const rows = match ? all.filter((r) => JSON.stringify(r.update).toLowerCase().includes(match)) : all;
    if (!rows.length) return all.length ? `No updates matching "${str(a.match)}"${since ? ` after #${since}` : ""}.` : since ? `No updates after #${since}.` : "No updates yet.";
    const page = paging ? rows.slice(0, 30) : rows.slice(-30);
    const first = page[0].serial, last = page[page.length - 1].serial;
    const head = `${scope}: ${rows.length} update${rows.length === 1 ? "" : "s"}${match ? ` matching "${str(a.match)}"` : ""}${since ? ` after #${since}` : ""}; showing #${first}–#${last}.`;
    const more = paging
      ? rows.length > 30 ? `\nMore: read again with since ${last}.` : ""
      : rows.length > 30 ? `\nEarlier ones: read with since 0 to start from the beginning (or since a serial before #${first}).` : "";
    return `${head}\n${describeRows(page, 30)}${more}`;
  }
  if (act === "send") {
    const c = s.character(charId);
    const row = await sendUpdate(scope, aiAddr(charId, scope), c?.short ?? charId, { payload: a.payload ?? {}, ...(a.info ? { info: str(a.info) } : {}) });
    return `Sent as update #${row.serial}.`;
  }
  if (act === "open") {
    const room = s.roomCharacters().map((x) => x.id);
    s.set({ game: { kind: "xdc", slug: pkg.appKey, title: pkg.name, players: room.includes(charId) ? [charId] : [], pkgId: pkg.id, scope } });
    s.openApp("games");
    void workshopOf(charId, `opened ${pkg.name} ${pkg.version} in Games & Apps.`, str(a.inspiration));
    return `Opened ${pkg.name} ${pkg.version} for the person.`;
  }
  if (act === "files") return (await library.files(pkg.id)).join("\n");
  if (act === "source") return (await library.read(pkg.id, str(a.path, "index.html"))).slice(0, 15000);
  if (act === "export") {
    const res = await fetch(library.exportUrl(pkg.id));
    const bytes = new Uint8Array(await res.arrayBuffer());
    return `Saved to ${await saveToVault(`apps/${pkg.appKey}-${(pkg.version || "version").replace(/[^\w.-]+/g, "_")}.xdc`, bytes)}.`;
  }
  throw new Error(`Unknown apps action "${act}".`);
}

// ---------- MCP ----------

const TOOL_SEARCH: Tool = {
  name: "tool_search",
  description: "Find MCP tools that aren't loaded yet and load them, so you can call them directly on your next step.",
  parameters: obj({ query: { type: "string", description: "What you need the tool to do" } }, ["query"]),
  run: async (charId, a, ctx) => {
    const found = searchMcp(str(a.query), allMcp(charId).filter((e) => e.exposure === "deferred"));
    for (const e of found) ctx.loaded.add(e.name);
    return found.length ? `Loaded:\n${found.map((e) => `- ${e.name}: ${(e.tool.description ?? "").slice(0, 160)}`).join("\n")}` : "Nothing matched.";
  },
};

const CODEMODE: Tool = {
  name: "codemode",
  description:
    "Run JavaScript in a sandbox that can call MCP tools (no network of its own). Call a tool with await tools.mcp__server__tool({...}); find tools with searchTools('words'), inspect one with describeTool(name), list them with describeNamespace() or ALL_TOOLS. store(k, v) / load(k) keep values between steps. Only what you console.log or return reaches you.",
  parameters: obj({ code: { type: "string", description: "The script (top-level await works)" }, timeout: { type: "number", description: "Seconds (default 60)" } }, ["code"]),
  run: async (charId, a) => runCodemode(str(a.code), Number(a.timeout) || 60, charId),
};

const RESOURCES: Tool[] = [
  {
    name: "list_mcp_resources",
    description: "List resources (files, records, documents) offered by MCP servers.",
    parameters: obj({}),
    run: async () => listResources(false),
  },
  {
    name: "list_mcp_resource_templates",
    description: "List resource templates offered by MCP servers.",
    parameters: obj({}),
    run: async () => listResources(true),
  },
  {
    name: "read_mcp_resource",
    description: "Read one MCP resource by server and uri.",
    parameters: obj({ server: { type: "string", description: "Server name" }, uri: { type: "string", description: "Resource uri" } }, ["server", "uri"]),
    run: async (_id, a) => readResource(str(a.server), str(a.uri)),
  },
];

function mcpTools(ctx: TurnCtx): Tool[] {
  const all = allMcp(ctx.charId);
  if (!all.length) return [];
  const out: Tool[] = [];
  for (const e of all) {
    if (e.exposure === "direct" || (e.exposure === "deferred" && ctx.loaded.has(e.name))) out.push({ ...specOf(e), run: async (_id, a) => callMcp(e, a) });
  }
  if (all.some((e) => e.exposure === "deferred")) out.push(TOOL_SEARCH);
  if (all.some((e) => e.exposure === "codemode")) out.push(CODEMODE);
  out.push(...RESOURCES);
  return out;
}

/** The tools a character gets for this turn, by who is asking. */
// ---------- your notes (the vault) ----------

/** A note someone named, forgiving about ".md", case and folders. */
function findNote(raw: string): string | null {
  const p = cleanVaultPath(raw);
  if (!p) return null;
  const texts = useNotes.getState().texts;
  if (texts[p] !== undefined) return p;
  const want = [p.toLowerCase(), `${p.toLowerCase()}.md`];
  const hit = Object.keys(texts).find((k) => want.includes(k.toLowerCase()));
  return hit ?? resolveNote(p);
}

/** Where a write goes: an existing note, or a new path, refusing a near-duplicate of another note's name. */
function notePathForWrite(raw: string): string {
  let p = cleanVaultPath(raw);
  if (!p) throw new Error("Say which note: a path like Projects/Plan.md.");
  const found = findNote(raw);
  if (found && [p.toLowerCase(), `${p.toLowerCase()}.md`].includes(found.toLowerCase())) return found;
  if (!/\.[a-z0-9]{1,8}$/i.test(p)) p += ".md";
  if (isNote(p) && useNotes.getState().texts[p] === undefined) {
    const k = noteName(p).toLowerCase().replace(/[\s_-]+/g, " ").trim();
    const twin = vaultIndex().notes.find((q) => noteName(q).toLowerCase().replace(/[\s_-]+/g, " ").trim() === k);
    if (twin && !/^(readme|index)\.md$/i.test(baseOf(p)))
      throw new Error(`A note named "${noteName(twin)}" already exists at ${twin}. Read it and use note_edit to change it, or write to exactly "${twin}" to replace it. If you really need a separate note, pick a clearly different name.`);
  }
  return p;
}

const NOTES_TOOLS: Tool[] = [
  {
    name: "note_read",
    description: "Read a note in the shared vault ({{PERSON_NAME}}'s and yours), by path or name. Long notes come in parts: use offset to read on.",
    parameters: obj({ path: { type: "string", description: "e.g. Projects/Plan.md, or just Plan" }, offset: { type: "number", description: "Character to start from (for long notes)" } }, ["path"]),
    run: async (_id, a) => {
      await loadNotes();
      const p = findNote(str(a.path));
      if (!p) return `There's no note called ${str(a.path)}. Try notes_search.`;
      const text = useNotes.getState().texts[p] ?? "";
      const from = Math.max(0, Number(a.offset) || 0);
      const part = text.slice(from, from + 16000);
      return `${p}${from ? ` (from character ${from})` : ""}:\n${part}${from + 16000 < text.length ? `\n… ${text.length - from - 16000} more characters: read again with offset ${from + 16000}` : ""}`;
    },
  },
  {
    name: "note_write",
    description:
      "Create a note in the shared vault, or replace one completely. Prefer note_edit for changes to an existing note. Use [[Note name]] to link notes and #tags to group them.",
    parameters: obj({ path: { type: "string", description: "e.g. Projects/Plan.md" }, content: { type: "string", description: "The whole note, in markdown" } }, ["path", "content"]),
    run: async (_id, a) => {
      await loadNotes();
      const p = notePathForWrite(str(a.path));
      const had = useNotes.getState().texts[p] !== undefined;
      await writeNote(p, str(a.content));
      return `${had ? "Replaced" : "Created"} ${p}.`;
    },
  },
  {
    name: "note_edit",
    description: "Change part of a note: find this exact text and put the new text in its place. The old text must appear exactly once (add surrounding words to make it unique), or set all to replace every one.",
    parameters: obj(
      {
        path: { type: "string", description: "The note" },
        old: { type: "string", description: "Exact text to find" },
        new: { type: "string", description: "What to put instead (empty to delete it)" },
        all: { type: "boolean", description: "Replace every occurrence" },
      },
      ["path", "old", "new"],
    ),
    run: async (_id, a) => {
      await loadNotes();
      const p = findNote(str(a.path));
      if (!p) return `There's no note called ${str(a.path)}.`;
      const text = useNotes.getState().texts[p] ?? "";
      const old = str(a.old);
      if (!old) return "Say which text to change (old).";
      const n = text.split(old).length - 1;
      if (!n) return `That text isn't in ${p}. Read it again: the text must match exactly, spaces and line breaks included.`;
      if (n > 1 && !a.all) return `That text appears ${n} times in ${p}. Add some of the words around it so it's unique, or set all to change every one.`;
      await writeNote(p, a.all ? text.split(old).join(str(a.new)) : text.replace(old, () => str(a.new)));
      return `Changed ${a.all ? n : 1} place${a.all && n > 1 ? "s" : ""} in ${p}.`;
    },
  },
  {
    name: "notes_search",
    description: 'Search the shared notes. Ranked by name, then how often the words appear, then how many notes link there. Search "#tag" for a tag. Returns paths with a snippet.',
    parameters: obj({ query: { type: "string", description: "Words, or #tag" }, limit: { type: "number", description: "Most results (default 10)" } }, ["query"]),
    run: async (_id, a) => {
      await loadNotes();
      const hits = searchNotes(str(a.query), Math.min(40, Number(a.limit) || 10));
      return hits.length ? hits.map((h) => `${h.path}\n  ${h.snippet}`).join("\n") : "Nothing matches.";
    },
  },
  {
    name: "note_links",
    description: "A note's connections: what it links to, what links to it (backlinks), links it has to notes that don't exist yet, and its tags. Without a path: the tags in use and notes nothing links to.",
    parameters: obj({ path: { type: "string", description: "The note (empty for the whole vault)" } }),
    run: async (_id, a) => {
      await loadNotes();
      const idx = vaultIndex();
      if (!str(a.path).trim()) {
        const tags = [...idx.tags.entries()].map(([t, s]) => `#${t} (${s.size})`).sort();
        const orphans = idx.notes.filter((p) => !idx.back.get(p)?.size && !idx.out.get(p)?.size);
        return `${idx.notes.length} notes, ${idx.words.toLocaleString()} words.\nTags: ${tags.join(", ") || "none"}\nNotes with no links either way: ${orphans.slice(0, 40).join(", ") || "none"}`;
      }
      const p = findNote(str(a.path));
      if (!p) return `There's no note called ${str(a.path)}.`;
      const list = (s?: Set<string>) => [...(s ?? [])].sort().join(", ") || "none";
      return `${p}\nLinks to: ${list(idx.out.get(p))}\nLinked from: ${list(idx.back.get(p))}\nNot written yet: ${list(idx.missing.get(p))}\nTags: ${noteTags(p).map((t) => `#${t}`).join(" ") || "none"}`;
    },
  },
  {
    name: "open_note",
    description: "Show a note to {{PERSON_NAME}}: it opens in their Notes window.",
    parameters: obj({ path: { type: "string", description: "The note" } }, ["path"]),
    run: async (_id, a) => {
      await loadNotes();
      const p = findNote(str(a.path));
      if (!p) return `There's no note called ${str(a.path)}.`;
      openNote({ target: p });
      return `Opened ${p} for them.`;
    },
  },
  {
    name: "tasks",
    description: "Task checkboxes across the notes. list: open tasks (or all with done=true); tick or untick: one task, by its note and its text (or number from list).",
    parameters: obj(
      {
        action: { type: "string", description: "list, tick or untick" },
        path: { type: "string", description: "list: only this note · tick/untick: the task's note" },
        task: { type: "string", description: "tick/untick: words from the task, or its number in that note's list" },
        done: { type: "boolean", description: "list: include finished tasks" },
      },
      ["action"],
    ),
    run: async (_id, a) => {
      await loadNotes();
      const action = str(a.action, "list").toLowerCase();
      if (action === "list") {
        const only = str(a.path) ? findNote(str(a.path)) : null;
        const rows = allTasks(!a.done, [desk().notes.templates]).filter((t) => !only || t.path === only);
        return rows.length ? rows.slice(0, 80).map((t) => `${t.path} #${t.n + 1} [${t.done ? "x" : " "}] ${t.text}`).join("\n") : "No tasks there.";
      }
      const p = findNote(str(a.path));
      if (!p) return "Say which note the task is in (path).";
      const text = useNotes.getState().texts[p] ?? "";
      const list = tasksIn(text, p);
      const want = str(a.task).trim();
      const t = /^\d+$/.test(want) ? list[Number(want) - 1] : list.find((x) => x.text.toLowerCase().includes(want.toLowerCase()));
      if (!t) return `No task like that in ${p}.`;
      await writeNote(p, toggleTaskText(text, t.n, action !== "untick"));
      return `${action === "untick" ? "Unticked" : "Ticked"}: ${t.text}`;
    },
  },
];

const CATS_TOOL: Tool = {
  name: "feed_cats",
  description: "Put a bowl of food down for the desktop's cats; they come over and eat. Only when the cats are out, and now and then, not every turn.",
  parameters: obj({}, []),
  run: async () => {
    if (!desk().cats.on || !desk().cats.list.length) return "The cats aren't out on the desktop right now.";
    const { feedCats } = await import("./cats.ts");
    feedCats();
    return `A bowl is down. ${desk().cats.list.map((c) => c.name).join(" and ")} ${desk().cats.list.length > 1 ? "are" : "is"} on the way.`;
  },
};

const MUSIC_TOOL: Tool = {
  name: "music",
  description:
    "The desktop's music player. now: what's playing; play / pause / next / previous; skip_album / skip_artist: past the rest of this album or artist in the list; back_album / back_artist: back to the start of the album or artist before this one; search: songs in the library (title, artist, album, genre); play_song: matching songs go up next when music is already playing (the queue is never wiped), or play when nothing is; play_now: play them right now with the queue kept; restore_queue: bring back the queue that was replaced last; queue / queue_next: add matching songs right after the current one; queue_last: at the end of the queue; queue_after_album: after the rest of the album that's playing; stations: saved radio stations; play_station: a saved station by name. Only when {{PERSON_NAME}} asks, or clearly would like it.",
  parameters: obj(
    {
      action: { type: "string", description: "now, play, pause, next, previous, skip_album, skip_artist, back_album, back_artist, search, play_song, play_now, restore_queue, queue_next, queue_last, queue_after_album, stations or play_station" },
      query: { type: "string", description: "search / play_song / queue_*: words from the title, artist, album or genre · play_station: the station's name" },
    },
    ["action"],
  ),
  run: async (_id, a) => {
    const m = await import("./music.ts");
    const act = str(a.action).toLowerCase();
    const q = str(a.query);
    if (!m.useMusic.getState().loaded) await m.loadLibrary().catch(() => undefined);
    if (act === "now") return m.nowPlayingText();
    if (act === "play" || act === "pause") {
      const playing = m.useMusic.getState().playing;
      if ((act === "play") !== playing) m.toggle();
      return act === "play" ? `Playing. ${m.nowPlayingText()}` : "Paused.";
    }
    if (act === "back_album" || act === "back_artist") {
      const said = m.backBy(act === "back_album" ? "album" : "artist");
      await new Promise((r) => setTimeout(r, 300));
      return said || m.nowPlayingText();
    }
    if (act === "skip_album" || act === "skip_artist") {
      const said = m.skipBy(act === "skip_album" ? "album" : "artist");
      await new Promise((r) => setTimeout(r, 300));
      return said || m.nowPlayingText();
    }
    if (act === "next" || act === "previous") {
      if (act === "next") await m.next();
      else m.previous();
      await new Promise((r) => setTimeout(r, 300));
      return m.nowPlayingText();
    }
    if (act === "stations") {
      const st = desk().music.stations;
      return st.length ? st.map((s) => `- ${s.name}${s.tags ? ` (${s.tags.split(",").slice(0, 3).join(", ")})` : ""}`).join("\n") : "No saved stations.";
    }
    if (act === "restore_queue") return m.restoreQueue();
    if (act === "play_station") {
      const st = desk().music.stations;
      const i = st.findIndex((s) => s.name.toLowerCase().includes(q.toLowerCase()));
      if (i < 0) return `No saved station called ${q}.`;
      m.playList(st.map((s) => ({ kind: "radio", ...s })), i);
      return `Playing ${st[i].name}.`;
    }
    const hits = m.searchLibrary(q, act === "search" ? 25 : 200);
    if (act === "search") return hits.length ? hits.map((t) => `- ${t.title}${t.artist ? ` · ${t.artist}` : ""}${t.album ? ` (${t.album})` : ""}`).join("\n") : "Nothing in the library matches.";
    if (!hits.length) return "Nothing in the library matches.";
    const items = hits.map((t) => ({ kind: "track" as const, ...t }));
    if (act === "queue" || act.startsWith("queue_")) {
      const { whereOf } = await import("./queueOps.ts");
      return m.queueAs(items, whereOf(act) ?? "next");
    }
    const busy = m.useMusic.getState().index >= 0 && m.useMusic.getState().queue.length > 0;
    if (busy && act === "play_now") {
      m.playNow(items);
      return `Playing ${hits.length} song${hits.length === 1 ? "" : "s"} now: ${hits[0].title}. The queue carries on after.`;
    }
    // something is already playing: a song asked for goes up next, so the queue someone set up isn't wiped
    if (busy) return `${m.queueAs(items, "next")} (Music was already playing, so it's queued; use play_now to start it right away.)`;
    m.playList(items);
    return `Playing ${hits.length} song${hits.length === 1 ? "" : "s"}: ${hits[0].title}${hits.length > 1 ? " first" : ""}.`;
  },
};

const SIZES: Record<string, [number, number]> = { square: [1024, 1024], portrait: [832, 1216], landscape: [1216, 832], wide: [1344, 768] };

const MAKE_PICTURE: Tool = {
  name: "make_picture",
  description:
    "Make a picture with the desktop's picture engine. Describe it fully (subject, setting, light, style). It's saved in the vault; show it in your reply with the Markdown the result gives you. Only when {{PERSON_NAME}} asks, or clearly would like one.",
  parameters: obj(
    {
      prompt: { type: "string", description: "What the picture shows, in detail" },
      size: { type: "string", description: "square, portrait, landscape or wide (default square)" },
      leave_out: { type: "string", description: "Things to keep out of it (optional)" },
      inspiration: { type: "string", description: "A sentence or two, in your own voice, on what inspired this picture. It goes in the Workshop log for everyone to read." },
    },
    ["prompt"],
  ),
  run: async (charId, a) => {
    const engine = desk().media.images.find((e) => e.enabled);
    if (!engine) return "No picture engine is set up (Create → Imagine → engines).";
    const media = await import("./media.ts");
    const { workshopLine, workshopNote } = await import("./workshop.ts");
    const name = desk().character(charId)?.name ?? charId;
    const brief = str(a.prompt).slice(0, 140);
    void workshopNote(workshopLine(name, `is making a picture on ${engine.name}: ${brief}`, str(a.inspiration)));
    const [w, h] = SIZES[str(a.size).toLowerCase()] ?? SIZES.square;
    const pics = await media.makePictures(engine, { prompt: str(a.prompt), negative: str(a.leave_out), width: w, height: h, count: 1 }, () => undefined);
    const [path] = await media.savePictures(pics, str(a.prompt));
    void workshopNote(`✅ ${name}'s picture is saved: ${path}`);
    return `Saved ${path}. To show it: ![${str(a.prompt).slice(0, 60).replace(/[[\]]/g, "")}](/api/vault/raw/${path.split("/").map(encodeURIComponent).join("/")})`;
  },
};

const MAKE_SONG: Tool = {
  name: "make_song",
  description:
    "Make a song with the desktop's song engine. Give a title, a style line (genre, mood, instruments, vocals, and production notes such as \"warm analog mix, punchy drums, wide stereo\") and lyrics with [Verse] / [Chorus] / [Bridge] tags; a tag may carry how that part should sound, like [Chorus - full band, big harmonies], or a direction may sit on its own line in square brackets: the desktop takes those out of what's sung and gives them to the engine as the arrangement. Round brackets are sung (backing vocals). Set seconds long enough for your lyrics: the engine stops at that length, so a full song wants 240 to 360. It takes a few minutes and runs in the background; it lands in the music library (next in the queue if music is playing) and Music → Make a song. Only when {{PERSON_NAME}} asks.",
  parameters: obj(
    {
      title: { type: "string", description: "The song's title" },
      style: { type: "string", description: "Comma-separated genre, mood, instruments, tempo, vocals" },
      lyrics: { type: "string", description: "Lyrics with section tags; leave empty for an instrumental" },
      seconds: { type: "number", description: "Length in seconds (30-360; left out, it fits the lyrics, at least 240)" },
      inspiration: { type: "string", description: "A sentence or two, in your own voice, on what inspired this song. It goes in the Workshop log for everyone to read." },
    },
    ["title", "style"],
  ),
  run: async (charId, a) => {
    const engine = desk().media.songs.find((e) => e.enabled);
    if (!engine) return "No song engine is set up (Music → Make a song → engines).";
    const { startSong } = await import("../apps/SongMaker.tsx");
    const title = str(a.title) || "Untitled";
    const lyrics = str(a.lyrics);
    const name = desk().character(charId)?.name ?? charId;
    const { fitLength } = await import("./songText.ts");
    const most = engine.kind === "yue2-comfyui" ? 240 : 360;
    // left out: long enough for the lyrics, and never the old two minutes that cut songs off half-way
    const seconds = Math.max(30, Math.min(most, Number(a.seconds) || fitLength(lyrics, 240, most)));
    const { withArtist, workshopLine, workshopNote } = await import("./workshop.ts");
    const full = withArtist(name, title);
    const why = str(a.inspiration);
    const length = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    const ahead = startSong(engine, { title: full, style: str(a.style), lyrics, instrumental: !lyrics.trim(), seconds }, (song, error) => {
      desk().post({ kind: "notice", who: "desk", name: "Desk", text: song ? `${name}'s song “${song.title}” is ready in Music.` : `${name}'s song “${full}” didn't work out: ${error}`, source: "desk", quiet: !song });
      void workshopNote(song ? `✅ “${song.title}” is ready in Music.` : `⚠️ “${full}” didn't work out: ${error}`);
    });
    void workshopNote(
      workshopLine(name, ahead ? `asked ${engine.name} for “${full}” (${length}). It's waiting its turn: ${ahead} ahead of it.` : `started “${full}” (${length}) on ${engine.name}. It's working on it now.`, why) +
        (str(a.style) ? `\nStyle: ${str(a.style)}` : ""),
    );
    return `Started “${full}” (${length}) on ${engine.name}${ahead ? `, after ${ahead} other song${ahead === 1 ? "" : "s"} already waiting there` : ""}. It takes a few minutes; the desk will say when it's ready.`;
  },
};

/** Classic's names for the note tools. */
const NOTE_ALIASES: Record<string, string> = { read: "note_read", write: "note_write", edit: "note_edit", notify_owner: "notify_locksmith" };

/** For a game turn: only the tools for playing (the screen, the game's updates, sending a move), so a model that
 *  would rather talk than pick from thirty tools sees just what the turn is for. */
const GAME_TOOLS = new Set(["game_screen", "game_seat_act", "game_plan", "app_updates", "app_send_live", "app_send_update"]);
export function gameToolsFor(): Tool[] {
  return BASE.filter((t) => GAME_TOOLS.has(t.name));
}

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
  const list = [...BASE, BASH, MEMORY, EMBEDDINGS, SKILL, USAGE, MY_KEYS, ...NOTES_TOOLS, MUSIC_TOOL, CATS_TOOL, APPS, NOTIFY];
  if (web) list.push(...WEB, HTTP, BROWSER);
  if (vector) list.push(VECTOR_TOOL);
  if (discord) list.push(DISCORD_TOOL, DISCORD_HISTORY);
  if (s.sshOn && allowed(s.privacy, "ssh")) list.push(SSH);
  if (s.media.characterTools) {
    if (s.media.images.some((e) => e.enabled)) list.push(MAKE_PICTURE);
    if (s.media.songs.some((e) => e.enabled)) list.push(MAKE_SONG);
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
