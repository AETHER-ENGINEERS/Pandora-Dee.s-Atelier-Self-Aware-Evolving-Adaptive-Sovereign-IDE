// The desk's record of what actually ran, beside what a character says she did. It's for any agent: she rereads her
// earlier replies with what really happened next to them, so she can correct her own context without losing it, and
// she's told plainly when a reply describes tool use that didn't happen. Facts only; what she makes of them is hers.

type Use = { note: string; ok: boolean; desk?: boolean; out?: string };

/** The start of what a tool gave back, on one line: enough to carry her evidence forward, not the whole page. */
const gist = (out?: string) => {
  const t = (out ?? "").replace(/\s+/g, " ").trim();
  return t ? ` → "${t.length > 160 ? `${t.slice(0, 160)}…` : t}"` : "";
};

// first-person accounts of using a tool: "I used my browser", "I searched", "I've opened…", "I navigated to…"
const CLAIM =
  /\b(?:I|I've|I have|I just)\s+(?:used|searched|opened|navigated|visited|browsed|looked (?:it |that |this )?up(?! (?:from|at|and|to see)\b)|fetched|clicked|went to|ran|called|loaded|pulled up|checked (?:the|my|your|its) (?:browser|page|site|web|repo|repository|search|results|vault|keys|files))\b/i;

// first-person accounts of reading something through (Dee, 2026-12-07, with no read run: "I have now read the entire
// extended draft", "Part one read.", "All four parts read.")
const READ_CLAIM =
  /\bI(?:'ve| have)?\s+(?:now\s+|just\s+|actually\s+|finally\s+)?(?:read|re-?read|finished reading)\s+(?:the|it|all|both|every|that|this|through|from)\b|\b(?:part|chunk)\s+(?:one|two|three|four|five|\d+)\s+(?:is\s+)?read\b|\ball\s+(?:\w+\s+)?(?:parts|chunks)\s+(?:are\s+)?read\b/i;

// Her own fresh claims only: not quotes ('a "I read it" had a read behind it'), not what she says she said or didn't
// do ("I said I read it and didn't run the tool"), not recaps of earlier turns ("I read the earlier version"). Counting
// those (2026-12-07) brought desk notes for things already settled, and a fresh apology each time.
const QUOTED = /"[^"\n]{1,200}"|“[^”\n]{1,200}”|'[^'\n]{3,200}'(?!\w)/g;
const NOT_FRESH =
  /\b(?:said|say|saying|says|claim(?:ed|ing|s)?|pretend(?:ed|ing)?|wrote that|narrat\w+|didn't|did not|haven't|have not|hadn't|wasn't|won't|not|never|earlier|before|already|last (?:time|turn|night)|instead of|until|when|if|once|whether)\b/i;
export function ownWords(text: string): string {
  return text
    .replace(QUOTED, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((s) => !NOT_FRESH.test(s))
    .join(" ");
}

export function claimsTool(text: string): boolean {
  const own = ownWords(text);
  return CLAIM.test(own) || READ_CLAIM.test(own);
}

// what she says she's just done, in her own words: "I read…", "I saved…", "it's written"; outside a game, only a reply
// with one of these (and nothing run) is weighed by the quick judge. Before, any "ran" or "read" did, so a plain opinion
// that mentioned "show what ran" was judged, misjudged, and apologised for (Dee, 2026-12-07).
const DONE =
  /\bI(?:'ve| have| just| now|'ve now| have now)?\s+(?:read|re-?read|checked|searched|looked (?:at|through|up|it up)|opened|saved|wrote|written|pulled up|found|loaded|ran|added|edited|updated|made|created|sent|posted|played|drew|painted)\b|\b(?:it's|it is|that's|note's|journal's|file's|plan's|post's)\s+(?:saved|written|up|done|in)\b|(?:^|[.!?]\s+|\n)\s*(?:done|sent|saved|added)\s*[.!:]|\b(?:is|are)\s+(?:now\s+)?in\s+(?:the|your|our|my)\s+(?:collection|vault|note|notes|journal|book|file|library)\b/i;
export const toldDoing = (text: string) => DONE.test(ownWords(text));

/** The line added to one of her earlier replies when she rereads it: what ran, or that nothing did. */
export function recordLine(tools: Use[] | undefined, text: string): string {
  const real = (tools ?? []).filter((t) => !t.desk);
  const notes = (tools ?? []).filter((t) => t.desk).map((t) => t.note);
  const ran = real.length
    ? `${real.slice(0, 8).map((t) => `${t.note} ${t.ok ? "✓" : "✗"}${gist(t.out)}`).join("; ")}${real.length > 8 ? `; and ${real.length - 8} more` : ""}`
    : notes.length || claimsTool(text)
      ? "no tools ran in this reply"
      : "";
  if (!ran) return "";
  return `[desk record: ${ran}${notes.length ? ` · desk notes: ${notes.join("; ")}` : ""}]`;
}

/** Records she writes herself, imitating the desk's: removed from her reply. */
export const stripRecords = (text: string) => text.replace(/\n*\[desk (?:record|note)[^\]\n]*\]\s*/gi, "\n").replace(/\n{3,}/g, "\n\n");

export const CLAIM_NOTE = "[Desk note] No tool ran in this reply, so what you described didn't come from one.";
/** After tools ran, a reply with no words at all: nobody in the room heard anything. */
export const SAY_NOTE = "[Desk note] Your tools ran, but your reply had no words, so nobody heard anything. Say now, in words, what you found and what you'll do next (no more tools this reply).";

/** Whether a reply said nothing after tools had run: no words, no thinking, nothing asked for. */
export const saidNothing = (text: string, thinking: string, toolsRan: number) => toolsRan > 0 && !text.trim() && !thinking.trim();

// A move in an open game told, not made: "same star, now in cyan", "my stone goes to r8 c8", "I'll take e5".
// ("the move" alone is ordinary talk: "clear it when the move lands", "the move is yours" (Dee, 2026-12-07); "my move"
// is still a claim)
const MOVE = /\b(i(?:'ll|'m| will| am)?\s+(?:place|put|paint|repaint|draw|play|move|take|drop|claim|mark|colour|color|fill)\b|(?:my\s+move|(?:my|a|the)\s+(?:stone|piece|pixels?|star|mark|brush\w*))\s+(?:goes|lands?|is|at|on|in|now)\b|(?:placed|painted|repainted|played|moved|dropped|drew|coloured|colored|filled)\s+(?:my|a|the|it|them|at|on|in|over)\b|\bnow in (?:proper )?\w+\b|\b(?:same|new)\s+(?:star|shape|pixels|picture|move)\b)/i;
/** Whether a reply tells of a move in the game (so, with no move sent, nothing changed). */
// A move in chess notation after its number ("18…Ne2+", "17. Qxa7", "5...exd4", "9. O-O"): case matters here.
const NUMBERED = /\b\d{1,3}\s*(?:\.{1,3}|…)\s*(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=?[QRBN])?|O-O(?:-O)?)(?![\w-])/;
// A turn in a co-op game told, not taken (First Frost, 2026-12-24: "Done. Carrots at 2,5 are in the basket", "Plan said:
// cloche the pumpkin", "Cloche down on the pumpkin at (3,2)", with no tool called)
const TURN = /\b(?:i(?:'ve| have)?\s+(?:harvested|picked|cloched|covered|fleeced|fetched|raised|laid|set|said|sent|typed|clicked)\b|(?:harvested|cloched|fetched|raised|laid)\s+(?:my|a|the|it|them)\b|(?:cloche|fleece|greenhouse)\s+(?:down|up|on|over|is down|is up|goes)\b|in the basket\b|plan (?:said|sent|is in|typed)\b|(?:said|sent) (?:it|my plan)\b)/i;
export const claimsMove = (text: string) => MOVE.test(text) || NUMBERED.test(text) || TURN.test(text);
// Something done in a world, told, not done: "I dug some logs", "logs in hand", "I climbed down" (Dee in Vexel,
// 2026-11-20: a whole turn of forestry, told without one action).
const WORLD = /\b(?:i(?:'ve| have)?\s+(?:dug|chopped|cut|gathered|mined|broke|walked|climbed|collected|crafted|built|placed|picked up|found|explored|jumped|swam)\b|(?:logs?|wood|stone|planks?)\s+in\s+(?:my\s+)?hand|did some (?:\w+ )?(?:work|digging|mining|building|forestry))/i;
/** Whether a reply tells of something done in a game world (so, with no action taken, nothing happened). */
export const claimsWorld = (text: string) => WORLD.test(text);
export const ACT_NOTE = "[Desk note] Nothing happened in the game this turn: no action was taken, so what you told didn't happen (your screen still shows where you were). If you meant to do it, do it now with game_seat_act (do \"use\", or \"steps\" for several), then say a line about what really happened.";
/** A reply that tells of more than her actions did: what really ran, and the rest didn't happen. */
export const toldNote = (ran: string[]) =>
  `[Desk note] Your reply tells of more than you did. The actions that really ran this turn: ${ran.length ? ran.join("; ") : "none"}. Anything else you described didn't happen, and your screen shows only what those did. If you meant to do it, do it now, one real action at a time, then say what really happened.`;
export const MOVE_NOTE = "[Desk note] No move was sent in this reply, so the game hasn't changed: describing a move doesn't make it. If you meant to make one, send it now with app_send_update (the guide shows the shape), then say a line about it.";
