"""Three versions of the music of Tallas for the listening page (#403), after Eric said the strings sound robotic.
a: the tunes he has heard, with the string parts played anew. b: hardly any strings. c: phrases of real players, kept
in their own time, with our instruments set around them. docs/audio/options-tallas.md has the sources and the numbers.

What makes a part sound played is in `Feel` (time and force over a phrase), `Guitar` (one stroke of a pick), `Bows`
(strings that change bow), `Blown` (slurs and tongues) and `Whistler` (whistled notes of three people, set to our tune)."""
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
    "slowhand": {"id": 417150, "user": 757812, "by": "aceinet", "title": "slip the e to g.wav", "made": "the author's own riff on a clean electric guitar"},
    "rider": {"id": 422529, "user": 757812, "by": "aceinet", "title": "rattle that E.wav", "made": "the author's own riff on an electric guitar, more western than country"},
    "trumpeter": {"id": 417963, "user": 6803295, "by": "emirdemirel", "title": "hikmet_naturalmin.aiff", "made": "a solo trumpet improvisation, played by Hikmet Altunbaslier in a studio"},
    "harpist": {"id": 456445, "user": 6035865, "by": "FullMetalJedi", "title": "Harp 01.wav", "made": "the author trying some things on a harmonica"},
    "whistler1": {"id": 699254, "user": 340588, "by": "beautifuldaymonster1968", "title": "THE WHISTLE.wav", "made": "the author whistling; we use single notes, not the tune"},
    "whistler2": {"id": 369296, "user": 6790631, "by": "georgisound", "title": "Whistling_Tunes.wav", "made": "the author whistling at random; we use single notes"},
    "whistler3": {"id": 411879, "user": 7919598, "by": "Yin_Yang_Jake007", "title": "Cheery Whistling.mp3", "made": "someone whistling; we use single notes, not the tune"}}

HOW = {"a": "The tunes you know, played by a hand: pick strokes that differ, slides, bends, a tremolo arm, violins that swell and change bow.",
       "b": "Hardly any strings. A person's whistle, harmonica, ocarina and one trumpet, with bells, hooves, a whip and empty space.",
       "c": "Real players: two guitar riffs, a harmonica and a trumpet solo kept in their own time. We added the whistle tune, drums and strings."}


# --- time and force ----------------------------------------------------------------------------------------

class Feel:
    """Where a beat falls. Every player follows this one line of time: inside a phrase it leans forward and settles, a
    new phrase waits for a breath, and the pace wanders slowly. On top of it each player has a small drift of his own."""

    def __init__(self, bpm, beats, phrases, seed, start=0.0, lean=0.05, wander=0.016, breath=0.07, own=0.007):
        self.rng, self.own, self.lag, self.push = np.random.default_rng(seed), own, {}, {}
        self.cuts = np.array([*phrases, beats], float)
        g = np.arange(int((beats + 8) * 24)) / 24
        i = np.clip(np.searchsorted(self.cuts, g, "right") - 1, 0, len(self.cuts) - 2)
        u = np.clip((g - self.cuts[i]) / (self.cuts[i + 1] - self.cuts[i]), 0, 1)
        slow = signal.sosfiltfilt(signal.butter(1, 0.9, fs=24 * bpm / 60, output="sos"), self.rng.standard_normal(len(g) + 200))[100:-100]
        pace = 1 + lean * (np.sin(np.pi * u) - 0.55) - 1.7 * lean * np.clip((u - 0.8) / 0.2, 0, 1) ** 2 + wander * slow / slow.std()
        dt = 60 / bpm / 24 / pace
        for p in phrases[1:]:
            k = int(round(p * 24)) - 1
            dt[k - 5:k + 1] += breath * self.rng.uniform(0.6, 1.4) / 6
        self.g, self.t = g, start + np.concatenate([[0], np.cumsum(dt)[:-1]])

    def at(self, beat, who=None, late=0.0):
        t = float(np.interp(beat, self.g, self.t)) + late
        if who:
            self.lag[who] = 0.72 * self.lag.get(who, 0) + self.rng.normal(0, self.own * 0.7)
            t += self.lag[who]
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
            x = x[max(0, int(np.argmax(a > 0.03 * a.max())) - int(0.004 * SR)):]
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
        g = g * (1 - r.uniform(0, 0.8) * np.exp(-s[:len(y)] / r.uniform(0.003, 0.014)))        # a pick held loosely takes longer to let go
        if muted:
            y = dsp.filt(y, "lowpass", r.uniform(1100, 3600) * (0.6 + vel), 1)
            g = 1.7 * g * np.exp(-s[:len(y)] / r.uniform(0.09, 0.30))
        bus.add(dsp.fade(y * g[:, None], r.uniform(0.002, 0.011) if up else r.uniform(0.0008, 0.007), let), t)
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
    "cello": {"low": (V + "Cello Section/susvib/susvib_{}_v1_1.wav", "C1 E1 G1 B1 D2 F2 A2 C3 E3 G3 B3 D4 F4"), "high": (V + "Cello Section/susvib/susvib_{}_v3_1.wav", "C1 E1 G1 B1 D2 F2 A2 C3 E3 G3 B3 D4 F4"),
              "soft": (V + "Cello Section/spic/spic_{}_v1_RR{r}.wav", "C1 E1 G1 B1 D2 F2 A2 C3 E3 G3 B3"), "hard": (V + "Cello Section/spic/spic_{}_v2_RR{r}.wav", "C1 E1 G1 B1 D2 F2 A2 C3 E3 G3 B3"),
              "shake": (V + "Cello Section/trem/trem_{}_v2_1.wav", "C1 E1 G1 D2 F2 A2 C3 E3 G3 B3")},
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

    def short(self, bus, t, note, vel, dur=0.28):
        x, semis = self.takes.pull("soft" if vel < 0.6 else "hard", m(note) if isinstance(note, str) else note, reach=2, stay=0.55)
        y = read(x, np.full(int(dur * self.rng.uniform(0.85, 1.2) * SR), semis + self.rng.normal(0, 0.03)))
        bus.add(dsp.fade(dsp.shelf(y, 1800, self.rng.normal(0, 1.2)) * vel ** 1.5, 0.001, 0.09), t)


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


