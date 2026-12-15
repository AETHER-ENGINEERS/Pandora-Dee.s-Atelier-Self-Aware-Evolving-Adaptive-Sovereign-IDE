// Games & Apps: the apps tool, and the Workshop log of what residents made.

import { desk } from "../store.ts";
import { saveToVault } from "../messengers.ts";
import { aiAddr, describeRows, library, sendUpdate, type SavedGame } from "../xdc.ts";
import { type Tool, str, obj } from "./shared.ts";

export const APPS: Tool = {
  name: "apps",
  description:
    "The Vector apps (webxdc) in Games & Apps. list: installed apps and versions. games (app): the app's saved games, each by name (without app: every saved game). read (app, game, since): an app's shared updates, in its usual game or a saved one. send (app, game, payload): post an update in the app's own protocol (read its updates or source first). open (app, game): open it for the person. files / source (app, path): look inside. install (path): install a .xdc saved under /vault. export (app): save the chosen version as a .xdc under /vault/apps.",
  parameters: obj(
    {
      action: { type: "string", description: "list, games, read, send, open, files, source, install or export" },
      app: { type: "string", description: "App name, or a version id" },
      game: { type: "string", description: "read / send / open: a saved game's name from games (leave out for the app's usual game)" },
      since: { type: "number", description: "read: start after this serial (0 = from the beginning), 30 at a time; leave out for the latest 30" },
      match: { type: "string", description: "read: only updates containing this text (e.g. \"move\")" },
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
  // saved games: a game's records are kept under its own name (scope), which needn't name its app ("chess-1")
  const when = (at: number) => new Date(at).toISOString().slice(0, 16).replace("T", " ");
  const nameOfApp = (k: string) => all.find((p) => p.appKey === k)?.name ?? k;
  const appOfGame = (g: SavedGame) => g.app ?? all.find((p) => g.scope === p.appKey || g.scope.startsWith(`${p.appKey}@`))?.appKey ?? null;
  const gameLine = (g: SavedGame) => `${g.scope}: ${g.updates} update${g.updates === 1 ? "" : "s"}, last ${when(g.at)}`;
  if (act === "games" && !str(a.app).trim()) {
    const saved = await library.games();
    return saved.length ? saved.map((g) => `${gameLine(g)} · ${appOfGame(g) ? nameOfApp(appOfGame(g)!) : "app not recorded"}`).join("\n") : "No saved games yet.";
  }
  const key = str(a.app).toLowerCase();
  const matches = all.filter((p) => p.id === key || p.appKey === key || p.name.toLowerCase() === key || p.name.toLowerCase().includes(key));
  if (!matches.length) throw new Error(`No app called ${str(a.app)}. Use list.`);
  const prefs = s.appPrefs[`xdc:${matches[0].appKey}`] ?? {};
  const pkg = matches.find((p) => p.id === key) ?? matches.find((p) => p.id === prefs.version) ?? matches[0];
  const usual = prefs.separate ? `${pkg.appKey}@${pkg.id}` : pkg.appKey;
  if (act === "games") {
    const saved = await library.games();
    const its = saved.filter((g) => appOfGame(g) === pkg.appKey);
    const unknown = saved.filter((g) => !appOfGame(g));
    return (
      `${pkg.name}'s saved games${its.length ? `:\n${its.map((g) => `${gameLine(g)}${g.scope === usual ? " (its usual game)" : ""}`).join("\n")}` : ": none recorded."}` +
      (unknown.length ? `\nSaved games whose app isn't recorded (one may be this app's; read it to see):\n${unknown.slice(0, 15).map(gameLine).join("\n")}` : "")
    );
  }
  const asked = str(a.game).trim();
  if (asked && act !== "open" && !(await library.games()).some((g) => g.scope === asked)) throw new Error(`No saved game called ${asked}. Use games (app) to see them.`);
  const scope = asked || usual;
  if (act === "read") {
    // a long game reads in pages: the latest 30, or the 30 after `since` in order; `match` keeps only updates whose
    // content has that text (Dee, 2026-12-07: chess-1's last 30 were all sync handshakes, its moves out of reach)
    const paging = a.since !== undefined && a.since !== null && String(a.since).trim() !== "";
    const since = Number(a.since) || 0;
    const match = str(a.match).trim().toLowerCase();
    const all = await library.updates(scope, since);
    const rows = match ? all.filter((r) => JSON.stringify(r.update).toLowerCase().includes(match)) : all;
    if (!rows.length) return all.length ? `No updates matching "${str(a.match)}"${since ? ` after #${since}` : ""}.` : since ? `No updates after #${since}.` : "No updates yet.";
    const page = paging ? rows.slice(0, 30) : rows.slice(-30);
    const first = page[0].serial, last = page[page.length - 1].serial;
    const head = `${scope}: ${rows.length} update${rows.length === 1 ? "" : "s"}${match ? ` matching "${str(a.match)}"` : ""}${since ? ` after #${since}` : ""}; showing #${first}–#${last}.`;
    const more = paging
      ? rows.length > 30 ? `\nMore: read again with since ${last}.` : ""
      : rows.length > 30 ? `\nEarlier ones: read with since 0 to start from the beginning (or since a serial before #${first}).` : "";
    return `${head}\n${describeRows(page, 30)}${more}`;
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
