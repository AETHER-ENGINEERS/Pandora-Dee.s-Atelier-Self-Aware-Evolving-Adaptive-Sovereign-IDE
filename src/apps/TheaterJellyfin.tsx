// The Theatre's Jellyfin shelf: connect once (on the desktop's own computer), then browse the server's libraries, shows
// and seasons, search, and play. Playing is the Theatre's own player (resume, queue, full screen); this only lists.

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ExternalLink, Film, Folder, FolderOpen, MoreHorizontal, Plug, RefreshCw, Unplug } from "lucide-react";
import { jfApi, jfImage, jfVideo, type JfItem, type JfStatus } from "../lib/jellyfin.ts";
import type { Video } from "../lib/theater.ts";
import { desk } from "../lib/store.ts";
import { openMenu, openMenuAt, type MenuItem } from "../ui/ContextMenu.tsx";
import { askText } from "../ui/Ask.tsx";
import { QUEUE_WHERE, WHERE_LABEL, type QueueWhere } from "../lib/queueOps.ts";

type Step = { id: string; name: string };

const ago = (at: number) => {
  const m = Math.max(1, Math.round((Date.now() - at) / 60000));
  return m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

/** A playlist shown by show: series and movies in the order they first appear in the playlist; a series opens to its
 *  seasons (when the playlist has more than one), a season to its episodes (still in playlist order). `path` is the
 *  group keys opened so far ("s:<series>", then "n:<season>"). */
export function groupView(items: JfItem[], path: string[]): JfItem[] {
  // episodes always group under their show; movies only when two or more of one collection (a film series) are here
  const films = new Map<string, number>();
  for (const i of items) if (i.kind === "Movie" && i.seriesId) films.set(i.seriesId, (films.get(i.seriesId) ?? 0) + 1);
  const eps = (i: JfItem) => Boolean(i.seriesId) && (i.kind !== "Movie" || (films.get(i.seriesId!) ?? 0) > 1);
  if (!path.length) {
    const out: JfItem[] = [];
    const tiles = new Map<string, JfItem>();
    for (const it of items) {
      if (!eps(it)) {
        out.push(it);
        continue;
      }
      const t = tiles.get(it.seriesId!);
      if (t) t.count = (t.count ?? 0) + 1;
      else {
        const tile: JfItem = { id: `g:s:${it.seriesId}`, jf: it.seriesId!, name: it.series || "Series", folder: true, kind: "Series", thumb: true, count: 1 };
        tiles.set(it.seriesId!, tile);
        out.push(tile);
      }
    }
    return out;
  }
  const mine = items.filter((i) => eps(i) && i.seriesId === path[0].slice(2));
  if (path.length === 1) {
    const seasons = new Map<string, JfItem>();
    for (const it of mine) {
      const k = it.seasonId ?? "";
      const t = seasons.get(k);
      if (t) t.count = (t.count ?? 0) + 1;
      else seasons.set(k, { id: `g:n:${k}`, jf: k, name: it.seasonName || (it.seasonNo != null ? `Season ${it.seasonNo}` : "Episodes"), folder: true, kind: "Season", thumb: Boolean(k), count: 1 });
    }
    // one season in this playlist: straight to its episodes
    if (seasons.size > 1) return [...seasons.values()];
    return mine;
  }
  return mine.filter((i) => (i.seasonId ?? "") === path[1].slice(2));
}

const shuffled = <T,>(list: T[]): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
};

