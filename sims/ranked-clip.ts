// Folge 4: Spielverlaeufe fuer das Bild und die Zahlen fuer die Anzeigen.
// Aufruf im Ordner video: node --no-warnings sims/ranked-clip.ts ../folgen/04-ranked/ergebnisse
// Schreibt src/sims/ranked/clips/e04.json (Spielverlaeufe und eine Lobby aus dem Modell) und
// src/episodes/e04/results.json (Zahlen aus laeufe.json, zusatz.json, gruppe.json; nichts wird getippt).
//
// Die Laeufe sind dieselben wie in sims/ranked-run.ts (100.000 Spieler, Saat 2026, 400 Runden
// Einschwingen, dann 200 Spiele je Spieler). Das wird geprueft: Die Anteile muessen auf fuenf
// Stellen mit laeufe.json uebereinstimmen.
//
// Was ausgesucht wird, und wonach:
//   you       erster Spieler im ehrlichen System, dessen Spiele 0 bis 11 so aussehen: fuenf gemischte
//             (mindestens zwei Siege, das fuenfte ein Sieg), dann genau sieben Niederlagen, danach ein Sieg
//   blockFair 100 Spieler (ein zusammenhaengendes Stueck einer festen Zufallsreihenfolge), von denen so
//             viele eine Serie von sieben Niederlagen haben wie im Ergebnis: 31 in 100 Spielen, 54 in 200
//   blockRig  dasselbe im gezinkten System "bremse": 28 in 100 Spielen
//   longest   der Spieler im ehrlichen System mit der laengsten Niederlagenserie in 200 Spielen (24)
//   pair      je ein Spielverlauf (40 Spiele) aus beiden Systemen, die ersten des jeweiligen Blocks
//   lobby     ein Spiel der ersten aufgezeichneten Runde im System "bremse": genau ein Spieler wird
//             gebremst, er hat genau drei Siege in Folge, steht in Gold und etwa auf seinem wahren Rang,
//             seine vier Mitspieler sind alle schlechter als ihr Rang; unter diesen Spielen das mit dem
//             groessten verdeckten Nachteil. Dazu die Aufteilung, die das ehrliche System fuer dieselben
//             zehn gewaehlt haette. Ein ausgesuchtes, deutliches Beispiel, kein Durchschnitt.
// Ein Block ist also ein echtes Stueck des Laufs, aber ein ausgesuchtes: Er zeigt den Durchschnitt.
//
// Fuer Kapitel 2 bis 6 (14.12.2026):
//   top        ein Spiel der ersten Runde im ehrlichen System, Lobby in Gold, mit dem deutlichsten
//              Abstand des Ranghoechsten zum Schnitt der Lobby (ausgesucht, kein Durchschnitt)
//   alarmFair  100 Spieler mit je 200 Spielen, von denen so viele nach der Regel aus gruppe.json
//              ("Siegquote nach 3 Siegen unter der Schwelle") Alarm schlagen wie im Ergebnis: 5
//   alarmRig   dasselbe im System "bremse": 11.  alarmHard: "bremse" mit Haerte 150: 58
//   blockKeeps 100 Spieler im System "verlierer", von denen 43 in 100 Spielen die Serie haben
//   climb      der Aufstieg aus ranked-zusatz.ts (40.000 Spieler, je 1.000 eine Liga zu tief), fuer
//              "ehrlich" und "bremse" neu gerechnet. Geprueft: Die Siege in den ersten 100 Spielen
//              muessen mit zusatz.json uebereinstimmen, die Seiten mit gruppe.json. Daraus der
//              mittlere Rueckstand je Spiel, 24 einzelne Verlaeufe, ein Spieler mit 53 Siegen, ein
//              Spieler mit 54 Spielen im beguenstigten und 16 im gebremsten Team, und ein Spiel aus
//              seiner ersten Runde (sortLobby), in dem der zu tief Eingestufte im beguenstigten Team steht.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { SPLITS, TIERS, calibrate, makeLeague, mulberry32, pickSplit, tierBounds, tierWidth, type Params, type Rig } from "../src/sims/ranked/model.ts";

