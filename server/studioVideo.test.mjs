import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { createTheater } from "./theater.mjs";
import { createStudioVideo, videoName } from "./studioVideo.mjs";

const vault = fs.mkdtempSync(path.join(os.tmpdir(), "studio-video-"));
const theater = createTheater({ vaultDir: () => vault });
const noFfmpeg = (_c, _a, _o, done) => done(new Error("not found"));
const V = createStudioVideo({ tmpDir: () => path.join(vault, "tmp"), theater, vaultDir: () => vault, run: noFfmpeg });

test("without ffmpeg a recording is kept as it came, on the Animations shelf", async () => {
  const r = await V.save(Readable.from([Buffer.from("video-bytes")]), { name: "Episode: 1/..", got: "webm", format: "mp4" });
  assert.equal(r.format, "webm");
  assert.match(r.note, /ffmpeg/);
  assert.equal(path.dirname(r.path), path.join(vault, "Videos", "Animations"));
  assert.equal(fs.readFileSync(r.path, "utf8"), "video-bytes");
  assert.deepEqual(fs.readdirSync(path.join(vault, "tmp")), []);
});

test("from toddler mode it goes on a shelf of their own; names can't climb out", async () => {
  const r = await V.save(Readable.from([Buffer.from("x1")]), { name: "../../mine", got: "mp4", format: "mp4", kid: true });
  assert.equal(path.dirname(r.path), path.join(vault, "Videos", "My animations"));
  assert.ok(theater.kidOwn().shelf("My animations"));
  assert.ok(!videoName("../..\\x").includes("/"));
});
