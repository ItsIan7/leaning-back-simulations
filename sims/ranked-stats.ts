// Folge 4: Zaehlwerk fuer die Laeufe. Haelt je Spieler fest, was er in seinen eigenen Spielen sieht.
import type { Match } from "../src/sims/ranked/model.ts";

export const AFTER = [1, 2, 3, 5]; // "nach mindestens so vielen Siegen bzw. Niederlagen in Folge"
const A3 = AFTER.indexOf(3);

export type Snapshot = {
  games: number;
  wins: Int32Array;
  maxL: Int32Array; // laengste Niederlagenserie bisher
  maxW: Int32Array;
  aWg: Int32Array; // Spiele direkt nach mindestens 3 Siegen in Folge
  aWw: Int32Array; // davon gewonnen
  aLg: Int32Array; // Spiele direkt nach mindestens 3 Niederlagen in Folge
  aLw: Int32Array;
  rep: Int32Array; // Spiele mit demselben Ergebnis wie das Spiel davor
  swing: Float64Array; // hoechste minus niedrigste Wertung bisher
};

export function makeTracker(n: number, checkpoints: number[]) {
  const cur = new Int32Array(n);
  const wins = new Int32Array(n);
  const maxL = new Int32Array(n);
  const maxW = new Int32Array(n);
  const rep = new Int32Array(n);
  const rMin = new Float64Array(n).fill(Infinity);
  const rMax = new Float64Array(n).fill(-Infinity);
  const aLg = AFTER.map(() => new Int32Array(n));
  const aLw = AFTER.map(() => new Int32Array(n));
  const aWg = AFTER.map(() => new Int32Array(n));
  const aWw = AFTER.map(() => new Int32Array(n));
  const snaps: Snapshot[] = [];
  let games = 0;
  let inRound = 0;

  // Summen ueber alle Spieler und Spiele
  const g = {
    playerGames: 0,
    // Mitspieler minus Gegner, wahres Koennen im Schnitt: alle Spiele, Siege, Niederlagen
    mfSkill: [0, 0, 0],
    mfRating: [0, 0, 0],
    mfCount: [0, 0, 0],
    // der Spieler mit der hoechsten Wertung in der Lobby
    top: 0,
    topMatesLower: 0,
    topMatesLowerSkill: 0,
    // Spiele nach Absicht des Systems: Index 0 = gebremst (-1), 1 = nichts, 2 = geholfen (+1)
    byW: [0, 0, 0],
    byWp: [0, 0, 0],
    byWwins: [0, 0, 0],
    byWmf: [0, 0, 0],
    // Wie gut sind die Spiele ausgeglichen?
    matches: 0,
    paperAbs: 0,
    paperMax: 0,
    trueAbs: 0,
    true4555: 0, // Anteil der Spiele mit wahrer Siegchance zwischen 45 und 55 %
    true4060: 0,
    // Eichung: Spiele nach wahrer Siegchance von Team A in 10 Faechern
    calN: new Float64Array(10),
    calP: new Float64Array(10),
    calW: new Float64Array(10),
    winsA: 0,
    lobbySpread: 0, // hoechste minus niedrigste Wertung in der Lobby
  };

  function onMatch(m: Match) {
    let rA = 0;
    let rB = 0;
    let sA = 0;
    let sB = 0;
    let top = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < 10; j++) {
      if (j < 5) {
        rA += m.rating[j];
        sA += m.skill[j];
      } else {
        rB += m.rating[j];
        sB += m.skill[j];
      }
      if (m.rating[j] > m.rating[top]) top = j;
      if (m.rating[j] < lo) lo = m.rating[j];
      if (m.rating[j] > hi) hi = m.rating[j];
    }
    g.matches++;
    g.lobbySpread += hi - lo;
    const pe = Math.abs(m.eA - 0.5);
    g.paperAbs += pe;
    if (pe > g.paperMax) g.paperMax = pe;
    g.trueAbs += Math.abs(m.pA - 0.5);
    if (m.pA >= 0.45 && m.pA <= 0.55) g.true4555++;
    if (m.pA >= 0.4 && m.pA <= 0.6) g.true4060++;
    const bin = Math.min(9, Math.floor(m.pA * 10));
    g.calN[bin]++;
    g.calP[bin] += m.pA;
    if (m.wonA) {
      g.calW[bin]++;
      g.winsA++;
    }
    for (let j = 0; j < 10; j++) {
      const id = m.ids[j];
      const inA = j < 5;
      const won = inA ? m.wonA : !m.wonA;
      const p = inA ? m.pA : 1 - m.pA;
      const mateS = ((inA ? sA : sB) - m.skill[j]) / 4;
      const foeS = (inA ? sB : sA) / 5;
      const mateR = ((inA ? rA : rB) - m.rating[j]) / 4;
      const foeR = (inA ? rB : rA) / 5;
      g.playerGames++;
      const wl = won ? 1 : 2;
      g.mfSkill[0] += mateS - foeS;
      g.mfRating[0] += mateR - foeR;
      g.mfCount[0]++;
      g.mfSkill[wl] += mateS - foeS;
      g.mfRating[wl] += mateR - foeR;
      g.mfCount[wl]++;
      if (j === top) {
        g.top++;
        if (mateR < foeR) g.topMatesLower++;
        if (mateS < foeS) g.topMatesLowerSkill++;
      }
      const wi = m.weight[j] + 1;
      g.byW[wi]++;
      g.byWp[wi] += p;
      g.byWmf[wi] += mateS - foeS;
      if (won) g.byWwins[wi]++;

      const c = cur[id];
      for (let t = 0; t < AFTER.length; t++) {
        if (c >= AFTER[t]) {
          aWg[t][id]++;
          if (won) aWw[t][id]++;
        } else if (c <= -AFTER[t]) {
          aLg[t][id]++;
          if (won) aLw[t][id]++;
        }
      }
      if (games > 0 && (won ? c > 0 : c < 0)) rep[id]++;
      if (won) {
        wins[id]++;
        cur[id] = c > 0 ? c + 1 : 1;
        if (cur[id] > maxW[id]) maxW[id] = cur[id];
      } else {
        cur[id] = c < 0 ? c - 1 : -1;
        if (-cur[id] > maxL[id]) maxL[id] = -cur[id];
      }
      const r = m.rating[j];
      if (r < rMin[id]) rMin[id] = r;
      if (r > rMax[id]) rMax[id] = r;
    }
    inRound += 10;
    if (inRound === n) {
      inRound = 0;
      games++;
      if (checkpoints.includes(games)) {
        const swing = new Float64Array(n);
        for (let i = 0; i < n; i++) swing[i] = rMax[i] - rMin[i];
        snaps.push({
          games,
          wins: wins.slice(),
          maxL: maxL.slice(),
          maxW: maxW.slice(),
          aWg: aWg[A3].slice(),
          aWw: aWw[A3].slice(),
          aLg: aLg[A3].slice(),
          aLw: aLw[A3].slice(),
          rep: rep.slice(),
          swing,
        });
      }
    }
  }

  /** Siegquote direkt nach mindestens AFTER[t] Niederlagen bzw. Siegen, ueber alle Spieler. */
  function afterTable() {
    return AFTER.map((len, t) => {
      let lg = 0;
      let lw = 0;
      let wg = 0;
      let ww = 0;
      for (let i = 0; i < n; i++) {
        lg += aLg[t][i];
        lw += aLw[t][i];
        wg += aWg[t][i];
        ww += aWw[t][i];
      }
      return { len, afterLosses: lw / lg, afterLossesGames: lg, afterWins: ww / wg, afterWinsGames: wg };
    });
  }

  return { onMatch, g, snaps, afterTable, games: () => games };
}

