// The parts of Draw Things' canvas question that need no page (for tests): telling Draw Things from Automatic1111.
// The rest is in src/lib/canvasHold.ts.

/** Draw Things' answer to /sdapi/v1/options carries its own settings (seed_mode, num_frames…); Automatic1111's doesn't. */
export const looksLikeDrawThings = (options: unknown): boolean =>
  !!options && typeof options === "object" && ("seed_mode" in options || "num_frames" in options || "tea_cache" in options);
