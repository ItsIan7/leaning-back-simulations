// Folge 3: alle Laeufe. Je Gruppengroesse und Art zu ziehen gleich viele Runden.
// Aufruf im Ordner video: node --no-warnings sims/santa-run.ts 1000000 ../folgen/03-secret-santa/ergebnisse
// Schreibt <ordner>/laeufe.json und <ordner>/laeufe.txt.
import { mkdirSync, writeFileSync } from "node:fs";
import { METHODS, exactNobodyOwn, makeDrawer, type Method } from "../src/sims/santa/model.ts";

const ROUNDS = Number(process.argv[2] ?? 1000000);
const OUT = process.argv[3] ?? "out/santa";
const SIZES = [3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100];
const MATRIX_UP_TO = 10; // bis zu dieser Groesse wird gezaehlt, wer wen wie oft beschenkt

type Cell = {
  method: Method;
  n: number;
  rounds: number;
  broken: number; // Anteil der Runden, in denen am Ende jemand den eigenen Namen hat
  exactBroken: number | null; // genaue Rechnung, nur fuer "hut"
  ownMean: number;
  ownDist: number[]; // Anteil der Runden mit 0, 1, 2, 3 oder mehr eigenen Namen
  pairAny: number; // Anteil der Runden mit mindestens einem Paar, das sich gegenseitig beschenkt
  pairMean: number;
  loopsMean: number;
  oneLoop: number; // Anteil der Runden, in denen alle in einem einzigen Kreis haengen
  attemptsMean: number;
  attemptsDist: number[]; // Anteil der Runden mit 1, 2, 3, 4, 5 oder mehr Anlaeufen
  attemptsMax: number;
  putBackAny: number; // Anteil der Runden, in denen mindestens einer sichtbar zuruecklegt
  putBackMean: number;
  stuck: number; // Anteil der Runden, in denen die letzte Person festsitzt
  fairMin: number | null; // seltenste und haeufigste Paarung "i beschenkt j", geteilt durch den fairen Anteil 1/(n-1)
  fairMax: number | null;
  lastToFirst: number | null; // wie oft die letzte Person die erste beschenkt, geteilt durch den fairen Anteil
};

const cells: Cell[] = [];
const t0 = Date.now();
for (const n of SIZES) {
  for (const [mi, method] of METHODS.entries()) {
    const d = makeDrawer(n, 1000 * (mi + 1) + n);
    let broken = 0;
    let own = 0;
    const ownDist = [0, 0, 0, 0];
    let pairAny = 0;
    let pairs = 0;
    let loops = 0;
    let oneLoop = 0;
    let attempts = 0;
    const attemptsDist = [0, 0, 0, 0, 0];
    let attemptsMax = 0;
    let putBackAny = 0;
    let putBack = 0;
    let stuck = 0;
    const matrix = n <= MATRIX_UP_TO ? new Float64Array(n * n) : null;
    for (let r = 0; r < ROUNDS; r++) {
      const round = d.draw(method);
      const s = d.shape();
      if (s.own > 0) broken++;
      own += s.own;
      ownDist[Math.min(3, s.own)]++;
      if (s.pairs > 0) pairAny++;
      pairs += s.pairs;
      loops += s.loops;
      if (s.loops === 1) oneLoop++;
      attempts += round.attempts;
      attemptsDist[Math.min(5, round.attempts) - 1]++;
      if (round.attempts > attemptsMax) attemptsMax = round.attempts;
      if (round.putBack > 0) putBackAny++;
      putBack += round.putBack;
      if (round.stuck) stuck++;
      if (matrix) for (let i = 0; i < n; i++) matrix[i * n + d.gives[i]]++;
    }
    let fairMin: number | null = null;
    let fairMax: number | null = null;
    let lastToFirst: number | null = null;
    if (matrix) {
      const fair = ROUNDS / (n - 1);
      fairMin = Infinity;
      fairMax = 0;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          const x = matrix[i * n + j] / fair;
          if (x < fairMin) fairMin = x;
          if (x > fairMax) fairMax = x;
        }
      lastToFirst = matrix[(n - 1) * n] / fair;
    }
    cells.push({
      method,
      n,
      rounds: ROUNDS,
      broken: broken / ROUNDS,
      exactBroken: method === "hut" ? 1 - exactNobodyOwn(n) : null,
      ownMean: own / ROUNDS,
      ownDist: ownDist.map((x) => x / ROUNDS),
      pairAny: pairAny / ROUNDS,
      pairMean: pairs / ROUNDS,
      loopsMean: loops / ROUNDS,
      oneLoop: oneLoop / ROUNDS,
      attemptsMean: attempts / ROUNDS,
      attemptsDist: attemptsDist.map((x) => x / ROUNDS),
      attemptsMax,
      putBackAny: putBackAny / ROUNDS,
      putBackMean: putBack / ROUNDS,
      stuck: stuck / ROUNDS,
      fairMin,
      fairMax,
      lastToFirst,
    });
  }
}

