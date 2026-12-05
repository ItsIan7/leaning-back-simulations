// Folge 2: Kreisverkehr, Ampel oder Stoppschild an allen vier Seiten.
//
// Dieselben Autos, dieselbe Verkehrslast, drei Kreuzungen. Jeder Wagen faehrt
// nach dem Intelligent Driver Model (Treiber, Hennecke, Helbing 2000) seinen
// Weg entlang: Zufahrt, Kreuzung, Ausfahrt. Alles deterministisch: fester
// Seed, fester Zeitschritt.
//
// Was die drei Kreuzungen unterscheidet, sind allein die Vorfahrtsregeln:
//
// Kreisverkehr: Wer einfaehrt, wartet auf eine Luecke im Kreis.
// Stoppschild:  Jeder haelt an. Gefahren wird in der Reihenfolge der Ankunft,
//               und nur, wenn kein Wagen in der Kreuzung den eigenen Weg
//               kreuzt. Wer dem Wartenden nicht in die Quere kommt, darf
//               zusammen mit dem Gegenueber fahren.
// Ampel:        Zwei Phasen. Linksabbieger warten in der Kreuzung auf eine
//               Luecke im Gegenverkehr; die Spur hinter ihnen steht so lange.
//               Ausbaustufe: eine eigene Linksabbiegespur je Arm (bay).

import { DIR, DS, R_BAY, geometry, pose, type Geo, type Kind, type Zone } from "./geometry.ts";

export type Phase = { until: number; perHour: number[] }; // Zufluss je Arm

export type Signal = {
  mode: "fixed" | "actuated";
  green: [number, number]; // feste Gruenzeit je Phase; mit Fuehlern: Hoechstgruen
  minGreen: number;
  yellow: number;
  allRed: number;
  passage: number; // mit Fuehlern: Gruen endet, wenn so lange keiner mehr kommt
  detect: number; // mit Fuehlern: so weit vor der Haltelinie wird ein wartender Wagen bemerkt, m
  rtor: boolean; // rechts abbiegen bei Rot
};

export type Params = {
  kind: Kind;
  seed: number;
  dt: number;
  phases: Phase[];
  turns: number[][]; // je Arm: Anteil rechts, geradeaus, links
  lApp: number; // Laenge der Zufahrt bis zur Haltelinie
  lExit: number; // Messstrecke hinter der Kreuzung
  v0: number;
  rStop: number;
  rRing: number;
  rEntry: number;
  tauRing: number; // Kreisverkehr: noetiger Zeitabstand zum naechsten Wagen im Kreis, s
  tauLeft: number; // Ampel: noetiger Zeitabstand zum Gegenverkehr beim Linksabbiegen, s
  tauRight: number; // Ampel: dasselbe beim Rechtsabbiegen bei Rot
  aGap: number; // Ampel: Beschleunigung beim Abbiegen durch eine Luecke, m/s2
  stopDwell: number; // Stoppschild: Standzeit an der Linie, s
  stopMargin: number; // Stoppschild: so viel Zeit bleibt zwischen dem kreuzenden Wagen und mir, s
  stopRoll: number; // Stoppschild: unter diesem Tempo gilt ein Wagen an der Linie als angehalten, m/s
  headway: [number, number]; // Zeitluecke zum Vordermann, s (von, bis)
  accel: [number, number]; // Beschleunigung, m/s2 (von, bis)
  pairShare: number; // Stoppschild: Anteil der Fahrer, die mit dem Gegenueber mitfahren
  indicate: boolean; // Kreisverkehr: Wer ausfaehrt, blinkt
  signal: Signal;
  bay: number; // Ampel: Laenge der Linksabbiegespur je Arm, m (0 = keine)
  record?: { every: number; from?: number; to?: number; radius?: number };
};

export const DEFAULTS: Omit<Params, "kind" | "seed" | "phases"> = {
  dt: 0.25,
  turns: [
    [0.2, 0.6, 0.2],
    [0.2, 0.6, 0.2],
    [0.2, 0.6, 0.2],
    [0.2, 0.6, 0.2],
  ],
  lApp: 800,
  lExit: 150,
  v0: 13.9, // 50 km/h
  rStop: 8,
  rRing: 15.5,
  rEntry: 15.5,
  // Geeicht am 03.12.2026: Mit 2,6 s nehmen die Fahrer im Kreisverkehr
  // Luecken ab rund 4,7 s an (Feldmessung 2012: 4,7 s, FHWA-SA-15-070).
  tauRing: 2.6,
  tauLeft: 2.6,
  tauRight: 4.5,
  aGap: 2.5,
  stopDwell: 0.3,
  // Geeicht am 03.12.2026 auf die gemessenen Abfahrtsabstaende (Kyte u. a. 1996).
  stopMargin: 1.5,
  stopRoll: 2.0,
  headway: [0.9, 1.3],
  accel: [1.6, 2.4],
  pairShare: 0.5,
  indicate: true,
  signal: { mode: "fixed", green: [25, 25], minGreen: 6, yellow: 3, allRed: 2, passage: 3, detect: 50, rtor: true },
  bay: 0,
};

