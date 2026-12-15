// The Theatre's side list: where it is (SideCtx), an item, and a section that opens and closes. Used by src/apps/Theater.tsx.

import { createContext, useContext } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { openMenu, type MenuItem } from "../../ui/ContextMenu.tsx";

type Side = { shelf: string; where: string; virtual: boolean; go: (id: string, rel?: string) => void; openSecs: Set<string>; toggleSec: (k: string) => void };
export const SideCtx = createContext<Side>({ shelf: "", where: "", virtual: false, go: () => {}, openSecs: new Set(), toggleSec: () => {} });

export function Item({ id, rel = "", label, icon, n, depth = 0, menu, title }: { id: string; rel?: string; label: string; icon?: React.ReactNode; n?: number; depth?: number; menu?: () => MenuItem[]; title?: string }) {
  const { shelf, where, virtual, go } = useContext(SideCtx);
return (
  <button
    className={`item${shelf === id && (rel ? where === rel : !where || !virtual) ? " on" : ""}`}
    style={depth ? { paddingLeft: 8 + depth * 14 } : undefined}
    onClick={() => go(id, rel)}
    onContextMenu={menu ? (e) => openMenu(e, menu()) : undefined}
    title={title ?? label}
  >
    {icon} <span className="grow theater-side-name">{label}</span>
    {n ? <span className="faint small">{n}</span> : null}
  </button>
);
}
export function Sec({ k, title, icon, add, children, depth = 0 }: { k: string; title: string; icon?: React.ReactNode; add?: { label: string; run: (e: React.MouseEvent) => void }; children: React.ReactNode; depth?: number }) {
  const { openSecs, toggleSec } = useContext(SideCtx);
return (
  <>
    <div className="theater-sec" style={depth ? { paddingLeft: 4 + depth * 14 } : undefined}>
      <button className="theater-sec-head" onClick={() => toggleSec(k)} aria-expanded={openSecs.has(k)}>
        {openSecs.has(k) ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {icon} <span className="theater-side-name">{title}</span>
      </button>
      {add ? (
        <button className="icon-btn" onClick={add.run} title={add.label} aria-label={add.label}>
          <Plus size={13} />
        </button>
      ) : null}
    </div>
    {openSecs.has(k) ? children : null}
  </>
);
}
