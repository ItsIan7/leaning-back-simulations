// Folge 5: alle Laeufe zur erzwungenen 50-%-Quote.
// Aufruf im Ordner video: node --no-warnings sims/forced-run.ts 100000 ../folgen/05-forced50/ergebnisse [sigma] [siegeJeLiga] [jitter] [rigNoise] [name]
// Schreibt <ordner>/<name>.json und <ordner>/<name>.txt (name: laeufe).
import { mkdirSync, writeFileSync } from "node:fs";
import { TIERS, TIER_SHARE, calibrate, makeLeague, tierBounds, tierWidth, type League, type Match, type Params, type Rig } from "../src/sims/ranked/model.ts";
import { binomRange, corrOf, makeBlocks, slopeOf } from "./forced-stats.ts";

const N = Number(process.argv[2] ?? 100000);
const OUT = process.argv[3] ?? "out/forced";
const SIGMA = Number(process.argv[4] ?? 250);
const STEPS = Number(process.argv[5] ?? 20);
const JITTER = Number(process.argv[6] ?? 30);
const RIGNOISE = Number(process.argv[7] ?? 0);
const NAME = process.argv[8] ?? "laeufe";
const BURN = 400;
const MARKS = [100, 300, 1000];
const BLOCK = 20;

const cal = calibrate(SIGMA, STEPS);
const base: Params = { n: N, sigma: SIGMA, k: cal.k, jitter: JITTER, rig: "ehrlich", streak: 3, rigNoise: RIGNOISE, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(0) + " s";
const mean = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
};
const quant = (a: ArrayLike<number>, q: number) => {
  const s = Float64Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

type Sys = { name: string; rig: Rig; tol: number };
const SYSTEMS: Sys[] = [
  { name: "ehrlich", rig: "ehrlich", tol: 5 },
  { name: "ausgleich (auf dem Papier gleich)", rig: "ausgleich", tol: 5 },
  { name: "ausgleich (ohne Papier-Grenze)", rig: "ausgleich", tol: 1e9 },
];

/** Liga je Spieler nach einem Wert (Wertung oder Koennen), mit den Anteilen der echten Ligen. */
function tiersOf(v: Float64Array) {
  const b = tierBounds(v);
  const out = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) {
    let t = 0;
    while (t < b.length && v[i] >= b[t]) t++;
    out[i] = t;
  }
  return out;
}

function rankMeaning(lg: League) {
  const a = tiersOf(lg.rating);
  const b = tiersOf(lg.skill);
  let same = 0;
  let off2 = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) same++;
    if (Math.abs(a[i] - b[i]) >= 2) off2++;
  }
  return { slope: slopeOf(lg.skill, lg.rating), corr: corrOf(lg.skill, lg.rating), sameTier: same / a.length, offByTwoTiers: off2 / a.length };
}

// ---------------------------------------------------------------- 1. Quote, Bloecke, Ausgeglichenheit je System
function longRun(sys: Sys) {
  const lg = makeLeague({ ...base, rig: sys.rig, tol: sys.tol });
  // Das ehrliche System schwingt erst ein. Das System "ausgleich" hat kein Gleichgewicht (siehe meaning);
  // es startet aus demselben Anfangszustand, in dem die Wertung das Koennen noch abbildet.
  const burn = sys.rig === "ehrlich" ? BURN : 0;
  for (let r = 0; r < burn; r++) lg.playRound();
  const wins = new Int32Array(N);
  const blocks = makeBlocks(N, BLOCK);
  const bal = { matches: 0, off: 0, ge55: 0, ge60: 0, ge70: 0, ge80: 0, lost30: 0, playerGames: 0 };
  const meaning: { games: number; slope: number; corr: number; sameTier: number; offByTwoTiers: number }[] = [{ games: 0, ...rankMeaning(lg) }];
  const quota: Record<number, unknown> = {};
  const onMatch = (m: Match) => {
    bal.matches++;
    const hi = Math.max(m.pA, 1 - m.pA);
    bal.off += hi - 0.5;
    if (hi >= 0.55) bal.ge55++;
    if (hi >= 0.6) bal.ge60++;
    if (hi >= 0.7) bal.ge70++;
    if (hi >= 0.8) bal.ge80++;
    for (let j = 0; j < 10; j++) {
      const won = j < 5 ? m.wonA : !m.wonA;
      const id = m.ids[j];
      if (won) wins[id]++;
      blocks.add(id, won);
    }
  };
  const last = MARKS[MARKS.length - 1];
  for (let r = 1; r <= last; r++) {
    lg.playRound(onMatch);
    if (MARKS.includes(r)) {
      const lo = Math.ceil(0.45 * r - 1e-9);
      const hi = Math.floor(0.55 * r + 1e-9);
      let inside = 0;
      let below = 0;
      let above = 0;
      for (let i = 0; i < N; i++) {
        if (wins[i] < lo) below++;
        else if (wins[i] > hi) above++;
        else inside++;
      }
      const wr = Float64Array.from(wins, (w) => w / r);
      quota[r] = { games: r, between45and55: inside / N, below45: below / N, above55: above / N, coin: binomRange(r, lo, hi), p1: quant(wr, 0.01), p5: quant(wr, 0.05), p95: quant(wr, 0.95), p99: quant(wr, 0.99), min: quant(wr, 0), max: quant(wr, 1) };
      meaning.push({ games: r, ...rankMeaning(lg) });
    }
  }
  console.log(`   ${sys.name}: Quote und Bloecke fertig (${secs()})`);
  return {
    system: sys.name,
    burn,
    quota,
    blocks: blocks.table(),
    balance: { meanOff: bal.off / bal.matches, atLeast55: bal.ge55 / bal.matches, atLeast60: bal.ge60 / bal.matches, atLeast70: bal.ge70 / bal.matches, atLeast80: bal.ge80 / bal.matches },
    meaning,
  };
}

