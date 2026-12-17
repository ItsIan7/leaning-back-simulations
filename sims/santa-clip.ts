// Folge 3: Runden fuer das Bild und die Zahlen fuer die Anzeigen.
// Aufruf im Ordner video: node --no-warnings sims/santa-clip.ts ../folgen/03-secret-santa/ergebnisse
// Schreibt src/sims/santa/clips/e03.json (einzelne Runden aus dem Modell) und
// src/episodes/e03/results.json (Zahlen aus laeufe.json, nichts wird getippt).
//
// Was ausgesucht wird, und wonach:
//   hero      erste Runde mit 10 Leuten, in der genau die Person auf Platz YOU den eigenen Namen zieht
//   fine      erste Runde mit 10 Leuten ohne eigenen Namen
//   block10   erster Block von 100 aufeinanderfolgenden Runden (10 Leute), dessen Zahl kaputter Runden
//             dem gerundeten Ergebnis aus laeufe.json entspricht (63)
//   block100  dasselbe mit 100 Leuten
//   lapse     die 24 Bloecke danach (10 Leute), unveraendert, fuer den Zeitraffer
//   tries     die naechsten zwei Bloecke desselben Laufs mit genau 63 kaputten ("the second try", "the third try")
//   tryDemo   die ersten drei aufeinanderfolgenden Runden (10 Leute, hut), von denen zwei kaputt sind und die dritte nicht
//   back      erste Runde mit Zuruecklegen, in der genau die Person auf Platz YOU einmal zuruecklegt und es aufgeht
//   stuck     erste Runde mit Zuruecklegen, in der niemand zuruecklegt und der Letzten nur der eigene Name bleibt
//   blockBack erster Block von 100 Runden mit Zuruecklegen, dessen Zahl kaputter Runden dem gerundeten Ergebnis entspricht (8)
//   chain     die ersten zwei Runden im Kreis: die Reihenfolge der Karten nach dem ersten und dem zweiten Mischen
//   blockChain die ersten 100 Runden im Kreis (keine ist kaputt)
// Ein Block ist also ein echtes Stueck des Laufs, aber ein ausgesuchtes: Er zeigt den Durchschnitt.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { makeDrawer, mulberry32, type Method } from "../src/sims/santa/model.ts";

const DIR = process.argv[2] ?? "../folgen/03-secret-santa/ergebnisse";
const laeufe = JSON.parse(readFileSync(`${DIR}/laeufe.json`, "utf8")) as {
  rounds: number;
  sizes: number[];
  cells: { method: Method; n: number; rounds: number; broken: number; exactBroken: number | null; ownDist: number[]; attemptsMean: number; attemptsMax: number; attemptsDist: number[]; stuck: number }[];
};
const cell = (method: Method, n: number) => {
  const c = laeufe.cells.find((x) => x.method === method && x.n === n);
  if (!c) throw new Error(`${method} ${n} fehlt in laeufe.json`);
  return c;
};

export const YOU = 3; // Platz der Person, aus deren Augen das Bild beginnt (zieht als Vierte)
const SEED = 20261207;

// ---------- einzelne Runden ----------
function firstRound(n: number, method: Method, seed: number, ok: (gives: Int32Array) => boolean) {
  const d = makeDrawer(n, seed);
  for (let r = 0; r < 100000; r++) {
    const { gives } = d.draw(method);
    if (ok(gives)) return { round: r, gives: Array.from(gives) };
  }
  throw new Error("keine passende Runde gefunden");
}
const owns = (g: ArrayLike<number>) => {
  const out: number[] = [];
  for (let i = 0; i < g.length; i++) if (g[i] === i) out.push(i);
  return out;
};
const hero = firstRound(10, "hut", SEED, (g) => {
  const o = owns(g);
  return o.length === 1 && o[0] === YOU;
});
const fine = firstRound(10, "hut", SEED + 1, (g) => owns(g).length === 0);

