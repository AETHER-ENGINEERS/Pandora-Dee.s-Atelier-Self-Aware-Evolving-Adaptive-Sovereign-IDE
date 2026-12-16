import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { asWindowsShare, createMediaShare, insidePath, isShare, PC_SHARE_COMMAND } from "./mediaShare.mjs";

test("a Mac's smb address becomes a Windows share path", () => {
  assert.equal(asWindowsShare("smb://Mac-name.local/SEASIDE%20Media/"), "\\\\Mac-name.local\\SEASIDE Media");
  assert.equal(asWindowsShare("smb://me@Mac.local/Media/Made"), "\\\\Mac.local\\Media\\Made");
  assert.equal(asWindowsShare("\\\\Mac\\Media\\"), "\\\\Mac\\Media");
  assert.equal(isShare("\\\\Mac\\Media"), true);
  assert.equal(isShare("D:\\Media"), false);
});

test("paths stay inside Pictures, Music or Videos", () => {
  assert.equal(insidePath("Pictures/Made/2026-12-15 cat/09.00.00 cat.png"), "Pictures/Made/2026-12-15 cat/09.00.00 cat.png");
  assert.equal(insidePath("music\\Made\\song.wav"), "music/Made/song.wav");
  assert.equal(insidePath("Pictures/../secret.txt"), "");
  assert.equal(insidePath("Documents/x.png"), "");
  assert.equal(insidePath(""), "");
});

test("a folder on this PC is made with its kinds, and made things are saved and copied into it", () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "ms-data-"));
  const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ms-home-")), "SEASIDE Media");
  const s = createMediaShare({ dataDir: () => data });
  assert.equal(s.status().mode, "off");
  const st = s.set({ mode: "pc", path: home });
  assert.equal(st.open, true);
  assert.equal(st.writable, true);
  assert.deepEqual(st.kinds.map((k) => k.there), [true, true, true]);
  assert.equal(st.pcCommand, PC_SHARE_COMMAND(home));
  assert.ok(fs.existsSync(path.join(home, "Music", "Made")));
  const saved = s.save("Pictures/Made/2026-12-15 cat/a.png", Buffer.from("png"));
  assert.equal(fs.readFileSync(saved, "utf8"), "png");
  const song = path.join(data, "Song.wav");
  fs.writeFileSync(song, "wav");
  assert.equal(fs.readFileSync(s.copyIn(song, "Music/Made"), "utf8"), "wav");
  assert.equal(s.save("../x.png", Buffer.from("no")), "");
  s.set({ mode: "off" });
  assert.equal(s.save("Pictures/Made/b.png", Buffer.from("no")), "");
  assert.equal(s.read().path, home);
});

test("the Mac's share has to be a share, and a folder on this PC can't be one", () => {
  const s = createMediaShare({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "ms-data-")) });
  assert.throws(() => s.set({ mode: "mac", path: "D:\\Media" }), /Mac-name/);
  assert.throws(() => s.set({ mode: "pc", path: "\\\\Mac\\Media" }), /folder on this PC/);
  assert.throws(() => s.set({ mode: "sideways", path: "x" }), /Choose/);
});
