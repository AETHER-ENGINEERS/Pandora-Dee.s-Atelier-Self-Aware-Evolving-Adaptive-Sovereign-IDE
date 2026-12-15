// Keeping watch over Pandora's Atelier (server/watch.mjs): once a minute the desktop asks how the Atelier's beats are
// going, and says anything new once: on the desktop, and as a system notification when this browser allows them.
// The device holding the heart says it, so several open devices don't all chime at once.

import { desk } from "./store.ts";
import { holdsHeart } from "./heart.ts";

const SEEN = "pdd-atelier-watch-seen";
let timer = 0;

function seen(): string[] {
  try {
    const l = JSON.parse(localStorage.getItem(SEEN) ?? "[]") as string[];
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}

export async function checkAtelier() {
  if (!holdsHeart()) return;
  let alerts: { id: string; text: string }[] = [];
  try {
    const r = await fetch("/api/watch/status");
    if (!r.ok) return;
    alerts = ((await r.json()) as { alerts?: { id: string; text: string }[] }).alerts ?? [];
  } catch {
    return;
  }
  const old = seen();
  const fresh = alerts.filter((a) => !old.includes(a.id));
  if (!fresh.length) return;
  for (const a of fresh) {
    desk().notice(a.text);
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Pandora's Atelier", { body: a.text });
    } catch {
      /* notifications not available here */
    }
  }
  try {
    localStorage.setItem(SEEN, JSON.stringify([...old, ...fresh.map((a) => a.id)].slice(-50)));
  } catch {
    /* it may say it again */
  }
}

export function startAtelierWatch() {
  if (timer) return;
  timer = window.setInterval(() => void checkAtelier(), 60_000);
  window.setTimeout(() => void checkAtelier(), 15_000);
}
