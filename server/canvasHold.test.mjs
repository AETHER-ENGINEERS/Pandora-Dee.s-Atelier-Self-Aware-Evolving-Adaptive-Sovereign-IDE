import { test } from "node:test";
import assert from "node:assert/strict";
import { canvasHold, GONE_MS } from "./canvasHold.mjs";

test("an ask waits until it's answered, and the first answer stands", () => {
  const h = canvasHold();
  const id = h.ask({ engine: "Draw Things", prompt: "a lighthouse", who: "Dee", count: 2 });
  assert.equal(h.state(id), "waiting");
  assert.deepEqual(h.waiting().map((a) => [a.id, a.who, a.count]), [[id, "Dee", 2]]);
  assert.equal(h.answer(id, "go"), true);
  assert.equal(h.answer(id, "stop"), false);
  assert.equal(h.state(id), "go");
  assert.deepEqual(h.waiting(), []);
});

test("only go and stop are answers", () => {
  const h = canvasHold();
  const id = h.ask({ prompt: "x" });
  assert.equal(h.answer(id, "maybe"), false);
  assert.equal(h.state(id), "waiting");
  assert.equal(h.state("nope"), "gone");
});

test("an ask whose page stopped checking in is let go", () => {
  let t = 1000;
  const h = canvasHold(() => t);
  const id = h.ask({ prompt: "x" });
  t += GONE_MS - 1;
  assert.equal(h.waiting().length, 1);
  h.state(id);
  t += GONE_MS + 1;
  assert.equal(h.waiting().length, 0);
  assert.equal(h.state(id), "gone");
});
