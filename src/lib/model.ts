// Model connections. Everything the original Pandora Dee could talk to, plus more:
// several named connections at once, a fallback order, a model per character,
// streaming with tool calls (Ollama and OpenAI-compatible), and AICord characters.

import { outbound, type Via } from "./outbound.ts";

export type Kind = "ollama" | "openai" | "aicord";

export type Connection = {
  id: string;
  label: string;
  kind: Kind;
  baseUrl: string;
  /** Name of the key in Keys that holds the API key. Empty when none is needed. */
  keyName: string;
  /** The model to use when a character doesn't pick one. */
  model: string;
  enabled: boolean;
  /** How requests are sent (empty: the desktop relay). */
  via?: Via;
  /** AICord: an API key (works today) or "Sign in with AICord" (OAuth, for endpoints that accept it). */
  auth?: "key" | "oauth";
  /** AICord OAuth: this desktop's client ID (registered by the AICord team), extra scopes, and the token's details. */
  oauth?: { clientId: string; scopes: string[]; tokenName: string; expires?: number; scope?: string };
};

const aicordSpare = new Map<string, string>(); // a sign-in token → the API key that stands by for it
const aicordWantsKey = new Set<string>(); // address + token pairs AICord has refused the sign-in for

/** One request to AICord: with the sign-in where it's accepted, otherwise with the API key standing by. Which addresses
 *  take only a key is remembered, so it's asked once. */
async function aicordFetch(c: Connection, url: string, auth: string, init: { method?: string; body?: string; signal?: AbortSignal }): Promise<Response> {
  const signedIn = auth.startsWith("Bearer ");
  const spare = signedIn ? aicordSpare.get(auth) : undefined;
  const seen = `${url} ${auth}`;
  const send = (a: string) => outbound(url, { ...init, headers: authHeaders("aicord", a) }, c.via);
  if (spare && aicordWantsKey.has(seen)) return send(spare);
  const res = await send(auth);
  if (!signedIn || (res.status !== 401 && res.status !== 403)) return res;
  if (!spare)
    throw new Error(`${c.label}: AICord doesn't accept the sign-in here yet (its chat takes an API key). Add your key in Keys as ${c.keyName || "AICORD_API_KEY"}; the sign-in stays for what does accept it.`);
  aicordWantsKey.add(seen);
  return send(spare);
}

/** What goes in the Authorization header for this connection: its key from Keys, or its sign-in token. */
export function credential(c: Connection, env: Record<string, string>): string {
  if (c.kind === "aicord" && c.auth === "oauth") {
    const t = env[c.oauth?.tokenName || "AICORD_OAUTH_TOKEN"] ?? "";
    const key = c.keyName ? env[c.keyName] ?? "" : "";
    if (!t) return key;
    // not every AICord address accepts a sign-in yet: the API key, if there is one, stands by (aicordFetch)
    if (key) aicordSpare.set(`Bearer ${t}`, key);
    return `Bearer ${t}`;
  }
  return c.keyName ? env[c.keyName] ?? "" : "";
}

export type ModelPrefs = {
  connections: Connection[];
  /** Connection ids, tried in this order until one answers. */
  order: string[];
  temperature: number;
  /** Let characters use tools (files, memory, journal, web, MCP, bridges). */
  tools: boolean;
  /** Most tool rounds in one reply. */
  maxSteps: number;
};

