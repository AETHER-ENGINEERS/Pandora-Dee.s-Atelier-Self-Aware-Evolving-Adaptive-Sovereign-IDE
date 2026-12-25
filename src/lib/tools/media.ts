// Media: the cats, the music player, and making pictures and songs with the engines in Settings → Engines.

import { desk } from "../store.ts";
import { type Tool, str, obj } from "./shared.ts";

export const CATS_TOOL: Tool = {
  name: "feed_cats",
  description: "Put a bowl of food down for the desktop's cats; they come over and eat. Only when the cats are out, and now and then, not every turn.",
  parameters: obj({}, []),
  run: async () => {
    if (!desk().cats.on || !desk().cats.list.length) return "The cats aren't out on the desktop right now.";
    const { feedCats } = await import("../cats.ts");
    feedCats();
    return `A bowl is down. ${desk().cats.list.map((c) => c.name).join(" and ")} ${desk().cats.list.length > 1 ? "are" : "is"} on the way.`;
  },
};

export const MUSIC_TOOL: Tool = {
  name: "music",
  description:
    "The desktop's music player. now: what's playing; play / pause / next / previous; skip_album / skip_artist: past the rest of this album or artist in the list; back_album / back_artist: back to the start of the album or artist before this one; search: songs in the library (title, artist, album, genre); play_song: matching songs go up next when music is already playing (the queue is never wiped), or play when nothing is; play_now: play them right now with the queue kept; restore_queue: bring back the queue that was replaced last; queue / queue_next: add matching songs right after the current one; queue_last: at the end of the queue; queue_after_album: after the rest of the album that's playing; stations: saved radio stations; play_station: a saved station by name. Only when {{PERSON_NAME}} asks, or clearly would like it.",
  parameters: obj(
    {
      action: { type: "string", description: "now, play, pause, next, previous, skip_album, skip_artist, back_album, back_artist, search, play_song, play_now, restore_queue, queue_next, queue_last, queue_after_album, stations or play_station" },
      query: { type: "string", description: "search / play_song / queue_*: words from the title, artist, album or genre · play_station: the station's name" },
    },
    ["action"],
  ),
  run: async (_id, a) => {
    const m = await import("../music.ts");
    const act = str(a.action).toLowerCase();
    const q = str(a.query);
    if (!m.useMusic.getState().loaded) await m.loadLibrary().catch(() => undefined);
    if (act === "now") return m.nowPlayingText();
    if (act === "play" || act === "pause") {
      const playing = m.useMusic.getState().playing;
      if ((act === "play") !== playing) m.toggle();
      return act === "play" ? `Playing. ${m.nowPlayingText()}` : "Paused.";
    }
    if (act === "back_album" || act === "back_artist") {
      const said = m.backBy(act === "back_album" ? "album" : "artist");
      await new Promise((r) => setTimeout(r, 300));
      return said || m.nowPlayingText();
    }
    if (act === "skip_album" || act === "skip_artist") {
      const said = m.skipBy(act === "skip_album" ? "album" : "artist");
      await new Promise((r) => setTimeout(r, 300));
      return said || m.nowPlayingText();
    }
    if (act === "next" || act === "previous") {
      if (act === "next") await m.next();
      else m.previous();
      await new Promise((r) => setTimeout(r, 300));
      return m.nowPlayingText();
    }
    if (act === "stations") {
      const st = desk().music.stations;
      return st.length ? st.map((s) => `- ${s.name}${s.tags ? ` (${s.tags.split(",").slice(0, 3).join(", ")})` : ""}`).join("\n") : "No saved stations.";
    }
    if (act === "restore_queue") return m.restoreQueue();
    if (act === "play_station") {
      const st = desk().music.stations;
      const i = st.findIndex((s) => s.name.toLowerCase().includes(q.toLowerCase()));
      if (i < 0) return `No saved station called ${q}.`;
      m.playList(st.map((s) => ({ kind: "radio", ...s })), i);
      return `Playing ${st[i].name}.`;
    }
    const hits = m.searchLibrary(q, act === "search" ? 25 : 200);
    if (act === "search") return hits.length ? hits.map((t) => `- ${t.title}${t.artist ? ` · ${t.artist}` : ""}${t.album ? ` (${t.album})` : ""}`).join("\n") : "Nothing in the library matches.";
    if (!hits.length) return "Nothing in the library matches.";
    const items = hits.map((t) => ({ kind: "track" as const, ...t }));
    if (act === "queue" || act.startsWith("queue_")) {
      const { whereOf } = await import("../queueOps.ts");
      return m.queueAs(items, whereOf(act) ?? "next");
    }
    const busy = m.useMusic.getState().index >= 0 && m.useMusic.getState().queue.length > 0;
    if (busy && act === "play_now") {
      m.playNow(items);
      return `Playing ${hits.length} song${hits.length === 1 ? "" : "s"} now: ${hits[0].title}. The queue carries on after.`;
    }
    // something is already playing: a song asked for goes up next, so the queue someone set up isn't wiped
    if (busy) return `${m.queueAs(items, "next")} (Music was already playing, so it's queued; use play_now to start it right away.)`;
    m.playList(items);
    return `Playing ${hits.length} song${hits.length === 1 ? "" : "s"}: ${hits[0].title}${hits.length > 1 ? " first" : ""}.`;
  },
};

