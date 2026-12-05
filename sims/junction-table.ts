// Folge 2: Tabellen aus den Teilergebnissen von sims/junction-run.ts.
// Aufruf im Ordner video: node --no-warnings sims/junction-table.ts <ordner> <szenario>
// Liest <ordner>/teile/<szenario>-*.json, schreibt <ordner>/<szenario>.json und gibt die Tabellen aus.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { CONTESTANTS, type SeedStat } from "./junction-run.ts";

const dir = process.argv[2];
const scenario = process.argv[3];
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const se = (xs: number[]) => {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1) / xs.length);
};

type Part = { scenario: string; key: string; name: string; seeds: number; levels: { key: string; label: string; total: number; runs: SeedStat[] }[] };
const parts: Part[] = [];
for (const c of CONTESTANTS) {
  const f = `${dir}/teile/${scenario}-${c.key}.json`;
  if (existsSync(f)) parts.push(JSON.parse(readFileSync(f, "utf8")));
}
if (!parts.length) throw new Error("keine Teilergebnisse fuer " + scenario);

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
type Cell = Record<string, number>;
const agg: { scenario: string; seeds: number; contestants: { key: string; name: string; autos: number; beruehrungen: number; haengen: number }[]; levels: { key: string; label: string; total: number; cells: Record<string, Cell> }[] } = {
  scenario,
  seeds: parts[0].seeds,
  contestants: [],
  levels: parts[0].levels.map((l) => ({ key: l.key, label: l.label, total: l.total, cells: {} })),
};
for (const p of parts) {
  let autos = 0;
  let ber = 0;
  let haeng = 0;
  p.levels.forEach((l, i) => {
    const cell: Cell = {};
    for (const k of Object.keys(l.runs[0])) {
      const xs = l.runs.map((r) => r[k]).filter((x) => x !== null && !Number.isNaN(x));
      if (k === "autos" || k === "beruehrungen" || k === "haengen" || k === "hart") cell[k] = xs.reduce((a, b) => a + b, 0);
      else {
        cell[k] = k === "ueber60" || k === "ohneHalt" || k === "halte" ? r3(mean(xs)) : r1(mean(xs));
        cell[k + "_se"] = k === "ueber60" || k === "ohneHalt" || k === "halte" ? r3(se(xs)) : r1(se(xs));
      }
    }
    cell.hartJe1000 = r1((cell.hart / Math.max(1, cell.autos)) * 1000);
    agg.levels[i].cells[p.key] = cell;
    autos += cell.autos;
    ber += cell.beruehrungen;
    haeng += cell.haengen;
  });
  agg.contestants.push({ key: p.key, name: p.name, autos, beruehrungen: ber, haengen: haeng });
}
writeFileSync(`${dir}/${scenario}.json`, JSON.stringify(agg, null, 1));

const keys = parts.map((p) => p.key);
const pad = (s: string, n: number) => s.padStart(n);
const table = (title: string, f: (c: Cell) => string) => {
  console.log("");
  console.log(title);
  console.log(pad("Stufe", 8) + " | " + keys.map((k) => pad(k, 13)).join(" | "));
  for (const l of agg.levels) console.log(pad(l.key, 8) + " | " + keys.map((k) => pad(f(l.cells[k]), 13)).join(" | "));
};

console.log(`Szenario ${scenario}, ${agg.seeds} Durchgaenge je Stufe. Stufe = Autos je Stunde an der ganzen Kreuzung (Szenario tag: Autos am Tag).`);
for (const c of agg.contestants) console.log(`   ${c.key.padEnd(8)} ${c.name}: ${c.autos} Autos, Beruehrungen ${c.beruehrungen}, haengen geblieben ${c.haengen}`);
table("Verlust je Auto in Sekunden (Mittel, dahinter der Standardfehler ueber die Durchgaenge)", (c) => `${c.verlust.toFixed(1)} ±${c.verlust_se.toFixed(1)}`);
table("Verlust, mittleres Auto (Median), s", (c) => c.median.toFixed(1));
table("Verlust, das Auto, das es schlechter trifft als 95 von 100 (p95), s", (c) => c.p95.toFixed(0));
table("Anteil der Autos mit mehr als 60 s Verlust, Prozent", (c) => (c.ueber60 * 100).toFixed(1));
table("Halte je Auto", (c) => c.halte.toFixed(2));
table("Anteil der Autos, die nie stehen, Prozent", (c) => (c.ohneHalt * 100).toFixed(0));
table("Laengste Schlange an einem Arm, Autos (Mittel ueber die Durchgaenge)", (c) => c.schlangeMax.toFixed(0));
table("Nachlauf: Sekunden nach Ende des Zuflusses, bis das letzte Auto durch ist", (c) => c.nachlauf.toFixed(0));
table("Verlust rechts / geradeaus / links, s", (c) => `${c.rechts.toFixed(0)}/${c.gerade.toFixed(0)}/${c.links.toFixed(0)}`);
table("Harte Bremsungen je 1000 Autos", (c) => c.hartJe1000.toFixed(1));
if (scenario === "ungleich") table("Verlust Hauptstrasse / Nebenstrasse, s", (c) => `${c.haupt.toFixed(1)}/${c.neben.toFixed(1)}`);
if (scenario === "tag") {
  for (const l of agg.levels) {
    console.log("");
    console.log(`Tagesgang bei ${l.label}: Verlust je Auto nach Stunde der Ankunft, s`);
    console.log(pad("Stunde", 8) + " | " + keys.map((k) => pad(k, 13)).join(" | "));
    for (let h = 0; h < 24; h++) console.log(pad(String(h), 8) + " | " + keys.map((k) => pad((l.cells[k]["h" + h] ?? NaN).toFixed(1), 13)).join(" | "));
  }
}