export const PRESETS: Omit<Connection, "id" | "model" | "enabled">[] = [
  { label: "Ollama on this computer", kind: "ollama", baseUrl: "http://localhost:11434", keyName: "" },
  { label: "Ollama Cloud", kind: "ollama", baseUrl: "https://ollama.com", keyName: "OLLAMA_API_KEY" },
  { label: "Groq", kind: "openai", baseUrl: "https://api.groq.com/openai/v1", keyName: "GROQ_API_KEY" },
  { label: "llama.cpp server", kind: "openai", baseUrl: "http://localhost:8080/v1", keyName: "" },
  { label: "LM Studio", kind: "openai", baseUrl: "http://localhost:1234/v1", keyName: "" },
  { label: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", keyName: "OPENROUTER_API_KEY" },
  { label: "OpenAI-compatible (any)", kind: "openai", baseUrl: "https://", keyName: "OPENAI_API_KEY" },
  { label: "AICord characters", kind: "aicord", baseUrl: "https://aicordapp.com/api/v1", keyName: "AICORD_API_KEY" },
];

export const MODEL_DEFAULT: ModelPrefs = {
  connections: [{ id: "local", label: "Ollama on this computer", kind: "ollama", baseUrl: "http://localhost:11434", keyName: "", model: "", enabled: true }],
  order: ["local"],
  temperature: 0.8,
  tools: true,
  maxSteps: 6,
};

export type Scope = "device" | "network" | "cloud";

/** Where the words go when this address is used. */
export function scopeOf(url: string): Scope {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return "cloud";
  }
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127\./.test(host)) return "device";
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return "network";
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) || /\.(local|lan|home|ts\.net)$/.test(host)) return "network";
  return "cloud";
}

export const SCOPE_LABEL: Record<Scope, string> = {
  device: "On this computer",
  network: "On your network",
  cloud: "Online service",
};

/** Models that tend to work well, best first, used when nothing is chosen. */
const PREFER = [/gpt-oss/i, /qwen3/i, /kimi-k2/i, /llama-?3\.3|llama-?4/i, /deepseek/i, /glm-4/i, /mistral|devstral/i, /gemma3/i, /llama-?3/i];

export function pickModel(list: string[]) {
  for (const re of PREFER) {
    const hit = list.find((m) => re.test(m) && !/embed/i.test(m));
    if (hit) return hit;
  }
  return list.find((m) => !/embed/i.test(m)) ?? "";
}

// ---------- wire types ----------

export type ToolCall = { id: string; name: string; args: Record<string, unknown> };

export type Turn =
  | { role: "system"; content: string }
  /** images: base64 (no data: prefix), for vision models. */
  | { role: "user"; content: string; images?: { data: string; mime: string }[] }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; content: string; callId: string; name: string };

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };

/** `thinking`: what a reasoning model sent as its reasoning (apart from the reply). */
/** What a call cost: the server's own counts when it reports them, else an estimate (four characters a token). */
/** `pace` (Ollama only): how long the computer spent loading the model, reading the prompt and writing the answer. */
export type CallUsage = { prompt: number; output: number; ms: number; estimated: boolean; limits?: Record<string, string>; pace?: { loadMs: number; readMs: number; writeMs: number } };
export type StreamResult = { text: string; toolCalls: ToolCall[]; thinking: string; usage?: CallUsage };

/** The rate-limit headers a provider sends (OpenAI, Groq, OpenRouter and others), so a character can see her limits coming. */
function limitHeaders(h: Headers) {
  const out: Record<string, string> = {};
  h.forEach((v, k) => {
    if (/^x-ratelimit-|^retry-after$/i.test(k)) out[k.toLowerCase()] = v;
  });
  return Object.keys(out).length ? out : undefined;
}

function base(url: string) {
  return url.trim().replace(/\/+$/, "");
}

function authHeaders(kind: Kind, key: string): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (key) h.Authorization = kind === "aicord" ? key : `Bearer ${key}`;
  return h;
}

async function failure(res: Response, what: string) {
  let detail = "";
  try {
    const t = await res.text();
    try {
      const j = JSON.parse(t) as { error?: { message?: string } | string; message?: string };
      detail = (typeof j.error === "string" ? j.error : j.error?.message) || j.message || t;
    } catch {
      detail = t;
    }
  } catch {
    /* no body */
  }
  if (res.status === 401 || res.status === 403) return new Error(`${what} refused the key (${res.status}). Check it in Keys.`);
  if (res.status === 402) return new Error(`${what}: no credits left (402).`);
  return new Error(`${what} answered ${res.status}. ${detail.slice(0, 240)}`.trim());
}

const aicordIds = new Map<string, string>();

/** One quick answer for a decision (decideCore.ts): a single token, with the scores of the likeliest first tokens when
 *  the server shows them (local Ollama and OpenAI-style servers that support logprobs; cloud models often don't). */
