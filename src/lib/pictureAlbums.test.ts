import { test } from "node:test";
import assert from "node:assert/strict";
import { albumFor, madeFile, groupAlbums, EARLIER } from "./pictureAlbums.ts";
import { looksLikeDrawThings } from "./canvasHoldCore.ts";

const d = new Date(2026, 11, 15, 9, 5, 7);

test("an album is named from the date and the prompt", () => {
  assert.equal(albumFor("A red-rock desert island, with palm oases and dunes!", d), "2026-12-15 a red rock desert island with");
  assert.equal(albumFor("   ", d), "2026-12-15 picture");
});

test("an album asked for is kept, made safe, with up to three parts", () => {
  assert.equal(albumFor("x", d, "Harbor manga/Chapter 01/Panels"), "Harbor manga/Chapter 01/Panels");
  assert.equal(albumFor("x", d, ' bad:name?/ ../ ok "one" /a/b/c'), "bad name/ok one/a");
  assert.equal(albumFor("x", d, " / "), "2026-12-15 x");
  assert.equal(albumFor("x", d, "Pictures/made/paper-theatre"), "paper-theatre", "a path to the pictures folder means the album inside it");
  assert.equal(albumFor("x", d, "/pictures/made/First Frost/Hares"), "First Frost/Hares");
});

test("a made file has the time to the second, so batches never overwrite", () => {
  assert.equal(madeFile("A lighthouse at dusk over the sea", d, 0, "image/png"), "09.05.07 a lighthouse at dusk over.png");
  assert.equal(madeFile("cat", d, 2, "image/jpeg"), "09.05.07 cat 2.jpg");
});

test("made pictures are grouped by album, newest first, loose ones as Earlier", () => {
  const albums = groupAlbums(
    [
      { path: "Pictures/made/old one.png", mtime: 1 },
      { path: "pictures/made/2026-12-15 cat/09.00.00 cat.png", mtime: 5 },
      { path: "pictures/made/2026-12-15 cat/09.01.00 cat.png", mtime: 6 },
      { path: "pictures/made/Harbor manga/Chapter 01/a.png", mtime: 3 },
      { path: "notes/elsewhere.png", mtime: 9 },
    ],
    "/pictures/made/",
  );
  assert.deepEqual(albums.map((a) => [a.name, a.pics.length]), [["2026-12-15 cat", 2], ["Harbor manga/Chapter 01", 1], [EARLIER, 1]]);
  assert.equal(albums[0].pics[0].mtime, 6);
  assert.equal(albums[1].folder, "pictures/made/Harbor manga/Chapter 01");
  assert.equal(albums[2].folder, "Pictures/made");
});

test("Draw Things is known by its own settings", () => {
  assert.equal(looksLikeDrawThings({ seed_mode: "Scale Alike", model: "qwen_image_2.1_i8x.ckpt" }), true);
  assert.equal(looksLikeDrawThings({ sd_model_checkpoint: "v1-5" }), false);
  assert.equal(looksLikeDrawThings(null), false);
});
