"""Two lines of men with shields and iron meeting, heard from about 20 metres, and the cue files for the
battle. All of it is CC0 recordings, cut up and layered: Eric's pick over a version made in code and a
mix of both (round one; the code for those is in git at 5b93968)."""
import numpy as np
from scipy import signal

import dsp
from dsp import SR

IDIO = "Idiophones/Struck Idiophones/"
MEM = "Membranophones/Struck Membranophones/"


def choke(x, s):
    """Die away sooner, as a thing held in the hand does."""
    return dsp.fade(x * np.exp(-3.5 * np.arange(len(x)) / SR / s), 0, 0.05)


def slices(x, gap=0.28, longest=0.9, floor=0.12):
    """Cut a take of separate blows into single blows, at the moments where the level jumps."""
    e = np.sqrt(signal.fftconvolve(dsp.filt(x, "highpass", 200) ** 2, np.ones(220) / 220, "same").clip(0))
    pre = np.concatenate([np.zeros(900), e[:-900]])
    top = np.percentile(e, 99.7)
    pk, _ = signal.find_peaks(np.where(e > 3 * pre, e, 0), height=floor * top, distance=int(gap * SR))
    out = []
    for i, p in enumerate(pk):
        a = max(0, p - int(0.006 * SR))
        b = min(len(x), a + int(longest * SR), (pk[i + 1] - int(0.01 * SR)) if i + 1 < len(pk) else len(x))
        if b - a > 0.12 * SR:
            out.append(dsp.norm(dsp.fade(x[a:b], 0.001, 0.05)))
    return out


def dull(x):
    """Middle of the spectrum in Hz: higher is brighter."""
    p = np.abs(np.fft.rfft(x)) ** 2
    return float((p * np.fft.rfftfreq(len(x), 1 / SR)).sum() / p.sum())


def pitch(x, semis, body=1.0):
    return x if abs(semis) < 0.05 else dsp.through(x, f"rubberband=pitch={2 ** (semis / 12):.5f}:formant={'preserved' if body == 1.0 else 'shifted'}")


