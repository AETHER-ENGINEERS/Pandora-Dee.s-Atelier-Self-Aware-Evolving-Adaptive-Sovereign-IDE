import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { cleanUrl, shapeItem, createJellyfin } from "./jellyfin.mjs";

const ID = "0123456789abcdef0123456789abcdef";

test("server addresses are cleaned up", () => {
  assert.equal(cleanUrl("192.168.1.20:8096"), "http://192.168.1.20:8096");
  assert.equal(cleanUrl("https://jelly.example.com/"), "https://jelly.example.com");
  assert.equal(cleanUrl("https://jelly.example.com/jf//"), "https://jelly.example.com/jf");
  assert.equal(cleanUrl("ftp://x"), null);
  assert.equal(cleanUrl("http://me:pw@x"), null);
  assert.equal(cleanUrl(""), null);
});

test("items become Theatre videos and folders", () => {
  const ep = shapeItem({ Id: ID, Type: "Episode", Name: "Pilot", SeriesName: "Show", ParentIndexNumber: 1, IndexNumber: 2, RunTimeTicks: 36_000_000_000, Container: "mkv,webm" });
  assert.equal(ep.name, "Show S01E02 - Pilot");
  assert.equal(ep.seconds, 3600);
  assert.equal(ep.ext, "mkv");
  assert.equal(ep.id, `jf:${ID}`);
  assert.equal(shapeItem({ Id: ID, Type: "Series", Name: "Show" }).folder, true);
  assert.equal(shapeItem({ Id: ID, Type: "Audio", Name: "song" }), null);
});

function fake() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ url: req.url, auth: req.headers["x-emby-authorization"], range: req.headers.range, body });
      if (req.url === "/Users/AuthenticateByName") {
        const b = JSON.parse(body);
        if (b.Pw !== "right") return res.writeHead(401).end();
        return res.end(JSON.stringify({ AccessToken: "tok123", User: { Id: "u1", Name: b.Username } }));
      }
      if (req.url.startsWith("/Users/u1/Views")) return res.end(JSON.stringify({ Items: [{ Id: ID, Type: "CollectionFolder", Name: "Movies" }] }));
      if (req.url.startsWith("/Users/u1/Items")) return res.end(JSON.stringify({ TotalRecordCount: 1, Items: [{ Id: ID, Type: "Movie", Name: "Film", RunTimeTicks: 600_000_000 }] }));
      if (req.url.startsWith(`/Videos/${ID}/stream`)) {
        res.writeHead(req.headers.range ? 206 : 200, { "content-type": "video/mp4", "content-range": "bytes 0-3/10", "accept-ranges": "bytes" });
        return res.end("abcd");
      }
      res.writeHead(404).end();
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, seen, url: `http://127.0.0.1:${srv.address().port}` })));
}

test("sign in, browse and play, with the token kept here and the password never", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  const file = path.join(dir, "jf.json");
  const { srv, seen, url } = await fake();
  try {
    const jf = createJellyfin({ file: () => file });
    assert.deepEqual(jf.status(), { connected: false });
    await assert.rejects(jf.login(url, "kai", "wrong"), /no to that name/);
    const st = await jf.login(url, "kai", "right");
    assert.deepEqual(st, { connected: true, url, user: "kai" });
    assert.equal(JSON.stringify(st).includes("tok123"), false, "pages never see the token");
    const kept = fs.readFileSync(file, "utf8");
    assert.ok(kept.includes("tok123") && !kept.includes("right"), "the token is kept, the password isn't");
    assert.equal((await jf.views()).items[0].name, "Movies");
    const b = await jf.browse({ parent: ID });
    assert.equal(b.items[0].name, "Film");
    assert.ok(seen.some((s) => s.url.includes(`ParentId=${ID}`)));
    assert.ok(seen.at(-1).auth.includes('Token="tok123"'));
    // playing: passed through with the range, and the token in a header, not the address
    const sent = [];
    const res = { writeHead: (s, h) => sent.push([s, h]), write() {}, end() {}, on() {}, once() {}, emit() {}, removeListener() {}, writable: true };
    await new Promise((done) => {
      res.end = done;
      jf.stream(ID, { headers: { range: "bytes=0-3" } }, res, false);
    });
    assert.equal(sent[0][0], 206);
    assert.equal(seen.at(-1).range, "bytes=0-3");
    assert.equal(seen.at(-1).url.includes("tok123"), false);
    await assert.rejects(jf.stream("../etc", { headers: {} }, res, false), /Which video/);
    assert.deepEqual(jf.logout(), { connected: false });
    assert.equal(fs.existsSync(file), false);
  } finally {
    srv.close();
  }
});

