"""Spiral 1, the effects of a battle: hooves, charges, arrows, the hurt, a unit that breaks and runs, and the
wind. All of it is CC0 recordings, cut up and layered; nothing here is made from nothing in code.

Files that the game places left or right are mono. The three loops are stereo, and are made FOLD longer than
they play because the player folds their end into their start (see march.py)."""
import functools

import numpy as np

import dsp
from clash import MEM, choke, pitch, slices
from dsp import SR
from march import FOLD, LEAD, cut, life

# What the contract on issue #272 asks: fewest and most files, shortest and longest in seconds, loudness, and
# the least share of energy from 500 Hz to 4 kHz, which is where a phone's speaker works. `check` holds to it.
SPEC = {
    "hooves.run":    {"files": (1, 1), "seconds": (10, 16.5), "lufs": -20, "phone": 50, "kbps": 128, "loop": True},
    "charge.hit":    {"files": (4, 6), "seconds": (0.8, 1.6), "lufs": -16, "phone": 50, "kbps": 112, "peak": -4.0},
    "charge.roar":   {"files": (3, 4), "seconds": (1.5, 3.0), "lufs": -19, "phone": 70, "kbps": 96, "peak": -3.0},
    "bow.loose":     {"files": (4, 6), "seconds": (0.4, 0.9), "lufs": -20, "phone": 45, "kbps": 96},
    "arrow.pass":    {"files": (4, 6), "seconds": (0.3, 0.7), "lufs": -22, "phone": 45, "kbps": 96},
    "arrow.hit":     {"files": (6, 8), "seconds": (0.2, 0.6), "lufs": -20, "phone": 40, "kbps": 96},
    "javelin.throw": {"files": (3, 4), "seconds": (0.3, 0.7), "lufs": -21, "phone": 45, "kbps": 96},
    "pain.near":     {"files": (8, 12), "seconds": (0.4, 1.2), "lufs": -20, "phone": 55, "kbps": 96},
    "rout.break":    {"files": (3, 4), "seconds": (1.5, 3.0), "lufs": -18, "phone": 60, "kbps": 112, "peak": -3.0},
    "rout.crowd":    {"files": (1, 1), "seconds": (10, 16.5), "lufs": -20, "phone": 55, "kbps": 128, "loop": True},
    "wind.field":    {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 45, "kbps": 96, "loop": True},
}
TAKES = {"charge": (0, 1, 2, 3, 4), "roar": (1, 2, 3, 5), "break": (1, 2, 3, 5)}      # which throws of the dice ship. In roar 0 the recognizer wrote "no"
PICK = {"charge": "b", "break": "a"}         # the version that ships as a cue: Eric's choice of Dec 25 on PR #338
LIMIT_MB = 2.0


class Shelf:
    """The recordings, read once. Every reading is noted, so each cue's license row lists what it used."""

    def __init__(self, src, kit):
        self.src, self.kit = src, kit

    @functools.lru_cache(maxsize=None)
    def _load(self, key, channels):
        return dsp.load(self.src.freesound(key), channels)

    def __call__(self, key, at=0.0, length=None, channels=1):
        self.src.freesound(key)
        x = self._load(key, channels)
        a = int(at * SR)
        return x[a:a + int(length * SR)] if length else x[a:]

    def bit(self, key, at=0.0, length=None, out=0.04):
        """One sound cut from a take, at full height, starting where it starts."""
        x = dsp.filt(self(key, max(0, at - 0.01), length and length + 0.01), "highpass", 50)
        return dsp.norm(dsp.fade(x, 0.002, out))


class Mix:
    def __init__(self, seconds):
        self.x = np.zeros(int(seconds * SR))

    def add(self, y, t, g=1.0):
        i = max(0, int(t * SR))
        n = min(len(y), len(self.x) - i)
        if n > 0:
            self.x[i:i + n] += g * y[:n]


def tune(x, semis):
    return dsp.resample(x, 2 ** (semis / 12))


def glide(x, start, end, seconds=None):
    """Move the pitch from start to end half-steps over the sound: a voice that rises in fright."""
    n = len(x)
    t = np.minimum(np.arange(int(n * 1.6)) / ((seconds or n / SR) * SR), 1)
    pos = np.cumsum(2 ** ((start + (end - start) * t) / 12))
    return np.interp(pos[pos < n - 1], np.arange(n), x)


