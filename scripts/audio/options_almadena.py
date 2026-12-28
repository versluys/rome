"""Three versions of the music of Almadena for Eric's listening page (#403). He found the strings "too robotic".

    a   the melodies he has heard, played anew: several recordings per note, two hands, phrasing
    b   one guitar with long silences, a reed flute, a frame drum and a darbuka
    c   a person's own recorded playing, with the other instruments fitted around it

The game plays none of them. docs/audio/options-almadena.md says how each was made and what was measured. Nobody who
works on this can hear it."""
import numpy as np
from scipy import signal

import dsp
import lands
import sources
from dsp import SR
from lands import ALMADENA_CALM, ALMADENA_DULCIMER, ALMADENA_RIDE, ALMADENA_SEQUENCE, ALMADENA_TREMOLO, HIJAZ
from music import m

# Read on Dec 28, 2026. Each page says Creative Commons 0 1.0. What each page says of the player is in docs/audio/options-almadena.md.
sources.FREESOUND |= {
    "flamenco": {"id": 847641, "user": 6031697, "by": "yunclas", "title": "Spanish guitar for middle east people", "made": "a flamenco guitar, recorded with a Zoom H1, one of many guitar improvisations by the author"},
    "neyhome": {"id": 440815, "user": 9068944, "by": "avnonsen", "title": "ney-1.wav", "made": "a ney, the reed flute of Persia and Turkey, recorded at home"},
    "santur1": {"id": 258090, "user": 252156, "by": "nsmusic", "title": "Santur Phrase I", "made": "a short phrase on a Persian santur with damped strings"},
    "santur2": {"id": 258079, "user": 252156, "by": "nsmusic", "title": "Santur Phrase II", "made": "a short phrase on a Persian santur"},
    "santur3": {"id": 256998, "user": 252156, "by": "nsmusic", "title": "Santur Phrase III", "made": "a short phrase on the author's Persian santur"},
}

HOW = {
    "a": "The tunes you know, played anew: chords fan out, notes slide, no two strokes alike, a real Persian dulcimer. Do you hear a hand?",
    "b": "One lone guitar that is left to ring. A breathy reed flute answers it, over hand drums. Hear the space between the notes.",
    "c": "A real guitarist's own recording: whole phrases in his own time. Real Persian dulcimer and reed flute answer; our drums follow him.",
}
DID = {
    "a": "Original score from scripts/audio/lands.py, performed anew by scripts/audio/options_almadena.py: up to five recordings for each guitar note taken in turn, slurs, slides, rolled "
         "chords and tremolo with uneven fingers; single strokes cut out of the santur phrases and retuned; the ring of open strings, the finger noise and the echo are made in code.",
    "b": "Original score for one guitar and drums in scripts/audio/options_almadena.py; phrases cut from the ney recording and retuned note by note by up to two half steps; the ring of open "
         "strings, the finger noise and the echo are made in code.",
    "c": "Whole phrases cut from the guitarist's recording, kept in his order and time, played a half step higher and 6 percent faster; whole santur phrases two half steps lower in their own "
         "time; ney phrases retuned; drums and a held low string laid on his beats by scripts/audio/options_almadena.py; the echo is made in code.",
}


# --- time ------------------------------------------------------------------------------------------------

class Flow:
    """Where each count falls. The tempo leans forward into a phrase and settles at its end, wanders a little, and waits
    for a breath before some counts, and every player follows it. parts: (counts, seconds a count at the start, at the
    end). phrases: (first count, last count, how deep). breaths: (count, seconds)."""

    def __init__(self, parts, phrases, breaths, seed, start=0.3, wander=0.04):
        rng, k = np.random.default_rng(seed), 48
        base = np.concatenate([np.linspace(a, b, int(n * k), endpoint=False) for n, a, b in parts])
        u = np.arange(len(base)) / k
        for a, b, deep in phrases:
            i = (u >= a) & (u < b)
            base[i] *= 1 + deep * np.interp((u[i] - a) / (b - a), [0, 0.2, 0.6, 0.85, 1], [0.3, -0.1, -0.45, 0.1, 1.0])
        slow = signal.sosfiltfilt(signal.butter(1, 0.12, fs=k, output="sos"), rng.standard_normal(len(base) + 4 * k))[2 * k:-2 * k]
        base *= 1 + wander * slow / slow.std()
        self.u, self.t = np.append(u, len(base) / k), start + np.concatenate([[0], np.cumsum(base) / k])
        self.breaths = breaths

    def __call__(self, u):
        return float(np.interp(u, self.u, self.t)) + sum(s for at, s in self.breaths if u >= at - 1e-6)


