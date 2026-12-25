// Vector's pictures through the desktop (GET /api/vector-host/media/…): a stand-in for the hidden window's bridge
// answers the way Vector does, at most `PART` bytes at a time.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createVectorHost } from "./vectorHost.mjs";

const PART = 1000;
const files = new Map([
  ["c/cache/avatars/one.jpg", { type: "image/jpeg", body: Buffer.from("a small picture") }],
  ["c/cache/avatars/with%20space.png", { type: "image/png", body: Buffer.from("spaced") }],
  ["ab".repeat(32), { type: "video/mp4", body: Buffer.from(Array.from({ length: 2500 }, (_, i) => i % 251)) }],
]);

/** What Vector answers to one request with a Range. */
function vector(what, range) {
  const f = files.get(what);
  if (!f) return { status: 404, type: null, range: null, __b64: "" };
  const [, a, b] = /^bytes=(\d+)-(\d*)$/.exec(range);
  const start = Number(a);
  if (start >= f.body.length) return { status: 416, type: null, range: `bytes */${f.body.length}`, __b64: "" };
  const end = Math.min(b ? Number(b) : Infinity, start + PART - 1, f.body.length - 1);
  return { status: 206, type: f.type, range: `bytes ${start}-${end}/${f.body.length}`, __b64: f.body.subarray(start, end + 1).toString("base64") };
}

async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vector-media-"));
  const standIn = path.join(dir, "host.mjs");
  // the stand-in says where its bridge is, then waits to be stopped
  fs.writeFileSync(standIn, `console.log("BRIDGE " + process.env.PDA_HOST_BRIDGE + "?t=" + process.env.PDA_HOST_TOKEN); setInterval(() => {}, 1000);`);
  fs.mkdirSync(path.join(dir, "vector-host", "app"), { recursive: true });
  process.env.PDD_VECTOR_HOST_EXE = standIn;
  const host = createVectorHost(() => dir);
  const read = async (req) => {
    const parts = [];
    for await (const c of req) parts.push(c);
    return Buffer.concat(parts);
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/vh-bridge/")) return void host.bridge(req, res, url, read);
    host.media(req, res, url.pathname.split("/media/")[1] || "").catch((e) => {
      res.statusCode = e.status || 500;
      res.end(e.message);
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const at = `http://127.0.0.1:${server.address().port}`;
  host.start(server.address().port);
  let bridge = "";
  for (let i = 0; i < 200 && !bridge; i++) {
    bridge = host.status().log.find((l) => l.startsWith("BRIDGE "))?.slice(7) ?? "";
    if (!bridge) await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(bridge, "the stand-in started");
  const [base, token] = bridge.split("?");
  const asked = [];
  let on = true;
  const loop = (async () => {
    while (on) {
      const r = await fetch(`${base}/next?${token}`).catch(() => null);
      if (!r?.ok) break;
      const out = (await r.json()).filter((m) => m.media).map((m) => (asked.push(m.range), { id: m.id, ok: vector(m.media, m.range) }));
      if (out.length) await fetch(`${base}/reply?${token}`, { method: "POST", body: JSON.stringify(out) });
    }
  })();
  t.after(async () => {
    on = false;
    host.stop();
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    await loop;
    delete process.env.PDD_VECTOR_HOST_EXE;
    // (Windows keeps the stopped stand-in's folder busy for a moment)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  return { at, host, asked };
}

test("Vector's pictures and media, through the desktop", async (t) => {
  const { at, host, asked } = await setup(t);

  await t.test("a picture comes whole, as a picture, and can't run as a page", async () => {
    const r = await fetch(`${at}/media/c/cache/avatars/one.jpg`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/jpeg");
    assert.match(r.headers.get("content-security-policy"), /sandbox/);
    assert.equal(await r.text(), "a small picture");
  });

  await t.test("a name with a space in it arrives as Vector wrote it", async () => {
    assert.equal(await (await fetch(`${at}/media/c/cache/avatars/with%20space.png`)).text(), "spaced");
  });

  await t.test("something larger than one part is put together in order", async () => {
    asked.length = 0;
    const r = await fetch(`${at}/media/${"ab".repeat(32)}`);
    assert.equal(r.headers.get("content-length"), "2500");
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), files.get("ab".repeat(32)).body);
    assert.deepEqual(asked, ["bytes=0-", "bytes=1000-", "bytes=2000-"]);
  });

  await t.test("a player gets the part it asks for", async () => {
    const r = await fetch(`${at}/media/${"ab".repeat(32)}`, { headers: { Range: "bytes=1200-1299" } });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get("content-range"), "bytes 1200-1299/2500");
    assert.equal((await r.arrayBuffer()).byteLength, 100);
  });

  await t.test("a picture Vector doesn't have is a 404, not a broken picture", async () => {
    assert.equal((await fetch(`${at}/media/c/cache/avatars/none.jpg`)).status, 404);
  });

  await t.test("only Vector's own kind of address is passed on", async () => {
    const before = asked.length;
    await assert.rejects(host.media({ headers: {} }, { on() {} }, "c/../vcache.key"), /isn't one of Vector's pictures/);
    await assert.rejects(host.media({ headers: {} }, { on() {} }, "c/a\\b"), /isn't one of Vector's pictures/);
    await assert.rejects(host.media({ headers: {} }, { on() {} }, ""), /isn't one of Vector's pictures/);
    assert.equal(asked.length, before);
  });

  await t.test("pictures stay out of the troubleshooting trail", () => {
    assert.equal(host.status().trail.filter((l) => /media/.test(l)).length, 0);
  });
});

test("with Vector stopped, a picture says so", async () => {
  const host = createVectorHost(() => os.tmpdir());
  await assert.rejects(host.media({ headers: {} }, { on() {} }, "c/cache/avatars/one.jpg"), /isn't running/);
});
