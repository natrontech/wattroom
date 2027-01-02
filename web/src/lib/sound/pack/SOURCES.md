# The sound pack

One finished MP3 a sound, named by its id in `cue-catalogue.ts`. Every one is
arranged from recordings: somebody struck, blew, bowed, plucked or filmed all
that is heard. Nothing is an oscillator or shaped noise; the one thing computed
is the echo of the room they stand in.

All of it is CC0 or in the public domain, so nobody has to be credited. This says where it came from.

**Instruments**: harp, vibraphone, glockenspiel, kalimba, hand chimes,
ocarina, piano, timpani, drums and cymbals from the [Versilian Community Sample
Library](https://github.com/sgossner/VCSL) (`7f9e4b5`); strings and brass from
[Versilian Studios Chamber Orchestra 2, Community
Edition](https://github.com/sgossner/VSCO-2-CE) (`52ceb82`).

**Things**: real ones. A source that starts with `Red_Library` or `SSE_Library`
is a collection of the film sound library the University of Southern California
gave away, at `https://archive.org/details/<collection>`, and the recording in
it. The cat is in the public domain.

| File       | What it is                   | Source                                                                                   | In                          |
| ---------- | ---------------------------- | ---------------------------------------------------------------------------------------- | --------------------------- |
| `bell`     | A bicycle bell               | [Bicycle-bell-1](https://commons.wikimedia.org/wiki/File:Bicycle-bell-1.wav)             | `bell`                      |
| `bicycle`  | A 10 speed bicycle coasting  | `SSE_Library_VEHICLES`, BICYCLE/VEHBike_10 speed bicycle; very close                     | `pass`                      |
| `bubbles`  | Bubbles blown with a straw   | `Red_Library_Water_2`, R25-04                                                            | `blub`                      |
| `clicks`   | Metal clicks                 | `SSE_Library_MECHANICAL`, CLICK/MECHClik_Metal clicks; several takes                     | `shift-up`, `shift-down`    |
| `corks`    | Corks pulled out of a bottle | `Red_Library_Foley_Props_5`, R30-41                                                      | `bottle`                    |
| `cowbell`  | A cow bell                   | `Red_Library_Bells_Horns_Whistles`, R25-19                                               | `cowbell`                   |
| `crowd`    | A small crowd cheering       | `Red_Library_Crowds_Indoor_2`, R02-03                                                    | `cheers`                    |
| `gas`      | A gas torch lit              | `Red_Library_Air_Industry`, R30-15                                                       | `match`, `stove`            |
| `hands`    | One or two people clapping   | `Red_Library_Crowds_Indoor_2`, R02-14                                                    | `cheer`                     |
| `knocks`   | Knocks on a door             | `Red_Library_Doors`, R09-26                                                              | `poke`                      |
| `latch`    | A short door latch           | `SSE_Library_DOORS`, HARDWARE/DOORHdwr_Short door latch                                  | `equip`                     |
| `purr`     | A cat purring                | [aporee_32981_37894](https://archive.org/details/aporee_32981_37894)                     | `purr`                      |
| `shutter`  | A camera                     | [CameraShutterSound](https://archive.org/details/CameraShutterSound)                     | `shutter`                   |
| `switches` | Light switches turned off    | `SSE_Library_MECHANICAL`, SWITCH/MECHSwtch_Footsteps; turning off several light switches | `mic-on`, `mic-off`, `lamp` |
| `whip`     | A whip swung, not cracked    | `SSE_Library_WEAPONS`, WHIP/WEAPWhip_Whip swishes; Columbia Pictures                     | `swish`                     |

## To change one

`scripts/sound-pack/score.py` is the score: what plays, when, how loud. The
rest of that folder is the studio. It needs Python with numpy, scipy, soundfile
and pyloudnorm, and an ffmpeg with libmp3lame.

```sh
export TAKES=~/takes   # holds vcsl/ and vsco/ (clones of the two libraries)
                       # and things/<file>.wav (purr is an .mp3)
python scripts/sound-pack/tune.py                                # once: what each take really sounds
python scripts/sound-pack/render.py web/src/lib/sound/pack join  # one sound, or all without a name
```

A new sound also needs its name in `cue-catalogue.ts`; a test holds the two
together.
