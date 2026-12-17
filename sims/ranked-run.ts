// Folge 4: alle Laeufe.
// Aufruf im Ordner video: node --no-warnings sims/ranked-run.ts 100000 ../folgen/04-ranked/ergebnisse [sigma] [siegeJeLiga]
// Schreibt <ordner>/laeufe.json und <ordner>/laeufe.txt.
import { mkdirSync, writeFileSync } from "node:fs";
import { RIGS, SPLITS, TIERS, calibrate, exactRun, expected, makeLeague, pickSplit, tierBounds, tierWidth, type League, type Params, type Rig } from "../src/sims/ranked/model.ts";
import { alarm, makeTracker, playerStats, quantile, share, type Snapshot } from "./ranked-stats.ts";

const N = Number(process.argv[2] ?? 100000);
const OUT = process.argv[3] ?? "out/ranked";
const SIGMA = Number(process.argv[4] ?? 250);
const STEPS = Number(process.argv[5] ?? 20); // Siege am Stueck fuer eine ganze Liga (League of Legends: 400 LP je Liga, rund 20 LP je Sieg)
const BURN = 400;
const N_LONG = 20000;
const LONG = [100, 200, 500, 1000, 2000];
const FORCES = [0, 25, 50, 100, 150];

const cal = calibrate(SIGMA, STEPS);
const base: Params = { n: N, sigma: SIGMA, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(0) + " s";

function fit(lg: League) {
  const n = lg.skill.length;
  let ms = 0;
  let mr = 0;
  for (let i = 0; i < n; i++) {
    ms += lg.skill[i];
    mr += lg.rating[i];
  }
  ms /= n;
  mr /= n;
  let css = 0;
  let crs = 0;
  let crr = 0;
  for (let i = 0; i < n; i++) {
    const a = lg.skill[i] - ms;
    const b = lg.rating[i] - mr;
    css += a * a;
    crs += a * b;
    crr += b * b;
  }
  const slope = crs / css;
  return { slope, rest: Math.sqrt((crr - slope * slope * css) / n), sd: Math.sqrt(crr / n) };
}

function streakShares(s: Snapshot) {
  return {
    games: s.games,
    loss: Object.fromEntries([5, 7, 10].map((len) => [len, share(s.maxL, (x) => x >= len)])),
    win: Object.fromEntries([5, 7, 10].map((len) => [len, share(s.maxW, (x) => x >= len)])),
    coin: Object.fromEntries([5, 7, 10].map((len) => [len, exactRun(s.games, len, 0.5)])),
    longestLoss: { median: quantile(s.maxL, 0.5), p90: quantile(s.maxL, 0.9), p99: quantile(s.maxL, 0.99), max: quantile(s.maxL, 1) },
  };
}

function runRig(rig: Rig, n: number, checkpoints: number[], seed: number, force = 0) {
  const lg = makeLeague({ ...base, n, rig, seed, force });
  for (let r = 0; r < BURN; r++) lg.playRound();
  const tr = makeTracker(n, checkpoints);
  const last = checkpoints[checkpoints.length - 1];
  for (let r = 0; r < last; r++) lg.playRound(tr.onMatch);
  return { lg, tr };
}

function summary(rig: Rig, lg: League, tr: ReturnType<typeof makeTracker>, u: number) {
  const g = tr.g;
  const s100 = tr.snaps.find((s) => s.games === 100)!;
  const s200 = tr.snaps.find((s) => s.games === 200)!;
  const wr100 = Float64Array.from(s100.wins, (w) => w / 100);
  const div = u / 4;
  return {
    rig,
    fit: fit(lg),
    streaks100: streakShares(s100),
    streaks200: streakShares(s200),
    after: tr.afterTable(),
    intent: {
      hurtShare: g.byW[0] / g.playerGames,
      hurtChance: g.byW[0] ? g.byWp[0] / g.byW[0] : null,
      hurtWon: g.byW[0] ? g.byWwins[0] / g.byW[0] : null,
      hurtMatesMinusFoes: g.byW[0] ? g.byWmf[0] / g.byW[0] : null,
      helpedShare: g.byW[2] / g.playerGames,
      helpedChance: g.byW[2] ? g.byWp[2] / g.byW[2] : null,
      helpedWon: g.byW[2] ? g.byWwins[2] / g.byW[2] : null,
      restChance: g.byWp[1] / g.byW[1],
    },
    mates: {
      // Mitspieler minus Gegner, wahres Koennen im Schnitt, in Punkten
      all: g.mfSkill[0] / g.mfCount[0],
      wins: g.mfSkill[1] / g.mfCount[1],
      losses: g.mfSkill[2] / g.mfCount[2],
      ratingAll: g.mfRating[0] / g.mfCount[0],
      topMatesLowerOnPaper: g.topMatesLower / g.top,
      topMatesLowerInTruth: g.topMatesLowerSkill / g.top,
    },
    balance: {
      paperOff: g.paperAbs / g.matches,
      trueOff: g.trueAbs / g.matches,
      true4555: g.true4555 / g.matches,
      true4060: g.true4060 / g.matches,
      lobbySpread: g.lobbySpread / g.matches,
    },
    swing200: { medianDivisions: quantile(s200.swing, 0.5) / div, p90Divisions: quantile(s200.swing, 0.9) / div, p10Divisions: quantile(s200.swing, 0.1) / div },
    winrate100: { p5: quantile(wr100, 0.05), p95: quantile(wr100, 0.95), atMost40: share(wr100, (x) => x <= 0.4), atLeast60: share(wr100, (x) => x >= 0.6) },
  };
}

function detection(honest: Snapshot, rigged: Snapshot) {
  const h = playerStats(honest);
  const r = playerStats(rigged);
  return {
    games: honest.games,
    afterWinsLow: alarm(h.afterWins, r.afterWins, "low"),
    afterWinsHigh: alarm(h.afterWins, r.afterWins, "high"),
    afterLossesLow: alarm(h.afterLosses, r.afterLosses, "low"),
    afterLossesHigh: alarm(h.afterLosses, r.afterLosses, "high"),
    contLow: alarm(h.cont, r.cont, "low"),
    contHigh: alarm(h.cont, r.cont, "high"),
    repeatLow: alarm(h.repeat, r.repeat, "low"),
    repeatHigh: alarm(h.repeat, r.repeat, "high"),
    longestLossHigh: alarm(h.maxL, r.maxL, "high"),
    pooledAfterWins: { honest: sum(honest.aWw) / sum(honest.aWg), rigged: sum(rigged.aWw) / sum(rigged.aWg) },
    pooledAfterLosses: { honest: sum(honest.aLw) / sum(honest.aLg), rigged: sum(rigged.aLw) / sum(rigged.aLg) },
    gamesAfterWins: { honest: mean(honest.aWg), rigged: mean(rigged.aWg) },
    gamesAfterLosses: { honest: mean(honest.aLg), rigged: mean(rigged.aLg) },
    gamesAfterStreak: { honest: mean(honest.aWg) + mean(honest.aLg), rigged: mean(rigged.aWg) + mean(rigged.aLg) },
  };
}
const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
};
const mean = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
};
const best = (d: ReturnType<typeof detection>) => {
  const all = [d.afterWinsLow, d.afterWinsHigh, d.afterLossesLow, d.afterLossesHigh, d.contLow, d.contHigh, d.repeatLow, d.repeatHigh, d.longestLossHigh];
  const names = ["Siegquote nach 3 Siegen (tief)", "Siegquote nach 3 Siegen (hoch)", "Siegquote nach 3 Niederlagen (tief)", "Siegquote nach 3 Niederlagen (hoch)", "Serie geht weiter (selten)", "Serie geht weiter (oft)", "gleiches Ergebnis wie davor (selten)", "gleiches Ergebnis wie davor (oft)", "laengste Niederlagenserie"];
  let bi = 0;
  for (let i = 1; i < all.length; i++) if (all[i].detected - all[i].falseAlarm > all[bi].detected - all[bi].falseAlarm) bi = i;
  return { name: names[bi], ...all[bi] };
};

