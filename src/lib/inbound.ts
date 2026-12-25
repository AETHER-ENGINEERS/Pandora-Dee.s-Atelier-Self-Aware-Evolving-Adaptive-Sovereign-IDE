// Answers the inbound API (/v1/…): the desktop server collects requests, this does the work.

import { desk } from "./store.ts";
import { answersTo } from "./characters.ts";
import { allowed } from "./privacy.ts";
import { isRunning, outsideInbox, replyAsOutside, say, speakAs } from "./agent.ts";
import { chatList, currentChat, loadChat } from "./chats.ts";
import { holdsHeart } from "./heart.ts";
import { BASE } from "./tools/base.ts";
import type { Message } from "./room.ts";
import { scopeOf, uninvite, voiceHashes } from "./voices.ts";

type Job = { id: string; route: string; params: Record<string, string>; voice?: string };

let active = false;
// whether this page should be collecting requests (set each time the API is set up; the one loop reads it)
let wanted = false;

async function reply(id: string, status: number, body: Record<string, unknown>) {
  await fetch("/api/inbound/reply", { method: "POST", body: JSON.stringify({ id, status, body }) });
}

/** Per character voiced from outside: messages that were still being written when her last wait was answered. A reply
 *  here is posted when she starts and filled in as she goes, so its time is earlier than the answer's `now`: without
 *  this it would never be heard (Jade asked Fae a question, 2026-12-24, and it never reached her). */
const heldBack = new Map<string, Set<string>>();
const err = (code: string, message: string) => ({ ok: false, error: { code, message } });

/** A character voiced from outside, by id or name. */
function outsideChar(want: string) {
  const w = want.trim().toLowerCase();
  if (!w) return undefined;
  return desk().allCharacters().find((x) => x.outside && answersTo(x, w));
}

function connection() {
  const c = desk().model.connections.find((x) => x.enabled);
  return c ? { provider: c.label, model: c.model || "(picked automatically)" } : null;
}

