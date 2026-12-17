// Folge 4: Ist Ranked manipuliert? Eine Rangliste fuer Spiele 5 gegen 5.
//
// Jeder Spieler hat ein festes wahres Koennen (skill) und eine Wertung (rating), die das
// System fuehrt. Beides in Punkten. Die Staerke eines Teams ist der Schnitt seiner fuenf Spieler.
// Liegt ein Team im Schnitt 400 Punkte vorn, gewinnt es 10 von 11 Spielen (uebliche Elo-Formel).
// Ein einzelner Spieler, der d Punkte besser ist als die neun anderen, hebt den Schnitt um d/5.
//
// Eine Runde: Alle Spieler suchen ein Spiel. Sie werden nach Wertung sortiert (mit etwas Zufall,
// weil eine Lobby nie genau gleich starke Spieler findet) und zu zehnt in Lobbys gesetzt.
// Dann werden die zehn auf zwei Teams verteilt. Das Spiel entscheidet das wahre Koennen,
// die Wertung aendert sich nach dem Ergebnis.
//
// Vier Systeme, sie unterscheiden sich nur darin, wie die zehn verteilt werden:
//   ehrlich    Die Aufteilung, bei der die beiden Teams auf dem Papier (nach Wertung) am gleichsten sind.
//   bremse     Wer gerade eine Siegesserie hat, bekommt die Mitspieler, die schlechter sind als ihre Wertung.
//   fuenfzig   Wie bremse, und wer eine Niederlagenserie hat, bekommt die besseren Mitspieler.
//   verlierer  Umgekehrt: Wer verliert, bekommt die schlechteren Mitspieler, wer gewinnt, die besseren.
// Seit Folge 5 dazu (steht nicht in RIGS, die Laeufe von Folge 4 bleiben dadurch unveraendert):
//   ausgleich  Das System kennt das wahre Koennen und teilt die zehn so auf, dass beide Teams in Wahrheit
//              moeglichst gleich stark sind. Wer besser ist als seine Wertung, bekommt dafuer die schwaecheren
//              Mitspieler. Gewertet wird weiter nur Sieg oder Niederlage. Das ist die "erzwungene 50-%-Quote",
//              wie Spieler sie beschreiben. tol begrenzt, wie ungleich die Teams dabei auf dem Papier werden duerfen.
// Die gezinkten Systeme kennen das wahre Koennen. Auf dem Papier bleiben ihre Teams fast gleich (tol).
// Mit der Aufteilung allein druecken sie die Siegchance nur auf rund 44 %. Fuer die Frage "und wenn es viel
// haerter zinkt?" gibt es den Regler force: Er verschiebt die wahre Staerke zusaetzlich um so viele Punkte
// gegen die Gebremsten. Das steht fuer Mittel, die das Modell nicht nachbaut (groessere Auswahl an Spielern,
// Wissen ueber Tagesform), und ist eine reine Was-waere-wenn-Annahme.
//
// Anker: Sind die Teams auf dem Papier immer gleich stark, bringt jedes Spiel genau +k/2 oder -k/2.
// Die Reihenfolge der Spieler stimmt dann weiter, aber nichts haelt die Abstaende fest: Die Rangliste
// zieht sich mit jeder Runde weiter auseinander (gemessen: die Varianz der Wertungen waechst je Runde um
// k*k/4). Echte Ranglisten halten dagegen, etwa mit festen Anteilen je Liga und mit dem Zusammenschieben
// zum Saisonstart. Hier: Nach jeder Runde werden alle Wertungen um den Mittelwert so gestaucht, dass ihre
// Streuung gleich bleibt. Reihenfolge und Summe aendern sich dadurch nicht.

export function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeGauss(rnd: () => number) {
  let spare = 0;
  let has = false;
  return () => {
    if (has) {
      has = false;
      return spare;
    }
    let u = 0;
    while (u < 1e-12) u = rnd();
    const r = Math.sqrt(-2 * Math.log(u));
    const a = 2 * Math.PI * rnd();
    spare = r * Math.sin(a);
    has = true;
    return r * Math.cos(a);
  };
}

export type Rig = "ehrlich" | "bremse" | "fuenfzig" | "verlierer" | "ausgleich";
export const RIGS: Rig[] = ["ehrlich", "bremse", "fuenfzig", "verlierer"];

