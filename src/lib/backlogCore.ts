// Missed messages as a navigable summary, not a firehose.
//
// When a bridge (Vector, Discord) comes back after being away, what piled up is held here as read-only history:
// never sent on as live turns, never answered. She gets one digest first (DMs and mentions, then places she was
// already in, then broadcast channels), loads a channel when she chooses, and dense posts (by size and shape) are
// routed into a catch-up note instead of chat. Plain logic only: the bridge and the tool wire it up (backlog.ts).

export type BacklogMsg = {
  source: "vector" | "discord";
  chatId: string;
  msgId?: string;
  author: string;
  authorId?: string;
  text: string;
  isGroup: boolean;
  mentionsMe: boolean;
  channelName?: string;
  /** When it was sent (ms), if the bridge says. */
  at?: number;
};

/** More than this in one channel, or more dense posts than DENSE_CAP: stop and say the size first. */
export const MSG_CAP = 50;
export const DENSE_CAP = 5;
/** A first poll bringing more than this at once is a backlog, not live chat. */
export const LIVE_MAX = 8;
/** Messages older than this, or a poll after a longer gap than this, are backlog. */
export const STALE_MS = 10 * 60_000;

// ---------- spotting backlog ----------

export type PollFacts = { firstPoll: boolean; sinceLastPollMs: number; now: number };

/** Splits one poll's batch into what is live and what is backlog. */
export function splitBatch<T extends { at?: number }>(batch: T[], f: PollFacts): { live: T[]; backlog: T[] } {
  const away = f.firstPoll || f.sinceLastPollMs > STALE_MS;
  // a big pile arriving at once after being away is backlog whole; a few messages is just chat that was waiting
  if (away && batch.length > LIVE_MAX) return { live: [], backlog: batch };
  const live: T[] = [];
  const backlog: T[] = [];
  for (const m of batch) (m.at !== undefined && f.now - m.at > STALE_MS ? backlog : live).push(m);
  return { live, backlog };
}

// ---------- dense posts (by size and shape only) ----------

const LONG = 1200; // one post this long is dense
const MID = 600; // several posts this long in a row are dense
const RUN = 3;
const FENCE = "`" + "``";

/** One post is dense by itself when it is very long, or long-ish with a code block or heavy symbols. */
export function isDense(m: Pick<BacklogMsg, "text">): boolean {
  const t = m.text;
  if (t.length > LONG) return true;
  if (t.length > 400 && t.includes(FENCE)) return true;
  return t.length > 400 && (t.match(/[{}();=<>[\]|]/g) ?? []).length > t.length / 8;
}

/** The dense posts of one chat: dense by themselves, or part of a run of long posts in a row. */
export function denseIn<T extends Pick<BacklogMsg, "text">>(list: T[]): Set<T> {
  const out = new Set<T>();
  for (const m of list) if (isDense(m)) out.add(m);
  let run: T[] = [];
  const flush = () => {
    if (run.length >= RUN) for (const m of run) out.add(m);
    run = [];
  };
  for (const m of list) (m.text.length > MID ? run.push(m) : flush());
  flush();
  return out;
}

// ---------- the digest ----------

export type Tier = 0 | 1 | 2;
/** 0 DMs and direct mentions, 1 places she was already in, 2 broadcast. */
export const TIER_NAME = ["Direct", "Your places", "Broadcast"] as const;

export type ChannelDigest = {
  key: string;
  source: BacklogMsg["source"];
  chatId: string;
  name: string;
  tier: Tier;
  dm: boolean;
  count: number;
  mentions: number;
  dense: number;
  from?: number;
  to?: number;
  speakers: string[];
  topic: string;
  /** Over the cap: say the size and ask before loading more. */
  askFirst: boolean;
  /** Broadcast and dense-heavy: shown as a summary only unless she opts in. */
  collapsed: boolean;
};

export const keyOf = (m: Pick<BacklogMsg, "source" | "chatId">) => `${m.source}:${m.chatId}`;

