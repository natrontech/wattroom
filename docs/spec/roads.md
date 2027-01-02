# Spec: Roads

Part of the product spec. [docs/SPEC.md](../SPEC.md) indexes every section and says which values change without an ADR.

## Route rides (defaults — tune in alpha; ADR-0062)

| Parameter                    | Value                                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Import                       | a GPX or TCX file of at most **5 MB**, holding a route of **2–200 km**                                                                  |
| Sampling                     | resample every **10 m**; store every **20 m**                                                                                           |
| Elevation                    | a **200 m** rolling median, then a **120 m** moving average                                                                             |
| Stored grade                 | **−15 … +20 %**                                                                                                                         |
| Felt grade                   | difficulty × grade, **× 0.5** again on descents; clamped to **−5 … +15 %**; slewed at most **1 %/s**                                    |
| Difficulty                   | **50 %**; **100 %** under Advanced                                                                                                      |
| Entering a road              | **0 %** for **500 ms** on entering SIM from ERG, then the road |
| Look-ahead                   | the felt grade is read **1 s** ahead of the rider, at the dot's speed                                                                   |
| One gear on a road           | ERG-by-road instead of SIM: FTP × clamp(**0.60** + **0.03** × the road's grade %, **0.50**, **0.90**), and **0.50** on descents steeper than **−2 %**; ± bias |
| Grade written to the trainer | `MinTrainerGrade` **−10 %** … `MaxTrainerGrade` **+15 %**, both in `protocol/limits.go`, one range for every trainer, inside the −10 … +16 % Wahoo publishes for the Kickr Core 2 (the gen-1 Core's page gives +16 % and no floor). At −10 % a brake-only Core simulating 75 kg or more (the Wahoo app's default rider) has nothing left to brake at the 67 km/h of 53×11 at 110 rpm, the fastest flywheel a real gear turns, so the floor cuts no descent it renders |
| Reference rider              | **75 kg** rider + **8 kg** bike at **225 W**                                                                                            |
| Pace model                   | Martin et al. 1998, stepped once a second in **4** substeps (`$lib/road/pace.ts` and its Go twin `internal/road`, held to **0.1 %** by shared golden vectors): Crr **0.004**, ρ **1.225 kg/m³**, drivetrain η **0.97**, CdA **0.32 m²** |
| The trainer's road           | FTMS 0x11 carries the pace model's own road (`SIM_DEFAULTS`): Crr **0.004** and Cw = ρ × CdA = **0.39 kg/m**. FTMS's Cw is FE-C's: the trainer's drag is ½ × Cw × (v + wind)², the pace model's own at the same speed. FTMS carries no mass: the trainer simulates the one its maker's app gave it, and WattRoom never writes one. WattRoom never sends 0x12, the wheel circumference: on a Kickr it moves only the speed and distance reported |
| Riding on a road             | virtual speed above **0.5 m/s** — presence, auto-pause, auto-end and the recording rule read this                                        |
| Corners                      | a bend of radius r is taken at √(**0.6 g** × r), a 31° lean, and the pace brakes at **4 m/s²** to meet it; there is no brake control     |
| A sample on a road           | its place runs forward from 0 to the route's length, at most **30 m** a second; a reading that lands late carries it on by the seconds it missed, at most **2** at once, so **60 m** from one sample to the next; its height stays within **−500 … 9,000 m** (the .fit's own floor) |
| A road on a workout          | the reader's cut (A route's place), at most **48 KiB** packed                                                                            |
| Leg                          | at most **6 h**                                                                                                                         |

