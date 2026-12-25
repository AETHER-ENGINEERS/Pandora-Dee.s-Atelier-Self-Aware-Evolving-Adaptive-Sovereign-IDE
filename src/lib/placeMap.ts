// What's on the map of this SEASIDE: Home, who's here, its branches, its notes and its apps, and the lines between them.
// Pure, so it can be tested. How it settles into shape is lib/mapWeb.ts, how it's dressed is lib/mapLook.ts, and the
// window is src/apps/Map.tsx. It's drawn from what's there, so a new SEASIDE has a small map that grows with it.

export type SpotKind = "home" | "hub" | "person" | "branch" | "folder" | "leaf" | "app" | "start";
export type Side = "home" | "people" | "branches" | "notes" | "apps";

export type Spot = {
  /** Stable, so a look can place or name it: "home", "person:dee", "branch:<chat id>", "folder:Journal", "app:music". */
  id: string;
  kind: SpotKind;
  side: Side;
  label: string;
  hint: string;
  /** Something is happening there now. */
  live: boolean;
  /** You're there now. */
  here: boolean;
  /** How lately it was used: 1 just now, 0 a week ago or more. Places are dimmer the longer they rest, never hidden. */
  fresh: number;
  /** How much is there, for its size: 0 to 1. */
  weight: number;
  /** What opening it needs: a character, chat, note or app id. */
  target: string;
};
export type Line = { a: string; b: string; live: boolean };

export type MapInput = {
  now: number;
  people: { id: string; name: string }[];
  focus: string;
  /** Characters busy right now. */
  busy: string[];
  branches: { id: string; title: string; updated: number; count: number }[];
  chatId: string;
  /** Characters who have spoken in the open branch. */
  spoke: string[];
  files: { path: string; dir: boolean; mtime: number }[];
  /** Links between notes, where they're known. */
  links: [string, string][];
  /** The dock's apps and any that are open. */
  apps: { id: string; title: string; state: "open" | "away" | "closed"; front: boolean }[];
};

/** More than this and the web is a thicket: the notes changed longest ago stay in their folder, without a leaf of their own. */
export const MOST_LEAVES = 220;
const WEEK = 7 * 24 * 3600_000;
/** Apps that are for looking after the place; they gather round the workbench. */
const WORKBENCH = new Set(["settings", "keys", "connections", "sentry", "terminal", "studio", "files", "explorer", "pads"]);

export const freshness = (now: number, at: number) => (at > 0 ? Math.max(0, Math.min(1, 1 - (now - at) / WEEK)) : 0);
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const nameOf = (p: string) => (p.split("/").pop() ?? p).replace(/\.(md|markdown)$/i, "");

export function isLeaf(f: { path: string; dir: boolean }) {
  return !f.dir && /\.(md|markdown)$/i.test(f.path) && !f.path.split("/").some((p) => p.startsWith("."));
}

