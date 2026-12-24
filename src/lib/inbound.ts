// Answers the inbound API (/v1/…): the desktop server collects requests, this does the work.

import { desk } from "./store.ts";
import { allowed } from "./privacy.ts";
import { isRunning, outsideInbox, replyAsOutside, say, speakAs } from "./agent.ts";
import { chatList, currentChat, loadChat } from "./chats.ts";
import { holdsHeart } from "./heart.ts";

type Job = { id: string; route: string; params: Record<string, string> };

let active = false;
// whether this page should be collecting requests (set each time the API is set up; the one loop reads it)
let wanted = false;

async function reply(id: string, status: number, body: Record<string, unknown>) {
  await fetch("/api/inbound/reply", { method: "POST", body: JSON.stringify({ id, status, body }) });
}

const err = (code: string, message: string) => ({ ok: false, error: { code, message } });

/** A character voiced from outside, by id or name. */
function outsideChar(want: string) {
  const w = want.trim().toLowerCase();
  if (!w) return undefined;
  return desk().allCharacters().find((x) => x.outside && (x.id === w || x.name.toLowerCase() === w || x.short.toLowerCase() === w));
}

function connection() {
  const c = desk().model.connections.find((x) => x.enabled);
  return c ? { provider: c.label, model: c.model || "(picked automatically)" } : null;
}

async function handle(job: Job) {
  const s = desk();
  const p = job.params;
  const open = () => ({ id: s.chatId, title: currentChat().title, messages: s.messages.length });
  if (job.route === "/v1/status") return reply(job.id, 200, { ok: true, busy: isRunning(), ...connection(), session: open(), version: "3.14.0" });
  if (job.route === "/v1/chats") return reply(job.id, 200, { ok: true, chats: chatList().map((c) => ({ id: c.id, title: c.title, updated: c.updated, messages: c.count, current: c.id === s.chatId })) });
  if (job.route === "/v1/history") {
    const id = p.session || s.chatId;
    if (!chatList().some((c) => c.id === id)) return reply(job.id, 404, err("unknown_chat", "No chat has that id. See /v1/chats."));
    const limit = Math.min(200, Math.max(1, Number(p.limit) || 20));
    // after: only what came after that moment (milliseconds, as `at` gives it), for a caller that polls for answers
    const after = Number(p.after) || 0;
    const rows = (await loadChat(id)).filter((m) => m.kind !== "notice" && !m.pass && (!after || (m.at ?? 0) > after)).slice(-limit);
    return reply(job.id, 200, { ok: true, session: id, now: Date.now(), messages: rows.map((m) => ({ id: m.id, role: m.kind === "human" ? "user" : "assistant", who: m.who, name: m.name, text: m.text, at: m.at, ...(m.rating ? { rating: m.rating } : {}) })) });
  }
  // a character voiced from outside: what's waiting for them from the bridges, and answering there
  if (job.route === "/v1/inbox" || job.route === "/v1/reply") {
    const want = String(p.as ?? "").trim().toLowerCase();
    const c = s.allCharacters().find((x) => x.outside && (x.id === want || x.name.toLowerCase() === want || x.short.toLowerCase() === want));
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
    return reply(job.id, 200, { ok: true, character: now.id, changed: Object.keys(patch), card: { name: now.name, short: now.short, tagline: now.tagline, traits: now.traits, greeting: now.greeting } });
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
      const made = await pictureFor(who?.id ?? "API", { prompt, size: p.size, leave_out: p.leave_out ?? p.negative, inspiration: p.inspiration, album: p.album });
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
      const note = await MAKE_SONG.run(who?.id ?? "API", { title: p.title, style: p.style, lyrics: p.lyrics ?? "", seconds: p.seconds ? Number(p.seconds) : undefined, inspiration: p.inspiration }, { charId: who?.id ?? "API", scope: "locksmith", source: "desk", loaded: new Set() });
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
      const c = s.allCharacters().find((x) => x.outside && (x.id === want || x.name.toLowerCase() === want || x.short.toLowerCase() === want));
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
  const res = await fetch("/api/inbound/config", { method: "POST", body: JSON.stringify({ on, port: a.port, lan: a.lan, token: tok }) });
  const status = (await res.json()) as { ok?: boolean; listening?: boolean; error?: string };
  // setting it up again (React runs start-up effects twice in development) keeps the loop that's running; only
  // switching the API off stops it
  wanted = Boolean(on && status.listening);
  if (wanted && !active) {
    active = true;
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
          } else if (!job.idle) await handle(job);
        } catch {
          await new Promise((x) => setTimeout(x, 3000));
        }
      }
      active = false;
    })();
  }
  return status;
}
