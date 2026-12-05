import test from "node:test";
import assert from "node:assert/strict";
import { parseDtModels } from "./dtModels.mjs";

test("only models to choose between are listed, with Draw Things' own names where it has them", () => {
  const got = parseDtModels(`FILES
flux_2_klein_9b_kv_i8x.ckpt
flux_2_vae_f16.ckpt
t5_xxl_encoder_q6p.ckpt
my_cartoon.ckpt
notes.txt
../escape.ckpt
CUSTOM
[{"file":"my_cartoon.ckpt","name":"My Cartoon"}]`);
  assert.deepEqual(got, [
    { file: "flux_2_klein_9b_kv_i8x.ckpt", name: "flux 2 klein 9b kv i8x" },
    { file: "my_cartoon.ckpt", name: "My Cartoon" },
  ]);
  assert.deepEqual(parseDtModels("FILES\nCUSTOM\nnot json"), []);
});
