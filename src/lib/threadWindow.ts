// A long chat is drawn from its latest part: every message stays in the chat, only the newest ones are on the page, with
// "Show earlier messages" above them (the way the Atelier has done it since 2.10.13). Pure functions, so they can be tested.

/** How many messages a part holds. */
export const PART = 40;

/** Where drawing starts for a chat just opened. */
export const latestPart = (length: number) => Math.max(0, length - PART);

/** Where drawing starts now. While someone reads further up, nothing moves; back at the bottom, a part that has grown
 *  past two is drawn from its latest one again. */
export function drawFrom(length: number, start: number, atBottom: boolean): number {
  if (start > length) return latestPart(length); // the chat got shorter (a retry, a cleared room)
  return atBottom && length - start > PART * 2 ? latestPart(length) : start;
}

/** One part further back. */
export const earlier = (start: number) => Math.max(0, start - PART);
