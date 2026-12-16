// The shared media folder, the page's side (server/mediaShare.mjs, /api/media-share): one folder for pictures,
// music and video, on the Mac (an SMB share), on this PC (a Windows share), or served by SEASIDE itself at /media/. Made pictures are saved there as well as in the
// vault (Pictures/Made/<album>); made songs are copied in by the server. Settings: src/apps/MediaShareSettings.tsx.

export type ShareMode = "off" | "mac" | "pc" | "seaside";
export type ShareStatus = {
  mode: ShareMode;
  path: string;
  open: boolean;
  writable: boolean;
  kinds: { name: string; path: string; there: boolean }[];
  macSteps: string[];
  pcCommand: string;
  /** SEASIDE serving it: may other devices change files (add, rename, delete in Pictures, Music, Videos)? */
  writes: boolean;
  /** SEASIDE serving it: the addresses other devices open (http://<address>:<port>/media/). */
  served: string[];
};

async function answer<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || `The desktop answered ${r.status}.`);
  return j as T;
}

export const shareStatus = () => fetch("/api/media-share").then((r) => answer<ShareStatus>(r));
export const setShare = (mode: ShareMode, path: string, writes = false) =>
  fetch("/api/media-share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, path, writes }) }).then((r) => answer<ShareStatus>(r));

/** Save a made file into the shared folder too (Pictures/Made/…). Quietly does nothing when it's off. */
export async function copyToShare(rel: string, b: Blob): Promise<void> {
  await fetch(`/api/media-share/file?path=${encodeURIComponent(rel)}`, { method: "PUT", body: b }).catch(() => undefined);
}
