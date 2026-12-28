"""Three versions of the music of Tallas for the listening page (#403), second round. Eric: "There is no consistent beat
with any of the options. Don't increase the tempo later, just keep it chill for the whole song. It's background music."
So each piece has one tempo, one meter and one quiet figure under it from the first bar to the last.
a: the tunes he has heard over a picked guitar. b: hardly any strings, a horse at a walk. c: recordings of real players,
each stroke set on the beat. docs/audio/options-tallas.md has the sources and the numbers.

`Beat` holds the time: a straight grid, and how near to it each player stands. What makes a part sound played is in
`Guitar` (one stroke of a pick), `Bows` (strings that change bow), `Blown` (slurs and tongues), `Whistler` (whistled notes
of three people, set to our tune) and `Real` (strokes of a real recording, moved but not stretched)."""
import numpy as np
from scipy import signal

import dsp
import sources
from dsp import SR
from lands import TALLAS_ANSWER, TALLAS_CALM, TALLAS_RIDE_A, TALLAS_RIDE_B, Hall, Hits, Stage, astray, finish, smooth_noise, spring, wind
from music import m

sources.LIBS |= {   # an agent read the license file and the readme at this commit on Dec 28, 2026: CC0 1.0
    "gretsch": {"repo": "sfzinstruments/karoryfer.black-and-green-guitars", "commit": "b3b3249d37dc977a1a297bd2dc053e6d9b6b805c",
                "name": "Black And Green Guitars", "author": "Karoryfer Lecolds, recorded by Brian Wood"}}
sources.FREESOUND |= {      # an agent read each page on Dec 28, 2026: Creative Commons 0
    "shimmer": {"id": 560583, "user": 12092983, "by": "SimpleSamplesGuitar", "title": "Dark loops 000 guitar long loop 60 bpm tremolo reverb.wav", "made": "the author's own chords on an electric guitar with a trembling amplifier"},
    "slowhand": {"id": 417150, "user": 757812, "by": "aceinet", "title": "slip the e to g.wav", "made": "the author's own riff on a clean electric guitar"},
    "harpist": {"id": 456445, "user": 6035865, "by": "FullMetalJedi", "title": "Harp 01.wav", "made": "the author trying some things on a harmonica"},
    "whistler1": {"id": 699254, "user": 340588, "by": "beautifuldaymonster1968", "title": "THE WHISTLE.wav", "made": "the author whistling; we use single notes, not the tune"},
    "whistler2": {"id": 369296, "user": 6790631, "by": "georgisound", "title": "Whistling_Tunes.wav", "made": "the author whistling at random; we use single notes"},
    "whistler3": {"id": 411879, "user": 7919598, "by": "Yin_Yang_Jake007", "title": "Cheery Whistling.mp3", "made": "someone whistling; we use single notes, not the tune"}}

