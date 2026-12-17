// Folge 4: Empfindlichkeit. Je Zeile ist eine Annahme anders als im Hauptlauf; alles andere bleibt.
// Aufruf im Ordner video: node --no-warnings sims/ranked-sens.ts ../folgen/04-ranked/ergebnisse [sigma] [stepsPerTier]
// Schreibt <ordner>/empfindlichkeit.json und <ordner>/empfindlichkeit.txt.
import { mkdirSync, writeFileSync } from "node:fs";
import { RIGS, calibrate, exactRun, expected, makeLeague, tierBounds, tierWidth, type Params, type Rig } from "../src/sims/ranked/model.ts";
import { alarm, makeTracker, playerStats, share, type Snapshot } from "./ranked-stats.ts";

const OUT = process.argv[2] ?? "out/ranked";
const SIGMA = Number(process.argv[3] ?? 250);
const STEPS = Number(process.argv[4] ?? 20);
const N = 20000;
const BURN = 400;
const t0 = Date.now();

type Vary = { name: string; sigma?: number; steps?: number; jitter?: number; streak?: number; tol?: number; rigNoise?: number; seed?: number };
const VARY: Vary[] = [
  { name: "Hauptlauf" },
  { name: "anderer Zufall (Startwert 7)", seed: 7 },
  { name: "anderer Zufall (Startwert 8)", seed: 8 },
  { name: "Koennen enger (150)", sigma: 150 },
  { name: "Koennen weiter (400)", sigma: 400 },
  { name: "12 Siege je Liga (groessere Schritte)", steps: 12 },
  { name: "30 Siege je Liga (kleinere Schritte)", steps: 30 },
  { name: "Lobby enger (10)", jitter: 10 },
  { name: "Lobby weiter (60)", jitter: 60 },
  { name: "Eingriff ab Serie 2", streak: 2 },
  { name: "Eingriff ab Serie 5", streak: 5 },
  { name: "Papier genau gleich (tol 0)", tol: 0 },
  { name: "Papier lockerer (tol 20)", tol: 20 },
  { name: "Papier egal (tol 60)", tol: 60 },
  { name: "System kennt Koennen ungenau (50)", rigNoise: 50 },
  { name: "System kennt Koennen ungenau (150)", rigNoise: 150 },
];

function bestAlarm(h: Snapshot, r: Snapshot) {
  const a = playerStats(h);
  const b = playerStats(r);
  const all = [alarm(a.afterWins, b.afterWins, "low"), alarm(a.afterWins, b.afterWins, "high"), alarm(a.afterLosses, b.afterLosses, "low"), alarm(a.afterLosses, b.afterLosses, "high"), alarm(a.cont, b.cont, "low"), alarm(a.cont, b.cont, "high"), alarm(a.repeat, b.repeat, "low"), alarm(a.repeat, b.repeat, "high"), alarm(a.maxL, b.maxL, "high")];
  let bi = 0;
  for (let i = 1; i < all.length; i++) if (all[i].detected - all[i].falseAlarm > all[bi].detected - all[bi].falseAlarm) bi = i;
  return all[bi];
}

