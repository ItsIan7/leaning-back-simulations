// Folge 4: zwei Zusatzmessungen fuer das Skript (11.12.2026). Das Modell ist unveraendert.
// Aufruf im Ordner video: node --no-warnings sims/ranked-zusatz.ts 40000 ../folgen/04-ranked/ergebnisse
// Schreibt <ordner>/zusatz.json und <ordner>/zusatz.txt.
//
// 1. "Ich gewinne drei, dann verliere ich drei": Wie oft sind die naechsten drei Spiele nach einer
//    Siegesserie (3+) alle verloren, je System?
// 2. Haelt ein gezinktes System jemanden im Rang fest? Je System 1.000 Spieler, die eine Liga zu
//    tief stehen: Siegquote in den ersten 100 Spielen und Rueckstand danach.
import { mkdirSync, writeFileSync } from "node:fs";
import { calibrate, makeLeague, tierBounds, tierWidth, type Params, type Rig } from "../src/sims/ranked/model.ts";
import { quantile } from "./ranked-stats.ts";

const N = Number(process.argv[2] ?? 40000);
const OUT = process.argv[3] ?? "out/ranked";
const SIGMA = 250;
const BURN = 400;
const R = 200;
const CLIMB_N = 1000;
const CLIMB_MAX = 800;
const cal = calibrate(SIGMA, 20);
const base: Params = { n: N, sigma: SIGMA, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const t0 = Date.now();
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

const CASES: { name: string; rig: Rig; force: number }[] = [
  { name: "ehrlich", rig: "ehrlich", force: 0 },
  { name: "bremse", rig: "bremse", force: 0 },
  { name: "bremse hart (150)", rig: "bremse", force: 150 },
  { name: "fuenfzig", rig: "fuenfzig", force: 0 },
  { name: "verlierer", rig: "verlierer", force: 0 },
];

const out: any[] = [];
for (const c of CASES) {
  const lg = makeLeague({ ...base, rig: c.rig, force: c.force });
  for (let r = 0; r < BURN; r++) lg.playRound();

  // ---- 1. Spielfolgen je Spieler
  const start = Int32Array.from(lg.streak);
  const res = new Uint8Array(N * R);
  for (let r = 0; r < R; r++) {
    lg.playRound((m) => {
      for (let j = 0; j < 10; j++) res[m.ids[j] * R + r] = (j < 5 ? m.wonA : !m.wonA) ? 1 : 0;
    });
  }
  let momW = 0; // Momente: 3+ Siege in Folge, und noch drei Spiele uebrig
  let momWL = 0; // naechstes Spiel verloren
  let momWLLL = 0; // naechste drei alle verloren
  let any = 0;
  let anyLLL = 0;
  let momL = 0;
  let momLW = 0;
  for (let i = 0; i < N; i++) {
    let s = start[i];
    for (let t = 0; t + 3 <= R; t++) {
      const a = res[i * R + t];
      const b = res[i * R + t + 1];
      const d = res[i * R + t + 2];
      any++;
      if (!a && !b && !d) anyLLL++;
      if (s >= 3) {
        momW++;
        if (!a) momWL++;
        if (!a && !b && !d) momWLLL++;
      }
      if (s <= -3) {
        momL++;
        if (a) momLW++;
      }
      s = a ? (s > 0 ? s + 1 : 1) : s < 0 ? s - 1 : -1;
    }
  }

  // ---- 2. Eine Liga zu tief
  const bounds = tierBounds(lg.rating);
  const u = tierWidth(bounds);
  const ids: number[] = [];
  const taken = new Set<number>();
  while (ids.length < CLIMB_N) {
    const id = Math.floor(lg.rnd() * N);
    if (taken.has(id) || lg.rating[id] < bounds[1] || lg.rating[id] >= bounds[4]) continue; // Silver bis Platinum
    taken.add(id);
    ids.push(id);
  }
  const idx = new Int32Array(N).fill(-1);
  ids.forEach((id, i) => (idx[id] = i));
  for (const id of ids) {
    lg.rating[id] = lg.skill[id] - u;
    lg.streak[id] = 0;
  }
  const wins100 = new Float64Array(CLIMB_N);
  const hurt100 = new Float64Array(CLIMB_N);
  const gap100 = new Float64Array(CLIMB_N);
  const gap200 = new Float64Array(CLIMB_N);
  const arrived = new Float64Array(CLIMB_N).fill(CLIMB_MAX + 1);
  for (let r = 1; r <= CLIMB_MAX; r++) {
    lg.playRound((m) => {
      if (r > 100) return;
      for (let j = 0; j < 10; j++) {
        const ci = idx[m.ids[j]];
        if (ci < 0) continue;
        if (j < 5 ? m.wonA : !m.wonA) wins100[ci]++;
        if (m.weight[j] < 0) hurt100[ci]++;
      }
    });
    for (let i = 0; i < CLIMB_N; i++) {
      const gap = lg.skill[ids[i]] - lg.rating[ids[i]];
      if (r === 100) gap100[i] = gap / u;
      if (r === 200) gap200[i] = gap / u;
      if (arrived[i] > CLIMB_MAX && gap <= u / 8) arrived[i] = r;
    }
  }
  const row = {
    name: c.name,
    afterWins: { moments: momW / N, lostNext: momWL / momW, lostNextThree: momWLLL / momW },
    anyThreeLost: anyLLL / any,
    afterLosses: { moments: momL / N, wonNext: momLW / momL },
    climb: {
      tierPoints: u,
      wins100: mean(Array.from(wins100)),
      hurtGames100: mean(Array.from(hurt100)),
      gapAfter100: mean(Array.from(gap100)),
      gapAfter200: mean(Array.from(gap200)),
      gamesMedian: quantile(arrived, 0.5),
      gamesP90: quantile(arrived, 0.9),
    },
  };
  out.push(row);
  console.log(`${c.name} fertig (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}

const pct = (x: number, d = 1) => (x * 100).toFixed(d) + " %";
const L: string[] = [];
L.push(`Folge 4, Zusatzmessungen. ${N} Spieler, Streuung des Koennens ${SIGMA}, ${BURN} Runden Einschwingen. Modell unveraendert.`);
L.push("");
L.push(`1. NACH EINER SIEGESSERIE (3 oder mehr Siege in Folge), ${R} Spiele je Spieler`);
L.push("   System            | solche Momente je Spieler | naechstes Spiel verloren | naechste drei alle verloren | zum Vergleich: drei Niederlagen in Folge ab irgendeinem Spiel");
for (const r of out) L.push(`   ${r.name.padEnd(17)} | ${r.afterWins.moments.toFixed(1).padStart(5)} | ${pct(r.afterWins.lostNext)} | ${pct(r.afterWins.lostNextThree)} (1 von ${(1 / r.afterWins.lostNextThree).toFixed(1)}) | ${pct(r.anyThreeLost)}`);
L.push("");
L.push(`2. EINE LIGA ZU TIEF (je ${CLIMB_N} Spieler aus Silver bis Platinum, Wertung auf Koennen minus eine Liga gesetzt)`);
L.push("   System            | Siege in den ersten 100 Spielen | davon gebremste Spiele | Rueckstand nach 100 Spielen (Ligen) | nach 200 Spielen | Spiele bis zur Ankunft: Median, 90 %");
for (const r of out) L.push(`   ${r.name.padEnd(17)} | ${r.climb.wins100.toFixed(1)} | ${r.climb.hurtGames100.toFixed(1)} | ${r.climb.gapAfter100.toFixed(2)} | ${r.climb.gapAfter200.toFixed(2)} | ${r.climb.gamesMedian}, ${r.climb.gamesP90}`);
L.push("   Angekommen heisst: Wertung hoechstens eine halbe Division unter dem Koennen.");
L.push("");
L.push(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/zusatz.json`, JSON.stringify({ params: { ...base, burn: BURN, rounds: R }, cases: out }, null, 1));
writeFileSync(`${OUT}/zusatz.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
