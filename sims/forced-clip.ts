// Folge 5: Bilddaten und Zahlen fuer die Anzeigen.
// Aufruf im Ordner video: node --no-warnings sims/forced-clip.ts ../folgen/05-forced50/ergebnisse
// Schreibt src/sims/ranked/clips/e05.json (Verlaeufe aus dem Modell) und src/episodes/e05/results.json
// (Zahlen aus laeufe.json, wissen-100.json und aus den Laeufen hier; nichts wird getippt).
//
// Die Laeufe sind dieselben wie in sims/forced-run.ts (Quote: Saat 2026; Aufstieg: Saat 4711) und
// sims/forced-zusatz.ts / forced-zusatz2.ts. Das wird geprueft: Anteile und Mittelwerte muessen mit
// laeufe.json uebereinstimmen, sonst bricht das Skript ab.
//
// Was ausgesucht wird, und wonach:
//   dots     je System 100 Spieler (ein zusammenhaengendes Stueck einer festen Zufallsreihenfolge) mit
//            ihren ersten 300 Spielen, von denen so viele zwischen 45 und 55 % liegen wie im Ergebnis
//            (98 und 93). Ein echtes Stueck des Laufs, aber ein ausgesuchtes: Es zeigt den Durchschnitt.
//   you      ein zu tief eingestufter Spieler im System "ausgleich": Koennen in Platinum, Wertung in
//            Gold, genau so viele Siege in den ersten 100 Spielen wie das Mittel (50); gezeigt wird das erste
//            seiner Spiele, in dem die vier Mitspieler im wahren Koennen so weit unter den fuenf Gegnern
//            liegen wie im Mittel (siehe pickYou); sein Abstand zum wahren Rang bleibt ueber 1.000 Spiele
//            in der Naehe des Mittels. Ein ausgesuchtes Beispiel fuer den typischen Fall.
//   youFair  ein zu tief eingestufter Spieler im ehrlichen System mit 53 Siegen in 100 Spielen.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TIERS, TIER_SHARE, calibrate, makeLeague, mulberry32, tierBounds, tierWidth, type Match, type Params, type Rig } from "../src/sims/ranked/model.ts";

const RES = process.argv[2] ?? "../folgen/05-forced50/ergebnisse";
const main = JSON.parse(readFileSync(`${RES}/laeufe.json`, "utf8"));
const weak = JSON.parse(readFileSync(`${RES}/empfindlichkeit/wissen-100.json`, "utf8"));
const N: number = main.params.n;
const cal = calibrate(250, 20);
const base: Params = { n: N, sigma: 250, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const SYS: { key: "fair" | "forced"; rig: Rig; burn: number; idx: number }[] = [
  { key: "fair", rig: "ehrlich", burn: 400, idx: 0 },
  { key: "forced", rig: "ausgleich", burn: 0, idx: 1 },
];
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(0) + " s";
const near = (a: number, b: number, what: string, eps = 1e-9) => {
  if (Math.abs(a - b) > eps) throw new Error(`${what}: hier ${a}, im Ergebnis ${b}`);
};
const mean = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
};
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
function tiersOf(v: Float64Array, b = tierBounds(v)) {
  const out = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) {
    let t = 0;
    while (t < b.length && v[i] >= b[t]) t++;
    out[i] = t;
  }
  return out;
}

// ---------------------------------------------------------------- 1. Quote, Serien, Raenge (Saat 2026)
const GAMES = 300;
const BLOCK = 20;
const HOT = 14;
const order = (() => {
  const rnd = mulberry32(99);
  const a = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
})();
const SILVER = TIERS.indexOf("Silver");
const PLAT = TIERS.indexOf("Platinum");
const GOLD = TIERS.indexOf("Gold");

