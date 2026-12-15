import { test } from "node:test";
import assert from "node:assert/strict";
import { createBacklog, denseIn, digestOf, isDense, keyOf, LIVE_MAX, MSG_CAP, overCap, parseChoice, renderDigest, splitBatch, timeOf, type BacklogMsg } from "./backlogCore.ts";

const T = Date.UTC(2026, 11, 1, 12, 0);
const msg = (o: Partial<BacklogMsg> = {}): BacklogMsg => ({ source: "vector", chatId: "c1", author: "Ann", text: "hello there", isGroup: true, mentionsMe: false, at: T, ...o });
const many = (n: number, o: Partial<BacklogMsg> = {}) => Array.from({ length: n }, (_, i) => msg({ msgId: `${o.chatId ?? "c1"}-${i}`, at: T + i * 1000, ...o }));

test("a big pile on the first poll is backlog whole; a few messages stay live", () => {
  const f = { firstPoll: true, sinceLastPollMs: 0, now: T };
  assert.equal(splitBatch(many(LIVE_MAX + 1), f).backlog.length, LIVE_MAX + 1);
  assert.equal(splitBatch(many(3), f).live.length, 3);
  assert.equal(splitBatch(many(LIVE_MAX + 1), { firstPoll: false, sinceLastPollMs: 5000, now: T }).live.length, LIVE_MAX + 1, "normal polling is live");
});

test("old messages are backlog even in a small batch", () => {
  const r = splitBatch([msg({ at: T - 3_600_000 }), msg({ at: T })], { firstPoll: false, sinceLastPollMs: 3000, now: T });
  assert.equal(r.backlog.length, 1);
  assert.equal(r.live.length, 1);
});

test("dense is judged by size and shape, never by names", () => {
  const fence = "`" + "``";
  assert.equal(isDense({ text: "x".repeat(1300) }), true);
  assert.equal(isDense({ text: `${"a".repeat(450)}\n${fence}js\nx\n${fence}` }), true);
  assert.equal(isDense({ text: "hi, the box is here" }), false);
  assert.equal(isDense({ text: `short ${fence}x${fence}` }), false);
  const mid = (i: number) => ({ text: "w".repeat(700) + i });
  assert.equal(denseIn([mid(1), mid(2)]).size, 0, "two long posts are not a run");
  assert.equal(denseIn([mid(1), mid(2), mid(3), { text: "ok" }]).size, 3, "three in a row are");
});

test("the digest puts DMs and mentions first, then her places, then broadcast", () => {
  const msgs = [
    ...many(3, { chatId: "news", channelName: "news" }),
    ...many(2, { chatId: "mine", channelName: "garden" }),
    msg({ chatId: "dm", isGroup: false, author: "Bea", text: "can you look at this?" }),
    msg({ chatId: "grp", channelName: "lounge", mentionsMe: true }),
  ];
  const d = digestOf(msgs, new Set(["vector:mine"]));
  assert.deepEqual(d.map((c) => c.chatId).slice(2), ["mine", "news"]);
  assert.deepEqual(d.map((c) => c.tier), [0, 0, 1, 2]);
  assert.equal(d.find((c) => c.chatId === "dm")?.dm, true);
  assert.equal(d.find((c) => c.chatId === "news")?.count, 3);
  assert.equal(d[2].speakers[0], "Ann");
});

test("the size cap asks first over 50 messages or 5 dense posts", () => {
  assert.equal(overCap(MSG_CAP, 0), false);
  assert.equal(overCap(MSG_CAP + 1, 0), true);
  assert.equal(overCap(10, 6), true);
  const d = digestOf(many(60, { chatId: "big" }));
  assert.equal(d[0].askFirst, true);
  assert.match(renderDigest(d), /load the rest/);
});

test("dense broadcast channels collapse to a summary", () => {
  const d = digestOf(many(8, { chatId: "m", channelName: "feed", text: "frame ".repeat(250) }));
  assert.equal(d[0].collapsed, true);
  assert.equal(d[0].dense, 8);
  assert.doesNotMatch(renderDigest(d), /frame frame/, "the raw material isn't in the digest");
});

test("loading is paged, never includes dense posts, and drops on skip", () => {
  const b = createBacklog();
  b.add([...many(60), msg({ text: "DENSEPOST ".repeat(150), msgId: "x" })]);
  const k = keyOf(msg());
  assert.equal(b.load(k)!.shown, 0, "a big chat says its size first");
  assert.match(b.load(k)!.text, /load the rest/);
  const p1 = b.load(k, { rest: true })!;
  assert.equal(p1.shown, MSG_CAP);
  assert.equal(p1.left, 10);
  assert.doesNotMatch(p1.text, /DENSEPOST/);
  assert.match(p1.text, /ask for a note/);
  assert.equal(b.load(k, { rest: true })!.left, 0);
  assert.match(b.note(k)!.body, /DENSEPOST/, "the note carries it instead");
  assert.equal(b.skip(k), true);
  assert.equal(b.load(k), null);
});

test("adding the same message twice holds it once", () => {
  const b = createBacklog();
  b.add(many(2));
  b.add(many(2));
  assert.equal(b.size(), 2);
});

test("her answers and bridge timestamps", () => {
  assert.equal(parseChoice("load the rest"), "load");
  assert.equal(parseChoice("skip it"), "skip");
  assert.equal(parseChoice("give me a note instead"), "note");
  assert.equal(parseChoice("hmm"), null);
  assert.equal(timeOf(1_700_000_000), 1_700_000_000_000);
  assert.equal(timeOf("2026-12-01T12:00:00Z"), T);
  assert.equal(timeOf(undefined), undefined);
});
