"""Every sound of the app, as a score for the studio (studio.py).

One family, one timbre, so a rider knows WHO is speaking before they know what
was said: the ride is harp and plucked strings; people are a kalimba; messages
a hand chime; trouble a piano over low strings; the contest and its prizes brass
and timpani; the road a horn in the mountains; a rider's own controls are clicks. Inside a family the rhythm and the direction differ, never the pitch
alone. All of it is in D major, so two at once are a chord; only trouble is in
the minor.
"""

SOUNDS = {}
CLICKS = 'vcsl/*/Struck Idiophones/Woodblock/'
CYMBAL = 'vcsl/*/Struck Idiophones/Suspended Cymbal 1/'
FRAME = 'vcsl/*/Struck Membranophones/Frame Drum/'
BASSDRUM = 'vcsl/*/Struck Membranophones/Bass Drum 1/'
MARKTREE = 'vcsl/*/Struck Idiophones/Mark Trees/Legacy/'

# How loud each kind of thing is, LUFS. The app's limiter adds 2.6 (docs/spec/voice.md).
LOUD, CALL, SAY, SOFT, TOUCH = -22, -25, -29, -33, -38


def sound(name, lufs, seconds, space='studio', **master):
    def keep(score):
        SOUNDS[name] = (score, lufs, seconds, space, master)
        return score

    return keep


# --- The ride: what your legs do next ---------------------------------------


def tick(note, low):
    """A vibraphone bar and a harp string at once, short: a clock with manners."""

    def score(m):
        m.note('vibes', note, 0, 1, dur=0.2, rel=0.13, layer='v2', wet=0.25)
        m.note('harp', note, 0, 0.5, dur=0.35, rel=0.15, layer='_f', pan=-0.15, wet=0.3)
        m.note('harp', low, 0, 0.4, dur=0.35, rel=0.15, layer='_f', pan=0.15, wet=0.3)
        m.note('violins-pizz', note, 0, 0.25, dur=0.3, rel=0.12, layer='v2', pan=-0.25, wet=0.3)
        m.note('bass-pizz', 'D3', 0, 0.6, dur=0.25, rel=0.1, layer='v3')

    return score


sound('count-3', CALL, 0.95)(tick('D5', 'D4'))
sound('count-2', CALL, 0.95)(tick('E5', 'E4'))
sound('count-1', CALL, 0.95)(tick('F#5', 'F#4'))


@sound('go', LOUD, 2.1)
def go(m):
    for i, n in enumerate(['D4', 'F#4', 'A4', 'D5', 'A5', 'D6']):
        m.note('harp', n, 0.009 * i, 0.7, dur=0.9, rel=0.35, layer='_f', pan=-0.35 + 0.14 * i, wet=0.35)
    for n, g, pan in (('A5', 1, -0.25), ('D5', 0.8, 0.25), ('F#4', 0.6, 0.1)):
        m.note('violins-pizz', n, 0, g, dur=0.5, rel=0.2, layer='v2', pan=pan, wet=0.35)
    m.note('cellos-pizz', 'D3', 0, 0.9, dur=0.5, rel=0.2, layer='v2', wet=0.25)
    m.note('timpani', 'D3', 0, 0.9, dur=0.45, rel=0.22, layer='Timpani2_Hit_v4', wet=0.3)
    m.note('vibes', 'A5', 0, 0.3, dur=0.7, rel=0.35, layer='v2', pan=0.1, wet=0.4)
    m.note('chime', 'D6', 0.02, 0.25, dur=0.6, rel=0.35, pan=0.25, wet=0.5)


def pluck(note):
    def score(m):
        m.note('harp', note, 0, 1, dur=0.35, rel=0.15, layer='_f', wet=0.35)
        m.note('violins-pizz', note, 0, 0.4, dur=0.2, rel=0.1, layer='v2', lp=4000, wet=0.3)

    return score


# Five, six, seven: the block itself is the one they lead to.
sound('lead-3', SOFT, 1.0)(pluck('A4'))
sound('lead-2', SOFT, 1.0)(pluck('B4'))
sound('lead-1', SOFT, 1.0)(pluck('C#5'))


