// The desktop cats: their coats and settings. Handed on by src/lib/store.ts.


export type Cat = { id: string; name: string; coat: string; marks: string; belly: string; eyes: string };

export const CAT_COATS: { label: string; coat: string; marks: string; belly: string }[] = [
  { label: "Grey tabby", coat: "#8a8794", marks: "#4e4b57", belly: "#d9d4de" },
  { label: "Orange tabby", coat: "#e3954a", marks: "#b05f22", belly: "#f6dcc0" },
  { label: "Black", coat: "#2b2733", marks: "#1a1720", belly: "#3a3542" },
  { label: "White", coat: "#f3f0f4", marks: "#d8d2dc", belly: "#ffffff" },
  { label: "Brown tabby", coat: "#9a7656", marks: "#5d4430", belly: "#e2d2c0" },
  { label: "Cream", coat: "#ecd9b4", marks: "#cfb88d", belly: "#faf1df" },
  { label: "Blue-grey", coat: "#7d8aa0", marks: "#5f6b80", belly: "#c9d0dc" },
];

export const CATS_DEFAULT: { on: boolean; size: number; list: Cat[]; follow: boolean } = {
  on: false,
  size: 1,
  follow: false,
  list: [{ id: "mrrowr-murrr", name: "Mrrowr-murrr", coat: "#8a8794", marks: "#4e4b57", belly: "#d9d4de", eyes: "#a6d96a" }],
};
