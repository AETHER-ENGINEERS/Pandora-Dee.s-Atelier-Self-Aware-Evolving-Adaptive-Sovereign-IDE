// The music player's equalizer: fifteen bands, two-thirds of an octave apart (the usual graphic-equalizer layout),
// each turned up or down by up to 12 dB. Kept apart from the player so the numbers can be tested without audio.

export const EQ_BANDS = [25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000] as const;
export const EQ_RANGE = 12;
/** Two-thirds of an octave wide, so neighbouring bands overlap a little and a smooth curve can be drawn. */
export const EQ_Q = 2.1;

export const EQ_FLAT: number[] = EQ_BANDS.map(() => 0);

/** Ready-made curves (dB for each band, low to high). */
export const EQ_PRESETS: Record<string, number[]> = {
  Flat: EQ_FLAT,
  "Bass boost": [8, 8, 7, 6, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Treble boost": [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 5, 6, 7, 8],
  Vocal: [-3, -3, -2, -1, 0, 1, 2, 3, 4, 4, 3, 2, 0, -1, -2],
  Loudness: [7, 6, 4, 2, 0, -1, -1, -1, 0, 0, 1, 3, 5, 6, 5],
  Rock: [5, 4, 3, 1, -1, -2, -1, 1, 3, 4, 5, 5, 5, 4, 4],
  Dance: [7, 6, 4, 2, 0, -1, 0, 2, 3, 2, 0, 2, 4, 5, 4],
  Quiet: [-3, -2, 0, 1, 2, 2, 1, 1, 1, 1, 0, -1, -2, -3, -4],
};

/** Whatever was saved, made into exactly fifteen gains inside the range (a short or odd list never breaks the player). */
export function cleanGains(g: unknown): number[] {
  const list = Array.isArray(g) ? g : [];
  return EQ_BANDS.map((_, i) => {
    const v = Number(list[i]);
    return Number.isFinite(v) ? Math.max(-EQ_RANGE, Math.min(EQ_RANGE, Math.round(v * 2) / 2)) : 0;
  });
}

/** The name of the preset these gains match, if any. */
export const presetOf = (g: number[]): string => Object.entries(EQ_PRESETS).find(([, v]) => v.every((x, i) => x === g[i]))?.[0] ?? "";

/** A band's label: 25, 63, 1k, 6.3k, 16k. */
export const bandLabel = (hz: number): string => (hz >= 1000 ? `${hz / 1000}k` : String(hz));