export type Params = {
  n: number; // Spieler, Vielfaches von 10
  sigma: number; // Streuung des wahren Koennens in Punkten
  k: number; // um so viele Punkte unterscheiden sich Sieg und Niederlage in einem ausgeglichenen Spiel
  jitter: number; // Zufall bei der Suche: so ungleich sind die Wertungen in einer Lobby (Streuung in Punkten)
  rig: Rig;
  streak: number; // ab dieser Serie greift ein gezinktes System ein
  rigNoise: number; // wie ungenau ein gezinktes System das wahre Koennen kennt (Streuung in Punkten, 0 = genau)
  tol: number; // so viele Punkte duerfen die Teams eines gezinkten Systems auf dem Papier schlechter ausgeglichen sein
  force: number; // Haerteregler: so viele Punkte im Team-Schnitt legt ein gezinktes System verdeckt obendrauf (0 = nur die Aufteilung)
  initErr: number; // Streuung von Wertung minus Koennen am Anfang (nahe am Gleichgewicht waehlen)
  anchor: boolean; // die Breite der Rangliste wird festgehalten (siehe unten)
  seed: number;
};

export const SCALE = 400;
/** Siegchance eines Teams, das im Schnitt um diff Punkte vorn liegt. */
export const expected = (diff: number) => 1 / (1 + Math.pow(10, -diff / SCALE));

// Anteile der Ligen in League of Legends, Solo/Duo, alle Regionen (Quelle: QUELLEN.md, Abschnitt 4).
export const TIERS = ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Diamond", "Master+"];
export const TIER_SHARE = [3.7, 15.7, 20.7, 23.3, 18.4, 13.5, 3.9, 0.74];

/** Grenzen der Ligen in Punkten: bounds[i] ist die untere Grenze von TIERS[i + 1]. */
export function tierBounds(rating: Float64Array) {
  const sorted = Float64Array.from(rating).sort();
  const total = TIER_SHARE.reduce((a, b) => a + b, 0);
  const bounds: number[] = [];
  let acc = 0;
  for (let i = 0; i < TIER_SHARE.length - 1; i++) {
    acc += TIER_SHARE[i];
    bounds.push(sorted[Math.min(sorted.length - 1, Math.floor((acc / total) * sorted.length))]);
  }
  return bounds;
}

/** Breite einer Liga in Punkten: Mittel aus Silver, Gold und Platinum. */
export function tierWidth(bounds: number[]) {
  // bounds[1] = Anfang Silver, bounds[4] = Anfang Emerald
  return (bounds[4] - bounds[1]) / 3;
}

// Alle 126 Arten, zehn Spieler auf zwei Fuenferteams zu verteilen. Spieler 0 ist immer in Team A.
export const SPLITS: Uint8Array[] = (() => {
  const out: Uint8Array[] = [];
  for (let mask = 0; mask < 1024; mask++) {
    if (!(mask & 1)) continue;
    let bits = 0;
    for (let b = 0; b < 10; b++) if (mask & (1 << b)) bits++;
    if (bits !== 5) continue;
    const a: number[] = [];
    const bb: number[] = [];
    for (let b = 0; b < 10; b++) (mask & (1 << b) ? a : bb).push(b);
    out.push(Uint8Array.from([...a, ...bb]));
  }
  return out;
})();

const diffBuf = new Float64Array(SPLITS.length);

/**
 * Waehlt die Aufteilung einer Lobby. r = Wertungen, est = was das System ueber das Koennen weiss,
 * w = je Spieler -1 (soll verlieren), +1 (soll gewinnen) oder 0. Gibt den Index in SPLITS zurueck.
 * Ohne Gewichte: die auf dem Papier ausgeglichenste Aufteilung.
 */
export function pickSplit(r: Float64Array, est: Float64Array | null, w: Int8Array | null, tol: number) {
  let rTot = 0;
  for (let i = 0; i < 10; i++) rTot += r[i];
  let best = 0;
  let bestDiff = Infinity;
  for (let s = 0; s < SPLITS.length; s++) {
    const sp = SPLITS[s];
    const d = Math.abs(2 * (r[sp[0]] + r[sp[1]] + r[sp[2]] + r[sp[3]] + r[sp[4]]) - rTot) / 5;
    diffBuf[s] = d;
    if (d < bestDiff) {
      bestDiff = d;
      best = s;
    }
  }
  if (!w || !est) return best;
  let wTot = 0;
  let eTot = 0;
  for (let i = 0; i < 10; i++) {
    wTot += w[i];
    eTot += est[i];
  }
  let any = false;
  for (let i = 0; i < 10; i++) if (w[i] !== 0) any = true;
  if (!any) return best;
  let rigged = -1;
  let bestScore = 0;
  const limit = bestDiff + tol;
  for (let s = 0; s < SPLITS.length; s++) {
    if (diffBuf[s] > limit) continue;
    const sp = SPLITS[s];
    const c = 2 * (w[sp[0]] + w[sp[1]] + w[sp[2]] + w[sp[3]] + w[sp[4]]) - wTot;
    if (c === 0) continue;
    const score = c * (2 * (est[sp[0]] + est[sp[1]] + est[sp[2]] + est[sp[3]] + est[sp[4]]) - eTot);
    if (score > bestScore) {
      bestScore = score;
      rigged = s;
    }
  }
  return rigged >= 0 ? rigged : best;
}

