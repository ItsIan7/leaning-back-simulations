// Folge 4: Plausibilitaet des Modells, bevor irgendetwas verglichen wird.
// Aufruf im Ordner video: node --no-warnings sims/ranked-check.ts
import { RIGS, SPLITS, calibrate, exactRun, expected, makeLeague, pickSplit, type Params } from "../src/sims/ranked/model.ts";
import { makeTracker, share } from "./ranked-stats.ts";

let failed = 0;
const line = (ok: boolean, text: string) => {
  if (!ok) failed++;
  console.log(`   ${ok ? "ok    " : "FEHLER"} ${text}`);
};
const pct = (x: number) => (100 * x).toFixed(2) + " %";
const sd = (a: ArrayLike<number>) => {
  let s = 0;
  let q = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    q += a[i] * a[i];
  }
  const m = s / a.length;
  return Math.sqrt(q / a.length - m * m);
};

/** Steigung von Wertung gegen Koennen und die Streuung dessen, was uebrig bleibt. */
const fit = (lg: { skill: Float64Array; rating: Float64Array }) => {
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
};

const SIGMA = 250;
const cal = calibrate(SIGMA, 20);
const base: Params = { n: 20000, sigma: SIGMA, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 11 };
console.log(`Grundwerte: Streuung Koennen ${SIGMA}, k ${cal.k.toFixed(2)}, erwartete Streuung Wertung minus Koennen ${cal.err.toFixed(1)}, Liga rund ${cal.tier.toFixed(0)} Punkte.`);

console.log("1. Aufteilungen: 126 Stueck, jede mit zehn verschiedenen Spielern, Spieler 0 in Team A.");
{
  let ok = SPLITS.length === 126;
  const seen = new Set<string>();
  for (const sp of SPLITS) {
    if (new Set(sp).size !== 10 || sp[0] !== 0) ok = false;
    seen.add([...sp.slice(0, 5)].sort().join(","));
  }
  line(ok && seen.size === 126, `${SPLITS.length} Aufteilungen, ${seen.size} verschiedene`);
}

console.log("2. Jede Runde: jeder Spieler genau ein Spiel, Summe der Wertungen bleibt gleich (alle vier Systeme, 50 Runden).");
for (const rig of RIGS) {
  const lg = makeLeague({ ...base, n: 5000, rig });
  const sum0 = lg.rating.reduce((a, b) => a + b, 0);
  let bad = 0;
  const count = new Int32Array(5000);
  for (let r = 0; r < 50; r++) {
    count.fill(0);
    lg.playRound((m) => {
      if (new Set(m.ids).size !== 10) bad++;
      for (const id of m.ids) count[id]++;
    });
    for (const c of count) if (c !== 1) bad++;
  }
  const sum1 = lg.rating.reduce((a, b) => a + b, 0);
  line(bad === 0 && Math.abs(sum1 - sum0) < 1e-6, `${rig.padEnd(9)}: Fehler ${bad}, Summe der Wertungen verschoben um ${(sum1 - sum0).toExponential(1)}`);
}

console.log("3. Gleicher Startwert, gleiches Ergebnis.");
{
  const a = makeLeague({ ...base, n: 2000, rig: "fuenfzig" });
  const b = makeLeague({ ...base, n: 2000, rig: "fuenfzig" });
  for (let r = 0; r < 30; r++) {
    a.playRound();
    b.playRound();
  }
  let same = true;
  for (let i = 0; i < 2000; i++) if (a.rating[i] !== b.rating[i]) same = false;
  line(same, "zwei Laeufe mit demselben Startwert stimmen in jeder Wertung ueberein");
}

console.log("4. Ein Spieler, der d Punkte besser ist als neun gleich starke, gewinnt nach Formel 1 / (1 + 10^(-d/2000)).");
{
  const r = new Float64Array(10);
  const s = new Float64Array(10);
  for (const d of [0, 100, 300, 1000]) {
    s.fill(0);
    s[3] = d;
    const sp = SPLITS[pickSplit(r, null, null, 0)];
    let sA = 0;
    let sB = 0;
    let inA = false;
    for (let j = 0; j < 10; j++) {
      if (j < 5) sA += s[sp[j]];
      else sB += s[sp[j]];
      if (sp[j] === 3 && j < 5) inA = true;
    }
    const p = inA ? expected((sA - sB) / 5) : 1 - expected((sA - sB) / 5);
    const want = 1 / (1 + Math.pow(10, -d / 2000));
    line(Math.abs(p - want) < 1e-12, `d = ${String(d).padStart(4)}: ${pct(p)}, Formel ${pct(want)}`);
  }
}