HOW = {"a": "The tunes you know over a picked western guitar. One calm walking beat from first bar to last. Listen for the bass and chord under it.",
       "b": "Hardly any strings: a horse at a walk keeps the beat, one guitar string rings. Trumpet, harmonica, whistle and ocarina take turns.",
       "c": "Three real players, each stroke set on one slow beat: trembling guitar chords, a low guitar riff, a harmonica. Our whistle has the tune."}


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
    """A hollow electric guitar with a pick. Every note of the neck was recorded ten times plucked, four times muted and
    twice hammered. A stroke goes down or up, a little nearer to the bridge or further from it, and is never repeated."""

    def __init__(self, src, body, seed, seconds):
        nm = lambda n: f"{NAMES[n % 12]}{n // 12}"          # the library calls the low E, note 40, e3
        t = {}
        for n in range(40, 80):
            for l, q in (("p", 2), ("mf", 4), ("f", 4)):
                t[n, l] = [f"Samples/{body}/ord/twang_{nm(n)}_{l}_rr{i + 1}.wav" for i in range(q)]
            t[n, "mute"] = [f"Samples/{body}/stac/staccato_{nm(n)}_rr{i + 1}.wav" for i in range(4)]
            if body == "green":
                t[n, "hammer"] = [f"Samples/{body}/hammer/hammer_{nm(n)}_rr{i + 1}.wav" for i in range(2)]
            t[n, "lift"] = [f"Samples/{body}/rel/release_{nm(n)}_rr{i + 1}.wav" for i in range(4)]
        self.takes, self.rng, self.arm = Takes(src, "gretsch", t, seed), np.random.default_rng(seed + 1), np.zeros(int(seconds * SR))
        self.log = []                                       # (second, note, stroke), for the measurements

    def lean_on_arm(self, t0, t1, depth, rate, dip=0.0):
        """The tremolo arm moves every string that sounds. A hand is not a machine: speed and depth wander."""
        a, b = int(t0 * SR), min(len(self.arm), int(t1 * SR))
        n = b - a
        s = np.arange(n) / SR
        hz = rate * (1 + 0.10 * smooth_noise(self.rng, n, 1.3)) * np.interp(s, [0, n / SR], [0.88, 1.06])
        w = np.sin(2 * np.pi * np.cumsum(hz) / SR)
        d = depth * np.clip(1 + 0.22 * smooth_noise(self.rng, n, 1.7), 0.4, 1.6) * np.sin(np.pi * np.clip(s / (n / SR), 0, 1)) ** 0.7
        self.arm[a:b] += d * (w - 0.35) - dip * np.sin(np.pi * np.clip(s / 0.55, 0, 1)) ** 2

    def strike(self, bus, t, note, dur, vel, how="d", pitch=None, start=0.0, let=0.07):
        """how: d or u, a stroke down or up; m, muted by the palm (M: muted, up); h, hammered on or pulled off without the pick."""
        note = m(note) if isinstance(note, str) else note
        r = self.rng
        muted, up = how in "mM", how in "uM"
        self.log.append((t, note, how))
        hard = vel + r.normal(0, 0.06)
        layer = "mute" if muted else "hammer" if how == "h" else "p" if hard < 0.4 else "mf" if hard < 0.68 else "f"
        x, semis = self.takes.pull(layer, note, reach=2, stay=0.4)
        n = int((dur + let) * SR)
        s = np.arange(n) / SR
        curve = np.full(n, semis + r.normal(0, 0.022)) + 0.16 * vel ** 2 * np.exp(-s / 0.05) * (note < 55)
        if pitch is not None:
            curve[:len(pitch)] += pitch[:n]
            curve[len(pitch):] += pitch[-1] if len(pitch) < n else 0
        i = int(max(0, t) * SR)
        a = self.arm[i:i + n]
        curve[:len(a)] += a
        y = read(x, curve, start)
        # Where the pick meets the string: the string is still at that point, so some overtones go missing.
        beta = np.clip(r.normal(0.12 if not up else 0.175, 0.05), 0.05, 0.36)
        lag = max(2, int(beta * SR / (440 * 2 ** ((note - 69) / 12))))
        if how != "h":
            y = y - r.uniform(0.35, 0.85) * np.pad(y, ((lag, 0), (0, 0)))[:len(y)]
        if up:
            y = dsp.shelf(dsp.shelf(y, 260, -r.uniform(2, 4), high=False), 2200, r.uniform(0.5, 2.5))
        else:
            y = dsp.shelf(y, 1600, r.normal(0, 2.6))
        g = vel ** 1.5 * (0.84 if up else 1.0) * np.ones(len(y))
        g = g * (1 - r.uniform(0.3, 0.85) * np.exp(-s[:len(y)] / r.uniform(0.006, 0.016)))      # a thumb and not a pick: the string takes a hundredth of a second to speak
        if muted:
            y = dsp.filt(y, "lowpass", r.uniform(1100, 3600) * (0.6 + vel), 1)
            g = 1.7 * g * np.exp(-s[:len(y)] / r.uniform(0.09, 0.30))
        bus.add(dsp.fade(y * g[:, None], r.uniform(0.016, 0.030) if up else r.uniform(0.014, 0.028), let), t - 0.006)
        if not muted and dur > 0.25 and r.uniform() < 0.8:      # the finger leaves the string
            z, up2 = self.takes.pull("lift", note)
            q = read(z, np.full(int(0.12 * SR), up2))
            bus.add(dsp.fade(q * 0.10 * vel, 0.002, 0.05), t + dur + r.uniform(0, 0.02))

    def strum(self, bus, t, notes, dur, vel, up=False, spread=0.032, let=0.12, how=None):
        """A chord is a hand that falls through the strings: each has its own moment and its own force."""
        ns, r = [m(n) if isinstance(n, str) else n for n in notes], self.rng
        ns = ns[::-1] if up else ns
        gaps = np.cumsum(np.concatenate([[0], r.dirichlet(np.linspace(6, 3.5, len(ns) - 1) * 3) * spread * r.uniform(0.8, 1.25)]))
        k = r.integers(0, len(ns))
        for i, n in enumerate(ns):
            if i and up and r.uniform() < 0.18:         # an up stroke often misses a string
                continue
            f = vel * (1.06 if i == k else 1) * (1 - 0.05 * i * (1 if up else 0.4)) * r.normal(1, 0.06)
            self.strike(bus, t + gaps[i], n, dur * r.uniform(0.9, 1.05) - gaps[i], float(np.clip(f, 0.1, 1)), how or ("u" if up else "d"), let=let)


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