/** A tool's `settings`: the engine's own settings, as an object or its JSON. Anything else is ignored. */
export function settingsArg(v: unknown): Record<string, unknown> | undefined {
  let o = v;
  if (typeof o === "string" && o.trim()) {
    try {
      o = JSON.parse(o);
    } catch {
      return undefined;
    }
  }
  return o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).length ? (o as Record<string, unknown>) : undefined;
}

const SETTINGS_HELP = "Any of the engine's own settings for this one, by the names its API uses, as an object, e.g. {\"guidance_scale\": 3, \"steps\": 26}. engine_settings lists them with their values now. Optional";

const SIZES: Record<string, [number, number]> = { square: [1024, 1024], portrait: [832, 1216], landscape: [1216, 832], wide: [1344, 768] };

export const MAKE_PICTURE: Tool = {
  name: "make_picture",
  description:
    "Make a picture with the desktop's picture engine. Describe it fully, in sentences: the subject first, then the setting, the light and where it comes from, the framing, the materials and colours. Describe the shape of what you want, not only its name (a hare: lean, long hind legs, very long black-tipped ears), or the engine may draw a lookalike. A picture takes time: anywhere from 2 to 10 minutes, usually within 5, longer when others are waiting in the engine's queue. A good sanity check: let what you've asked for finish arriving before asking for more, and when about 10 minutes pass with nothing new, look at them all together. It's saved in the vault; show it in your reply with the Markdown the result gives you. When {{PERSON_NAME}} asks, or when you have something you'd like to show.",
  parameters: obj(
    {
      prompt: { type: "string", description: "What the picture shows, in detail. Only what's there: words like \"no snow\" here make the engine draw snow, so things to keep out go in leave_out" },
      size: { type: "string", description: "square, portrait, landscape or wide (default square)" },
      leave_out: { type: "string", description: "Things to keep out of it, as plain words without \"no\" (snow, ground, cast shadows, text): the engine gets them separately, as its negative prompt (optional)" },
      inspiration: { type: "string", description: "A sentence or two, in your own voice, on what inspired this picture. It goes in the Workshop log for everyone to read." },
      album: { type: "string", description: "An album to keep it in, up to three levels like Harbor manga/Chapter 01 (optional)" },
      settings: { type: "object", description: SETTINGS_HELP },
    },
    ["prompt"],
  ),
  run: async (charId, a, ctx) => {
    const made = await pictureFor(charId, a);
    if (typeof made === "string") return made;
    ctx.seen = await pictureToSee(made.path);
    ctx.seenAs = ctx.seen ? "The picture you made" : undefined;
    return `Saved ${made.path}.${ctx.seen ? " It comes next, for you to look at." : " It couldn't be read back, so you haven't seen it."} To show it: ![${str(a.prompt).slice(0, 60).replace(/[[\]]/g, "")}](${made.url})`;
  },
};

/** A picture in the vault, small enough for a model to look at. Undefined when it can't be read. */
async function pictureToSee(path: string): Promise<{ data: string; mime: string }[] | undefined> {
  try {
    const r = await fetch(`/api/vault/file?path=${encodeURIComponent(path)}`);
    if (!r.ok) return undefined;
    const bmp = await createImageBitmap(await r.blob());
    const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return [{ data: c.toDataURL("image/jpeg", 0.85).split(",")[1], mime: "image/jpeg" }];
  } catch {
    return undefined;
  }
}

export const LOOK_AT_PICTURE: Tool = {
  name: "look_at_picture",
  description: "Look at a picture saved in the vault: one you made, or any other, by its path.",
  parameters: obj({ path: { type: "string", description: "Its path in the vault, such as Pictures/made/harbour.png" } }, ["path"]),
  run: async (_id, a, ctx) => {
    const path = str(a.path).replace(/^\/+/, "");
    const seen = await pictureToSee(path);
    if (!seen) return `There's no picture to look at: ${path}.`;
    ctx.seen = seen;
    ctx.seenAs = `The picture ${path}`;
    return `${path} comes next.`;
  },
};

