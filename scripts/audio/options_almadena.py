"""Three versions of the music of Almadena for Eric's listening page (#403), second round. After the first he said: "There is no
consistent beat with any of the options. Don't increase the tempo later, just keep it chill for the whole song."

    a   the melodies he has heard, on a guitar and a Persian dulcimer, 74 beats a minute
    b   one guitar and a reed flute over a frame drum, 72 beats a minute
    c   a recorded guitarist who played to a steady beat, 66 beats a minute, with real strokes of the dulcimer and the flute

All three count four from the first beat to the last, on one grid (`Beat`) that nothing bends. The game plays none of them.
docs/audio/options-almadena.md says how each was made and what was measured. Nobody who works on this can hear it."""
import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d

import dsp
import lands
import sources
from dsp import SR
from lands import ALMADENA_CALM, ALMADENA_DULCIMER, ALMADENA_RIDE, ALMADENA_TREMOLO, HIJAZ
from music import m

# Read on Dec 28, 2026. Each page says Creative Commons 0 1.0. What each page says of the player is in docs/audio/options-almadena.md.
sources.FREESOUND |= {
    "spanishy": {"id": 404952, "user": 3480533, "by": "TheScriabin", "title": "Spanishy Guitar Thing.wav", "made": "the author improvising over a two chord accompaniment on a guitar"},
    "neyhome": {"id": 440815, "user": 9068944, "by": "avnonsen", "title": "ney-1.wav", "made": "a ney, the reed flute of Persia and Turkey, recorded at home"},
    "santur1": {"id": 258090, "user": 252156, "by": "nsmusic", "title": "Santur Phrase I", "made": "a short phrase on a Persian santur with damped strings"},
    "santur2": {"id": 258079, "user": 252156, "by": "nsmusic", "title": "Santur Phrase II", "made": "a short phrase on a Persian santur"},
}

HOW = {
    "a": "The tunes you know at one slow, even walk. Guitar first, then a Persian dulcimer answers. Can you tap along from start to end?",
    "b": "Only one guitar and a reed flute, taking turns over a soft frame drum. The same slow beat all the way, and more air between notes.",
    "c": "A real guitarist who played to a steady beat: soft chopped chords and a tune, the slowest of the three. Real dulcimer and flute answer.",
}
DID = {
    "a": "Melodies from scripts/audio/lands.py, set to one steady beat and performed by scripts/audio/options_almadena.py: up to five recordings for each guitar note taken in turn, slurs, slides "
         "and rolled chords; single strokes cut out of the santur phrases and retuned; the ring of open strings, the finger noise and the echo are made in code.",
    "b": "Original score for one guitar and a frame drum in scripts/audio/options_almadena.py; phrases of the ney recording retuned note by note by up to two half steps, moved onto the beat, its breath turned down; "
         "the ring of open strings, the finger noise and the echo are made in code.",
    "c": "The guitarist's recording cut between the strokes and set from 60 to 66 beats a minute by shortening the ring before the next stroke, not retuned, bars repeated and reordered; a line "
         "for single santur strokes and a phrase of the ney moved onto the beat, its breath turned down, by scripts/audio/options_almadena.py; drums and plucked bass added; the echo is made in code.",
}


# --- time ------------------------------------------------------------------------------------------------

class Beat:
    """The one grid that every player stands on. The tempo never changes. Counts are quarter notes, four to a bar."""

    def __init__(self, bpm, start=0.12):
        self.q, self.start = 60 / bpm, start

    def __call__(self, u):
        return self.start + u * self.q


class Off:
    """How far one player stands from the shared beat, in seconds. The hand wanders by a few thousandths and comes back, and
    never past two and a half sizes; `behind` is a habit."""

    def __init__(self, rng, size, behind=0.0, hold=0.55):
        self.rng, self.size, self.behind, self.hold, self.x = rng, size, behind, hold, 0.0

    def __call__(self):
        self.x = self.hold * self.x + np.sqrt(1 - self.hold ** 2) * self.rng.normal(0, self.size)
        return self.behind + float(np.clip(self.x, -2.5 * self.size, 2.5 * self.size))


def arc(x, deep=0.08):
    """How a phrase breathes: x runs from 0 to 1, and the loudness rises past the middle and sinks."""
    return deep * float(np.interp(x, [0, 0.55, 1], [-0.6, 1.0, -1.1]))


# --- strings ---------------------------------------------------------------------------------------------

# Each finger has its own colour, plucking place, weight and softness (seconds until the string is let go).
FINGER = {"p": (0.62, 0.17, 1.12, 0.004), "i": (1.0, 0.115, 1.0, 0.0012), "m": (1.18, 0.10, 0.97, 0.001), "a": (0.88, 0.13, 0.86, 0.0016), "e": (1.3, 0.09, 0.78, 0.001)}


