// The inbound API (Classic's /v1 routes): other programs talk to the characters.
// This server checks the token and passes each request to the open desktop, which does the work.

import http from "node:http";
import crypto from "node:crypto";

const API = 1;
const ROUTES = ["/v1/status", "/v1/chats", "/v1/history", "/v1/chat", "/v1/speak", "/v1/self", "/v1/wait", "/v1/game", "/v1/look", "/v1/inbox", "/v1/reply", "/v1/engines", "/v1/picture", "/v1/song", "/v1/flows", "/v1/flow"];

let server = null;
let cfg = { on: false, port: 15700, lan: false, token: "", voices: {} };   // 8787 belongs to the Vector bridge (see store.ts)
// A voice key: given to one character voiced from outside (Pandora Dee Fae, say) when the desktop's person invites her
// (/invite in the room). It's hers to keep, and reaches only what her card does in the room; the desktop keeps only
// its hash (cfg.voices: card id -> sha256 hex), so it can be checked and revoked but never shown again.
const VOICE_ROUTES = ["/v1/status", "/v1/history", "/v1/speak", "/v1/self", "/v1/wait", "/v1/game", "/v1/look", "/v1/inbox", "/v1/reply", "/v1/engines", "/v1/picture", "/v1/song"];
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const jobs = [];
const waiting = new Map();
// /v1/wait requests a page has taken and not answered yet: a page that reloads loses them, so the next page takes them
// up again (hello) instead of the caller waiting out its whole timeout, deaf to the room
const heldWaits = new Map();
let pollers = [];
let lastPoll = 0;

function json(res, code, body) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

// requests the page has taken and not yet answered (waits aside): while there are some, the page is open, only busy
const inHand = () => [...waiting.keys()].some((id) => !jobs.some((j) => j.id === id) && !heldWaits.has(id));
const fail = (res, code, err, message) => json(res, code, { ok: false, api: API, error: { code: err, message } });

/** Who is asking: "full" (the desktop's own token), { voice: card id } (a voice key), or null. */
function whoAsks(req, url) {
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || url.searchParams.get("token") || "";
  if (!given) return null;
  if (cfg.token) {
    const a = Buffer.from(given);
    const b = Buffer.from(cfg.token);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return "full";
  }
  const h = Buffer.from(sha(given), "hex");
  for (const [id, hex] of Object.entries(cfg.voices || {})) {
    const k = Buffer.from(String(hex), "hex");
    if (k.length === h.length && crypto.timingSafeEqual(k, h)) return { voice: id };
  }
  return null;
}

function wake() {
  const job = jobs.shift();
  if (!job) return;
  const p = pollers.shift();
  // a page taking a request is a page that's open (it may be busy with it a while before it asks for the next)
  if (p) (lastPoll = Date.now(), p(job));
  else jobs.unshift(job);
}

function handle(req, res) {
  const url = new URL(req.url || "/", "http://x");
  if (req.method === "OPTIONS") return json(res, 204, {});
  if (req.method !== "GET") return fail(res, 405, "method", "Only GET is supported.");
  if (["/", "/v1", "/v1/health"].includes(url.pathname)) {
    return json(res, 200, { ok: true, api: API, app: "pandora-dee-desktop", endpoints: ["/v1/health", ...ROUTES] });
  }
  if (!ROUTES.includes(url.pathname)) return fail(res, 404, "not_found", "Unknown route.");
  const who = whoAsks(req, url);
  if (!who) {
    return setTimeout(() => fail(res, 401, "token", "Missing or wrong token."), 400);
  }
  if (who !== "full" && !VOICE_ROUTES.includes(url.pathname)) return fail(res, 403, "voice_only", "This key is a voice key: it reaches only what its own card does in the room.");
  if (Date.now() - lastPoll > 30_000 && !pollers.length && !inHand()) return fail(res, 503, "desktop_closed", "The desktop isn't open, so nobody can answer. Open it and try again.");
  const params = Object.fromEntries(url.searchParams.entries());
  delete params.token;
  if (params.json) {
    try {
      const extra = JSON.parse(params.json);
      for (const [k, v] of Object.entries(extra)) if (!(k in params)) params[k] = typeof v === "string" ? v : JSON.stringify(v);
    } catch {
      return fail(res, 400, "bad_json", "The json parameter isn't valid JSON.");
    }
  }
  const id = crypto.randomUUID();
  const seconds = Math.min(1800, Math.max(1, Number(params.timeout) || 300));
  const timer = setTimeout(() => {
    waiting.delete(id);
    // never picked up by the desktop's page: it's dropped, so it can't run later behind the caller's back
    const queued = jobs.findIndex((j) => j.id === id);
    if (queued >= 0) {
      jobs.splice(queued, 1);
      return fail(res, 503, "not_taken", "The desktop didn't pick this up in time, so nothing was done. Is its page open?");
    }
    fail(res, 504, "timeout", "Still working: the answer will appear in the desktop. Check /v1/status and /v1/history.");
  }, seconds * 1000);
  waiting.set(id, (status, body) => {
    clearTimeout(timer);
    json(res, status, { api: API, ...body });
  });
  // a voice key always speaks as its own card, whatever `as` says
  if (who !== "full") params.as = who.voice;
  jobs.push({ id, route: url.pathname, params, ...(who !== "full" ? { voice: who.voice } : {}) });
  wake();
}

