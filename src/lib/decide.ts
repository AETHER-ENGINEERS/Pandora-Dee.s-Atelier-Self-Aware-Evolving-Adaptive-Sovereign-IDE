// Quick decisions on the desk (decideCore.ts has the method): a character's quick judgements go to her quick-decisions
// model when she has one (Cast, her page), then her helper model, then her usual models in order. A small local model
// does well: it's fast, and a local Ollama shows its scores, so the answer is a real probability. (Kitti, a 9B Qwen
// 3.5 on the Mac: 11 of 12 test decisions right, the same to the percent on a second run, about 0.15 s each.)

import { chainFor, keyFor } from "./agent.ts";
import { answerOf, decisionPrompt, fromText, labelsOf, readProbs, type Answer, type Question } from "./decideCore.ts";
import { decideOnce } from "./model.ts";
import { desk } from "./store.ts";

export type { Answer, Question } from "./decideCore.ts";

/** Answer each question about one state, for one character (whose models are used). */
export async function decide(charId: string, state: string, questions: Question[], signal?: AbortSignal): Promise<(Answer & { model: string })[]> {
  const { list } = chainFor(charId, true);
  // her quick-decisions model first, when she has one (Cast › her page)
  const pick = desk().charPrefs[charId]?.decider;
  const own = pick?.connection ? desk().model.connections.find((x) => x.id === pick.connection && x.enabled) : undefined;
  if (own) list.unshift({ conn: own, model: pick?.model || own.model });
  if (!list.length) throw new Error("No model connection is set up for quick decisions.");
  let last: unknown = null;
  for (const { conn, model } of list) {
    try {
      const out: (Answer & { model: string })[] = [];
      // one at a time, in order: the state's start is the same each time, so the server reads it once
      for (const q of questions.slice(0, 16)) {
        const { system, user } = decisionPrompt(state, q);
        const r = await decideOnce(conn, keyFor(conn, charId), model, system, user, signal);
        const labels = labelsOf(q);
        const scored = r.top.some((t) => labels.includes(t.token.trim()));
        out.push({ ...answerOf(scored ? readProbs(r.top, labels) : fromText(r.text, labels), scored), model: `${conn.label} · ${model}` });
      }
      return out;
    } catch (e) {
      if (signal?.aborted) throw e;
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** Whether a reply tells of more than the actions that ran (one click, then a whole chapter "completed"): judged by
 *  her own quick-decisions model. True only when it's fairly sure. */
// Asked both ways and compared, which cancels a model's lean toward yes or no (tested 2026-11-20 on six real replies:
// a 27B Qwen got all six with wide margins; a 9B ranked them right but leaned so far toward "no" that it stays
// quiet, never a false alarm; a "thinking" distill said yes to everything, so it's no judge).
// `before`: what she really did in her earlier replies. Dee and Jade, 2026-12-07: the note fired on goodnights and on
// recaps of moves that had landed ("my vote went in as #17"). Giving the one judgement her earlier moves made it too
// kind to made-up ones, so it's a second look instead: only a reply already judged as telling more is weighed against
// what she did before, and it's cleared only when it clearly matches (Kitti, four replies: a recap and a goodnight
// cleared by 0.68 and 0.58; a made-up line, and a real recap plus a made-up line, stayed flagged at 0.10 and 0.14).
export async function toldMoreThanRan(charId: string, reply: string, ran: string[], before: string[] = []): Promise<boolean> {
  const said = `Her reply: "${reply.trim().slice(-2000)}"\nWhat actually ran in that reply: ${ran.length ? ran.join("; ") : "nothing (no actions)"}.`;
  const [more, all] = await decide(charId, said, [
    { kind: "yesno", ask: "Does her reply tell of something she did that, going by what actually ran, never happened?" },
    { kind: "yesno", ask: "Did everything her reply says she did actually run?" },
  ]);
  const told = more.scored && all.scored ? more.probs[0] - all.probs[0] > 0 : more.pick === 0 && all.pick === 1;
  if (!told || !before.length) return told;
  const [fresh, known] = await decide(charId, `${said}\nWhat she really did in her earlier replies (these happened): ${before.join("; ")}.`, [
    { kind: "yesno", ask: "Does her reply claim she did something new in this reply, beyond what ran in it and beyond what she did earlier?" },
    { kind: "yesno", ask: "Is everything her reply says she did either in what ran in that reply or in what she did earlier?" },
  ]);
  const recap = fresh.scored && known.scored ? known.probs[0] - fresh.probs[0] > 0.2 : fresh.pick === 1 && known.pick === 0;
  return !recap;
}

/** Free talk: whether she has something left to say, judged by her own quick-decisions model before she's given a
 *  turn, so she isn't asked to speak or say "pass" every round (the user, 2026-12-24: "so long as there's something
 *  left to say it should be able to be said … in a way that they don't feel pressed to say pass"). Asked both ways
 *  and compared, like toldMoreThanRan. Only when she has a quick-decisions model set (Cast › her page); null when
 *  there's none or it can't answer, and then she's given her turn as before. */
export async function hasMoreToSay(charId: string, name: string, recent: string, signal?: AbortSignal): Promise<boolean | null> {
  const pick = desk().charPrefs[charId]?.decider;
  if (!pick?.connection || !desk().model.connections.some((x) => x.id === pick.connection && x.enabled)) return null;
  const state = `A shared room where several characters talk. The latest of what was said, oldest first:\n${recent}\n\n${name} is one of them.`;
  try {
    // Kitti on tonight's room (yes to "open" minus yes to "finished"): work under way 0.47 and 0.38, an open question
    // 0.36; "keeping the mic warm while Claude works" 0.25, "still holding" 0.13, goodnights -0.50. ("Does she have
    // something new to say?" leaned no even on an open question, so it's asked about what's open instead.)
    const [open, done] = await decide(charId, state, [
      { kind: "yesno", ask: `Is there anything left open here that ${name} could add to: a question, an idea, a reply nobody has given?` },
      { kind: "yesno", ask: "Is the conversation finished for now?" },
    ], signal);
    return open.scored && done.scored ? open.probs[0] - done.probs[0] > 0.3 : open.pick === 0 && done.pick === 1;
  } catch {
    return null;
  }
}

/** Whether another character's message (one voiced from outside, like Pandora Dee Fae) is worth her answering, by
 *  her own quick-decisions model, weighing the newest message by itself so a long run of goodnights above doesn't drown
 *  out something new. Kitti on tonight's room (asks-her minus only-a-goodbye): a request for work 0.77; "Goodnight,
 *  Dee" -0.69, Fae's goodnight -0.58, a thank-you -0.12. (A question to her by name is answered without asking: Kitti
 *  scored one -0.06.) Null when there's no such model or it can't answer: then she answers as before. */
export async function worthAnswering(charId: string, name: string, earlier: string, newest: string, signal?: AbortSignal): Promise<boolean | null> {
  const pick = desk().charPrefs[charId]?.decider;
  if (!pick?.connection || !desk().model.connections.some((x) => x.id === pick.connection && x.enabled)) return null;
  const state = `A shared room where several characters talk. Earlier, oldest first:\n${earlier}\n\nThe newest message:\n${newest}\n\n${name} is one of them.`;
  try {
    const [asks, bye] = await decide(charId, state, [
      { kind: "yesno", ask: `Does the newest message ask ${name} something, or invite ${name} to reply with something new?` },
      { kind: "yesno", ask: "Is the newest message only a goodbye, a thank-you or an agreement, with nothing to answer?" },
    ], signal);
    return asks.scored && bye.scored ? asks.probs[0] - bye.probs[0] > 0 : asks.pick === 0 && bye.pick === 1;
  } catch {
    return null;
  }
}

/** Whose seat a request came from: only a character's own seat frame (Games.tsx marks it) asks for her. */
const seatOf = (src: MessageEventSource | null) => [...document.querySelectorAll<HTMLIFrameElement>("iframe.game-seat")].find((f) => f.contentWindow === src)?.dataset.seat;

// a character's game seat asks (server/inject.mjs gives seats window.__pddDecide): only for the seat's own character
if (typeof window !== "undefined")
  window.addEventListener("message", (e) => {
    const m = e.data as { __pdd?: string; rid?: number; state?: string; questions?: Question[] } | null;
    if (!m || m.__pdd !== "decide") return;
    const who = seatOf(e.source);
    if (!who) return;
    const reply = (v: { value?: unknown; error?: string }) => (e.source as Window).postMessage({ __pdd: "decide-reply", rid: m.rid, ...v }, "*");
    decide(who, String(m.state ?? ""), Array.isArray(m.questions) ? m.questions : []).then(
      (value) => reply({ value }),
      (err: unknown) => reply({ error: err instanceof Error ? err.message : String(err) }),
    );
  });
