// Voices: SEASIDE's own voice engine at /api/voices/v1/… (omargVoices.mjs, OpenAI-shaped), and each character's voice samples for engines that clone voices (/api/voice-sample).
// Wired in by server/plugin.mjs, which hands every route the server's shared context (c); listed in server/routes.mjs.

import fs from "node:fs";
import path from "node:path";
import { NEXT, readBody, send } from "../respond.mjs";

/** Answers this file's /api groups; anything else is NEXT, for the next file to look at. */
export async function handle(c, req, res, url, parts) {
  const m = req.method;
  const { vaultDir } = c;
  // SEASIDE's own voices (omargVoices.mjs: the OMARG engine, sherpa-onnx), as a voice engine at /api/voices/v1/…
  if (parts[0] === "voices" && parts[1] === "v1") {
    const voices = c.voices();
    try {
      if (parts[2] === "models" && m === "GET") return send(res, 200, { object: "list", data: voices.packs().map((p) => ({ id: p.id, object: "model", owned_by: "seaside" })) });
      if (parts[2] === "audio" && parts[3] === "voices" && m === "GET") return send(res, 200, { voices: voices.packs().flatMap((p) => p.voices.map((v) => ({ id: v.name, name: v.name, pack: p.id, lang: v.lang }))) });
      if (parts[2] === "audio" && parts[3] === "speech" && m === "POST") {
        const b = JSON.parse((await readBody(req, 200_000)).toString("utf8") || "{}");
        const audio = await voices.speak({ input: b.input, voice: b.voice, speed: b.speed });
        res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audio.length });
        return void res.end(audio);
      }
      return send(res, 404, { error: "No such voice route." });
    } catch (e) {
      return send(res, e?.status || 500, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  // voice samples: a short WAV per character, in the vault under .pandora/voices/<character>/
  if (parts[0] === "voice-sample") {
    const char = String(url.searchParams.get("char") || "").replace(/[^\w.-]+/g, "_").slice(0, 80);
    if (!char) return send(res, 400, { error: "Which character?" });
    const dir = path.join(vaultDir(), ".pandora", "voices", char);
    if (m === "POST") {
      const bytes = await readBody(req, 30_000_000);
      if (bytes.subarray(0, 4).toString("latin1") !== "RIFF" || bytes.subarray(8, 12).toString("latin1") !== "WAVE") return send(res, 400, { error: "Send the sample as a WAV." });
      fs.mkdirSync(dir, { recursive: true });
      const name = `${Date.now().toString(36)}.wav`;
      fs.writeFileSync(path.join(dir, name), bytes);
      return send(res, 200, { entry: [".pandora", "voices", char, name].join("/") });
    }
    if (m === "DELETE") {
      const name = path.basename(String(url.searchParams.get("entry") || ""));
      if (/^[\w.-]+\.wav$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
      return send(res, 200, { ok: true });
    }
  }
  return NEXT;
}