def even(x, amount=1.0, seconds=0.6):
    """Take out the slow swells of a recording, so a loop made of it has no moment to remember."""
    y = x if x.ndim == 1 else x.mean(1)
    k = int(seconds * SR)
    p = np.convolve(np.pad(np.add.reduceat(y ** 2, np.arange(0, len(y), 441)) / 441, k // 882, mode="edge"), np.hanning(k // 441) / np.hanning(k // 441).sum(), "same")
    e = np.sqrt(np.interp(np.arange(len(y)), (np.arange(len(p)) - k // 882 + 0.5) * 441, p) + 1e-12)
    g = (np.median(e) / e) ** amount
    return x * (g if x.ndim == 1 else g[:, None])


def soft(x, drive):
    """Round off the peaks. More drive packs a blow tighter: louder for the same peak."""
    return np.tanh(drive * x / np.percentile(np.abs(x), 99.7))


def ready(x, seconds, tail=0.25):
    """Start where the sound starts, and end by dying away."""
    e = np.abs(x)
    i = max(0, int(np.argmax(e > 0.05 * e.max())) - int(0.003 * SR))
    x = x[i:i + int(seconds * SR)]
    last = np.flatnonzero(np.abs(x) > 0.004 * e.max())[-1] + 1
    return dsp.fade(x[:max(last, int(0.46 * SR))], 0.001, tail)


def outdoors(x, seed, wet=0.1, seconds=0.45):
    ir = dsp.space(seconds, seed, 300, 4500, early=0.5)
    return dsp.echo(x, ir, wet).mean(1)


def voices(s):
    """Men's cries, each from the take of one man, as (sound, longest useful length)."""
    marc = [("marc", 7.92, 0.50), ("marc", 9.50, 0.55), ("marc", 10.95, 0.61), ("marc", 12.53, 0.56)]
    return {"short": [s.bit(*v, out=0.08) for v in marc + [("nox", 3.78, 0.36), ("nox", 4.66, 0.48), ("fossy5", 0, 0.32), ("fossy8", 0, 0.5), ("fossy9", 0, 0.32), ("lipa", 8.13, 0.28), ("lipa", 11.68, 0.32)]],
            "long": [s.bit(*v, out=0.3) for v in (("marc", 0.62, 2.39), ("marc", 4.04, 2.3), ("archeos", 1.07, 1.9), ("archeos", 10.30, 1.78), ("archeos", 24.47, 2.4), ("unfa", 7.12, 1.41), ("unfa", 12.68, 1.44), ("unfa", 16.15, 1.46), ("unfa", 21.83, 1.18), ("pujol", 0.33, 1.24))]}


def timber(s):
    return {"door": [s.bit("door", 1.03, 0.67), s.bit("door", 12.87, 0.35), s.bit("door", 9.75, 0.25), s.bit("door", 19.20, 0.5)],
            "plank": [s.bit(f"plank{i}") for i in range(9)],
            "slam": s.bit("slam", 0.43, 0.95, 0.3), "blocks": s.bit("blocks", 0.62, 1.6, 0.6), "thump": dsp.fade(dsp.norm(dsp.load(s.src.lib("vcsl", MEM + "Bass Drum 2/bassdrum_hit_f.wav"))[:int(0.35 * SR)]), 0, 0.15),
            "body": [s.bit("dirtfall", 0.08, 0.9, 0.3)] + [s.bit("falls", t, n, 0.08) for t, n in ((0.37, 0.25), (3.96, 0.4), (21.07, 0.42), (27.75, 0.5), (30.30, 0.3), (32.16, 0.35))]}


def metal(s):
    return [s.bit("scrap", t, n, 0.3) for t, n in ((0, 1.38), (2.43, 1.45), (4.59, 1.86), (7.99, 1.81), (10.82, 1.9), (15.25, 1.39))]


def charge_hit(s, kind, seed):
    """Horse into foot. Version a is one heavy blow of shields and timber. Version b is the same blow with more
    of the horse in it: deeper, longer, hooves plunging on, and the animal's cry."""
    r = np.random.default_rng(seed)
    pick = lambda pool: pool[r.integers(len(pool))]
    wood, men, iron, b = timber(s), voices(s)["short"], metal(s), kind == "b"
    m = Mix(2.2)
    # The blow itself: everything in the first thirtieth of a second, so it lands as one.
    m.add(tune(wood["door"][seed % 2], r.uniform(-4, -1)), 0.0, 1.0)
    m.add(tune(wood["slam"], r.uniform(-5, -2)), 0.004, 0.75)
    m.add(tune(wood["thump"], r.uniform(-3, 1)), 0.002, 0.8 if b else 0.55)
    m.add(tune(wood["body"][0], r.uniform(-3, 0)), 0.008, 0.9 if b else 0.6)
    for k in range(2 if b else 4):
        m.add(tune(wood["plank"][(seed * 3 + k * 2) % 9], r.uniform(-6, -1)), r.uniform(0, 0.03), 0.8)
    for _ in range(4):
        m.add(tune(pick(s.kit.shields), r.uniform(-3, 1)), r.uniform(0, 0.035), 0.8)
    # The timber gives, and the ranks behind run into the ranks in front.
    m.add(choke(tune(wood["blocks"], r.uniform(-5, -2)), 0.8), 0.02, 0.55 if b else 0.85)
    for _ in range(22):
        t = 0.03 + r.exponential(0.13)
        x = pick((wood["body"], s.kit.shields, wood["plank"], wood["door"])[r.choice(4, p=(0.4, 0.3, 0.1, 0.2) if b else (0.2, 0.4, 0.3, 0.1))])
        m.add(dsp.far(tune(x, r.uniform(-4, 2)), r.uniform(6, 13)), t, 0.75 * np.exp(-t / 0.55))
    m.add(choke(tune(pick(iron), r.uniform(-6, -2)), 0.45), 0.03, 0.3)
    # Breath knocked out of men, under the wood.
    for _ in range(4):
        m.add(dsp.far(pitch(pick(men), r.uniform(-3, 0), 0), r.uniform(6, 12)), r.uniform(0.05, 0.4), 0.4)
    if b:
        hooves = slices(dsp.filt(s("six", 5.5, 4.5), "highpass", 70), 0.09, 0.25, 0.25)
        for t in np.cumsum(r.uniform(0.05, 0.12, 9)):
            m.add(tune(pick(hooves), r.uniform(-3, 1)), 0.06 + t, 0.6 * np.exp(-t / 0.8))
        m.add(dsp.fade(pitch(s.bit("whinny", 0.87 + 0.25 * (seed % 3), 1.2, 0.5), r.uniform(-3, -1), 0), 0.04, 0.5), 0.05, 0.42)
    x = outdoors(m.x, seed, 0.12, 0.6)
    x = dsp.bell(dsp.bell(dsp.filt(x, "highpass", 60), 1500, 6, 0.6), 130, -4, 0.8)
    t = np.arange(len(x)) / SR
    x = soft(x * np.interp(t, [0, 0.35, 0.8, 1.6], [1.15, 0.85, 0.5, 0.2]), 2.4)
    return ready(x, r.uniform(1.4, 1.55) if b else r.uniform(1.15, 1.35), 0.55)


def charge_roar(s, seed):
    """A company shouting as it runs in: three shouts from a re-enactment of Hastings, copied into about a
    hundred men, a few men close by, and the swell of a rugby crowd behind. So many overlap that no word is left."""
    r = np.random.default_rng(seed)
    seconds = (2.3, 2.7, 2.0, 2.9)[seed % 4]
    m = Mix(seconds + 1.0)
    takes = [dsp.rms_norm(even(s.bit(k, t, None, 0.3), 0.7, 0.4), 0.1) for k, t in (("hastings1", 0.06), ("hastings2", 0.35), ("hastings3", 0.02))]
    for k in range(26):
        x = pitch(takes[(k + seed) % 3], r.uniform(-5.5, 0.5), 0)
        m.add(dsp.far(dsp.fade(x, 0.03, 0.3), r.uniform(6, 26), 10), abs(r.normal(0, 0.07)) if k < 14 else r.uniform(0.3, max(0.4, seconds - 1.3)), r.uniform(0.7, 1.1))
    field = dsp.rms_norm(s("rugby", 5.1 + 0.35 * (seed % 4), seconds + 0.8), 0.1)
    m.add(dsp.fade(pitch(even(field, 0.8, 0.4), -4, 0), 0.03, 0.6), 0.0, 1.5)
    men = [dsp.rms_norm(v, 0.1) for v in voices(s)["long"][:2]] + [dsp.rms_norm(s.bit("nox", t, n, 0.1), 0.1) for t, n in ((0.10, 0.48), (4.66, 0.48))]
    for k in range(5):
        m.add(dsp.far(pitch(men[(k + seed) % 4], r.uniform(-6, -3), 0), r.uniform(7, 14)), r.uniform(0, 0.5), 0.7)
    x = outdoors(m.x, 40 + seed, 0.1, 0.7)
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 160), 1500, 6, 0.6), 4500, -3)
    t = np.arange(len(x)) / SR
    x = even(x, 0.5, 0.4) * np.interp(t, [0, 0.1, 0.5, seconds - 0.9, seconds], [0.8, 1, 1, 0.8, 0.15])
    return ready(soft(x, 1.5), seconds, 0.7)


def rout_break(s, kind, seed):
    """A unit gives way. Shields and spears go down in a heap, and a shout climbs in pitch where a charge stays
    low. Version a is the whole unit crying out at once. Version b opens on one man, and the rest follow."""
    r = np.random.default_rng(seed)
    pick = lambda pool: pool[r.integers(len(pool))]
    seconds = (2.5, 2.8, 2.3, 2.7)[seed % 4]
    wood, iron, men, a = timber(s), metal(s), voices(s), kind == "a"
    small = [s.bit("clatter", 0.17, 1.9, 0.3)] + [s.bit("copper", t, n, 0.2) for t, n in ((4.62, 0.92), (8.38, 0.63), (9.95, 0.57))]
    m, v = Mix(seconds + 0.8), Mix(seconds + 0.8)
    # What is thrown down: most of it at once, then the last few.
    m.add(tune(iron[seed % 6], r.uniform(-6, -3)), 0.0, 0.8)
    m.add(tune(iron[(seed + 3) % 6], r.uniform(-8, -4)), 0.06, 0.6)
    m.add(tune(wood["blocks"], r.uniform(-3, 0)), 0.01, 0.6)
    for k in range(16):
        t = 0.0 if k < 4 else 0.04 + r.exponential(0.38)
        x = pick((wood["plank"], s.kit.shields, small, iron)[r.choice(4, p=(0.35, 0.35, 0.15, 0.15))])
        m.add(dsp.far(choke(tune(x, r.uniform(-6, 0)), 0.5), r.uniform(6, 14)), t + r.uniform(0, 0.03), 0.65 * np.exp(-t / 1.2))
    # The shout. Real frightened crowds and men, each climbing 2 to 6 half-steps.
    crowds = [("fear", 0.45, 1.4), ("fear", 2.75, 1.1), ("fear", 4.55, 1.9), ("panic", 25.0, 2.6), ("panic", 14.5, 2.6), ("panic", 0.9, 2.6)]
    for k in range(7 if a else 4):
        c = crowds[(k + seed) % 6]
        x = dsp.rms_norm(even(s.bit(*c, out=0.5), 0.6, 0.35), 0.1)
        base = r.uniform(-6, -3) if c[0] == "panic" else r.uniform(-5, -2)              # both crowds are of all voices: lowered towards men's
        v.add(dsp.fade(glide(x, base, base + r.uniform(3, 5.5), 0.9), 0.02, 0.5), (0.0 if k < 5 else r.uniform(0.1, 0.5)) if a else r.uniform(0.5, 0.9), 1.0 if a else 0.8)
    for k in range(6 if a else 11):
        x = dsp.rms_norm(even(men["long"][(seed * 3 + k) % 10], 0.6, 0.35), 0.1)
        base = r.uniform(-5, -2)
        lead = not a and k == 0
        t = 0.0 if lead else r.uniform(0.0, 0.2) if a else 0.28 + r.exponential(0.3)
        v.add(dsp.far(glide(x, base, base + r.uniform(2, 5), 0.7), 6 if lead else r.uniform(7, 20)), t, 3.0 if lead else 0.9)
    x = 1.1 * dsp.norm(soft(m.x[:int(seconds * SR)], 1.0)) + 0.6 * dsp.norm(soft(v.x[:int(seconds * SR)], 1.2))
    x = outdoors(x, 60 + seed, 0.1, 0.7)
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 130), 2300, 5, 0.6), 5500, -4)
    t = np.arange(len(x)) / SR
    x = soft(x * np.interp(t, [0, 0.4, 0.9, 1.5, seconds], [1.4, 1.1, 0.65, 0.4, 0.12]), 1.5)
    return ready(x, seconds, 0.9)


