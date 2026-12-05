// Eichung: Jede Kreuzung muss allein so viel durchlassen, wie Handbuch und
// Feldmessungen angeben, bevor die drei verglichen werden.
// Aufruf im Ordner video: node --no-warnings sims/junction-calib.ts [was] [seeds]
//   was: ring | signal | links | stop | alle
import { DEFAULTS, run, type Params } from "../src/sims/junction/model.ts";

const what = process.argv[2] ?? "alle";
const seeds = Number(process.argv[3] ?? 4);
const over: Partial<Params> = process.argv[4] ? JSON.parse(process.argv[4]) : {};
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const T0 = 300;
const T1 = 2100;
const rate = (times: number[]) => (times.filter((t) => t >= T0 && t < T1).length / (T1 - T0)) * 3600;
const only = (turn: number) => [0, 1, 2].map((k) => (k === turn ? 1 : 0));

if (what === "ring" || what === "alle") {
  console.log("\nKreisverkehr: Wie viele Autos kommen aus einer vollen Zufahrt hinein, wenn im Kreis vc Autos pro Stunde vorbeifahren?");
  console.log("Handbuch: HCM 6 (2016) c = 1380 * exp(-0,00102 vc); NCHRP 572 (2007) c = 1130 * exp(-0,0010 vc).");
  console.log("vc soll | vc ist | Modell | HCM 6 | NCHRP 572");
  for (const vc of [0, 200, 400, 600, 800, 1000]) {
    const got: number[] = [];
    const circ: number[] = [];
    for (let s = 1; s <= seeds; s++) {
      const r = run({
        ...DEFAULTS,
        ...over,
        kind: "roundabout",
        seed: s * 101 + vc,
        phases: [{ until: T1, perHour: [2400, 0, 0, vc] }],
        turns: [DEFAULTS.turns[0], only(1), only(1), only(1)],
      });
      got.push(rate(r.lineTimes[0]));
      circ.push(rate(r.lineTimes[3]));
    }
    console.log(`${String(vc).padStart(7)} | ${mean(circ).toFixed(0).padStart(6)} | ${mean(got).toFixed(0).padStart(6)} | ${(1380 * Math.exp(-0.00102 * vc)).toFixed(0).padStart(5)} | ${(1130 * Math.exp(-0.001 * vc)).toFixed(0).padStart(5)}`);
  }
}

if (what === "ring4" || what === "alle") {
  console.log("");
  console.log("Kreisverkehr, alle vier Zufahrten voll. Dann faehrt vor jeder Einfahrt so viel vorbei, wie hineinkommt.");
  console.log("Handbuch: HCM 6 ergibt 686 je Einfahrt (q = 1380 * exp(-0,00102 q)), NCHRP 572 ergibt 612.");
  for (const mix of [DEFAULTS.turns[0], [0, 1, 0]]) {
    const got: number[] = [];
    for (let s = 1; s <= seeds; s++) {
      const r = run({ ...DEFAULTS, ...over, kind: "roundabout", seed: s * 77, phases: [{ until: T1, perHour: [2400, 2400, 2400, 2400] }], turns: [mix, mix, mix, mix] });
      got.push(mean(r.lineTimes.map(rate)));
    }
    console.log(`   Abbieger ${mix.join("/")}: ${mean(got).toFixed(0)} je Stunde und Einfahrt`);
  }
}

