// Folge 1: Zwei Spuren werden eine.
//
// Fahrzeugfolge nach dem Intelligent Driver Model (Treiber, Hennecke, Helbing
// 2000). Alles deterministisch: fester Seed, fester Zeitschritt.
//
// Spur 0 laeuft durch. Spur 1 endet bei xEnd.
//
// Drei Arten einzuscheren:
// 1. Unterwegs, im fliessenden Verkehr: nur in Luecken, in denen der
//    Hintermann kaum bremsen muss.
// 2. Unterwegs, am Stauende (nur Fruehfahrer): Sie richten sich nach dem Auto
//    nebenan und werden von hoeflichen Fahrern einzeln reingelassen.
// 3. An der Einfaedelstelle (die letzten Meter): Reissverschluss. Alle Autos
//    beider Spuren bekommen eine gemeinsame Reihenfolge, abwechselnd eins von
//    jeder Spur, solange auf beiden eins wartet. Jeder folgt dem Auto vor ihm
//    in dieser Reihenfolge, auch wenn es noch auf der anderen Spur faehrt.
//    Wer nicht reinlaesst, nimmt sich den Platz des Autos vor ihm.

export type Phase = { until: number; perHour: number };

export type Params = {
  seed: number;
  dt: number;
  phases: Phase[]; // Zufluss beider Spuren zusammen
  shareLate: number; // Anteil der Fahrer auf Spur 1, die bis zum Ende fahren
  shareYield: number; // Anteil der Fahrer auf Spur 0, die reinlassen
  xSign: number; // ab hier sehen alle das Schild
  xEnd: number; // Ende von Spur 1
  xExit: number; // Ende der Messstrecke
  seekZoneLate: number; // so weit vor dem Ende nehmen Spaetfahrer eine Luecke im fliessenden Verkehr
  mergeZone: number; // so weit vor dem Spurende beginnen die Autos, sich abwechselnd anzuordnen
  switchZone: number; // erst so kurz vor dem Ende wird die Spur gewechselt
  v0: number; // Wunschtempo davor, m/s
  v0Zone: number; // Wunschtempo in der Engstelle, m/s
  earlyLook: number; // so weit voraus erkennen Fruehfahrer einen Stau auf der Nachbarspur
  zoneT: number; // in der Engstelle halten Fahrer mehr Abstand: Faktor auf die Zeitluecke
  bCoop: number; // so stark bremst jemand an der Einfaedelstelle fuer den Vordermann der anderen Spur
  // Zustand alle n Schritte mitschreiben, auf Wunsch nur ein Zeitfenster und
  // einen Streckenabschnitt.
  record?: { every: number; from?: number; to?: number; xMin?: number; xMax?: number };
};

export const DEFAULTS: Omit<Params, "seed" | "phases" | "shareLate" | "shareYield"> = {
  dt: 0.25,
  // 8 km Anlauf, damit auch der laengste Stau auf die Strecke passt.
  xSign: 6800,
  xEnd: 8000,
  xExit: 8600,
  // Geeicht am 01.12.2026: Bei 600 m kommt beim Reissverschluss so viel durch
  // wie beim fruehen Einfaedeln. Das ist der Befund der Feldstudien (Virginia
  // 2004, Minnesota 2004, Florida 2009: kein signifikanter Unterschied).
  seekZoneLate: 750,
  mergeZone: 600,
  switchZone: 150,
  v0: 25,
  v0Zone: 16.7,
  bCoop: 2,
  // Die Engstelle ist der Engpass, wie auf der Strasse. Geeicht auf rund
  // 1.450 Autos pro Stunde (gemessen: 1.400 bis 1.650).
  zoneT: 1.15,
  earlyLook: 800,
};

export type Car = {
  id: number;
  lane: 0 | 1;
  entryLane: 0 | 1;
  x: number;
  v: number;
  a: number;
  len: number;
  T: number; // Zeitluecke
  aMax: number;
  b: number; // angenehme Bremsung
  vf: number; // persoenlicher Faktor aufs Wunschtempo
  late: boolean;
  yields: boolean;
  cutIn: boolean; // unterwegs ist schon jemand vor diesem Auto eingeschert
  inSeq: boolean; // hat einen Platz in der Reihenfolge der Einfaedelstelle
  pos: number; // Platz in dieser Reihenfolge
  wait: number;
  seekFrom: number;
  seeking: boolean;
  tSched: number;
  tEnter: number;
  mergedX: number;
  hardBrakes: number;
  stops: number;
  wasStopped: boolean;
};

