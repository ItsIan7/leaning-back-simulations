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

## How this is made

The simulations are written from scratch for each video, with AI assistance.
I decide the question, the bet and what counts as a fair test.

## Reuse

You are welcome to read this code, run it, change it and tell me where it
breaks. It is not released under an open-source licence; please ask before
reusing it somewhere else.
