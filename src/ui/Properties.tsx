import { useEffect, useState } from "react";
import { create } from "zustand";
import { fileApi, showOnDevice } from "../lib/explorer.ts";
import { copyText } from "../lib/clipboard.ts";
import { desk } from "../lib/store.ts";
import type { MenuItem } from "./ContextMenu.tsx";

/** Properties for a file or folder: where it really is on the desktop's disk, how big, when it changed, and where the
 *  desktop keeps its own data. Opened from the Theatre, Notes, Files and the Explorer. */

export type PropsTarget = {
  title?: string;
  /** a path on the desktop's disk (as the Explorer knows it) */
  abs?: string;
  /** a path inside the files folder (Notes, Files) */
  vault?: string;
  /** a song in the Music library (by its id) */
  music?: string;
  /** a Theatre shelf, or a show folder on it */
  shelf?: { shelf: string; rel?: string };
};

const useProps = create<{ t?: PropsTarget } | null>(() => null);
export const openProps = (t: PropsTarget) => useProps.setState({ t }, true);

type Where = { path: string | null; vault?: string; data?: string };
const same = (a: string, b: string) => a.replace(/[\\/]+/g, "/").toLowerCase() === b.replace(/[\\/]+/g, "/").toLowerCase();
const inside = (p: string, root: string) => {
  const a = p.replace(/[\\/]+/g, "/").toLowerCase();
  const b = root.replace(/[\\/]+/g, "/").toLowerCase().replace(/\/$/, "");
  return a === b || a.startsWith(`${b}/`);
};
const size = (n: number) => (n > 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} bytes`);
const when = (ms?: number) => (ms ? new Date(ms).toLocaleString() : undefined);
const call = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || `It answered ${r.status}.`);
  return j as T;
};

/** The real path on the desktop's disk for a target, or null when this device isn't the desktop's own computer. */
export async function resolveAbs(t: PropsTarget): Promise<string | null> {
  if (t.abs) return t.abs;
  if (t.music) return (await call<{ path?: string }>(`/api/music/info?id=${encodeURIComponent(t.music)}`)).path ?? null;
  if (t.vault !== undefined) return (await call<Where>(`/api/vault/where?path=${encodeURIComponent(t.vault)}`)).path;
  if (t.shelf) return (await call<Where>(`/api/theater/where?shelf=${encodeURIComponent(t.shelf.shelf)}&rel=${encodeURIComponent(t.shelf.rel ?? "")}`)).path;
  return null;
}

/** The place-related menu items every app offers the same way: Copy path, Show on this computer, Properties. */
export function placeItems(t: PropsTarget): MenuItem[] {
  const say = (e: unknown) => desk().say(e instanceof Error ? e.message : String(e));
  const with_ = (go: (p: string) => unknown) => () =>
    void resolveAbs(t).then((p) => (p ? void go(p) : desk().say("The exact place on disk is only shown on the computer the desktop runs on.")), say);
  return [
    { label: "Copy path", run: with_((p) => copyText(p)) },
    { label: "Show on this computer", run: with_((p) => showOnDevice(p)) },
    { label: "Properties…", run: () => openProps(t) },
  ];
}

export function PropertiesHost() {
  const open = useProps();
  const [rows, setRows] = useState<[string, string | undefined][]>([]);
  const [full, setFull] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const t = open?.t;

  useEffect(() => {
    setRows([]);
    setFull(null);
    setNote("");
    if (!t) return;
    let live = true;
    setBusy(true);
    void (async () => {
      try {
        // the files folder and data folder of this desktop (only told to the desktop's own computer)
        const base = await call<Where>(`/api/vault/where?path=`).catch(() => ({ path: null }) as Where);
        let path: string | null = t.abs ?? null;
        if (!path && t.vault !== undefined) path = (await call<Where>(`/api/vault/where?path=${encodeURIComponent(t.vault)}`)).path;
        if (!path && t.shelf) path = (await call<Where>(`/api/theater/where?shelf=${encodeURIComponent(t.shelf.shelf)}&rel=${encodeURIComponent(t.shelf.rel ?? "")}`)).path;
        if (!live) return;
        if (!path) {
          setNote("The exact place on disk is only shown on the computer the desktop runs on.");
          setRows([["Name", t.title], t.vault ? ["In the files folder", t.vault] : ["Shelf", t.shelf ? [t.shelf.shelf, t.shelf.rel].filter(Boolean).join(" › ") : undefined]]);
          return;
        }
        setFull(path);
        const st = await fileApi.stat(path).catch(() => null);
        if (!live) return;
        const where = path.replace(/[\\/][^\\/]*$/, "");
        const inVault = base.vault && inside(path, base.vault);
        setRows([
          ["Name", st?.name ?? t.title ?? path.split(/[\\/]/).pop()],
          ["Kind", st ? (st.dir ? "Folder" : st.ext ? `${st.ext.toUpperCase()} file` : "File") : undefined],
          ["Where", where],
          ["Full path", path],
          ["Size", st && !st.dir ? size(st.size) : undefined],
          ["Created", when(st?.ctime)],
          ["Changed", when(st?.mtime)],
          ["Kept in", inVault ? "This desktop's files folder (its own storage)" : "Outside the desktop's own folders (a place on this computer or network that it reads)"],
          ["Files folder", base.vault],
          ["Data folder", base.data],
        ]);
        if (!st) setNote("That isn't there any more, or it can't be read right now.");
      } catch (e) {
        if (live) setNote(e instanceof Error ? e.message : String(e));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [t]);

  if (!t) return null;
  const close = () => useProps.setState(null, true);
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog song-info" role="dialog" aria-modal="true" aria-label="Properties">
        <h2>{t.title || "Properties"}</h2>
        {busy ? <p className="small faint">Looking…</p> : null}
        {note ? <p className="small">{note}</p> : null}
        <dl className="props">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className={/path|where|folder|kept/i.test(k) && !/^Kept in$/.test(k) ? "mono small" : undefined}>{v}</dd>
              </div>
            ))}
        </dl>
        <div className="actions">
          {full ? (
            <>
              <button className="btn" onClick={() => void copyText(full)}>
                Copy the path
              </button>
              <button className="btn" onClick={() => void showOnDevice(full)} title="Opens it in this computer's own file manager (only works on the computer the desktop runs on)">
                Show on this computer
              </button>
            </>
          ) : null}
          <button className="btn primary" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export { same as samePath };
