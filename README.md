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

## Episode 3: you picked your own name in Secret Santa

*You Picked Your Own Name in Secret Santa. Now What?*
Video: https://youtu.be/DoZFEDZPoV0

A group draws names from a hat. A round is broken if anybody ends up with
their own name. Four ways to draw: the normal hat, starting over when
somebody has their own name, putting your own name back and picking again,
and a circle (the names are shuffled into a line, everyone gives to the next
name, the last one gives to the first). 1,000,000 rounds for each way and
each of 11 group sizes from 3 to 100 people: 44,000,000 rounds
(`results/03-secret-santa/laeufe.txt`).

| | 10 people | 100 people |
|---|---|---|
| Normal hat: somebody has their own name | 63.18 % | 63.24 % |
| Start over: tries on average | 2.72 | 2.72 |
| Start over: most tries one group needed | 32 | 30 |
| Put your name back: the last person is stuck with their own name | 7.57 % | 0.95 % |
| Circle: somebody has their own name | 0 % | 0 % |

- The exact answer for the normal hat is known math (search for
  "derangement"): 63.21 % for large groups. A bigger group does not help.
- Starting over does not change that number, it only repeats the round.
  With 10 people, 16 groups out of 100 need five tries or more.
- Putting your own name back helps a lot, but it is not fair. With 10
  people, the last person gets the ninth person's name about one and a half
  times as often as they should (`results/03-secret-santa/fair-zurueck-10.txt`).
- With a hat, two people give to each other in 39 rounds out of 100. In a
  circle, that never happens.
