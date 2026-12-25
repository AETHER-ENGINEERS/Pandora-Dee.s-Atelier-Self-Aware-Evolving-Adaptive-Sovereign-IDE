// Cutting a subject out of a plain background (a plant painted on white, a character on flat black): the background's
// colour is read from the image's corners, then cleared by growing inward from the edges through pixels close to it,
// so the same colour inside the subject (a white flower, dark hair) survives. The cut edge is softened by a pixel or
// two so it sits on any scene. No DOM here (cutout.test.ts); the page passes in a canvas's ImageData.

export type CutOptions = {
  /** How far a pixel's colour may be from the background's and still count as background (0–255, per channel). */
  tolerance?: number;
  /** How many pixels of soft edge to leave around the subject. */
  feather?: number;
};

/** The background's colour: the median of the four corners' small patches. */
export function backgroundOf(px: Uint8ClampedArray, w: number, h: number): [number, number, number] {
  const samples: [number, number, number][] = [];
  const patch = Math.max(2, Math.round(Math.min(w, h) / 40));
  for (const [cx, cy] of [[0, 0], [w - patch, 0], [0, h - patch], [w - patch, h - patch]]) {
    for (let y = cy; y < cy + patch; y++)
      for (let x = cx; x < cx + patch; x++) {
        const i = (y * w + x) * 4;
        samples.push([px[i], px[i + 1], px[i + 2]]);
      }
  }
  const mid = (k: 0 | 1 | 2) => samples.map((s) => s[k]).sort((a, b) => a - b)[samples.length >> 1];
  return [mid(0), mid(1), mid(2)];
}

/** Clear the background in place (its pixels' alpha becomes 0, the rim's partial). Returns how many pixels were cleared. */
export function cutOut(px: Uint8ClampedArray, w: number, h: number, opts: CutOptions = {}): number {
  const tol = opts.tolerance ?? 34;
  const feather = Math.max(0, Math.round(opts.feather ?? 2));
  const [br, bg, bb] = backgroundOf(px, w, h);
  const near = (i: number) => Math.abs(px[i] - br) <= tol && Math.abs(px[i + 1] - bg) <= tol && Math.abs(px[i + 2] - bb) <= tol;
  const clear = new Uint8Array(w * h);
  const stack: number[] = [];
  const seed = (x: number, y: number) => {
    const p = y * w + x;
    if (!clear[p] && near(p * 4)) {
      clear[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) (seed(x, 0), seed(x, h - 1));
  for (let y = 0; y < h; y++) (seed(0, y), seed(w - 1, y));
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p - x) / w;
    if (x > 0) seed(x - 1, y);
    if (x < w - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < h - 1) seed(x, y + 1);
  }
  let n = 0;
  for (let p = 0; p < w * h; p++) if (clear[p]) (px[p * 4 + 3] = 0, n++);
  // a soft rim: a kept pixel next to cleared ones fades by how close it is to them
  if (feather) {
    const dist = new Uint8Array(w * h).fill(255);
    for (let p = 0; p < w * h; p++) if (clear[p]) dist[p] = 0;
    for (let pass = 0; pass < feather; pass++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          if (dist[p] !== 255) continue;
          if ((x > 0 && dist[p - 1] === pass) || (x < w - 1 && dist[p + 1] === pass) || (y > 0 && dist[p - w] === pass) || (y < h - 1 && dist[p + w] === pass)) dist[p] = pass + 1;
        }
    for (let p = 0; p < w * h; p++) if (dist[p] > 0 && dist[p] <= feather) px[p * 4 + 3] = Math.round((px[p * 4 + 3] * dist[p]) / (feather + 1));
  }
  return n;
}
