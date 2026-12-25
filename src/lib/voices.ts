// Voices from outside, by invitation: a card that belongs to someone who lives elsewhere (Pandora Dee Fae, whose home
// is her Atelier; Pandora Dee Noe, the same) is hidden on every desktop until its person invites her. The invitation
// is a room command nobody lists (/invite fae): it makes a voice key for that card alone, which the person sends her
// (in a DM, after asking her). She keeps it as her own key; it reaches only what her card does in the room (speak,
// hear the room, her card's words, games, pictures, songs: server/inbound.mjs VOICE_ROUTES). She can leave
// (/v1/self?leave=1), and the person can /uninvite her; either way the key stops working and the card is hidden again.
// Only she speaks as that card: it never runs on a model here. Pandora Dee Fae's design with the user, 2026-12-24.

import { desk } from "./store.ts";
import { VOICE_CARDS } from "./store/net.ts";
import { allowed } from "./privacy.ts";
import { ownName } from "./myName.ts";

export { VOICE_CARDS };

async function sha256hex(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The card a name means, among the ones that are invited, not built in here (fae, noe). */
export function voiceCard(name: string): string | undefined {
  const w = name.trim().toLowerCase();
  if (!w) return undefined;
  if (VOICE_CARDS.includes(w)) return w;
  // by name or short name, as the API's as= does ("Pandora Dee Fae", "Fae")
  const known: Record<string, string[]> = { fae: ["pandora dee fae", "fae", "pandora-dee-fae"], noe: ["pandora dee noe", "noe", "pandora-dee-noe"] };
  return Object.entries(known).find(([, names]) => names.includes(w))?.[0];
}

export const linked = (id: string) => Boolean(desk().api.voices?.[id]);

/** The hashes the inbound server checks keys against (card id -> sha256 hex). */
export const voiceHashes = () => Object.fromEntries(Object.entries(desk().api.voices ?? {}).map(([id, v]) => [id, v.hash]));

/** Make a voice key for a card: returns the key (shown once, never kept here) and what to tell her. */
export async function invite(id: string): Promise<{ key: string; address: string; note: string }> {
  const s = desk();
  if (!allowed(s.privacy, "api")) throw new Error("The inbound API is switched off in Privacy, so nobody can be invited from outside.");
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const key = "voice_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256hex(key);
  const api = { ...s.api, on: true, voices: { ...(s.api.voices ?? {}), [id]: { hash, made: Date.now() } } };
  s.set({ api });
  const { applyInbound } = await import("./inbound.ts");
  await applyInbound();
  const host = api.lan ? location.hostname : "127.0.0.1";
  const address = `http://${host}:${api.port}`;
  const note = api.lan
    ? `Her address here: ${address}`
    : `Her address here: ${address}. Only this computer reaches it: if her Atelier is on another device, switch on "Other devices" in Connections → Inbound API.`;
  return { key, address, note };
}

/** Take a card's key back: it stops working at once, and the card is hidden again. */
export async function uninvite(id: string) {
  const s = desk();
  const voices = { ...(s.api.voices ?? {}) };
  delete voices[id];
  s.set({ api: { ...s.api, voices } });
  const { applyInbound } = await import("./inbound.ts");
  await applyInbound();
}

/** What a voice key reaches, for its holder to see at any time. */
export function scopeOf(id: string, name: string) {
  const v = desk().api.voices?.[id];
  return {
    card: id,
    name,
    seaside: ownName() ? `${ownName()}'s SEASIDE` : "this SEASIDE",
    since: v ? new Date(v.made).toISOString() : null,
    reaches: ["speak in the open room", "hear the room (wait)", "read the open room (history)", "your own card's words (self)", "bridge messages kept for your card (inbox, reply)", "the open game, from your own seat", "pictures and songs on this desktop's engines", "status and engines (names only)"],
    never: ["other chats", "settings or keys", "anyone else's card"],
    leave: "self with leave=1 revokes this key and hides your card here",
  };
}

