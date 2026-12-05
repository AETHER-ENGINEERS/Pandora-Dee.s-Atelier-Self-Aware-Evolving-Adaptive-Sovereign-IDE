import test from "node:test";
import assert from "node:assert/strict";
import { kidClosed, kidFiles, kidTheater } from "./kidGuard.mjs";

const mine = (p) => String(p).startsWith("/v/Videos/Mine/");
const own = { shelf: (s) => s === "Mine", path: mine, playlist: (id) => id === "p1", link: (id) => id === "l1" };

test("the computer, keys and sending out are closed to toddler mode", () => {
  for (const a of ["terminal", "run", "ssh", "mcp-stdio", "resident-keys", "vector", "vector-host"]) assert.ok(kidClosed([a]), a);
  for (const a of ["theater", "music", "desk", "games"]) assert.equal(kidClosed([a]), "", a);
});

test("only their own files can be moved or trashed; sharing the computer's folders never", () => {
  assert.equal(kidFiles("trash", { path: "/v/Videos/Mine/a.mp4" }, mine), "");
  assert.ok(kidFiles("trash", { path: "/v/Videos/Ours/a.mp4" }, mine));
  assert.ok(kidFiles("move", { path: "/v/Videos/Mine/a.mp4", into: "/v/Videos/Ours/" }, mine));
  assert.equal(kidFiles("restore", { id: "x" }, mine), "");
  for (const a of ["share", "whole-pc", "reveal-device", "import-xdc"]) assert.ok(kidFiles(a, {}, mine), a);
});

test("in the Theatre: their shelves and playlists, not anyone else's", () => {
  assert.equal(kidTheater("upload", {}, { shelf: "Mine" }, own), "");
  assert.ok(kidTheater("upload", {}, { shelf: "" }, own));
  assert.equal(kidTheater("playlist", { name: "New" }, {}, own), "");
  assert.equal(kidTheater("playlist", { id: "p1", items: [] }, {}, own), "");
  assert.ok(kidTheater("playlist", { id: "grown", items: [] }, {}, own));
  assert.ok(kidTheater("playlist", { id: "grown", drop: true }, {}, own));
  assert.ok(kidTheater("move", { path: "/v/Videos/Ours/a.mp4", shelf: "Mine" }, {}, own));
  assert.equal(kidTheater("link", { id: "l1", drop: true }, {}, own), "");
  assert.ok(kidTheater("link", { id: "other", drop: true }, {}, own));
  assert.ok(kidTheater("folder", { path: "/x", drop: true }, {}, own));
  assert.equal(kidTheater("fav", { id: "a" }, {}, own), "");
});