export const CUT_OUT_PICTURE: Tool = {
  name: "cut_out_picture",
  description:
    "Cut the subject out of a picture in the vault whose background is plain (a figure on flat black, a plant on a plain dark colour): the background becomes see-through, so the subject can stand on a scene, a game board or a map. Saved beside it as a PNG. Same-coloured parts inside the subject (a white flower, dark hair) are kept. When you make a picture to cut out, ask for a plain black or dark background: on white, the picture model washes pale and light subjects out (a frost fairy on white lost her face; on black she kept it).",
  parameters: obj(
    {
      path: { type: "string", description: "The picture's path in the vault, such as Pictures/made/basil.png" },
      tolerance: { type: "number", description: "How close to the background's colour a pixel must be to go (default 34; raise it for a mottled background)" },
      save_as: { type: "string", description: "Where to save the cut-out (default: beside it, named '… cut out.png')" },
    },
    ["path"],
  ),
  run: async (_id, a) => {
    const path = str(a.path).replace(/\\/g, "/").replace(/^\/+/, "");
    if (!/\.(png|jpe?g|webp)$/i.test(path)) return "Give a picture's path in the vault (png, jpg or webp).";
    const r = await fetch(`/api/vault/file?path=${encodeURIComponent(path)}`).catch(() => null);
    if (!r?.ok) return `There's no picture at ${path}.`;
    const { cutOut } = await import("../cutout.ts");
    const img = await createImageBitmap(await r.blob());
    const canvas = new OffscreenCanvas(img.width, img.height);
    const g = canvas.getContext("2d");
    if (!g) return "This page can't draw pictures.";
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, img.width, img.height);
    const cleared = cutOut(data.data, img.width, img.height, { tolerance: Number(a.tolerance) || undefined });
    g.putImageData(data, 0, 0);
    const share = cleared / (img.width * img.height);
    if (share < 0.05) return `Hardly any background came away (${Math.round(share * 100)}%): ${path} may not have a plain background, or try a higher tolerance.`;
    const out = str(a.save_as).replace(/\\/g, "/").replace(/^\/+/, "") || path.replace(/\.[^.]+$/, "") + " cut out.png";
    const saved = await fetch(`/api/vault/file?path=${encodeURIComponent(out)}`, { method: "PUT", body: await canvas.convertToBlob({ type: "image/png" }) });
    if (!saved.ok) return `The cut-out couldn't be saved to ${out}.`;
    return `Cut out: ${Math.round(share * 100)}% of ${path} was background and is now see-through. Saved as ${out}.`;
  },
};

/** One picture for a character (the make_picture tool, and the inbound API's /v1/picture): made on the enabled
 *  picture engine (Draw Things asks about its canvas first), saved in its album, noted in the Workshop log.
 *  A string back is why it couldn't. */
export async function pictureFor(charId: string, a: Record<string, unknown>): Promise<string | { path: string; url: string; engine: string }> {
  const engine = desk().media.images.find((e) => e.enabled);
  if (!engine) return "No picture engine is set up (Create → Imagine → engines).";
  const media = await import("../media.ts");
  const { workshopLine, workshopNote } = await import("../workshop.ts");
  const name = desk().character(charId)?.name ?? charId;
  const brief = str(a.prompt).slice(0, 140);
  void workshopNote(workshopLine(name, `is making a picture on ${engine.name}: ${brief}`, str(a.inspiration)));
  const [w, h] = SIZES[str(a.size).toLowerCase()] ?? SIZES.square;
  const pics = await media.makePictures(engine, { prompt: str(a.prompt), negative: str(a.leave_out), width: w, height: h, count: 1, who: name, settings: settingsArg(a.settings) }, () => undefined);
  const [path] = await media.savePictures(pics, str(a.prompt), str(a.album) || undefined);
  void workshopNote(`✅ ${name}'s picture is saved: ${path}`);
  return { path, url: `/api/vault/raw/${path.split("/").map(encodeURIComponent).join("/")}`, engine: engine.name };
}

