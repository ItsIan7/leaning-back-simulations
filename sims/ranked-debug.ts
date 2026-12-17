// Folge 4: Daten fuer Pruefbilder (Wertung gegen Koennen, Spielfolgen einzelner Spieler, Wertungsverlauf).
// Aufruf im Ordner video: node --no-warnings sims/ranked-debug.ts <ausgabe.json>
import { writeFileSync } from "node:fs";
import { RIGS, calibrate, makeLeague, tierBounds, type Params } from "../src/sims/ranked/model.ts";

const OUT = process.argv[2] ?? "out/ranked-debug.json";
const N = 20000;
const cal = calibrate(250, 20);
const base: Params = { n: N, sigma: 250, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const WATCH = Array.from({ length: 16 }, (_, i) => 500 + i * 1100);
const out: Record<string, unknown> = { watch: WATCH };
for (const rig of RIGS) {
  for (const force of rig === "ehrlich" || rig === "fuenfzig" ? [0] : [0, 100]) {
    const lg = makeLeague({ ...base, rig, force });
    for (let r = 0; r < 400; r++) lg.playRound();
    const slot = new Int32Array(N).fill(-1);
    WATCH.forEach((id, i) => (slot[id] = i));
    const seq = WATCH.map(() => [] as number[]);
    const chance = WATCH.map(() => [] as number[]);
    const track = WATCH.map(() => [] as number[]);
    for (let r = 0; r < 200; r++) {
      lg.playRound((m) => {
        for (let j = 0; j < 10; j++) {
          const s = slot[m.ids[j]];
          if (s < 0) continue;
          seq[s].push((j < 5 ? m.wonA : !m.wonA) ? 1 : 0);
          chance[s].push(Math.round(1000 * (j < 5 ? m.pA : 1 - m.pA)) / 1000);
          track[s].push(Math.round(m.rating[j]));
        }
      });
    }
    const pick = Array.from({ length: 4000 }, (_, i) => i * 5);
    out[`${rig}-${force}`] = {
      seq,
      chance,
      track,
      skill: WATCH.map((id) => Math.round(lg.skill[id])),
      scatter: pick.map((i) => [Math.round(lg.skill[i]), Math.round(lg.rating[i])]),
      bounds: tierBounds(lg.rating).map(Math.round),
    };
  }
}
writeFileSync(OUT, JSON.stringify(out));
console.log("geschrieben:", OUT);
