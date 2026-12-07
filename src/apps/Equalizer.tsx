// The music player's equalizer: fifteen sliders, a few ready-made curves, and a switch.

import { desk, useDesk } from "../lib/store.ts";
import { EQ_BANDS, EQ_FLAT, EQ_PRESETS, EQ_RANGE, bandLabel, cleanGains, presetOf } from "../lib/equalizer.ts";

const set = (p: Partial<ReturnType<typeof desk>["music"]>) => desk().set({ music: { ...desk().music, ...p } });

export function Equalizer({ onClose }: { onClose: () => void }) {
  const prefs = useDesk((s) => s.music);
  const on = Boolean(prefs.eqOn), gains = cleanGains(prefs.eq), preset = presetOf(gains);
  const move = (i: number, v: number) => set({ eq: gains.map((g, n) => (n === i ? v : g)), eqOn: true });
  return (
    <section className="music-eq" aria-label="Equalizer">
      <div className="eq-head">
        <b>Equalizer</b>
        <label className="eq-switch">
          <input type="checkbox" checked={on} onChange={(e) => set({ eqOn: e.target.checked })} /> On
        </label>
        <select className="select" value={preset} onChange={(e) => e.target.value && set({ eq: [...EQ_PRESETS[e.target.value]], eqOn: true })} aria-label="Equalizer preset">
          {preset ? null : <option value="">Your own curve</option>}
          {Object.keys(EQ_PRESETS).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button className="btn" onClick={() => set({ eq: [...EQ_FLAT] })}>Reset</button>
        <span className="grow" />
        <button className="icon-btn" aria-label="Close the equalizer" onClick={onClose}>✕</button>
      </div>
      <div className={`eq-bands${on ? "" : " off"}`}>
        {EQ_BANDS.map((hz, i) => (
          <label key={hz} className="eq-band" title={`${hz} Hz: ${gains[i] > 0 ? "+" : ""}${gains[i]} dB (double-click to flatten)`}>
            <span className="eq-db">{gains[i] > 0 ? "+" : ""}{gains[i]}</span>
            <input
              type="range"
              min={-EQ_RANGE}
              max={EQ_RANGE}
              step={0.5}
              value={gains[i]}
              onChange={(e) => move(i, Number(e.target.value))}
              onDoubleClick={() => move(i, 0)}
              aria-label={`${hz} hertz`}
              aria-valuetext={`${gains[i]} decibels`}
            />
            <span className="eq-hz">{bandLabel(hz)}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
