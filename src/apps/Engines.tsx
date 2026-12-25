import { useEffect, useState } from "react";
import { MediaShareSettings } from "./MediaShareSettings.tsx";
import { copyText } from "../lib/clipboard.ts";
import { Plus, Trash2 } from "lucide-react";
import { desk, useDesk } from "../lib/store.ts";
import { comfyInfo, downloadModel, downloadStatus, engineAllowed, engineMemory, engineModels, engineSettings, newEngineId } from "../lib/media.ts";
import { ModelChooser } from "../ui/ModelChooser.tsx";
import { outbound } from "../lib/outbound.ts";
import { withMacAddress } from "../lib/mac.ts";
import { AddressField, askAddress } from "../ui/AddressField.tsx";
import type { ImageEngine, ImageKind, SongEngine, SongKind } from "../lib/mediaPrefs.ts";

/** Setting up the servers that make pictures or songs (usually on another computer on your network). */

const IMAGE_KINDS: { kind: ImageKind; label: string; url: string; help: string }[] = [
  { kind: "comfyui", label: "ComfyUI", url: "http://macbook.local:8188", help: "Uses its first checkpoint with a basic workflow, or your own workflow below." },
  { kind: "a1111", label: "Draw Things / Automatic1111 / Forge", url: "http://macbook.local:7860", help: "Draw Things: Settings → API Server → HTTP, on. Automatic1111/Forge: start with --api --listen." },
  { kind: "openai", label: "OpenAI-style image API", url: "https://api.openai.com/v1", help: "Any service with /images/generations (OpenAI, LocalAI and others). Needs a key in Keys." },
];
const SONG_KINDS: { kind: SongKind; label: string; url: string; help: string }[] = [
  { kind: "mlx-serve", label: "mlx-serve or MLX Audio (Mac)", url: "http://macbook.local:11235", help: "On an Apple Silicon Mac. With MLX Audio: run scripts/mlx-music-bridge.py from this project in MLX Audio's Python (port 11235), and put the model below (e.g. mlx-community/MiniMax-Music3-mxfp8). Or the MLX-Serve app / `mlx-serve serve` (port 11234, macOS 26.2+). MiniMax Music 3 and YuE2 need lyrics." },
  { kind: "acestep", label: "ACE-Step 1.5", url: "http://macbook.local:8001", help: "Start its API on the other computer with: uv run acestep-api --host 0.0.0.0 (runs on Macs, and on 4–8 GB graphics cards)." },
  { kind: "yue2-comfyui", label: "YuE2 (in ComfyUI)", url: "http://pc.local:8188", help: "ComfyUI with the YuE2 nodes and yue2_3b_int8_convrot.safetensors in models/checkpoints. Wants an NVIDIA card with lots of memory. Its songs are for non-commercial use (CC-BY-NC-4.0)." },
];

type Any = ImageEngine | SongEngine;

