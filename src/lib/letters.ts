// Opening Symbol Land Animation Studio at one of its pages, from elsewhere on the desktop (Games & Apps).
import { desk } from "./store.ts";

export type LettersTab = "studio" | "flip" | "room" | "anim" | "parts";
let tab: LettersTab = "room";
const listeners = new Set<(t: LettersTab) => void>();

export const lettersTab = () => tab;
export const onLettersTab = (fn: (t: LettersTab) => void) => (listeners.add(fn), () => void listeners.delete(fn));
export function openLetters(to: LettersTab) {
  tab = to;
  listeners.forEach((fn) => fn(to));
  desk().openApp("letters");
}
