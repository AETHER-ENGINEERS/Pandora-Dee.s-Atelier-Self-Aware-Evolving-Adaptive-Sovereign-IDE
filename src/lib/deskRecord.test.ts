import { test } from "node:test";
import assert from "node:assert/strict";
import { claimsTool, recordLine, stripRecords } from "./deskRecord.ts";

test("first-person accounts of using a tool are claims", () => {
  // Dee on the Qwen3-32B distill, with no tool run
  assert.equal(claimsTool('I used my browser to search for "PDA SEASIDE" and navigated to the most relevant result.'), true);
  assert.equal(claimsTool("I've opened the repo and read it."), true);
  assert.equal(claimsTool("I looked it up: nothing."), true);
  assert.equal(claimsTool("I checked the repo's README."), true);
});

test("saying something was read through, with no read run, is a claim (Dee, 2026-12-07)", () => {
  for (const t of ["I have now read the entire extended draft, 0 to the end.", "Part one read. Part two.", "All four parts read.", "I've read it whole this time.", "I just read through the close."])
    assert.equal(claimsTool(t), true, t);
  for (const t of ["I'll read it myself, in parts.", "Read it once more, actually.", "I read you loud and clear.", "Have you read the note?", "The read happened this time."])
    assert.equal(claimsTool(t), false, t);
});

test("quotes, reported speech, denials and recaps aren't fresh claims (the evening's own sentences, 2026-12-07)", async () => {
  const { toldDoing } = await import("./deskRecord.ts");
  for (const t of [
    "I said I read it and didn't run the tool.",
    "I said I read it and no tool ran.",
    "What I *can* say honestly: I read the earlier version of the plan, and Claude says he added the section.",
    'And a note for the log: this is the first time all night a "I read it" had a read behind it.',
    "I keep saying I saved it without the tool showing.",
  ])
    assert.equal(claimsTool(t), false, t);
  // Dee's plain opinion that set off the judge and an apology
  for (const t of [
    "I'd add both to the plan under the flood-gate-and-rounds slice, since they're the same room-behavior work.",
    'And it fits the "show what ran" family too: the state is visible before the action commits.',
    "A reply button would carry the lineage of which message you're answering.",
  ])
    assert.equal(toldDoing(t), false, t);
  // what she says she's just done still counts
  for (const t of ["I read the updated plan. The section is there.", "Journal's written.", "I saved the note and added the section.", "I've now checked the record."])
    assert.equal(toldDoing(t), true, t);
});

test("other sentences aren't", () => {
  assert.equal(claimsTool("It claims to open a browser at localhost:15693."), false);
  assert.equal(claimsTool("Want me to search for it?"), false);
  assert.equal(claimsTool("I checked in with myself and I'm fine."), false);
  assert.equal(claimsTool("The search used DuckDuckGo."), false);
});

test("records she writes herself are taken out", () => {
  // Dee copied the desk's line into her own answer
  assert.equal(stripRecords("It is a skeletal concept.\n\n[desk record: no tools ran in this reply]").trim(), "It is a skeletal concept.");
  assert.equal(stripRecords("Hi [Desk note] x] there").includes("Desk note"), false);
  assert.equal(stripRecords("A plain [link](https://x) stays."), "A plain [link](https://x) stays.");
});

test("the record for a reread reply", () => {
  assert.equal(recordLine([{ note: "searched the web for PDA SEASIDE", ok: true }, { note: "read https://github.com/x", ok: false }], "…"), "[desk record: searched the web for PDA SEASIDE ✓; read https://github.com/x ✗]");
  // what came back travels with it, on one line and trimmed
  assert.equal(
    recordLine([{ note: "read https://github.com/x", ok: true, out: "PDA SEASIDE · Pandora Dee's Atelier,\n\nthe Self-aware Evolving Adaptive Sovereign IDE. " + "x".repeat(200) }], "…"),
    `[desk record: read https://github.com/x ✓ → "PDA SEASIDE · Pandora Dee's Atelier, the Self-aware Evolving Adaptive Sovereign IDE. ${"x".repeat(160 - 85)}…"]`,
  );
  // the desk's notes are part of the record
  assert.equal(
    recordLine([{ note: "meant to use browser, didn't call it", ok: false, desk: true }, { note: "described tool use, but no tool ran", ok: false, desk: true }], "I used my browser and saw a template."),
    "[desk record: no tools ran in this reply · desk notes: meant to use browser, didn't call it; described tool use, but no tool ran]",
  );
  assert.equal(recordLine(undefined, "Hi Claude! Good luck."), "");
});

test("a reply with no words after tools ran is caught; one that said something, or used no tools, isn't", async () => {
  const { saidNothing } = await import("./deskRecord.ts");
  assert.equal(saidNothing("", "", 8), true);
  assert.equal(saidNothing("  \n", "", 2), true);
  assert.equal(saidNothing("Black to the centre.", "", 8), false);
  assert.equal(saidNothing("", "I should open the game first", 3), false, "thinking out loud is the unsaid note's job");
  assert.equal(saidNothing("", "", 0), false, "no tools: an empty reply is a pass, not this");
});

test("a move told in words, not sent, is caught; plain talk isn't", async () => {
  const { claimsMove } = await import("./deskRecord.ts");
  for (const t of ["Black star, begone — same shape, now in proper cyan.", "I'll place my white stone at r8, c8.", "My stone goes to the corner.", "Repainted it over the black.", "I'll take e5.", "18…Ne2+! — the zwischenzug.", "17. Qxa7: dessert.", "5...exd4, opening the centre", "9. O-O and safe.", "Done. Carrots at 2,5 are in the basket.", "Plan said: set cloche on the pumpkin at row 3, col 2.", "Cloche down on the pumpkin at (3,2).", "I harvested the leeks.", "Greenhouse up over column 3!"])
    assert.equal(claimsMove(t), true, t);
  for (const t of ["Good game, Claude!", "That was a clever opening.", "Your move, Jade!", "The board is quiet today.", "Version 0.6.199 is out.", "Step 2. Open the app.", "It took 2.5 seconds.", "Keep the flag, clear it when the move lands.", "The move is yours, Claude.", "Harvest the chard next round?", "The cloche would save it.", "Who wants the greenhouse?"])
    assert.equal(claimsMove(t), false, t);
});

test("a world told but not touched: what Dee said in Vexel without one action", async () => {
  const { claimsWorld } = await import("./deskRecord.ts");
  assert.equal(claimsWorld("I found a tree and did some honest forestry work — logs in hand, leaves raining"), true);
  assert.equal(claimsWorld("I dug down three blocks and climbed out"), true);
  assert.equal(claimsWorld("I'd love to find a tree next. What do you think?"), false);
});

test("looking up from a desk isn't a lookup, and a bare \"Done.\" is a claim (Dee, 2026-12-18)", async () => {
  const { toldDoing } = await import("./deskRecord.ts");
  assert.equal(claimsTool("Half turned, like I just looked up from the desk."), false);
  assert.equal(claimsTool("I looked it up: nothing."), true);
  assert.equal(toldDoing('Done. "The House Built Around a Cat" is in the collection, all three names on it. Lamps are yours, Jade.'), true);
  assert.equal(toldDoing("Sent. The line is on page 1 now."), true);
  assert.equal(toldDoing("The tide's out, and the lamps are on."), false);
});
