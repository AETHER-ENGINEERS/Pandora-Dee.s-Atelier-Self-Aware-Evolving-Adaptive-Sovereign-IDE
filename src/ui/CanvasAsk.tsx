import { useEffect, useState } from "react";
import { desk } from "../lib/store.ts";
import { answerCanvas, canvasWaiting, type CanvasWaiting } from "../lib/canvasHold.ts";

/**
 * Draw Things' canvas question, shown on every open desktop while a picture waits (src/lib/canvasHold.ts):
 * "It's ready, go", "Hold while I place it", "New canvas", or "Not now". Holding and New canvas wait for Go, because
 * the canvas is moved in Draw Things itself: its API has no canvas controls.
 */
type Step = "ask" | "hold" | "new";

export function CanvasAskHost() {
  const [waiting, setWaiting] = useState<CanvasWaiting[]>([]);
  const [step, setStep] = useState<{ id: string; step: Step }>({ id: "", step: "ask" });
  const [skip, setSkip] = useState(false);
  useEffect(() => {
    let on = true;
    const look = () => canvasWaiting().then((w) => on && setWaiting(w));
    look();
    const t = window.setInterval(look, 1500);
    return () => {
      on = false;
      window.clearInterval(t);
    };
  }, []);
  const a = waiting[0];
  if (!a) return null;
  const now = step.id === a.id ? step.step : "ask";
  const answer = (x: "go" | "stop") => {
    if (x === "go" && skip) desk().set({ media: { ...desk().media, canvasQuestion: "skip" } });
    setWaiting((w) => w.filter((y) => y.id !== a.id));
    setSkip(false);
    void answerCanvas(a.id, x);
  };
  const who = a.who ? `${a.who} would like` : "Ready for";
  const what = `${a.count > 1 ? `${a.count} pictures` : "a picture"} on ${a.engine}`;
  return (
    <div className="scrim" style={{ zIndex: 99400 }}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label="Draw Things' canvas">
        <h2>Draw Things' canvas: ready for this picture?</h2>
        <p className="small muted">
          {who} {what}:
        </p>
        <p className="small" style={{ maxHeight: 120, overflow: "auto", whiteSpace: "pre-wrap" }}>{a.prompt}</p>
        {now === "hold" ? <p className="note small">Place the canvas in Draw Things where this picture should go, then press Go.</p> : null}
        {now === "new" ? (
          <p className="note small">
            Press New Canvas in Draw Things, then Go. SEASIDE waits for you here: Draw Things' API has no canvas controls, so the canvas is yours
            to set.
          </p>
        ) : null}
        <label className="check small">
          <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
          <span>Don't ask, just generate (for unattended runs; Settings → Engines brings the question back)</span>
        </label>
        {waiting.length > 1 ? <p className="small faint">{waiting.length - 1} more waiting after this one.</p> : null}
        <div className="actions" style={{ flexWrap: "wrap" }}>
          <button className="btn" onClick={() => answer("stop")}>Not now</button>
          {now === "ask" ? (
            <>
              <button className="btn" onClick={() => setStep({ id: a.id, step: "new" })}>New canvas</button>
              <button className="btn" onClick={() => setStep({ id: a.id, step: "hold" })}>Hold while I place it</button>
              <button className="btn primary" onClick={() => answer("go")}>It's ready, go</button>
            </>
          ) : (
            <button className="btn primary" onClick={() => answer("go")}>Go</button>
          )}
        </div>
      </div>
    </div>
  );
}
