"""What note each take really sounds: tuning.json for studio.py.

The libraries' names are not enough: some count octaves from one lower, and a
kalimba is up to half a semitone off what it says. Run once over $TAKES.
"""
import collections
import glob
import json
import os
import re
from multiprocessing import Pool

import numpy as np
import soundfile as sf

TAKES = os.environ.get('TAKES', 'takes')
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
V, O = 'vcsl/*/*/', 'vsco/'
WHERE = {
    'chime': V + 'Hand Chimes/*.wav',
    'kalimba': V + 'Kalimba, *a/*.wav',
    'vibes': V + 'Vibraphone/Soft Mallets/*.wav',
    'glock': V + 'Glockenspiel/*.wav',
    'harp': V + 'Concert Harp/*.wav',
    'ocarina': V + 'Ocarina, Small/Staccato/*.wav',
    'piano': V + 'Grand Piano, Steinway B/Sus/*.wav',
    'timpani': V + 'Timpani 1/Hit/*.wav',
    'roll': V + 'Timpani 1/Roll/*.wav',
    'horn': O + 'Brass/F Horn/sus/*.wav',
    'horn-short': O + 'Brass/F Horn/stac/*.wav',
    'trumpet': O + 'Brass/Trumpet/sus/*.wav',
    'trumpet-short': O + 'Brass/Trumpet/stac/*.wav',
    'trombone': O + 'Brass/Tenor Trombone/sus/*.wav',
    'trombone-short': O + 'Brass/Tenor Trombone/stac/*.wav',
    'tuba': O + 'Brass/Tuba/sus/*.wav',
    'violins': O + 'Strings/Violin Section/susVib/*.wav',
    'violins-pizz': O + 'Strings/Violin Section/Pizz/*.wav',
    'violas': O + 'Strings/Viola Section/susvib/*.wav',
    'cellos': O + 'Strings/Cello Section/susvib/*.wav',
    'cellos-pizz': O + 'Strings/Cello Section/pizzT/*.wav',
    'bass-pizz': O + 'Strings/Solo Contrabass/Pizz/*.wav',
}
#: A bar or a tine rings at one pitch and its overtones are not in tune with it.
BARS = {'chime', 'kalimba', 'vibes', 'glock'}
NAMED = re.compile(r'(?:^|_)([A-G]#?)(-?\d)(?=[_.])')


def midi(hz):
    return 69 + 12 * np.log2(hz / 440)


def sour(x, sr, on):
    """How loud a bar's second pitch is beside its first, dB, at its worst: many a
    tine rings at two a few cents apart, and the two beat like a toy."""
    worst = -99.0
    for at in (0, 0.08, 0.2):
        seg = x[on + int(at * sr) :][: int(0.25 * sr)]
        spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 1 << 18))
        hz = np.fft.rfftfreq(1 << 18, 1 / sr)
        spec[hz < 150] = 0
        top = spec.argmax()
        beside = (np.abs(hz - hz[top]) > 13) & (np.abs(12 * np.log2(np.maximum(hz, 1) / hz[top])) < 3)
        worst = max(worst, 20 * np.log10(spec[beside].max() / spec[top]))
    return worst


def measure(job):
    inst, path = job
    x, sr = sf.read(path, always_2d=True)
    x = x.mean(1)
    on = int(np.argmax(np.abs(x) > 0.1 * np.abs(x).max()))
    seg = x[on + int(0.05 * sr) : on + int(0.55 * sr)]
    if len(seg) < 0.08 * sr:
        seg = x[on:]
    n = 1 << 17
    spec, hz = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n)), np.fft.rfftfreq(n, 1 / sr)

    def peak(lo, hi):
        band = np.flatnonzero((hz > lo) & (hz < hi))
        top = band[np.argmax(spec[band])] if len(band) else 0
        return spec[top], hz[top]

    if inst in ('timpani', 'roll'):
        return inst, path, midi(peak(60, 200)[1]), None, -99
    named = NAMED.search(os.path.basename(path))
    if not named:
        return None
    label, heard = 12 * (int(named[2]) + 1) + NAMES.index(named[1]), {}
    for octave in (-12, 0, 12, 24):
        at = 440 * 2 ** ((label + octave - 69) / 12)
        if not 30 < at < 6000:
            continue
        near = lambda f: peak(f * 0.955, f * 1.045)  # noqa: E731
        score, found = near(at)
        if inst not in BARS:
            # Off its strongest harmonic: a short note's fundamental is hardly there.
            found = max((near(at * h) + (h,) for h in range(1, 5)), key=lambda p: p[0])
            found = found[1] / found[2]
            score = sum(near(at * h)[0] for h in range(1, 9)) - sum(near(at * (h + 0.5))[0] for h in range(1, 8))
        heard[octave] = score, midi(found) - label - octave
    return inst, path, label, heard, sour(x, sr, on) if inst in BARS else -99


if __name__ == '__main__':
    os.chdir(TAKES)
    jobs = [(i, f) for i, g in WHERE.items() for f in sorted(glob.glob(g))]
    with Pool() as pool:
        found = [r for r in pool.imap_unordered(measure, jobs, 8) if r]
    out = {}
    for inst in WHERE:
        mine = sorted((r for r in found if r[0] == inst), key=lambda r: r[1])
        if inst in ('timpani', 'roll'):
            out[inst] = [{'f': f, 'm': round(at), 'dev': at - round(at)} for _, f, at, *_ in mine]
            continue
        # One library counts octaves one way: a take that disagrees was misheard.
        best = [max(heard, key=lambda o: heard[o][0]) for *_, heard, _ in mine]
        octave = collections.Counter(best).most_common(1)[0][0]
        out[inst] = [{'f': f, 'm': label + octave, 'dev': heard[octave][1], 'sour': beats} for _, f, label, heard, beats in mine if octave in heard]
        print(f'{inst:15} {len(mine):3} takes, labels {octave:+} semitones')
    with open('tuning.json', 'w') as f:
        json.dump(out, f)