class Strings:
    """A plucked instrument with strings and hands. Notes are gathered first and sounded in `play`, because a string that is
    struck again must stop. Each note may use the recording of its own pitch and of those one or two half steps away, taken in
    turn, so no two strokes in a row are one recording. `lean` borrows higher recordings, for a larger and darker body;
    `pairs` doubles each string, as on an oud."""

    def __init__(self, hall, seed, open_=(40, 45, 50, 55, 59, 64), lean=0, pairs=False, level=0.09, colour=1.0):
        self.p, self.open, self.lean, self.pairs, self.level, self.colour = hall.nylon, open_, lean, pairs, level, colour
        self.rng, self.ev, self.used, self.at = np.random.default_rng(seed), [], {}, 0

    def string(self, note):
        """The highest string that can hold the note in or near the first position."""
        fits = [i for i, o in enumerate(self.open) if o <= note]
        return fits[-1] if fits else 0

    def pluck(self, t, note, dur, vel, finger="i", how="", string=None, bend=None, vib=None, release=0.12):
        """how: "" is struck. "hammer" and "pull" sound from the string that already rings. "slide" comes from two frets below."""
        note = m(note) if isinstance(note, str) else note
        s = self.string(note) if string is None else string
        self.ev.append({"t": t, "n": note, "d": dur, "v": float(np.clip(vel, 0.05, 1.1)), "f": finger, "how": how, "s": s, "bend": bend, "vib": vib, "r": release})

    def strum(self, t, notes, dur, vel, spread=0.03, down=True, finger="i", release=0.15, lift=0.0):
        """One stroke through several strings: each string has its own moment and force. `lift` makes the last strings louder."""
        ns = [m(n) if isinstance(n, str) else n for n in notes]
        low = max(0, 6 - len(ns)) if len(ns) < 6 else 0
        used, order = set(), []
        for n in ns:
            s = next((i for i, o in enumerate(self.open) if o <= n <= o + 7 and i not in used and i >= low - 1), self.string(n))
            used.add(s)
            order.append((n, s))
        order = order if down else order[::-1]
        gap = self.rng.lognormal(0, 0.35, len(order))
        gap = np.concatenate([[0], np.cumsum(gap[1:] / max(gap[1:].sum(), 1e-9) * spread)])
        for i, (n, s) in enumerate(order):
            w = i / max(1, len(order) - 1)
            self.pluck(t + gap[i], n, dur, vel * (1 + lift * (w - 0.5)) + self.rng.normal(0, 0.035), finger, string=s, release=release)

    def take(self, want):
        """The recording longest unused among the nearest ones."""
        near = sorted((abs(n - want - self.lean), n) for n in self.p.notes)
        pool = [n for d, n in near if d <= max(2, near[0][0])][:5]
        last = self.used.setdefault(want, [])
        fresh = [n for n in pool if n not in last[-min(3, len(pool) - 1):]] or pool
        n = fresh[int(self.rng.integers(len(fresh)))]
        last.append(n)
        return n

    def sound(self, e, stop):
        """One note, from its stroke to its end or to the next stroke on its string."""
        rng, (cut, place, weight, soft) = self.rng, FINGER[e["f"]]
        near = self.take(e["n"])
        x = self.p.sample(f := self.p.notes[near][sorted(self.p.notes[near])[0]][0], near)
        slur = e["how"] in ("hammer", "pull")
        dur, rel = e["d"], e["r"]
        if stop is not None and stop < dur + rel:           # a finger lands on the string just before it is struck again
            rel = 0.012 + 0.008 * rng.random()
            dur = max(0.02, min(dur, stop - rel + 0.003))
        n = int((dur + rel) * SR)
        at = np.arange(n) / SR
        semis = np.full(n, e["n"] - near + rng.normal(0, 0.025) - self.p.off[f]) + (0.10 * e["v"] ** 2 * np.exp(-at / 0.05) if not slur else 0)
        if e["bend"]:
            semis += np.interp(at, *zip(*e["bend"]))
        if e["vib"]:
            hz, deep, late = e["vib"]
            semis += deep * np.clip((at - 0.12) / late, 0, 1) ** 1.5 * np.sin(2 * np.pi * np.cumsum(hz * (1 + 0.06 * np.sin(2.1 * at + near))) / SR)
        pos = 2 * SR * ({"hammer": 0.034, "pull": 0.012}.get(e["how"], 0.0)) + 2 * np.cumsum(2 ** (semis / 12))
        pos = pos[pos < len(x) - 2]
        i = pos.astype(int)
        w = (pos - i)[:, None]
        y = x[i] * (1 - w) + x[i + 1] * w
        v = e["v"] * weight
        # Where along the string the finger strikes takes some overtones away. No two strokes strike the same place.
        lag = max(1, int(SR / (440 * 2 ** ((e["n"] - 69) / 12)) * place * np.exp(rng.normal(0, 0.12))))
        deep = 0.2 if slur else float(np.clip(0.36 + 0.35 * (v - 0.6) + rng.normal(0, 0.07), 0.08, 0.7))
        z = y.copy()
        z[lag:] -= deep * y[:-lag]
        hz = 4200 * self.colour * 2 ** (3.0 * (v - 0.5)) * cut * np.exp(rng.normal(0, 0.11)) * (0.55 if e["how"] == "hammer" else 0.85 if slur else 1)
        z = dsp.filt(z / (1 - 0.45 * deep), "lowpass", float(np.clip(hz, 500, 16000)), 1)
        if not slur and e["f"] != "p":                      # the nail: a very short scratch before the string is free
            k = int(0.006 * SR)
            z[:k] += (0.02 * v * dsp.filt(rng.standard_normal(k), "highpass", 2500, 1) * np.hanning(k))[:len(z)][:, None]
        gain = v ** 1.5 * np.exp(rng.normal(0, 0.13)) * (0.72 if e["how"] == "hammer" else 0.8 if slur else 1)
        return dsp.fade(z * gain, 0.006 if slur else soft * (0.7 + 0.6 * rng.random()), rel)

    def play(self, bus, ring=0.0, slides=0.0):
        """Sounds all notes. `ring` is how strongly the open strings hum along, `slides` how loud a hand is that moves on the low strings."""
        self.ev.sort(key=lambda e: e["t"])
        nxt, stops = {}, [None] * len(self.ev)
        for i in range(len(self.ev) - 1, -1, -1):
            e = self.ev[i]
            stops[i] = None if e["s"] not in nxt else nxt[e["s"]] - e["t"]
            nxt[e["s"]] = e["t"]
        dry, before = dsp.Bus(bus.n / SR), {}
        for e, stop in zip(self.ev, stops):
            if stop is not None and stop < 0.004:
                continue
            for k in range(2 if self.pairs else 1):         # the pick meets the second string of a pair a moment later
                dry.add(self.sound(e | ({"n": e["n"] + 0.05, "v": e["v"] * 0.86} if k else {}), stop), e["t"] + k * self.rng.uniform(0.004, 0.011))
            was = before.get(e["s"])
            if slides and e["s"] < 3 and was and 2 <= abs(was[0] - e["n"]) and 0.05 < e["t"] - was[1] < 1.6 and self.rng.random() < 0.6:
                n = int(self.rng.uniform(0.05, 0.1) * SR)
                q = dsp.filt(dsp.filt(self.rng.standard_normal(n), "highpass", 1400, 2), "lowpass", 4200, 2) * np.hanning(n)
                dry.add(q * slides * self.rng.uniform(0.4, 1), e["t"] - n / SR - 0.004)
            before[e["s"]] = (e["n"], e["t"])
        x = dry.b
        if ring:
            x = x + ring * hum(x, [o - self.lean for o in self.open])
        bus.b += x[:bus.n]
        self.ev = []