class Off:
    """How far one player stands from the shared beat. He drifts, and comes back; `behind` is his habit."""

    def __init__(self, rng, size, behind=0.0, hold=0.55):
        self.rng, self.size, self.behind, self.hold, self.x = rng, size, behind, hold, 0.0

    def __call__(self):
        self.x = self.hold * self.x + np.sqrt(1 - self.hold ** 2) * self.rng.normal(0, self.size)
        return self.behind + self.x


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

    def fan(self, t, notes, dur, vel, quick=0.062, release=0.12):
        """A rasgueado: little, ring and middle finger open one after another over the high strings, and the forefinger lands on t
        through all of them. Each stroke rolls, and they come closer together."""
        at = t - quick * (3.2 + self.rng.normal(0, 0.12))
        for k, f in enumerate("eam"):
            self.strum(at, notes[max(0, len(notes) - 4 + (k == 0)):], 0.09, vel * (0.5 + 0.11 * k) + self.rng.normal(0, 0.03), spread=0.016 + 0.004 * self.rng.random(), finger=f, release=0.03, lift=0.2)
            at += quick * (1.12 - 0.07 * k) * self.rng.normal(1, 0.06)
        self.strum(t, notes, dur, vel, spread=0.021 + 0.006 * self.rng.random(), finger="i", release=release, lift=0.16)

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
            a, b = (0.062, 0.066) if fast else (0.085, 0.078)
            a, b = a * rng.normal(1, 0.1), b * rng.normal(1, 0.1)
            upper = p + next(q for q in range(1, 4) if (p + q) % 12 in scale)
            g.pluck(t, p, a, v + 0.04, f, string=s)
            g.pluck(t + a, upper, b, v - 0.04, f, "hammer", string=s)
            g.pluck(t + a + b, p, d - a - b, v - 0.01, f, "pull", string=s, vib=shake, release=0.2)
        elif how == "slide":
            below = next(q for q in range(1, 4) if (p - q) % 12 in scale)
            a = 0.03 if fast else 0.055
            g.pluck(t - a, p, d + a, v + 0.03, f, string=s, bend=[(0, -below), (a, -below), (a + 0.045 * rng.normal(1, 0.12), -0.12), (a + 0.09, 0), (99, 0)], vib=shake, release=0.2)
        else:
            step = last and last[1] == s and 0 < abs(p - last[0]) <= 3 and abs(t - last[2]) < 0.06
            weak = v < 0.8 + vel if fast else n <= 0.3
            slur = ("pull" if p < last[0] else "hammer") if step and weak and rng.random() < 0.72 else ""
            g.pluck(t, p, d, v + (0.05 if slur else 0), f, slur, string=s, vib=shake, release=0.16 if fast else 0.22)
        last = (p, s, t + d)


def run(g, t, notes, each, vel, swell=0.0):
    """A quick run. Two or three notes are slurred from one stroke, the hand hurries through the middle and lands."""
    rng, last = g.rng, None
    for i, p in enumerate(notes):
        p, x = m(p), i / max(1, len(notes) - 1)
        s = g.string(p)
        slur = ("pull" if p < last[0] else "hammer") if last and last[1] == s and i % 3 and 0 < abs(p - last[0]) <= 3 else ""
        d = each * float(np.interp(x, [0, 0.3, 0.7, 1], [1.18, 0.95, 0.9, 1.22])) * rng.normal(1, 0.055)
        g.pluck(t, p, d * 1.03, vel + swell * x + 0.07 * (i % 6 == 0) + rng.normal(0, 0.035), "im"[i % 2], slur, string=s, release=0.08)
        last, t = (p, s), t + d
    return t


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
            pool = [q for q in pool if abs(self.takes[q][0] - note) <= 3] or pool[:3]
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
    "answer": (216.24, 220.55, ((0, 0.44), (217.34, -0.1), (217.75, 0.12), (218.45, -1.82), (218.94, 0.2), (219.42, 0.12))),
    "dance": (195.72, 204.55, ((0, 1.12), (196.48, 0), (197.1, -0.12), (197.77, 0.35), (197.98, -0.68), (198.72, 1.12), (199.54, -0.12), (200.12, -0.58), (200.5, 1.2), (200.96, -0.58), (201.29, -0.4),
              (201.71, -0.22), (202.01, -0.45), (202.32, -0.3), (202.74, -0.28), (203.1, 1.3), (203.4, -0.95), (203.53, -0.4), (203.95, -1.42))),
    "home": (221.24, 228.35, ((0, 1.1), (223.41, -0.5), (223.98, 0.06))),
}


def quiet(x, keep=0.3):
    """Turns down the steady hiss of the home recording, never by more than about 10 dB, and leaves the tones and the changes in the breath."""
    n = 2048
    s = signal.stft(x, SR, nperseg=n, noverlap=n - 512)[2]
    p = np.abs(s) ** 2
    floor = signal.medfilt(np.percentile(p, 25, 1), 61)[:, None]        # across the spectrum, so that a held tone does not count as hiss
    g = np.clip(1 - 1.6 * floor / np.maximum(signal.lfilter([0.3], [1, -0.7], p), 1e-15), keep ** 2, 1) ** 0.5
    return signal.istft(s * g, SR, nperseg=n, noverlap=n - 512)[1][:len(x)]