def pain(s):
    """Nine cries by six men, none longer than about a second. Sharp ends are faded, never drawn out. A tenth sounded like "No!" to the recognizer and is out."""
    takes = [("marc", 7.92, 0.50, -1), ("unfa", 12.68, 0.85, 0), ("fossy5", 0, 0.32, -2), None, ("marc", 10.95, 0.61, -2),
             ("hurtman", 0, 0.40, 0), ("pujol", 0.33, 0.80, -2), ("archeos", 10.30, 0.70, -1), ("unfa", 19.27, 0.75, -1), ("fossy8", 0, 0.50, -1)]
    out = []
    for i, take in enumerate(takes):
        if not take:      # its place is kept, so the others come out as they were
            continue
        k, at, n, semis = take
        x = np.pad(pitch(s.bit(k, at, n, min(0.35, n * 0.4)), semis, 0), (0, int(0.5 * SR)))
        x = dsp.bell(dsp.filt(outdoors(dsp.far(x, 7), 80 + i, 0.14, 0.4), "highpass", 150), 1500, 5, 0.7)
        out.append(ready(soft(x, 0.9), max(0.5, n + 0.18), 0.16))
    return out


def bow(s, seed):
    """Six to eight bows let go within a fifth of a second, and the arrows leaving."""
    r = np.random.default_rng(seed)
    twang = [s.bit("longbow", 0.05, 0.25, 0.12), s.bit("loosefly", 0.02, 0.12), s.bit("bowhit", 0.03, 0.2), s.bit("childbow", 0.24, 0.12)] + [s.bit(f"bow{i}", t, 0.2, 0.1) for i, t in enumerate((0.19, 0.07, 0.30, 0.05))]
    away = [s.bit("fly", 0, 0.5, 0.3), s.bit("loosefly", 0.08, 0.4, 0.2)]
    m = Mix(1.1)
    for k in range(r.integers(6, 9)):
        x = twang[0] if k % 2 == 0 else twang[r.integers(1, 8)]
        t = 0.0 if k == 0 else r.uniform(0.01, 0.2)
        m.add(dsp.far(tune(x, r.uniform(-7, 1)), r.uniform(4, 9)), t, r.uniform(0.6, 1))
        m.add(tune(away[k % 2], r.uniform(-9, -4)), t + 0.02, 0.12)
    x = dsp.shelf(dsp.bell(dsp.filt(outdoors(m.x, seed, 0.1, 0.35), "highpass", 120), 1300, 8, 0.6), 5000, -5)
    return ready(soft(x, 1.4), r.uniform(0.6, 0.75), 0.25)


