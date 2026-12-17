// Folge 5, Zusatz 2: Was sieht man an Profilen?
//  A) Beste Siegquote nach 300 Spielen, und wie viele Spieler ueber 60 und 65 % liegen.
//  B) Smurfs: 1.000 Spieler, drei Ligen unter ihrem Koennen. Siege in den ersten 50 und 100 Spielen, Abstand danach.
// Aufruf im Ordner video: node --no-warnings sims/forced-zusatz2.ts 100000 ../folgen/05-forced50/ergebnisse
// Gleiche Einstellungen wie sims/forced-run.ts (Hauptlauf): Startwert 2026 fuer A, 4711 fuer B. Schreibt <ordner>/zusatz2.txt.
import { writeFileSync } from "node:fs";
import { TIER_SHARE, calibrate, makeLeague, tierBounds, tierWidth, type Params, type Rig } from "../src/sims/ranked/model.ts";

const N = Number(process.argv[2] ?? 100000);
const OUT = process.argv[3] ?? "out/forced";
const cal = calibrate(250, 20);
const base: Params = { n: N, sigma: 250, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const SYSTEMS: [string, Rig, number][] = [["ehrlich", "ehrlich", 400], ["ausgleich (auf dem Papier gleich)", "ausgleich", 0]];
const GAMES = 300;
const SMURFS = 1000;
const DROP = 3;

const L: string[] = [`Folge 5, Zusatz 2: ${N} Spieler.`, "", `== A) Siegquote nach ${GAMES} Spielen (Startwert 2026)`];
for (const [name, rig, burn] of SYSTEMS) {
  const lg = makeLeague({ ...base, rig });
  for (let r = 0; r < burn; r++) lg.playRound();
  const wins = new Int32Array(N);
  for (let r = 0; r < GAMES; r++)
    lg.playRound((m) => {
      for (let j = 0; j < 10; j++) if (j < 5 ? m.wonA : !m.wonA) wins[m.ids[j]]++;
    });
  let max = 0;
  let min = GAMES;
  const over = [55, 58, 60, 62, 65, 70].map(() => 0);
  for (let i = 0; i < N; i++) {
    if (wins[i] > max) max = wins[i];
    if (wins[i] < min) min = wins[i];
    [55, 58, 60, 62, 65, 70].forEach((p, k) => {
      if (wins[i] * 100 >= p * GAMES) over[k]++;
    });
  }
  L.push(
    `   ${name}: beste Siegquote ${((100 * max) / GAMES).toFixed(1)} % (${max} von ${GAMES}), schlechteste ${((100 * min) / GAMES).toFixed(1)} %`,
    `     Spieler mit mindestens 55 / 58 / 60 / 62 / 65 / 70 %: ${over.join(" / ")}`,
  );
}

L.push("", `== B) Smurfs: ${SMURFS} Spieler, ${DROP} Ligen unter ihrem Koennen (Startwert 4711, Koennen Gold bis Diamond)`);
for (const [name, rig, burn] of SYSTEMS) {
  const lg = makeLeague({ ...base, rig, seed: 4711 });
  for (let r = 0; r < burn; r++) lg.playRound();
  const u = tierWidth(tierBounds(lg.rating));
  const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => lg.skill[a] - lg.skill[b]);
  const total = TIER_SHARE.reduce((a, b) => a + b, 0);
  const cut = (t: number) => Math.floor((TIER_SHARE.slice(0, t).reduce((a, b) => a + b, 0) / total) * N);
  const pool = order.slice(cut(3), cut(7)); // Koennen Gold bis Diamond
  const idx = new Int32Array(N).fill(-1);
  const ids: number[] = [];
  while (ids.length < SMURFS) {
    const id = pool[Math.floor(lg.rnd() * pool.length)];
    if (idx[id] >= 0) continue;
    idx[id] = ids.length;
    ids.push(id);
    lg.rating[id] = lg.skill[id] - DROP * u;
  }
  const w50 = new Int32Array(SMURFS);
  const w100 = new Int32Array(SMURFS);
  const w300 = new Int32Array(SMURFS);
  const gaps: Record<number, number> = {};
  for (let r = 1; r <= 300; r++) {
    lg.playRound((m) => {
      for (let j = 0; j < 10; j++) {
        const c = idx[m.ids[j]];
        if (c < 0) continue;
        if (j < 5 ? m.wonA : !m.wonA) {
          if (r <= 50) w50[c]++;
          if (r <= 100) w100[c]++;
          w300[c]++;
        }
      }
    });
    if (r === 50 || r === 100 || r === 300) gaps[r] = ids.reduce((s, id) => s + (lg.skill[id] - lg.rating[id]) / u, 0) / SMURFS;
  }
  const mean = (a: Int32Array) => a.reduce((s, x) => s + x, 0) / a.length;
  const share = (a: Int32Array, n: number, p: number) => (100 * a.filter((x) => x * 100 >= p * n).length) / a.length;
  L.push(
    `   ${name}: Liga ${u.toFixed(0)} Punkte breit`,
    `     Siege im Mittel: erste 50 Spiele ${mean(w50).toFixed(1)}, erste 100 ${mean(w100).toFixed(1)}, erste 300 ${mean(w300).toFixed(1)}`,
    `     Anteil der Smurfs mit mindestens 60 % nach 100 Spielen: ${share(w100, 100, 60).toFixed(1)} %; mindestens 70 % nach 50 Spielen: ${share(w50, 50, 70).toFixed(1)} %`,
    `     Abstand zum echten Rang in Ligen (Mittel): nach 50: ${gaps[50].toFixed(2)}; nach 100: ${gaps[100].toFixed(2)}; nach 300: ${gaps[300].toFixed(2)}`,
  );
}
writeFileSync(`${OUT}/zusatz2.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