def ney(src, name, up=0.0):
    """One phrase of the ney, in our key. Its level is evened a little, or its low notes would drown."""
    a, b, moves = NEY[name]
    x = dsp.load(src.freesound("neyhome"))[int((a - 0.05) * SR):int((b + 0.05) * SR)]
    x = dsp.filt(x, "highpass", 170, 3)
    at = a - 0.05 + np.arange(len(x)) / SR
    steps = np.array([s for _, s in moves])[np.searchsorted([t for t, _ in moves], at, "right") - 1] + up
    x = quiet(x)
    k = int(0.07 * SR)
    steps = np.convolve(np.pad(steps, k, "edge"), np.hanning(k) / np.hanning(k).sum(), "same")[k:-k]
    two = signal.resample_poly(x, 2, 1)
    pos = np.cumsum(2 * 2 ** (steps / 12))
    y = np.interp(pos[pos < len(two) - 1], np.arange(len(two)), two)
    e = np.sqrt(signal.sosfiltfilt(signal.butter(1, 1.6, fs=SR, output="sos"), y ** 2).clip(1e-9))
    y = y * (np.median(e) / np.maximum(e, 0.25 * np.median(e))) ** 0.55
    return dsp.fade(dsp.rms_norm(y, 0.1), 0.3, 0.4)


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
        "dum": Skin(src, "world", [dar + f"doom_01_{i:02d}.flac" for i in (12, 2, 10, 6, 1, 3, 11, 7, 9)], seed + 2),
        "tak": Skin(src, "world", [dar + f"tak_02_{i:02d}.flac" for i in (4, 5, 7, 2, 1, 3, 6)], seed + 3),
        "slap": Skin(src, "world", [dar + f"pa_03_{i:02d}.flac" for i in (7, 5, 2, 4, 1, 3)], seed + 4),
        "clap": Skin(src, "world", [f"samples/HandClap/{f}.flac" for f in ("02_02", "02_05", "01_09", "01_03", "01_08", "01_06", "01_02", "01_05", "01_07")], seed + 5, spread=0.5),
        "wood": Skin(src, "vcsl", [f"Idiophones/Struck Idiophones/Cajon/Cajon_hit3_{f}.wav" for f in ("p_rr1", "p_rr2", "mp_rr1", "mp_rr2", "f_rr1", "f_rr2")], seed + 6, 4, 0.18),
    }


def groove(k, d, t, r, off, full, base=0.0):
    """One round of twelve on the darbuka and the frame drum: low on 1, 5 and 7, bright on 4, 9 and 11, fingers between."""
    for c, v in ((0, 0.74), (4, 0.5), (6, 0.64)):
        k["dum"].hit(d["dum"], t(r, c) + off(), v + base)
    k["frame"].hit(d["drum"], t(r, 0) + off(), 0.6 + base)
    k["frame"].hit(d["drum"], t(r, 6) + off(), 0.46 + base)
    for c in (3, 8, 10):
        k["slap"].hit(d["tak"], t(r, c) + off(), 0.6 + base, 0.3)
    for c in (1, 2, 5, 7, 9, 11):
        k["tak"].hit(d["tak"], t(r, c) + off(), 0.34 + 0.1 * (c in (2, 5, 11)) + base, 0.3)
    for c in (1.5, 4.5, 7.5, 9.5, 11.5) if full else (11.5,):
        k["tak"].hit(d["tak"], t(r, c) + off(), 0.22 + base, 0.35)


ROOM = lambda x: dsp.shelf(dsp.bell(dsp.bell(x, 210, -3, 0.8), 2600, 3.5, 0.8), 3500, 4)      # the body of a flamenco guitar is dry and bright
CH = {"A": ("A2", "E3", "A3", "C#4", "E4"), "B": ("A#2", "F3", "A#3", "D4", "F4"), "C": ("C3", "G3", "C4", "E4", "G4"), "D": ("D3", "A3", "D4", "F4", "A4")}


def phrase(rows, first, last, per):
    """Rows of a score in lands.py as (count, counts, note, loudness, how, place in the phrase)."""
    pick = [r for r in rows if first <= r[0] * per + r[1] < last]
    return [(r[0] * per + r[1], r[2], r[3], r[4], r[5] if len(r) > 5 else "", (r[0] * per + r[1] - first) / (last - first)) for r in pick]


# --- A: the same tunes, played by a person -----------------------------------------------------------------