// ---------------------------------------------------------------- 1. Vier Systeme, je Spieler 200 Spiele
console.log(`Grundwerte: ${N} Spieler, Streuung Koennen ${SIGMA}, k ${cal.k.toFixed(2)}, Streuung Wertung minus Koennen ${cal.err.toFixed(1)}`);
const main = RIGS.map((rig) => {
  const r = runRig(rig, N, [100, 200], base.seed);
  console.log(`   ${rig} fertig (${secs()})`);
  return r;
});
const honest = main[0];
const bounds = tierBounds(honest.lg.rating);
const u = tierWidth(bounds);
const summaries = main.map((r, i) => summary(RIGS[i], r.lg, r.tr, u));
const detect200 = main.slice(1).map((r, i) => ({ rig: RIGS[i + 1], at100: detection(honest.tr.snaps[0], r.tr.snaps[0]), at200: detection(honest.tr.snaps[1], r.tr.snaps[1]) }));

// ---------------------------------------------------------------- 2. Lange Fenster: Ab wie vielen Spielen merkt es ein Einzelner?
const long = RIGS.map((rig) => {
  const r = runRig(rig, N_LONG, LONG, base.seed + 1);
  console.log(`   lang ${rig} fertig (${secs()})`);
  return r;
});
const detectLong = long.slice(1).map((r, i) => ({ rig: RIGS[i + 1], windows: LONG.map((_, w) => detection(long[0].tr.snaps[w], r.tr.snaps[w])) }));