def arrow_pass(s, i):
    """One shaft going by: near its middle it is loudest, and its pitch falls as it leaves."""
    r = np.random.default_rng(300 + i)
    x = s.bit(*(("loosefly", 0.05, 0.45), ("fly", 0, 0.5), ("bamboo", 0.10, 0.42), ("swish", 0, 0.35), ("fly", 0, 0.5))[i], out=0.1)
    if i in (1, 3, 4):
        y = tune(s.bit("bamboo", 0.10, 0.42, 0.1), 3)
        x = np.pad(x, (0, max(0, len(y) - len(x))))
        x[:len(y)] += (0.5, 0.8, 0.3)[(1, 3, 4).index(i)] * y
    base = (-2, -8, 2, 6, -11)[i]
    x = glide(np.pad(x, (0, SR // 5)), base + 3, base - 4)
    n = int((0.58, 0.56, 0.48, 0.46, 0.62)[i] * SR)
    x = np.pad(x, (0, max(0, n - len(x))))[:n]
    t = np.arange(n) / n
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 300), 1800, 6, 0.6), 5500, -6)
    return dsp.fade(even(x, 0.5, 0.15) * np.exp(-((t - 0.34) / np.where(t < 0.34, 0.2, 0.3)) ** 2), 0.004, 0.1)


