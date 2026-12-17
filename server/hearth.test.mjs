// HEARTH mounted in SEASIDE (server/hearthMount.mjs, server/routes/hearth.mjs): plug-and-play both ways, the owner rule,
// and the first proof, /hearth/vault/write then /hearth/vault/read through SEASIDE's own route. The proof runs against
// a real HEARTH checkout when HEARTH_DIR names one; the mount's contract is checked with a small stand-in either way.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { createHearthMount } from "./hearthMount.mjs";
import { handle as apiHearth, outside } from "./routes/hearth.mjs";
import { NEXT } from "./respond.mjs";

// HEARTH_DIR names the real checkout for the proof below; the mount itself is given its settings by each test
const realDir = process.env.HEARTH_DIR;
delete process.env.HEARTH_DIR;
delete process.env.HEARTH_ROOT;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seaside-hearth-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// a stand-in HEARTH: the same entry (src/hearth.mjs → createHearth, VERSION), answering /hearth/hello
const fake = path.join(tmp, "fake-hearth");
fs.mkdirSync(path.join(fake, "src"), { recursive: true });
fs.writeFileSync(path.join(fake, "src", "hearth.mjs"), `export const VERSION = "0.0.0-test";
export function createHearth({ root, trust }) {
  return { async handle(req, res) {
    if (!req.url.startsWith("/hearth/hello")) return false;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ app: "hearth", root, owner: (await trust(req)) === "owner" }));
    return true;
  } };
}
`);

/** A server that answers like SEASIDE's handle() does for /hearth and /api/hearth. */
async function serve(config, trust = () => null) {
  const mount = createHearthMount({ readConfig: () => config, trust });
  const c = { hearth: mount, fromOwnPage: (req) => req.headers["sec-fetch-site"] === "same-origin" };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const parts = url.pathname.split("/").filter(Boolean).slice(1);
    if (url.pathname.startsWith("/api/") && (await apiHearth(c, req, res, url, parts)) !== NEXT) return;
    if ((await outside(c, req, res, url)) !== NEXT) return;
    res.writeHead(404).end("SEASIDE");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  after(() => server.close());
  return server.address().port;
}

function ask(port, p, { method = "GET", body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let text = "";
      res.on("data", (d) => (text += d));
      res.on("end", () => resolve({ status: res.statusCode, body: (() => { try { return JSON.parse(text); } catch { return text; } })() }));
    });
    req.on("error", reject);
    req.end(body == null ? undefined : JSON.stringify(body));
  });
}

test("without HEARTH, /hearth says how to set it up and everything else is SEASIDE's", async () => {
  const port = await serve({});
  const r = await ask(port, "/hearth/hello");
  assert.equal(r.status, 404);
  assert.match(r.body.error, /pdd\.config\.json/);
  assert.equal((await ask(port, "/elsewhere")).body, "SEASIDE");
  const s = await ask(port, "/api/hearth", { headers: { "sec-fetch-site": "same-origin" } });
  assert.equal(s.body.mounted, false);
});

test("a HEARTH folder that can't be loaded is said plainly", async () => {
  const port = await serve({ hearth: { dir: path.join(tmp, "nowhere"), root: tmp } });
  const r = await ask(port, "/hearth/hello");
  assert.equal(r.status, 404);
  assert.match(r.body.error, /couldn't be loaded/);
});

test("with HEARTH set up, /hearth goes to it, and SEASIDE's trust rule is passed along", async () => {
  const root = path.join(tmp, "homes-fake");
  const port = await serve({ hearth: { dir: fake, root } }, (req) => (req.headers["sec-fetch-site"] === "same-origin" ? "owner" : null));
  const r = await ask(port, "/hearth/hello", { headers: { "sec-fetch-site": "same-origin" } });
  assert.deepEqual(r.body, { app: "hearth", root, owner: true });
  assert.equal((await ask(port, "/hearth/hello")).body.owner, false);
  assert.equal((await ask(port, "/hearth/other")).status, 404);
  const s = await ask(port, "/api/hearth", { headers: { "sec-fetch-site": "same-origin" } });
  assert.equal(s.body.mounted, true);
  assert.equal(s.body.version, "0.0.0-test");
  assert.equal((await ask(port, "/api/hearth")).status, 403);
});

const real = realDir && fs.existsSync(path.join(realDir, "src", "hearth.mjs")) ? realDir : null;
test("the first proof: write a note through SEASIDE, read it back (real HEARTH)", { skip: !real && "set HEARTH_DIR to a HEARTH checkout" }, async () => {
  const root = path.join(tmp, "homes-real");
  const { createHearth } = await import(pathToFileURL(path.resolve(real, "src", "hearth.mjs")).href);
  await createHearth({ root }).homes.add("pandora");
  const owner = (req) => (req.headers["sec-fetch-site"] === "same-origin" ? "owner" : null);
  const port = await serve({ hearth: { dir: real, root } }, owner);
  const page = { "sec-fetch-site": "same-origin", "content-type": "application/json" };
  const w = await ask(port, "/hearth/vault/write", { method: "POST", headers: page, body: { path: "/Pandora/Hearth/first.md", text: "Lit. 🔥\n" } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  const r = await ask(port, "/hearth/vault/read", { method: "POST", headers: page, body: { path: "/Pandora/Hearth/first.md" } });
  assert.equal(r.body.text, "Lit. 🔥\n");
  assert.equal(fs.readFileSync(path.join(root, "pandora", "vault", "Pandora", "Hearth", "first.md"), "utf8"), "Lit. 🔥\n");
  // not SEASIDE's page, no device key: refused
  assert.equal((await ask(port, "/hearth/vault/read", { method: "POST", body: { path: "/Pandora/Hearth/first.md" } })).status, 401);
});
