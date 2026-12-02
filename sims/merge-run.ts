// Folge 1: alle Laeufe.
// Aufruf im Ordner video: node --no-warnings sims/merge-run.ts <seeds> [ausgabe.json]
import { writeFileSync } from "node:fs";
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const seeds = Number(process.argv[2] ?? 6);
const outFile = process.argv[3];

const SCENARIOS = [
  { key: "frueh", name: "Alle frueh", late: 0, yields: 0.7 },
  { key: "spaet100", name: "Alle spaet, jeder laesst einen rein", late: 1, yields: 1 },
  { key: "spaet70", name: "Alle spaet, 70 % lassen rein", late: 1, yields: 0.7 },
  { key: "spaet30", name: "Alle spaet, 30 % lassen rein", late: 1, yields: 0.3 },
  { key: "halb", name: "Halb frueh, halb spaet", late: 0.5, yields: 0.7 },
  { key: "ueblich", name: "Ueblich: 30 % spaet, 70 % frueh", late: 0.3, yields: 0.7 },
  // Dieselben Mischungen, aber jeder laesst einen rein: trennt die Wirkung
  // des spaeten Einfaedelns von der des Blockierens.
  { key: "frueh100", name: "Alle frueh, jeder laesst einen rein", late: 0, yields: 1 },
  { key: "ueblich100", name: "30 % spaet, jeder laesst einen rein", late: 0.3, yields: 1 },
  { key: "halb100", name: "Halb und halb, jeder laesst rein", late: 0.5, yields: 1 },
];
const PEAKS = process.argv[4] ? [Number(process.argv[4])] : [1300, 1700, 2100];

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const se = (xs: number[]) => {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1) / xs.length);
};

type Row = Record<string, number | string>;
const rows: Row[] = [];
let totalCars = 0;
const t0 = Date.now();

for (const peak of PEAKS) {
  for (const sc of SCENARIOS) {
    const acc: Record<string, number[]> = {};
    const push = (k: string, v: number) => (acc[k] ??= []).push(v);
    let contacts = 0;
    let unfinished = 0;
    let entryBlocked = 0;
    for (let s = 1; s <= seeds; s++) {
      const r = run({
        ...DEFAULTS,
        seed: s * 7919 + peak,
        phases: [
          { until: 600, perHour: 1000 },
          { until: 1800, perHour: peak },
          { until: 3600, perHour: 800 },
        ],
        shareLate: sc.late,
        shareYield: sc.yields,
      });
      totalCars += r.cars.length;
      contacts += r.contacts;
      unfinished += r.unfinished;
      entryBlocked += r.entryBlocked;
      const tr = (f: (c: (typeof r.cars)[number]) => boolean) => mean(r.cars.filter(f).map((c) => c.travel));
      push("alle", tr(() => true));
      push("spur0", tr((c) => c.entryLane === 0));
      push("spur1", tr((c) => c.entryLane === 1));
      push("spur1frueh", tr((c) => c.entryLane === 1 && !c.late));
      push("spur1spaet", tr((c) => c.entryLane === 1 && c.late));
      push("stauMax", Math.max(r.maxQueue[0], r.maxQueue[1]));
      push("stauMax0", r.maxQueue[0]);
      push("stauMax1", r.maxQueue[1]);
      push("stauMittel", r.meanQueue[0] + r.meanQueue[1]);
      push("hart", (r.cars.reduce((a, c) => a + c.hardBrakes, 0) / r.cars.length) * 1000);
      push("stops", r.cars.reduce((a, c) => a + c.stops, 0) / r.cars.length);
      push("ausgang", r.peakExitPerHour);
      push("p95", [...r.cars.map((c) => c.travel)].sort((a, b) => a - b)[Math.floor(r.cars.length * 0.95)]);
    }
    const row: Row = { peak, key: sc.key, name: sc.name, contacts, unfinished, entryBlocked };
    for (const [k, v] of Object.entries(acc)) {
      const clean = v.filter((x) => !Number.isNaN(x));
      row[k] = Math.round(mean(clean) * 10) / 10;
      row[k + "_se"] = Math.round(se(clean) * 10) / 10;
    }
    rows.push(row);
  }
}

const secs = (Date.now() - t0) / 1000;
console.log(`${seeds} Seeds je Fall, ${totalCars} Autos gesamt, ${secs.toFixed(1)} s Rechenzeit`);
for (const peak of PEAKS) {
  console.log(`\n=== Spitze ${peak} Autos/h ===`);
  console.log("Fall                                   | Fahrzeit s (+-) | Spur0  | Spur1  | S1 frueh | S1 spaet | p95   | Stau max m | Stau Spur0/1  | harte Brems./1000 | Stops/Auto | Ausgang/h | Kontakte / haengen / Einfahrt blockiert");
  for (const r of rows.filter((x) => x.peak === peak)) {
    const f = (k: string, w: number) => String(r[k]).padStart(w);
    console.log(
      `${String(r.name).padEnd(38)} | ${f("alle", 7)} (${f("alle_se", 4)}) | ${f("spur0", 6)} | ${f("spur1", 6)} | ${f("spur1frueh", 8)} | ${f("spur1spaet", 8)} | ${f("p95", 5)} | ${f("stauMax", 10)} | ${f("stauMax0", 5)} / ${f("stauMax1", 5)} | ${f("hart", 17)} | ${f("stops", 10)} | ${f("ausgang", 9)} | ${r.contacts} / ${r.unfinished} / ${r.entryBlocked}`,
    );
  }
}
if (outFile) {
  writeFileSync(outFile, JSON.stringify({ seeds, totalCars, defaults: DEFAULTS, rows }, null, 1));
  console.log(`\nGeschrieben: ${outFile}`);
}