@sound('harder', CALL, 1.4)
def harder(m):
    for i, n in enumerate(['D5', 'F#5', 'A5']):
        at, last = 0.095 * i, i == 2
        m.note('harp', n, at, 1, dur=0.5, rel=0.2, layer='_f', pan=-0.15 + 0.15 * i, wet=0.3)
        m.note('violins-pizz', n, at, 0.6, dur=0.25, rel=0.1, layer='v2', pan=0.25, wet=0.3)
        m.note('vibes', n, at, 0.2, dur=0.45 if last else 0.11, rel=0.25 if last else 0.07, layer='v2', wet=0.25)
    m.note('bass-pizz', 'D3', 0, 0.6, dur=0.3, rel=0.12, layer='v3')
    m.note('harp', 'D4', 0.19, 0.5, dur=0.5, rel=0.2, layer='_f', pan=-0.2, wet=0.3)


@sound('easier', SAY, 1.7)
def easier(m):
    for n, at, g in (('A5', 0, 0.8), ('D5', 0.2, 1)):
        m.note('harp', n, at, g, dur=0.7, rel=0.35, layer='_f', pan=0.15 - at, lp=6000, wet=0.4)
        m.note('vibes', n, at, 0.25 * g, dur=0.5, rel=0.35, layer='v1', wet=0.45)
    for n, pan in (('A4', 0.1), ('D4', -0.2)):
        m.note('harp', n, 0.2, 0.55, dur=0.8, rel=0.35, layer='_f', pan=pan, lp=5000, wet=0.4)


@sound('pause', SAY, 1.5)
def pause(m):
    for i, n in enumerate(['A4', 'F#4', 'D4']):
        m.note('harp', n, 0.13 * i, 0.8 + 0.1 * i, dur=0.5, rel=0.28, layer='mf', pan=0.25 - 0.25 * i, wet=0.35)
    m.note('cellos', 'D3', 0.2, 0.28, dur=0.5, rel=0.3, layer='v1', attack=0.18, wet=0.4)


@sound('resume', SAY, 1.3)
def resume(m):
    for i, n in enumerate(['D4', 'F#4', 'A4', 'D5']):
        m.note('harp', n, 0.07 * i, 0.75 + 0.08 * i, dur=0.5, rel=0.22, layer='_f', pan=-0.25 + 0.17 * i, wet=0.28)
    m.note('vibes', 'D5', 0.21, 0.5, dur=0.35, rel=0.25, layer='v2', wet=0.3)


def legs(times, notes):
    """The cadence itself: strokes that speed up, or slow down."""

    def score(m):
        for i, (at, n) in enumerate(zip(times, notes)):
            m.note('violins-pizz', n, at, 0.75 + 0.06 * i, dur=0.07, rel=0.05, layer='v2', pan=0.3 * (-1) ** i, wet=0.2)
            m.take(CLICKS + 'wood_click3_vl1.wav', at, 0.18, dur=0.05, lp=3500, rate=0.8, pan=0.3 * (-1) ** i)

    return score


sound('cadence-faster', SAY, 1.1)(legs([0, 0.2, 0.35, 0.46, 0.54, 0.61], ['D5', 'D5', 'E5', 'E5', 'F#5', 'A5']))
sound('cadence-slower', SAY, 1.3)(legs([0, 0.08, 0.18, 0.32, 0.52, 0.78], ['A5', 'F#5', 'F#5', 'E5', 'E5', 'D5']))


@sound('cadence-good', SOFT, 1.0)
def cadence_good(m):
    m.note('violins-pizz', 'D5', 0, 0.8, dur=0.2, rel=0.1, layer='v2', lp=3500, pan=-0.2)
    m.note('violins-pizz', 'A5', 0, 0.8, dur=0.2, rel=0.1, layer='v2', lp=3500, pan=0.2)
    m.note('vibes', 'D5', 0, 0.6, dur=0.25, rel=0.25, layer='v1', wet=0.35)


@sound('split', SAY, 0.9)
def split(m):
    for at in (0, 0.13):
        m.note('vibes', 'F#5', at, 0.9, dur=0.07 if not at else 0.2, rel=0.05 if not at else 0.15, layer='v2', wet=0.2)
        m.note('harp', 'F#6', at, 0.35, dur=0.1, rel=0.1, layer='mf', pan=0.2)


