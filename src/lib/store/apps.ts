// The desktop's apps (AppId, APPS), and toddler mode: which apps it opens and its switches. Handed on by src/lib/store.ts.


export type AppId =
  | "room"
  | "presence"
  | "map"
  | "cast"
  | "files"
  | "explorer"
  | "notes"
  | "music"
  | "theater"
  | "pads"
  | "luanti"
  | "visualizer"
  | "letters"
  | "create"
  | "browser"
  | "vector"
  | "journal"
  | "terminal"
  | "games"
  | "connections"
  | "sentry"
  | "keys"
  | "settings"
  | "welcome"
  | "studio";

export const APPS: { id: AppId; title: string; hint: string }[] = [
  { id: "room", title: "Room", hint: "Talk with everyone in the room" },
  { id: "presence", title: "Presence", hint: "See who's talking" },
  { id: "map", title: "Map", hint: "Your place at a glance: who's here, your branches, your notes and what's open" },
  { id: "cast", title: "Characters", hint: "Who's here, who's available, and their profiles" },
  { id: "notes", title: "Notes", hint: "Your notes: links, tags, tasks, graph" },
  { id: "music", title: "Music", hint: "Your music, internet radio and visualizers" },
  { id: "theater", title: "Theatre", hint: "Your videos, kept on the desktop: back them up from phones and watch them anywhere" },
  { id: "visualizer", title: "Visualizer", hint: "The music's visualizer in its own window" },
  { id: "letters", title: "Symbol Land Animation Studio", hint: "Paint characters in layers, animate them, and watch them live in a playroom" },
  { id: "vector", title: "Vector", hint: "Your Vector messenger: chats, Communities and Mini Apps" },
  { id: "browser", title: "Browser", hint: "Web pages in tabs, with a reader view" },
  { id: "create", title: "Create", hint: "Pictures and PDFs: a gallery, a painter, and GIMP and other apps to open them in" },
  { id: "explorer", title: "Explorer", hint: "Your files: the vault, Vector's files, music, and more" },
  { id: "files", title: "Files", hint: "Each character's own files" },
  { id: "journal", title: "Journal", hint: "Quest journals and memory" },
  { id: "terminal", title: "Terminal", hint: "A shell over a character's files" },
  { id: "games", title: "Games & Apps", hint: "Games and Vector apps (webxdc) to play together" },
  { id: "studio", title: "XDC Studio", hint: "Open, edit and version webxdc apps" },
  { id: "luanti", title: "Luanti", hint: "Cryptechtest and other Luanti servers: play on the real Luanti" },
  { id: "pads", title: "PADS", hint: "Your devices, arranged like monitors: Pandora's Atelier's Distributed Systems" },
  { id: "connections", title: "Connections", hint: "Discord, Vector and tool servers" },
  { id: "sentry", title: "Sentry", hint: "Flood gate and device watch" },
  { id: "keys", title: "Keys", hint: "API keys and tokens, kept on this computer" },
  { id: "settings", title: "Settings", hint: "AI, look, voice, privacy, accounts" },
  { id: "welcome", title: "Getting started", hint: "What this is and how to start" },
];

/** Toddler mode: the fun things (making and watching media, games, notes, Hangout) with every AI feature off.
 *  The adult passcode turns it off again. Classic is AI too, so it waits as well. */
export const TODDLER_APPS: string[] = ["notes", "music", "theater", "visualizer", "create", "games", "welcome", "hangout", "letters"];
export const inToddler = (id: string) => TODDLER_APPS.includes(id);

/** What toddler mode allows, one switch each (set by a grown-up in Settings → Adult shelf; shared by every device).
 *  What's left out here is what it has always done. Making, moving, renaming and deleting reach only what was made in
 *  toddler mode (🧸 shelves and playlists), never the grown-ups' own. */
export type KidRules = {
  /** queue videos to play next or last */ queue: boolean;
  /** build playlists (marked 🧸) */ playlists: boolean;
  /** have shelves of their own (marked 🧸) */ ownShelves: boolean;
  /** put their own videos on the desktop (onto their own shelves) */ upload: boolean;
  /** move and rename what they made */ organise: boolean;
  /** delete what they made */ remove: boolean;
};
export const KID_RULE_DEFAULTS: KidRules = { queue: true, playlists: true, ownShelves: false, upload: false, organise: false, remove: false };
export const KID_RULE_LABELS: Record<keyof KidRules, [string, string]> = {
  queue: ["Queue videos", "Play next and add to the end of what plays."],
  playlists: ["Make playlists", "Marked 🧸, so a grown-up can tell they're theirs."],
  ownShelves: ["Have shelves of their own", "Marked 🧸. Their videos and playlists live on these, apart from yours."],
  upload: ["Add their own videos", "From the device they're on, onto one of their own shelves."],
  organise: ["Move and rename what they made", "Only 🧸 shelves and videos on them; yours stay as they are."],
  remove: ["Delete what they made", "Only 🧸 things. Videos go to the trash, where Explorer can put them back."],
};