# --- A: the same tunes, played by a person -----------------------------------------------------------------

SLURS_CALM = {1, 2, 4, 5, 7, 8}             # which notes of the whistle's tune run on from the one before
SLURS_ANSWER = {1, 3}
SLURS_A = {1, 2, 4, 5, 8, 11, 12, 13, 15, 16}
SLURS_B = {1, 2, 5, 6, 9, 12}
SNARE = "Membranophones/Struck Membranophones/Snare Drum, Rope Tension/Low/RopeSnare_low_"
WOOD = "Idiophones/Struck Idiophones/Woodblock/"


class Drums:
    """Hooves, snare and bass drum, each with more recordings than the old pieces had, so that two strokes differ."""

    def __init__(self, src):
        self.hoof = [Hits(src, "vcsl", [WOOD + f"{f}.wav" for f in fs], tune=t, cut=0.15) for t, fs in (
            (-8.3, ("wood_click_pp_rr1", "wood_click_mp", "wood_click3_vl1", "wood_click_f_rr1")), (-6.1, ("wood_click_pp_rr2", "wood_click2_mp", "wood_click3_vl2", "wood_click_f_rr2")),
            (-10.0, ("wood_click_pp_rr3", "wood_click_mp", "wood_click3_vl2", "wood_click_f_rr2")), (-7.2, ("wood_click_pp_rr1", "wood_click2_mp", "wood_click3_vl1", "wood_click_f_rr1")))]
        self.snare = Hits(src, "vcsl", [SNARE + f"{f}.wav" for f in ("tsn_Main_vl1_rr1", "sn_Main_vl1_rr1", "tsn_Main_vl1_rr2", "sn_Main_vl1_rr2", "tsn_Main_vl2_rr1", "sn_Main_vl2_rr1", "tsn_Main_vl2_rr2", "sn_Main_vl2_rr2", "tsn_Main_vl3_rr1", "tsn_Main_vl3_rr2")], cut=0.24)
        self.step = 0

    def hooves(self, bus, t, v, pan):
        self.step += 1
        self.hoof[self.step % 4].hit(bus, t, v, pan)


def lined(feel, table, bar, slurs, who, per=1.0, shift=0, hold=0.97, arc=0.28, first=0):
    """A tune from its table of notes: (bar, count, counts, note, loudness), put into time and force."""
    out = []
    for i, (b, c, n, p, v) in enumerate(table):
        beat = ((b + first) * bar + c) * per
        t = feel.at(beat, who)
        out.append((t, (feel.at(beat + n * per) - t) * (hold if n * per < 1 else 0.98), m(p) + shift, feel.force(beat, v - 0.05 * (n * per < 0.6), who, arc, 0.085), i in slurs))
    # A slurred note begins where the last one ends.
    return [(t, (out[i + 1][0] - t) if i + 1 < len(out) and out[i + 1][4] else d, p, v, s) for i, (t, d, p, v, s) in enumerate(out)]


