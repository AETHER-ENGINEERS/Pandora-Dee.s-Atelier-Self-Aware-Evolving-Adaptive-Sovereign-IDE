// Her everyday tools: her files (and the library folders linked for her), remembering, the watcher, her journal,
// and playing games (the screen, her seat, her plans, the game's updates and moves).

import { desk } from "../store.ts";
import { gameScreen } from "../bus.ts";
import { changePlans, loadPlans, plansLine } from "../plans.ts";
import { answerFlag, answerPuzzle, findThreads, readWatcher, rememberWhy, WATCHER_FILE } from "../watcher.ts";
import { aiAddr, appSaid, describeRows, library, lanternLine, recentLive, sendLive, sendUpdate } from "../xdc.ts";
import { moveDigest, pageRows } from "../xdcRows.ts";
import { type Tool, str, cleanPath, obj, said } from "./shared.ts";
import { addToMemory, addJournal } from "./memory.ts";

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

export const BASE: Tool[] = [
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
      const ask = { target: str(a.target), ...(a.text !== undefined ? { text: str(a.text) } : {}), ...(a.enter ? { enter: true } : {}) };
      let r = await gameScreen.act(id, { do: kind, ...ask });
      // no button by that name: maybe it's one of the game's actions ("enter" in Vexel, Fae,
      // 2026-12-25: "No control called 'enter'"), so try it as one before saying no
      if (!r.ok && kind === "click") {
        const asAction = await gameScreen.act(id, { do: "use", ...ask });
        if (asAction.ok) r = asAction;
      }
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
