// Zooming and moving round a drawing area: buttons in its corner, the mouse wheel, a hand to drag with and, where the
// page wants it, two fingers. The page's own touches keep working, since it reads where its canvas is on screen.
window.Zoom = function (stage, el, opts = {}) {
  let s = 1, x = 0, y = 0, hand = false, grab = null, two = null;
  const fingers = new Map();
  const place = () => { el.style.transform = `translate(${x}px, ${y}px) scale(${s})`; };
  const zoom = (k, cx, cy) => {
    const r = stage.getBoundingClientRect(), px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const n = Math.max(0.5, Math.min(8, s * k));
    x = px - (px - x) * (n / s); y = py - (py - y) * (n / s); s = n; place();
  };
  const fit = () => { s = 1; x = y = 0; place(); };
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;right:8px;bottom:8px;display:flex;gap:5px;z-index:4";
  const button = (t, label, fn) => { const b = document.createElement("button"); b.textContent = t; b.title = label; b.setAttribute("aria-label", label); b.style.cssText = "min-width:40px;min-height:40px;opacity:.9"; b.onclick = fn; box.append(b); return b; };
  const h = button("✋", "Drag to move round the picture", () => { hand = !hand; h.classList.toggle("on", hand); });
  button("－", "Zoom out", () => zoom(1 / 1.35)); button("＋", "Zoom in", () => zoom(1.35)); button("⤢", "Fit", fit);
  box.addEventListener("pointerdown", (e) => e.stopPropagation());
  stage.append(box);
  stage.style.overflow = "hidden";
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
  stage.addEventListener("pointerdown", (e) => {
    if (box.contains(e.target)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (opts.pinch && fingers.size === 2) { const [a, b] = [...fingers.values()]; two = { far: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; opts.onPinch?.(); return stop(e); }
    if (hand || e.button === 1) { grab = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); stop(e); }
  }, true);
  stage.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (two && fingers.size >= 2) {
      const [a, b] = [...fingers.values()], far = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      x += mx - two.mx; y += my - two.my; zoom(far / two.far, mx, my); two = { far, mx, my }; return stop(e);
    }
    if (grab) { x += e.clientX - grab[0]; y += e.clientY - grab[1]; grab = [e.clientX, e.clientY]; place(); stop(e); }
  }, true);
  const up = (e) => { fingers.delete(e.pointerId); if (two) { if (!fingers.size) two = null; return stop(e); } if (grab) { grab = null; stop(e); } };
  stage.addEventListener("pointerup", up, true);
  stage.addEventListener("pointercancel", up, true);
  stage.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  return { fit, zoom };
};
