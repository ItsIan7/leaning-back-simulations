// Folge 3: Secret Santa (Wichteln). Eine Runde mit n Leuten zieht Namen aus einem Hut.
// gives[i] = j heisst: Person i hat den Zettel von Person j und beschenkt j.
// Eine Runde ist kaputt, wenn am Ende jemand den eigenen Namen hat.
//
// Vier Arten zu ziehen:
//   hut     Jeder zieht reihum einen Zettel und behaelt ihn. Nachgesehen wird am Ende.
//   neu     Wie hut. Hat jemand den eigenen Namen, kommen alle Zettel zurueck und es geht von vorn los.
//   zurueck Wer den eigenen Namen zieht, legt ihn sofort zurueck und zieht noch einmal.
//           Bleibt fuer die letzte Person nur der eigene Name, ist die Runde kaputt.
//   kette   Die Namen werden gemischt in eine Reihe gelegt. Jeder beschenkt den Naechsten, der Letzte den Ersten.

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

export type Method = "hut" | "neu" | "zurueck" | "kette";
export const METHODS: Method[] = ["hut", "neu", "zurueck", "kette"];

export type Round = {
  gives: Int32Array; // wird wiederverwendet: vor dem naechsten Aufruf auswerten
  attempts: number; // wie oft der Hut gezogen wurde (nur bei "neu" mehr als 1)
  putBack: number; // wie viele Leute sichtbar zuruecklegen mussten (nur bei "zurueck")
  stuck: boolean; // die letzte Person hatte nur noch den eigenen Namen (nur bei "zurueck")
};

export type Shape = {
  own: number; // Leute mit dem eigenen Namen
  pairs: number; // Paare, die sich gegenseitig beschenken
  loops: number; // geschlossene Kreise (ein eigener Name zaehlt als Kreis der Laenge 1)
  longest: number; // laengster Kreis
};

export function makeDrawer(n: number, seed: number) {
  const rnd = mulberry32(seed);
  const gives = new Int32Array(n);
  const hat = new Int32Array(n);
  const seen = new Uint8Array(n);

  // Reihum aus dem Hut ziehen und behalten.
  function plain() {
    for (let k = 0; k < n; k++) hat[k] = k;
    let left = n;
    for (let i = 0; i < n; i++) {
      const j = Math.floor(rnd() * left);
      gives[i] = hat[j];
      hat[j] = hat[--left];
    }
  }

  function anyOwn() {
    for (let i = 0; i < n; i++) if (gives[i] === i) return true;
    return false;
  }

  function draw(method: Method): Round {
    if (method === "hut") {
      plain();
      return { gives, attempts: 1, putBack: 0, stuck: false };
    }
    if (method === "neu") {
      let attempts = 0;
      do {
        plain();
        attempts++;
      } while (anyOwn() && n > 1);
      return { gives, attempts, putBack: 0, stuck: false };
    }
    if (method === "zurueck") {
      for (let k = 0; k < n; k++) hat[k] = k;
      let left = n;
      let putBack = 0;
      for (let i = 0; i < n; i++) {
        let j = Math.floor(rnd() * left);
        if (hat[j] === i) {
          if (left === 1) {
            gives[i] = i;
            return { gives, attempts: 1, putBack, stuck: true };
          }
          putBack++;
          do j = Math.floor(rnd() * left);
          while (hat[j] === i);
        }
        gives[i] = hat[j];
        hat[j] = hat[--left];
      }
      return { gives, attempts: 1, putBack, stuck: false };
    }
    // kette: mischen (Fisher-Yates), dann beschenkt jeder den Naechsten in der Reihe.
    for (let k = 0; k < n; k++) hat[k] = k;
    for (let k = n - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      const t = hat[k];
      hat[k] = hat[j];
      hat[j] = t;
    }
    for (let k = 0; k < n; k++) gives[hat[k]] = hat[(k + 1) % n];
    return { gives, attempts: 1, putBack: 0, stuck: false };
  }

  function shape(): Shape {
    seen.fill(0);
    let own = 0;
    let pairs = 0;
    let loops = 0;
    let longest = 0;
    for (let i = 0; i < n; i++) {
      if (seen[i]) continue;
      let len = 0;
      let p = i;
      while (!seen[p]) {
        seen[p] = 1;
        p = gives[p];
        len++;
      }
      loops++;
      if (len === 1) own++;
      if (len === 2) pairs++;
      if (len > longest) longest = len;
    }
    return { own, pairs, loops, longest };
  }

  // Jeder Name ist genau einmal vergeben.
  function valid() {
    seen.fill(0);
    for (let i = 0; i < n; i++) {
      const g = gives[i];
      if (g < 0 || g >= n || seen[g]) return false;
      seen[g] = 1;
    }
    return true;
  }

  return { draw, shape, valid, gives };
}

// Genauer Anteil der Runden, in denen beim einfachen Ziehen niemand den eigenen Namen hat:
// Summe ueber k von (-1)^k / k!  (Anzahl der fixpunktfreien Anordnungen durch n!).
export function exactNobodyOwn(n: number) {
  let sum = 0;
  let term = 1;
  for (let k = 0; k <= n; k++) {
    if (k > 0) term /= -k;
    sum += term;
  }
  return sum;
}