def a(src):
    """E minor, 66 beats a minute, seven bars: guitar, whistle, harmonica. Then A minor at a canter, 104: riff, ocarina,
    trumpet, one open chord. The notes of the leads are those of lands.py."""
    secs, d, hall, rng = 58, Stage(58), Hall(src), np.random.default_rng(401)
    f1 = Feel(66, 28, [0, 4, 10, 16, 20], 402, start=0.3, lean=0.035, wander=0.014, breath=0.07, own=0.014)
    turn = f1.at(27.35)
    f2 = Feel(104, 44, [0, 4, 7.7, 12, 16, 20, 24, 28, 32], 403, start=turn, lean=0.016, wander=0.008, breath=0.02, own=0.0095)
    gtr, rhythm = Guitar(src, "green", 404, secs), Guitar(src, "black", 410, secs)
    vln, vla, vcl = Bows(src, "violin", 420), Bows(src, "viola", 430), Bows(src, "cello", 440)
    drums = Drums(src)
    tw = d["twang"]

    # The slow guitar. Each bar: (count, note, counts it rings, loudness, stroke, what the left hand does).
    slow = [
        [(0, "E2", 4, .62, "d", None), (1.5, "B2", 2.5, .5, "u", None), (2, "E3", 2.2, .56, "d", None), (3, "F#3", .22, .5, "d", None), (3.2, "G3", .9, .5, "h", None)],
        [(0, "E2", 4, .7, "d", None), (1.5, "B2", 2.4, .52, "d", None), (2.05, "E3", 2, .56, "u", None), (3.5, "D3", .5, .46, "d", None)],
        [(0, "C2+", 4, .68, "d", "slide2"), (1.5, "G2", 2.5, .5, "u", None), (2, "E3", 2, .6, "d", None), (3, "B3", 1.2, .56, "d", "bend")],
        [(0, "A2", 4, .7, "d", None), (1.5, "E3", 2.5, .52, "u", None), (2, "A3", 1, .56, "d", None), (2.5, "B3", .3, .5, "h", None), (2.78, "C4", 1.4, .56, "d", None)],
        [(0, "E2", 4, .72, "d", None), (1.5, "B2", 2.5, .5, "d", None), (2, "E3", 2, .56, "u", None), (3, "B3", 1.3, .55, "d", "slide3")],
        [(0, "G2", 4, .66, "d", "slide2"), (1.5, "D3", 2.5, .48, "u", None), (2, "G3", 1.6, .54, "d", None), (3.1, "B3", .5, .44, "u", None), (3.6, "A3", .5, .4, "h", None)],
        [(0, "A2", 3.4, .68, "d", None), (1.5, "E3", 2.2, .5, "d", None), (2, "A3", 1.4, .58, "u", None)]]
    q = 60 / 66
    for t0, t1, dep in ((f1.at(3.3), f1.at(4.3), 0.16), (f1.at(8.9), f1.at(9.9), 0.2), (f1.at(11.1), f1.at(12), 0.14), (f1.at(15.2), f1.at(16), 0.2), (f1.at(18.4), f1.at(20), 0.16)):
        gtr.lean_on_arm(t0, t1, dep, rng.uniform(4.3, 5.2))
    gtr.lean_on_arm(f1.at(26.0), turn - 0.05, 0.22, 4.6, dip=0.9)
    for b, bar in enumerate(slow):
        for c, n, k, v, how, hand in bar:
            n = m("C3") if n == "C2+" else m(n)
            ln = int(k * q * SR)
            pit = {"slide2": lambda: slide(ln, -2, 0.10), "slide3": lambda: slide(ln, -3, 0.16), "bend": lambda: slide(ln, -1, 0.21, frets=False) + 0.05 * np.sin(np.arange(ln) / SR * 33) * np.clip(np.arange(ln) / SR - 0.35, 0, 1)}.get(hand)
            t = f1.at(b * 4 + c, "gtr", late=0.012 if c == 0 else 0)
            gtr.strike(tw, t, n, k * q, f1.force(b * 4 + c, v, "gtr"), how, pit() if pit else None, let=0.35 if k > 1 else 0.05)
    # The second guitar rolls a chord now and then, each string in its own time.
    for beat, ns, v in ((8.5, ("E3", "G3", "C4", "E4"), .42), (12.5, ("E3", "A3", "C4", "E4"), .44), (16.5, ("E3", "G3", "B3", "E4"), .36), (20.5, ("D3", "G3", "B3", "G4"), .46), (24.5, ("E3", "A3", "C4", "E4"), .5)):
        rhythm.strum(d["roll"], f1.at(beat, "roll"), ns, 3 * q, f1.force(beat, v, "roll"), spread=rng.uniform(0.16, 0.26), let=0.7)
    # Violins and cellos breathe with the tune: they come from nothing, lean into the top note and go.
    B = lambda x: f1.at(x)
    for x0, x1, vn, vc, up in ((8, 12, "G4", "C3", .45), (12, 16.2, "A4", "A2", .5), (16.2, 20, "G4", "E3", .32), (20, 24, "G4", "G2", .5), (24, 27.3, "E4", "A2", .75)):
        L = B(x1) - B(x0)
        vln.held(d["high"], B(x0), vn, L, [(0, .12), (.55 * L, up), (L, up * .45)], bow=2.3, rise=0.5 if x0 == 8 else 0.12)
        vla.held(d["mid"], B(x0) + .03, m(vn) - (3 if vn != "A4" else 5), L, [(0, .12), (.6 * L, up * .9), (L, up * .4)], bow=2.6, rise=0.5 if x0 == 8 else 0.14)
        vcl.held(d["low"], B(x0) + .02, vc, L, [(0, .25), (.5 * L, up), (L, up * .5)], bow=2.4, rise=0.25)
    # A shake of all the bows that grows into the canter.
    L = turn - B(24.6)
    for g, bus, n in ((vln, "high", "A4"), (vla, "mid", "E4"), (vcl, "low", "A3")):
        g.held(d[bus], B(24.6), n, L, [(0, .15), (L * .6, .4), (L, 1.0)], bow=3, shake=True, rise=0.6, fall=0.08)
    who = Whistler(src, 450)
    tune = lined(f1, TALLAS_CALM[:10], 4, SLURS_CALM, "lead", arc=0.3)
    who.line(d["lead"], tune)
    Blown(src, "harmonica", 455).line(d["harmonica"], lined(f1, TALLAS_ANSWER, 4, SLURS_ANSWER, "harp"), scoop=0.9, over=0.09)
    for beat, n, v in ((0, "E3", .5), (16, "E3", .55), (24, "A3", .5)):
        hall.bell.play(d["bell"], B(beat) + rng.uniform(0, .02), n, 5, v, release=1.8)
    for beat, v in ((0, .4), (12, .42), (16, .5), (20, .45), (24, .55)):
        hall.big.hit(d["drum"], B(beat) + rng.normal(0, .006), v)
    for i in range(21):
        hall.shaker.hit(d["rattle"], B(18.3) + i * 0.056 + rng.normal(0, .005), .7 * np.sin(np.pi * (i + 1) / 22) + .1, pan=.45 - .04 * i)

    # The canter, twelve counts to a bar, three to a beat.
    e, T = 60 / 104 / 3, lambda b, c=0.0, who=None: f2.at(b * 4 + c / 3, who)
    roots = ["A", "A", "C", "G", "A", "D", "A", "C", "G", "A", "A"]
    low = {"A": "A2", "C": "C3", "G": "G2", "D": "D3"}
    chord = {"A": ("A3", "C4", "E4", "A4"), "C": ("G3", "C4", "E4", "G4"), "G": ("G3", "B3", "D4", "G4"), "D": ("A3", "D4", "A4", "D5")}
    end = 10
    for b, root in enumerate(roots[:end]):
        r0, grow = m(low[root]), min(0.12, 0.02 * b)
        # The gallop: a full stroke, then the palm comes down and the pick goes down and up. A run or a slide joins the bars.
        riff = ((0, 0, "d", .78), (2, 0, "M", .56), (3, 0, "m", .68), (5, 0, "M", .54), (6, -2 if root == "A" else 7, "d", .74), (8, 0, "M", .54), (9, 0, "m", .68), (10, 0, "M", .5), (11, 3 if root == "A" else 2 if root == "G" else 0, "u", .6))
        other = ((0, 0, "d", .78), (2, 0, "M", .56), (3, 3, "d", .66), (5, 5, "h", .6), (6, 3, "d", .74), (8, 0, "M", .54), (9, 0, "m", .68), (10, 0, "M", .5), (11, -2, "u", .56))
        part = other if root == "A" and b in (1, 6) else riff
        for i, (c, s, how, v) in enumerate(part):
            beat = b * 4 + c / 3
            until = part[i + 1][0] if i + 1 < len(part) else 12
            t = f2.at(beat, "gtr", late=(0.006 if how in "Mu" else 0))
            k = f2.at(b * 4 + until / 3) - t
            pit = slide(int(k * SR), -2, 0.075) if how == "d" and c in (0, 6) and b in (2, 3, 5, 7, 9) else None
            gtr.strike(tw, t, r0 + s, k * (0.96 if how in "du" else 0.9), f2.force(beat, v + grow * .6, "gtr", arc=.08, spread=.045), how, pit, let=0.05)
        # The black guitar chops on the weak beats, down, then a light up stroke.
        if True:
            for c, v, up in ((3, .55, False), (5, .36, True), (9, .58, False), (11, .38, True)):
                beat = b * 4 + c / 3
                rhythm.strum(d["roll"], f2.at(beat, "chop"), chord[root][:3 + (b > 5)], rng.uniform(.10, .16) if not up else .12, f2.force(beat, v + grow, "chop"), up, spread=0.022, let=0.06)
        for beat in range(4):
            c, soft = beat * 3, .8 if b == 0 else 1
            drums.hooves(d["hoof"], T(b, c, "h1"), .72 * soft * rng.normal(1, .06), -.25)
            drums.hooves(d["hoof"], T(b, c + 2, "h1"), .5 * soft * rng.normal(1, .08), .25)
            drums.snare.hit(d["snare"], T(b, c, "sn"), f2.force(b * 4 + beat, (.62 if beat % 2 else .42) * soft + grow, "sn"))
            drums.snare.hit(d["snare"], T(b, c + 2, "sn"), f2.force(b * 4 + beat, .32 * soft + grow, "sn"))
            if b > 1:
                drums.snare.hit(d["snare"], T(b, c + 1, "sn"), .2 + grow)
        hall.thump.hit(d["drum"], T(b, 0, "bd"), .62 + grow)
        hall.thump.hit(d["drum"], T(b, 6, "bd"), .5 + grow)
        for c, n, v in ((0, r0 - 0, .62), (6, r0 + 7, .54), (11, r0 + 5, .4)):
            hall.pizz.play(d["bass"], T(b, c, "bs"), n, (5.4 if c < 11 else 1) * e, f2.force(b * 4 + c / 3, v, "bs"), release=.14)
        # Low strings ride along in short strokes, down on the beat and up on the skip.
        if b >= 5:
            for c in (0, 2, 3, 5, 6, 8, 9, 11):
                beat = b * 4 + c / 3
                vcl.short(d["low"], f2.at(beat, "vc"), r0 + (0 if c < 6 or root != "A" else -2 if c == 6 else 0), f2.force(beat, (.78 if c % 3 == 0 else .52), "vc"))
                vla.short(d["mid"], f2.at(beat, "va"), r0 + 12 + (7 if root != "D" else 5), f2.force(beat, (.7 if c % 3 == 0 else .46), "va"))
            t0, L = T(b), T(b + 1) - T(b)
            vln.held(d["high"], t0, m(chord[root][-1]) + (12 if b > 7 else 0), L - .02, [(0, .35), (.7 * L, .6 + grow), (L, .5)], bow=1.6, rise=.07, fall=.12)
    ride = lined(f2, TALLAS_RIDE_A, 12, SLURS_A, "oca", per=1 / 3, hold=.93, first=-0)
    Blown(src, "ocarina", 460).line(d["ocarina"], ride)
    top = [(t, k, p + 12, v * .9, s) for t, k, p, v, s in ride[10:]]
    who.line(d["whistle"], top)
    horn = lined(f2, [(b - 2, *x) for b, *x in TALLAS_RIDE_B], 12, SLURS_B, "tpt", per=1 / 3, hold=.9, arc=.32)
    Blown(src, "trumpet", 470).line(d["trumpet"], horn, scoop=.35, over=.035)
    for t, n, v in ((turn, "A3", .55), (T(6), "A3", .6), (T(8), "G3", .5), (T(end), "A3", .75)):
        hall.bell.play(d["bell"], t, n, 4, v, release=1.6)
    for b, c, v in ((3, 6, .6), (5, 6, .75), (9, 6, .85)):
        hall.whip.hit(d["whip"], T(b, c), v)
    hall.swell.hit(d["swell"], T(6) - 4.0, .8)
    # Over the hill: one chord let ring, the arm goes down and comes back.
    t = T(end)
    gtr.lean_on_arm(t + .55, t + 3.6, .24, 4.4, dip=.8)
    gtr.strum(tw, t, ("A2", "E3", "A3", "C4", "E4", "A4"), 3.6, .85, spread=.12, let=1.4)
    rhythm.strum(d["roll"], t + .02, ("A3", "C4", "E4", "A4"), 3, .5, spread=.09, let=1.2)
    hall.big.hit(d["drum"], t, .75)
    hall.pizz.play(d["bass"], t, "A2", 2.6, .7, release=1)
    for g, bus, n in ((vln, "high", "E5"), (vla, "mid", "C4"), (vcl, "low", "A2")):
        g.held(d[bus], t, n, 2.2, [(0, .8), (.5, .6), (2.2, .15)], bow=2.4, fall=1.2)
    wind(d["wind"], secs, 480)
    room = dsp.space(2.6, 481, 230, 5200, early=.3)
    x = d.mix({"lead": (0, .05, .34, far(.41, .3, .12)), "whistle": (-1.5, -.1, .3, far(.29, .2)), "ocarina": (2.5, .12, .22, far(.29, .2)), "trumpet": (2.5, -.05, .24, far(.29, .2)),
               "harmonica": (-1, .3, .3, far(.41, .26)), "twang": (-2.5, -.33, .12, lambda x: amp(x, 2.6, 5.1, .16, .3, 482)), "roll": (-8.5, .45, .14, lambda x: amp(x, 1.5, wet=.18)),
               "high": (-9, -.3, .3, None), "mid": (-10.5, .2, .26, None), "low": (-8, .28, .2, None), "bass": (-8.5, 0, .04, None), "bell": (-10.5, -.15, .4, None), "drum": (-7, 0, .2, None),
               "hoof": (-11, 0, .12, None), "snare": (-10, .12, .12, None), "whip": (-13, .3, .35, None), "rattle": (-17, .5, .15, None), "swell": (-17, 0, .1, None), "wind": (-26, 0, 0, None)}, room, "lead")
    a.stems, a.dry, a.log = d.stems, d, gtr.log
    return finish(x, t + 5.2, .1, 2.9, 36, 1.5)


