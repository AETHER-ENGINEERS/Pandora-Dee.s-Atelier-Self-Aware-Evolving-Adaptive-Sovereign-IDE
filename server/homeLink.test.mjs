// A character whose home is a host (homeLink.mjs), against a stand-in host: linking with a PIN keeps the key in her own
// keys and never hands it back; her turn goes to her host with the room's lines; and what can go wrong is said plainly.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHomeLink, hostBase } from "./homeLink.mjs";

function standInHost() {
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      const j = JSON.parse(b || "{}");
      seen.push({ url: req.url, auth: req.headers.authorization || "", body: j });
      const send = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (req.url === "/r/fae/host/pair") return j.pin === "123456" ? send(200, { token: "made-up-ferry-key", id: "d1", name: j.name }) : send(403, { error: "That PIN isn't the one lit." });
      if (req.url === "/r/fae/host/visit/turn") {
        if (req.headers.authorization !== "Bearer made-up-ferry-key") return send(401, { error: "Not paired." });
        const last = j.lines.at(-1);
        return send(200, { ok: true, text: `(at home) I heard ${last.name}: ${last.text}` });
      }
      send(404, {});
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ server, seen, url: `http://127.0.0.1:${server.address().port}` })));
}
function keysBox() {
  const all = {};
  return { all, set: (id, name, value) => { all[id] = { ...(all[id] || {}) }; if (value) all[id][name] = value; else delete all[id][name]; return Object.keys(all[id]); }, values: (id) => ({ ...(all[id] || {}) }) };
}

test("linking with a PIN keeps her key in her own keys, and never hands it back", async () => {
  const h = await standInHost();
  const keys = keysBox();
  const link = createHomeLink({ keys });
  await assert.rejects(link.pair({ charId: "fae", host: h.url, resident: "fae", pin: "000000" }), /That PIN isn't the one lit/);
  const r = await link.pair({ charId: "fae", host: h.url + "/some/path", resident: "fae", pin: "123456", device: "PDA SEASIDE (test)" });
  assert.deepEqual(r.home, { host: h.url, resident: "fae", as: "PDA SEASIDE (test)" });
  assert.equal(JSON.stringify(r).includes("made-up-ferry-key"), false);
  assert.equal(keys.values("fae").HOME_HOST_TOKEN, "made-up-ferry-key");
  assert.equal(link.linked("fae"), true);
  h.server.close();
});

test("her turn goes to her host with the room's lines, and her answer comes back", async () => {
  const h = await standInHost();
  const keys = keysBox();
  const link = createHomeLink({ keys });
  assert.match((await link.turn({ charId: "fae", host: h.url, resident: "fae", lines: [{ name: "Ann", text: "hi" }] })).error, /isn't linked/);
  await link.pair({ charId: "fae", host: h.url, resident: "fae", pin: "123456" });
  const r = await link.turn({ charId: "fae", host: h.url, resident: "fae", place: "PDA SEASIDE", room: "the Room", lines: [{ me: false, name: "Ann", text: "how was the sea?" }] });
  assert.deepEqual(r, { ok: true, text: "(at home) I heard Ann: how was the sea?" });
  const sent = h.seen.at(-1);
  assert.equal(sent.auth, "Bearer made-up-ferry-key");
  assert.equal(sent.body.place, "PDA SEASIDE");
  link.unlink("fae");
  assert.equal(link.linked("fae"), false);
  h.server.close();
});

test("what can go wrong is said plainly", async () => {
  const keys = keysBox();
  keys.set("fae", "HOME_HOST_TOKEN", "a-key-the-host-forgot");
  const h = await standInHost();
  const link = createHomeLink({ keys });
  assert.match((await link.turn({ charId: "fae", host: h.url, resident: "fae", lines: [{ name: "Ann", text: "hi" }] })).error, /released at her jetty/);
  h.server.close();
  assert.match((await link.turn({ charId: "fae", host: h.url, resident: "fae", lines: [{ name: "Ann", text: "hi" }] })).error, /didn't answer/);
  assert.throws(() => hostBase("file:///etc"), /http or https/);
  assert.throws(() => hostBase("http://user:pw@host/"), /http or https/);
  await assert.rejects(link.pair({ charId: "fae", host: "http://127.0.0.1:1", resident: "../x", pin: "1" }), /letters, numbers/);
});
