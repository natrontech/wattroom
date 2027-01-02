# Spec: Riding

Part of the product spec. [docs/SPEC.md](../SPEC.md) indexes every section and says which values change without an ADR.

## Ride guards

Numbers moved here from code after being ridden (#46). The cadence path was validated on a
Kickr Core on 2026-08-29: deliberate grind tripped the guard at 37 rpm under a held target,
the target released for 9.6 s (one tick under the 10 s window), and re-engaged at 158 W
once cadence recovered to 82 rpm. No false trips across any prior hardware session.

**Auto-pause** — the rider stopped, so their targets stop (clock does not rewind):

| Parameter                         | Value                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------- |
| Stopped = cadence below           | 5 rpm                                                                         |
| …AND power below                  | 20 W (cadence alone unsafe — some trainers report none)                       |
| Pause after                       | 3 s stopped                                                                   |
| Resume countdown                  | 3 s (resuming must not be a jump-scare)                                       |
| Stopped this long → the ride ends | 10 min paused (default — tune in alpha), solo ride and ramp test only (#2622) |

**A trainer that is gone** pauses a workout ridden alone, your own in a voice channel and
the ramp test included. Disconnected, or connected and silent, it is gone after **4 s** without
a sample, one more than the record bridges, so the clock does not run through a stretch nothing
records. The target is released, and the ride goes on when
the trainer is back and the rider pedals, after the same 3 s. It ends itself after the same
10 min. In a session the clock is everyone's and runs on.

**Pause** (#3217): a rider alone can pause from the phone remote. It stops the ride
clock, the score and the recorder's workout second, and releases the trainer target to
the flat road above, like an auto-pause that pedalling does not end. Resume counts back
in for 3 s and continues where the ride stopped. A paused ride ends itself after the same
10 min. A session is never paused by one rider: the remote shows Pause and Resume on a solo
ride only, and never on a ramp test: a rest would spoil the FTP it measures.

A solo ride that ends itself this way drops its trailing stopped run before it is saved or
exported: the rider had gone, and those seconds are not in its duration, normalised power or
`.fit`. A session is its coach's to end, so this never ends one.

**Spiral-of-death guard** — ERG piles on resistance as cadence dies; the guard breaks the loop:

| Parameter                    | Value                                           |
| ---------------------------- | ----------------------------------------------- |
| Trip: cadence below          | 50 rpm while an ERG target is held              |
| …for                         | 5 consecutive seconds                           |
| Fallback (no cadence source) | power below 50 % of target, same 5 s            |
| Release duration             | 10 s of no target, then re-engage automatically |

The power-collapse fallback is unit-tested but has never run on hardware: every trainer on
the team reports cadence (ADR-0007), so the cadence branch always wins. It stays for any
future trainer that reports none.

**No target is a flat road** (#2658): a release, auto-pause, and a voice channel with no session
running (before it, its count-in, between sessions) put the trainer in slope at 0 %, never
ERG 0 W — zero in ERG is a freewheel, and a
rider pedalling through a release felt nothing under their legs. Stop and leaving still write
ERG 0 W: nobody is riding the trainer then.

## Virtual gears (defaults — tune in alpha; ADR-0084)

When the ride is in SIM (a road, a race, the free ride's grade, a sprint slope), the rider shifts virtual gears with one pair of controls, **Easier** and **Harder**. A virtual gear multiplies whatever real gear is on the bike.

Every number below is a **default**, to be tuned in alpha from riders' reports, unless it is marked _physics_ (not tunable) or _rule_ (a hard constraint from ADR-0084). What the trainer does with them comes from published sources and the #10 Kickr Core's own samples (RESEARCH.md §11, "The road and gears numbers"; #3351, ADR-0088).

**The gear table**

- **Gears (default).** 24 gears, geometric from ratio **0.72** to **5.30**, one step = (5.30/0.72)^(1/23) ≈ **9.07 %**. The code computes the ratios; the display rounds them to 0.72 0.79 0.86 0.93 1.02 1.11 1.21 1.32 1.44 1.57 1.72 1.87 2.04 2.23 2.43 2.65 2.89 3.15 3.43 3.75 4.09 4.46 4.86 5.30.
- **Start (default).** Every ride starts at k = **1**, the rider's real gear and today's resistance. A Cog on 34×14 is gear 15.
- **A shift (default).** It goes to the table neighbour of the gear shown, so from a real ratio between two table gears the first step is between half a step and one and a half (**4.4–13.6 %**). With no real ratio known, k steps by **×1.0907**, bounded to **0.30 … 2.2**, and the gear shows as **±n**.

**Real gears**

- **Real ratio (default).** The median of trainer speed ÷ (cadence × **2.096 m**, a 700×23c wheel) over the last **9** samples at **60–110 rpm**.
  - A real shift is when that median sits **≥ 5 %** from the current ratio on **3** consecutive samples. k stays, and the gear shown re-anchors.
  - In the lab: no false re-labels in 10 h at 2.4 % per-sample noise or over the #10 Kickr Core's own samples, and a 42×14 → 42×17 move re-labels within 7 s.
  - The window is 9 by the hardware checklist's rule (P1: over 2 % per-sample noise, 9 samples), since the #10 Kickr Core's noise is **2.4 %**. Its cadence is estimated from the flywheel, and it lags after a sprint.
  - A Kickr reports speed at the circumference an app sent it with 0x12, and WattRoom sends none. A road wheel another app set (700×23–32c, 2096–2155 mm) reads within 3 % of the teeth ratio.
  - If the ratio moves with grade (a trainer that reports modelled speed), detection is off and the gear shows as ±n.
- **Who reads the trainer's speed (rule).** Only the drivetrain does. The dot, timing and the bike computer's speed never do.

**What goes to the trainer**

- **The transform (physics).** k = virtual ratio ÷ real ratio.
  - sin θ' = k · (m/m_t) · sin θ_felt
  - Crr' · cos θ' = k · (m/m_t) · Crr · cos θ_felt
  - Cw' = k³ · Cw · (1 − shelter)
  - wind' = wind ÷ k

  The base values are the trainer's road from "Route rides": Crr **0.004** and Cw **0.39 kg/m**, ρ·CdA. m/m_t is **1**: FTMS carries no mass, and a Kickr simulates the weight its maker's app gave it, so m_t is no constant WattRoom can know. #3332 closed on that: SIM does not scale by the rider's weight.

- **Input (rule).** A road's grade goes through the route-rides felt rule (#3020). A slope the rider set by hand (the free ride) and a sprint slope are felt as given.
- **Shelter (rule).** Cw carries (1 − shelter) only while "Feel the draft" is on (ADR-0077). The dot always gets the hub's shelter.
- **Write range (default + rule).** The grade written stays within **MinTrainerGrade (−10 %, the Kickr Core 2's published floor)** … **MaxTrainerGrade (+15 %, #3020)**. Both live in protocol/limits.go and are the same for every trainer. A Cw above **2.55 kg/m** (the UINT8 field) folds into grade at the last flywheel speed: its excess force, ½ × (Cw − 2.55) × v², over the reference rider's **83 kg**.
- **At the limit (default).** After **3 s** clamped, one persistent status line shows. It goes after **3 s** clear.
  - "Your trainer is at its limit in this gear — shift easier."
  - At the ceiling with a cassette: "Your trainer is at its limit in this gear — shift easier, or move your chain to a smaller cog."
- **Writes (rule).**
  - A shift writes one FTMS 0x11 at once, through the trainer queue, where a newer write supersedes a queued one.
  - A shift carries the current shelter. It is exempt from the felt-grade slew (1 %/s) and from the drafting Cw spacing.
  - A shift never changes mode, and nothing is written between the old gear and the new one.
  - Terrain writes happen when the composed bytes change.
  - Entering SIM from ERG writes 0 % for **500 ms** first. That is the only write that is not the target road. A shift inside it moves k only, and the timed write reads the gear when it fires.
  - A reconnect re-issues the current state, recomputed, wherever the rider rides. Nothing is written while the link is down.
  - A write the trainer did not take, a target or a road, is written again after **1 s**, then **2 s**, then every **5 s** (`reattach.ts`'s waits), while it is still what the ride wants on the same trainer. A newer write, Stop or another screen taking the trainer ends it.
  - When the trainer takes control away (Machine Status 0xFF) or refuses a target or road for want of it (0x05), the driver asks for control once and writes the latest one again. Not after the rider lets go of the trainer, and a screen whose trainer another of the rider's screens took over does not write its own target again.
  - An attempt to connect that has no answer after **20 s** (`ATTEMPT_MS`) is given up and the next wait begins, for the trainer and the sensors. Pairing by hand then fails and says so.
  - Pairing again mid-ride on the same unit keeps the link: the trainer paired before lets go without a 0 W and without hanging up, and the ride's target is written through the new one. If pairing again fails, the one before goes on reconnecting. On another unit, the one before gets 0 W and is hung up.
  - WattRoom never sends a pulse (ADR-0084 defines one).

**The shifter (default)**

- Debounce: **40 ms** per input source.
- Rate: at most one shift per **100 ms**. Up to **3** more presses queue, and opposite presses cancel out.
- Hold: a held control repeats after **400 ms**, then every **200 ms**.
- Ends: nothing moves, and one `off` click plays per press. A held repeat plays none.
- A source that disconnects releases whatever it held. A window that loses focus releases every held key.
- There is no auto-shift, no countdown and no easing between gears (rule).

**Controls and feedback**

- **Easier / Harder (rule: Jan, 2026-09-28).**
  - In SIM: a gear.
  - In an ERG workout: bias **±1 %**, within **0.8–1.2** (#795).
  - In the free ride's watts mode: **±10 W**.
  - Anywhere else: disabled, with a one-line hint.
- **Grade mode (default; amends ADR-0059).** The grade pair (**0.5 %** steps, as today) and Easier / Harder sit in slot 1's control row, each `btn-lg`; the number the grade pair moves is slot 1's trainer chip, and the gear has one home, the RIDE page (TARGETS D17; #3669 settled the earlier "gear between them"). On a road the pair is Easier / Harder only.
- **Announce (default).**
  - `shift-up` and `shift-down` on the cues bus: one click of a real shifter, brighter for harder.
  - The gear field reads "Gear 15", or "+3" when no real ratio is known, counted from "±0" where the ride started.
  - It is neon, never the watt accent, and never glows. It pulses once on a change, not at all under `prefers-reduced-motion`, and is aria-live polite.
- **Keys (default).**
  - Harder: `.` `+` `=` Numpad+. Easier: `,` `-` Numpad−. PgUp / PgDn are Harder / Easier.
  - No soundboard pad takes `.` `,` `+` `-` or `=` (rule, #3333): binding one is refused with "+ shifts gears while you ride. Pick another key." A pad bound to one before gears keeps it and fires on it outside a ride.
  - Ride keys (#3216): **1-4** camera (Chase, Heli, Side, Steady; in the world only), **H** clean view (3 s power, the road line where the trainer rides the grade, and the horizon; per device; the status stays while the trainer signal is lost), **M** the computer's MAP page (a hint where there is no road) and **O** snap (a hint until it exists), **?** the key sheet. A session's and a free ride's surface take only the keys of its bar's view controls: **M**, **V**, and **1-4** and **O** while the world draws (2026-11: Camera and Photo are in those bars). Never Space, arrows or a key a soundboard pad is bound to; not while typing.
  - No modifier key. `event.repeat` is ignored, because the shifter does the repeating. Keydown and keyup are press and release.
- **The ride narrator (default, #3213; WCAG 4.1.3).** An sr-only `role=status` region says a block change, a climb opening (class, length, average grade), "N km to the top" at each whole kilometre left, and the summit, at most one line per **5 s**; a newer line replaces a waiting one. `role=alert` says the trainer signal lost (back is a polite line) and the **S** key: "km 12.4 of 51.7, 5.8 %, 6.0 km to the top, 258 W, zone 3" (on a road; not while typing, not with a modifier, and not when a soundboard pad is bound to S). Climbs are named by class; a climb's name waits for the privacy rule on place names (ADR-0063).
- **Phone (default).** Taps only, as a full-width pair. Each tap is answered with the gear, and whether it is at an end.
- **OpenBikeControl (default, #3335).** A "Shifter" card beside the sensors pairs a controller over Web Bluetooth. Shift Up and Increase Difficulty are Harder, Shift Down and Decrease Difficulty are Easier, held like a key (one press when a button sends both). Camera View steps through 1-4; HUD Toggle, Map Toggle and Screenshot are H, M and O; Left and Right turn the computer's pages, and so do Up and Down, and Steer Left and Right (the road holds your line). Select is the tap on the ride rail, its second row open or shut; Back shuts it and brings the computer home to RIDE. Menu moves the view switch to its next segment, as a tap there would: 3D, Flat, Map, Lounge, each only while the switch offers it, and round again (#4532: BikeControl's Zwift Click V2 sends these from its arrows, A, B and Y). A navigation ID sent in the same message as a shift is that button's fallback for an app that cannot shift, and runs nothing. Push to Talk, Home, Lap and the emotes are not answered. WattRoom sends the controller exactly these IDs as App Information, without Gear Set: a gear moves to its table neighbour only. OBC has no field for an app's display name: BikeControl names the app by the trainer app its rider picked, so WattRoom shows as "OpenBikeControl Compatible" until BikeControl lists it. The Controllers settings list each answered action with what it runs and the Click V2 button BikeControl puts it on, built from the same table; a press lights its row (#4547). Putting an action on another button is BikeControl's job: WattRoom has no remapping. A shift buzzes once, an end twice (the warning pattern). A lost link lets go of every held button.
- **OpenBikeControl over the network (default in the desktop app, #3336, #3349).** In the desktop shell, a "Network shifter" card connects to the first `_openbikecontrol._tcp` service the shell finds over mDNS (BikeControl on the same computer, MDNS.md): the same buttons, App Information, haptics and lost-link rule as over Bluetooth, with its own `obc-net` switch. A TCP read is cut into whole messages, shortest first, so a release glued to the next message still lets go. With no service found the card says to open BikeControl and turn on its network mode; with macOS's Local Network refused it says where to allow it. The socket reconnects as a lost Bluetooth link does. In a browser the card is hidden (a page can neither browse mDNS nor open a socket); the Controllers page says the desktop app pairs BikeControl this way. Proven by the desktop smoke's mock controller, written from the published spec (#3348, ADR-0088).
- **The trainer grant moves (default).** When another of the rider's screens takes the trainer, k restarts at 1 with a cue and "Gear back to your real gear". A reconnect keeps k.

**What the gear never touches (rule)**

- Reported watts are never multiplied by k.
- The pace model, timing, XP and the tick take no gear.
- The gear stays on the rider's device and is not stored with the ride.

**Fallbacks**

- **ERG-by-gear (default; only for a trainer without usable SIM).**
  - Target = (felt road force at speed k·v) × k·v, where v is the trainer's own speed.
  - Floor **50 W**. Never ERG 0 W (#2658).
  - Ceiling: the trainer's Supported Power Range (0x2AD8).
- **Don't make me shift (default).** The singleSpeed setting, renamed. Wherever SIM would put the rider on a slope, ERG-by-road holds FTP × clamp(0.60 + 0.03 × grade %, 0.50, 0.90), ± bias (#3025). Rides on it are stored but untimeable (rule: Jan, 2026-09-28; ADR-0074's who-chose-the-watts rule, since WattRoom chose the watts). A rider who had it on before gears keeps it, and the free ride says "Virtual gears are here: pick Grade to shift." once per device (#3333).

## The bike computer (defaults — tune in alpha; ADR-0071)

Slot 3's pages, in order: **RIDE** (default, and where every ride starts),
**CLIMB** (opens by itself from RIDE when a climb begins on a free or route
ride; a workout or a session keeps RIDE and offers it, [#3645](https://github.com/natrontech/wattroom/issues/3645)), **POWER**, **MAP**
(on a road only: the road from above as its turns draw it, climbs in the grade ramp, your dot; no north, no coordinates and no names, the tier a crew is sent, ADR-0063; your own route on its real map instead, [world.md](world.md) "Real scenery"), **RACE** (later). ← / → or a tap on the panel turn them;
PgUp / PgDn are Harder / Easier, never a page.

**Legibility**, at the design distance — desk: **0.8 m** from a **14-inch**
laptop; TV: **3 m** from a **55-inch** set:

| Text              | At least      | TV       | Desk      | HUD      |
| ----------------- | ------------- | -------- | --------- | -------- |
| Watts             | **45 arcmin** | **12vh** | **76 px** | **12vh** |
| Time left         | **45 arcmin** | **9vh**  | **52 px** | **9vh**  |
| Secondary numbers | **22 arcmin** | **5vh**  | **24 px** | **5vh**  |
| "Next", words     | **16 arcmin** | **3vh**  | **14 px** | **3vh**  |
| Labels            | **16 arcmin** | **3vh**  | **13 px** | **3vh**  |

The desk column is the v2 mocks' proportions, under the arcmin floors (Jan,
2026-10-18, ADR-0087): a rider
who rides from further back uses TV mode.

**A phone** (below **768 px**, [#3676](https://github.com/natrontech/wattroom/issues/3676))
has its own design distance: **0.45 m**, a phone on the stem or in the hand,
at **0.156 mm** a CSS pixel and a cap height of **0.72 em**. That puts the
floors, as font sizes, at **52 px** for watts and time left (45 arcmin), **26 px** for
secondary numbers (22 arcmin) and **19 px** for words (16 arcmin). The phone
ships, as font sizes, watts at **104 px**, time left at **72 px**, secondary numbers at
**36 px** and words at **20 px** or more, since a full-width panel holds them. The watts stay the largest number on the screen and time
left the second.

Nothing on the TV is smaller than **2.9vh**. **The HUD's design distance**
is a **second screen 1.3 m away, a 24-inch monitor**, the `/hud` tab of
ADR-0041. A screen
height subtends the same angle there as a 55-inch TV does at 3 m, so a vh
reads the same, and the HUD takes the TV's column. It holds that in any
landscape window. The shell's own **320 × 152** window is the floor the block
never shrinks below ([#3678](https://github.com/natrontech/wattroom/issues/3678); 132 until the zone strip, [#4099](https://github.com/natrontech/wattroom/issues/4099)). Panels are at least **85 %**
opaque; a unit beside a number is at most half its size. In the shell's window
a word is **11 px**, whatever its number: half of a small number read as dust. In a workout its clock is the **block's** time left, with the block's name beside it and what is next after that, its length first ("then 4:45 min · 138 W · …"), alone and bold from **20 s** out, and a bar along the window's foot fills as the block goes. The close button's corner is its own: the clock stops short of it. The target, else your zone, stands under the watts, and speed, cadence and heart beside them. A block's cadence or heart-rate band takes that number's unit's place ("85–95"), and a heart-rate hold puts the heart rate where the watts stand. On a road the zone strip gives its row to the road from above with you on it, the grade beside its wedge, and the next 2 km from the side over the way to the top or the end. Its ground is your power zone's colour, **28 %** of it at the foot to **8 %** at the top, plain while you coast or a signal is lost, when the watts turn muted too. The big watts figure is a
**3 s** average; scoring still reads every second.

## The ride rail (the ride HUD, 2026-11)

Riding shows its numbers across the top, on the world under a fade, with no panel. Each stands in the same place on every ride, with its label under it in plain words, and answers one question, left to right:

- **How hard**: the **watts**, the 3 s power, over **Target 225 W** and the target's track while a block asks one, else over your zone's name and the seven zones. The target is said once, never as a second big number.
- **How long**: in a workout the block's **time left**, over its name and what is **next**, its length first and to the second ("Next: **4:45 min** · 138 W · Active recovery"), so a narrow rail cuts the name and never the length. A ramp test's name is its own count, **Warm-up** or **Step 3 of 25**.
- **How fast**: the **speed** in km/h, on every ride. Off a workout it takes the time left's place and size; in a workout it is the first of the small numbers. On a road it is the dot's; off one it is what your watts hold on the flat at your weight (or the reference rider's), by the road's own pace model, and 0 while you stand still. Never the trainer's speed.
- **The rest**, two rows of one size behind a hairline: speed, **distance** (on a road: the kilometres ridden) and the **ride time**, and **to top** or **to go** off a workout; under them cadence, heart, grade and gear. The **grade** shows on every ride on a road, ERG or SIM, beside a wedge that rises or falls as the road does, full from 12 % and in the grade ramp's step; its label is only Grade, since in ERG the watts are still the work (#4426), and the climb line and cues stand down there. A ride off a road has no distance: its recap has none.
- **What a block asks of your legs and heart** (#66, #67): its band stands in that number's label ("Cadence **85–95**") over a track, the band as a slot and you as the needle. The number is the ok colour in the band and the warn colour out of it, at once; after **10 s** out an arrow says which way back (workouts.md). A block that **holds your heart rate** puts the heart rate where the watts stand, over **Target 117–141 bpm**, and the watts take the heart's cell.
- **Where**: on a road, a **small map** at the right on every view but Map, **23vh** tall (at least **144 px**): the Map's own drawing without its words, your ring and the riders around you on it, over the next **2 km** from the side, each 100 m in its grade's step, with the way to the top or the end. The side view fills its box over at least **40 m** of height, so a flat road looks flat. A tap opens Map, as M does. Where the screen is under **1150 px** wide or the player has its seat, it stands under the numbers. A ride off a road has none.

It is sized in the TV column above, in vh, at least the desk floors: watts **12vh**, the one number **9vh**, the rest **5vh**, the line under the lead **3vh**, what is next **3vh** within **2 %** of the rail's width (a phone: a label's size), labels **1.9vh** (at least 13 px). From 768 px the rail's own width caps them too, at **8.5 %** (**7 %** from 1000 W on), **6 %** and **3.8 %** of it, so a sidebar or the player beside the rail makes the row smaller before it wraps; never under the desk's floors, and the rest not under **36 px** where 5vh allows it, or **4.1 %** of a rail narrower than 880 px. A phone keeps the watts and the one number in a row and the rest three to a row, never wider than the screen: the watts are at most **17.5vw**, the one number **12vw** and the rest **6.8vw**, the watts less from 1000 W on. The time is the seconds ridden, not the workout's second, so a skip or another workout never moves it. The status line over the rail (paused, a trainer gone quiet) is **3vh**, at least **20 px**, and its button at least **44 px** tall.

A chevron at the rail's right edge opens and closes a second row in the same type: W/kg, zone, 10 s, 30 s, NormPower, Intensity, Work, and the time on target of a workout that asks for a cadence or a heart rate ([workouts.md](workouts.md)). The chevron is chrome, at least **44 px** square (**5.5vh** on a tall window), and the numbers themselves are no button (#4538). Map (M, the view switch) is a view of its own: the road from above over the whole ground under the rail, no panel. The road ahead takes the Skyline's grade ramp and is wider the steeper it is (**6 px** flat to **18 px** over 12 %). It lies on land ([#4536](https://github.com/natrontech/wattroom/issues/4536)): the theme's surface with the world's meadow mixed in, under a hairline grid **64 px** apart, the road on a paper bed edged in muted ink. The road ridden is a thin muted line, you are an ink ring, the riders around you (a voice channel's mates on your road, the other racers in a race) are smaller ink dots named on a chip, each classed climb names its class at its top, and the road's end carries a flag chip with the kilometres to go. Your own route lies on its real map instead of the grid, edge to edge under the rail and the horizon, and one tap turns it between the whole route and close round you ([world.md](world.md) "Real scenery"). Over the world the horizon runs along the bottom edge to edge on a fade, no panel, **18vh** tall (at least **120 px**): a workout's graph, on a road too, and on a free ride the Skyline (#4426). The Skyline reaches **1 km** behind you instead of 500 m, and draws your watts as a line along the road ridden, one sample a second at its metre, scaled to the trail's peak (never under **300 W**), each stretch in its power zone's colour. Flat, the graph or the Skyline is the ground under the rail, with the same watts line on a road. The Skyline as the ground is a place (#4536): the world's dusk sky over two still ridges and a valley floor, painted once; the profile stands on a foot of land **14 %** of its height, as a meadow with a deeper field under it, and the road ahead runs along it **8 px** wide (**10 px** on a TV) on a paper bed, each stretch in its grade's step; a post at each kilometre, every fifth where a kilometre is under **72 px**; the riders around you as ink dots named on a chip. Every tint is the theme's surface mixed with a world colour in OKLab, held to the text floor in ground-tint.test.ts. Over the world the Skyline stays the band. Flat, the workout's graph stands before the same sky and ridges, as the count-in and a workout's TV do. A block is a square-cornered shape in a shade of its zone, since it asks for its watts from its first second to its last (**40 %** of it at the top to **16 %** at the foot; the one under you **58** to **22**), and your watts fill it in full colour (**88** to **22**) up to what you held, so what you skipped stays dim. A live dot marks the end of your line. Halfway down, where the words stand, no fill is over **55 %**, which keeps ink at 4.5:1 on every theme. Each block's words are the rail's label size. It spans the whole workout on its own clock (a road workout's blocks end at their metres, and the dot's metre places you in the block): its blocks, your power ridden as an ink line and, while a strap reports, your **heart rate** as a second line in the watt hue, never glowing, over a surface halo so it reads on a Z6 or Z7 fill, tagged BPM at its head. The heart has a scale of its own: **half your LTHR** on the floor and **your LTHR** on the FTP line, so the dashed line is both thresholds; with no LTHR set, **170 bpm** places the line (85 on the floor, about 210 at the top, the profile's LTHR bounds) and claims no threshold. A strap that drops out is a gap in the line, a bridged second carries a heart rate only when both neighbours do, and a strip too short to tell two lines apart (slot 1's, the one under a shared screen) draws none. Easier and Harder are in the now bar. The second row starts with the ride's name, and in a session it holds the HR share and the execution meter.

TV mode draws the same rail and small map, with the place, the workout and the way out above it, the graph (a workout's) or the Skyline (a free ride's) as the ground and the crew beside it. In a session the crew and now playing stand under a fade from the right (a phone: from the foot, where the workout's graph leaves its block names out), no panel; the rider whose numbers the rail shows is marked with a neon edge. On a session's flat surface a crew with no camera on is rows as on the TV: a name, W/kg and rpm over a bar in the zone's colour, and the watts beside it; with a camera on it is picture tiles. A sprint puts its board there, over your numbers and the workout, never instead of them.

## The ride's controls and the phone remote (2026-11)

The now bar and the phone remote draw the ride's controls from one list (`web/src/lib/ride/ride-controls.ts`), with one icon and one name each. The bar draws them as 44 px icons with the name as tooltip; the phone draws the same icon beside a short word.

| Control         | Now bar                                                                                                                                                                                                     | Phone                                                                                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Easier / Harder | the trim or the shifter                                                                                                                                                                                     | the full-width pair at the foot, each half of its card a button, under the gear or the target as the one big number                                                                                         |
| View            | 3D · Flat · Map · Lounge, the view switch                                                                                                                                                                   | the same segments and **TV** as one choice, the one the big screen shows marked; off a road, Ride or TV                                                                                                     |
| Camera          | on a road; held off 3D                                                                                                                                                                                      | while the big screen shows 3D; the line names the camera                                                                                                                                                    |
| Photo           | on a road; held off 3D and at the ride's **5** photos                                                                                                                                                       | while the big screen shows 3D; held at the ride's **5** photos, answered with the shutter and "Photo n of 5"                                                                                                |
| TV              | opens TV mode                                                                                                                                                                                               | a segment of View: a tap on another view leaves it, and so does a second tap on it                                                                                                                          |
| ⚑ Flag          | marks or sends, as it says                                                                                                                                                                                  | —: it marks a fault for the developers, on the screen that shows it                                                                                                                                         |
| Pause / Resume  | a ride alone, after the count-in; never on a ramp test                                                                                                                                                      | the same                                                                                                                                                                                                    |
| +1 min, Skip    | a workout timed by the clock; never on a ramp test                                                                                                                                                          | the same, either side of Pause; Skip held on the last block                                                                                                                                                 |
| Undo a Skip     | a toast above the bar for **8 s**, its Undo at least 44 px high                                                                                                                                             | —: a Skip from the phone puts the toast on the riding screen                                                                                                                                                |
| End ride        | a workout asks; a free ride, alone or in a call, ends at once with an undo toast for **5 s**, and saves when it runs out; a ramp test's I'm done asks, then its cool-down has an End ride that ends at once | top right, away from the thumb; asks on the phone with a second tap within **3 s**, then ends; on a ramp test it stops the test into its cool-down, and **3 s** later the phone has End again, for the ride |
| Cheer           | —: the call's own cheers                                                                                                                                                                                    | in a voice channel only, answered "Cheer sent"                                                                                                                                                              |
| More            | what the row has no room for, one menu row each                                                                                                                                                             | —: the remote never scrolls                                                                                                                                                                                 |

- **The phone draws only what works now** (2027-01). The riding screen tells it which of its view segments, TV and End ride its bar has live, and the phone leaves out the rest: Camera and Photo off 3D, the clock's on a session, a road workout and a ramp test (its pause or a skipped step would spoil the FTP it measures), Cheer on a ride alone. Two stay where they are while they wait, held, with one line that says why, since the thumb is already on its way to them: Skip on the last block, and Photo at the ride's cap.
- **One line says everything**, under the title: what is wrong, else what the last press did (for **4 s**), else why a control waits, else which screen it steers.
- **A press is answered or the phone says so.** The riding screen answers every press. After **3 s** without an answer the phone dials its socket afresh, once, since a phone that slept can hold a dead one the browser still calls open, and says that the riding screen is not answering until it does.
- **Taps the network delivers together all count.** Up to **4** Easier or Harder taps, and as many of the riding screen's answers, pass the hub's **100 ms** gap at once; the rest of a flood is refused.
- **The bar's row never scrolls** ([#4567](https://github.com/natrontech/wattroom/issues/4567)). **End ride** (a session's Leave, the coach's End) is always its last control, and Easier / Harder (the shifter or the trim) and the Road | Watts switch always show. Everything else shows while the row has room and otherwise goes under **More**, a 44 px button before End ride, in this order of giving way, first to go first: Ride a workout, Start a session, Climb repeats, the pacer, Ride with a mate, TV, Photo, Camera, ⚑, Change workout, +1 min, Pause, Skip, then the view switch, and last a session coach's Sprint, Pause and Hand off, which sit in a box of their own beside the coach's End (`web/src/lib/ride/bar-fit.ts`). More lists each hidden control by its name, disabled with its reason where the button would be, the view switch as one row a segment with the current one marked. A hidden control stays live: its key works and the phone remote still offers it. There is no More when everything fits. A ride's own End ride stands apart at the row's right edge, in danger style.
- **The room is measured, not guessed from the window:** it is what the bar's other things leave (the navigation button, and in a voice channel the call's voice, Away and Leave). When the kept ones do not fit beside them, those go under **More** as its first rows, Open navigation first, and the bar stays one **64 px** line (a phone-wide window, alone or in a call). Only a bar narrower than the kept ones and More gives the row a line of its own above the rest.
- **A Skip can be taken back** for **8 s** (`SKIP_UNDO_SECONDS`), on a ride alone and on your own workout in a voice channel. Undo goes back to the second you left plus the seconds ridden since; a dot that the skipped-to block moved along the road goes back to its metre. The seconds ridden past the Skip stay on the block they were ridden in, on the graph and in the score. Undo takes back the last Skip only, and goes with End and with Change workout.
- **Page is gone.** It turned the bike computer, which the rail hides; the rider saw nothing move but MAP, which the view row now has.
- **It fits.** The remote is the phone's dynamic viewport and never scrolls: the rows take a share of its height with a **48 px** floor per target, and the shift pair takes what is left. What comes and goes does so above the pair, which stays where the thumb is. Checked at 393 × 852, 440 × 956, 375 × 548, 360 × 640 and 320 × 568.

## The ride's page

A saved ride's graph is its workout, as the riding screen's was: the blocks as the ride kept them (`rides.blocks`, in watts at the FTP it was scored on), the power ridden over them, and the heart rate where a strap was worn. Only the owner's own read carries it.

- **It stands on the workout's clock** (`sample.clock`), the second each sample was scored at: a pause takes no room, a skip leaves a gap, and a rider who joined a session late starts where they joined. A ride that stamped no clock, or has no blocks (a free ride, a game, a ride saved before rides kept them), runs second by second.
- A block that asks for no watts (free riding, a sprint, a heart-rate hold) draws nothing. The top is **1.5 × FTP**, or the workout's hardest block where that is higher, as a ramp test's is.
- **Heart rate is the quiet line**: thin and muted, never the live hue, on its own scale with LTHR on the dashed FTP line (**170 bpm** with none set). A legend under the graph names the lines.
- The axis marks minutes, every **1, 5, 10, 15, 30 or 60**: the shortest step that keeps to **7** marks, which a phone's width holds.
- Average and highest heart rate and average cadence are tiles where the ride carried them. A second without a reading, or with the legs still, is left out.

## The ride's pictures (defaults — tune in alpha; [#4221](https://github.com/natrontech/wattroom/issues/4221), [#4263](https://github.com/natrontech/wattroom/issues/4263), [#4431](https://github.com/natrontech/wattroom/issues/4431))

A closing card offers the pictures for Strava, and the rider saves any of them: the **poster**, drawn by the server from the saved ride, and where the 3D world drew, the **world's two** of one moment: you on the road (**World picture**), and the ride as its Overhead camera saw it (**Overhead picture**).

The activity WattRoom uploads is titled by what was ridden: a workout by its own name, on a road too; a ride the road alone names (a free ride on it, a road workout) as **Virtual route ride · 32.0 km**, never a place, generated or not (ADR-0063).

It carries a speed and a distance on every ride: on a road the dot's, off one what the watts hold on the flat, as the HUD says **How fast**. A ride marked as on a road that the save could not place carries neither. Its map goes only as [A route's place](roads.md) allows.

- A free ride on a road is the **poster**, titled **Virtual route ride · 32.0 km**: one graph on the ride's clock, the road it rode as a muted silhouette in its lower part and the rider's power over it as one ink line, a **30 s** rolling average about 3 px wide on a dark halo, with the FTP line; under it the zone bar, one row of six numbers (duration, distance, climbed, average, normalised, work) and the power curve, and the heights' credit at the foot. Nothing is scored on it. A **workout** is drawn as the workout, on a road or off one ([#4430](https://github.com/natrontech/wattroom/issues/4430)): titled by the workout's own name, its blocks in their zones' colours filling the panel, scaled to the workout rather than to FTP, the watts ridden over them as an ink line, then one row of six numbers (duration, average, normalised, work, execution, XP) and the power curve. On a road nothing of the road's shape is drawn: the line under the title says **Virtual route · 32.0 km · 410 m** after where it was ridden.
- WattRoom's mark sits centred along the top, clear of the corners where Strava's feed lays its badges ([#4429](https://github.com/natrontech/wattroom/issues/4429)).

- The world draws its pictures as it closes, at the ride's best moment once it has moved for **30 s**: the highest summit crossed, **20 m** below its top; else the highest hairpin ridden through; else the steepest **100 m** ridden. The world is keyed by place (ADR-0081), so that metre is drawn again, in the light it was ridden in, with you alone on the road. While it draws, the closing card holds the buttons' place with “Drawing…”.
- The rider takes **photos** when they choose, with the phone remote's **Photo**, the **O** key or a controller's snap button ([#4253](https://github.com/natrontech/wattroom/issues/4253)): each is the pair drawn at the moment taken, and a ride with any photo draws no best moment. A ride keeps at most **5** photos (`MaxRidePhotos`); past that Photo is disabled on the phone under "A ride keeps 5 photos. They are on its page after.", and the O key sounds the fault and says the same. Each photo sounds the shutter on the riding screen and on the phone and says "Photo 2 of 5" on both. The closing card offers the latest photo's pair.
- Photos are drawn as the world closes, one after another, each waiting for its own ground (at most **10 s**, below); a world closed mid-ride (3D off) draws the ones taken so far and never draws one twice.
- Once the ride is saved, its photos go to it, and **the ride's page** shows them under **Photos**, each view saved through the share sheet on a phone and as a download on a desk, and deleted with an undo. The closing card links there ("Your 3 photos"). They follow the ride: the rider's own, never in a shared ride (a shared ride carries numbers), refused to a personal token, deleted with the ride and in the account export. A rider's photos hold at most **100 MB** together (`MaxRiderPhotoBytes`, the soundboard's ceiling, for the export built in memory); past it a photo is refused with "Delete some on older rides' pages", the closing card offers "Save photos again", and the closing card's own buttons still save them.
- The World picture is drawn off-screen at **1080 × 1350**, Strava's portrait, at one pixel per pixel; the live canvas is untouched.
- It has its own camera: **0.9 m** over the road, **5.8 m** from you up the road at a front three-quarter (**35°** or **60°** off your heading, on either side), a **40°** field of view. Of those four stands, uphill side first, it keeps the one whose frame's top sees the most sky past you rather than the slope. You stand on the third that leaves room ahead of you, about two fifths of the frame's height from the tyres to the helmet, and halfway between them **62 %** down the frame. The lens stands on the carriageway or its shoulder, where no dressing grows, so nothing stands between it and you.
- Its sky is the ride's at that light. Its peach band lies level across the frame, over the land the frame sees as well as the far ranges: at a summit or a hairpin the hillside past you often stands over the ranges, and the band clears it as it clears them. Land out of the frame, within **200 m** of the lens, or standing over **14.5°** lifts it nowhere, and hides it where it stands ([#4278](https://github.com/natrontech/wattroom/issues/4278)).
- Nothing painted is drawn in either: riders' name tags, signs and arches with their places, chalk, gates and the zone digit. No rider, crew or place name; the world's look only (ADR-0063).
- The **Overhead picture** is the same moment from the same composed world, the camera cut to the ride's Overhead (heli) camera where it stood: **16 m** back along the road you rode, **8 m** over it, aimed **10 m** ahead and drawn most of the way to you, a **45°** field of view. It is drawn off-screen at **1350 × 1080**, the riding view's landscape at the portrait's pixel count, so the two together cost twice one: one composed world, two renders into the same canvas, and two JPEGs of about **0.1 MB** each. The ground round both eyes is waited for once, at most **10 s** for the pair. Its sky is the ride's own: the band lies over the far ranges only, as the ride drew it. Either picture the browser does not give is left off the card; a close that gives neither keeps the ride's last pair.
- Each is a JPEG at quality **0.9**. The best moment's pair is kept in the tab's memory only, never uploaded; a photo's pair is kept with its ride as above. A new ride lets the last one's go from the tab. Each saves through the share sheet on a phone and as a download on a desk, as the poster does.

## Sync tolerances

- Metrics latency budget: pedal → every screen **< 500 ms**.
- Jukebox drift (revised per RESEARCH.md §10, retuned #286): **tiered**. Hard `seekTo(t, allowSeekAhead=true)` above **1.5 s**, then **hold still for a 1.2 s settle window and re-measure** (unbuffered seeks land on an earlier keyframe and read back stale while buffering — measuring through it turns one correction into a storm). Between **0.25 s** and 1.5 s, close it on the playback **rate at ±5 %**, which nobody can hear; below 0.25 s, play straight. Settled by doing on a live embed (2026-08-31): a 1.05× request reads back as 1.05, a 1.02× request rounds to 1 — the "rounds unsupported rates toward 1" caveat is real, but its floor is far finer than `getAvailablePlaybackRates()` advertises. An embed that rounds the nudge away loses nothing: its drift grows into the seek tier. All **(defaults — tune in alpha)**. Between corrections, dead-reckon position locally every 250 ms (OpenTogetherTube's proven design).
- Jukebox playhead arithmetic is on **server time, never the rider's wall clock** (#286): a client's clock is routinely seconds off, and adding `Date.now()` to a server anchor put that skew straight into the playhead — each rider chased a different target. Clients estimate the offset from `ServerTick.At` (**max of the last 8 samples** — the least-delayed tick is the truest, no ping/pong needed) and reset the window on every socket open **and whenever the tab returns to the foreground**: a backgrounded tab has its delivery batched, so every sample it takes reads late and the max-filter has no prompt sample left to prefer. A hidden tab therefore stops feeding the ring and keeps what it learned on screen (measured drifting ~2 s otherwise). Verified with three clients on one deck, wall clocks 6 s apart: **2 ms** of spread, against 6 s on the old arithmetic. Below **0.6 s** of measured drift the deck reads as in sync, and the panel says so — the rate tier exists to keep it there, so the badge is a claim the system actively defends rather than a threshold it merely observes.
- The server holds an **anchor, not a timeline**: it has no duration and cannot know a track ended. Clients report `ended` — and a client that finds the shared playhead already **past the track's duration** reports it too. Without that, a deck left playing to an empty channel runs its anchor off the end and the next rider inherits a position no player can reach (#286). Each client says so **once** per play and anchor, and once more after **3 s** if the deck has not moved.
- A resume, a jump and a Back that starts the song over move the anchor under the song that is loaded: the player **seeks and plays on**. Another play (entry, playlist index or video) **loads**, and so does a video that has not started yet.
- A skip **names the song it was pressed on** (entry and playlist index). One that arrives after the deck has moved on does nothing, so two riders skipping the same song skip it once.
- Shared timeline: server-authoritative; clients render from tick timestamps, never local clocks.
- **A trainer that has sent nothing for 3 s is silent**, and the surface says so — the same number wherever a rider is riding (`SIGNAL_LOST_MS`, #2161). A trainer sends about once a second, so three missed samples is a dropout rather than a slow second; the fault is persistent dashboard status with one recovery button, never a toast (.claude/rules/errors.md). Group riding used to wait ten seconds for the same rider's own trainer while `/ride` and `/ramp` waited three.
- **A trainer the browser cannot reach again is lost, not reconnecting.** Chrome on a Mac can stop answering a page's Bluetooth when a device drops. A dropout asks it every **2 s** whether it still answers, and **3 s** without an answer is a no: every device paired on the page is let go, the status says "Trainer lost, pair it again", and Pair again works without a reload. A strap, meter or shifter waits **1 s** before its first try to reconnect, a trainer none, because a try at once is what can set this off.
