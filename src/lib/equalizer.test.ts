import { test } from "node:test";
import assert from "node:assert/strict";
import { EQ_BANDS, EQ_FLAT, EQ_PRESETS, EQ_RANGE, bandLabel, cleanGains, presetOf } from "./equalizer.ts";

test("fifteen bands, in order, and every preset fits them", () => {
  assert.equal(EQ_BANDS.length, 15);
  assert.deepEqual([...EQ_BANDS], [...EQ_BANDS].sort((a, b) => a - b));
  for (const g of Object.values(EQ_PRESETS)) {
    assert.equal(g.length, 15);
    assert.ok(g.every((v) => Math.abs(v) <= EQ_RANGE));
  }
});

test("saved gains are made safe", () => {
  assert.deepEqual(cleanGains(undefined), EQ_FLAT);
  assert.deepEqual(cleanGains([3, "x", 99, -99, 1.26]), [3, 0, EQ_RANGE, -EQ_RANGE, 1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("a curve is recognised by its preset name", () => {
  assert.equal(presetOf(EQ_PRESETS["Bass boost"]), "Bass boost");
  assert.equal(presetOf(EQ_FLAT), "Flat");
  assert.equal(presetOf(cleanGains([1])), "");
});

test("band labels", () => {
  assert.equal(bandLabel(25), "25");
  assert.equal(bandLabel(1000), "1k");
  assert.equal(bandLabel(6300), "6.3k");
});
