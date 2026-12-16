import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { indexPage, moveIn, resolveIn, trashIn, trustedAddress, writablePath, writeRefusal } from "./mediaServe.mjs";
import { createMediaShare } from "./mediaShare.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "media-serve-"));
fs.mkdirSync(path.join(root, "Videos", "Made"), { recursive: true });
fs.mkdirSync(path.join(root, ".pandora"));
fs.writeFileSync(path.join(root, "Videos", "Harbor & Sea #1.mp4"), "v");

test("paths stay inside the folder, and hidden ones stay hidden", () => {
  assert.equal(resolveIn(root, "/Videos/Harbor%20%26%20Sea%20%231.mp4"), path.join(root, "Videos", "Harbor & Sea #1.mp4"));
  assert.equal(resolveIn(root, "/"), path.resolve(root));
  assert.equal(resolveIn(root, "/Videos/../../etc"), "");
  assert.equal(resolveIn(root, "/%2e%2e/x"), "");
  assert.equal(resolveIn(root, "/.pandora/x"), "");
  assert.equal(resolveIn(root, "/%E0%A4%A"), "");
});

test("a folder is a plain index page that media players read", () => {
  const page = indexPage(path.join(root, "Videos"), "/media/Videos/");
  assert.match(page, /<a href="Made\/">Made\/<\/a>/);
  assert.match(page, /<a href="Harbor%20%26%20Sea%20%231.mp4">Harbor &amp; Sea #1.mp4<\/a>/);
  assert.match(page, /<a href="..\/">/);
  assert.doesNotMatch(indexPage(root, "/media/"), /\.pandora|"\.\.\/"/);
});

const ok = { writes: true, kid: false, toddler: false, remote: "192.168.1.40", site: "same-origin", paired: false };

test("writes are off until chosen, and never in toddler mode", () => {
  assert.match(writeRefusal({ ...ok, writes: false }), /read-only/);
  assert.match(writeRefusal({ ...ok, kid: true }), /Toddler mode/);
  assert.match(writeRefusal({ ...ok, toddler: true }), /Toddler mode/);
  assert.equal(writeRefusal(ok), "");
});

test("writes come from this computer, the home network or the tailnet", () => {
  for (const a of ["127.0.0.1", "::1", "::ffff:192.168.1.5", "10.0.0.2", "172.20.1.1", "100.101.102.103", "fd7a:115c::1"]) assert.equal(trustedAddress(a), true, a);
  for (const a of ["8.8.8.8", "100.200.1.1", "172.32.0.1", "2001:db8::1", ""]) assert.equal(trustedAddress(a), false, a);
  assert.match(writeRefusal({ ...ok, remote: "203.0.113.9" }), /home network/);
});

test("from SEASIDE's own page or a paired program, never another website", () => {
  assert.match(writeRefusal({ ...ok, site: "cross-site" }), /not other websites/);
  assert.match(writeRefusal({ ...ok, site: "cross-site", paired: true }), /not other websites/);
  assert.match(writeRefusal({ ...ok, site: "" }), /pairing token/);
  assert.equal(writeRefusal({ ...ok, site: "", paired: true }), "");
});

test("changes stay inside Pictures, Music and Videos, not those folders themselves", () => {
  assert.equal(writablePath(root, "/Videos/new.mp4"), path.join(root, "Videos", "new.mp4"));
  assert.equal(writablePath(root, "/Videos"), "");
  assert.equal(writablePath(root, "/Documents/x.txt"), "");
  assert.equal(writablePath(root, "/Videos/../x.mp4"), "");
  assert.equal(writablePath(root, "/Videos/.trash/x"), "");
});

test("rename never covers a file, and delete keeps it in the hidden trash", () => {
  const a = path.join(root, "Videos", "a.mp4");
  fs.writeFileSync(a, "a");
  assert.throws(() => moveIn(root, a, path.join(root, "Videos", "Harbor & Sea #1.mp4")), /there already/);
  const b = moveIn(root, a, path.join(root, "Videos", "Made", "b.mp4"));
  assert.equal(fs.readFileSync(b, "utf8"), "a");
  const kept = trashIn(root, b, new Date(2026, 11, 15));
  assert.equal(fs.readFileSync(kept, "utf8"), "a");
  assert.ok(kept.startsWith(path.join(root, ".trash")));
  assert.doesNotMatch(indexPage(root, "/media/"), /trash/);
});

test("the index page has add, rename and delete only when changes are allowed, inside a kind", () => {
  assert.doesNotMatch(indexPage(path.join(root, "Videos"), "/media/Videos/"), /data-do/);
  assert.match(indexPage(path.join(root, "Videos"), "/media/Videos/", true), /data-do="delete"/);
  assert.doesNotMatch(indexPage(root, "/media/", true), /data-do|type="file"/);
});

test("SEASIDE serving a folder: made here, read-only unless chosen", () => {
  const s = createMediaShare({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "ms-data-")) });
  const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ms-home-")), "Media");
  assert.equal(s.set({ mode: "seaside", path: home }).writes, false);
  assert.ok(fs.existsSync(path.join(home, "Pictures", "Made")));
  assert.equal(s.set({ mode: "seaside", path: home, writes: true }).writes, true);
  assert.equal(s.set({ mode: "pc", path: home, writes: true }).writes, false);
  assert.throws(() => s.set({ mode: "seaside", path: "relative/folder" }), /folder on this PC/);
});
