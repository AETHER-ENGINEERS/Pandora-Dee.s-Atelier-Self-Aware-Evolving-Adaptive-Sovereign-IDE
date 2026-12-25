// The Map's web: lines and leaves drawn on a canvas, and the larger places as buttons over it, so they can be reached by
// keyboard too. Nothing is drawn while nothing moves, so a map left open costs nothing.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Maximize2, MessagesSquare, NotebookPen } from "lucide-react";
import { useDesk, type AppId } from "../lib/store.ts";
import { artOf, FIELD, pinsOf, type MapLook } from "../lib/mapLook.ts";
import { at, fitView, settle, sizeOf, step, weave, type Knot, type View, type Web } from "../lib/mapWeb.ts";
import type { Line, Side, Spot } from "../lib/placeMap.ts";
import { CharAvatar } from "../ui/common.tsx";
import { ICONS } from "../ui/desktopApi.tsx";

const COLOURS: Record<Side, string> = { home: "#ffcf87", people: "#f3a9c4", branches: "#5fd6c4", notes: "#5fe0a0", apps: "#b9a4ff" };
export const colourOf = (side: Side, look: MapLook | null) => look?.colours[side] ?? COLOURS[side];
const FONT = '12px "Chakra Petch", system-ui, sans-serif';

/** What a place looks like: its picture, a character's own face, or an icon. */
export function Mark({ s, look, size }: { s: Spot; look: MapLook | null; size: number }) {
  const c = useDesk((d) => (s.kind === "person" ? d.character(s.target) : undefined));
  const art = artOf(s, look);
  const [missing, setMissing] = useState("");
  if (art && missing !== art) return <img className="map-art" src={art} alt="" draggable={false} onError={() => setMissing(art)} />;
  if (c) return <CharAvatar c={c} size={size} />;
  const px = Math.round(size * 0.42);
  return <span className="map-disc">{s.kind === "app" ? ICONS[s.target as AppId](px) : s.side === "notes" ? <NotebookPen size={px} /> : <MessagesSquare size={px} />}</span>;
}

