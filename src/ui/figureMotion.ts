// A character's figure moves the way her PNGtuber does in the Atelier (pandora-dee app/modules/pngtuber.js): from
// the bottom centre, she breathes (a slow, tiny swell), sways a little while idle and stands upright to speak, hops
// gently on each word and settles, and her mouth flaps open and shut while she talks instead of fading with the
// voice. Only the figure moves: the hook writes to the figure's own element, never the picture behind it.

import { useEffect, useRef } from "react";

/** Moves `fig` (the figure: attach it only to a cut-out, so a picture's background never moves) and shows `open`
 *  (the open-mouth picture, if any) while `speaking`; `mouth` is the voice's level, 0..1, whose rises count as words. */
export function useFigureMotion(speaking: boolean, mouth: number) {
  const fig = useRef<HTMLDivElement>(null);
  const open = useRef<HTMLImageElement>(null);
  const live = useRef({ speaking, mouth });
  live.current = { speaking, mouth };

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const m = { open: false, next: 0, hop: 0, lean: 0, level: 0 };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const el = fig.current;
      // per 60th of a second, as the Atelier counts its easing
      const k = last ? Math.min(4, (now - last) / 16.7) : 1;
      last = now;
      const { speaking: sp, mouth: lv } = live.current;
      if (sp) {
        // a word: the voice rising from quiet opens the mouth at once, with a hop
        const word = lv > 0.35 && m.level <= 0.35;
        if (word) {
          m.open = true;
          m.next = now + 90 + Math.random() * 70;
          m.hop = 1;
        } else if (now > m.next) {
          m.open = !m.open;
          m.next = now + (m.open ? 90 + Math.random() * 70 : 70 + Math.random() * 110);
          if (m.open) m.hop = Math.max(m.hop, 0.6);
        }
      } else m.open = false;
      m.level = lv;
      m.hop *= Math.pow(0.86, k);
      // idle: a slow sway; speaking: upright
      const gx = sp ? 0 : Math.sin(now / 5200) * 0.3;
      m.lean += (gx - m.lean) * (1 - Math.pow(1 - 0.06, k));
      const breathe = 1 + Math.sin(now / 1400) * 0.006;
      if (el) el.style.transform = `rotate(${(m.lean * 0.035).toFixed(4)}rad) scale(${breathe.toFixed(4)}) translateY(${(-m.hop * 6).toFixed(2)}px)`;
      if (open.current) open.current.style.opacity = m.open ? "1" : "0";
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return { fig, open };
}
