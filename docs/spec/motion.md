# Spec: Motion

Part of the product spec. [docs/SPEC.md](../SPEC.md) indexes every section and says which values change without an ADR.

## Rider animation (defaults — tune in alpha; #3066)

How a rider's figure in a ride world moves. Every number here replaced one the world prototype
invented (#3021): a cadence of 68 + W/9 rpm, sprint thresholds of 1.6/1.3 × FTP, a 0.25 s time
constant and a 0.12 rock. `r` is the rider's power ÷ their FTP; grade is the road's, in %.

**Cadence and stopping**

- A rider whose trainer reports **no cadence** pedals at the jukebox's effort tiers (Voice
  channel audio defaults, BPM matching): **≤ 55 % FTP → 80 rpm**, **≤ 75 % → 85**,
  **≤ 90 % → 90**, **above → 95 rpm**.
- **Stopped** is Ride guards' stopped: cadence below **5 rpm** and power below **20 W**.
- **Coasting** turns the cranks forward only, to the next level position, within **1.2 s**.

**Postures**

| Posture        | Enters                                                                      | Exits                                             | Held at least |
| -------------- | --------------------------------------------------------------------------- | ------------------------------------------------- | ------------- |
| Sprint         | r ≥ **1.6** (≥ **1.2** while a sprint moment is armed) and cadence ≥ **50** | r below **1.2** (below **1.0** while armed)       | **2 s**       |
| Standing climb | grade ≥ **5 %**, cadence < **72** and r ≥ **0.8**, for **2 s**              | cadence > **78**, grade < **3 %** or r < **0.65** | **3 s**       |
| Stretch stand  | for **8–15 s** every **180–360 s**, on grades of **5 %** or more            | when its 8–15 s are up                            | —             |
| Tuck           | coasting at ≥ **50 km/h** on a grade of **−4 %** or steeper                 | below **42 km/h**                                 | **1.5 s**     |
| Drops          | ≥ **45 km/h**, or r ≥ **1.2**                                               | —                                                 | —             |
| Tops           | grade ≥ **4 %** with r < **0.55**                                           | —                                                 | —             |

**Springs** (half-lives): cadence **0.3 s** (**0.5 s** for remote riders), stand **0.25 s**,
lean **0.3 s**, steer **0.15 s**.

**Motion**

- **Sway**: **0.6° × r** seated, **4° × r** climbing, **9° × r ÷ 1.6** sprinting.
- **Lean** = atan(v²κ ÷ g), clamped to **16–22°** while pedalling and **32°** coasting.

## Motion (defaults — tune in alpha; ADR-0079)

**Durations and timings** (`app.css` `@theme`, mirrored in `$lib/motion`):

| Token          | Value      | Token              | Value       |
| -------------- | ---------- | ------------------ | ----------- |
| `--dur-press`  | **90 ms**  | `--dur-stage`      | **700 ms**  |
| `--dur-quick`  | **160 ms** | `--dur-draw`       | **1200 ms** |
| `--dur-base`   | **240 ms** | `--hold-announce`  | **2400 ms** |
| `--dur-reveal` | **400 ms** | `--stagger`        | **60 ms**   |
| `--dur-live`   | **500 ms** | `--stagger-podium` | **400 ms**  |