def a(src):
    """The guitar's calm phrases, its tremolo over D minor, C, B flat and A, then rounds of twelve with the quick tune, the santur's
    falling steps over a low lute, and the last half of the tune for all."""
    hall, d, rng = lands.Hall(src), lands.Stage(64), np.random.default_rng(403)
    k = skins(src, 410)
    # 32 slow counts, then 12 rounds of twelve quick ones. One slow count is about four quick ones, so the beat only leans forward at the seam.
    calm = [(0, 3.9, 0.14), (4, 8, 0.2), (8.5, 12, 0.14), (12, 16, 0.24), (16, 20, 0.06), (20, 24, 0.05), (24, 28, 0.05), (28, 32, 0.16)]
    quick = [(32 + 12 * i, 32 + 12 * i + 12 * n, 0.12) for i, n in ((0, 1), (1, 2), (3, 2), (5, 2), (7, 2), (9, 2))]
    T = Flow([(16, 0.80, 0.78), (16, 0.79, 0.74), (12, 0.222, 0.206), (120, 0.203, 0.196), (24, 0.2, 0.2)], calm + quick, [(4, 0.14), (8, 0.28), (16, 0.08), (32, 0.12), (56, 0.05), (80, 0.07), (104, 0.05)], 41, 0.35)
    R = lambda r, c=0.0: T(32 + r * 12 + c)
    gtr, back = Strings(hall, 42), Strings(hall, 43)
    # Alone. The thumb and fingers roll each chord, the tune sings over it.
    for u, ch, v, sp in ((0, CH["A"], 0.56, 0.2), (4, ("A2", "E3", "A3"), 0.5, 0.12), (8, CH["B"][:4] + ("E4",), 0.62, 0.17), (12, CH["A"][:4], 0.56, 0.14)):
        back.strum(T(u) - 0.02, ch, 4.6, v, spread=sp, finger="p", release=0.9, lift=-0.1)
    own = Off(rng, 0.016)
    for f, l, v in ((0, 4, 0.02), (4, 7.05, -0.02), (8, 12, 0.06), (12, 16, 0.0)):
        melody(gtr, phrase(ALMADENA_CALM, f, l, 4), T, 1, HIJAZ, vel=v, off=own)
    run(gtr, T(7.12), ("A3", "A#3", "C#4", "D4", "E4", "F4", "G4", "F4", "E4"), 0.083, 0.56, 0.14)
    # Tremolo: the thumb plays the chord, ring, middle and forefinger repeat the tune between its notes, and none of the three is like the others.
    thumb = {16: ("D3", "A3", "D4", "A3", "F4", "A3", "D4", "A3"), 20: ("C3", "G3", "C4", "G3", "E4", "G3", "C4", "G3"), 24: ("A#2", "F3", "A#3", "F3", "D4", "F3", "A#3", "F3"), 28: ("A2", "E3", "A3", "E3", "C#4", "E3", "A3", "E3")}
    bass, wave = Off(rng, 0.019), {"a": (-0.06, 0.004), "m": (0.0, -0.002), "i": (0.05, 0.003)}
    for u, ns in thumb.items():
        for i, n in enumerate(ns):
            back.pluck(T(u + i / 2) + bass(), n, 0.95, (0.74 if i % 4 == 0 else 0.55) + arc(i / 7, 0.05) + rng.normal(0, 0.03), "p" if i % 2 == 0 else "i", string={0: 1, 1: 2, 2: 3}.get(i % 4, 2), release=0.3)
    for b, c, n, p in ALMADENA_TREMOLO:
        for i in range(int(round(n * 8))):
            if i % 4:
                f = " ami"[i % 4]
                u, x = b * 4 + c + i / 8, i / (8 * n)
                g = 0.6 + wave[f][0] + 0.06 * (b in (5, 6)) + 0.07 * np.sin(np.pi * (b * 4 + c + i / 8 - 16) / 16) + 0.05 * np.sin(np.pi * x) + rng.normal(0, 0.04)
                gtr.pluck(T(u) + wave[f][1] + rng.normal(0, 0.0045), p, 0.16, g, f, string=5, release=0.08)
    # Rounds of twelve. The hand fans out into 1, 7 and 11 and brushes back up between them.
    turn = ((0, "A"), (3, "B"), (6, "C"), (8, "B"), (10, "A"))
    stay = lambda x, y=None: ((0, x), (3, x), (6, x), (8, y or x), (10, y or x))
    plan = [turn, stay("A"), stay("B"), stay("C"), ((0, "B"), (3, "A"), (6, "A"), (8, "B"), (10, "A")), stay("D"), stay("C"), stay("B", "A"), stay("A"), stay("C"), ((0, "B"), (3, "A"), (6, "A"), (8, "B"), (10, "A"))]
    hand, beat, claps, low = Off(rng, 0.012, 0.003), Off(rng, 0.005, 0.002), Off(rng, 0.011, 0.004), Off(rng, 0.007, 0.004)
    for r, chords in enumerate(plan):
        full, dulcimer = r >= 9, 5 <= r <= 8
        hard = 0.62 if r == 0 else 0.8 if full else 0.54 if dulcimer else 0.62
        for c, ch in chords:
            ns, t = CH[ch], R(r, c) + hand()
            long = (R(r, c + 2) - R(r, c)) * 0.92
            if c in ((0, 6, 10) if full or r == 0 else (10,) if r in (4, 8) else ()):
                back.fan(t, ns, long, hard, release=0.09)
            elif not dulcimer or c in (0, 6):
                back.strum(t, ns if c in (0, 6) else ns[1:], long, hard * (1 if c in (0, 6, 10) else 0.86), spread=0.026, finger="p" if c in (0, 6) and not full else "i", release=0.09, lift=0.1)
            if not dulcimer and rng.random() < 0.85:
                back.strum(R(r, c + 1.5) + hand(), ns[2:], 0.09, hard * 0.6, spread=0.014, down=False, finger="i", release=0.05)
        if not dulcimer:                                    # the ring finger taps the wood on the off beats
            for c in (2, 7) if r % 2 else (5,):
                k["wood"].hit(d["wood"], R(r, c) + hand(), 0.5, 0.1)
        groove(k, d, R, r, beat, full, -0.16 if r == 0 else 0.05 if full else -0.03)
        for c in (0, 3, 6, 8, 10):
            k["clap"].hit(d["claps"], R(r, c) + claps(), (0.42 if r == 0 else 0.55) + 0.1 * full, -0.45)
        if full:
            for c in (1.5, 2.5, 4.5, 5.5, 7, 9, 11):
                k["clap"].hit(d["claps"], R(r, c) + claps(), 0.42, 0.5)
        root = CH[chords[0][1]][0]
        for c, n, v in ((0, root, 0.66), (6, CH[chords[2][1]][1], 0.56), (10, CH[chords[4][1]][0], 0.58)):
            hall.pizz.play(d["bass"], R(r, c) + low(), n, 0.42, v + rng.normal(0, 0.03), release=0.12)
    lead = Off(rng, 0.014, -0.004)
    for shift, first, up in ((-1, 2, 0), (6, 4, 0)):       # rounds 1 to 4, and the last half again at the end
        for f in (2, 4) if first == 2 else (4,):
            rows = [(32 + (u - f * 12) + 12 * (f + shift - (1 if first == 4 else 0)), *rest) for u, *rest in phrase(ALMADENA_RIDE, f * 12, f * 12 + 24, 12)]
            melody(gtr, rows, T, 1, HIJAZ, vel=0.0 if first == 2 else 0.04, deep=0.07, fast=True, off=lead)
    # The santur steps down over a low lute that follows it like a shadow.
    san, lute, right, dark = Santur(src, 44), Strings(hall, 45, lean=5, pairs=True, colour=0.85), Off(rng, 0.006, -0.003), Off(rng, 0.009, 0.008)
    falling = [(32 + (r - 7 + 5) * 12 + c, n, p, v, c) for r, c, n, p, v in ALMADENA_SEQUENCE]
    again = [(32 + (r + 5) * 12 + c, n, p, v - 0.02, c) for r, c, n, p, v, _ in ALMADENA_RIDE if r in (4, 5)]
    for part, up in ((falling, -12), (again, 0)):
        for u, n, p, v, c in part:
            t, note = T(u) + right(), m(p) + up
            v = v + 0.06 * (c in (0, 6)) + arc(((u - 32) % 24) / 24, 0.05) + rng.normal(0, 0.03)
            if n >= 2:
                san.roll(t, note, T(u + n) - T(u), v)
            else:
                san.stroke(t, note, v, int(c) % 2)
            if c in (0, 6) and part is falling:             # the hammers reach for the low octave on the strong counts
                san.stroke(t + 0.012, note - 12, v * 0.72, 1)
            if part is falling:
                q = note - 12
                lute.pluck(T(u) + dark(), q, (T(u + n) - T(u)) * 0.98, v - 0.06, "i", "slide" if n >= 2 and rng.random() < 0.5 else "", bend=None if n < 2 else [(0, -1), (0.02, -1), (0.075, 0), (99, 0)], vib=(5.2, 0.14, 0.3) if n >= 2 else None)
    for r, ns in ((5, ("D3", "A3")), (6, ("C3", "G3")), (7, ("A#2", "F3")), (8, ("A2", "E3")), (9, ("C3", "G3")), (10, ("A#2", "E3"))):
        for n in ns:
            hall.cello.play(d["low"], R(r) - 0.03, n, R(r + 1) - R(r) - 0.1, 0.46, end=0.6, attack=0.2, release=0.3)
    # The stop: a fan, a rest, and an open chord that rolls slowly and rings.
    back.fan(R(11), CH["A"] + ("A4",), 0.34, 0.92, quick=0.058, release=0.05)
    k["wood"].hit(d["wood"], R(11) + 0.42, 0.7)
    end = R(11, 3.4) + 0.12
    back.strum(end, CH["A"] + ("A4",), 3.4, 0.6, spread=0.3, finger="p", release=1.0, lift=-0.12)
    for i, (n, v) in enumerate((("E4", 0.5), ("C#4", 0.46), ("A#3", 0.44))):
        gtr.pluck(end + 0.62 + 0.3 * i + 0.05 * i ** 2, n, 0.34, v, "im"[i % 2], "pull" if i == 2 else "", release=0.2)
    gtr.pluck(end + 1.78, "A3", 1.8, 0.46, "p", release=1.0, vib=(4.8, 0.12, 0.6))
    for t, v in ((R(11), 0.85), (end, 0.5)):
        k["frame"].hit(d["drum"], t, v)
        k["dum"].hit(d["dum"], t, v * 0.9)
        hall.pizz.play(d["bass"], t, "A2", 0.6 if v > 0.6 else 2.2, v * 0.8, release=0.6)
    k["clap"].hit(d["claps"], R(11) + 0.004, 0.8, -0.45)
    k["clap"].hit(d["claps"], R(11) + 0.017, 0.74, 0.5)
    # Under the calm part: a slow walk on the frame drum from the third phrase on, and a held low note.
    for u in range(8, 32):
        if u < 16 and u % 2:
            continue
        v = 0.36 if u < 16 else 0.5
        (k["frame"] if u % 2 == 0 else k["rim"]).hit(d["drum"] if u % 2 == 0 else d["tak"], T(u) + beat(), v - 0.08 * (u % 4 == 2) + 0.004 * u, 0.2 * (u % 2))
    for u, n, long in ((16, "D3", 4), (20, "C3", 4), (24, "A#2", 4), (28, "A2", 4)):
        hall.cello.play(d["low"], T(u) - 0.05, n, T(u + long) - T(u), 0.4, end=0.5, attack=0.4, release=0.4)
    gtr.play(d["lead"], ring=0.05, slides=0.012)
    back.play(d["guitar"], ring=0.045, slides=0.012)
    san.play(d["santur"])
    lute.play(d["lute"], ring=0.03)
    x = d.mix({"lead": (0, -0.08, 0.11, ROOM), "guitar": (-4.5, 0.22, 0.10, ROOM), "santur": (-1.5, 0.35, 0.16, lambda x: dsp.bell(x, 3000, 2, 0.7)), "lute": (-5, -0.4, 0.10, None), "bass": (-9, 0, 0.03, None),
               "low": (-13, -0.15, 0.2, None), "dum": (-7.5, 0, 0.08, None), "drum": (-9, 0, 0.13, None), "tak": (-10, 0.2, 0.1, None), "claps": (-9.5, 0, 0.15, None), "wood": (-15, 0.1, 0.1, None)},
              dsp.space(1.9, 46, 200, 5400, early=0.4), "lead")
    a.stems = d.stems
    return lands.finish(x, end + 4.6, 0.03, 2.8, 36, 3)


