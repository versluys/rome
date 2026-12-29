"""The music of Tallas on the campaign map (#403): two pieces that take turns for as long as the camera is over that land.

    calm     Eric picked this one on Dec 28, 2026, and asked for no change: keep it as it is
    travel   its companion: the same players, beat, key and mood, with other tunes and the whistle first

A western at an easy walk: a warm trumpet, a mellow harmonica and a whistle take turns over a low drum, a plucked bass and a horse
that walks, with a guitar as a faint chord behind them. What Eric wants of the map's music: one steady beat, never faster later, calm
from the first bar to the last. Of the trumpet and the harmonica he asked for warmth and warble, and that the guitar stay in the
background. Both pieces are in E minor and count four at 70 beats a minute on one straight grid (`Beat`).
docs/audio/land-tallas.md says what was measured. Nobody who works on this can hear it."""
import numpy as np
from scipy import signal
from scipy.interpolate import PchipInterpolator

import dsp
import sources
from dsp import SR
from lands import SKIN, Hall, Hits, Stage, astray, finish, smooth_noise, wind
from music import m

sources.LIBS |= {   # an agent read the license file and the readme at this commit on Dec 28, 2026: CC0 1.0
    "gretsch": {"repo": "sfzinstruments/karoryfer.black-and-green-guitars", "commit": "b3b3249d37dc977a1a297bd2dc053e6d9b6b805c",
                "name": "Black And Green Guitars", "author": "Karoryfer Lecolds, recorded by Brian Wood"}}
sources.FREESOUND |= {      # an agent read each page on Dec 28, 2026: Creative Commons 0
    "whistler1": {"id": 699254, "user": 340588, "by": "beautifuldaymonster1968", "title": "THE WHISTLE.wav", "made": "the author whistling; we use single notes, not the tune"},
    "whistler2": {"id": 369296, "user": 6790631, "by": "georgisound", "title": "Whistling_Tunes.wav", "made": "the author whistling at random; we use single notes"},
    "whistler3": {"id": 411879, "user": 7919598, "by": "Yin_Yang_Jake007", "title": "Cheery Whistling.mp3", "made": "someone whistling; we use single notes, not the tune"}}

MADE = ("Single recorded notes brought in tune, joined, mixed and given an echo. The vibrato and the soft tone of trumpet and harmonica are added by our script. "
        "The whistle is made of single notes of three people whistling, joined into our tune. The wind and the guitar amplifier are made in code.")
DID = {
    "calm": f"Original score in scripts/audio/land_tallas.py. {MADE}",
    "travel": f"Original score in scripts/audio/land_tallas.py, a companion to the calm piece. {MADE}",
}


# --- time and force ----------------------------------------------------------------------------------------

class Beat:
    """One tempo from the first beat to the last. Every player stands on the same straight grid. A player misses it by a
    few thousandths of a second, and a tune lies a little behind it."""
    NEAR = {"ground": 2.5, "tune": 5.0}         # spread round the grid in ms; anyone else 5.5

    def __init__(self, bpm, phrases, seed, start=0.3):
        self.q, self.start, self.rng = 60 / bpm, start, np.random.default_rng(seed)
        self.cuts, self.miss, self.push = np.array(phrases, float), {}, {}

    def at(self, beat, who=None, kind=None):
        t = self.start + beat * self.q
        if who:
            s = self.NEAR.get(kind, 5.5)
            v = self.miss[who] = 0.4 * self.miss.get(who, 0) + self.rng.normal(0, 0.92 * s)
            t += float(np.clip(v + 7, 0, 15) if kind == "tune" else np.clip(v, -2 * s, 2 * s)) / 1000
        return t

    def force(self, beat, v, who="x", arc=0.10, spread=0.045):
        """Loudness of one note: it swells to two thirds of the phrase and falls away, and no two are alike."""
        i = int(np.clip(np.searchsorted(self.cuts, beat, "right") - 1, 0, len(self.cuts) - 2))
        u = np.clip((beat - self.cuts[i]) / (self.cuts[i + 1] - self.cuts[i]), 0, 1)
        self.push[who] = 0.5 * self.push.get(who, 0) + self.rng.normal(0, spread)
        return float(np.clip(v * (1 + arc * (np.sin(np.pi * min(1, u / 1.3)) - 0.6) + self.push[who]), 0.12, 1))


# --- recorded notes ----------------------------------------------------------------------------------------