@sound('match', SAY, 1.1)
def match(m):
    # A flame catches, over one heavy heartbeat.
    m.take('things/gas.wav', 0, 1, start=6.97, dur=0.45, rel=0.15, lp=9000, wet=0.12)
    for at, g in ((0.05, 0.27), (0.25, 0.18)):
        m.take(FRAME + 'HDrumL_HitMuted_v2_rr1_Sum.wav', at, g, dur=0.12, rel=0.06, wet=0.2)
        m.note('cellos-pizz', 'D3', at, 0.8 * g, dur=0.12, rel=0.08, layer='v2')


def slip(first, then):
    def score(m):
        m.note('harp', first, 0, 0.7, dur=0.3, rel=0.2, layer='_f', pan=0.15, lp=5000, wet=0.4)
        m.note('harp', then, 0.13, 1, dur=0.5, rel=0.25, layer='_f', pan=-0.15, lp=5000, wet=0.4)

    return score


sound('wheel-in', TOUCH, 1.2)(slip('A4', 'D4'))
sound('wheel-out', TOUCH, 1.2)(slip('D4', 'A4'))


@sound('pass', TOUCH, 0.9, 'booth', lp=7000)
def go_by(m):
    # A freewheel, coming up and gone.
    m.take('things/bicycle.wav', 0, 1, start=8.8, dur=0.38, rel=0.11, attack=0.3, hp=300, wet=0.2)


# --- The contest: brass and timpani -----------------------------------------


@sound('sprint', LOUD, 2.95, 'hall')
def sprint(m):
    for at, n, low in ((0, 'D5', 'A4'), (0.12, 'D5', 'A4'), (0.24, 'A5', 'D5')):
        last = at > 0.2
        m.note('trumpet-short' if not last else 'trumpet', n, at, 0.55, dur=0.42 if last else 0.09, rel=0.1 if last else 0.04, layer='v3', lp=6500, pan=0.2, wet=0.14)
        m.note('horn-short' if not last else 'horn', low, at, 0.7, dur=0.42 if last else 0.09, rel=0.12 if last else 0.04, layer='v3', pan=-0.25, wet=0.16)
    m.note('timpani', 'D3', 0.24, 0.9, dur=0.3, rel=0.15, layer='Timpani2_Hit_v4')
    # The roll climbs under the last two ticks, into go.
    m.note('roll', 'D3', 0.3, 1.0, dur=2.45, rel=0.06, layer='Timpani3_Roll_v5', attack=2.3, wet=0.12)
    m.take(CYMBAL + 'susCymb1_cresc_2s.wav', 0.95, 0.3, dur=1.8, rel=0.06, hp=500, lp=9000, width=0.8, wet=0.08)


@sound('handoff', CALL, 1.3, 'hall')
def handoff(m):
    for at, n, low in ((0, 'A4', 'D4'), (0.16, 'D5', 'A4')):
        m.note('horn', n, at, 0.9, dur=0.13 if not at else 0.35, rel=0.06 if not at else 0.15, layer='v3', pan=-0.2, wet=0.12)
        m.note('trombone', low, at, 0.5, dur=0.13 if not at else 0.35, rel=0.06 if not at else 0.15, layer='v2', pan=0.2, wet=0.12)
    m.note('timpani', 'A2', 0, 0.5, dur=0.1, rel=0.08, layer='v3')
    m.note('timpani', 'D3', 0.16, 0.7, dur=0.3, rel=0.15, layer='Timpani2_Hit_v3')


@sound('podium', CALL, 1.9, 'hall')
def podium(m):
    for at, chord in ((0, ('D5', 'A4', 'F#4')), (0.14, ('D5', 'A4', 'F#4')), (0.28, ('A5', 'D5', 'F#4'))):
        last = at > 0.2
        for n, inst, pan in zip(chord, ('trumpet', 'horn', 'trombone'), (0.2, -0.25, 0)):
            m.note(inst if last else inst + '-short', n, at, 0.6, dur=0.55 if last else 0.09, rel=0.16 if last else 0.04, layer='v3' if inst != 'trombone' else 'v2', lp=8000, pan=pan, wet=0.16)
    m.note('timpani', 'D3', 0.28, 0.9, dur=0.5, rel=0.2, layer='Timpani2_Hit_v4', wet=0.15)
    m.note('glock', 'A6', 0.28, 0.13, dur=0.5, rel=0.3, layer='medium', pan=0.3, wet=0.3)
    m.take(CYMBAL + 'susCymb1_hit_mp1.wav', 0.28, 0.22, dur=0.6, rel=0.25, hp=400, wet=0.1)


