// The shared media folder: one folder for pictures, music and video, made here or kept in the library, that other
// devices and media players can open too (VLC, Kodi, Infuse, a TV, Windows Photos), with or without SEASIDE.
// Two ways, chosen in Settings → Engines → Shared media folder:
//   mac   an SMB share on the Mac (\\Mac-name\SEASIDE Media), used where it is. The Mac shares it with File Sharing;
//         SEASIDE never changes the Mac. Steps: MAC_STEPS below, shown in the settings.
//   pc    a folder on this computer (D:\SEASIDE Media), served from here: SEASIDE's own sharing lets its devices open
//         it, and a Windows share (PC_SHARE_COMMAND, run by the person as administrator) lets media players open it.
//   seaside  a folder on this computer (or a share it opens) that SEASIDE itself serves at /media/ on its own address
//         (mediaServe.mjs): other devices open http://<this computer>:<port>/media/ in a media player or browser, with
//         no Windows share or Mac File Sharing. Read-only for them unless "other devices may change files" is chosen.
// Either way the folder holds Pictures, Music and Videos (Made inside each for what SEASIDE makes, sorted by album),
// and the Theatre and Music watch it. Video models (Draw Things has some) will save into Videos/Made the same way.
// Routes: server/routes/mediaShare.mjs (/api/media-share). The page's side: src/lib/mediaShare.ts.

import fs from "node:fs";
import path from "node:path";

export const KINDS = ["Pictures", "Music", "Videos"];

