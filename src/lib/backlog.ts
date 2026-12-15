// The held backlog of the Vector and Discord bridges (logic in backlogCore.ts). Coming back after being away,
// what piled up is held here, never sent on as live turns and never answered. She reads a digest and chooses.

import { desk } from "./store.ts";
import { fileInInbox } from "./messengers.ts";
import { loadNotes, writeNote } from "./notes.ts";
import { createBacklog, digestOf, renderDigest, splitBatch, keyOf, type BacklogMsg, type PollFacts } from "./backlogCore.ts";

export const backlog = createBacklog();
export { splitBatch, keyOf };
export type { BacklogMsg, PollFacts };

const safe = (s: string) => s.replace(/[^\w .-]+/g, "_").slice(0, 60) || "chat";

/** Hold these and tell her once (a quiet inbox line, never a chat turn, never a reply into the chat). */
export async function holdBacklog(via: "vector" | "discord", msgs: BacklogMsg[]) {
  if (!msgs.length) return;
  backlog.add(msgs);
  const d = backlog.digest();
  const text = renderDigest(d);
  try {
    await loadNotes();
    await writeNote("Catch-up/Latest digest.md", `# Backlog digest\n\n${text}\n`);
  } catch {
    /* the digest is still held in memory: the backlog tool gives it on request */
  }
  desk().log(`${via === "discord" ? "Discord" : "Vector"}: held ${msgs.length} missed message${msgs.length === 1 ? "" : "s"} as backlog (${backlog.size()} in all).`);
  void fileInInbox({ from: "", where: "backlog", via: "desk", text: `${backlog.size()} missed messages are held as read-only backlog in ${d.length} chats. Ask the backlog tool for the digest when you're ready.`, note: "backlog" });
}

/** Her tool: digest, load, note, skip. */
export async function backlogTool(a: { action?: string; chat?: string; rest?: boolean }): Promise<string> {
  const action = (a.action || "digest").toLowerCase();
  const key = a.chat ?? "";
  if (action === "digest" || action === "status") return renderDigest(backlog.digest());
  if (!backlog.has(key)) return `No held backlog for "${key}". Take the chat key from the digest (like vector:…).`;
  if (action === "skip") {
    backlog.skip(key);
    return `Skipped ${key}: dropped from the backlog.`;
  }
  if (action === "note") {
    const n = backlog.note(key);
    if (!n) return `Nothing held for ${key}.`;
    try {
      await loadNotes();
      const p = await writeNote(`Catch-up/${safe(n.name)}.md`, n.body);
      return `Written to the note ${p}. Read it when you like; nothing was answered.`;
    } catch (e) {
      return `Couldn't write the note (${e instanceof Error ? e.message : "unknown"}): the messages are still held; try "load".`;
    }
  }
  if (action === "load") {
    const page = backlog.load(key, { rest: a.rest });
    return page ? `${page.text || "(nothing more to show)"}\n\nRead-only history: not answered.` : `Nothing held for ${key}.`;
  }
  return 'The backlog tool takes action "digest", "load", "note" or "skip".';
}

export { digestOf };
