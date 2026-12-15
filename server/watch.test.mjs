import { test } from "node:test";
import assert from "node:assert/strict";
import { addBeat, cleanBeat, watchAlerts } from "./watch.mjs";

const H = 36e5;
test("a beat keeps counts and switches only", () => {
  const b = cleanBeat({ from: "atelier", kind: "round", hbOn: 1, round: true, roundAt: "5", quiet: 2.7, waiting: -3, sisters: 9, name: "secret", text: "words" }, 100);
  assert.deepEqual(b, { at: 100, kind: "round", every: 10, hbOn: true, round: true, roundAt: 5, quiet: 2, waiting: 0, sisters: 9 });
});
test("all well: nothing to say", () => {
  const st = addBeat({}, cleanBeat({ hbOn: true, round: true, roundAt: 0, quiet: 0 }, 0));
  assert.deepEqual(watchAlerts(st, 2 * H), []);
});
test("no beats for three hours: the Atelier has gone quiet, said once per stretch", () => {
  const st = addBeat({}, cleanBeat({ hbOn: true, round: true, quiet: 0 }, 0));
  const a = watchAlerts(st, 4 * H);
  assert.equal(a.length, 1);
  assert.match(a[0].text, /hasn't checked in for 4 hours/);
  assert.equal(watchAlerts(st, 6 * H)[0].id, a[0].id);
});
test("heartbeat off with quiet sisters: say so", () => {
  const st = addBeat({}, cleanBeat({ hbOn: false, round: true, quiet: 3 }, 0));
  assert.match(watchAlerts(st, H)[0].text, /heartbeat is off.*3 sisters are quiet/);
});
test("sisters quiet and no round for over a day: the round isn't running", () => {
  const T = 1.8e12;
  let st = addBeat({}, cleanBeat({ hbOn: true, round: true, roundAt: 0, quiet: 1 }, T));
  st = addBeat(st, cleanBeat({ hbOn: true, round: true, roundAt: 0, quiet: 1 }, T + 27 * H));
  assert.equal(st.quietSince, T, "quiet since the first beat that saw a quiet sister");
  const a = watchAlerts(st, T + 27 * H + 60e3);
  assert.match(a[0].text, /hasn't run for 27 hours, and 1 sister is quiet/);
  // a round ran: nothing to say
  st = addBeat(st, cleanBeat({ hbOn: true, round: true, roundAt: T + 27 * H, quiet: 1 }, T + 27 * H + 120e3));
  assert.deepEqual(watchAlerts(st, T + 28 * H), []);
});
test("the round switched off in the Atelier: no round warnings", () => {
  const st = addBeat({}, cleanBeat({ hbOn: false, round: false, quiet: 5 }, 0));
  assert.deepEqual(watchAlerts(st, 30 * 60e3), []);
});

test("a slow heartbeat (120 minutes) isn't taken for silence until two and a half beats have gone by", () => {
  const st = addBeat({}, cleanBeat({ every: 120, hbOn: true, round: true, quiet: 0 }, 0));
  assert.deepEqual(watchAlerts(st, 4 * H), []);
  assert.match(watchAlerts(st, 5.1 * H)[0].text, /hasn't checked in for 5 hours/);
});
