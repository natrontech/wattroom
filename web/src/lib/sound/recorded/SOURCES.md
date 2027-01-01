# The recordings

Real sounds, none made by code. All are free of copyright: the instruments are
CC0, and each field recordist marked theirs as public domain on the Internet
Archive (Public Domain Mark 1.0). Nobody has to be credited; this says where
they came from.

| File               | What                                                        | From                                                                                                                         |
| ------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `birds.mp3`        | Birdsong in the woods, kaoss012                             | <https://archive.org/details/aporee_72289_84417>                                                                             |
| `stream.mp3`       | A brook, Matthes                                            | <https://archive.org/details/aporee_21935_25485>                                                                             |
| `rain.mp3`         | Rain in a forest, alas23/sala                               | <https://archive.org/details/aporee_47589_54069>                                                                             |
| `crowd.mp3`        | A street applauding, dario9752                              | <https://archive.org/details/aporee_48779_55529>                                                                             |
| `church.mp3`       | A village church, Frank Schulte                             | <https://archive.org/details/aporee_14369_16722>                                                                             |
| `cowbell.mp3`      | Cows with bells, Bojan Marusic                              | <https://archive.org/details/aporee_57133_65380>                                                                             |
| `instruments.flac` | Marimba (G2, F3, C4, G4, F5), cowbell, bass drum, woodblock | [Versilian Community Sample Library](https://github.com/sgossner/VCSL), CC0, `Struck Idiophones` and `Struck Membranophones` |

**How they were cut.** Rumble filtered out, near birds and claps held to the
level of the rest, then **−23 LUFS** (the church **−20**). A bed's last two or
three seconds are crossed into its first at even power, and the file carries
**0.1 s** more of the loop at either end (`LEAD_S` in `ambience.ts`). MP3,
44.1 kHz, stereo.

`instruments.flac` is mono, 32 kHz, one take every **1.5 s** in the order of
`TAKES` in `cue-graph.ts`, each tuned to its note, starting on its first stroke
and **−20 LUFS** over its first half second.
