"""Measures candidate recordings from Freesound, so that an agent who cannot hear can choose between them.

    python scripts/audio/build.py look --cache <dir>

For each one: does its page say CC0, how long is it, and what single sounds are in it, with their time,
length, level, middle of the spectrum, share of energy from 500 Hz to 4 kHz, and pitch if it has one.
Writes nothing to assets/audio/. Put the numbers to look at in CANDIDATES."""
import hashlib
import re
import time

import numpy as np

import dsp
from dsp import SR
from sources import get

CANDIDATES = {
    "horses": [547967, 527430, 583261, 175356, 564628, 347036, 275388],
    "blow": [211450, 369711, 343164, 325267, 325271, 250539, 389811, 504626, 346695, 266346, *range(569714, 569724)],
    "drops": [587443, 344420, 477435, 830152, 204363],
    "crowd": [521830, 521831, 521832, 101871, 395583, 491405, 173945, 173944, 435716, 57204, 274510, 391364, 214147, 324756],
    "one man": [325548, 556976, 221544, 128227, 610998, 256603, 218895, 257706, 527737, 511023, 474651, 319139, 342229, 460036, 877934, 427972, 839522, 874593, *range(547198, 547210)],
    "bows": [394180, 394178, 384918, 384917, 384916, 384915, 536068, 222608, 534945, 534948],
    "arrows": [388036, 384908, 384909, 384910, 384911, 384912, 384913, 384914, 521242, 321129, 708223, 179996, 174633, 79391, 427823, 352719, 60013, 788990],
    "running": [612143, 361172, 326640, 719572],
    "wind": [146436, 215853, 620099, 620100, 666175, 454364, 843069, 845415],
}
WHOLE = ("horses", "crowd", "running", "wind")          # these get a line of levels over time as well


def pitch_of(x):
    """Strongest pitch from 70 to 700 Hz and how clear it is, from 0 to 1."""
    k = int(0.06 * SR)
    if len(x) < 2 * k:
        return 0, 0.0
    e = np.convolve(x ** 2, np.ones(k), "valid")
    i = min(int(np.argmax(e)), len(x) - k)
    y = x[i:i + k] - x[i:i + k].mean()
    a = np.correlate(y, y, "full")[k - 1:] / (np.sum(y ** 2) + 1e-12)
    lo, hi = SR // 700, SR // 70
    j = lo + int(np.argmax(a[lo:hi]))
    return round(SR / j), round(float(a[j]), 2)


def about(x):
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return round(float((p * f).sum() / (p.sum() + 1e-12))), round(float(100 * p[(f >= 500) & (f < 4000)].sum() / (p.sum() + 1e-12)))


def events(x, gap=0.12):
    """Stretches of sound that stand 12 dB or more over the quiet of the recording, split at gaps."""
    k = SR // 100
    e = 10 * np.log10((dsp.filt(x, "highpass", 120)[:len(x) // k * k].reshape(-1, k) ** 2).mean(1) + 1e-12)
    floor = max(np.percentile(e, 15) + 12, e.max() - 38)
    on = np.flatnonzero(e > floor)
    out = []
    for i in on:
        if out and i - out[-1][1] <= gap * 100:
            out[-1][1] = i
        else:
            out.append([i, i])
    return [(a * k, (b + 1) * k, float(e[a:b + 1].max())) for a, b in out if b - a >= 1]


def look(cache):
    for group, ids in CANDIDATES.items():
        print(f"\n### {group}", flush=True)
        for n in ids:
            try:
                html = get(f"https://freesound.org/s/{n}/").decode("utf8", "replace")
                free = "creativecommons.org/publicdomain/zero/" in html
                m = re.search(rf"previews/\d+/{n}_(\d+)-", html)
                title = re.search(r"<title>(.*?)</title>", html, re.S)
                title = " ".join(title[1].split()) if title else "?"
                told = re.search(r'name="description" content="(.*?)"', html, re.S)
                print(f"\n{n} user {m[1] if m else '?'} {'CC0' if free else 'NOT CC0'} | {title} | {' '.join(told[1].split())[:300] if told else ''}")
                if not free or not m:
                    continue
                f = cache / "freesound" / f"{n}.mp3"
                if not f.exists():
                    f.parent.mkdir(parents=True, exist_ok=True)
                    f.write_bytes(get(f"https://cdn.freesound.org/previews/{n // 1000}/{n}_{m[1]}-hq.mp3"))
                    time.sleep(1)
                x = dsp.load(f)
                print(f"  sha {hashlib.sha256(f.read_bytes()).hexdigest()} | {len(x) / SR:.2f} s | peak {20 * np.log10(np.abs(x).max() + 1e-9):.1f} dB | middle, share: {about(x)}")
                ev = events(x)
                print(f"  {len(ev)} sounds [at s, length s, dB, middle Hz, share %, pitch Hz, clear]:")
                rows = [f"{a / SR:.2f} {(b - a) / SR:.2f} {db:.0f} {about(x[a:b])[0]} {about(x[a:b])[1]} {pitch_of(x[a:b])[0]} {pitch_of(x[a:b])[1]}" for a, b, db in ev[:60]]
                for i in range(0, len(rows), 5):
                    print("   " + " | ".join(rows[i:i + 5]))
                if group in WHOLE:
                    k = SR // 2
                    print("  each half second, dB and middle Hz: " + " ".join(f"{10 * np.log10(np.mean(x[i:i + k] ** 2) + 1e-12):.0f}/{about(x[i:i + k])[0]}" for i in range(0, min(len(x) - k, 120 * k), k)))
            except Exception as e:
                print(f"  {n}: {type(e).__name__}: {e}")
            time.sleep(1.5)