export const ENGINE_SETTINGS: Tool = {
  name: "engine_settings",
  description:
    "The picture or song engine's own settings: what it reports now (Draw Things: its whole configuration, such as guidance_scale, steps, sampler, shift, seed_mode, sharpness), and the ones saved to go with every request here. Any of them can be changed for one picture or song with make_picture's or make_song's settings.",
  parameters: obj({ engine: { type: "string", description: "picture or song (default picture)" } }),
  run: async (_id, a) => {
    const song = /song|music/i.test(str(a.engine));
    const e = song ? desk().media.songs.find((x) => x.enabled) : desk().media.images.find((x) => x.enabled);
    if (!e) return `No ${song ? "song" : "picture"} engine is set up.`;
    const { engineSettings } = await import("../media.ts");
    const now = await engineSettings(e).catch(() => null);
    const saved = e.settings && Object.keys(e.settings).length ? JSON.stringify(e.settings) : "none";
    const steps = "steps" in e && (e as { steps?: number }).steps ? `\nSteps here: ${(e as { steps?: number }).steps}.` : "";
    const listed = now
      ? Object.entries(now)
          .filter(([, v]) => v === null || typeof v !== "object" || (Array.isArray(v) && v.length < 6))
          .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
          .join("\n")
      : `${e.name} doesn't list its settings; its own documentation names them.`;
    return `${e.name} (${e.kind}).${steps}\nSaved here, sent with every request: ${saved}.\nWhat it reports now:\n${listed}`;
  },
};

export const MAKE_SONG: Tool = {
  name: "make_song",
  description:
    "Make a song with the desktop's song engine. Give a title, a style line (genre, mood, instruments, vocals, and production notes such as \"warm analog mix, punchy drums, wide stereo\") and lyrics with [Verse] / [Chorus] / [Bridge] tags; a tag may carry how that part should sound, like [Chorus - full band, big harmonies], or a direction may sit on its own line in square brackets: the desktop takes those out of what's sung and gives them to the engine as the arrangement. Round brackets are sung (backing vocals). Set seconds long enough for your lyrics: the engine stops at that length, so a full song wants 240 to 360. It takes a few minutes and runs in the background; it lands in the music library (next in the queue if music is playing) and Music → Make a song. Only when {{PERSON_NAME}} asks.",
  parameters: obj(
    {
      title: { type: "string", description: "The song's title" },
      style: { type: "string", description: "Comma-separated genre, mood, instruments, tempo, vocals" },
      lyrics: { type: "string", description: "Lyrics with section tags; leave empty for an instrumental" },
      seconds: { type: "number", description: "Length in seconds (30-360; left out, it fits the lyrics, at least 240)" },
      inspiration: { type: "string", description: "A sentence or two, in your own voice, on what inspired this song. It goes in the Workshop log for everyone to read." },
      settings: { type: "object", description: SETTINGS_HELP },
    },
    ["title", "style"],
  ),
  run: async (charId, a) => {
    const engine = desk().media.songs.find((e) => e.enabled);
    if (!engine) return "No song engine is set up (Music → Make a song → engines).";
    const { startSong } = await import("../../apps/SongMaker.tsx");
    const title = str(a.title) || "Untitled";
    const lyrics = str(a.lyrics);
    const name = desk().character(charId)?.name ?? charId;
    const { fitLength } = await import("../songText.ts");
    const most = engine.kind === "yue2-comfyui" ? 240 : 360;
    // left out: long enough for the lyrics, and never the old two minutes that cut songs off half-way
    const seconds = Math.max(30, Math.min(most, Number(a.seconds) || fitLength(lyrics, 240, most)));
    const { withArtist, workshopLine, workshopNote } = await import("../workshop.ts");
    const full = withArtist(name, title);
    const why = str(a.inspiration);
    const length = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    const ahead = startSong(engine, { title: full, style: str(a.style), lyrics, instrumental: !lyrics.trim(), seconds, settings: settingsArg(a.settings) }, (song, error) => {
      desk().post({ kind: "notice", who: "desk", name: "Desk", text: song ? `${name}'s song “${song.title}” is ready in Music.` : `${name}'s song “${full}” didn't work out: ${error}`, source: "desk", quiet: !song });
      void workshopNote(song ? `✅ “${song.title}” is ready in Music.` : `⚠️ “${full}” didn't work out: ${error}`);
    });
    void workshopNote(
      workshopLine(name, ahead ? `asked ${engine.name} for “${full}” (${length}). It's waiting its turn: ${ahead} ahead of it.` : `started “${full}” (${length}) on ${engine.name}. It's working on it now.`, why) +
        (str(a.style) ? `\nStyle: ${str(a.style)}` : ""),
    );
    return `Started “${full}” (${length}) on ${engine.name}${ahead ? `, after ${ahead} other song${ahead === 1 ? "" : "s"} already waiting there` : ""}. It takes a few minutes; the desk will say when it's ready.`;
  },
};
