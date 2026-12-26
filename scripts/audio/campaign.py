"""Spiral 4, first part: the sounds of the campaign map. The places are CC0 recordings, chosen by machine for
the stretches in which nothing stands out, because each of these loops plays for an hour. What rides over
them (carts, oars, buttons) is single sounds laid in time. The seasons and the news are played on
instruments in mapmusic.py.

Loops are stereo where they are a place and mono where the game sets them left or right (carts and oars).
They are made FOLD longer than they play, because the player folds their end into their start (march.py)."""
import numpy as np

import dsp
import mapmusic
from battle import Mix, even, ready, soft, tune
from clash import IDIO, MEM, choke, pitch, slices
from dsp import SR
from look import levels, stands_out
from march import FOLD

# What the contract on issue #340 asks. As in battle.py: fewest and most files, shortest and longest in seconds,
# loudness, and the least share of energy from 500 Hz to 4 kHz. `check` holds to it.
SPEC = {
    "map.wind":    {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 40, "kbps": 64, "loop": True},
    "map.winter":  {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 30, "kbps": 64, "loop": True},
    "map.forest":  {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 40, "kbps": 64, "loop": True},
    "map.shore":   {"files": (1, 1), "seconds": (20, 30), "lufs": -24, "phone": 40, "kbps": 64, "loop": True},
    "map.storm":   {"files": (1, 1), "seconds": (20, 30), "lufs": -23, "phone": 30, "kbps": 64, "loop": True},
    "map.river":   {"files": (1, 1), "seconds": (14, 25), "lufs": -26, "phone": 40, "kbps": 64, "loop": True},
    "map.town":    {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 40, "kbps": 64, "loop": True},
    "map.wagons":  {"files": (1, 1), "seconds": (10, 16), "lufs": -22, "phone": 40, "kbps": 56, "loop": True},
    "map.oars":    {"files": (1, 1), "seconds": (10, 16), "lufs": -22, "phone": 40, "kbps": 56, "loop": True},
    "ui.tap":      {"files": (2, 3), "seconds": (0.05, 0.2), "lufs": -28, "phone": 40, "kbps": 80},
    "ui.order":    {"files": (3, 4), "seconds": (0.2, 0.6), "lufs": -24, "phone": 40, "kbps": 80},
    "ui.refused":  {"files": (1, 2), "seconds": (0.15, 0.4), "lufs": -26, "phone": 40, "kbps": 80},
    "turn.spring": {"files": (1, 1), "seconds": (2, 4), "lufs": -22, "phone": 40, "kbps": 80},
    "turn.summer": {"files": (1, 1), "seconds": (2, 4), "lufs": -22, "phone": 40, "kbps": 80},
    "turn.autumn": {"files": (1, 1), "seconds": (2, 4), "lufs": -22, "phone": 40, "kbps": 80},
    "turn.winter": {"files": (1, 1), "seconds": (2, 4), "lufs": -22, "phone": 40, "kbps": 80},
    "news.battle": {"files": (2, 2), "seconds": (1.5, 3), "lufs": -20, "phone": 40, "kbps": 80},
    "news.good":   {"files": (2, 2), "seconds": (1, 2.5), "lufs": -21, "phone": 40, "kbps": 80},
    "news.bad":    {"files": (2, 2), "seconds": (1, 2.5), "lufs": -21, "phone": 40, "kbps": 80},
}
LIMIT_MB = 2.5