def arrow_hit(s, i):
    """Four into earth, then four into a shield."""
    r = np.random.default_rng(400 + i)
    m = Mix(0.9)
    if i < 4:
        soil = slices(dsp.filt(s("dirt"), "highpass", 80), 0.25, 0.3, 0.2)
        m.add(tune(s.bit("target", (2.90, 6.19, 2.90, 6.19)[i], 0.2, 0.08), (-1, -3, -5, 0)[i]), 0, 1.0)
        m.add(tune(s.bit("foam", 0.42, 0.2, 0.08), r.uniform(-3, 2)), 0.002, 0.7)
        m.add(tune(s.bit("english", 0.21, 0.15), r.uniform(-4, 0)), 0.0, 0.6)
        m.add(tune(soil[r.integers(len(soil))], r.uniform(-3, 2)), 0.012, 0.45)
    else:
        m.add(tune(s.bit(f"strike{i - 4}", (0.07, 0.11, 0.09, 0.49)[i - 4], 0.25, 0.15), r.uniform(-5, -2)), 0, 1.0)
        m.add(tune(s.bit("knock", (4.04, 4.68, 5.27, 4.04)[i - 4], 0.2, 0.08), (-3, -1, -4, -6)[i - 4]), 0.001, 0.9)
        m.add(choke(tune(s.kit.shields[r.integers(30)], r.uniform(0, 3)), 0.15), 0.002, 0.45)
    x = dsp.bell(dsp.filt(outdoors(m.x, 90 + i, 0.12, 0.3), "highpass", 100), 1400, 7, 0.6)
    return ready(soft(x, 1.5), 0.52, 0.25)