const DIR = process.argv[2] ?? "../folgen/04-ranked/ergebnisse";
const laeufe = JSON.parse(readFileSync(`${DIR}/laeufe.json`, "utf8"));
const zusatz = JSON.parse(readFileSync(`${DIR}/zusatz.json`, "utf8"));
const gruppe = JSON.parse(readFileSync(`${DIR}/gruppe.json`, "utf8"));
const P = laeufe.params as Params & { burn: number };
const N = P.n;
const R = 200;
const cal = calibrate(P.sigma, 20);
const base: Params = { n: N, sigma: P.sigma, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: P.seed };
const sys = (rig: Rig) => laeufe.systems.find((s: any) => s.rig === rig);
const rule = gruppe.pooled.find((r: any) => r.system === "bremse" && r.size === 1 && r.rule === "Siegquote nach 3 Siegen zu niedrig");
const THR = rule.threshold as number;
const hard150 = laeufe.strength.find((s: any) => s.rig === "bremse" && s.force === 150);

type Lobby = { ids: number[]; rating: number[]; skill: number[]; streak: number[]; weight: number[]; bounds: number[] };

function run(rig: Rig, force = 0) {
  const lg = makeLeague({ ...base, rig, force });
  for (let r = 0; r < P.burn; r++) lg.playRound();
  const bounds = tierBounds(lg.rating);
  const res = new Uint8Array(N * R);
  // Spiele direkt nach drei oder mehr Siegen in Folge, und wie viele davon gewonnen (wie ranked-gruppe.ts)
  const aw = new Uint16Array(N);
  const awWon = new Uint16Array(N);
  let lobby: Lobby | null = null;
  let best = 0;
  let top: Lobby | null = null;
  let topBest = 0;
  for (let r = 0; r < R; r++) {
    lg.playRound((m) => {
      for (let j = 0; j < 10; j++) {
        const won = j < 5 ? m.wonA : !m.wonA;
        res[m.ids[j] * R + r] = won ? 1 : 0;
        if (m.streak[j] >= 3) {
          aw[m.ids[j]]++;
          if (won) awWon[m.ids[j]]++;
        }
      }
      if (rig === "ehrlich" && r === 0) {
        // Der Ranghoechste und sein Abstand zum Schnitt der Lobby; Lobby mitten in Gold, Zweiter klar dahinter.
        let tj = 0;
        let mean = 0;
        for (let j = 0; j < 10; j++) {
          mean += m.rating[j] / 10;
          if (m.rating[j] > m.rating[tj]) tj = j;
        }
        let second = -Infinity;
        for (let j = 0; j < 10; j++) if (j !== tj) second = Math.max(second, m.rating[j]);
        const lead = m.rating[tj] - mean;
        if (mean > bounds[2] + 30 && mean < bounds[3] - 30 && m.rating[tj] - second > 15 && lead > topBest) {
          topBest = lead;
          top = { ids: Array.from(m.ids), rating: Array.from(m.rating), skill: Array.from(m.skill), streak: Array.from(m.streak), weight: Array.from(m.weight), bounds };
        }
      }
      if (rig !== "bremse" || force !== 0 || r !== 0) return;
      let hurt = 0;
      let hj = -1;
      for (let j = 0; j < 10; j++)
        if (m.weight[j] < 0) {
          hurt++;
          hj = j;
        }
      if (hurt !== 1 || m.streak[hj] !== 3) return;
      // Der Gebremste selbst steht etwa dort, wo er hingehoert; seine vier Mitspieler sind alle
      // schlechter als ihr Rang ("gives you teammates who are worse than their rank").
      if (Math.abs(m.skill[hj] - m.rating[hj]) > 25) return;
      const a0 = hj < 5 ? 0 : 5;
      for (let j = a0; j < a0 + 5; j++) if (j !== hj && m.skill[j] > m.rating[j] - 15) return;
      // Nachteil des Teams mit dem Gebremsten im wahren Koennen (Punkte im Schnitt)
      let sA = 0;
      let sB = 0;
      for (let j = 0; j < 5; j++) sA += m.skill[j];
      for (let j = 5; j < 10; j++) sB += m.skill[j];
      const gap = ((hj < 5 ? sB - sA : sA - sB) / 5) as number;
      // nur Lobbys mitten in der Rangliste (Gold), damit das Bild einfach bleibt
      const mid = m.rating[hj] > bounds[2] + 20 && m.rating[hj] < bounds[3] - 20;
      if (mid && gap > best) {
        best = gap;
        lobby = { ids: Array.from(m.ids), rating: Array.from(m.rating), skill: Array.from(m.skill), streak: Array.from(m.streak), weight: Array.from(m.weight), bounds };
      }
    });
  }
  return { res, lobby: lobby as Lobby | null, top: top as Lobby | null, bounds, aw, awWon };
}