# --- B: hardly any strings ---------------------------------------------------------------------------------

def b(src):
    """The same two tunes with nobody strumming. A whistle over wind, a harmonica that answers, then hooves come near, a
    lone trumpet, ocarina and whistle together, and the hooves go. The guitar plays seven low notes in all."""
    secs, d, hall, rng = 60, Stage(60), Hall(src), np.random.default_rng(501)
    f1 = Feel(70, 36, [0, 4, 10, 16, 20, 28], 502, start=0.3, lean=0.045, wander=0.018, breath=0.12, own=0.013)
    turn = f1.at(33.2)
    f2 = Feel(104, 56, [0, 8, 12, 16, 20, 23, 28, 32, 40], 503, start=turn, lean=0.02, wander=0.010, breath=0.04, own=0.007)
    T = lambda x, c=0.0, who=None: f2.at(x * 4 + c / 3, who)
    gtr, drums, who = Guitar(src, "green", 504, secs), Drums(src), Whistler(src, 505)
    tpt, oca, harp = Blown(src, "trumpet", 506), Blown(src, "ocarina", 507), Blown(src, "harmonica", 508)
    who.line(d["lead"], lined(f1, TALLAS_CALM[:10], 4, SLURS_CALM, "lead", arc=.3))
    who.line(d["lead"], lined(f1, TALLAS_CALM[10:15], 4, {1, 2, 4}, "lead", arc=.3))
    harp.line(d["harmonica"], lined(f1, TALLAS_ANSWER, 4, SLURS_ANSWER, "harp"), scoop=.9, over=.09)
    # One low guitar note where a phrase lands, bent up into place, and the arm lets it sway.
    for t, n, v, k in ((f1.at(2), "E2", .66, 5), (f1.at(12.02), "A2", .56, 4.5), (f1.at(20.02), "G2", .56, 4), (f1.at(28.02), "A2", .64, 4), (T(2), "A2", .74, 2.6), (T(6), "A2", .74, 2.6), (T(10), "A2", .8, 4.5)):
        gtr.lean_on_arm(t + .5, t + k, .16, rng.uniform(4.2, 5))
        gtr.strike(d["twang"], t + rng.normal(0, .012), n, k, v, "d", slide(int(.2 * SR), -1, .13, frets=False), let=.9)
    for t, n, v in ((f1.at(0), "E3", .62), (f1.at(16), "E3", .58), (f1.at(28), "C3", .55), (T(2), "A3", .65), (T(4), "G3", .5), (T(6), "A3", .6), (T(10), "A3", .72)):
        hall.bell.play(d["bell"], t + rng.uniform(0, .02), n, 5.5, v, release=2)
    for t, v in ((f1.at(0), .42), (f1.at(16), .5), (f1.at(20), .4), (f1.at(28), .55)):
        hall.big.hit(d["drum"], t + .01, v)
    for start, n, v in ((f1.at(7.6), 15, .5), (f1.at(18.2), 23, .75), (f1.at(26.4), 12, .5)):
        for i in range(n):
            hall.shaker.hit(d["rattle"], start + i * .055 + rng.normal(0, .005), v * np.sin(np.pi * (i + 1) / (n + 1)) + .1, pan=.5 - .04 * i)
    # Iron: a step, a step, a step.
    for beat, v in ((1.0, .34), (2.9, .3), (22.9, .32), (24.8, .36), (26.7, .4)):
        hall.anvil.hit(d["iron"], f1.at(beat), v)
    hall.whip.hit(d["whip"], f1.at(32.0), .7)
    # Hooves come from far off, carry two tunes and go away over the hill.
    for x in range(12):
        near = np.interp(x, [0, 2, 9.5, 11.6], [.76, 1, 1, .32])
        for beat in range(4):
            c = beat * 3
            if x == 11 and beat > 1:
                continue
            drums.hooves(d["hoof"], T(x, c, "h"), .74 * near * rng.normal(1, .06), -.25)
            drums.hooves(d["hoof"], T(x, c + 1, "h"), .3 * near * rng.normal(1, .1), .1)
            drums.hooves(d["hoof"], T(x, c + 2, "h"), .54 * near * rng.normal(1, .08), .25)
            if 2 <= x < 10:
                on = beat % 2 == 1
                if on or x in (5, 9):
                    drums.snare.hit(d["snare"], T(x, c, "s"), f2.force(x * 4 + beat, .56 if on else .34, "s"))
                if on or x >= 6:
                    drums.snare.hit(d["snare"], T(x, c + 2, "s"), f2.force(x * 4 + beat, .3, "s"))
        if 2 <= x < 10:
            hall.thump.hit(d["drum"], T(x, 0, "b"), .66)
            if x % 2:
                hall.thump.hit(d["drum"], T(x, 8, "b"), .46)
    for x, c, v in ((3, 6, .7), (5, 6, .85), (9, 6, .8)):
        hall.whip.hit(d["whip"], T(x, c), v)
    for x, c in ((1, 9), (3, 9), (7, 9)):
        hall.anvil.hit(d["iron"], T(x, c), .5)
    horn = lined(f2, [(x - 6, *q) for x, *q in TALLAS_RIDE_B], 12, SLURS_B, "tpt", per=1 / 3, hold=.9, arc=.32)
    tpt.line(d["trumpet"], horn, scoop=.4, over=.04)
    ride = lined(f2, [(x + 4, *q) for x, *q in TALLAS_RIDE_A], 12, SLURS_A, "oca", per=1 / 3, hold=.92, arc=.28)
    oca.line(d["ocarina"], ride)
    who.line(d["whistle"], [(t + rng.normal(0, .008), k, p + 12, v, s) for t, k, p, v, s in ride[7:]])
    wind(d["wind"], secs, 510)
    t = T(10)
    hall.big.hit(d["drum"], t, .6)
    room = dsp.space(3.4, 511, 220, 5200, early=.35)
    hills = far(.43, .34, .15, .06)
    x = d.mix({"lead": (0, .04, .36, hills), "whistle": (-1.5, -.12, .3, hills), "ocarina": (-.5, .15, .26, hills), "trumpet": (.5, -.08, .3, hills), "harmonica": (-1, .28, .34, hills),
               "twang": (-4, -.3, .16, lambda x: amp(x, 2.2, 4.9, .2, .4, 512)), "bell": (-7.5, -.2, .42, None), "drum": (-5.5, 0, .24, None), "hoof": (-8, 0, .16, None), "snare": (-9.5, .1, .14, None),
               "whip": (-10, .35, .45, far(.36, .3)), "iron": (-15, .4, .45, None), "rattle": (-15, .5, .15, None), "wind": (-20, 0, 0, None)}, room, "lead")
    b.stems, b.dry = d.stems, d
    return finish(x, t + 5.4, .1, 3.0, 36)


