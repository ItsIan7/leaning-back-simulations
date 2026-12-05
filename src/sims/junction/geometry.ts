// Folge 2: Geometrie der drei Kreuzungen.
//
// Vier Arme, je eine Spur hinein und eine hinaus, Rechtsverkehr.
// Arm 0 kommt von Sueden, 1 von Osten, 2 von Norden, 3 von Westen.
// Wer von Arm a kommt, verlaesst die Kreuzung rechts ueber Arm a+1,
// geradeaus ueber a+2, links ueber a+3.
//
// Jede der zwoelf Fahrbeziehungen ist ein Weg von der Haltelinie bis zum
// Beginn der Ausfahrt. Wo zwei Wege einander naeher kommen als eine
// Wagenbreite, entsteht eine Konfliktzone. Die Zonen werden aus den Wegen
// berechnet, nicht von Hand gesetzt.

export type Kind = "roundabout" | "signal" | "stop";

export const DS = 0.25; // Abstand der Stuetzpunkte, m
export const LANE = 3.5; // Spurbreite, m
const D_CONF = 2.2; // naeher als das: zwei Wagen wuerden sich beruehren
const A_LAT = 3.0; // Querbeschleunigung, die Fahrer in der Kurve hinnehmen, m/s2
const B_ENV = 1.5; // so sanft bremsen sie auf die Kurve zu, m/s2

export type GeoParams = {
  kind: Kind;
  v0: number; // Wunschtempo auf der Strecke, m/s
  rStop: number; // Kreuzung: Abstand der Haltelinie vom Mittelpunkt
  rRing: number; // Kreisverkehr: Radius der Kreisfahrbahn (Mitte der Spur)
  rEntry: number; // Kreisverkehr: Radius der Einfahr- und Ausfahrbogen
  bay?: boolean; // Kreuzung mit eigener Linksabbiegespur je Arm
};

export type Path = {
  leg: number;
  turn: number; // 0 rechts, 1 geradeaus, 2 links
  exit: number;
  len: number;
  n: number;
  x: Float64Array;
  y: Float64Array;
  h: Float64Array;
  env: Float64Array; // Tempo, das die Kurven erlauben, mit Anbremsen
};

// Kurvenstueck vor der Haltelinie (nur Kreisverkehr): s von -len bis 0.
export type Lead = { len: number; n: number; x: Float64Array; y: Float64Array; h: Float64Array; env: Float64Array };

export type Zone = {
  j: number; // der andere Weg
  iIn: number;
  iOut: number;
  jIn: number;
  jOut: number;
  cross: boolean; // kreuzen (true) oder zusammenlaufen (false)
};

export type Geo = {
  kind: Kind;
  paths: Path[];
  lead: Lead[];
  zones: Zone[][]; // je Weg i die Zonen mit anderen Wegen
  // follow[i][j][k]: Liegt Stuetzpunkt k von Weg j auf Weg i (gleiche Richtung),
  // steht hier die Stelle auf i, sonst -1.
  follow: Float32Array[][];
  rLine: number; // Abstand der Haltelinie vom Mittelpunkt
  rExit: number; // Abstand des Ausfahrtbeginns vom Mittelpunkt
  envLine: number[]; // erlaubtes Tempo an der Haltelinie je Weg
};

export const DIR: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const dir = (a: number) => DIR[((a % 4) + 4) % 4];

type Poly = [number, number][];

function resample(pts: Poly) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum[cum.length - 1];
  const n = Math.floor(len / DS) + 1;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const h = new Float64Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = i * DS;
    while (k < cum.length - 2 && cum[k + 1] < s) k++;
    const f = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]);
    x[i] = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f;
    y[i] = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f;
    h[i] = Math.atan2(pts[k + 1][1] - pts[k][1], pts[k + 1][0] - pts[k][0]);
  }
  return { len: (n - 1) * DS, n, x, y, h };
}

function bezier(p0: number[], p1: number[], p2: number[], p3: number[], steps = 120): Poly {
  const out: Poly = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  return out;
}

const angDiff = (a: number, b: number) => {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
};

// Tempo, das die Kruemmung erlaubt, dann rueckwaerts das Anbremsen.
function envelope(h: Float64Array, n: number, v0: number, endV: number) {
  const env = new Float64Array(n);
  const W = 8; // Kruemmung ueber 4 m gemittelt
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - W);
    const b = Math.min(n - 1, i + W);
    let d = h[b] - h[a];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const kappa = Math.abs(d) / Math.max(DS, (b - a) * DS);
    env[i] = kappa < 1e-4 ? v0 : Math.min(v0, Math.sqrt(A_LAT / kappa));
  }
  env[n - 1] = Math.min(env[n - 1], endV);
  for (let i = n - 2; i >= 0; i--) env[i] = Math.min(env[i], Math.sqrt(env[i + 1] * env[i + 1] + 2 * B_ENV * DS));
  return env;
}

