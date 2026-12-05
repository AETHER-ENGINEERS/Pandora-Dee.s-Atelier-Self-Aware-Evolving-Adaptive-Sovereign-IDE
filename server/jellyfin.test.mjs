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

test("a playlist is read whole, in its own order, with each episode's show and season", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  const ep = (n, series, seasonNo) => ({ Id: n.toString(16).padStart(32, "0"), Type: "Episode", Name: `e${n}`, SeriesId: `${series}`.padStart(32, "a"), SeriesName: `Show ${series}`, SeasonId: `${series}${seasonNo}`.padStart(32, "b"), SeasonName: `Season ${seasonNo}`, ParentIndexNumber: seasonNo, IndexNumber: n });
  const srv = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (req.url === "/Users/AuthenticateByName") return res.end(JSON.stringify({ AccessToken: "t", User: { Id: "u1", Name: "k" } }));
      if (req.url.startsWith(`/Users/u1/Items/${ID}`)) return res.end(JSON.stringify({ Type: "Playlist" }));
      if (req.url.startsWith("/Users/u1/Items?")) return res.end(JSON.stringify({ TotalRecordCount: 3, Items: [ep(1, 2, 1), ep(2, 1, 1), ep(3, 2, 2)] }));
      res.writeHead(404).end();
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const jf = createJellyfin({ file: () => path.join(dir, "jf.json") });
    await jf.login(`http://127.0.0.1:${srv.address().port}`, "k", "");
    const r = await jf.browse({ parent: ID });
    assert.equal(r.playlist, true);
    assert.deepEqual(r.items.map((i) => i.name.includes("Show 2")), [true, false, true]);
    assert.equal(r.items[0].seriesId.endsWith("2"), true);
    assert.equal(r.items[2].seasonName, "Season 2");
  } finally {
    srv.close();
  }
});

test("listings and pictures are kept in the data folder, and Refresh asks again", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  let asked = 0, pics = 0;
  const srv = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (req.url === "/Users/AuthenticateByName") return res.end(JSON.stringify({ AccessToken: "t", User: { Id: "u1", Name: "k" } }));
      if (req.url.startsWith("/Users/u1/Items?")) return asked++, res.end(JSON.stringify({ TotalRecordCount: 1, Items: [{ Id: ID, Type: "Movie", Name: "Film" }] }));
      if (req.url.includes("/Images/Primary")) return pics++, res.writeHead(200, { "content-type": "image/jpeg" }).end("jpegbytes");
      res.writeHead(404).end();
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const jf = createJellyfin({ file: () => path.join(dir, "jf.json"), cacheDir: () => path.join(dir, "cache") });
    await jf.login(`http://127.0.0.1:${srv.address().port}`, "k", "");
    await jf.browse({ parent: ID });
    const again = await jf.browse({ parent: ID });
    assert.equal(asked, 1, "the second look came from the saved copy");
    assert.ok(again.savedAt);
    await jf.browse({ parent: ID, fresh: true });
    assert.equal(asked, 2, "Refresh asks again");
    await jf.browse({ search: "x" });
    await jf.browse({ search: "x" });
    assert.equal(asked, 4, "searches aren't kept");
    const out = () => { const sent = []; return { sent, writeHead: (s, h) => sent.push([s, h]), write() {}, end(b) { sent.push(String(b ?? "")); }, on() {}, once() {}, emit() {}, removeListener() {}, writable: true }; };
    await jf.image(ID, out());
    const second = out();
    await jf.image(ID, second);
    assert.equal(pics, 1, "the picture was asked for once");
    assert.equal(second.sent.at(-1), "jpegbytes");
    jf.logout();
    assert.equal(fs.existsSync(path.join(dir, "cache")), false, "disconnecting clears what was kept");
  } finally {
    srv.close();
  }
});

