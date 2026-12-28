"""Three versions of the music of Tallas for the listening page (#403), third round. Eric, after the second: "The trumpet
and harmonica sound too tinny. Needs more warble. Guitar needs to not be so prominent." The steady beat stays: one tempo,
one meter and one quiet walk from the first bar to the last.
a: a warm trumpet leads. b: the same music with a deep warble. c: the whistle leads over a wordless choir.
docs/audio/options-tallas.md has the sources and the numbers.

`Beat` holds the time. `warble` is the vibrato of a held note, `cup` a warm filter that opens and closes with it, `Wind`
plays trumpet and harmonica with both, `Whistler` sets whistled notes of three people to our tune, `Guitar` strums."""
import numpy as np
from scipy import signal
from scipy.interpolate import PchipInterpolator

import dsp
import sources
from dsp import SR
from lands import TALLAS_ANSWER, TALLAS_CALM, TALLAS_RIDE_A, TALLAS_RIDE_B, Hall, Hits, Stage, astray, choir, finish, smooth_noise, spring, wind
from music import m

sources.LIBS |= {   # an agent read the license file and the readme at this commit on Dec 28, 2026: CC0 1.0
    "gretsch": {"repo": "sfzinstruments/karoryfer.black-and-green-guitars", "commit": "b3b3249d37dc977a1a297bd2dc053e6d9b6b805c",
                "name": "Black And Green Guitars", "author": "Karoryfer Lecolds, recorded by Brian Wood"}}
sources.FREESOUND |= {      # an agent read each page on Dec 28, 2026: Creative Commons 0
    "whistler1": {"id": 699254, "user": 340588, "by": "beautifuldaymonster1968", "title": "THE WHISTLE.wav", "made": "the author whistling; we use single notes, not the tune"},
    "whistler2": {"id": 369296, "user": 6790631, "by": "georgisound", "title": "Whistling_Tunes.wav", "made": "the author whistling at random; we use single notes"},
    "whistler3": {"id": 411879, "user": 7919598, "by": "Yin_Yang_Jake007", "title": "Cheery Whistling.mp3", "made": "someone whistling; we use single notes, not the tune"}}

