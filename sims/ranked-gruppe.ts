// Folge 4: Zusatzmessungen fuer Fassung 3 des Skripts (11.12.2026). Das Modell ist unveraendert.
// Aufruf im Ordner video: node --no-warnings sims/ranked-gruppe.ts 40000 ../folgen/04-ranked/ergebnisse
// Schreibt <ordner>/gruppe.json und <ordner>/gruppe.txt.
//
// A. Was finden mehrere Spielverlaeufe zusammen? Je 10 und je 100 Spieler legen ihre 200 Spiele
//    zusammen; Alarm, wenn die gemeinsame Zahl ausserhalb dessen liegt, was 95 % der Gruppen im
//    ehrlichen System sehen.
// B. Auf welcher Seite steht ein Spieler, der eine Liga zu tief eingestuft ist? (gebremstes Team,
//    beguenstigtes Team, weder noch), erste 100 Spiele.
// C. Wie viele Spiele sind fuer irgendwen gezinkt?
import { mkdirSync, writeFileSync } from "node:fs";
import { calibrate, makeLeague, tierBounds, tierWidth, type Params, type Rig } from "../src/sims/ranked/model.ts";
import { quantile } from "./ranked-stats.ts";

const N = Number(process.argv[2] ?? 40000);
const OUT = process.argv[3] ?? "out/ranked";
const SIGMA = 250;
const BURN = 400;
const R = 200;
const cal = calibrate(SIGMA, 20);
const base: Params = { n: N, sigma: SIGMA, k: cal.k, jitter: 30, rig: "ehrlich", streak: 3, rigNoise: 0, tol: 5, force: 0, initErr: cal.err, anchor: true, seed: 2026 };
const t0 = Date.now();

type Counts = { aw: Float64Array; awWon: Float64Array; al: Float64Array; alWon: Float64Array };
function record(rig: Rig, force: number) {
  const lg = makeLeague({ ...base, rig, force });
  for (let r = 0; r < BURN; r++) lg.playRound();
  const c: Counts = { aw: new Float64Array(N), awWon: new Float64Array(N), al: new Float64Array(N), alWon: new Float64Array(N) };
  let games = 0;
  let rigged = 0;
  const side = { hurt: 0, hurtWon: 0, fav: 0, favWon: 0, none: 0, noneWon: 0 };
  for (let r = 0; r < R; r++) {
    lg.playRound((m) => {
      let w = 0;
      for (let j = 0; j < 10; j++) w += j < 5 ? m.weight[j] : -m.weight[j];
      games++;
      if (w !== 0) rigged++;
      for (let j = 0; j < 10; j++) {
        const id = m.ids[j];
        const inA = j < 5;
        const won = inA ? m.wonA : !m.wonA;
        if (m.streak[j] >= 3) { c.aw[id]++; if (won) c.awWon[id]++; }
        if (m.streak[j] <= -3) { c.al[id]++; if (won) c.alWon[id]++; }
        const mine = inA ? w : -w; // < 0: mein Team traegt die Gebremsten
        if (mine < 0) { side.hurt++; if (won) side.hurtWon++; }
        else if (mine > 0) { side.fav++; if (won) side.favWon++; }
        else { side.none++; if (won) side.noneWon++; }
      }
    });
  }
  return { lg, c, riggedShare: rigged / games, side };
}

function groups(c: Counts, size: number) {
  const afterWins: number[] = [];
  const afterLosses: number[] = [];
  const cont: number[] = [];
  for (let g = 0; (g + 1) * size <= N; g++) {
    let aw = 0, awW = 0, al = 0, alW = 0;
    for (let i = g * size; i < (g + 1) * size; i++) { aw += c.aw[i]; awW += c.awWon[i]; al += c.al[i]; alW += c.alWon[i]; }
    afterWins.push(awW / aw);
    afterLosses.push(alW / al);
    cont.push((awW + (al - alW)) / (aw + al));
  }
  return { afterWins, afterLosses, cont };
}
const share = (a: number[], f: (x: number) => boolean) => a.filter(f).length / a.length;