function longRun(s: (typeof SYS)[number]) {
  const lg = makeLeague({ ...base, rig: s.rig });
  for (let r = 0; r < s.burn; r++) lg.playRound();
  const bits = new Uint8Array(N * GAMES);
  const wins = new Int32Array(N);
  const inBlock = new Int32Array(N);
  const bw = new Int32Array(N);
  const prev = new Int32Array(N).fill(-1);
  const hist = new Array(BLOCK + 1).fill(0);
  let inside300 = 0;
  for (let r = 1; r <= 1000; r++) {
    lg.playRound((m: Match) => {
      for (let j = 0; j < 10; j++) {
        const won = j < 5 ? m.wonA : !m.wonA;
        const id = m.ids[j];
        if (r <= GAMES && won) {
          bits[id * GAMES + r - 1] = 1;
          wins[id]++;
        }
        if (won) bw[id]++;
        if (++inBlock[id] === BLOCK) {
          if (prev[id] === HOT) hist[bw[id]]++;
          prev[id] = bw[id];
          bw[id] = 0;
          inBlock[id] = 0;
        }
      }
    });
    if (r === GAMES) {
      const lo = Math.ceil(0.45 * GAMES - 1e-9);
      const hi = Math.floor(0.55 * GAMES + 1e-9);
      for (let i = 0; i < N; i++) if (wins[i] >= lo && wins[i] <= hi) inside300++;
    }
  }
  const q = main.systems[s.idx].quota["300"];
  near(inside300 / N, q.between45and55, `${s.key}: Anteil zwischen 45 und 55 %`);
  const pairs = hist.reduce((a, b) => a + b, 0);
  const b14 = main.systems[s.idx].blocks[HOT];
  near(pairs, b14.pairs, `${s.key}: Zahl der guten Phasen`);
  near(hist.reduce((a, h, w) => a + h * w, 0) / pairs, b14.next, `${s.key}: Siege nach der guten Phase`);
  near(hist.slice(0, 9).reduce((a, b) => a + b, 0) / pairs, b14.nextAtMost40, `${s.key}: hoechstens 8 Siege`);
  // 100 Spieler, von denen so viele zwischen 45 und 55 % liegen wie im Ergebnis
  const want = Math.round(q.between45and55 * 100);
  const ok = (id: number) => wins[id] >= 135 && wins[id] <= 165;
  let start = -1;
  let cnt = 0;
  for (let i = 0; i < N; i++) {
    if (ok(order[i])) cnt++;
    if (i >= 100 && ok(order[i - 100])) cnt--;
    if (i >= 99 && cnt === want) {
      start = i - 99;
      break;
    }
  }
  if (start < 0) throw new Error(`${s.key}: kein Block mit ${want} gefunden`);
  const dots = order.slice(start, start + 100).map((id) => Array.from(bits.subarray(id * GAMES, (id + 1) * GAMES)).join(""));
  // Raenge nach 1.000 Spielen: Spieler mit Koennen Silver, verteilt auf die Ligen ihrer Wertung
  const st = tiersOf(lg.skill);
  const rt = tiersOf(lg.rating);
  const row = TIERS.map(() => 0);
  let same = 0;
  for (let i = 0; i < N; i++) {
    if (st[i] === SILVER) row[rt[i]]++;
    if (st[i] === rt[i]) same++;
  }
  const m1000 = main.systems[s.idx].meaning.find((x: { games: number }) => x.games === 1000);
  near(same / N, m1000.sameTier, `${s.key}: Anteil in der richtigen Liga`);
  const silverN = row.reduce((a, b) => a + b, 0);
  console.log(`   ${s.key}: Quote, Serien, Raenge fertig (${secs()})`);
  return { dots, want, share300: q.between45and55, coin300: q.coin, hist, next: b14.next, low: b14.nextAtMost40, silverRow: row, silverUp: row.slice(PLAT).reduce((a, b) => a + b, 0) / silverN, sameTier1000: m1000.sameTier };
}