// ---------------------------------------------------------------- 2b. Haerteregler: Wie hart muss ein System zinken, damit es ein Einzelner merkt?
const hSnap100 = long[0].tr.snaps[0];
const hSnap200 = long[0].tr.snaps[1];
const strength: { rig: Rig; force: number; hurtChance: number; hurtShare: number; streak7: number; streak10: number; afterWins: number; afterLosses: number; at100: ReturnType<typeof best>; at200: ReturnType<typeof best> }[] = [];
for (const rig of ["bremse", "verlierer"] as Rig[]) {
  for (const force of FORCES) {
    const r = force === 0 ? long[RIGS.indexOf(rig)] : runRig(rig, N_LONG, [100, 200], base.seed + 1, force);
    const g = r.tr.g;
    const s100 = r.tr.snaps[0];
    const s200 = r.tr.snaps[1];
    const d200 = detection(hSnap200, s200);
    strength.push({
      rig,
      force,
      hurtChance: g.byWp[0] / g.byW[0],
      hurtShare: g.byW[0] / g.playerGames,
      streak7: share(s100.maxL, (x) => x >= 7),
      streak10: share(s100.maxL, (x) => x >= 10),
      afterWins: d200.pooledAfterWins.rigged,
      afterLosses: d200.pooledAfterLosses.rigged,
      at100: best(detection(hSnap100, s100)),
      at200: best(d200),
    });
  }
  console.log(`   Haerte ${rig} fertig (${secs()})`);
}

// ---------------------------------------------------------------- 3. Ehrliches System: eine Liga besser als die Lobby
function bandOf(r: number) {
  let b = 0;
  while (b < bounds.length && r >= bounds[b]) b++;
  return b;
}
const lgH = honest.lg;
const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => lgH.rating[a] - lgH.rating[b]);
const sortedR = Float64Array.from(order, (i) => lgH.rating[i]);
const bandSkill = TIERS.map(() => ({ sum: 0, n: 0, rsum: 0 }));
for (let i = 0; i < N; i++) {
  const b = bandOf(lgH.rating[i]);
  bandSkill[b].sum += lgH.skill[i];
  bandSkill[b].rsum += lgH.rating[i];
  bandSkill[b].n++;
}
const bandMean = bandSkill.map((b) => b.sum / b.n);
const nearest = (r: number) => {
  let lo = 0;
  let hi = N - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedR[mid] < r) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};