// Kreuzung mit Linksabbiegespur: Jeder Arm ist vier Spuren breit. Von der
// Mitte nach rechts: Linksabbiegespur, Spur fuer geradeaus und rechts. Links
// der Mitte liegt eine Sperrflaeche (gegenueber der Abbiegespur des anderen
// Arms), daneben die Ausfahrt. Die Linksabbieger von gegenueber fahren
// voreinander vorbei, ohne sich zu beruehren; dafuer ist der Bogen weit.
export const R_BAY = 13.5; // Haltelinie
const R_LEFT = 15; // Radius des Linksabbiegens
function bayPolys(): { full: Poly[]; split: number[] } {
  const R = R_BAY;
  const oL = LANE / 2;
  const oT = LANE * 1.5;
  const full: Poly[] = [];
  for (let a = 0; a < 4; a++) {
    const d = dir(a);
    const n = dir(a + 1);
    const at = (lat: number, along: number): [number, number] => [lat * n[0] + along * d[0], lat * n[1] + along * d[1]];
    // rechts: Viertelkreis um die Ecke, von der rechten Spur in die Ausfahrt
    {
      const r = R - oT;
      const pts: Poly = [];
      for (let i = 0; i <= 60; i++) {
        const phi = (i / 60) * (Math.PI / 2);
        pts.push(at(R - r * Math.cos(phi), R - r * Math.sin(phi)));
      }
      full.push(pts);
    }
    // geradeaus
    full.push([at(oT, R), at(oT, -R)]);
    // links: kurzes gerades Stueck, weiter Bogen, kurzes gerades Stueck
    {
      const y0 = R_LEFT - oT; // hier beginnt der Bogen (Abstand vor der Mitte)
      const pts: Poly = [at(oL, R)];
      for (let i = 0; i <= 90; i++) {
        const phi = (i / 90) * (Math.PI / 2);
        pts.push(at(oL - R_LEFT + R_LEFT * Math.cos(phi), y0 - R_LEFT * Math.sin(phi)));
      }
      pts.push(at(-R, -oT));
      full.push(pts);
    }
  }
  return { full, split: full.map(() => 0) };
}

function crossingPolys(p: GeoParams): { full: Poly[]; split: number[] } {
  if (p.bay) return bayPolys();
  const R = p.rStop;
  const o = LANE / 2;
  const full: Poly[] = [];
  for (let a = 0; a < 4; a++) {
    const d = dir(a);
    const n = dir(a + 1);
    const start = [R * d[0] + o * n[0], R * d[1] + o * n[1]];
    // rechts: Viertelkreis um die Ecke
    {
      const c = [R * d[0] + R * n[0], R * d[1] + R * n[1]];
      const r = R - o;
      const pts: Poly = [];
      for (let i = 0; i <= 60; i++) {
        const phi = (i / 60) * (Math.PI / 2);
        pts.push([c[0] - r * (Math.cos(phi) * n[0] + Math.sin(phi) * d[0]), c[1] - r * (Math.cos(phi) * n[1] + Math.sin(phi) * d[1])]);
      }
      full.push(pts);
    }
    // geradeaus
    full.push([
      [start[0], start[1]],
      [-R * d[0] + o * n[0], -R * d[1] + o * n[1]],
    ]);
    // links: weiter Viertelkreis
    {
      const c = [R * d[0] - R * n[0], R * d[1] - R * n[1]];
      const r = R + o;
      const pts: Poly = [];
      for (let i = 0; i <= 90; i++) {
        const phi = (i / 90) * (Math.PI / 2);
        pts.push([c[0] + r * (Math.cos(phi) * n[0] - Math.sin(phi) * d[0]), c[1] + r * (Math.cos(phi) * n[1] - Math.sin(phi) * d[1])]);
      }
      full.push(pts);
    }
  }
  return { full, split: full.map(() => 0) };
}

const R_YIELD = 3.2; // Wartelinie: so weit ausserhalb der Ringmitte
const STRAIGHT = 4; // gerades Stueck vor dem Einfahr- und nach dem Ausfahrbogen