// ---------------------------------------------------------------- 2. Eine Liga zu tief (Saat 4711)
const CLIMB_N = 1000;
const STEP = 5;
function climb(s: (typeof SYS)[number]) {
  const lg = makeLeague({ ...base, rig: s.rig, seed: 4711 });
  for (let r = 0; r < s.burn; r++) lg.playRound();
  const bounds = tierBounds(lg.rating);
  const u = tierWidth(bounds);
  const ord = Array.from({ length: N }, (_, i) => i).sort((a, b) => lg.rating[a] - lg.rating[b]);
  const total = TIER_SHARE.reduce((a, b) => a + b, 0);
  const cut = (t: number) => Math.floor((TIER_SHARE.slice(0, t).reduce((a, b) => a + b, 0) / total) * N);
  const pool = ord.slice(cut(2), cut(5));
  const isC = new Int32Array(N).fill(-1);
  const ids: number[] = [];
  while (ids.length < CLIMB_N) {
    const id = pool[Math.floor(lg.rnd() * pool.length)];
    if (isC[id] >= 0) continue;
    isC[id] = ids.length;
    ids.push(id);
    lg.rating[id] = lg.skill[id] - u;
  }
  const skillTier = tiersOf(lg.skill, bounds);
  const rankTier = tiersOf(lg.rating, bounds);
  const games = ids.map(() => new Uint8Array(100));
  const wins100 = new Int32Array(CLIMB_N);
  const arrived = new Int32Array(CLIMB_N).fill(-1);
  const meanGap: number[] = [1];
  const paths = ids.map(() => [1] as number[]);
  // Lobby des ersten Spiels je Aufsteiger: [Wertung, Koennen] je Spieler, er selbst zuerst, dann seine
  // vier Mitspieler, dann die fuenf Gegner. In Ligen, gemessen ab der Grenze Gold/Platinum.
  const pos = (v: number) => round((v - bounds[PLAT - 1]) / u);
  const lobbies: ({ rank: number; real: number }[] | null)[] = ids.map(() => null); // erstes Spiel
  // Das erste der ersten 100 Spiele, das dem Mittel gleicht: Die vier Mitspieler sind im Schnitt 0,12 bis
  // 0,26 Ligen schwaecher als die fuenf Gegner (Mittel ueber alle Spiele: rund 0,19, siehe matesGap)
  const weakLobbies: ({ rank: number; real: number }[] | null)[] = ids.map(() => null);
  const weakStat = { games: 0, weaker: 0, allFour: 0, below: 0, gap: 0 };
  for (let r = 1; r <= 1000; r++) {
    lg.playRound((m: Match) => {
      for (let j = 0; j < 10; j++) {
        const c = isC[m.ids[j]];
        if (c < 0) continue;
        const inA = j < 5;
        if (r <= 100 && (inA ? m.wonA : !m.wonA)) {
          games[c][r - 1] = 1;
          wins100[c]++;
        }
        if (r <= 100) {
          const mine = inA ? [0, 1, 2, 3, 4] : [5, 6, 7, 8, 9];
          const foes = inA ? [5, 6, 7, 8, 9] : [0, 1, 2, 3, 4];
          // Wertung vor dem Spiel steht in m.rating
          const lob = [j, ...mine.filter((q) => q !== j), ...foes].map((q) => ({ rank: pos(m.rating[q]), real: pos(m.skill[q]) }));
          const weaker = lob.slice(1, 5).filter((p) => p.real < p.rank).length;
          weakStat.games++;
          weakStat.weaker += weaker;
          if (weaker === 4) weakStat.allFour++;
          // Mitspieler gegen Gegner: mittleres Koennen der vier gegen das der fuenf
          const mates = lob.slice(1, 5).reduce((a, p) => a + p.real, 0) / 4;
          const enemy = lob.slice(5).reduce((a, p) => a + p.real, 0) / 5;
          weakStat.gap += enemy - mates;
          if (mates < enemy) weakStat.below++;
          if (r === 1) lobbies[c] = lob;
          if (!weakLobbies[c] && enemy - mates >= 0.12 && enemy - mates <= 0.26) weakLobbies[c] = lob;
        }
      }
    });
    let g = 0;
    ids.forEach((id, c) => {
      const gap = (lg.skill[id] - lg.rating[id]) / u;
      g += gap;
      if (arrived[c] < 0 && gap <= 1 / 8) arrived[c] = r;
      if (r % STEP === 0) paths[c].push(round(gap));
    });
    if (r % STEP === 0) meanGap.push(round(g / CLIMB_N, 4));
  }
  const ref = main.climbs[s.idx];
  near(mean(wins100), ref.winsFirst100, `${s.key}: Siege in den ersten 100 Spielen`);
  near(meanGap[meanGap.length - 1], ref.gapLeftTiers[3].mean, `${s.key}: Abstand nach 1.000 Spielen`, 1e-4);
  const arr = Float64Array.from(arrived, (x) => (x < 0 ? 1001 : x)).sort();
  const median = arr[Math.floor(0.5 * arr.length)];
  near(median, ref.gamesMedian, `${s.key}: Median bis zum echten Rang`);
  console.log(`   ${s.key}: Aufstieg fertig (${secs()})`);
  return { ids, bounds: bounds.map(pos), u, skillTier, rankTier, games, wins100, lobbies, weakLobbies, matesWeaker: weakStat.weaker / weakStat.games, allFourWeaker: weakStat.allFour / weakStat.games, matesBelowFoes: weakStat.below / weakStat.games, matesGap: weakStat.gap / weakStat.games, meanGap, paths, median, winsFirst100: ref.winsFirst100, gap1000: ref.gapLeftTiers[3].mean, chance: ref.chanceFirst100 };
}

