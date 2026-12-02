// Fehlersuche: einen Lauf finden, in dem Autos haengen bleiben, und den Endzustand zeigen.
// Aufruf: node --no-warnings sims/merge-debug.ts <spitze> <anteilSpaet> <anteilReinlassen>
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const peak = Number(process.argv[2] ?? 1300);
const late = Number(process.argv[3] ?? 1);
const yields = Number(process.argv[4] ?? 1);
const phases = [
  { until: 600, perHour: 1000 },
  { until: 1800, perHour: peak },
  { until: 3600, perHour: 800 },
];

for (let s = 1; s <= 60; s++) {
  const base = { ...DEFAULTS, seed: s * 7919 + peak, phases, shareLate: late, shareYield: yields };
  const r = run(base);
  if (r.unfinished === 0) continue;
  console.log(`Seed ${s}: ${r.unfinished} Autos haengen, Einfahrt blockiert ${r.entryBlocked}, Laufzeit ${Math.round(r.simTime)} s`);
  const rec = run({ ...base, record: { every: 240 } });
  const last = rec.frames[rec.frames.length - 1];
  const first = rec.frames.find((f) => f.cars.some((c) => c[1] === 1 && c[3] === 0 && c[2] > DEFAULTS.xEnd - 5));
  console.log(`Erstes Bild mit stehendem Auto am Spurende: t=${first?.t}`);
  console.log(`Letztes Bild t=${last.t}, ${last.cars.length} Autos auf der Strecke`);
  const show = [...last.cars].sort((a, b) => b[2] - a[2]).slice(0, 14);
  for (const c of show) {
    console.log(
      `   id ${c[0]} spur ${c[1]} x ${c[2]} v ${c[3]} ${c[4] & 1 ? "spaet" : "frueh"} ${c[4] & 2 ? "sucht" : ""} ${c[4] & 8 ? "laesst-rein" : "blockt"}`,
    );
  }
  // Wie sieht es eine Minute nach dem ersten Stillstand aus?
  if (first) {
    const later = rec.frames.find((f) => f.t >= first.t + 120);
    if (later) {
      console.log(`Zwei Minuten spaeter (t=${later.t}):`);
      for (const c of [...later.cars].sort((a, b) => b[2] - a[2]).slice(0, 10))
        console.log(`   id ${c[0]} spur ${c[1]} x ${c[2]} v ${c[3]} ${c[4] & 2 ? "sucht" : ""} ${c[4] & 8 ? "laesst-rein" : "blockt"}`);
    }
  }
  break;
}