export function JellyfinPanel({ q, onVideos, onPlay, onPlayList, onQueue }: { q: string; onVideos: (v: Video[]) => void; onPlay: (id: string) => void; onPlayList: (v: Video[]) => void; onQueue: (v: Video[], where: QueueWhere) => void }) {
  const [st, setSt] = useState<JfStatus | null>(null);
  const [error, setError] = useState("");
  const [trail, setTrail] = useState<Step[]>([]);
  const [items, setItems] = useState<JfItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState(0);
  // a playlist is shown by show and season (in the order it was made), unless switched back to the flat list
  const [playlist, setPlaylist] = useState(false);
  const [byShow, setByShow] = useState(true);
  const [gtrail, setGtrail] = useState<Step[]>([]);
  const found = useRef(0);
  // listings are kept by the desktop for a while; "Refresh" asks Jellyfin again
  const [tick, setTick] = useState(0);
  const fresh = useRef(false);
  const [savedAt, setSavedAt] = useState(0);
  // the playlists on the server, to add to (read once connected, and again after one changes)
  const [plists, setPlists] = useState<{ id: string; name: string }[]>([]);
  const loadLists = () => void jfApi.playlists().then((r) => setPlists(r.items), () => {});
  useEffect(() => {
    if (st?.connected) loadLists();
  }, [st?.connected]);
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
        const f = fresh.current;
        fresh.current = false;
        const asked = q.trim() ? jfApi.browse("", q.trim()) : at ? jfApi.browse(at, "", 0, f) : jfApi.views(f);
        asked.then(
          (r) => n === found.current && (setSavedAt((r as { savedAt?: number }).savedAt ?? 0), (r as { partial?: boolean }).partial && desk().say(`Jellyfin stopped answering part-way: only the first ${r.items.length} of the playlist loaded. Open the playlist again in a moment.`), setItems(r.items), setTotal((r as { total?: number }).total ?? r.items.length), setPlaylist(Boolean((r as { playlist?: boolean }).playlist)), setGtrail([]), setError(""), setBusy(false)),
          (e) => n === found.current && (setError(String(e instanceof Error ? e.message : e)), setItems([]), setTotal(0), setBusy(false)),
        );
      },
      q.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(t);
  }, [st?.connected, at, q, tick]);

  const grouped = playlist && byShow && !q.trim();
  const view = grouped ? groupView(items, gtrail.map((g) => g.id.slice(2))) : items;
  useEffect(() => onVideos(view.filter((i) => !i.folder).map(jfVideo)), [items, gtrail, grouped]); // eslint-disable-line react-hooks/exhaustive-deps

  const openTile = (it: JfItem) => (it.id.startsWith("g:") ? setGtrail([...gtrail, { id: it.id, name: it.name }]) : (setTrail([...(q.trim() ? [] : trail), { id: it.jf, name: it.name }]), setGtrail([])));
  const say = (e: unknown) => desk().say(e instanceof Error ? e.message : String(e));

  /** The videos a tile stands for: itself; a show or season group of the playlist (from the playlist it was read from);
   *  or, for a folder on the server, everything inside it (asked for gently and kept in the index). */
  const tileRaw = async (it: JfItem): Promise<JfItem[]> => {
    if (!it.folder) return [it];
    if (it.id.startsWith("g:")) {
      const key = it.id.slice(2);
      return items.filter((i) => (key.startsWith("s:") ? i.seriesId === key.slice(2) : (i.seasonId ?? "") === key.slice(2) && i.seriesId === gtrail[0]?.id.slice(4)));
    }
    return (await jfApi.expand(it.jf)).items.filter((i) => !i.folder);
  };
  /** Play now: the tile's videos, then on through the playlist as it was made (what follows it first, then what came
   *  before), so a season that ends doesn't end the playlist. */
  const playNow = (it: JfItem) =>
    void tileRaw(it).then((pick) => {
      if (!pick.length) return desk().say("There's nothing to play in that.");
      let rest: JfItem[] = [];
      if (playlist && it.id.startsWith("g:") || (playlist && !it.folder)) {
        const ids = new Set(pick.map((x) => x.id));
        const last = items.reduce((n, x, i) => (ids.has(x.id) ? i : n), -1);
        rest = [...items.slice(last + 1), ...items.slice(0, last + 1)].filter((x) => !ids.has(x.id) && !x.folder);
      }
      onPlayList([...pick, ...rest].map(jfVideo));
    }, say);
  const tileMenu = (it: JfItem): MenuItem[] => {
    const season = it.id.startsWith("g:n:") || it.kind === "Season";
    const noun = season ? "season" : it.kind === "BoxSet" ? "collection" : it.id.startsWith("g:") || it.kind === "Series" ? "series" : "folder";
    const out: MenuItem[] = [{ label: "Play now", run: () => playNow(it) }];
    if (it.folder) out.push({ label: "Shuffle", run: () => void tileRaw(it).then((p) => (p.length ? onPlayList(shuffled(p).map(jfVideo)) : desk().say("There's nothing to play in that.")), say) });
    out.push(
      { sep: true },
      ...QUEUE_WHERE.map((w): MenuItem => ({ label: WHERE_LABEL[w].replace("album", "season"), run: () => void tileRaw(it).then((p) => p.length && onQueue(p.map(jfVideo), w), say) })),
    );
    if (it.folder) {
      const sibs = view.filter((x) => x.folder);
      const at = sibs.findIndex((x) => x.id === it.id);
      out.push(
        { sep: true },
        { label: `Open this ${noun}`, run: () => openTile(it) },
        { label: `Open the next ${noun}`, disabled: at < 0 || at >= sibs.length - 1, run: () => openTile(sibs[at + 1]) },
        { label: `Open the previous ${noun}`, disabled: at <= 0, run: () => openTile(sibs[at - 1]) },
      );
    }
    {
      const add = (target: { id?: string; name?: string }, label: string) =>
        void tileRaw(it).then(async (p) => {
          if (!p.length) return desk().say("There's nothing to add in that.");
          const r = await jfApi.addToPlaylist({ ...target, ids: p.map((x) => x.jf) });
          desk().say(`${p.length} video${p.length === 1 ? "" : "s"} added to ${label} on Jellyfin.`);
          loadLists();
          if (at === r.id) (fresh.current = true), setTick((n) => n + 1);
        }, say);
      out.push(
        { sep: true },
        { heading: "Add to a Jellyfin playlist" },
        { label: "New playlist…", run: () => void askText("A new playlist on Jellyfin", it.name, { yes: "Make it" }).then((n) => n?.trim() && add({ name: n.trim() }, `“${n.trim()}”`)) },
        ...plists.slice(0, 20).map((pl): MenuItem => ({ label: pl.name, run: () => add({ id: pl.id }, `“${pl.name}”`) })),
      );
    }
    return out;
  };

  if (!st) return <p className="small muted" style={{ margin: 12 }}>{error || "Looking…"}</p>;
  if (!st.connected) return <Connect can={Boolean(st.canConnect)} done={setSt} />;

  return (
    <div className="theater-jf">
      <div className="theater-jf-bar">
        {(trail.length || gtrail.length) && !q.trim() ? (
          <button className="btn small ghost" onClick={() => (grouped && gtrail.length ? setGtrail(gtrail.slice(0, -1)) : setTrail(trail.slice(0, -1)))} aria-label="Back" title="Back">
            <ChevronLeft size={15} />
          </button>
        ) : null}
        <span className="theater-jf-path">
          <button className="btn small ghost" onClick={() => (setTrail([]), setGtrail([]))}>Jellyfin</button>
          {q.trim() ? <span className="faint small"> · results for “{q.trim()}”</span> : trail.map((t, i) => (
            <span key={t.id}>
              <span className="faint"> › </span>
              <button className="btn small ghost" onClick={() => (setTrail(trail.slice(0, i + 1)), setGtrail([]))}>{t.name}</button>
            </span>
          ))}
          {grouped
            ? gtrail.map((g, i) => (
                <span key={g.id}>
                  <span className="faint"> › </span>
                  <button className="btn small ghost" onClick={() => setGtrail(gtrail.slice(0, i + 1))}>{g.name}</button>
                </span>
              ))
            : null}
        </span>
        {playlist && !q.trim() ? (
          <button className={`btn small ghost${byShow ? " on" : ""}`} aria-pressed={byShow} onClick={() => (setByShow(!byShow), setGtrail([]))} title="Show this playlist as shows and seasons, in the order the playlist has them (or as a flat list of episodes)">
            Group by show
          </button>
        ) : null}
        {savedAt && !q.trim() ? <span className="faint small" title="This list is from the index the desktop keeps of your Jellyfin, so the server isn't asked again. Refresh reads it again.">saved {ago(savedAt)}</span> : null}
        <button className="btn small ghost" onClick={() => ((fresh.current = true), setTick(tick + 1))} title="Ask Jellyfin again" aria-label="Refresh from Jellyfin">
          <RefreshCw size={14} /> Refresh
        </button>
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
      {!busy && !view.length && !error ? <p className="small muted" style={{ margin: 12 }}>{q.trim() ? "Nothing found." : "Nothing in here."}</p> : null}
      <div className="theater-grid" style={{ padding: "0 12px 12px" }}>
        {view.map((it) => (
          <div key={it.id} className="theater-jf-tile">
          <button
            className={`theater-card${it.folder ? " theater-folder" : ""}`}
            onClick={() => (it.folder ? openTile(it) : onPlay(it.id))}
            onContextMenu={(e) => openMenu(e, tileMenu(it))}
            title={it.name}
          >
            <span className="theater-thumb">
              {it.thumb ? <img src={jfImage(it.jf)} alt="" loading="lazy" /> : it.folder ? <FolderOpen size={30} /> : <Film size={30} />}
              {!it.folder && it.seconds ? <span className="theater-len">{it.seconds >= 3600 ? `${Math.floor(it.seconds / 3600)}:${String(Math.floor((it.seconds % 3600) / 60)).padStart(2, "0")}:${String(it.seconds % 60).padStart(2, "0")}` : `${Math.floor(it.seconds / 60)}:${String(it.seconds % 60).padStart(2, "0")}`}</span> : null}
            </span>
            <span className="theater-name">
              {it.folder ? <Folder size={12} /> : null} {it.name}
              {it.year ? <span className="faint small"> · {it.year}</span> : null}
              {it.count ? <span className="faint small"> · {it.count} in the playlist</span> : null}
            </span>
          </button>
          {/* a visible way to the same menu for touch and controllers, where there's no right-click */}
          <button className="theater-jf-more" onClick={(e) => openMenuAt(e.currentTarget, tileMenu(it))} aria-label={`Options for ${it.name}`} title="Play, queue, add to a playlist…">
            <MoreHorizontal size={16} />
          </button>
          </div>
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