// ---------- Bloecke von 100 Runden ----------
function blocks(n: number, method: Method, seed: number, target: number, extra: number) {
  const d = makeDrawer(n, seed);
  for (let b = 0; b < 10000; b++) {
    const rounds: number[][] = [];
    for (let r = 0; r < 100; r++) rounds.push(owns(d.draw(method).gives));
    if (rounds.filter((o) => o.length > 0).length !== target) continue;
    const lapse: string[] = [];
    for (let k = 0; k < extra; k++) {
      let s = "";
      for (let r = 0; r < 100; r++) s += owns(d.draw(method).gives).length > 0 ? "1" : "0";
      lapse.push(s);
    }
    return { block: b, rounds, lapse };
  }
  throw new Error("kein passender Block gefunden");
}
const pct = (x: number) => Math.round(x * 100);
const b10 = blocks(10, "hut", SEED + 2, pct(cell("hut", 10).broken), 24);
const b100 = blocks(100, "hut", SEED + 3, pct(cell("hut", 100).broken), 0);

// Mehrere Bloecke desselben Laufs mit genau `target` kaputten Runden.
function findBlocks(n: number, method: Method, seed: number, target: number, count: number) {
  const d = makeDrawer(n, seed);
  const out: { block: number; rounds: number[][] }[] = [];
  for (let b = 0; b < 10000 && out.length < count; b++) {
    const rounds: number[][] = [];
    for (let r = 0; r < 100; r++) rounds.push(owns(d.draw(method).gives));
    if (rounds.filter((o) => o.length > 0).length === target) out.push({ block: b, rounds });
  }
  if (out.length < count) throw new Error("zu wenige passende Bloecke");
  return out;
}
const all10 = findBlocks(10, "hut", SEED + 2, pct(cell("hut", 10).broken), 3);
if (all10[0].block !== b10.block) throw new Error("findBlocks und blocks sind sich nicht einig");
const tries = all10.slice(1);

// Drei Runden hintereinander: kaputt, kaputt, heil.
const tryDemo = (() => {
  const d = makeDrawer(10, SEED + 4);
  const last: number[][] = [];
  for (let r = 0; r < 100000; r++) {
    last.push(owns(d.draw("hut").gives));
    if (last.length > 3) last.shift();
    if (last.length === 3 && last[0].length > 0 && last[1].length > 0 && last[2].length === 0) return { round: r - 2, own: last };
  }
  throw new Error("keine passende Folge gefunden");
})();

// Zuruecklegen mit Protokoll: derselbe Ablauf wie in model.ts, dazu wer zuruecklegen musste.
// Laeuft neben dem Modell her (gleicher Startwert) und wird Runde fuer Runde dagegen geprueft.
function tracedBack(n: number, seed: number, ok: (back: number[], stuck: boolean) => boolean) {
  const rnd = mulberry32(seed);
  const d = makeDrawer(n, seed);
  const hat = new Int32Array(n);
  for (let r = 0; r < 100000; r++) {
    const m = d.draw("zurueck");
    for (let k = 0; k < n; k++) hat[k] = k;
    let left = n;
    const back: number[] = [];
    const gives: number[] = [];
    let stuck = false;
    for (let i = 0; i < n; i++) {
      let j = Math.floor(rnd() * left);
      if (hat[j] === i) {
        if (left === 1) {
          gives[i] = i;
          stuck = true;
          break;
        }
        back.push(i);
        do j = Math.floor(rnd() * left);
        while (hat[j] === i);
      }
      gives[i] = hat[j];
      hat[j] = hat[--left];
    }
    if (stuck !== m.stuck || back.length !== m.putBack || gives.some((g, i) => g !== m.gives[i])) throw new Error(`Protokoll weicht in Runde ${r} vom Modell ab`);
    if (ok(back, stuck)) return { round: r, gives, back, stuck };
  }
  throw new Error("keine passende Runde gefunden");
}
const back = tracedBack(10, SEED + 5, (b, stuck) => !stuck && b.length === 1 && b[0] === YOU);
const stuck = tracedBack(10, SEED + 5, (b, st) => st && b.length === 0);
const bBack = findBlocks(10, "zurueck", SEED + 6, pct(cell("zurueck", 10).broken), 1)[0];

