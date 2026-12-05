/** Toddler mode's own look: how the windows, bar, dock, text size and wallpaper switch are arranged. What's changed in
 *  toddler mode stays there; the grown-ups' arrangement is put by when it starts and comes back when it ends. Both are
 *  this device's own. Pure, so it can be tested without a page. */
export const LOOK_KEYS = ["wins", "zTop", "menuBar", "bar", "clock", "wallpaper", "fontSize", "uiScale", "dock"] as const;
export type SavedLook = Partial<Record<(typeof LOOK_KEYS)[number], unknown>> | null;

type State = Record<string, unknown> & { hostLook?: SavedLook; kidLook?: SavedLook };

const pick = (s: State): SavedLook => Object.fromEntries(LOOK_KEYS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));

/** What to set on the way into toddler mode. The first time, it starts out looking as the desktop did. */
export function enterKidLook(s: State) {
  return { ...(s.kidLook ?? {}), hostLook: pick(s), kidLook: s.kidLook ?? null };
}

/** What to set on the way out. With nothing put by (toddler mode started before this existed), the look stays. */
export function leaveKidLook(s: State) {
  if (!s.hostLook) return {};
  return { ...s.hostLook, hostLook: null, kidLook: pick(s) };
}