# --- B: fewer strings ----------------------------------------------------------------------------------------

def b(src):
    """One guitar, never a chord, and its own ring. The ney answers. The frame drum walks, then the darbuka takes over."""
    hall, d, rng = lands.Hall(src), lands.Stage(66), np.random.default_rng(505)
    k, g = skins(src, 520), Strings(hall, 52)
    T = Flow([(8, 0.82, 0.8), (16, 0.82, 0.8), (8, 0.8, 0.79), (6, 0.8, 0.78), (12 * 9 + 24, 0.21, 0.2)], [(0, 3.9, 0.16), (4, 8, 0.24), (24, 28, 0.16), (28, 32, 0.24), (50, 74, 0.12), (122, 146, 0.12)],
             [(4, 0.35), (24, 0.1), (28, 0.3), (38, 0.1)], 53, 0.35)
    R = lambda r, c=0.0: T(38 + r * 12 + c)
    own = Off(rng, 0.016)
    low = lambda t, n, v=0.6, long=3.6: g.pluck(t, n, long, v, "p", release=0.8, string=1 if m(n) >= 45 else 0)
    low(T(0), "A2", 0.62)
    melody(g, phrase(ALMADENA_CALM, 0, 4, 4), T, 1, HIJAZ, vel=0.03, off=own)
    low(T(4), "A2", 0.52)
    melody(g, phrase(ALMADENA_CALM, 4, 7.05, 4), T, 1, HIJAZ, off=own, legato=1.3)
    # The ney calls, long. The guitar only sets low notes under it, and one small figure while he holds.
    call = ney(src, "call")
    t0 = T(8) - 0.7
    d["ney"].add(call, t0)
    for u, n, v in ((9, "A2", 0.5), (13, "E3", 0.44), (16, "A2", 0.5), (21, "E3", 0.42)):
        low(T(u), n, v)
    for i, (u, n, v) in enumerate(((17.5, "E4", 0.5), (17.75, "D4", 0.44), (18, "C#4", 0.48), (18.5, "A#3", 0.42), (18.75, "A3", 0.46))):
        g.pluck(T(u) + own(), n, 1.2, v, "im"[i % 2], "pull" if i in (1, 4) else "", release=0.4)
    beat = Off(rng, 0.007, 0.003)
    for u in range(8, 32):
        if u in (24, 25, 26, 28, 29):                       # the drum holds its breath when the guitar speaks
            continue
        if u % 2 == 0:
            k["frame"].hit(d["drum"], T(u) + beat(), 0.5 if u % 4 == 0 else 0.38)
        elif u % 4 == 3 or u > 20:
            k["rim"].hit(d["tak"], T(u) + beat(), 0.36, 0.25)
        if u % 4 == 3:
            k["rim"].hit(d["tak"], T(u + 0.5) + beat(), 0.26, 0.25)
    low(T(24), "A2", 0.6)
    melody(g, phrase(ALMADENA_CALM, 8, 12, 4) and [(u + 16, *r) for u, *r in phrase(ALMADENA_CALM, 8, 12, 4)], T, 1, HIJAZ, vel=0.05, off=own)
    low(T(28), "A2", 0.54)
    melody(g, [(u + 16, *r) for u, *r in phrase(ALMADENA_CALM, 12, 16, 4)], T, 1, HIJAZ, off=own, legato=1.2)
    d["ney"].add(ney(src, "answer"), T(32) - 0.3, 0.95)
    for i, u in enumerate((32, 33.5, 34, 35, 36, 36.5, 37, 37.5)):
        k["frame" if u in (32, 34, 36) else "rim"].hit(d["drum" if u in (32, 34, 36) else "tak"], T(u) + beat(), 0.4 + 0.03 * i, 0 if u % 2 == 0 else 0.25)
    low(T(35), "A2", 0.5)
    low(T(36.5), "E3", 0.46, 2.4)
    # The dance. Drums, the guitar's quick tune with a bare low note under it, the ney, and the guitar once more.
    lead = Off(rng, 0.015, -0.003)
    for r in range(9):
        groove(k, d, R, r, beat, r in (3, 4, 5, 7, 8), -0.14 if r == 0 else 0.03 if r > 5 else -0.05)
    for r, n in ((0, "A2"), (1, "A2"), (2, "A#2"), (3, "A2"), (4, "A2"), (5, "A2"), (6, "A2"), (7, "C3"), (8, "A#2")):
        low(R(r) + lead(), n, 0.62, 1.7)
        if r in (1, 2, 6, 7):
            low(R(r, 6) + lead(), {"A2": "E3", "A#2": "F3", "C3": "G3"}[n], 0.5, 0.9)
    for first, to in ((2, 1), (4, 7)):
        melody(g, [(u - first * 12 + 38 + 12 * to, *r) for u, *r in phrase(ALMADENA_RIDE, first * 12, first * 12 + 24, 12)], T, 1, HIJAZ, vel=0.02, deep=0.08, fast=True, off=lead)
    d["ney"].add(ney(src, "dance"), R(3) - 0.26, 1.05)
    run(g, R(6, 2), ("E4", "F4", "E4", "D4", "C#4", "D4", "E4", "F4", "G4", "F4", "E4", "F4", "G4", "A4"), 0.112, 0.66, 0.16)
    end = R(9)
    d["ney"].add(ney(src, "home"), end - 0.28, 0.95)
    low(end, "A2", 0.72, 3.0)
    k["frame"].hit(d["drum"], end, 0.72)
    k["dum"].hit(d["dum"], end, 0.7)
    for i, (at, n, v) in enumerate(((2.2, "C#4", 0.46), (2.62, "A#3", 0.42), (3.12, "A3", 0.5))):
        g.pluck(end + at, n, 0.5 if i < 2 else 2.6, v, "im"[i % 2], release=0.4 if i < 2 else 1.2, vib=(4.8, 0.12, 0.7) if i == 2 else None)
    low(end + 3.14, "A2", 0.5, 2.4)
    k["frame"].hit(d["drum"], end + 3.16, 0.4)
    g.play(d["lead"], ring=0.17, slides=0.012)
    thin = lambda x: dsp.shelf(dsp.bell(ROOM(x), 115, -8, 0.55), 500, 2)       # a bare low string would bury the rest on a phone
    x = d.mix({"lead": (0, -0.12, 0.17, thin), "ney": (-1.5, 0.25, 0.3, lambda x: dsp.shelf(x, 5000, -3)), "dum": (-7.5, 0, 0.1, None), "drum": (-8.5, 0, 0.2, None), "tak": (-9, 0.25, 0.14, None)},
              dsp.space(2.7, 54, 190, 5000, early=0.35), "lead")
    b.stems = d.stems
    return lands.finish(x, end + 5.9, 0.03, 3.6, 44, 6.5)