HARP, OCA, TPT = "Aerophones/Free Aerophones/Harmonica-Hohner-Special20-F/Sustains/", "Aerophones/Edge-blown Aerophones/Ocarina, Typical/Sustains/", "Brass/Trumpet/"
BLOWN = {
    "trumpet": ("vsco", {"plain": (TPT + "sus/Sum_SHTrumpet_sus_{}_v3_rr1.wav", "A2 C3 D#3 G3 A#3 D4 F4 A4 C5"), "warm": (TPT + "susvib/Sum_SHTrumpet_susvib_{}_v2_rr1.wav", "A2 C3 D#3 F3 G3 A#3 D4 F4 A4 C5"),
                         "tongue": (TPT + "stac/Sum_SHTrumpet_stac_{}_v3_rr{r}.wav", "A2 C3 D#3 F3 G3 A#3 D4 F4 A4 C5")}),
    "ocarina": ("vcsl", {"plain": (OCA + "Sus/StdOcarina_Sus_{}.wav", "A3 B3 C#4 D4 E4 F#4 G#4 A4 A#4 C5"), "warm": (OCA + "SusVib/StdOcarina_SusVib_{}.wav", "A3 C4 C#4 D#4 E4 F#4 G#4 A4 A#4 C5")}),
    "harmonica": ("vcsl", {"plain": (HARP + "Normal/Hohner-Special20-F_Normal_{}.wav", "F3 A3 C4 F4 A4 C5 F5"), "warm": (HARP + "HandVib/Hohner-Special20-F_HandVib_{}.wav", "F3 A3 C4 F4 A4 C5 F5"),
                           "tongue": (HARP + "Accented/Hohner-Special20-F_Accented_{}.wav", "F3 A3 C4 F4 A4 C5 F5")})}


