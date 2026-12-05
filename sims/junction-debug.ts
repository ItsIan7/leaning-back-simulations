// Harte Bremsungen eines Laufs auflisten.
// Aufruf: node --no-warnings sims/junction-debug.ts kind flow seed [mode]
import { DEFAULTS, run, type Params } from "../src/sims/junction/model.ts";
const kind = (process.argv[2] ?? "roundabout") as Params["kind"];
const flow = Number(process.argv[3] ?? 300);
const r = run({
  ...DEFAULTS,
  kind,
  seed: Number(process.argv[4] ?? 3),
  phases: [{ until: 1800, perHour: [flow, flow, flow, flow] }],
  signal: { ...DEFAULTS.signal, mode: (process.argv[5] ?? "fixed") as "fixed" | "actuated" },
});
console.log(`harte Bremsungen ${r.hard}, Beruehrungen ${r.contacts}`);
const byWhere = [0, 0, 0];
for (const h of r.hardLog) byWhere[h[2]]++;
console.log("wo (Zufahrt/Kreuzung/Ausfahrt):", byWhere.join("/"));
for (const h of r.hardLog.slice(0, 40)) console.log(`t=${h[0].toFixed(2)} Wagen ${h[1]} wo ${h[2]} s=${h[3]} v=${h[4]} a=${h[5]} Weg ${Math.floor(h[6] / 3)}${"RGL"[h[6] % 3]}`);
