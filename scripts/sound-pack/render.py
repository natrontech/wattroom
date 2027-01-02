"""Renders the score (score.py) to one MP3 a sound: `render.py OUT [name ...]`."""
import os
import subprocess
import sys
import tempfile
from multiprocessing import Pool

import numpy as np
import soundfile as sf

from score import SOUNDS
from studio import SR, Mix, loudness, true_peak

FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')


def render(job):
    out, name = job
    score, lufs, seconds, space, master = SOUNDS[name]
    m = Mix(seconds, space)
    score(m)
    x = m.master(lufs, **master)
    with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
        sf.write(wav.name, x, SR, subtype='PCM_24')
        mp3 = os.path.join(out, name + '.mp3')
        subprocess.run([FFMPEG, '-y', '-v', 'error', '-i', wav.name, '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '3', '-map_metadata', '-1', mp3], check=True)
    hz = np.fft.rfftfreq(len(x), 1 / SR)
    power = np.abs(np.fft.rfft(x.mean(1))) ** 2
    return name, loudness(x), 20 * np.log10(true_peak(x)), seconds, (hz * power).sum() / power.sum(), os.path.getsize(mp3)


if __name__ == '__main__':
    out, names = sys.argv[1], sys.argv[2:] or list(SOUNDS)
    os.makedirs(out, exist_ok=True)
    with Pool() as pool:
        rows = pool.map(render, [(out, n) for n in names], chunksize=1)
    for name, lufs, peak, seconds, centre, size in rows:
        print(f'{name:16} {lufs:6.1f} LUFS {peak:6.1f} dBTP {seconds:5.2f} s  centre {centre:5.0f} Hz {size / 1024:5.0f} KB')
    print(len(rows), 'sounds,', sum(r[5] for r in rows) // 1024, 'KB')