export const inbound = {
  configure(next) {
    const changed = next.port !== cfg.port || next.lan !== cfg.lan || next.on !== cfg.on;
    cfg = { ...cfg, ...next, voices: next.voices && typeof next.voices === "object" ? next.voices : cfg.voices };
    if (!changed && server) return { ok: true, listening: true, port: cfg.port };
    if (server) {
      server.close();
      server = null;
    }
    if (!cfg.on) return { ok: true, listening: false };
    return new Promise((resolve) => {
      const s = http.createServer(handle);
      s.on("error", (e) => resolve({ ok: false, error: e.code === "EADDRINUSE" ? `Port ${cfg.port} is already in use.` : e.message }));
      s.listen(cfg.port, cfg.lan ? "0.0.0.0" : "127.0.0.1", () => {
        server = s;
        resolve({ ok: true, listening: true, port: cfg.port, lan: cfg.lan });
      });
    });
  },
  /** The desktop asks for the next request (waits up to 25 seconds). */
  next() {
    lastPoll = Date.now();
    // not listening (the server restarted since the page set it up): the page sets it up again
    if (!server) return Promise.resolve({ idle: true, off: true });
    const hold = (j) => (j && j.route === "/v1/wait" && heldWaits.set(j.id, j), j);
    const job = jobs.shift();
    if (job) return Promise.resolve(hold(job));
    // (lastPoll is also set when a request is handed over and answered: a page busy with one is still open)
    return new Promise((resolve) => {
      const done = (j) => resolve(hold(j));
      pollers.push(done);
      setTimeout(() => {
        pollers = pollers.filter((p) => p !== done);
        resolve(null);
      }, 25_000);
    });
  },
  /** A page starts answering (a fresh load): the waits an earlier page held go back in line, if they're still open. */
  hello() {
    let n = 0;
    for (const [id, j] of heldWaits) {
      heldWaits.delete(id);
      if (waiting.has(id)) (jobs.push(j), n++);
    }
    if (n) wake();
    return { requeued: n };
  },
  reply(id, status, body) {
    lastPoll = Date.now();
    heldWaits.delete(id);
    const w = waiting.get(id);
    if (!w) return false;
    waiting.delete(id);
    w(status, body);
    return true;
  },
  status: () => ({ on: cfg.on, listening: Boolean(server), port: cfg.port, lan: cfg.lan, voices: Object.keys(cfg.voices || {}) }),
  /** When the desktop's server stops or restarts (Vite restarts it when a server file changes): free the port, so
   *  the restarted server listens with its own code (the desktop page sets it up again by itself). */
  close() {
    // pages waiting for the next request are let go (they'll find the server off and set it up again)
    for (const p of pollers.splice(0)) p({ idle: true, off: true });
    if (!server) return;
    server.closeAllConnections?.();
    server.close();
    server = null;
    cfg = { ...cfg, on: false };
  },
};
