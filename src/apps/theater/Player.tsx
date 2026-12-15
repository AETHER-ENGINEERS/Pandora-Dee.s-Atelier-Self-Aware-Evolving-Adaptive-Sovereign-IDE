// The Theatre's player: playing a video with its controls, subtitles, seeking reach and the queue. Used by src/apps/Theater.tsx.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minimize, Download, Copy, ExternalLink, FolderInput, MoreHorizontal, Pencil, Star, Trash2, X } from "lucide-react";
import { desk } from "../../lib/store.ts";
import { downloadToDevice, fileApi } from "../../lib/explorer.ts";
import { leftOff, patchVideo, refreshLibrary, rememberPosition, sizeText, theaterApi, videoUrl, type Playlist, type Video } from "../../lib/theater.ts";
import { openMenuAt, type MenuItem } from "../../ui/ContextMenu.tsx";
import { askText } from "../../ui/Ask.tsx";
import { copyText } from "../../lib/clipboard.ts";
import { placeItems } from "../../ui/Properties.tsx";
import { jfApi, jfSubtitle, pickSub, readSubPref, saveShift, saveSubPref, savedShift, soundPlays, type JfInfo } from "../../lib/jellyfin.ts";
import { canFullscreen, toggleFullscreen, useFullscreenQuiet } from "../../lib/idleCursor.ts";
import { addToPlaylistItems } from "./videoMenus.tsx";
import { YouTubePlayer } from "./YouTubePlayer.tsx";