export function EnginesDialog({ type, onClose }: { type: "images" | "songs"; onClose: () => void }) {
  const media = useDesk((s) => s.media);
  const list: Any[] = media[type];
  const kinds = type === "images" ? IMAGE_KINDS : SONG_KINDS;
  const [test, setTest] = useState<Record<string, string>>({});
  const save = (next: Any[]) => desk().set({ media: { ...desk().media, [type]: next } });
  const edit = (id: string, p: Partial<Any>) => save(list.map((e) => (e.id === id ? ({ ...e, ...p } as Any) : e)));
  // the Mac's real address when the desktop knows it (from its setup), instead of macbook.local
  const add = (k: (typeof kinds)[number]) =>
    void withMacAddress(k.url).then(async (guess) => {
      const url = await askAddress(k.label, guess);
      if (url) save([...desk().media[type], { id: newEngineId(), name: k.label, kind: k.kind, url, enabled: true } as Any]);
    });

  // the address to give the Mac: this page's own, unless that only means "this computer"
  const macCanReach = () => (/^(localhost|127\.|\[::1\])/.test(location.host) ? `http://<this computer's address>:${location.port}` : location.origin);
  const check = async (e: Any) => {
    setTest((t) => ({ ...t, [e.id]: "Checking…" }));
    try {
      const why = engineAllowed(e.url);
      if (why) throw new Error(why);
      let msg = "";
      if (e.kind === "comfyui" || e.kind === "yue2-comfyui") {
        const info = await comfyInfo(e);
        msg = e.kind === "yue2-comfyui"
          ? info.yue2 ? `Ready: YuE2 nodes found${info.checkpoints.some((c) => /yue2/i.test(c)) ? " and the YuE2 checkpoint" : ", but no YuE2 checkpoint in models/checkpoints yet"}.` : "ComfyUI answers, but it has no YuE2 nodes. Update ComfyUI."
          : `Ready: ${info.checkpoints.length} checkpoint${info.checkpoints.length === 1 ? "" : "s"}${info.checkpoints.length ? ` (${info.checkpoints.slice(0, 3).join(", ")}${info.checkpoints.length > 3 ? "…" : ""})` : ""}.`;
      } else {
        const path = e.kind === "a1111" ? "/sdapi/v1/options" : e.kind === "acestep" ? "/health" : e.kind === "mlx-serve" ? "/v1/models" : "/models";
        const key = e.keyName ? desk().env[e.keyName] ?? "" : "";
        const r = await outbound(`${e.url.replace(/\/+$/, "")}${path}`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, timeout: 20 }, e.via ?? desk().net.via);
        msg = r.ok ? "Ready: it answers." : `It answered ${r.status}.`;
        if (r.ok && e.kind === "mlx-serve") {
          const ids = (((await r.json().catch(() => ({}))) as { data?: { id: string }[] }).data ?? []).map((m) => m.id);
          const music = ids.filter((id) => /music|ace-?step|song/i.test(id));
          msg = music.length ? `Ready. Music models: ${music.join(", ")}` : `It answers${ids.length ? ` (${ids.length} models)` : ""}, but lists no music model; download one in MLX Core's Music tab, or type its name.`;
        }
      }
      setTest((t) => ({ ...t, [e.id]: msg }));
    } catch (err) {
      setTest((t) => ({ ...t, [e.id]: err instanceof Error ? err.message : String(err) }));
    }
  };

  return (
    <div className="scrim" onPointerDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="dialog engines" role="dialog" aria-modal="true" aria-label={type === "images" ? "Picture engines" : "Song engines"}>
        <h2>{type === "images" ? "Picture engines" : "Song engines"}</h2>
        <p className="small muted">
          The servers that do the work. They usually run on another computer on your network (the Mac with the models); the
          desktop reaches them through its relay. Ones on another computer need “Models on your network” turned on in
          Settings → Privacy.
        </p>
        {list.map((e) => {
          const k = kinds.find((x) => x.kind === e.kind);
          return (
            <div key={e.id} className="engine">
              <div className="row">
                <label className="check" style={{ padding: 0 }}>
                  <input type="checkbox" checked={e.enabled} onChange={(ev) => edit(e.id, { enabled: ev.target.checked })} />
                  <span>On</span>
                </label>
                <input className="input grow" value={e.name} onChange={(ev) => edit(e.id, { name: ev.target.value })} aria-label="Name" />
                <span className="pill small">{k?.label}</span>
                <button className="icon-btn" data-tip="Remove" aria-label={`Remove ${e.name}`} onClick={() => save(list.filter((x) => x.id !== e.id))}>
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="row">
                <AddressField value={e.url} onChange={(url) => edit(e.id, { url })} />
                <label className="mini-field" style={{ width: 160 }}>
                  <span>Key name (in Keys)</span>
                  <input className="input mono" value={e.keyName ?? ""} onChange={(ev) => edit(e.id, { keyName: ev.target.value.trim() || undefined })} aria-label="Key name in Keys" placeholder="Key name (if any)" />
                </label>
              </div>
              {/^https?:\/\/100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(e.url) ? (
                <div className="small faint">
                  This is a Tailscale address. When the computer is on your home network too, its home address (192.168.… or 10.…) is
                  often far faster: Tailscale sometimes relays the traffic through its own servers when it can't connect the two
                  directly, and songs then crawl (kilobytes a second). Tailscale is still the way to reach it from away.
                </div>
              ) : null}
              {e.kind !== "yue2-comfyui" ? (
                <div className="row">
                  <ModelChooser
                    label={e.kind === "comfyui" ? "Checkpoint" : "Model"}
                    value={e.model ?? ""}
                    onChange={(v) => edit(e.id, { model: v || undefined })}
                    scan={() => {
                      const why = engineAllowed(e.url);
                      return why ? Promise.reject(new Error(why)) : engineModels(e);
                    }}
                    kind={e.kind === "mlx-serve" ? "music" : e.kind === "comfyui" || e.kind === "a1111" ? "picture" : undefined}
                    memory={e.kind === "mlx-serve" ? () => engineMemory(e as SongEngine) : undefined}
                    downloader={e.kind === "mlx-serve" ? { start: (id) => downloadModel(e as SongEngine, id), status: (id) => downloadStatus(e as SongEngine, id) } : undefined}
                    howToGet={e.kind === "comfyui" ? "Get it opens the file's page: put the file in ComfyUI's models/checkpoints, then Scan." : e.kind === "a1111" ? "Get it opens the file's page: put it in the server's models/Stable-diffusion folder (Draw Things: its own model list has these too), then Scan." : undefined}
                    placeholder={e.kind === "comfyui" ? "Checkpoint (blank: its first)" : e.kind === "openai" ? "Model (blank: gpt-image-1)" : e.kind === "acestep" ? "Model (blank: its default)" : e.kind === "mlx-serve" ? "Music model, e.g. mlx-community/MiniMax-Music3-8bit" : "Model (blank: the one loaded)"}
                  />
                  {"steps" in e || e.kind === "comfyui" || e.kind === "a1111" ? (
                    <input className="input" type="number" min={1} max={150} style={{ width: 90 }} value={(e as ImageEngine).steps ?? 20} onChange={(ev) => edit(e.id, { steps: Number(ev.target.value) || 20 } as Partial<ImageEngine>)} aria-label="Steps" data-tip="Steps" />
                  ) : null}
                </div>
              ) : null}
              {e.kind === "a1111" ? (
                <div className="small faint">
                  Draw Things can't list its models itself. Scan shows the one selected in it now; for the whole list, run this once on
                  the Mac (and again after adding a model): <code className="mono">curl -sL {macCanReach()}/mac/dt-models | bash</code>
                </div>
              ) : null}
              {e.kind === "comfyui" ? (
                <details>
                  <summary className="small">Your own workflow (optional)</summary>
                  <textarea
                    className="input mono small"
                    rows={5}
                    value={(e as ImageEngine).workflow ?? ""}
                    onChange={(ev) => edit(e.id, { workflow: ev.target.value } as Partial<ImageEngine>)}
                    placeholder='Paste a workflow saved with “Export (API)”, with {{prompt}}, {{negative}}, {{seed}}, {{width}}, {{height}}, {{steps}} where those go, e.g. "text": "{{prompt}}"'
                    aria-label="Workflow"
                  />
                </details>
              ) : null}
              {e.kind !== "comfyui" && e.kind !== "yue2-comfyui" ? <OwnSettings engine={e} onSave={(settings) => edit(e.id, { settings })} /> : null}
              <div className="row">
                <button className="btn small" onClick={() => void check(e)}>
                  Test
                </button>
                <span className="small muted grow">{test[e.id] ?? k?.help}</span>
              </div>
            </div>
          );
        })}
        <div className="row" style={{ flexWrap: "wrap" }}>
          {kinds.map((k) => (
            <button key={k.kind} className="btn small" onClick={() => add(k)}>
              <Plus size={13} /> {k.label}
            </button>
          ))}
        </div>
        {type === "songs" && list.some((e) => e.kind === "mlx-serve") ? <MacUpdateLine /> : null}
        {type === "images" ? (
          <label className="check small">
            <input type="checkbox" checked={media.canvasQuestion === "skip"} onChange={(ev) => desk().set({ media: { ...desk().media, canvasQuestion: ev.target.checked ? "skip" : "ask" } })} />
            <span>
              Draw Things: don't ask, just generate. Left off, SEASIDE asks before each picture whether Draw Things' canvas is ready, so
              you can place it or start a new canvas first (its API can't move the canvas). Switch it on for unattended runs.
            </span>
          </label>
        ) : null}
        <MediaShareSettings />
        <label className="check small">
          <input type="checkbox" checked={media.characterTools} onChange={(ev) => desk().set({ media: { ...desk().media, characterTools: ev.target.checked } })} />
          <span>
            Characters may make pictures and songs themselves (the make_picture and make_song tools), when you ask. Each picture or
            song takes the engine's time, so this starts off.
          </span>
        </label>
        <div className="actions">
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** The one line that updates and restarts the Mac's engines (the music bridge and MLX Audio's server): it fetches the
 *  newest scripts from this desktop and starts them again through launchd. Run it in Terminal on the Mac. */
function MacUpdateLine() {
  const [address, setAddress] = useState("");
  useEffect(() => {
    // an address the Mac can reach: a home-network one when there is one, not localhost
    fetch("/api/pairs")
      .then((r) => r.json())
      .then((d: { addresses?: string[] }) => setAddress(d.addresses?.find((a) => !/localhost|127\.0\.0\.1/.test(a)) ?? d.addresses?.[0] ?? location.origin))
      .catch(() => setAddress(location.origin));
  }, []);
  const line = `curl -sL ${address || location.origin}/mac | bash`;
  return (
    <details className="small">
      <summary className="muted">Update or restart the Mac's engines</summary>
      <p className="muted">
        In Terminal on the Mac, this one line fetches the newest music bridge from this desktop and starts it (and MLX Audio's
        server) again. Changing the model doesn't need it: pick one above and the next song loads it.
      </p>
      <div className="row" style={{ gap: 6 }}>
        <code className="grow mono" style={{ overflowWrap: "anywhere" }}>{line}</code>
        <button className="btn small" onClick={() => void copyText(line)}>Copy</button>
      </div>
      <p className="faint">
        Just a restart of the music bridge: <code>launchctl kickstart -k gui/$(id -u)/org.pandoradee.music-bridge</code> · how they're doing:{" "}
        <code>bash ~/pandora-bridge/mac-autostart.sh --status</code>
      </p>
    </details>
  );
}

/** Any of the engine's own API settings, as JSON, sent with every request it gets from here (a character's or a
 *  script's own settings for one picture or song win over these). "What it has now" reads the engine's current
 *  configuration, where it lists one (Draw Things does), so the names are there to copy. */
function OwnSettings({ engine, onSave }: { engine: ImageEngine | SongEngine; onSave: (s: Record<string, unknown> | undefined) => void }) {
  const shown = engine.settings && Object.keys(engine.settings).length ? JSON.stringify(engine.settings, null, 2) : "";
  const [text, setText] = useState(shown);
  const [note, setNote] = useState("");
  const [now, setNow] = useState("");
  useEffect(() => setText(shown), [shown]);
  const save = () => {
    const t = text.trim();
    if (!t) return onSave(undefined), setNote("");
    try {
      const o = JSON.parse(t) as unknown;
      if (!o || typeof o !== "object" || Array.isArray(o)) return setNote("That isn't a set of settings: write them as { \"name\": value, … }.");
      onSave(o as Record<string, unknown>);
      setNote("Saved: these go with every request.");
    } catch (err) {
      setNote(`That isn't valid JSON yet: ${(err as Error).message}`);
    }
  };
  const read = async () => {
    setNow("Asking…");
    const why = engineAllowed(engine.url);
    if (why) return setNow(why);
    const got = await engineSettings(engine).catch(() => null);
    setNow(got ? JSON.stringify(got, null, 2) : `${engine.name} doesn't list its settings; its own documentation names them.`);
  };
  return (
    <details>
      <summary className="small">Engine settings{shown ? " (some set)" : ""}</summary>
      <div className="small faint">
        Any setting the engine's API takes, by its own name, sent with every picture or song made here: for Draw Things, for example{" "}
        <code className="mono">{'{ "guidance_scale": 3, "sampler": "DDIM Trailing", "shift": 1 }'}</code>. A character asking for one picture or song can
        set any of them for that one.
      </div>
      <textarea className="input mono small" rows={4} value={text} onChange={(ev) => setText(ev.target.value)} onBlur={save} placeholder='{ "guidance_scale": 3 }' aria-label="Engine settings (JSON)" />
      <div className="row">
        <button className="btn small" onClick={save}>
          Save
        </button>
        <button className="btn small" onClick={() => void read()}>
          What it has now
        </button>
        <span className="small muted grow">{note}</span>
      </div>
      {now ? <pre className="mono small" style={{ maxHeight: 240, overflow: "auto", whiteSpace: "pre-wrap" }}>{now}</pre> : null}
    </details>
  );
}
