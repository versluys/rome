"""Two lines of men with shields and iron meeting, heard from about 20 metres, three ways:
A from CC0 recordings, B made entirely in code, C both together. Also the cue files for the battle."""
import numpy as np
from scipy import signal

import dsp
from dsp import SR

IDIO = "Idiophones/Struck Idiophones/"
MEM = "Membranophones/Struck Membranophones/"


# ---------------------------------------------------------------- made in code
def ring(rng, freqs, decays, amps, seconds, contact=0.0006, jitter=0.03):
    """A struck thing: each way it can shake is a tone that dies away, set off by one short push. A longer
    push (soft contact) wakes fewer high tones."""
    t = np.arange(int(seconds * SR)) / SR
    x = np.zeros(len(t))
    for f, d, a in zip(freqs, decays, amps):
        f = f * (1 + rng.normal(0, jitter))
        if f > 16000:
            continue
        push = abs(np.sinc(f * contact)) + 0.02
        x += a * push * np.exp(-6.9 * t / (d * rng.uniform(0.75, 1.3))) * np.sin(2 * np.pi * f * t + rng.uniform(0, 0.6))
    return x


def burst(rng, seconds, low, high, decay):
    n = int(seconds * SR)
    x = rng.standard_normal(n) * np.exp(-6.9 * np.arange(n) / SR / decay)
    return dsp.filt(dsp.filt(x, "highpass", low), "lowpass", high)


def boards(rng, hard=1.0):
    """A hit on a plank shield faced with hide: low, short, a crack on top."""
    f0 = rng.uniform(95, 165)
    k = np.array([1, 1.52, 2.31, 2.9, 3.86, 5.1, 6.7, 8.8, 11.5, 15])
    x = ring(rng, f0 * k, 0.36 / k ** 0.5, 1 / k ** 0.5, 0.6, contact=0.0011 / hard, jitter=0.05)
    crack = burst(rng, 0.12, 700, 5200, 0.045)
    thump = burst(rng, 0.25, 45, 220, 0.12)
    x[:len(crack)] += 1.1 * hard * dsp.norm(crack)
    x[:len(thump)] += 0.9 * dsp.norm(thump) * np.abs(x).max()
    return dsp.norm(np.tanh(1.6 * dsp.norm(x)))


def blade(rng, held=0.5):
    """An iron blade struck and still held in the hand: a bar's uneven overtones, choked by the grip."""
    f0 = rng.uniform(330, 620)
    k = np.array([1, 2.756, 5.404, 8.933, 13.34, 18.6, 24.8])
    twist = np.array([3.6, 7.3, 11.1, 15.2, 19.7])
    f = np.concatenate([f0 * k, f0 * twist, f0 * k[1:6] * 1.013])
    d = held * np.concatenate([1.0 / k ** 0.35, 0.7 / twist ** 0.3, 0.9 / k[1:6] ** 0.35])
    a = np.concatenate([0.35 + 0 * k, 0.3 + 0 * twist, 0.25 + 0 * k[1:6]])
    x = np.zeros(int(1.1 * SR))
    at = 0.0
    for i in range(rng.integers(2, 5)):             # edges chatter: two to four contacts in a few ms
        h = ring(rng, f, d, a, 1.05, contact=0.00012, jitter=0.012 if i == 0 else 0.0) * (0.75 ** i)
        j = int(at * SR)
        x[j:j + len(h)] += h[:len(x) - j]
        at += rng.uniform(0.004, 0.022)
    tick = burst(rng, 0.03, 2500, 14000, 0.012)
    x[:len(tick)] += 1.4 * dsp.norm(tick) * np.abs(x).max()
    return dsp.norm(x)


def boss(rng):
    """Iron boss or rim on a shield: duller plate, quick to die."""
    f0 = rng.uniform(420, 900)
    k = np.array([1, 1.73, 2.33, 3.9, 4.1, 5.98, 6.3, 8.7, 11.2])
    x = ring(rng, f0 * k, 0.28 / k ** 0.4, 1 / k ** 0.3, 0.6, contact=0.0003)
    return dsp.norm(x)


