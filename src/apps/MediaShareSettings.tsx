import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { setShare, shareStatus, type ShareMode, type ShareStatus } from "../lib/mediaShare.ts";
import { copyText } from "../lib/clipboard.ts";

/**
 * Settings → Engines → Shared media folder: one folder for pictures, music and video that other devices and media
 * players open too. On the Mac (an SMB share it makes with File Sharing, steps shown here) or on this PC (served from
 * here). The Theatre and Music watch it; made pictures and songs are saved there too. (src/lib/mediaShare.ts)
 */
export function MediaShareSettings() {
  const [st, setSt] = useState<ShareStatus | null>(null);
  const [mode, setMode] = useState<ShareMode>("off");
  const [where, setWhere] = useState("");
  const [writes, setWrites] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    shareStatus().then(
      (s) => (setSt(s), setMode(s.mode), setWhere(s.path), setWrites(s.writes)),
      (e) => setNote(e instanceof Error ? e.message : String(e)),
    );
  }, []);
  const use = async (m: ShareMode) => {
    setBusy(true);
    setNote("");
    try {
      const s = await setShare(m, where, writes);
      setSt(s);
      setMode(s.mode);
      setNote(s.mode === "off" ? "Left as it is; SEASIDE no longer saves into it." : s.writable ? "Ready: the Theatre and Music watch it, and made pictures and songs are saved there too." : "Watched as it is. It's read-only from here, so made things stay in the vault.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (!st) return note ? <div className="small faint">{note}</div> : null;
  return (
    <details className="small">
      <summary>
        <FolderOpen size={13} /> Shared media folder{st.mode !== "off" ? `: ${st.path}${st.open ? "" : " (not open right now)"}` : ""}
      </summary>
      <p className="muted">
        One folder for pictures, music and video, made here or kept in the library, that other devices and media players (VLC, Kodi, a TV,
        Windows Photos) open too, with or without SEASIDE. Inside: Pictures, Music and Videos, each with Made for what SEASIDE makes,
        sorted by album.
      </p>
      <div className="row" role="radiogroup" aria-label="Where it lives">
        {([["off", "None"], ["mac", "A share on the Mac"], ["pc", "A folder on this PC"], ["seaside", "SEASIDE serves it"]] as const).map(([m, label]) => (
          <label key={m} className="check">
            <input type="radio" name="media-share" checked={mode === m} onChange={() => setMode(m)} /> <span>{label}</span>
          </label>
        ))}
      </div>
      {mode !== "off" ? (
        <div className="row">
          <input className="input grow" value={where} onChange={(e) => setWhere(e.target.value)} placeholder={mode === "mac" ? "\\\\Mac-name.local\\SEASIDE Media" : "D:\\SEASIDE Media"} aria-label="Shared folder" />
          <button className="btn small primary" disabled={busy || !where.trim()} onClick={() => void use(mode)}>Use it</button>
        </div>
      ) : st.mode !== "off" ? (
        <button className="btn small" disabled={busy} onClick={() => void use("off")}>Stop using it</button>
      ) : null}
      {mode === "mac" ? (
        <ol className="muted">
          {st.macSteps.map((s) => <li key={s}>{s}</li>)}
        </ol>
      ) : null}
      {mode === "pc" ? (
        <div className="muted">
          <p>
            SEASIDE makes the folder and shares it with its own devices. For media players on other computers, phones and TVs, share it from
            Windows too: right-click the folder → Properties → Sharing → Share…, add Everyone (Read). Or, in PowerShell run as administrator:
          </p>
          {st.pcCommand ? (
            <div className="row">
              <code className="grow mono">{st.pcCommand}</code>
              <button className="btn small" onClick={() => void copyText(st.pcCommand)}>Copy</button>
            </div>
          ) : (
            <p>(The command shows here once the folder is chosen.)</p>
          )}
        </div>
      ) : null}
      {mode === "seaside" ? (
        <div className="muted">
          <p>
            SEASIDE serves the folder itself, at /media/ on its own address: no Windows share or Mac File Sharing needed. Other devices on
            your network (or your tailnet) open it in a browser, or add it as a source in a media player: in VLC, Media → Open Network Stream
            (or Browse → Local network); in Kodi, Add videos → Browse → Add network location → Web server directory (HTTP). The folder is
            served while SEASIDE is running.
          </p>
          <label className="check">
            <input type="checkbox" checked={writes} onChange={(e) => setWrites(e.target.checked)} />
            <span>
              Other devices may change files: add (uploads from phones, a media app saving), rename and delete, inside Pictures, Music
              and Videos. Deleted files go to the folder's hidden .trash. Changes come only from this computer, the home network or the
              tailnet, from SEASIDE's own page or a paired program (Settings → Classic → Pair), and never in toddler mode. Off: other
              devices read only. Press Use it to apply.
            </span>
          </label>
          {st.mode === "seaside" ? (
            st.served.length ? (
              <>
                <p>Open it from other devices at:</p>
                {st.served.map((a) => (
                  <div key={a} className="row">
                    <code className="grow mono">{a}</code>
                    <button className="btn small" onClick={() => void copyText(a)}>Copy</button>
                  </div>
                ))}
                <p className="faint">Through Tailscale: your tailnet name for this computer, followed by /media/.</p>
              </>
            ) : (
              <p>No network address for this computer yet: other devices reach the folder once this computer is on the network and SEASIDE is open to other devices.</p>
            )
          ) : null}
        </div>
      ) : null}
      {st.mode !== "off" && st.open ? (
        <p className="faint">
          {st.kinds.map((k) => `${k.name} ${k.there ? "✓" : "(not there)"}`).join(" · ")} · {st.writable ? "SEASIDE saves into it" : "read-only from here"}
        </p>
      ) : null}
      {note ? <p className="note">{note}</p> : null}
    </details>
  );
}