test("a user with no password signs in, and a redirect from the typed address is followed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  let hit = null;
  const real = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hit = JSON.parse(body);
      res.end(JSON.stringify({ AccessToken: "t", User: { Id: "u9", Name: "Home" } }));
    });
  });
  await new Promise((ok) => real.listen(0, "127.0.0.1", ok));
  const target = `http://127.0.0.1:${real.address().port}/jf`;
  const front = http.createServer((req, res) => res.writeHead(307, { location: `${target}${req.url}` }).end());
  await new Promise((ok) => front.listen(0, "127.0.0.1", ok));
  try {
    const jf = createJellyfin({ file: () => path.join(dir, "jf.json") });
    const st = await jf.login(`http://127.0.0.1:${front.address().port}`, "Home", "");
    assert.equal(hit.Pw, "");
    assert.deepEqual(st, { connected: true, url: target, user: "Home" });
  } finally {
    real.close();
    front.close();
  }
});

test("tracks, subtitles, quality and playlist order go to Jellyfin as asked", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push(req.url);
      if (req.url === "/Users/AuthenticateByName") return res.end(JSON.stringify({ AccessToken: "t", User: { Id: "u1", Name: "k" } }));
      if (req.url.startsWith(`/Users/u1/Items/${ID}`)) return res.end(JSON.stringify({ Type: req.url.includes("pl") ? "x" : "Playlist", MediaSources: [{ Id: "src1", MediaStreams: [{ Type: "Subtitle", Index: 3, IsTextSubtitleStream: true, DisplayTitle: "English" }, { Type: "Subtitle", Index: 4, IsTextSubtitleStream: false }, { Type: "Audio", Index: 1, DisplayTitle: "Japanese" }] }] }));
      if (req.url.startsWith("/Users/u1/Items?")) return res.end(JSON.stringify({ Items: [], TotalRecordCount: 0 }));
      if (req.url.includes("/Subtitles/")) return res.writeHead(200).end("WEBVTT\n");
      res.writeHead(200, { "content-type": "video/mp4" }).end("x");
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const jf = createJellyfin({ file: () => path.join(dir, "jf.json") });
    await jf.login(`http://127.0.0.1:${srv.address().port}`, "k", "");
    const i = await jf.info(ID);
    assert.deepEqual(i.subs, [{ index: 3, label: "English" }]);
    assert.equal(i.pictureSubs, 1);
    assert.equal(i.audio[0].label, "Japanese");
    await jf.browse({ parent: ID });
    assert.equal(seen.at(-1).includes("SortBy"), false, "a playlist keeps its own order");
    const out = { writeHead() {}, write() {}, end() {}, on() {}, once() {}, emit() {}, removeListener() {}, writable: true };
    const done = (fn) => new Promise((ok) => ((out.end = ok), fn()));
    await done(() => jf.subtitle(ID, "3", 90, out));
    assert.ok(seen.at(-1).includes("/src1/Subtitles/3/900000000/Stream.vtt"));
    await done(() => jf.stream(ID, { headers: {} }, out, false, { kbps: 2000, audio: 1, start: 30 }));
    const u = seen.at(-1);
    assert.ok(u.includes("stream.mp4") && u.includes("MaxStreamingBitrate=2000000") && u.includes("AudioStreamIndex=1") && u.includes("StartTimeTicks=300000000"));
    await done(() => jf.stream(ID, { headers: {} }, out, false, { audio: 1 }));
    assert.ok(seen.at(-1).includes("VideoCodec=copy") && seen.at(-1).includes("AudioCodec=aac") && !seen.at(-1).includes("MaxStreamingBitrate"));
    await assert.rejects(jf.subtitle(ID, "../x", 0, out), /Which subtitles/);
  } finally {
    srv.close();
  }
});
