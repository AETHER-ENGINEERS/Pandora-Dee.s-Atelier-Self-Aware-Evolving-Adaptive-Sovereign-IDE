// Pictures for the studio pages shown inside the desktop (Symbol Land Animation Studio): they ask through here,
// so the desktop's own picture engine, privacy settings and toddler mode all apply. One picture at a time, with a
// breath between them, so a small computer isn't run hot.
import { editPicture, makePictures, pictureModels, savePictures } from "./media.ts";
import { desk } from "./store.ts";

export type StudioAsk = { prompt: string; width: number; height: number; /** a picture to change (data URL) */ from?: string; strength?: number; /** a model file to use, instead of the engine's own */ model?: string };

/** Models made for changing a picture by being told what to change. They take the whole picture as something to look at,
 *  so nothing of it is held back (full strength), and each has its own steps and guidance. */
export function editingModel(model = ""): { steps: number; guidance: number } | null {
  if (/kontext/i.test(model)) return { steps: 20, guidance: 2.5 };
  if (/qwen.*edit/i.test(model)) return { steps: 20, guidance: 4 };
  if (/flux.?2.*klein/i.test(model)) return { steps: 6, guidance: 1 };
  return null;
}
const engine = () => {
  const all = desk().media.images.filter((e) => e.enabled);
  const e = all.find((x) => x.kind === "a1111") ?? all[0];
  if (!e) throw new Error("No picture maker is set up yet: add one (Draw Things, for example) in Create's engine settings.");
  return { ...e, steps: Math.min(e.steps || 8, 16) };
};
let line: Promise<unknown> = Promise.resolve();
let waiting = 0;
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b); });

async function one(a: StudioAsk, say: (t: string) => void): Promise<{ picture: string; note?: string; saved?: string }> {
  const e = { ...engine(), ...(a.model ? { model: a.model } : {}) };
  say(`${e.name} is working…`);
  let blob: Blob;
  let note: string | undefined;
  if (a.from) {
    const image = await (await fetch(a.from)).blob();
    const how = editingModel(e.model);
    const r = await editPicture(how ? { ...e, steps: how.steps } : e, { prompt: a.prompt, image, width: a.width, height: a.height, strength: how ? 1 : a.strength, guidance: how?.guidance }, say);
    blob = r.picture;
    note = r.note;
  } else blob = (await makePictures(e, { prompt: a.prompt, width: a.width, height: a.height, count: 1 }, say))[0];
  const saved = await savePictures([blob], a.prompt).then((p) => p[0], () => undefined);
  return { picture: await dataUrl(blob), note, saved };
}

export const studioPictures = {
  name: () => engine().name,
  models: () => (engine().kind === "a1111" ? pictureModels(engine()) : Promise.resolve([])),
  make(a: StudioAsk, say: (t: string) => void) {
    const ahead = waiting++;
    if (ahead) say(`Waiting in line (${ahead} ahead)…`);
    const mine = line.then(() => one(a, say)).finally(() => waiting--);
    line = mine.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 4000)));
    return mine;
  },
};
declare global {
  interface Window {
    seasidePictures?: typeof studioPictures;
  }
}
