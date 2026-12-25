// How a SEASIDE dresses its map. With no look, the map is plain. To dress it, put a Map/look.json in the vault:
//
//   { "name": "Our islands", "picture": "Pictures/our-map.png",
//     "colours": { "home": "#ffd28a", "people": "#8fb4ff" },
//     "places": { "person:dee": { "x": 820, "y": 140, "name": "The shrine", "picture": "Pictures/shrine.png" },
//                 "home": { "x": 500, "y": 300 } } }
//
// Places are named by their ids (lib/placeMap.ts). Positions run 0 to 1000 across and 0 to 640 down, the size the
// picture behind the map is laid out at; a place with a position stays there, and the rest settle around it. Pictures of
// places look best on a black background, which the map sees through. Everything is optional, and a look only moves,
// names, colours and pictures: what's on the map, and what opening it does, stays the same.

import { artFor } from "./appArt.ts";
import type { Side, Spot } from "./placeMap.ts";

export const LOOK_FILE = "Map/look.json";
export const FIELD = { w: 1000, h: 640 };
const SIDES: Side[] = ["home", "people", "branches", "notes", "apps"];
export type PlaceLook = { x?: number; y?: number; name?: string; picture?: string };
export type MapLook = {
  name: string;
  /** A picture in the vault, behind the map. */
  picture: string;
  colours: Partial<Record<Side, string>>;
  places: Record<string, PlaceLook>;
};

const word = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** A picture of this vault's own, never an address somewhere else. */
function ownPicture(v: unknown): string {
  const path = word(v, 400).replace(/\\/g, "/").replace(/^\/+/, "");
  return /\.(png|jpe?g|webp|gif|avif)$/i.test(path) && !path.includes(":") && !path.split("/").includes("..") ? path : "";
}

/** A look from its file. Anything that isn't right is left out, so a typo never costs someone their map. */
export function parseLook(text: string): MapLook | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const within = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : undefined);
  const look: MapLook = { name: word(j.name, 60), picture: ownPicture(j.picture), colours: {}, places: {} };
  for (const s of SIDES) {
    const c = word(obj(j.colours)[s], 9);
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) look.colours[s] = c;
  }
  for (const [id, v] of Object.entries(obj(j.places)).slice(0, 500)) {
    const p = obj(v);
    const at: PlaceLook = {};
    const x = within(p.x, FIELD.w);
    const y = within(p.y, FIELD.h);
    // a place is pinned by both, so half a position is no position
    if (x !== undefined && y !== undefined) (at.x = x), (at.y = y);
    if (word(p.name, 60)) at.name = word(p.name, 60);
    if (ownPicture(p.picture)) at.picture = ownPicture(p.picture);
    if (Object.keys(at).length) look.places[id] = at;
  }
  return look;
}

const placeOf = (look: MapLook | null, id: string) => (look && Object.prototype.hasOwnProperty.call(look.places, id) ? look.places[id] : undefined);

/** The places under the names this look gives them. */
export function dress(spots: Spot[], look: MapLook | null): Spot[] {
  if (!look) return spots;
  return spots.map((s) => (placeOf(look, s.id)?.name ? { ...s, label: placeOf(look, s.id)!.name! } : s));
}

/** Where this look pins places, with the middle of the field as 0, 0 (what lib/mapWeb.ts works in). */
export function pinsOf(look: MapLook | null): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  for (const [id, p] of Object.entries(look?.places ?? {})) if (p.x !== undefined && p.y !== undefined) out[id] = { x: p.x - FIELD.w / 2, y: p.y - FIELD.h / 2 };
  return out;
}

/** Which of the pictures SEASIDE comes with (lib/appArt.ts) each place wears. An app wears its own. */
const ART_OF: Record<string, string> = { home: "home", start: "suitcase", "hub:people": "people", "hub:branches": "branch", "hub:notes": "notes", "hub:tools": "tools" };

/** The picture for a place: this look's own, else the one that comes with SEASIDE, else none. */
export function artOf(s: Spot, look: MapLook | null): string {
  const own = placeOf(look, s.id)?.picture;
  if (own) return `/api/vault/file?path=${encodeURIComponent(own)}`;
  const name = ART_OF[s.id] ?? (s.kind === "app" ? s.target : s.kind === "branch" ? "bud" : s.kind === "folder" ? "bundle" : "");
  return artFor(name);
}