export function placeMap(m: MapInput): { spots: Spot[]; lines: Line[] } {
  const spots: Spot[] = [];
  const lines: Line[] = [];
  const has = new Set<string>();
  const add = (s: Omit<Spot, "live" | "here" | "fresh" | "weight" | "target"> & Partial<Spot>, to?: string) => {
    spots.push({ live: false, here: false, fresh: 0, weight: 0, target: "", ...s });
    has.add(s.id);
    if (to) lines.push({ a: to, b: s.id, live: Boolean(s.live) });
  };
  const busy = new Set(m.busy);
  add({ id: "home", kind: "home", side: "home", label: "Home", hint: "Back to the room", fresh: 1, weight: 1 });

  // ---- who's here
  if (m.people.length) add({ id: "hub:people", kind: "hub", side: "people", label: "People", hint: "Everyone here, and who else could be", fresh: 1, weight: 0.5 }, "home");
  for (const p of m.people) {
    const on = busy.has(p.id);
    add({ id: `person:${p.id}`, kind: "person", side: "people", label: p.name, hint: on ? `${p.name} is busy right now` : `Talk with ${p.name}`, target: p.id, live: on, here: p.id === m.focus, fresh: 1, weight: 0.6 }, "hub:people");
  }

  // ---- branches
  add({ id: "hub:branches", kind: "hub", side: "branches", label: "Branches", hint: "Your conversations", fresh: 1, weight: 0.5 }, "home");
  const most = Math.max(1, ...m.branches.map((b) => b.count));
  for (const b of m.branches) {
    const open = b.id === m.chatId;
    add({
      id: `branch:${b.id}`, kind: "branch", side: "branches", label: b.title, target: b.id, here: open, live: open && busy.size > 0,
      hint: `${b.title} (${many(b.count, "message")})${open ? ", open now" : ""}`, fresh: open ? 1 : freshness(m.now, b.updated), weight: Math.log1p(b.count) / Math.log1p(most),
    }, "hub:branches");
    if (open) for (const id of m.spoke) if (has.has(`person:${id}`)) lines.push({ a: `person:${id}`, b: `branch:${b.id}`, live: busy.has(id) });
  }

  // ---- notes: a folder for each top folder, and a leaf for each note
  const leaves = m.files.filter(isLeaf).sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path));
  add({ id: "hub:notes", kind: "hub", side: "notes", label: "Notes", hint: leaves.length ? `${many(leaves.length, "note")}` : "Nothing written yet. Start here.", fresh: leaves.length ? 1 : 0.6, weight: 0.5 }, "home");
  const folders = new Map<string, typeof leaves>();
  for (const f of leaves) {
    const top = f.path.includes("/") ? f.path.slice(0, f.path.indexOf("/")) : "";
    if (top) folders.set(top, [...(folders.get(top) ?? []), f]);
  }
  for (const [name, inside] of folders)
    add({ id: `folder:${name}`, kind: "folder", side: "notes", label: name, hint: `${name}: ${many(inside.length, "note")}`, target: inside[0].path, fresh: freshness(m.now, inside[0].mtime), weight: Math.log1p(inside.length) / Math.log1p(leaves.length) }, "hub:notes");
  for (const f of leaves.slice(0, MOST_LEAVES)) {
    const top = f.path.includes("/") ? `folder:${f.path.slice(0, f.path.indexOf("/"))}` : "hub:notes";
    add({ id: `leaf:${f.path}`, kind: "leaf", side: "notes", label: nameOf(f.path), hint: f.path, target: f.path, fresh: freshness(m.now, f.mtime) }, top);
  }
  const tied = new Set<string>();
  for (const [x, y] of m.links) {
    const [a, b] = x < y ? [x, y] : [y, x];
    if (a === b || tied.has(`${a}\n${b}`) || !has.has(`leaf:${a}`) || !has.has(`leaf:${b}`)) continue;
    tied.add(`${a}\n${b}`);
    lines.push({ a: `leaf:${a}`, b: `leaf:${b}`, live: false });
  }

  // ---- apps
  if (m.apps.some((a) => WORKBENCH.has(a.id))) add({ id: "hub:tools", kind: "hub", side: "apps", label: "Workbench", hint: "For looking after the place", fresh: 1, weight: 0.3 }, "home");
  for (const a of m.apps)
    add({
      id: `app:${a.id}`, kind: "app", side: "apps", label: a.title, target: a.id, here: a.front, weight: 0.3,
      fresh: a.state === "open" ? 1 : a.state === "away" ? 0.6 : 0.15, hint: a.state === "open" ? `${a.title}, open` : a.state === "away" ? `${a.title}, put away` : a.title,
    }, WORKBENCH.has(a.id) ? "hub:tools" : "home");

  // ---- a place nobody has lived in yet has one thing in it: a suitcase to unpack
  if (!leaves.length && m.branches.every((b) => !b.count)) add({ id: "start", kind: "start", side: "home", label: "Unpack", hint: "Just arrived? What this is and how to start.", target: "welcome", fresh: 1, weight: 0.8 }, "home");
  return { spots, lines };
}