// ---------------------------------------------------------------- 2. Zu tief eingestuft: kommt der Spieler noch hoch?
const CLIMB_MAX = 1000;
const CLIMB_N = 1000;
const CLIMB_MARKS = [100, 200, 400, 1000];
function climb(sys: Sys) {
  const lg = makeLeague({ ...base, rig: sys.rig, tol: sys.tol, seed: 4711 });
  const burn = sys.rig === "ehrlich" ? BURN : 0;
  for (let r = 0; r < burn; r++) lg.playRound();
  const bounds = tierBounds(lg.rating);
  const u = tierWidth(bounds);
  const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => lg.rating[a] - lg.rating[b]);
  const total = TIER_SHARE.reduce((a, b) => a + b, 0);
  const cut = (tierIndex: number) => Math.floor((TIER_SHARE.slice(0, tierIndex).reduce((a, b) => a + b, 0) / total) * N);
  const pool = order.slice(cut(2), cut(5)); // Silver bis Platinum
  const taken = new Set<number>();
  const cs: { id: number; wins100: number; arrived: number; gap: number[] }[] = [];
  while (cs.length < CLIMB_N) {
    const id = pool[Math.floor(lg.rnd() * pool.length)];
    if (taken.has(id)) continue;
    taken.add(id);
    lg.rating[id] = lg.skill[id] - u; // eine ganze Liga unter dem Koennen
    cs.push({ id, wins100: 0, arrived: -1, gap: [] });
  }
  const isC = new Int32Array(N).fill(-1);
  cs.forEach((c, i) => (isC[c.id] = i));
  let matesMinusFoes = 0;
  let cGames = 0;
  let chance = 0;
  for (let r = 1; r <= CLIMB_MAX; r++) {
    lg.playRound((m) => {
      if (r > 100) return;
      let sA = 0;
      let sB = 0;
      for (let j = 0; j < 10; j++) {
        if (j < 5) sA += m.skill[j];
        else sB += m.skill[j];
      }
      for (let j = 0; j < 10; j++) {
        const ci = isC[m.ids[j]];
        if (ci < 0) continue;
        const inA = j < 5;
        if (inA ? m.wonA : !m.wonA) cs[ci].wins100++;
        cGames++;
        chance += inA ? m.pA : 1 - m.pA;
        matesMinusFoes += ((inA ? sA : sB) - m.skill[j]) / 4 - (inA ? sB : sA) / 5;
      }
    });
    for (const c of cs) {
      const gap = lg.skill[c.id] - lg.rating[c.id];
      if (c.arrived < 0 && gap <= u / 8) c.arrived = r;
      if (CLIMB_MARKS.includes(r)) c.gap.push(gap / u);
    }
  }
  console.log(`   ${sys.name}: Aufstieg fertig (${secs()})`);
  const arr = Float64Array.from(cs, (c) => (c.arrived < 0 ? CLIMB_MAX + 1 : c.arrived));
  return {
    system: sys.name,
    players: cs.length,
    tierWidth: u,
    winsFirst100: mean(cs.map((c) => c.wins100)),
    chanceFirst100: chance / cGames,
    matesMinusFoesFirst100: matesMinusFoes / cGames, // wahres Koennen, Mitspieler minus Gegner, in Punkten
    reachedWithin: CLIMB_MARKS.map((g) => ({ games: g, share: mean(Array.from(arr, (x) => (x <= g ? 1 : 0))) })),
    gamesMedian: quant(arr, 0.5) > CLIMB_MAX ? null : quant(arr, 0.5),
    gapLeftTiers: CLIMB_MARKS.map((g, i) => ({ games: g, mean: mean(cs.map((c) => c.gap[i])), median: quant(cs.map((c) => c.gap[i]), 0.5) })),
  };
}

