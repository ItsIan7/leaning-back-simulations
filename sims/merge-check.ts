// Plausibilitaet des Modells, bevor irgendeine Strategie verglichen wird.
// Aufruf im Ordner video: node --no-warnings sims/merge-check.ts
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const CASES = [
  ["frueh      ", 0, 0.7],
  ["spaet 100 %", 1, 1],
  ["spaet  30 %", 1, 0.3],
  ["halb       ", 0.5, 0.7],
] as const;

console.log("1. Freie Fahrt, 400 Autos/h. Erwartet: rund 276 bis 285 s, keine harten Bremsungen, niemand bleibt haengen.");
for (const [name, late, yields] of CASES) {
  const r = run({ ...DEFAULTS, seed: 1, phases: [{ until: 1800, perHour: 400 }], shareLate: late, shareYield: yields });
  console.log(
    `   ${name}: ${r.cars.length} Autos, Fahrzeit ${mean(r.cars.map((c) => c.travel)).toFixed(1)} s, ` +
      `harte Bremsungen ${r.hardByBin.reduce((a, b) => a + b, 0)}, Kontakte ${r.contacts}, haengen geblieben ${r.unfinished}, Rueckstau max ${r.maxQueue.map(Math.round).join("/")} m`,
  );
}

console.log("2. Mittlere Last, 1200 Autos/h (unter der Kapazitaet). Erwartet: kaum Stau, niemand bleibt haengen.");
for (const [name, late, yields] of CASES) {
  const r = run({ ...DEFAULTS, seed: 3, phases: [{ until: 1800, perHour: 1200 }], shareLate: late, shareYield: yields });
  console.log(
    `   ${name}: Fahrzeit ${mean(r.cars.map((c) => c.travel)).toFixed(1)} s, Spur0 ${mean(r.cars.filter((c) => c.entryLane === 0).map((c) => c.travel)).toFixed(0)} / Spur1 ${mean(r.cars.filter((c) => c.entryLane === 1).map((c) => c.travel)).toFixed(0)}, ` +
      `harte Bremsungen je 200 m [${r.hardByBin.join(",")}], Kontakte ${r.contacts}, haengen geblieben ${r.unfinished}, Rueckstau max ${r.maxQueue.map(Math.round).join("/")} m`,
  );
}

console.log("3. Dauerueberlast, 3200 Autos/h fuer 30 Minuten. Erwartet: Ausgang nahe der Kapazitaet einer Spur, alle kommen durch.");
for (const [name, late, yields] of CASES) {
  const r = run({ ...DEFAULTS, seed: 2, phases: [{ until: 1800, perHour: 3200 }], shareLate: late, shareYield: yields });
  console.log(
    `   ${name}: Ausgang ${r.peakExitPerHour}/h, Fahrzeit Spur0 ${mean(r.cars.filter((c) => c.entryLane === 0).map((c) => c.travel)).toFixed(0)} / Spur1 ${mean(r.cars.filter((c) => c.entryLane === 1).map((c) => c.travel)).toFixed(0)} s, ` +
      `Kontakte ${r.contacts}, haengen geblieben ${r.unfinished}, Einfahrt blockiert ${r.entryBlocked}, alles durch nach ${Math.round(r.simTime)} s`,
  );
}

console.log("4. Gleicher Seed, gleiches Ergebnis.");
{
  const a = run({ ...DEFAULTS, seed: 7, phases: [{ until: 900, perHour: 1800 }], shareLate: 0.5, shareYield: 0.7 });
  const b = run({ ...DEFAULTS, seed: 7, phases: [{ until: 900, perHour: 1800 }], shareLate: 0.5, shareYield: 0.7 });
  console.log(`   ${JSON.stringify(a.cars) === JSON.stringify(b.cars) ? "ja" : "NEIN"} (${a.cars.length} Autos)`);
}


