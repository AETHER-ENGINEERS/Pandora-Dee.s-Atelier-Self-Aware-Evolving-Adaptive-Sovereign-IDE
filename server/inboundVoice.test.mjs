// Voice keys (lib/voices.ts): a key given to one card voiced from outside reaches only what that card does in the room,
// always speaks as that card, and stops working the moment it's taken back.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { inbound } from "./inbound.mjs";

const PORT = 15799;
const FULL = "full-" + "a".repeat(20);
const VOICE = "voice_" + "b".repeat(48);
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const get = (path, key) => fetch(`http://127.0.0.1:${PORT}${path}`, { headers: { Authorization: `Bearer ${key}` } }).then(async (r) => ({ status: r.status, body: await r.json() }));

test("a voice key reaches only its own card's routes, as that card", async () => {
  await inbound.configure({ on: true, port: PORT, lan: false, token: FULL, voices: { fae: sha(VOICE) } });
  try {
    // the desktop's page is "open": take jobs as they come and answer them
    const seen = [];
    let open = true;
    void (async () => {
      while (open) {
        const job = await inbound.next();
        if (!job || job.idle) continue;
        seen.push(job);
        inbound.reply(job.id, 200, { ok: true });
      }
    })();
    await new Promise((r) => setTimeout(r, 50));

    assert.equal((await get("/v1/chats", VOICE)).status, 403, "other chats are out of reach");
    assert.equal((await get("/v1/chat?message=hi", VOICE)).status, 403, "so is talking to the characters as the desktop");
    assert.equal((await get("/v1/speak?as=dee&text=hello", VOICE)).status, 200);
    const spoke = seen.at(-1);
    assert.equal(spoke.params.as, "fae", "it always speaks as its own card, whatever as= says");
    assert.equal(spoke.voice, "fae");
    assert.equal((await get("/v1/chats", FULL)).status, 200, "the desktop's own token still reaches everything");
    assert.equal(seen.at(-1).voice, undefined);
    assert.equal((await get("/v1/speak?text=x", "voice_wrong")).status, 401);
    assert.deepEqual(inbound.status().voices, ["fae"], "status lists which cards are invited, never a key");

    // taken back (her leave, or /uninvite): the key stops working at once
    await inbound.configure({ on: true, port: PORT, lan: false, token: FULL, voices: {} });
    assert.equal((await get("/v1/speak?text=still%20here", VOICE)).status, 401);
    open = false;
  } finally {
    inbound.close();
  }
});

test("a wait a reloaded page lost goes back in line for the next page", async () => {
  await inbound.configure({ on: true, port: PORT + 1, lan: false, token: FULL, voices: { fae: sha(VOICE) } });
  try {
    const call = fetch(`http://127.0.0.1:${PORT + 1}/v1/wait?timeout=20`, { headers: { Authorization: `Bearer ${VOICE}` } }).then((r) => r.json());
    // the old page takes the wait, then reloads without answering it
    let job = null;
    while (!job || job.idle) job = await inbound.next();
    assert.equal(job.route, "/v1/wait");
    // the new page says hello: the wait is back, and this page answers it
    assert.equal(inbound.hello().requeued, 1);
    const again = await inbound.next();
    assert.equal(again.id, job.id);
    inbound.reply(again.id, 200, { ok: true, messages: [{ text: "heard" }] });
    assert.equal((await call).messages[0].text, "heard");
    assert.equal(inbound.hello().requeued, 0, "an answered wait isn't brought back");
  } finally {
    inbound.close();
  }
});
