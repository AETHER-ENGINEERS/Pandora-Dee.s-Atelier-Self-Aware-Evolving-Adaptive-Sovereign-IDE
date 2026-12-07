import test from "node:test";
import assert from "node:assert/strict";
import { credential, listModels, streamOnce, type Connection } from "./model.ts";

const c = { id: "a1", kind: "aicord", label: "Aria", baseUrl: "https://aicord.test/api/v1", keyName: "AICORD_API_KEY", auth: "oauth", oauth: { clientId: "x", scopes: [], tokenName: "TOK" }, via: "browser" } as unknown as Connection;

test("signed in to AICord: the token where it's accepted, the API key where it isn't", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get("authorization") ?? "";
    asked.push(`${String(url).split("/").pop()} ${auth}`);
    if (String(url).endsWith("/characters")) return new Response(JSON.stringify([{ id: "11111111-1111-1111-1111-111111111111", name: "Aria" }]));
    return auth === "the-key" ? new Response(JSON.stringify({ text: "hello" })) : new Response("{}", { status: 401 });
  }) as typeof fetch;
  try {
    const auth = credential(c, { TOK: "t0k", AICORD_API_KEY: "the-key" });
    assert.deepEqual(await listModels(c, auth), ["Aria"]);
    for (const expected of ["hello", "hello"]) assert.equal((await streamOnce(c, "Aria", auth, [{ role: "user", content: "hi" }], [], 0.7, () => {})).text, expected);
    // the refused sign-in is tried on the chat once, then the key goes straight away
    assert.deepEqual(asked, ["characters Bearer t0k", "chat Bearer t0k", "chat the-key", "chat the-key"]);
    // with no key standing by, it says what to do
    await assert.rejects(streamOnce(c, "Aria", credential(c, { TOK: "other" }), [{ role: "user", content: "hi" }], [], 0.7, () => {}), /Add your key in Keys/);
  } finally {
    globalThis.fetch = real;
  }
});
