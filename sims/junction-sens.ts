// Folge 2: Empfindlichkeit. Kippt das Ergebnis, wenn eine Annahme anders ist?
// Aufruf im Ordner video:
//   node --no-warnings sims/junction-sens.ts <ordner> <seeds> <teil> <teile>   rechnet jede <teile>-te Variante
//   node --no-warnings sims/junction-sens.ts <ordner> tabelle                  fuegt zusammen und gibt die Tabelle aus
// Je Variante: Verlust je Auto bei 400, 1200, 1800 und 2400 Autos/h (alle Arme gleich)
// und die Hoechstleistung je Arm bei Ueberlast (900 Autos/h je Arm, 30 Minuten).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DEFAULTS, run, type Params } from "../src/sims/junction/model.ts";
import { CONTESTANTS } from "./junction-run.ts";

type Variant = { key: string; name: string; who: string[]; over: Partial<Params>; signal?: Partial<Params["signal"]>; greens?: [number, number] };
const ALL = CONTESTANTS.map((c) => c.key);
const AMPELN = ["ampel", "ampelF", "ampelS", "ampelSF"];
const share = (r: number, g: number, l: number) => [0, 1, 2, 3].map(() => [r, g, l]);

const VARIANTS: Variant[] = [
  { key: "basis", name: "Grundeinstellung", who: ALL, over: {} },
  // Verkehr und Fahrer
  { key: "abb10", name: "weniger Abbieger: 10/80/10", who: ALL, over: { turns: share(0.1, 0.8, 0.1) } },
  { key: "abb30", name: "mehr Abbieger: 30/40/30", who: ALL, over: { turns: share(0.3, 0.4, 0.3) } },
  { key: "links0", name: "kein Linksabbieger: 25/75/0", who: ALL, over: { turns: share(0.25, 0.75, 0) } },
  { key: "v40", name: "Tempo 40 statt 50", who: ALL, over: { v0: 11.1 } },
  { key: "v60", name: "Tempo 60 statt 50", who: ALL, over: { v0: 16.7 } },
  { key: "traege", name: "traege Fahrer: mehr Abstand, weniger Gas", who: ALL, over: { headway: [1.2, 1.8], accel: [1.2, 1.8] } },
  { key: "flott", name: "flotte Fahrer: weniger Abstand, mehr Gas", who: ALL, over: { headway: [0.8, 1.1], accel: [2.0, 2.8] } },
  // Kreisverkehr
  { key: "kLuecke2", name: "Kreisverkehr: Fahrer nehmen kleinere Luecken (2,0 s)", who: ["kreis"], over: { tauRing: 2.0 } },
  { key: "kLuecke32", name: "Kreisverkehr: Fahrer warten auf groessere Luecken (3,2 s)", who: ["kreis"], over: { tauRing: 3.2 } },
  { key: "kBlinker", name: "Kreisverkehr: niemand blinkt beim Ausfahren", who: ["kreis"], over: { indicate: false } },
  { key: "kKlein", name: "Kreisverkehr: kleiner (Radius 12 m)", who: ["kreis"], over: { rRing: 12, rEntry: 12 } },
  { key: "kGross", name: "Kreisverkehr: groesser (Radius 20 m)", who: ["kreis"], over: { rRing: 20, rEntry: 20 } },
  // Stoppschild
  { key: "sKnapp", name: "Stoppschild: Fahrer fahren knapper los (1,0 s)", who: ["stopp"], over: { stopMargin: 1.0 } },
  { key: "sVorsicht", name: "Stoppschild: Fahrer warten laenger (2,0 s)", who: ["stopp"], over: { stopMargin: 2.0 } },
  { key: "sKeinPaar", name: "Stoppschild: niemand faehrt mit dem Gegenueber mit", who: ["stopp"], over: { pairShare: 0 } },
  { key: "sAllePaar", name: "Stoppschild: alle fahren mit dem Gegenueber mit", who: ["stopp"], over: { pairShare: 1 } },
  { key: "sHalt", name: "Stoppschild: jeder steht eine volle Sekunde", who: ["stopp"], over: { stopDwell: 1.0 } },
  // Ampel
  { key: "aKurz", name: "Ampel: kurzer Umlauf (15 s Gruen je Richtung)", who: AMPELN, over: {}, greens: [15, 15] },
  { key: "aLang", name: "Ampel: langer Umlauf (40 s Gruen je Richtung)", who: AMPELN, over: {}, greens: [40, 40] },
  { key: "aKeinRot", name: "Ampel: kein Rechtsabbiegen bei Rot", who: AMPELN, over: {}, signal: { rtor: false } },
  { key: "aLuecke2", name: "Ampel: Linksabbieger nehmen kleinere Luecken (2,0 s)", who: AMPELN, over: { tauLeft: 2.0 } },
  { key: "aLuecke36", name: "Ampel: Linksabbieger warten auf groessere Luecken (3,6 s)", who: AMPELN, over: { tauLeft: 3.6 } },
  { key: "aRaeum", name: "Ampel: laengere Zwischenzeit (4 s Gelb, 3 s alles Rot)", who: AMPELN, over: {}, signal: { yellow: 4, allRed: 3 } },
  { key: "aFuehler2", name: "Ampel mit Fuehlern: Gruen endet nach 2 s ohne Auto", who: ["ampelF", "ampelSF"], over: {}, signal: { passage: 2 } },
  { key: "aFuehler5", name: "Ampel mit Fuehlern: Gruen endet nach 5 s ohne Auto", who: ["ampelF", "ampelSF"], over: {}, signal: { passage: 5 } },
  { key: "aFuehlerNah", name: "Ampel mit Fuehlern: Fuehler erst 10 m vor der Haltelinie statt 50 m", who: ["ampelF", "ampelSF"], over: {}, signal: { detect: 10 } },
  { key: "aStreng", name: "Ampel mit Fuehlern, streng: Fuehler 10 m vor der Linie, 4 s Gelb, 3 s alles Rot", who: ["ampelF", "ampelSF"], over: {}, signal: { detect: 10, yellow: 4, allRed: 3 } },
  { key: "aSpur30", name: "Ampel: Linksabbiegespur nur 30 m", who: ["ampelS", "ampelSF"], over: { bay: 30 } },
  { key: "aSpur120", name: "Ampel: Linksabbiegespur 120 m", who: ["ampelS", "ampelSF"], over: { bay: 120 } },
];