# --- C: real players ---------------------------------------------------------------------------------------

# Where each stroke of the second guitar lies in its recording, in seconds. The player's own pace: 148 to 155 beats a
# minute from one bar to the next. Everything we add to that part is set to these times and not to a clock.
STROKES = [
         16.91, 17.09, 17.29, 17.47, 17.67, 17.87, 18.06, 18.26, 18.46, 18.65, 18.85, 19.04, 19.24, 19.44, 19.64, 19.86,
         20.06, 20.27, 20.48, 20.68, 20.89, 21.09, 21.30, 21.50, 21.71, 21.90, 22.09, 22.28, 22.48, 22.68, 22.88, 23.08,
         23.28, 23.50, 23.72, 23.92, 24.13, 24.34, 24.54, 24.74, 24.95, 25.14, 25.34, 25.53, 25.72, 25.92, 26.12, 26.33,
         26.54, 26.73, 26.93, 27.12, 27.32, 27.52, 27.72, 27.93, 28.14, 28.34, 28.53, 28.72, 28.92, 29.11, 29.31, 29.53,
         29.74, 29.93, 30.13, 30.32, 30.52, 30.72, 30.93, 31.14, 31.34, 31.53, 31.73, 31.92, 32.12, 32.33, 32.53, 32.74,
         32.96, 33.16, 33.36, 33.56, 33.75, 33.96, 34.16, 34.37, 34.57, 34.76, 34.96, 35.14, 35.33, 35.54, 35.73, 35.95,
         36.16, 36.36, 36.56, 36.75, 36.95, 37.16, 37.36, 37.57, 37.77, 37.96, 38.16, 38.35, 38.54, 38.74,]