console.log("5. Alle gleich stark (Streuung 0): Jedes Spiel ist ein Muenzwurf. Serien gegen die genaue Rechnung (20.000 Spieler, 100 Spiele). Erlaubt: 4 Standardfehler.");
{
  const lg = makeLeague({ ...base, sigma: 0, initErr: 60 });
  const tr = makeTracker(lg.p.n, [100]);
  for (let r = 0; r < 100; r++) lg.playRound(tr.onMatch);
  const snap = tr.snaps[0];
  for (const len of [5, 7, 10]) {
    const exact = exactRun(100, len, 0.5);
    const got = share(snap.maxL, (x) => x >= len);
    const se = Math.sqrt((exact * (1 - exact)) / lg.p.n);
    line(Math.abs(got - exact) <= 4 * se, `mindestens ${String(len).padStart(2)} Niederlagen in Folge: ${pct(got)}, genau ${pct(exact)} (Abstand ${(Math.abs(got - exact) / se).toFixed(1)} Standardfehler)`);
  }
  const wr = tr.g.winsA / tr.g.matches;
  line(Math.abs(wr - 0.5) < 4 * Math.sqrt(0.25 / tr.g.matches), `Team A gewinnt ${pct(wr)} von ${tr.g.matches} Spielen`);
}

console.log("6. Das Spiel haelt, was die wahre Siegchance verspricht (ehrlich, 300 Runden, nach Siegchance in Faecher sortiert). Erlaubt: 4 Standardfehler.");
{
  const lg = makeLeague({ ...base });
  const tr = makeTracker(lg.p.n, []);
  for (let r = 0; r < 300; r++) lg.playRound(tr.onMatch);
  for (let b = 0; b < 10; b++) {
    const nn = tr.g.calN[b];
    if (nn < 500) continue;
    const want = tr.g.calP[b] / nn;
    const got = tr.g.calW[b] / nn;
    const se = Math.sqrt((want * (1 - want)) / nn);
    line(Math.abs(got - want) <= 4 * se, `Fach ${b * 10}-${b * 10 + 10} %: ${nn} Spiele, erwartet ${pct(want)}, gewonnen ${pct(got)}`);
  }
  const paper = tr.g.paperAbs / tr.g.matches;
  line(paper < 0.002, `ehrlich: auf dem Papier im Mittel ${pct(paper)} neben 50 % (erlaubt 0,2 %), hoechstens ${pct(tr.g.paperMax)}`);
}

console.log("7. Ohne Anker zieht sich die Rangliste auseinander: Die Varianz der Wertungen waechst je Runde um k*k/4 (4.000 Spieler, 400 Runden).");
{
  const lg = makeLeague({ ...base, n: 4000, anchor: false });
  const v0 = fit(lg).sd ** 2;
  for (let r = 0; r < 400; r++) lg.playRound();
  const grow = (fit(lg).sd ** 2 - v0) / 400;
  const want = (base.k * base.k) / 4;
  line(Math.abs(grow - want) / want < 0.15, `Zuwachs je Runde ${grow.toFixed(1)}, k*k/4 = ${want.toFixed(1)}`);
}

console.log("8. Mit Anker steht das Gleichgewicht: Steigung von Wertung gegen Koennen und Rest bleiben gleich (ehrlich, 20.000 Spieler).");
{
  const lg = makeLeague({ ...base });
  const f0 = fit(lg);
  for (let r = 0; r < 600; r++) lg.playRound();
  const f1 = fit(lg);
  for (let r = 0; r < 600; r++) lg.playRound();
  const f2 = fit(lg);
  for (const [name, f] of [["Start", f0], ["Runde 600", f1], ["Runde 1200", f2]] as const)
    console.log(`          ${name.padEnd(10)}: Streuung Wertung ${f.sd.toFixed(1)}, Steigung ${f.slope.toFixed(3)}, Rest ${f.rest.toFixed(1)}`);
  line(Math.abs(f2.rest - f1.rest) / f1.rest < 0.03, `Rest aendert sich zwischen Runde 600 und 1200 um ${pct(Math.abs(f2.rest - f1.rest) / f1.rest)} (erlaubt 3 %)`);
  line(Math.abs(f2.slope - 1) < 0.03, `Steigung ${f2.slope.toFixed(3)}: ein Punkt Wertung ist ein Punkt Koennen (erlaubt 3 % Abweichung)`);
  line(Math.abs(f2.sd - f0.sd) < 1e-6, "die Streuung der Wertungen bleibt genau gleich");
}

