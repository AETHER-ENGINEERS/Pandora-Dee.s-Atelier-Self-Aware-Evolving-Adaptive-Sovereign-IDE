// One machine, one kind of work at a time (machineGate.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGate, workOf } from "./machineGate.ts";

test("what a request is", () => {
  assert.equal(workOf("http://mac:7860/sdapi/v1/txt2img", "POST"), "make");
  assert.equal(workOf("http://mac:11235/v1/audio/music-generations", "POST"), "make");
  assert.equal(workOf("http://mac:11434/api/chat", "POST"), "think");
  assert.equal(workOf("http://mac:11434/api/embed", "POST"), "think");
  assert.equal(workOf("http://mac:11434/api/tags"), "free", "a quick question is never held");
  assert.equal(workOf("http://mac:11434/api/chat", "POST", '{"model":"kimi-k2.7-code:cloud","messages":[]}'), "free", "a cloud model doesn't use the machine");
  assert.equal(workOf("http://mac:11434/api/chat", "POST", '{"model":"qwen3.8:27b"}'), "think");
});

test("talking goes first: a picture waits for the model calls; a model call waits only for the picture being made", async () => {
  const g = createGate();
  const endChat = await g.enter("mac", "think");
  let painting = false;
  const pic = g.enter("mac", "make").then((end) => ((painting = true), end));
  const pic2 = g.enter("mac", "make");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(painting, false, "the picture waits while a model is answering");
  const endChat2 = await g.enter("mac", "think");
  assert.deepEqual(g.state("mac"), { think: 2, make: 0, waiting: ["make", "make"] }, "pictures in line don't hold the talking");
  endChat();
  endChat2();
  const endPic = await pic;
  assert.equal(painting, true, "with nobody talking, the first picture starts");
  let chatted = false;
  const chat3 = g.enter("mac", "think").then((end) => ((chatted = true), end));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(chatted, false, "a model call waits for the picture being made");
  endPic();
  const endChat3 = await chat3;
  assert.equal(chatted, true, "then talks before the next picture");
  assert.deepEqual(g.state("mac"), { think: 1, make: 0, waiting: ["make"] });
  endChat3();
  (await pic2)();
  assert.deepEqual(g.state("mac"), { think: 0, make: 0, waiting: [] });
});

test("other machines aren't held, and a cancelled wait leaves the line", async () => {
  const g = createGate();
  const endPic = await g.enter("mac", "make");
  const elsewhere = await g.enter("pc", "think");
  elsewhere();
  const ctrl = new AbortController();
  const waiting = g.enter("mac", "think", ctrl.signal);
  ctrl.abort();
  await assert.rejects(waiting);
  assert.deepEqual(g.state("mac").waiting, []);
  endPic();
  assert.deepEqual(g.state("mac"), { think: 0, make: 0, waiting: [] });
});
