// Geometrie ansehen: Laengen, Kurventempo, Konfliktzonen.
// Aufruf im Ordner video: node --no-warnings sims/junction-geo.ts
import { R_BAY, geometry } from "../src/sims/junction/geometry.ts";
import { DEFAULTS } from "../src/sims/junction/model.ts";

const NAMES = ["rechts", "gerade", "links"];
for (const [kind, bay] of [["roundabout", false], ["signal", false], ["signal", true]] as const) {
  const g = geometry({ kind, v0: DEFAULTS.v0, rStop: bay ? R_BAY : DEFAULTS.rStop, rRing: DEFAULTS.rRing, rEntry: DEFAULTS.rEntry, bay });
  console.log(`\n=== ${kind}${bay ? " mit Linksabbiegespur" : ""}:Haltelinie ${g.rLine.toFixed(1)} m, Ausfahrt ab ${g.rExit.toFixed(1)} m, Einfahrkurve ${g.lead[0].len.toFixed(1)} m ===`);
  for (let m = 0; m < 3; m++) {
    const P = g.paths[m];
    let vmin = Infinity;
    for (let k = 0; k < P.n; k++) vmin = Math.min(vmin, P.env[k]);
    console.log(
      `Arm 0 ${NAMES[m]}: ${P.len.toFixed(1)} m, Tempo an der Linie ${(g.envLine[m] * 3.6).toFixed(0)} km/h, langsamste Stelle ${(vmin * 3.6).toFixed(0)} km/h, Zonen: ` +
        g.zones[m]
          .map((z) => `${Math.floor(z.j / 3)}${NAMES[z.j % 3][0]}${z.cross ? "x" : "m"}[${z.iIn.toFixed(1)}-${z.iOut.toFixed(1)}|${z.jIn.toFixed(1)}-${z.jOut.toFixed(1)}]`)
          .join(" "),
    );
  }
}
