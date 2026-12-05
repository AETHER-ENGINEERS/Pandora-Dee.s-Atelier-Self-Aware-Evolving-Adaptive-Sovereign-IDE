import test from "node:test";
import assert from "node:assert/strict";
import { enterKidLook, leaveKidLook } from "./kidLook.ts";

test("toddler mode keeps changes made in it, and gives the grown-ups' look back untouched", () => {
  let s: Record<string, unknown> = { fontSize: 15, wallpaper: true, dock: { items: ["a"] }, other: 1 };
  s = { ...s, ...enterKidLook(s) };
  s = { ...s, fontSize: 22, wallpaper: false };
  s = { ...s, ...leaveKidLook(s) };
  assert.deepEqual([s.fontSize, s.wallpaper], [15, true]);
  s = { ...s, ...enterKidLook(s) };
  assert.deepEqual([s.fontSize, s.wallpaper, s.other], [22, false, 1]);
});

test("the look is left alone when nothing was put by", () => {
  assert.deepEqual(leaveKidLook({ fontSize: 18 }), {});
});
