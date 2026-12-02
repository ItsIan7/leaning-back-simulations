// Empfindlichkeit: Bleibt der Abstand zwischen frueh und spaet, wenn man die
// Annahmen an der Einfaedelstelle veraendert?
// Aufruf: node --no-warnings sims/merge-sens.ts [seeds]
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const seeds = Number(process.argv[2] ?? 20);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);

function measure(peak: number, late: number, yields: number, over: Partial<typeof DEFAULTS>) {
  const travel: number[] = [];
  const queue: number[] = [];
  const out: number[] = [];
  let bad = 0;
  for (let s = 1; s <= seeds; s++) {
    const r = run({
      ...DEFAULTS,
      ...over,
      seed: s * 7919 + peak,
      phases: [
        { until: 600, perHour: 1000 },
        { until: 1800, perHour: peak },
        { until: 3600, perHour: 800 },
      ],
      shareLate: late,
      shareYield: yields,
    });
    travel.push(mean(r.cars.map((c) => c.travel)));
    queue.push(Math.max(r.maxQueue[0], r.maxQueue[1]));
    out.push(r.peakExitPerHour);
    bad += r.contacts + r.unfinished;
  }
  return { travel: mean(travel), queue: mean(queue), out: mean(out), bad };
}

const CALIB: [string, Partial<typeof DEFAULTS>][] = [
  ["Einfaedelzone 150 m", {}],
  ["Einfaedelzone 300 m", { mergeZone: 300, seekZoneLate: 450 }],
  ["Einfaedelzone 450 m", { mergeZone: 450, seekZoneLate: 600 }],
  ["Einfaedelzone 600 m", { mergeZone: 600, seekZoneLate: 750 }],
  ["Einfaedelzone 800 m", { mergeZone: 800, seekZoneLate: 950 }],
];
const ALL: [string, Partial<typeof DEFAULTS>][] = [
  ["Grundfall (Anordnen 600 m, Wechsel 150 m)", {}],
  ["Anordnen ab 150 m", { mergeZone: 150, seekZoneLate: 300 }],
  ["Anordnen ab 300 m", { mergeZone: 300, seekZoneLate: 450 }],
  ["Anordnen ab 900 m", { mergeZone: 900, seekZoneLate: 1050 }],
  ["Wechsel auf den letzten 75 m", { switchZone: 75 }],
  ["Wechsel auf den letzten 300 m", { switchZone: 300 }],
  ["Wechsel ueberall in der Zone", { switchZone: 600 }],
  ["Bremsen fuers Reinlassen 1,0", { bCoop: 1 }],
  ["Bremsen fuers Reinlassen 3,0", { bCoop: 3 }],
  ["Tempo in der Engstelle 80 km/h", { v0Zone: 22.2 }],
  ["Tempo in der Engstelle 40 km/h", { v0Zone: 11.1 }],
];

// Dritter Parameter "eich": nur die Laenge der Einfaedelzone durchgehen.
const VARIANTS = process.argv[3] === "eich" ? CALIB : ALL;

for (const peak of [1700, 2100]) {
  console.log(`\n=== Spitze ${peak}/h, ${seeds} Seeds ===`);
  console.log("Variante                              | frueh: Zeit s / Stau m / Ausgang | spaet: Zeit s / Stau m / Ausgang | spaet minus frueh | Fehler");
  for (const [name, over] of VARIANTS) {
    const e = measure(peak, 0, 1, over);
    const l = measure(peak, 1, 1, over);
    console.log(
      `${name.padEnd(42)} | ${e.travel.toFixed(0).padStart(5)} / ${e.queue.toFixed(0).padStart(5)} / ${e.out.toFixed(0).padStart(5)}       | ` +
        `${l.travel.toFixed(0).padStart(5)} / ${l.queue.toFixed(0).padStart(5)} / ${l.out.toFixed(0).padStart(5)}       | ${(l.travel - e.travel).toFixed(0).padStart(6)} s        | ${e.bad + l.bad}`,
    );
  }
}

