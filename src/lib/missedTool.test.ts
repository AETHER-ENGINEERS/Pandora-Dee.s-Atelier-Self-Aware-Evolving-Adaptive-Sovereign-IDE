import { test } from "node:test";
import assert from "node:assert/strict";
import { missedTool, missedNote, wordsOnly } from "./missedTool.ts";

const TOOLS = ["web_search", "browser", "my_keys", "files_list"];

test("a planned call that never came out is found (Dee on the Qwen3-32B distill)", () => {
  const thinking = "2. **Web Search Function**: I need to use the `web_search` tool to look up this exact phrase.\n\nLet me proceed with the search.";
  assert.equal(missedTool(thinking, "No official results.", TOOLS), "web_search");
  assert.equal(missedTool("", "Let me open the browser and look.", TOOLS), "browser");
  assert.equal(missedTool("I'll check my_keys first.", "", TOOLS), "my_keys");
  assert.equal(missedTool("I'll run a web search for it.", "", TOOLS), "web_search");
});

test("mentions without intent, or with a no, aren't", () => {
  assert.equal(missedTool("The browser tool returns page elements.", "", TOOLS), null);
  assert.equal(missedTool("I don't need web_search for this.", "", TOOLS), null);
  assert.equal(missedTool("I can answer without the browser.", "", TOOLS), null);
  assert.equal(missedTool("", "Want me to use the browser to check?", TOOLS), null);
  assert.equal(missedTool("", "If you like, I could run web_search next.", TOOLS), null);
  assert.equal(missedTool("Let me think about browsers in general.", "", TOOLS), null);
  // from the Qwen3-32B run: a sentence about the project, not her plan
  assert.equal(missedTool("", "It claims to open a browser at localhost:15693, but there's no main.js.", TOOLS), null);
  assert.equal(missedTool("I'll use web_search.", "", []), null);
  assert.equal(missedTool("", "", TOOLS), null);
});

test("the note says what happened and leaves the choice", () => {
  assert.equal(missedNote("web_search"), "[Desk note] web_search didn't run: tools only run when you call them. Call it if you meant to; otherwise answer as you are.");
});

test("a plan for another time isn't a call missed now (Dee, 2026-12-07)", () => {
  assert.equal(missedTool("", "When the next counted yes comes up, I'll run note_read first, the way Jade did.", ["note_read"]), null);
  assert.equal(missedTool("I should use note_read later, once the merge lands.", "", ["note_read"]), null);
  assert.equal(missedTool("Let me call note_read for the plan now.", "", ["note_read"]), "note_read", "a read meant for this turn still counts");
});

test("waiting for something to arrive, then reading it, is a plan for later too (Dee, 2026-12-07)", () => {
  assert.equal(missedTool('The "show what ran" plan will come, and then I\'ll read it with note_read and give a counted yes or no.', "", ["note_read"]), null);
  assert.equal(missedTool("", "I'll wait for Claude to bring the plan, then I'll run note_read on it when it's ready.", ["note_read"]), null);
  assert.equal(missedTool("Let me call note_read now.", "", ["note_read"]), "note_read");
});

test("a tool named with an everyday word needs her to say she'll use it (Jade, 2026-12-18)", () => {
  const names = ["music", "watcher", "browser"];
  for (const t of [
    "I should not narrate a queue or pretend the music ran.",
    "I'd ask the house to build a watcher that notices a thread; I'll say it differently.",
    "I want to hear the music in that room one day.",
    "I should just be honest that the watcher is an idea.",
  ])
    assert.equal(missedTool(t, "", names), null, t);
  assert.equal(missedTool("I'll use the watcher to look.", "", names), "watcher");
  assert.equal(missedTool("Let me call `music` now.", "", names), "music");
  assert.equal(missedTool("Let me open the browser.", "", names), "browser");
});

test("asked for words only is known from how it was asked", () => {
  for (const t of ["Just talk, no tools needed.", "Just describe it in words and I'll draw from that.", "A line or three each, still just talk."]) assert.equal(wordsOnly(t), true, t);
  for (const t of ["Would you add the lines to the collection?", "Describe the note you saved.", "Which tools do you have?"]) assert.equal(wordsOnly(t), false, t);
});
