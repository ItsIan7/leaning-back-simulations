// Folge 2: alle Laeufe.
// Aufruf im Ordner video:
//   node --no-warnings sims/junction-run.ts <szenario> <seeds> <ordner> [nur=kreis,stopp] [stufen=300,450]
//   szenario: gleich | ungleich | tag
// Schreibt je Teilnehmer eine Datei <ordner>/teile/<szenario>-<teilnehmer>.json.
// Die Tabellen baut danach sims/junction-table.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { DEFAULTS, run, type Params } from "../src/sims/junction/model.ts";

export type Contestant = { key: string; name: string; over: (greens: [number, number]) => Partial<Params> };

// Gruenzeiten: Die feste Ampel bekommt sie vom Szenario. Die Ampel mit
// Fuehlern darf jede Phase bis zum 1,6-Fachen davon verlaengern.
const act = (g: [number, number]): [number, number] => [Math.round(g[0] * 1.6), Math.round(g[1] * 1.6)];
export const CONTESTANTS: Contestant[] = [
  { key: "kreis", name: "Kreisverkehr", over: () => ({ kind: "roundabout" }) },
  { key: "stopp", name: "Stoppschild an allen Seiten", over: () => ({ kind: "stop" }) },
  { key: "ampel", name: "Ampel, feste Zeiten", over: (g) => ({ kind: "signal", signal: { ...DEFAULTS.signal, mode: "fixed", green: g } }) },
  { key: "ampelF", name: "Ampel mit Fuehlern", over: (g) => ({ kind: "signal", signal: { ...DEFAULTS.signal, mode: "actuated", green: act(g) } }) },
  { key: "ampelS", name: "Ampel, feste Zeiten, Linksabbiegespur", over: (g) => ({ kind: "signal", bay: 60, signal: { ...DEFAULTS.signal, mode: "fixed", green: g } }) },
  { key: "ampelSF", name: "Ampel mit Fuehlern und Linksabbiegespur", over: (g) => ({ kind: "signal", bay: 60, signal: { ...DEFAULTS.signal, mode: "actuated", green: act(g) } }) },
];

// Tagesgang: Anteil jeder Stunde am Tagesverkehr in Prozent (Annahme: ueblicher
// Werktag mit Morgen- und Abendspitze; die Summe wird auf 100 gebracht).
export const DAY = [0.6, 0.4, 0.3, 0.3, 0.6, 1.8, 4.5, 7.0, 7.2, 5.6, 5.2, 5.6, 6.0, 6.0, 6.4, 7.4, 8.2, 8.0, 6.2, 4.6, 3.6, 2.8, 2.0, 1.3];

export type Level = { key: string; label: string; total: number; phases: Params["phases"]; greens: [number, number] };

export function levels(scenario: string): Level[] {
  if (scenario === "gleich") {
    // Alle vier Arme gleich stark, eine Stunde lang.
    return [50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700].map((f) => ({
      key: String(f * 4),
      label: `${f * 4} Autos/h (je Arm ${f})`,
      total: f * 4,
      phases: [{ until: 3600, perHour: [f, f, f, f] }],
      greens: [25, 25],
    }));
  }
  if (scenario === "ungleich") {
    // Hauptstrasse (Arme 0 und 2) traegt 80 Prozent, Nebenstrasse 20.
    // Die feste Ampel teilt 50 s Gruen im selben Verhaeltnis.
    return [400, 800, 1200, 1600, 2000, 2400].map((tot) => ({
      key: String(tot),
      label: `${tot} Autos/h (Hauptstrasse je Arm ${tot * 0.4}, Nebenstrasse je Arm ${tot * 0.1})`,
      total: tot,
      phases: [{ until: 3600, perHour: [tot * 0.4, tot * 0.1, tot * 0.4, tot * 0.1] }],
      greens: [40, 10],
    }));
  }
  if (scenario === "tag") {
    const sum = DAY.reduce((a, b) => a + b, 0);
    return [10000, 15000, 20000, 25000].map((perDay) => ({
      key: String(perDay),
      label: `${perDay} Autos am Tag`,
      total: perDay,
      phases: DAY.map((share, h) => {
        const f = (perDay * share) / sum / 4;
        return { until: (h + 1) * 3600, perHour: [f, f, f, f] };
      }),
      greens: [25, 25],
    }));
  }
  throw new Error("Szenario unbekannt: " + scenario);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const quant = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : NaN);