// ---------------------------------------------------------------- 3. Smurfs: drei Ligen zu tief (Saat 4711)
const SMURFS = 1000;
const DROP = 3;
function smurfs(s: (typeof SYS)[number]) {
  const lg = makeLeague({ ...base, rig: s.rig, seed: 4711 });
  for (let r = 0; r < s.burn; r++) lg.playRound();
  const u = tierWidth(tierBounds(lg.rating));
  const ord = Array.from({ length: N }, (_, i) => i).sort((a, b) => lg.skill[a] - lg.skill[b]);
  const total = TIER_SHARE.reduce((a, b) => a + b, 0);
  const cut = (t: number) => Math.floor((TIER_SHARE.slice(0, t).reduce((a, b) => a + b, 0) / total) * N);
  const pool = ord.slice(cut(3), cut(7));
  const idx = new Int32Array(N).fill(-1);
  const ids: number[] = [];
  while (ids.length < SMURFS) {
    const id = pool[Math.floor(lg.rnd() * pool.length)];
    if (idx[id] >= 0) continue;
    idx[id] = ids.length;
    ids.push(id);
    lg.rating[id] = lg.skill[id] - DROP * u;
  }
  const w100 = new Int32Array(SMURFS);
  const meanGap: number[] = [DROP];
  const cumWins: number[] = [0];
  let allWins = 0;
  for (let r = 1; r <= 300; r++) {
    lg.playRound((m: Match) => {
      for (let j = 0; j < 10; j++) {
        const c = idx[m.ids[j]];
        if (c < 0) continue;
        if (j < 5 ? m.wonA : !m.wonA) {
          if (r <= 100) w100[c]++;
          allWins++;
        }
      }
    });
    if (r % 2 === 0) meanGap.push(round(ids.reduce((a, id) => a + (lg.skill[id] - lg.rating[id]) / u, 0) / SMURFS, 4));
    if (r <= 100) cumWins.push(round(allWins / SMURFS, 3));
  }
  console.log(`   ${s.key}: Smurfs fertig (${secs()})`);
  return { wins100: mean(w100), meanGap, cumWins, gap300: meanGap[meanGap.length - 1] };
}

console.log(`Folge 5, Bilddaten: ${N} Spieler.`);
const long = { fair: longRun(SYS[0]), forced: longRun(SYS[1]) };
const cl = { fair: climb(SYS[0]), forced: climb(SYS[1]) };
const sm = { fair: smurfs(SYS[0]), forced: smurfs(SYS[1]) };

// Beispielspieler
// Fest verlangt: Koennen in Platinum, Wertung in Gold, genau `wins` Siege in den ersten 100 Spielen. Fuer
// den Spieler im System "ausgleich" ausserdem: Sein Abstand zum wahren Rang faellt in 1.000 Spielen nie
// unter 0,05 Ligen (er bleibt also die ganze Zeit zu tief). Unter denen, die das erfuellen, wird der
// genommen, dessen Verlauf dem Mittel aller am naechsten kommt: Abstand am Ende nahe am Mittel (0,69),
// kein Ausflug ueber 1,8 Ligen. Ohne das kann der Zufall den einen Spieler weit wegtragen; das Bild soll
// den typischen Fall zeigen.
// Das gezeigte Spiel ist das erste seiner ersten 100, in dem die vier Mitspieler im Schnitt 0,12 bis 0,26
// Ligen schwaecher sind als die fuenf Gegner. Das Mittel ueber alle Spiele steht in results.json
// (climb.forcedMatesGap), ebenso der Anteil der Spiele, in denen die Mitspieler schwaecher sind
// (climb.forcedMatesBelowFoes). Dass alle vier unter ihrer Wertung liegen, ist selten
// (climb.forcedAllFourWeaker) und wird im Sprechtext nicht behauptet.
function pickYou(c: ReturnType<typeof climb>, wins: number, forcedRules: boolean) {
  let best: { games: string; lobby: { rank: number; real: number }[]; path: number[]; score: number } | null = null;
  let found = 0;
  for (let i = 0; i < c.ids.length; i++) {
    const id = c.ids[i];
    if (c.skillTier[id] !== PLAT || c.rankTier[id] !== GOLD || c.wins100[i] !== wins) continue;
    const lob = forcedRules ? c.weakLobbies[i] : c.lobbies[i];
    if (!lob) continue;
    const path = c.paths[i];
    const end = path[path.length - 1];
    if (forcedRules && Math.min(...path) < 0.05) continue;
    found++;
    const score = forcedRules ? Math.abs(end - c.gap1000) + 0.5 * Math.max(0, Math.max(...path) - 1.8) : 0;
    if (!best || score < best.score) best = { games: Array.from(c.games[i]).join(""), lobby: lob, path, score };
  }
  if (!best) throw new Error(`kein Beispielspieler mit ${wins} Siegen gefunden`);
  const p = best.path;
  console.log(`   Beispielspieler mit ${wins} Siegen: ${found} erfuellen die festen Regeln; gewaehlt: Abstand am Ende ${p[p.length - 1]}, kleinster ${Math.min(...p)}, groesster ${Math.max(...p)}`);
  return { games: best.games, lobby: best.lobby, path: best.path };
}
const winsForced = Math.round(cl.forced.winsFirst100);
const winsFair = Math.round(cl.fair.winsFirst100);
const you = pickYou(cl.forced, winsForced, true);
const youFair = pickYou(cl.fair, winsFair, false);