console.log(`Folge 5, ${N} Spieler, Streuung ${SIGMA}, ${STEPS} Siege je Liga, Suche ${JITTER}, Wissen des Systems ungenau um ${RIGNOISE}.`);
const systems = SYSTEMS.map(longRun);
const climbs = SYSTEMS.map(climb);
const result = { params: { ...base, stepsPerTier: STEPS, burn: BURN, block: BLOCK, tiers: TIERS }, systems, climbs };
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/${NAME}.json`, JSON.stringify(result, null, 1));

// ---------------------------------------------------------------- Text
const pct = (x: number, d = 1) => (100 * x).toFixed(d) + " %";
const L: string[] = [];
L.push(`Folge 5: Laeufe zur erzwungenen 50-%-Quote. ${N} Spieler, Streuung des Koennens ${SIGMA}, ${STEPS} Siege je Liga, Zufall bei der Suche ${JITTER}, Wissen des Systems ungenau um ${RIGNOISE} Punkte, Startwert 2026 (Aufstieg 4711).`);
L.push("");
for (const s of systems) {
  L.push(`== ${s.system} (Einschwingen ${s.burn} Runden)`);
  L.push("   Siegquote zwischen 45 und 55 %:");
  for (const g of MARKS) {
    const q = s.quota[g] as { between45and55: number; below45: number; above55: number; coin: number; p1: number; p99: number; min: number; max: number };
    L.push(`     nach ${String(g).padStart(4)} Spielen: ${pct(q.between45and55)} der Spieler (darunter ${pct(q.below45)}, darueber ${pct(q.above55)}); reine Muenze: ${pct(q.coin)}; 1 % der Spieler unter ${pct(q.p1)}, 1 % ueber ${pct(q.p99)}; niedrigste ${pct(q.min)}, hoechste ${pct(q.max)}`);
  }
  L.push(`   Nach einem Block aus ${BLOCK} Spielen, Siege im naechsten Block (Faelle):`);
  for (const w of [6, 8, 10, 12, 13, 14, 15, 16]) {
    const b = s.blocks[w];
    L.push(`     nach ${String(w).padStart(2)} von ${BLOCK}: ${b.next.toFixed(2)} Siege im Mittel; hoechstens 8 Siege in ${pct(b.nextAtMost40)}, mindestens 12 in ${pct(b.nextAtLeast60)} der Faelle (${b.pairs} Faelle)`);
  }
  const hi = s.blocks.filter((b) => b.wins >= 14 && b.pairs > 0);
  const hp = hi.reduce((a, b) => a + b.pairs, 0);
  L.push(`     nach mindestens 14 von ${BLOCK}: ${(hi.reduce((a, b) => a + b.next * b.pairs, 0) / hp).toFixed(2)} Siege im Mittel (${hp} Faelle)`);
  L.push(`   Wahre Siegchance des staerkeren Teams: im Mittel ${pct(0.5 + s.balance.meanOff)}; mindestens 55 % in ${pct(s.balance.atLeast55)}, mindestens 60 % in ${pct(s.balance.atLeast60)}, mindestens 70 % in ${pct(s.balance.atLeast70, 2)}, mindestens 80 % in ${pct(s.balance.atLeast80, 3)} der Spiele`);
  L.push("   Was der Rang noch ueber das Koennen sagt:");
  for (const m of s.meaning) L.push(`     nach ${String(m.games).padStart(4)} Spielen: Steigung ${m.slope.toFixed(3)}, Korrelation ${m.corr.toFixed(3)}, in der richtigen Liga ${pct(m.sameTier)}, zwei Ligen oder mehr daneben ${pct(m.offByTwoTiers, 2)}`);
  L.push("");
}
L.push(`== Eine ganze Liga zu tief eingestuft (${CLIMB_N} Spieler aus Silver bis Platinum)`);
for (const c of climbs) {
  L.push(`   ${c.system}: Liga ${c.tierWidth.toFixed(0)} Punkte breit`);
  L.push(`     erste 100 Spiele: ${c.winsFirst100.toFixed(1)} Siege (wahre Siegchance im Mittel ${pct(c.chanceFirst100)}); Mitspieler minus Gegner im wahren Koennen ${c.matesMinusFoesFirst100.toFixed(1)} Punkte`);
  L.push(`     Abstand zum echten Rang in Ligen (Mittel / Median): ${c.gapLeftTiers.map((g) => `nach ${g.games}: ${g.mean.toFixed(2)} / ${g.median.toFixed(2)}`).join("; ")}`);
  L.push(`     einmal am echten Rang angekommen (bis auf eine halbe Division): ${c.reachedWithin.map((g) => `bis ${g.games}: ${pct(g.share)}`).join("; ")}; Median ${c.gamesMedian ?? "ueber " + CLIMB_MAX} Spiele`);
}
writeFileSync(`${OUT}/${NAME}.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
console.log(`fertig (${secs()})`);