def hum(x, notes, seconds=3.4, seed=7):
    """The other strings of an instrument sounding along with the one that is struck. It is what fills a silence."""
    rng, n = np.random.default_rng(seed), int(seconds * SR)
    t = np.arange(n) / SR
    h = np.zeros((n, 2))
    for note in notes:
        f = 440 * 2 ** ((note - 69) / 12)
        for k in range(1, 9):
            pan = rng.uniform(0.25, 0.75)
            wave = np.sin(2 * np.pi * f * k * (1 + 0.0004 * k) * t + rng.uniform(0, 6.3)) * np.exp(-t * (0.9 + 0.5 * k)) / k ** 0.7
            h += wave[:, None] * np.array([np.cos(pan * np.pi / 2), np.sin(pan * np.pi / 2)])
    h *= np.clip(t / 0.03, 0, 1)[:, None]
    return signal.fftconvolve(x, h / np.sqrt((h ** 2).sum(0)), axes=0)[:len(x)]


def melody(g, rows, when, unit, scale, vel=0.0, deep=0.09, fast=False, off=None, up=0, legato=1.02):
    """A tune on the guitar. rows: (count, counts, note, loudness, how, place in the phrase from 0 to 1). A turn is one stroke and two slurs. A weak
    note a step away on the same string is often slurred from the one before it. Fingers take turns and are never alike."""
    rng, last, k = g.rng, None, 0
    for j, (u, n, p, v, how, x) in enumerate(rows):
        p = (m(p) if isinstance(p, str) else p) + up
        t = when(u) + (off() if off else 0)
        d = (when(u + n) - when(u)) * legato
        v = v + vel + arc(x, deep) + rng.normal(0, 0.06)
        k += 1
        f = "im"[k % 2] if rng.random() > 0.08 else "a"
        s = g.string(p)
        shake = (5.0 + rng.normal(0, 0.3), 0.13, 0.5) if d > 0.45 else None
        if how == "turn":
            a, b = (0.062, 0.066) if fast else (0.07, 0.07)
            a, b = a * rng.normal(1, 0.1), b * rng.normal(1, 0.1)
            upper = p + next(q for q in range(1, 4) if (p + q) % 12 in scale)
            g.pluck(t, p, a, v + 0.04, f, string=s)
            g.pluck(t + a, upper, b, v - 0.1, f, "hammer", string=s)
            g.pluck(t + a + b, p, d - a - b, v - 0.08, f, "pull", string=s, vib=shake, release=0.2)
        elif how == "slide":
            below = next(q for q in range(1, 4) if (p - q) % 12 in scale)
            a = 0.045 * rng.normal(1, 0.15)                 # struck on the beat, and the finger then slides up into the note
            g.pluck(t, p, d, v + 0.03, f, string=s, bend=[(0, -below), (a, -below), (a + 0.05, -0.12), (a + 0.1, 0), (99, 0)], vib=shake, release=0.2)
        else:
            step = last and last[1] == s and 0 < abs(p - last[0]) <= 3 and abs(t - last[2]) < 0.06
            weak = v < 0.8 + vel if fast else n <= 0.3
            slur = ("pull" if p < last[0] else "hammer") if step and weak and rng.random() < 0.72 else ""
            g.pluck(t, p, d, v + (0.05 if slur else 0), f, slur, string=s, vib=shake, release=0.16 if fast else 0.22)
        last = (p, s, t + d)



# --- the santur ------------------------------------------------------------------------------------------

# Strokes that stand free enough in the three recorded phrases: recording, second, note, seconds until the next stroke.
STROKES = (("santur2", 0.042, 60, 1.12), ("santur2", 1.180, 65, 1.15), ("santur2", 2.350, 60, 1.09), ("santur2", 3.461, 65, 0.25), ("santur2", 3.725, 67, 0.28), ("santur2", 4.016, 68, 0.55),
           ("santur2", 4.584, 63, 1.0), ("santur1", 0.855, 63, 0.53), ("santur1", 1.400, 61, 0.55), ("santur1", 1.961, 67, 0.62), ("santur1", 2.843, 65, 0.8))


