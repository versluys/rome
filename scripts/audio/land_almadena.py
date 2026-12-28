"""The music of Almadena on the campaign map (#403): two pieces that take turns for as long as the camera is over that land.

    calm     Eric picked this one on Dec 28, 2026, and asked for no change: keep it as it is
    travel   its companion: the same players, beat, key and mood, with other tunes and the ney first

One guitar, a ney (the reed flute of Persia and Turkey) and a frame drum. What Eric wants of the map's music: one steady beat, never
faster later, calm from the first bar to the last. Both pieces count four at 72 beats a minute on one grid (`Beat`) that nothing bends,
and the foundation, a low string and the drum, starts in the first bar and stops at the end.
docs/audio/land-almadena.md says what was measured. Nobody who works on this can hear it."""
import numpy as np
from scipy import signal

import dsp
import lands
import sources
from dsp import SR
from music import m

# Read on Dec 28, 2026: the page says Creative Commons 0 1.0, and "home record".
sources.FREESOUND |= {
    "neyhome": {"id": 440815, "user": 9068944, "by": "avnonsen", "title": "ney-1.wav", "made": "a ney, the reed flute of Persia and Turkey, recorded at home"},
}

MADE = ("phrases of the ney recording retuned note by note by up to two half steps, moved onto the beat, its breath turned down; the ring of open strings, the finger noise and the echo are "
        "made in code.")