if (what === "signal" || what === "alle") {
  console.log("\nAmpel: Abfluss bei Gruen, nur Geradeausfahrer. Handbuch (HCM): 1.900 Pkw je Stunde Gruen und Spur, also rund 1,9 s je Auto.");
  const heads: number[] = [];
  let through = 0;
  for (let s = 1; s <= seeds; s++) {
    const r = run({ ...DEFAULTS, ...over, kind: "signal", seed: s * 31, phases: [{ until: T1, perHour: [2400, 0, 2400, 0] }], turns: [only(1), only(1), only(1), only(1)] });
    for (const leg of [0, 2]) {
      const lt = r.lineTimes[leg].filter((t) => t >= T0 && t < T1);
      // Abstaende innerhalb einer Gruenphase, ab dem fuenften Auto
      let k = 0;
      for (let i = 1; i < lt.length; i++) {
        const h = lt[i] - lt[i - 1];
        if (h > 6) k = 0;
        else {
          k++;
          if (k >= 4) heads.push(h);
        }
      }
      through += rate(r.lineTimes[leg]) / 2 / seeds;
    }
  }
  const h = mean(heads);
  console.log(`   Abstand ab dem fuenften Auto: ${h.toFixed(2)} s, das sind ${(3600 / h).toFixed(0)} Autos je Stunde Gruen. Durchsatz bei 25 s Gruen von 60 s: ${through.toFixed(0)} je Stunde und Arm.`);
}

if (what === "links" || what === "alle") {
  console.log("\nAmpel bei Dauergruen: Linksabbieger aus voller Zufahrt gegen vo Autos Gegenverkehr.");
  console.log("Handbuch (HCM, Luecke 4,5 s, Folgezeit 2,5 s): c = vo * exp(-vo*4,5/3600) / (1 - exp(-vo*2,5/3600)).");
  console.log("vo soll | vo ist | Modell | HCM");
  for (const vo of [200, 400, 600, 800, 1000]) {
    const got: number[] = [];
    const opp: number[] = [];
    for (let s = 1; s <= seeds; s++) {
      const r = run({
        ...DEFAULTS,
        ...over,
        kind: "signal",
        seed: s * 57 + vo,
        phases: [{ until: T1, perHour: [2400, 0, vo, 0] }],
        turns: [only(2), only(1), only(1), only(1)],
        signal: { ...DEFAULTS.signal, mode: "fixed", green: [100000, 5] },
      });
      got.push(rate(r.lineTimes[0]));
      opp.push(rate(r.lineTimes[2]));
    }
    const hcm = (vo * Math.exp((-vo * 4.5) / 3600)) / (1 - Math.exp((-vo * 2.5) / 3600));
    console.log(`${String(vo).padStart(7)} | ${mean(opp).toFixed(0).padStart(6)} | ${mean(got).toFixed(0).padStart(6)} | ${hcm.toFixed(0).padStart(5)}`);
  }
}

if (what === "stop" || what === "alle") {
  console.log("\nStoppschild an allen Seiten: Abstand zweier Abfahrten aus einer vollen Zufahrt, nur Geradeausfahrer.");
  console.log("Handbuch (HCM, Kyte u. a.): allein 3,9 s; Gegenueber auch voll 4,7 s; Querstrasse voll 5,8 s; alle vier voll: 7,0 bis 9,6 s.");
  const cases: [string, number[]][] = [
    ["nur ein Arm voll        ", [2400, 0, 0, 0]],
    ["Arm und Gegenueber voll ", [2400, 0, 2400, 0]],
    ["Arm und Querstrasse voll", [2400, 2400, 0, 0]],
    ["alle vier voll          ", [2400, 2400, 2400, 2400]],
  ];
  for (const [name, flows] of cases) {
    const hs: number[] = [];
    for (let s = 1; s <= seeds; s++) {
      const r = run({ ...DEFAULTS, ...over, kind: "stop", seed: s * 13, phases: [{ until: T1, perHour: flows }], turns: [only(1), only(1), only(1), only(1)] });
      hs.push(3600 / rate(r.lineTimes[0]));
    }
    console.log(`   ${name}: ${mean(hs).toFixed(2)} s je Auto (${(3600 / mean(hs)).toFixed(0)} je Stunde)`);
  }
  const hs: number[] = [];
  for (let s = 1; s <= seeds; s++) {
    const r = run({ ...DEFAULTS, ...over, kind: "stop", seed: s * 17, phases: [{ until: T1, perHour: [2400, 2400, 2400, 2400] }] });
    hs.push(mean(r.lineTimes.map(rate)));
  }
  console.log(`   alle vier voll, mit Abbiegern (20/60/20): ${mean(hs).toFixed(0)} je Stunde und Arm`);
}