At the default difficulty a −6 % descent feels −1.5 %. A route ride is unscored;
distance and descent pay nothing, and a scored workout on a road pays like any
scored workout (ADR-0062's table).

The trainer's rows come from published sources and the #10 Kickr Core's own
samples (RESEARCH.md §11, "The road and gears numbers"; #3351, ADR-0088), and
`simulated-road.test.ts` and `ftms.test.ts` pin them. A rider's report that
contradicts one amends it here.

**Climbs** (the Garmin Edge 1050 manual's rule, fetched 2026-09-26):

- a climb is at least **500 m** long, averages at least **3 %**, and scores
  (length in m × average %) at least **1,500**;
- its class by score: **IV** above 8,000, **III** above 16,000, **II** above
  32,000, **I** above 64,000, **HC** above 80,000 — always in Roman numerals;
- a dip that loses less than **20 m** and is back over the top within
  **300 m** does not end a climb;
- a road keeps its hardest **32** climbs;
- the climb card opens by itself for class **IV** and harder, on a free or
  route ride; on a workout or a session its chip offers it instead ([#3645](https://github.com/natrontech/wattroom/issues/3645));
- a climb's cues (`climb`, `summit`) play only where the trainer rides the
  grade: a free ride, or a workout's SIM road block. An ERG block rides its
  watts, and the road is scenery ([#4426](https://github.com/natrontech/wattroom/issues/4426)).

**Climb repeats** (#3193, decided 2026-09-28) — a way into the free ride on a
road, not a mode:

- up the road the way it climbs more, then back down it, turning at each end
  by itself; never offered on a loop;
- SIM only, since Hells500's virtual rules ban ERG: Watts ends them; any
  difficulty counts;
- the descent is ridden on the same road at **0 %** felt, reached through the
  felt grade's slew;
- the metres climbed read against Everest (Road stats, below), and the ride
  saves as `free` with its laps;
- never named after the registered mark "Everesting";
- riding together, the crew climbs as one: Everest together in a session
  (Road stats, below).

## The Routes view (defaults — tune in alpha; #3692)

Three filters on Routes, each an "at most"; one left on its name is no bound.
`$lib/road/route-filter.ts` holds them.

| Filter       | Values                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Distance     | up to **20**, **50**, **100 km**                                                                                        |
| Climbing     | up to **250**, **500**, **1,000 m**                                                                                     |
| At your pace | up to **1**, **2**, **3 h**: the road ridden as its road workout at the rider's FTP and weight; shown only with both set |

## Scouting a route (defaults — tune in alpha)

**Scout it**, on a route's page, in the free ride's road card and after an
import: the route's world and map with no trainer and nobody riding, to see
where it goes and put it right. Nothing is recorded and nobody is told. Any
road can be scouted; only your own route whose place is stored can be edited.

| Parameter         | Value                                                                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rolls at          | **30**, **60** or **120 km/h**; the arrow keys step **50 m**                                                                                                                 |
| Edits             | start here, finish here, cut a stretch out, even out its heights; each undone one at a time                                                                                  |
| A cut             | closes only where the road comes back to within **40 m** of where it left, its two ends slid up to **150 m** each to find that; two cuts that meet, as one                   |
| Where a cut joins | the bend is eased over **25 m**, the heights over **60 m**                                                                                                                   |
| Least left        | **2 km**, as for any route                                                                                                                                                   |
| Spots to check    | a way there and back of **60–1,500 m** both ways together, passes within **15 m**; a grade of **+18 %** or **−14 %** and over, with the **7 %** flank within **120 m** of it |
| Saved as          | a new route, under its own name. The old one stays with its rides. An edited Strava file stays its owner's alone                                                             |

## A route's place (ADR-0063)

Privacy rules, not alpha defaults: loosening any of these takes an ADR.

| Parameter                     | Value                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| Privacy zone                  | a circle of **200–1,600 m**, about a fixed random offset from the point it hides                |
| Default                       | **1,000 m** hidden at both ends of every route                                                  |
| km-0 anchor                   | at least **1,000 m** outside every zone                                                         |
| What stands along a route     | to its owner only; nothing within **1,000 m** of the zoom-**15** map square each end lies in, for the owner too, because a ride's picture is shown to others ([world.md](world.md) "Real scenery") |
| A crew's corridor             | at most **±1,000 m**, stopping at the anchor; tiles withheld within max(anchor distance, **1,000 m**) of the true ends and of any zone |
| An effort near a private end  | within **1,000 m** of the ride's ends: marked at save                                           |
| An effort near a zone         | within **1,000 m** of any zone: hidden at read time                                             |
| A crew member's cached copy   | IndexedDB, expires after **7 days**, capped at **50 MB**                                        |
| The rider's own Strava upload  | the route's coordinates between its hidden ends, on every lap, unless the rider turned **Show my route's map on Strava** off (on by default): their own route, never one from Strava, another rider's or one of WattRoom's invented roads (decided by Jan, 2026-12-31) |
| Generated name                | `Road · 52.9 km · 1,312 m` — distance and climbing — until the geo pack can name places outside every zone |

## The closing card on a road ([#4516](https://github.com/natrontech/wattroom/issues/4516), decided 2026-11-11)

A ride that placed a second on a road ends on the same closing card as any
ride, with one more panel, **the road**. Privacy rules, like A route's place
above:

- **Beside the power trace, never instead of it.** The trace is how hard it
  was second by second on every ride, and one card for every ride (#1531)
  keeps it. The road panel is the slot the grid reserved for it (#3141).
- **The profile, never the map.** The panel draws the ride's own metres and
  heights — the Skyline the ride's page draws (#3639) — with the zone ridden
  over each stretch under it. The sealed map stays behind its owner's own
  open (ADR-0063), on a ride alone and in a session alike: the card shows
  nothing of the road the rider has not already seen of it.
- **The stretch** reads `km a–b · n m` on one lap down the road, and the
  length ridden with "laps and all" otherwise.
- **The climbs**: each classed climb (Climbs, above) the ride went up from its
  foot to its summit, by class, length and gain. A ride alone in Grade adds
  its time, foot to summit, read between seconds as the server times it, and
  a PR flag where the route's own climb bests (#3033) name this ride. A
  session on a road — a bunch ride, a game, a race, whose results are a panel
  of their own — and Watts (ERG by the road) carry no individual time (Road
  times, ADR-0074); a home road keeps no bests, so it flags none.
- **Nothing on it is kept** (ADR-0058): the panel is drawn from what the card
  already holds, and the card is the rider's own.

## Road segments and ghosts (defaults — tune in alpha; ADR-0082)

| Parameter         | Value                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Match             | the matched runs cover every stroke span in order and direction, within **20 m** of the segment's ends, length within **±2 %**   |
| Top half          | only on climbs of at least **2 km**                                                                                              |
| Snapshot          | the same version while the strokes resolve, or the polyline re-matches within a Fréchet distance of **10 m** and **±1 %** length |
| Private distance  | **1,000 m** from the ride's own ends and from every zone (A route's place)                                                       |
| The line          | a point every **10 m** at **0.1 s**; kept for **90 days**, plus the all-time best                                                |
| Ghosts            | at most **3** at once                                                                                                            |
| Split calls       | the gap to your ghost at **25 %**, **50 %** and **75 %** of the road and **500 m** from its end; the last dropped under **2 km** (#3246) |
| Visible to others | only efforts that pass `board_ok` (Road times)                                                                                   |
| A board           | only on climbs of at least **5 %** and **3 min** (ADR-0083)                                  |
| Board entries     | the top **10** per Category and stretch, over a rolling **90 days**, each rider's best only; opt-in, unnamed (ADR-0083) |
| Board privacy     | no effort whose segment lies within **1,000 m** of its rider's zones or ends, checked when read                                 |
| Board token       | valid **7 days**: an HMAC of the effort id and the ISO week                                                                      |

## Road times (ADR-0074 — defaults, tune in alpha)

A road time is the server's replay of the rider's watts on the map's profile,
never the metres a client sent, and an imported file never sets one.

| Rule                          | Value                                                                                   |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| Shelter                       | an effort whose mean shelter exceeds **5 %** is untimeable; any tow makes the ride untimeable |
| `board_ok`: account           | at least **14 days** old, with at least **5** saved rides                               |
| `board_ok`: weight            | set at least **7 days** before the ride, and not dropped by more than **2 kg** since     |
| `board_ok`: plausibility      | no more than **110 %** of the rider's own **90-day** best at that duration              |
| `board_ok`: provenance        | recorded by WattRoom and saved fresh; never imported, never Strava-origin               |
| Crew climb times              | this week only, Monday reset, bracketed by Category D–A; fastest and most ascents       |

## Road stats and collections (defaults — tune in alpha; #3123)

What a rider's road riding adds up to. Location-derived stats are the rider's
own (ADR-0063, ADR-0074); a crew gets cooperative sums, such as Everest
together. Nothing here is ranked.

| Parameter          | Value                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| Map matching       | ways within **12 m**, covering at least **60 %** of a way's nodes                                     |
| Mark search radius | passes **0 m**, water **60 m**, cafés **80 m**, villages **400 m**, peaks **3 km**                    |
| Climb identity     | a climb is ADR-0082's, matched on stroke spans (Road segments and ghosts, above)                      |
| VAM                | shown only when the average grade is at least **5 %** and the climb takes at least **3 min**          |
| PB highlight       | needs at least **35 m** of gain; at most **3** highlights per ride                                    |
| Col stamp          | passing within **50 m** of the pass node, with at least **50 m** of gain over the last **2 km**       |
| Explorer tiles     | zoom **14**; a straight segment longer than **500 m** ticks nothing                                   |
| Everest            | **8,849 m** (the 2020 survey), everywhere in the app; the ladder **8,849 / 50,000 / 100,000 m**       |
| Everest together   | **8,849** rider-metres per UTC month                                                                  |
| Everest together in a session | a Ride together sums the metres its riders climb on their own roads while on it, against **8,849 m**, live; each rider's own count from the first sample on the session, at most **6 m** a second (**30 m/s** up the stored **+20 %**); the hub sends the sum, never a rider's share (#3193) |
| Eddington number   | in road km                                                                                            |
| Overpass           | at most **100** requests and **10 MB** a day                                                          |
| Famous-climbs shelf | about **12**, fixed                                                                                  |
