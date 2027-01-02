# Spec: Workouts

Part of the product spec. [docs/SPEC.md](../SPEC.md) indexes every section and says which values change without an ADR.

## Workout JSON (draft — M1 finalizes)

**HR bands (#67 flavour 1, shipped)**: `steady` steps may carry `hrLow`/`hrHigh`
in raw bpm ("stay under 145" is `{ "hrHigh": 145 }`). Raw bpm on purpose —
these are personal workouts; %LTHR is the upgrade path if shared HR workouts
ever want it. Display-only and **never scored** (ADR-0008: no HR-derived
competition — no execution, no medals, no ranking). Bounds 60–220 bpm.
Closed-loop HR ERG is **HR hold**, below.

**HR hold (#67 flavour 2; defaults — tune in alpha, every number a
proposal with its source)**: a `steady` step with an HR band may set
`"hrHold": true`. The rider's own client then moves the ERG watts to keep heart
rate in the band, inside the one trainer-actuation module (#3049). The hub and
the protocol do not change.

- **Validation**: a hold needs `hrLow` and/or `hrHigh`, and one without either
  is refused. A ceiling alone (`hrHigh`) is a cap: the controller only ever
  lowers the watts from `target`, never raises them past it.
- **Start and window**: it starts at the step's `target`, biased, and never
  leaves **±10 % FTP** around it. That is half of Z2's width (56–75 %, Power
  zones below), so a hold on an endurance step stays in or beside Z2.
- **Interval**: one adjustment every **60 s**. This is the top of #67's 30–60 s
  range, because heart rate lags effort by 30 s to 2 min (#67). It is also three
  time constants of the simulated strap (τ **20 s**,
  `web/src/lib/ble/simulated-sensor.ts`), after which a first-order lag has
  covered 95 % of a step.
- **Step**: at most **2 % FTP** per adjustment. Crossing from the target to the
  window's edge takes five adjustments, five minutes, so one lagging reading
  cannot swing the ride.
- **Smoothing**: heart rate averaged over the last **10 s**. That is half the
  strap model's τ: it adds little lag and removes the beat-to-beat jitter the
  model carries (±1 bpm).
- **Freshness**: a reading older than **3 s** is lost, the dashboard's own
  signal-lost rule (`SIGNAL_LOST_MS`, #37). A reading outside **60–220 bpm**
  (the band's bounds above) is implausible. Either way the controller holds the
  current watts and never raises them, and the dashboard shows it as
  persistent status, never a toast.
- **CI bounds**, on the simulated strap: the hold settles inside the band
  within **10 min** (ten adjustments) of the step starting. After that it
  oscillates by at most **±4 % FTP** (two steps), well inside the ±40 W a
  naive loop swings (#67). The strap gains a power-to-heart-rate response for
  this test; that gain belongs to the test, not to the product.
- **Never scored** (ADR-0008): a hold step carries no weight in execution and
  counts toward no sprint moment, medal or ranking.
- **Alone only**: a session refuses to start a workout that contains a hold
  step, and says why in one line.
- **Easier / Harder** move the bias by ±1 % during a hold, as in any ERG
  workout; the start point and the window move with the biased target
  (ADR-0084, #3328).

```jsonc
{ "type": "steady", "seconds": 3600, "target": 0.65, "hrHigh": 145, "hrHold": true }, // a MAF-style cap: never above 145 bpm, never above 65 % FTP
{ "type": "steady", "seconds": 2700, "target": 0.65, "hrLow": 130, "hrHigh": 140, "hrHold": true }, // hold 130–140 bpm, within 55–75 % FTP
```

**Cadence bands (#66, shipped)**: `steady` steps may carry `cadenceLow` and/or
`cadenceHigh` (rpm) — "under 60" is `{ "cadenceHigh": 60 }`, "over 100" is
`{ "cadenceLow": 100 }`. Every riding surface shows the band
on your cadence, coloured in or out of it at once; the execution score stays
power-based. **The cue (defaults — tune in alpha)**: after **10 s** out of the
band, or into a new block, an arrow and plucked strokes that speed up
(`cadence-faster`) or slow down (`cadence-slower`) say which way back, and
`cadence-good` says you are back. At
most once a **minute**: riders of other apps ask to turn theirs off. A trainer
that reports no cadence is never told off.

**Time on target**: the share of a ride's seconds inside the bands its blocks
asked for, cadence and heart rate each its own, counting only seconds a sensor
answered. It is shown to the rider alone, in the rail's details and on the
closing card, where a heart-rate ride leads with it. It is no score: it feeds
no execution, XP, medal or ranking (ADR-0008), and the saved ride does not keep
it.

Bounds 30–150 rpm; a `cadenceLow` at or under the spiral guard's 50 rpm trip
is refused at validation — a workout must not fight a safety feature.

```jsonc
{
  "name": "2x20 Sweet Spot",
  "author": "wattroom",
  "steps": [
    { "type": "warmup", "seconds": 600, "from": 0.4, "to": 0.7 }, // ramp, fractions of FTP
    { "type": "steady", "seconds": 1200, "target": 0.9 },
    {
      "type": "steady",
      "seconds": 360,
      "target": 0.85,
      "cadenceLow": 55,
      "cadenceHigh": 65,
    }, // torque block
    { "type": "steady", "seconds": 300, "target": 0.5 },
    {
      "type": "repeat",
      "times": 4,
      "steps": [
        { "type": "steady", "seconds": 30, "target": 1.2 },
        { "type": "steady", "seconds": 90, "target": 0.55 },
      ],
    },
    { "type": "cooldown", "seconds": 300, "from": 0.6, "to": 0.35 },
    { "type": "sprint", "seconds": 15 }, // armed sprint moment marker
  ],
}
```

Targets are fractions of FTP; absolute watts allowed via `"watts": 250` instead of `target`. A `road` step rides a stretch of road in SIM at its felt grade (ADR-0062); it is what a `freeride` step type was once promised as, and there is no `freeride` type. A `ramp` step (`from`/`to`, the editor's) is a mid-workout ramp between two fractions — the same shape as `warmup`/`cooldown`, interpolated per second and unscored like them (#1709). All three interpolate the same way: the block's first second is `from` and its last is one step short of `to`, because `to` is where the next block starts — a ramp is still ramping on its final second (#1394).

`repeat` steps nest: a set of sets expresses over-unders without writing every rep out. The engine has always flattened recursively; the type used to forbid it (#12).

A **road workout** carries its road by reference at the top level, and nothing
else: `"road": { "routeId": "…", "fromM": 0, "toM": 42000, "stepEndM": [ … ] }`
names the stored route, the stretch it rides (forward, within the route's
**200 km**), and where each block ends, in order along that stretch. A road
that carries heights or a shape is refused, because a copy could not be erased
with the route (#3051). Every read attaches the reader's cut of the road (A
route's place). A `road` step may set `fromM`, where on the road it starts;
absent is where the last one left off. It has no target and is unscored.

A workout may also carry top-level `"unscored": true`, which says its execution score is meaningless and stores the ride with `execution_scored = false` — no percentage on the ride, no `execution% × 50` XP bonus. Absent is scored. The **ramp test is the only workout that sets it**, and the editor never offers it: it is a property of a workout that measures the rider, not a setting (#1400).

**Before a harder block**: the last **3 s** of a block tick 3-2-1, and its clock
beats with each tick, when the next block starts at least **15 % of FTP** above
where this one ends, to the whole percent (default, tune in alpha). A block
shorter than **20 s** counts nothing in, so 15/15s stay quiet. Never into or out
of a sprint (its call is its own) or a road block, on a road whose blocks end
at metres, or on the ramp test; and no tick sounds while a sprint the coach
armed is on. Riding alone and in a session alike; a pause never says a second
twice. The ticks are sounds of their own (`lead-3` to `lead-1`), rising into
`harder` and softer than it: the start's clearer count stays a start's and a
sprint's.

**A new block** sounds `harder` when it asks more watts than the last and
`easier` when it asks fewer. The same watts, or a road block, which asks none,
is `split`. A sprint block has its gun, and what follows one is `easier`.

## The library

At least **50** workouts, from **20 min to 3 h**, at least three in every
length the time select offers and in every week of a plan. Each says the weeks
it is for: **base**, **build**, **peak**, **taper**, **recovery**, and a
recovery week holds nothing over Light.

A block carries a cadence only where it changes the workout: **55–65 rpm** on a
torque block, **70–80** on a seated climb, **85–95** at sweet spot and
threshold, **95–110** at VO₂ max, **100–120** on anaerobic efforts and on spin
drills. Recovery and endurance riding is at the cadence the rider likes.

Each has one **focus**: Recovery, Endurance, Tempo, Sweet spot, Threshold, VO₂
max, Anaerobic, **Cadence** or Heart rate. Cadence is for workouts where the
rpm is the work (torque, spin-ups, changing gear), never above **95 % of FTP**.
The editor offers the same bands as chips, with **95–110** called Quick. What
the studies say for and against low-cadence work is in
[RESEARCH.md](../RESEARCH.md) §24, and no copy promises more than they do.

Unfiltered, Workouts shows one row of each focus, spread from its shortest to
its longest, and **All** opens the rest. The session picker groups the library
by focus too. A workout's details list it **step by step** in the rider's own
watts, a repeat once with its count, and draw the cadence under the picture
when it asks for more than one.

**Ride with a crew** on a workout, and on a route others may ride, lists the
rider's crews: **Plan** opens that crew's schedule picker on it, **Start** its
session picker. Neither plans or starts anything by itself.

**Heart-rate workouts** hold a heart zone ([stats.md](stats.md)) instead of
watts (HR hold, above), written in bpm from the rider's own LTHR when they are
listed. Zone 1 is a ceiling, the rest a band. Without an LTHR there are none:
Workouts says so in one line that leads to the profile. They ride alone, so a
session's picker does not list them. A saved copy keeps the bpm of the day it
was made; a planned one is written from the LTHR of the day it is ridden.

## Effort (defaults — tune in alpha)

How hard a workout is, **1 to 5**, read off its steps, so your own and an
imported one are rated as the library is. Every place that lists workouts shows
it as five steps and a word.

`score = 100 × Σ hours × min(share of FTP, 1.4)⁵`

| Level | Word      | Score from |
| ----- | --------- | ---------- |
| 1     | Easy      | 0          |
| 2     | Light     | 8          |
| 3     | Moderate  | 25         |
| 4     | Hard      | 43         |
| 5     | Very hard | 75         |

Planned Load ([stats.md](stats.md)) stands beside it in a workout's details and
says what the ride costs; it squares the intensity, which ranks three easy
hours over twice as hard as five 3-minute efforts at 115 %. The 5th power, the
cap (a sprint counts at it) and the edges are our own choice, set so the
library ranks as a coach would rank it; no study stands behind the numbers. A
workout with a `road` step has no watts to read and is not rated.
`$lib/workout/effort.ts` holds them.

## Finding a workout by time (defaults — tune in alpha)

One select beside the search, on Workouts and in the session picker: **Any
time**, up to **30 min**, **45 min**, **1 h**, **90 min**, **2 h**. An "at most", as the Routes
view's chips are ([roads.md](roads.md)), on the workout's length to the nearest
minute. On Workouts the curated list then runs longest first, so the workout
that fills the time leads. A route ride has no length of its own and shows
under Any time alone. The choice is not kept, except that Back to Workouts and
a reload find its search, focus, effort, week and time as they were.
`$lib/workout/search.ts` holds the times.

## Your plan

A rider's **plan** is their own workouts on days (#4615): a workout of the
shelf or the library on a date, seen by them alone and mailed to nobody. A crew's planned sessions
are the crew's **schedule**, which mails the crew; the plan never does.

- A plan is a **day**, the rider's own calendar date, with no time and no zone.
- Planned **between today and three months out**, at most **100** ahead at
  once: the crew schedule's bounds (crew.md), so the two plans agree on how
  far ahead a rider thinks. The server allows a day either side of its own,
  since the rider's date may be a zone ahead or behind.
- A plan names a shelf workout, and deleting that unplans it, or a library one
  by its id, with the name and minutes of the day it was planned. A library
  workout is planned without a copy on the shelf, and so is the ramp test.
- Home leads with **today's ride** when one is planned: its name, its minutes,
  its blocks as a picture and the page's one filled button, unless a crew
  session is running: then joining it leads. With neither, Home leads with
  the ride doors.
- A planned ride is **done** when a ride of that workout started that day, by
  the rider's clock. A ride names its workout and holds no link to it, so it
  is matched by the workout's name, never by a title the rider gave the ride,
  and one ride does one plan. Home then says it is ridden and opens the ride;
  _Ride it again_ is a quiet button.
- Home's _This week_ lists the planned rides from tomorrow on among the
  crews' sessions, one list in the order they are ridden, each day's after
  what has a time.
- Workouts shows **your week**, today and six days on. The **Plan** page shows
  whole weeks, Monday to Sunday: this one, then as far as a ride may be
  planned. Days gone by with nothing planned are left out. A workout is planned
  from its menu or from a free day, moved, and unplanned with an undo.
  One from before yesterday asks first: that day cannot be planned again.
- On a free day with no training plan running, today's row names one workout for
  the day's suggestion ([stats.md](stats.md)), one press to add.
- When the suggestion asks for less than what is planned today, an **easier
  ride** is offered beside it, on Plan and on Home: on a day to recover for
  anything from Moderate up, on an easy day from Hard up. One press swaps it,
  with an undo; the planned ride's own button stays. It never swaps by itself.
- A coach the rider let plan writes it with the plan tools of
  [coach.md](coach.md) and reads it in `get_schedule`'s `plan`. What it plans
  reads **from Claude** (its app's name) in your week. A workout on a road
  reaches the coach as `Route ride`.

## Training plans

A **training plan** is a goal and the weeks to it: library workouts in the order
a week rides them, written by hand in `web/src/lib/workout/training.ts`. Nothing
generates one and none rewrites itself. The research, and what has none, is in
[RESEARCH.md](../RESEARCH.md) §25.

| Plan | Weeks | Rides a week | For |
| --- | --- | --- | --- |
| Back on the Bike | 4 | 3 | the first winter indoors, or after a break |
| Build Your Base | 6 | 3 | three steady hours |
| Raise Your FTP | 6 | 3 | more watts for an hour, a ramp test before and after |
| VO₂ Block | 4 | 3 | a higher ceiling |
| Climb a Long Pass | 8 | 3 | an hour uphill at one power |
| Long Day Out | 8 | 3 | a gran fondo or a long tour |
| Race Ready | 6 | 4 | attacks and a sprint |
| Smoother Legs | 5 | 3 | any cadence from 55 to 110 rpm |

Every plan keeps these, and `training.test.ts` holds them to it:

- The same number of rides each week.
- At most **two hard rides** a week (effort Hard or Very hard), in none of the
  recovery weeks. Anything from Moderate up is marked for the phase it is in.
- An easy week **at least every fourth**.
- A week's Load grows by **a third at most** over the last week of work, once
  that one is over **100**: from almost nothing a week may double.

The rest:

- A rider follows **one plan at a time**. It starts on a **Monday**, this one
  only when today is it, or one of the three after, on the weekdays the rider
  picks. Starting puts all its rides on their days, or none.
- Every target follows the rider's FTP on the day it is ridden, so a ramp test in
  week 1 sets the weeks after it.
- A ride of it moves, swaps or is unplanned like any other, and the plan counts
  what is left in it. A missed ride stays missed: nothing is pushed back.
- **Progress** is the rides ridden on their day, and for each week the share of
  its Load. The FTP of the day it started stands beside today's once they differ.
- Stopping takes out the rides from today on. What was ridden stays.
- Once over, its card stays for two weeks, then leaves.
- **Fit** sets the plan's biggest week beside the rider's usual one (Fitness × 7):
  over **1.5** times it is _more than you ride now_, under **0.8** _less_, else it
  _fits_, and those that fit are listed first. Hidden through the cold start. It
  never stops anyone from starting one.
