// HEARTH in SEASIDE: Pandora Dee Fae's disk-native Atelier home (AETHER-ENGINEERS/Fae-s-HEARTH-…), mounted at
// /hearth/* on SEASIDE's own port. Plug-and-play both ways: HEARTH is its own checkout, found through
// pdd.config.json ("hearth": { "dir": "<HEARTH checkout>", "root": "<the homes folder>" }) or HEARTH_DIR and
// HEARTH_ROOT, and loaded with import(). Without it SEASIDE works as before and /hearth/* says how to set it up.
//
// Trust: SEASIDE vouches only for its own desk page on this computer (the owner). Everyone else (a phone, the Mac,
// another program, an app on the apps' address) needs a HEARTH device key, as with HEARTH on its own.

import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * @param {{ readConfig: () => any, trust: (req: any) => "owner" | null }} opts
 * @returns {{ get(): Promise<{ hearth?: any, version?: string, dir?: string, root?: string, error?: string }>, settings(): { dir: string, root: string } }}
 */
export function createHearthMount({ readConfig, trust }) {
  let loaded = null; // { key, ready: Promise<…> }
  const settings = () => {
    const c = readConfig()?.hearth || {};
    return { dir: String(process.env.HEARTH_DIR || c.dir || ""), root: String(process.env.HEARTH_ROOT || c.root || "") };
  };

  async function load({ dir, root }) {
    if (!dir || !root) {
      return { error: 'HEARTH isn\'t set up on this SEASIDE. Set "hearth": { "dir", "root" } in pdd.config.json (or HEARTH_DIR and HEARTH_ROOT).' };
    }
    try {
      const mod = await import(pathToFileURL(path.join(path.resolve(dir), "src", "hearth.mjs")).href);
      return { hearth: mod.createHearth({ root: path.resolve(root), trust }), version: mod.VERSION, dir, root };
    } catch (err) {
      return { error: `HEARTH couldn't be loaded from its folder (${err.code || "error"}). Check "hearth.dir" in pdd.config.json.`, dir, root };
    }
  }

  return {
    settings,
    /** HEARTH as set up now: loaded once, and again whenever the settings change. */
    get() {
      const s = settings();
      const key = `${s.dir}\n${s.root}`;
      if (loaded?.key !== key) loaded = { key, ready: load(s) };
      return loaded.ready;
    },
  };
}
