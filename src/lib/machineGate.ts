// One machine, one kind of work at a time. A computer that both thinks (a language model answering, an embedding) and
// makes (Draw Things painting, a song engine) shares its GPU and memory between them, and both come out worse when
// they run together (the user, 2026-12-24: pictures came out softer while the characters were talking; "finish the
// chats and completions, then start up the drawing"). So, per machine (by host name, whatever the port): talking goes
// first. A picture or song waits until no model call is running there, then runs alone; a model call waits only for
// the picture being made right now, never for ones still in line (a queue of pictures takes many minutes, and the
// room keeps talking meanwhile). Quick questions (GET: a model list, a status) are never held. No DOM here
// (machineGate.test.ts).

export type Work = "think" | "make" | "free";

/** What a request to a machine is: a picture or song being made, a model thinking, or something quick. A cloud model
 *  reached through the machine's Ollama (a model named …:cloud or …-cloud) thinks elsewhere, so it's never held. */
export function workOf(url: string, method = "GET", body?: string): Work {
  if (method.toUpperCase() === "GET") return "free";
  if (body && /"model"\s*:\s*"[^"]*[:-]cloud"/.test(body)) return "free";
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    return "free";
  }
  if (/\/sdapi\/v1\/(txt2img|img2img)$|\/v1\/images\/(generations|edits)$|\/v1\/audio\/music|\/prompt$|\/release_task$|\/v1\/music|\/generate_music/i.test(path)) return "make";
  return "think";
}

type Host = { think: number; make: number; queue: { kind: "think" | "make"; go: () => void }[] };

export function createGate() {
  const hosts = new Map<string, Host>();
  const at = (h: string) => {
    let x = hosts.get(h);
    if (!x) hosts.set(h, (x = { think: 0, make: 0, queue: [] }));
    return x;
  };
  const allowed = (x: Host, kind: "think" | "make") => (kind === "make" ? x.think === 0 && x.make === 0 : x.make === 0);
  // let in everyone who may go now: every waiting model call first, together; then, with none running, one picture
  const pump = (x: Host) => {
    if (x.make) return;
    for (const q of x.queue.filter((q) => q.kind === "think")) {
      x.queue.splice(x.queue.indexOf(q), 1);
      x.think++;
      q.go();
    }
    if (x.think) return;
    const i = x.queue.findIndex((q) => q.kind === "make");
    if (i < 0) return;
    const [q] = x.queue.splice(i, 1);
    x.make++;
    q.go();
  };
  return {
    /** Wait for a turn on this machine; returns the function that ends it. */
    async enter(host: string, kind: Work, signal?: AbortSignal | null): Promise<() => void> {
      if (kind === "free") return () => undefined;
      const x = at(host);
      if (allowed(x, kind) && (kind === "think" || !x.queue.length)) x[kind]++;
      else
        await new Promise<void>((res, no) => {
          const item = { kind, go: () => (signal?.removeEventListener("abort", gone), res()) };
          const gone = () => {
            const i = x.queue.indexOf(item);
            if (i >= 0) x.queue.splice(i, 1);
            no(signal?.reason ?? new DOMException("Aborted", "AbortError"));
            pump(x);
          };
          x.queue.push(item);
          signal?.addEventListener("abort", gone, { once: true });
        });
      let done = false;
      return () => {
        if (done) return;
        done = true;
        x[kind] = Math.max(0, x[kind] - 1);
        pump(x);
      };
    },
    /** For the desk and tests: what's running and waiting on a machine. */
    state: (host: string) => {
      const x = at(host);
      return { think: x.think, make: x.make, waiting: x.queue.map((q) => q.kind) };
    },
  };
}

export const gate = createGate();
