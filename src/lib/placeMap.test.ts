import test from "node:test";
import assert from "node:assert/strict";
import { freshness, isLeaf, MOST_LEAVES, placeMap, type MapInput } from "./placeMap.ts";
import { artOf, dress, parseLook, pinsOf } from "./mapLook.ts";
import { at, fitView, settle, weave } from "./mapWeb.ts";

const NOW = 1_800_000_000_000;
const DAY = 24 * 3600_000;
const brandNew: MapInput = {
  now: NOW, focus: "dee", busy: [], chatId: "c1", spoke: [], files: [], links: [],
  people: [{ id: "dee", name: "Dee" }, { id: "jade", name: "Jade" }],
  branches: [{ id: "c1", title: "New branch", updated: NOW, count: 0 }],
  apps: [{ id: "vector", title: "Vector", state: "closed", front: false }],
};
const note = (path: string, mtime = NOW) => ({ path, dir: false, mtime });
const lived: MapInput = {
  ...brandNew,
  spoke: ["jade"],
  branches: Array.from({ length: 14 }, (_, i) => ({ id: `c${i + 1}`, title: `Branch ${i}`, updated: NOW - i * DAY, count: 5 + i * 9 })),
  files: Array.from({ length: 60 }, (_, i) => note(`F${i % 7}/n${i}.md`, NOW - i * DAY)),
  links: [["F0/n0.md", "F1/n1.md"], ["F1/n1.md", "F0/n0.md"], ["F0/n0.md", "gone.md"]],
  apps: ["vector", "music", "create", "games", "browser", "theater", "settings", "keys", "sentry", "studio"].map((id) => ({ id, title: id, state: "closed" as const, front: false })),
};

test("a brand new SEASIDE has a small map with a suitcase to unpack", () => {
  const ids = placeMap(brandNew).spots.map((s) => s.id);
  assert.deepEqual(ids, ["home", "hub:people", "person:dee", "person:jade", "hub:branches", "branch:c1", "hub:notes", "app:vector", "start"]);
  assert.ok(!placeMap(lived).spots.some((s) => s.id === "start"), "someone who has lived here has unpacked");
});

test("every place is on the map and tied to it, resting ones dim and never hidden", () => {
  const { spots, lines } = placeMap(lived);
  assert.equal(spots.filter((s) => s.kind === "branch").length, 14);
  assert.equal(spots.filter((s) => s.kind === "leaf").length, 60);
  assert.equal(new Set(spots.map((s) => s.id)).size, spots.length);
  const reached = new Set(["home"]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const l of lines) if (reached.has(l.a) && !reached.has(l.b)) (reached.add(l.b), (grew = true));
  }
  assert.equal(reached.size, spots.length, "you can walk from Home to everywhere");
  assert.equal(spots.find((s) => s.id === "branch:c14")!.fresh, 0);
  assert.equal(lines.filter((l) => l.a.startsWith("leaf:") && l.b.startsWith("leaf:")).length, 1, "a link is one line, however many ways it's written");
  assert.ok(lines.some((l) => l.a === "person:jade" && l.b === "branch:c1"), "whoever spoke in the open branch is tied to it");
});

test("a very large vault keeps its latest leaves, and its folders know the full count", () => {
  const { spots } = placeMap({ ...lived, files: Array.from({ length: 3000 }, (_, i) => note(`Big/n${i}.md`, NOW - i)) });
  assert.equal(spots.filter((s) => s.kind === "leaf").length, MOST_LEAVES);
  assert.equal(spots.find((s) => s.id === "folder:Big")!.hint, "Big: 3000 notes");
});

test("it lights up where something is happening", () => {
  const { spots, lines } = placeMap({ ...lived, busy: ["jade"] });
  assert.deepEqual(spots.filter((s) => s.live).map((s) => s.id), ["person:jade", "branch:c1"]);
  assert.equal(lines.filter((l) => l.live).length, 3);
});

test("hidden folders and other files aren't leaves", () => {
  assert.deepEqual([".pandora/a.md", "Journal/.x/a.md", "a.png", "Journal/a.md", "loose.markdown"].map((p) => isLeaf(note(p))), [false, false, false, true, true]);
  assert.equal(freshness(NOW, NOW - 14 * DAY), 0);
  assert.equal(freshness(NOW, NOW), 1);
});