export function Player({
  v,
  list,
  repeat,
  playlists,
  toddler,
  mayPlaylist,
  mayMove,
  mayRemove,
  shelves,
  onPick,
  onClose,
}: {
  v: Video;
  list: Video[];
  repeat: boolean;
  playlists: Playlist[];
  toddler: boolean;
  /** what toddler mode allows for this video (always true outside it) */
  mayPlaylist: boolean;
  mayMove: boolean;
  mayRemove: boolean;
  shelves: string[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const vid = useRef<HTMLVideoElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  // a Jellyfin file this browser can't play as it is is asked for again as an MP4 it can
  const [converted, setConverted] = useState<string | null>(null);
  // Jellyfin: quality, sound track and subtitles picked in the bar. `at` is where a remade stream starts (seconds).
  // `audio`: null = let the app decide (a track this browser can't play is remade as AAC), -1 = as it is, else a track.
  // `sub`: null = as last time (on or off, and the same language), -1 = off, else a track. `shift` is remembered per video.
  type Pick = { id: string; kbps: number; audio: number | null; sub: number | null; at: number | null; shift: number };
  const fresh = (id: string): Pick => ({ id, kbps: 0, audio: null, sub: null, at: null, shift: savedShift(id) });
  const [pick, setPick] = useState<Pick>(() => fresh(""));
  const [shiftText, setShiftText] = useState("0");
  const [timing, setTiming] = useState(false);
  const [reachMax, setReachMax] = useState(30);
  const [cur, setCur] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [jfInfo, setJfInfo] = useState<{ id: string; info: JfInfo } | null>(null);
  const o: Pick = pick.id === v.id ? pick : fresh(v.id);
  const jfNow = jfInfo?.id === v.id ? jfInfo.info : null;
  const autoAudio = (() => {
    const d = jfNow?.audio.find((a) => a.isDefault) ?? jfNow?.audio[0];
    return d && !soundPlays(d.codec) ? d.index : null;
  })();
  const audioNow = o.audio === null ? autoAudio : o.audio === -1 ? null : o.audio;
  const subNow = o.sub === null ? (jfNow ? pickSub(jfNow.subs, readSubPref()) : -1) : o.sub;
  const transcoding = Boolean(v.jf) && (converted === v.id || o.kbps > 0 || audioNow !== null);
  // a made-as-it-goes stream can't be jumped around in, so it starts where we want to be
  const startAt = useMemo(() => (transcoding ? Math.floor(o.at ?? leftOff(v.id) ?? 0) : 0), [v.id, transcoding, o.kbps, audioNow, o.at]);
  const src = videoUrl(v, converted === v.id, { kbps: o.kbps, audio: audioNow, start: startAt });
  useEffect(() => {
    setJfInfo(null);
    setShiftText(String(savedShift(v.id)));
    setScrub(null);
    setTiming(false);
    if (!v.jf) return;
    let live = true;
    void jfApi.info(v.jf).then((info) => live && setJfInfo({ id: v.id, info }), () => {});
    return () => {
      live = false;
    };
  }, [v.id, v.jf]);
  // the slider reaches as far as asked, and always far enough for the offset it's at
  const reach = REACHES.find((r) => r.max === reachMax && r.max >= Math.abs(o.shift)) ?? REACHES.find((r) => r.max >= Math.abs(o.shift)) ?? REACHES[REACHES.length - 1];
  const setShift = (n: number, text?: string) => {
    const s = Math.round(n * 1000) / 1000;
    setShiftText(text ?? String(s));
    saveShift(v.id, s);
    setPick({ ...o, id: v.id, shift: s });
  };
  const chooseSub = (n: number) => {
    setPick({ ...o, id: v.id, sub: n });
    saveSubPref(n < 0 ? null : (jfNow?.subs.find((x) => x.index === n)?.label ?? ""));
  };
  // Subtitles are drawn here, not by the browser: only what is showing at this moment (moved by the offset) is on
  // screen, so paused and changing the offset never leaves earlier lines piled up.
  const subBox = useRef<HTMLDivElement>(null);
  const shown = useRef("");
  const paint = () => {
    const el = vid.current;
    const box = subBox.current;
    if (!el || !box) return;
    const cues = subNow >= 0 ? el.textTracks[0]?.cues : null;
    const act: VTTCue[] = [];
    if (cues) {
      const t = el.currentTime + o.shift;
      for (let k = 0; k < cues.length; k++) {
        const c = cues[k] as VTTCue;
        if (c.startTime <= t && t < c.endTime) act.push(c);
      }
    }
    const key = act.map((c) => `${c.startTime}|${c.endTime}|${c.text.length}`).join("~");
    if (key === shown.current) return;
    shown.current = key;
    box.replaceChildren(
      ...act.map((c) => {
        const d = document.createElement("div");
        d.className = "theater-sub";
        d.appendChild(c.getCueAsHTML());
        return d;
      }),
    );
  };
  const paintNow = useRef(paint);
  paintNow.current = paint;
  useEffect(() => {
    if (!v.jf) return;
    let raf = 0;
    const tick = () => {
      paintNow.current();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v.jf, src]);
  // the track is kept hidden (loaded, not drawn by the browser); a moment later its lines are there to draw
  useEffect(() => {
    shown.current = "";
    const el = vid.current;
    if (!v.jf || !el || subNow < 0) return paintNow.current();
    const hide = () => {
      const tr = el.textTracks[0];
      if (tr) tr.mode = "hidden";
      return tr;
    };
    hide();
    let tries = 0;
    const wait = setInterval(() => {
      const tr = hide();
      if (tr?.cues?.length || ++tries > 40) clearInterval(wait);
      paintNow.current();
    }, 250);
    return () => clearInterval(wait);
  }, [v.jf, subNow, startAt, src]);
  const { full, quiet } = useFullscreenQuiet(stage);
  const i = list.findIndex((x) => x.id === v.id);
  const prev = i > 0 ? list[i - 1] : null;
  // at the end of a playlist on repeat, back to its first
  const next = i >= 0 && i < list.length - 1 ? list[i + 1] : repeat && list.length > 1 ? list[0] : null;

  // carry on from where it was left on this device, and remember as it plays
  useEffect(() => {
    const el = vid.current;
    if (!el) return;
    const from = transcoding ? 0 : (o.at ?? leftOff(v.id));
    const start = () => {
      if (from && el.duration && from < el.duration - 8) el.currentTime = from;
      void el.play().catch(() => {});
    };
    el.addEventListener("loadedmetadata", start, { once: true });
    const save = () => rememberPosition(v.id, startAt + el.currentTime, transcoding ? v.seconds : el.duration || v.seconds);
    const t = setInterval(save, 4000);
    // a made-as-it-goes stream only seeks within what has arrived: past that, ask for a fresh one from there
    const seek = () => {
      if (!transcoding) return;
      const at = el.currentTime;
      for (let k = 0; k < el.buffered.length; k++) if (at >= el.buffered.start(k) - 0.5 && at <= el.buffered.end(k) + 0.5) return;
      setPick({ ...o, id: v.id, at: startAt + at });
    };
    el.addEventListener("seeking", seek);
    const tickTime = () => setCur(startAt + el.currentTime);
    el.addEventListener("timeupdate", tickTime);
    return () => {
      el.removeEventListener("timeupdate", tickTime);
      clearInterval(t);
      save();
      el.removeEventListener("loadedmetadata", start);
      el.removeEventListener("seeking", seek);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.id, v.seconds, src]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement && !(document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement) onClose();
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(input|textarea|select)$/i.test((e.target as HTMLElement)?.tagName ?? "")) toggleFullscreen(stage.current);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const fav = async () => {
    try {
      patchVideo(v.id, { fav: (await theaterApi.fav(v.id, !v.fav)).fav });
    } catch (e) {
      desk().say(e instanceof Error ? e.message : String(e));
    }
  };

  const menu = (): MenuItem[] => {
    const said = (e: unknown) => desk().say(e instanceof Error ? e.message : String(e));
    if (v.link)
      return [
        { label: "Open on YouTube", icon: <ExternalLink size={14} />, run: () => void window.open(v.path, "_blank", "noopener") },
        { label: "Copy the link", icon: <Copy size={14} />, run: () => void copyText(v.path) },
        ...(mayPlaylist ? addToPlaylistItems(v, playlists) : []),
        ...(toddler
          ? []
          : [
              { heading: "Move to shelf" } as MenuItem,
              ...["", ...shelves].filter((s) => s !== v.shelf).map((s): MenuItem => ({ label: s || "Videos (no shelf)", icon: <FolderInput size={14} />, run: () => void theaterApi.move(v.path, s).then(() => (desk().say(`Moved to ${s || "Videos"}.`), refreshLibrary()), said) })),
              { sep: true } as MenuItem,
              { label: "Take it out of the Theatre", icon: <Trash2 size={14} />, danger: true, run: () => (onClose(), void theaterApi.dropLink(v.id).then(() => refreshLibrary(), said)) } as MenuItem,
            ]),
      ];
    const items: MenuItem[] = [{ label: "Save a copy to this device", icon: <Download size={14} />, run: () => downloadToDevice(v.path) }, ...(v.device ? [] : placeItems({ abs: v.path, title: v.name }))];
    if (v.device) return items;
    if (toddler && !mayMove && !mayRemove) return [...items, ...(mayPlaylist ? addToPlaylistItems(v, playlists) : [])];
    // a watched folder's video stays as it is there: no renaming, moving or deleting from here
    if (v.watched) return [...items, ...addToPlaylistItems(v, playlists)];
    const act = (fn: () => Promise<unknown>, said: string) => async () => {
      try {
        await fn();
        desk().say(said);
        await refreshLibrary();
      } catch (e) {
        desk().say(e instanceof Error ? e.message : String(e));
      }
    };
    return [
      ...items,
      ...(mayPlaylist ? addToPlaylistItems(v, playlists) : []),
      ...(mayMove ? [{ sep: true } as MenuItem,
      {
        label: "Rename…",
        icon: <Pencil size={14} />,
        run: async () => {
          const name = await askText("Rename", v.name, { yes: "Rename" });
          if (name?.trim() && name.trim() !== v.name) void act(() => fileApi.rename(v.path, `${name.trim()}.${v.ext}`), `Renamed to ${name.trim()}.`)();
        },
      },
      { heading: "Move to shelf" } as MenuItem,
      ...(toddler ? shelves : ["", ...shelves])
        .filter((s) => s !== v.shelf)
        .map((s): MenuItem => ({ label: s || "Videos (no shelf)", icon: <FolderInput size={14} />, run: () => void act(() => theaterApi.move(v.path, s), `Moved to ${s || "Videos"}.`)() })),
      ] : []),
      ...(mayRemove ? [{ sep: true } as MenuItem,
      {
        label: "Move to the trash",
        icon: <Trash2 size={14} />,
        danger: true,
        run: () => {
          onClose();
          void act(() => fileApi.trash(v.path), `${v.name} went to the trash (Explorer › Trash puts it back).`)();
        },
      } as MenuItem] : []),
    ];
  };

  return (
    <div ref={stage} className={`theater-player${quiet ? " quiet" : ""}`} role="dialog" aria-label={v.name}>
      <div className="theater-bar">
        <button className="btn ghost" onClick={onClose} aria-label="Back to the videos" title="Back (Esc)">
          <X size={18} />
        </button>
        <span className="theater-title" title={v.name}>
          {v.name}
          {v.shelf ? <span className="faint small"> · {v.shelf}</span> : null}
        </span>
        {v.device || v.jf ? null : (
          <button className={`btn ghost${v.fav ? " on" : ""}`} onClick={() => void fav()} aria-pressed={v.fav} aria-label={v.fav ? "Not a favourite" : "Favourite"} title="Favourite">
          <Star size={18} fill={v.fav ? "currentColor" : "none"} />
        </button>
        )}
        {v.jf ? (
          <span className="theater-jf-opts">
            {jfNow && jfNow.subs.length ? (
              <select className="input" value={subNow} aria-label="Subtitles" title={jfNow.pictureSubs ? `${jfNow.pictureSubs} picture-based subtitle track(s) can't be shown here. On or off is remembered for the next video.` : "Subtitles (on or off is remembered for the next video)"} onChange={(e) => chooseSub(Number(e.target.value))}>
                <option value={-1}>Subtitles off</option>
                {jfNow.subs.map((s) => (
                  <option key={s.index} value={s.index}>{s.label}</option>
                ))}
              </select>
            ) : null}
            {jfNow && subNow >= 0 ? (
              <button className={`btn small ghost${timing ? " on" : ""}`} onClick={() => setTiming(!timing)} aria-expanded={timing} title="Subtitle timing">
                Timing{o.shift ? ` ${o.shift > 0 ? "+" : ""}${o.shift}s` : ""}
              </button>
            ) : null}
            {jfNow && (jfNow.audio.length > 1 || audioNow !== null) ? (
              <select className="input" value={audioNow ?? ""} aria-label="Sound track" title="Sound track. A track this browser can't play (DTS, TrueHD…) is remade as AAC by Jellyfin" onChange={(e) => setPick({ ...o, id: v.id, audio: e.target.value === "" ? -1 : Number(e.target.value), at: startAt + (vid.current?.currentTime ?? 0) })}>
                <option value="">Sound: as it is</option>
                {jfNow.audio.map((s) => (
                  <option key={s.index} value={s.index}>{s.label}</option>
                ))}
              </select>
            ) : null}
            <select className="input" value={o.kbps} aria-label="Quality" title="Quality (a lower one has Jellyfin remake the video; seeking far ahead restarts it from there)" onChange={(e) => setPick({ ...o, id: v.id, kbps: Number(e.target.value), at: startAt + (vid.current?.currentTime ?? 0) })}>
              <option value={0}>Original quality</option>
              <option value={8000}>High (8 Mbps)</option>
              <option value={4000}>Medium (4 Mbps)</option>
              <option value={2000}>Low (2 Mbps)</option>
              <option value={800}>Very low (0.8 Mbps)</option>
            </select>
          </span>
        ) : null}
        {canFullscreen() ? (
          <button className="btn ghost" onClick={() => toggleFullscreen(stage.current)} aria-label={full ? "Leave full screen" : "Full screen"} title="Full screen (F)">
            {full ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        ) : null}
        {v.jf ? null : (
          <button ref={more} className="btn ghost" onClick={() => more.current && openMenuAt(more.current, menu())} aria-label="More" title="More">
          <MoreHorizontal size={18} />
        </button>
        )}
      </div>
      {v.link ? (
        <YouTubePlayer v={v} onEnded={() => next && onPick(next.id)} />
      ) : (
        <div className="theater-stagebox">
          <video key={`${v.id}|${src}`} ref={vid} className="theater-video" src={src} onError={() => v.jf && converted !== v.id && setConverted(v.id)} controls controlsList={canFullscreen() ? "nofullscreen" : undefined} playsInline onEnded={() => next && onPick(next.id)}>
            {v.jf && subNow >= 0 ? <track key={`${subNow}|${startAt}`} kind="subtitles" src={jfSubtitle(v.jf, subNow, startAt)} label={jfNow?.subs.find((x) => x.index === subNow)?.label ?? "Subtitles"} /> : null}
          </video>
          {v.jf ? <div ref={subBox} className="theater-subs" aria-hidden="true" /> : null}
        </div>
      )}
      {v.jf && timing && subNow >= 0 ? (
        <div className="theater-jf-panel" role="group" aria-label="Subtitle timing">
          <div className="small">Subtitle timing (seconds)</div>
          <input type="range" min={-reach.max} max={reach.max} step={reach.step} value={Math.max(-reach.max, Math.min(reach.max, o.shift))} onChange={(e) => setShift(Number(e.target.value), String(Math.round(Number(e.target.value) * 1000) / 1000))} aria-label="Subtitle timing slider" />
          <label className="small faint">
            Slider reaches ±{" "}
            <select className="input" value={reach.max} onChange={(e) => setReachMax(Number(e.target.value))}>
              {REACHES.map((r) => (
                <option key={r.max} value={r.max}>{r.label}</option>
              ))}
            </select>
          </label>
          <div className="theater-jf-shift">
            <button className="btn small" onClick={() => setShift(o.shift - 10)} aria-label="10 seconds back">−10</button>
            <button className="btn small" onClick={() => setShift(o.shift - 1)} aria-label="1 second back">−1</button>
            <button className="btn small" onClick={() => setShift(o.shift - 0.1)} aria-label="0.1 seconds back">−</button>
            <input
              className="input"
              inputMode="decimal"
              value={shiftText}
              aria-label="Subtitle offset in seconds"
              onChange={(e) => {
                const n = Number(e.target.value.replace(",", "."));
                if (e.target.value.trim() !== "" && Number.isFinite(n)) setShift(n, e.target.value);
                else setShiftText(e.target.value);
              }}
            />
            <button className="btn small" onClick={() => setShift(o.shift + 0.1)} aria-label="0.1 seconds forward">+</button>
            <button className="btn small" onClick={() => setShift(o.shift + 1)} aria-label="1 second forward">+1</button>
            <button className="btn small" onClick={() => setShift(o.shift + 10)} aria-label="10 seconds forward">+10</button>
            <button className="btn small ghost" disabled={!o.shift} onClick={() => setShift(0)}>Reset</button>
          </div>
          <div className="small faint">Plus shows the lines that come next (subtitles sooner), minus the ones before (later). Remembered for this video only.</div>
        </div>
      ) : null}
      {v.jf && transcoding && v.seconds ? (
        <div className="theater-jf-scrub">
          <button className="btn small ghost" onClick={() => setPick({ ...o, id: v.id, at: Math.max(0, cur - 10) })} aria-label="Back 10 seconds">−10</button>
          <span className="small">{clock(scrub ?? cur)}</span>
          <input
            type="range"
            min={0}
            max={v.seconds}
            step={1}
            value={Math.min(v.seconds, Math.floor(scrub ?? cur))}
            aria-label="Where in the video"
            onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={() => scrub !== null && (setPick({ ...o, id: v.id, at: scrub }), setScrub(null))}
            onKeyUp={() => scrub !== null && (setPick({ ...o, id: v.id, at: scrub }), setScrub(null))}
          />
          <span className="small">{clock(v.seconds)}</span>
          <button className="btn small ghost" onClick={() => setPick({ ...o, id: v.id, at: Math.min(v.seconds, cur + 10) })} aria-label="Forward 10 seconds">+10</button>
        </div>
      ) : null}
      <div className="theater-nav">
        <button className="btn ghost" disabled={!prev} onClick={() => prev && onPick(prev.id)} aria-label="Previous video">
          <ChevronLeft size={18} /> {prev ? <span className="theater-nav-name">{prev.name}</span> : null}
        </button>
        <span className="small faint">
          {i + 1} of {list.length} · {v.link ? v.author || "YouTube" : v.jf ? "Jellyfin" : sizeText(v.size)}
        </span>
        <button className="btn ghost" disabled={!next} onClick={() => next && onPick(next.id)} aria-label="Next video">
          {next ? <span className="theater-nav-name">{next.name}</span> : null} <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${m}:${String(s % 60).padStart(2, "0")}`;
}

const REACHES = [
  { max: 30, step: 0.05, label: "30 seconds" },
  { max: 120, step: 0.1, label: "2 minutes" },
  { max: 600, step: 0.5, label: "10 minutes" },
  { max: 3600, step: 1, label: "1 hour" },
];
