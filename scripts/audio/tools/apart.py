"""How far apart pieces of music are, and whether the calls of the map rub against them. Measures only.

    python scripts/audio/tools/apart.py <folder with the cues> [seconds from the start, default 3]

For each pair: how alike their notes are (energy of the twelve notes, each piece in its own key) and how alike their
colour is (energy in 24 bands). 1.00 is the same. Then how many new sounds begin in the opening. Then, for every call of
the seasons and the news over every piece: the share of seconds in which one of the three strongest notes of the music
lies a half step from a note of that call and is not in the call itself."""
import sys
from pathlib import Path

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import dsp  # noqa: E402
from dsp import SR  # noqa: E402

PIECES = ("music-calm", "music-travel", "music-almadena-calm", "music-almadena-travel", "music-tallas-calm", "music-tallas-travel", "music-morivik-calm", "music-morivik-travel")
CALLS = {"spring, summer": (9, 2, 6, 4), "autumn, winter": (9, 2, 5, 4), "good news": (2, 6, 9, 4), "bad news 1": (5, 4, 9), "bad news 2": (2, 10), "battle": (2, 9)}
SHORT = lambda n: n.replace("music-", "").replace("almadena", "alm").replace("tallas", "tal").replace("morivik", "mor")


def power(x):
    n = 16384
    y = x[:max(1, len(x) // (n // 2) - 1) * (n // 2) + n // 2]
    fr = np.stack([y[i:i + n] * np.hanning(n) for i in range(0, len(y) - n + 1, n // 2)])
    return np.fft.rfftfreq(n, 1 / SR), (np.abs(np.fft.rfft(fr, axis=1)) ** 2).mean(0)


def notes(x):
    """Energy of the twelve notes, C first, from 100 Hz to 2.5 kHz, taking only the tops of the spectrum."""
    f, p = power(x)
    top = (p > np.roll(p, 1)) & (p >= np.roll(p, -1)) & (f > 100) & (f < 2500)
    pc = np.round(69 + 12 * np.log2(f[top] / 440)).astype(int) % 12
    return np.bincount(pc, np.sqrt(p[top]), 12)


def colour(x):
    f, p = power(x)
    edges = np.geomspace(50, 12000, 25)
    v = 10 * np.log10(np.array([p[(f >= a) & (f < b)].sum() for a, b in zip(edges, edges[1:])]) + 1e-9)
    return np.maximum(v - v.max(), -60) + 60


def strokes(x):
    """How many new sounds begin: rises of 6 dB or more within 0.03 s, over 200 Hz, at least 0.07 s apart."""
    k = SR // 100
    y = dsp.filt(x, "highpass", 200)
    e = 10 * np.log10((y[:len(y) // k * k].reshape(-1, k) ** 2).mean(1) + 1e-9)
    up, last, n = e[3:] - e[:-3], -9, 0
    for i in np.flatnonzero((up > 6) & (e[3:] > e.max() - 30)):
        n, last = n + (i - last > 7), i
    return n


def alike(a, b):
    a, b = a - a.mean(), b - b.mean()
    return float(a @ b / np.sqrt((a @ a) * (b @ b)))


if __name__ == "__main__":
    folder, secs = Path(sys.argv[1]), float(sys.argv[2]) if len(sys.argv) > 2 else 3.0
    got = {n: dsp.load(next(folder.glob(f"{n}-1.mp3"))) for n in PIECES if list(folder.glob(f"{n}-1.mp3"))}
    head = {n: x[int(0.25 * SR):int((0.25 + secs) * SR)] for n, x in got.items()}
    for what, make in (("notes", notes), ("colour", colour)):
        for part, src in ((f"first {secs:.0f} s", head), ("whole piece", got)):
            v = {n: make(x) for n, x in src.items()}
            print(f"\n{what}, {part}\n{'':12s}" + "".join(f"{SHORT(n):>11s}" for n in v))
            for a in v:
                print(f"{SHORT(a):12s}" + "".join(f"{alike(v[a], v[b]):11.2f}" for b in v))
    print(f"\nnew sounds in the first {secs:.0f} s\n{'':16s}" + "".join(f"{strokes(x):11d}" for x in head.values()))
    print("\nseconds in which the music leans on a note a half step from the call, %")
    print(f"{'':16s}" + "".join(f"{SHORT(n):>11s}" for n in got))
    strong = {n: [set(np.argsort(notes(x[i:i + SR]))[-3:]) for i in range(0, len(x) - 3 * SR, SR)] for n, x in got.items()}
    for c, ns in CALLS.items():
        near = {(k + s) % 12 for k in ns for s in (-1, 1)} - set(ns)
        print(f"{c:16s}" + "".join(f"{100 * np.mean([bool(near & s) for s in strong[n]]):11.0f}" for n in got))
