// The models Draw Things has on a Mac. Its web API can't list them, so a one-line script run on the Mac
// (scripts/mac-dt-models.sh) sends the names of its model files, and Draw Things' own list of friendly names.

// files that only help a model (text encoders, VAEs, upscalers, add-ons), not ones to choose between
const HELPERS = /vae|clip|(^|_)u?t5|encoder|text_enc|_vl_|qwen_?3|siglip|mistral|gemma|llama|upscal|esrgan|ultrasharp|remacri|restoreformer|parsenet|controlnet|control_|lora|depth|pose|face|rmbg|tae[sf]?d/i;
const FILE = /^[\w .()+-]{1,120}\.(ckpt|safetensors)$/i;

/** What the script sent ("FILES", one name a line, then "CUSTOM" and custom.json) as [{ file, name }]. */
export function parseDtModels(text) {
  const [head, custom = ""] = String(text).replace(/\r/g, "").split(/\nCUSTOM\n/);
  const names = new Map();
  try {
    for (const m of JSON.parse(custom.trim() || "[]")) if (m && typeof m.file === "string" && typeof m.name === "string") names.set(m.file, m.name.slice(0, 80));
  } catch {
    /* no friendly names: the file names do */
  }
  const files = head.split("\n").map((l) => l.trim()).filter((l) => FILE.test(l) && (names.has(l) || !HELPERS.test(l)));
  return [...new Set(files)].sort().slice(0, 200).map((file) => ({ file, name: names.get(file) ?? file.replace(/\.(ckpt|safetensors)$/i, "").replace(/_/g, " ") }));
}
