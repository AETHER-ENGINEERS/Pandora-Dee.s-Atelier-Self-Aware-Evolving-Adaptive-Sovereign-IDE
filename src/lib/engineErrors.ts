// Engine errors in plain words. Draw Things' API server switches itself off when the app restarts or changes model,
// and then every request is refused (ECONNREFUSED): the picture tools say what to do instead of the raw error.

const REFUSED = /ECONNREFUSED|connection refused|actively refused/i;
const UNREACHABLE = /ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|EAI_AGAIN/i;

/** A plain message for an engine that couldn't be reached, or the original message when it's something else. */
export function plainEngineError(message: string, engine: { name: string; kind: string; url: string }, drawThings: boolean): string {
  if (REFUSED.test(message)) {
    if (drawThings || /draw ?things/i.test(engine.name))
      return `Draw Things isn't accepting requests from this computer. Its API Server may be off (it switches off when Draw Things restarts or changes model), or it may be listening on localhost only. In Draw Things, set the API Server to HTTP, port 7860, open to the network, and switch it on.`;
    if (engine.kind === "a1111")
      return `${engine.name} isn't accepting requests. If it's Draw Things: its API Server may be off (it switches off on restart or a model change) or listening on localhost only; set it to HTTP, port 7860, open to the network. Automatic1111 or Forge: start it with --api --listen.`;
    return `${engine.name} isn't accepting requests at ${engine.url}: start it, or check its port in Settings → Engines.`;
  }
  if (UNREACHABLE.test(message)) return `${engine.name} isn't reachable at ${engine.url}: is that computer on and on this network?`;
  return message;
}