class Takes:
    """Recordings of single notes, each cut to its start, brought to one level and measured for pitch. `pull` never hands
    out the same one twice running, nor goes round in a fixed order, and borrows the take of a
    neighbouring note, so that a repeated note changes."""

    def __init__(self, src, lib, table, seed=0):
        self.src, self.lib, self.table, self.mem, self.last, self.rng = src, lib, table, {}, {}, np.random.default_rng(seed)

    def load(self, f, note):
        if f not in self.mem:
            x = dsp.load(self.src.lib(self.lib, f), 2)[:14 * SR]
            a = np.abs(x).max(1)
            i = int(np.argmax(a > 0.03 * a.max()))
            if self.lib == "gretsch":       # up to 22 ms of finger on the string come before the stroke itself: the stroke is what must lie on the beat
                y = dsp.filt(x[:SR // 2].mean(1), "highpass", 300)
                e = (y[:len(y) // 88 * 88].reshape(-1, 88) ** 2).mean(1)
                i = 88 * int(np.argmax(e > 0.16 * e.max()))
            x = x[max(0, i - int(0.004 * SR)):]
            k = SR // 10
            e = np.sqrt(np.convolve((x[:4 * SR] ** 2).mean(1), np.ones(k) / k, "valid").max())
            self.mem[f] = signal.resample_poly(x * 0.1 / e, 2, 1, axis=0), astray(x.mean(1), note)
        return self.mem[f]

    def pull(self, layer, note, reach=1, stay=0.6):
        """-> samples at twice the rate, and how many semitones to move them."""
        notes = sorted({n for n, l in self.table if l == layer}, key=lambda n: abs(n - note))
        near = [n for n in notes if abs(n - note) <= max(reach, abs(notes[0] - note))]
        pool = [(n, f) for n in near for f in self.table[n, layer]]
        w = np.array([stay if n == near[0] else (1 - stay) / 2 for n, _ in pool])
        used = self.last.setdefault(layer, [])
        w = w * np.array([0.0 if len(pool) > 1 and f in used[-max(1, min(3, len(pool) // 2)):] else 1.0 for _, f in pool])
        n, f = pool[self.rng.choice(len(pool), p=w / w.sum())]
        used.append(f)
        x, off = self.load(f, n)
        return x, note - n - off


def read(x, semis, start=0.0):
    """Play samples kept at twice the rate along a curve of semitones."""
    pos = 2 * start * SR + 2 * np.cumsum(2 ** (np.asarray(semis) / 12))
    pos = pos[pos < len(x) - 2]
    i = pos.astype(int)
    w = (pos - i)[:, None]
    return x[i] * (1 - w) + x[i + 1] * w


def slide(n, a, b):
    """The pitch of a note that begins `a` semitones away and comes home in b seconds."""
    return a - a * (0.5 - 0.5 * np.cos(np.pi * np.clip(np.arange(n) / SR / b, 0, 1)))


# --- the guitar --------------------------------------------------------------------------------------------

NAMES = "c db d eb e f gb g ab a bb b".split()


class Guitar:
    """A hollow electric guitar, played softly with the thumb. Every note of the neck has two very soft recordings and four
    fuller ones, and takes of the frets beside it are used too. A stroke is never repeated."""

    def __init__(self, src, seed):
        nm = lambda n: f"{NAMES[n % 12]}{n // 12}"          # the library calls the low E, note 40, e3
        t = {(n, l): [f"Samples/black/ord/twang_{nm(n)}_{l}_rr{i + 1}.wav" for i in range(q)] for n in range(40, 80) for l, q in (("p", 2), ("mf", 4))}
        self.takes, self.rng = Takes(src, "gretsch", t, seed), np.random.default_rng(seed + 1)

    def strike(self, bus, t, note, dur, vel, up=False, let=0.3):
        note, r = m(note) if isinstance(note, str) else note, self.rng
        x, semis = self.takes.pull("p" if vel + r.normal(0, 0.05) < 0.5 else "mf", note, reach=2, stay=0.4)
        y = read(x, np.full(int((dur + let) * SR), semis + r.normal(0, 0.022)))
        # Where the thumb meets the string the string is still, so some overtones go missing. An up stroke is nearer its middle.
        lag = max(2, int(np.clip(r.normal(0.2 if not up else 0.25, 0.05), 0.08, 0.4) * SR / (440 * 2 ** ((note - 69) / 12))))
        y = y - r.uniform(0.35, 0.7) * np.pad(y, ((lag, 0), (0, 0)))[:len(y)]
        bus.add(dsp.fade(y * vel ** 1.5, r.uniform(0.022, 0.04), let), t - 0.01)       # flesh, not a pick: the string takes three hundredths of a second to speak

    def strum(self, bus, t, notes, dur, vel, up=False, spread=0.06, let=0.5):
        """A chord is a hand that falls through the strings: each has its own moment and its own force."""
        ns, r = [m(n) if isinstance(n, str) else n for n in notes], self.rng
        ns = ns[::-1] if up else ns
        gaps = np.cumsum(np.concatenate([[0], r.dirichlet(np.linspace(6, 3.5, len(ns) - 1) * 3) * spread * r.uniform(0.8, 1.25)]))
        k = r.integers(0, len(ns))
        for i, n in enumerate(ns):
            if i and up and r.uniform() < 0.18:         # an up stroke often misses a string
                continue
            f = vel * (1.06 if i == k else 1) * (1 - 0.05 * i * (1 if up else 0.4)) * r.normal(1, 0.06)
            self.strike(bus, t + gaps[i], n, dur * r.uniform(0.9, 1.05) - gaps[i], float(np.clip(f, 0.1, 1)), up, let)


def spring(seconds=1.8):
    """The echo of a spring in an old guitar amplifier: high notes run through a coil later than low ones, so every
    return is a little chirp."""
    n = 1 << 18
    w = np.fft.rfftfreq(n) * 2 * np.pi
    out = []
    for late, k in ((0.0371, 0.62), (0.0433, 0.60)):
        z = np.exp(-1j * w * 4)                         # a stretched all-pass: the chirp repeats above 5.5 kHz, where the filter below cuts
        one = ((0.62 + z) / (1 + 0.62 * z)) ** 42 * np.exp(-1j * w * late * SR)
        out.append(np.fft.irfft(one / (1 - k * one), n)[:int(seconds * SR)])
    h = np.stack(out, 1)
    return dsp.filt(dsp.filt(h, "lowpass", 3800, 3), "highpass", 180, 1) / np.sqrt((h ** 2).sum(0))


def amp(x, drive=1.2, wet=0.3):
    """A valve amplifier with a soft top: a gentle bend in the tone, and a spring."""
    x = dsp.filt(x, "lowpass", 1500, 1)
    y = np.tanh(drive * (x + 0.02)) / drive
    y = dsp.shelf(dsp.bell(dsp.bell(y - y.mean(0), 2500, 5, 0.8), 290, -3.5, 0.7), 1500, 3.5)
    return dsp.echo(y, spring(), wet)


# --- bows --------------------------------------------------------------------------------------------------

VIOLAS = "Strings/Viola Section/susvib/ViolaEns_susvib_{}_v{}_1.wav"


class Violas:
    """A group of violas at two desks. A held note is made of bow strokes: each begins with its own bite, comes from another
    recording, and swells or fades by moving between the soft and the loud one. The desks turn their bows at different moments,
    so the sound never stops all at once."""

    def __init__(self, src, seed):
        t = {(m(n) + 12, l): [VIOLAS.format(n, v)] for l, v in (("low", 1), ("high", 2)) for n in "C2 E2 G2 B2 D3 F3 A3 C4 E4 G4".split()}
        self.takes, self.rng = Takes(src, "vsco", t, seed), np.random.default_rng(seed + 1)

    def held(self, bus, t, note, dur, shape, bow=2.6, rise=0.7, fall=0.9):
        """shape: (seconds, loudness) points from the start of the note."""
        note, r = m(note) if isinstance(note, str) else note, self.rng
        ts, vs = zip(*shape)
        for desk in range(2):
            at, first, det = r.uniform(0, 0.03), True, r.normal(0, 0.035)
            while at < dur - 0.05:
                n = min(dur - at, bow * r.uniform(0.62, 1.3) * (r.uniform(0.45, 0.8) if first and desk else 1))
                n = dur - at if dur - at - n < 0.45 else n
                last = at + n >= dur - 0.01
                k = int((n + (fall if last else 0.11)) * SR)
                s = np.arange(k) / SR
                v = np.interp(at + s, ts, vs)
                curve = det + r.normal(0, 0.03) + 0.05 * smooth_noise(r, k, 2.0)
                out = np.zeros((k, 2))
                for l, w in (("low", np.cos(np.clip(v, 0, 1) * np.pi / 2)), ("high", np.sin(np.clip(v, 0, 1) * np.pi / 2))):
                    x, semis = self.takes.pull(l, note, reach=3, stay=0.5)
                    y = read(x, curve + semis, r.uniform(0.02, 0.07) if not first else 0.0)
                    out[:len(y)] += y * w[:len(y), None]
                # Every stroke starts with weight on the string and lets go a little before it turns.
                push = 1 + 0.35 * np.exp(-s / 0.12) - 0.3 * np.clip((s - n + 0.16) / 0.16, 0, 1)
                bus.add(dsp.fade(out * (v ** 1.4 * push)[:, None], rise if first else r.uniform(0.045, 0.09), fall if last else 0.12), t + at, 0.7, -0.35 if desk else 0.35)
                at, first = at + n, False


# --- breath ------------------------------------------------------------------------------------------------

HARP, TPT = "Aerophones/Free Aerophones/Harmonica-Hohner-Super64/Sustains/", "Brass/Trumpet/"
# Each player: library, recordings by layer, how far one swing of the warble goes (half steps, dB and octaves of the filter, each
# either way), and where the filter stands for a note of middle loudness, in Hz. The trumpet uses only its softest recordings. The
# harmonica is a large chromatic one in its lowest octaves, played into cupped hands.
WINDS = {
    "trumpet": ("vsco", {"plain": (TPT + "sus/Sum_SHTrumpet_sus_{}_v1_rr1.wav", "F2 A2 C3 D#3 G3 A#3 D4 F4"), "warm": (TPT + "susvib/Sum_SHTrumpet_susvib_{}_v1_rr1.wav", "F2 A2 C3 D#3 G3 A#3 D4 F4")},
                (0.35, 2.9, 0.58), 6400),
    "harmonica": ("vcsl", {"plain": (HARP + "Normal/Hohner-Super64_Normal _{}.wav", "C2 E2 G2 C3 E3 G3"), "warm": (HARP + "Vib/Hohner-Super64_Vib_{}.wav", "C2 E2 G2 C3 E3 G3")},
                  (0.08, 3.1, 0.47), 3200)}


def warble(rng, n, late=0.24, loose=1.0):
    """The vibrato of a held note, about -1 to 1. It waits, grows, and is made swing by swing, some five to a second. Each
    swing has its own length, its own depth and its own middle, as a player's have. It lets go just before the end."""
    s, d = np.arange(n) / SR, n / SR
    if d < 0.42:
        return np.zeros(n)
    k = int(8 * d) + 6
    lean = np.zeros(k)
    for i in range(1, k):
        lean[i] = 0.35 * lean[i - 1] + rng.normal(0, 0.19 * loose)
    ends = np.cumsum(np.clip(1 + lean, 0.62, 1.5) / rng.uniform(4.7, 5.4)) - rng.uniform(0, 0.2)
    ph = PchipInterpolator(ends, 2 * np.pi * np.arange(k), extrapolate=True)(s)
    deep, mid = (PchipInterpolator(ends, v, extrapolate=False)(np.clip(s, ends[0], ends[-1])) for v in (np.clip(rng.normal(1, 0.3 * loose, k), 0.45, 1.6), rng.normal(0, 0.22 * loose, k)))
    wait = min(0.3 * d, rng.uniform(0.7, 1.25) * late)
    u = np.clip((s - wait) / min(0.75, 0.55 * d), 0, 1)
    return (np.sin(ph) * deep + mid) * u * u * (3 - 2 * u) * np.clip((d - s) / 0.1, 0, 1)


def cup(y, hz):
    """A gentle filter whose corner moves: a hand that opens and closes, or lips that press and give. `hz` is where it stands
    at each moment. It is a row of still filters half an octave apart, and the sound walks from one to the next."""
    at = np.clip(2 * np.log2(np.asarray(hz) / 400), 0, 8)
    out = np.zeros_like(y)
    for k in range(9):
        w = np.clip(1 - np.abs(at - k), 0, 1)
        if w.any():
            out += signal.sosfiltfilt(signal.butter(1, 400 * 2 ** (k / 2), fs=SR, output="sos"), y, axis=0) * w[:, None]
    return out


class Wind:
    """One player with one breath. Notes that touch are slurred: the pitch bends over and there is no new attack. A long
    note opens and closes, and warbles once it is held: pitch, loudness and color swing together, a little apart in time."""

    def __init__(self, src, who, seed):
        lib, t, self.swing, self.corner = WINDS[who]
        self.takes = Takes(src, lib, {(m(n) + 12, l): [p.format(n)] for l, (p, ns) in t.items() for n in ns.split()}, seed)
        self.rng = np.random.default_rng(seed + 1)

    def line(self, bus, notes, scoop=0.4, over=0.06):
        """notes: (seconds, length, note, loudness, slurred?)."""
        r, last = self.rng, None
        for i, (t, d, note, v, slur) in enumerate(notes):
            p = m(note) if isinstance(note, str) else note
            slur = slur and last is not None
            x, semis = self.takes.pull("warm" if r.uniform() < 0.5 else "plain", p, reach=2, stay=0.55)
            early = 0.0
            if not slur:                    # a player blows a little early, so that the note, not the breath, comes on the beat
                e = np.sqrt((x[:int(0.8 * 2 * SR) // 440 * 440].mean(1).reshape(-1, 440) ** 2).mean(1))
                early = min(0.09, 0.005 * float(np.argmax(e > 0.5 * np.percentile(e, 95))))
                t, d = t - early, d + early
            joined = i + 1 < len(notes) and notes[i + 1][4]
            tail = over if joined else 0.2
            n = int((d + tail) * SR)
            s = np.arange(n) / SR
            pit, db, octs = self.swing
            w = np.concatenate([np.zeros(int(early * SR)), warble(r, int(d * SR) - int(early * SR)), np.zeros(n)])[:n]
            late = np.pad(w, (int(0.025 * SR), 0))[:n]      # lips first, breath a moment after
            curve = semis + r.normal(0, 0.03) + 0.04 * smooth_noise(r, n, 4) + pit * w
            curve = curve + (slide(n, np.clip(last - p, -4, 4), r.uniform(0.045, 0.08)) if slur else -scoop * r.uniform(0.3, 1.2) * np.exp(-s / r.uniform(0.03, 0.06)))
            y = read(x, curve, r.uniform(0.10, 0.16) if slur else 0.0)
            n = len(y)
            g = np.interp(s[:n], [0, 0.12, 0.5 * d, d], [0.84, 0.9, 1.06, 0.72] if d > 0.6 else [1.0, 1.0, 0.96, 0.86])
            # Louder is brighter, and a note grows darker as it is let go.
            y = cup(y, self.corner * (v * g / 0.8) ** 1.1 * 2.0 ** (octs * late[:n]))
            bus.add(dsp.fade(y * (g * v ** 1.4 * 10 ** (db * late[:n] / 20))[:, None], over if slur else 0.018, tail), t)
            last = p


# --- a person whistling ------------------------------------------------------------------------------------

CELLS = {           # single whistled notes, by the second in which they lie: held ones first, then short ones
    "whistler1": [(1.62, 3.6), (11.75, 14.0), (18.3, 19.9), (22.3, 24.0), (24.9, 27.2), (27.45, 29.6), (31.55, 32.6), (33.0, 34.8), (37.25, 40.2)],
    "whistler2": [(4.08, 4.68), (5.74, 6.5), (14.18, 15.32), (12.45, 12.9), (21.98, 22.38), (9.55, 9.88), (8.18, 8.5)],
    "whistler3": [(1.77, 2.18), (3.25, 3.69), (4.24, 4.67), (5.76, 6.24), (1.05, 1.21), (1.24, 1.4), (2.56, 2.68), (4.04, 4.2), (6.27, 6.4)]}


class Whistler:
    """A sine wave that moves as people whistle. Single notes were taken from three recordings: how the loudness and the pitch of
    each moved, thousandth by thousandth, with the breath in them. Our tune decides which note comes when. None of their tunes is kept."""

    def __init__(self, src, seed):
        self.rng, self.pool, self.used = np.random.default_rng(seed), [], []
        for key, cells in CELLS.items():
            x = dsp.load(src.freesound(key))
            for a, b in cells:
                y = x[int(a * SR):int(b * SR)]
                q = np.abs(np.fft.rfft(y * np.hanning(len(y)), 1 << 18))
                f = np.fft.rfftfreq(1 << 18, 1 / SR)
                q[(f < 700) | (f > 3200)] = 0
                f0 = f[int(q.argmax())]
                z = signal.sosfiltfilt(signal.butter(4, 0.075 * f0, fs=SR, output="sos"), y * np.exp(-2j * np.pi * f0 * np.arange(len(y)) / SR))
                e = np.abs(z)
                hz = np.gradient(np.unwrap(np.angle(z))) * SR / 2 / np.pi
                k = signal.butter(1, 28, fs=SR, output="sos")
                hz = signal.sosfiltfilt(k, hz * e ** 2) / (signal.sosfiltfilt(k, e ** 2) + 1e-9 * e.max() ** 2)       # quiet moments say little about pitch
                bend = np.clip(12 * np.log2(1 + np.clip(hz / f0, -0.2, 0.2)), -1.0, 1.0)
                mid = slice(int(0.25 * len(e)), int(0.85 * len(e)))
                self.pool.append((len(y) / SR, e / np.percentile(e, 80), bend - np.median(bend[mid])))

    def line(self, bus, notes):
        """notes: (seconds, length, note, loudness, slurred?)."""
        r = self.rng
        t0 = notes[0][0] - 0.2
        n = int((notes[-1][0] + notes[-1][1] + 0.6 - t0) * SR)
        pitch, loud, last = np.zeros(n), np.zeros(n), None
        for t, d, note, v, slur in notes:
            p = m(note) if isinstance(note, str) else note
            a, b = int((t - t0) * SR), int((t - t0 + d) * SR)
            slur = slur and last is not None
            order = sorted(range(len(self.pool)), key=lambda i: abs(np.log(self.pool[i][0] / d)) + (0.8 if i in self.used[-4:] else 0) + r.uniform(0, 0.25))
            self.used.append(order[0])
            size, e, bend = self.pool[order[0]]
            k = b - a
            rate = np.clip(size / d, 0.75, 1.3)
            pos = np.arange(k) * rate + (0.05 * SR if slur else 0)
            top = len(e) - 1 - int(0.03 * SR)
            pos = np.where(pos > top, top - np.abs((pos - top) % (1.2 * top) - 0.6 * top) * 0.5, pos)     # a note held longer than the person held it turns back
            shape, wave = np.interp(pos, np.arange(len(e)), e), np.interp(pos, np.arange(len(bend)), bend)
            g = np.interp(np.arange(k) / k, [0, 0.35, 0.8, 1], [0.86, 1.0, 0.95, 0.7])
            if not slur:
                g = g * np.clip(np.arange(k) / (0.028 * SR), 0, 1)
            pitch[a:] = p
            w = warble(r, k, 0.2, 2.6)          # wider than the three people did it: the ear on a phone has to find it
            # Only the quick part of the whistler's own movement is taken wider. The slow drift stays, or the note would go out of tune.
            quick = signal.sosfiltfilt(signal.butter(1, 3.2, "highpass", fs=SR, output="sos"), wave, padlen=0) if k > SR // 4 else 0 * wave
            far_out = quick * 2 * np.clip(np.arange(k) / (0.45 * SR), 0.2, 1) + 0.34 * w
            pitch[a:b] += wave + 1.1 * np.tanh(far_out / 1.1)
            q = min(int(r.uniform(0.05, 0.085) * SR), n - a)
            pitch[a:a + q] += slide(q, (last - p) if slur else -r.uniform(0.3, 1.1), q / SR)
            body = np.clip(shape, 0.3, 1.4) * g * v ** 1.3 * 10 ** (2.9 * np.pad(w, (int(0.025 * SR), 0))[:k] / 20)
            j = min(k, int(0.03 * SR))
            if slur:
                body[:j] = np.interp(np.arange(j), [0, j], [loud[a - 1], body[j - 1]])
            loud[a:] = 0
            loud[a:b] = body
            tail = min(int(0.09 * SR), n - b)
            loud[b:b + tail] = body[-1] * (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, tail)))
            last = p
        pitch[:int(0.2 * SR)] = pitch[int(0.2 * SR)]
        loud = signal.sosfiltfilt(signal.butter(1, 60, fs=SR, output="sos"), loud)
        ph = 2 * np.pi * np.cumsum(440 * 2 ** ((pitch - 69) / 12)) / SR
        air = signal.sosfilt(signal.butter(2, 260, fs=SR, output="sos"), r.standard_normal((2, n)))
        wide = dsp.filt(dsp.filt(r.standard_normal(n), "highpass", 1500, 1), "lowpass", 7000, 1)
        y = loud * (np.sin(ph) + 0.03 * np.sin(2 * ph + 0.6)) + loud ** 0.7 * (0.10 * (air[0] * np.cos(ph) + air[1] * np.sin(ph)) + 0.016 * wide)
        bus.add(y * 0.14, t0)


def far(gap, *back):
    """An echo off the hills: `back` lists how much returns each time, a little duller."""
    def fx(x):
        out = x.copy()
        for i, g in enumerate(back, 1):
            k = int(gap * i * SR)
            out[k:] += g * dsp.filt(x, "lowpass", 5200 / i, 1)[:-k]
        return out
    return fx


# --- the ground --------------------------------------------------------------------------------------------

WOOD = "Idiophones/Struck Idiophones/Woodblock/"


class Ground:
    """What never stops: a low drum, hooves at a walk and a shaker, each stroke soft, on the beat and from another recording."""

    def __init__(self, src, beat, d):
        self.b, self.d, self.n = beat, d, 0
        self.low = Hits(src, "vcsl", [SKIN + f"Bass Drum 2/bassdrum_hit_{f}.wav" for f in ("pp1", "pp2", "mp1", "mp2", "mf1")], cut=0.7)
        self.hoof = [Hits(src, "vcsl", [WOOD + f"{f}.wav" for f in fs], tune=t, cut=0.17) for t, fs in (
            (-10.0, ("wood_click_pp_rr1", "wood_click_mp", "wood_click3_vl1", "wood_click_f_rr1")), (-8.1, ("wood_click_pp_rr2", "wood_click2_mp", "wood_click3_vl2", "wood_click_f_rr2")),
            (-11.4, ("wood_click_pp_rr3", "wood_click_mp", "wood_click3_vl2", "wood_click_f_rr2")), (-9.0, ("wood_click_pp_rr1", "wood_click2_mp", "wood_click3_vl1", "wood_click_f_rr1")))]
        self.shaker = Hits(src, "vcsl", [f"Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_{x}_rr{r}.wav" for x in ("Down", "Up") for r in (1, 2)], cut=0.16)

    def drum(self, beat, v):
        self.low.hit(self.d["drum"], self.b.at(beat, "drum", "ground"), self.b.force(beat, v, "drum", 0, .05))

    def step(self, beat, v):
        self.n += 1
        self.hoof[self.n % 4].hit(self.d["hoof"], self.b.at(beat, "hoof", "ground"), self.b.force(beat, v, "hoof", 0, .06), -.22 if self.n % 2 else .22)

    def shake(self, beat, v):
        self.shaker.hit(self.d["shaker"], self.b.at(beat, "shaker", "ground") - .012, self.b.force(beat, v, "shaker", 0, .07), .3)


LOW = {"E": "E2", "A": "A2", "C": "C3", "G": "G2", "D": "D3"}
FIFTH = {"E": "B2", "A": "E3", "C": "G2", "G": "D3", "D": "A2"}
CHORD = {"E": ("E3", "G3", "B3", "E4"), "A": ("E3", "A3", "C4", "E4"), "C": ("E3", "G3", "C4", "E4"), "G": ("D3", "G3", "B3", "D4"), "D": ("D3", "A3", "D4", "A4")}


def ground(src, f, d, hall, roots):
    """What carries the beat, the same in every bar: a low drum, a plucked double bass and a horse at a walk, all soft."""
    g = Ground(src, f, d)
    for bar, r in enumerate(roots):
        x = bar * 4
        for c, note, v in ((0, LOW[r], .56), (2, FIFTH[r], .50)):
            hall.pizz.play(d["bass"], f.at(x + c, "bass", "ground"), m(note) - (12 if m(note) > 45 else 0), 1.8 * f.q, f.force(x + c, v, "bass", .03), release=.25)
            g.drum(x + c, .5 if c == 0 and bar else .42)
        for c, v in ((0, .5), (.5, .3), (1, .44), (1.5, .28), (2, .48), (2.5, .3), (3, .44), (3.5, .28)):
            g.step(x + c, v)
        for c, v in ((1, .5), (2.5, .24), (3, .46), (3.5, .28)):
            g.shake(x + c, v)


# --- the score ---------------------------------------------------------------------------------------------
# A tune is a list of (count of the piece, counts, note, loudness, slurred from the note before?).

CLIMB = [       # trumpet, `calm`: four steps that climb and one bar that comes down
    (4, 1, "G4", .76, 0), (5, .5, "A4", .76, 1), (5.5, .5, "B4", .76, 1), (6, 1.8, "D5", .84, 0), (8, 1, "B4", .78, 0), (9, .5, "D5", .8, 1), (9.5, .5, "E5", .8, 1), (10, 2, "G5", .9, 0),
    (12, 1.5, "F#5", .86, 0), (13.5, .5, "E5", .78, 1), (14, 2, "D5", .82, 0), (16, 1, "B4", .76, 0), (17, 1, "D5", .8, 1), (18, 1.8, "E5", .86, 0)]
HOME = [        # trumpet, `calm`: the close. The note without length is silent. Its turn at the dice keeps every later note of the picked piece as it was
    (47, .5, "E4", .6, 0), (47.5, 0, "F#4", .64, 1), (47.5, .5, "G4", .7, 1), (48, 1.5, "D5", .9, 0), (49.5, .5, "B4", .75, 1), (50, 5.2 / 3, "A4", .8, 1),
    (52, 1, "G4", .78, 0), (53, .5, "B4", .8, 0), (53.5, .5, "A4", .75, 1), (54, 1.8, "F#4", .8, 0), (56, 1, "E4", .76, 0), (57, .5, "G4", .8, 1), (57.5, .5, "A4", .8, 1), (58, 1.8, "B4", .86, 1),
    (60, .5, "D5", .86, 0), (60.5, .5, "B4", .78, 1), (61, 1, "A4", .8, 1), (62, 5 / 3, "E4", .8, 0)]
ANSWER = [(20, 2.5, "D4", .62, 0), (22.5, 1.5, "B3", .6, 1), (24, 1, "C4", .62, 0), (25, 2.8, "A3", .66, 1)]        # harmonica, `calm`
CALL = [        # whistle, `calm`. Each half phrase waits before the next one
    (32.5, 1.5, "E5", .62, 0), (34, .5, "G5", .7, 1), (34.5, 1.9, "D6", .95, 1), (37.5, .5, "C6", .8, 0), (38, .5, "B5", .78, 1), (38.5, 1.6, "G5", .82, 1),
    (41.5, 1, "A5", .7, 0), (42.5, .5, "C6", .78, 1), (43, 1.3, "B5", .85, 1), (45, 1.9, "E5", .7, 0)]
HILL = [        # whistle, `travel`: from the top down, and once more up
    (4, 1.5, "E6", .95, 0), (5.5, .5, "D6", .86, 1), (6, 1, "B5", .84, 1), (7, 1, "C6", .88, 1), (8, 1.8, "A5", .85, 1), (11, .5, "G5", .72, 0), (11.5, .5, "A5", .78, 1),
    (12, 1.5, "B5", .85, 1), (13.5, .5, "D6", .9, 0), (14, 1.1, "C6", .88, 1), (15.5, .5, "B5", .8, 0), (16, 1.4, "G5", .75, 1), (17.5, 2, "E5", .68, 0)]
ROAD = [        # trumpet, `travel`: down, up to the top, and home
    (20, 1, "E5", .8, 0), (21, .5, "D5", .76, 1), (21.5, .5, "C5", .76, 1), (22, 1.8, "A4", .84, 0), (24, 1, "C5", .78, 0), (25, .5, "D5", .8, 1), (25.5, .5, "E5", .8, 1), (26, 2, "G5", .9, 0),
    (28, 1.5, "D5", .84, 0), (29.5, .5, "B4", .76, 1), (30, .5, "C5", .78, 0), (30.5, 1.5, "D5", .82, 1), (32, 1, "B4", .78, 0), (33, .5, "G4", .76, 1), (33.5, .5, "A4", .76, 1), (34, 1.8, "E4", .82, 0)]
REST = [(40, 1.5, "A3", .56, 0), (41.5, 2.5, "C4", .6, 1), (44, 1, "B3", .58, 0), (45, 2.8, "G3", .62, 1)]        # harmonica, `travel`
FIRE = [        # trumpet, `travel`: the close, low
    (48, 1, "G4", .76, 0), (49, .5, "E4", .74, 1), (49.5, .5, "G4", .78, 1), (50, 1.8, "A4", .84, 0), (52, 1, "B4", .84, 0), (53, .5, "C5", .82, 1), (53.5, .5, "B4", .78, 1), (54, 1.8, "G4", .82, 0),
    (56, 1, "A4", .8, 0), (57, .5, "F#4", .76, 1), (57.5, .5, "A4", .8, 1), (58, 1.8, "B4", .86, 0), (60, 1, "G4", .82, 0), (61, .5, "F#4", .76, 1), (61.5, .5, "G4", .78, 1), (62, 2, "E4", .8, 0)]


def lined(beat, tune, who, hold=0.97, arc=0.22, spread=0.085):
    """A tune as (seconds, length, note, loudness, slurred?). A slurred note begins where the last one ends."""
    out = [(beat.at(x, who, "tune"), n * beat.q * hold, m(p), beat.force(x, v - 0.04 * (n < 0.6), who, arc, spread), slur) for x, n, p, v, slur in tune]
    out = [(t, (out[i + 1][0] - t) if i + 1 < len(out) and out[i + 1][4] else d, p, v, slur) for i, (t, d, p, v, slur) in enumerate(out)]
    return [x for x in out if x[1] > .05]


def walk_off(x, seconds):
    """The end: everybody keeps the beat and gets quieter where they are."""
    return dsp.fade(dsp.fade(x, 0, seconds), 0, seconds)


def perform(src, seed, start, seconds, roots, phrases, trumpet, harmonica, whistle, violas, bells, fall):
    """One evening of the players. seed: the first of eight numbers for chance. start: seconds to the first beat. roots: a letter of LOW for each bar.
    phrases: counts at which one begins. violas: (first count, last count, note). bells: counts. fall: seconds over which the end sinks away."""
    f = Beat(70, phrases, seed, start)
    q, d, hall = f.q, Stage(len(roots) * 4 * f.q + 6), Hall(src)
    ground(src, f, d, hall, roots)
    gtr = Guitar(src, seed + 1)
    for bar, r in enumerate(roots):                 # one brushed chord to a bar, and a lighter one in every other bar
        gtr.strum(d["guitar"], f.at(bar * 4, "gtr", "ground") - .02, CHORD[r], 3.2 * q, f.force(bar * 4, .44, "gtr"), let=.9)
        if bar % 2:
            gtr.strum(d["guitar"], f.at(bar * 4 + 2, "gtr", "ground") - .02, CHORD[r][1:], 1.7 * q, f.force(bar * 4 + 2, .34, "gtr"), True, let=.6)
    vla = Violas(src, seed + 2)
    for x0, x1, note in violas:                     # held notes, as thin as heat over a road
        k = (x1 - x0) * q
        vla.held(d["low"], f.at(x0), note, k, [(0, .1), (.5 * k, .34), (k, .1)])
    horn = [n for tune in trumpet for n in lined(f, tune, "tpt", hold=.96, arc=.26, spread=.10)]
    t, _, p, v, slur = horn[-1]
    horn[-1] = (t, f.at(66.5) - t, p, v, slur)       # the last note is held into the last bar
    Wind(src, "trumpet", seed + 3).line(d["trumpet"], horn)
    Wind(src, "harmonica", seed + 4).line(d["harmonica"], lined(f, harmonica, "harp"), scoop=.6, over=.09)
    Whistler(src, seed + 5).line(d["whistle"], lined(f, whistle, "lead"))
    for x, v in bells:
        hall.bell.play(d["bell"], f.at(x), "E3", 5.5, v, release=2)
    wind(d["wind"], d.seconds, seed + 6)
    hills = far(q, .22, .08)
    x = d.mix({"trumpet": (0, -.05, .3, hills), "harmonica": (-1, .25, .3, hills), "whistle": (-1.5, .08, .3, hills), "guitar": (-15, -.35, .3, amp), "low": (-15, .3, .4, None),
               "bass": (-7.5, 0, .05, None), "drum": (-7, 0, .2, None), "hoof": (-9.5, 0, .18, None), "shaker": (-18, .35, .14, None), "bell": (-14, -.2, .45, None), "wind": (-25, 0, 0, None)},
              dsp.space(2.8, seed + 7, 220, 4200, early=.3), "trumpet")
    return walk_off(finish(x, seconds, .1, 0, 36, 1.0), fall)


def calm(src):
    """17 bars. The trumpet climbs, the harmonica answers low, the whistle calls, and the trumpet goes home."""
    return perform(src, 1001, .3, .3 + 67.7 * (60 / 70), "E" "EGDE" "GA" "E" "ECAE" "GDEA" "E", [0, 4, 12, 20, 28, 36, 44, 47, 56, 64, 68],
                   (CLIMB, HOME), ANSWER, CALL, ((8, 16, "D4"), (20, 28, "D4"), (36, 44, "C4"), (52, 60, "B3")), ((0, .36), (28, .4), (64, .4)),
                   3.0)       # Eric's pick fell away in 2 s. Here the end gives way a little earlier to the piece that follows


# On the map the next piece begins 1.8 s before the end of the one that plays. `calm` lasts 58.33 s and its first beat comes at 0.3 s, so a first beat
# 0.343 s into `travel` falls on a beat of `calm`, and with this length the next `calm` falls on a beat of `travel`. The beat goes on through both joins.
FIRST, LAST = .342857, 58.414286


def travel(src):
    """17 bars. The whistle comes down from the top of its tune, the trumpet takes the road, the harmonica rests on two chords, and the trumpet closes low."""
    return perform(src, 1201, FIRST, LAST, "E" "CAGE" "ACGE" "E" "AG" "CGDE" "E", [0, 4, 12, 20, 28, 36, 40, 48, 56, 64, 68],
                   (ROAD, FIRE), REST, HILL, ((4, 12, "C4"), (24, 32, "G3"), (36, 44, "E4"), (52, 60, "D4")), ((0, .36), (36, .4), (64, .4)), 3.0)