test("movies of one collection in a playlist are marked as a series, and a tile's videos are read in order", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  const id = (n) => n.toString(16).padStart(32, "0");
  const BOX = id(900);
  const srv = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const u = req.url;
      if (u === "/Users/AuthenticateByName") return res.end(JSON.stringify({ AccessToken: "t", User: { Id: "u1", Name: "k" } }));
      if (u.startsWith(`/Users/u1/Items/${ID}`)) return res.end(JSON.stringify({ Type: "Playlist" }));
      if (u.startsWith(`/Users/u1/Items/${BOX}`)) return res.end(JSON.stringify({ Type: "BoxSet" }));
      if (u.includes("IncludeItemTypes=BoxSet")) return res.end(JSON.stringify({ Items: [{ Id: BOX, Name: "Saga", Type: "BoxSet" }] }));
      if (u.includes(`ParentId=${BOX}`) && u.includes("Recursive")) return res.end(JSON.stringify({ TotalRecordCount: 2, Items: [{ Id: id(1), Type: "Movie", Name: "One" }, { Id: id(2), Type: "Movie", Name: "Two" }] }));
      if (u.includes(`ParentId=${BOX}`)) return res.end(JSON.stringify({ Items: [{ Id: id(1), Type: "Movie", Name: "One" }, { Id: id(2), Type: "Movie", Name: "Two" }] }));
      if (u.includes(`ParentId=${ID}`)) return res.end(JSON.stringify({ TotalRecordCount: 3, Items: [{ Id: id(2), Type: "Movie", Name: "Two" }, { Id: id(7), Type: "Movie", Name: "Other" }, { Id: id(1), Type: "Movie", Name: "One" }] }));
      res.writeHead(404).end();
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const jf = createJellyfin({ file: () => path.join(dir, "jf.json") });
    await jf.login(`http://127.0.0.1:${srv.address().port}`, "k", "");
    const r = await jf.browse({ parent: ID });
    assert.deepEqual(r.items.map((i) => i.name), ["Two", "Other", "One"], "the playlist's own order");
    assert.equal(r.items[0].series, "Saga");
    assert.equal(r.items[1].series, undefined, "a film outside any collection stays plain");
    const inside = await jf.expand(BOX);
    assert.deepEqual(inside.items.map((i) => i.name), ["One", "Two"]);
  } finally {
    srv.close();
  }
});

test("videos are added to a new or existing Jellyfin playlist, a hundred at a time", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jf-"));
  const id = (n) => n.toString(16).padStart(32, "0");
  const calls = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      calls.push([req.method, req.url, body]);
      if (req.url === "/Users/AuthenticateByName") return res.end(JSON.stringify({ AccessToken: "t", User: { Id: "u1", Name: "k" } }));
      if (req.url === "/Playlists") return res.end(JSON.stringify({ Id: id(500) }));
      if (req.url.startsWith("/Playlists/")) return res.writeHead(204).end();
      if (req.url.startsWith("/Users/u1/Items?IncludeItemTypes=Playlist")) return res.end(JSON.stringify({ Items: [{ Id: id(500), Name: "Mine" }] }));
      res.writeHead(404).end();
    });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const jf = createJellyfin({ file: () => path.join(dir, "jf.json"), cacheDir: () => path.join(dir, "cache") });
    await jf.login(`http://127.0.0.1:${srv.address().port}`, "k", "");
    assert.deepEqual((await jf.playlists()).items, [{ id: id(500), name: "Mine" }]);
    const ids = Array.from({ length: 130 }, (_, i) => id(i + 1));
    const r = await jf.addToPlaylist({ name: "New one", ids });
    assert.equal(r.id, id(500));
    const made = JSON.parse(calls.find((c) => c[1] === "/Playlists")[2]);
    assert.equal(made.Name, "New one");
    assert.equal(made.Ids.length, 100);
    const more = calls.filter((c) => c[1].startsWith(`/Playlists/${id(500)}/Items`));
    assert.equal(more.length, 1);
    assert.equal(more[0][1].split("Ids=")[1].split("&")[0].split(",").length, 30);
    await jf.addToPlaylist({ id: id(500), ids: [id(1)] });
    assert.equal(calls.filter((c) => c[1].startsWith(`/Playlists/${id(500)}/Items`)).length, 2);
    await assert.rejects(jf.addToPlaylist({ name: "x", ids: ["nope"] }), /Which videos/);
  } finally {
    srv.close();
  }
});
