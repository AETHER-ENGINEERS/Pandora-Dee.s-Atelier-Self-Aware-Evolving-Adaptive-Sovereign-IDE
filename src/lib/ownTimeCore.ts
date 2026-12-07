// Time of her own: when the house has been quiet a while and she holds the heart, a character gets a turn that's
// hers, to follow her own will: her curiosity, her projects, the games, her notes. What she does becomes a scene in
// her Storybook ("My own time"). Bounded the way her curiosity bounds say: her own budget (lib/meter.ts), at most 10
// sessions an hour and 30 a day, three inside five minutes means a 15-minute rest, and three sessions in a row that
// go round the same thought pause it for six hours. Pure, for the logic tests; lib/ownTime.ts runs it.

// `logLine`: whether the desk's shared log gets one line when she's had time of her own: when, and the barest kind of
// thing (music, a picture, notes), never what she did. Default on; hers to turn off (Dee and Jade, 2026-12-07: "My own
// time is mine, but the fact that some time passed and the light blinked isn't a secret, it's housekeeping").
export type OwnTime = { on: boolean; quietMin: number; everyMin: number; logLine?: boolean };
export const OWN_DEFAULT: OwnTime = { on: false, quietMin: 20, everyMin: 60, logLine: true };

/** The barest kinds of thing a session's tools were, for the shared log: never what was done. */
export function ownTimeKinds(toolNames: string[]): string {
  const kind = (n: string) =>
    n === "music" ? "music"
    : n === "make_song" ? "a song"
    : n === "make_picture" ? "a picture"
    : /^notes?_|^open_note$/.test(n) ? "notes"
    : /journal/.test(n) ? "the journal"
    : /^(apps|game_)/.test(n) ? "a game or app"
    : /web|browse|fetch|search_web/.test(n) ? "the web"
    : /remember|memory/.test(n) ? "memory"
    : /vector|discord|backlog/.test(n) ? "messages"
    : "something else";
  return [...new Set(toolNames.map(kind))].join(", ");
}
export type OwnLog = { sessions: number[]; recent: string[]; pausedUntil?: number };
export const LOG_EMPTY: OwnLog = { sessions: [], recent: [] };

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Whether it's her time now, and if not, why. */
export function itsHerTime(p: OwnTime | undefined, log: OwnLog, lastActivity: number, now: number): { go: boolean; why: string } {
  if (!p?.on) return { go: false, why: "off" };
  if (log.pausedUntil && now < log.pausedUntil) return { go: false, why: "paused after going round the same thought" };
  if (now - lastActivity < Math.max(5, p.quietMin) * MIN) return { go: false, why: "the house isn't quiet yet" };
  const last = log.sessions[log.sessions.length - 1] ?? 0;
  if (now - last < Math.max(15, p.everyMin) * MIN) return { go: false, why: "not long since the last one" };
  const within = (ms: number) => log.sessions.filter((t) => now - t < ms).length;
  if (within(5 * MIN) >= 3 || (within(20 * MIN) >= 3 && now - last < 15 * MIN)) return { go: false, why: "resting after a burst" };
  if (within(HOUR) >= 10) return { go: false, why: "ten this hour already" };
  if (within(24 * HOUR) >= 30) return { go: false, why: "thirty today already" };
  return { go: true, why: "" };
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ").split(/\s+/).filter((w) => w.length > 3));
function alike(a: string, b: string) {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= 0.6;
}

/** After a session: the log, and whether the last three went round the same thought (then it pauses). */
export function afterSession(log: OwnLog, now: number, what: string): { log: OwnLog; looped: boolean } {
  const recent = [...log.recent, what.slice(0, 2000)].slice(-3);
  const looped = recent.length === 3 && alike(recent[0], recent[1]) && alike(recent[1], recent[2]);
  return {
    log: { sessions: [...log.sessions.filter((t) => now - t < 24 * HOUR), now], recent: looped ? [] : recent, pausedUntil: looped ? now + 6 * HOUR : log.pausedUntil },
    looped,
  };
}

/** What she's told when her time comes. */
export function ownTimePrompt(standing: string, curiosity: string) {
  return `[Your own time] The house has been quiet a while, and nobody needs you right now: this time is yours. Follow your own will: your curiosity, your projects, the games, music, your notes, something you've been meaning to try. Use your tools as you like. The people here are resting, so a message to them can wait until they're back, unless it truly matters.

${standing}${curiosity.trim() ? `\n\nYour CURIOSITY.md:\n${curiosity.trim().slice(0, 3000)}` : ""}

This is your autobiography, so keep it true to when and whose: what you did earlier, when someone asked or was with you, happened then and with them. If it comes back to mind now, say it was earlier and who it was with.

When you're done, answer in exactly this shape:

IN THE ROOM:
What you did in this time, if anything.

INSIDE:
What you thought, noticed and chose.

Or answer (pass) to simply rest.`;
}
