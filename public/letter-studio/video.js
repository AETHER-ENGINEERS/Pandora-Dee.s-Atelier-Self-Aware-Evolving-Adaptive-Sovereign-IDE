// Recording a studio canvas and keeping the video on the desktop, in the format chosen.
window.StudioVideo = (function () {
  const MP4 = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4"];
  const WEBM = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  // with sound, the types have to name its codec too
  const MP4S = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"];
  const WEBMS = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const supported = (list) => list.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  const choice = () => { try { return JSON.parse(localStorage.getItem("studio.video")) || {}; } catch { return {}; } };
  // the two little choices a page puts beside its record button
  function chooser() {
    const box = document.createElement("span");
    box.style.cssText = "display:inline-flex;gap:5px";
    const make = (label, key, options, first) => {
      const s = document.createElement("select");
      s.setAttribute("aria-label", label);
      s.title = label;
      for (const [v, t] of options) { const o = document.createElement("option"); o.value = v; o.textContent = t; s.append(o); }
      s.value = choice()[key] ?? first;
      s.onchange = () => { try { localStorage.setItem("studio.video", JSON.stringify({ ...choice(), [key]: s.value })); } catch { /* not remembered */ } };
      box.append(s);
    };
    make("Video format", "format", [["mp4", "MP4 (YouTube)"], ["webm", "WebM"], ["mov", "MOV"], ["gif", "GIF"]], "mp4");
    make("Video size", "height", [["720", "720p"], ["1080", "1080p"]], "720");
    return box;
  }
  const format = () => choice().format || "mp4";
  function recorder(stream) {
    const sound = stream.getAudioTracks().length > 0, mp4 = sound ? MP4S : MP4, webm = sound ? WEBMS : WEBM;
    const type = format() === "webm" ? supported(webm) || supported(mp4) : supported(mp4) || supported(webm);
    return new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8e6 } : undefined);
  }
  const toddler = () => { try { return Boolean((window.top.seasideToddler || window.parent.seasideToddler)?.()); } catch { return false; } };
  // keeps it on the desktop; if the desktop can't, it's saved on this device instead. Returns what to tell them.
  async function keep(blob, name) {
    const got = blob.type.includes("mp4") ? "mp4" : "webm";
    const q = new URLSearchParams({ name, got, format: format(), height: choice().height || "720" });
    try {
      const r = await fetch("/api/letter-studio/video?" + q, { method: "POST", headers: toddler() ? { "x-seaside-kid": "1" } : {}, body: blob });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "The desktop answered " + r.status + ".");
      return { text: "Saved to " + j.where + " (" + j.format.toUpperCase() + "). " + (j.note || ""), path: j.path, blob, ext: got };
    } catch (e) {
      download(blob, name + "." + got);
      return { text: "The desktop couldn't keep it (" + (e.message || e) + "), so it was saved on this device.", blob, ext: got };
    }
  }
  function download(blob, file) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // after saving: what happened, and a copy for this device if wanted
  function tell(result, name) {
    const d = document.createElement("dialog");
    d.style.cssText = "background:#27203f;color:#f3efff;border:1px solid #bd72f3;border-radius:14px;max-width:min(440px,94vw)";
    const p = document.createElement("p"); p.textContent = result.text; d.append(p);
    const b = (t, fn) => { const x = document.createElement("button"); x.textContent = t; x.style.marginRight = "6px"; x.onclick = fn; d.append(x); };
    b("Also save on this device", () => { if (result.path) { const a = document.createElement("a"); a.href = "/api/files/raw?download=1&path=" + encodeURIComponent(result.path); a.download = ""; a.click(); } else download(result.blob, name + "." + result.ext); });
    b("Done", () => d.close());
    d.onclose = () => d.remove();
    document.body.append(d); d.showModal();
  }
  const stamp = () => { const d = new Date(), two = (n) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + "." + two(d.getMinutes()); };
  return { chooser, recorder, keep, tell, stamp, format };
})();
