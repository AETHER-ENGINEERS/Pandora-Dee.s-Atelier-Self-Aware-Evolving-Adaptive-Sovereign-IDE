import { test } from "node:test";
import assert from "node:assert/strict";
import { plainEngineError } from "./engineErrors.ts";

const dt = { name: "Mac", kind: "a1111", url: "http://mac.local:7860" };

test("a refused Draw Things says to turn its API Server on", () => {
  assert.match(plainEngineError("Couldn't reach mac.local:7860: ECONNREFUSED", dt, true), /^Draw Things isn't accepting requests.*may be off.*localhost only.*HTTP, port 7860, open to the network/);
  assert.match(plainEngineError("ECONNREFUSED", { ...dt, name: "Draw Things" }, false), /^Draw Things isn't/);
});

test("other engines get their own plain words", () => {
  assert.match(plainEngineError("ECONNREFUSED", dt, false), /If it's Draw Things.*localhost only/);
  assert.match(plainEngineError("ECONNREFUSED", { name: "ComfyUI", kind: "comfyui", url: "http://pc:8188" }, false), /^ComfyUI isn't accepting requests at http:\/\/pc:8188/);
  assert.match(plainEngineError("Couldn't reach x: ENOTFOUND", dt, false), /isn't reachable/);
  assert.equal(plainEngineError("Mac answered 500: out of memory", dt, true), "Mac answered 500: out of memory");
});