console.log("8b. Kalter Start: Die Wertungen werden am Anfang zufaellig vertauscht. Nach 4.000 Runden dasselbe Gleichgewicht (4.000 Spieler).");
{
  const warm = makeLeague({ ...base, n: 4000, seed: 5 });
  const cold = makeLeague({ ...base, n: 4000, seed: 5 });
  for (let i = cold.rating.length - 1; i > 0; i--) {
    const j = Math.floor(cold.rnd() * (i + 1));
    const t = cold.rating[i];
    cold.rating[i] = cold.rating[j];
    cold.rating[j] = t;
  }
  console.log(`          kalt am Anfang: Steigung ${fit(cold).slope.toFixed(3)}`);
  for (let r = 0; r < 4000; r++) {
    warm.playRound();
    cold.playRound();
  }
  const fw = fit(warm);
  const fc = fit(cold);
  console.log(`          warm: Steigung ${fw.slope.toFixed(3)}, Rest ${fw.rest.toFixed(1)}; kalt: Steigung ${fc.slope.toFixed(3)}, Rest ${fc.rest.toFixed(1)}`);
  line(Math.abs(fw.rest - fc.rest) / fw.rest < 0.08 && Math.abs(fw.slope - fc.slope) < 0.03, "warm und kalt landen im selben Gleichgewicht (Rest auf 8 %, Steigung auf 0,03)");
}

console.log("9. Gezinkte Systeme tun, was sie sollen (400 Runden Einschwingen, 200 Runden gezaehlt).");
for (const rig of RIGS) {
  const lg = makeLeague({ ...base, rig });
  for (let r = 0; r < 400; r++) lg.playRound();
  const tr = makeTracker(lg.p.n, []);
  for (let r = 0; r < 200; r++) lg.playRound(tr.onMatch);
  const g = tr.g;
  const hurt = g.byWp[0] / g.byW[0];
  const helped = g.byWp[2] / g.byW[2];
  const overall = g.byWwins.reduce((a, b) => a + b, 0) / g.playerGames;
  const paper = g.paperAbs / g.matches;
  console.log(`          ${rig.padEnd(9)}: gebremst ${g.byW[0] ? pct(hurt) : "-"} (${pct(g.byW[0] / g.playerGames)} der Spiele), geholfen ${g.byW[2] ? pct(helped) : "-"}, auf dem Papier im Mittel ${pct(paper)} neben 50 %, hoechstens ${pct(g.paperMax)}`);
  line(Math.abs(overall - 0.5) < 1e-9, `${rig.padEnd(9)}: Siegquote ueber alle Spieler genau 50 %`);
  if (rig === "ehrlich") line(g.byW[0] === 0 && g.byW[2] === 0, "ehrlich: niemand wird gebremst oder bevorzugt");
  else line(hurt < 0.47, `${rig.padEnd(9)}: gebremste Spieler liegen klar unter 50 %`);
  if (rig === "fuenfzig" || rig === "verlierer") line(helped > 0.53, `${rig.padEnd(9)}: bevorzugte Spieler liegen klar ueber 50 %`);
  if (rig === "bremse") line(g.byW[2] === 0, "bremse: niemand wird bevorzugt");
  line(paper < 0.01, `${rig.padEnd(9)}: auf dem Papier im Mittel naeher als 1 Punkt an 50 %`);
}

console.log("10. Haerteregler: Je mehr Punkte das gezinkte System verdeckt obendrauf legt, desto tiefer die Siegchance der Gebremsten (bremse, 4.000 Spieler).");
{
  let prev = 1;
  let ok = true;
  const parts: string[] = [];
  for (const force of [0, 25, 50, 100, 150]) {
    const lg = makeLeague({ ...base, n: 4000, rig: "bremse", force });
    for (let r = 0; r < 300; r++) lg.playRound();
    const tr = makeTracker(4000, []);
    for (let r = 0; r < 200; r++) lg.playRound(tr.onMatch);
    const hurt = tr.g.byWp[0] / tr.g.byW[0];
    const won = tr.g.byWwins[0] / tr.g.byW[0];
    if (hurt >= prev || Math.abs(hurt - won) > 0.01) ok = false;
    prev = hurt;
    parts.push(`${force}: ${pct(hurt)} (gewonnen ${pct(won)})`);
  }
  line(ok, parts.join(", "));
}

console.log(failed === 0 ? "\nAlle Pruefungen bestanden." : `\n${failed} Pruefung(en) fehlgeschlagen.`);
process.exit(failed === 0 ? 0 : 1);