def cut(x, a, b, semis, head=.01, tail=.1):
    """A stretch of a recording, played slower or faster so that it lands `semis` away. Nothing else is done to its time."""
    y = x[int(a * SR):int(b * SR)]
    r = 2 ** (semis / 12)
    return dsp.fade(np.stack([dsp.resample(y[:, c], r) for c in (0, 1)], 1), head, tail)


def c(src):
    """E minor. A harmonica alone, then a guitarist's slow riff, four times and never twice alike. Our whistle tune calls
    in the gaps he leaves. Then his ride, at a pace where three strokes fill one beat of the slow part, with a trumpet solo
    over it, whole."""
    secs, d, hall, rng = 58, Stage(58), Hall(src), np.random.default_rng(601)
    one = {k: dsp.load(src.freesound(k), 2) for k in ("slowhand", "rider", "trumpeter", "harpist")}
    level = lambda y: y * .1 / np.sqrt(np.mean(y ** 2))
    t0, s2 = 5.2, 2 ** (.23 / 12)            # the second guitar lies a little sharp, so it plays a hair slower
    slow = lambda s: t0 + s - .35            # seconds in the recording -> seconds in the piece
    t1 = slow(20.50)
    ride = lambda s: t1 + (s - 16.904) * s2
    d["slow"].add(level(cut(one["slowhand"], .35, 20.46, 0, .02, .3)), t0)
    whole = level(cut(one["rider"], 16.885, 45.0, -.23, .006, 1.2))
    k = int((40.0 - 16.885) * s2 * SR)                              # his last stroke comes 2.5 s late; we bring it nearer, in the ring of the chord
    d["ride"].add(dsp.fade(whole[:k], 0, .5), ride(16.885))
    d["ride"].add(dsp.fade(whole[int((42.50 - 16.885) * s2 * SR):], .02, 1.2), ride(39.90))
    last = ride(39.98)
    d["harmonica"].add(level(cut(one["harpist"], 0, 5.95, -.03, .02, .15)), .35)
    d["harmonica"].add(level(cut(one["harpist"], 7.70, 13.0, -.03, .03, .4)) * .85, slow(10.808) - .15)
    d["trumpet"].add(level(cut(one["trumpeter"], 53.46, 67.80, -.97, .02, .35)), ride(22.681) - .06)

    # The whistle: a tune of ours in the long notes of the riff. Counted in eighths of his bar, from his own first strokes.
    first = [slow(s) for s in (1.075, 5.907, 10.808, 15.642, 20.50)]
    at = lambda bar, x: first[bar] + (first[bar + 1] - first[bar]) * x / 8
    call = []
    for bar, x, n, p, v, s in ((0, 1.0, .5, "G5", .62, 0), (0, 1.5, 1.9, "B5", .8, 1), (0, 3.6, .4, "A5", .7, 0), (0, 4.0, .5, "G5", .7, 1), (0, 4.5, 2.1, "E5", .66, 1),
                               (1, .8, .5, "D6", .8, 0), (1, 1.3, 2.0, "E6", .95, 1), (1, 3.5, .5, "D6", .84, 0), (1, 4.0, .5, "B5", .8, 1), (1, 4.5, 1.8, "A5", .76, 1),
                               (3, .5, 1.4, "E6", .92, 0), (3, 1.9, .5, "G6", 1.0, 1), (3, 2.4, 1.5, "D6", .9, 1), (3, 4.4, .5, "B5", .8, 0), (3, 4.9, .5, "A5", .78, 1), (3, 5.4, .6, "G5", .74, 1), (3, 6.0, 2.1, "E5", .7, 1)):
        t = at(bar, x) + rng.normal(0, .014)
        call.append([t, at(bar, x + n) - at(bar, x), p, v, bool(s)])
    for i, q in enumerate(call[:-1]):
        if call[i + 1][4]:
            q[1] = call[i + 1][0] - q[0]
    Whistler(src, 602).line(d["lead"], call)

    # What we set around them.
    vla, vcl = Bows(src, "viola", 610), Bows(src, "cello", 620)
    drums = Drums(src)
    for t, n, v in ((.3, "E3", .5), (first[0], "E3", .55), (first[2], "C3", .5), (t1, "E3", .6), (ride(22.681), "G3", .5), (ride(35.539), "G3", .5), (last, "E3", .7)):
        hall.bell.play(d["bell"], t, n, 5, v, release=1.8)
    for t, v in ((first[0], .4), (first[1], .42), (first[2], .48), (first[3], .5), (at(3, 4), .4)):
        hall.big.hit(d["drum"], t, v)
    for i in range(19):
        hall.shaker.hit(d["rattle"], at(1, 6.3) + i * .056 + rng.normal(0, .005), .7 * np.sin(np.pi * (i + 1) / 20) + .1, pan=.45 - .04 * i)
    for bar, n, up in ((2, "E3", .35), (3, "E3", .5)):
        k = first[bar + 1] - first[bar]
        vcl.held(d["low"], first[bar], n, k, [(0, .1), (.6 * k, up), (k, up * .6)], bow=2.4, rise=.5)
        vla.held(d["mid"], first[bar] + .05, "B3", k, [(0, .1), (.6 * k, up), (k, up * .6)], bow=2.4, rise=.5)
    beat = [ride(s) for s in STROKES]
    for i, t in enumerate(beat[:-1]):
        k = (i - 13) % 16                       # his bar turns on a chord of G, first at stroke 13
        far_off = np.interp(i, [0, 14, 60, 109], [.55, .85, 1, 1])
        if k % 4 != 1:
            drums.hooves(d["hoof"], t + rng.normal(0, .005), {0: .72, 2: .44, 3: .56}[k % 4] * far_off * rng.normal(1, .06), -.25 if k % 4 == 0 else .25)
        if i > 12:
            v = {4: .66, 12: .66, 7: .34, 15: .4, 14: .28}.get(k, .2 if k % 4 == 3 else 0)
            if v:
                drums.snare.hit(d["snare"], t + rng.normal(0, .005), v * rng.normal(1, .07) * (.8 if i < 29 else 1))
            if k in (0, 8) or (k == 11 and i > 60):
                hall.thump.hit(d["drum"], t + rng.normal(0, .004), {0: .72, 8: .56, 11: .44}[k])
    for i, v in ((21, .6), (53, .7), (101, .85)):
        hall.whip.hit(d["whip"], beat[i], v)
    turns = [ride(s) for s in (22.681, 25.914, 29.111, 32.332, 35.539, 38.739)]
    for i, (n, o) in enumerate((("E3", "B3"), ("E3", "G3"), ("A2", "C4"), ("C3", "G3"), ("E3", "B3"))):
        k = turns[i + 1] - turns[i]
        up = .4 + .1 * i
        vcl.held(d["low"], turns[i], n, k, [(0, up * .6), (.6 * k, up), (k, up * .8)], bow=1.9, rise=.12, fall=.2)
        vla.held(d["mid"], turns[i] + .02, o, k, [(0, up * .6), (.6 * k, up), (k, up * .8)], bow=2.1, rise=.14, fall=.2)
    hall.swell.hit(d["swell"], turns[-1] - 4.0, .7)
    hall.big.hit(d["drum"], turns[-1], .7)
    hall.big.hit(d["drum"], last, .6)
    wind(d["wind"], secs, 630)
    room = dsp.space(2.6, 631, 220, 5200, early=.3)
    x = d.mix({"lead": (0, .05, .32, far(.41, .3, .12)), "harmonica": (-1.5, .3, .26, far(.41, .26)), "trumpet": (2.8, -.05, .28, far(.4, .26, .1)),
               "slow": (-2, -.3, .14, lambda x: dsp.echo(dsp.shelf(dsp.bell(x, 260, -3, .7), 1100, 9), spring(1.8), .3)), "ride": (-3.8, -.3, .1, lambda x: dsp.shelf(dsp.bell(x, 200, -3, .7), 1800, 2)),
               "low": (-10, .3, .2, None), "mid": (-10, .15, .26, None), "bell": (-10, -.15, .4, None), "drum": (-6.5, 0, .18, None), "hoof": (-10, .05, .12, None), "snare": (-9.5, .12, .12, None),
               "whip": (-13, .35, .4, None), "rattle": (-17, .5, .15, None), "swell": (-17, 0, .1, None), "wind": (-25, 0, 0, None)}, room, "lead")
    c.stems, c.dry = d.stems, d
    return finish(x, last + 4.0, .1, 3.2, 36, 1.0)


SCORE = "The tunes are our own, written in scripts/audio/lands.py and options_tallas.py"
WHISTLE = "The whistle is made of single notes of three people whistling, joined into our tune"
DID = {"a": f"{SCORE}. Single recorded notes, several for each note, brought in tune, joined, bent, mixed and given an echo. {WHISTLE}. The wind and the guitar amplifier are made in code.",
       "b": f"{SCORE}. Single recorded notes brought in tune, joined, mixed and given an echo. {WHISTLE}. The wind and the guitar amplifier are made in code.",
       "c": f"Whole phrases of four players, cut out, the trumpet and the second guitar tuned by playing them 5.8 and 1.3 percent slower, mixed and given an echo. {SCORE}: the whistle tune, the drums and the low strings are added. {WHISTLE}. The wind is made in code."}
