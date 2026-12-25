// An app's icon: its painted picture, or the line icon when pictures are turned off or an app has none.
import { useState, type ReactNode } from "react";
import { useDesk, type AppId } from "../lib/store.ts";
import { artFor } from "../lib/appArt.ts";
import { ICONS } from "./desktopApi.tsx";

/** `size` is the line icon's; `art` is the picture's, which needs more room to be read. */
export function AppIcon({ id, size, art = size * 1.9, line }: { id: string; size: number; art?: number; line?: ReactNode }) {
  const painted = useDesk((s) => s.dock.painted !== false);
  const [missing, setMissing] = useState(false);
  const src = painted && !missing ? artFor(id) : "";
  if (src)
    return (
      <span className="app-art" style={{ width: Math.round(art * 0.75), height: Math.round(art * 0.75) }}>
        <img src={src} alt="" draggable={false} onError={() => setMissing(true)} />
      </span>
    );
  return <>{line ?? (id in ICONS ? ICONS[id as AppId](size) : null)}</>;
}
