"""Spiral 4, first part: the sounds of the campaign map. The places are CC0 recordings, chosen by machine for
the stretches in which nothing stands out, because each of these loops plays for an hour. What rides over
them (carts, oars, buttons) is single sounds laid in time. The seasons and the news are played on
instruments in mapmusic.py.

Loops are stereo where they are a place and mono where the game sets them left or right (carts and oars).
They are made FOLD longer than they play, because the player folds their end into their start (march.py)."""
import numpy as np
from scipy import ndimage, signal

import dsp
import mapmusic
from battle import Mix, even, ready, soft, tune
from clash import IDIO, MEM, choke, pitch, slices
from dsp import SR
from look import levels
from march import FOLD

# What the contract on issue #340 asks. As in battle.py: fewest and most files, shortest and longest in seconds,
# loudness, and the least share of energy from 500 Hz to 4 kHz. `rise` is our own limit: how many dB the loudest
# quarter second of a loop may stand over its usual level in any band. `check` holds to it.
SPEC = {
    "map.wind":    {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 40, "kbps": 56, "loop": True, "rise": 6},
    "map.winter":  {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 30, "kbps": 56, "loop": True, "rise": 6},
    "map.forest":  {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 40, "kbps": 56, "loop": True, "rise": 6},
    "map.shore":   {"files": (1, 1), "seconds": (20, 30), "lufs": -24, "phone": 40, "kbps": 56, "loop": True, "rise": 7},
    "map.storm":   {"files": (1, 1), "seconds": (20, 30), "lufs": -23, "phone": 30, "kbps": 56, "loop": True, "rise": 7},
    "map.river":   {"files": (1, 1), "seconds": (14, 25), "lufs": -26, "phone": 40, "kbps": 56, "loop": True, "rise": 4},
    "map.town":    {"files": (1, 1), "seconds": (20, 30), "lufs": -26, "phone": 40, "kbps": 56, "loop": True, "rise": 7},
    "map.wagons":  {"files": (1, 1), "seconds": (10, 16), "lufs": -22, "phone": 40, "kbps": 48, "loop": True, "rise": 8},
    "map.oars":    {"files": (1, 1), "seconds": (10, 16), "lufs": -22, "phone": 40, "kbps": 48, "loop": True, "rise": 9},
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
    # The two pieces play in turn. The browser unpacks a whole piece: 45 s take 17 MB, so they stay short.
    "music.calm":  {"files": (1, 1), "seconds": (40, 45), "lufs": -18, "phone": 40, "kbps": 80},
    "music.travel": {"files": (1, 1), "seconds": (40, 45), "lufs": -18, "phone": 40, "kbps": 80},
}
LIMIT_MB = 2.5

# The soundtrack of the lands (#403, lands.py). It has an allowance of its own beside LIMIT_MB, because the game loads a
# piece only when its land is in view. No piece is shorter than 40 s or longer than 48, as with the two above.
LANDS = {f"music.{land}.{mood}": {"files": (1, 1), "seconds": (40, 48), "lufs": -18, "phone": 40, "kbps": 64 if mood == "calm" else 80}
         for land in ("almadena", "tallas", "morivik") for mood in ("calm", "travel")}
for land in ("almadena", "morivik"):          # Eric picked these on Dec 28, 2026 (land_almadena.py, land_morivik.py): a minute long, and they play whole
    for mood in ("calm", "travel"):
        LANDS[f"music.{land}.{mood}"] |= {"seconds": (55, 62), "kbps": 64}
LANDS_MB = 3.1       # 2.5 while every piece was 40 to 48 s long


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