/**
 * Aufteilung fuer das System "ausgleich": unter allen Aufteilungen, die auf dem Papier hoechstens tol Punkte
 * schlechter ausgeglichen sind als die beste, diejenige, bei der die Teams nach est (dem Wissen des Systems
 * ueber das Koennen) am gleichsten sind.
 */
export function pickEven(r: Float64Array, est: Float64Array, tol: number) {
  let rTot = 0;
  let eTot = 0;
  for (let i = 0; i < 10; i++) {
    rTot += r[i];
    eTot += est[i];
  }
  let bestDiff = Infinity;
  for (let s = 0; s < SPLITS.length; s++) {
    const sp = SPLITS[s];
    const d = Math.abs(2 * (r[sp[0]] + r[sp[1]] + r[sp[2]] + r[sp[3]] + r[sp[4]]) - rTot) / 5;
    diffBuf[s] = d;
    if (d < bestDiff) bestDiff = d;
  }
  const limit = bestDiff + tol;
  let even = 0;
  let evenDiff = Infinity;
  for (let s = 0; s < SPLITS.length; s++) {
    if (diffBuf[s] > limit) continue;
    const sp = SPLITS[s];
    const d = Math.abs(2 * (est[sp[0]] + est[sp[1]] + est[sp[2]] + est[sp[3]] + est[sp[4]]) - eTot);
    if (d < evenDiff) {
      evenDiff = d;
      even = s;
    }
  }
  return even;
}

export type Match = {
  ids: Int32Array; // die zehn Spieler, die ersten fuenf sind Team A
  rating: Float64Array; // Wertung vor dem Spiel, gleiche Reihenfolge
  skill: Float64Array; // wahres Koennen, gleiche Reihenfolge
  streak: Int32Array; // Serie vor dem Spiel: > 0 Siege in Folge, < 0 Niederlagen in Folge
  weight: Int8Array; // was das System mit dem Spieler vorhatte: -1 bremsen, +1 helfen, 0 nichts
  pA: number; // wahre Siegchance von Team A
  eA: number; // Siegchance von Team A auf dem Papier
  wonA: boolean;
};

export function weightOf(rig: Rig, streak: number, from: number): number {
  if (rig === "ehrlich" || rig === "ausgleich") return 0;
  if (streak >= from) return rig === "verlierer" ? 1 : -1;
  if (streak <= -from) return rig === "verlierer" ? -1 : rig === "fuenfzig" ? 1 : 0;
  return 0;
}