@sound('medal', LOUD, 3.3, 'hall')
def medal(m):
    line = [(0, 'A4', 0.07), (0.12, 'A4', 0.07), (0.24, 'A4', 0.07), (0.36, 'D5', 0.3), (0.72, 'F#5', 0.14), (0.9, 'A5', 1.0)]
    for at, n, dur in line:
        long = dur > 0.1
        m.note('trumpet' if long else 'trumpet-short', n, at, 0.75, dur=dur, rel=0.2 if dur == 1 else 0.05, layer='v3', lp=9000, pan=0.2, wet=0.16)
    for at, dur, chord in ((0.36, 0.3, ('A4', 'F#4', 'D4', 'D3')), (0.72, 0.14, ('D5', 'A4', 'F#4', 'D3')), (0.9, 1.0, ('D5', 'F#4', 'A4', 'D3'))):
        rel = 0.22 if dur == 1 else 0.06
        m.note('horn', chord[0], at, 0.6, dur=dur, rel=rel, layer='v3', pan=-0.3, wet=0.18)
        m.note('trombone', chord[1], at, 0.45, dur=dur, rel=rel, layer='v2', pan=0.1, wet=0.15)
        m.note('horn', chord[2], at, 0.45, dur=dur, rel=rel, layer='v2', pan=-0.15, wet=0.18)
        m.note('tuba', chord[3], at, 0.5, dur=dur, rel=rel, layer='v2', wet=0.1)
    m.note('timpani', 'D3', 0.36, 0.7, dur=0.2, rel=0.12, layer='Timpani2_Hit_v3')
    m.note('timpani', 'D3', 0.9, 1.0, dur=0.7, rel=0.25, layer='Timpani2_Hit_v4')
    for i, n in enumerate(['D5', 'F#5', 'A5', 'D6', 'F#6', 'A6', 'D7']):
        m.note('harp', n, 0.9 + 0.045 * i, 0.3, dur=0.6, rel=0.3, layer='mf', pan=-0.4 + 0.12 * i, wet=0.3)
    m.note('violins', 'A5', 0.85, 0.35, dur=1.05, rel=0.3, layer='v2', attack=0.12, pan=-0.35, wet=0.25)
    m.note('glock', 'D7', 0.9, 0.16, dur=0.9, rel=0.4, layer='medium', pan=0.35, wet=0.3)
    m.take(CYMBAL + 'susCymb1_hit_f1.wav', 0.9, 0.3, dur=1.1, rel=0.35, hp=350, wet=0.1)


@sound('level-up', CALL, 3.0, 'hall')
def level_up(m):
    run = ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'F#6', 'A6']
    for i, n in enumerate(run):
        m.note('harp', n, 0.045 * i, 0.35 + 0.04 * i, dur=0.5, rel=0.3, layer='_f' if i > 6 else 'mf', pan=-0.4 + 0.065 * i, wet=0.3)
    top = 0.045 * len(run)
    for inst, n, g, pan in (('violins', 'A5', 0.5, -0.3), ('violins', 'F#5', 0.5, -0.1), ('violas', 'D5', 0.45, 0.25), ('cellos', 'D4', 0.5, 0.3)):
        m.note(inst, n, 0.1, g, dur=top + 0.75, rel=0.4, layer='v2' if inst != 'cellos' else 'v3', attack=top, pan=pan, wet=0.3)
    m.note('horn', 'D5', top, 0.45, dur=0.6, rel=0.3, layer='v2', pan=-0.2, wet=0.25)
    m.note('horn', 'A4', top, 0.4, dur=0.6, rel=0.3, layer='v2', pan=0.1, wet=0.25)
    m.note('timpani', 'D3', top, 0.6, dur=0.5, rel=0.25, layer='Timpani2_Hit_v3')
    for n, at in (('D7', 0), ('A7', 0.09)):
        m.note('glock', n, top + at, 0.14, dur=0.7, rel=0.4, layer='medium', pan=0.3, wet=0.4)
    m.take(MARKTREE + 'windchimes_fastAsc1.wav', top - 0.1, 0.14, dur=0.9, rel=0.4, hp=2000, wet=0.3)