const str = (res: Uint8Array, id: number, n = R) => Array.from(res.subarray(id * R, id * R + n)).join("");
function longestLoss(res: Uint8Array, id: number, n: number) {
  let best = 0;
  let cur = 0;
  let at = 0;
  for (let t = 0; t < n; t++) {
    if (res[id * R + t]) cur = 0;
    else if (++cur > best) {
      best = cur;
      at = t - cur + 1;
    }
  }
  return { len: best, at };
}
const shareOf = (res: Uint8Array, n: number, len: number) => {
  let c = 0;
  for (let i = 0; i < N; i++) if (longestLoss(res, i, n).len >= len) c++;
  return c / N;
};
function same(a: number, b: number, what: string) {
  if (Math.abs(a - b) > 1e-9) throw new Error(`${what}: Bildlauf ${a}, laeufe.json ${b}. Der Lauf fuers Bild ist nicht der Lauf aus ranked-run.ts.`);
}

// Feste Zufallsreihenfolge der Spieler, daraus das erste Stueck von 100, das die Bedingung erfuellt.
function pickBlock(res: Uint8Array, seed: number, ok: (ids: number[]) => boolean) {
  const rnd = mulberry32(seed);
  const order = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let a = 0; a + 100 <= N; a += 100) {
    const ids = order.slice(a, a + 100);
    if (ok(ids)) return ids;
  }
  throw new Error("Kein Block von 100 Spielern erfuellt die Bedingung");
}
const count = (res: Uint8Array, ids: number[], n: number) => ids.filter((id) => longestLoss(res, id, n).len >= 7).length;