const pct = (x: number, digits = 1) => (100 * x).toFixed(digits).padStart(digits + 4) + " %";
const of = (m: Method) => cells.filter((c) => c.method === m);
const lines: string[] = [];
lines.push(`Secret Santa: ${ROUNDS.toLocaleString("de-DE")} Runden je Gruppengroesse und Art, ${SIZES.length} Groessen, 4 Arten: ${(ROUNDS * SIZES.length * 4).toLocaleString("de-DE")} Runden.`);
lines.push("");
lines.push("1. Einfach ziehen (hut): Wie oft hat am Ende jemand den eigenen Namen?");
lines.push("   Leute   kaputt    genau     0 eigene  1 eigener  2 eigene  3 und mehr   Paar dabei   ein Kreis");
for (const c of of("hut"))
  lines.push(
    `   ${String(c.n).padStart(5)}  ${pct(c.broken, 2)} ${pct(c.exactBroken!, 2)}  ${pct(c.ownDist[0])}   ${pct(c.ownDist[1])}   ${pct(c.ownDist[2])}     ${pct(c.ownDist[3])}      ${pct(c.pairAny)}     ${pct(c.oneLoop)}`,
  );
lines.push("");
lines.push("2. Von vorn anfangen (neu): Wie viele Anlaeufe, bis niemand den eigenen Namen hat?");
lines.push("   Leute   im Schnitt   1 Anlauf   2         3         4         5 und mehr   laengste   Paar dabei   ein Kreis");
for (const c of of("neu"))
  lines.push(
    `   ${String(c.n).padStart(5)}   ${c.attemptsMean.toFixed(3).padStart(8)}    ${c.attemptsDist.map((x) => pct(x)).join("  ")}     ${String(c.attemptsMax).padStart(5)}      ${pct(c.pairAny)}     ${pct(c.oneLoop)}`,
  );
lines.push("");
lines.push("3. Zuruecklegen und noch einmal ziehen (zurueck): Wie oft sitzt die letzte Person fest, wie oft sieht man jemanden zuruecklegen, wie fair ist es?");
lines.push("   Leute   sitzt fest   jemand legt zurueck   im Schnitt   seltenste/haeufigste Paarung (1 = fair)   Letzter beschenkt Ersten   Paar dabei");
for (const c of of("zurueck"))
  lines.push(
    `   ${String(c.n).padStart(5)}   ${pct(c.stuck, 2)}        ${pct(c.putBackAny)}          ${c.putBackMean.toFixed(3)}        ${c.fairMin === null ? "      -      " : `${c.fairMin.toFixed(3)} / ${c.fairMax!.toFixed(3)}`}                          ${c.lastToFirst === null ? "  -  " : c.lastToFirst.toFixed(3)}                 ${pct(c.pairAny)}`,
  );
lines.push("");
lines.push("4. Kette (kette): nie kaputt, ein einziger Kreis. Gegenprobe der Fairness.");
lines.push("   Leute   kaputt   ein Kreis   Paar dabei   seltenste/haeufigste Paarung (1 = fair)");
for (const c of of("kette"))
  lines.push(`   ${String(c.n).padStart(5)}  ${pct(c.broken)}   ${pct(c.oneLoop)}     ${pct(c.pairAny)}      ${c.fairMin === null ? "-" : `${c.fairMin.toFixed(3)} / ${c.fairMax!.toFixed(3)}`}`);
lines.push("");
lines.push("Gegenprobe der Fairness fuer hut und neu (bis 10 Leute): seltenste/haeufigste Paarung");
for (const m of ["hut", "neu"] as const)
  lines.push(`   ${m.padEnd(4)}: ` + of(m).filter((c) => c.fairMin !== null).map((c) => `${c.n}: ${c.fairMin!.toFixed(3)}/${c.fairMax!.toFixed(3)}`).join("   "));
lines.push("   (hut zaehlt auch die Runden mit eigenem Namen mit, deshalb liegt der faire Anteil dort bei (n-1)/n.)");

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/laeufe.json`, JSON.stringify({ rounds: ROUNDS, sizes: SIZES, cells }, null, 1));
writeFileSync(`${OUT}/laeufe.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.error(`fertig nach ${((Date.now() - t0) / 1000).toFixed(0)} s`);
