// Folge 3: Wer beschenkt wen wie oft? Tabelle fuer eine Art zu ziehen und eine Gruppengroesse.
// Zeile = wer zieht (in der Reihenfolge des Ziehens), Spalte = wessen Zettel. 1.00 = fairer Anteil 1/(n-1).
// Aufruf im Ordner video: node --no-warnings sims/santa-fair.ts zurueck 10 [runden]
import { makeDrawer, type Method } from "../src/sims/santa/model.ts";

const method = (process.argv[2] ?? "zurueck") as Method;
const n = Number(process.argv[3] ?? 10);
const ROUNDS = Number(process.argv[4] ?? 2000000);
const d = makeDrawer(n, 4242 + n);
const m = new Float64Array(n * n);
for (let r = 0; r < ROUNDS; r++) {
  d.draw(method);
  for (let i = 0; i < n; i++) m[i * n + d.gives[i]]++;
}
const fair = ROUNDS / (n - 1);
console.log(`${method}, ${n} Leute, ${ROUNDS.toLocaleString("de-DE")} Runden. Zeile zieht, Spalte wird beschenkt. 1.00 = fair.`);
console.log("      " + Array.from({ length: n }, (_, j) => String(j + 1).padStart(5)).join(""));
for (let i = 0; i < n; i++) console.log(String(i + 1).padStart(4) + "  " + Array.from({ length: n }, (_, j) => (m[i * n + j] / fair).toFixed(2).padStart(5)).join(""));