@sound('finish', CALL, 3.7, 'hall')
def finish(m):
    # Home: the fourth, then the chord every other sound has been in.
    for inst, n, g, pan in (('violins', 'B4', 0.5, -0.35), ('violas', 'G4', 0.5, 0.2), ('cellos', 'G3', 0.6, 0.35)):
        m.note(inst, n, 0, g, dur=0.42, rel=0.12, layer='v1' if inst == 'cellos' else 'v2', attack=0.07, pan=pan, wet=0.28)
    for inst, n, g, pan in (('violins', 'D5', 0.55, -0.35), ('violins', 'A4', 0.4, -0.15), ('violas', 'F#4', 0.5, 0.2), ('cellos', 'D3', 0.7, 0.35)):
        m.note(inst, n, 0.46, g, dur=1.35, rel=0.5, layer='v1' if inst == 'cellos' else 'v2', attack=0.07, pan=pan, wet=0.32)
    m.note('horn', 'A4', 0.46, 0.35, dur=1.1, rel=0.45, layer='v1', attack=0.06, pan=-0.1, wet=0.3)
    for i, n in enumerate(['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6']):
        m.note('harp', n, 0.46 + 0.075 * i, 0.55, dur=1.0, rel=0.5, layer='mf', pan=-0.35 + 0.12 * i, wet=0.35)
    m.note('harp', 'G4', 0, 0.5, dur=0.4, rel=0.15, layer='mf', wet=0.3)
    m.note('timpani', 'D3', 0.46, 0.35, dur=0.6, rel=0.3, layer='Timpani2_Hit_v2')
    m.note('chime', 'D6', 0.98, 0.16, dur=0.9, rel=0.5, pan=0.2, wet=0.5)


@sound('elimination', CALL, 2.1, 'hall')
def elimination(m):
    for at, n, low in ((0, 'A4', 'D4'), (0.2, 'F4', 'A3'), (0.4, 'D4', 'D3')):
        last = at > 0.3
        m.note('horn', n, at, 0.7, dur=0.5 if last else 0.15, rel=0.25 if last else 0.06, layer='v2', pan=-0.2, wet=0.18)
        m.note('trombone', low, at, 0.65, dur=0.5 if last else 0.15, rel=0.25 if last else 0.06, layer='v2', pan=0.2, wet=0.15)
    m.note('timpani', 'D3', 0.4, 0.8, dur=0.6, rel=0.3, layer='Timpani2_Hit_v3', wet=0.2)


@sound('life-lost', CALL, 1.2)
def life_lost(m):
    m.note('timpani', 'F3', 0, 0.8, dur=0.1, rel=0.08, layer='v4')
    m.note('timpani', 'D3', 0.15, 1, dur=0.35, rel=0.15, layer='Timpani2_Hit_v4', wet=0.25)
    m.note('horn-short', 'F4', 0, 0.6, dur=0.12, rel=0.05, layer='v3', pan=-0.2)
    m.note('horn-short', 'D4', 0.15, 0.7, dur=0.3, rel=0.1, layer='v3', pan=-0.2)


# --- The road: a horn in the mountains --------------------------------------


@sound('climb', CALL, 2.7, 'hall')
def climb(m):
    # An alphorn's own two notes.
    m.note('horn', 'D4', 0, 0.9, dur=0.36, rel=0.09, layer='v2', attack=0.03, pan=-0.15, wet=0.4)
    m.note('horn', 'A4', 0.4, 1, dur=0.85, rel=0.35, layer='v2', attack=0.03, pan=-0.15, wet=0.45)
    m.note('horn', 'D4', 0.4, 0.4, dur=0.85, rel=0.35, layer='v1', attack=0.05, pan=0.3, wet=0.5)
    m.note('cellos-pizz', 'D3', 0, 0.3, dur=0.3, rel=0.12, layer='v2')


