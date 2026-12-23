"""Two loops for an army on the move, heard from close by: its feet and gear, and its murmur. Made of CC0
recordings, with a little breath made in code.

The game's player folds the last FOLD seconds of an MP3 loop into its start (src/audio/loop.ts). So each
loop is made FOLD longer than it will play, and for the feet the part that plays is a whole number of
steps. Without that the march would trip over itself at every turn."""
import numpy as np

import dsp
from clash import choke, slices
from dsp import SR

FOLD = 0.25
PACE = 110                  # steps a minute
BEATS = 30                  # 16.4 seconds
LEAD = 2.0                  # made at each end and mostly thrown away, so both ends of the loop are full crowd


def feet(src, seed):
    """About 260 men. Seven in ten keep roughly to the beat, the rest walk as they like. Gear knocks with
    the steps but later and looser."""
    r = np.random.default_rng(seed)
    beat = 60 / PACE
    seconds = BEATS * beat + FOLD
    fs = lambda k: dsp.filt(dsp.load(src.freesound(k)), "highpass", 90)
    mail = [dsp.norm(dsp.fade(fs(f"mailstep{i}"), 0.001, 0.05)) for i in range(12)]
    grass, dirt = slices(fs("grass"), gap=0.25, longest=0.4, floor=0.2), slices(fs("dirt"), gap=0.25, longest=0.4, floor=0.2)
    gear = slices(fs("gear"), gap=0.12, longest=0.45, floor=0.1) + slices(fs("plates"), gap=0.12, longest=0.45, floor=0.1)
    buckle = [dsp.norm(fs("buckle"))]
    rims = [choke(dsp.resample(b, 2 ** (r.uniform(-7, -2) / 12)), 0.12) for b in slices(fs("crowbar")) + slices(fs("machete"))[:12]]
    print("  cut:", {k: len(v) for k, v in (("mail steps", mail), ("grass", grass), ("dirt", dirt), ("gear", gear), ("rims", rims))})

    def crowdlike(pool, n, near, far, semis):
        """n copies of the pool's sounds, each from another man: pitch, distance, place."""
        out = []
        for _ in range(n):
            x = dsp.resample(pool[r.integers(len(pool))], 2 ** (r.uniform(-semis, semis) / 12))
            x = x / np.sqrt((x ** 2).mean()) * 0.1                     # by weight, not by peak, so no man stands out
            a = (r.uniform(-0.95, 0.95) + 1) * np.pi / 4
            y = dsp.far(np.clip(x, -0.5, 0.5), r.uniform(near, far), 10)
            out.append(np.stack([y * np.cos(a), y * np.sin(a)], 1))
        return out

    kinds = [(crowdlike(mail, 90, 10, 32, 2.5), 0.45, 1.0), (crowdlike(grass, 70, 10, 32, 3), 0.33, 0.9), (crowdlike(dirt, 70, 10, 32, 3), 0.22, 0.9)]
    metal = [(crowdlike(gear, 110, 10, 30, 3), 0.62, 0.62), (crowdlike(buckle, 40, 10, 26, 4), 0.2, 0.5), (crowdlike(rims, 50, 14, 34, 2), 0.18, 0.4)]
    pick = lambda table: table[r.choice(len(table), p=[t[1] for t in table])]
    long = seconds + 2 * LEAD
    bus = dsp.Bus(long)
    for man in range(260):
        keeps = r.random() < 0.72
        own = r.normal(0, 0.045) if keeps else r.uniform(0, beat)      # how far off the beat he walks
        rate = beat if keeps else beat * r.uniform(0.93, 1.07)
        k = np.arange(int(long / rate) + 2)
        for t in own + (k - 1) * rate + r.normal(0, 0.03 if keeps else 0.05, len(k)):
            pool, _, g = pick(kinds)
            bus.add(pool[r.integers(len(pool))], t, g * r.uniform(0.6, 1))
            if r.random() < 0.1:                                       # few enough that single clanks are still heard
                pool, _, g = pick(metal)
                bus.add(pool[r.integers(len(pool))], t + r.uniform(0, 0.22), g * r.uniform(0.9, 2.2))
    x = dsp.echo(bus.b, dsp.space(0.5, seed, 250, 3500, early=0.4), 0.1)[:bus.n]
    # Weight below, but most of it where a phone's speaker works.
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 110), 1100, 6, 0.5), 3500, -11)
    return even(cut(x, seconds))


