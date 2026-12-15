// Games & Apps: the apps tool, and the Workshop log of what residents made.

import { desk } from "../store.ts";
import { saveToVault } from "../messengers.ts";
import { aiAddr, describeRows, library, sendUpdate } from "../xdc.ts";
import { type Tool, str, obj } from "./shared.ts";

export const APPS: Tool = {
  name: "apps",
  description:
    "The Vector apps (webxdc) in Games & Apps. list: installed apps and versions. read (app, since): an app's shared updates. send (app, payload): post an update in the app's own protocol (read its updates or source first). open (app): open it for the person. files / source (app, path): look inside. install (path): install a .xdc saved under /vault. export (app): save the chosen version as a .xdc under /vault/apps.",
  parameters: obj(
    {
      action: { type: "string", description: "list, read, send, open, files, source, install or export" },
      app: { type: "string", description: "App name, or a version id" },
      since: { type: "number", description: "read: only updates after this serial" },
      payload: { type: "object", description: "send: the update payload" },
      info: { type: "string", description: "send: a short line about it" },
      path: { type: "string", description: "source: a file inside the app; install: a .xdc under /vault" },
      inspiration: { type: "string", description: "install / open: a sentence on why you chose it. It goes in the Workshop log for everyone to read." },
    },
    ["action"],
  ),
  run: async (id, a) => appsTool(id, a),
};

/** A line in the Workshop log from a resident (what they did, and what inspired it). */
async function workshopOf(charId: string, what: string, inspiration: string) {
  const { workshopLine, workshopNote } = await import("../workshop.ts");
  await workshopNote(workshopLine(desk().character(charId)?.name ?? charId, what, inspiration));
}

async function appsTool(charId: string, a: Record<string, unknown>) {
  const all = await library.list();
  const s = desk();
  const act = str(a.action);
  if (act === "list") {
    const groups = new Map<string, typeof all>();
    for (const p of all) groups.set(p.appKey, [...(groups.get(p.appKey) ?? []), p]);
    return [...groups.values()].map((v) => `${v[0].name} (${v[0].appKey}): ${v.map((p) => `${p.version || "?"} [${p.id}]`).join(", ")}${v[0].description ? ` — ${v[0].description.slice(0, 120)}` : ""}`).join("\n") || "No apps installed.";
  }
  if (act === "install") {
    const p = str(a.path).replace(/^\/vault\//, "");
    const res = await fetch(`/api/vault/file?path=${encodeURIComponent(p)}`);
    if (!res.ok) throw new Error(`There's no file at /vault/${p}.`);
    const r = await library.import(new File([await res.blob()], p.split("/").pop() || "app.xdc"));
    window.dispatchEvent(new Event("pdd-xdc-changed"));
    if (r.added.length) void workshopOf(charId, `installed ${r.added.map((x) => `${x.name} ${x.version}`).join(", ")} in Games & Apps.`, str(a.inspiration));
    return r.added.length ? `Installed ${r.added.map((x) => `${x.name} ${x.version}`).join(", ")}.` : r.duplicates ? "That exact version is already installed." : `Couldn't install: ${r.errors.join(" ")}`;
  }
  const key = str(a.app).toLowerCase();
  const matches = all.filter((p) => p.id === key || p.appKey === key || p.name.toLowerCase() === key || p.name.toLowerCase().includes(key));
  if (!matches.length) throw new Error(`No app called ${str(a.app)}. Use list.`);
  const prefs = s.appPrefs[`xdc:${matches[0].appKey}`] ?? {};
  const pkg = matches.find((p) => p.id === key) ?? matches.find((p) => p.id === prefs.version) ?? matches[0];
  const scope = prefs.separate ? `${pkg.appKey}@${pkg.id}` : pkg.appKey;
  if (act === "read") {
    const rows = await library.updates(scope, Number(a.since) || 0);
    return rows.length ? describeRows(rows, 30) : "No updates yet.";
  }
  if (act === "send") {
    const c = s.character(charId);
    const row = await sendUpdate(scope, aiAddr(charId, scope), c?.short ?? charId, { payload: a.payload ?? {}, ...(a.info ? { info: str(a.info) } : {}) });
    return `Sent as update #${row.serial}.`;
  }
  if (act === "open") {
    const room = s.roomCharacters().map((x) => x.id);
    s.set({ game: { kind: "xdc", slug: pkg.appKey, title: pkg.name, players: room.includes(charId) ? [charId] : [], pkgId: pkg.id, scope } });
    s.openApp("games");
    void workshopOf(charId, `opened ${pkg.name} ${pkg.version} in Games & Apps.`, str(a.inspiration));
    return `Opened ${pkg.name} ${pkg.version} for the person.`;
  }
  if (act === "files") return (await library.files(pkg.id)).join("\n");
  if (act === "source") return (await library.read(pkg.id, str(a.path, "index.html"))).slice(0, 15000);
  if (act === "export") {
    const res = await fetch(library.exportUrl(pkg.id));
    const bytes = new Uint8Array(await res.arrayBuffer());
    return `Saved to ${await saveToVault(`apps/${pkg.appKey}-${(pkg.version || "version").replace(/[^\w.-]+/g, "_")}.xdc`, bytes)}.`;
  }
  throw new Error(`Unknown apps action "${act}".`);
}