# --- C: a real player ----------------------------------------------------------------------------------------

UP = 2 ** (1 / 12)                                          # the guitarist, a half step higher and as much faster
PLAYED = ((3.79, 14.20), (14.28, 18.72), (32.66, 71.9))       # his phrases, in his order
# His own beats in the third stretch, found by a beat tracker and moved to his nearest stroke. The drums follow them.
BEATS = (32.71, 33.63, 34.35, 35.00, 35.65, 36.27, 37.02, 37.77, 38.68, 39.25, 39.81, 40.39, 40.95, 41.53, 42.08, 42.75, 43.42, 44.14, 44.74, 45.31, 45.98, 46.64, 47.20, 47.82, 48.38, 48.97, 49.63, 50.12, 50.72,
         52.64, 53.23, 53.78, 54.39, 55.14, 55.85, 56.45, 57.03, 57.76, 58.40, 58.96, 59.56, 60.20, 60.73, 61.31, 61.98, 62.57, 63.20, 64.31, 65.03, 66.56, 67.62, 68.78)


def hammers(src, name, strokes, down):
    """A whole santur phrase, lower by `down` half steps, with each stroke at its own moment, so that its time stays the player's."""
    x = dsp.load(src.freesound(name))
    out, two = np.zeros(int((len(x) / SR + 0.5) * SR)), signal.resample_poly(x, 2, 1)
    for i, t in enumerate(strokes):
        a = max(0.0, t - 0.006)
        long = (strokes[i + 1] - 0.006 - a) if i + 1 < len(strokes) else len(x) / SR - a
        pos = 2 * a * SR + np.arange(int((long + 0.008) * SR)) * 2 * 2 ** (-down / 12)
        y = dsp.fade(np.interp(pos[pos < len(two) - 1], np.arange(len(two)), two), 0.002, 0.008)
        at = int(a * SR)
        out[at:at + len(y)] += y[:len(out) - at]
    return dsp.rms_norm(dsp.fade(out, 0.002, 0.3), 0.1)