/** smb://Mac-name/SEASIDE Media, or \\Mac-name\SEASIDE Media, as a Windows path; anything else as it is. */
export function asWindowsShare(p) {
  const s = String(p || "").trim().replace(/^["']|["']$/g, "");
  const smb = s.match(/^smb:\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i);
  if (smb) return `\\\\${smb[1]}\\${decodeURIComponent(smb[2]).replace(/\/+$/, "").replace(/\//g, "\\")}`;
  return s.replace(/\//g, "\\").replace(/\\+$/, "");
}

/** Whether a path is a network share (\\computer\share…). */
export const isShare = (p) => /^\\\\[^\\]+\\[^\\]+/.test(p);

/** A path inside the shared folder, kept inside it: Pictures/…, Music/… or Videos/…, no "..". "" when it isn't. */
export function insidePath(rel) {
  const parts = String(rel || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length || !KINDS.some((k) => k.toLowerCase() === parts[0].toLowerCase())) return "";
  if (parts.some((p) => p === "." || p === ".." || /[<>:"|?*\x00-\x1f]/.test(p))) return "";
  return parts.join("/");
}

/** The Windows share command for a folder on this PC: read-only for everyone on the network. */
export const PC_SHARE_COMMAND = (folder) => `New-SmbShare -Name "SEASIDE Media" -Path "${folder}" -ReadAccess "Everyone"`;

/** How to share a folder from the Mac (macOS 13 and later), for the settings. */
export const MAC_STEPS = [
  "On the Mac, make a folder for the shared media, for example SEASIDE Media in your home folder.",
  "Open System Settings → General → Sharing, and switch File Sharing on.",
  "Press the ⓘ beside File Sharing. Under Shared Folders press +, choose the folder, and set Everyone to Read Only (or Read & Write so SEASIDE can save made pictures and songs there).",
  "Press Options… and switch on Share files and folders using SMB. Tick your Mac account under Windows File Sharing and type its password once, so this PC can sign in.",
  "The Mac's address is shown under File Sharing (smb://Mac-name.local). On this PC, open \\\\Mac-name.local\\SEASIDE Media in File Explorer once and sign in with the Mac account, ticking Remember my credentials.",
  "Put that address (\\\\Mac-name.local\\SEASIDE Media) here and press Use it.",
];

/** dataDir: the data folder, or a function answering it (the server learns it after starting). */
export function createMediaShare({ dataDir }) {
  const file = () => path.join(typeof dataDir === "function" ? dataDir() : dataDir, "media-share.json");
  const read = () => {
    try {
      const j = JSON.parse(fs.readFileSync(file(), "utf8"));
      return { mode: ["mac", "pc", "seaside"].includes(j.mode) ? j.mode : "off", path: String(j.path || ""), writes: j.writes === true };
    } catch {
      return { mode: "off", path: "", writes: false };
    }
  };

  /** Where it is, whether it opens, and whether SEASIDE can save into it. */
  function status() {
    const c = read();
    const out = { ...c, open: false, writable: false, kinds: KINDS.map((k) => ({ name: k, path: c.path ? path.join(c.path, k) : "", there: false })), macSteps: MAC_STEPS, pcCommand: c.mode === "pc" && c.path ? PC_SHARE_COMMAND(c.path) : "" };
    if (c.mode === "off" || !c.path) return out;
    try {
      out.open = fs.statSync(c.path).isDirectory();
    } catch {
      return out;
    }
    for (const k of out.kinds) k.there = fs.existsSync(k.path);
    try {
      fs.accessSync(c.path, fs.constants.W_OK);
      out.writable = true;
    } catch {
      /* read-only: SEASIDE watches it, and saves made things in the vault only */
    }
    return out;
  }

  /** Choose the way and the folder. The folder is made on this PC; a share has to be open already. */
  function set({ mode, path: p, writes = false }) {
    if (mode === "off") {
      fs.writeFileSync(file(), JSON.stringify({ mode: "off", path: read().path, writes: false }));
      return status();
    }
    if (!["mac", "pc", "seaside"].includes(mode)) throw Object.assign(new Error("Choose the Mac's share, a folder on this PC, or SEASIDE serving a folder."), { status: 400 });
    const full = asWindowsShare(p);
    if (mode === "mac" && !isShare(full)) throw Object.assign(new Error("The Mac's share is an address like \\\\Mac-name.local\\SEASIDE Media (or smb://Mac-name.local/SEASIDE Media)."), { status: 400 });
    if (mode === "pc" && (isShare(full) || !path.isAbsolute(full))) throw Object.assign(new Error("Give a folder on this PC, like D:\\SEASIDE Media."), { status: 400 });
    if (mode === "seaside" && !isShare(full) && !path.isAbsolute(full)) throw Object.assign(new Error("Give a folder on this PC, like D:\\SEASIDE Media (or a network share this PC opens)."), { status: 400 });
    if (mode === "pc" || (mode === "seaside" && !isShare(full))) fs.mkdirSync(full, { recursive: true });
    else if (!fs.existsSync(full)) throw Object.assign(new Error(`${full} doesn't open from this PC yet. Open it once in File Explorer and sign in with the Mac account (Remember my credentials), then try again.`), { status: 400 });
    for (const k of KINDS) {
      try {
        fs.mkdirSync(path.join(full, k, "Made"), { recursive: true });
      } catch {
        /* a read-only share: it's watched as it is */
      }
    }
    fs.writeFileSync(file(), JSON.stringify({ mode, path: full, writes: mode === "seaside" && writes === true }));
    return status();
  }

  /** The folder on disk for a path inside the share, or "" when it's off or the path isn't one of its own. */
  function where(rel) {
    const c = read();
    const inside = insidePath(rel);
    if (c.mode === "off" || !c.path || !inside) return "";
    return path.join(c.path, ...inside.split("/"));
  }

  /** Save bytes into the share (a made picture). Answers the file's path, or "" when the share is off. */
  function save(rel, bytes) {
    const target = where(rel);
    if (!target) return "";
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
    return target;
  }

  /** Copy a file that landed elsewhere (a made song in the music library) into the share. Never throws. */
  function copyIn(from, rel) {
    try {
      const target = where(`${rel}/${path.basename(from)}`);
      if (!target) return "";
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(from, target);
      return target;
    } catch {
      return "";
    }
  }

  return { status, set, where, save, copyIn, read };
}