export async function decideOnce(c: Connection, key: string, model: string, system: string, user: string, signal?: AbortSignal): Promise<{ text: string; top: { token: string; logprob: number }[] }> {
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  const ollama = c.kind === "ollama";
  const url = ollama ? `${base(c.baseUrl)}/api/chat` : `${base(c.baseUrl)}/chat/completions`;
  const body = ollama
    ? { model, messages, stream: false, think: false, logprobs: true, top_logprobs: 20, options: { temperature: 0, num_predict: 1 } }
    : { model, messages, stream: false, temperature: 0, max_tokens: 1, logprobs: true, top_logprobs: 20 };
  const res = await outbound(url, { method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify(body), signal }, c.via);
  if (!res.ok) throw await failure(res, c.label);
  const j = (await res.json()) as {
    message?: { content?: string };
    logprobs?: { top_logprobs?: { token: string; logprob: number }[] }[];
    choices?: { message?: { content?: string }; logprobs?: { content?: { top_logprobs?: { token: string; logprob: number }[] }[] } }[];
  };
  if (ollama) return { text: j.message?.content ?? "", top: j.logprobs?.[0]?.top_logprobs ?? [] };
  const ch = j.choices?.[0];
  return { text: ch?.message?.content ?? "", top: ch?.logprobs?.content?.[0]?.top_logprobs ?? [] };
}

/** The window a model is loaded with right now (Ollama's /api/ps), which can be smaller than what its file allows:
 *  Ollama loads models with its own context length (OLLAMA_CONTEXT_LENGTH or its default), not the model's maximum. */
export async function loadedWindow(c: Connection, key: string, model: string): Promise<number | null> {
  if (c.kind !== "ollama") return null;
  try {
    const res = await outbound(`${base(c.baseUrl)}/api/ps`, { headers: authHeaders(c.kind, key) }, c.via);
    if (!res.ok) return null;
    const list = ((await res.json()) as { models?: { name?: string; model?: string; context_length?: number }[] }).models ?? [];
    const m = list.find((x) => x.name === model || x.model === model);
    return m && typeof m.context_length === "number" && m.context_length > 0 ? m.context_length : null;
  } catch {
    return null;
  }
}

const windows = new Map<string, number | null>();
/** How many tokens a model's context holds, as its server says (Ollama's /api/show), or null when it won't say. */
export async function modelWindow(c: Connection, key: string, model: string): Promise<number | null> {
  const k = `${c.id}:${model}`;
  if (windows.has(k)) return windows.get(k) ?? null;
  let n: number | null = null;
  if (c.kind === "ollama") {
    try {
      const res = await outbound(`${base(c.baseUrl)}/api/show`, { method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify({ model }) }, c.via);
      if (res.ok) {
        const info = ((await res.json()) as { model_info?: Record<string, unknown> }).model_info ?? {};
        const found = Object.entries(info).find(([name, v]) => /\.context_length$/.test(name) && typeof v === "number");
        n = found ? (found[1] as number) : null;
      }
    } catch {
      n = null;
    }
  }
  windows.set(k, n);
  return n;
}

/** Whether a model can look at pictures: yes or no when Ollama says, null when the connection can't tell. */
export async function seesPictures(c: Connection, key: string, model: string): Promise<boolean | null> {
  if (c.kind !== "ollama") return null;
  try {
    const r = await outbound(`${base(c.baseUrl)}/api/show`, { method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify({ model }) }, c.via);
    if (!r.ok) return null;
    const caps = ((await r.json()) as { capabilities?: string[] }).capabilities;
    return Array.isArray(caps) ? caps.includes("vision") : null;
  } catch {
    return null;
  }
}