def c(src):
    """The guitarist opens over an open D. The santur answers in D minor and he comes back; the drums find his beat and grow with him through his run
    in the Moorish scale, and he closes on the open chord with the ney over him."""
    hall, d, rng = lands.Hall(src), lands.Stage(66), np.random.default_rng(606)
    k, g = skins(src, 620), dsp.load(src.freesound("flamenco"), 2)
    starts = (0.12, 14.75, 22.1)
    where = lambda t: starts[2] + (t - PLAYED[2][0]) / UP
    for (a0, b0), at, fader in zip(PLAYED, starts, (0.72, 0.8, 1.0)):       # he opens a little softer than he played
        x = g[int((a0 - 0.03) * SR):int(b0 * SR)]
        x = np.stack([dsp.resample(x[:, ch], UP) for ch in (0, 1)], 1)
        d["lead"].add(dsp.fade(dsp.filt(x, "highpass", 70, 2), 0.02, 0.5 if b0 < 70 else 1.4), at - 0.03 / UP, fader)
    # Two santur phrases, whole: C, F, G and A flat become B flat, E flat, F and G flat, which is his D minor a half step up.
    d["santur"].add(hammers(src, "santur2", (0.042, 1.180, 2.350, 3.461, 3.725, 4.016, 4.584), 2), 9.0, 0.9)
    d["santur"].add(hammers(src, "santur3", (0.060, 0.141, 0.443, 0.750, 1.084, 1.708, 1.784, 1.862, 1.937, 2.033, 2.683, 3.035), 2), 18.35, 1.0)
    # The ney holds its first long note under the santur, and closes with him.
    first = ney(src, "call", 1.0)[:int(5.4 * SR)]
    d["ney"].add(dsp.fade(first, 0.05, 0.6), 10.7, 0.7)
    d["ney"].add(ney(src, "home", 1.0), where(68.78) - 2.63 / UP, 0.9)
    beat, B = Off(rng, 0.006, 0.005), [where(t) for t in BEATS]
    nine, run_, close = BEATS.index(38.68), BEATS.index(52.64), BEATS.index(62.57)
    for i, t in enumerate(B[:-1]):
        gap = B[i + 1] - t
        if i >= close:                                      # he slows down alone; the frame drum only marks his bass notes
            k["frame"].hit(d["drum"], t + beat(), 0.46)
        elif i < nine:                                      # a walk, soft
            (k["frame"] if i % 2 == 0 else k["rim"]).hit(d["drum"] if i % 2 == 0 else d["tak"], t + beat(), 0.42 if i % 2 == 0 else 0.34, 0.25 * (i % 2))
        else:
            full, j = i >= run_, (i - (run_ if i >= run_ else nine)) % 4
            v = 0.08 if full else -0.08 + 0.012 * (i - nine) / 2
            if gap > 0.9:                                   # he waits, and so do they
                k["frame"].hit(d["drum"], t + beat(), 0.5 + v)
                continue
            if j != 1:
                k["dum"].hit(d["dum"], t + beat(), {0: 0.72, 2: 0.42, 3: 0.58}[j] + v)
            if j == 0:
                k["frame"].hit(d["drum"], t + beat(), 0.58 + v)
            if j in (1, 3):
                k["slap"].hit(d["tak"], t + beat(), 0.55 + v, 0.3)
            for q, w in ((0.5, 0.42), (0.25, 0.22), (0.75, 0.3)) if full or i >= nine + 8 else ((0.5, 0.36),):
                k["tak"].hit(d["tak"], t + gap * q + beat(), w + v * 0.6, 0.3)
            if full and j in (1, 3):
                k["clap"].hit(d["claps"], t + 0.006 + beat(), 0.5, -0.4)
    k["frame"].hit(d["drum"], B[-1] + 0.01, 0.52)
    # One held low string: D under the first half, A under his run, each a half step up like him.
    for t0, t1, n in ((21.5, where(49.5), "D#3"), (where(49.6), where(62.4), "A#2"), (where(62.6), where(70.6), "A#2")):
        hall.cello.play(d["low"], t0, n, t1 - t0, 0.42, end=0.52, attack=1.2, release=0.9)
        hall.bass.play(d["low"], t0, m(n) - 12, t1 - t0, 0.36, end=0.46, attack=1.2, release=0.9)
    end = where(71.9)
    x = d.mix({"lead": (0, -0.05, 0.07, lambda x: dsp.shelf(dsp.bell(x, 180, -3, 0.7), 2500, 3)), "santur": (-3, 0.4, 0.2, None), "ney": (-6.5, 0.25, 0.32, lambda x: dsp.shelf(x, 5000, -3)), "low": (-15, 0, 0.15, None),
               "dum": (-6.5, 0, 0.1, None), "drum": (-8, 0, 0.16, None), "tak": (-9.5, 0.25, 0.12, None), "claps": (-13, 0, 0.18, None)},
              dsp.space(2.2, 64, 200, 5000, early=0.35), "lead")
    c.stems = d.stems
    return lands.finish(x, end + 0.4, 0.03, 3.6, 36, 2.5)
