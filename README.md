# Leaning Back — simulations

Code and results behind the videos on the YouTube channel
[Leaning Back](https://www.youtube.com/@LeaningBack).

Every episode settles an everyday argument by running it many times. I pick
the question and write down my bet before the first run. Then the simulation
decides. This repository holds the simulations and the result files the
numbers in the videos are read from.

It is a model. Break it. If you find a mistake, open an issue or tell me in
the comments under the video.

## Episode 1: merge early or at the last second?

*I Simulated 1.8 Million Cars. The Driver Who Cuts In Last Is Right.*
Video: https://youtu.be/aTnZnLTVz9c

Two lanes, 8 km, then one lane ends at a 600 m work zone. Cars follow the
Intelligent Driver Model (Treiber, Hennecke, Helbing, Physical Review E 62,
1805, 2000). Traffic starts light, is heavy for 20 minutes, then calms down.
Nine mixes of drivers, three traffic levels, 60 random rush hours each:
1,620 runs, 1,796,733 cars.

What came out at the heaviest level (2,100 cars per hour at the peak):

| Who is on the road | Average trip | Longest queue |
|---|---|---|
| Everyone merges early | 586 s | 6.1 km |
| Everyone merges late and takes turns | 586 s | 1.3 km |
| 3 in 10 merge late, everyone lets one car in | 586 s | 3.2 km |
| Everyone merges late, only 3 in 10 let a car in | 877 s | 2.0 km |

- For everyone together it makes no difference when people merge. The work
  zone decides how many cars get through (about 1,450 per hour here).
- In mixed traffic the late merger is faster (455 s against 610 s for the
  driver who merges early), and that time comes from the drivers he passes.
- The only driver who makes the total worse is the one who lets nobody in.
- In 9 of 11 variations of the merging rules, "everyone early" and "everyone
  late" end up within one second of each other
  (`results/01-zipper-merge/empfindlichkeit.txt`).

### Run it yourself

You need [Node.js](https://nodejs.org) 23.6 or newer (it runs TypeScript
files directly; tested with 26.3). There is nothing to install.

```
node --no-warnings sims/merge-check.ts
```

runs the plausibility checks: light traffic, medium traffic, permanent
overload, and "same seed, same result". Then the runs themselves, 60 random
rush hours per traffic level (about two minutes each):

```
node --no-warnings sims/merge-run.ts 60 out/peak-2100.json 2100
node --no-warnings sims/merge-run.ts 60 out/peak-1700.json 1700
node --no-warnings sims/merge-run.ts 60 out/peak-1300.json 1300
node --no-warnings sims/merge-sens.ts 20
```

The first three should reproduce the numbers in `results/01-zipper-merge/`:
the random numbers are seeded.

### Files

- `src/sims/merge/model.ts` — the model: the road, the drivers, the rules for
  merging, letting someone in and blocking.
- `sims/merge-check.ts` — plausibility checks.
- `sims/merge-run.ts` — all runs for one traffic level.
- `sims/merge-sens.ts` — eleven variations of the merging rules.
- `sims/merge-clip.ts` — records a stretch of one run; the pictures in the
  video are drawn from such recordings.
- `sims/merge-flow.ts`, `sims/merge-zone.ts`, `sims/merge-debug.ts` — tools I
  used while looking for mistakes in the model.
- `results/01-zipper-merge/` — the result files the video reads its numbers
  from.

### The output is in German

I work in German. The words you will meet:

| German | Meaning |
|---|---|
| Spitze | peak (cars per hour) |
| Fall | case |
| Alle frueh / Alle spaet | everyone merges early / late |
| jeder laesst einen rein | everyone in the open lane lets one car in |
| 70 % lassen rein | 70 % let a car in, the rest close the gap |
| Halb frueh, halb spaet | half early, half late |
| Ueblich | typical mix: 30 % late, 70 % early |
| Fahrzeit | travel time in seconds |
| Spur0 / Spur1 | the lane that stays open / the lane that ends |
| S1 frueh / S1 spaet | started in the ending lane and merged early / late |
| Stau max | longest queue in metres |
| harte Brems. | hard braking events |
| Ausgang/h | cars leaving the work zone per hour |
| Kontakte / haengen | collisions / cars that never got through (both must be 0) |
| Einfahrt blockiert | cars that had to wait to enter because the start of the road was full |
| Empfindlichkeit | sensitivity analysis |

### What the model does not know

No trucks. No exits or on-ramps. One road, one shape of rush hour. Drivers
never get angry and never straddle both lanes. Two earlier versions of this
simulation gave different answers, because in both the tightest spot on the
road was the merge and not the work zone; the video explains that.

## Episode 2: roundabout, four-way stop or traffic light?

*Roundabout or Traffic Light? One Car Decides It.*
Video: https://youtu.be/mWiIsJCwUYE

Two roads cross, one lane in each direction. The same cars arrive at all
three junctions, down to the second: six in ten go straight, two turn right,
two turn left. Cars follow the Intelligent Driver Model, as in episode 1.
Each junction got 848 runs with 1,766,838 cars: one-hour runs from an almost
empty road to a jammed one, runs with a busy main road and a quiet side road,
and whole days with a morning and an evening rush.

Before the comparison, each junction on its own had to let through about as
many cars as field measurements say (`results/02-junction/eichung.txt`):

| | Model | Handbook |
|---|---|---|
| Roundabout, all four entries full | 626 cars per hour and entry | 612 to 686 |
| Four-way stop, one car after another from one side | 3.9 s per car | 3.9 s |
| Light, queue pulling away on green | 2.0 s per car | about 2 s |

Time lost by the average car, in seconds, with the same traffic from all four
sides (`results/02-junction/gleich.txt`). The level is cars per hour through
the whole junction:

| Cars per hour | Roundabout | Four-way stop | Light | Light with sensors | Light with left-turn lane | Light with both |
|---|---|---|---|---|---|---|
| 400 | 8.6 | 8.8 | 12.9 | 6.8 | 12.1 | 6.3 |
| 1,200 | 11.2 | 12.3 | 21.0 | 14.4 | 15.6 | 10.4 |
| 1,800 | 15.4 | 94.2 | 152.2 | 159.2 | 18.6 | 14.1 |
| 2,400 | 45.7 | 687.4 | 737.3 | 745.2 | 25.5 | 24.6 |

- With one lane each way, the plain light is the slowest of the three at
  every traffic level. A car that wants to turn left waits for a gap in the
  oncoming traffic, and everyone behind it waits as well.
- The four-way stop keeps up with the roundabout on a quiet road and falls
  apart at rush hour.
- Sensors alone do not rescue the light at rush hour. A left-turn lane does.
  With both, the light catches the roundabout and passes it when the road is
  full.
- From 1,800 cars per hour up, the queues at the stop sign and the plain
  light were still growing when the hour ended. A longer rush makes those
  numbers worse.
- In 29 variations of the assumptions, the roundabout stays ahead of the
  four-way stop and the plain light at 1,800 and at 2,400 cars per hour
  (`results/02-junction/empfindlichkeit.txt`). Roundabout against the light
  with both upgrades is close and depends on the assumptions.

### Run it yourself

```
node --no-warnings sims/junction-check.ts
node --no-warnings sims/junction-calib.ts
```

run the plausibility checks and the comparison with the handbooks. Then the
main runs (about a quarter of an hour on my machine) and their table:

```
node --no-warnings sims/junction-run.ts gleich 48 out/junction
node --no-warnings sims/junction-table.ts out/junction gleich
```

This should reproduce `results/02-junction/gleich.txt`: the random numbers
are seeded. The other scenarios work the same way:

```
node --no-warnings sims/junction-run.ts ungleich 24 out/junction
node --no-warnings sims/junction-table.ts out/junction ungleich
node --no-warnings sims/junction-run.ts tag 8 out/junction
node --no-warnings sims/junction-table.ts out/junction tag
node --no-warnings sims/junction-sens.ts out/junction 8 0 1
node --no-warnings sims/junction-sens.ts out/junction tabelle
```

### Files

- `src/sims/junction/model.ts` — the model: the drivers and the rules of the
  three junctions.
- `src/sims/junction/geometry.ts` — the roads, the paths through each
  junction and where paths cross.
- `sims/junction-check.ts` — plausibility checks.
- `sims/junction-calib.ts` — each junction on its own against the handbooks.
- `sims/junction-run.ts`, `sims/junction-table.ts` — all runs of one
  scenario and the tables made from them.
- `sims/junction-sens.ts` — 29 variations of the assumptions.
- `sims/junction-clip.ts` — records a stretch of one run; the pictures in the
  video are drawn from such recordings.
- `sims/junction-zahlen.mjs` — pulls the numbers used in the script out of
  the result files (`node sims/junction-zahlen.mjs results/02-junction`).
- `sims/junction-geo.ts`, `sims/junction-debug.ts` — tools I used while
  looking for mistakes in the model.
- `results/02-junction/` — the result files the video reads its numbers
  from.

### The output is in German

| German | Meaning |
|---|---|
| kreis / Kreisverkehr | roundabout |
| stopp / Stoppschild an allen Seiten | four-way stop |
| ampel / Ampel, feste Zeiten | light with fixed times |
| ampelF / Ampel mit Fuehlern | light with sensors in the road |
| ampelS / Linksabbiegespur | light with a left-turn lane |
| ampelSF | light with sensors and a left-turn lane |
| gleich | same traffic from all four sides |
| ungleich | main road carries 80 % of the traffic |
| tag | a whole day (the level is cars per day) |
| Stufe | traffic level |
| Durchgaenge | passes (random seeds) per level |
| Verlust | time lost per car in seconds, against driving straight through |
| Schlange | queue (cars) |
| Haupt / Neben | main road / side road |
| nie stehen | share of cars that never stop |
| Beruehrungen / haengen geblieben | collisions / cars that never got through (both must be 0) |
| Eichung | calibration |
| Pruefungen | checks |
| Empfindlichkeit | sensitivity analysis |

### What the model does not know

Nobody walks or cycles. No trucks, no buses. One lane in each direction.
Drivers get nervous at worst; nobody stops inside the circle to wave someone
in. Nobody crashes, which leaves out the strongest argument for roundabouts:
the video quotes studies of real junctions for that.

## How this is made

The simulations are written from scratch for each video, with AI assistance.
I decide the question, the bet and what counts as a fair test.

## Reuse

You are welcome to read this code, run it, change it and tell me where it
breaks. It is not released under an open-source licence; please ask before
reusing it somewhere else.
