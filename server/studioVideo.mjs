// Videos recorded in Symbol Land Animation Studio, kept on the desktop: onto a Theatre shelf, so they can be watched
// anywhere and taken to YouTube. With ffmpeg on this computer they're turned into the format asked for; without it,
// they're kept as the browser recorded them.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const MOST = 4 * 1024 ** 3;
export const FORMATS = {
  mp4: ["-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"],
  mov: ["-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k"],
  webm: ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "32", "-c:a", "libopus"],
  gif: ["-vf", "fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse", "-an", "-loop", "0"],
};

export function videoName(name) {
  return String(name || "").replace(/[^\p{L}\p{N} ._()-]+/gu, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 80) || "Animation";
}

export function createStudioVideo({ tmpDir, theater, vaultDir, run = execFile }) {
  let found;
  const ffmpeg = () => (found ??= new Promise((ok) => run("ffmpeg", ["-version"], { windowsHide: true, timeout: 10_000 }, (e) => ok(!e))).then((yes) => (yes ? yes : ((found = undefined), false))));
  const convert = (args) => new Promise((ok, no) => run("ffmpeg", args, { windowsHide: true, timeout: 30 * 60_000 }, (e, _o, err) => (e ? no(new Error(String(err || e.message).slice(-300))) : ok())));

  /** `req`: the recording's bytes. `got`: what the browser recorded ("mp4" or "webm"). `kid`: from toddler mode. */
  async function save(req, { name, got, format, height, kid }) {
    const from = got === "mp4" ? "mp4" : "webm";
    let want = Object.hasOwn(FORMATS, format) ? format : from;
    const tall = [720, 1080].includes(Number(height)) ? Number(height) : 0;
    fs.mkdirSync(tmpDir(), { recursive: true });
    const id = crypto.randomUUID(), raw = path.join(tmpDir(), `${id}.in.${from}`);
    let out = raw, note = "";
    try {
      let size = 0;
      await pipeline(req, new Transform({ transform(c, _e, done) { size += c.length; done(size > MOST ? Object.assign(new Error("That recording is too big."), { status: 413 }) : null, c); } }), fs.createWriteStream(raw));
      if (!size) throw Object.assign(new Error("Nothing was recorded."), { status: 400 });
      if (want !== from || tall === 1080) {
        if (await ffmpeg()) {
          out = path.join(tmpDir(), `${id}.out.${want}`);
          const scale = tall && want !== "gif" ? ["-vf", `scale=-2:${tall}:flags=lanczos`] : [];
          try {
            await convert(["-v", "error", "-y", "-i", raw, ...scale, ...FORMATS[want], out]);
          } catch (e) {
            note = `It couldn't be turned into ${want.toUpperCase()} (${e.message.trim().split("\n").pop()}), so it's kept as ${from.toUpperCase()}.`;
            out = raw;
            want = from;
          }
        } else {
          note = `Kept as ${from.toUpperCase()}, which YouTube takes too. Other formats need ffmpeg on the desktop's computer.`;
          want = from;
        }
      }
      const file = `${videoName(name)}.${want}`;
      if (want === "gif") {
        const dir = path.join(vaultDir(), "pictures", "made");
        fs.mkdirSync(dir, { recursive: true });
        let at = path.join(dir, file);
        for (let n = 2; fs.existsSync(at); n++) at = path.join(dir, `${videoName(name)} ${n}.gif`);
        fs.copyFileSync(out, at);
        return { path: at, where: "your files, in pictures/made", format: want, note };
      }
      // a child's recordings go on a shelf of their own (🧸)
      const shelf = theater.mkShelf(kid ? "My animations" : "Animations", "", kid);
      const bytes = fs.statSync(out).size;
      const done = await theater.uploadWhole({ shelf, name: file, size: bytes, modified: Date.now() }, fs.createReadStream(out));
      return { path: done.path, where: `the Theatre, on the ${shelf} shelf`, format: want, note };
    } finally {
      for (const f of [raw, out]) fs.rmSync(f, { force: true });
    }
  }
  return { save, ffmpeg };
}
