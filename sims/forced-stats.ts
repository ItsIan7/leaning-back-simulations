// Folge 5: Zaehlwerke fuer die Laeufe zur erzwungenen 50-%-Quote.

/** Steigung von Wertung gegen Koennen (1 = die Wertung bildet das Koennen ab, 0 = sie sagt nichts). */
export function slopeOf(skill: Float64Array, rating: Float64Array) {
  const n = skill.length;
  let ms = 0;
  let mr = 0;
  for (let i = 0; i < n; i++) {
    ms += skill[i];
    mr += rating[i];
  }
  ms /= n;
  mr /= n;
  let css = 0;
  let crs = 0;
  for (let i = 0; i < n; i++) {
    css += (skill[i] - ms) * (skill[i] - ms);
    crs += (skill[i] - ms) * (rating[i] - mr);
  }
  return crs / css;
}

/** Korrelation zwischen Koennen und Wertung. */
export function corrOf(skill: Float64Array, rating: Float64Array) {
  const n = skill.length;
  let ms = 0;
  let mr = 0;
  for (let i = 0; i < n; i++) {
    ms += skill[i];
    mr += rating[i];
  }
  ms /= n;
  mr /= n;
  let css = 0;
  let crs = 0;
  let crr = 0;
  for (let i = 0; i < n; i++) {
    css += (skill[i] - ms) * (skill[i] - ms);
    crs += (skill[i] - ms) * (rating[i] - mr);
    crr += (rating[i] - mr) * (rating[i] - mr);
  }
  return crs / Math.sqrt(css * crr);
}

/** Genau gerechnet: Chance, bei games Muenzwuerfen zwischen lo und hi Siege zu haben (beide eingeschlossen). */
export function binomRange(games: number, lo: number, hi: number) {
  // log-Fakultaeten, damit auch 1.000 Spiele gehen
  const lf = new Float64Array(games + 1);
  for (let i = 1; i <= games; i++) lf[i] = lf[i - 1] + Math.log(i);
  let sum = 0;
  for (let w = Math.max(0, lo); w <= Math.min(games, hi); w++) sum += Math.exp(lf[games] - lf[w] - lf[games - w] - games * Math.LN2);
  return sum;
}

/**
 * Teilt die Spiele jedes Spielers in Bloecke aus size Spielen und haelt fest, wie viele Siege auf einen Block
 * mit w Siegen im naechsten Block folgen. Die Bloecke ueberlappen nicht.
 */
export function makeBlocks(n: number, size: number) {
  const inBlock = new Int32Array(n); // Spiele im laufenden Block
  const wins = new Int32Array(n); // Siege im laufenden Block
  const prev = new Int32Array(n).fill(-1); // Siege im Block davor
  const pairs = new Float64Array(size + 1);
  const nextSum = new Float64Array(size + 1);
  const nextLow = new Float64Array(size + 1); // der naechste Block hat hoechstens 40 % Siege
  const nextHigh = new Float64Array(size + 1); // der naechste Block hat mindestens 60 % Siege
  const lowMark = Math.floor(size * 0.4);
  const highMark = Math.ceil(size * 0.6);
  function add(id: number, won: boolean) {
    if (won) wins[id]++;
    if (++inBlock[id] < size) return;
    const w = wins[id];
    const p = prev[id];
    if (p >= 0) {
      pairs[p]++;
      nextSum[p] += w;
      if (w <= lowMark) nextLow[p]++;
      if (w >= highMark) nextHigh[p]++;
    }
    prev[id] = w;
    wins[id] = 0;
    inBlock[id] = 0;
  }
  function table() {
    return Array.from({ length: size + 1 }, (_, w) => ({
      wins: w,
      pairs: pairs[w],
      next: pairs[w] ? nextSum[w] / pairs[w] : NaN,
      nextAtMost40: pairs[w] ? nextLow[w] / pairs[w] : NaN,
      nextAtLeast60: pairs[w] ? nextHigh[w] / pairs[w] : NaN,
    }));
  }
  return { add, table };
}