PLAYS = {**{f"map.{k}": 20.25 for k in ("wind", "winter", "forest", "shore", "storm")}, "map.river": 14.25, "map.town": 22.25,
         "map.wagons": 14.0, "map.oars": 14.0}          # seconds one round of the loop plays; whole steps and strokes fit in the last two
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
        if score > 4 + (out[0][0] if out else score):
            break
        if all(abs(i - j) >= 0.75 * n for _, j in out):
            out.append((score, i))
        if len(out) == best:
            break
    print("    calm stretches at", [f"{i / 4:.0f} s ({score:.1f})" for score, i in out])
    return [x[i * SR // 4:i * SR // 4 + int(seconds * SR)] for _, i in out]


def hush(x, above=1200, most=2.0):
    """Take the birds and insects out of wind and water. Wind has no lines in its spectrum: wherever a narrow band
    stands more than `most` times over the usual of its neighbours, a third of a second about, it is held there."""
    out = np.zeros_like(x)
    for c in range(x.shape[1]):
        f, _, z = signal.stft(x[:, c], SR, nperseg=1024)
        size = np.abs(z)
        usual = ndimage.median_filter(ndimage.median_filter(size, (41, 1)), (1, 13)) + 1e-9
        g = np.where(f[:, None] >= above, np.minimum(1, most * usual / (size + 1e-9)), 1)
        y = signal.istft(z * g, SR, nperseg=1024)[1][:len(x)]
        out[:len(y), c] = y
    return out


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


def split(x, edges=(400, 1200, 3500)):
    """Bands that add up to x again. The cuts are steep: with gentle ones, most of what is in the top band of a dull
    sound comes from the bands below it, and turning it up or down does something else than was meant."""
    parts = []
    for f in edges:
        parts.append(signal.sosfiltfilt(signal.butter(3, f, "lowpass", fs=SR, output="sos"), x, axis=0))
        x = x - parts[-1]
    return parts + [x]


def flat(x, amount, seconds=1.0):
    """Take out swells in each of four bands on its own, so that neither a gust nor a passing hiss is left to know the loop by.
    What is above 3.5 kHz is watched more closely: a rustle there is over in a moment."""
    how = ((amount, seconds), (amount, seconds), (amount, 0.7 * seconds), ((1 + amount) / 2, 0.4 * seconds))
    return sum(even(p, a, t) for p, (a, t) in zip(split(x), how))


def alike(pools):
    """Give the stretches one colour, so that the ear does not hear one recording hand over to the next."""
    bands = [split(p) for p in pools]
    size = np.array([[np.sqrt((b ** 2).mean()) for b in p] for p in bands])
    return [sum(b * g for b, g in zip(p, np.sqrt(size.prod(0) ** (1 / len(size)) / s))) for p, s in zip(bands, size)]


def swells(x, seconds, count, depth, seed, rise=2.5, fall=3.5, lag=0.4):
    """Put a slow, even breath back into a bed that `flat` made level: `count` gusts or waves to each round of the
    loop, all about as strong and none quite on time, so that no single one is known again. In each the low
    sounds come first and move least, the high ones come `lag` seconds later and move most, as in a breaking wave."""
    r, t = np.random.default_rng(seed), np.arange(len(x)) / SR
    gap = seconds / count
    at, height = np.arange(count) * gap + r.uniform(-0.13, 0.13, count) * gap, r.uniform(0.88, 1.0, count)
    out = 0
    for band, part, late in zip(split(x, (500, 1800)), (0.55, 1.0, 1.2), (-lag, 0, lag)):
        up = np.zeros(len(x))
        for a, h in zip(at, height):
            d = (t - a - late + seconds / 2) % seconds - seconds / 2          # seconds from the top of this wave, round the loop
            up = np.maximum(up, h * np.where(d < 0, 0.5 + 0.5 * np.cos(np.pi * np.clip(d / rise, -1, 0)), 0.5 + 0.5 * np.cos(np.pi * np.clip(d / fall, 0, 1))))
        out = out + band * 10 ** (depth * part * (up - up.mean()) / 20)[:, None]
    return out


def close(x, seconds, drive=0.5, low=False):
    """Cut the loop where its end and its start sound most alike in level and in colour, once the player has
    folded one into the other; with `low`, also where it is quiet. Then round off the last few spikes."""
    n, f = int(round(seconds * SR)), int(FOLD * SR)
    e = levels(x.mean(1))                               # quarter seconds; FOLD is one of them
    k = n // (SR // 4)
    best, one, w = None, x.mean(1), SR // 10
    db = lambda j: 10 * np.log10((one[j:j + w] ** 2).mean() + 1e-12)
    for i in range(1, e.shape[1] - k - 2):
        after, before = e[:, i:i + 4].mean(1), e[:, i + k - 3:i + k + 1].mean(1)
        off = np.abs(after - before).sum() + abs(e[:, i + 1] - e[:, i + k - 1]).sum() * 0.5 + 0.5 * np.abs(after - np.median(e[:, i:i + k], 1)).sum()
        j = i * (SR // 4) + n
        off += 3 * abs(db(j) - db(j - w))                                       # the tenth of a second on each side of the join
        if low:
            off += 4 * max(0, np.mean(after - np.percentile(e[:, i:i + k], 15, axis=1)))
        if best is None or off < best[0]:
            best = (off, i)
    a = best[1] * (SR // 4)
    a += int(np.argmin(np.abs(np.diff(x.mean(1)[a + n - 1:a + n + 100]))))         # where one sample leads softly to the next
    y = x[a:a + n + f]
    p = np.percentile(np.abs(y), 99)
    return np.tanh(drive * y / p)


def bed(s, seed, seconds, sources, low, tone, layers=2, piece=(6, 11), semis=(-1, 1), amount=0.8, swell=1.0):
    """A place: the calm stretches of its recordings, laid over one another, evened out and coloured."""
    r = np.random.default_rng(seed)
    pools, gains = [], []
    for key, at, length, g in sources:
        y = dsp.filt(s(key, at, length, 2), "highpass", low, 2)
        for c in calm(y):
            pools.append(dsp.rms_norm(hush(c), 0.1))
            gains.append(g)
    pools = [g * p for g, p in zip(gains, alike(pools))]
    x = quilt(pools, seconds + 2 * SPARE, r, layers, *piece, semis)
    return tone(flat(x, amount, swell))


def wind(s):
    """Air over open country: a mountain top in Arizona, another in Chile, a ridge in Switzerland. Softer than the
    battle's wind: no grass hisses in it."""
    tone = lambda x: dsp.shelf(dsp.bell(x, 1000, 5, 0.6), 2800, -6)
    return close(swells(bed(s, 1, PLAYS["map.wind"], [("kitt", 0, None, 1.0), ("atacama", 14, None, 0.8), ("saleve", 0, None, 0.9)], 180, tone, layers=2, piece=(7, 12), semis=(-2, 0.5)), PLAYS["map.wind"], 3, 4, 1), PLAYS["map.wind"])


def winter(s):
    """A snowstorm in Kentucky with a howling Toronto wind far under it. Lower, with little above 2 kHz."""
    tone = lambda x: dsp.filt(dsp.bell(x, 500, 4, 0.8), "lowpass", 1800, 2)
    return close(swells(bed(s, 2, PLAYS["map.winter"], [("snow", 60, 70, 1.0), ("toronto", 150, 80, 0.7)], 150, tone, layers=2, piece=(7, 12), semis=(-5, -2.5), amount=0.6), PLAYS["map.winter"], 2, 5, 2, 4, 5), PLAYS["map.winter"])


def forest(s):
    """Wind in high pines, from two forests. No bird is put in: the ear would learn it."""
    tone = lambda x: dsp.filt(dsp.bell(x, 1500, 3, 0.6), "lowpass", 6500, 2)
    return close(swells(bed(s, 3, PLAYS["map.forest"], [("pines", 100, 200, 1.0), ("tallpines", 44, 76, 0.7), ("pine", 28, None, 0.5)], 220, tone, layers=2, piece=(6, 11), semis=(-1, 1)), PLAYS["map.forest"], 3, 4, 3, 2.8, 4), PLAYS["map.forest"])


def shore(s):
    """Surf in Oregon and California, and the ocean heard from a cliff 250 feet up. The breakers of one beach keep some
    of their own swell; the rest are held even, and three slow waves of one size go through it all."""
    r, n = np.random.default_rng(4), PLAYS["map.shore"] + 2 * SPARE
    far = bed(s, 4, PLAYS["map.shore"], [("cliff", 20, None, 1.0), ("oregon1", 0, None, 0.8), ("oregon2", 0, None, 0.8)], 110, lambda x: x, layers=2, piece=(6, 10))
    near = [dsp.rms_norm(flat(dsp.filt(s("simeon", 0, None, 2), "highpass", 130, 2), 0.35, 1.5), 0.1)]
    x = dsp.rms_norm(far, 0.1) + 0.75 * quilt(near, n, r, 2, 9, 14, (-2, 0.5), 2.5)[:len(far)]
    return close(swells(dsp.shelf(dsp.bell(x, 1100, 3, 0.6), 4500, -3), PLAYS["map.shore"], 3, 9, 4, 1.7, 4.6, 0.6), PLAYS["map.shore"])


def storm(s):
    """Heavy sea on rocks in Brittany and storm surf in England and on the Baltic, lowered, under a low howl of wind."""
    r, n = np.random.default_rng(5), PLAYS["map.storm"] + 2 * SPARE
    sea = bed(s, 5, PLAYS["map.storm"], [("brittany", 0, None, 1.0), ("bournemouth", 0, None, 0.8), ("baltic", 0, None, 0.8)], 70, lambda x: x, layers=3, piece=(6, 10), semis=(-5, -1.5), amount=0.6)
    howl = quilt([dsp.rms_norm(c, 0.1) for c in calm(dsp.filt(s("toronto", 150, 80, 2), "highpass", 200, 2))], n, r, 1, 8, 12, (-4, -2))
    x = dsp.rms_norm(sea, 0.1) + 0.4 * dsp.rms_norm(howl, 0.1)[:len(sea)]
    return close(swells(flat(dsp.shelf(dsp.bell(x, 700, 4, 0.6), 3000, -4), 0.4), PLAYS["map.storm"], 5, 7, 5, 1.0, 3.0, 0.3), PLAYS["map.storm"], 0.7)


def river(s):
    """A broad mountain river in Poland from 30 m, four rivers of the Alps and Saxony mixed by
    the author who recorded them, and rapids heard from close by."""
    tone = lambda x: dsp.shelf(dsp.bell(x, 900, 3, 0.6), 4000, -4)
    return close(bed(s, 6, PLAYS["map.river"], [("rapid", 20, 110, 1.0), ("rivers", 90, 170, 0.8), ("rapids", 26, 60, 0.9)], 130, tone, layers=2, piece=(4, 7), semis=(-3, 0), amount=0.5), PLAYS["map.river"])


# --- what moves ----------------------------------------------------------------------------------------

CARTS = (("oldcart", 6.4, 16.4, 120), ("oxcart", 0.3, 14.6, 120))         # recording, start, length, lowest Hz kept
HOOVES = ("steps", 0, None)
FLOCKS = (("goats", 60, 52), ("hens", 2, 26))
WASH = (("rivers", 100, 60), ("rapid", 30, 60))


def rows(s, key, table, low=120):
    """Single sounds cut from one recording: at what second, how long."""
    return [dsp.rms_norm(dsp.fade(dsp.filt(s(key, max(0, at - 0.02), n + 0.06), "highpass", low), 0.02, min(0.2, n * 0.4)), 0.1) for at, n in table]


def creaks(s):
    """Wood that groans: floor boards of two old houses."""
    return rows(s, "boards", ((3.33, 0.61), (11.36, 0.18), (13.50, 0.32), (17.63, 0.58), (26.39, 0.62), (27.47, 0.30), (28.50, 0.61)), 200) + \
        rows(s, "floor", ((7.13, 0.54), (26.71, 0.60), (30.46, 0.58), (34.88, 0.32), (40.07, 0.17), (41.25, 0.21)), 200)


def knocks(s, kit):
    """Wood on wood, short and dull."""
    return rows(s, "floor", ((1.99, 0.30), (4.47, 0.06), (20.47, 0.30), (21.53, 0.18), (22.80, 0.06)), 140) + [dsp.rms_norm(choke(tune(b, -5), 0.12), 0.1) for b in kit.box]


def wagons(s, kit, seed=7):
    """Two or three carts going by at an ox's walk. Four wheels, each with its own groan at the same point of every
    turn, as a dry axle has; slow hooves on dirt; the rumble and rattle of a real old cart behind it."""
    r, seconds = np.random.default_rng(seed), PLAYS["map.wagons"]
    long = seconds + 2 * SPARE
    beds = [dsp.rms_norm(even(dsp.filt(s(k, a, n, 2), "highpass", low, 2), 1.0, 0.35), 0.1) for k, a, n, low in CARTS]
    x = quilt(beds, long, r, 3, 1.6, 3.2, (-4, -1), 0.4).mean(1)
    base = np.sqrt((x ** 2).mean())
    x *= 0.6
    m = Mix(long + 2)
    groan = creaks(s)
    for w, turns in enumerate((4, 5, 6, 5)):                  # whole turns in one loop, so the join is on time
        every, own = seconds / turns, [groan[(w * 2 + j) % len(groan)] for j in (0, 5)]
        first, semis, d = r.uniform(0, every), r.uniform(-6, -1), r.uniform(8, 18)
        for t in np.arange(first - every, long, every):
            for j, y in enumerate(own):
                m.add(dsp.far(tune(np.clip(y, -0.4, 0.4), semis), d, 8), t + j * 0.45 * every + r.normal(0, 0.02), base / 0.1 * (2.2, 1.3)[j] * (1, 0.8, 0.6, 0.6)[w] * r.uniform(0.85, 1.1))
    steps = [dsp.rms_norm(np.clip(y, -0.6, 0.6), 0.1) for y in slices(dsp.filt(s(*HOOVES), "highpass", 90), 0.16, 0.24, 0.15)]
    print("    hoof steps cut:", len(steps))
    for beast in range(5):                                          # two near, three farther off
        stride, d, g = seconds / (8, 9, 8, 9, 10)[beast], (8, 10, 18, 22, 25)[beast], (2.2, 1.9, 1.4, 1.4, 1.4)[beast]
        start = r.uniform(0, stride)
        for foot in range(4):                                       # an ox walks four beats to a stride, two and two
            for t in np.arange(start + stride * (0, 0.22, 0.5, 0.72)[foot] - stride, long, stride):
                m.add(dsp.far(tune(steps[r.integers(len(steps))], r.uniform(-8, -4)), d, 8), t + r.normal(0, 0.025), base / 0.1 * g * r.uniform(0.7, 1.0))
    wood = knocks(s, kit)
    for t in np.arange(0, long, 0.5):
        m.add(dsp.far(tune(wood[r.integers(len(wood))], r.uniform(-6, 0)), r.uniform(8, 20), 8), t + r.uniform(0, 0.45), base / 0.1 * r.uniform(0.5, 1.0))
    x = x + m.x[:len(x)]
    x = dsp.echo(x, dsp.space(0.4, seed, 250, 3500, early=0.3), 0.08).mean(1)[:len(x)]
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 90), 1100, 4, 0.6), 4500, -6)
    return close(np.stack([even(x, 0.6, 1.5)] * 2, 1), seconds, 0.8)[:, 0]


def oars(s, kit, seed=8):
    """A galley at a cruise: 26 oars, five strokes to the loop, about 21 a minute. The blades go in almost together,
    the ropes and the hull groan as the men pull, the blades come out dripping, and the water runs along the side."""
    r, seconds, strokes = np.random.default_rng(seed), PLAYS["map.oars"], 5
    long, beat = seconds + 2 * SPARE, seconds / strokes
    dips = rows(s, "slosh", ((5.21, 0.5), (9.59, 0.5), (14.75, 0.2), (17.91, 0.4), (19.67, 0.38), (23.82, 0.5), (26.39, 0.5), (28.49, 0.5), (35.41, 0.6)), 150) + rows(s, "paddle", ((0.02, 0.6),), 150)
    pulls = rows(s, "slosh", ((5.21, 0.93), (23.82, 0.74), (28.49, 0.61), (31.91, 0.86), (35.41, 1.12)), 150) + rows(s, "paddle", ((0.02, 1.1),), 150)
    ropes = rows(s, "mooring", ((31.3, 0.9), (32.4, 0.9), (36.0, 0.9), (37.2, 0.9), (38.8, 0.8), (40.45, 0.9), (54.4, 0.9), (55.5, 0.9), (58.2, 0.9)), 200)
    groan, wood = creaks(s), knocks(s, kit)
    x = quilt([dsp.rms_norm(even(dsp.filt(s(k, a, n, 2), "highpass", 150, 2), 1.0, 0.4), 0.1) for k, a, n in WASH], long, r, 2, 3, 6, (-3, 0), 1.0).mean(1)
    base = np.sqrt((x ** 2).mean())
    level = lambda y, g: dsp.rms_norm(np.clip(y, -0.4, 0.4), base) * g
    m = Mix(long + 3)
    for t0 in np.arange(-beat, long + beat, beat):
        one = Mix(3.2)
        for _ in range(26):                                        # the catch
            one.add(dsp.far(level(tune(dips[r.integers(len(dips))], r.uniform(-7, 0)), 0.75), r.uniform(8, 24), 10), 0.12 + abs(r.normal(0, 0.05)), r.uniform(0.6, 1))
            if r.random() < 0.6:
                one.add(dsp.far(level(tune(wood[r.integers(len(wood))], r.uniform(-7, -2)), 0.5), r.uniform(8, 24), 10), 0.10 + abs(r.normal(0, 0.06)), r.uniform(0.5, 1))
        for _ in range(9):                                         # the pull
            one.add(dsp.far(dsp.fade(level(tune(ropes[r.integers(len(ropes))], r.uniform(-9, -3)), 0.55), 0.15, 0.3), r.uniform(8, 20), 10), 0.2 + r.uniform(0, 0.25), r.uniform(0.6, 1))
            one.add(dsp.far(dsp.fade(level(tune(pulls[r.integers(len(pulls))], r.uniform(-9, -4)), 0.6), 0.2, 0.4), r.uniform(8, 20), 10), 0.25 + r.uniform(0, 0.2), r.uniform(0.6, 1))
        for _ in range(3):
            one.add(dsp.far(level(tune(groan[r.integers(len(groan))], r.uniform(-9, -4)), 0.5), r.uniform(10, 20), 10), 0.35 + r.uniform(0, 0.5), 0.8)
        for _ in range(16):                                        # out of the water, dripping
            one.add(dsp.far(level(tune(dips[r.integers(len(dips))], r.uniform(-2, 4)), 0.4), r.uniform(10, 24), 10), 1.32 + abs(r.normal(0, 0.09)), r.uniform(0.4, 0.9))
        m.add(one.x * (0.13 * SR) ** 0.5 / np.sqrt((one.x ** 2).sum()), t0 + 0.4, base / 0.1)      # every stroke weighs the same
    x = 1.5 * x + m.x[int(0.4 * SR):][:len(x)]
    x = dsp.echo(x, dsp.space(0.5, seed, 250, 3500, early=0.3), 0.1).mean(1)[:len(x)]
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 100), 1000, 4, 0.6), 4500, -5)
    return close(np.stack([x] * 2, 1), seconds, 0.8, low=True)[:, 0]


