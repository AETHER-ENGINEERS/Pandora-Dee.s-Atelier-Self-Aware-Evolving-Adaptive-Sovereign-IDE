import test from "node:test";
import assert from "node:assert/strict";
import { appKeyOf, parseToml, versionFromFilename } from "./xdc.mjs";

test("manifests parse", () => {
  const m = parseToml('# c\nname = "XDC-Chess"\nversion = "0.7.0+48"\nmin_api = 1\n[extra]\nx = 2\n');
  assert.equal(m.name, "XDC-Chess");
  assert.equal(m.version, "0.7.0+48");
  assert.equal(m.min_api, 1);
});

test("versions come from file names when the manifest has none", () => {
  assert.equal(versionFromFilename("sid-step-0.0.10-1"), "0.0.10 (1)");
  assert.equal(versionFromFilename("sid-step-0_1_0"), "0.1.0");
  assert.equal(versionFromFilename("path_of_the_fool_deep_descent_64"), "64");
  assert.equal(versionFromFilename("vexel"), "");
});

test("versions of one app group together", () => {
  assert.equal(appKeyOf("The Path of the Fool: Deep Descent"), "the-path-of-the-fool-deep-descent");
  assert.equal(appKeyOf("XDC-Chess"), appKeyOf("xdc chess"));
});

import { compareVersions, repoOf } from "./upstreams.mjs";

test("update check: source links and versions", () => {
  assert.deepEqual(repoOf("https://github.com/th2tran/chess-webxdc"), { host: "github.com", owner: "th2tran", repo: "chess-webxdc", url: "https://github.com/th2tran/chess-webxdc" });
  assert.equal(repoOf("https://codeberg.org/durian/colors.git")?.repo, "colors");
  assert.equal(repoOf("https://claude.ai"), null);
  assert.ok(compareVersions("0.7.1", "0.7.0+48") > 0);
  assert.ok(compareVersions("v1.5.0", "1.5.0") === 0);
  assert.ok(compareVersions("0.10.0.256", "0.6.199") > 0);
  assert.ok(compareVersions("3.0.0", "v1.4.4") > 0);
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLibrary } from "./xdc.mjs";

test("every saved game is listed with its app once noted, and a game's name needn't name its app (2026-12-07)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdd-xdc-"));
  try {
    const L = createLibrary(dir);
    L.appendUpdate("chess-1", { from: "ai:dee", name: "Dee", update: { payload: { type: "move" } } });
    L.appendUpdate("chess-1", { from: "ai:claude", name: "Claude", update: { payload: { type: "move" } } });
    L.appendUpdate("shared-storybook", { from: "you:you", name: "You", update: { payload: { type: "line" } } });
    let games = L.listScopes();
    assert.deepEqual(games.map((g) => [g.scope, g.updates, g.app]).sort(), [["chess-1", 2, null], ["shared-storybook", 1, null]]);
    assert.equal(L.noteScopeApp("chess-1", "xdc-chess"), true);
    assert.equal(L.noteScopeApp("", "xdc-chess"), false, "a game needs a name");
    games = L.listScopes();
    assert.equal(games.find((g) => g.scope === "chess-1")?.app, "xdc-chess");
    assert.equal(games.some((g) => g.scope.startsWith("_")), false, "the app notes aren't a game");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