**Easings**: `--ease-arrive` cubic-bezier(0.05, 0.7, 0.1, 1); `--ease-leave`
cubic-bezier(0.3, 0, 0.8, 0.15); `--ease-move` cubic-bezier(0.2, 0, 0, 1);
`--ease-live` cubic-bezier(0, 0, 0.2, 1); `--ease-pop` a `linear()` spring,
ζ ≈ **0.63**, **8 %** overshoot. The watts numeral keeps its **250 ms**
transform glide (#3200).

**The camera**: follow first order or critically damped; FOV at most **+4°**
over base with a **2 s** half-life; a shot change is a cut or a **300 ms**
fog-dip.

**The World control**: Flat (the Skyline), Full, Steady (heli camera, fixed
FOV, cuts, no particles), Light (the lowest 3D tier). Per device, stored in
`wattroom.world.mode.v1`, shown in Settings → Appearance as "3D world". Never
chosen is the world: Flat is a rider's choice or a machine's limit. On a road
ride the view switch sets either at once. Reduced motion, never chosen, opens
on Flat with one tap to Steady. A browser that cannot draw the world is offered
no 3D button.

**Count-in reveal** (#3087, `world/reveal.ts`): cue the count-in's first frame,
hit time the start of its last **3 s**. The eye opens **200 m** back and
**100 m** up looking at the first climb's top (**3 km** ahead with no climb
within **8 km**), and descends to a pose 11 m back of the START arch, capped at
**60 m/s** and **20°/s**. The last 3 s hold still with the digit on the arch's
banner. A late opener lands mid-path. Steady and reduced motion: that held
pose for the whole count-in.

**Slots dock in** (#3087, `moments` kind `dockin`, `RidingSurface`): cue the
count-in's first frame, hit time **`--dur-stage`** (700 ms) later. Each slot
flies **40 px** from its edge on `--ease-arrive`, staggered by `--stagger`.
Reduced motion: the slots stand in place from the first frame.

**The climb's moments** (#3645, `moments` kinds `climb`, `flamme`, `summit`,
`ride/climb-cues.svelte.ts`): one at a time, lowest priority after the summit.

- `climb`: cue `climb` as the card opens, hit when the CLIMB page's slide-in
  ends (**`--dur-stage`**, **40 px** from its edge, `--ease-arrive`).
- `flamme`: no sound. The flamme rouge flag stamps on `--ease-pop` over
  **`--dur-base`** when the last kilometre begins, then stays while it lasts.
- `summit`: cue `summit` as the strip rises above the Skyline, hit when its
  **`--dur-stage`** ends, held **`--hold-announce`**. Confetti falls from the
  strip over **`--dur-draw`** at HC and I only, staggered by **`--stagger`** ÷ 3.
  Steady carries no confetti. Reduced motion keeps every cue and holds each
  stamp.

**A line in the world** (`world/lines.ts`, `world/finale.ts`): a FINISH, a lap's end or a
climb's top goes off **1.4 s** before you reach it, held between **4** and **18 m**, so the
paper hangs in the air you ride through. Cue `finale`, a soft thump for each
volley; the clapping is the ambience's (world.md), loudest at the line.
Paper from both posts in two volleys **0.55 s** apart, **7 s** from shot to gone; the crowd
within **26 m** jumps while it flies. Set down on a line, or standing, nothing goes off.
Steady and reduced motion: the cue alone, no paper and no jumping.

**Desk chrome** (`lib/motion/transitions.ts`): a toast rises **8 px** from its stack's edge
(up on a desk, down on a phone) on `enter`, leaves on `exit`, and the others `reorder`. A
page change cross-fades the page body over `--dur-quick` (View Transitions), never during a
ride, under reduced motion, or within one page. The now bar slides in on `enter` and out on
`exit` at a desk; a ride's bar stands. A medal on the closing card stamps like the flamme
rouge on the fanfare's frame, and the XP pulses once when the save lands.

**A level gained** (`lib/level-up/LevelUp.svelte`, [stats.md](stats.md)): the ring round the
old number closes over **`--dur-stage`** on `--ease-move`; the new number stamps on
`--ease-pop` over `--dur-base` as it does, on the fanfare's frame. **28** pieces of confetti
fall inside the card, never outside it. Reduced motion: the new number stands from the first
frame with the fanfare, and no confetti.

**Steady** (default; `world/rig.ts`): heli camera **260 m** back and **190 m**
up, fixed FOV **45°**, cuts instead of moves, no particles or confetti, lean
×**0.5**, vegetation sway ×**0.3**. Crank and wheels keep turning, because they
are data. **Light** draws at **0.5 MP** (Full: 1.0 MP), never under 1 pixel per CSS
pixel where the device has them, until the quality ladder has a lower tier.

**The opening frame** (`app.html` `#boot`, `lib/boot.ts`): one element from first paint
until the first page draws, past `/api/me` and `/enter`. The mark is hidden for **250 ms**, so
a faster load shows only the surface; then its five bars rise on `--ease-pop` over
`--dur-reveal`, staggered **60 ms**, and roll at **0.55** scale every **900 ms**, staggered
**90 ms**. "Opening WattRoom…" fades in at **1.5 s**. When the page draws, the frame takes no
more clicks and leaves at once: unshown, the surface fades over `--dur-quick`; shown, the
surface fades over `--dur-base` while the mark flies into the W the page shows (the phone's
header, sign-in) over **300 ms** on `--ease-move`, or rises **8 px**, shrinks to **0.9** and
fades where there is none. Reduced motion: the mark stands at 250 ms and leaves in one frame.

**Flashes**: WCAG 2.3.1; at most one luminance flash per **10 s** over **25 %**
of a **10°** field.
