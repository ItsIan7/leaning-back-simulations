// Folge 4: Aufstiegsversuch (eine Liga zu tief, ehrliches System) bei Streuung 250 und 400. Modell unveraendert.
// Aufruf im Ordner video: node --no-warnings sims/ranked-aufstieg-weit.ts
import { calibrate, makeLeague, tierBounds, tierWidth, type Params } from "../src/sims/ranked/model.ts";
for (const SIGMA of [250, 400]) {
  const N = 40000;
  const cal = calibrate(SIGMA, 20);
  const lg = makeLeague({ n: N, sigma: SIGMA, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 } as Params);
  for (let r = 0; r < 600; r++) lg.playRound();
  const bounds = tierBounds(lg.rating); const u = tierWidth(bounds);
  const idx = new Int32Array(N).fill(-1); const ids: number[] = [];
  while (ids.length < 1000) { const id = Math.floor(lg.rnd() * N); if (idx[id] >= 0 || lg.rating[id] < bounds[1] || lg.rating[id] >= bounds[4]) continue; idx[id] = ids.length; ids.push(id); lg.rating[id] = lg.skill[id] - u; lg.streak[id] = 0; }
  let wins = 0; const arr = new Array(1000).fill(9999); let gap100 = 0;
  for (let r = 1; r <= 800; r++) {
    lg.playRound((m) => { if (r > 100) return; for (let j = 0; j < 10; j++) if (idx[m.ids[j]] >= 0 && (j < 5 ? m.wonA : !m.wonA)) wins++; });
    ids.forEach((id, i) => { const g = lg.skill[id] - lg.rating[id]; if (r === 100) gap100 += g / u / 1000; if (arr[i] > 800 && g <= u / 8) arr[i] = r; });
  }
  arr.sort((a, b) => a - b);
  console.log("sigma", SIGMA, "k", cal.k.toFixed(1), "Liga", u.toFixed(0), "Siege in 100:", (wins / 1000).toFixed(1), "Rueckstand nach 100:", gap100.toFixed(2), "Median Ankunft:", arr[500]);
}