class Santur:
    """Real strokes of the hammers on a Persian santur, by hand: the strong right hand and the lighter left in turn."""

    def __init__(self, src, seed):
        self.rng, self.takes, self.used, self.ev = np.random.default_rng(seed), [], {}, []
        sound = {k: dsp.load(src.freesound(k)) for k in ("santur1", "santur2")}
        for k, t, note, long in STROKES:
            y = sound[k][int((t - 0.012) * SR):int((t + long - 0.012) * SR)]
            i = int(np.argmax(np.abs(y[:int(0.06 * SR)]) > 0.35 * np.abs(y[:int(0.06 * SR)]).max()))
            y = y[max(0, i - 90):]
            y = dsp.filt(y, "highpass", 0.9 * 440 * 2 ** ((note - 69) / 12), 4)      # what the string before it still rings
            e = np.sqrt((y[:SR // 5] ** 2).mean())
            y = dsp.shelf(y, 1200, 7) if k == "santur1" else y              # its strings were damped, which made it dull
            self.takes.append((note, signal.resample_poly(dsp.fade(y * 0.1 / e, 0.0005, 0.2 * long), 2, 1)))

    def stroke(self, t, note, vel, hand=0):
        self.ev.append((t, m(note) if isinstance(note, str) else note, vel, hand))

    def roll(self, t, note, dur, vel, each=0.074):
        """A long note: the hammers take turns, softer and then louder, and lift off before the end."""
        rng, at, k = self.rng, 0.0, 0
        while at < dur - 0.05 or k == 0:
            x = at / dur
            self.stroke(t + at, note, vel if k == 0 else vel * (0.56 + 0.2 * np.sin(np.pi * x) - (0.09 if k % 2 else 0)) * rng.normal(1, 0.07), k % 2)
            at += each * (1.55 if k == 0 else 1 + 0.12 * np.cos(np.pi * x)) * rng.normal(1.06 if k % 2 else 0.94, 0.06)
            k += 1

    def play(self, bus, ring=0.14):
        self.ev.sort()
        nxt, rng = {}, self.rng
        for i in range(len(self.ev) - 1, -1, -1):
            t, note, v, hand = self.ev[i]
            self.ev[i] = (t, note, v, hand, nxt.get(note, 99) - t)
            nxt[note] = t
        dry = dsp.Bus(bus.n / SR)
        for t, note, v, hand, stop in self.ev:
            pool = sorted(range(len(self.takes)), key=lambda q: abs(self.takes[q][0] - note))
            near = [q for q in pool if abs(self.takes[q][0] - note) <= 3]
            pool = near if len(near) > 2 else pool[:3]
            last = self.used.setdefault(note, [])
            fresh = [q for q in pool if q not in last[-min(3, len(pool) - 1):]]
            q = fresh[int(rng.integers(len(fresh)))]
            last.append(q)
            base, x = self.takes[q]
            pos = np.arange(0, len(x) - 2, 2 * 2 ** ((note - base + rng.normal(0, 0.03)) / 12))
            y = np.interp(pos, np.arange(len(x)), x)
            if stop < len(y) / SR:
                y = y[:int((stop + 0.03) * SR)]
            y = dsp.filt(y, "lowpass", float(np.clip(9500 * 2 ** (2.6 * (v - 0.5)) * (0.8 if hand else 1) * np.exp(rng.normal(0, 0.12)), 900, 16000)), 1)
            pan = (0.12 if hand else -0.12) + (note - 65) * 0.02
            dry.add(dsp.fade(y, 0.0004, 0.03), t, v ** 1.5 * np.exp(rng.normal(0, 0.1)), pan)
        bus.b += dry.b + ring * hum(dry.b, [m(n) for n in ("A3", "D4", "E4", "F4", "G4", "A4", "D5", "E5")], 2.6, 9)
        self.ev = []


# --- the ney ---------------------------------------------------------------------------------------------

# Phrases of the ney player: (first second, last second, ((second, half steps to move from there on), ...)). His scale has a second and a third step between
# ours, so they are moved to B flat and C sharp. The slides between the notes, the breath and the time stay his.
NEY = {
    "call": (100.03, 113.05, ((0, 0.06), (105.93, -0.24), (106.32, 1.27), (110.16, -0.6), (110.93, 1.34), (112.86, 1.1))),
    "answer": (216.24, 220.55, ((0, -0.5), (217.34, -0.1), (217.75, -0.8), (218.45, -0.3), (218.79, -0.6), (218.94, -0.8), (219.42, 0.15))),
    "dance": (195.72, 204.55, ((0, 1.12), (196.48, 0), (197.1, -0.12), (197.77, 0.35), (197.98, -0.68), (198.72, 1.12), (199.54, -0.12), (200.12, -0.58), (200.5, 1.2), (200.96, -0.58), (201.29, -0.4),
              (201.71, -0.22), (202.01, -0.45), (202.32, -0.3), (202.74, -0.28), (203.1, 1.3), (203.4, -0.95), (203.53, -0.4), (203.95, -1.42))),
    "home": (221.24, 228.35, ((0, 1.1), (223.41, -0.5), (223.98, 0.06))),
}


def pitch(x, low, hop=512, n=2048):
    """The height of the tone in Hz, one value for each `hop` samples: the row of overtones that stands out most, on the smoothest path.
    `low` is a note just under the lowest one of the phrase, or a tone would now and then be taken for the one an octave below."""
    s = np.abs(signal.stft(x, SR, nperseg=n, noverlap=n - hop, nfft=4 * n)[2]) ** 0.5
    hz = 440 * 2 ** ((np.arange(low, 78, 0.25) - 69) / 12)
    at = lambda f: s[np.round(f * 4 * n / SR).astype(int)]
    score = sum((at(hz * k) - at(hz * (k - 0.5))) / k ** 0.5 for k in range(1, 6)).T
    score = score / np.maximum(np.abs(score).max(1, keepdims=True), 1e-9)
    step = 0.04 * np.minimum(np.abs(np.subtract.outer(np.arange(len(hz)), np.arange(len(hz)))), 30)
    best, back = score[0], []
    for row in score[1:]:
        t = best[None] - step
        back.append(t.argmax(1))
        best = row + t.max(1)
    path = [int(best.argmax())]
    for b in back[::-1]:
        path.append(int(b[path[-1]]))
    return hz[path[::-1]]


def tone_and_breath(x, starts, low):
    """Splits the ney into its tone, which is the overtones of the note and a narrow strip around each, and the breath between them.
    The breath is turned down by an amount that depends on the pitch and never on the loudness, so that it stays even: a little below
    1 kHz, by 34 dB above 3 kHz. More of it is let through in the first tenth of a second of each note (`starts`, seconds)."""
    n, hop = 2048, 512
    f, t, s = signal.stft(x, SR, nperseg=n, noverlap=n - hop)
    hz = pitch(x, low)[:s.shape[1]]
    hz = np.pad(hz, (0, s.shape[1] - len(hz)), "edge")
    k = np.maximum(1, np.round(f[:, None] / hz))
    away = np.abs(f[:, None] - k * hz)
    strip = np.clip((36 + 0.006 * k * hz + 30 - away) / 30, 0, 1)
    strip = strip * strip * (3 - 2 * strip) * (f[:, None] > 0.8 * hz) * np.interp(f, [0, 2000, 3000, 4500], [1, 1, 0.35, 0])[:, None]
    strip = strip * np.interp(k, [4, 6, 9], [1, 0.55, 0.25])                 # the higher overtones hardly stand out of the breath, so they go with it
    tone = signal.istft(s * strip, SR, nperseg=n, noverlap=n - hop)[1]
    less = 10 ** (np.interp(f, [0, 700, 1500, 3000, 22050], [-4, -6, -11, -34, -44]) / 20)
    onset = 10 ** (np.interp(f, [0, 1500, 3000, 6000, 22050], [-2, -4, -16, -30, -44]) / 20)
    near = sum(np.interp(t, [q - 0.06, q - 0.01, q + 0.05, q + 0.14], [0, 1, 1, 0]) for q in starts).clip(0, 1)
    breath = signal.istft(s * (1 - strip) * (less[:, None] * (1 - near) + onset[:, None] * near), SR, nperseg=n, noverlap=n - hop)[1]
    fit = lambda y: np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]
    return fit(tone), fit(breath)


def stretch(x, src, dst, hop=0.010, reach=0.007):
    """Moves the moments `src` of a sound to the moments `dst` (seconds) without changing its pitch. Small pieces are laid over
    each other where their waves fit best. The first 70 ms after each moment keep the player's own speed, so an attack is not
    touched: what grows or shrinks is the held part of the note."""
    keep = 0.07
    a, b = [], []
    for s0, s1, d0, d1 in zip(src, src[1:], dst, dst[1:]):
        k = min(keep, 0.4 * (s1 - s0), 0.4 * (d1 - d0))
        a += [s0, s0 + k]
        b += [d0, d0 + k]
    a, b, h, w = np.array(a + [src[-1]]), np.array(b + [dst[-1]]), int(hop * SR), int(4 * hop * SR)
    n = int(dst[-1] * SR)
    y, z, win, r, last = np.zeros(n + w), np.zeros(n + w), np.hanning(w), int(reach * SR), None
    x = np.pad(x, (w, 2 * w))
    for at in range(0, n, h):
        want = int(np.interp(at / SR, b, a) * SR) + w
        if last is not None and abs(last + h - want) > 2:
            tail = x[last + h:last + h + w]
            lo = max(0, want - r)
            near = np.correlate(x[lo:want + r + w], tail, "valid")
            power = np.convolve(x[lo:want + r + w] ** 2, np.ones(w), "valid")
            want = lo + int(np.argmax(near / np.sqrt(power + 1e-9)))
        elif last is not None:
            want = last + h
        y[at:at + w] += x[want:want + w] * win
        z[at:at + w] += win
        last = want
    return (y / np.maximum(z, 0.3))[w // 2:n]


def ney(src, name, marks, q, skip=None, end=None):
    """One phrase of the ney, in our key and on our beat. marks: (second of the recording at which a note begins, count of the piece);
    q is the length of a count. `skip` takes seconds (from, to) out of a held note. Gives the sound and the seconds from its start to
    the first mark. Its level is evened a little, or its low notes would drown."""
    a, b, moves = NEY[name]
    b = min(b, end or b)
    x = dsp.load(src.freesound("neyhome"))[int((a - 0.05) * SR):int((b + 0.05) * SR)]
    x = dsp.filt(x, "highpass", 170, 3)
    at = a - 0.05 + np.arange(len(x)) / SR
    steps = np.array([s for _, s in moves])[np.searchsorted([t for t, _ in moves], at, "right") - 1]
    k = int(0.07 * SR)
    steps = np.convolve(np.pad(steps, k, "edge"), np.hanning(k) / np.hanning(k).sum(), "same")[k:-k]
    two = signal.resample_poly(x, 2, 1)
    pos = np.cumsum(2 * 2 ** (steps / 12))
    pos = pos[pos < len(two) - 1]
    y = np.interp(pos, np.arange(len(two)), two)
    now = lambda t: float(np.searchsorted(pos, 2 * (t - a + 0.05) * SR)) / SR         # where a second of the recording is after the retuning
    first, u0 = marks[0]
    points = [0.0] + [now(t) for t, _ in marks] + [len(y) / SR]
    if skip:                                                # a long note loses its middle, joined where the wave fits
        i, j, w = int(now(skip[0]) * SR), int(now(skip[1]) * SR), int(0.12 * SR)
        fit = np.correlate(y[j - 600:j + 600 + w], y[i:i + w], "valid")
        j = j - 600 + int(np.argmax(fit))
        up = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, w))
        y = np.concatenate([y[:i], y[i:i + w] * (1 - up) + y[j:j + w] * up, y[j + w:]])
        points = [p if p * SR < i else p - (j - i) / SR for p in points]
    lead = points[1]
    goal = [0.0] + [lead + (u - u0) * q for _, u in marks]
    goal.append(goal[-1] + points[-1] - points[-2])
    ney.moved = [round((g1 - g0) / (p1 - p0), 2) for g0, g1, p0, p1 in zip(goal, goal[1:], points, points[1:])]
    y = stretch(y, points, goal)
    e = np.sqrt(signal.sosfiltfilt(signal.butter(1, 1.6, fs=SR, output="sos"), y ** 2).clip(1e-9))
    y = y * (np.median(e) / np.maximum(e, 0.25 * np.median(e))) ** 0.55
    tone, breath = tone_and_breath(y, goal[1:-1], {"call": 67, "dance": 67, "answer": 57.5, "home": 55.5}[name])
    y = dsp.fade(tone, min(0.25, 0.8 * lead), 0.5) + dsp.fade(breath, 0.32, 0.6)
    return dsp.rms_norm(y, 0.1), lead


# --- drums -----------------------------------------------------------------------------------------------

class Skin:
    """A drum with many recorded strokes, sorted from soft to loud. A stroke picks one near its force that was not just used, and
    differs a little in pitch and colour, as a hand never lands on the same spot."""

    def __init__(self, src, lib, files, seed, tune=0.0, cut=None, spread=0.25):
        self.rng, self.s, self.last, self.spread = np.random.default_rng(seed), [], [], spread
        for f in files:
            x = dsp.load(src.lib(lib, f), 2)
            a = np.abs(x).max(1)
            x = x[max(0, int(np.argmax(a > 0.05 * a.max())) - 50):][:int(2.5 * SR)]
            if tune:
                x = np.stack([dsp.resample(x[:, c], 2 ** (tune / 12)) for c in (0, 1)], 1)
            if cut:
                x = dsp.fade(x[:int(cut * SR)], 0, cut * 0.7)
            self.s.append(x / np.abs(x).max())

    def hit(self, bus, t, vel, pan=0.0):
        rng, n = self.rng, len(self.s)
        want = np.clip(vel, 0, 1) * (n - 1)
        q = sorted((q for q in range(n) if q not in self.last[-min(2, n - 1):]), key=lambda q: abs(q - want) + rng.uniform(0, 1.6))[0]
        self.last.append(q)
        r = 2 ** (rng.normal(0, self.spread) / 12)
        x = np.stack([dsp.resample(self.s[q][:, c], r) for c in (0, 1)], 1)
        x = dsp.filt(x, "lowpass", float(np.clip(9000 * 2 ** (2 * (vel - 0.5)) * np.exp(rng.normal(0, 0.15)), 1500, 17000)), 1)
        a = (pan + 1) * np.pi / 4
        bus.add(x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2), t, float(np.clip(vel + rng.normal(0, 0.03), 0.03, 1.1)) ** 1.6)


