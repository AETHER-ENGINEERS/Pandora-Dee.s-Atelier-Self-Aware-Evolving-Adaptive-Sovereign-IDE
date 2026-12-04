// Full screen for a player, with the mouse pointer (and the player's own bars) tucked away after a few quiet
// seconds, on any browser: the standard Fullscreen API where there is one, the older WebKit names where there
// isn't (Safari, older Edge and the Xbox's Edge). Any movement, touch, key or click brings them back.

import { useEffect, useState, type RefObject } from "react";

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

export const IDLE_MS = 3000;

const current = () => (document as FsDoc).fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

/** Whether this browser can put an element (not only a video) in full screen. */
export const canFullscreen = () => Boolean((document as FsDoc).fullscreenEnabled || (document as FsDoc).webkitFullscreenEnabled);

export function toggleFullscreen(el: HTMLElement | null) {
  if (!el) return;
  const d = document as FsDoc;
  if (current()) {
    void (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
    return;
  }
  const f = el as FsEl;
  const asked = f.requestFullscreen?.() ?? f.webkitRequestFullscreen?.();
  void Promise.resolve(asked).catch(() => {});
}

/** Whether `ref`'s element is the one in full screen, and (while it is) whether it's been quiet long enough to hide
 *  the pointer. The `quiet` flag is for the page to hide its bars; the pointer is hidden by the `.quiet` class. */
export function useFullscreenQuiet(ref: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false);
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const sync = () => setFull(Boolean(ref.current) && current() === ref.current);
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, [ref]);
  useEffect(() => {
    if (!full) {
      setQuiet(false);
      return;
    }
    let t = 0;
    const wake = () => {
      setQuiet(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setQuiet(true), IDLE_MS);
    };
    wake();
    // some browsers fire a mousemove when the pointer is hidden or the layout changes; only real movement counts
    let x = -1, y = -1;
    const move = (e: PointerEvent | MouseEvent) => {
      if (e.clientX === x && e.clientY === y) return;
      x = e.clientX;
      y = e.clientY;
      wake();
    };
    const names = ["pointermove", "mousemove"] as const;
    const others = ["pointerdown", "touchstart", "keydown", "wheel"] as const;
    names.forEach((n) => window.addEventListener(n, move as EventListener, { passive: true }));
    others.forEach((n) => window.addEventListener(n, wake, { passive: true }));
    return () => {
      window.clearTimeout(t);
      names.forEach((n) => window.removeEventListener(n, move as EventListener));
      others.forEach((n) => window.removeEventListener(n, wake));
    };
  }, [full]);
  return { full, quiet: full && quiet };
}
