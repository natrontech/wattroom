"""The studio the sound pack is made in: tuned samples, rooms, a mix, a master.

Takes are CC0 recordings (web/src/lib/sound/pack/SOURCES.md). Nothing here makes
a tone: every sound is something somebody struck, blew, bowed or filmed.
"""
import functools
import glob
import json
import os
import re

import numpy as np
import pyloudnorm
import soundfile as sf
from scipy import signal

SR = 48_000
TAKES = os.environ.get('TAKES', 'takes')
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']


def midi(note):
    m = re.fullmatch(r'([A-G]#?)(-?\d)', note)
    return 12 * (int(m[2]) + 1) + NAMES.index(m[1])


def db(x):
    return 10 ** (x / 20)


@functools.lru_cache(maxsize=None)
def load(path, trim=True):
    """A take as stereo at SR, from its first moment unless told otherwise, its loudest sample at 1."""
    x, sr = sf.read(path, always_2d=True)
    x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    if sr != SR:
        g = np.gcd(sr, SR)
        x = signal.resample_poly(x, SR // g, sr // g)
    peak = np.abs(x).max()
    if not trim:
        return x / peak
    at = int(np.argmax(np.abs(x).max(1) > 0.02 * peak))
    return x[max(0, at - int(0.002 * SR)) :] / peak


@functools.lru_cache(maxsize=None)
def tuning():
    """Every pitched take and the note it really sounds (tune.py)."""
    with open(os.path.join(TAKES, 'tuning.json')) as f:
        return json.load(f)


def env(n, dur, rel, attack=0.0):
    """Held for `dur`, then let go: an exponential release, never a cut."""
    t = np.arange(n) / SR
    e = np.where(t < dur, 1.0, np.exp(-(t - dur) / rel))
    if attack:
        e *= np.clip(t / attack, 0, 1) ** 2 * (3 - 2 * np.clip(t / attack, 0, 1))
    return e[:, None]


def shape(x, lp=None, hp=None):
    if lp:
        x = signal.sosfilt(signal.butter(2, lp, 'low', fs=SR, output='sos'), x, axis=0)
    if hp:
        x = signal.sosfilt(signal.butter(2, hp, 'high', fs=SR, output='sos'), x, axis=0)
    return x


def place(x, pan, width=1.0):
    """Narrowed to `width`, then set at `pan` at even power."""
    mid, side = x.mean(1), (x[:, 0] - x[:, 1]) / 2 * width
    a = (pan + 1) * np.pi / 4
    return np.stack([(mid + side) * np.cos(a), (mid - side) * np.sin(a)], 1) * np.sqrt(2)


def resample(x, ratio):
    """Played `ratio` times as fast, band-limited."""
    if abs(ratio - 1) < 1e-4:
        return x
    n = len(x)
    if ratio > 1:
        x = signal.sosfilt(signal.butter(6, min(0.98, 0.95 / ratio), 'low', output='sos'), x, axis=0)
    at = np.arange(0, n - 1, ratio)
    i = at.astype(int)
    # Cubic between samples: a straight line between them dulls and dirties the top.
    i1 = np.clip(np.stack([i - 1, i, i + 1, i + 2]), 0, n - 1)
    f = (at - i)[:, None]
    p0, p1, p2, p3 = x[i1[0]], x[i1[1]], x[i1[2]], x[i1[3]]
    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))


