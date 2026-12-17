// Folge 3: Plausibilitaet des Modells, bevor irgendetwas verglichen wird.
// Aufruf im Ordner video: node --no-warnings sims/santa-check.ts
import { METHODS, exactNobodyOwn, makeDrawer, type Method } from "../src/sims/santa/model.ts";

let failed = 0;
const line = (ok: boolean, text: string) => {
  if (!ok) failed++;
  console.log(`   ${ok ? "ok    " : "FEHLER"} ${text}`);
};
const pct = (x: number) => (100 * x).toFixed(2) + " %";

console.log("1. Jede Ziehung vergibt jeden Namen genau einmal (alle vier Arten, 1 bis 12 und 50 Leute, je 10.000 Runden).");
for (const m of METHODS) {
  let bad = 0;
  let rounds = 0;
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 50]) {
    const d = makeDrawer(n, 100 + n);
    for (let r = 0; r < 10000; r++) {
      d.draw(m);
      rounds++;
      if (!d.valid()) bad++;
    }
  }
  line(bad === 0, `${m.padEnd(7)}: ${rounds} Runden, ungueltig ${bad}`);
}

console.log("2. Einfaches Ziehen gegen die genaue Rechnung (400.000 Runden je Groesse). Erlaubt: 4 Standardfehler.");
for (const n of [2, 3, 5, 10, 100]) {
  const N = 400000;
  const d = makeDrawer(n, 7 + n);
  let broken = 0;
  let own = 0;
  for (let r = 0; r < N; r++) {
    d.draw("hut");
    const s = d.shape();
    own += s.own;
    if (s.own > 0) broken++;
  }
  const exact = 1 - exactNobodyOwn(n);
  const se = Math.sqrt((exact * (1 - exact)) / N);
  const got = broken / N;
  line(Math.abs(got - exact) <= 4 * se, `${String(n).padStart(3)} Leute: jemand hat den eigenen Namen in ${pct(got)}, genau ${pct(exact)} (Abstand ${(Math.abs(got - exact) / se).toFixed(1)} Standardfehler)`);
  const meanOwn = own / N;
  line(Math.abs(meanOwn - 1) <= 4 / Math.sqrt(N), `${String(n).padStart(3)} Leute: im Schnitt ${meanOwn.toFixed(4)} eigene Namen je Runde, genau 1`);
}