@sound('summit', CALL, 2.7, 'hall')
def summit(m):
    for i, n in enumerate(['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6']):
        m.note('harp', n, 0.06 * i, 0.55 + 0.05 * i, dur=0.8, rel=0.4, layer='mf', pan=-0.35 + 0.11 * i, wet=0.35)
    for n, g, pan in (('D5', 0.6, -0.2), ('A4', 0.5, 0.05), ('F#4', 0.4, 0.25)):
        m.note('horn', n, 0.36, g, dur=0.8, rel=0.4, layer='v2', attack=0.04, pan=pan, wet=0.4)
    m.note('glock', 'A6', 0.36, 0.12, dur=0.5, rel=0.3, layer='soft', pan=0.3, wet=0.5)
    m.note('glock', 'D7', 0.44, 0.13, dur=0.6, rel=0.35, layer='soft', pan=0.35, wet=0.5)


@sound('finale', SAY, 1.7, 'hall')
def finale(m):
    # The paper's own beat (finale.ts VOLLEYS_S).
    for at, g in ((0, 1), (0.55, 0.75)):
        m.take(BASSDRUM + 'BDrumNew_hit_v3_rr1_Sum.wav', at, g, dur=0.16, rel=0.1, wet=0.15)
        m.take(FRAME + 'HDrumS_Hit_v2_rr1_Sum.wav', at, 0.5 * g, dur=0.12, rel=0.08, wet=0.25)
        m.take(MARKTREE + 'windchimes_fastAsc1.wav', at + 0.02, 0.22 * g, dur=0.35, rel=0.2, hp=1500, pan=0.4 if at else -0.4, wet=0.3)


@sound('bell', SAY, 1.4)
def bell(m):
    m.take('things/bell.wav', 0, 1, start=0.01, dur=0.9, rel=0.2, lp=6000, wet=0.1)


# --- People: a kalimba -------------------------------------------------------


def thumb(m, n, at, g=1.0, dur=0.35, rel=0.16, **mix):
    """One tine, with the warmth of a harp string an octave under it."""
    m.note('kalimba', n, at, g, dur=dur, rel=rel, **{'wet': 0.28, **mix})
    low = n[:-1] + str(int(n[-1]) - 1)
    m.note('harp', low, at, 0.3 * g, dur=dur, rel=rel, layer='mf', **{'wet': 0.28, **mix})


@sound('join', SAY, 1.2)
def join(m):
    thumb(m, 'D5', 0, 0.85, dur=0.16, rel=0.1, pan=-0.15)
    thumb(m, 'A5', 0.115, 1, pan=0.12)
    m.note('chime', 'A5', 0.115, 0.22, dur=0.4, rel=0.25, wet=0.5)


@sound('leave', SOFT, 1.2)
def leave(m):
    thumb(m, 'A5', 0, 0.8, dur=0.14, rel=0.09, pan=0.12, lp=6000)
    thumb(m, 'D5', 0.14, 1, dur=0.4, rel=0.2, pan=-0.15, lp=4500)


@sound('away', SOFT, 1.1)
def away(m):
    thumb(m, 'F#5', 0, 1, dur=0.1, rel=0.06, lp=5000)
    thumb(m, 'E5', 0.22, 0.7, dur=0.4, rel=0.22, lp=3000, wet=0.5)


@sound('back', SOFT, 1.1)
def back(m):
    for i, n in enumerate(['E5', 'F#5', 'A5']):
        thumb(m, n, 0.085 * i, 0.8 + 0.1 * i, dur=0.35 if i == 2 else 0.1, rel=0.16 if i == 2 else 0.07, pan=-0.2 + 0.2 * i)


@sound('invite', SAY, 1.8)
def invite(m):
    for i, n in enumerate(['D5', 'A5', 'F#5', 'D6']):
        thumb(m, n, 0.13 * i, 0.85 + 0.05 * i, dur=0.5 if i == 3 else 0.2, rel=0.25 if i == 3 else 0.12, pan=-0.25 + 0.17 * i)
    m.note('chime', 'D6', 0.39, 0.3, dur=0.6, rel=0.35, pan=0.15, wet=0.5)
    m.note('harp', 'D4', 0, 0.4, dur=0.8, rel=0.3, layer='mf', wet=0.3)