def skins(src, seed):
    drum, dar = "Membranophones/Struck Membranophones/Frame Drum/", "samples/Darbuka/"
    return {
        "frame": Skin(src, "vcsl", [drum + f"HDrumL_{f}_Sum.wav" for f in ("Hand_rr1", "Hit_v2_rr1", "Hit_v2_rr2", "Hit_v3_rr1", "Hit_v3_rr2")], seed, -1),
        "rim": Skin(src, "vcsl", [drum + f"HDrumS_{f}_Sum.wav" for f in ("Hand_v1_rr1", "HitMuted_v2_rr1", "HitMuted_v2_rr2", "Hit_v2_rr1", "Hit_v2_rr2", "HitMuted_v3_rr1", "Hit_v3_rr1", "Hit_v3_rr2")], seed + 1, 0, 0.5),
        "tak": Skin(src, "world", [dar + f"tak_02_{i:02d}.flac" for i in (4, 5, 7, 2, 1, 3, 6)], seed + 3),
    }


def walk(k, d, T, bars, off, loud=0.0):
    """The frame drum, the same in every bar: low on one, a softer low on three, the edge of the drum on two and four, and
    one finger before the next bar. It starts in the first bar and only stops at the end."""
    for b in range(bars):
        for c, who, v, pan in ((0, "frame", 0.56, 0), (1, "rim", 0.40, 0.2), (2, "frame", 0.46, 0), (3, "rim", 0.42, 0.2), (3.5, "tak", 0.22, 0.3)):
            k[who].hit(d["drum" if who == "frame" else "tak"], T(b * 4 + c) + off(), v + loud, pan)