// Einfahrt und Ausfahrt sind Kreisbogen, die den Ring beruehren: Der Wagen
// lenkt erst nach rechts in den Kreis, faehrt links herum und lenkt nach
// rechts wieder hinaus.
function roundaboutPolys(p: GeoParams): { full: Poly[]; split: number[] } {
  const Rc = p.rRing;
  const R1 = p.rEntry;
  const o = LANE / 2;
  const lat = o + R1;
  const hyp = Rc + R1;
  const rad = Math.sqrt(hyp * hyp - lat * lat);
  const dl = Math.atan2(lat, rad); // Winkel zwischen Armachse und Beruehrpunkt
  const sweep = Math.PI / 2 - dl;
  const full: Poly[] = [];
  const split: number[] = [];
  for (let a = 0; a < 4; a++) {
    const d = dir(a);
    const n = dir(a + 1);
    const alpha = Math.atan2(d[1], d[0]);
    const thIn = alpha + dl;
    const entry: Poly = [[(rad + STRAIGHT) * d[0] + o * n[0], (rad + STRAIGHT) * d[1] + o * n[1]]];
    const c1 = [rad * d[0] + lat * n[0], rad * d[1] + lat * n[1]];
    for (let i = 0; i <= 80; i++) {
      const phi = (sweep * i) / 80;
      entry.push([c1[0] - R1 * (Math.cos(phi) * n[0] + Math.sin(phi) * d[0]), c1[1] - R1 * (Math.cos(phi) * n[1] + Math.sin(phi) * d[1])]);
    }
    // Wartelinie: erster Punkt der Einfahrt nah am Ring
    let cut = 0;
    let acc = 0;
    for (let i = 1; i < entry.length; i++) {
      acc += Math.hypot(entry[i][0] - entry[i - 1][0], entry[i][1] - entry[i - 1][1]);
      if (Math.hypot(entry[i][0], entry[i][1]) <= Rc + R_YIELD) {
        cut = acc;
        break;
      }
    }
    for (let turn = 0; turn < 3; turn++) {
      const e = (a + 1 + turn) % 4;
      const de = dir(e);
      const ne = dir(e + 1);
      const thOut = thIn + ((turn + 1) * Math.PI) / 2 - 2 * dl;
      const pts: Poly = entry.slice();
      const steps = Math.ceil((thOut - thIn) * Rc * 4);
      for (let i = 1; i <= steps; i++) {
        const th = thIn + ((thOut - thIn) * i) / steps;
        pts.push([Rc * Math.cos(th), Rc * Math.sin(th)]);
      }
      const c3 = [rad * de[0] - lat * ne[0], rad * de[1] - lat * ne[1]];
      for (let i = 79; i >= 0; i--) {
        const psi = (sweep * i) / 80;
        pts.push([c3[0] + R1 * (Math.cos(psi) * ne[0] - Math.sin(psi) * de[0]), c3[1] + R1 * (Math.cos(psi) * ne[1] - Math.sin(psi) * de[1])]);
      }
      pts.push([(rad + STRAIGHT) * de[0] - o * ne[0], (rad + STRAIGHT) * de[1] - o * ne[1]]);
      full.push(pts);
      split.push(cut);
    }
  }
  return { full, split };
}

const cache = new Map<string, Geo>();

