import test from "node:test";
import assert from "node:assert/strict";
import { begin, callback, result, transport } from "./oauth.mjs";

const back = (state, more = "code=abc") => new URL(`http://localhost/oauth/aicord/callback?state=${state}&${more}`);

test("while the code is being swapped for a token the page keeps waiting, then gets it once", async () => {
  const real = transport.send;
  let release;
  transport.send = () => new Promise((ok) => (release = () => ok({ status: 200, text: JSON.stringify({ access_token: "t0k", expires_in: 60, scope: "characters:read" }) })));
  try {
    const { state } = begin({ clientId: "app", redirectUri: "http://localhost/oauth/aicord/callback", scopes: ["characters:read"] });
    assert.deepEqual(result(state), { waiting: true });
    const done = callback(back(state));
    // this is the moment that used to read as "didn't complete"
    assert.deepEqual(result(state), { waiting: true });
    release();
    assert.match(await done, /Connected to AICord/);
    const r = result(state);
    assert.equal(r.ok, true);
    assert.equal(r.token, "t0k");
    assert.match(result(state).error, /Start again/);
  } finally {
    transport.send = real;
  }
});

test("a refused exchange says why", async () => {
  const real = transport.send;
  transport.send = async () => ({ status: 401, text: JSON.stringify({ error: "invalid_client" }) });
  try {
    const { state } = begin({ clientId: "app", redirectUri: "http://localhost/cb" });
    await callback(back(state));
    assert.match(result(state).error, /invalid_client/);
  } finally {
    transport.send = real;
  }
});