DID = {
    "calm": f"Original score for one guitar and a frame drum in scripts/audio/land_almadena.py; {MADE}",
    "travel": f"Original score for one guitar and a frame drum in scripts/audio/land_almadena.py, a companion to the calm piece; {MADE}",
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
    turn, so no two strokes in a row are one recording."""

    def __init__(self, hall, seed, open_=(40, 45, 50, 55, 59, 64)):
        self.p, self.open = hall.nylon, open_
        self.rng, self.ev, self.used = np.random.default_rng(seed), [], {}

    def string(self, note):
        """The highest string that can hold the note in or near the first position."""
        fits = [i for i, o in enumerate(self.open) if o <= note]
        return fits[-1] if fits else 0

    def pluck(self, t, note, dur, vel, finger="i", how="", string=None, bend=None, vib=None, release=0.12):
        """how: "" is struck. "hammer" and "pull" sound from the string that already rings."""
        note = m(note) if isinstance(note, str) else note
        s = self.string(note) if string is None else string
        self.ev.append({"t": t, "n": note, "d": dur, "v": float(np.clip(vel, 0.05, 1.1)), "f": finger, "how": how, "s": s, "bend": bend, "vib": vib, "r": release})

    def take(self, want):
        """The recording longest unused among the nearest ones."""
        near = sorted((abs(n - want), n) for n in self.p.notes)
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
        hz = 4200 * 2 ** (3.0 * (v - 0.5)) * cut * np.exp(rng.normal(0, 0.11)) * (0.55 if e["how"] == "hammer" else 0.85 if slur else 1)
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
            dry.add(self.sound(e, stop), e["t"])
            self.rng.random()                               # one number thrown away: without it every later stroke of the picked piece would change
            was = before.get(e["s"])
            if slides and e["s"] < 3 and was and 2 <= abs(was[0] - e["n"]) and 0.05 < e["t"] - was[1] < 1.6 and self.rng.random() < 0.6:
                n = int(self.rng.uniform(0.05, 0.1) * SR)
                q = dsp.filt(dsp.filt(self.rng.standard_normal(n), "highpass", 1400, 2), "lowpass", 4200, 2) * np.hanning(n)
                dry.add(q * slides * self.rng.uniform(0.4, 1), e["t"] - n / SR - 0.004)
            before[e["s"]] = (e["n"], e["t"])
        x = dry.b
        if ring:
            x = x + ring * hum(x, self.open)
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


def melody(g, rows, when, off, vel=0.0):
    """A tune on the guitar. rows: (count, counts, note, loudness, how, place in the phrase from 0 to 1). A turn is one stroke and two slurs. A weak
    note a step away on the same string is often slurred from the one before it. Fingers take turns and are never alike."""
    rng, last, k = g.rng, None, 0
    for j, (u, n, p, v, how, x) in enumerate(rows):
        p = m(p)
        t = when(u) + off()
        d = (when(u + n) - when(u)) * 1.02
        v = v + vel + arc(x, 0.09) + rng.normal(0, 0.06)
        k += 1
        f = "im"[k % 2] if rng.random() > 0.08 else "a"
        s = g.string(p)
        shake = (5.0 + rng.normal(0, 0.3), 0.13, 0.5) if d > 0.45 else None
        if how == "turn":
            a, b = 0.07 * rng.normal(1, 0.1), 0.07 * rng.normal(1, 0.1)
            upper = p + next(q for q in range(1, 4) if (p + q) % 12 in HIJAZ)
            g.pluck(t, p, a, v + 0.04, f, string=s)
            g.pluck(t + a, upper, b, v - 0.1, f, "hammer", string=s)
            g.pluck(t + a + b, p, d - a - b, v - 0.08, f, "pull", string=s, vib=shake, release=0.2)
        elif how == "slide":
            below = next(q for q in range(1, 4) if (p - q) % 12 in HIJAZ)
            a = 0.045 * rng.normal(1, 0.15)                 # struck on the beat, and the finger then slides up into the note
            g.pluck(t, p, d, v + 0.03, f, string=s, bend=[(0, -below), (a, -below), (a + 0.05, -0.12), (a + 0.1, 0), (99, 0)], vib=shake, release=0.2)
        else:
            step = last and last[1] == s and 0 < abs(p - last[0]) <= 3 and abs(t - last[2]) < 0.06
            slur = ("pull" if p < last[0] else "hammer") if step and n <= 0.3 and rng.random() < 0.72 else ""
            g.pluck(t, p, d, v + (0.05 if slur else 0), f, slur, string=s, vib=shake, release=0.22)
        last = (p, s, t + d)


# --- the ney ---------------------------------------------------------------------------------------------

# Phrases of the ney player: first second, last second, a note just under the lowest one of the phrase (or from which second on
# it is which), and by how many half steps to move the pitch from each second on. The player's scale has a second and a third step
# between ours, so they are moved to B flat and C sharp. The slides between the notes and the breath stay. A number at the end:
# where the player breathes louder, the breath above 3 kHz is turned down by that many dB more.
NEY = {
    "call": (100.03, 113.05, 67, ((0, 0.06), (105.93, -0.24), (106.32, 1.27), (110.16, -0.6), (110.93, 1.34), (112.86, 1.1))),
    "dance": (195.72, 204.55, 67, ((0, 1.12), (196.48, 0), (197.1, -0.12), (197.77, 0.35), (197.98, -0.68), (198.72, 1.12), (199.54, -0.12), (200.12, -0.58), (200.5, 1.2), (200.96, -0.58), (201.29, -0.4),
              (201.71, -0.22), (202.01, -0.45), (202.32, -0.3), (202.74, -0.28), (203.1, 1.3), (203.4, -0.95), (203.53, -0.4), (203.95, -1.42))),
    "home": (221.24, 228.35, 55.5, ((0, 1.1), (223.41, -0.5), (223.98, 0.06))),
    "dawn": (0.10, 8.40, 67, ((0, 1.6), (2.70, -0.1), (4.21, 0.3), (6.40, 0.5)), 6),
    "fall": (205.90, 215.45, ((205.9, 67), (211.6, 57.5)), ((0, 0.1), (206.50, -0.5), (206.87, 1.4), (207.30, -0.4), (207.73, 0.1), (209.19, -0.6),
             (210.09, 1.3), (210.68, -0.6), (211.11, -0.1), (211.67, 0.2), (212.24, -0.4), (212.99, 0.1), (213.56, 1.2), (214.08, 0.1)), 6),
    "turn": (136.35, 145.32, 67, ((0, 1.2), (137.51, 1.1), (139.41, -0.7), (141.31, 1.3), (142.89, -0.9), (143.30, 1), (143.42, -0.3), (144.32, 0.2)), 6),
}


def pitch(x, lows, hop=512, n=2048):
    """The height of the tone in Hz, one value for each `hop` samples: the row of overtones that stands out most, on the smoothest path.
    lows: (second, a note just under the lowest one from there on), or a tone would now and then be taken for the one an octave below."""
    s = np.abs(signal.stft(x, SR, nperseg=n, noverlap=n - hop, nfft=4 * n)[2]) ** 0.5
    hz = 440 * 2 ** ((np.arange(min(n for _, n in lows), 78, 0.25) - 69) / 12)
    at = lambda f: s[np.round(f * 4 * n / SR).astype(int)]
    score = sum((at(hz * k) - at(hz * (k - 0.5))) / k ** 0.5 for k in range(1, 6)).T
    score = score / np.maximum(np.abs(score).max(1, keepdims=True), 1e-9)
    under = np.array([n for _, n in lows])[np.searchsorted([t for t, _ in lows], np.arange(len(score)) * hop / SR, "right") - 1]
    score[69 + 12 * np.log2(hz / 440) < under[:, None] - 1e-6] = -9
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


def tone_and_breath(x, starts, lows, less_by=0):
    """Splits the ney into its tone, which is the overtones of the note and a narrow strip around each, and the breath between them.
    The breath is turned down by an amount that depends on the pitch and never on the loudness, so that it stays even: a little below
    1 kHz, by 34 dB and `less_by` above 3 kHz. More of it is let through in the first tenth of a second of each note (`starts`, seconds)."""
    n, hop = 2048, 512
    f, t, s = signal.stft(x, SR, nperseg=n, noverlap=n - hop)
    hz = pitch(x, lows)[:s.shape[1]]
    hz = np.pad(hz, (0, s.shape[1] - len(hz)), "edge")
    k = np.maximum(1, np.round(f[:, None] / hz))
    away = np.abs(f[:, None] - k * hz)
    strip = np.clip((36 + 0.006 * k * hz + 30 - away) / 30, 0, 1)
    strip = strip * strip * (3 - 2 * strip) * (f[:, None] > 0.8 * hz) * np.interp(f, [0, 2000, 3000, 4500], [1, 1, 0.35, 0])[:, None]
    strip = strip * np.interp(k, [4, 6, 9], [1, 0.55, 0.25])                 # the higher overtones hardly stand out of the breath, so they go with it
    tone = signal.istft(s * strip, SR, nperseg=n, noverlap=n - hop)[1]
    less = 10 ** (np.interp(f, [0, 700, 1500, 3000, 22050], [-4, -6, -11, -34 - less_by, -44 - less_by]) / 20)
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


def ney(src, name, marks, q, skip=None):
    """One phrase of the ney, in our key and on our beat. marks: (second of the recording at which a note begins, count of the piece);
    q is the length of a count. `skip` takes seconds (from, to) out of a held note. Gives the sound, the seconds from its start to
    the first mark, and how much each part was stretched. Its level is evened a little, or its low notes would drown."""
    a, b, low, moves, *less_by = NEY[name]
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
    u0 = marks[0][1]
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
    moved = [round((g1 - g0) / (p1 - p0), 2) for g0, g1, p0, p1 in zip(goal, goal[1:], points, points[1:])]
    y = stretch(y, points, goal)
    e = np.sqrt(signal.sosfiltfilt(signal.butter(1, 1.6, fs=SR, output="sos"), y ** 2).clip(1e-9))
    y = y * (np.median(e) / np.maximum(e, 0.25 * np.median(e))) ** 0.55
    tone, breath = tone_and_breath(y, goal[1:-1], [(float(np.interp(now(t), points, goal)), n) for t, n in low] if isinstance(low, tuple) else [(0.0, low)], *less_by)
    y = dsp.fade(tone, min(0.25, 0.8 * lead), 0.5) + dsp.fade(breath, 0.32, 0.6)
    return dsp.rms_norm(y, 0.1), lead, moved


# --- drums -----------------------------------------------------------------------------------------------

class Skin:
    """A drum with many recorded strokes, sorted from soft to loud. A stroke picks one near its force that was not just used, and
    differs a little in pitch and colour, as a hand never lands on the same spot."""

    def __init__(self, src, lib, files, seed, tune=0.0, cut=None):
        self.rng, self.s, self.last = np.random.default_rng(seed), [], []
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
        r = 2 ** (rng.normal(0, 0.25) / 12)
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


def walk(k, d, T, bars, off):
    """The frame drum, the same in every bar: low on one, a softer low on three, the edge of the drum on two and four, and
    one finger before the next bar. It starts in the first bar and only stops at the end."""
    for b in range(bars):
        for c, who, v, pan in ((0, "frame", 0.56, 0), (1, "rim", 0.40, 0.2), (2, "frame", 0.46, 0), (3, "rim", 0.42, 0.2), (3.5, "tak", 0.22, 0.3)):
            k[who].hit(d["drum" if who == "frame" else "tak"], T(b * 4 + c) + off(), v, pan)


# --- the score -------------------------------------------------------------------------------------------

HIJAZ = tuple(m(n + "4") % 12 for n in ("A", "A#", "C#", "D", "E", "F", "G"))      # the scale of both pieces
THUMB = {"A": ("A2", "E3", "A3"), "B": ("A#2", "F3", "A#3")}                        # root, fifth and octave
SONG = [    # sung slowly over 16 counts, four to the bar: (count, counts, note, loudness, how)
    (1, 0.75, "E4", 0.72, "turn"), (1.75, 0.25, "F4", 0.7, ""), (2, 0.25, "E4", 0.64, ""), (2.25, 0.25, "D4", 0.62, ""), (2.5, 0.25, "C#4", 0.64, ""), (2.75, 0.75, "A#3", 0.72, ""), (3.5, 0.5, "D4", 0.66, ""),
    (4, 1.25, "C#4", 0.74, "turn"), (5.25, 0.25, "D4", 0.6, ""), (5.5, 0.25, "C#4", 0.6, ""), (5.75, 0.25, "A#3", 0.62, ""), (6, 1.0, "A3", 0.72, "slide"),
    (8.5, 1.0, "A4", 0.82, "slide"), (9.5, 0.25, "G4", 0.68, ""), (9.75, 0.25, "F4", 0.66, ""), (10, 0.75, "E4", 0.72, "turn"), (10.75, 0.5, "F4", 0.7, ""), (11.25, 0.75, "D4", 0.68, ""),
    (12, 0.5, "E4", 0.72, ""), (12.5, 0.25, "D4", 0.62, ""), (12.75, 0.25, "C#4", 0.62, ""), (13, 0.5, "A#3", 0.66, ""), (13.5, 1.6, "A3", 0.74, "turn")]
ROUND = [   # four rounds that were written in counts of twelve and are sung here over eight beats each: (round, count of twelve, counts, note, loudness, how)
    (0, 0, 2, "E4", 0.86, "turn"), (0, 2, 1, "F4", 0.76, ""), (0, 3, 2, "E4", 0.84, ""), (0, 5, 1, "D4", 0.72, ""), (0, 6, 2, "C#4", 0.82, "turn"), (0, 8, 1, "D4", 0.8, ""), (0, 9, 1, "E4", 0.74, ""), (0, 10, 2, "C#4", 0.84, ""),
    (1, 0, 2, "D4", 0.84, "turn"), (1, 2, 1, "E4", 0.74, ""), (1, 3, 2, "F4", 0.86, ""), (1, 5, 1, "E4", 0.74, ""), (1, 6, 2, "D4", 0.82, ""), (1, 8, 1, "E4", 0.8, ""), (1, 9, 1, "D4", 0.74, ""), (1, 10, 2, "A#3", 0.84, "slide"),
    (2, 0, 2, "E4", 0.86, ""), (2, 2, 1, "F4", 0.76, ""), (2, 3, 3, "G4", 0.86, "turn"), (2, 6, 2, "A4", 0.84, "slide"), (2, 8, 1, "G4", 0.82, ""), (2, 9, 1, "F4", 0.76, ""), (2, 10, 2, "E4", 0.86, ""),
    (3, 0, 1, "F4", 0.84, ""), (3, 1, 1, "E4", 0.74, ""), (3, 2, 1, "D4", 0.74, ""), (3, 3, 3, "E4", 0.86, "turn"), (3, 6, 1, "C#4", 0.8, ""), (3, 7, 1, "D4", 0.72, ""), (3, 8, 1, "C#4", 0.8, ""), (3, 9, 1, "A#3", 0.74, ""), (3, 10, 2, "A3", 0.86, "")]


def song(first, last, at):
    """The counts from first to last of SONG, begun at the count `at` of the piece: (count, counts, note, loudness, how, place in the phrase)."""
    return [(u - first + at, n, p, v, how, (u - first) / (last - first)) for u, n, p, v, how in SONG if first <= u < last]


def rounds(which, at):
    """Rounds of ROUND one after another, each over two bars."""
    beat = lambda c: float(np.interp(c, [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 12], [0, 1, 1.5, 2, 3.5, 4, 5, 5.5, 6, 7, 8]))
    return [(at + 8 * i + beat(c), beat(c + n) - beat(c), p, v - 0.1, how, c / 12) for i, r in enumerate(which) for q, c, n, p, v, how in ROUND if q == r]


ROOM = lambda x: dsp.shelf(dsp.bell(dsp.bell(x, 210, -3, 0.8), 2600, 3.5, 0.8), 3500, 4)       # the body of a flamenco guitar is dry and bright
CLEAR = lambda x: dsp.shelf(dsp.bell(dsp.bell(ROOM(x), 115, -7, 0.55), 350, -3, 0.6), 650, 5.5)       # a bare low string would bury the rest on a phone


def perform(src, seeds, start, roots, tunes, single, phrases, seconds, rise, fall=2.0):
    """One evening of the three players. seeds: chance, drums, tune, thumb. start: seconds to the first beat. roots: a letter of THUMB for each bar. tunes: (rows for
    `melody`, louder by). single: notes of the guitar alone (count, note, loudness). phrases: of the ney (name, count, marks, what to skip, level)."""
    hall, d, rng, T = lands.Hall(src), lands.Stage(66), np.random.default_rng(seeds[0]), Beat(72, start)
    k, g, low = skins(src, seeds[1]), Strings(hall, seeds[2]), Strings(hall, seeds[3])
    # The guitar's thumb: root on one, the fifth on the half beat after two, the octave on three, the fifth on four.
    thumb = Off(rng, 0.003)
    for bar, name in enumerate(roots):
        root, fifth, octave = THUMB[name]
        for c, n, v, long in ((0, root, 0.62, 2.4), (1.5, fifth, 0.42, 1.0), (2, octave, 0.5, 1.4), (3, fifth, 0.44, 1.0)):
            low.pluck(T(bar * 4 + c) + thumb(), n, long, v + rng.normal(0, 0.035), "p", release=0.5)
    walk(k, d, T, len(roots), Off(rng, 0.0025))
    lead = Off(rng, 0.006, 0.004)
    for rows, louder in tunes:
        melody(g, rows, T, lead, louder)
    for i, (u, n, v) in enumerate(single):
        g.pluck(T(u) + lead(), n, 1.0, v + rng.normal(0, 0.04), "im"[i % 2], release=0.4)
    for name, u, marks, skip, level in phrases:
        y, before, perform.moved[name] = ney(src, name, marks, T.q, skip)
        d["ney"].add(y, T(u + marks[0][1]) - before + 0.012, level)
    g.play(d["lead"], ring=0.13, slides=0.01)
    low.play(d["guitar"], ring=0.1, slides=0.01)
    x = d.mix({"lead": (0, -0.12, 0.15, CLEAR), "guitar": (-7.5, 0.05, 0.12, CLEAR), "ney": (-1.5, 0.25, 0.26, lambda x: dsp.shelf(x, 5000, -3)), "drum": (-14, 0, 0.14, None), "tak": (-14, 0.25, 0.12, None)},
              dsp.space(2.4, 54, 190, 5000, early=0.35), "lead")
    return lands.finish(x, seconds, rise, fall, 44, 6)


perform.moved = {}      # phrase of the ney: how much each part of it was stretched, for the notes in docs/audio


def calm(src):
    """18 bars. The guitar sings two rounds, the ney calls, the guitar has the end of the song, the ney dances, the guitar sings one round, and the ney goes home."""
    return perform(src, (505, 520, 52, 53), 0.12, "AAABBAAAABAAAABBAA",
                   ((rounds((0, 1), 4), 0.0), (song(8, 16, 36), 0.0), (rounds((1,), 56), -0.02)),
                   ((34, "E4", 0.55), (35, "D4", 0.48), (54, "E4", 0.5), (55, "C#4", 0.46), (69, "C#4", 0.42), (70, "A#3", 0.44), (71, "A3", 0.4)),
                   (("call", 20, ((100.44, 0), (105.96, 3.5), (106.36, 4), (110.13, 8.5), (110.90, 9.5)), (101.9, 104.35), 0.9),
                    ("dance", 44, ((196.0, -0.5), (197.11, 1), (197.98, 2), (198.72, 3), (199.56, 4), (202.05, 7), (202.80, 8), (203.96, 9.5)), None, 1.0),
                    ("home", 64, ((221.53, 0), (223.99, 3)), None, 0.95)),
                   60.22, 0.03, 3.0)          # Eric's pick fell away in 2 s. Here the last note gives way a little earlier to the piece that follows


# On the map the next piece begins 1.8 s before the end of the one that plays. `calm` lasts 60.22 s and its beats fall 0.12 s after each count, so a first
# beat 33 ms into `travel` falls on a beat of `calm`, and with this length the next `calm` falls on a beat of `travel`. The beat goes on through both joins.
FIRST, LAST = 0.0333, 60.0467


def travel(src):
    """18 bars. The ney opens, the guitar sings the other two rounds, the ney comes down a whole octave, the guitar has the beginning of the song, the ney turns
    around C sharp, and the guitar closes alone."""
    return perform(src, (507, 540, 68, 69), FIRST, "AAAAAABAAAAAAAABAA",
                   ((rounds((2, 3), 16), 0.0), (song(0, 8, 48), 0.0)),
                   ((33, "C#4", 0.5), (34, "E4", 0.54), (35, "D4", 0.46), (68, "D4", 0.54), (69, "C#4", 0.5), (70, "A3", 0.48)),
                   (("dawn", 4, ((0.46, 0), (2.96, 3), (4.46, 5)), None, 0.9),
                    ("fall", 36, ((206.14, 0), (207.96, 2), (209.25, 3.5), (211.16, 6), (213.02, 8), (214.18, 9.5)), None, 0.95),
                    ("turn", 57, ((136.61, 0), (139.98, 4), (141.72, 6), (143.89, 8.5)), None, 0.95)),
                   LAST, 0.012)