export function geometry(p: GeoParams): Geo {
  const key = JSON.stringify(p);
  const hit = cache.get(key);
  if (hit) return hit;

  const { full, split } = p.kind === "roundabout" ? roundaboutPolys(p) : crossingPolys(p);
  const paths: Path[] = [];
  const lead: Lead[] = [];
  const envLine: number[] = [];
  for (let m = 0; m < 12; m++) {
    const leg = Math.floor(m / 3);
    const turn = m % 3;
    const r = resample(full[m]);
    const env = envelope(r.h, r.n, p.v0, p.v0);
    const k0 = Math.round(split[m] / DS);
    const n = r.n - k0;
    paths.push({
      leg,
      turn,
      exit: (leg + 1 + turn) % 4,
      len: (n - 1) * DS,
      n,
      x: r.x.slice(k0),
      y: r.y.slice(k0),
      h: r.h.slice(k0),
      env: env.slice(k0),
    });
    envLine.push(env[k0]);
    if (turn === 1) lead.push({ len: k0 * DS, n: k0 + 1, x: r.x.slice(0, k0 + 1), y: r.y.slice(0, k0 + 1), h: r.h.slice(0, k0 + 1), env: env.slice(0, k0 + 1) });
  }

  // Naechster Punkt auf Weg i zu jedem Stuetzpunkt von Weg j.
  const follow: Float32Array[][] = [];
  const zones: Zone[][] = [];
  for (let i = 0; i < 12; i++) {
    follow.push([]);
    zones.push([]);
  }
  for (let i = 0; i < 12; i++) {
    const A = paths[i];
    for (let j = 0; j < 12; j++) {
      const B = paths[j];
      const f = new Float32Array(B.n).fill(-1);
      follow[i].push(f);
      if (i === j) {
        for (let k = 0; k < B.n; k++) f[k] = k * DS;
        continue;
      }
      // Zu jedem Punkt von j: naechster Punkt auf i. Und umgekehrt.
      const near = new Int32Array(B.n);
      const dist = new Float64Array(B.n);
      const nearJ = new Int32Array(A.n);
      const distI = new Float64Array(A.n).fill(Infinity);
      for (let k = 0; k < B.n; k++) {
        let best = Infinity;
        let bi = 0;
        for (let q = 0; q < A.n; q++) {
          const dd = (A.x[q] - B.x[k]) * (A.x[q] - B.x[k]) + (A.y[q] - B.y[k]) * (A.y[q] - B.y[k]);
          if (dd < best) {
            best = dd;
            bi = q;
          }
          if (dd < distI[q]) {
            distI[q] = dd;
            nearJ[q] = k;
          }
        }
        near[k] = bi;
        dist[k] = Math.sqrt(best);
        if (dist[k] < D_CONF && angDiff(A.h[bi], B.h[k]) < Math.PI / 3) f[k] = bi * DS;
      }
      if (A.leg === B.leg) continue; // gleicher Arm: die Wege trennen sich nur
      // Zusammenhaengende Stuecke von j, die i zu nahe kommen, und das
      // zugehoerige Stueck von i.
      let k = 0;
      while (k < B.n) {
        if (dist[k] >= D_CONF) {
          k++;
          continue;
        }
        let k1 = k;
        let maxAng = 0;
        while (k1 < B.n && dist[k1] < D_CONF) {
          maxAng = Math.max(maxAng, angDiff(A.h[near[k1]], B.h[k1]));
          k1++;
        }
        let lo = A.n;
        let hi = -1;
        for (let q = 0; q < A.n; q++) {
          if (distI[q] >= D_CONF * D_CONF || nearJ[q] < k - 2 || nearJ[q] > k1 + 1) continue;
          lo = Math.min(lo, q);
          hi = Math.max(hi, q);
        }
        if (hi >= 0) zones[i].push({ j, iIn: lo * DS, iOut: hi * DS, jIn: k * DS, jOut: (k1 - 1) * DS, cross: maxAng >= Math.PI / 3 });
        k = k1;
      }
    }
  }

  // Abstaende entlang der Armachse (Arm 0 liegt auf der y-Achse).
  const rLine = Math.abs(paths[1].y[0]);
  const last = paths[1].n - 1;
  const rExit = Math.abs(paths[1].y[last]);
  const geo: Geo = { kind: p.kind, paths, lead, zones, follow, rLine, rExit, envLine };
  cache.set(key, geo);
  return geo;
}

// Lage eines Wagens im Bild. s < 0: Zufahrt, 0..len: Kreuzung, danach Ausfahrt.
export function pose(geo: Geo, m: number, s: number): [number, number, number] {
  const P = geo.paths[m];
  if (s >= P.len) {
    const d = dir(P.exit);
    const k = P.n - 1;
    return [P.x[k] + d[0] * (s - P.len), P.y[k] + d[1] * (s - P.len), Math.atan2(d[1], d[0])];
  }
  if (s >= 0) {
    const k = Math.min(P.n - 1, Math.round(s / DS));
    return [P.x[k], P.y[k], P.h[k]];
  }
  const L = geo.lead[P.leg];
  const d = dir(P.leg);
  if (-s <= L.len) {
    const k = Math.max(0, Math.min(L.n - 1, Math.round((L.len + s) / DS)));
    return [L.x[k], L.y[k], L.h[k]];
  }
  const far = -s - L.len;
  // Ohne Einfahrkurve beginnt jeder Weg an seiner eigenen Haltelinie.
  const x0 = L.len > 0 ? L.x[0] : P.x[0];
  const y0 = L.len > 0 ? L.y[0] : P.y[0];
  return [x0 + d[0] * far, y0 + d[1] * far, Math.atan2(-d[1], -d[0])];
}