const honest = record("ehrlich", 0);
console.log(`ehrlich fertig (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
const out: any = { params: { n: N, sigma: SIGMA, burn: BURN, games: R }, pooled: [], sides: [], under: [] };
const L: string[] = [];
L.push(`Folge 4, Zusatzmessungen fuer Fassung 3. ${N} Spieler, Streuung ${SIGMA}, ${BURN} Runden Einschwingen, ${R} Spiele je Spieler. Modell unveraendert.`);
L.push("");
L.push("A. MEHRERE SPIELVERLAEUFE ZUSAMMEN (Alarm = ausserhalb dessen, was 95 % der Gruppen im ehrlichen System sehen)");
L.push("   System            | Gruppe | Regel                                   | Fehlalarm ehrlich | gefunden");
const CASES: { name: string; rig: Rig; force: number }[] = [
  { name: "bremse", rig: "bremse", force: 0 },
  { name: "verlierer", rig: "verlierer", force: 0 },
];
const recs: Record<string, ReturnType<typeof record>> = {};
for (const cs of CASES) {
  const rec = record(cs.rig, cs.force);
  recs[cs.name] = rec;
  console.log(`${cs.name} fertig (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const size of [1, 10, 100]) {
    const h = groups(honest.c, size);
    const g = groups(rec.c, size);
    const rules: { label: string; hv: number[]; gv: number[]; low: boolean }[] = [
      { label: "Siegquote nach 3 Siegen zu niedrig", hv: h.afterWins, gv: g.afterWins, low: true },
      { label: "Siegquote nach 3 Niederlagen zu niedrig", hv: h.afterLosses, gv: g.afterLosses, low: true },
      { label: "Serie setzt sich zu oft fort", hv: h.cont, gv: g.cont, low: false },
    ];
    for (const ru of rules) {
      const hv = ru.hv.filter((x) => !Number.isNaN(x));
      const gv = ru.gv.filter((x) => !Number.isNaN(x));
      const thr = quantile(Float64Array.from(hv), ru.low ? 0.05 : 0.95);
      const f = ru.low ? (x: number) => x < thr : (x: number) => x > thr;
      const row = { system: cs.name, size, rule: ru.label, groups: gv.length, threshold: thr, falseAlarm: share(hv, f), detected: share(gv, f) };
      out.pooled.push(row);
      L.push(`   ${cs.name.padEnd(17)} | ${String(size).padStart(6)} | ${ru.label.padEnd(39)} | ${(row.falseAlarm * 100).toFixed(1).padStart(5)} % | ${(row.detected * 100).toFixed(1).padStart(5)} %  (Schwelle ${(thr * 100).toFixed(1)} %, ${gv.length} Gruppen)`);
    }
  }
}
L.push("");
L.push("C. WIE VIELE SPIELE SIND FUER IRGENDWEN GEZINKT, UND AUF WELCHER SEITE STEHT EIN SPIELER IM SCHNITT?");
L.push("   System            | Spiele mit Eingriff | gebremstes Team (Anteil, Siegquote) | beguenstigtes Team (Anteil, Siegquote) | kein Eingriff");
for (const cs of CASES) {
  const s = recs[cs.name].side;
  const tot = s.hurt + s.fav + s.none;
  const row = { system: cs.name, riggedShare: recs[cs.name].riggedShare, hurtShare: s.hurt / tot, hurtWin: s.hurtWon / s.hurt, favShare: s.fav / tot, favWin: s.favWon / s.fav, noneShare: s.none / tot };
  out.sides.push(row);
  L.push(`   ${cs.name.padEnd(17)} | ${(row.riggedShare * 100).toFixed(1)} % | ${(row.hurtShare * 100).toFixed(1)} %, ${(row.hurtWin * 100).toFixed(1)} % | ${(row.favShare * 100).toFixed(1)} %, ${(row.favWin * 100).toFixed(1)} % | ${(row.noneShare * 100).toFixed(1)} %`);
}

// ---- B. Eine Liga zu tief: auf welcher Seite?
L.push("");
L.push("B. EINE LIGA ZU TIEF, ERSTE 100 SPIELE: AUF WELCHER SEITE? (je 1000 Spieler aus Silver bis Platinum)");
L.push("   System            | selbst gebremst | im gebremsten Team (mit selbst) | im beguenstigten Team | Siege");
for (const cs of CASES) {
  const lg = recs[cs.name].lg;
  const bounds = tierBounds(lg.rating);
  const u = tierWidth(bounds);
  const idx = new Int32Array(N).fill(-1);
  let k = 0;
  while (k < 1000) {
    const id = Math.floor(lg.rnd() * N);
    if (idx[id] >= 0 || lg.rating[id] < bounds[1] || lg.rating[id] >= bounds[4]) continue;
    idx[id] = k++;
    lg.rating[id] = lg.skill[id] - u;
    lg.streak[id] = 0;
  }
  let self = 0, hurt = 0, fav = 0, wins = 0, n = 0;
  for (let r = 0; r < 100; r++) {
    lg.playRound((m) => {
      let w = 0;
      for (let j = 0; j < 10; j++) w += j < 5 ? m.weight[j] : -m.weight[j];
      for (let j = 0; j < 10; j++) {
        if (idx[m.ids[j]] < 0) continue;
        const inA = j < 5;
        const mine = inA ? w : -w;
        n++;
        if (m.weight[j] < 0) self++;
        if (mine < 0) hurt++;
        if (mine > 0) fav++;
        if (inA ? m.wonA : !m.wonA) wins++;
      }
    });
  }
  const row = { system: cs.name, selfHurt: (100 * self) / n, hurtTeam: (100 * hurt) / n, favTeam: (100 * fav) / n, wins: (100 * wins) / n };
  out.under.push(row);
  L.push(`   ${cs.name.padEnd(17)} | ${row.selfHurt.toFixed(1)} von 100 | ${row.hurtTeam.toFixed(1)} von 100 | ${row.favTeam.toFixed(1)} von 100 | ${row.wins.toFixed(1)}`);
}
L.push("");
L.push(`Laufzeit ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/gruppe.json`, JSON.stringify(out, null, 1));
writeFileSync(`${OUT}/gruppe.txt`, L.join("\n") + "\n");
console.log(L.join("\n"));