HOW = {"a": "Warm trumpet: a softer, lower one leads, a mellow harmonica answers, long notes sway a little. The guitar is only a faint chord.",
       "b": "Strong warble: the same music as A, but trumpet, harmonica and whistle sway deeply, with a far trembling guitar and a wide desert echo.",
       "c": "Whistle and voices: the whistle leads with a wide warble over a soft choir. A low warm trumpet far off. Hardly any harmonica or guitar."}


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
    out the same one twice running, nor goes round in a fixed order, and borrows the take of a neighbouring note, so that a repeated note changes."""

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


def slide(n, a, b, to=0.0, frets=True):
    """Pitch of a finger that slides from `a` semitones to `to` over b seconds. On a fretboard it goes in small steps."""
    s = np.arange(n) / SR
    y = a + (to - a) * (0.5 - 0.5 * np.cos(np.pi * np.clip(s / b, 0, 1)))
    if frets and abs(a - to) > 1:
        y = np.round(y - to) * 0.8 + (y - to) * 0.2 + to
        k = int(0.012 * SR)
        y = np.convolve(np.pad(y, (k, k), "edge"), np.ones(k) / k, "same")[k:-k]
    return y


# --- the guitar --------------------------------------------------------------------------------------------

NAMES = "c db d eb e f gb g ab a bb b".split()


class Guitar:
    """A hollow electric guitar, played softly with the thumb. Every note of the neck has two very soft recordings and four
    fuller ones, and takes of the frets beside it are used too. A stroke is never repeated."""

    def __init__(self, src, body, seed):
        nm = lambda n: f"{NAMES[n % 12]}{n // 12}"          # the library calls the low E, note 40, e3
        t = {(n, l): [f"Samples/{body}/ord/twang_{nm(n)}_{l}_rr{i + 1}.wav" for i in range(q)] for n in range(40, 80) for l, q in (("p", 2), ("mf", 4))}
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


def amp(x, drive=3.0, hz=5.2, depth=0.0, wet=0.3, seed=0, coil=1.8):
    """A valve amplifier: a gentle bend in the tone, a tremble whose speed drifts, and a spring."""
    rng = np.random.default_rng(seed)
    y = np.tanh(drive * (x + 0.02)) / drive
    y = dsp.shelf(dsp.bell(dsp.bell(y - y.mean(0), 2500, 5, 0.8), 290, -3.5, 0.7), 1500, 3.5)
    if depth:
        ph = 2 * np.pi * np.cumsum(hz * (1 + 0.05 * smooth_noise(rng, len(y), 0.8))) / SR
        y = y * (1 - depth * (0.5 + 0.5 * np.tanh(1.6 * np.sin(ph)) / np.tanh(1.6)))[:, None]
    return dsp.echo(y, spring(coil), wet)


# --- bows --------------------------------------------------------------------------------------------------

V = "Strings/"
SECTIONS = {        # what the library calls the recordings of each group, an octave low
    "viola": {"low": (V + "Viola Section/susvib/ViolaEns_susvib_{}_v1_1.wav", "C2 E2 G2 B2 D3 F3 A3 C4 E4 G4"), "high": (V + "Viola Section/susvib/ViolaEns_susvib_{}_v2_1.wav", "C2 E2 G2 B2 D3 F3 A3 C4 E4 G4"),
              "soft": (V + "Viola Section/spic/Violas_spic_{}_v1_rr{r}.wav", "C2 E2 G2 B2 D3 F3 A3 C4 E4"), "hard": (V + "Viola Section/spic/Violas_spic_{}_v2_rr{r}.wav", "C2 E2 G2 B2 D3 F3 A3 C4 E4"),
              "shake": (V + "Viola Section/trem/Violas_trem_{}_v1_rr1.wav", "C2 E2 G2 B2 D3 F3 A3 C4 E4 G4")},
    "violin": {"low": (V + "Violin Section/susVib/VlnEns_susVib_{}_v1.wav", "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4 D5"), "high": (V + "Violin Section/susVib/VlnEns_susVib_{}_v2.wav", "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4 D5"),
               "soft": (V + "Violin Section/Spic/VlnEns_Spic_{}_v1_rr{r}.wav", "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4"), "hard": (V + "Violin Section/Spic/VlnEns_Spic_{}_v2_rr{r}.wav", "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4"),
               "shake": (V + "Violin Section/Trem/VlnEns_Trem_{}_v1.wav", "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4 D5")}}


class Bows:
    """A group of string players at two desks. A held note is made of bow strokes: each begins with its own bite, comes
    from another recording, and swells or fades by moving between the soft and the loud one. The desks turn their bows at
    different moments, so the sound never stops all at once."""

    def __init__(self, src, who, seed):
        t = {(m(n) + 12, l): [p.format(n, r=r) for r in ((1, 2) if "{r}" in p else (1,))] for l, (p, ns) in SECTIONS[who].items() for n in ns.split()}
        self.takes, self.rng = Takes(src, "vsco", t, seed), np.random.default_rng(seed + 1)

    def held(self, bus, t, note, dur, shape, bow=2.1, shake=False, rise=0.10, fall=0.35):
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
                for l, w in (("shake", 1.0),) if shake else (("low", np.cos(np.clip(v, 0, 1) * np.pi / 2)), ("high", np.sin(np.clip(v, 0, 1) * np.pi / 2))):
                    x, semis = self.takes.pull(l, note, reach=3, stay=0.5)
                    y = read(x, curve + semis, r.uniform(0, 0.5) if shake else r.uniform(0.02, 0.07) if not first else 0.0)
                    out[:len(y)] += y * (w if np.isscalar(w) else w[:len(y), None])
                # Every stroke starts with weight on the string and lets go a little before it turns.
                push = 1 + 0.35 * np.exp(-s / 0.12) - 0.3 * np.clip((s - n + 0.16) / 0.16, 0, 1)
                bus.add(dsp.fade(out * (v ** 1.4 * push)[:, None], rise if first else r.uniform(0.045, 0.09), fall if last else 0.12), t + at, 0.7, -0.35 if desk else 0.35)
                at, first = at + n, False


# --- breath ------------------------------------------------------------------------------------------------

HARP, TPT = "Aerophones/Free Aerophones/Harmonica-Hohner-Super64/Sustains/", "Brass/Trumpet/"
# Each player: library, and recordings by layer. The trumpet uses only its softest recordings. The harmonica is a large
# chromatic one in its lowest octaves, played into cupped hands.
WINDS = {
    "trumpet": ("vsco", {"plain": (TPT + "sus/Sum_SHTrumpet_sus_{}_v1_rr1.wav", "F2 A2 C3 D#3 G3 A#3 D4 F4"), "warm": (TPT + "susvib/Sum_SHTrumpet_susvib_{}_v1_rr1.wav", "F2 A2 C3 D#3 G3 A#3 D4 F4")}),
    "harmonica": ("vcsl", {"plain": (HARP + "Normal/Hohner-Super64_Normal _{}.wav", "C2 E2 G2 C3 E3 G3"), "warm": (HARP + "Vib/Hohner-Super64_Vib_{}.wav", "C2 E2 G2 C3 E3 G3")})}
# How far one swing of the warble goes. Trumpet and harmonica: half steps, dB and octaves of the filter, each
# either way, and how unlike each other the swings are (1 is a calm player).
# Whistle: how many times the whistler's own quick movement is taken, half steps added to it, dB.
GENTLE = {"trumpet": (0.35, 2.9, 0.58, 1.0), "harmonica": (0.08, 3.1, 0.47, 1.0), "whistle": (3.0, 0.34, 2.9)}
STRONG = {"trumpet": (1.0, 5.6, 0.9, 1.7), "harmonica": (0.26, 5.6, 0.86, 1.0), "whistle": (5.2, 0.54, 3.8)}
VOICED = {"trumpet": (0.38, 2.4, 0.63, 1.0), "harmonica": (0.084, 2.9, 0.50, 1.0), "whistle": (5.0, 0.30, 3.4)}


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

    def __init__(self, src, who, seed, swing, corner):
        """`corner`: where the filter stands for a note of middle loudness, in Hz."""
        lib, t = WINDS[who]
        self.takes = Takes(src, lib, {(m(n) + 12, l): [p.format(n)] for l, (p, ns) in t.items() for n in ns.split()}, seed)
        self.rng, self.swing, self.corner = np.random.default_rng(seed + 1), swing, corner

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
            pit, db, octs, loose = self.swing
            w = np.concatenate([np.zeros(int(early * SR)), warble(r, int(d * SR) - int(early * SR), loose=loose), np.zeros(n)])[:n]
            late = np.pad(w, (int(0.025 * SR), 0))[:n]      # lips first, breath a moment after
            curve = semis + r.normal(0, 0.03) + 0.04 * smooth_noise(r, n, 4) + pit * w
            curve = curve + (slide(n, np.clip(last - p, -4, 4), r.uniform(0.045, 0.08), frets=False) if slur else -scoop * r.uniform(0.3, 1.2) * np.exp(-s / r.uniform(0.03, 0.06)))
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
    """The weak point of the first pieces was a whistle made in code. This one takes single notes from three people who
    whistled: how the loudness and the pitch of each moved, thousandth by thousandth, with the breath in them. Our tune
    decides which note comes when. None of their tunes is kept."""

    def __init__(self, src, seed, swing):
        self.rng, self.pool, self.used, self.swing = np.random.default_rng(seed), [], [], swing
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

    def line(self, bus, notes, vel=1.0):
        """notes: (seconds, length, note, loudness, slurred?)."""
        r = self.rng
        t0 = notes[0][0] - 0.2
        n = int((notes[-1][0] + notes[-1][1] + 0.6 - t0) * SR)
        pitch, loud, last, done = np.zeros(n), np.zeros(n), None, 0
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
            w = warble(r, k, 0.2, 2.6)                   # wider than the three people did it: the ear on a phone has to find it
            own, more, db = self.swing
            # Only the quick part of the whistler's own movement is taken wider. The slow drift stays, or the note would go out of tune.
            quick = signal.sosfiltfilt(signal.butter(1, 3.2, "highpass", fs=SR, output="sos"), wave, padlen=0) if k > SR // 4 else 0 * wave
            far_out = quick * (own - 1) * np.clip(np.arange(k) / (0.45 * SR), 0.2, 1) + more * w
            pitch[a:b] += wave + 1.1 * np.tanh(far_out / 1.1)
            q = min(int(r.uniform(0.05, 0.085) * SR), n - a)
            pitch[a:a + q] += slide(q, (last - p) if slur else -r.uniform(0.3, 1.1), q / SR, frets=False)
            body = np.clip(shape, 0.3, 1.4) * g * v ** 1.3 * 10 ** (db * np.pad(w, (int(0.025 * SR), 0))[:k] / 20)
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
        bus.add(y * 0.14 * vel, t0)


def far(gap, *back):
    """An echo off the hills: `back` lists how much returns each time, a little duller."""
    def fx(x):
        out = x.copy()
        for i, g in enumerate(back, 1):
            k = int(gap * i * SR)
            out[k:] += g * dsp.filt(x, "lowpass", 5200 / i, 1)[:-k]
        return out
    return fx


# --- what the three share ----------------------------------------------------------------------------------

SLURS_CALM = {1, 2, 4, 5, 7, 8, 10, 11, 12, 13, 15, 17, 18, 20, 21}      # which notes of the whistle's tune run on from the one before
SLURS_ANSWER = {1, 3}
SLURS_A = {1, 2, 4, 5, 8, 11, 12, 13, 15, 16}
SLURS_B = {1, 2, 5, 6, 9, 12}
WOOD = "Idiophones/Struck Idiophones/Woodblock/"
SKIN = "Membranophones/Struck Membranophones/"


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


def lined(beat, table, first, slurs, who, per=1.0, shift=0, hold=0.97, arc=0.22, spread=0.085):
    """A tune from its table of notes, (bar, count, counts, note, loudness), as (seconds, length, note, loudness, slurred?).
    `first` is the bar of the piece in which the table's bar 0 lies. With per = 1/3 the count is the twelfth part of a
    bar, as in the old canter; its skips are laid on straight half beats."""
    even = lambda c: round(2 * c) / 2 if per == 1 else c // 3 + {0: 0, 1: .5, 2: .5}[int(c) % 3]
    out = []
    for i, (b, c, n, p, v) in enumerate(table):
        x = (b + first) * 4 + even(c)
        t = beat.at(x, who, "tune")
        end = (b + first) * 4 + (c + n if per == 1 else (c + n) * per)
        if i + 1 < len(table):                      # skips moved, so a note ends where the next one now begins
            b2, c2, *_ = table[i + 1]
            y = (b2 + first) * 4 + even(c2)
            end = min(end, y) if y - end > .2 else y
        out.append((t, (end - x) * beat.q * hold, m(p) + shift, beat.force(x, v - 0.04 * (end - x < 0.6), who, arc, spread), i in slurs))
    # A slurred note begins where the last one ends. Two quick notes can fall on the same half beat: the second one stays.
    out = [(t, (out[i + 1][0] - t) if i + 1 < len(out) and out[i + 1][4] else d, p, v, s) for i, (t, d, p, v, s) in enumerate(out)]
    return [x for x in out if x[1] > .05]


def walk_off(x, seconds=2.0):
    """The end: everybody keeps the beat and gets quieter where they are."""
    return dsp.fade(dsp.fade(x, 0, seconds), 0, seconds)


LOW = {"E": "E2", "A": "A2", "C": "C3", "G": "G2", "D": "D3"}
FIFTH = {"E": "B2", "A": "E3", "C": "G2", "G": "D3", "D": "A2"}
CHORD = {"E": ("E3", "G3", "B3", "E4"), "A": ("E3", "A3", "C4", "E4"), "C": ("E3", "G3", "C4", "E4"), "G": ("D3", "G3", "B3", "D4"), "D": ("D3", "A3", "D4", "A4")}


# --- A and B: a warm trumpet, with more or less of a warble ------------------------------------------------

DOWN = -5           # the trumpet's tunes were written in A minor, high up. Five half steps lower they are in E minor and in the warm part of the horn


def ground(src, f, d, hall, roots, bass=.56):
    """What carries the beat in all three: a low drum, a plucked double bass and a horse at a walk, all soft."""
    g = Ground(src, f, d)
    for bar, r in enumerate(roots):
        x = bar * 4
        for c, note, v in ((0, LOW[r], bass), (2, FIFTH[r], bass - .06)):
            hall.pizz.play(d["bass"], f.at(x + c, "bass", "ground"), m(note) - (12 if m(note) > 45 else 0), 1.8 * f.q, f.force(x + c, v, "bass", .03), release=.25)
            g.drum(x + c, .5 if c == 0 and bar else .42)
        for c, v in ((0, .5), (.5, .3), (1, .44), (1.5, .28), (2, .48), (2.5, .3), (3, .44), (3.5, .28)):
            g.step(x + c, v)
        for c, v in ((1, .5), (2.5, .24), (3, .46), (3.5, .28)):
            g.shake(x + c, v)


def warm(src, swing, wide, horn_hz=6400, harp_hz=3200):
    """E minor, 70 beats a minute, four to a bar, 17 bars. Trumpet, harmonica, whistle, trumpet. `swing` is how far
    the warble goes. If `wide`, the guitar trembles and the hills send more back, later."""
    roots = "E" "EGDE" "GA" "E" "ECAE" "GDEA" "E"
    n = len(roots)
    f = Beat(70, [0, 4, 12, 20, 28, 36, 44, 47, 56, 64, 68], 1001)
    q, d, hall = f.q, Stage(n * 4 * f.q + 6), Hall(src)
    ground(src, f, d, hall, roots)
    gtr = Guitar(src, "black", 1002)
    for bar, r in enumerate(roots):                 # one brushed chord to a bar, and a lighter one in every other bar
        gtr.strum(d["guitar"], f.at(bar * 4, "gtr", "ground") - .02, CHORD[r], 3.2 * q, f.force(bar * 4, .44, "gtr"), let=.9)
        if bar % 2:
            gtr.strum(d["guitar"], f.at(bar * 4 + 2, "gtr", "ground") - .02, CHORD[r][1:], 1.7 * q, f.force(bar * 4 + 2, .34, "gtr"), True, let=.6)
    vla = Bows(src, "viola", 1003)
    for x0, x1, lo in ((8, 16, "D4"), (20, 28, "D4"), (36, 44, "C4"), (52, 60, "B3")):      # one held note, as thin as heat over a road
        k = (x1 - x0) * q
        vla.held(d["low"], f.at(x0), lo, k, [(0, .1), (.5 * k, .34), (k, .1)], bow=2.6, rise=.7, fall=.9)
    horn = lined(f, TALLAS_RIDE_B, -7, SLURS_B, "tpt", per=1 / 3, shift=DOWN, hold=.96, arc=.26, spread=.10)
    horn += lined(f, TALLAS_RIDE_A, 10, SLURS_A, "tpt", per=1 / 3, shift=DOWN, hold=.96, arc=.26, spread=.10)
    t, k, p, v, slur = horn[-1]
    horn[-1] = (t, f.at(66.5) - t, p, v, slur)       # the last note is held into the last bar
    Wind(src, "trumpet", 1004, swing["trumpet"], horn_hz).line(d["trumpet"], horn)
    Wind(src, "harmonica", 1005, swing["harmonica"], harp_hz).line(d["harmonica"], lined(f, TALLAS_ANSWER, 0, SLURS_ANSWER, "harp", shift=-12), scoop=.6, over=.09)
    Whistler(src, 1006, swing["whistle"]).line(d["whistle"], lined(f, TALLAS_CALM[:10], 7, SLURS_CALM, "lead"))
    for x, v in ((0, .36), (28, .4), (64, .4)):
        hall.bell.play(d["bell"], f.at(x), "E3", 5.5, v, release=2)
    wind(d["wind"], d.seconds, 1007)
    room = dsp.space(3.6 if wide else 2.8, 1008, 220, 4200, early=.3)
    hills = far(1.5 * q, .25, .15, .08) if wide else far(q, .22, .08)
    w = .36 if wide else .3
    x = d.mix({"trumpet": (0, -.05, .29 if wide else w, hills), "harmonica": (-1, .25, w, hills), "whistle": (-1.5, .08, w, hills),
               "guitar": (-15, -.35, w, lambda x: amp(dsp.filt(x, "lowpass", 1500, 1), 1.2, 4.7, .6 if wide else 0, .3, 1009)), "low": (-15, .3, .4, None),
               "bass": (-7.5, 0, .05, None), "drum": (-7, 0, .2, None), "hoof": (-9.5, 0, .18, None), "shaker": (-16 if wide else -18, .35, .14, None), "bell": (-14, -.2, .45, None), "wind": (-25, 0, 0, None)}, room, "trumpet")
    warm.stems, warm.dry = d.stems, d
    return walk_off(finish(x, f.at(n * 4 - .3), .1, 0, 36, 1.0))


def a(src):
    return warm(src, GENTLE, False)


def b(src):
    return warm(src, STRONG, True)


# --- C: whistle and voices ---------------------------------------------------------------------------------

def c(src):
    """E minor, 70 beats a minute, four to a bar, 17 bars. The whole of the first whistle tune with a wide warble, over a
    choir made in code. The low trumpet answers from far away, the harmonica holds one note, the guitar brushes one chord
    in every second bar."""
    roots = "E" "ECAE" "GA" "CAGE" "E" "ECAE"
    n = len(roots) + 1
    roots += "E"
    f = Beat(70, [0, 4, 12, 20, 28, 34, 44, 48, 56, 64, 68], 1101)
    q, d, hall = f.q, Stage(n * 4 * f.q + 6), Hall(src)
    ground(src, f, d, hall, roots)
    who = Whistler(src, 1102, VOICED["whistle"])
    who.line(d["whistle"], lined(f, TALLAS_CALM[:10], 0, SLURS_CALM, "lead"))
    who.line(d["whistle"], lined(f, TALLAS_CALM[10:], 0, {i - 10 for i in SLURS_CALM if i > 10}, "lead"))
    who.line(d["whistle"], lined(f, TALLAS_CALM[:10], 11, SLURS_CALM, "lead"))
    voices = {"E": ("E3", "B3", "E4", "G4"), "C": ("E3", "C4", "E4", "G4"), "A": ("E3", "C4", "E4", "A4"), "G": ("D3", "B3", "D4", "G4")}
    for i, r in enumerate(roots):
        if i and i % 2 == 0 and roots[i - 1] == r:
            continue
        bars = 2 if i % 2 and i + 1 < n and roots[i + 1] == r else 1
        choir(d["choir"], f.at(i * 4) - .12, voices[r], bars * 4 * q, .8, 1110 + i, "oo", "ah" if i % 4 == 2 else "oo", rise=.7, fall=1.0, each=6)
    low = [(5, 0, 2.5, "D4", .72), (5, 2.5, 1.5, "B3", .7), (6, 0, 1, "C4", .72), (6, 1, 2.9, "A3", .74), (11, 0, 1.5, "G3", .7), (11, 1.5, 2.4, "B3", .74)]
    Wind(src, "trumpet", 1103, VOICED["trumpet"], 2300).line(d["trumpet"], lined(f, low, 0, {1, 3, 5}, "tpt"))
    Wind(src, "harmonica", 1104, VOICED["harmonica"], 1350).line(d["harmonica"], lined(f, [(15, 3, 3.3, "E4", .74)], 0, set(), "harp"), scoop=.6)
    gtr = Guitar(src, "black", 1105)
    for bar in range(0, n, 2):
        gtr.strum(d["guitar"], f.at(bar * 4, "gtr", "ground") - .02, CHORD[roots[bar]], 6 * q, f.force(bar * 4, .42, "gtr"), let=1.4)
    for x, v in ((0, .36), (28, .4), (64, .4)):
        hall.bell.play(d["bell"], f.at(x), "E3", 5.5, v, release=2)
    wind(d["wind"], d.seconds, 1106)
    room, hills = dsp.space(3.4, 1107, 220, 4200, early=.3), far(q, .26, .11)
    x = d.mix({"whistle": (0, .04, .3, hills), "choir": (-9, 0, .4, None), "trumpet": (-6, -.3, .6, hills), "harmonica": (-5, .35, .5, hills),
               "guitar": (-18, -.35, .4, lambda x: amp(dsp.filt(x, "lowpass", 1500, 1), 1.2, wet=.3)),
               "bass": (-8, 0, .05, None), "drum": (-7, 0, .2, None), "hoof": (-10, 0, .18, None), "shaker": (-18, .35, .14, None), "bell": (-14, -.2, .45, None), "wind": (-25, 0, 0, None)}, room, "whistle")
    c.stems, c.dry = d.stems, d
    return walk_off(finish(x, f.at(n * 4 - .3), .1, 0, 36, 1.0))


SCORE = "The tunes are our own, written in scripts/audio/lands.py and options_tallas.py"
MADE = "Single recorded notes brought in tune, joined, mixed and given an echo. The vibrato and the soft tone of trumpet and harmonica are added by our script. The whistle is made of single notes of three people whistling, joined into our tune. The wind and the guitar amplifier are made in code."
DID = {"a": f"{SCORE}. {MADE}", "b": f"{SCORE}. {MADE}", "c": f"{SCORE}. {MADE} So is the choir: no voice was recorded or copied."}