export function makeLeague(p: Params) {
  if (p.n % 10 !== 0) throw new Error("n muss ein Vielfaches von 10 sein");
  const n = p.n;
  const rnd = mulberry32(p.seed);
  const gauss = makeGauss(rnd);
  const skill = new Float64Array(n);
  const rating = new Float64Array(n);
  const streak = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    skill[i] = p.sigma * gauss();
    rating[i] = skill[i] + p.initErr * gauss();
  }
  const mult = 2 ** Math.ceil(Math.log2(n));
  const keys = new Float64Array(n);
  const lobR = new Float64Array(10);
  const lobS = new Float64Array(10);
  const lobE = new Float64Array(10);
  const lobW = new Int8Array(10);
  const lobI = new Int32Array(10);
  const lobK = new Int32Array(10);
  const m: Match = {
    ids: new Int32Array(10),
    rating: new Float64Array(10),
    skill: new Float64Array(10),
    streak: new Int32Array(10),
    weight: new Int8Array(10),
    pA: 0.5,
    eA: 0.5,
    wonA: false,
  };
  let rounds = 0;
  const rigged = p.rig !== "ehrlich";
  const spread = () => {
    let sum = 0;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      sum += rating[i];
      sq += rating[i] * rating[i];
    }
    const mean = sum / n;
    return { mean, sd: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
  };
  const target = spread().sd;

  function playRound(onMatch?: (m: Match) => void) {
    for (let i = 0; i < n; i++) {
      const key = rating[i] + p.jitter * gauss() + (rnd() - 0.5) * 0.1;
      keys[i] = Math.round((key + 100000) * 16) * mult + i;
    }
    keys.sort();
    for (let g = 0; g < n; g += 10) {
      for (let j = 0; j < 10; j++) {
        const kk = keys[g + j];
        const id = kk - Math.floor(kk / mult) * mult;
        lobI[j] = id;
        lobR[j] = rating[id];
        lobS[j] = skill[id];
        lobK[j] = streak[id];
        if (rigged) {
          lobW[j] = weightOf(p.rig, streak[id], p.streak);
          lobE[j] = p.rigNoise > 0 ? skill[id] + p.rigNoise * gauss() : skill[id];
        }
      }
      const sp = SPLITS[p.rig === "ausgleich" ? pickEven(lobR, lobE, p.tol) : rigged ? pickSplit(lobR, lobE, lobW, p.tol) : pickSplit(lobR, null, null, 0)];
      let rA = 0;
      let rB = 0;
      let sA = 0;
      let sB = 0;
      for (let j = 0; j < 10; j++) {
        const q = sp[j];
        m.ids[j] = lobI[q];
        m.rating[j] = lobR[q];
        m.skill[j] = lobS[q];
        m.streak[j] = lobK[q];
        m.weight[j] = rigged ? lobW[q] : 0;
        if (j < 5) {
          rA += lobR[q];
          sA += lobS[q];
        } else {
          rB += lobR[q];
          sB += lobS[q];
        }
      }
      let push = 0;
      if (rigged && p.force > 0) {
        let c = 0;
        for (let j = 0; j < 10; j++) c += j < 5 ? m.weight[j] : -m.weight[j];
        push = c > 0 ? p.force : c < 0 ? -p.force : 0;
      }
      m.pA = expected((sA - sB) / 5 + push);
      m.eA = expected((rA - rB) / 5);
      m.wonA = rnd() < m.pA;
      const delta = p.k * ((m.wonA ? 1 : 0) - m.eA);
      for (let j = 0; j < 10; j++) {
        const id = m.ids[j];
        const won = j < 5 ? m.wonA : !m.wonA;
        rating[id] += j < 5 ? delta : -delta;
        const s = streak[id];
        streak[id] = won ? (s > 0 ? s + 1 : 1) : s < 0 ? s - 1 : -1;
      }
      if (onMatch) onMatch(m);
    }
    if (p.anchor && target > 0) {
      const { mean, sd } = spread();
      const f = target / sd;
      for (let i = 0; i < n; i++) rating[i] = mean + (rating[i] - mean) * f;
    }
    rounds++;
  }

  return { p, skill, rating, streak, playRound, rounds: () => rounds, rnd, gauss };
}

export type League = ReturnType<typeof makeLeague>;

/**
 * Faustformel fuer das Gleichgewicht. Liegt die Wertung um e ueber dem Koennen, sinkt die Siegchance
 * um rund e * ln(10) / 400 / 5 / 4. Daraus: Streuung von Wertung minus Koennen = Wurzel(k * 434).
 * stepsPerTier: so viele Siege am Stueck braucht man fuer eine ganze Liga (League of Legends: rund 18,
 * bei 400 LP je Liga und gut 20 LP je Sieg).
 */
export function calibrate(sigma: number, stepsPerTier: number) {
  let k = 20;
  let err = 0;
  let tier = 0;
  for (let it = 0; it < 50; it++) {
    err = Math.sqrt(k * 434.3);
    tier = 0.59 * Math.sqrt(sigma * sigma + err * err);
    k = (2 * tier) / stepsPerTier;
  }
  return { k, err, tier };
}

/** Genau gerechnet: Chance auf mindestens eine Serie von len Niederlagen in games Spielen, bei Siegchance pWin. */
export function exactRun(games: number, len: number, pWin: number) {
  // state[j] = Wahrscheinlichkeit, gerade j Niederlagen in Folge zu haben und noch keine Serie voll.
  let state = new Float64Array(len);
  state[0] = 1;
  let hit = 0;
  for (let g = 0; g < games; g++) {
    const next = new Float64Array(len);
    for (let j = 0; j < len; j++) {
      const x = state[j];
      if (x === 0) continue;
      next[0] += x * pWin;
      if (j + 1 === len) hit += x * (1 - pWin);
      else next[j + 1] += x * (1 - pWin);
    }
    state = next;
  }
  return hit;
}