class Blown:
    """One player with one breath. Notes that touch are slurred: the pitch bends over and there is no new attack. Others
    are tongued. A long note opens and closes, and only trembles once it is held."""

    def __init__(self, src, who, seed):
        lib, t = BLOWN[who]
        self.kinds = set(t)
        self.takes = Takes(src, lib, {(m(n) + 12, l): [p.format(n, r=r) for r in ((1, 2) if "{r}" in p else (1,))] for l, (p, ns) in t.items() for n in ns.split()}, seed)
        self.rng = np.random.default_rng(seed + 1)

    def line(self, bus, notes, scoop=0.5, over=0.05):
        """notes: (seconds, length, note, loudness, slurred?)."""
        r, last = self.rng, None
        for t, d, note, v, slur in notes:
            p = m(note) if isinstance(note, str) else note
            slur = slur and last is not None
            kind = "warm" if d > 0.75 else "tongue" if "tongue" in self.kinds and not slur and (d < 0.4 or r.uniform() < 0.3) else "plain" if r.uniform() < 0.65 else "warm"
            x, semis = self.takes.pull(kind, p, reach=2, stay=0.55)
            if not slur:                    # a player blows a little early, so that the note, not the breath, comes on the beat
                e = np.sqrt((x[:int(0.8 * 2 * SR) // 440 * 440].mean(1).reshape(-1, 440) ** 2).mean(1))
                early = min(0.09, 0.005 * float(np.argmax(e > 0.5 * np.percentile(e, 95))))
                t, d = t - early, d + early
            tail = over if slur else 0.09
            n = int((d + tail) * SR)
            s = np.arange(n) / SR
            curve = semis + r.normal(0, 0.03) + 0.045 * smooth_noise(r, n, 4)
            curve = curve + (slide(n, np.clip(last - p, -4, 4), r.uniform(0.035, 0.06), frets=False) if slur else -scoop * r.uniform(0.3, 1.2) * np.exp(-s / r.uniform(0.02, 0.05)))
            y = read(x, curve, r.uniform(0.07, 0.12) if slur else 0.0)
            s = s[:len(y)]
            if d > 0.6:
                g = np.interp(s, [0, 0.12, 0.45 * d, d], [0.86, 0.9, 1.06, 0.74])
            else:
                g = np.interp(s, [0, d], [1.0, 0.86])
            y = dsp.shelf(y, 1800, 6 * (v - 0.8))           # louder is brighter
            bus.add(dsp.fade(y * (g * v ** 1.5)[:, None], over * 0.8 if slur else 0.006, tail), t)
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
            pitch[a:b] += wave
            q = min(int(r.uniform(0.05, 0.085) * SR), n - a)
            pitch[a:a + q] += slide(q, (last - p) if slur else -r.uniform(0.3, 1.1), q / SR, frets=False)
            body = np.clip(shape, 0.12, 1.5) * g * v ** 1.3
            j = min(k, int(0.03 * SR))
            if slur:
                body[:j] = np.interp(np.arange(j), [0, j], [loud[a - 1], body[j - 1]])
            loud[a:] = 0
            loud[a:b] = body
            tail = min(int(0.09 * SR), n - b)
            loud[b:b + tail] = body[-1] * (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, tail)))
            last = p
        pitch[:int(0.2 * SR)] = pitch[int(0.2 * SR)]
        loud = signal.sosfiltfilt(signal.butter(1, 120, fs=SR, output="sos"), loud)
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

SLURS_CALM = {1, 2, 4, 5, 7, 8}             # which notes of the whistle's tune run on from the one before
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
    # A slurred note begins where the last one ends.
    return [(t, (out[i + 1][0] - t) if i + 1 < len(out) and out[i + 1][4] else d, p, v, s) for i, (t, d, p, v, s) in enumerate(out)]


def walk_off(x, seconds=2.0):
    """The end: everybody keeps the beat and gets quieter where they are."""
    return dsp.fade(dsp.fade(x, 0, seconds), 0, seconds)


def even_out(x, power=0.6):
    """What a hand on the volume does: a chord that dies away is brought up a little, so that it carries the bar."""
    e = np.sqrt(signal.sosfiltfilt(signal.butter(1, 2.5, fs=SR, output="sos"), (x ** 2).mean(1)).clip(0)) + 1e-9
    top = np.percentile(e, 90)
    return x * (np.clip(e / top, 0.12, 1) ** -power)[:, None]


LOW = {"E": "E2", "A": "A2", "C": "C3", "G": "G2", "D": "D3"}
FIFTH = {"E": "B2", "A": "E3", "C": "G2", "G": "D3", "D": "A2"}
CHORD = {"E": ("E3", "G3", "B3", "E4"), "A": ("E3", "A3", "C4", "E4"), "C": ("E3", "G3", "C4", "E4"), "G": ("D3", "G3", "B3", "D4"), "D": ("D3", "A3", "D4", "A4")}


# --- A: the tunes he knows, over a picked guitar -----------------------------------------------------------

def a(src):
    """E minor, 74 beats a minute, four to a bar, 18 bars. One guitar picks low note, chord, fifth, chord, in every bar the
    same way; a plucked bass and a soft drum lie under it. Over it come the whistle, the harmonica, the ocarina, the
    trumpet, and the end of the whistle's tune, with a bar or so of the ground alone between them."""
    roots = "E" "ECAE" "GA" "E" "CGAD" "ACGA" "GE"
    n = len(roots)
    f = Beat(74, [0, 4, 12, 20, 28, 31, 40, 48, 56, 64, 72], 701)
    q, d, hall, rng = f.q, Stage(n * 4 * f.q + 6), Hall(src), np.random.default_rng(702)
    gtr, soft = Guitar(src, "green", 703, n * 4 * q + 6), Guitar(src, "black", 704, n * 4 * q + 6)
    g = Ground(src, f, d)
    tw = d["twang"]
    for b, r in enumerate(roots):
        x, last = b * 4, b == n - 1
        way = {"E": "D3", "A": "G2", "C": "B2", "G": "A2", "D": "C3"}[roots[b + 1]] if not last else None
        # The hand: low string, chord, fifth, chord. Low notes slide up into place in every other bar.
        for c, note, k, v in ((0, LOW[r], 1.9, .68), (2, FIFTH[r], 1.4, .46)):
            t = f.at(x + c, "gtr", "ground")
            pit = slide(int(k * q * SR), -2, .09) if c == 0 and b % 2 and r != "E" else None
            gtr.strike(tw, t, note, k * q, f.force(x + c, v, "gtr", .05, .17), "d", pit, let=.3)
        if way and b % 2 == 1:
            gtr.strike(tw, f.at(x + 3.5, "gtr"), way, .5 * q, f.force(x + 3.5, .44, "gtr", .05, .14), "u", let=.05)
        for c, v in ((1, .44), (3, .33)):
            up = c == 3 and b % 2 == 0
            gtr.strum(tw, f.at(x + c, "chop", "ground") - .006, CHORD[r][:3 + (b % 3 == 1)], q, f.force(x + c, v, "chop", .05, .11), up, spread=.026, let=.22)
        # Between the strokes a second, softer guitar lets single notes of the chord ring.
        for c, i in ((1.5, 1), (2.5, 2)) if b % 2 == 0 else ((.5, 1), (2.5, 3)):
            soft.strike(d["roll"], f.at(x + c, "roll"), CHORD[r][i], 1.3 * q, f.force(x + c, .4, "roll"), "u" if c < 2 else "d", let=.4)
        for c, note, v in ((0, LOW[r], .6), (2, FIFTH[r], .5)):
            hall.pizz.play(d["bass"], f.at(x + c, "bass", "ground"), m(note) - (12 if m(note) > 45 else 0), 1.7 * q, f.force(x + c, v, "bass", .03), release=.2)
            g.drum(x + c, v - .16)
        for c in range(4):
            g.shake(x + c + .5, .34)
    vln, vla = Bows(src, "violin", 710), Bows(src, "viola", 711)
    for x0, x1, hi, lo in ((12, 20, "G4", "E4"), (24, 28, "E4", "C4"), (36, 40, "G4", "D4"), (52, 60, "G4", "D4"), (64, 70.5, "G4", "B3")):
        k = (x1 - x0) * q
        for who, bus, note in ((vln, "high", hi), (vla, "mid", lo)):
            who.held(d[bus], f.at(x0), note, k, [(0, .2), (.4 * k, .42), (.8 * k, .4), (k, .15)], bow=2.4, rise=.45, fall=.6)
    for t0, dep in ((2.4, .13), (14.4, .13), (30.4, .14), (46.4, .12), (62.4, .14)):       # the tremolo arm, now and then
        gtr.lean_on_arm(f.at(t0), f.at(t0 + 1.5), dep, rng.uniform(4.3, 5))
    who = Whistler(src, 720)
    who.line(d["lead"], lined(f, TALLAS_CALM[:10], 0, SLURS_CALM, "lead"))
    Blown(src, "harmonica", 721).line(d["harmonica"], lined(f, TALLAS_ANSWER, 0, SLURS_ANSWER, "harp"), scoop=.9, over=.09)
    Blown(src, "ocarina", 722).line(d["ocarina"], lined(f, TALLAS_RIDE_A, 6, SLURS_A, "oca", per=1 / 3, hold=.94))
    Blown(src, "trumpet", 723).line(d["trumpet"], lined(f, TALLAS_RIDE_B, 4, SLURS_B, "tpt", per=1 / 3, hold=.92, arc=.32, spread=.14), scoop=.35, over=.04)
    who.line(d["lead"], lined(f, TALLAS_CALM[17:], 7, {1, 2, 3, 5}, "lead"))
    for x, note, v in ((0, "E3", .4), (16, "E3", .4), (28, "E3", .4), (48, "A3", .4), (64, "E3", .4)):
        hall.bell.play(d["bell"], f.at(x), note, 5, v, release=1.8)
    wind(d["wind"], d.seconds, 730)
    room = dsp.space(2.4, 731, 230, 5200, early=.3)
    e = q / 2
    x = d.mix({"lead": (0, .05, .3, far(e, .26, .1)), "ocarina": (1.2, .12, .24, far(e, .2)), "trumpet": (-.8, -.05, .28, far(e, .2)), "harmonica": (-1, .25, .28, far(e, .22)),
               "twang": (-3.8, -.3, .12, lambda x: amp(x, 2.4, 5.0, .14, .24, 732)), "roll": (-9, .45, .16, lambda x: amp(x, 1.5, wet=.18)), "high": (-13, -.3, .3, None), "mid": (-14, .25, .28, None),
               "bass": (-6.5, 0, .04, None), "drum": (-7, 0, .12, None), "shaker": (-19, .35, .12, None), "bell": (-14, -.15, .4, None), "wind": (-29, 0, 0, None)}, room, "lead")
    a.stems, a.dry, a.log = d.stems, d, gtr.log
    return walk_off(finish(x, f.at(n * 4 - .3), .1, 0, 36, 1.5))


# --- B: hardly any strings ---------------------------------------------------------------------------------

def b(src):
    """A minor and E minor, 70 beats a minute, four to a bar, 17 bars. A horse at a walk, a low drum and a shaker keep the
    beat. One guitar string rings at the head of each second bar; nobody strums. Trumpet, harmonica, whistle and ocarina
    take turns, with a bar of the walk alone between them."""
    roots = "A" "ACGA" "GA" "ECAE" "E" "CGAD" "A"
    n = len(roots)
    f = Beat(70, [0, 4, 12, 20, 28, 36, 44, 47, 56, 64, 68], 801)
    q, d, hall, rng = f.q, Stage(n * 4 * f.q + 6), Hall(src), np.random.default_rng(802)
    gtr, g = Guitar(src, "green", 803, n * 4 * q + 6), Ground(src, f, d)
    for b_, r in enumerate(roots):
        x = b_ * 4
        for c, v in ((0, .56 if b_ else .42), (2, .44)):
            g.drum(x + c, v)
        # Four feet at a walk: an even tread, the near side a little heavier.
        for c, v in ((0, .5), (.5, .3), (1, .44), (1.5, .28), (2, .48), (2.5, .3), (3, .44), (3.5, .28)):
            g.step(x + c, v)
        for c, v in ((.5, .26), (1, .5), (2.5, .26), (3, .46), (3.5, .3)):
            g.shake(x + c, v)
        # One string at a time: a low one, every other bar bent up into place, then the fifth over it. Nothing else.
        t = f.at(x, "gtr", "ground")
        if b_ % 2 == 0:
            gtr.lean_on_arm(t + .5, t + 3.2, .12, rng.uniform(4.2, 5))
        gtr.strike(d["twang"], t, LOW[r], 3.9 * q, f.force(x, .6, "gtr", .05, .14), "d", slide(int(.16 * SR), -1, .1, frets=False) if b_ % 2 == 0 else None, let=.6)
        gtr.strike(d["twang"], f.at(x + 2, "gtr", "ground"), FIFTH[r], 2.0 * q, f.force(x + 2, .47, "gtr", .05, .14), "u" if b_ % 2 else "d", let=.5)
    who, oca = Whistler(src, 805), Blown(src, "ocarina", 807)
    Blown(src, "trumpet", 806).line(d["trumpet"], lined(f, TALLAS_RIDE_B, -7, SLURS_B, "tpt", per=1 / 3, hold=.9, arc=.32, spread=.14), scoop=.4, over=.045)
    Blown(src, "harmonica", 808).line(d["harmonica"], lined(f, TALLAS_ANSWER, 0, SLURS_ANSWER, "harp"), scoop=.9, over=.09)
    who.line(d["lead"], lined(f, TALLAS_CALM[:10], 6, SLURS_CALM, "lead"))
    ride = lined(f, TALLAS_RIDE_A, 10, SLURS_A, "oca", per=1 / 3, hold=.93)
    oca.line(d["ocarina"], ride)
    who.line(d["whistle"], [(t + rng.uniform(0, .008), k, p + 12, v * .9, s) for t, k, p, v, s in ride[8:]])
    for x, note, v in ((0, "A3", .36), (16, "A3", .42), (28, "E3", .46), (44, "E3", .46), (64, "A3", .46)):
        hall.bell.play(d["bell"], f.at(x), note, 5.5, v, release=2)
    for x in (19, 46):
        hall.anvil.hit(d["iron"], f.at(x), .3)
    wind(d["wind"], d.seconds, 810)
    room, e = dsp.space(3.0, 811, 220, 5200, early=.35), q / 2
    hills = far(q, .26, .1)
    x = d.mix({"lead": (0, .04, .34, hills), "whistle": (-6, -.12, .3, hills), "ocarina": (0, .15, .28, hills), "trumpet": (-.5, -.08, .32, hills), "harmonica": (-1, .28, .34, hills),
               "twang": (-3.5, -.3, .16, lambda x: amp(x, 2.0, 4.9, .16, .32, 812)), "bell": (-11, -.2, .42, None), "drum": (-6.8, 0, .2, None), "hoof": (-7, 0, .16, None), "shaker": (-14.5, .35, .14, None),
               "iron": (-20, .4, .45, None), "wind": (-22, 0, 0, None)}, room, "lead")
    b.stems, b.dry, b.log = d.stems, d, gtr.log
    return walk_off(finish(x, f.at(n * 4 - .3), .1, 0, 36, 1.0))


# --- C: real players ---------------------------------------------------------------------------------------

# Where the strokes lie in the recordings, in seconds, measured on the files. The low riff has seven slots in a bar, counted
# in sixteenths, and its player hit them that way himself, only slower: 99 eighths a minute against our 140.
SLOTS = (0, 4, 8, 9, 10, 11, 13)
RIFF = [(1.081, 2.306, 3.527, 3.780, 4.120, 4.472, 5.047, 5.88), (5.904, 7.171, 8.397, 8.658, 8.986, 9.332, 9.925, 10.78), (10.805, 12.071, 13.292, 13.573, 13.883, 14.217, 14.812, 15.61),
        (15.640, 16.837, 18.136, 18.432, 18.711, 19.009, None, 20.49), (20.519, 21.723, 22.975, 23.264, 23.550, 23.877, 24.466, 25.30), (25.334, 26.508, 27.776, 28.054, 28.349, 28.648, None, 30.15),
        (30.184, 31.416, 32.647, 32.908, 33.230, 33.576, 34.193, 35.01), (35.040, 36.296, 37.519, 37.816, 38.120, 38.397, None, 40.20)]
# The chords come at 60 beats a minute: E minor for four, a D over A for two, A minor for two. Three rounds, no two alike.
ROUNDS = [((24.056, 28.03), (28.057, 30.02), (30.056, 32.03)), ((8.063, 12.03), (12.056, 14.03), (14.063, 16.03)), ((16.056, 20.03), (20.056, 22.08), (22.115, 24.02))]


class Real:
    """A recording of a real player, cut between the strokes and set on our beat. Nothing is stretched: where we are faster
    than the player was, the ring of a stroke ends a little sooner, under the start of the next one."""

    def __init__(self, src, key, a, b):
        x = dsp.load(src.freesound(key), 2)
        self.x = x * .1 / np.sqrt(np.mean(x[int(a * SR):int(b * SR)] ** 2))

    def lay(self, bus, t, a, b, room, before=.012, over=.07, gain=1.0):
        """What sounds at `a` is heard at t. It rings for `room` seconds and `over` more, or to `b` if the player stopped sooner."""
        y = self.x[int((a - before) * SR):int(min(b, a + room + over) * SR)]
        bus.add(dsp.fade(y * gain, min(before, .01), over), t - before)


def c(src):
    """E minor, 70 beats a minute, four to a bar, 17 bars. A guitarist's chords through a trembling amplifier run through
    the whole piece: a bar of E minor, then a bar that passes over D to A minor. In every bar of E minor another
    guitarist plays a low riff, never the same take twice. Whistle, harmonica, a stretch of the guitars alone, whistle."""
    n = 17
    f = Beat(70, [0, 8, 16, 24, 28, 36, 40, 48, 56, 64, 68], 901)
    q, d, hall = f.q, Stage(n * 4 * f.q + 6), Hall(src)
    g = Ground(src, f, d)
    chords, riff, harp = Real(src, "shimmer", 8, 32), Real(src, "slowhand", 1, 38), Real(src, "harpist", 0, 12)
    for b, x in enumerate(range(0, n * 4, 4)):
        em, da, am = ROUNDS[b // 2 % 3]
        if b % 2 == 0:
            chords.lay(d["chords"], f.at(x, "chords", "ground"), *em, 4 * q, .03, .2)
            hits = [h for h in RIFF[b // 2 % 8]]
            for i, (s, h) in enumerate(zip(SLOTS, hits)):
                if h is not None:
                    more = next((j for j in range(i + 1, 7) if hits[j] is not None), None)
                    until = SLOTS[more] if more else 16
                    # A slot that the player slurred is joined softly, a picked one starts clean.
                    slur = i == 3 or (i == 4 and hits[6] is not None and h - hits[3] < .345)
                    riff.lay(d["riff"], f.at(x + s / 4, "riff", "ground" if s % 4 == 0 else None), h, (hits[more] if more else hits[7]) - (0 if slur else .012), (until - s) * q / 4, .012, .04 if more else .12)
        else:
            for k, (a_, b_) in ((0, da), (2, am)):
                chords.lay(d["chords"], f.at(x + k, "chords", "ground"), a_, b_, 2 * q, .03, .15)
        root = (("E2", 0), ("B2", 2)) if b % 2 == 0 else (("D3", 0), ("A2", 2))
        for note, k in root:
            hall.pizz.play(d["bass"], f.at(x + k, "bass", "ground"), m(note) - (12 if m(note) > 45 else 0), 1.7 * q, f.force(x + k, .58 - .04 * k, "bass", .03), release=.2)
        for k, v in ((0, .46), (2, .38)):
            g.drum(x + k, v)
        for k, v in ((.5, .26), (1, .5), (1.5, .26), (2.5, .26), (3, .48), (3.5, .3)):
            g.shake(x + k, v)
        for k, v in ((1, .42), (3, .4)):
            g.step(x + k, v)
    # The harmonica: two calls. Its player's own notes, his spaces within three hundredths of a second of our sixteenths.
    for x, a_, b_, room in ((28, .074, 2.30, 2.5), (30.5, 2.327, 2.545, .25), (30.75, 2.558, 2.95, .5), (31.25, 2.972, 5.95, 3.4),
                            (37.5, 7.817, 8.262, .5), (38, 8.276, 9.72, 1.9), (40, 10.09, 11.80, 2.4)):
        harp.lay(d["harmonica"], f.at(x, "harp", "tune"), a_, b_, room * q, .02, .05)
    call = lambda bar, last: [((bar + b) * 4 + x, k, p, v, s) for b, x, k, p, v, s in (
        (0, .5, .5, "G5", .66, 0), (0, 1, 1.8, "B5", .82, 1), (0, 3, .5, "A5", .72, 0), (0, 3.5, .5, "G5", .7, 1), (1, 0, 1.6, "E5", .68, 1), (1, 2, .5, "D6", .8, 0), (1, 2.5, 1.3, "E6", .9, 1),
        (2, .5, .5, "D6", .8, 0), (2, 1, 2.8, "B5", .8, 1), (3, 0, 1.4, "A5", .74, 1), (3, 1.5, 1, "E6", .84, 0), (3, 2.5, .5, "G6", .9, 1), (3, 3, .5, "D6", .84, 1), (3, 3.5, .5, "B5", .78, 0),
        (4, 0, .5, "A5", .74, 1), (4, .5, .5, "G5", .7, 1), (4, 1, last, "E5", .68, 1))]
    whistler = Whistler(src, 902)
    for bar, last in ((2, 2.6), (12, 2.8)):
        out = []
        for x, k, p, v, s in call(bar, last):
            out.append([f.at(x, "lead", "tune"), k * q * .97, p, f.force(x, v, "lead", .25, .085), bool(s)])
        for one, two in zip(out, out[1:]):
            if two[4]:
                one[1] = two[0] - one[0]
        whistler.line(d["lead"], out)
    for x, v in ((0, .44), (24, .4), (40, .4), (64, .42)):
        hall.bell.play(d["bell"], f.at(x), "E3", 5, v, release=1.8)
    wind(d["wind"], d.seconds, 903)
    room, e = dsp.space(2.6, 904, 220, 5200, early=.3), q / 2
    x = d.mix({"lead": (0, .05, .32, far(q, .26, .1)), "harmonica": (-.5, .28, .26, far(q, .24)), "chords": (-4, .3, .08, lambda x: even_out(dsp.shelf(dsp.bell(x, 220, -4, .7), 1500, 3))),
               "riff": (-3.5, -.32, .12, lambda x: dsp.echo(dsp.shelf(dsp.bell(x, 260, -3, .7), 1100, 8), spring(1.8), .24)), "bass": (-7.5, 0, .04, None), "drum": (-7.5, 0, .16, None),
               "hoof": (-13, -.1, .14, None), "shaker": (-17, .35, .12, None), "bell": (-13, -.15, .4, None), "wind": (-26, 0, 0, None)}, room, "lead")
    c.stems, c.dry = d.stems, d
    return walk_off(finish(x, f.at(n * 4 - .3), .1, 0, 36, 1.0))


SCORE = "The tunes are our own, written in scripts/audio/lands.py and options_tallas.py"
WHISTLE = "The whistle is made of single notes of three people whistling, joined into our tune"
DID = {"a": f"{SCORE}. Single recorded notes, several for each note, brought in tune, joined, bent, mixed and given an echo. {WHISTLE}. The wind and the guitar amplifier are made in code.",
       "b": f"{SCORE}. Single recorded notes brought in tune, joined, mixed and given an echo. {WHISTLE}. The wind and the guitar amplifier are made in code.",
       "c": f"Strokes and phrases of three players, cut between the notes and set on one beat, not stretched, mixed and given an echo. {SCORE}: the whistle tune, the bass, the drum and the shaker are added. {WHISTLE}. The wind is made in code."}