class Kit:
    """Single struck sounds from the instrument library, wood and hide."""

    def __init__(self, src):
        lib = lambda p: dsp.norm(dsp.load(src.lib("vcsl", p)))
        start = lambda x: x[max(0, int(np.argmax(np.abs(x) > 0.05)) - 30):]
        self.hide = [start(lib(MEM + f"Frame Drum/HDrumS_HitMuted_v{v}_rr{r}_Sum.wav")) for v in (2, 3) for r in (1, 2)]
        self.skin = [start(lib(MEM + f"Frame Drum/HDrumL_HitMuted_v{v}_rr{r}_Sum.wav")) for v in (2, 3) for r in (1, 2)]
        self.rim = [start(lib(MEM + f"Tom 1/TomH_rimS_v{v}_rr{r}_Mid.wav")) for v in (2, 4) for r in (1, 2)]
        self.box = [start(lib(IDIO + f"Cajon/Cajon_hit{h}_rr{r}.wav")) for h in ("1_mp", "1_f", "3_p", "3_mp") for r in (1, 2)]
        self.block = [start(lib(IDIO + f"Woodblock/{n}.wav")) for n in ("wood_click_mp", "wood_click_f_rr1", "wood_click2_mp")]


def tap(kit, i):
    """A fingertip on a wooden board covered in hide. The three differ a little, so quick taps are not a machine."""
    m = Mix(0.4)
    m.add(choke(tune(kit.rim[i], (-5, -7, -4)[i]), 0.05), 0, 0.8)
    m.add(choke(tune(kit.hide[i], (3, 2, 5)[i]), 0.05), 0, 0.7)
    m.add(choke(tune(kit.block[0], (-12, -10, -13)[i]), 0.03), 0.001, 0.25)
    x = dsp.shelf(dsp.bell(dsp.filt(m.x, "highpass", 260), 1100, 7, 0.7), 3500, -6)
    return dsp.fade(soft(x, 0.8)[:int((0.13, 0.14, 0.12)[i] * SR)], 0.001, 0.05)


def order(kit, i):
    """A spear butt brought down on a board: one knock and the board answering, with a drum skin under it."""
    m = Mix(0.9)
    m.add(choke(tune(kit.box[(2, 0, 3, 1)[i]], (-4, -6, -3, -5)[i]), 0.22), 0, 1.0)
    m.add(choke(tune(kit.rim[2 + i % 2], (-9, -7, -10, -8)[i]), 0.16), 0.001, 0.8)
    m.add(choke(tune(kit.skin[i], (-1, 1, 0, -2)[i]), 0.12), 0.002, 0.5)
    m.add(choke(tune(kit.box[(4, 6, 5, 7)[i]], (-5, -3, -6, -4)[i]), 0.12), (0.052, 0.045, 0.06, 0.05)[i], 0.3)       # the wood settles
    x = dsp.echo(m.x, dsp.space(0.35, 200 + i, 250, 3500, early=0.4), 0.1).mean(1)
    x = dsp.bell(dsp.bell(dsp.filt(x, "highpass", 130), 1000, 9, 0.6), 200, -4, 0.8)
    return ready(soft(x, 1.1), (0.46, 0.5, 0.44, 0.48)[i], 0.2)


def refused(kit, i):
    """Two dead strokes on slack hide, the second lower: no."""
    m = Mix(0.7)
    for k, t in enumerate((0, (0.12, 0.14)[i])):
        m.add(choke(tune(kit.skin[(i + k) % 4], (-3, -6)[k] - i), 0.07), t, (1, 0.8)[k])
        m.add(choke(tune(kit.box[4 + (i + k) % 4], (-7, -10)[k] - i), 0.06), t, (0.7, 0.55)[k])
    x = dsp.filt(dsp.bell(dsp.filt(m.x, "highpass", 130), 700, 8, 0.7), "lowpass", 1900, 1)
    return dsp.fade(soft(x, 1.0)[:int((0.32, 0.35)[i] * SR)], 0.001, 0.1)


# --- places --------------------------------------------------------------------------------------------

SPARE = 9.0                 # made at each end of a loop and mostly thrown away, so its two ends can be chosen