def javelin(s, i):
    """A man's effort, then the shaft leaving his hand."""
    r = np.random.default_rng(500 + i)
    m = Mix(1.0)
    grunt = pitch(s.bit(*(("fighter", 2.06, 0.24), ("halgrimm", 6.93, 0.35), ("fighter", 21.31, 0.24), ("halgrimm", 5.79, 0.37))[i], out=0.12), (-4, 0, -5, 1)[i], 0)
    m.add(dsp.bell(dsp.filt(grunt, "highpass", 180), 1300, 8, 0.7), 0.0, 1.0)
    m.add(glide(s.bit("bamboo" if i % 2 else "swish", 0.10 if i % 2 else 0, 0.4, 0.15), 6, 1), 0.12, 1.2)
    m.add(tune(s.bit("fly", 0, 0.5, 0.3), -9), 0.18, 0.4)
    x = dsp.bell(dsp.filt(outdoors(m.x, 100 + i, 0.1, 0.3), "highpass", 150), 1600, 5, 0.6)
    return ready(soft(x, 1.1), r.uniform(0.58, 0.68), 0.2)


def carpet(pools, seconds, r, layers, lo, hi, semis, join=0.2):
    """Lay pieces of long recordings end to end, several deep, each piece moved a little in pitch."""
    bus = dsp.Bus(seconds)
    for _ in range(layers):
        t = -r.uniform(0, hi)
        while t < seconds:
            y = pools[r.integers(len(pools))]
            n = int(r.uniform(lo, hi) * SR)
            i = r.integers(0, len(y) - n)
            ratio = 2 ** (r.uniform(*semis) / 12)
            piece = np.stack([dsp.resample(y[i:i + n, c], ratio) for c in (0, 1)], 1)
            piece = dsp.fade(piece, join, join)
            bus.add(piece[:, ::-1] if r.random() < 0.5 else piece, t, r.uniform(0.8, 1.1))
            t += len(piece) / SR - join
    return bus


def finish(x, seconds, drive=0.8):
    p = np.percentile(np.abs(x), 99)
    return np.tanh(drive * cut(x, seconds + FOLD) / p)


def hooves(s, seed=31, seconds=14.0):
    """Two herds at full run, a dozen horses in one and six in the other, laid three deep, with gear shaking."""
    r = np.random.default_rng(seed)
    long = seconds + 2 * LEAD
    herds = [dsp.rms_norm(even(dsp.filt(s(k, at, n, 2), "highpass", 60), 1.0, 0.7), 0.1) for k, at, n in (("herd", 9.4, 6.8), ("six", 5.2, 6.6))]
    bus = carpet(herds, long, r, 3, 1.1, 2.4, (-3, 2))
    print("    level swing of the herds as recorded, dB:", [life(x) for x in herds], "| laid together:", life(bus.b))
    gear = slices(dsp.filt(s("gear"), "highpass", 200), gap=0.12, longest=0.45, floor=0.1) + slices(dsp.filt(s("plates"), "highpass", 200), gap=0.12, longest=0.45, floor=0.1) + [s.bit("buckle")]
    level = np.sqrt((bus.b ** 2).mean())
    for t in np.arange(0, long, 0.07):
        x = tune(dsp.rms_norm(gear[r.integers(len(gear))], 1.0), r.uniform(-4, 3))
        bus.add(dsp.far(np.clip(x, -4, 4), r.uniform(8, 25), 10), t + r.uniform(0, 0.07), level * r.uniform(0.2, 0.5), r.uniform(-0.9, 0.9))
    x = dsp.echo(bus.b, dsp.space(0.5, seed, 250, 3500, early=0.3), 0.08)[:bus.n]
    x = dsp.shelf(dsp.bell(dsp.bell(dsp.filt(x, "highpass", 70), 1300, 4, 0.6), 160, -2, 0.8), 5000, -4)
    return finish(even(x, 0.8, 0.8), seconds)