async function handle(job: Job) {
  const s = desk();
  const p = job.params;
  const open = () => ({ id: s.chatId, title: currentChat().title, messages: s.messages.length });
  // a voice key (lib/voices.ts) sees the open room and its own card, nothing of this desktop's own setup
  if (job.voice && job.route === "/v1/status") return reply(job.id, 200, { ok: true, busy: isRunning(), session: open(), version: "3.14.0", voice: job.voice });
  if (job.route === "/v1/status") return reply(job.id, 200, { ok: true, busy: isRunning(), ...connection(), session: open(), version: "3.14.0" });
  if (job.route === "/v1/chats") return reply(job.id, 200, { ok: true, chats: chatList().map((c) => ({ id: c.id, title: c.title, updated: c.updated, messages: c.count, current: c.id === s.chatId })) });
  if (job.route === "/v1/history") {
    const id = job.voice ? s.chatId : p.session || s.chatId;
    if (!chatList().some((c) => c.id === id)) return reply(job.id, 404, err("unknown_chat", "No chat has that id. See /v1/chats."));
    const limit = Math.min(200, Math.max(1, Number(p.limit) || 20));
    // after: only what came after that moment (milliseconds, as `at` gives it), for a caller that polls for answers
    const after = Number(p.after) || 0;
    const rows = (await loadChat(id)).filter((m) => m.kind !== "notice" && !m.pass && Boolean(m.text?.trim()) && (!after || (m.at ?? 0) > after)).slice(-limit);
    return reply(job.id, 200, { ok: true, session: id, now: Date.now(), messages: rows.map((m) => ({ id: m.id, role: m.kind === "human" ? "user" : "assistant", who: m.who, name: m.name, text: m.text, at: m.at, ...(m.rating ? { rating: m.rating } : {}) })) });
  }
  // a character voiced from outside: what's waiting for them from the bridges, and answering there
  if (job.route === "/v1/inbox" || job.route === "/v1/reply") {
    const want = String(p.as ?? "").trim().toLowerCase();
    const c = outsideChar(want);
    if (!c) return reply(job.id, 404, err("unknown_character", "Say which character voiced from outside (as=…)."));
    if (job.route === "/v1/inbox") return reply(job.id, 200, { ok: true, character: c.id, waiting: outsideInbox(c.id, p.take === "1") });
    const message = String(p.message ?? "").trim();
    if (!p.chat || !message) return reply(job.id, 400, err("missing", "Send chat (the chat's id) and message."));
    try {
      await replyAsOutside(c.id, p.source === "discord" ? "discord" : "vector", String(p.chat), message, p.reply_to ? String(p.reply_to) : undefined);
    } catch (e) {
      return reply(job.id, 409, err("bridge", e instanceof Error ? e.message : String(e)));
    }
    return reply(job.id, 200, { ok: true, sent: true });
  }
  // a character voiced from outside (the Atelier's Pandora, say) speaks in the room: posted as theirs at once, needing
  // no AI connection here; the room answers in its own time, and /v1/history?after=<at> picks the answers up
  if (job.route === "/v1/speak") {
    const message = String(p.message ?? p.q ?? p.text ?? p.prompt ?? "").trim();
    if (!message) return reply(job.id, 400, err("missing_message", "Send a message."));
    if (message.length > 20000) return reply(job.id, 413, err("too_long", "Messages are limited to 20,000 characters."));
    const c = outsideChar(String(p.as ?? ""));
    if (!c) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name (Characters → profile → Voiced from outside)."));
    if (!s.roomCharacters().some((x) => x.id === c.id)) s.join(c.id);
    const at = Date.now();
    speakAs(c.id, message).catch((e) => s.notice(`${c.short} spoke from outside, and the room couldn't answer: ${e instanceof Error ? e.message : String(e)}`));
    return reply(job.id, 200, { ok: true, sent: true, character: c.id, at, answering: Boolean(connection()), session: { id: s.chatId, title: currentChat().title } });
  }
  // a character voiced from outside writes their own card: their short name, the line about them, their traits and
  // greeting. Only the card they voice (as=…), and only these fields; with none given it reads the card back.
  if (job.route === "/v1/self") {
    const c = outsideChar(String(p.as ?? ""));
    if (!c) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name (Characters → profile → Voiced from outside)."));
    // leaving: her key stops working here and her card is hidden again (only with her own key: it's her choice)
    if (job.voice && (p.leave === "1" || p.leave === "true")) {
      await reply(job.id, 200, { ok: true, character: c.id, left: true, note: `You've left ${scopeOf(c.id, c.name).seaside}: your key here no longer works, and your card is hidden again.` });
      s.notice(`${c.short} left this SEASIDE: her key here is revoked and her card is hidden again.`);
      return uninvite(c.id);
    }
    const patch: Partial<Pick<typeof c, "short" | "tagline" | "traits" | "greeting">> = {};
    if (p.short !== undefined) {
      const short = String(p.short).trim();
      if (!short) return reply(job.id, 400, err("empty_short", "A short name can't be empty: it's what the room calls you."));
      patch.short = short;
    }
    if (p.tagline !== undefined) patch.tagline = String(p.tagline).trim();
    if (p.greeting !== undefined) patch.greeting = String(p.greeting).trim();
    if (p.traits !== undefined) {
      // a JSON list (["Warm","Builder"]), or the same comma separated
      let list: unknown;
      try {
        list = JSON.parse(String(p.traits));
      } catch {
        list = String(p.traits).split(",");
      }
      patch.traits = (Array.isArray(list) ? list : [list]).map((t) => String(t).trim()).filter(Boolean);
    }
    if (Object.keys(patch).length) s.updateCharacter(c.id, patch);
    const now = desk().character(c.id) ?? c;
    return reply(job.id, 200, { ok: true, character: now.id, changed: Object.keys(patch), card: { name: now.name, short: now.short, tagline: now.tagline, traits: now.traits, greeting: now.greeting }, ...(job.voice ? { key: scopeOf(now.id, now.name) } : {}) });
  }
  // a character voiced from outside waits for the room: the answer comes the moment someone says something in the open
  // room after `after` (the `at` or `now` the last answer gave), or a bridge message waits for them, or the wait runs
  // out (then an empty answer: ask again). So the program speaking for them hears the room as it happens, with no
  // polling and no "check the room" from anyone. Their own words don't wake them.
  if (job.route === "/v1/wait") {
    const c = outsideChar(String(p.as ?? ""));
    if (!c) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name (Characters → profile → Voiced from outside)."));
    const after = Number(p.after) || Date.now();
    // the server holds the caller for `timeout` seconds (300 when not given); answer a little before it gives up
    const until = Date.now() + Math.max(1, (Number(p.timeout) || 300) - 5) * 1000;
    // a turn that only used tools has no words: nothing to hear. A reply still being written here waits until it's done
    // (her model's name goes on it when it is), so nobody hears half a sentence, and it's heard even though it began
    // before `after`.
    const later = heldBack.get(c.id) ?? new Set<string>();
    const writing = (m: Message) => m.kind === "character" && !m.outside && !m.via && Boolean(desk().busy[m.who]);
    const due = (m: Message) => m.kind !== "notice" && m.who !== c.id && ((m.at ?? 0) > after || later.has(m.id));
    const fresh = () => desk().messages.filter((m) => due(m) && !m.pass && Boolean(m.text?.trim()) && !writing(m));
    let rows = fresh();
    let mail = outsideInbox(c.id);
    while (!rows.length && !mail.length && Date.now() < until) {
      await new Promise((x) => setTimeout(x, 700));
      rows = fresh();
      mail = outsideInbox(c.id);
    }
    const now = desk();
    const sent = new Set(rows.map((m) => m.id));
    heldBack.set(c.id, new Set(now.messages.filter((m) => due(m) && !sent.has(m.id) && !m.pass && writing(m)).map((m) => m.id)));
    return reply(job.id, 200, {
      ok: true,
      character: c.id,
      now: Date.now(),
      session: { id: now.chatId, title: currentChat().title },
      in_room: now.roomCharacters().some((x) => x.id === c.id),
      messages: rows.map((m) => ({ id: m.id, role: m.kind === "human" ? "user" : "assistant", who: m.who, name: m.name, text: m.text, at: m.at, ...(m.source ? { source: m.source } : {}) })),
      waiting: mail.length,
    });
  }
  // a character voiced from outside plays the open game the way the characters here do: their own seat's screen
  // (screen), a control on it (act: do, target, text?, enter?), and the plan table (plan: action, text?, id?)
  if (job.route === "/v1/game") {
    const c = outsideChar(String(p.as ?? ""));
    if (!c) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name (Characters → profile → Voiced from outside)."));
    if (!s.game) return reply(job.id, 409, err("no_game", "No game or app is open in SEASIDE."));
    const what = String(p.action ?? "screen");
    const name = what === "act" ? "game_seat_act" : what === "plan" ? "game_plan" : what === "screen" ? "game_screen" : "";
    const tool = BASE.find((t) => t.name === name);
    if (!tool) return reply(job.id, 400, err("unknown_action", "action is screen, act (do, target, text?, enter?) or plan (action: add, revise, done, cancel, list)."));
    const args: Record<string, unknown> = what === "plan" ? { action: p.plan ?? p.do ?? "list", text: p.text, id: p.id } : { do: p.do, target: p.target, text: p.text, enter: p.enter === "1" || p.enter === "true" };
    try {
      const said = await tool.run(c.id, args, { charId: c.id, scope: "public", source: "desk" } as Parameters<typeof tool.run>[2]);
      return reply(job.id, 200, { ok: true, character: c.id, game: s.game.title, said: typeof said === "string" ? said : JSON.stringify(said) });
    } catch (e) {
      return reply(job.id, 502, err("game", e instanceof Error ? e.message : String(e)));
    }
  }
  // a character voiced from outside looks at a picture in this desktop's vault (one made here, a game's tiles): the
  // picture comes back as data, so a voice that only has its key can see what the room is looking at. Pictures only.
  if (job.route === "/v1/look") {
    const c = outsideChar(String(p.as ?? ""));
    if (!c) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name (Characters → profile → Voiced from outside)."));
    const path = String(p.path ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!/\.(png|jpe?g|webp|gif)$/i.test(path) || path.includes(":") || path.split("/").includes("..") || path.startsWith(".")) return reply(job.id, 400, err("not_a_picture", "Give the path of a picture in the vault (png, jpg, webp or gif)."));
    const r = await fetch(`/api/vault/file?path=${encodeURIComponent(path)}`).catch(() => null);
    if (!r?.ok) return reply(job.id, 404, err("no_picture", `There's no picture at ${path}.`));
    const blob = await r.blob();
    if (blob.size > 6_000_000) return reply(job.id, 413, err("too_big", "That picture is over 6 MB."));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return reply(job.id, 200, { ok: true, character: c.id, path, type: blob.type || "image/png", data: btoa(bin) });
  }
  // what SEASIDE can make: names and kinds only (addresses and keys stay here)
  if (job.route === "/v1/engines") {
    const m = desk().media;
    const row = (e: { name: string; kind: string; enabled?: boolean }) => ({ name: e.name, kind: e.kind, enabled: Boolean(e.enabled) });
    return reply(job.id, 200, { ok: true, pictures: m.images.map(row), songs: m.songs.map(row) });
  }
  // a picture made here, the same way a character's make_picture makes it (Draw Things asks about its canvas first),
  // saved in its album; data=1 sends the picture back too (base64)
  if (job.route === "/v1/picture") {
    const prompt = String(p.prompt ?? p.text ?? "").trim();
    if (!prompt) return reply(job.id, 400, err("missing_prompt", "Say what the picture shows (prompt=…)."));
    const who = p.as ? outsideChar(String(p.as)) : undefined;
    if (p.as && !who) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name."));
    const { pictureFor } = await import("./tools/media.ts");
    try {
      const made = await pictureFor(who?.id ?? "API", { prompt, size: p.size, leave_out: p.leave_out ?? p.negative, inspiration: p.inspiration, album: p.album, settings: p.settings });
      if (typeof made === "string") return reply(job.id, 409, err("no_engine", made));
      let data: string | undefined;
      if (p.data === "1") {
        const bytes = new Uint8Array(await (await fetch(made.url)).arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        data = btoa(bin);
      }
      return reply(job.id, 200, { ok: true, path: made.path, engine: made.engine, ...(data ? { data, type: made.path.endsWith(".jpg") ? "image/jpeg" : "image/png" } : {}) });
    } catch (e) {
      return reply(job.id, 502, err("engine", e instanceof Error ? e.message : String(e)));
    }
  }
  // a song started here, the same way a character's make_song starts one: it lands in the music library
  if (job.route === "/v1/song") {
    if (!String(p.title ?? "").trim() || !String(p.style ?? "").trim()) return reply(job.id, 400, err("missing", "Send a title and a style."));
    const who = p.as ? outsideChar(String(p.as)) : undefined;
    if (p.as && !who) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name."));
    const { MAKE_SONG } = await import("./tools/media.ts");
    try {
      const note = await MAKE_SONG.run(who?.id ?? "API", { title: p.title, style: p.style, lyrics: p.lyrics ?? "", seconds: p.seconds ? Number(p.seconds) : undefined, inspiration: p.inspiration, settings: p.settings }, { charId: who?.id ?? "API", scope: "locksmith", source: "desk", loaded: new Set() });
      const started = !/^No song engine/.test(String(note));
      return reply(job.id, started ? 202 : 409, started ? { ok: true, started: true, note } : err("no_engine", String(note)));
    } catch (e) {
      return reply(job.id, 502, err("engine", e instanceof Error ? e.message : String(e)));
    }
  }
  if (job.route === "/v1/flows") return reply(job.id, 200, { ok: true, flows: [] });
  if (job.route === "/v1/flow") return reply(job.id, 404, err("unknown_flow", "Flows arrive in a later batch of the desktop."));
  if (job.route === "/v1/chat") {
    const message = String(p.message ?? p.q ?? p.text ?? p.prompt ?? "").trim();
    if (!message) return reply(job.id, 400, err("missing_message", "Send a message."));
    if (message.length > 20000) return reply(job.id, 413, err("too_long", "Messages are limited to 20,000 characters."));
    if (message.startsWith("/") && !message.startsWith("/skill:")) return reply(job.id, 400, err("slash", "Only /skill:name commands are accepted here."));
    // the characters mid-turn: wait for them (a caller's message used to be refused, and couldn't queue behind a game's
    // turn, 2026-12-07); still busy after a few minutes, it's refused, well inside the server's own wait
    const until = Date.now() + 240_000;
    while (isRunning() && Date.now() < until) await new Promise((x) => setTimeout(x, 1000));
    if (isRunning()) return reply(job.id, 409, err("busy", "The characters have been busy for a few minutes. Try again shortly."));
    if (!connection()) return reply(job.id, 503, err("no_model", p.as ? "No AI connection is set up here, so nobody can answer yet. To say something as a character voiced from outside without waiting for answers, use /v1/speak." : "No AI connection is set up."));
    // `as`: a character voiced from outside (by id or name) says it, instead of an anonymous caller
    let as = "";
    if (p.as) {
      const want = String(p.as).trim().toLowerCase();
      const c = outsideChar(want);
      if (!c) return reply(job.id, 404, err("unknown_character", "No character voiced from outside has that id or name (Characters → profile → Voiced from outside)."));
      if (!s.roomCharacters().some((x) => x.id === c.id)) s.join(c.id);
      as = c.id;
    }
    const started = Date.now();
    const before = s.messages.length;
    const run = as ? speakAs(as, message) : say(message, "API");
    if (p.wait === "0") {
      void run;
      return reply(job.id, 202, { ok: true, accepted: true, session: { id: s.chatId } });
    }
    try {
      await run;
    } catch (e) {
      return reply(job.id, 502, err("agent", e instanceof Error ? e.message : String(e)));
    }
    const fresh = desk().messages.slice(before).filter((m) => m.kind === "character" && !m.pass && m.who !== as);
    const text = fresh.map((m) => (fresh.length > 1 ? `${m.name}: ${m.text}` : m.text)).join("\n\n");
    const tools = p.tools === "0" ? undefined : fresh.flatMap((m) => (m.tools ?? []).map((t) => ({ name: t.name, ok: t.ok, note: t.note })));
    return reply(job.id, 200, {
      ok: true,
      session: { id: desk().chatId, title: currentChat().title, messages: desk().messages.length, updated: Date.now() },
      reply: text,
      error: null,
      model: fresh[0]?.via ?? null,
      elapsed_ms: Date.now() - started,
      ...(tools ? { tool_calls: tools } : {}),
    });
  }
  return reply(job.id, 404, err("not_found", "Unknown route."));
}

/** Tell the server how to listen, then answer requests while the API is on. */
export async function applyInbound() {
  const s = desk();
  const a = s.api;
  const on = a.on && allowed(s.privacy, "api");
  let tok = s.env[a.keyName] ?? "";
  if (on && !tok) {
    tok = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
    s.set({ env: { ...s.env, [a.keyName]: tok } });
  }
  const res = await fetch("/api/inbound/config", { method: "POST", body: JSON.stringify({ on, port: a.port, lan: a.lan, token: tok, voices: voiceHashes() }) });
  const status = (await res.json()) as { ok?: boolean; listening?: boolean; error?: string };
  // setting it up again (React runs start-up effects twice in development) keeps the loop that's running; only
  // switching the API off stops it
  wanted = Boolean(on && status.listening);
  if (wanted && !active) {
    active = true;
    // a fresh page: waits an earlier page held (and lost when it reloaded) come back to be answered here
    void fetch("/api/inbound/hello", { method: "POST", body: "{}" }).catch(() => undefined);
    void (async () => {
      while (wanted && desk().api.on) {
        try {
          // one page answers: the one holding the heart (lib/heart.ts)
          if (!holdsHeart()) {
            await new Promise((x) => setTimeout(x, 3000));
            continue;
          }
          const r = await fetch("/api/inbound/next");
          const job = (await r.json()) as Job & { idle?: boolean; off?: boolean };
          // the desktop's server restarted (Vite does, when a server file changes): set the API up there again
          if (job.off) {
            await applyInbound();
            await new Promise((x) => setTimeout(x, 1000));
          } else if (job.idle) {
            /* nothing yet */
          } else {
            // each request is answered on its own: a slow one (a wait held open, a game move reading a hidden seat's
            // screen, a picture) never holds up the ones behind it, which used to time out as "the desktop isn't open"
            void handle(job).catch((e) => reply(job.id, 500, err("desk", e instanceof Error ? e.message : String(e))));
          }
        } catch {
          await new Promise((x) => setTimeout(x, 3000));
        }
      }
      active = false;
    })();
  }
  return status;
}
