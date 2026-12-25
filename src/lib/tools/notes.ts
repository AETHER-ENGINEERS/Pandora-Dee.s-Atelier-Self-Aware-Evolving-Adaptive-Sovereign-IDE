// Notes in the vault: finding, reading, writing and editing notes, their links, tasks, and searching them (lib/notes.ts).

import { desk } from "../store.ts";
import { allTasks, baseOf, cleanVaultPath, isNote, loadNotes, noteName, noteTags, resolveNote, searchNotes, tasksIn, toggleTaskText, useNotes, vaultIndex, writeNote } from "../notes.ts";
import { backlogTool } from "../backlog.ts";
import { openNote } from "../../ui/noteNav.ts";
import { type Tool, str, obj } from "./shared.ts";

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

export const NOTES_TOOLS: Tool[] = [
  {
    name: "vault_files",
    description:
      "List what's in a folder of the shared vault: pictures, notes and every other file, with folders marked. Use it to find pictures that were made (Pictures/made/<album>), a game's files, or anything files_list can't see (files_list shows your own file space, not the vault).",
    parameters: obj({ folder: { type: "string", description: "A vault folder, e.g. Pictures/made or Stories/paper-theatre; empty for the top" } }),
    run: async (_id, a) => {
      const folder = cleanVaultPath(str(a.folder)).replace(/\/+$/, "");
      const r = await fetch(`/api/vault/list?path=${encodeURIComponent(folder)}`).catch(() => null);
      if (!r?.ok) return `There's no vault folder called ${folder || "(top)"}.`;
      const items = (await r.json()) as { name: string; dir: boolean; size: number }[];
      if (!items.length) return `${folder || "The vault's top"} is empty.`;
      const shown = items.filter((x) => !x.name.startsWith(".")).slice(0, 200);
      return `${folder || "The vault's top"}:\n` + shown.map((x) => (x.dir ? `${x.name}/` : `${x.name} (${x.size < 1024 ? x.size + " B" : Math.round(x.size / 1024) + " KB"})`)).join("\n") + (items.length > shown.length ? `\n… and ${items.length - shown.length} more` : "");
    },
  },
  {
    name: "note_read",
    description: "Read a note in the shared vault ({{PERSON_NAME}}'s and yours), by path or name, or any other text file there (Map/look.json, a .txt…). Long ones come in parts: use offset to read on.",
    parameters: obj({ path: { type: "string", description: "e.g. Projects/Plan.md, or just Plan" }, offset: { type: "number", description: "Character to start from (for long notes)" } }, ["path"]),
    run: async (_id, a) => {
      await loadNotes();
      const p = findNote(str(a.path));
      let text: string;
      if (p) text = useNotes.getState().texts[p] ?? "";
      else {
        // not a markdown note: any other text file in the vault (Map/look.json, a .txt, a .csv…) is read as it is;
        // note_write can make those, and a read that said "no such note" made a write that worked look like it failed
        const want = cleanVaultPath(str(a.path));
        const other = /\.(json|txt|csv|tsv|toml|ya?ml|xml|ini|log|html?|css|js|svg)$/i.test(want) ? await fetch(`/api/vault/file?path=${encodeURIComponent(want)}`).catch(() => null) : null;
        if (!other?.ok) return `There's no note or text file called ${str(a.path)} in the vault. Try notes_search (it looks through notes; files_list shows your own file space, not the vault).`;
        text = await other.text();
        const from = Math.max(0, Number(a.offset) || 0);
        return `${want}${from ? ` (from character ${from})` : ""}:\n${text.slice(from, from + 16000)}${from + 16000 < text.length ? `\n… ${text.length - from - 16000} more characters: read again with offset ${from + 16000}` : ""}`;
      }
      const from = Math.max(0, Number(a.offset) || 0);
      const part = text.slice(from, from + 16000);
      return `${p}${from ? ` (from character ${from})` : ""}:\n${part}${from + 16000 < text.length ? `\n… ${text.length - from - 16000} more characters: read again with offset ${from + 16000}` : ""}`;
    },
  },
  {
    name: "backlog",
    description:
      "While you were away (out of session, or offline), missed Vector/Discord messages are held as read-only backlog, not delivered as chat. 'digest' gives one summary per chat (DMs and mentions first). 'load' reads one chat (up to 50 at a time), 'note' writes it to a vault note (best for dense posts), 'skip' drops it. Nothing in the backlog is answered unless you choose to reply.",
    parameters: obj({ action: { type: "string", description: "digest, load, note or skip" }, chat: { type: "string", description: "The chat key from the digest, like vector:…" }, rest: { type: "string", description: "load: 'true' to go on with a big chat after its size was told" } }),
    run: async (_id, a) => backlogTool({ action: str(a.action), chat: str(a.chat), rest: str(a.rest) === "true" }),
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