test("it settles into the same shape every time, with nothing on top of anything else", () => {
  const { spots, lines } = placeMap(lived);
  const web = settle(weave(spots, lines));
  const again = settle(weave(spots, lines));
  assert.deepEqual(web.knots.map((k) => [k.x, k.y]), again.knots.map((k) => [k.x, k.y]));
  const big = web.knots.filter((k) => !k.leaf);
  for (const a of big) {
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y));
    for (const b of big) if (a.id < b.id) {
      const across = a.wide + b.wide - Math.abs(a.x - b.x);
      const down = a.r + b.r + 16 - Math.abs(a.y - b.y);
      assert.ok(across <= 4 || down <= 4, `${a.id} and ${b.id} share ${across.toFixed()} by ${down.toFixed()}`);
    }
  }
  const mean = (side: string, axis: "x" | "y") => big.filter((k) => k.side === side).reduce((n, k, _, l) => n + k[axis] / l.length, 0);
  assert.ok(mean("branches", "x") < -60 && mean("notes", "x") > 60 && mean("people", "y") < -40 && mean("apps", "y") > 40, "each side keeps its direction");
});

test("a new place joins without moving the ones that were there", () => {
  const before = placeMap(lived);
  const web = settle(weave(before.spots, before.lines));
  const after = placeMap({ ...lived, people: [...lived.people, { id: "noe", name: "Noe" }] });
  const next = weave(after.spots, after.lines, {}, web);
  for (const k of web.knots) assert.deepEqual([next.byId.get(k.id)!.x, next.byId.get(k.id)!.y], [k.x, k.y]);
  assert.ok(next.byId.has("person:noe"));
});

test("the view shows all of it, and a point finds the place under it", () => {
  const { spots, lines } = placeMap(lived);
  const web = settle(weave(spots, lines));
  const v = fitView(web, 940, 540);
  for (const k of web.knots) assert.ok(Math.abs((k.x + v.x) * v.k) <= 471 && Math.abs((k.y + v.y) * v.k) <= 271, k.id);
  const p = fitView(web, 940, 540, { w: 1000, h: 640 });
  for (const [x, y] of [[-500, -320], [500, 320]]) assert.ok(Math.abs((x + p.x) * p.k) <= 471 && Math.abs((y + p.y) * p.k) <= 271, "and the whole picture behind it");
  const dee = web.byId.get("person:dee")!;
  assert.equal(at(web, dee.x + 3, dee.y)?.id, "person:dee");
  assert.equal(at(web, 9999, 9999), null);
});

test("a look names, pins and pictures places, and changes nothing else", () => {
  const look = parseLook(JSON.stringify({ colours: { home: "#ffd28a", people: "red" }, places: { "person:dee": { x: 820, y: 9999, name: "The shrine", picture: "Pictures/s.png" }, home: { x: 400 } } }))!;
  assert.deepEqual(look.colours, { home: "#ffd28a" });
  assert.deepEqual(pinsOf(look), { "person:dee": { x: 320, y: 320 } });
  const { spots, lines } = placeMap(brandNew);
  const dressed = dress(spots, look);
  const dee = dressed.find((s) => s.id === "person:dee")!;
  assert.deepEqual([dee.label, dee.target], ["The shrine", "dee"]);
  assert.equal(artOf(dee, look), "/api/vault/file?path=Pictures%2Fs.png");
  assert.equal(artOf(spots[0], null), "/art/map/home.webp");
  const held = settle(weave(dressed, lines, pinsOf(look))).byId.get("person:dee")!;
  assert.deepEqual([held.x, held.y], [320, 320]);
  assert.equal(dress(spots, null), spots);
});

test("a look with a mistake in it, or one that points elsewhere, is never trusted", () => {
  assert.equal(parseLook("{ oops"), null);
  assert.equal(parseLook("[1]"), null);
  for (const picture of ["https://example.com/a.png", "../../a.png", "Pictures/a.svg", "javascript:a.png"]) assert.equal(parseLook(JSON.stringify({ picture }))!.picture, "");
  assert.deepEqual(parseLook(JSON.stringify({ places: { home: { x: "left", picture: "https://x.y/a.png" } }, colours: 4 })), { name: "", picture: "", colours: {}, places: {} });
});
