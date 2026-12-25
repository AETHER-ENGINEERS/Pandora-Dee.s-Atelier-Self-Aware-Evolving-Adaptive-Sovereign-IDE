// How requests leave the desktop: straight from the browser (JavaScript fetch), or relayed by the
// desktop's own server with Node (HTTP/HTTPS), cURL or Python. Relaying avoids CORS, the browser
// rule that blocks pages from reading answers from servers that don't opt in (AICord, most SearXNG
// setups, many MCP servers). The request itself is the same either way.

import { gate, workOf } from "./machineGate.ts";

export type Via = "desktop" | "curl" | "python" | "browser";

export const VIA_OPTIONS: { id: Via; label: string; hint: string }[] = [
  { id: "desktop", label: "Desktop relay (HTTP/HTTPS)", hint: "The desktop's server sends it with Node. No CORS problems. Recommended." },
  { id: "curl", label: "cURL", hint: "The desktop's server runs cURL. Needs cURL installed (Windows 10+, macOS and most Linux have it)." },
  { id: "python", label: "Python", hint: "The desktop's server runs Python's urllib. Needs Python installed." },
  { id: "browser", label: "Browser (JavaScript)", hint: "Sent straight from this page. Only works when the server allows it (CORS)." },
];

/** Where Python is, when the person set it (the store fills this in; kept apart to avoid an import loop). */
let pythonPath: () => string | undefined = () => undefined;
export function pythonFrom(fn: () => string | undefined) {
  pythonPath = fn;
}

export type OutInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  signal?: AbortSignal;
  timeout?: number;
  /** Don't follow redirects (a key is in the request: it would go along to wherever the redirect leads). */
  noRedirect?: boolean;
  /** A character's own request: each redirect hop is checked against the local network (these addresses allowed). */
  hopGuard?: { local: string };
};

function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** How the desktop says something to the person (the store fills this in). */
let tell: (text: string) => void = () => {};
export function noticesFrom(fn: (text: string) => void) {
  tell = fn;
}

/** Sites that blocked this page (CORS, or an http site from an https page): this session, they go by the relay. */
const relayed = new Set<string>();

// headers a browser sends without asking the server first; any other header means it asks first (a "preflight"),
// so a CORS refusal then means the request itself never left
const SIMPLE_HEADERS = new Set(["accept", "accept-language", "content-language", "content-type"]);
const SIMPLE_TYPES = /^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)(;|$)/i;

/** May this request be sent again by the relay after the browser was refused? Only when the server can't have
 *  received it already: reading (GET, HEAD), or a request the browser had to ask permission for first. A plain
 *  "simple" POST may have arrived before CORS hid the answer, so it's never sent twice. */
export function safeToResend(init: OutInit): boolean {
  const method = (init.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  if (method !== "POST") return true; // PUT, PATCH, DELETE… always ask first
  const headers = Object.entries(init.headers ?? {});
  if (headers.some(([k]) => !SIMPLE_HEADERS.has(k.toLowerCase()))) return true;
  const type = headers.find(([k]) => k.toLowerCase() === "content-type")?.[1];
  if (type && !SIMPLE_TYPES.test(type)) return true;
  // a string body with no type goes as text/plain (simple); bytes go with no type (simple too)
  return false;
}

/** Has this site blocked the page this session (so its requests go by the relay)? */
export const relaysFor = (url: string) => relayed.has(originOf(url));

/** The browser was refused (and resending is safe): the relay sends it, and this site's requests after it. */
export function relayAfterBlock(url: string, init: OutInit, mixed = false): Promise<Response> {
  const origin = originOf(url);
  if (!relayed.has(origin)) {
    relayed.add(origin);
    tell(`${hostOf(url)} doesn't let pages read its answers (CORS)${mixed ? " or isn't https" : ""}, so the desktop relay sends its requests for now. "Desktop relay" as the connection method makes that permanent.`);
  }
  return outbound(url, init, "desktop");
}

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
};

/** Send a request the chosen way. Answers like fetch() does. "browser" falls back to the desktop relay when the
 *  server blocks the page and resending can't do anything twice (see safeToResend). Each machine does one kind of
 *  work at a time (machineGate.ts): a picture or song waits for the model calls there to finish, and runs alone. */