- The video shows a way to build the circle with cards and scissors so that
  nobody sees it. The method is from Hannah Fry on Numberphile ("The
  Problems with Secret Santa", 2016,
  https://www.youtube.com/watch?v=5kC5k5QBqcc); I added a second shuffle and
  face-down cards. Played 200,000 times with 10 people: nobody got their own
  name, and it was always one big circle (`results/03-secret-santa/karten.txt`).

### Run it yourself

```
node --no-warnings sims/santa-check.ts
```

runs the plausibility checks: every name is given exactly once, the normal
hat matches the exact math, and "same seed, same result". Then all runs
(about 20 seconds on my machine):

```
node --no-warnings sims/santa-run.ts 1000000 out/santa
```

This should reproduce `results/03-secret-santa/laeufe.txt`: the random
numbers are seeded. Who gives to whom how often, and the card method (the
second one needs Python 3):

```
node --no-warnings sims/santa-fair.ts zurueck 10
python sims/santa-cards-check.py
```

### Files

- `src/sims/santa/model.ts` — the model: the four ways to draw.
- `sims/santa-check.ts` — plausibility checks.
- `sims/santa-run.ts` — all runs and the table made from them.
- `sims/santa-fair.ts` — who gives to whom how often, for one way to draw
  and one group size.
- `sims/santa-cards-check.py` — the card method from the video, played
  200,000 times.
- `sims/santa-clip.ts` — picks single rounds out of a run; the pictures in
  the video are drawn from them
  (`node --no-warnings sims/santa-clip.ts results/03-secret-santa`).
- `results/03-secret-santa/` — the result files the video reads its numbers
  from.

### The output is in German

| German | Meaning |
|---|---|
| hut / einfach ziehen | the normal hat |
| neu / von vorn anfangen | start over |
| zurueck / zuruecklegen | put your own name back and pick again |
| kette | the circle |
| Leute / Runden | people / rounds |
| kaputt | broken: somebody has their own name |
| genau | the exact answer from the math |
| eigene / eigener Name | people with their own name |
| Paar dabei | at least two people give to each other |
| ein Kreis | everyone hangs in one single circle |
| Anlauf / Anlaeufe / laengste | try / tries / most tries |
| sitzt fest | the last person finds only their own name |
| jemand legt zurueck | somebody has to put their name back |
| seltenste/haeufigste Paarung | rarest / most common "A gives to B", 1 = fair |
| Letzter beschenkt Ersten | how often the last person gives to the first, 1 = fair |
| Zeile zieht, Spalte wird beschenkt | the row picks, the column gets the present |
| Pruefungen / Gegenprobe | checks / cross-check |

### What the model does not know

Everyone is honest: nobody keeps their own name and stays quiet. Nobody
peeks. There are no couples who should not get each other, and nobody
arrives late.

## Episode 4: is ranked rigged?

*I Built a Losers Queue. Could You Catch It?*
Video: https://youtu.be/vUgSYlh2sh4

You lost seven ranked games in a row. Bad luck, or a "losers queue"? The
model builds ranked twice. 100,000 players each have a real skill the
system can't see and a rank that moves with wins and losses. A game has ten
players with similar ranks.

- The fair system (`ehrlich` in the code) splits the ten into two teams
  with the same average rank.
- The rigged system (`bremse`) looks the same on paper, but it knows the
  real skill. After three wins in a row, you get the teammates who are
  worse than their rank.
- Two more rigged systems for comparison: `fuenfzig` (like `bremse`, and
  after three losses in a row you get the better teammates) and
  `verlierer` (after a loss you get the worse teammates, the "keeps you
  losing" version in the video).

Each system plays 400 rounds to settle, then 200 games per player are
counted (`results/04-ranked/laeufe.txt`).

| | Fair | Rigged (`bremse`) | "Keeps you losing" (`verlierer`) |
|---|---|---|---|
| Players who lose 7 or more in a row within 100 games | 31.3 % | 28.5 % | 42.9 % |
| The same within 200 games | 54.0 % | 50.2 % | 69.1 % |
| Wins in the game right after 3 or more wins in a row | 49.7 % | 43.4 % | 54.8 % |
| A player one tier too low: wins in the first 100 games | 53.2 | 55.2 | 55.8 |
| Players who find the rigging in 200 games of their own | 5 % call the fair system rigged | 11.5 % | 18.9 % |

- Long losing streaks in the fair system are almost exactly what a coin
  flip gives (31.8 % for seven in a row within 100 games). The longest
  streak among 100,000 players in 200 games was 24.
- If you have the highest rank in your game, your four teammates have a
  lower average rank than the five enemies. That is true in 100 games out
  of 100 in the fair system: it follows from making the teams equal.
- The rigged system makes fewer long losing streaks, and a player who is
  better than their rank climbs faster in it. It only sorts the same ten
  players into two teams. When the secretly weak players are on one team,
  the secretly strong ones are on the other. In 100 games, a player one
  tier too low was on the favoured team 54 times and on the other one 16
  times (`results/04-ranked/gruppe.txt`).
- One player alone can hardly tell the systems apart. The rule in the
  video (count your wins right after three wins in a row; under 30 % means
  "rigged") finds the rigging for 11 players out of 100 in 200 games, and
  5 out of 100 wrongly call the fair system rigged. With 2,000 games of
  their own it is 61 out of 100. Ten players who put their 200 games
  together find it 63 times out of 100, a hundred players every time.
- A harder version of `bremse` (28 wins out of 100 right after three wins)
  is found by 58 players out of 100 in 200 games
  (`results/04-ranked/laeufe.txt`, section 6b).

### Run it yourself

```
node --no-warnings sims/ranked-check.ts
```

runs 42 plausibility checks (about a minute): every player plays exactly
one game per round, with equal skill every game is a coin flip, the ladder
keeps its width, the rigged systems do what they are meant to do, and "same
seed, same result". Then the runs:

```
node --no-warnings sims/ranked-run.ts 100000 out/ranked
node --no-warnings sims/ranked-zusatz.ts 40000 out/ranked
node --no-warnings sims/ranked-gruppe.ts 40000 out/ranked
node --no-warnings sims/ranked-sens.ts out/ranked
node --no-warnings sims/ranked-aufstieg-weit.ts
```

The random numbers are seeded, so these should reproduce the files in
`results/04-ranked/` (only the line with the running time differs).

### Files

- `src/sims/ranked/model.ts` — the model: players, ranks, how a lobby is
  filled, the fair split and the rigged ones.
- `sims/ranked-check.ts` — plausibility checks.
- `sims/ranked-run.ts` — the main run and the table made from it.
- `sims/ranked-stats.ts` — the counters the runs share (streaks, win rate
  after streaks, the alarm rule).
- `sims/ranked-zusatz.ts` — the moment after three wins, and players who
  start one tier too low.
- `sims/ranked-gruppe.ts` — what several match histories find together,
  and which team a player one tier too low lands on.
- `sims/ranked-sens.ts` — sensitivity: one assumption changed per line.
- `sims/ranked-aufstieg-weit.ts` — the climb again with skill spread
  further apart.
- `sims/ranked-debug.ts` — data for check pictures.
- `sims/ranked-clip.ts` — picks single match histories and lobbies out of
  a run; the pictures in the video are drawn from them
  (`node --no-warnings sims/ranked-clip.ts results/04-ranked`).
- `results/04-ranked/` — the result files the video reads its numbers
  from. `weit/` is the main run with skill spread further apart.

### The output is in German

| German | Meaning |
|---|---|
| ehrlich | the fair system |
| bremse / bremse hart | the rigged system from the video / its harder version |
| fuenfzig / verlierer | the two other rigged systems (see above) |
| gezinkt / gebremst / beguenstigt | rigged / held back / favoured |
| Spieler / Spiele / Runden | players / games / rounds |
| Sieg / Niederlage / Serie | win / loss / streak |
| Niederlagenserie / Siegesserie | losing streak / winning streak |
| Siegquote / Siegchance | win rate / chance to win |
| Mitspieler / Gegner | teammates / enemies |
| Koennen / Wertung | real skill / rank points |
| Liga / Division | tier / division |
| Streuung | spread |
| Einschwingen | rounds played before counting starts |
| Muenzwurf | coin flip |
| Alarm / Fehlalarm | the player's rule says "rigged" / it says so in the fair system |
| Schwelle | threshold |
| Rueckstand | how far the rank is below the real skill |
| Ankunft | the rank has reached the real skill |
| eine Liga zu tief | one tier too low |
| auf dem Papier | on paper (by rank) |
| Pruefungen / Empfindlichkeit | checks / sensitivity |
| Laufzeit | running time |

### What the model does not know

This is not a copy of Riot's matchmaking. Nobody outside Riot knows how far
apart two tiers really are; with tiers much further apart, the player who
is one tier too low wins 54 to 55 games out of 100 instead of 53
(`results/04-ranked/aufstieg-weit.txt`). The test only finds a system that
reacts to your last games; a system that rigs games in some other way would
stay hidden. Players in the simulation don't tilt, don't duo, don't dodge
and don't play fewer games after a bad day. Only wins and losses are
counted.

League of Legends and Riot Games are trademarks of Riot Games, Inc. This
project is not made or endorsed by Riot Games.

## Episode 5: is the game forcing you to a 50% win rate?

*I Built a Forced 50% Win Rate. Here's What It Does to You.*
Video: https://youtu.be/awvP9Ucbtf4

Your win rate is stuck at 50%. Is the game forcing it? The model from
episode 4 builds ranked twice again, with 100,000 players each.

- The fair system (`ehrlich` in the code) only sees ranks. It splits ten
  players with similar ranks into two teams with the same average rank.
- The forced system (`ausgleich`) knows the real skill. It splits the same
  ten players so that both teams are equally strong in real skill. A player
  who is better than their rank gets weaker teammates than enemies. Only
  wins and losses are counted, as in the fair system. It comes in two
  versions: the teams also stay equal on paper (the one in the video), and
  without that limit. Both behave almost the same.

The fair system plays 400 rounds to settle. The forced system has no
balance to settle into; it starts from a ladder where the rank still fits
the skill. Then 1,000 games per player are counted in each
(`results/05-forced50/laeufe.txt`).

| | Fair | Forced | A coin |
|---|---|---|---|
| Players with a win rate between 45% and 55% after 300 games | 97.8 % | 92.8 % | 92.7 % |
| Wins in the next 20 games after 14 wins in 20 | 9.86 | 9.99 | 10 |
| After 14 wins in 20: next 20 games bring 8 wins or fewer | 26.9 % | 25.3 % | 25.2 % |
| A player one tier too low: wins in the first 100 games | 53.1 | 49.9 | |
| The same player after 1,000 games: tiers below the real rank | 0.01 | 0.69 | |
| Half of these players reached their real rank within | 207 games | 567 games | |
| Players in the tier that fits their skill after 1,000 games | 62.9 % | 29.6 % | |
| Games in which one team has a 70 % chance or more | 0.31 % | 0.00 % | |

- A fair system holds win rates closer to 50% than a coin does. Whoever
  wins more climbs, and their games get harder. In the forced system the
  win rate looks exactly like coin flips.
- You can't tell the two systems apart by your own win rate or by your
  streaks. The best win rate among 100,000 players after 300 games was
  61.3 % in the fair system and 61.7 % in the forced one
  (`results/05-forced50/zusatz2.txt`).
- You can tell them apart by other players. 1,000 smurfs who start three
  tiers too low win 59.6 of their first 100 games in the fair system and
  50.7 in the forced one. After 300 games they are 0.85 tiers below their
  real rank in the fair system and 2.62 tiers in the forced one.
- Forcing 50% makes the rank worthless. After 1,000 games, 19.4 % of the
  players with Silver skill have a Platinum rank or higher (fair system:
  0.7 %, `results/05-forced50/zusatz.txt`).
- In the forced system, the teammates of a player one tier too low are
  weaker in real skill than the five enemies in 97 games out of 100, by
  about a fifth of a tier on average. In the fair system it is 50 out of
  100 and no gap. Players who start one tier too low still drift from 1.0
  to 0.7 tiers below their real rank there. That is not skill: ranks move
  by luck, and the ladder keeps its width, which pulls every rank toward
  the middle.
- A forced system that gets a player's skill wrong by about two thirds of
  a tier (`empfindlichkeit/wissen-100.txt`): the player one tier too low
  wins 51.8 games out of 100 and half of them reach their real rank within
  284 games (fair system in the same run: 217).
- Ten runs with 20,000 players and one assumption changed in each
  (`results/05-forced50/empfindlichkeit/`): the 97.8 % stays between 97.2
  and 98.3, and in the forced system the player one tier too low wins
  between 50.0 and 50.2 games out of 100 as long as the system knows the
  real skill exactly.

### Run it yourself

```
node --no-warnings sims/forced-check.ts
```

runs 14 plausibility checks: the forced split is a valid
split, it is never less even in real skill than the fair one, the counter
for blocks of 20 games gives the known answers on coin flips, and neither
side is favoured. The 42 checks of episode 4 (`sims/ranked-check.ts`) print
the same lines with the extended model as before. Then the runs (about five
minutes for the first one on my machine):

```
node --no-warnings sims/forced-run.ts 100000 out/forced
node --no-warnings sims/forced-zusatz.ts 100000 out/forced
node --no-warnings sims/forced-zusatz2.ts 100000 out/forced
```

The random numbers are seeded, so these should reproduce the files in
`results/05-forced50/`. The ten runs in `empfindlichkeit/` use the same
script with 20,000 players. The arguments are: players, output folder,
spread of skill, wins per tier, randomness in finding a game, how wrong the
system's knowledge of skill is (in rank points), name of the output file:

```
node --no-warnings sims/forced-run.ts 20000 out/forced/sens 250 20 30 0 basis
node --no-warnings sims/forced-run.ts 20000 out/forced/sens 250 20 30 100 wissen-100
```

`streuung-200` and `streuung-300` change the third number, `siege-15` and
`siege-25` the fourth, `suche-15`, `suche-60` and `suche-120` the fifth,
`wissen-50` and `wissen-100` the sixth.

### Files

- `src/sims/ranked/model.ts` — the model from episode 4, with the forced
  split added (`pickEven`).
- `sims/forced-check.ts` — plausibility checks.
- `sims/forced-run.ts` — the main run and the table made from it.
- `sims/forced-stats.ts` — the counters the runs share (blocks of 20
  games, the exact answer for a coin).
- `sims/forced-zusatz.ts` — tier by skill against tier by rank after
  1,000 games.
- `sims/forced-zusatz2.ts` — the best and worst win rates, and the smurfs.
- `sims/forced-clip.ts` — picks single players and games out of the runs;
  the pictures in the video are drawn from them
  (`node --no-warnings sims/forced-clip.ts results/05-forced50`). It also
  measures how often the teammates are weaker than the enemies.
- `results/05-forced50/` — the result files the video reads its numbers
  from.

### The output is in German

The words from episode 4 apply. New ones:

| German | Meaning |
|---|---|
| ausgleich | the forced system |
| auf dem Papier gleich / ohne Papier-Grenze | teams also equal by rank / without that limit |
| Wissen des Systems ungenau um | how wrong the system is about a player's skill, in rank points |
| Zufall bei der Suche | randomness in which ten players end up in one game |
| Siege je Liga | wins it takes to climb one tier |
| reine Muenze | coin flips only |
| Block | 20 games in a row |
| Faelle | cases |
| Steigung / Korrelation | slope / correlation of rank against skill |
| in der richtigen Liga | in the tier that fits the skill |
| zwei Ligen oder mehr daneben | two tiers or more off |
| Mitspieler minus Gegner | teammates minus enemies (real skill, in rank points) |
| einmal am echten Rang angekommen | reached the real rank at least once |
| Abstand zum echten Rang | how far the rank is from the real skill, in tiers |
| Startwert | random seed |
| Zusatz | additional run |
| beste / schlechteste Siegquote | best / worst win rate |

### What the model does not know

This is not a copy of any game's matchmaking, and nobody outside the
studios knows how far apart two tiers really are (see episode 4). The
forced system here is the one players describe: it knows your real skill
and balances every game with it. Players in the simulation don't tilt,
don't duo, don't dodge and don't play fewer games after a bad day. There
are no roles and no characters. Only wins and losses are counted.

League of Legends and VALORANT are trademarks of Riot Games, Inc. Overwatch
is a trademark of Blizzard Entertainment, Inc. This project is not made or
endorsed by Riot Games or Blizzard Entertainment.

## How this is made

The simulations are written from scratch for each video, with AI assistance.
I decide the question, the bet and what counts as a fair test.

## Reuse

You are welcome to read this code, run it, change it and tell me where it
breaks. It is not released under an open-source licence; please ask before
reusing it somewhere else.