export type Car = {
  id: number;
  leg: number;
  turn: number;
  m: number; // Weg: leg * 3 + turn
  exit: number;
  s: number; // Stelle auf dem Weg, 0 = Haltelinie
  v: number;
  a: number;
  len: number;
  T: number;
  aMax: number;
  b: number;
  vf: number;
  tauF: number; // persoenlicher Faktor auf die noetige Luecke
  dwell: number;
  pair: boolean;
  where: 0 | 1 | 2; // Zufahrt, Kreuzung, Ausfahrt
  tSched: number;
  tArr: number; // Stoppschild, Rot: seit wann an der Linie
  tRel: number; // wann losgefahren
  released: boolean;
  commit: boolean; // faehrt bei Gelb noch durch
  gapSeen: boolean; // Linksabbieger: sah im letzten Schritt eine Luecke
  waiting: boolean; // Linksabbieger: wartet auf eine Luecke und faehrt nicht in den Gegenverkehr
  movedAt: number;
  stops: number;
  wasStopped: boolean;
  hard: number;
};

export type CarResult = {
  id: number;
  leg: number;
  turn: number;
  tSched: number;
  travel: number; // geplante Ankunft bis Ende der Messstrecke
  delay: number; // travel minus freie Fahrt geradeaus ohne Kreuzung
  stops: number;
};

// id, x, y, Richtung, Tempo, Weg, wo
export type Frame = { t: number; sig?: [number, number]; cars: [number, number, number, number, number, number, number][] };

export type RunResult = {
  cars: CarResult[];
  maxQueue: number[]; // je Arm: meiste wartende Autos
  meanQueue: number[];
  contacts: number; // Beruehrungen: muss 0 sein
  unfinished: number; // muss 0 sein
  hard: number; // harte Bremsungen
  hardLog: number[][]; // die ersten 200: Zeit, Wagen, wo, Stelle, Tempo, Beschleunigung, Weg
  contactLog: number[][]; // die ersten 50: Zeit, Art (0 Zufahrt, 1 Kreuzung, 2 Ausfahrt, 3 Spurwechsel), Wagen, Weg, Stelle, Tempo, anderer Wagen, Weg, Stelle, Tempo
  simTime: number;
  served: number[]; // je Arm: Autos ueber die Haltelinie
  lineTimes: number[][]; // je Arm: wann ein Wagen die Haltelinie ueberfuhr
  frames: Frame[];
  geo: Geo;
};

const S0 = 2; // Mindestabstand im Stand
const A_MIN = -8;
const B_ENV = 1.5;
const H_MIN = 1.5; // kleinster Abstand zweier Ankuenfte, s
const LOOK_YIELD = 45; // Kreisverkehr: ab hier schaut der Fahrer in den Kreis
const B_YELLOW = 3; // bei Gelb haelt, wer dafuer nicht haerter bremsen muss
const SLOW = 2; // m/s, darunter zaehlt ein Auto zur Schlange
const WAIT = 1; // Linksabbieger warten so weit vor dem Weg des Gegenverkehrs, m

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

const zoneTables = new WeakMap<Geo, Zone[][][]>();
function zoneTable(geo: Geo) {
  let zt = zoneTables.get(geo);
  if (!zt) {
    zt = [];
    for (let i = 0; i < 12; i++) {
      zt.push([]);
      for (let j = 0; j < 12; j++) zt[i].push(geo.zones[i].filter((z) => z.j === j));
    }
    zoneTables.set(geo, zt);
  }
  return zt;
}