ROOM = lambda x: dsp.shelf(dsp.bell(dsp.bell(x, 210, -3, 0.8), 2600, 3.5, 0.8), 3500, 4)      # the body of a flamenco guitar is dry and bright
CLEAR = lambda x: dsp.shelf(dsp.bell(ROOM(x), 350, -3, 0.6), 750, 5)      # a phone gives little below 500 Hz, where these tunes have their root
CH = {"A": ("A2", "E3", "A3", "C#4", "E4"), "B": ("A#2", "F3", "A#3", "D4", "F4"), "C": ("C3", "G3", "C4", "E4", "G4"), "D": ("D3", "A3", "D4", "F4", "A4")}


def phrase(rows, first, last, per):
    """Rows of a score in lands.py as (count, counts, note, loudness, how, place in the phrase)."""
    pick = [r for r in rows if first <= r[0] * per + r[1] < last]
    return [(r[0] * per + r[1], r[2], r[3], r[4], r[5] if len(r) > 5 else "", (r[0] * per + r[1] - first) / (last - first)) for r in pick]


def slow(first, at):
    """Two rounds of the quick tune, which counts twelve, sung over four bars of four: each round takes eight beats."""
    beat = lambda c: float(np.interp(c, [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 12], [0, 1, 1.5, 2, 3.5, 4, 5, 5.5, 6, 7, 8]))
    out = []
    for u, n, p, v, how, x in phrase(ALMADENA_RIDE, first * 12, first * 12 + 24, 12):
        r, c = divmod(u - first * 12, 12)
        out.append((at + 8 * r + beat(c), beat(c + n) - beat(c), p, v - 0.1, how, (x * 2) % 1))
    return out


def at_(rows, by):
    return [(u + by, *r) for u, *r in rows]


# --- A: the known tunes, one steady walk -----------------------------------------------------------------

def a(src):
    """74 beats a minute, 18 bars of four. The guitar's calm tune, the held tune on the santur, a bar of only the groove, the quick tune
    at half its old speed, the santur once more, and the last phrase of the calm tune."""
    hall, d, rng, T = lands.Hall(src), lands.Stage(64), np.random.default_rng(403), Beat(74)
    k = skins(src, 410)
    gtr, back, san = Strings(hall, 42), Strings(hall, 43), Santur(src, 44)
    chords = "AAAB" "ADCB" "AACC" "BAAA" "AA"
    # The foundation: one plucked string on every half beat, the same figure in each bar, a chord rolled gently into every other one.
    thumb = Off(rng, 0.003)
    for b, name in enumerate(chords):
        ns = CH[name]
        for i, j in enumerate((0, 2, 3, 2, 1, 2, 4 if b % 2 else 3, 2)):
            t, v = T(b * 4 + i / 2) + thumb(), 0.62 if i == 0 else 0.55 if i == 4 else 0.45
            if i == 0 and b % 2 == 0:
                back.strum(t - 0.008, ns[:4], 1.6, 0.6, spread=0.03, finger="p", release=0.4, lift=-0.1)
            else:
                back.pluck(t, ns[j], 1.3 if i in (0, 4) else 0.8, v + arc(i / 7, 0.03) + rng.normal(0, 0.035), "p" if i % 4 == 0 else "im"[i % 2], release=0.3)
        for c, n, v in ((0, ns[0], 0.62), (2, ns[0] if b % 2 else ns[1], 0.5)):
            hall.pizz.play(d["bass"], T(b * 4 + c) + thumb(), n, 1.1, v + rng.normal(0, 0.03), release=0.4)
    walk(k, d, T, 18, Off(rng, 0.0025))
    # The tunes.
    lead, right = Off(rng, 0.005, -0.003), Off(rng, 0.005, 0.004)      # a guitar note takes a few thousandths longer to open than a hammer stroke
    melody(gtr, at_(phrase(ALMADENA_CALM, 0, 7.05, 4), 4), T, 1, HIJAZ, off=lead)
    melody(gtr, at_(phrase(ALMADENA_CALM, 8, 16, 4), 4), T, 1, HIJAZ, off=lead)
    melody(gtr, slow(4, 40), T, 1, HIJAZ, vel=0.0, off=lead)
    melody(gtr, at_(phrase(ALMADENA_CALM, 12, 16, 4), 52), T, 1, HIJAZ, off=lead)
    held = [(b * 4 + c + 4, n, p, 0.66, ((b - 4) * 4 + c) / 16) for b, c, n, p in ALMADENA_TREMOLO]
    again = [(b * 4 + c + 24, n, p, v - 0.08, ((b - 8) * 4 + c) / 8) for b, c, n, p, v in ALMADENA_DULCIMER]
    for u, n, p, v, x in held + again:                      # an octave lower than before, where the real strokes were recorded
        t = T(u) + right()
        san.stroke(t, m(p) - 12, v + arc(x, 0.06) + rng.normal(0, 0.04), int(2 * u) % 2)
        if n >= 1:                                          # the left hand lets a long note bounce once, on the half beat
            san.stroke(T(u + 0.5) + right(), m(p) - 12, 0.6 * v + rng.normal(0, 0.04), 1)
    for b, root in enumerate(chords):
        hall.cello.play(d["low"], T(b * 4) - 0.1, CH[root][0], 4 * T.q + 0.1, 0.42, end=0.42, attack=0.3, release=0.35)
    gtr.play(d["lead"], ring=0.05, slides=0.01)
    back.play(d["guitar"], ring=0.045, slides=0.01)
    san.play(d["santur"], ring=0.1)
    x = d.mix({"lead": (0, -0.08, 0.11, CLEAR), "guitar": (-5.5, 0.22, 0.09, CLEAR), "santur": (-1, 0.35, 0.14, lambda x: dsp.shelf(dsp.bell(x, 330, -3, 0.6), 800, 5)), "bass": (-13, 0, 0.03, None),
               "low": (-18, -0.15, 0.2, None), "drum": (-15, 0, 0.1, None), "tak": (-15, 0.2, 0.1, None)}, dsp.space(1.9, 46, 200, 5400, early=0.4), "lead")
    a.stems = d.stems
    return lands.finish(x, T(72) + 0.1, 0.03, 2.0, 36, 5)