@sound('share', SOFT, 1.3)
def share(m):
    for i, n in enumerate(['A4', 'D5', 'E5', 'A5', 'D6']):
        thumb(m, n, 0.032 * i, 0.6 + 0.08 * i, dur=0.35, rel=0.2, pan=-0.3 + 0.15 * i, wet=0.35)


# --- Messages: a hand chime, and a knock for a person who wants you ----------


@sound('chat', SOFT, 1.3)
def chat(m):
    m.note('chime', 'D6', 0, 0.8, dur=0.35, rel=0.25, pan=0.05, wet=0.45)
    m.note('chime', 'A5', 0, 0.35, dur=0.35, rel=0.25, pan=-0.1, wet=0.45)


@sound('poke', SAY, 1.4)
def poke(m):
    # Two knocks on a door, and a chime to say it is for you.
    m.take('things/knocks.wav', 0, 1, start=6.885, dur=0.31, rel=0.05, lp=9000, wet=0.2)
    m.note('chime', 'A5', 0.4, 0.15, dur=0.3, rel=0.22, pan=-0.1, wet=0.4)
    m.note('chime', 'D6', 0.5, 0.17, dur=0.4, rel=0.25, pan=0.1, wet=0.4)


@sound('bottle', SAY, 1.2)
def bottle(m):
    # Its cork, pulled.
    m.take('things/corks.wav', 0, 1, start=5.8, dur=0.35, rel=0.1, wet=0.25)


@sound('reaction', TOUCH, 0.7)
def reaction(m):
    m.note('kalimba', 'A5', 0, 0.8, dur=0.06, rel=0.05, pan=-0.15, wet=0.2)
    m.note('kalimba', 'D6', 0.055, 1, dur=0.14, rel=0.08, pan=0.15, wet=0.25)


@sound('cheer', SOFT, 0.9)
def cheer(m):
    m.take('things/hands.wav', 0, 1, start=3.68, dur=0.6, rel=0.1, wet=0.08)


@sound('cheers', SAY, 2.0)
def cheers(m):
    m.take('things/crowd.wav', 0, 1, start=0.43, dur=1.25, rel=0.3, attack=0.05, lp=9000, wet=0.1)


@sound('cowbell', SAY, 0.75)
def cowbell(m):
    for at, g in ((0, 1), (0.19, 0.75)):
        m.take('things/cowbell.wav', at, g, start=16.735, dur=0.32, rel=0.05, rate=0.9, wet=0.1)


# --- A rider's own controls: clicks, right at the bars -----------------------


@sound('mic-on', SOFT, 0.9)
def mic_on(m):
    m.take('things/switches.wav', 0, 1, start=3.825, dur=0.14, rel=0.03, lp=8000, wet=0.2)
    thumb(m, 'D5', 0.03, 0.35, dur=0.06, rel=0.05)
    thumb(m, 'A5', 0.1, 0.45, dur=0.15, rel=0.1)


@sound('mic-off', SOFT, 0.9)
def mic_off(m):
    m.take('things/switches.wav', 0, 1, start=3.825, dur=0.14, rel=0.03, lp=3500, rate=0.8, wet=0.2)
    thumb(m, 'A4', 0.03, 0.4, dur=0.06, rel=0.05, lp=3000)
    thumb(m, 'D4', 0.1, 0.5, dur=0.15, rel=0.1, lp=2500)


@sound('on', TOUCH, 0.45, 'booth')
def on(m):
    m.take(CLICKS + 'wood_click3_vl1.wav', 0, 0.6, dur=0.05, rel=0.03, lp=5000)
    m.note('violins-pizz', 'D5', 0.0, 0.7, dur=0.07, rel=0.05, layer='v2', lp=4000)


@sound('off', TOUCH, 0.45, 'booth')
def off(m):
    m.take(CLICKS + 'wood_click3_vl1.wav', 0, 0.6, dur=0.05, rel=0.03, lp=2500, rate=0.72)
    m.note('violins-pizz', 'A4', 0.0, 0.7, dur=0.06, rel=0.05, layer='v2', lp=2500)


def shift(rate, lp):
    def score(m):
        m.take('things/clicks.wav', 0, 1, start=10.485, dur=0.1, rel=0.03, rate=rate, lp=lp, hp=200)

    return score