export function run(p: Params): RunResult {
  const bay = p.kind === "signal" ? p.bay : 0;
  const geo = geometry({ kind: p.kind, v0: p.v0, rStop: bay > 0 ? R_BAY : p.rStop, rRing: p.rRing, rEntry: p.rEntry, bay: bay > 0 });
  const ZT = zoneTable(geo);
  const paths = geo.paths;
  const rnd = mulberry32(p.seed);
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  const dt = p.dt;

  // Ankuenfte je Arm: Zufallsstrom mit Mindestabstand.
  const horizon = p.phases[p.phases.length - 1].until;
  const rateAt = (t: number, leg: number) => {
    for (const ph of p.phases) if (t < ph.until) return ph.perHour[leg] / 3600;
    return 0;
  };
  const pending: Car[][] = [[], [], [], []];
  let nextId = 0;
  for (let leg = 0; leg < 4; leg++) {
    let t = 0;
    for (;;) {
      const r = rateAt(t, leg);
      if (r <= 0) {
        // Phase ohne Zufluss: zur naechsten springen
        const nxt = p.phases.find((ph) => ph.until > t && ph.perHour[leg] > 0);
        if (!nxt) break;
        const idx = p.phases.indexOf(nxt);
        t = idx > 0 ? p.phases[idx - 1].until : 0;
        if (rateAt(t, leg) <= 0) break;
        continue;
      }
      const meanGap = 1 / r;
      t += meanGap > H_MIN ? H_MIN - Math.log(1 - rnd()) * (meanGap - H_MIN) : meanGap;
      if (t >= horizon) break;
      const u = rnd();
      const sh = p.turns[leg];
      const turn = u < sh[0] ? 0 : u < sh[0] + sh[1] ? 1 : 2;
      pending[leg].push({
        id: nextId++,
        leg,
        turn,
        m: leg * 3 + turn,
        exit: (leg + 1 + turn) % 4,
        s: -p.lApp,
        v: 0,
        a: 0,
        len: between(4.2, 5.2),
        T: between(p.headway[0], p.headway[1]),
        aMax: between(p.accel[0], p.accel[1]),
        b: between(1.6, 2.4),
        vf: between(0.92, 1.08),
        tauF: between(0.85, 1.15),
        dwell: p.stopDwell * between(0.6, 1.4),
        pair: rnd() < p.pairShare,
        where: 0,
        tSched: t,
        tArr: -1,
        tRel: -1,
        released: false,
        commit: false,
        gapSeen: false,
        waiting: false,
        movedAt: -1,
        stops: 0,
        wasStopped: false,
        hard: 0,
      });
    }
  }
  // Ids in der Reihenfolge der Ankunft, ueber alle Arme.
  {
    const all = pending.flat().sort((a, b) => a.tSched - b.tSched);
    all.forEach((c, i) => (c.id = i));
  }
  const total = pending.reduce((s, x) => s + x.length, 0);
  const head = [0, 0, 0, 0];

  // Zufahrten: 0 bis 3 die Spur je Arm, 4 bis 7 die Linksabbiegespuren.
  const app: Car[][] = [[], [], [], [], [], [], [], []];
  const box: Car[] = [];
  const out: Car[][] = [[], [], [], []];
  const results: CarResult[] = [];
  const frames: Frame[] = [];
  const served = [0, 0, 0, 0];
  const lineTimes: number[][] = [[], [], [], []];
  const maxQueue = [0, 0, 0, 0];
  const sumQueue = [0, 0, 0, 0];
  let queueSamples = 0;
  let contacts = 0;
  let hard = 0;
  const hardLog: number[][] = [];
  const contactLog: number[][] = [];
  let now = 0;
  const touch = (kind: number, a: Car, b: Car) => {
    contacts++;
    if (contactLog.length < 50) contactLog.push([now, kind, a.id, a.m, Math.round(a.s * 10) / 10, Math.round(a.v * 10) / 10, b.id, b.m, Math.round(b.s * 10) / 10, Math.round(b.v * 10) / 10]);
  };
  const hold = [false, false, false, false, false, false, false, false];
  const refDist = p.lApp + geo.rLine + geo.rExit + p.lExit;

  // Ampel
  let sigPhase = 0;
  let sigStage = 0; // 0 gruen, 1 gelb, 2 alles rot
  let sigT = 0;
  const light = (leg: number) => (leg % 2 === sigPhase ? sigStage : 2);

  // Wunschtempo an einer Stelle des Wegs.
  const vDes = (c: Car, s: number) => {
    const P = paths[c.m];
    if (s >= P.len) return p.v0 * c.vf;
    if (s >= 0) return P.env[Math.min(P.n - 1, Math.round(s / DS))] * c.vf;
    const L = geo.lead[c.leg];
    if (L.len > 0 && -s <= L.len) return L.env[Math.max(0, Math.round((L.len + s) / DS))] * c.vf;
    const start = L.len > 0 ? L.env[0] : geo.envLine[c.m];
    const far = -s - L.len;
    return Math.min(p.v0, Math.sqrt(start * start + 2 * B_ENV * far)) * c.vf;
  };
  const freeAcc = (c: Car) => {
    const vd = vDes(c, c.s);
    // Wer durch eine Luecke im Gegenverkehr abbiegt, gibt mehr Gas.
    const am = p.kind === "signal" && c.where === 1 && c.turn === 2 ? Math.max(c.aMax, p.aGap) : c.aMax;
    let a = Math.max(-3, am * (1 - Math.pow(c.v / vd, 4)));
    const look = Math.max(1.5, c.v);
    const v1 = vDes(c, c.s + look);
    if (v1 < c.v) a = Math.min(a, Math.max(-3, (v1 * v1 - c.v * c.v) / (2 * look)));
    return a;
  };
  // Bremsanteil des IDM gegenueber einem Vordermann oder Hindernis.
  const brake = (c: Car, gap: number, vLead: number) => {
    const g = Math.max(gap, 0.1);
    const sStar = S0 + Math.max(0, c.v * c.T + (c.v * (c.v - vLead)) / (2 * Math.sqrt(c.aMax * c.b)));
    return -c.aMax * (sStar / g) * (sStar / g);
  };
  // Halten an einer festen Stelle (Haltelinie, Wartepunkt): hoechste
  // Beschleunigung, mit der der Wagen dort noch sanft zum Stehen kommt.
  const wall = (c: Car, at: number) => {
    const d = at - 0.3 - c.s;
    if (d <= 0.05) return Math.max(A_MIN, -c.v / dt);
    const need = (c.v * c.v) / (2 * d);
    // Erst bremsen, wenn es noetig wird; dann genau so stark, dass der
    // Wagen an der Stelle steht.
    return need < 0.7 * c.b ? Infinity : Math.max(A_MIN, -need);
  };

  // Hat Wagen b die Zone z (aus Sicht des anderen Wegs) hinter sich?
  const cleared = (b: Car, z: Zone) => (z.cross ? b.s - b.len > z.jOut : b.s - b.len > z.jIn + 0.5);

  // Wann ist Wagen b ein Stueck D weiter? Er beschleunigt, soweit sein Weg es erlaubt.
  const eta = (b: Car, D: number) => {
    if (D <= 0) return 0;
    const vt = vDes(b, b.s + D);
    const ve = vt >= b.v ? Math.min(vt, Math.sqrt(b.v * b.v + 2 * b.aMax * D)) : vt;
    return D / Math.max(1, (b.v + ve) / 2);
  };

  // Kommt auf dem anderen Weg der Zone bald jemand, dem Vorfahrt gehoert?
  const zoneBusy = (c: Car, z: Zone, tau: number, withApproach: boolean) => {
    const dC = Math.max(0, z.iIn - c.s);
    const need = tau * c.tauF + Math.max(0, dC - 3) / Math.max(c.v, 3);
    for (const b of box) {
      if (b.m !== z.j || b === c) continue;
      if (cleared(b, z)) continue;
      if (eta(b, z.jIn - b.s) < need) return true;
    }
    if (withApproach) {
      const L = paths[z.j].leg;
      const lg = light(L);
      for (let ln = L; ln < 8; ln += 4) {
        const arr = app[ln];
        for (let i = 0; i < arr.length; i++) {
          const b = arr[i];
          if (-b.s > 150) break;
          if (b.m !== z.j) continue;
          if (lg !== 0 && !b.commit) continue;
          if (b.v <= 2) {
            // Steht oder kriecht: zaehlt nur als Erster mit freier Bahn.
            if (i > 0 || hold[ln]) continue;
            let blocked = false;
            for (const q of box) if (q.leg === L && q.v < 1 && (bay === 0 || (q.turn === 2) === (b.turn === 2))) blocked = true;
            if (blocked) continue;
          }
          if (eta(b, z.jIn - b.s) < need) return true;
        }
      }
    }
    return false;
  };

  // Kreisverkehr: Darf der Erste der Zufahrt einfahren?
  const ringFree = (c: Car) => {
    for (const z of geo.zones[c.m]) {
      if (z.iIn >= z.jIn) continue; // dort ist der andere der Einfahrende
      if (zoneBusy(c, z, p.tauRing, false)) return false;
    }
    if (!p.indicate) {
      // Niemand blinkt: Auch wer vor mir ausfaehrt, zaehlt, bis er abbiegt.
      const mine = pose(geo, c.m, 3);
      const thM = Math.atan2(mine[1], mine[0]);
      const need = p.tauRing * c.tauF + Math.max(0, -c.s) / Math.max(c.v, 3);
      for (const b of box) {
        if (b.leg === c.leg || ZT[c.m][b.m].some((z) => z.iIn < z.jIn)) continue;
        const q = pose(geo, b.m, b.s);
        if (Math.abs(Math.hypot(q[0], q[1]) - p.rRing) > 0.8) continue;
        let d = thM - Math.atan2(q[1], q[0]);
        while (d < 0) d += 2 * Math.PI;
        if (d > Math.PI / 2) continue;
        if ((d * p.rRing) / Math.max(b.v, 2) < need) return false;
      }
    }
    return true;
  };

  // Stoppschild: Ist die Kreuzung fuer diesen Wagen frei?
  // Ein Wagen in der Kreuzung sperrt mich nur, solange er meinen Weg nicht
  // geraeumt hat, bis ich dort ankomme (plus Sicherheitsabstand).
  const stillThere = (c: Car, b: Car, z: Zone) => {
    if (cleared(b, z)) return false;
    const tGone = eta(b, (z.cross ? z.jOut : z.jIn + 0.5) + b.len - b.s);
    const tHere = Math.sqrt((2 * Math.max(0, z.iIn - c.s)) / c.aMax);
    return tGone + p.stopMargin > tHere;
  };
  const boxBlocks = (c: Car) => {
    for (const b of box) for (const z of ZT[c.m][b.m]) if (stillThere(c, b, z)) return b;
    // Wer schon losgefahren, aber noch nicht ueber die Linie ist, zaehlt mit.
    for (let L = 0; L < 8; L++) {
      const d = app[L][0];
      if (d && d !== c && d.released && ZT[c.m][d.m].length) return d;
    }
    return null;
  };
  const stopMayGo = (c: Car) => {
    if (boxBlocks(c)) return false;
    for (let L = 0; L < 4; L++) {
      if (L === c.leg) continue;
      const d = app[L][0];
      if (!d || d.tArr < 0 || d.released) continue;
      if (ZT[c.m][d.m].length === 0) continue;
      if (d.tArr < c.tArr || (d.tArr === c.tArr && d.id < c.id)) {
        // d war zuerst da. Steht d ohnehin, weil ein Wagen in der Kreuzung
        // seinen Weg kreuzt, und war ich schon an der Linie, als der losfuhr,
        // fahre ich mit.
        if (c.pair) {
          let all = true;
          let any = false;
          const check = (b: Car) => {
            for (const z of ZT[d.m][b.m])
              if (stillThere(d, b, z)) {
                any = true;
                if (c.tArr > b.tRel) all = false;
              }
          };
          for (const b of box) check(b);
          for (let K = 0; K < 4; K++) {
            const q = app[K][0];
            if (q && q !== c && q !== d && q.released) check(q);
          }
          if (any && all) continue;
        }
        return false;
      }
    }
    return true;
  };

  let t = 0;
  let step = 0;
  const maxTime = horizon * 4 + 3600;
  const sampleEvery = Math.round(5 / dt);

  while ((results.length < total || t < horizon) && t < maxTime) {
    now = t;
    // 1. Einfahrt in die Zufahrt, wenn Platz ist. Sonst warten die Autos
    //    davor; ihre Wartezeit zaehlt mit.
    for (let leg = 0; leg < 4; leg++) {
      const arr = app[leg];
      while (head[leg] < pending[leg].length && pending[leg][head[leg]].tSched <= t) {
        const c = pending[leg][head[leg]];
        const last = arr[arr.length - 1];
        let vIn = p.v0 * c.vf;
        if (last) {
          const gap = last.s - last.len + p.lApp;
          if (gap < 60) vIn = Math.min(vIn, last.v);
          if (gap < S0 + vIn * c.T) break;
        }
        c.v = vIn;
        // Der Wagen ist seit seiner geplanten Ankunft schon ein Stueck gefahren.
        c.s = -p.lApp + (last ? 0 : vIn * (t - c.tSched));
        arr.push(c);
        head[leg]++;
      }
    }

    // 2. Ampel schalten.
    if (p.kind === "signal") {
      const sg = p.signal;
      sigT += dt;
      if (sigStage === 0) {
        let end = false;
        if (sg.mode === "fixed") end = sigT >= sg.green[sigPhase];
        else if (sigT >= sg.minGreen) {
          let other = false;
          let mine = false;
          for (let ln = 0; ln < 8; ln++) {
            const c = app[ln][0];
            if (!c) continue;
            if (ln % 2 !== sigPhase) {
              if (c.s > -sg.detect) other = true;
            } else {
              for (const q of app[ln]) {
                if (-q.s > 60) break;
                if (-q.s / Math.max(q.v, 3) < sg.passage) mine = true;
              }
            }
          }
          end = other && (!mine || sigT >= sg.green[sigPhase]);
        }
        if (end) {
          sigStage = 1;
          sigT = 0;
        }
      } else if (sigStage === 1) {
        if (sigT >= sg.yellow) {
          sigStage = 2;
          sigT = 0;
        }
      } else if (sigT >= sg.allRed) {
        sigPhase = 1 - sigPhase;
        sigStage = 0;
        sigT = 0;
      }
      // Bei Gelb: Wer nicht mehr sanft halten kann, faehrt durch.
      if (sigStage === 1) {
        for (let ln = sigPhase; ln < 8; ln += 2) {
          const arr = app[ln];
          for (let i = 0; i < arr.length; i++) {
            const c = arr[i];
            if (-c.s > 80) break;
            if (c.commit) continue;
            if (i > 0 && !arr[i - 1].commit) break;
            if ((c.v * c.v) / (2 * Math.max(0.5, -c.s)) > B_YELLOW) c.commit = true;
            else break;
          }
        }
      }
    }

    // 3. Darf der Erste jeder Zufahrt ueber die Linie?
    for (let ln = 0; ln < 8; ln++) {
      const leg = ln % 4;
      const c = app[ln][0];
      let h = false;
      if (c) {
        const atLine = c.s > -1.5 - p.stopRoll && c.v < p.stopRoll;
        if (p.kind === "stop") {
          if (!c.released) {
            h = true;
            if (c.tArr < 0 && atLine) c.tArr = t;
            if (c.tArr >= 0 && t - c.tArr >= c.dwell && stopMayGo(c)) {
              c.released = true;
              c.tRel = t;
              h = false;
            }
          }
        } else if (p.kind === "roundabout") {
          if (c.s > -LOOK_YIELD) {
            h = !ringFree(c);
            // Wer eben noch freie Bahn sah und nicht mehr sanft halten kann, faehrt.
            if (h && c.released && (c.v * c.v) / (2 * Math.max(0.5, -c.s)) > 2.5) h = false;
            c.released = !h;
          }
        } else {
          const lg = light(leg);
          if (lg === 0) {
            // Gruen: erst fahren, wenn der Querverkehr die Kreuzung geraeumt hat.
            for (const b of box) {
              if (b.leg % 2 === leg % 2) continue;
              for (const z of ZT[c.m][b.m]) if (!cleared(b, z)) h = true;
            }
          } else if (!c.commit && !c.released) {
            h = true;
            if (lg === 2 && p.signal.rtor && c.turn === 0) {
              if (c.tArr < 0 && atLine) c.tArr = t;
              if (c.tArr >= 0 && t - c.tArr >= c.dwell) {
                let free = true;
                for (const z of geo.zones[c.m]) if (zoneBusy(c, z, p.tauRight, true)) free = false;
                if (boxBlocks(c)) free = false;
                if (free) {
                  c.released = true;
                  h = false;
                }
              }
            }
          }
        }
      }
      hold[ln] = h;
    }

    // 4. Beschleunigungen.
    //    Vordermaenner in der Kreuzung: jeder Wagen, der auf meinem Weg vor
    //    mir liegt, auch wenn er von woanders kommt.
    let cap = Infinity; // Obergrenze durch feste Haltepunkte
    const boxLead = (c: Car) => {
      let a = 0;
      cap = Infinity;
      const P = paths[c.m];
      for (const b of box) {
        if (b === c) continue;
        let front: number;
        let rear: number;
        if (b.m === c.m) {
          front = b.s;
          rear = b.s - b.len;
        } else {
          const F = geo.follow[c.m][b.m];
          const Pb = paths[b.m];
          const pf = F[Math.min(Pb.n - 1, Math.round(b.s / DS))];
          const sr = b.s - b.len;
          // Ragt das Heck noch in meine Zufahrtsspur? (Mit Abbiegespur stehen
          // Linksabbieger und die anderen nebeneinander.)
          const same = b.leg === c.leg && sr < 0 && (bay === 0 || (b.turn === 2) === (c.turn === 2));
          const pr = sr >= 0 ? F[Math.min(Pb.n - 1, Math.round(sr / DS))] : -1;
          if (pf < 0 && pr < 0 && !same) continue;
          front = pf >= 0 ? pf : same ? b.s : pr + b.len;
          if (same) rear = sr;
          else if (pr >= 0) rear = pr;
          else {
            // Der Wagen biegt gerade erst auf meinen Weg ein: Sein Heck ist
            // noch daneben. Bis zum Beginn des gemeinsamen Stuecks ist frei.
            rear = pf - b.len;
            for (const z of ZT[c.m][b.m]) if (pf >= z.iIn - 0.5 && pf <= z.iOut + 0.5) rear = Math.max(rear, z.iIn - 0.5);
          }
        }
        if (front <= c.s) continue;
        a = Math.min(a, brake(c, rear - c.s, b.v));
      }
      // Letzter Wagen in meiner Ausfahrt
      const o = out[c.exit];
      if (o.length) {
        const tail = o[o.length - 1];
        a = Math.min(a, brake(c, P.len - c.s + (tail.s - paths[tail.m].len) - tail.len, tail.v));
      }
      // Ein Wagen steht quer auf meinem Weg: davor halten.
      for (const b of box) {
        if (b === c) continue;
        for (const z of ZT[c.m][b.m]) {
          if (!z.cross || c.s >= z.iIn) continue;
          if (b.s - b.len > z.jOut) continue;
          if (b.s <= z.jIn) {
            // Er ist noch nicht auf meinem Weg, faehrt aber darauf zu und ist
            // vor mir dort (etwa ein Linksabbieger, der losfuhr, als ich noch
            // hinter einem Wartenden stand): dann lasse ich ihn durch.
            if (b.waiting || b.v < 0.5) continue;
            const tOther = eta(b, z.jIn - b.s);
            const tMe = eta(c, z.iIn - c.s);
            if (tOther > tMe || (tOther === tMe && b.id > c.id)) continue;
            if (eta(b, z.jOut + b.len - b.s) > tMe - 0.3) cap = Math.min(cap, wall(c, z.iIn - 0.5));
            continue;
          }
          // Nur, wenn er nicht weg ist, bis ich dort bin.
          const tGone = (z.jOut + b.len - b.s) / Math.max(b.v, 0.5);
          const tHere = (z.iIn - c.s) / Math.max(c.v, 0.5);
          if (tGone > tHere - 0.3) cap = Math.min(cap, wall(c, z.iIn - 0.5));
        }
      }
      // Ampel: Linksabbieger warten vor dem Gegenverkehr. Sie fahren erst,
      // wenn der ganze Weg frei ist: die Gegenspur und die Ausfahrt, in die
      // auch die Rechtsabbieger von gegenueber wollen.
      if (p.kind === "signal" && c.turn === 2) {
        let first = Infinity;
        let busy = false;
        for (const z of geo.zones[c.m]) {
          const Pj = paths[z.j];
          if (Pj.leg !== (c.leg + 2) % 4 || Pj.turn === 2) continue;
          first = Math.min(first, z.iIn - WAIT);
          if (!busy && c.s < z.iIn && zoneBusy(c, z, p.tauLeft, true)) busy = true;
        }
        c.waiting = false;
        if (c.s < first) {
          // Wer eben noch eine Luecke sah und nicht mehr sanft halten kann, faehrt.
          const d = first - 0.3 - c.s;
          if (!busy) c.gapSeen = true;
          else if (!(c.gapSeen && (c.v * c.v) / (2 * Math.max(0.3, d)) > 2.5)) {
            cap = Math.min(cap, wall(c, first));
            c.gapSeen = false;
            c.waiting = true;
          }
        }
      }
      return a;
    };

    for (let ln = 0; ln < 8; ln++) {
      const arr = app[ln];
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        let a = freeAcc(c);
        if (bay > 0 && ln < 4 && c.turn === 2) {
          // Linksabbieger vor Beginn seiner Spur: Ihn bremst der Vordermann
          // nur, solange dessen Heck die Einfahrt in die Abbiegespur noch
          // versperrt. Dahinter folgt er dem Letzten in der Abbiegespur.
          let br = 0;
          if (i > 0) {
            const lead = arr[i - 1];
            if (lead.s - lead.len < -bay) br = brake(c, lead.s - lead.len - c.s, lead.v);
          }
          const lane = app[ln + 4];
          if (lane.length) {
            const tail = lane[lane.length - 1];
            br = Math.min(br, brake(c, tail.s - tail.len - c.s, tail.v));
          }
          a += br;
        } else if (i > 0) {
          const lead = arr[i - 1];
          a += brake(c, lead.s - lead.len - c.s, lead.v);
        } else {
          cap = Infinity;
          if (c.s > -60) a += boxLead(c);
          if (hold[ln]) cap = Math.min(cap, wall(c, 0));
          a = Math.min(a, cap);
        }
        c.a = Math.max(A_MIN, a);
      }
    }
    for (const c of box) {
      const a = freeAcc(c) + boxLead(c);
      c.a = Math.max(A_MIN, Math.min(a, cap));
    }
    for (let e = 0; e < 4; e++) {
      const arr = out[e];
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        let a = freeAcc(c);
        if (i > 0) {
          const lead = arr[i - 1];
          a += brake(c, lead.s - paths[lead.m].len - lead.len - (c.s - paths[c.m].len), lead.v);
        }
        c.a = Math.max(A_MIN, a);
      }
    }

    // 5. Bewegen.
    const move = (c: Car) => {
      // Wer in diesem Schritt von der Zufahrt in die Kreuzung oder von dort
      // in die Ausfahrt wechselt, wird nur einmal bewegt.
      if (c.movedAt === step) return;
      c.movedAt = step;
      if (c.a < -4 && c.v > 1) {
        c.hard++;
        hard++;
        if (hardLog.length < 200) hardLog.push([t, c.id, c.where, Math.round(c.s * 10) / 10, Math.round(c.v * 10) / 10, Math.round(c.a * 10) / 10, c.m]);
      }
      let vNew = c.v + c.a * dt;
      if (vNew < 0) {
        const tStop = c.a < 0 ? -c.v / c.a : 0;
        c.s += c.v * tStop + 0.5 * c.a * tStop * tStop;
        vNew = 0;
      } else {
        c.s += c.v * dt + 0.5 * c.a * dt * dt;
      }
      c.v = vNew;
      const stopped = c.v < 0.3;
      if (stopped && !c.wasStopped) c.stops++;
      c.wasStopped = stopped;
    };
    for (let ln = 0; ln < 8; ln++) {
      const leg = ln % 4;
      const arr = app[ln];
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        move(c);
        if (bay > 0 && ln < 4 && c.turn === 2) {
          // Linksabbieger: an der Einfahrt in die Abbiegespur wechseln.
          if (c.s >= -bay) {
            const lane = app[ln + 4];
            if (lane.length && c.s > lane[lane.length - 1].s - lane[lane.length - 1].len) touch(3, c, lane[lane.length - 1]);
            arr.splice(i, 1);
            i--;
            lane.push(c);
            continue;
          }
          if (i > 0 && arr[i - 1].s - arr[i - 1].len >= -bay) continue;
        }
        if (i > 0) {
          const lead = arr[i - 1];
          if (c.s > lead.s - lead.len) {
            touch(0, c, lead);
            c.s = lead.s - lead.len - 0.05;
            c.v = Math.min(c.v, lead.v);
          }
        }
      }
      const c = arr[0];
      if (c && c.s >= 0) {
        if (hold[ln]) {
          c.s = -0.05;
          c.v = 0;
        } else {
          arr.shift();
          c.where = 1;
          if (c.tRel < 0) c.tRel = t;
          box.push(c);
          served[leg]++;
          lineTimes[leg].push(t);
        }
      }
    }
    for (let i = box.length - 1; i >= 0; i--) {
      const c = box[i];
      move(c);
      if (c.s >= paths[c.m].len) {
        box.splice(i, 1);
        c.where = 2;
        const o = out[c.exit];
        if (o.length) {
          const tail = o[o.length - 1];
          if (c.s - paths[c.m].len > tail.s - paths[tail.m].len - tail.len) touch(2, c, tail);
        }
        o.push(c);
      }
    }
    for (let e = 0; e < 4; e++) {
      const arr = out[e];
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        move(c);
        if (i > 0) {
          const lead = arr[i - 1];
          const lx = lead.s - paths[lead.m].len - lead.len;
          if (c.s - paths[c.m].len > lx) {
            touch(2, c, lead);
            c.s = lx + paths[c.m].len - 0.05;
            c.v = Math.min(c.v, lead.v);
          }
        }
      }
      while (arr.length && arr[0].s - paths[arr[0].m].len >= p.lExit) {
        const c = arr.shift() as Car;
        const travel = t + dt - (c.s - paths[c.m].len - p.lExit) / Math.max(c.v, 1) - c.tSched;
        results.push({
          id: c.id,
          leg: c.leg,
          turn: c.turn,
          tSched: c.tSched,
          travel,
          delay: travel - refDist / (p.v0 * c.vf),
          stops: c.stops,
        });
      }
    }

    // 6. Beruehrungen in der Kreuzung: drei Kreise je Wagen.
    if (box.length > 1) {
      const pts: number[][] = [];
      for (const c of box) {
        const q: number[] = [];
        for (const off of [0.9, c.len / 2, c.len - 0.9]) {
          if (c.s - off < 0) continue;
          const [x, y] = pose(geo, c.m, c.s - off);
          q.push(x, y);
        }
        pts.push(q);
      }
      for (let i = 0; i < box.length; i++)
        for (let j = i + 1; j < box.length; j++) {
          let hit = false;
          for (let a = 0; a < pts[i].length && !hit; a += 2)
            for (let b = 0; b < pts[j].length; b += 2)
              if (Math.hypot(pts[i][a] - pts[j][b], pts[i][a + 1] - pts[j][b + 1]) < 1.7) {
                hit = true;
                break;
              }
          if (hit) touch(1, box[i], box[j]);
        }
    }

    // 7. Schlangen alle 5 Sekunden zaehlen.
    if (step % sampleEvery === 0) {
      for (let leg = 0; leg < 4; leg++) {
        let q = 0;
        for (const c of app[leg]) if (c.v < SLOW) q++;
        for (const c of app[leg + 4]) if (c.v < SLOW) q++;
        for (let i = head[leg]; i < pending[leg].length && pending[leg][i].tSched <= t; i++) q++;
        if (q > maxQueue[leg]) maxQueue[leg] = q;
        sumQueue[leg] += q;
      }
      queueSamples++;
    }

    if (p.record && step % p.record.every === 0 && t >= (p.record.from ?? 0) && t <= (p.record.to ?? Infinity)) {
      const rad = p.record.radius ?? 120;
      const cars: Frame["cars"] = [];
      const add = (c: Car) => {
        let [x, y, h] = pose(geo, c.m, c.s);
        if (bay > 0 && c.turn === 2 && c.where === 0 && c.s < -bay) {
          // noch in der Hauptspur; auf den letzten 20 m zieht er hinueber
          const f = Math.max(0, Math.min(1, (c.s + bay + 20) / 20));
          const q = pose(geo, c.m - 1, c.s);
          x = q[0] + (x - q[0]) * f;
          y = q[1] + (y - q[1]) * f;
        }
        if (Math.abs(x) > rad || Math.abs(y) > rad) return;
        cars.push([c.id, Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(h * 1000) / 1000, Math.round(c.v * 10) / 10, c.m, c.where]);
      };
      for (const arr of app) for (const c of arr) add(c);
      for (const c of box) add(c);
      for (const arr of out) for (const c of arr) add(c);
      const f: Frame = { t: Math.round(t * 100) / 100, cars };
      if (p.kind === "signal") f.sig = [sigPhase, sigStage];
      frames.push(f);
    }

    t += dt;
    step++;
  }

  return {
    cars: results,
    maxQueue,
    meanQueue: sumQueue.map((x) => x / Math.max(1, queueSamples)),
    contacts,
    unfinished: total - results.length,
    hard,
    hardLog,
    contactLog,
    simTime: t,
    served,
    lineTimes,
    frames,
    geo,
  };
}

export { DIR };
