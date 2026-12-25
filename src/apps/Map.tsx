// The Map: this SEASIDE as a living web, like the Atelier's graph of leaves. It lights up where something is happening.
// Pick a place to go there and the map folds away to its compass in the dock; drag to move around, scroll or pinch to
// zoom, and pull a place to see what it's tied to. What's on it is lib/placeMap.ts, the web itself is MapWeb.tsx (it
// settles in lib/mapWeb.ts), and lib/mapLook.ts lets a SEASIDE dress its own.

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { List, Network } from "lucide-react";
import { APPS, desk, inToddler, useDesk, type AppId } from "../lib/store.ts";
import { chatList, switchChat } from "../lib/chats.ts";
import { dress, LOOK_FILE, parseLook, type MapLook } from "../lib/mapLook.ts";
import { placeMap, type Side, type Spot } from "../lib/placeMap.ts";
import { loadNotes, useNotes, vaultIndex } from "../lib/notes.ts";
import { useWidth } from "../ui/hooks.ts";
import { openNote } from "../ui/noteNav.ts";
import { colourOf, Mark, WebView } from "./MapWeb.tsx";
import "./Map.css";

const STAY = "pdd-map-stay";
const SIDES: [Side, string][] = [["people", "People"], ["branches", "Branches"], ["notes", "Notes"], ["apps", "Apps"]];

/** This SEASIDE's look, read when the map opens and when you come back to it. */
function useLook(open: boolean) {
  const stamp = useNotes((s) => s.files.find((f) => f.path === LOOK_FILE)?.mtime ?? 0);
  const [look, setLook] = useState<MapLook | null>(null);
  useEffect(() => {
    if (!open) return;
    const read = () => void loadNotes();
    read();
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, [open]);
  useEffect(() => {
    let gone = false;
    const read = async () => {
      const r = stamp ? await fetch(`/api/vault/file?path=${encodeURIComponent(LOOK_FILE)}`).catch(() => null) : null;
      const text = r?.ok ? await r.text() : "";
      if (!gone) setLook(text ? parseLook(text) : null);
    };
    void read();
    return () => void (gone = true);
  }, [stamp]);
  return look;
}

async function go(s: Spot): Promise<boolean> {
  const d = desk();
  if (s.kind === "home" || s.id === "hub:branches") d.openApp("room");
  else if (s.kind === "person") {
    d.set({ focus: s.target });
    d.openApp("room");
  } else if (s.kind === "branch") {
    const why = await switchChat(s.target);
    if (why) {
      d.say(why);
      return false;
    }
    desk().openApp("room");
  } else if (s.kind === "folder" || s.kind === "leaf") openNote({ target: s.target });
  else if (s.id === "hub:notes") d.openApp("notes");
  else if (s.id === "hub:people") d.openApp("cast");
  else if (s.id === "hub:tools") d.openApp("settings");
  else d.openApp(s.target as AppId);
  return true;
}

/** The places and lines of this SEASIDE, kept up to date. */
function usePlaces(look: MapLook | null) {
  const members = useDesk((s) => s.members);
  const adultOpen = useDesk((s) => s.adultOpen);
  const focus = useDesk((s) => s.focus);
  const busy = useDesk((s) => s.busy);
  const chats = useDesk((s) => s.chats);
  const chatId = useDesk((s) => s.chatId);
  const count = useDesk((s) => s.messages.length);
  const wins = useDesk((s) => s.wins);
  const dock = useDesk((s) => s.dock.items);
  const toddler = useDesk((s) => s.toddler);
  const version = useNotes((s) => s.version);
  return useMemo(() => {
    // the apps in the dock, and any others that are open (Home is the room, and Notes has a side of its own)
    const shown = APPS.filter((a) => !["map", "room", "notes", "welcome"].includes(a.id) && (dock.includes(a.id) || wins[a.id].open) && (!toddler || inToddler(a.id)));
    const front = shown.filter((a) => wins[a.id].open && !wins[a.id].min).sort((a, b) => wins[b.id].z - wins[a.id].z)[0]?.id;
    const links: [string, string][] = [];
    for (const [a, out] of vaultIndex().out) for (const b of out) links.push([a, b]);
    const made = placeMap({
      now: Date.now(),
      focus,
      busy: Object.keys(busy),
      chatId,
      links,
      people: desk().roomCharacters().map((c) => ({ id: c.id, name: c.short })),
      branches: chatList(),
      spoke: [...new Set(desk().messages.filter((m) => m.kind === "character").map((m) => m.who))],
      files: useNotes.getState().files,
      apps: shown.map((a) => ({ id: a.id, title: a.title, front: a.id === front, state: !wins[a.id].open ? "closed" : wins[a.id].min ? "away" : "open" })),
    });
    return { spots: dress(made.spots, look), lines: made.lines };
    // (members, adultOpen, chats, count and version are what roomCharacters, chatList and the notes' index read)
  }, [members, adultOpen, focus, busy, chats, chatId, count, wins, dock, toddler, version, look]); // eslint-disable-line react-hooks/exhaustive-deps
}

function ListView({ spots, look, onPick }: { spots: Spot[]; look: MapLook | null; onPick: (s: Spot) => void }) {
  const row = (s: Spot) => (
    <button key={s.id} className={`map-row${s.live ? " live" : ""}${s.here ? " here" : ""}`} style={{ "--spot": colourOf(s.side, look), "--fresh": s.fresh } as CSSProperties} onClick={() => onPick(s)} title={s.hint}>
      <span className="face">
        <Mark s={s} look={look} size={34} />
      </span>
      <span className="name">{s.label}</span>
    </button>
  );
  const shown = spots.filter((s) => s.kind !== "leaf" && (s.kind !== "hub" || s.side === "notes"));
  return (
    <div className="map-list">
      {shown.filter((s) => s.side === "home").map(row)}
      {SIDES.map(([side, title]) => (
        <section key={side}>
          <h3>{title}</h3>
          {shown.filter((s) => s.side === side).map(row)}
        </section>
      ))}
    </div>
  );
}

export function MapApp() {
  const [ref, width] = useWidth<HTMLDivElement>();
  const open = useDesk((s) => s.wins.map.open && !s.wins.map.min);
  const look = useLook(open);
  const { spots, lines } = usePlaces(look);
  const loaded = useNotes((s) => s.loaded || Boolean(s.error));
  const [stay, setStay] = useState(() => localStorage.getItem(STAY) === "1");
  const [list, setList] = useState(false);
  const pick = (s: Spot) =>
    void go(s).then((went) => {
      if (went && !stay) desk().minimizeApp("map");
    });
  return (
    <div className="map-app" ref={ref}>
      {list ? <ListView spots={spots} look={look} onPick={pick} /> : loaded ? <WebView spots={spots} lines={lines} look={look} onPick={pick} /> : <div className="map-field" />}
      <div className="map-foot">
        <label className="check small">
          <input type="checkbox" checked={stay} onChange={(e) => (setStay(e.target.checked), localStorage.setItem(STAY, e.target.checked ? "1" : "0"))} />
          <span>{width < 420 ? "Keep open" : "Keep the map open when I go somewhere"}</span>
        </label>
        <button className="btn small" onClick={() => setList(!list)}>
          {list ? <Network size={14} /> : <List size={14} />} {list ? "Map" : "List"}
        </button>
      </div>
    </div>
  );
}