export async function outbound(url: string, init: OutInit = {}, via: Via = "desktop"): Promise<Response> {
  const kind = workOf(url, init.method ?? "GET", typeof init.body === "string" ? init.body : undefined);
  if (kind === "free") return sendNow(url, init, via);
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return sendNow(url, init, via);
  }
  const end = await gate.enter(host, kind, init.signal);
  let r: Response;
  try {
    r = await sendNow(url, init, via);
  } catch (e) {
    end();
    throw e;
  }
  if (!r.body) {
    end();
    return r;
  }
  // the turn lasts until the answer has been read to the end (a streamed chat, a picture's bytes), or is dropped.
  // An answer nobody goes on reading (only its status looked at) frees the machine after a minute untouched.
  const reader = r.body.getReader();
  let idle: ReturnType<typeof setTimeout> | undefined;
  const untouched = () => {
    clearTimeout(idle);
    idle = setTimeout(end, 60_000);
  };
  untouched();
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      clearTimeout(idle);
      try {
        const { value, done } = await reader.read();
        if (!done) untouched();
        if (done) {
          clearTimeout(idle);
          end();
          c.close();
        } else c.enqueue(value);
      } catch (e) {
        clearTimeout(idle);
        end();
        c.error(e);
      }
    },
    cancel(reason) {
      clearTimeout(idle);
      end();
      return reader.cancel(reason);
    },
  });
  return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers });
}

async function sendNow(url: string, init: OutInit, via: Via): Promise<Response> {
  if (via === "browser") {
    const origin = originOf(url);
    // an http server from an https page is blocked before anything is sent: straight to the relay
    const mixed = typeof location !== "undefined" && location.protocol === "https:" && url.startsWith("http:");
    if (!relayed.has(origin) && !mixed) {
      try {
        return await fetch(url, { method: init.method, headers: init.headers, body: init.body as BodyInit | undefined, signal: init.signal, redirect: init.noRedirect ? "manual" : "follow" });
      } catch (e) {
        if (init.signal?.aborted) throw e;
        if (!safeToResend(init))
          throw new Error(
            `The browser couldn't read ${hostOf(url)}'s answer. It may be blocking pages (CORS), and this request may already have arrived, so it wasn't sent again. Choose "Desktop relay" as the connection method for it.`,
          );
      }
    }
    return relayAfterBlock(url, init, mixed);
  }
  const job = {
    url,
    method: init.method ?? "GET",
    headers: init.headers ?? {},
    via: via === "desktop" ? "node" : via,
    python: via === "python" ? pythonPath() || undefined : undefined,
    timeout: init.timeout,
    ...(init.noRedirect ? { noRedirect: true } : {}),
    ...(init.hopGuard ? { hopGuard: init.hopGuard } : {}),
    ...(init.body instanceof Uint8Array ? { bodyB64: b64(init.body) } : init.body != null ? { body: init.body } : {}),
  };
  await relaySlot(init.signal);
  let r: Response;
  try {
    r = await fetch("/api/relay", { method: "POST", body: JSON.stringify(job), signal: init.signal });
  } catch (e) {
    relayDone();
    throw e;
  }
  const status = Number(r.headers.get("X-Relay-Status") || 0);
  if (!status) {
    relayDone();
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error || `The desktop relay answered ${r.status}.`);
  }
  let headers: Record<string, string> = {};
  try {
    headers = JSON.parse(decodeURIComponent(r.headers.get("X-Relay-Headers") || "%7B%7D")) as Record<string, string>;
  } catch {
    /* none */
  }
  const empty = status === 204 || status === 304 || init.method === "HEAD";
  if (empty || !r.body) relayDone();
  return new Response(empty || !r.body ? null : heldUntilRead(r.body), { status: status < 200 || status > 599 ? 502 : status, headers });
}

// A browser opens at most six connections to the desktop, and a model's answer streams through the relay for minutes.
// With several characters thinking at once, those streams used every connection, and the page could no longer ask for
// the inbound API's next request (outside voices were told "the desktop isn't open"). So at most RELAY_OPEN relayed
// requests are open at a time; the next waits for one to finish. A slot is held until its answer has been read to the
// end (or cancelled), and let go after ten minutes whatever happens.
const RELAY_OPEN = 4;
let relayOpen = 0;
const relayQueue: (() => void)[] = [];
async function relaySlot(signal?: AbortSignal | null) {
  if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
  while (relayOpen >= RELAY_OPEN) {
    // waiting for a slot; a request cancelled meanwhile leaves the line at once (and never takes a wake-up meant for
    // the next one: that starved the whole line while characters cancelled requests)
    const woken = await new Promise<boolean>((res) => {
      const wake = () => (signal?.removeEventListener("abort", gone), res(true));
      const gone = () => {
        const i = relayQueue.indexOf(wake);
        if (i >= 0) relayQueue.splice(i, 1);
        res(false);
      };
      relayQueue.push(wake);
      signal?.addEventListener("abort", gone, { once: true });
    });
    if (!woken) throw signal?.reason ?? new DOMException("Aborted", "AbortError");
  }
  relayOpen++;
}
function relayDone() {
  relayOpen = Math.max(0, relayOpen - 1);
  relayQueue.shift()?.();
}
function heldUntilRead(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    relayDone();
  };
  const timer = setTimeout(finish, 600_000);
  // an answer that goes quiet for three minutes mid-stream (a model server that hung) is stalled: it's cancelled, so
  // its slot doesn't sit taken for the full ten minutes
  const STALL = 180_000;
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        let idle = 0;
        const { value, done: end } = await Promise.race([
          reader.read(),
          new Promise<never>((_, no) => (idle = window.setTimeout(() => no(new Error("The answer stopped coming (nothing for three minutes).")), STALL))),
        ]).finally(() => clearTimeout(idle));
        if (end) {
          finish();
          c.close();
        } else c.enqueue(value);
      } catch (e) {
        finish();
        void reader.cancel(e).catch(() => undefined);
        c.error(e);
      }
    },
    cancel(reason) {
      finish();
      return reader.cancel(reason);
    },
  });
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

