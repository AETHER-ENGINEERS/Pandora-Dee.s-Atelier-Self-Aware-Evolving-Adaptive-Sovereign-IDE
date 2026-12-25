// The painted pictures SEASIDE comes with (public/art/map): apps wear them in the dock, and the map's places too.
// They're painted on near-black, which the desktop sees through. To add one, put <name>.webp there and its name here.

const ART = new Set(
  ("home branch bud people notes bundle suitcase room vector music theater create browser games files journal letters tools settings keys connections sentry presence cast studio terminal " +
    "explorer map pads luanti visualizer welcome hangout classic").split(" "),
);

/** The picture with this name (an app's id, for an app), or none. */
export const artFor = (name: string) => (ART.has(name) ? `/art/map/${name}.webp` : "");
