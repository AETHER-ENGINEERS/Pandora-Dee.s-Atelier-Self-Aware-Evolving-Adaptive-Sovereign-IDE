// Notes settings: where daily notes and templates live, and how notes open. Handed on by src/lib/store.ts.


/** Notes: where daily notes and templates live, and how notes open. */
export type NotesPrefs = {
  templates: string;
  daily: string;
  dailyFormat: string;
  /** A note in the templates folder used for new daily notes; empty = a plain heading. */
  dailyTemplate: string;
  view: "read" | "edit" | "split";
  /** The links, tags and properties panel. */
  panel: boolean;
  /** Starter notes were offered once. */
  seeded: boolean;
};

export const NOTES_DEFAULT: NotesPrefs = { templates: "Templates", daily: "Daily", dailyFormat: "YYYY-MM-DD", dailyTemplate: "", view: "split", panel: true, seeded: false };