const wk = weak.climbs[1];
const wkFair = weak.climbs[0];
const results = {
  quelle: "folgen/05-forced50/ergebnisse: laeufe.json, empfindlichkeit/wissen-100.json; Smurfs und Silver wie zusatz.txt und zusatz2.txt",
  players: N,
  rate: { games: GAMES, fair: long.fair.share300, forced: long.forced.share300, coin: long.fair.coin300 },
  hot: { wins: HOT, of: BLOCK, fairNext: long.fair.next, forcedNext: long.forced.next, fairLow: long.fair.low, forcedLow: long.forced.low },
  climb: { fairWins: cl.fair.winsFirst100, forcedWins: cl.forced.winsFirst100, fairMedian: cl.fair.median, forcedGap1000: cl.forced.gap1000, forcedChance: cl.forced.chance, forcedMatesWeaker: cl.forced.matesWeaker, forcedAllFourWeaker: cl.forced.allFourWeaker, fairMatesWeaker: cl.fair.matesWeaker, fairAllFourWeaker: cl.fair.allFourWeaker, forcedMatesBelowFoes: cl.forced.matesBelowFoes, forcedMatesGap: cl.forced.matesGap, fairMatesBelowFoes: cl.fair.matesBelowFoes, fairMatesGap: cl.fair.matesGap },
  smurf: { count: SMURFS, games: 300, drop: DROP, fairWins: sm.fair.wins100, forcedWins: sm.forced.wins100, fairGap300: sm.fair.gap300, forcedGap300: sm.forced.gap300 },
  silver: { forcedUp: long.forced.silverUp, fairUp: long.fair.silverUp, fairSame: long.fair.sameTier1000, forcedSame: long.forced.sameTier1000 },
  weak: { wins: wk.winsFirst100, median: wk.gamesMedian, fairMedian: wkFair.gamesMedian },
};
const clip = {
  tiers: TIERS,
  bounds: cl.forced.bounds,
  dots: { fair: long.fair.dots, forced: long.forced.dots },
  hist: { fair: long.fair.hist, forced: long.forced.hist },
  you,
  youFair,
  climb: { step: STEP, fair: cl.fair.meanGap, forced: cl.forced.meanGap, fairPaths: cl.fair.paths.slice(0, 6), forcedPaths: cl.forced.paths.slice(0, 6) },
  smurf: { fairGap: sm.fair.meanGap, forcedGap: sm.forced.meanGap, fairWins: sm.fair.cumWins, forcedWins: sm.forced.cumWins },
  silver: { fair: long.fair.silverRow, forced: long.forced.silverRow },
};
mkdirSync("src/sims/ranked/clips", { recursive: true });
mkdirSync("src/episodes/e05", { recursive: true });
writeFileSync("src/sims/ranked/clips/e05.json", JSON.stringify(clip));
writeFileSync("src/episodes/e05/results.json", JSON.stringify(results, null, 1) + "\n");
console.log(JSON.stringify(results, null, 1));
console.log("you:", you.games, you.lobby);
console.log(`fertig (${secs()})`);