# --- B: fewer strings ----------------------------------------------------------------------------------------

def b(src):
    """72 beats a minute, 18 bars of four. One guitar, single notes, with a low string that walks under everything. The ney takes every other turn."""
    hall, d, rng, T = lands.Hall(src), lands.Stage(66), np.random.default_rng(505), Beat(72)
    k, g, back = skins(src, 520), Strings(hall, 52), Strings(hall, 53)
    # The same guitar's thumb: root on one, the fifth on the half beat after two, the octave on three, the fifth on four.
    roots, thumb = "AAAB" "BAAA" "ABAA" "AABB" "AA", Off(rng, 0.003)
    for b_, name in enumerate(roots):
        r, f, o = CH[name][:3]
        for c, n, v, long in ((0, r, 0.62, 2.4), (1.5, f, 0.42, 1.0), (2, o, 0.5, 1.4), (3, f, 0.44, 1.0)):
            back.pluck(T(b_ * 4 + c) + thumb(), n, long, v + rng.normal(0, 0.035), "p", release=0.5)
    walk(k, d, T, 18, Off(rng, 0.0025))
    lead = Off(rng, 0.006, 0.004)
    melody(g, slow(2, 4), T, 1, HIJAZ, off=lead)
    melody(g, at_(phrase(ALMADENA_CALM, 8, 16, 4), 28), T, 1, HIJAZ, off=lead)
    melody(g, [r for r in slow(3, 56) if r[0] < 64], T, 1, HIJAZ, vel=-0.02, off=lead)
    for i, (u, n, v) in enumerate(((34, "E4", 0.55), (35, "D4", 0.48), (54, "E4", 0.5), (55, "C#4", 0.46), (69, "C#4", 0.42), (70, "A#3", 0.44), (71, "A3", 0.4))):
        g.pluck(T(u) + lead(), n, 1.0, v + rng.normal(0, 0.04), "im"[i % 2], release=0.4)
    b.moved = {}
    for name, u, marks, cut, end in (("call", 20, ((100.44, 0), (105.96, 3.5), (106.36, 4), (110.13, 8.5), (110.90, 9.5)), (101.9, 104.35), None),
                                     ("dance", 44, ((196.0, -0.5), (197.11, 1), (197.98, 2), (198.72, 3), (199.56, 4), (202.05, 7), (202.80, 8), (203.96, 9.5)), None, None),
                                     ("home", 64, ((221.53, 0), (223.99, 3)), None, None)):
        y, before = ney(src, name, marks, T.q, cut, end)
        b.moved[name] = ney.moved
        d["ney"].add(y, T(u + marks[0][1]) - before + 0.012, {"call": 0.9, "dance": 1.0, "home": 0.95}[name])
    g.play(d["lead"], ring=0.13, slides=0.01)
    back.play(d["guitar"], ring=0.1, slides=0.01)
    thin = lambda x: dsp.shelf(dsp.bell(dsp.bell(ROOM(x), 115, -7, 0.55), 350, -3, 0.6), 650, 5.5)       # a bare low string would bury the rest on a phone
    x = d.mix({"lead": (0, -0.12, 0.15, thin), "guitar": (-7.5, 0.05, 0.12, thin), "ney": (-1.5, 0.25, 0.26, lambda x: dsp.shelf(x, 5000, -3)), "drum": (-14, 0, 0.14, None), "tak": (-14, 0.25, 0.12, None)},
              dsp.space(2.4, 54, 190, 5000, early=0.35), "lead")
    b.stems = d.stems
    return lands.finish(x, T(72) + 0.1, 0.03, 2.0, 44, 6)


# --- C: a real player ----------------------------------------------------------------------------------------

# The guitarist played to a steady beat: 66 strums, one every half second. Here is when each really fell, measured, and the
# notes of the tune that fell between them. An even row of bars of eight strums: E, F, E, C, E, F, E, F, and the last E.
STRUMS = (0.107, 0.649, 1.157, 1.665, 2.101, 2.605, 3.110, 3.615, 4.120, 4.631, 5.068, 5.585, 6.091, 6.624, 7.087, 7.570, 8.086, 8.606, 9.092, 9.585, 10.107, 10.606, 11.088, 11.616, 12.120, 12.625, 13.108, 13.598, 14.112, 14.590,
          15.116, 15.620, 16.097, 16.640, 17.109, 17.604, 18.111, 18.577, 19.120, 19.583, 20.059, 20.609, 21.088, 21.594, 22.096, 22.604, 23.079, 23.580, 24.090, 24.651, 25.060, 25.634, 26.133, 26.646, 27.091, 27.638, 28.164,
          28.658, 29.122, 29.640, 30.137, 30.617, 31.135, 31.598, 32.107, 32.613)