function probe(lobbyBand: number, probeSkill: number, lobbies: number) {
  const lo = lobbyBand === 0 ? 0 : nearest(bounds[lobbyBand - 1]);
  const hi = lobbyBand === TIERS.length - 1 ? N : nearest(bounds[lobbyBand]);
  const r = new Float64Array(10);
  const s = new Float64Array(10);
  let sumP = 0;
  let sumOthers = 0;
  for (let t = 0; t < lobbies; t++) {
    const anchorPos = lo + Math.floor(lgH.rnd() * (hi - lo));
    const anchorR = sortedR[anchorPos];
    r[0] = anchorR;
    s[0] = probeSkill;
    const used = new Set<number>();
    for (let j = 1; j < 10; j++) {
      let pos = nearest(anchorR + 42 * lgH.gauss());
      while (used.has(pos)) pos = Math.min(N - 1, Math.max(0, pos + (lgH.rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(lgH.rnd() * 20))));
      used.add(pos);
      r[j] = sortedR[pos];
      s[j] = lgH.skill[order[pos]];
      sumOthers += s[j];
    }
    const sp = SPLITS[pickSplit(r, null, null, 0)];
    let sA = 0;
    let sB = 0;
    for (let j = 0; j < 10; j++) {
      if (j < 5) sA += s[sp[j]];
      else sB += s[sp[j]];
    }
    sumP += expected((sA - sB) / 5); // Spieler 0 ist immer in Team A
  }
  const others = sumOthers / (9 * lobbies);
  return { chance: sumP / lobbies, othersSkill: others, formula: expected((probeSkill - others) / 5) };
}
const carry: { lobby: string; from: string; tiersUp: number; gap: number; chance: number; formula: number }[] = [];
for (const lobbyBand of [1, 2, 3, 4]) {
  for (const up of [1, 2, 3]) {
    if (lobbyBand + up >= TIERS.length) continue;
    const p = probe(lobbyBand, bandMean[lobbyBand + up], 200000);
    carry.push({ lobby: TIERS[lobbyBand], from: TIERS[lobbyBand + up], tiersUp: up, gap: bandMean[lobbyBand + up] - p.othersSkill, chance: p.chance, formula: p.formula });
  }
}
console.log(`   Carry fertig (${secs()})`);

// ---------------------------------------------------------------- 4. Ehrliches System: zu tief eingestuft, wie lange dauert der Weg nach oben?
const CLIMB_MAX = 1500;
const CLIMB_N = 1000;
const climbers: { id: number; tiers: number; arrived: number; wins50: number; gap: number[] }[] = [];
{
  const pool = order.slice(nearest(bounds[1]), nearest(bounds[4])); // Silver bis Platinum
  const taken = new Set<number>();
  for (const tiers of [1, 2]) {
    let made = 0;
    while (made < CLIMB_N) {
      const id = pool[Math.floor(lgH.rnd() * pool.length)];
      if (taken.has(id)) continue;
      taken.add(id);
      lgH.rating[id] = lgH.skill[id] - tiers * u;
      climbers.push({ id, tiers, arrived: -1, wins50: 0, gap: [] });
      made++;
    }
  }
  const isClimber = new Int32Array(N).fill(-1);
  climbers.forEach((c, i) => (isClimber[c.id] = i));
  const marks = [25, 50, 100, 200, 400];
  for (let r = 1; r <= CLIMB_MAX; r++) {
    lgH.playRound((m) => {
      if (r > 50) return;
      for (let j = 0; j < 10; j++) {
        const ci = isClimber[m.ids[j]];
        if (ci >= 0 && (j < 5 ? m.wonA : !m.wonA)) climbers[ci].wins50++;
      }
    });
    for (const c of climbers) {
      const gap = lgH.skill[c.id] - lgH.rating[c.id];
      if (c.arrived < 0 && gap <= u / 8) c.arrived = r;
      if (marks.includes(r)) c.gap.push(gap / u);
    }
  }
}
const climb = [1, 2].map((tiers) => {
  const cs = climbers.filter((c) => c.tiers === tiers);
  const arr = Float64Array.from(cs, (c) => (c.arrived < 0 ? CLIMB_MAX + 1 : c.arrived));
  return {
    tiers,
    players: cs.length,
    gamesMedian: quantile(arr, 0.5),
    gamesP10: quantile(arr, 0.1),
    gamesP90: quantile(arr, 0.9),
    notArrived: share(arr, (x) => x > CLIMB_MAX),
    winrateFirst50: mean(cs.map((c) => c.wins50)) / 50,
    gapLeftTiers: [25, 50, 100, 200, 400].map((g, i) => ({ games: g, tiers: mean(cs.map((c) => c.gap[i])) })),
  };
});
console.log(`   Aufstieg fertig (${secs()})`);