# --- a town --------------------------------------------------------------------------------------------

def talk(s, long, r):
    """People, as in march.murmur: two crowds cut into pieces of a quarter to two fifths of a second, lowered, shuffled."""
    low = []
    for key in ("foyer", "hall"):
        x = dsp.filt(s(key, 0, None, 2), "highpass", 90)
        for semis in (-3.0, -5.5):
            y = np.stack([pitch(x[:, c], semis, 0) for c in (0, 1)], 1)
            low.append(dsp.rms_norm(dsp.limit(dsp.rms_norm(y, 0.1), -8), 0.1))
    return quilt(low, long, r, 5, 0.26, 0.42, (-0.5, 0.5), 0.1)


def town(s, src, seed=9):
    """A town from outside its gate: two smiths, a carpenter, a cart, a flock and hens, and people whose talk has been cut
    too small for any word."""
    r, seconds = np.random.default_rng(seed), PLAYS["map.town"]
    long = seconds + 2 * SPARE
    lib = lambda p: dsp.norm(dsp.load(src.lib("vcsl", p)))
    x = 1.0 * dsp.rms_norm(even(talk(s, long, r), 0.8, 0.6), 0.1)
    herd = [dsp.rms_norm(flat(dsp.filt(s(k, a, n, 2), "highpass", 250, 2), 1.0, 0.3), 0.1) for k, a, n in FLOCKS]
    x += 0.5 * dsp.rms_norm(even(quilt(alike(herd), long, r, 2, 4, 8, (-2, 0), 1.2), 0.9, 0.4), 0.1)
    beds = [dsp.rms_norm(even(dsp.filt(s(k, a, n, 2), "highpass", low, 2), 1.0, 0.35), 0.1) for k, a, n, low in CARTS]
    x += 0.4 * dsp.rms_norm(quilt(beds, long, r, 2, 2, 4, (-5, -2), 0.6), 0.1)
    bus = dsp.Bus(long + 2)
    anvil = [choke(lib(IDIO + f"Anvil/Anvil_Hit{h}_v{v}_rr1_Mid.wav"), 0.5) for h in (1, 2, 3) for v in (2, 3)]
    mallet = [choke(lib(IDIO + f"Cajon/Cajon_hit1_f_rr{k}.wav"), 0.12) for k in (1, 2)] + [choke(lib(MEM + f"Tom 1/TomH_rimS_v4_rr{k}_Mid.wav"), 0.1) for k in (1, 2)]
    # Each works at his own steady rate for a while, rests a moment and goes on: never a lone stroke.
    for pool, rate, d, pan, g, semis in ((anvil, 0.66, 55, -0.45, 1.0, (-6, -5)), (anvil, 0.81, 75, 0.5, 0.9, (-9, -8)), (mallet, 0.47, 50, 0.15, 0.9, (-3, -1))):
        t = -r.uniform(0, 3)
        while t < long:
            for k in range(r.integers(5, 9)):
                y = dsp.rms_norm(tune(pool[r.integers(len(pool))], r.uniform(*semis)), 0.1)
                bus.add(dsp.far(dsp.filt(np.clip(y, -0.9, 0.9), "lowpass", 2400, 1), d, 40), t, g * r.uniform(0.75, 1.0), pan + r.uniform(-0.05, 0.05))
                t += rate * r.uniform(0.96, 1.04)
            t += r.uniform(0.6, 1.6)
    x = x + 0.9 * bus.b[:len(x)]
    x = dsp.echo(x, dsp.space(0.9, seed, 250, 3200, early=0.4), 0.22)[:len(x)]
    x = dsp.shelf(dsp.bell(dsp.filt(x, "highpass", 150), 1000, 2, 0.6), 3500, -5)
    return close(even(x, 0.5, 0.8), seconds, 0.7)