class Recorded:
    def __init__(self, src, seed):
        r = np.random.default_rng(seed)
        fs = lambda k, c=1: dsp.load(src.freesound(k), c)
        cut = {k: slices(fs(k)) for k in ("clashes", "machete", "crowbar", "sickle")}
        print("  blows cut from each take:", {k: len(v) for k, v in cut.items()}, "| middle of spectrum, Hz:",
              {k: int(np.median([dull(s) for s in v])) if v else 0 for k, v in cut.items()})
        many = cut["clashes"]
        many = [many[i] for i in r.permutation(len(many))[:60]]
        blades = many + cut["machete"] + cut["sickle"]
        # Small blades recorded close ring high; down 2 to 6 half-steps and choked, they read as swords in a fist.
        self.blades = [dsp.norm(dsp.shelf(choke(dsp.resample(b, 2 ** (r.uniform(-6, -2) / 12)), r.uniform(0.25, 0.6)), 6000, -4)) for b in blades]
        lib = lambda p: dsp.norm(dsp.load(src.lib("vcsl", p)))
        woods = [dsp.norm(fs("thud"))] * 3 + [lib(IDIO + f"Cajon/Cajon_hit1_{d}_rr{k}.wav") for d in ("f", "fff") for k in (1, 2)] + \
                [lib(MEM + f"Tom 1/TomH_rimS_v4_rr{k}_Mid.wav") for k in (1, 2)]
        lows = [lib(MEM + f"Frame Drum/HDrumL_HitMuted_v3_rr{k}_Sum.wav") for k in (1, 2)] + [lib(MEM + "Bass Drum 2/bassdrum_hit_f.wav")]
        irons = [lib(IDIO + f"Brake Drum/BrakeDrum{n}_v3_rr1_Mid.wav") for n in ("1_Hammer", "2_Hammer3")] + cut["crowbar"]
        self.shields = []
        for _ in range(30):
            x = np.zeros(int(0.8 * SR))
            for pool, g, lo, hi, s in ((woods, 1.0, -9, -3, 0.35), (lows, 0.38, -2, 3, 0.18), (irons, r.uniform(0.15, 0.5), -5, 2, 0.12), (blades, r.uniform(0, 0.3), -6, -2, 0.15)):
                y = choke(dsp.resample(pool[r.integers(len(pool))], 2 ** (r.uniform(lo, hi) / 12)), s)
                i = int(r.uniform(0, 0.007) * SR)
                k = min(len(y), len(x) - i)
                x[i:i + k] += g * dsp.norm(y)[:k]
            self.shields.append(dsp.norm(np.tanh(1.5 * dsp.norm(x))))
        run = dsp.filt(fs("running"), "highpass", 60)
        self.steps = slices(run, gap=0.2, longest=0.3, floor=0.2) or [dsp.norm(run[:SR // 3])]
        self.charge, self.riot = (dsp.filt(fs(k, 2), "highpass", 140) for k in ("charge", "riot"))

    def crowd(self, seconds, r, copies=5):
        """The recorded crowd is a few dozen people of all voices in a room. Copies, moved down and in time,
        make it larger and rougher."""
        out = np.zeros((int(seconds * SR), 2))
        for i in range(copies):
            s = [-1.0, -3.5, -2.2, -4.6, -5.5, -3.0][i % 6]
            y = np.stack([pitch(self.riot[:, c], s, 0) for c in ((0, 1) if i % 2 else (1, 0))], 1)
            y = np.roll(y, int(r.uniform(0, len(y))), axis=0)
            y = np.tile(y, (int(np.ceil(len(out) / len(y))) + 1, 1))
            out += y[:len(out)] * r.uniform(0.7, 1)
        return out / np.sqrt((out ** 2).mean())


def fight(kit, seconds, seed, contact=1.9):
    """Lay out the scene: the run in, the crash along the line, the press, then a slackening."""
    r = np.random.default_rng(seed)
    bus = dsp.Bus(seconds + 1)
    pick = lambda pool: pool[r.integers(len(pool))]

    def put(x, t, d, g):
        bus.add(dsp.far(x, d), t, g, float(np.clip(r.normal(0, 0.45), -0.95, 0.95)))

    # Running feet of both lines, closer and closer, stopping at contact.
    for t in r.uniform(0, contact + 0.15, 230):
        put(pick(kit.steps), t, r.uniform(12, 30), 0.24 * (0.15 + 0.85 * (max(t, 0) / contact) ** 1.5))
    # The crash runs along the line in about half a second: shields first.
    for t in contact + np.abs(r.normal(0, 0.2, 46)):
        put(pick(kit.shields), t, r.uniform(9, 28), r.uniform(0.75, 1.15))
    for t in contact + 0.05 + np.abs(r.normal(0, 0.35, 16)):
        put(pick(kit.blades), t, r.uniform(11, 30), r.uniform(0.5, 0.9))
    # The press: blows in short flurries by pairs of men, each pair in its own place.
    for _ in range(20):
        t, d, pan = r.uniform(contact + 0.3, seconds - 0.7), r.uniform(9, 34), r.uniform(-0.9, 0.9)
        for _ in range(r.integers(2, 6)):
            slack = np.interp(t, [contact, seconds - 2, seconds], [1, 0.85, 0.4])
            wood = r.random() < 0.66
            bus.add(dsp.far(pick(kit.shields if wood else kit.blades), d), t, slack * (r.uniform(0.6, 1.05) if wood else r.uniform(0.5, 0.95)), pan)
            t += r.uniform(0.16, 0.5)
    for _ in r.uniform(contact, seconds - 0.6, 10):
        r.uniform(), r.normal()                      # draws once used for scrapes, kept so the clash stays as Eric heard it
    # Voices.
    swell = lambda t: np.interp(t, [0, contact * 0.7, contact, contact + 1.5, seconds - 1.5, seconds], [0.15, 0.6, 1, 0.8, 0.7, 0.35])
    c = kit.crowd(seconds + 1, r)
    bus.b += 0.12 * dsp.filt(c, "lowpass", 6500, 1) * swell(np.arange(bus.n) / SR)[:, None]
    for s, g, at in ((-2.0, 1, 0.0), (-4.5, 0.9, 0.12), (-6.0, 0.6, 0.25)):       # the yell of the charge
        y = np.stack([pitch(kit.charge[:, j], s, 0) for j in (0, 1)], 1)
        i = int(max(0, np.argmax(np.abs(y).max(1) > 0.2 * np.abs(y).max()) - 0.05 * SR))
        y = dsp.fade(y[i:i + int((contact + 2.5) * SR)], 0.05, 1.8)
        bus.add(dsp.filt(y / np.sqrt((y ** 2).mean()), "lowpass", 6500, 1), at, 0.07 * g)
    x = dsp.echo(bus.b, dsp.space(0.7, seed + 1, 200, 3500, early=0.5), 0.12)[:bus.n]
    n = int(seconds * SR)
    return dsp.fade(dsp.filt(glue(dsp.shelf(x[:n], 2500, 4)), "highpass", 70), 0.15, 0.9)


def glue(x, drive=1.35):
    """Tame single spikes so the crowd of blows can be louder, as air and ear do."""
    p = np.percentile(np.abs(x), 99.5)
    return np.tanh(drive * x / p * 0.6)


def near(kit, seed):
    """Ten single blows close by, for the battle: five on shields, three blade on blade, two where a blade slides off onto a shield."""
    r = np.random.default_rng(seed)
    out = []
    ir = dsp.space(0.35, 77, 250, 5000, early=0.5)
    for i in range(10):
        x = np.zeros(int(1.0 * SR))
        pool = kit.blades if 5 <= i < 8 else kit.shields
        y = pool[(i * 7 + r.integers(3)) % len(pool)][:len(x)]
        x[:len(y)] += y
        if 5 <= i < 8:                               # a blade blow needs an arm behind it
            y = kit.shields[r.integers(len(kit.shields))]
            x[:len(y)] += 0.35 * dsp.filt(y, "lowpass", 900)[:len(x)]
        if i >= 8:
            j = int(r.uniform(0.09, 0.14) * SR)
            y = kit.blades[r.integers(len(kit.blades))][:len(x) - j]
            x[j:j + len(y)] += 0.55 * y
        y = dsp.echo(dsp.filt(x, "highpass", 55), ir, 0.12)
        y = y[:int(1.3 * SR)]
        e = np.abs(y).max(1)
        last = np.flatnonzero(e > 0.0025 * e.max())[-1]
        one = dsp.fade(np.tanh(1.3 * dsp.norm(y[:last])).mean(1), 0.0005, 0.08)
        out.append(np.pad(one, (0, max(0, int(0.7 * SR) - len(one)))))   # the loudness meter needs 0.4 s
    return out


def crowd_loop(kit, seconds, seed):
    """The press heard as a mass, laid on a circle so the end runs into the beginning."""
    r = np.random.default_rng(seed)
    bus = dsp.Bus(seconds, wrap=True)
    # Spread evenly with a little wander, so no part of the loop stands out and gives it away.
    spots = lambda n: (np.arange(n) + r.uniform(0, 1, n)) * seconds / n
    for pool, rate, lo, hi, g in ((kit.shields, 30, 22, 60, 0.8), (kit.blades, 15, 25, 60, 0.75), (kit.steps, 24, 20, 40, 0.2)):
        for t in spots(int(rate * seconds)):
            bus.add(dsp.far(pool[r.integers(len(pool))], r.uniform(lo, hi)), t, g, r.uniform(-0.95, 0.95))
    c = dsp.filt(kit.crowd(seconds + 2, r, 6), "lowpass", 5000, 1)
    n, m = bus.n, 2 * SR                             # blend the last two seconds into the first two
    w = np.sin(np.linspace(0, np.pi / 2, m))[:, None]
    body = c[:n].copy()
    body[:m] = c[:m] * w + c[n:n + m] * np.sqrt(1 - w ** 2)
    bus.b += 0.1 * body
    x = dsp.echo(bus.b, dsp.space(0.9, 5, 200, 3000), 0.18, wrap=True)
    lap = np.concatenate([x[-SR:], x])               # let the filter settle before the loop begins
    # A phone's speaker gives little below 500 Hz, so voices and iron are lifted and the drum body held back.
    lap = dsp.bell(dsp.bell(dsp.filt(lap, "highpass", 70), 150, -5, 0.7), 1700, 6, 0.6)
    return glue(dsp.shelf(lap, 3000, 2)[SR:], 1.2)
