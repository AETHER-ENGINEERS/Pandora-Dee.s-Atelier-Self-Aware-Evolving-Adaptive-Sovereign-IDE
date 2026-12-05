// The Theatre's Jellyfin shelf: connect once (on the desktop's own computer), then browse the server's libraries, shows
// and seasons, search, and play. Playing is the Theatre's own player (resume, queue, full screen); this only lists.

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ExternalLink, Film, Folder, FolderOpen, Plug, Unplug } from "lucide-react";
import { jfApi, jfImage, jfVideo, type JfItem, type JfStatus } from "../lib/jellyfin.ts";
import type { Video } from "../lib/theater.ts";

type Step = { id: string; name: string };

export function JellyfinPanel({ q, onVideos, onPlay }: { q: string; onVideos: (v: Video[]) => void; onPlay: (id: string) => void }) {
  const [st, setSt] = useState<JfStatus | null>(null);
  const [error, setError] = useState("");
  const [trail, setTrail] = useState<Step[]>([]);
  const [items, setItems] = useState<JfItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState(0);
  const found = useRef(0);
  const more = () => {
    const n = found.current;
    setBusy(true);
    void jfApi.browse(trail.at(-1)?.id ?? "", q.trim(), items.length).then(
      (r) => n === found.current && (setItems((old) => [...old, ...r.items.filter((x) => !old.some((y) => y.id === x.id))]), setBusy(false)),
      (e) => n === found.current && (setError(String(e instanceof Error ? e.message : e)), setBusy(false)),
    );
  };

  const look = () => void jfApi.status().then(setSt, (e) => setError(String(e instanceof Error ? e.message : e)));
  useEffect(look, []);

  // what's in the place we're at, or what a search finds (a moment after typing stops)
  const at = trail.at(-1)?.id ?? "";
  useEffect(() => {
    if (!st?.connected) return;
    const n = ++found.current;
    setBusy(true);
    const t = window.setTimeout(
      () => {
        const asked = q.trim() ? jfApi.browse("", q.trim()) : at ? jfApi.browse(at) : jfApi.views();
        asked.then(
          (r) => n === found.current && (setItems(r.items), setTotal((r as { total?: number }).total ?? r.items.length), setError(""), setBusy(false)),
          (e) => n === found.current && (setError(String(e instanceof Error ? e.message : e)), setItems([]), setTotal(0), setBusy(false)),
        );
      },
      q.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(t);
  }, [st?.connected, at, q]);

  useEffect(() => onVideos(items.filter((i) => !i.folder).map(jfVideo)), [items]);

  if (!st) return <p className="small muted" style={{ margin: 12 }}>{error || "Looking…"}</p>;
  if (!st.connected) return <Connect can={Boolean(st.canConnect)} done={setSt} />;

  return (
    <div className="theater-jf">
      <div className="theater-jf-bar">
        {trail.length && !q.trim() ? (
          <button className="btn small ghost" onClick={() => setTrail(trail.slice(0, -1))} aria-label="Back" title="Back">
            <ChevronLeft size={15} />
          </button>
        ) : null}
        <span className="theater-jf-path">
          <button className="btn small ghost" onClick={() => setTrail([])}>Jellyfin</button>
          {q.trim() ? <span className="faint small"> · results for “{q.trim()}”</span> : trail.map((t, i) => (
            <span key={t.id}>
              <span className="faint"> › </span>
              <button className="btn small ghost" onClick={() => setTrail(trail.slice(0, i + 1))}>{t.name}</button>
            </span>
          ))}
        </span>
        <span className="faint small">{st.user} on {st.url}</span>
        {st.url ? (
          <a className="btn small ghost" href={st.url} target="_blank" rel="noopener noreferrer" title="Open Jellyfin's own page (playlists, settings…)">
            <ExternalLink size={14} /> Open Jellyfin
          </a>
        ) : null}
        {st.canConnect ? (
          <button className="btn small ghost" onClick={() => void jfApi.logout().then(setSt, (e) => setError(String(e instanceof Error ? e.message : e)))} title="Sign out of Jellyfin here">
            <Unplug size={14} /> Disconnect
          </button>
        ) : null}
      </div>
      {error ? <p className="small" style={{ margin: "6px 12px", color: "var(--danger, #e66)" }}>{error}</p> : null}
      {busy && !items.length ? <p className="small muted" style={{ margin: 12 }}>Asking Jellyfin…</p> : null}
      {!busy && !items.length && !error ? <p className="small muted" style={{ margin: 12 }}>{q.trim() ? "Nothing found." : "Nothing in here."}</p> : null}
      <div className="theater-grid" style={{ padding: "0 12px 12px" }}>
        {items.map((it) => (
          <button
            key={it.id}
            className={`theater-card${it.folder ? " theater-folder" : ""}`}
            onClick={() => (it.folder ? (setTrail([...(q.trim() ? [] : trail), { id: it.jf, name: it.name }]), q.trim() && void 0) : onPlay(it.id))}
            title={it.name}
          >
            <span className="theater-thumb">
              {it.thumb ? <img src={jfImage(it.jf)} alt="" loading="lazy" /> : it.folder ? <FolderOpen size={30} /> : <Film size={30} />}
              {!it.folder && it.seconds ? <span className="theater-len">{it.seconds >= 3600 ? `${Math.floor(it.seconds / 3600)}:${String(Math.floor((it.seconds % 3600) / 60)).padStart(2, "0")}:${String(it.seconds % 60).padStart(2, "0")}` : `${Math.floor(it.seconds / 60)}:${String(it.seconds % 60).padStart(2, "0")}`}</span> : null}
            </span>
            <span className="theater-name">
              {it.folder ? <Folder size={12} /> : null} {it.name}
              {it.year ? <span className="faint small"> · {it.year}</span> : null}
            </span>
          </button>
        ))}
      </div>
      {items.length < total ? (
        <div style={{ padding: "0 12px 16px", textAlign: "center" }}>
          <button className="btn" disabled={busy} onClick={more}>
            {busy ? "Asking Jellyfin…" : `Show more (${total - items.length} left)`}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Connect({ can, done }: { can: boolean; done: (s: JfStatus) => void }) {
  const [url, setUrl] = useState("");
  const [user, setUser] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!can)
    return (
      <div className="theater-jf-connect">
        <h3><Plug size={16} /> Jellyfin isn't connected</h3>
        <p className="small muted">It's connected on the desktop's own computer: open the Theatre there, and its Jellyfin shelf will be here too.</p>
      </div>
    );
  const go = () => {
    setBusy(true);
    setError("");
    void jfApi.login(url, user, pw).then(
      (s) => (setPw(""), done(s)),
      (e) => (setError(String(e instanceof Error ? e.message : e)), setBusy(false)),
    );
  };
  return (
    <form className="theater-jf-connect" onSubmit={(e) => (e.preventDefault(), go())}>
      <h3><Plug size={16} /> Connect Jellyfin</h3>
      <p className="small muted">Your Jellyfin server's address and your own user name and password there. The password is used once to sign in and isn't kept; this desktop keeps only the sign-in it's given, and plays the videos through itself.</p>
      <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Server address, e.g. http://192.168.1.20:8096" aria-label="Server address" autoComplete="off" />
      <input className="input" value={user} onChange={(e) => setUser(e.target.value)} placeholder="User name" aria-label="Jellyfin user name" autoComplete="off" />
      <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password (leave empty if the user has none)" aria-label="Jellyfin password" autoComplete="off" />
      {error ? <p className="small" style={{ color: "var(--danger, #e66)" }}>{error}</p> : null}
      <button className="btn primary" type="submit" disabled={busy || !url.trim() || !user.trim()}>{busy ? "Connecting…" : "Connect"}</button>
    </form>
  );
}
