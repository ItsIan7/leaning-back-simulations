// Einen Ausschnitt eines Laufs aufzeichnen (fuer Pruefbilder und fuers Video).
// Aufruf im Ordner video:
//   node --no-warnings sims/junction-clip.ts out=datei.json key=kreis flow=300 seed=3 from=600 to=660
// key: Teilnehmer wie in sims/junction-run.ts (kreis, stopp, ampel, ampelF, ampelS, ampelSF).
// Ohne key gelten wie frueher kind= (roundabout|stop|signal), mode= und bay=.
// Weitere Angaben:
//   flows=a,b,c,d   Autos je Stunde und Arm (statt flow=)
//   greens=40,10    Gruenzeiten der beiden Strassen
//   turns=r,g,l     Anteile rechts, geradeaus, links (fuer alle Arme)
//   indicate=0      Kreisverkehr: niemand blinkt
//   tauRing=3.2     Kreisverkehr: noetige Luecke
//   margin=2.0      Stoppschild: Sicherheitsabstand vor dem Losfahren
//   every=1         jeder wievielte Schritt (0,25 s) aufgezeichnet wird
//   radius=60       nur Autos naeher als das am Mittelpunkt
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DEFAULTS, run, type Params } from "../src/sims/junction/model.ts";
import { CONTESTANTS } from "./junction-run.ts";

const arg: Record<string, string> = {};
for (const a of process.argv.slice(2)) {
  const i = a.indexOf("=");
  arg[a.slice(0, i)] = a.slice(i + 1);
}
const num = (k: string, d: number) => (arg[k] !== undefined ? Number(arg[k]) : d);
const flow = num("flow", 300);
const flows = arg.flows ? arg.flows.split(",").map(Number) : [flow, flow, flow, flow];
const from = num("from", 600);
const to = num("to", 660);
const greens = (arg.greens ? arg.greens.split(",").map(Number) : [25, 25]) as [number, number];

let over: Partial<Params>;
if (arg.key) {
  const con = CONTESTANTS.find((c) => c.key === arg.key);
  if (!con) throw new Error(`Teilnehmer ${arg.key} gibt es nicht`);
  over = con.over(greens);
} else {
  const kind = (arg.kind ?? "roundabout") as Params["kind"];
  over = {
    kind,
    signal: { ...DEFAULTS.signal, mode: (arg.mode ?? "fixed") as "fixed" | "actuated", green: arg.mode === "actuated" ? [40, 40] : DEFAULTS.signal.green },
    bay: num("bay", 0),
  };
}
if (arg.turns) {
  const t = arg.turns.split(",").map(Number);
  over.turns = [0, 1, 2, 3].map(() => t);
}
if (arg.indicate === "0") over.indicate = false;
if (arg.tauRing) over.tauRing = Number(arg.tauRing);
if (arg.margin) over.stopMargin = Number(arg.margin);

const p = {
  ...DEFAULTS,
  ...over,
  seed: num("seed", 3),
  phases: [{ until: num("until", to + 60), perHour: flows }],
  record: { every: num("every", 1), from, to, radius: num("radius", 60) },
} as Params;
const r = run(p);
const g = r.geo;
const thin = (x: Float64Array, y: Float64Array, n: number) => {
  const pts: number[] = [];
  for (let k = 0; k < n; k += 2) pts.push(Math.round(x[k] * 100) / 100, Math.round(y[k] * 100) / 100);
  if ((n - 1) % 2 !== 0 && n > 0) pts.push(Math.round(x[n - 1] * 100) / 100, Math.round(y[n - 1] * 100) / 100);
  return pts;
};
const roads = g.paths.map((P) => thin(P.x, P.y, P.n));
const leads = g.lead.map((L) => (L.len > 0 ? thin(L.x, L.y, L.n) : []));
const out = arg.out ?? "out/junction-clip.json";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  JSON.stringify({
    meta: {
      kind: p.kind,
      key: arg.key ?? null,
      flows,
      from,
      to,
      dt: DEFAULTS.dt * num("every", 1),
      bay: p.kind === "signal" ? p.bay : 0,
      rRing: p.rRing,
      contacts: r.contacts,
      hard: r.hard,
      unfinished: r.unfinished,
    },
    roads,
    leads,
    frames: r.frames,
  }),
);
console.log(`${out}: ${r.frames.length} Bilder, Beruehrungen ${r.contacts}, harte Bremsungen ${r.hard}, haengen geblieben ${r.unfinished}`);
