// Folge 5: Pruefungen fuer das System "ausgleich" und fuer die Zaehlwerke, bevor ein Lauf gezaehlt wird.
// Aufruf im Ordner video: node --no-warnings sims/forced-check.ts
import { SPLITS, calibrate, makeLeague, mulberry32, pickEven, pickSplit, type Params } from "../src/sims/ranked/model.ts";
import { binomRange, makeBlocks, slopeOf } from "./forced-stats.ts";

let failed = 0;
const line = (ok: boolean, text: string) => {
  if (!ok) failed++;
  console.log(`   ${ok ? "ok    " : "FEHLER"} ${text}`);
};
const pct = (x: number) => (100 * x).toFixed(2) + " %";

const SIGMA = 250;
const cal = calibrate(SIGMA, 20);
const base: Params = { n: 20000, sigma: SIGMA, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 11 };

console.log("1. pickEven: gueltige Aufteilung, haelt die Papier-Grenze ein, und ist in Wahrheit nie ungleicher als die ehrliche Aufteilung.");
{
  const rnd = mulberry32(5);
  let okIndex = true;
  let okPaper = true;
  let okTruth = true;
  let better = 0;
  const T = 20000;
  for (const tol of [0, 5, 1e9]) {
    for (let t = 0; t < T; t++) {
      const r = new Float64Array(10);
      const e = new Float64Array(10);
      for (let i = 0; i < 10; i++) {
        r[i] = 1000 + 100 * rnd();
        e[i] = r[i] + 180 * (rnd() - 0.5);
      }
      const paper = (s: number, v: Float64Array) => {
        const sp = SPLITS[s];
        let a = 0;
        let tot = 0;
        for (let i = 0; i < 10; i++) tot += v[i];
        for (let i = 0; i < 5; i++) a += v[sp[i]];
        return Math.abs(2 * a - tot) / 5;
      };
      const h = pickSplit(r, null, null, 0);
      const s = pickEven(r, e, tol);
      if (!(s >= 0 && s < SPLITS.length)) okIndex = false;
      if (paper(s, r) > paper(h, r) + tol + 1e-9) okPaper = false;
      if (paper(s, e) > paper(h, e) + 1e-9) okTruth = false;
      if (tol > 1e8 && paper(s, e) < paper(h, e) - 1e-9) better++;
    }
  }
  line(okIndex, "Index immer zwischen 0 und 125");
  line(okPaper, "auf dem Papier nie mehr als tol schlechter als die beste Aufteilung (tol 0, 5, unbegrenzt)");
  line(okTruth, "nach dem Wissen des Systems nie ungleicher als die ehrliche Aufteilung");
  line(better / T > 0.9, `ohne Papier-Grenze in ${pct(better / T)} der Lobbys echt gleicher als die ehrliche Aufteilung`);
}

console.log("2. Zaehlwerk fuer Bloecke aus 20 Spielen, an Muenzwuerfen geprueft.");
{
  const rnd = mulberry32(9);
  const n = 20000;
  const b = makeBlocks(n, 20);
  for (let g = 0; g < 400; g++) for (let i = 0; i < n; i++) b.add(i, rnd() < 0.5);
  const t = b.table();
  const all = t.reduce((a, x) => a + x.pairs, 0);
  line(all === n * 19, `Paare gezaehlt: ${all} (erwartet ${n * 19})`);
  const r14 = t[14];
  line(Math.abs(r14.next - 10) < 0.1, `nach 14 von 20 folgen bei Muenzwuerfen im Mittel ${r14.next.toFixed(2)} Siege (erwartet 10,00; ${r14.pairs} Faelle)`);
  const sh = r14.pairs / all;
  line(Math.abs(sh - 0.03696) < 0.002, `Anteil der Bloecke mit genau 14 Siegen: ${pct(sh)} (genau gerechnet 3,70 %)`);
}

console.log("3. Genaue Rechnung fuer die Muenze: Anteil mit Quote zwischen 45 und 55 %.");
{
  const p300 = binomRange(300, 135, 165);
  line(Math.abs(p300 - 0.9267) < 0.002, `300 Spiele: ${pct(p300)} (Normalnaeherung mit Stetigkeitskorrektur: 92,7 %)`);
  const p100 = binomRange(100, 45, 55);
  line(Math.abs(p100 - 0.7287) < 0.002, `100 Spiele: ${pct(p100)} (bekannt: 72,9 %)`);
}

console.log("4. ausgleich im Lauf (20.000 Spieler, 200 Runden): Summe der Siege, Papier-Grenze, wahre Siegchance.");
for (const tol of [5, 1e9]) {
  const name = tol > 1e8 ? "ohne Papier-Grenze" : `Papier-Grenze ${tol}`;
  const stats = (rig: "ehrlich" | "ausgleich") => {
    const lg = makeLeague({ ...base, rig, tol });
    let matches = 0;
    let off = 0;
    let paper = 0;
    let paperMax = 0;
    let wins = 0;
    for (let r = 0; r < 200; r++)
      lg.playRound((m) => {
        matches++;
        off += Math.abs(m.pA - 0.5);
        const pe = Math.abs(m.eA - 0.5);
        paper += pe;
        if (pe > paperMax) paperMax = pe;
        if (m.wonA) wins++;
      });
    return { off: off / matches, paper: paper / matches, paperMax, winsA: wins / matches, slope: slopeOf(lg.skill, lg.rating) };
  };
  const h = stats("ehrlich");
  const a = stats("ausgleich");
  console.log(`          ${name}: wahre Siegchance im Mittel ${pct(a.off)} neben 50 % (ehrlich ${pct(h.off)}); auf dem Papier ${pct(a.paper)} (ehrlich ${pct(h.paper)}), hoechstens ${pct(a.paperMax)}`);
  line(a.off < h.off * 0.6, `${name}: die Spiele sind in Wahrheit deutlich ausgeglichener als im ehrlichen System`);
  line(Math.abs(a.winsA - 0.5) < 0.01, `${name}: Team A gewinnt ${pct(a.winsA)} (keine Seite bevorzugt)`);
  if (tol < 1e8) line(a.paper < 0.01, `${name}: auf dem Papier im Mittel naeher als 1 Punkt an 50 %`);
  console.log(`          ${name}: Steigung Wertung gegen Koennen nach 200 Runden ${a.slope.toFixed(3)} (ehrlich ${h.slope.toFixed(3)})`);
}

console.log("5. Das ehrliche System rechnet mit dem erweiterten Modell dasselbe wie vorher: siehe Vergleich von sims/ranked-check.ts mit folgen/04-ranked/ergebnisse/pruefungen.txt.");

console.log(failed ? `\n${failed} Pruefung(en) FEHLGESCHLAGEN.` : "\nAlle Pruefungen bestanden.");
process.exit(failed ? 1 : 0);