def flight(s, seed=37, seconds=14.0):
    """Men running away: about ninety pairs of feet out of step on grass and dirt, gear knocking, frightened
    voices cut too short for a word, and now and then one man crying out farther off."""
    r = np.random.default_rng(seed)
    long = seconds + 2 * LEAD
    soil = slices(dsp.filt(s("dirt"), "highpass", 90), 0.25, 0.3, 0.2)
    feet = [dsp.rms_norm(x, 0.1) for x in s.kit.steps[:40] + soil[:40]]
    gear = [dsp.rms_norm(x, 0.1) for x in slices(dsp.filt(s("gear"), "highpass", 200), gap=0.12, longest=0.45, floor=0.1) + slices(dsp.filt(s("plates"), "highpass", 200), gap=0.12, longest=0.45, floor=0.1)]
    bus = dsp.Bus(long)
    for _ in range(90):
        pace, pan, d = r.uniform(0.29, 0.37), r.uniform(-0.95, 0.95), r.uniform(8, 28)
        mine = [dsp.far(np.clip(tune(feet[r.integers(len(feet))], r.uniform(-3, 2)), -0.5, 0.5), d, 10) for _ in range(3)]
        clank = [dsp.far(np.clip(tune(gear[r.integers(len(gear))], r.uniform(-4, 2)), -0.5, 0.5), d, 10) for _ in range(2)]
        t = r.uniform(0, pace)
        while t < long:
            bus.add(mine[r.integers(3)], t + r.normal(0, 0.015), r.uniform(0.6, 1), pan)
            if r.random() < 0.22:
                bus.add(clank[r.integers(2)], t + r.uniform(0, 0.15), r.uniform(0.6, 1.3), pan)
            t += pace
    run = np.sqrt((bus.b ** 2).mean())
    talk = [dsp.rms_norm(dsp.limit(even(np.stack([pitch(y[:, c], p, 0) for c in (0, 1)], 1), 0.7, 0.8), -6), 0.1)
            for y, p in ((s("panic", 13.4, 8.6, 2), -5), (s("panic", 0.4, 10.4, 2), -4), (s("panic", 25.0, 9.5, 2), -6))]
    crowd = carpet(talk, long, r, 4, 0.28, 0.5, (-1.5, 1), 0.09)
    bus.b += crowd.b * (0.75 * run / np.sqrt((crowd.b ** 2).mean()))
    men = voices(s)
    for t in np.arange(0.3, long, 0.8):
        x = men["short"][r.integers(11)] if r.random() < 0.6 else dsp.fade(men["long"][r.integers(10)][:int(0.9 * SR)], 0.01, 0.4)
        bus.add(dsp.far(pitch(dsp.rms_norm(x, 1.0), r.uniform(-4, -1), 0), r.uniform(18, 34), 10), t + r.uniform(0, 0.6), 1.3 * run, r.uniform(-0.9, 0.9))
    x = dsp.echo(bus.b, dsp.space(0.6, seed, 250, 3500, early=0.3), 0.1)[:bus.n]
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 110), 1300, 4, 0.5), 4500, -6)
    return finish(even(x, 0.7, 0.8), seconds)