// ---------------------------------------------------------------- Ausgabe
const result = {
  params: { ...base, stepsPerTier: STEPS, burn: BURN, nLong: N_LONG },
  tiers: { names: TIERS, bounds, width: u, division: u / 4, pointsPerWin: base.k / 2, lpPerWin: (base.k / 2 / u) * 400, bandMeanSkill: bandMean },
  systems: summaries,
  detect200,
  detectLong,
  strength,
  carry,
  climb,
};
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/laeufe.json`, JSON.stringify(result, null, 1));

const pct = (x: number | null, d = 1) => (x === null || Number.isNaN(x) ? "-" : (100 * x).toFixed(d) + " %");
const L: string[] = [];
L.push(`Folge 4, Laeufe. ${N} Spieler, Streuung des Koennens ${SIGMA} Punkte, k = ${cal.k.toFixed(2)}, je System ${BURN} Runden Einschwingen, dann 200 Runden gezaehlt.`);
L.push(`Eine Liga ist ${u.toFixed(0)} Punkte breit (Mittel aus Silver, Gold, Platinum), eine Division ${(u / 4).toFixed(0)}. Ein Sieg bringt ${(base.k / 2).toFixed(1)} Punkte, das sind ${((base.k / 2 / u) * 400).toFixed(0)} LP bei 400 LP je Liga.`);
L.push(`Wertung und Koennen im ehrlichen System: Steigung ${summaries[0].fit.slope.toFixed(3)}, Rest ${summaries[0].fit.rest.toFixed(0)} Punkte = ${(summaries[0].fit.rest / (u / 4)).toFixed(1)} Divisionen.`);
L.push("");
L.push("1. NIEDERLAGENSERIEN: Anteil der Spieler mit mindestens einer Serie dieser Laenge");
L.push("   System      | 100 Spiele: 5+     7+     10+  | 200 Spiele: 5+     7+     10+  | laengste in 200: Median, 90 %, 99 %, Maximum");
for (const s of summaries) {
  const a = s.streaks100.loss as Record<string, number>;
  const b = s.streaks200.loss as Record<string, number>;
  const ll = s.streaks200.longestLoss;
  L.push(`   ${s.rig.padEnd(11)} | ${pct(a[5]).padStart(18)} ${pct(a[7]).padStart(6)} ${pct(a[10]).padStart(6)} | ${pct(b[5]).padStart(18)} ${pct(b[7]).padStart(6)} ${pct(b[10]).padStart(6)} | ${ll.median}, ${ll.p90}, ${ll.p99}, ${ll.max}`);
}
{
  const a = summaries[0].streaks100.coin as Record<string, number>;
  const b = summaries[0].streaks200.coin as Record<string, number>;
  L.push(`   ${"Muenzwurf".padEnd(11)} | ${pct(a[5]).padStart(18)} ${pct(a[7]).padStart(6)} ${pct(a[10]).padStart(6)} | ${pct(b[5]).padStart(18)} ${pct(b[7]).padStart(6)} ${pct(b[10]).padStart(6)} | (genau gerechnet)`);
}
L.push("");
L.push("2. SIEGQUOTE IM NAECHSTEN SPIEL, ueber alle Spieler");
L.push("   System      | nach 1+ / 2+ / 3+ / 5+ Niederlagen in Folge   | nach 1+ / 2+ / 3+ / 5+ Siegen in Folge");
for (const s of summaries) L.push(`   ${s.rig.padEnd(11)} | ${s.after.map((a) => pct(a.afterLosses, 2)).join(" / ")}   | ${s.after.map((a) => pct(a.afterWins, 2)).join(" / ")}`);
L.push("");
L.push("3. WAS DAS SYSTEM TUT");
L.push("   System      | gebremst: Anteil der Spiele, wahre Siegchance, Mitspieler minus Gegner | bevorzugt: Anteil, Siegchance | uebrige Spiele | auf dem Papier neben 50 %");
for (const s of summaries) {
  const i = s.intent;
  L.push(`   ${s.rig.padEnd(11)} | ${pct(i.hurtShare)}, ${pct(i.hurtChance)}, ${i.hurtMatesMinusFoes === null ? "-" : i.hurtMatesMinusFoes.toFixed(0) + " Punkte"} | ${pct(i.helpedShare)}, ${pct(i.helpedChance)} | ${pct(i.restChance, 2)} | ${pct(s.balance.paperOff, 2)}`);
}
L.push("");
L.push("4. MITSPIELER GEGEN GEGNER (wahres Koennen, Schnitt der 4 Mitspieler minus Schnitt der 5 Gegner, in Punkten)");
L.push("   System      | alle Spiele | Siege | Niederlagen | bester Spieler der Lobby: Mitspieler auf dem Papier schwaecher als Gegner | in Wahrheit schwaecher");
for (const s of summaries) L.push(`   ${s.rig.padEnd(11)} | ${s.mates.all.toFixed(1)} | ${s.mates.wins.toFixed(1)} | ${s.mates.losses.toFixed(1)} | ${pct(s.mates.topMatesLowerOnPaper)} | ${pct(s.mates.topMatesLowerInTruth)}`);
L.push(`   Zum Vergleich: eine Division sind ${(u / 4).toFixed(0)} Punkte. Wertungen in einer Lobby liegen im Schnitt ${summaries[0].balance.lobbySpread.toFixed(0)} Punkte auseinander (hoechste minus niedrigste).`);
L.push("");
L.push("5. WIE AUSGEGLICHEN SIND DIE SPIELE IN WAHRHEIT, UND WIE STARK SCHWANKT EIN SPIELER");
L.push("   System      | wahre Siegchance 45-55 % | 40-60 % | Wertung schwankt in 200 Spielen (Divisionen): 10 %, Median, 90 % | Siegquote nach 100 Spielen: 5 % bis 95 % der Spieler | hoechstens 40 % | mindestens 60 %");
for (const s of summaries) L.push(`   ${s.rig.padEnd(11)} | ${pct(s.balance.true4555)} | ${pct(s.balance.true4060)} | ${s.swing200.p10Divisions.toFixed(1)}, ${s.swing200.medianDivisions.toFixed(1)}, ${s.swing200.p90Divisions.toFixed(1)} | ${pct(s.winrate100.p5, 0)} bis ${pct(s.winrate100.p95, 0)} | ${pct(s.winrate100.atMost40)} | ${pct(s.winrate100.atLeast60)}`);
L.push("");
L.push("6. KANN EIN EINZELNER SPIELER ES AN SEINEN EIGENEN SPIELEN ERKENNEN?");
L.push("   Ein Spieler schlaegt Alarm, wenn sein Wert ausserhalb dessen liegt, was 95 % der Spieler im ehrlichen System sehen.");
L.push("   Angegeben ist je System das Merkmal, das am besten trennt: Anteil der Spieler, die Alarm schlagen (im ehrlichen System faelschlich).");
for (const d of detect200) {
  for (const w of [d.at100, d.at200]) {
    const b = best(w);
    L.push(`   ${d.rig.padEnd(11)} | ${String(w.games).padStart(4)} Spiele (${N} Spieler) | ${pct(b.detected)} (${pct(b.falseAlarm)}) | ${b.name}`);
  }
}
for (const d of detectLong) {
  for (const w of d.windows) {
    const b = best(w);
    L.push(`   ${d.rig.padEnd(11)} | ${String(w.games).padStart(4)} Spiele (${N_LONG} Spieler) | ${pct(b.detected)} (${pct(b.falseAlarm)}) | ${b.name}`);
  }
}
L.push("   Worauf ein Spieler dabei schaut (200 Spiele): Siegquote direkt nach mindestens 3 Siegen bzw. 3 Niederlagen, alle Spieler zusammen (ehrlich / gezinkt), und wie viele solche Spiele ein Einzelner hat:");
for (const d of detect200) {
  const w = d.at200;
  const gap = Math.abs(w.pooledAfterWins.rigged - w.pooledAfterWins.honest);
  const need = gap > 0 ? Math.ceil((5 * 0.5) ** 2 / gap ** 2 / w.gamesAfterWins.rigged) : Infinity; // 5 Standardfehler, Spieler mit je 200 Spielen
  L.push(`   ${d.rig.padEnd(11)} | nach 3 Siegen ${pct(w.pooledAfterWins.honest)} / ${pct(w.pooledAfterWins.rigged)}, ${w.gamesAfterWins.rigged.toFixed(0)} Spiele | nach 3 Niederlagen ${pct(w.pooledAfterLosses.honest)} / ${pct(w.pooledAfterLosses.rigged)}, ${w.gamesAfterLosses.rigged.toFixed(0)} Spiele | gerechnet: legen ${need} Spieler ihre je 200 Spiele zusammen, liegt der Unterschied nach 3 Siegen 5 Standardfehler neben dem Zufall`);
}
L.push("");
L.push(`6b. HAERTEREGLER (${N_LONG} Spieler): Das gezinkte System legt verdeckt Punkte obendrauf. Wie hart muss es zinken, damit ein Einzelner es merkt?`);
L.push("   System      | Punkte | Siegchance der Gebremsten | 7+ / 10+ Niederlagen in Folge in 100 Spielen | Siegquote nach 3+ Siegen / nach 3+ Niederlagen | Alarm nach 100 Spielen | nach 200 Spielen (Fehlalarm) | bestes Merkmal");
for (const s of strength) L.push(`   ${s.rig.padEnd(11)} | ${String(s.force).padStart(6)} | ${pct(s.hurtChance).padStart(7)} | ${pct(s.streak7).padStart(7)} / ${pct(s.streak10).padStart(6)} | ${pct(s.afterWins)} / ${pct(s.afterLosses)} | ${pct(s.at100.detected).padStart(7)} | ${pct(s.at200.detected).padStart(7)} (${pct(s.at200.falseAlarm)}) | ${s.at200.name}`);
L.push("");
L.push("7. EINE LIGA BESSER ALS DIE NEUN ANDEREN (ehrliches System, je 200.000 Lobbys)");
L.push("   Der Spieler hat das Koennen des Durchschnitts der hoeheren Liga und steht mit seiner Wertung in der tieferen.");
for (const c of carry) L.push(`   ${c.from.padEnd(8)} in ${c.lobby.padEnd(8)} | ${c.tiersUp} Liga(en) hoeher | Koennen ${c.gap.toFixed(0)} Punkte ueber den anderen | Siegquote ${pct(c.chance)} (Formel ${pct(c.formula)})`);
L.push("");
L.push("8. ZU TIEF EINGESTUFT (ehrliches System, je 1.000 Spieler aus Silver bis Platinum, Wertung auf Koennen minus 1 bzw. 2 Ligen gesetzt)");
L.push("   Angekommen heisst: Wertung hoechstens eine halbe Division unter dem Koennen.");
for (const c of climb) {
  L.push(`   ${c.tiers} Liga(en) zu tief | Spiele bis zur Ankunft: 10 % ${c.gamesP10}, Median ${c.gamesMedian}, 90 % ${c.gamesP90} | nach ${CLIMB_MAX} Spielen nicht angekommen: ${pct(c.notArrived)} | Siegquote in den ersten 50 Spielen: ${pct(c.winrateFirst50)}`);
  L.push(`      Rueckstand in Ligen nach ${c.gapLeftTiers.map((g) => `${g.games} Spielen ${g.tiers.toFixed(2)}`).join(", ")}`);
}
L.push("");
L.push(`Laufzeit ${secs()}.`);
writeFileSync(`${OUT}/laeufe.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