def scrape(rng, seconds=0.35):
    """Edge dragged along iron: thousands of tiny knocks, sliding in pitch."""
    n = int(seconds * SR)
    x = rng.standard_normal(n) * (0.4 + 0.6 * (rng.random(n) > 0.9))
    out = np.zeros(n)
    for f in rng.uniform(1800, 7000, 6):
        b, a = signal.iirpeak(f, 9, SR)
        out += signal.lfilter(b, a, x)
    return dsp.norm(out * np.sin(np.pi * np.linspace(0, 1, n)) ** 1.3)


def shield_hit(rng, hard=1.0):
    x = np.zeros(int(0.9 * SR))
    b = boards(rng, hard)
    x[:len(b)] += b
    if rng.random() < 0.75:
        m, i = boss(rng), int(rng.uniform(0, 0.006) * SR)
        x[i:i + len(m)] += rng.uniform(0.25, 0.6) * m
    if rng.random() < 0.35:
        s, i = scrape(rng, rng.uniform(0.12, 0.3)), int(rng.uniform(0.01, 0.05) * SR)
        x[i:i + len(s)] += rng.uniform(0.08, 0.2) * s
    return dsp.norm(x)


VOWELS = {"a": (780, 1250, 2700, 3500), "o": (560, 960, 2550, 3400), "e": (620, 1750, 2600, 3600)}