const t0 = Date.now();
const fair = run("ehrlich");
const f100 = shareOf(fair.res, 100, 7);
const f200 = shareOf(fair.res, 200, 7);
same(f100, sys("ehrlich").streaks100.loss["7"], "ehrlich, 100 Spiele");
same(f200, sys("ehrlich").streaks200.loss["7"], "ehrlich, 200 Spiele");
const rig = run("bremse");
const r100 = shareOf(rig.res, 100, 7);
same(r100, sys("bremse").streaks100.loss["7"], "bremse, 100 Spiele");
console.log(`Laeufe stimmen mit laeufe.json ueberein (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

const pct = (x: number) => Math.round(x * 100);
const blockFair = pickBlock(fair.res, 41, (ids) => count(fair.res, ids, 100) === pct(f100) && count(fair.res, ids, 200) === pct(f200));
const blockRig = pickBlock(rig.res, 42, (ids) => count(rig.res, ids, 100) === pct(r100));

// "You": fuenf gemischte Spiele, dann genau sieben Niederlagen, dann ein Sieg
let you = -1;
for (let i = 0; i < N && you < 0; i++) {
  const s = str(fair.res, i, 13);
  if (/^[01]{4}10{7}1$/.test(s) && s.slice(0, 5).split("1").length - 1 >= 2 && s.slice(0, 5).split("0").length - 1 >= 2) you = i;
}
if (you < 0) throw new Error("Kein passender Spielverlauf fuer den Einstieg");

// Laengste Serie
let longId = 0;
let longLen = 0;
for (let i = 0; i < N; i++) {
  const l = longestLoss(fair.res, i, R).len;
  if (l > longLen) {
    longLen = l;
    longId = i;
  }
}
if (longLen !== sys("ehrlich").streaks200.longestLoss.max) throw new Error(`Laengste Serie ${longLen}, laeufe.json ${sys("ehrlich").streaks200.longestLoss.max}`);

// Lobby: Raenge als LP auf einer durchgehenden Leiter (400 LP je Liga), wie in League of Legends
if (!rig.lobby) throw new Error("Keine passende Lobby");
const lob = rig.lobby as Lobby;
const lpOn = (b: number[]) => (x: number) => {
  let i = 0;
  while (i < b.length && x >= b[i]) i++;
  const lo = i === 0 ? b[0] - (b[1] - b[0]) : b[i - 1];
  const hi = i === b.length ? b[b.length - 1] + (b[b.length - 1] - b[b.length - 2]) : b[i];
  return Math.round(400 * (i + (x - lo) / (hi - lo)));
};
const lp = lpOn(lob.bounds);
const fairSplit = SPLITS[pickSplit(Float64Array.from(lob.rating), null, null, 0)];
const lobby = {
  players: lob.ids.map((id, j) => ({ lp: lp(lob.rating[j]), real: lp(lob.skill[j]), tier: TIERS[Math.min(TIERS.length - 1, Math.floor(lp(lob.rating[j]) / 400))], streak: lob.streak[j], braked: lob.weight[j] < 0 })),
  you: lob.weight.findIndex((w) => w < 0),
  rigged: [0, 1, 2, 3, 4], // Team A im gezinkten System: die ersten fuenf
  fair: Array.from(fairSplit.slice(0, 5)), // Team A im ehrlichen System (Spieler 0 ist immer dabei)
};

// ---------- Kapitel 2 bis 6 ----------

// Kapitel 2: das Spiel mit dem Ranghoechsten
if (!fair.top) throw new Error("Keine passende Lobby fuer den Ranghoechsten");
const topL = fair.top as Lobby;
const lpTop = lpOn(topL.bounds);
const topIdx = topL.rating.indexOf(Math.max(...topL.rating));
const top = { lp: topL.rating.map(lpTop), top: topIdx, teamA: [0, 1, 2, 3, 4] };

// Kapitel 4: wer schlaegt Alarm? Regel und Schwelle aus gruppe.json
const alarm = (run: { aw: Uint16Array; awWon: Uint16Array }, id: number) => run.aw[id] > 0 && run.awWon[id] / run.aw[id] < THR;
const alarmShare = (run: { aw: Uint16Array; awWon: Uint16Array }) => {
  let c = 0;
  let n = 0;
  for (let i = 0; i < N; i++) {
    if (run.aw[i] === 0) continue;
    n++;
    if (alarm(run, i)) c++;
  }
  return c / n;
};
// Die Ergebnisdateien zaehlen den Alarm an anderen Spielern (gruppe.json: 40.000, laeufe.json:
// 20.000 fuer die Haerte). Der Bildlauf (100.000) muss deshalb nicht auf die Stelle gleich sein,
// aber nah: hoechstens einen halben Punkt daneben. Im Bild steht die Zahl aus der Ergebnisdatei.
function sameRounded(a: number, b: number, what: string) {
  console.log(`${what}: Bildlauf ${(a * 100).toFixed(2)} von 100, Ergebnisdatei ${(b * 100).toFixed(2)} von 100`);
  if (Math.abs(a - b) > 0.005) throw new Error(`${what}: Bildlauf und Ergebnisdatei liegen mehr als einen halben Punkt auseinander`);
}
const hard = run("bremse", 150);
const keeps = run("verlierer");
const k100 = shareOf(keeps.res, 100, 7);
same(k100, sys("verlierer").streaks100.loss["7"], "verlierer, 100 Spiele");
const aFair = alarmShare(fair);
const aRig = alarmShare(rig);
const aHard = alarmShare(hard);
sameRounded(aFair, rule.falseAlarm, "Alarm ehrlich");
sameRounded(aRig, rule.detected, "Alarm bremse");
sameRounded(aHard, hard150.at200.detected, "Alarm bremse hart");
const alarms = (run: { aw: Uint16Array; awWon: Uint16Array }, ids: number[]) => ids.filter((id) => alarm(run, id)).length;
const pack = (run: { res: Uint8Array; aw: Uint16Array; awWon: Uint16Array }, ids: number[]) => ({
  games: ids.map((id) => str(run.res, id)),
  flag: ids.map((id) => (alarm(run, id) ? 1 : 0)),
  aw: ids.map((id) => run.aw[id]),
  awWon: ids.map((id) => run.awWon[id]),
});
const alarmFair = pack(fair, pickBlock(fair.res, 43, (ids) => alarms(fair, ids) === pct(rule.falseAlarm)));
const alarmRig = pack(rig, pickBlock(rig.res, 44, (ids) => alarms(rig, ids) === pct(rule.detected)));
const alarmHard = pack(hard, pickBlock(hard.res, 45, (ids) => alarms(hard, ids) === pct(hard150.at200.detected)));
const blockKeeps = pickBlock(keeps.res, 46, (ids) => count(keeps.res, ids, 100) === pct(k100));
console.log(`Alarm: ehrlich ${(aFair * 100).toFixed(1)}, bremse ${(aRig * 100).toFixed(1)}, bremse hart ${(aHard * 100).toFixed(1)} von 100; verlierer Serie ${(k100 * 100).toFixed(1)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);

// Kapitel 3: der Aufstieg, gerechnet wie in ranked-zusatz.ts (40.000 Spieler)
const NC = zusatz.params.n as number;
const CLIMB_N = 1000;
const CLIMB_R = 300;
const PATHS = 24;
function climbRun(rigName: Rig) {
  const lg = makeLeague({ ...base, n: NC, rig: rigName });
  for (let r = 0; r < zusatz.params.burn; r++) lg.playRound();
  for (let r = 0; r < zusatz.params.rounds; r++) lg.playRound(() => {});
  const bounds = tierBounds(lg.rating);
  const u = tierWidth(bounds);
  const ids: number[] = [];
  const taken = new Set<number>();
  while (ids.length < CLIMB_N) {
    const id = Math.floor(lg.rnd() * NC);
    if (taken.has(id) || lg.rating[id] < bounds[1] || lg.rating[id] >= bounds[4]) continue;
    taken.add(id);
    ids.push(id);
  }
  const idx = new Int32Array(NC).fill(-1);
  ids.forEach((id, i) => (idx[id] = i));
  for (const id of ids) {
    lg.rating[id] = lg.skill[id] - u;
    lg.streak[id] = 0;
  }
  const wins = Array.from({ length: CLIMB_N }, () => "");
  const sides = Array.from({ length: CLIMB_N }, () => ""); // f: im beguenstigten Team, h: im gebremsten, n: kein Eingriff
  const meanGap: number[] = [1];
  const paths: number[][] = Array.from({ length: PATHS }, () => [1]);
  let sortLobby: (Lobby & { you: number; round: number }) | null = null;
  let sortBest = 0;
  for (let r = 1; r <= CLIMB_R; r++) {
    lg.playRound((m) => {
      if (r > 100) return;
      let w = 0;
      let braked = 0;
      let bj = -1;
      let climbers = 0;
      let cj = -1;
      for (let j = 0; j < 10; j++) {
        w += j < 5 ? m.weight[j] : -m.weight[j];
        if (m.weight[j] < 0) {
          braked++;
          bj = j;
        }
        if (idx[m.ids[j]] >= 0) {
          climbers++;
          cj = j;
        }
      }
      for (let j = 0; j < 10; j++) {
        const ci = idx[m.ids[j]];
        if (ci < 0) continue;
        const mine = j < 5 ? w : -w;
        wins[ci] += (j < 5 ? m.wonA : !m.wonA) ? "1" : "0";
        sides[ci] += mine > 0 ? "f" : mine < 0 ? "h" : "n";
      }
      // Ein Spiel fuers Bild: genau ein Gebremster, seine vier Mitspieler alle schlechter als ihr Rang,
      // genau ein zu tief Eingestufter, und der steht im anderen Team. Erste Runde: Er steht dann
      // genau eine Liga unter seinem Koennen.
      if (rigName !== "bremse" || r !== 1 || braked !== 1 || climbers !== 1) return;
      if (bj < 5 === cj < 5) return;
      const a0 = bj < 5 ? 0 : 5;
      for (let j = a0; j < a0 + 5; j++) if (j !== bj && m.skill[j] > m.rating[j] - 15) return;
      if (m.rating[cj] < bounds[2] + 20 || m.rating[cj] > bounds[3] - 20) return;
      let sA = 0;
      let sB = 0;
      for (let j = 0; j < 5; j++) sA += m.skill[j];
      for (let j = 5; j < 10; j++) sB += m.skill[j];
      // Am liebsten ein Spiel, in dem im anderen Team niemand schlechter ist als sein Rang.
      const b0 = cj < 5 ? 0 : 5;
      let clean = 1000;
      for (let j = b0; j < b0 + 5; j++) if (m.skill[j] < m.rating[j]) clean = 0;
      const gap = (cj < 5 ? sA - sB : sB - sA) / 5 + clean;
      if (gap > sortBest) {
        sortBest = gap;
        sortLobby = { ids: Array.from(m.ids), rating: Array.from(m.rating), skill: Array.from(m.skill), streak: Array.from(m.streak), weight: Array.from(m.weight), bounds, you: cj, round: r };
      }
    });
    let g = 0;
    for (let i = 0; i < CLIMB_N; i++) {
      const gap = (lg.skill[ids[i]] - lg.rating[ids[i]]) / u;
      g += gap / CLIMB_N;
      if (i < PATHS) paths[i].push(Math.round(gap * 1000) / 1000);
    }
    meanGap.push(Math.round(g * 10000) / 10000);
  }
  const n1 = (s: string, ch: string) => s.split(ch).length - 1;
  return {
    wins,
    sides,
    meanGap,
    paths,
    sortLobby: sortLobby as (Lobby & { you: number; round: number }) | null,
    wins100: wins.reduce((a, s) => a + n1(s, "1"), 0) / CLIMB_N,
    fav100: sides.reduce((a, s) => a + n1(s, "f"), 0) / CLIMB_N,
    hurt100: sides.reduce((a, s) => a + n1(s, "h"), 0) / CLIMB_N,
    n1,
  };
}
const cFair = climbRun("ehrlich");
const cRig = climbRun("bremse");
const zc = (name: string) => zusatz.cases.find((r: any) => r.name === name).climb;
same(cFair.wins100, zc("ehrlich").wins100, "Aufstieg ehrlich, Siege in 100");
same(cRig.wins100, zc("bremse").wins100, "Aufstieg bremse, Siege in 100");
same(cRig.fav100, gruppe.under[0].favTeam, "Aufstieg bremse, beguenstigtes Team");
same(cRig.hurt100, gruppe.under[0].hurtTeam, "Aufstieg bremse, gebremstes Team");
console.log(`Aufstieg stimmt mit zusatz.json und gruppe.json ueberein (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
const exFair = cFair.wins.findIndex((s) => cFair.n1(s, "1") === Math.round(zc("ehrlich").wins100));
const exRig = cRig.sides.findIndex((s) => cRig.n1(s, "f") === Math.round(gruppe.under[0].favTeam) && cRig.n1(s, "h") === Math.round(gruppe.under[0].hurtTeam));
if (exFair < 0 || exRig < 0) throw new Error("Kein Beispielspieler fuer den Aufstieg");
if (!cRig.sortLobby) throw new Error("Kein Spiel fuer das Sortieren");
const sl = cRig.sortLobby;
const lpS = lpOn(sl.bounds);
const sortLobby = {
  players: sl.ids.map((_, j) => ({ lp: lpS(sl.rating[j]), real: lpS(sl.skill[j]), tier: TIERS[Math.min(TIERS.length - 1, Math.floor(lpS(sl.rating[j]) / 400))], streak: sl.streak[j], braked: sl.weight[j] < 0 })),
  you: sl.you,
  braked: sl.weight.findIndex((w) => w < 0),
  teamA: [0, 1, 2, 3, 4],
};
const climb = {
  fair: { mean: cFair.meanGap, paths: cFair.paths, example: cFair.wins[exFair] },
  rigged: { mean: cRig.meanGap, paths: cRig.paths, example: cRig.wins[exRig], sides: cRig.sides[exRig] },
  sortLobby,
};

const clip = {
  games: R,
  you: str(fair.res, you, 13),
  blockFair: blockFair.map((id) => str(fair.res, id)),
  blockRig: blockRig.map((id) => str(rig.res, id, 100)),
  longest: { games: str(fair.res, longId), at: longestLoss(fair.res, longId, R).at, len: longLen },
  pair: { fair: str(fair.res, blockFair[0], 40), rigged: str(rig.res, blockRig[0], 40) },
  lobby,
  top,
  alarmFair,
  alarmRig,
  alarmHard,
  blockKeeps: blockKeeps.map((id) => str(keeps.res, id, 100)),
  climb,
};
mkdirSync("src/sims/ranked/clips", { recursive: true });
writeFileSync("src/sims/ranked/clips/e04.json", JSON.stringify(clip));

const z = (name: string) => zusatz.cases.find((r: any) => r.name === name);
const results = {
  players: N,
  games: R,
  streak: {
    fair100: f100,
    fair200: f200,
    rigged100: r100,
    keeps100: sys("verlierer").streaks100.loss["7"],
    longest: longLen,
  },
  climb: { fair: z("ehrlich").climb.wins100, rigged: z("bremse").climb.wins100, fairMedian: z("ehrlich").climb.gamesMedian, favoured: gruppe.under[0].favTeam, hurt: gruppe.under[0].hurtTeam, riggedGames: gruppe.sides[0].riggedShare },
  after3: { fair: 1 - z("ehrlich").afterWins.lostNext, rigged: 1 - z("bremse").afterWins.lostNext, strong: 1 - z("bremse hart (150)").afterWins.lostNext, moments: z("ehrlich").afterWins.moments, momentsRun: laeufe.detect200.find((d: any) => d.rig === "bremse").at200.gamesAfterWins.honest, lose3Fair: z("ehrlich").afterWins.lostNextThree, lose3Rigged: z("bremse").afterWins.lostNextThree },
  find: gruppe.pooled,
  // Kapitel 2 bis 6
  mates: { topLower: sys("ehrlich").mates.topMatesLowerOnPaper, topLowerRigged: sys("bremse").mates.topMatesLowerOnPaper },
  climbWide: Number(/sigma 400 .*Siege in 100: ([\d.]+)/.exec(readFileSync(`${DIR}/aufstieg-weit.txt`, "utf8"))![1]),
  after1: {
    rigged: { afterWin: sys("bremse").after.find((a: any) => a.len === 1).afterWins, afterLoss: sys("bremse").after.find((a: any) => a.len === 1).afterLosses },
    keeps: { afterWin: sys("verlierer").after.find((a: any) => a.len === 1).afterWins, afterLoss: sys("verlierer").after.find((a: any) => a.len === 1).afterLosses },
  },
  test: {
    threshold: THR,
    fairAlone: rule.falseAlarm,
    riggedAlone: rule.detected,
    strongAlone: hard150.at200.detected,
    long2000: laeufe.detectLong.find((d: any) => d.rig === "bremse").windows.find((w: any) => w.games === 2000).afterWinsLow.detected,
    group10: gruppe.pooled.find((r: any) => r.system === "bremse" && r.size === 10 && r.rule === rule.rule).detected,
    group100: gruppe.pooled.find((r: any) => r.system === "bremse" && r.size === 100 && r.rule === rule.rule).detected,
    // "with the best rule I found": die beste Regel im Hauptlauf (laeufe.json, 100.000 Spieler, 200 Spiele)
    keepsAlone: Math.max(...Object.values(laeufe.detect200.find((d: any) => d.rig === "verlierer").at200).map((v: any) => (typeof v.detected === "number" ? v.detected : 0))),
  },
};
mkdirSync("src/episodes/e04", { recursive: true });
writeFileSync("src/episodes/e04/results.json", JSON.stringify(results, null, 1));

console.log(`you: ${clip.you}`);
console.log(`blockFair: ${count(fair.res, blockFair, 100)} von 100 nach 100 Spielen, ${count(fair.res, blockFair, 200)} nach 200`);
console.log(`blockRig: ${count(rig.res, blockRig, 100)} von 100`);
console.log(`longest: ${longLen} ab Spiel ${clip.longest.at}`);
console.log("lobby:");
lobby.players.forEach((p, j) => console.log(`  ${j} ${p.tier.padEnd(9)} ${p.lp} LP  wahr ${p.real}  Serie ${p.streak}${p.braked ? "  GEBREMST" : ""}  ${j < 5 ? "A" : "B"} gezinkt, ${lobby.fair.includes(j) ? "A" : "B"} ehrlich`));
const avg = (idx: number[], key: "lp" | "real") => idx.reduce((a, j) => a + lobby.players[j][key], 0) / idx.length;
const others = (a: number[]) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((j) => !a.includes(j));
console.log(`  gezinkt: Rang ${avg(lobby.rigged, "lp").toFixed(0)} gegen ${avg(others(lobby.rigged), "lp").toFixed(0)}, wahr ${avg(lobby.rigged, "real").toFixed(0)} gegen ${avg(others(lobby.rigged), "real").toFixed(0)}`);
console.log(`  ehrlich: Rang ${avg(lobby.fair, "lp").toFixed(0)} gegen ${avg(others(lobby.fair), "lp").toFixed(0)}, wahr ${avg(lobby.fair, "real").toFixed(0)} gegen ${avg(others(lobby.fair), "real").toFixed(0)}`);
console.log(`top: Spieler ${top.top}, Raenge ${top.lp.join(" ")}`);
console.log(`alarm: ehrlich ${alarmFair.flag.reduce((a: number, b: number) => a + b, 0)}, bremse ${alarmRig.flag.reduce((a: number, b: number) => a + b, 0)}, bremse hart ${alarmHard.flag.reduce((a: number, b: number) => a + b, 0)} von 100; verlierer Serie ${count(keeps.res, blockKeeps, 100)} von 100`);
console.log(`Aufstieg: Beispiel ehrlich ${cFair.n1(climb.fair.example, "1")} Siege; Beispiel bremse ${cRig.n1(climb.rigged.sides, "f")} beguenstigt, ${cRig.n1(climb.rigged.sides, "h")} gebremst, ${cRig.n1(climb.rigged.example, "1")} Siege`);
console.log("sortLobby:");
sortLobby.players.forEach((p, j) => console.log(`  ${j} ${p.tier.padEnd(9)} ${p.lp} LP  wahr ${p.real}  Serie ${p.streak}${p.braked ? "  GEBREMST" : ""}${j === sortLobby.you ? "  ZU TIEF" : ""}  ${j < 5 ? "A" : "B"}`));
console.log(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(0)} s`);
