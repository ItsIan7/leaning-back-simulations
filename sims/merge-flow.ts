// Ausfahrten je 5 Minuten und Lage des Staus, fuer zwei Welten nebeneinander.
// Aufruf: node --no-warnings sims/merge-flow.ts [peak] [seed]
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const peak = Number(process.argv[2] ?? 2100);
const seed = Number(process.argv[3] ?? 3);
const phases = [
  { until: 600, perHour: 1000 },
  { until: 1800, perHour: peak },
  { until: 3600, perHour: 800 },
];

for (const [name, late, yields] of [
  ["alle frueh", 0, 0.7],
  ["alle spaet", 1, 1],
  ["ueblich   ", 0.3, 0.7],
] as const) {
  const r = run({
    ...DEFAULTS,
    seed: seed * 7919 + peak,
    phases,
    shareLate: late,
    shareYield: yields,
    record: { every: 240 },
  });
  const bins = new Array(16).fill(0);
  for (const c of r.cars) bins[Math.min(15, Math.floor(c.exitT / 300))]++;
  console.log(`\n${name}: Ausfahrten je 5 min, hochgerechnet auf Autos/h`);
  console.log("   " + bins.map((b) => String(b * 12).padStart(5)).join(""));
  console.log("   Stau (langsamer als 18 km/h): von wo bis wo vor dem Spurende, in Metern, und wie viele Autos");
  for (const f of r.frames) {
    if (f.t % 300 !== 0 || f.t < 900 || f.t > 3000) continue;
    const slow = f.cars.filter((c) => c[3] < 5 && c[2] < DEFAULTS.xEnd);
    if (!slow.length) {
      console.log(`   t=${String(f.t).padStart(4)}: kein Stau`);
      continue;
    }
    const xs = slow.map((c) => DEFAULTS.xEnd - c[2]);
    const l0 = slow.filter((c) => c[1] === 0).length;
    console.log(
      `   t=${String(f.t).padStart(4)}: ${Math.round(Math.min(...xs))} bis ${Math.round(Math.max(...xs))} m, ${slow.length} Autos (Spur 0: ${l0}, Spur 1: ${slow.length - l0})`,
    );
  }
}