export const share = (a: ArrayLike<number>, f: (x: number) => boolean) => {
  let c = 0;
  for (let i = 0; i < a.length; i++) if (f(a[i])) c++;
  return c / a.length;
};

export function quantile(a: ArrayLike<number>, q: number) {
  const s = Float64Array.from(a as ArrayLike<number>).filter((x) => !Number.isNaN(x)).sort();
  if (s.length === 0) return NaN;
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))];
}

/** Was ein einzelner Spieler aus seinen eigenen Spielen ausrechnen kann. NaN, wenn er zu wenige passende Spiele hat. */
export function playerStats(s: Snapshot) {
  const n = s.wins.length;
  const afterWins = new Float64Array(n);
  const afterLosses = new Float64Array(n);
  const cont = new Float64Array(n);
  const repeat = new Float64Array(n);
  const maxL = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    afterWins[i] = s.aWg[i] >= 5 ? s.aWw[i] / s.aWg[i] : NaN;
    afterLosses[i] = s.aLg[i] >= 5 ? s.aLw[i] / s.aLg[i] : NaN;
    const cg = s.aWg[i] + s.aLg[i];
    cont[i] = cg >= 5 ? (s.aWw[i] + s.aLg[i] - s.aLw[i]) / cg : NaN;
    repeat[i] = s.rep[i] / (s.games - 1);
    maxL[i] = s.maxL[i];
  }
  return { afterWins, afterLosses, cont, repeat, maxL };
}

/**
 * Ein Spieler schlaegt Alarm, wenn sein Wert ausserhalb dessen liegt, was 95 % der Spieler im ehrlichen
 * System sehen. Gibt zurueck, wie viele im ehrlichen System faelschlich Alarm schlagen und wie viele im
 * gezinkten System zu Recht.
 */
export function alarm(honest: Float64Array, rigged: Float64Array, tail: "low" | "high") {
  const q = quantile(honest, tail === "low" ? 0.05 : 0.95);
  const hit = (x: number) => !Number.isNaN(x) && (tail === "low" ? x < q : x > q);
  return { threshold: q, falseAlarm: share(honest, hit), detected: share(rigged, hit) };
}