export type SeedStat = Record<string, number>;

export function stats(r: ReturnType<typeof run>, horizon: number): SeedStat {
  const d = r.cars.map((c) => c.delay);
  const sorted = [...d].sort((a, b) => a - b);
  const of = (f: (c: (typeof r.cars)[number]) => boolean) => mean(r.cars.filter(f).map((c) => c.delay));
  const st: SeedStat = {
    autos: r.cars.length,
    verlust: mean(d),
    median: quant(sorted, 0.5),
    p95: quant(sorted, 0.95),
    max: sorted[sorted.length - 1],
    ueber60: d.filter((x) => x > 60).length / Math.max(1, d.length),
    halte: mean(r.cars.map((c) => c.stops)),
    ohneHalt: r.cars.filter((c) => c.stops === 0).length / Math.max(1, d.length),
    schlangeMax: Math.max(...r.maxQueue),
    schlangeMittel: r.meanQueue.reduce((a, b) => a + b, 0),
    hart: r.hard,
    beruehrungen: r.contacts,
    haengen: r.unfinished,
    nachlauf: r.simTime - horizon, // so lange nach Ende des Zuflusses war noch ein Auto unterwegs
    rechts: of((c) => c.turn === 0),
    gerade: of((c) => c.turn === 1),
    links: of((c) => c.turn === 2),
    haupt: of((c) => c.leg % 2 === 0),
    neben: of((c) => c.leg % 2 === 1),
  };
  // Tagesgang: Verlust je Stunde der geplanten Ankunft
  if (horizon > 3600) {
    for (let h = 0; h < horizon / 3600; h++) st["h" + h] = of((c) => c.tSched >= h * 3600 && c.tSched < (h + 1) * 3600);
  }
  return st;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("sims/junction-run.ts")) {
  const scenario = process.argv[2] ?? "gleich";
  const seeds = Number(process.argv[3] ?? 4);
  const dir = process.argv[4] ?? "out/junction";
  const arg: Record<string, string> = {};
  for (const a of process.argv.slice(5)) {
    const i = a.indexOf("=");
    arg[a.slice(0, i)] = a.slice(i + 1);
  }
  const only = arg.nur ? arg.nur.split(",") : null;
  const onlyLevels = arg.stufen ? arg.stufen.split(",") : null;
  mkdirSync(dir + "/teile", { recursive: true });
  const t0 = Date.now();
  for (const con of CONTESTANTS) {
    if (only && !only.includes(con.key)) continue;
    const out: { scenario: string; key: string; name: string; seeds: number; levels: { key: string; label: string; total: number; runs: SeedStat[] }[] } = {
      scenario,
      key: con.key,
      name: con.name,
      seeds,
      levels: [],
    };
    for (const lv of levels(scenario)) {
      if (onlyLevels && !onlyLevels.includes(lv.key)) continue;
      const runs: SeedStat[] = [];
      const horizon = lv.phases[lv.phases.length - 1].until;
      for (let s = 1; s <= seeds; s++) {
        const r = run({ ...DEFAULTS, ...con.over(lv.greens), seed: s * 7919 + lv.total, phases: lv.phases } as Params);
        runs.push(stats(r, horizon));
      }
      out.levels.push({ key: lv.key, label: lv.label, total: lv.total, runs });
      console.error(`${scenario} ${con.key} ${lv.key}: ${mean(runs.map((x) => x.verlust)).toFixed(1)} s, ${((Date.now() - t0) / 1000).toFixed(0)} s Rechenzeit`);
    }
    writeFileSync(`${dir}/teile/${scenario}-${con.key}.json`, JSON.stringify(out));
  }
}