def shout(rng, seconds, effort=1.0):
    """One man's roar: a buzzing throat (pulses, unsteady, rising then falling) through a mouth shape."""
    n = int(seconds * SR)
    t = np.linspace(0, 1, n)
    base = rng.uniform(150, 265) * (1 + 0.15 * effort)
    wander = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, 14), rng.normal(0, 0.035, 14))
    f = base * (0.82 + 0.3 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) ** 0.6 + wander)
    rough = 1 + 0.35 * np.repeat(rng.normal(0, 1, n // 160 + 1), 160)[:n] * 0.3
    ph = np.cumsum(f * rough / SR)
    saw = 2 * (ph % 1) - 1
    src = np.diff(saw, prepend=0) * -0.6 + 0.4 * saw + 0.25 * rng.standard_normal(n)
    v, w = VOWELS[rng.choice(list("aaoe"))], VOWELS[rng.choice(list("aao"))]
    size = rng.uniform(0.92, 1.08)
    out = np.zeros(n)
    for mouth, mix in ((v, 1 - t), (w, t)):
        for fr, bw, g in zip(mouth, (110, 140, 220, 300), (1, 0.8, 0.55, 0.3)):
            r = np.exp(-np.pi * bw / SR)
            th = 2 * np.pi * fr * size / SR
            out += mix * g * signal.lfilter([1 - r], [1, -2 * r * np.cos(th), r * r], src)
    env = np.interp(t, [0, 0.06, 0.55, 1], [0, 1, 0.85, 0])
    # A shout carries little of its lowest tone and much between 1 and 4 kHz.
    out = dsp.bell(dsp.filt(out * env, "highpass", 420, 2), 2600, 9, 0.8)
    return dsp.norm(np.tanh(1.8 * dsp.norm(out)))


def step(rng):
    """A running foot in dry grass, with a little kit jingling."""
    x = burst(rng, 0.16, 50, 320, 0.07)
    g = burst(rng, 0.16, 1500, 7000, 0.09) * 0.10
    j = np.zeros(len(x))
    for _ in range(rng.integers(1, 4)):
        h = ring(rng, rng.uniform(3000, 9000, 4), [0.04] * 4, [1] * 4, 0.05, 0.00005)
        i = rng.integers(0, len(x) - len(h))
        j[i:i + len(h)] += h
    return dsp.norm(dsp.norm(x) + g + 0.05 * dsp.norm(j))


class Coded:
    """Everything the fight needs, made in code."""

    def __init__(self, seed):
        r = np.random.default_rng(seed)
        self.shields = [shield_hit(r, r.uniform(0.7, 1.4)) for _ in range(26)]
        self.blades = [blade(r, r.uniform(0.35, 1.0)) for _ in range(18)]
        self.scrapes = [scrape(r, r.uniform(0.15, 0.45)) for _ in range(8)]
        self.shouts = [shout(r, r.uniform(0.7, 2.4), r.uniform(0.3, 1.3)) for _ in range(46)]
        self.grunts = [shout(r, r.uniform(0.16, 0.35), 0.4) for _ in range(12)]
        self.steps = [step(r) for _ in range(24)]


# ---------------------------------------------------------------- from recordings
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
        choke = lambda x, s: dsp.fade(x * np.exp(-3.5 * np.arange(len(x)) / SR / s), 0, 0.05)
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
        self.scrapes = [np.zeros(200)]               # no free recording of one was found
        run = dsp.filt(fs("running"), "highpass", 60)
        self.steps = slices(run, gap=0.2, longest=0.3, floor=0.2) or [dsp.norm(run[:SR // 3])]
        self.charge, self.riot = (dsp.filt(fs(k, 2), "highpass", 140) for k in ("charge", "riot"))
        self.shouts = self.grunts = None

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


def fight(kits, seconds, seed, contact=1.9, roar=True):
    """Lay out the scene: the run in, the crash along the line, the press, then a slackening. Several kits
    (A and B's sounds) can share the work."""
    r = np.random.default_rng(seed)
    bus = dsp.Bus(seconds + 1)
    pick = lambda name: (lambda p: p[r.integers(len(p))])([p for k in kits if (p := getattr(k, name))][r.integers(sum(bool(getattr(k, name)) for k in kits))])

    def put(x, t, d, g):
        bus.add(dsp.far(x, d), t, g, float(np.clip(r.normal(0, 0.45), -0.95, 0.95)))

    # Running feet of both lines, closer and closer, stopping at contact.
    for t in r.uniform(0, contact + 0.15, 230):
        put(pick("steps"), t, r.uniform(12, 30), 0.24 * (0.15 + 0.85 * (max(t, 0) / contact) ** 1.5))
    # The crash runs along the line in about half a second: shields first.
    for t in contact + np.abs(r.normal(0, 0.2, 46)):
        put(pick("shields"), t, r.uniform(9, 28), r.uniform(0.75, 1.15))
    for t in contact + 0.05 + np.abs(r.normal(0, 0.35, 16)):
        put(pick("blades"), t, r.uniform(11, 30), r.uniform(0.5, 0.9))
    # The press: blows in short flurries by pairs of men, each pair in its own place.
    for _ in range(20):
        t, d, pan = r.uniform(contact + 0.3, seconds - 0.7), r.uniform(9, 34), r.uniform(-0.9, 0.9)
        for _ in range(r.integers(2, 6)):
            slack = np.interp(t, [contact, seconds - 2, seconds], [1, 0.85, 0.4])
            wood = r.random() < 0.66
            bus.add(dsp.far(pick("shields" if wood else "blades"), d), t, slack * (r.uniform(0.6, 1.05) if wood else r.uniform(0.5, 0.95)), pan)
            t += r.uniform(0.16, 0.5)
    for t in r.uniform(contact, seconds - 0.6, 10):
        put(pick("scrapes"), t, r.uniform(10, 25), 0.35)
    # Voices.
    swell = lambda t: np.interp(t, [0, contact * 0.7, contact, contact + 1.5, seconds - 1.5, seconds], [0.15, 0.6, 1, 0.8, 0.7, 0.35])
    coded = [k for k in kits if k.shouts]
    taped = [k for k in kits if k.shouts is None]
    share = 1 / np.sqrt(len(kits))
    for k in coded:
        for t in np.concatenate([r.uniform(-0.3, contact, 60), r.uniform(contact, seconds - 0.8, 110)]):
            put(k.shouts[r.integers(len(k.shouts))], max(t, 0), r.uniform(12, 40), 0.42 * share * swell(t) * r.uniform(0.5, 1))
        for t in r.uniform(contact, seconds - 0.4, 34):
            put(k.grunts[r.integers(len(k.grunts))], t, r.uniform(9, 22), 0.32 * share)
    for k in taped:
        n = bus.n
        c = k.crowd(seconds + 1, r)
        c = dsp.filt(c, "lowpass", 6500, 1) * swell(np.arange(n) / SR)[:, None]
        bus.b += 0.12 * share * c
        for s, g, at in ((-2.0, 1, 0.0), (-4.5, 0.9, 0.12), (-6.0, 0.6, 0.25)):       # the yell of the charge
            y = np.stack([pitch(k.charge[:, j], s, 0) for j in (0, 1)], 1)
            i = int(max(0, np.argmax(np.abs(y).max(1) > 0.2 * np.abs(y).max()) - 0.05 * SR))
            y = dsp.fade(y[i:i + int((contact + 2.5) * SR)], 0.05, 1.8)
            bus.add(dsp.filt(y / np.sqrt((y ** 2).mean()), "lowpass", 6500, 1), at, 0.07 * share * g)
    x = dsp.echo(bus.b, dsp.space(0.7, seed + 1, 200, 3500, early=0.5), 0.12)[:bus.n]
    n = int(seconds * SR)
    return dsp.fade(dsp.filt(glue(dsp.shelf(x[:n], 2500, 4)), "highpass", 70), 0.15, 0.9)


def glue(x, drive=1.35):
    """Tame single spikes so the crowd of blows can be louder, as air and ear do."""
    p = np.percentile(np.abs(x), 99.5)
    return np.tanh(drive * x / p * 0.6)


def near(kits, seed):
    """Ten single blows close by, for the battle: five on shields, three blade on blade, two that scrape."""
    r = np.random.default_rng(seed)
    out = []
    ir = dsp.space(0.35, 77, 250, 5000, early=0.5)
    for i in range(10):
        x = np.zeros(int(1.0 * SR))
        for k in kits:
            pool = k.shields if i < 5 or i >= 8 else k.blades
            y = pool[(i * 7 + r.integers(3)) % len(pool)][:len(x)]
            x[:len(y)] += r.uniform(0.6, 1) * y
        if i >= 5 and i < 8:                         # a blade blow needs an arm behind it
            y = kits[-1].shields[r.integers(len(kits[-1].shields))]
            x[:len(y)] += 0.35 * dsp.filt(y, "lowpass", 900)[:len(x)]
        if i >= 8:
            s = scrape(r, 0.4)
            j = int(0.03 * SR)
            x[j:j + len(s)] += 0.3 * s
        y = dsp.echo(dsp.filt(x, "highpass", 55), ir, 0.12)
        y = y[:int(1.3 * SR)]
        e = np.abs(y).max(1)
        last = np.flatnonzero(e > 0.0025 * e.max())[-1]
        one = dsp.fade(np.tanh(1.3 * dsp.norm(y[:last])).mean(1), 0.0005, 0.08)
        out.append(np.pad(one, (0, max(0, int(0.7 * SR) - len(one)))))   # the loudness meter needs 0.4 s
    return out


def crowd_loop(kits, seconds, seed):
    """The press heard as a mass, laid on a circle so the end runs into the beginning."""
    r = np.random.default_rng(seed)
    bus = dsp.Bus(seconds, wrap=True)
    for k in kits:
        # Spread evenly with a little wander, so no part of the loop stands out and gives it away.
        spots = lambda n: (np.arange(n) + r.uniform(0, 1, n)) * seconds / n
        for t in spots(150):
            bus.add(dsp.far(k.shields[r.integers(len(k.shields))], r.uniform(22, 60)), t, 0.8, r.uniform(-0.95, 0.95))
        for t in spots(75):
            bus.add(dsp.far(k.blades[r.integers(len(k.blades))], r.uniform(25, 60)), t, 0.75, r.uniform(-0.95, 0.95))
        for t in spots(120):
            bus.add(dsp.far(k.steps[r.integers(len(k.steps))], r.uniform(20, 40)), t, 0.2, r.uniform(-0.95, 0.95))
        if k.shouts:
            for t in spots(190):
                bus.add(dsp.far(k.shouts[r.integers(len(k.shouts))], r.uniform(20, 60)), t, 0.5 * r.uniform(0.6, 1), r.uniform(-0.95, 0.95))
        else:
            c = dsp.filt(k.crowd(seconds + 2, r, 6), "lowpass", 5000, 1)
            n, m = bus.n, 2 * SR                     # blend the last two seconds into the first two
            w = np.sin(np.linspace(0, np.pi / 2, m))[:, None]
            body = c[:n].copy()
            body[:m] = c[:m] * w + c[n:n + m] * np.sqrt(1 - w ** 2)
            bus.b += 0.05 * body
    x = dsp.echo(bus.b, dsp.space(0.9, 5, 200, 3000), 0.18, wrap=True)
    lap = np.concatenate([x[-SR:], x])               # let the filter settle before the loop begins
    return glue(dsp.shelf(dsp.filt(lap, "highpass", 60), 2500, 4)[SR:], 1.2)
