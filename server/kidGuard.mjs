// What a page in toddler mode may not ask of the desktop. Its requests carry "x-seaside-kid" (src/lib/kidFetch.ts), and
// anything that would change the grown-ups' things, run things on the computer, or send things out is refused here, not
// only hidden. This guards against accidents and experiments; it isn't proof against someone who sets out to get round it.

export const KID_HEADER = "x-seaside-kid";

const NOT_IN_TODDLER = "That's for a grown-up: it isn't available in toddler mode.";
const NOT_THEIRS = "That belongs to the grown-ups' side. In toddler mode only your own (🧸) things can be changed.";

// never from toddler mode, whatever the method: the computer itself, keys, and sending things elsewhere
const CLOSED = new Set(["terminal", "run", "ssh", "mcp-stdio", "resident-keys", "vector", "vector-host"]);

/** Refusals that need only the address. Returns the reason, or "" to let it through. */
export function kidClosed(parts) {
  return CLOSED.has(parts[0]) ? NOT_IN_TODDLER : "";
}

/** A change in the Explorer's files. `mine(path)`: whether that's inside one of the toddler shelves. */
export function kidFiles(action, body, mine) {
  // making a folder or unpacking only adds; putting something back from the trash only undoes
  if (action === "mkdir" || action === "unzip") return mine(body.path) ? "" : NOT_THEIRS;
  if (action === "restore") return "";
  if (action === "move") return mine(body.path) && (!body.into || mine(body.into)) ? "" : NOT_THEIRS;
  if (action === "trash") return mine(body.path) ? "" : NOT_THEIRS;
  return NOT_IN_TODDLER;
}

/** A change in the Theatre. `own`: { shelf(name), path(videoPath), playlist(id) }, each true for toddler-made things. */
export function kidTheater(action, body, query, own) {
  const ok = (yes) => (yes ? "" : NOT_THEIRS);
  if (action === "upload") return ok(own.shelf(query.shelf));
  if (action === "rename-shelf") return ok(own.shelf(body.shelf));
  if (action === "rename-folder") return ok(own.shelf(body.shelf));
  if (action === "add-to-shelf") return ok(own.shelf(body.shelf) && own.shelf(body.to));
  if (action === "move") return ok(own.path(body.path) && own.shelf(body.shelf));
  // a new playlist is theirs; only theirs may be changed or taken away
  if (action === "playlist") return body.id ? ok(own.playlist(body.id)) : body.drop ? NOT_THEIRS : "";
  if (action === "link") return ok(body.drop ? own.link(body.id) : own.shelf(body.shelf));
  if (action === "folder" || action === "collection") return NOT_IN_TODDLER;
  return "";
}
