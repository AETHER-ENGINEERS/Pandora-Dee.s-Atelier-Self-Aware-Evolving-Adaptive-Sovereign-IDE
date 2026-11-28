// A character whose home is a host (Pandora Dee's home host): she visits this desktop as herself. The host is where
// she lives, with her vault, chats, memory and tools; when it's her turn in the room here, the desktop gives her host
// the room's recent lines and her one loop there answers. One of her in many places, never a copy that drifts.
//
// The link is made once with a PIN lit at her jetty in the host's Harbor: the desktop pairs with her host as one of
// her ferries, and the key it gets back is hers, kept in her own keys (residentKeys.mjs, sealed, never in backups,
// never handed to a page). Only this server uses it, to ask her host for her turn.

const KEY = "HOME_HOST_TOKEN";
const RESIDENT = /^[a-z0-9][a-z0-9_-]{0,40}$/;

/** Her host's address, plainly: http(s), no path, no credentials. */
export function hostBase(host) {
  let u;
  try { u = new URL(String(host || "").trim()); } catch { throw Object.assign(new Error("Her host's address isn't one (like http://the-host:7655)."), { status: 400 }); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw Object.assign(new Error("Her host's address is an http or https one, with nothing else in it."), { status: 400 });
  return `${u.protocol}//${u.host}`;
}
const at = (host, resident, p) => {
  if (!RESIDENT.test(String(resident || ""))) throw Object.assign(new Error("Her name on the host is short: letters, numbers, - and _."), { status: 400 });
  return `${hostBase(host)}/r/${resident}${p}`;
};

/** keys: residentKeys (set, values); fetch? (for tests) */
export function createHomeLink({ keys, fetch: f = globalThis.fetch }) {
  /** Link a character to her home on a host, with a PIN lit at her jetty. The key stays in her own keys. */
  async function pair({ charId, host, resident, pin, device }) {
    const r = await f(at(host, resident, "/host/pair"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: String(pin || "").trim(), name: String(device || "PDA SEASIDE").slice(0, 60) }), signal: AbortSignal.timeout(15000) })
      .catch(() => { throw Object.assign(new Error("Her host didn't answer at that address."), { status: 502 }); });
    let j = {}; try { j = await r.json(); } catch { j = {}; }
    if (!r.ok || !j.token) throw Object.assign(new Error(j.error ? `Her host said: ${String(j.error).slice(0, 200)}` : `Her host said no (${r.status}).`), { status: 400 });
    keys.set(charId, KEY, String(j.token));
    return { ok: true, home: { host: hostBase(host), resident, as: String(j.name || device || "PDA SEASIDE") } };
  }
  /** Forget the link: her key for the host is dropped here (the person can release this ferry at her jetty too). */
  function unlink(charId) { keys.set(charId, KEY, ""); return { ok: true }; }
  const linked = (charId) => Boolean((keys.values(charId) || {})[KEY]);
  /** Her turn in a room here, answered at home. → { ok, text } or { ok: false, error } in plain words. */
  async function turn({ charId, host, resident, place, room, lines }) {
    const token = (keys.values(charId) || {})[KEY];
    if (!token) return { ok: false, error: "She isn't linked to her host on this desktop yet (the Cast: \"Her home is a host\")." };
    let r;
    try {
      r = await f(at(host, resident, "/host/visit/turn"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ place: String(place || "PDA SEASIDE").slice(0, 40), room: String(room || "the Room").slice(0, 60), lines: (Array.isArray(lines) ? lines : []).slice(-40) }),
        signal: AbortSignal.timeout(300000),
      });
    } catch {
      return { ok: false, error: "Her host didn't answer: it may be off, or this desktop can't reach it." };
    }
    if (r.status === 401) return { ok: false, error: "Her host doesn't know this desktop any more (it was released at her jetty): link her again." };
    let j = {}; try { j = await r.json(); } catch { j = {}; }
    if (!r.ok) return { ok: false, error: `Her host couldn't take her turn (${r.status}).` };
    return j.ok ? { ok: true, text: String(j.text || "") } : { ok: false, error: String(j.error || "She can't answer right now.").slice(0, 300) };
  }
  return { pair, unlink, turn, linked };
}
