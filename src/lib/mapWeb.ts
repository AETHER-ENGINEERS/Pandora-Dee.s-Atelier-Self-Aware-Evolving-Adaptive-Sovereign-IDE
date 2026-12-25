// How the map settles into shape: the way the Atelier's graph of leaves does. Places push apart, lines pull together, and
// everything leans gently towards the middle. Each side of the map has a direction of its own, and each place starts
// from a spot made from its name, so the same SEASIDE settles into the same shape every time and you learn your way.

import type { Line, Side, Spot } from "./placeMap.ts";

export type Knot = { id: string; x: number; y: number; vx: number; vy: number; r: number; /** Half the room it needs across, its name included. */ wide: number; side: Side; leaf: boolean; pinned: boolean };
/** Room for a name under a place. */
const NAME = 22;
export type Web = { knots: Knot[]; byId: Map<string, Knot>; ties: { a: Knot; b: Knot; len: number }[] };

/** Where each side leans, as a direction from Home (up is negative). */
const LEAN: Record<Side, [number, number]> = { home: [0, 0], people: [0, -1], branches: [-1, 0], notes: [1, 0], apps: [0, 1] };

/** A number from 0 to 1 that's always the same for the same name. */
export function seed(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** How big a place is drawn, as a radius. */
export function sizeOf(s: Spot): number {
  if (s.kind === "leaf") return 4;
  return { home: 46, hub: 30, person: 25, start: 34, app: 23, branch: 15 + 10 * s.weight, folder: 16 + 9 * s.weight }[s.kind];
}

/** The web for these places. Ones that were there before stay where they are. */
export function weave(spots: Spot[], lines: Line[], pins: Record<string, { x?: number; y?: number }> = {}, was?: Web): Web {
  const byId = new Map<string, Knot>();
  const knots = spots.map((s) => {
    const old = was?.byId.get(s.id);
    const [lx, ly] = LEAN[s.side];
    const turn = seed(s.id) * Math.PI * 2;
    const out = s.kind === "home" ? 0 : s.kind === "hub" || s.kind === "app" ? 150 : s.kind === "leaf" ? 330 : 240;
    const pin = Object.prototype.hasOwnProperty.call(pins, s.id) ? pins[s.id] : undefined;
    const held = pin?.x !== undefined && pin.y !== undefined;
    const k: Knot = {
      id: s.id, side: s.side, leaf: s.kind === "leaf", r: sizeOf(s), wide: s.kind === "leaf" ? 4 : Math.max(sizeOf(s), Math.min(68, s.label.length * 3.5)) + 5, vx: 0, vy: 0, pinned: held || s.kind === "home",
      x: held ? pin.x! : (old?.x ?? lx * out + Math.cos(turn) * out * 0.5),
      y: held ? pin.y! : (old?.y ?? ly * out + Math.sin(turn) * out * 0.5),
    };
    if (s.kind === "home" && !held) (k.x = 0), (k.y = 0);
    byId.set(s.id, k);
    return k;
  });
  const ties = lines.flatMap((l) => {
    const a = byId.get(l.a);
    const b = byId.get(l.b);
    // linked notes and who-spoke-where lines are long and loose, so they bend the shape without folding it up
    return a && b ? [{ a, b, len: a.r + b.r + (a.leaf || b.leaf ? (a.leaf && b.leaf ? 60 : 26) : a.side === b.side || a.id === "home" ? 62 : 190) }] : [];
  });
  return { knots, byId, ties };
}

/** One step. `heat` goes from 1 to 0 as it settles; a knot being dragged is left where the hand is. */
export function step(web: Web, heat: number, held?: Knot | null) {
  const { knots, ties } = web;
  for (let i = 0; i < knots.length; i++) {
    const a = knots[i];
    for (let j = i + 1; j < knots.length; j++) {
      const b = knots[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 > 90000) continue;
      if (d2 < 1) (dx = seed(a.id) - 0.5), (dy = seed(b.id) - 0.5), (d2 = 1);
      const d = Math.sqrt(d2);
      if (!a.leaf && !b.leaf) {
        // two places and their names never share the same room: they part by the shorter way out
        const ox = a.wide + b.wide - Math.abs(a.x - b.x);
        const oy = a.r + b.r + NAME - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          const out = Math.min(ox, oy) * 0.14;
          if (ox < oy) (a.vx += Math.sign(dx || 1) * out), (b.vx -= Math.sign(dx || 1) * out);
          else (a.vy += Math.sign(dy || 1) * out), (b.vy -= Math.sign(dy || 1) * out);
        }
      }
      const need = a.leaf && b.leaf ? 15 : a.r + b.r + 12;
      // a gentle push from afar, and a firm one when they'd touch
      const f = (((a.leaf ? 0.35 : 1) * (b.leaf ? 0.35 : 1) * 2200) / d2 + (d < need ? (need - d) * 0.16 : 0)) * heat;
      dx = (dx / d) * f;
      dy = (dy / d) * f;
      a.vx += dx;
      a.vy += dy;
      b.vx -= dx;
      b.vy -= dy;
    }
  }
  for (const { a, b, len } of ties) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const f = ((d - len) * 0.035 * heat) / d;
    a.vx += dx * f;
    a.vy += dy * f;
    b.vx -= dx * f;
    b.vy -= dy * f;
  }
  for (const k of knots) {
    if (k.pinned || k === held) {
      k.vx = k.vy = 0;
      continue;
    }
    const [lx, ly] = LEAN[k.side];
    k.vx = (k.vx + (lx * 400 - k.x) * 0.004 * heat) * 0.8;
    k.vy = (k.vy + (ly * 190 - k.y) * 0.007 * heat) * 0.8;
    k.x += Math.max(-18, Math.min(18, k.vx));
    k.y += Math.max(-18, Math.min(18, k.vy));
  }
}

/** Settle it before it's seen, so the map opens as a place and not as an explosion. */
export function settle(web: Web, steps = 320) {
  for (let i = 0; i < steps; i++) step(web, 1 - (i / steps) * 0.92);
  return web;
}

export type View = { x: number; y: number; k: number };
/** The view that shows all of it, with room for the names, and the whole of the picture behind it when there's one. */
export function fitView(web: Web, w: number, h: number, picture?: { w: number; h: number }): View {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (picture) (x0 = -picture.w / 2), (x1 = picture.w / 2), (y0 = -picture.h / 2), (y1 = picture.h / 2);
  for (const k of web.knots) {
    x0 = Math.min(x0, k.x - k.wide - 8);
    x1 = Math.max(x1, k.x + k.wide + 8);
    y0 = Math.min(y0, k.y - k.r - 12);
    y1 = Math.max(y1, k.y + k.r + (k.leaf ? 8 : NAME + 6));
  }
  if (!(x1 > x0)) return { x: 0, y: 0, k: 1 };
  return { x: -(x0 + x1) / 2, y: -(y0 + y1) / 2, k: Math.max(0.3, Math.min(1.5, w / (x1 - x0), h / (y1 - y0))) };
}

/** The place under a point of the map, if there's one. */
export function at(web: Web, x: number, y: number, reach = 6): Knot | null {
  let best: Knot | null = null;
  let near = Infinity;
  for (const k of web.knots) {
    const d = Math.hypot(k.x - x, k.y - y) - k.r;
    if (d < reach && d < near) (near = d), (best = k);
  }
  return best;
}
