// Symbol Land Animation Studio: paint characters in layers, animate them frame by frame, and watch them live in a playroom. The studio
// is a page of its own (public/letter-studio), shown here; in every mode, toddler mode included. A family's own
// characters, if any, come from the data folder (never from the code).
import { useEffect, useState } from "react";
import { lettersTab, onLettersTab } from "../lib/letters.ts";
import { studioPictures } from "../lib/studioPictures.ts";
import { studioMusic } from "../lib/studioMusic.ts";
import { desk } from "../lib/store.ts";
import { askText, askUser } from "../ui/Ask.tsx";

export function LettersApp() {
  const [tab, setTab] = useState(lettersTab);
  useEffect(() => onLettersTab(setTab), []);
  useEffect(() => {
    window.seasidePictures = studioPictures;
    (window as unknown as { seasideMusic: typeof studioMusic }).seasideMusic = studioMusic;
    // questions the studio pages ask are SEASIDE's own windows and fields
    (window as unknown as { seasideAsk: object }).seasideAsk = { text: askText, yes: askUser };
    (window as unknown as { seasideToddler: () => boolean }).seasideToddler = () => desk().toddler;
  }, []);
  return <iframe className="letters-frame" title="Symbol Land Animation Studio" src={`/letter-studio/index.html#${tab}`} allow="fullscreen; microphone" />;
}