def murmur(src, seed, seconds=16.0):
    """Two recordings of talking crowds, chopped into pieces a third of a second long, moved down in pitch
    and body size, shuffled and laid six deep. No sentence survives, and the lighter voices sink towards
    men's. Breath under it is made in code."""
    r = np.random.default_rng(seed)
    seconds += FOLD
    long = seconds + 2 * LEAD
    talk = [dsp.filt(dsp.load(src.freesound(k), 2), "highpass", 80) for k in ("foyer", "hall")]
    low = []
    for x in talk:
        for s in (-3.5, -5.0, -6.5):
            y = np.stack([dsp.through(x[:, c], f"rubberband=pitch={2 ** (s / 12):.5f}:formant=shifted") for c in (0, 1)], 1)
            low.append(y / np.sqrt((y ** 2).mean()) * 0.1)
    print("  level swing of the talk as recorded, dB:", [life(x) for x in talk], "| a noise of the same kind:", life(r.standard_normal(SR * 5)))
    low = [dsp.limit(y, -8) for y in low]
    band = lambda x, lo, hi: float(np.mean(dsp.filt(dsp.filt(x, "highpass", lo, 4), "lowpass", hi, 4) ** 2))
    for name, ys in (("as recorded", talk), ("lowered", low)):
        print(f"  {name}: a man's usual pitch (85 to 155 Hz) against a woman's (165 to 255 Hz):",
              f"{10 * np.log10(np.mean([band(y, 85, 155) for y in ys]) / np.mean([band(y, 165, 255) for y in ys])):+.1f} dB")
    bus = dsp.Bus(long)
    for layer in range(6):
        t = -r.uniform(0, 0.4)
        while t < long:
            y = low[r.integers(len(low))]
            n = int(r.uniform(0.24, 0.42) * SR)
            i = r.integers(0, len(y) - n)
            piece = dsp.fade(y[i:i + n], 0.09, 0.09)
            bus.add(piece[:, ::-1] if r.random() < 0.5 else piece, t, r.uniform(0.7, 1))
            t += n / SR - 0.09
    level = np.sqrt((bus.b ** 2).mean())
    for t in np.arange(0, long, 0.11):
        n = int(r.uniform(0.5, 1.0) * SR)
        b = dsp.filt(dsp.filt(r.standard_normal(n), "highpass", 500, 1), "lowpass", 2200, 1) * np.sin(np.pi * np.linspace(0, 1, n)) ** 1.5
        bus.add(b / np.sqrt((b ** 2).mean()), t + r.uniform(-0.05, 0.05), 0.06 * level * r.uniform(0.5, 1), r.uniform(-0.9, 0.9))
    x = dsp.echo(bus.b, dsp.space(0.5, seed, 250, 3000), 0.1)[:bus.n]
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 200), 1000, 7, 0.5), 3500, -6)
    return even(cut(x, seconds))


def cut(x, seconds):
    """Take the wanted length from the middle, starting where the level just before the join and just after
    it agree best once the player has folded the end into the start."""
    n, f, w = int(round(seconds * SR)), int(FOLD * SR), SR // 10
    level = lambda y: 10 * np.log10(np.mean(y ** 2))
    k = (np.arange(f) / f * np.pi / 2)[:, None]
    best = None
    for a in range(int(0.5 * SR), min(len(x) - n, int(2 * LEAD * SR)) - int(0.5 * SR), SR // 50):
        y = x[a:a + n]
        fold = y[:f] * np.sin(k) + y[n - f:] * np.cos(k)
        before, all_ = level(y[n - f - w:n - f]), level(y)
        off = abs(level(fold[:w]) - before) + abs(level(fold) - all_) + abs(before - all_)
        if best is None or off < best[0]:
            best = (off, a)
    return x[best[1]:best[1] + n]


def even(x):
    """Round off the tallest spikes, so that no single step, clank or voice marks the loop."""
    p = np.percentile(np.abs(x), 99)
    return np.tanh(0.8 * x / p)


def tread(path):
    """How strongly the marching beat is felt: the level swing at PACE, and the strongest beat found near it."""
    x = dsp.load(path)
    k = SR // 100
    e = np.sqrt((x[:len(x) // k * k].reshape(-1, k) ** 2).mean(1))
    db = 20 * np.log10(e)
    t = np.arange(len(e)) / 100
    swing = lambda p: 2 * 2 * abs(np.mean((db - db.mean()) * np.exp(-2j * np.pi * p / 60 * t)))
    paces = np.arange(70, 180, 1.0)
    odd = np.sort(db)[-3:].mean() - np.median(db)
    return {"swing_db": round(float(swing(PACE)), 1), "strongest_pace": float(paces[np.argmax([swing(p) for p in paces])]), "loudest_10ms_over_middle_db": round(float(odd), 1)}


def life(x):
    """How much a crowd's level moves from one 20 ms to the next 0.3 s, in dB. Talk moves; plain noise and too
    many voices at once do not."""
    x = x.mean(1) if x.ndim == 2 else x
    k = SR // 50
    e = 10 * np.log10((x[:len(x) // k * k].reshape(-1, k) ** 2).mean(1) + 1e-9)
    return round(float(np.std(e - np.convolve(e, np.ones(15) / 15, "same"))), 1)