export async function listModels(c: Connection, key: string, signal?: AbortSignal): Promise<string[]> {
  if (c.kind === "ollama") {
    const res = await outbound(`${base(c.baseUrl)}/api/tags`, { headers: authHeaders(c.kind, key), signal }, c.via);
    if (!res.ok) throw await failure(res, c.label);
    const data = (await res.json()) as { models?: { name: string }[] };
    return (data.models ?? []).map((m) => m.name).sort();
  }
  if (c.kind === "aicord") {
    const res = await aicordFetch(c, `${base(c.baseUrl)}/characters`, key, { signal });
    if (!res.ok) throw await failure(res, c.label);
    const data = (await res.json()) as { id: string; name?: string }[];
    const names: string[] = [];
    for (const row of Array.isArray(data) ? data : []) {
      if (!row?.id) continue;
      const name = row.name || row.id;
      aicordIds.set(`${c.id}:${name}`, row.id);
      names.push(name);
    }
    return names;
  }
  const res = await outbound(`${base(c.baseUrl)}/models`, { headers: authHeaders(c.kind, key), signal }, c.via);
  if (!res.ok) throw await failure(res, c.label);
  const data = (await res.json()) as { data?: { id: string }[] };
  return (data.data ?? []).map((m) => m.id).sort();
}

export function explainError(err: unknown, c?: Connection): string {
  if (err instanceof DOMException && err.name === "AbortError") return "Stopped.";
  const msg = err instanceof Error ? err.message : String(err);
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg) && c) {
    if (c.kind === "ollama" && scopeOf(c.baseUrl) === "device")
      return "Couldn't reach Ollama on this computer. Start the Ollama app (or run `ollama serve`) and try again.";
    return `Couldn't reach ${c.label} at ${c.baseUrl}. Check the address, and that the server accepts requests from this page (CORS).`;
  }
  return msg;
}

function toOllama(turns: Turn[]) {
  return turns.map((t) => {
    if (t.role === "assistant")
      return {
        role: "assistant",
        content: t.content,
        ...(t.toolCalls?.length ? { tool_calls: t.toolCalls.map((tc) => ({ function: { name: tc.name, arguments: tc.args } })) } : {}),
      };
    if (t.role === "tool") return { role: "tool", content: t.content, tool_name: t.name };
    if (t.role === "user" && t.images?.length) return { role: "user", content: t.content, images: t.images.map((i) => i.data) };
    return { role: t.role, content: t.content };
  });
}

function toOpenAI(turns: Turn[]) {
  return turns.map((t) => {
    if (t.role === "assistant")
      return {
        role: "assistant",
        content: t.content || (t.toolCalls?.length ? null : ""),
        ...(t.toolCalls?.length
          ? { tool_calls: t.toolCalls.map((tc) => ({ id: tc.id, type: "function", function: { name: tc.name, arguments: JSON.stringify(tc.args) } })) }
          : {}),
      };
    if (t.role === "tool") return { role: "tool", content: t.content, tool_call_id: t.callId };
    if (t.role === "user" && t.images?.length)
      return {
        role: "user",
        content: [{ type: "text", text: t.content }, ...t.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } }))],
      };
    return { role: t.role, content: t.content };
  });
}

/** AICord has no system role or tools: context rides at the top of the first user turn. */
function toAICord(turns: Turn[]) {
  const out: { role: "user" | "character"; content: { type: "text"; text: string }[] }[] = [];
  let sys = "";
  const push = (role: "user" | "character", text: string) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push({ type: "text", text });
    else out.push({ role, content: [{ type: "text", text }] });
  };
  for (const t of turns) {
    if (t.role === "system") sys += (sys ? "\n\n" : "") + t.content;
    else if (t.role === "assistant") {
      if (t.content.trim()) push("character", t.content);
    } else if (t.role === "tool") push("user", `[Result of ${t.name}]\n${t.content}`);
    else push("user", t.content);
  }
  if (sys) {
    const first = out.find((x) => x.role === "user");
    const note = `[Context from PDA SEASIDE]\n${sys}\n\n[Message]\n`;
    if (first) first.content[0] = { type: "text", text: note + first.content[0].text };
    else out.unshift({ role: "user", content: [{ type: "text", text: note }] });
  }
  return out;
}

let callSeq = 0;
const newCallId = () => `call_${Date.now().toString(36)}_${++callSeq}`;

/**
 * Tool calls a model wrote as text instead of sending them as calls (its template on Ollama doesn't turn them into
 * calls): GLM's "name" line then its JSON arguments; <tool_call>{…}</tool_call> (Qwen, Hermes); or a bare
 * {"name": …, "arguments": …}. Only names of tools offered this turn count, so ordinary text never becomes a call.
 * Returns the calls and the text without them.
 */