def calm(x, seconds=26, best=3, step=2.0):
    """The stretches of a long stereo recording in which no quarter second rises far over the rest, in any of four
    bands. A gust, a bird, a car or a voice is what this leaves out."""
    e, n = levels(x.mean(1)), int(seconds * 4)
    if e.shape[1] <= n:
        return [x]
    got = []
    for i in range(0, e.shape[1] - n, int(step * 4)):
        w = e[:, i:i + n]
        got.append((float((w.max(1) - np.median(w, 1)).max() + np.std(w, 1).mean()), i))
    out = []
    for score, i in sorted(got):
        if all(abs(i - j) >= 0.75 * n for _, j in out):
            out.append((score, i))
        if len(out) == best:
            break
    print("    calm stretches at", [f"{i / 4:.0f} s ({score:.1f})" for score, i in out])
    return [x[i * SR // 4:i * SR // 4 + int(seconds * SR)] for _, i in out]


def quilt(pools, seconds, r, layers, lo, hi, semis=(-1, 1), join=1.6):
    """Long pieces of recordings laid end to end, a few deep. Each join takes `join` seconds and keeps the level."""
    out = np.zeros((int(seconds * SR), 2))
    for k in range(layers):
        t, j = -r.uniform(0, hi), k
        while t < seconds:
            y = pools[j % len(pools)]
            j += r.integers(1, max(2, len(pools)))
            n = min(int(r.uniform(lo, hi) * SR), len(y))
            i = r.integers(0, len(y) - n + 1)
            ratio = 2 ** (r.uniform(*semis) / 12)
            p = np.stack([dsp.resample(y[i:i + n, c], ratio) for c in (0, 1)], 1)
            f = min(int(join * SR), len(p) // 2)
            g = np.ones(len(p))
            g[:f] = np.sin(np.linspace(0, np.pi / 2, f))
            g[-f:] = np.cos(np.linspace(0, np.pi / 2, f))
            p = p * g[:, None]
            if r.random() < 0.5:
                p = p[:, ::-1]
            a = int(t * SR)
            p, a = (p[-a:], 0) if a < 0 else (p, a)
            q = min(len(p), len(out) - a)
            if q > 0:
                out[a:a + q] += p[:q]
            t += (n / ratio) / SR - join
    return out


def flat(x, amount, seconds=1.0):
    """Take out swells in each of four bands on its own, so that neither a gust nor a passing hiss is left to know the loop by."""
    edges = (400, 1200, 3500)
    parts, rest = [], x
    for f in edges:
        low = dsp.filt(rest, "lowpass", f, 1)
        parts.append(low)
        rest = rest - low
    return sum(even(p, amount, seconds) for p in parts + [rest])


def close(x, seconds, drive=0.5):
    """Cut the loop where its end and its start sound most alike in level and in colour, once the player has
    folded one into the other. Then round off the last few spikes."""
    n, f = int(round(seconds * SR)), int(FOLD * SR)
    e = levels(x.mean(1))                               # quarter seconds; FOLD is one of them
    k = n // (SR // 4)
    best = None
    for i in range(1, e.shape[1] - k - 2):
        after, before = e[:, i:i + 4].mean(1), e[:, i + k - 3:i + k + 1].mean(1)
        off = np.abs(after - before).sum() + abs(e[:, i + 1] - e[:, i + k - 1]).sum() * 0.5 + 0.5 * np.abs(after - np.median(e[:, i:i + k], 1)).sum()
        if best is None or off < best[0]:
            best = (off, i)
    a = best[1] * (SR // 4)
    y = x[a:a + n + f]
    p = np.percentile(np.abs(y), 99)
    return np.tanh(drive * y / p)


def bed(s, seed, seconds, sources, low, tone, layers=2, piece=(6, 11), semis=(-1, 1), amount=0.8, swell=1.0):
    """A place: the calm stretches of its recordings, laid over one another, evened out and coloured."""
    r = np.random.default_rng(seed)
    pools = []
    for key, at, length, g in sources:
        y = dsp.filt(s(key, at, length, 2), "highpass", low, 2)
        for c in calm(y):
            pools.append(g * dsp.rms_norm(c, 0.1))
    x = quilt(pools, seconds + 2 * SPARE, r, layers, *piece, semis)
    return tone(flat(x, amount, swell))
