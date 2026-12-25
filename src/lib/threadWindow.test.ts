import test from "node:test";
import assert from "node:assert/strict";
import { PART, drawFrom, earlier, latestPart } from "./threadWindow.ts";

test("a long chat opens on its latest part, a short one whole", () => {
  assert.equal(latestPart(200), 200 - PART);
  assert.equal(latestPart(5), 0);
});

test("new messages don't move what someone is reading", () => {
  assert.equal(drawFrom(300, 100, false), 100);
});

test("at the bottom, a chat that has grown past two parts is drawn from the latest one", () => {
  assert.equal(drawFrom(PART * 2, 0, true), 0);
  assert.equal(drawFrom(PART * 2 + 1, 0, true), PART + 1);
});

test("a chat that got shorter never starts past its end", () => {
  assert.equal(drawFrom(10, 160, true), 0);
  assert.equal(drawFrom(100, 160, false), 100 - PART);
});

test("going back reaches the first message and stops there", () => {
  let at = latestPart(90);
  at = earlier(at);
  assert.equal(at, 10);
  assert.equal(earlier(at), 0);
});