PLACES = {"map.wind": wind, "map.winter": winter, "map.forest": forest, "map.shore": shore, "map.storm": storm, "map.river": river}
KNOCKS = {"ui.tap": (tap, 3), "ui.order": (order, 4), "ui.refused": (refused, 2)}
USES_KIT = (*KNOCKS, "map.wagons", "map.oars")          # cues whose license row also names the instrument library


def build(s, kit, src, cue):
    """Every file of one cue, at any level: `ship` sets the loudness."""
    if cue in PLACES:
        return [PLACES[cue](s)]
    if cue in KNOCKS:
        make, n = KNOCKS[cue]
        return [make(kit, i) for i in range(n)]
    return [{"map.wagons": lambda: wagons(s, kit), "map.oars": lambda: oars(s, kit), "map.town": lambda: town(s, src)}[cue]()]


BED = "the stretches where nothing stands out found by machine, bird calls and insects pressed down into the noise around them, laid over one another in long pieces, evened out in four bands and coloured, with slow swells of one size put back in code; the loop is cut where its end and its start are most alike"
DID = {
    "map.wind": f"Three mountain winds: {BED}.",
    "map.winter": f"A snowstorm and a howling winter wind, lowered, with little left above 1.8 kHz: {BED}.",
    "map.forest": f"Wind in three stands of pine: {BED}.",
    "map.shore": f"Surf on three beaches and the ocean from a high cliff: {BED}; one beach keeps part of its swell.",
    "map.storm": f"Heavy sea from three coasts, lowered, with a howling wind under it: {BED}.",
    "map.river": f"Six rivers: {BED}.".replace(", with slow swells of one size put back in code", ""),
    "map.town": "Two smiths, a carpenter, carts, goats, sheep and hens laid out at a distance; two talking crowds chopped into pieces of a quarter to two fifths of a second, lowered and shuffled so that no word is left.",
    "map.wagons": "Two real carts cut up and laid three deep; four wheels, each with its own creak at the same point of every turn; slow steps of five animals; knocks of loose wood.",
    "map.oars": "Splashes, a paddle, a mooring rope and floor boards cut into single sounds and laid out as 26 oars pulling five strokes, over running water.",
    "music": "Original score written in scripts/audio/mapmusic.py; single notes from the libraries retuned, shaped, mixed and given an echo.",
    "ui.tap": "A rim, a hide and a wood block, struck once, cut to a tenth of a second.",
    "ui.order": "A struck box, a rim and a hide drum laid on one another as one knock on a board.",
    "ui.refused": "Two dead strokes on slack hide and a box, the second lower.",
    "turn": "Four notes written in scripts/audio/mapmusic.py and played on single notes from the libraries, in other colours for each season.",
    "news": "A short signal written in scripts/audio/mapmusic.py and played on single notes and drum strokes from the libraries.",
}