// Kreis: die Reihenfolge, in der die Namen liegen (von Person 0 aus den Geschenken nach).
const chainDrawer = makeDrawer(10, SEED + 7);
const chainOrder = () => {
  const g = Array.from(chainDrawer.draw("kette").gives);
  const order = [0];
  while (order.length < g.length) order.push(g[order[order.length - 1]]);
  if (g[order[order.length - 1]] !== 0) throw new Error("der Kreis schliesst sich nicht");
  return { gives: g, order };
};
const chain = [chainOrder(), chainOrder()];
const bChain = (() => {
  const d = makeDrawer(10, SEED + 8);
  const rounds: number[][] = [];
  for (let r = 0; r < 100; r++) rounds.push(owns(d.draw("kette").gives));
  if (rounds.some((o) => o.length > 0)) throw new Error("im Kreis hat jemand den eigenen Namen");
  return rounds;
})();
if (cell("kette", 10).broken !== 0) throw new Error("laeufe.json: der Kreis ist nicht bei null");

mkdirSync("src/sims/santa/clips", { recursive: true });
writeFileSync(
  "src/sims/santa/clips/e03.json",
  JSON.stringify({
    you: YOU,
    hero,
    fine,
    block10: { seed: SEED + 2, block: b10.block, own: b10.rounds },
    block100: { seed: SEED + 3, block: b100.block, own: b100.rounds },
    lapse: b10.lapse,
    tries: tries.map((t) => ({ block: t.block, own: t.rounds })),
    tryDemo,
    back,
    stuck,
    blockBack: { seed: SEED + 6, block: bBack.block, own: bBack.rounds },
    chain,
    blockChain: { seed: SEED + 8, own: bChain },
  }),
);

// ---------- Zahlen ----------
const results = {
  rounds: laeufe.rounds,
  totalRounds: laeufe.rounds * laeufe.sizes.length * 4,
  sizes: laeufe.sizes,
  hut: Object.fromEntries(laeufe.sizes.map((n) => [n, { broken: cell("hut", n).broken, exact: cell("hut", n).exactBroken, nobody: cell("hut", n).ownDist[0] }])),
  neu: Object.fromEntries(laeufe.sizes.map((n) => [n, { tries: cell("neu", n).attemptsMean, longest: cell("neu", n).attemptsMax, fivePlus: cell("neu", n).attemptsDist[4] }])),
  zurueck: Object.fromEntries(laeufe.sizes.map((n) => [n, { broken: cell("zurueck", n).broken, stuck: cell("zurueck", n).stuck }])),
  kette: Object.fromEntries(laeufe.sizes.map((n) => [n, { broken: cell("kette", n).broken }])),
};
mkdirSync("src/episodes/e03", { recursive: true });
writeFileSync("src/episodes/e03/results.json", JSON.stringify(results, null, 1));

console.log(`hero: Runde ${hero.round}, gives ${hero.gives.join(" ")}`);
console.log(`fine: Runde ${fine.round}, gives ${fine.gives.join(" ")}`);
console.log(`block10: Block ${b10.block}, kaputt ${b10.rounds.filter((o) => o.length > 0).length} von 100; Zeitraffer: ${b10.lapse.map((s) => s.split("1").length - 1).join(" ")}`);
console.log(`block100: Block ${b100.block}, kaputt ${b100.rounds.filter((o) => o.length > 0).length} von 100`);
console.log(`tries: Bloecke ${tries.map((t) => t.block).join(", ")}; tryDemo ab Runde ${tryDemo.round}: ${tryDemo.own.map((o) => `[${o.join(",")}]`).join(" ")}`);
console.log(`back: Runde ${back.round}, gives ${back.gives.join(" ")}; stuck: Runde ${stuck.round}, gives ${stuck.gives.join(" ")}`);
console.log(`blockBack: Block ${bBack.block}, kaputt ${bBack.rounds.filter((o) => o.length > 0).length}; chain: ${chain.map((c) => c.order.join(" ")).join(" | ")}`);
console.log(`hut 10: ${results.hut[10].broken}, hut 100: ${results.hut[100].broken}, zurueck 10: ${results.zurueck[10].broken}, kette 10: ${results.kette[10].broken}`);