sound('shift-up', TOUCH, 0.32, 'booth')(shift(1.15, 9000))
sound('shift-down', TOUCH, 0.35, 'booth')(shift(0.82, 5000))


@sound('shutter', SOFT, 0.55, 'booth')
def shutter(m):
    m.take('things/shutter.wav', 0, 1, start=6.37, dur=0.35, rel=0.03, rate=1.2, lp=9000, wet=0.1)


@sound('equip', SOFT, 1.1)
def equip(m):
    # A cleat going in, and it is yours.
    m.take('things/latch.wav', 0, 0.9, start=0.315, dur=0.12, rel=0.03, lp=7000, wet=0.2)
    m.note('chime', 'A5', 0.06, 0.45, dur=0.3, rel=0.22, wet=0.4)
    m.note('chime', 'E6', 0.06, 0.25, dur=0.3, rel=0.22, pan=0.2, wet=0.4)


# --- Trouble, and its end: a piano, low strings under it -------------------------------------------


@sound('fault', CALL, 1.6)
def fault(m):
    # Falling, and said twice: no other sound has that rhythm.
    for at in (0, 0.42):
        for n, low, t, dur in (('F4', 'F3', 0, 0.12), ('D4', 'D3', 0.14, 0.22)):
            m.note('piano', n, at + t, 0.9, dur=dur, rel=0.1, layer='vl3', lp=3500, wet=0.22)
            m.note('violas', n, at + t, 0.5, dur=dur, rel=0.07, layer='v2', attack=0.015, pan=0.2, wet=0.25)
            m.note('cellos', low, at + t, 0.5, dur=dur, rel=0.07, layer='v3', attack=0.015, pan=-0.2, wet=0.25)


@sound('recover', SAY, 2.0)
def recover(m):
    for i, n in enumerate(['D4', 'A4', 'D5', 'F#5']):
        m.note('piano', n, 0.1 * i, 0.75, dur=0.9, rel=0.4, layer='vl2', pan=-0.2 + 0.13 * i, wet=0.35)
    m.note('cellos', 'D4', 0.15, 0.35, dur=0.7, rel=0.4, layer='v3', attack=0.25, wet=0.4)
    m.note('violas', 'A4', 0.15, 0.35, dur=0.7, rel=0.4, layer='v2', attack=0.25, wet=0.4)


# --- The lounge: the thing itself --------------------------------------------


@sound('cuckoo', SAY, 1.5)
def cuckoo(m):
    # Two little pipes, as in the clock, and the knock of their bellows.
    for n, at, dur in (('F#5', 0, 0.17), ('D5', 0.34, 0.3)):
        m.note('ocarina', n, at, 1, dur=dur, rel=0.07, lp=3500, wet=0.25)
        m.take(CLICKS + 'wood_click3_vl1.wav', at, 0.25, dur=0.05, rel=0.03, lp=4000)


@sound('purr', SAY, 1.7, 'booth')
def purr(m):
    m.take('things/purr.mp3', 0, 1, start=4.0, dur=1.2, rel=0.15, attack=0.15, wet=0.05)


@sound('blub', SOFT, 0.7)
def blub(m):
    m.take('things/bubbles.wav', 0, 1, start=6.83, dur=0.3, rel=0.06, lp=8000, wet=0.25)


@sound('lamp', SOFT, 0.5, 'booth')
def lamp(m):
    m.take('things/switches.wav', 0, 1, start=4.435, dur=0.2, rel=0.04, lp=8000, wet=0.25)


@sound('stove', SOFT, 1.1, 'booth')
def stove(m):
    m.take('things/gas.wav', 0, 1, start=6.97, dur=0.5, rel=0.2, lp=9000, wet=0.1)


@sound('window', SOFT, 1.5)
def window(m):
    m.take(MARKTREE + 'windchimes_fastAsc1.wav', 0, 1, start=0.1, dur=0.5, rel=0.3, lp=9000, hp=500, wet=0.3)


@sound('swish', TOUCH, 0.5, 'booth')
def swish(m):
    m.take('things/whip.wav', 0, 1, start=1.7, dur=0.22, rel=0.05, attack=0.06, lp=6000, hp=250)