BETWEEN = (3.466, 3.802, 4.423, 4.778, 6.763, 6.920, 8.446, 12.006, 14.362, 14.843, 15.482, 15.795, 16.446, 21.873, 22.367, 22.866, 26.355, 26.848, 27.400, 27.812, 30.383, 30.859)
BARE_E, BARE_F = ((18, 19, 20, 21, 22, 35, 36, 37), (0, 1, 2, 19, 20, 21, 35, 22)), (11, 12, 13, 41, 42, 43, 58, 59)       # strums with no tune over them


def played(x, bars, T, keep=0.25):
    """The recorded guitar on our beat. It is cut just before each stroke, where the last one has died down, and each piece begins on its
    half beat, give or take a quarter of what the player was off. At 66 the next stroke only comes sooner, so hardly any sound is stretched."""
    played.drawn = []
    out, xf = np.zeros(int((T(4 * len(bars)) + 6) * SR)), int(0.006 * SR)
    order = [s for bar in bars for s in bar]
    for i, s in enumerate(order):
        t, on = STRUMS[s], i + 1 < len(order)
        off = np.clip(t - (0.1041 + 0.49993 * s), -0.03, 0.03)
        at, step = T(i / 2) + keep * off, T.q / 2
        nxt = STRUMS[s + 1] if s + 1 < len(STRUMS) else len(x) / SR
        real = on and order[i + 1] == s + 1
        inside = [q for q in BETWEEN if t + 0.05 < q < nxt - 0.05 and real]
        marks, wide = [t, *inside, nxt], (nxt - t)
        for j, q in enumerate(marks[:-1]):
            where = at + (q - t) / wide * step
            until = T((i + 1) / 2) + 0.012 if j == len(marks) - 2 else at + (marks[j + 1] - t) / wide * step
            long = until - where if on else len(x) / SR - q
            i0 = int((q - 0.012) * SR)
            y, have = x[max(0, i0):i0 + int(long * SR) + xf], marks[j + 1] - q
            if on and long > have - 0.002:                  # an early stroke: its ring is drawn out by a few hundredths
                played.drawn.append(round(long / have, 2))
                y = stretch(x[max(0, i0):i0 + int(have * SR)], (0, have), (0, long + xf / SR))
            y = dsp.fade(y.copy(), 0.004, 0.006 if on else 0.5)
            k = int((where - 0.012) * SR)
            out[k:k + len(y)] += y[:len(out) - k]
    return out


def tame(x, over=9.0, hard=0.7):
    """Some notes of the tune are plucked very hard. What stands more than `over` dB above the usual level is brought closer to it, and let
    go again over a tenth of a second."""
    peak = maximum_filter1d(np.abs(x), int(0.006 * SR))
    k = np.exp(-1 / (0.1 * SR))
    env = np.maximum(signal.lfilter([1 - k], [1, -k], peak), peak)
    limit = np.sqrt((x ** 2).mean()) * 10 ** (over / 20)
    gain = np.minimum(1, (limit / np.maximum(env, 1e-9)) ** hard)
    return x * np.convolve(gain, np.hanning(265) / np.hanning(265).sum(), "same")


def c(src):
    """66 beats a minute, 16 bars of four, in E. The guitarist plays five bars, the santur answers over two bars of bare chords, the guitarist goes on for
    three, santur and ney take three, and the guitarist closes."""
    hall, d, rng, T = lands.Hall(src), lands.Stage(68), np.random.default_rng(606), Beat(66)
    k = skins(src, 620)
    x = dsp.load(src.freesound("spanishy"))
    bar = lambda i: tuple(range(8 * i, 8 * i + 8))
    order = [bar(0), bar(1), bar(2), bar(3), bar(4), *BARE_E, bar(5), bar(6), bar(7), BARE_E[0], BARE_F, BARE_E[1], bar(4), bar(7)]
    order.append((64,))                                     # the last chord rings
    d["lead"].add(tame(dsp.filt(played(x, order, T), "highpass", 70, 2)), 0)
    walk(k, d, T, 16, Off(rng, 0.0025), 0.02)
    low = Off(rng, 0.003)
    for b_, r in enumerate(("E2", "F2", "E2", "C3", "E2", "E2", "E2", "F2", "E2", "F2", "E2", "F2", "E2", "E2", "F2", "E2")):
        for u, v in ((0, 0.62), (2, 0.5)):
            hall.pizz.play(d["bass"], T(b_ * 4 + u) + low(), r, 1.3, v + rng.normal(0, 0.03), release=0.5)
    san, hand = Santur(src, 64), Off(rng, 0.005, 0.003)
    line = ((20, 1.5, "A4", 0.68), (21.5, 0.5, "B4", 0.55), (22, 1, "A4", 0.62), (23, 1, "G#4", 0.6), (24, 1.5, "F4", 0.68), (25.5, 0.5, "G#4", 0.54), (26, 1, "F4", 0.6), (27, 1, "E4", 0.62),
            (40, 1.5, "G#4", 0.68), (41.5, 0.5, "A4", 0.54), (42, 1, "G#4", 0.62), (43, 1, "E4", 0.58))
    for u, n, p, v in line:
        san.stroke(T(u) + hand(), p, v + rng.normal(0, 0.04), int(2 * u) % 2)
        if n >= 1:
            san.stroke(T(u + 0.5) + hand(), p, 0.58 * v + rng.normal(0, 0.04), 1)
    san.play(d["santur"], ring=0.1)
    y, before = ney(src, "answer", ((216.83, 0), (217.75, 1), (218.96, 2.5), (219.43, 3)), T.q)
    c.moved = ney.moved, played.drawn
    d["ney"].add(y, T(45) - before + 0.012)
    x = d.mix({"lead": (0, -0.05, 0.09, lambda x: dsp.shelf(dsp.bell(x, 180, -3, 0.7), 2500, 3)), "santur": (-2, 0.4, 0.16, None), "ney": (-4, 0.25, 0.28, lambda x: dsp.shelf(x, 5000, -3)), "bass": (-13, 0, 0.03, None),
               "drum": (-15, 0, 0.14, None), "tak": (-15, 0.25, 0.12, None)}, dsp.space(2.1, 64, 200, 5000, early=0.35), "lead")
    c.stems = d.stems
    return lands.finish(x, T(64) + 0.1, 0.03, 2.0, 36, 3)
