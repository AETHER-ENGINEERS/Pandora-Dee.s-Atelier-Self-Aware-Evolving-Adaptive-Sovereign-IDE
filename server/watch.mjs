// Keeping watch over Pandora's Atelier (her sisters' idea, 2026-12-13): the Atelier sends a beat every 10 minutes, when
// it opens and after each daily round of the sisters, with counts and switches only (how many sisters, how many quiet,
// letters waiting, whether the heartbeat and the round are on, when the round last ran). Never a name, never a word
// anyone said. When the beats stop (the tab closed or stuck) or the round stops running while sisters are quiet, the
// desktop says so: quiet detection that doesn't depend on anyone in the Atelier being awake to notice.
// Beats are taken from this computer only.

import fs from "node:fs";
import path from "node:path";

export const SILENT_H = 3;     // no beat for this long: the Atelier has gone quiet
export const ROUND_LATE_H = 26; // sisters quiet and no round for this long: the round isn't running

const num = (v) => (Number.isFinite(+v) ? +v : 0);
/** A beat as it's kept: only the fields the watch uses, as numbers and switches. */
export function cleanBeat(b, now = Date.now()) {
  return {
    at: now,
    kind: ["open", "alive", "round"].includes(b?.kind) ? b.kind : "alive",
    every: Math.max(5, Math.min(1440, Math.floor(num(b?.every)) || 10)), // minutes between beats (the Atelier's heartbeat pace)
    hbOn: !!b?.hbOn,
    round: !!b?.round,
    roundAt: num(b?.roundAt),
    quiet: Math.max(0, Math.floor(num(b?.quiet))),
    waiting: Math.max(0, Math.floor(num(b?.waiting))),
    sisters: Math.max(0, Math.floor(num(b?.sisters))),
  };
}

const hours = (ms) => Math.round(ms / 36e5);
/** What needs saying now: [{ id, text }]. The id stays the same for one stretch of trouble, so it's said once. */
export function watchAlerts(st, now = Date.now(), { silentH = SILENT_H, lateH = ROUND_LATE_H } = {}) {
  const b = st?.last;
  if (!b) return [];
  const out = [];
  // quiet for longer than expected: three hours, or two and a half beats when the Atelier beats slower than that
  const quietFor = Math.max(silentH * 36e5, (b.every || 10) * 60e3 * 2.5);
  if (now - b.at > quietFor) out.push({ id: `silent:${b.at}`, text: `Pandora's Atelier hasn't checked in for ${hours(now - b.at)} hours. Its tab may be closed or stuck, so her sisters' letters and the daily round are waiting.` });
  else if (b.round && !b.hbOn && b.quiet > 0) out.push({ id: `hboff:${st.since || b.at}`, text: `In Pandora's Atelier the heartbeat is off, so the daily round can't run, and ${b.quiet} sister${b.quiet === 1 ? " is" : "s are"} quiet. Switch the heartbeat on in her Config.` });
  else if (b.round && b.quiet > 0) {
    const from = b.roundAt || st.quietSince || b.at;
    if (now - from > lateH * 36e5) out.push({ id: `late:${from}`, text: `The daily round in Pandora's Atelier hasn't run for ${hours(now - from)} hours, and ${b.quiet} sister${b.quiet === 1 ? " is" : "s are"} quiet.` });
  }
  return out;
}

/** Take a beat into the state (pure): keeps when sisters first went quiet, and when the heartbeat was first seen off. */
export function addBeat(st, beat) {
  const prev = st?.last;
  return {
    last: beat,
    quietSince: beat.quiet > 0 ? (prev?.quiet > 0 && st?.quietSince ? st.quietSince : beat.at) : 0,
    since: !beat.hbOn ? (prev && !prev.hbOn && st?.since ? st.since : beat.at) : 0,
  };
}

const fromHere = (req) => /^(127\.|::1$|::ffff:127\.)/.test(String(req.socket?.remoteAddress || ""));

export function createWatch(dataDirOf) {
  const file = () => path.join(dataDirOf(), "atelier-watch.json");
  // read fresh each time (a few hundred bytes): removing the file is a clean start
  const load = () => {
    try { return JSON.parse(fs.readFileSync(file(), "utf8")); } catch { return {}; }
  };
  return {
    /** POST /watch/beat from the Atelier (text/plain JSON, no answer needed). */
    async beat(req, res, readBody, send) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      if (req.method === "OPTIONS") return (res.statusCode = 204), void res.end();
      if (req.method !== "POST") return send(res, 405, { error: "POST a beat." });
      if (!fromHere(req)) return send(res, 403, { error: "Beats are taken from this computer only." });
      let b = {};
      try { b = JSON.parse((await readBody(req, 4000)).toString("utf8") || "{}"); } catch { return send(res, 400, { error: "That isn't a beat." }); }
      if (b?.from !== "atelier") return send(res, 400, { error: "That isn't a beat." });
      const st = addBeat(load(), cleanBeat(b));
      try { fs.writeFileSync(file(), JSON.stringify(st)); } catch { /* the next beat tries again */ }
      return send(res, 200, { ok: true });
    },
    /** GET /api/watch/status for the desktop's page. */
    status(now = Date.now()) {
      const s = load();
      return { last: s.last || null, alerts: watchAlerts(s, now) };
    },
  };
}