const oneLine = (t: string, n = 90) => {
  const s = t.replace(/```[\s\S]*?```/g, " [code] ").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

export function overCap(count: number, dense: number) {
  return count > MSG_CAP || dense > DENSE_CAP;
}

/** `participated`: chat keys she has spoken in (see keyOf). */
export function digestOf(msgs: BacklogMsg[], participated: ReadonlySet<string> = new Set()): ChannelDigest[] {
  const by = new Map<string, BacklogMsg[]>();
  for (const m of msgs) by.set(keyOf(m), [...(by.get(keyOf(m)) ?? []), m]);
  const out: ChannelDigest[] = [];
  for (const [key, list] of by) {
    const first = list[0];
    const dm = !first.isGroup;
    const mentions = list.filter((m) => m.mentionsMe).length;
    const denseSet = denseIn(list);
    const dense = denseSet.size;
    const times = list.map((m) => m.at).filter((t): t is number => typeof t === "number");
    const talk = new Map<string, number>();
    for (const m of list) talk.set(m.author, (talk.get(m.author) ?? 0) + 1);
    const speakers = [...talk].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
    // one line on what's going on: the latest plain message that isn't dense posts
    const plain = [...list].reverse().find((m) => !denseSet.has(m) && m.text.trim().length > 3) ?? list[list.length - 1];
    const tier: Tier = dm || mentions ? 0 : participated.has(key) ? 1 : 2;
    out.push({
      key,
      source: first.source,
      chatId: first.chatId,
      name: first.channelName || (dm ? first.author : first.chatId.slice(0, 16)),
      tier,
      dm,
      count: list.length,
      mentions,
      dense,
      from: times.length ? Math.min(...times) : undefined,
      to: times.length ? Math.max(...times) : undefined,
      speakers,
      topic: dense === list.length ? "dense posts only (held for a catch-up note)" : oneLine(plain.text),
      askFirst: overCap(list.length, dense),
      collapsed: tier === 2 && dense > 0 && dense >= list.length / 2,
    });
  }
  return out.sort((a, b) => a.tier - b.tier || b.mentions - a.mentions || (b.to ?? 0) - (a.to ?? 0) || b.count - a.count);
}

const clock = (t?: number) => (t === undefined ? "" : new Date(t).toISOString().slice(0, 16).replace("T", " "));

export function renderDigest(d: ChannelDigest[]): string {
  if (!d.length) return "Nothing was missed.";
  const total = d.reduce((n, c) => n + c.count, 0);
  const lines = [`Missed while away: ${total} messages in ${d.length} chat${d.length === 1 ? "" : "s"}. Read-only history: nothing here has been answered, and nothing needs answering until you choose.`];
  for (const tier of [0, 1, 2] as Tier[]) {
    const rows = d.filter((c) => c.tier === tier);
    if (!rows.length) continue;
    lines.push("", `${TIER_NAME[tier]}:`);
    for (const c of rows) {
      const span = c.from !== undefined && c.to !== undefined ? `, ${clock(c.from)} to ${clock(c.to)}` : "";
      const flags = [c.dm && "DM", c.mentions && `${c.mentions} mention${c.mentions === 1 ? "" : "s"}`, c.dense && `${c.dense} dense`].filter(Boolean).join(", ");
      lines.push(`- ${c.name} [${c.key}]: ${c.count} message${c.count === 1 ? "" : "s"}${span}${flags ? ` (${flags})` : ""}`);
      lines.push(`  speakers: ${c.speakers.join(", ")}. topic: ${c.topic}`);
      if (c.collapsed) lines.push("  collapsed to this summary; ask to load it if you want more.");
      else if (c.askFirst) lines.push(`  big (${c.count} messages, ${c.dense} dense): say "load the rest", "skip", or "give me a note instead".`);
    }
  }
  lines.push("", 'Use the backlog tool: action "load" (with a chat key), "skip", or "note".');
  return lines.join("\n");
}

// ---------- answers ----------

export type Choice = "load" | "skip" | "note";

/** Her answer to a size warning, in her own words. */
export function parseChoice(text: string): Choice | null {
  const t = text.toLowerCase();
  if (/\bnote\b/.test(t)) return "note";
  if (/\bskip\b|\bignore\b|\bdrop\b/.test(t)) return "skip";
  if (/\bload\b|\bshow\b|\bthe rest\b|\bmore\b/.test(t)) return "load";
  return null;
}

// ---------- the held backlog ----------

export type Page = { text: string; shown: number; left: number };

const line = (m: BacklogMsg) => `${m.at ? `[${clock(m.at)}] ` : ""}${m.author}${m.mentionsMe ? " (to you)" : ""}: ${oneLine(m.text, 400)}`;

/** The catch-up note a chat's material is written into, so it isn't streamed into chat. Local data only. */
export function renderNote(name: string, msgs: BacklogMsg[]): string {
  const times = msgs.map((m) => m.at).filter((t): t is number => typeof t === "number");
  return [
    `# Catch-up: ${name}`,
    "",
    `${msgs.length} messages${times.length ? `, ${clock(Math.min(...times))} to ${clock(Math.max(...times))}` : ""}. Held as read-only history; nothing here was answered. Read it, then decide when and whether to respond.`,
    "",
    ...msgs.map((m) => `- ${m.at ? `${clock(m.at)} ` : ""}**${m.author}**: ${m.text.replace(/\n+/g, "\n  ")}`),
    "",
  ].join("\n");
}

export function createBacklog() {
  const held = new Map<string, BacklogMsg[]>();
  const cursor = new Map<string, number>();
  const participated = new Set<string>();

  const get = (key: string) => held.get(key);
  return {
    /** Hold messages; nothing is forwarded or answered. */
    add(msgs: BacklogMsg[]) {
      for (const m of msgs) {
        const k = keyOf(m);
        const list = held.get(k) ?? [];
        if (m.msgId && list.some((x) => x.msgId === m.msgId)) continue;
        list.push(m);
        held.set(k, list);
      }
    },
    /** Places she has spoken in count as "already participating". */
    participated(key: string) {
      participated.add(key);
    },
    size: () => [...held.values()].reduce((n, l) => n + l.length, 0),
    digest: () => digestOf([...held.values()].flat(), participated),
    has: (key: string) => held.has(key),
    /** The next page of one chat, capped; dense posts are never in a page (it goes to a note). */
    load(key: string, opts: { rest?: boolean; n?: number } = {}): Page | null {
      const n = opts.n ?? MSG_CAP;
      const list = get(key);
      if (!list) return null;
      const dn = denseIn(list);
      const plain = list.filter((m) => !dn.has(m));
      // a big chat (or a broadcast one that is mostly dense) says its size first; "load the rest" goes on
      const big = overCap(list.length, dn.size) || digestOf(list, participated)[0].collapsed;
      if (big && !opts.rest && !(cursor.get(key) ?? 0)) {
        return { text: `That chat is big: ${list.length} messages, ${dn.size} dense. Nothing is loaded yet. Say "load the rest" (rest=true) to read ${plain.length} of them ${n} at a time, "skip" to drop it, or "note" for a catch-up note instead.`, shown: 0, left: plain.length };
      }
      const at = cursor.get(key) ?? 0;
      const part = plain.slice(at, at + n);
      cursor.set(key, at + part.length);
      const left = plain.length - at - part.length;
      const held2 = list.length - plain.length;
      const tail = [left > 0 ? `${left} more: load again to read on.` : "", held2 ? `${held2} dense posts are not shown here: ask for a note.` : ""].filter(Boolean).join(" ");
      return { text: `${part.map(line).join("\n")}${tail ? `\n(${tail})` : ""}`, shown: part.length, left };
    },
    /** Everything of one chat as a note body (the dense material especially). */
    note(key: string): { name: string; body: string } | null {
      const list = get(key);
      if (!list) return null;
      return { name: list[0].channelName || (list[0].isGroup ? list[0].chatId : list[0].author), body: renderNote(list[0].channelName || list[0].author, list) };
    },
    skip(key: string) {
      cursor.delete(key);
      return held.delete(key);
    },
    clear() {
      held.clear();
      cursor.clear();
    },
  };
}

/** A bridge's timestamp in whatever shape it comes: seconds, milliseconds or an ISO string. */
export function timeOf(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return v < 1e11 ? v * 1000 : v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return timeOf(n);
    const d = Date.parse(v);
    return Number.isNaN(d) ? undefined : d;
  }
  return undefined;
}