export type CarResult = {
  id: number;
  entryLane: 0 | 1;
  late: boolean;
  yields: boolean;
  travel: number; // Sekunden von der geplanten Ankunft bis zur Ausfahrt
  exitT: number;
  mergedX: number;
  hardBrakes: number;
  stops: number;
};

export type Frame = { t: number; cars: [number, number, number, number, number][] }; // id, spur, x, v, flags

export type RunResult = {
  cars: CarResult[];
  maxQueue: [number, number]; // laengster Rueckstau je Spur, Meter vor dem Spurende
  meanQueue: [number, number];
  contacts: number; // Abstaende unter null: muss 0 sein
  unfinished: number; // Autos, die bis zum Zeitlimit nicht durch sind: muss 0 sein
  entryBlocked: number; // Schritte, in denen der Stau bis zur Einfahrt reichte: sollte 0 sein
  hardByBin: number[]; // harte Bremsungen je 200 Meter
  entered: number;
  exited: number;
  simTime: number;
  peakExitPerHour: number; // staerkste 5 Minuten am Ausgang
  frames: Frame[];
};

const S0 = 2; // Mindestabstand im Stand
const B_SAFE = 3; // haerteste Bremsung, die ein Einscheren an der Einfaedelstelle zumutet
const B_POLITE = 1; // unterwegs: Einscheren nur, wenn der Hintermann kaum bremsen muss
const LOOK = 40; // so weit voraus achtet man unterwegs auf Blinker
const NEAR = 25; // so nah vor der Einfaedelstelle zaehlt ein Auto als wartend
const A_MIN = -8;
const SLOW = 10; // m/s (36 km/h), darunter zaehlt ein Auto zum Rueckstau

export function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function idm(v: number, gap: number, dv: number, v0: number, T: number, aMax: number, b: number) {
  const free = 1 - Math.pow(v / v0, 4);
  if (gap === Infinity) return Math.max(A_MIN, aMax * free);
  const g = Math.max(gap, 0.1);
  const sStar = S0 + Math.max(0, v * T + (v * dv) / (2 * Math.sqrt(aMax * b)));
  return Math.max(A_MIN, aMax * (free - (sStar / g) * (sStar / g)));
}

// Naechstes Auto vor Position x in einer absteigend sortierten Spur, sonst -1.
function aheadIndex(lane: Car[], x: number) {
  let lo = 0;
  let hi = lane.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lane[mid].x > x) {
      res = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return res;
}

