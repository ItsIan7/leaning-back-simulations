// Einen Ausschnitt eines Laufs fuer das Bild aufzeichnen.
// Aufruf im Ordner video:
//   node --no-warnings sims/merge-clip.ts out=src/sims/merge/clips/name.json late=1 yield=1 peak=2100 seed=3 from=1500 to=1560 x0=5400 x1=6200
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DEFAULTS, run } from "../src/sims/merge/model.ts";

const arg: Record<string, string> = {};
for (const a of process.argv.slice(2)) {
  const i = a.indexOf("=");
  arg[a.slice(0, i)] = a.slice(i + 1);
}
const num = (k: string, d: number) => (arg[k] !== undefined ? Number(arg[k]) : d);

const peak = num("peak", 2100);
const from = num("from", 1500);
const to = num("to", 1560);
const x0 = num("x0", 0);
const x1 = num("x1", DEFAULTS.xExit);
const every = num("every", 1);

const r = run({
  ...DEFAULTS,
  mergeZone: num("zone", DEFAULTS.mergeZone),
  seekZoneLate: num("seek", DEFAULTS.seekZoneLate),
  seed: num("seed", 3) * 7919 + peak,
  phases: [
    { until: 600, perHour: 1000 },
    { until: 1800, perHour: peak },
    { until: 3600, perHour: 800 },
  ],
  shareLate: num("late", 1),
  shareYield: num("yield", 1),
  record: { every, from, to, xMin: x0 - 30, xMax: x1 + 30 },
});

const clip = {
  meta: {
    peak,
    late: num("late", 1),
    yields: num("yield", 1),
    seed: num("seed", 3),
    from,
    to,
    x0,
    x1,
    dt: DEFAULTS.dt * every,
    xEnd: DEFAULTS.xEnd,
    mergeZone: num("zone", DEFAULTS.mergeZone),
    switchZone: DEFAULTS.switchZone,
  },
  // In der Uebersicht reichen ganze Meter.
  frames: arg.round
    ? r.frames.map((f) => ({ t: f.t, cars: f.cars.map((c) => [c[0], c[1], Math.round(c[2]), Math.round(c[3]), c[4]]) }))
    : r.frames,
};
const out = arg.out ?? "clip.json";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(clip));
const kb = Math.round(JSON.stringify(clip).length / 1024);
console.log(`${out}: ${r.frames.length} Bilder, ${kb} KB, Kontakte ${r.contacts}, haengen ${r.unfinished}`);
