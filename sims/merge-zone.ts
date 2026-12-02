// Blick auf die Einfaedelstelle: Wo wird eingeschert, wie schnell, was steht?
// Aufruf: node --no-warnings sims/merge-zone.ts [anteilSpaet] [anteilReinlassen] [zufluss]
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const late = Number(process.argv[2] ?? 1);
const yields = Number(process.argv[3] ?? 1);
const flow = Number(process.argv[4] ?? 3200);
const r = run({
  ...DEFAULTS,
  seed: 2,
  phases: [{ until: 1800, perHour: flow }],
  shareLate: late,
  shareYield: yields,
  record: { every: 4 },
});

const xEnd = DEFAULTS.xEnd;
const merged = r.cars.filter((c) => c.entryLane === 1 && c.mergedX >= 0).map((c) => xEnd - c.mergedX);
const bins = [0, 5, 20, 50, 100, 150, 300, 1000, 4000];
console.log(`Ausgang ${r.peakExitPerHour}/h. Einscheren, Meter vor dem Spurende:`);
for (let i = 0; i < bins.length - 1; i++) {
  const n = merged.filter((d) => d >= bins[i] && d < bins[i + 1]).length;
  console.log(`   ${String(bins[i]).padStart(4)} bis ${String(bins[i + 1]).padStart(4)} m: ${n}`);
}
const st = r.cars.reduce((a, c) => a + c.stops, 0) / r.cars.length;
console.log(`Stopps je Auto: ${st.toFixed(1)}`);

// Momentaufnahme bei t = 900 s: die letzten 220 m vor dem Ende und 120 m danach.
const f = r.frames.find((fr) => fr.t >= 900);
if (f) {
  console.log(`\nt = ${f.t} s. Position relativ zum Spurende (negativ = davor), Tempo in m/s`);
  for (const lane of [0, 1]) {
    const cars = f.cars.filter((c) => c[1] === lane && c[2] > xEnd - 220 && c[2] < xEnd + 120).sort((a, b) => b[2] - a[2]);
    console.log(`Spur ${lane}: ` + cars.map((c) => `${Math.round(c[2] - xEnd)}m/${c[3]}${c[4] & 16 ? "*" : ""}`).join("  "));
  }
}
// Mittleres Tempo in Abschnitten, gemittelt ueber t = 600 bis 1500 s.
const sect = [-600, -300, -150, -75, 0, 75, 150, 300, 600];
const sum = new Array(sect.length - 1).fill(0);
const cnt = new Array(sect.length - 1).fill(0);
for (const fr of r.frames) {
  if (fr.t < 600 || fr.t > 1500) continue;
  for (const c of fr.cars) {
    const d = c[2] - xEnd;
    for (let i = 0; i < sect.length - 1; i++)
      if (d >= sect[i] && d < sect[i + 1]) {
        sum[i] += c[3];
        cnt[i]++;
      }
  }
}
console.log("\nMittleres Tempo je Abschnitt (m/s), beide Spuren:");
for (let i = 0; i < sect.length - 1; i++)
  console.log(`   ${String(sect[i]).padStart(5)} bis ${String(sect[i + 1]).padStart(4)} m: ${(sum[i] / Math.max(1, cnt[i])).toFixed(1)}`);