export function run(p: Params): RunResult {
  const rnd = mulberry32(p.seed);
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);

  // Ankuenfte je Spur als Poisson-Strom, Rate je Phase.
  const horizon = p.phases[p.phases.length - 1].until;
  const rateAt = (t: number) => {
    for (const ph of p.phases) if (t < ph.until) return ph.perHour / 3600 / 2;
    return 0;
  };
  const pending: Car[][] = [[], []];
  let nextId = 0;
  for (const lane of [0, 1] as const) {
    let t = 0;
    for (;;) {
      const r = rateAt(t);
      if (r <= 0) break;
      t += Math.max(1.0, -Math.log(1 - rnd()) / r);
      if (t >= horizon) break;
      pending[lane].push({
        id: nextId++,
        lane,
        entryLane: lane,
        x: 0,
        v: 0,
        a: 0,
        len: between(4.2, 5.2),
        T: between(1.2, 1.8),
        aMax: between(0.9, 1.3),
        b: between(1.3, 1.8),
        vf: between(0.92, 1.08),
        late: rnd() < p.shareLate,
        yields: rnd() < p.shareYield,
        cutIn: false,
        inSeq: false,
        pos: -1,
        wait: 0,
        seekFrom: p.xSign + between(0, 300),
        seeking: false,
        tSched: t,
        tEnter: 0,
        mergedX: -1,
        hardBrakes: 0,
        stops: 0,
        wasStopped: false,
      });
    }
  }
  const total = pending[0].length + pending[1].length;
  const head = [0, 0];

  const lanes: Car[][] = [[], []];
  let seq: Car[] = []; // Reihenfolge an der Einfaedelstelle, vorderster zuerst
  let lastLane = 0; // von welcher Spur der zuletzt eingereihte kam
  const results: CarResult[] = [];
  const frames: Frame[] = [];
  const exitTimes: number[] = [];
  let contacts = 0;
  let entryBlocked = 0;
  const hardByBin: number[] = new Array(Math.ceil(p.xExit / 200)).fill(0);
  const maxQueue: [number, number] = [0, 0];
  const sumQueue: [number, number] = [0, 0];
  let queueSamples = 0;

  const zoneStart = p.xEnd - p.mergeZone;
  const rampStart = p.xEnd - 300;
  const v0At = (c: Car) => {
    if (c.x >= p.xEnd) return p.v0Zone * c.vf;
    if (c.x <= rampStart) return p.v0 * c.vf;
    const k = (c.x - rampStart) / 300;
    return (p.v0 + (p.v0Zone - p.v0) * k) * c.vf;
  };
  // In der Engstelle (enge Spur, Baustelle) halten alle mehr Abstand.
  const Tat = (c: Car) => (c.x >= p.xEnd ? c.T * p.zoneT : c.T);
  // Die Spuren laufen an der Einfaedelstelle allmaehlich zusammen. Am Anfang
  // duerfen zwei Autos noch nebeneinander fahren (1), am Ende muessen sie
  // hintereinander sein (0). Dazwischen waechst der noetige Abstand stetig.
  const taper = (x: number) => Math.min(1, Math.max(0, (p.xEnd - x) / p.mergeZone));
  // Das vorderste noch nicht eingereihte Auto einer Spur vor dem Spurende.
  const nextUnassigned = (arr: Car[]) => {
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i];
      if (c.x >= p.xEnd) continue;
      if (c.x < zoneStart - NEAR) return null;
      if (!c.inSeq) return c;
    }
    return null;
  };

  let t = 0;
  let step = 0;
  const maxTime = horizon * 3;

  while ((results.length < total || t < horizon) && t < maxTime) {
    // 1. Einfahrt bei x = 0, wenn Platz ist. Sonst warten die Autos davor,
    //    ihre Wartezeit zaehlt mit.
    for (const lane of [0, 1] as const) {
      while (head[lane] < pending[lane].length && pending[lane][head[lane]].tSched <= t) {
        const c = pending[lane][head[lane]];
        const arr = lanes[lane];
        const last = arr[arr.length - 1];
        let vIn = p.v0 * c.vf;
        if (last) {
          const gap = last.x - last.len;
          if (gap < 150) vIn = Math.min(vIn, last.v);
          if (gap < S0 + vIn * c.T) {
            if (last.v < SLOW) entryBlocked++;
            break;
          }
        }
        c.v = vIn;
        c.tEnter = t;
        arr.push(c);
        head[lane]++;
      }
    }

    const l0 = lanes[0];
    const l1 = lanes[1];

    // 2. Reihenfolge an der Einfaedelstelle.
    //    Raus ist, wer auf der durchgehenden Spur am Spurende vorbei ist.
    for (let i = 0; i < seq.length; i++) {
      if (seq[i].lane === 0 && seq[i].x >= p.xEnd) {
        seq = seq.filter((c) => !(c.lane === 0 && c.x >= p.xEnd));
        break;
      }
    }
    for (;;) {
      const c0 = nextUnassigned(l0);
      const c1 = nextUnassigned(l1);
      const in0 = c0 !== null && c0.x >= zoneStart;
      const in1 = c1 !== null && c1.x >= zoneStart;
      if (!in0 && !in1) break;
      // Abwechselnd: Ist die andere Spur dran und dort wartet eins, kommt es zuerst.
      let pick: Car;
      if (c0 && c1) pick = lastLane === 0 ? c1 : c0;
      else pick = (c0 ?? c1) as Car;
      pick.inSeq = true;
      seq.push(pick);
      lastLane = pick.lane;
    }
    //    Wer nicht reinlaesst, nimmt den Platz des Autos der anderen Spur vor ihm.
    //    Wer reinlassen will, aber neben dem anderen steht und nicht weiterkommt,
    //    faehrt nach vier Sekunden selbst.
    for (let i = 1; i < seq.length; i++) {
      let j = i;
      while (j > 0 && seq[j].lane === 0 && seq[j - 1].lane === 1) {
        const c = seq[j];
        const m = seq[j - 1];
        // Auch wer reinlaesst, laesst nur einen rein.
        // Blockieren kann nur, wer nah dran ist: Ist der andere schon einen
        // vollen Sicherheitsabstand voraus, hat er die Luecke.
        const close = m.x - m.len - c.x < Math.max(10, c.v * c.T);
        let swap = (!c.yields && close) || (j >= 2 && seq[j - 2].lane === 1);
        if (!swap && c.v < 0.3 && m.v < 0.3 && m.x - m.len - c.x < 1.6) {
          c.wait += p.dt;
          if (c.wait > 4) {
            swap = true;
            c.wait = 0;
          }
        }
        if (!swap) break;
        seq[j] = m;
        seq[j - 1] = c;
        j--;
      }
    }
    for (let i = 0; i < seq.length; i++) seq[i].pos = i;

    // 3. Beschleunigungen aus dem jetzigen Zustand.
    for (let i = 0; i < l0.length; i++) {
      const c = l0[i];
      const lead = i > 0 ? l0[i - 1] : null;
      const v0 = v0At(c);
      let a = lead
        ? idm(c.v, lead.x - lead.len - c.x, c.v - lead.v, v0, Tat(c), c.aMax, c.b)
        : idm(c.v, Infinity, 0, v0, Tat(c), c.aMax, c.b);
      if (c.inSeq && c.x < p.xEnd) {
        // An der Einfaedelstelle: dem Vordermann der Reihenfolge folgen.
        const m = c.pos > 0 ? seq[c.pos - 1] : null;
        if (m && m.lane === 1) {
          const gap = m.x - m.len - c.x + (m.len + S0) * taper(c.x);
          const aCoop = idm(c.v, Math.max(0.5, gap), c.v - m.v, v0, Tat(c), c.aMax, c.b);
          a = Math.min(a, Math.max(aCoop, -p.bCoop));
        }
      } else if (c.x < zoneStart) {
        const k = aheadIndex(l1, c.x);
        if (k >= 0) {
          const m = l1[k];
          if (m.seeking && !m.late && !m.inSeq && m.x - c.x < LOOK) {
            // Am Stauende, bei Schritttempo, ordnet sich der Fruehfahrer
            // nebenan einfach hinten ein. Dafuer braucht es keine
            // Hoeflichkeit: Wer vorn ist, ist vorn.
            const tail = m.v < 8 && c.v < 10;
            // Im fliessenden Verkehr laesst nur der Hoefliche rein, und nur einmal.
            if (tail || (c.yields && !c.cutIn)) {
              const aCoop = idm(c.v, Math.max(0.5, m.x - m.len - c.x), c.v - m.v, v0, Tat(c), c.aMax, c.b);
              a = Math.min(a, Math.max(aCoop, tail ? -1.5 : -B_POLITE));
            }
          }
        }
      }
      c.a = a;
    }
    for (let i = 0; i < l1.length; i++) {
      const c = l1[i];
      const lead = i > 0 ? l1[i - 1] : null;
      const v0 = v0At(c);
      let a = lead
        ? idm(c.v, lead.x - lead.len - c.x, c.v - lead.v, v0, Tat(c), c.aMax, c.b)
        : idm(c.v, Infinity, 0, v0, Tat(c), c.aMax, c.b);
      // Das Spurende wirkt wie ein stehendes Hindernis.
      a = Math.min(a, idm(c.v, p.xEnd - c.x, c.v, v0, Tat(c), c.aMax, c.b));

      if (c.inSeq) {
        c.seeking = true;
        // Hinter dem letzten Auto der durchgehenden Spur bleiben, das in der
        // Reihenfolge vor einem steht.
        for (let k = c.pos - 1; k >= 0; k--) {
          const m = seq[k];
          if (m.lane !== 0) continue;
          // Fuer einen Blockierer, der noch deutlich hinter einem faehrt,
          // bremst niemand. Wer blockiert wird, rollt bis zum Spurende und
          // wartet dort. (Fuer alle Vordermaenner so zu verfahren, liess den
          // Reissverschluss stocken: verworfen am 02.12.2026.)
          if (!m.yields && m.x - c.x < -c.len) break;
          const gap = m.x - m.len - c.x + (m.len + S0) * taper(c.x);
          const aSync = idm(c.v, Math.max(0.5, gap), c.v - m.v, v0, Tat(c), c.aMax, c.b);
          a = Math.min(a, Math.max(aSync, -c.b));
          break;
        }
      } else if (c.late) {
        c.seeking = c.x >= p.xEnd - p.seekZoneLate;
      } else {
        // Fruehfahrer suchen ab dem Schild, oder sobald nebenan der Stau
        // beginnt. Sie ueberholen den Stau nicht.
        const k = aheadIndex(l0, c.x);
        const put = k >= 0 ? l0[k] : null;
        // Ein Stau ist von weitem zu sehen: Bremslichter, stehende Autos.
        let jamAhead = false;
        for (let q = k; q >= 0 && l0[q].x - c.x < p.earlyLook; q--) {
          if (l0[q].v < 8) {
            jamAhead = true;
            break;
          }
        }
        c.seeking = c.x >= c.seekFrom || jamAhead;
        if (c.seeking && put) {
          const aSync = idm(c.v, Math.max(0.5, put.x - put.len - c.x), c.v - put.v, v0, Tat(c), c.aMax, c.b);
          a = Math.min(a, Math.max(aSync, -c.b));
        }
      }
      c.a = a;
    }

    // 4. Bewegen.
    for (const arr of lanes) {
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        if (c.a < -4) {
          c.hardBrakes++;
          hardByBin[Math.min(hardByBin.length - 1, Math.max(0, Math.floor(c.x / 200)))]++;
        }
        let vNew = c.v + c.a * p.dt;
        if (vNew < 0) {
          const tStop = c.a < 0 ? -c.v / c.a : 0;
          c.x += c.v * tStop + 0.5 * c.a * tStop * tStop;
          vNew = 0;
        } else {
          c.x += c.v * p.dt + 0.5 * c.a * p.dt * p.dt;
        }
        c.v = vNew;
        const stopped = c.v < 0.3;
        if (stopped && !c.wasStopped) c.stops++;
        c.wasStopped = stopped;
        if (i > 0) {
          const lead = arr[i - 1];
          if (c.x > lead.x - lead.len) {
            contacts++;
            c.x = lead.x - lead.len - 0.05;
            c.v = Math.min(c.v, lead.v);
          }
        }
      }
    }
    // Niemand faehrt ueber das Spurende hinaus.
    for (const c of l1) {
      if (c.x > p.xEnd - 0.5) {
        c.x = p.xEnd - 0.5;
        c.v = 0;
      }
    }

    // 5. Spurwechsel, von vorn nach hinten.
    for (let i = 0; i < l1.length; i++) {
      const c = l1[i];
      if (!c.seeking) continue;
      const k = aheadIndex(l0, c.x);
      const lead = k >= 0 ? l0[k] : null;
      const foll = k + 1 < l0.length ? l0[k + 1] : null;
      const v0 = v0At(c);
      if (c.inSeq) {
        // Reissverschluss: nur auf den eigenen Platz. Der Vordermann muss in
        // der Reihenfolge vor einem stehen, der Hintermann dahinter.
        // Gewechselt wird erst kurz vor dem Ende; davor ordnen sich die
        // Autos nur versetzt an. Feldmessung: Mit Reissverschluss-Schildern
        // wechseln 66 % erst am Beginn der Verengung (Michigan 2007).
        if (c.x < p.xEnd - p.switchZone) continue;
        if (lead && lead.inSeq && lead.x < p.xEnd && lead.pos > c.pos) continue;
        if (foll && foll.inSeq && foll.pos < c.pos) continue;
        if (lead) {
          const gapF = lead.x - lead.len - c.x;
          if (gapF < 1.5) continue;
          if (idm(c.v, gapF, c.v - lead.v, v0, Tat(c), c.aMax, c.b) < -B_SAFE) continue;
        }
        if (foll) {
          const gapR = c.x - c.len - foll.x;
          if (gapR < 1.5) continue;
          if (idm(foll.v, gapR, foll.v - c.v, v0At(foll), Tat(foll), foll.aMax, foll.b) < -B_SAFE) continue;
        }
      } else {
        // Unterwegs: nur, wenn es niemanden stoert.
        // Spaetfahrer draengen sich nicht in eine kriechende Schlange.
        if (c.late && ((lead && lead.v < 8) || c.v < 8)) continue;
        if (lead) {
          const gapF = lead.x - lead.len - c.x;
          if (gapF < 2) continue;
          if (idm(c.v, gapF, c.v - lead.v, v0, Tat(c), c.aMax, c.b) < -1.5) continue;
        }
        if (foll) {
          const gapR = c.x - c.len - foll.x;
          if (gapR < 2) continue;
          // Vor jemandem, der nicht reinlaesst oder schon einen reingelassen
          // hat, nur mit dessen vollem Abstand.
          // Am Stauende (Schritttempo) schert der Fruehfahrer hinter dem
          // letzten Auto ein, auch wenn der Naechste dahinter nicht hoeflich ist.
          const tail = !c.late && c.v < 8 && foll.v < 10 && lead !== null && lead.v < 8;
          const letsIn = tail || (foll.yields && !foll.cutIn && !c.late);
          if (!letsIn && gapR < foll.v * foll.T) continue;
          if (idm(foll.v, gapR, foll.v - c.v, v0At(foll), Tat(foll), foll.aMax, foll.b) < (tail ? -2 : -B_POLITE)) continue;
          if (!tail && c.x - foll.x < LOOK) foll.cutIn = true;
        }
      }
      l1.splice(i, 1);
      i--;
      c.lane = 0;
      c.seeking = false;
      c.mergedX = c.x;
      l0.splice(k + 1, 0, c);
    }

    // 6. Ausfahrt.
    while (l0.length && l0[0].x >= p.xExit) {
      const c = l0.shift() as Car;
      exitTimes.push(t);
      results.push({
        id: c.id,
        entryLane: c.entryLane,
        late: c.late,
        yields: c.yields,
        travel: t - c.tSched,
        exitT: t,
        mergedX: c.mergedX,
        hardBrakes: c.hardBrakes,
        stops: c.stops,
      });
    }

    // 7. Rueckstau alle 5 Sekunden messen.
    if (step % Math.round(5 / p.dt) === 0) {
      for (const lane of [0, 1] as const) {
        let q = 0;
        const arr = lanes[lane];
        for (let i = arr.length - 1; i >= 0; i--) {
          const c = arr[i];
          if (c.x < p.xEnd && c.v < SLOW) {
            q = p.xEnd - c.x;
            break;
          }
        }
        if (q > maxQueue[lane]) maxQueue[lane] = q;
        sumQueue[lane] += q;
      }
      queueSamples++;
    }

    if (
      p.record &&
      step % p.record.every === 0 &&
      t >= (p.record.from ?? 0) &&
      t <= (p.record.to ?? Infinity)
    ) {
      const xMin = p.record.xMin ?? -Infinity;
      const xMax = p.record.xMax ?? Infinity;
      const cars: Frame["cars"] = [];
      for (const arr of lanes)
        for (const c of arr)
          if (c.x >= xMin && c.x <= xMax)
            cars.push([
            c.id,
            c.lane,
            Math.round(c.x * 10) / 10,
            Math.round(c.v * 10) / 10,
            (c.late ? 1 : 0) | (c.seeking ? 2 : 0) | (c.entryLane ? 4 : 0) | (c.yields ? 8 : 0) | (c.inSeq ? 16 : 0),
          ]);
      frames.push({ t: Math.round(t * 100) / 100, cars });
    }

    t += p.dt;
    step++;
  }

  // Staerkste 5 Minuten am Ausgang.
  let peak = 0;
  let j = 0;
  for (let i = 0; i < exitTimes.length; i++) {
    while (exitTimes[i] - exitTimes[j] > 300) j++;
    peak = Math.max(peak, i - j + 1);
  }

  return {
    cars: results,
    maxQueue,
    meanQueue: [sumQueue[0] / Math.max(1, queueSamples), sumQueue[1] / Math.max(1, queueSamples)],
    contacts,
    unfinished: total - results.length,
    entryBlocked,
    hardByBin,
    entered: head[0] + head[1],
    exited: results.length,
    simTime: t,
    peakExitPerHour: peak * 12,
    frames,
  };
}