@functools.lru_cache(maxsize=None)
def room(rt, bright, seed, predelay=0.008):
    """A room's answer: a few early walls, then a tail that darkens as it goes."""
    rng = np.random.default_rng(seed)
    n = int((rt * 1.3 + 0.05) * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for lo, hi, k in ((90, 300, 0.9), (300, 1200, 1.0), (1200, 4000, 0.75), (4000, 12000, 0.4 * bright)):
        sos = signal.butter(2, (lo, hi), 'band', fs=SR, output='sos')
        out += signal.sosfilt(sos, rng.standard_normal((n, 2)), axis=0) * (k * np.exp(-6.9 * t / (rt * (0.55 + 0.45 * k))))[:, None]
    out *= np.clip(t / 0.012, 0, 1)[:, None]
    out /= np.sqrt((out**2).sum(0)).mean()
    for i in range(7):
        at = int((0.004 + 0.006 * i + 0.004 * rng.random()) * SR)
        out[at, i % 2] += 0.22 * 0.8**i
        out[at + 31, 1 - i % 2] += 0.12 * 0.8**i
    return np.concatenate([np.zeros((int(predelay * SR), 2)), out])


ROOMS = {
    'booth': (0.28, 0.6, 1),  # a rider's own controls: right at the bars
    'studio': (0.75, 0.8, 2),  # what people and the ride say
    'hall': (1.7, 1.0, 3),  # a mountain, a medal
}


class Mix:
    def __init__(self, seconds, space='studio'):
        self.dry = np.zeros((int((seconds + 3) * SR), 2))
        self.wet = np.zeros_like(self.dry)
        self.space, self.seconds = space, seconds

    def add(self, x, at=0.0, gain=1.0, pan=0.0, wet=0.2, width=1.0):
        i = int(at * SR)
        x = place(x, pan, width)[: len(self.dry) - i] * gain
        self.dry[i : i + len(x)] += x
        self.wet[i : i + len(x)] += x * wet
        return self

    def note(self, inst, note, at=0.0, gain=1.0, dur=0.3, rel=0.12, layer='', lp=None, hp=None, attack=0.0, skip=0.0, **mix):
        """`note` on `inst`, from the take nearest it. `layer` picks a dynamic by name."""
        want = midi(note) if isinstance(note, str) else note
        takes = [t for t in tuning()[inst] if re.search(layer, t['f']) and abs(t['dev']) < 0.6 and t.get('sour', -99) < -15]
        near = min(takes, key=lambda t: (abs(t['m'] + t['dev'] - want), t['f']))
        x = load(os.path.join(TAKES, near['f']))[int(skip * SR) :]
        x = resample(x[: int((dur + 8 * rel + 0.1) * SR * 2.2)], 2 ** ((want - near['m'] - near['dev']) / 12))
        x = x[: int((dur + 7 * rel) * SR)]
        x = x / (np.abs(x).max() or 1)
        return self.add(shape(x * env(len(x), dur, rel, attack), lp, hp), at, gain, **mix)

    def take(self, path, at=0.0, gain=1.0, start=0.0, dur=0.5, rel=0.06, rate=1.0, lp=None, hp=None, attack=0.0, **mix):
        """A recording as it is: `start` seconds in, for `dur`."""
        x = load(sorted(glob.glob(os.path.join(TAKES, path)))[0], trim=False)[int(start * SR) :]
        x = resample(x[: int((dur + 7 * rel) * SR * max(1, rate)) + 8], rate)
        x = x / (np.abs(x[: int((dur + rel) * SR)]).max() or 1)
        return self.add(shape(x * env(len(x), dur, rel, attack), lp, hp), at, gain, **mix)

    def master(self, lufs, lp=15_000):
        """The room added, its edges softened, then set to `lufs` under -1.5 dBTP."""
        ir = room(*ROOMS[self.space])
        x = self.dry + signal.oaconvolve(self.wet, ir, axes=0)[: len(self.dry)]
        x = shape(x, lp=lp, hp=70)
        x = x[: int(self.seconds * SR)]
        # A touch of tape: the peaks round off together, so the layers glue.
        peak = np.abs(x).max()
        x = np.tanh(1.1 * x / peak) / 1.1
        fade = int(min(0.25, self.seconds * 0.3) * SR)
        x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None] ** 2
        x *= db(lufs - loudness(x))
        over = true_peak(x) - db(-1.5)
        return x * (db(-1.5) / true_peak(x)) if over > 0 else x


def true_peak(x):
    return np.abs(signal.resample_poly(x, 4, 1, axis=0)).max()


def loudness(x):
    """BS.1770 over the sound's own length, however short: the gate's 400 ms is padded."""
    pad = max(len(x), int(0.45 * SR))
    return pyloudnorm.Meter(SR).integrated_loudness(np.pad(x, ((0, pad - len(x)), (0, 0))))
