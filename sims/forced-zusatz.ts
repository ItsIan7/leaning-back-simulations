// Folge 5, Zusatz: Wo stehen die Spieler nach 1.000 Spielen? Tabelle "Liga nach Koennen" gegen "Liga nach Wertung".
// Aufruf im Ordner video: node --no-warnings sims/forced-zusatz.ts 100000 ../folgen/05-forced50/ergebnisse
// Gleiche Einstellungen und gleicher Startwert wie sims/forced-run.ts (Hauptlauf). Schreibt <ordner>/zusatz.txt.
import { writeFileSync } from "node:fs";
import { TIERS, calibrate, makeLeague, tierBounds, type Params, type Rig } from "../src/sims/ranked/model.ts";

const N = Number(process.argv[2] ?? 100000);
const OUT = process.argv[3] ?? "out/forced";
const cal = calibrate(250, 20);
const base: Params = { n: N, sigma: 250, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };

function tiersOf(v: Float64Array) {
  const b = tierBounds(v);
  const out = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) {
    let t = 0;
    while (t < b.length && v[i] >= b[t]) t++;
    out[i] = t;
  }
  return out;
}

const L: string[] = [`Folge 5, Zusatz: Liga nach Koennen (Zeile) gegen Liga nach Wertung (Spalte) nach 1.000 Spielen, ${N} Spieler, Startwert 2026.`];
for (const [name, rig, burn] of [["ehrlich", "ehrlich", 400], ["ausgleich (auf dem Papier gleich)", "ausgleich", 0]] as [string, Rig, number][]) {
  const lg = makeLeague({ ...base, rig });
  for (let r = 0; r < burn + 1000; r++) lg.playRound();
  const s = tiersOf(lg.skill);
  const r = tiersOf(lg.rating);
  const m = TIERS.map(() => TIERS.map(() => 0));
  for (let i = 0; i < N; i++) m[s[i]][r[i]]++;
  L.push("", `== ${name}`, "Koennen \\ Wertung".padEnd(20) + TIERS.map((t) => t.slice(0, 8).padStart(9)).join(""));
  TIERS.forEach((t, i) => L.push(t.padEnd(20) + m[i].map((x) => String(x).padStart(9)).join("")));
  const silver = TIERS.findIndex((t) => /silver/i.test(t));
  const plat = TIERS.findIndex((t) => /plat/i.test(t));
  const rowSum = m[silver].reduce((a, b) => a + b, 0);
  const up2 = m[silver].slice(plat).reduce((a, b) => a + b, 0);
  L.push(`Koennen Silver, Wertung Platinum oder hoeher: ${up2} von ${rowSum} (${((100 * up2) / rowSum).toFixed(1)} %)`);
  const rowP = m[plat].reduce((a, b) => a + b, 0);
  const down2 = m[plat].slice(0, silver + 1).reduce((a, b) => a + b, 0);
  L.push(`Koennen Platinum, Wertung Silver oder tiefer: ${down2} von ${rowP} (${((100 * down2) / rowP).toFixed(1)} %)`);
}
writeFileSync(`${OUT}/zusatz.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