const rows = VARY.map((v) => {
  const sigma = v.sigma ?? SIGMA;
  const cal = calibrate(sigma, v.steps ?? STEPS);
  const base: Params = { n: N, sigma, k: cal.k, jitter: v.jitter ?? 30, rig: "ehrlich", streak: v.streak ?? 3, rigNoise: v.rigNoise ?? 0, tol: v.tol ?? 5, force: 0, initErr: cal.err, anchor: true, seed: v.seed ?? 2026 };
  const runs = RIGS.map((rig: Rig) => {
    const lg = makeLeague({ ...base, rig });
    for (let r = 0; r < BURN; r++) lg.playRound();
    const tr = makeTracker(N, [100, 200]);
    for (let r = 0; r < 200; r++) lg.playRound(tr.onMatch);
    return { lg, tr };
  });
  const h = runs[0];
  const bounds = tierBounds(h.lg.rating);
  const u = tierWidth(bounds);
  // Koennen im Schnitt der Spieler, die in Silver bzw. Gold stehen
  let sSum = 0;
  let sN = 0;
  let gSum = 0;
  let gN = 0;
  for (let i = 0; i < N; i++) {
    const r = h.lg.rating[i];
    if (r >= bounds[1] && r < bounds[2]) {
      sSum += h.lg.skill[i];
      sN++;
    } else if (r >= bounds[2] && r < bounds[3]) {
      gSum += h.lg.skill[i];
      gN++;
    }
  }
  const gap = gSum / gN - sSum / sN;
  const after3 = h.tr.afterTable()[2];
  const row = {
    name: v.name,
    k: cal.k,
    tier: u,
    streak7: share(h.tr.snaps[0].maxL, (x) => x >= 7),
    streak10: share(h.tr.snaps[0].maxL, (x) => x >= 10),
    after3Losses: after3.afterLosses,
    after3Wins: after3.afterWins,
    carryGap: gap,
    carry: expected(gap / 5),
    lossMates: h.tr.g.mfSkill[2] / h.tr.g.mfCount[2] / (u / 4),
    topLower: h.tr.g.topMatesLower / h.tr.g.top,
    rigs: runs.slice(1).map((r, i) => {
      const g = r.tr.g;
      const b = bestAlarm(h.tr.snaps[1], r.tr.snaps[1]);
      return { rig: RIGS[i + 1], hurtChance: g.byWp[0] / g.byW[0], streak7: share(r.tr.snaps[0].maxL, (x) => x >= 7), detected: b.detected, falseAlarm: b.falseAlarm };
    }),
  };
  console.log(`   ${v.name} fertig (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return row;
});

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/empfindlichkeit.json`, JSON.stringify({ n: N, sigma: SIGMA, steps: STEPS, burn: BURN, rows }, null, 1));
const pct = (x: number, d = 1) => (100 * x).toFixed(d) + " %";
const L: string[] = [];
L.push(`Folge 4, Empfindlichkeit. ${N} Spieler, ${BURN} Runden Einschwingen, 200 Runden gezaehlt. Je Zeile ist eine Annahme anders als im Hauptlauf.`);
L.push(`Muenzwurf, genau: 7 Niederlagen in Folge in 100 Spielen ${pct(exactRun(100, 7, 0.5))}, 10 in Folge ${pct(exactRun(100, 10, 0.5))}.`);
L.push("");
L.push("EHRLICHES SYSTEM");
L.push("   Annahme                               | 7+ in 100 | 10+ in 100 | Siegquote nach 3+ Niederlagen | nach 3+ Siegen | Gold in Silver gewinnt | bei Niederlagen: Mitspieler minus Gegner (Divisionen) | Bester der Lobby hat schwaechere Mitspieler");
for (const r of rows) L.push(`   ${r.name.padEnd(37)} | ${pct(r.streak7).padStart(9)} | ${pct(r.streak10).padStart(10)} | ${pct(r.after3Losses, 2).padStart(8)} | ${pct(r.after3Wins, 2).padStart(8)} | ${pct(r.carry).padStart(7)} | ${r.lossMates.toFixed(2).padStart(6)} | ${pct(r.topLower)}`);
L.push("");
L.push("GEZINKTE SYSTEME: wahre Siegchance in gebremsten Spielen | 7+ Niederlagen in Folge in 100 Spielen | Anteil der Spieler, die es an 200 eigenen Spielen erkennen (Fehlalarm im ehrlichen System)");
L.push("   Annahme                               | bremse                              | fuenfzig                            | verlierer");
for (const r of rows) L.push(`   ${r.name.padEnd(37)} | ${r.rigs.map((g) => `${pct(g.hurtChance)}, ${pct(g.streak7)}, ${pct(g.detected)} (${pct(g.falseAlarm)})`.padEnd(35)).join(" | ")}`);
L.push("");
L.push(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
writeFileSync(`${OUT}/empfindlichkeit.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
