// Folge 2: die Zahlen fuer Stand und Skript, aus den Ergebnisdateien gelesen.
// Aufruf im Ordner video: node sims/junction-zahlen.mjs [ordner]
import { readFileSync } from "node:fs";
const E = (process.argv[2] ?? "../folgen/02-kreuzung/ergebnisse") + "/";
const J = (f) => JSON.parse(readFileSync(E + f, "utf8"));
const g = J("gleich.json"), u = J("ungleich.json"), t = J("tag.json"), s = J("empfindlichkeit.json");
const cell = (d, lv, k) => d.levels.find((l) => l.key === String(lv)).cells[k];
for (const lv of [400, 1200, 1600, 1800, 2000, 2400, 2600, 2800]) {
  console.log("gleich", lv, ["kreis", "stopp", "ampel", "ampelF", "ampelS", "ampelSF"].map((k) => { const c = cell(g, lv, k); return `${k} ${c.verlust} (p95 ${c.p95}, Schlange ${c.schlangeMax}, nie stehen ${Math.round(c.ohneHalt * 100)} %, >60s ${(c.ueber60*100).toFixed(1)} %)`; }).join(" | "));
}
for (const lv of [1600, 2000]) console.log("ungleich", lv, ["kreis", "stopp", "ampel", "ampelF", "ampelSF"].map((k) => { const c = cell(u, lv, k); return `${k} ${c.verlust} (Haupt ${c.haupt}, Neben ${c.neben})`; }).join(" | "));
for (const lv of [20000, 25000]) {
  console.log("tag", lv, ["kreis", "stopp", "ampel", "ampelF", "ampelSF"].map((k) => { const c = cell(t, lv, k); return `${k} ${c.verlust} (17 Uhr: ${c.h16}, 3 Uhr: ${c.h3})`; }).join(" | "));
  const base = cell(t, lv, "kreis").verlust;
  for (const k of ["stopp", "ampel", "ampelF"]) console.log("   Stunden am Tag mehr als Kreisverkehr:", k, (((cell(t, lv, k).verlust - base) * lv) / 3600).toFixed(1));
}
const tot = {};
for (const d of [g, u, t]) for (const c of d.contestants) tot[c.key] = (tot[c.key] ?? 0) + c.autos;
console.log("Autos je Kreuzung", tot, "Summe", Object.values(tot).reduce((a, b) => a + b, 0));
console.log("Laeufe je Kreuzung", 14 * 48 + 6 * 24 + 4 * 8);
// Reihenfolge in allen Varianten
const B = s.basis;
let n = 0, ok18 = 0, ok24 = 0, bad = [];
for (const [key, row] of Object.entries(s)) {
  if (key === "basis") continue;
  n++;
  const v = (k) => row[k] ?? B[k];
  const a = v("kreis"), b = v("stopp"), c = v("ampel");
  const o18 = a[2] < b[2] && a[2] < c[2], o24 = a[3] < b[3] && a[3] < c[3];
  if (o18) ok18++; if (o24) ok24++;
  if (!o18 || !o24) bad.push(key);
  const x = v("ampelSF");
  console.log(key.padEnd(12), "kreis", a.join("/"), "| stopp", b.join("/"), "| ampel", c.join("/"), "| ampelSF", x.join("/"), a[2] < x[2] ? "K vorn bei 1800" : "A vorn bei 1800", a[3] < x[3] ? "K vorn bei 2400" : "A vorn bei 2400", a[0] < v("ampelF")[0] ? "K<F bei 400" : "F<K bei 400");
}
console.log("Varianten", n, "Kreis vor Stopp und Ampel bei 1800:", ok18, "bei 2400:", ok24, bad);
console.log("Basis", JSON.stringify(B));