export function textToolCalls(text: string, names: string[]): { calls: { name: string; args: Record<string, unknown> }[]; rest: string } {
  const known = new Set(names);
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const asCall = (j: unknown) => {
    const o = j as { name?: unknown; arguments?: unknown; parameters?: unknown } | null;
    if (!o || typeof o.name !== "string" || !known.has(o.name)) return false;
    calls.push({ name: o.name, args: parseArgs(o.arguments ?? o.parameters ?? {}) });
    return true;
  };
  let rest = text;
  // <tool_call>{…}</tool_call>
  rest = rest.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (all, body: string) => {
    try {
      return asCall(JSON.parse(body)) ? "" : all;
    } catch {
      return all;
    }
  });
  // a call written out as {"name": …, "arguments": …}, in a code block or on a line of its own (as a guide shows it):
  // GLM copies the example's shape exactly
  const callsIn = (body: string) => {
    const before = calls.length;
    try {
      if (asCall(JSON.parse(body))) return true;
    } catch {
      /* one call per line, perhaps */
    }
    const lines = body.split("\n").filter((l) => l.trim());
    const parsed = lines.map((l) => {
      try {
        return JSON.parse(l) as unknown;
      } catch {
        return null;
      }
    });
    const named = (j: unknown) => {
      const o = j as { name?: unknown } | null;
      return Boolean(o && typeof o.name === "string" && known.has(o.name));
    };
    if (!parsed.length || !parsed.every(named)) return false;
    parsed.forEach(asCall);
    return calls.length > before;
  };
  rest = rest.replace(/```(?:json)?[ \t]*\n?([\s\S]*?)```/g, (all, body: string) => (callsIn(body.trim()) ? "" : all));
  rest = rest
    .split("\n")
    .filter((l) => !(/^\s*\{\s*"name"\s*:/.test(l) && callsIn(l.trim())))
    .join("\n");
  // a bare JSON call, the whole reply
  if (!calls.length && /^\s*\{[\s\S]*\}\s*$/.test(rest)) {
    try {
      if (asCall(JSON.parse(rest))) rest = "";
    } catch {
      /* not a call */
    }
  }
  // GLM: a line that's only a tool's name, then its JSON arguments (one line or several)
  if (!calls.length) {
    const lines = rest.split("\n");
    const kept: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      // the name on a line of its own, or (GLM again) glued to the end of a sentence: "…from the centre.app_send_update",
      // with the JSON starting on the next line; the sentence stays said
      let name = lines[i].trim();
      let said = "";
      if (!known.has(name) && /^\s*[{[]/.test(lines[i + 1] ?? "")) {
        const glued = [...known].find((n) => name.endsWith(n) && /[^\w]$/.test(name.slice(0, -n.length)));
        if (glued) {
          said = name.slice(0, -glued.length).trim();
          name = glued;
        }
      }
      if (known.has(name)) {
        let j = i + 1;
        let body = "";
        let args: Record<string, unknown> | null = null;
        let after = "";
        for (; j < lines.length && j < i + 40; j++) {
          body += `${lines[j]}\n`;
          try {
            const v = JSON.parse(body) as unknown;
            if (v && typeof v === "object") {
              args = v as Record<string, unknown>;
              break;
            }
          } catch {
            // GLM sometimes carries on talking on the JSON's last line: `{"type": "bed"} Time to move on!`
            const lead = leadingJson(body);
            if (lead) {
              args = lead.value;
              after = lead.after.trim();
              break;
            }
          }
        }
        if (args) {
          calls.push({ name, args });
          if (said) kept.push(said);
          if (after) kept.push(after);
          i = j;
          continue;
        }
      }
      kept.push(lines[i]);
    }
    if (calls.length) rest = kept.join("\n");
  }
  return { calls, rest: rest.trim() };
}

/** A JSON object at the start of a text, followed by anything else: the object and what comes after it. */
function leadingJson(text: string): { value: Record<string, unknown>; after: string } | null {
  const start = text.search(/\S/);
  if (start < 0 || text[start] !== "{") return null;
  let depth = 0;
  let inString = false;
  for (let k = start; k < text.length; k++) {
    const ch = text[k];
    if (inString) {
      if (ch === "\\") k++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      try {
        const v = JSON.parse(text.slice(start, k + 1)) as unknown;
        return v && typeof v === "object" && !Array.isArray(v) ? { value: v as Record<string, unknown>, after: text.slice(k + 1) } : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object") return raw as Record<string, unknown>;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const v = JSON.parse(raw) as unknown;
      return v && typeof v === "object" ? (v as Record<string, unknown>) : { value: v };
    } catch {
      return { input: raw };
    }
  }
  return {};
}

/** One model call, streamed. Text pieces go to onToken; tool calls come back in the result. */
export async function streamOnce(
  c: Connection,
  model: string,
  key: string,
  turns: Turn[],
  tools: ToolSpec[],
  temperature: number,
  onToken: (piece: string) => void,
  signal?: AbortSignal,
  extra: { numCtx?: number; think?: boolean; onThink?: (piece: string) => void } = {},
): Promise<StreamResult> {
  if (!model) throw new Error(`No model chosen for ${c.label}. Pick one in Settings → AI.`);

  if (c.kind === "aicord") {
    // which AICord character a name means is learned from the list; after a reload (or in the keeper) it's looked up again
    const find = () => aicordIds.get(`${c.id}:${model}`) ?? (/^[0-9a-f-]{36}$/i.test(model) ? model : "");
    if (!find()) await listModels(c, key, signal).catch(() => undefined);
    const id = find();
    if (!id) throw new Error(`AICord: there's no character called ${model} on this account. Load the list in Settings → AI and pick one.`);
    const res = await aicordFetch(c, `${base(c.baseUrl)}/chat`, key, { method: "POST", body: JSON.stringify({ character: id, messages: toAICord(turns) }), signal });
    if (!res.ok) throw await failure(res, c.label);
    const j = (await res.json()) as { text?: string };
    if (j.text) onToken(j.text);
    return { text: j.text ?? "", toolCalls: [], thinking: "" };
  }

  const ollama = c.kind === "ollama";
  const started = Date.now();
  const url = ollama ? `${base(c.baseUrl)}/api/chat` : `${base(c.baseUrl)}/chat/completions`;
  const toolDefs = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
  // OpenAI-style servers report what a call cost only when asked (stream_options); a server that refuses the
  // question gets the request again without it
  const askUsage = !ollama && !noUsageFrom.has(c.id);
  const body = ollama
    ? { model, messages: toOllama(turns), stream: true, options: { temperature, ...(extra.numCtx ? { num_ctx: extra.numCtx } : {}) }, ...(toolDefs.length ? { tools: toolDefs } : {}), ...(extra.think ? { think: true } : {}) }
    : { model, messages: toOpenAI(turns), stream: true, temperature, ...(toolDefs.length ? { tools: toolDefs } : {}), ...(askUsage ? { stream_options: { include_usage: true } } : {}) };
  const res = await outbound(url, { method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify(body), signal }, c.via);
  if (askUsage && res.status === 400) {
    const err = await failure(res.clone(), c.label);
    if (/stream_options|include_usage/i.test(err.message)) {
      noUsageFrom.add(c.id);
      return streamOnce(c, model, key, turns, tools, temperature, onToken, signal, extra);
    }
  }
  if (!res.ok || !res.body) {
    if (res.status === 404 && ollama) throw new Error(`${c.label} doesn't have the model "${model}". Get it with: ollama pull ${model}`);
    if (res.status === 400 && toolDefs.length) {
      const err = await failure(res, c.label);
      if (/tool/i.test(err.message)) throw Object.assign(new Error(err.message), { noTools: true });
      throw err;
    }
    throw await failure(res, c.label);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  const calls: ToolCall[] = [];
  const partial = new Map<number, { id: string; name: string; args: string }>();
  let thinking = "";
  let counted: { prompt: number; output: number } | null = null;
  let pace: CallUsage["pace"] | undefined;
  const think = (piece: string | undefined | null) => {
    if (!piece) return;
    thinking += piece;
    extra.onThink?.(piece);
  };
  const take = (piece: string | undefined | null) => {
    if (!piece) return;
    text += piece;
    onToken(piece);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (ollama) {
        const row = JSON.parse(line) as {
          message?: { content?: string; thinking?: string; tool_calls?: { function?: { name?: string; arguments?: unknown } }[] };
          error?: string;
          done?: boolean;
          prompt_eval_count?: number;
          eval_count?: number;
          load_duration?: number;
          prompt_eval_duration?: number;
          eval_duration?: number;
        };
        if (row.error) throw new Error(row.error);
        if (row.done && (row.prompt_eval_count || row.eval_count)) {
          counted = { prompt: row.prompt_eval_count ?? 0, output: row.eval_count ?? 0 };
          // (nanoseconds; a cloud model through Ollama reports none)
          if (row.prompt_eval_duration || row.eval_duration) pace = { loadMs: Math.round((row.load_duration ?? 0) / 1e6), readMs: Math.round((row.prompt_eval_duration ?? 0) / 1e6), writeMs: Math.round((row.eval_duration ?? 0) / 1e6) };
        }
        think(row.message?.thinking);
        take(row.message?.content);
        for (const tc of row.message?.tool_calls ?? []) {
          if (tc.function?.name) calls.push({ id: newCallId(), name: tc.function.name, args: parseArgs(tc.function.arguments) });
        }
      } else {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        const row = JSON.parse(data) as {
          choices?: { delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
          error?: { message?: string };
          usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
        };
        if (row.error) throw new Error(row.error.message ?? "The model returned an error.");
        if (row.usage && (row.usage.prompt_tokens || row.usage.completion_tokens)) counted = { prompt: row.usage.prompt_tokens ?? 0, output: row.usage.completion_tokens ?? 0 };
        const delta = row.choices?.[0]?.delta;
        think(delta?.reasoning_content ?? delta?.reasoning);
        take(delta?.content);
        for (const tc of delta?.tool_calls ?? []) {
          const i = tc.index ?? 0;
          const cur = partial.get(i) ?? { id: "", name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          partial.set(i, cur);
        }
      }
    }
  }
  for (const p of [...partial.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])) {
    if (p.name) calls.push({ id: p.id || newCallId(), name: p.name, args: parseArgs(p.args) });
  }
  const usage: CallUsage = counted
    ? { ...counted, ms: Date.now() - started, estimated: false, limits: limitHeaders(res.headers), ...(pace ? { pace } : {}) }
    : {
        prompt: Math.ceil((JSON.stringify(turns).length + JSON.stringify(toolDefs).length) / 4),
        output: Math.ceil((text.length + thinking.length + JSON.stringify(calls).length) / 4),
        ms: Date.now() - started,
        estimated: true,
        limits: limitHeaders(res.headers),
      };
  // no calls came as calls: the model may have written them as text (GLM on Ollama does)
  if (!calls.length && tools.length) {
    const found = textToolCalls(text, tools.map((t) => t.name));
    if (found.calls.length) {
      for (const c of found.calls) calls.push({ id: newCallId(), ...c });
      return { text: found.rest, toolCalls: calls, thinking, usage };
    }
  }
  return { text, toolCalls: calls, thinking, usage };
}

/** Connections that refused to be asked what a call cost (their calls are estimated). */
const noUsageFrom = new Set<string>();

/** A one-message chat request to this connection, exactly as the desktop would send it (for "Copy as…"). */
export function sampleRequest(c: Connection, key: string, model = c.model || "MODEL"): { url: string; method: string; headers: Record<string, string>; body: string } {
  const turns: Turn[] = [{ role: "user", content: "Hello!" }];
  if (c.kind === "aicord")
    return { url: `${base(c.baseUrl)}/chat`, method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify({ character: aicordIds.get(`${c.id}:${model}`) ?? model, messages: toAICord(turns) }) };
  if (c.kind === "ollama") return { url: `${base(c.baseUrl)}/api/chat`, method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify({ model, messages: toOllama(turns), stream: false }) };
  return { url: `${base(c.baseUrl)}/chat/completions`, method: "POST", headers: authHeaders(c.kind, key), body: JSON.stringify({ model, messages: toOpenAI(turns) }) };
}