export function WebView({ spots, lines, look, onPick }: { spots: Spot[]; lines: Line[]; look: MapLook | null; onPick: (s: Spot) => void }) {
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLImageElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const web = useRef<Web | null>(null);
  const view = useRef<View | null>(null);
  /** Once you've moved the view yourself it stays where you put it, until "Show all". */
  const moved = useRef(false);
  const heat = useRef(0);
  const hot = useRef<string | null>(null);
  const held = useRef<Knot | null>(null);
  const wake = useRef(() => {});
  const [tip, setTip] = useState("");
  const byId = useMemo(() => new Map(spots.map((s) => [s.id, s])), [spots]);
  // the shape changes when a place or a line comes or goes, not each time one lights up
  const shape = useMemo(() => [...spots.map((s) => s.id), ...lines.map((l) => `${l.a}>${l.b}`)].join("\n"), [spots, lines]);

  useEffect(() => {
    const was = web.current ?? undefined;
    const next = weave(spots, lines, pinsOf(look), was);
    // the first time it's settled before it's seen; after that, a place that joins finds its own room
    if (!was) settle(next);
    else heat.current = 0.5;
    web.current = next;
    if (!moved.current) view.current = null;
    wake.current();
  }, [shape, look]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const cv = canvas.current!;
    const box = field.current!;
    const g = cv.getContext("2d")!;
    const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const flowing = !quiet && lines.some((l) => l.live);
    let raf = 0;
    let w = 0;
    let h = 0;
    const draw = (now: number) => {
      raf = 0;
      const net = web.current;
      if (!net || !w || !h) return;
      if (heat.current > 0.01 || held.current) {
        step(net, Math.max(heat.current, held.current ? 0.35 : 0), held.current);
        heat.current *= 0.975;
        if (!moved.current) view.current = null;
      }
      const v = (view.current ??= fitView(net, w, h, look?.picture ? FIELD : undefined));
      const X = (x: number) => w / 2 + (x + v.x) * v.k;
      const Y = (y: number) => h / 2 + (y + v.y) * v.k;
      if (back.current) back.current.style.transform = `translate(${X(-FIELD.w / 2)}px, ${Y(-FIELD.h / 2)}px) scale(${v.k})`;
      g.clearRect(0, 0, w, h);
      const pick = hot.current;
      const near = new Set<string>();
      if (pick) for (const l of lines) if (l.a === pick) near.add(l.b); else if (l.b === pick) near.add(l.a);

      for (const l of lines) {
        const a = net.byId.get(l.a);
        const b = net.byId.get(l.b);
        if (!a || !b) continue;
        const on = pick === l.a || pick === l.b;
        const ax = X(a.x), ay = Y(a.y), bx = X(b.x), by = Y(b.y);
        // each line bows a little, always the same way, so the web looks grown and not ruled
        const bow = (l.b.length % 2 ? 0.1 : -0.1) * (b.leaf ? 0.6 : 1);
        const mx = (ax + bx) / 2 - (by - ay) * bow, my = (ay + by) / 2 + (bx - ax) * bow;
        const tint = colourOf(byId.get(l.b)?.side ?? "apps", look);
        g.strokeStyle = tint;
        g.globalAlpha = on ? 0.9 : l.live ? 0.8 : pick ? 0.12 : b.leaf ? 0.22 : 0.18 + 0.3 * (byId.get(l.b)?.fresh ?? 0);
        g.lineWidth = (on || l.live ? 2 : b.leaf ? 0.8 : 1.3) * Math.max(0.7, Math.min(1.5, v.k));
        g.beginPath();
        g.moveTo(ax, ay);
        g.quadraticCurveTo(mx, my, bx, by);
        g.stroke();
        if (!l.live || quiet) continue;
        // where something is happening, sparks run along the line
        for (const off of [0, 0.5]) {
          const t = (now / 1800 + off) % 1;
          const u = 1 - t;
          g.globalAlpha = Math.sin(t * Math.PI);
          g.fillStyle = "#fff";
          g.shadowColor = tint;
          g.shadowBlur = 12;
          g.beginPath();
          g.arc(u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by, 2.4, 0, 6.283);
          g.fill();
          g.shadowBlur = 0;
        }
      }

      // names of leaves that have been written, so none is written over another
      const written: [number, number, number][] = [];
      for (const k of net.knots) {
        const s = byId.get(k.id);
        if (!s) continue;
        const lit = k.id === pick || near.has(k.id);
        if (!k.leaf) {
          const el = els.current.get(k.id);
          if (!el) continue;
          el.style.transform = `translate(${X(k.x)}px, ${Y(k.y)}px) scale(${Math.max(0.5, v.k)})`;
          el.style.setProperty("--away", pick && !lit ? "0.45" : "1");
          continue;
        }
        g.globalAlpha = lit ? 1 : pick ? 0.25 : 0.35 + 0.6 * s.fresh;
        g.fillStyle = g.shadowColor = colourOf("notes", look);
        g.shadowBlur = lit ? 14 : 5 * s.fresh;
        g.beginPath();
        g.arc(X(k.x), Y(k.y), (lit ? 5.5 : 2.6 + 1.6 * s.fresh) * Math.max(0.75, Math.min(1.7, v.k)), 0, 6.283);
        g.fill();
        g.shadowBlur = 0;
        // a leaf says its name when you point at it, or come close
        if (k.id === pick || (!pick && v.k > 1.7) || (lit && near.size < 24)) {
          const name = s.label.length > 30 ? `${s.label.slice(0, 29)}…` : s.label;
          g.font = FONT;
          const half = g.measureText(name).width / 2 + 4;
          const nx = X(k.x), ny = Y(k.y) + 18;
          if (k.id !== pick && written.some(([x, y, r]) => Math.abs(x - nx) < r + half && Math.abs(y - ny) < 15)) continue;
          written.push([nx, ny, half]);
          g.textAlign = "center";
          g.fillText(name, nx, ny);
        }
      }
      g.globalAlpha = 1;
      if (heat.current > 0.01 || held.current || flowing) raf = requestAnimationFrame(draw);
    };
    wake.current = () => void (raf ||= requestAnimationFrame(draw));
    const ro = new ResizeObserver(() => {
      w = box.clientWidth;
      h = box.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!moved.current) view.current = null;
      wake.current();
    });
    ro.observe(box);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [lines, byId, look]);

  // ---------- hands: drag the map or a place, pinch, scroll, pick ----------
  const points = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; far: number; pinch?: { d: number; k: number } } | null>(null);
  const toMap = (e: { clientX: number; clientY: number }) => {
    const r = field.current!.getBoundingClientRect();
    const v = view.current ?? { x: 0, y: 0, k: 1 };
    return { x: (e.clientX - r.left - r.width / 2) / v.k - v.x, y: (e.clientY - r.top - r.height / 2) / v.k - v.y };
  };
  const under = (e: { clientX: number; clientY: number }) => {
    const p = toMap(e);
    return web.current ? at(web.current, p.x, p.y, 7 / (view.current?.k ?? 1)) : null;
  };
  const point = (id: string | null) => {
    if (hot.current === id) return;
    hot.current = id;
    setTip(id ? (byId.get(id)?.hint ?? "") : "");
    if (field.current) field.current.style.cursor = id ? "pointer" : "";
    wake.current();
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size === 2) {
      const [a, b] = [...points.current.values()];
      held.current = null;
      drag.current = { x: 0, y: 0, far: 99, pinch: { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: view.current?.k ?? 1 } };
      return;
    }
    held.current = under(e);
    drag.current = { x: e.clientX, y: e.clientY, far: 0 };
    point(held.current?.id ?? null);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const v = view.current;
    const was = points.current.get(e.pointerId);
    if (!d || !v || !was) return point(under(e)?.id ?? null);
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (d.pinch) {
      const [a, b] = [...points.current.values()];
      if (b) v.k = Math.max(0.25, Math.min(4, (d.pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / d.pinch.d));
    } else {
      d.far = Math.max(d.far, Math.hypot(e.clientX - d.x, e.clientY - d.y));
      if (d.far < 6) return;
      if (held.current) {
        const to = toMap(e);
        held.current.x = to.x;
        held.current.y = to.y;
        heat.current = Math.max(heat.current, 0.3);
      } else {
        v.x += (e.clientX - was.x) / v.k;
        v.y += (e.clientY - was.y) / v.k;
      }
    }
    moved.current = true;
    wake.current();
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const s = held.current ? byId.get(held.current.id) : undefined;
    points.current.delete(e.pointerId);
    held.current = null;
    if (!points.current.size) drag.current = null;
    wake.current();
    if (e.type === "pointerup" && d && d.far < 6 && s) {
      point(null);
      onPick(s);
    } else point(e.pointerType === "mouse" ? (under(e)?.id ?? null) : null);
  };
  useEffect(() => {
    const box = field.current!;
    const wheel = (e: WheelEvent) => {
      const v = view.current;
      if (!v) return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2;
      const py = e.clientY - r.top - r.height / 2;
      const k = Math.max(0.25, Math.min(4, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      // what's under the pointer stays under it
      v.x += px / k - px / v.k;
      v.y += py / k - py / v.k;
      v.k = k;
      moved.current = true;
      wake.current();
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, []);
  const showAll = () => {
    view.current = null;
    moved.current = false;
    heat.current = 0.5;
    point(null);
    wake.current();
  };

  return (
    <div className="map-field" ref={field} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => !drag.current && point(null)}>
      {look?.picture ? <img className="map-back" ref={back} src={`/api/vault/file?path=${encodeURIComponent(look.picture)}`} alt="" draggable={false} onLoad={() => wake.current()} /> : null}
      {/* sized here and not in the stylesheet: a canvas left to its own size grows its own box, without end */}
      <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} aria-hidden />
      {spots
        .filter((s) => s.kind !== "leaf")
        .map((s) => (
          <button
            key={s.id}
            ref={(el) => void (el ? els.current.set(s.id, el) : els.current.delete(s.id))}
            className={`map-spot ${s.kind}${s.live ? " live" : ""}${s.here ? " here" : ""}`}
            style={{ "--spot": colourOf(s.side, look), "--fresh": s.fresh, "--size": `${Math.round(sizeOf(s) * 2)}px` } as CSSProperties}
            // the field handles pointers, so a place can be dragged; this is the keyboard's way in
            onClick={() => onPick(s)}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && point(s.id)}
            onBlur={() => point(null)}
            aria-label={`${s.label}. ${s.hint}`}
            aria-current={s.here || undefined}
          >
            <span className="face">
              <Mark s={s} look={look} size={Math.round(sizeOf(s) * 2)} />
            </span>
            <span className="name">{s.label}</span>
          </button>
        ))}
      <div className="map-tip small" aria-hidden>
        {tip || "Drag to move, scroll to zoom, pick a place to go there"}
      </div>
      <button className="icon-btn map-all" data-tip="Show all of it" aria-label="Show all of the map" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={showAll}>
        <Maximize2 size={15} />
      </button>
    </div>
  );
}
