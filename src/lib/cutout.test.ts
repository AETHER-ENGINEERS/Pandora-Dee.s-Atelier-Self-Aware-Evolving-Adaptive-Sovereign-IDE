// Cutting a subject out of a plain background (cutout.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { backgroundOf, cutOut } from "./cutout.ts";

/** A w×h image: white, with a dark square in the middle, and a white dot inside the square. */
function picture(w = 20, h = 20) {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  const set = (x: number, y: number, v: number) => px.set([v, v, v, 255], (y * w + x) * 4);
  for (let y = 6; y < 14; y++) for (let x = 6; x < 14; x++) set(x, y, 40);
  set(10, 10, 255);
  return { px, w, h, alpha: (x: number, y: number) => px[(y * w + x) * 4 + 3] };
}

test("the background's colour comes from the corners", () => {
  const { px, w, h } = picture();
  assert.deepEqual(backgroundOf(px, w, h), [255, 255, 255]);
});

test("the background is cleared from the edges in; the same colour inside the subject stays", () => {
  const p = picture();
  const n = cutOut(p.px, p.w, p.h, { feather: 0 });
  assert.equal(n, 20 * 20 - 64, "everything outside the square");
  assert.equal(p.alpha(0, 0), 0);
  assert.equal(p.alpha(8, 8), 255, "the subject");
  assert.equal(p.alpha(10, 10), 255, "a white dot inside the subject isn't background");
});

test("the rim is softened, the inside isn't", () => {
  const p = picture();
  cutOut(p.px, p.w, p.h, { feather: 2 });
  assert.ok(p.alpha(6, 10) > 0 && p.alpha(6, 10) < 255, "the subject's edge fades");
  assert.equal(p.alpha(10, 9), 255, "well inside, untouched");
});
