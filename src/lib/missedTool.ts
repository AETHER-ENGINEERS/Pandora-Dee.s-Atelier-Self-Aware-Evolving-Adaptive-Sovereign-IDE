// A tool she meant to use but never called: some models (thinking distills especially) plan the call in their
// reasoning ("I need to use the web_search tool… let me proceed") and then answer without making it. The desk
// tells her plainly that it didn't run, once, the way a button that didn't click shows it. It doesn't tell her
// what to do next.

// her own intent, in the first person: "It claims to open a browser" is about something else
const INTENT = /\b(i'll|i will|i need to|i should|i'm going to|i am going to|i want to|let me|i'd better|i must)\b/i;
// (plans for another time aren't a call missed now: "When the next counted yes comes up, I'll run the read first"
// drew "note_read didn't run", and a fresh apology, Dee, 2026-12-07)
const NOT = /\b(not|never|nobody|no tools?|if you|want me to|would you like|shall i|should i|i could|i can also|don't|do not|doesn't|no need|not needed|without|instead of|won't|shouldn't|can't|cannot|unavailable|isn't available|next time|later|tomorrow|another time|before the next|when the next|once the|after the|from now on|going forward|when (?:it|the|you|he|she|they|that|claude)|will come|comes in|arrives|is ready|are ready|bring(?:s)? (?:it|the))\b/i;

// A tool whose name is an everyday word ("music", "watcher") is only meant when she says she'll use it: "I'll use the
// watcher", "let me call music". Talk about music isn't (Jade, 2026-12-18: two goodnights and a design idea drew notes)
const USE = "(?:use|using|call|run|open|check|start|try|launch|invoke|query|ask)";

/** The person asked for words only ("just talk, no tools needed"): then talk of doing things is the answer itself. */
export const wordsOnly = (asked: string) =>
  /\b(?:no tools?\b|without (?:any )?tools?\b|just (?:talk|describe|words)\b|describe (?:it )?in words|still just talk)/i.test(asked);

/** The first offered tool her thinking or answer says she'll use, if she made no call. */
export function missedTool(thinking: string, text: string, toolNames: string[]): string | null {
  const said = `${thinking}\n${text}`;
  if (!said.trim() || !toolNames.length) return null;
  const sentences = said.split(/(?<=[.!?])\s+|\n+/);
  for (const name of toolNames) {
    const spaced = name.replace(/_/g, " ");
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // the name as written (web_search, `web_search`) or spaced (web search), as a whole word
    const named = spaced !== name
      ? new RegExp(`(^|[^\\w])(${esc(name)}|${esc(spaced)})(?![\\w])`, "i")
      : new RegExp(`\\b${USE}\\s+(?:(?:the|my|your|a)\\s+)?[\`"']?${esc(name)}(?![\\w])|\`${esc(name)}\`|\\b${esc(name)} tool\\b`, "i");
    for (const s of sentences) if (named.test(s) && INTENT.test(s) && !NOT.test(s)) return name;
  }
  return null;
}

export const missedNote = (name: string) =>
  `[Desk note] ${name} didn't run: tools only run when you call them. Call it if you meant to; otherwise answer as you are.`;