def steady(x, seconds):
    """The stretch of a long recording whose level moves least and holds no knock."""
    k = SR // 4
    e = 10 * np.log10((x[:len(x) // k * k].mean(1).reshape(-1, k) ** 2).mean(1) + 1e-12)
    n = int(seconds * 4)
    score = [np.std(e[i:i + n]) + 0.5 * (e[i:i + n].max() - np.median(e[i:i + n])) for i in range(len(e) - n)]
    i = int(np.argmin(score))
    print(f"    steady stretch at {i / 4:.1f} s, level moves {np.std(e[i:i + n]):.1f} dB")
    return x[i * k:i * k + int(seconds * SR)]


def wind(s, seconds=24.0):
    """Wind through tall dry grass in Arizona, desert grass in Chile and corn stalks, their steadiest stretches
    together, with the slow swells mostly taken out."""
    long = seconds + 2 * LEAD
    parts = []
    for key, g, low in (("tallgrass", 1.0, 260), ("chile", 0.7, 260), ("stalks", 0.45, 500)):
        x = steady(dsp.filt(s(key, 0, None, 2), "highpass", low, 3), long)
        parts.append(g * dsp.rms_norm(even(x, 0.75, 1.5), 0.1))
    x = sum(parts)
    x = dsp.shelf(dsp.bell(dsp.bell(x, 900, 5, 0.7), 2200, 5, 0.7), 5000, -9)
    return finish(even(x, 0.35, 2.0), seconds, 0.5)


USES_KIT = {"charge.hit", "rout.break", "arrow.hit"}          # shields and steps cut for the clash


def build(s, cue):
    """All files of one cue."""
    return {
        "hooves.run": lambda: [hooves(s)], "charge.hit": lambda: [charge_hit(s, PICK["charge"], i) for i in TAKES["charge"]],
        "charge.roar": lambda: [charge_roar(s, i) for i in TAKES["roar"]], "bow.loose": lambda: [bow(s, 200 + i) for i in range(5)],
        "arrow.pass": lambda: [arrow_pass(s, i) for i in range(5)], "arrow.hit": lambda: [arrow_hit(s, i) for i in range(8)],
        "javelin.throw": lambda: [javelin(s, i) for i in range(4)], "pain.near": lambda: pain(s),
        "rout.break": lambda: [rout_break(s, PICK["break"], i) for i in TAKES["break"]], "rout.crowd": lambda: [flight(s)], "wind.field": lambda: [wind(s)],
    }[cue]()


DID = {
    "hooves.run": "Pieces of two herds at a run laid three deep, their swells evened out, with gear shaken over them; made to loop.",
    "charge.hit": "A body against a door, slammed and dropped timber, falls, shields and winded men, lowered in pitch and set within a thirtieth of a second, with the ranks behind following; in version b hoofbeats and a horse's cry over them.",
    "charge.roar": "Three shouts of a re-enactment crowd copied at many pitches, with a rugby crowd lowered behind them and a few men close by.",
    "bow.loose": "Six to eight single bow shots lowered in pitch and set within a fifth of a second, with arrows leaving.",
    "arrow.pass": "One pass of an arrow or a swung stick, its pitch made to fall as it goes by.",
    "arrow.hit": "An arrow striking a target, layered with a step on dirt or with struck wood and a shield.",
    "javelin.throw": "One grunt, then a swung stick and an arrow's flight.",
    "pain.near": "One cry of one man, lowered a little, shortened, set a few metres away out of doors.",
    "rout.break": "Metal and wood thrown down, and frightened crowds and single men lowered in pitch and made to climb.",
    "rout.crowd": "Single running steps and gear laid as ninety men out of step, with a frightened crowd cut into pieces under half a second and lowered; made to loop.",
    "wind.field": "The steadiest stretches of three recordings of wind in dry grass, laid together and evened out; made to loop.",
}


def scene_charge(hits, run, roar):
    """The same run-in three times over, so that only the blow differs: with hooves and shout, then two bare."""
    m = Mix(7.0)
    t = np.arange(int(2.35 * SR)) / SR
    m.add(dsp.fade(run[:len(t)] * np.interp(t, [0, 2.2, 2.35], [0.05, 0.6, 0]), 0.1, 0.05), 0, 1.0)
    m.add(roar, 0.7, 0.55)
    for x, at in zip(hits, (2.2, 4.1, 5.6)):
        m.add(x, at, 1.0)
    return dsp.fade(m.x, 0.05, 0.2)


def scene_break(breaks, clash):
    """Two breaks inside the noise of a fight, which steps back for a moment as it will in the battle."""
    n = int(7.0 * SR)
    t = np.arange(n) / SR
    dip = np.interp(t, [1.0, 1.05, 1.6, 2.4, 4.0, 4.05, 4.6, 5.4], [1, 0.35, 0.35, 0.8, 0.8, 0.3, 0.3, 0.5])
    m = Mix(7.0)
    m.add(clash[:n] * dip, 0, 0.7)
    for x, at in zip(breaks, (1.0, 4.0)):
        m.add(x, at, 1.0)
    return dsp.fade(m.x, 0.15, 0.4)


def front(path):
    """Percent of a file's energy in its first 0.4 seconds, where the rest of the battle steps back for it."""
    x = dsp.load(path)
    return round(float(100 * (x[:int(0.4 * SR)] ** 2).sum() / (x ** 2).sum()))


def shape(path):
    """Level (dB) and middle of the spectrum (Hz) in each tenth of a second, for an agent who cannot hear.
    Long files are shown in half seconds."""
    x = dsp.load(path)
    k = SR // 10 if len(x) < 4 * SR else SR // 2
    f = np.fft.rfftfreq(k, 1 / SR)
    out = []
    for i in range(0, len(x) - k + 1, k):
        p = np.abs(np.fft.rfft(x[i:i + k] * np.hanning(k))) ** 2
        out.append(f"{10 * np.log10(np.mean(x[i:i + k] ** 2) + 1e-12):.0f}/{(p * f).sum() / (p.sum() + 1e-12):.0f}")
    return " ".join(out)


def over(path, bed, seconds=0.5):
    """How far the start of a sound stands over another sound that is already playing, in dB, in three bands a
    phone can play. Both are taken at the level of their files."""
    x, y = dsp.load(path)[:int(seconds * SR)], dsp.load(bed)
    out = []
    for lo, hi in ((500, 1000), (1000, 2000), (2000, 4000)):
        a, b = (np.mean(dsp.filt(dsp.filt(z, "highpass", lo, 4), "lowpass", hi, 4) ** 2) for z in (x, y))
        out.append(round(float(10 * np.log10(a / b)), 1))
    return out
