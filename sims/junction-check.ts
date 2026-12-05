// Plausibilitaet des Modells, bevor irgendeine Kreuzung verglichen wird.
// Aufruf im Ordner video: node --no-warnings sims/junction-check.ts
import { DEFAULTS, run, type Params } from "../src/sims/junction/model.ts";

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const KINDS = [
  ["Kreisverkehr    ", { kind: "roundabout" }],
  ["Ampel fest      ", { kind: "signal" }],
  ["Ampel mit Fuehler", { kind: "signal", signal: { ...DEFAULTS.signal, mode: "actuated", green: [40, 40] } }],
  ["Ampel, Abbiegespur", { kind: "signal", bay: 60 }],
  ["Ampel, Spur+Fuehler", { kind: "signal", bay: 60, signal: { ...DEFAULTS.signal, mode: "actuated", green: [40, 40] } }],
  ["Stoppschild     ", { kind: "stop" }],
] as [string, Partial<Params>][];
const flat = (n: number) => [n, n, n, n];

function line(name: string, r: ReturnType<typeof run>) {
  const d = r.cars.map((c) => c.delay);
  const byTurn = [0, 1, 2].map((k) => mean(r.cars.filter((c) => c.turn === k).map((c) => c.delay)).toFixed(1));
  return (
    `   ${name}: ${r.cars.length} Autos, Verlust ${mean(d).toFixed(1)} s (rechts/gerade/links ${byTurn.join("/")}), ` +
    `Halte je Auto ${mean(r.cars.map((c) => c.stops)).toFixed(2)}, laengste Schlange ${Math.max(...r.maxQueue)}, ` +
    `harte Bremsungen ${r.hard}, Beruehrungen ${r.contacts}, haengen geblieben ${r.unfinished}`
  );
}

console.log("1. Ein Auto allein, geradeaus. Erwartet: Kreisverkehr und Stoppschild kosten einige Sekunden, die Ampel je nach Phase.");
for (const [name, over] of KINDS) {
  const r = run({ ...DEFAULTS, ...over, seed: 1, phases: [{ until: 300, perHour: [12, 0, 0, 0] }], turns: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]] } as Params);
  console.log(line(name, r));
}

console.log("2. Wenig Verkehr, 100 Autos/h je Arm, 30 Minuten. Erwartet: keine Schlangen, keine harten Bremsungen, niemand bleibt haengen.");
for (const [name, over] of KINDS) {
  const r = run({ ...DEFAULTS, ...over, seed: 2, phases: [{ until: 1800, perHour: flat(100) }] } as Params);
  console.log(line(name, r));
}

console.log("3. Mittlere Last, 300 Autos/h je Arm, 30 Minuten.");
for (const [name, over] of KINDS) {
  const r = run({ ...DEFAULTS, ...over, seed: 3, phases: [{ until: 1800, perHour: flat(300) }] } as Params);
  console.log(line(name, r));
}

console.log("4. Ueberlast, 900 Autos/h je Arm, 20 Minuten. Erwartet: lange Schlangen, aber alle kommen durch, keine Beruehrung.");
for (const [name, over] of KINDS) {
  const r = run({ ...DEFAULTS, ...over, seed: 4, phases: [{ until: 1200, perHour: flat(900) }] } as Params);
  console.log(line(name, r) + `, alles durch nach ${Math.round(r.simTime)} s, Durchsatz je Arm ${r.served.map((n) => Math.round((n / r.simTime) * 3600)).join("/")} pro Stunde`);
}

console.log("5. Gleicher Seed, gleiches Ergebnis.");
for (const [name, over] of KINDS) {
  const a = run({ ...DEFAULTS, ...over, seed: 7, phases: [{ until: 900, perHour: flat(500) }] } as Params);
  const b = run({ ...DEFAULTS, ...over, seed: 7, phases: [{ until: 900, perHour: flat(500) }] } as Params);
  console.log(`   ${name}: ${JSON.stringify(a.cars) === JSON.stringify(b.cars) ? "ja" : "NEIN"} (${a.cars.length} Autos)`);
}