console.log("3. Gleichverteilung bei 4 Leuten (240.000 Runden). Chi-Quadrat unter der Grenze fuer 0,1 %.");
const uniform = (m: Method, expectKinds: number, limit: number) => {
  const N = 240000;
  const d = makeDrawer(4, 31);
  const count = new Map<string, number>();
  for (let r = 0; r < N; r++) {
    d.draw(m);
    const key = Array.from(d.gives).join("");
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const e = N / expectKinds;
  let chi = 0;
  for (const c of count.values()) chi += ((c - e) * (c - e)) / e;
  line(count.size === expectKinds && chi < limit, `${m.padEnd(7)}: ${count.size} verschiedene Ergebnisse (erwartet ${expectKinds}), Chi-Quadrat ${chi.toFixed(1)} (Grenze ${limit})`);
};
uniform("hut", 24, 49.7); // alle 24 Anordnungen, 23 Freiheitsgrade
uniform("neu", 9, 26.1); // die 9 Anordnungen ohne eigenen Namen, 8 Freiheitsgrade
uniform("kette", 6, 20.5); // die 6 grossen Kreise, 5 Freiheitsgrade

console.log("4. Von vorn anfangen: nie ein eigener Name; Zahl der Anlaeufe wie gerechnet (200.000 Runden).");
for (const n of [3, 10, 100]) {
  const N = 200000;
  const d = makeDrawer(n, 53 + n);
  let own = 0;
  let attempts = 0;
  for (let r = 0; r < N; r++) {
    attempts += d.draw("neu").attempts;
    own += d.shape().own;
  }
  const p = exactNobodyOwn(n);
  const se = Math.sqrt(1 - p) / p / Math.sqrt(N);
  const got = attempts / N;
  line(own === 0 && Math.abs(got - 1 / p) <= 4 * se, `${String(n).padStart(3)} Leute: eigene Namen ${own}, im Schnitt ${got.toFixed(3)} Anlaeufe, genau ${(1 / p).toFixed(3)}`);
}

console.log("5. Kette: nie ein eigener Name, immer ein einziger Kreis (100.000 Runden).");
for (const n of [3, 10, 100]) {
  const d = makeDrawer(n, 71 + n);
  let bad = 0;
  for (let r = 0; r < 100000; r++) {
    d.draw("kette");
    const s = d.shape();
    if (s.own !== 0 || s.loops !== 1 || s.longest !== n || s.pairs !== 0) bad++;
  }
  line(bad === 0, `${String(n).padStart(3)} Leute: Abweichungen ${bad}`);
}

console.log("6. Zuruecklegen: ein eigener Name nur, wenn die letzte Person festsitzt. Bei 3 Leuten genau jede vierte Runde, bei 2 Leuten nie (400.000 Runden).");
for (const [n, exact] of [
  [2, 0],
  [3, 0.25],
] as const) {
  const N = 400000;
  const d = makeDrawer(n, 91 + n);
  let stuck = 0;
  let mismatch = 0;
  for (let r = 0; r < N; r++) {
    const round = d.draw("zurueck");
    const s = d.shape();
    if (round.stuck) stuck++;
    if ((s.own > 0) !== round.stuck || s.own > 1 || (round.stuck && d.gives[n - 1] !== n - 1)) mismatch++;
  }
  const se = Math.sqrt((exact * (1 - exact)) / N);
  const got = stuck / N;
  line(mismatch === 0 && Math.abs(got - exact) <= 4 * se, `${n} Leute: festgesessen in ${pct(got)}, genau ${pct(exact)}, Widersprueche ${mismatch}`);
}

console.log("7. Zuruecklegen gegen eine genaue Rechnung ueber alle Ziehfolgen (400.000 Runden je Groesse). Erlaubt: 4 Standardfehler.");
// Wahrscheinlichkeit, dass die letzte Person festsitzt: Person i zieht gleich wahrscheinlich jeden
// fremden Zettel, der noch im Hut liegt. mask = Zettel im Hut; wer dran ist, folgt aus ihrer Zahl.
const exactStuck = (n: number) => {
  const memo = new Map<number, number>();
  const f = (i: number, mask: number): number => {
    if (i === n - 1) return mask === 1 << i ? 1 : 0;
    const hit = memo.get(mask);
    if (hit !== undefined) return hit;
    let sum = 0;
    let choices = 0;
    for (let c = 0; c < n; c++) {
      if (!(mask & (1 << c)) || c === i) continue;
      choices++;
      sum += f(i + 1, mask & ~(1 << c));
    }
    const p = sum / choices;
    memo.set(mask, p);
    return p;
  };
  return f(0, (1 << n) - 1);
};
for (const n of [4, 5, 6, 8, 10, 15, 20]) {
  const N = 400000;
  const d = makeDrawer(n, 131 + n);
  let stuck = 0;
  for (let r = 0; r < N; r++) if (d.draw("zurueck").stuck) stuck++;
  const exact = exactStuck(n);
  const se = Math.sqrt((exact * (1 - exact)) / N);
  const got = stuck / N;
  line(Math.abs(got - exact) <= 4 * se, `${String(n).padStart(3)} Leute: festgesessen in ${pct(got)}, genau ${pct(exact)} (Abstand ${(Math.abs(got - exact) / se).toFixed(1)} Standardfehler)`);
}

console.log("8. Gleicher Startwert, gleiches Ergebnis.");
for (const m of METHODS) {
  const sig = (seed: number) => {
    const d = makeDrawer(10, seed);
    let h = 0;
    for (let r = 0; r < 1000; r++) {
      d.draw(m);
      for (let i = 0; i < 10; i++) h = (Math.imul(h, 31) + d.gives[i]) | 0;
    }
    return h;
  };
  line(sig(5) === sig(5) && sig(5) !== sig(6), `${m.padEnd(7)}: zweimal Startwert 5 gleich, Startwert 6 anders`);
}

console.log(failed === 0 ? "Alle Pruefungen bestanden." : `${failed} Pruefung(en) NICHT bestanden.`);
if (failed) process.exit(1);