// ---------- the same request, written out for other tools ----------

export type Snippet = "curl" | "python" | "js" | "http";

/** A request written as cURL, Python, JavaScript or raw HTTP. Secrets are shown as a variable, never the value. */
export function snippet(kind: Snippet, url: string, init: { method?: string; headers?: Record<string, string>; body?: string }, secrets: Record<string, string> = {}) {
  const method = (init.method ?? "GET").toUpperCase();
  const hide = (v: string) => {
    let out = v;
    for (const [name, value] of Object.entries(secrets)) if (value && value.length >= 4) out = out.split(value).join(kind === "python" ? `{os.environ['${name}']}` : `$${name}`);
    return out;
  };
  const headers = Object.entries(init.headers ?? {}).map(([k, v]) => [k, hide(v)] as const);
  const body = init.body;
  const usesSecret = (v: string) => v.includes("$") || v.includes("os.environ");
  if (kind === "curl")
    return [
      `curl -X ${method} '${url}'`,
      ...headers.map(([k, v]) => `  -H ${usesSecret(v) ? `"${k}: ${v}"` : `'${k}: ${v}'`}`),
      ...(body ? [`  --data-raw '${body.replace(/'/g, "'\\''")}'`] : []),
    ].join(" \\\n");
  if (kind === "python")
    return [
      "import json, os, urllib.request",
      "",
      `req = urllib.request.Request(`,
      `    ${JSON.stringify(url)},`,
      `    method=${JSON.stringify(method)},`,
      `    headers={${headers.map(([k, v]) => `${JSON.stringify(k)}: ${usesSecret(v) ? `f${JSON.stringify(v)}` : JSON.stringify(v)}`).join(", ")}},`,
      ...(body ? [`    data=json.dumps(${pyLiteral(body)}).encode(),`] : []),
      ")",
      "with urllib.request.urlopen(req) as r:",
      "    print(r.status, r.read().decode())",
    ].join("\n");
  if (kind === "js")
    return [
      `const res = await fetch(${JSON.stringify(url)}, {`,
      `  method: ${JSON.stringify(method)},`,
      `  headers: { ${headers.map(([k, v]) => `${JSON.stringify(k)}: ${usesSecret(v) ? `\`${v.replace(/\$([A-Z0-9_]+)/g, "${process.env.$1}")}\`` : JSON.stringify(v)}`).join(", ")} },`,
      ...(body ? [`  body: JSON.stringify(${body}),`] : []),
      "});",
      "console.log(res.status, await res.text());",
    ].join("\n");
  const u = new URL(url);
  return [`${method} ${u.pathname}${u.search} HTTP/1.1`, `Host: ${u.host}`, ...headers.map(([k, v]) => `${k}: ${v}`), "", body ?? ""].join("\n");
}

/** JSON text as a Python literal (True/False/None, nested and indented). */
function pyLiteral(json: string) {
  const py = (v: unknown, pad: string): string => {
    if (v === null) return "None";
    if (v === true) return "True";
    if (v === false) return "False";
    if (typeof v === "number" || typeof v === "string") return JSON.stringify(v);
    const inner = `${pad}    `;
    if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + py(x, inner)).join(",\n")}\n${pad}]` : "[]";
    const entries = Object.entries(v as Record<string, unknown>);
    return entries.length ? `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${py(x, inner)}`).join(",\n")}\n${pad}}` : "{}";
  };
  try {
    return py(JSON.parse(json), "    ");
  } catch {
    return JSON.stringify(json);
  }
}