const LEVELS = [100, 300, 450, 600]; // je Arm
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const dir = process.argv[2];

function params(v: Variant, conKey: string): Partial<Params> {
  const con = CONTESTANTS.find((c) => c.key === conKey)!;
  const base = con.over(v.greens ?? [25, 25]);
  const merged: Partial<Params> = { ...base, ...v.over };
  // Eine Variante der Spurlaenge gilt nur fuer Teilnehmer mit Spur.
  if (base.signal || v.signal) merged.signal = { ...DEFAULTS.signal, ...(base.signal ?? {}), ...(v.signal ?? {}) };
  return merged;
}

if (process.argv[3] === "tabelle") {
  const rows: Record<string, Record<string, number[]>> = {};
  for (let i = 0; i < 64; i++) {
    const f = `${dir}/teile/sens-${i}.json`;
    if (!existsSync(f)) continue;
    Object.assign(rows, JSON.parse(readFileSync(f, "utf8")));
  }
  writeFileSync(`${dir}/empfindlichkeit.json`, JSON.stringify(rows, null, 1));
  console.log("Empfindlichkeit. Je Teilnehmer: Verlust je Auto in s bei 400 / 1200 / 1800 / 2400 Autos pro Stunde, dahinter die Hoechstleistung je Arm (Autos/h bei Ueberlast).");
  for (const v of VARIANTS) {
    if (!rows[v.key]) continue;
    console.log("");
    console.log(v.name);
    for (const k of v.who) {
      const x = rows[v.key][k];
      const b = rows.basis?.[k];
      const basis = b && v.key !== "basis" ? `   (Grundeinstellung: ${b.slice(0, 4).map((n) => n.toFixed(1)).join(" / ")} | ${b[4].toFixed(0)})` : "";
      console.log(`   ${k.padEnd(8)} ${x.slice(0, 4).map((n) => n.toFixed(1).padStart(7)).join(" /")} | ${x[4].toFixed(0).padStart(4)}${basis}`);
    }
  }
} else {
  const seeds = Number(process.argv[3] ?? 4);
  const part = Number(process.argv[4] ?? 0);
  const of = Number(process.argv[5] ?? 1);
  mkdirSync(dir + "/teile", { recursive: true });
  const rows: Record<string, Record<string, number[]>> = {};
  VARIANTS.forEach((v, idx) => {
    if (idx % of !== part) return;
    rows[v.key] = {};
    for (const k of v.who) {
      const over = params(v, k);
      const out: number[] = [];
      for (const f of LEVELS) {
        const ds: number[] = [];
        for (let s = 1; s <= seeds; s++) {
          const r = run({ ...DEFAULTS, ...over, seed: s * 7919 + f * 4, phases: [{ until: 3600, perHour: [f, f, f, f] }] } as Params);
          if (r.contacts || r.unfinished) console.error(`ACHTUNG ${v.key} ${k} ${f}: Beruehrungen ${r.contacts}, haengen geblieben ${r.unfinished}`);
          ds.push(mean(r.cars.map((c) => c.delay)));
        }
        out.push(Math.round(mean(ds) * 10) / 10);
      }
      const caps: number[] = [];
      for (let s = 1; s <= Math.max(2, seeds / 2); s++) {
        const r = run({ ...DEFAULTS, ...over, seed: s * 131, phases: [{ until: 1800, perHour: [900, 900, 900, 900] }] } as Params);
        if (r.contacts || r.unfinished) console.error(`ACHTUNG ${v.key} ${k} Ueberlast: Beruehrungen ${r.contacts}, haengen geblieben ${r.unfinished}`);
        caps.push(mean(r.lineTimes.map((lt) => (lt.filter((t) => t >= 300 && t < 1800).length / 1500) * 3600)));
      }
      out.push(Math.round(mean(caps)));
      rows[v.key][k] = out;
      console.error(`${v.key} ${k}: ${out.join(" ")}`);
    }
  });
  writeFileSync(`${dir}/teile/sens-${part}.json`, JSON.stringify(rows));
}
