"""Three versions of Morivik's music for the listening page, second round (#403). Of the first round Eric wrote: "There is no
consistent beat with any of the options. Don't increase the tempo later, just keep it chill for the whole song. It's
background music." So each version now stands on one straight row of beats from its first stroke to its last, with a
quiet groove that never stops. A plays the slow tunes he knows, B gives them to wooden flutes, and C is built from
recordings of people playing, moved onto the beat.

docs/audio/options-morivik.md lists the sources, the measurements and what is weak. Nobody who works on this can hear it."""
import re

import numpy as np
from scipy import signal

import dsp
import lands
import sources
from dsp import SR
from lands import NOTE, Stage, astray, breathy, finish, hide, m, smooth_noise, wind

# More of two libraries we already use, at the same commits. They have lists of their own, so the lists of the game's music stay as they are.
sources.LIBS |= {"strokes": sources.LIBS["vsco"], "breaths": sources.LIBS["vcsl"]}
sources.FREESOUND |= {      # read on Dec 28, 2026. Each page says CC0, and each author writes that it is their own playing
    "slowair": {"id": 90061, "user": 1454243, "by": "cottager", "title": "mournful violin2.aif", "made": "the author playing a slow air on a violin, for a book on tape"},
    "dadgad": {"id": 91983, "user": 1454243, "by": "cottager", "title": "balalaika-esque.aiff", "made": "the author playing a small old guitar with 14 strings, tuned D A D G A D"},
    "improv": {"id": 276887, "user": 5315012, "by": "christopherbrooks", "title": "violin improv.wav", "made": "the author improvising on an old Italian violin in his living room"},
}

HOW = {
    "a": "The slow tune you know, on flute, then fiddle, over a harp that never stops. Count a slow one, two, three, the same to the end.",
    "b": "Wooden flutes over big drums, played softly, and a plucked bass. A gentle rocking beat all the way. No fiddle, no harp.",
    "c": "Real people: an old 14-string guitar keeps the beat, and two fiddlers and a flute take turns. Count a slow one, two, three, four.",
}
OWN = "Original score written in scripts/audio/options_morivik.py"
DID = {
    "a": f"{OWN}; the tune is that of the first slow Morivik piece. Single notes and short bow strokes from the libraries, joined into slurs, brought in tune, shaped, mixed and given an echo. The breath in the flute is made in code.",
    "b": f"{OWN}; the tune is the flute tune of the first Morivik pieces, slowed down. Single notes from the libraries, joined into slurs, brought in tune, shaped, mixed and given an echo. The breath in the flutes is made in code.",
    "c": f"{OWN}, around phrases cut from three recordings of people playing. The start of each note is moved onto one steady beat by lengthening or shortening held sound; the guitar is lowered by 0.15 of a half step and the improvised phrases raised by 0.1. Drums, bass, flute and drones from the libraries; mixed and given an echo.",
}


# --- one beat for everybody ----------------------------------------------------------------------------------

class Grid:
    """One straight row of beats, from the first stroke to the last. `per` steps make a beat. `lilt` is how much later than halfway the
    second half of a beat begins, as a share of a beat, and it is the same in every beat. Players stand near the row,
    each by an own small, random amount, and the row itself never moves."""

    def __init__(self, bpm, per, seed, t0=0.3, lilt=0.0):
        self.beat, self.per, self.t0, self.lilt, self.rng = 60 / bpm, per, t0, lilt, np.random.default_rng(seed)

    def at(self, beats, loose=0.0):
        """The time of a place counted in beats, plain, for the drums and what else is written in thirds."""
        return float(self.t0 + beats * self.beat + (np.clip(self.rng.normal(0, loose), -2 * loose, 2 * loose) if loose else 0))

    def __call__(self, k, loose=0.0):
        """The time of step k, with the lilt."""
        whole, part = divmod(k / self.per, 1)
        return self.at(whole + float(np.interp(part, (0, 0.5, 1), (0, 0.5 + self.lilt, 1))), loose)

    def later(self, steps):
        return lambda k, loose=0.0: self(k + steps, loose)


def up2(x):
    return signal.resample_poly(x, 2, 1, axis=0)


class Line:
    """A fiddle or a flute that plays strokes, not notes. A stroke is one bow or one breath. It begins with a recording of a
    short stroke, which has the bite of the bow or the tongue in it. If it goes on, a held recording takes over, from
    another place in it each time. Further notes in the same stroke are the left hand only: they have no new bite.
    Short strokes come in several takes, and those of neighbouring notes are borrowed too, so that a take is not heard
    again soon."""

    def __init__(self, src, lib, short, held, octaves, seed, reach=3, low=150, join=0.014, bite=0.075, tint=0.8):
        self.src, self.lib, self.rng, self.mem, self.last, self.clock = src, lib, np.random.default_rng(seed), {}, {}, 0
        self.reach, self.low, self.join, self.bite, self.tint = reach, low, join, bite, tint
        self.short, self.held = [self.find(p, o) for p, o in zip((short, held), octaves)]

    def find(self, pattern, octave):
        out = []
        for f in self.src.listing(self.lib):
            if re.search(pattern, f):
                k = re.search(r"_([A-G]#?)(-?\d)[_.]", f)
                loud = 1.0 if re.search(r"_(v2|f)[_.]", f) else 0.35 if re.search(r"_(v1|p)[_.]", f) else 0.75
                loud = {"2": 0.4, "3": 0.9}[f.split("_v")[1][0]] if "Folk Harp" in f else loud
                out.append((f, NOTE[k[1]] + 12 * (int(k[2]) + 1 + octave), loud))
        if not out:
            raise SystemExit(f"no samples for {self.lib} {pattern}")
        return out

    def take(self, pool, note, vel):
        """The best recording that has not been used just now. Returns samples at twice the rate and how far off the note they are."""
        self.clock += 1
        gap = min(abs(n - note) for _, n, _ in pool)
        reach = max(self.reach, gap)
        score = lambda f, n, loud: 0.9 * abs(n - note) + 3.0 * abs(loud - vel) + 9.0 / (self.clock - self.last.get(f, -99)) + self.rng.uniform(0, 1.6)
        f, n, _ = min((p for p in pool if abs(p[1] - note) <= reach), key=lambda p: score(*p))
        self.last[f] = self.clock
        if f not in self.mem:
            x = dsp.filt(dsp.load(self.src.lib(self.lib, f), 2)[:9 * SR], "highpass", self.low, 2)
            a = np.abs(x).max(1)
            x = x[max(0, int(np.argmax(a > 0.05 * a.max())) - int(0.006 * SR)):]
            k = int(0.04 * SR)
            e = np.sqrt(np.convolve((x[:3 * SR] ** 2).mean(1), np.ones(k) / k, "valid"))
            self.mem[f] = up2(x * 0.1 / (e.max() if pool is self.short else np.median(e[SR // 3:]))), astray(x.mean(1), n)
        x, off = self.mem[f]
        return x, note - n - off

    @staticmethod
    def read(x, semis, start):
        pos = 2 * start * SR + 2 * np.cumsum(2 ** (semis / 12))
        pos = np.minimum(pos, len(x) - 2)
        i = pos.astype(int)
        w = (pos - i)[:, None]
        y = x[i] * (1 - w) + x[i + 1] * w
        y[pos >= len(x) - 2] = 0
        return y

    def stroke(self, bus, notes, end, vel, to=None, swell=0.0, slide=0.0, flicks=(), release=0.045, soft=False, gain=1.0, vib=None):
        """notes: [(seconds, note), ...] in one bow, or (seconds, note, loudness). flicks: (seconds, length, half steps), a finger that touches the string and
        leaves again. slide: how many half steps below the first note the finger begins. soft: the bow is already lying on the string."""
        t0 = notes[0][0]
        N = int((end - t0 + release) * SR)
        at = np.arange(N) / SR
        bend = np.zeros(N) + 0.035 * smooth_noise(self.rng, N, 3)
        if slide:
            bend -= slide * np.clip(1 - at / self.rng.uniform(0.07, 0.12), 0, 1) ** 1.5
        for t, d, s in flicks:
            bend += s * np.clip(np.minimum((at - (t - t0)) / 0.004, ((t + d - t0) - at) / 0.006), 0, 1)
        if vib:
            bend += vib[1] * np.clip((at - vib[2]) / 0.5, 0, 1) * np.sin(2 * np.pi * vib[0] * (1 + 0.05 * smooth_noise(self.rng, N, 2)) * at)
        out = np.zeros((N, 2))
        edge = [n[0] - t0 for n in notes] + [end - t0 + release]
        j = self.join
        for i, (_, name, *_) in enumerate(notes):
            p = (m(name) if isinstance(name, str) else name) + self.rng.normal(0, 0.05)
            a, b = edge[i], edge[i + 1]
            long = b - a > (0.23 if i == 0 else 0)
            fade_in = np.clip((at - a) / j + 0.5, 0, 1) if i else np.ones(N)
            fade_out = np.clip((b - at) / j + 0.5, 0, 1) if i < len(notes) - 1 else np.ones(N)
            window = np.sin(np.pi / 2 * fade_in) * np.sin(np.pi / 2 * fade_out)
            s, e = max(0, int((a - j) * SR)), min(N, int((b + j) * SR))
            w = window[s:e, None]
            body = np.ones(e - s) if i or soft else np.zeros(e - s)
            if i == 0 and not soft:
                x, d = self.take(self.short, p, vel)
                y = self.read(x, d + bend[s:e], 0)
                if long:
                    over = np.clip((at[s:e] - self.bite) / 0.07, 0, 1)
                    body = np.sin(np.pi / 2 * over)
                    y *= np.cos(np.pi / 2 * over)[:, None]
                out[s:e] += y * w
            if i or long or soft:
                x, d = self.take(self.held, p, vel * 0.9)
                out[s:e] += 0.8 * self.read(x, d + bend[s:e], self.rng.uniform(0.35, 2.6)) * w * body[:, None]
            if i:           # the finger comes down: the string stops for a moment
                out *= (1 - 0.3 * np.exp(-((at - a) / 0.007) ** 2))[:, None]
        to = vel if to is None else to
        shape = [(n[0] - t0, n[2] ** 1.5) for n in notes if len(n) > 2] or [(0, vel ** 1.5)]
        g = np.interp(at, *zip(*shape, (max(end - t0, shape[-1][0] + 0.05), to ** 1.5))) * (1 + swell * np.sin(np.pi * np.clip(at / (end - t0), 0, 1)) ** 1.3)
        out = dsp.shelf(out, 1700, self.rng.normal(0, self.tint))            # no two breaths or bows have quite the same edge
        bus.add(gain * dsp.fade(out * g[:, None], 0.03 if soft else 0.002, release), t0)


class Breath(Line):
    """A flute blown by a person. One pressure, for each moment of a breath, drives everything a harder breath changes at once:
    loudness, brightness, the air in the tone and a little of the pitch. Notes that lead are pushed, passing notes are let go."""

    push, lo, hi, force = 0.38, 0.75, 0.93, 4.2

    def stroke(self, bus, notes, end, vel, to=None, swell=0.0, slide=0.0, flicks=(), release=0.045, soft=False, gain=1.0, vib=None, lean=None):
        """As in Line. lean: for each note, how much the player means it, from about -1 (passing) to 1 (leading)."""
        t0, rng = notes[0][0], self.rng
        release = release * float(np.clip(np.exp(rng.normal(0.25, 0.55)), 0.6, 3.2))        # no two notes are let go alike
        N = int((end - t0 + release) * SR)
        at = np.arange(N) / SR
        press = [n[2] if len(n) > 2 else vel for n in notes]
        if lean is not None:
            press = [0.75 + 0.4 * (v - 0.76) + self.push * w + rng.normal(0, 0.03) for v, w in zip(press, lean)]
        press, lo, hi = np.array(press), self.lo, self.hi
        press = np.where(press < lo, lo - 0.3 * (lo - press), np.where(press > hi, hi + 0.3 * (press - hi), press))       # soft, but still heard over the band
        edge = [n[0] - t0 for n in notes] + [end - t0]
        ts, ps = [], []
        for i, v in enumerate(press):
            a, d, last = edge[i], edge[i + 1] - edge[i], i == len(press) - 1
            if d > 0.55:            # a long note grows and falls, and its top is never at the same place
                points = (0, 0.86), (rng.uniform(0.28, 0.5), rng.uniform(1.0, 1.05)), (0.75, rng.uniform(0.86, 0.96)), (1, rng.uniform(0.58, 0.8) if last else 0.84)
            else:
                points = (0, 0.95), (min(0.4, 0.05 / d), 1.03), (1, rng.uniform(0.7, 0.92) if last else 0.93)
            ts += [a + q * d for q, _ in points]
            ps += [v * k for _, k in points]
        p = np.interp(at, ts, ps) * (1 + 0.022 * smooth_noise(rng, N, 5))
        k = int(0.018 * SR)
        p = np.convolve(np.pad(p, (k, k), "edge"), np.hanning(2 * k + 1) / np.hanning(2 * k + 1).sum(), "valid")
        bend = 0.03 * smooth_noise(rng, N, 3) + 0.36 * (p - 0.76) - 0.16 * np.clip((at - (end - t0)) / release, 0, 1)      # harder is higher, and a tail sinks
        if slide:
            bend -= slide * np.clip(1 - at / rng.uniform(0.07, 0.12), 0, 1) ** 1.5
        for t, d, h in flicks:
            bend += h * np.clip(np.minimum((at - (t - t0)) / 0.004, ((t + d - t0) - at) / 0.006), 0, 1)
        out, edge[-1] = np.zeros((N, 2)), end - t0 + release
        for i, (_, name, *_) in enumerate(notes):
            q = (m(name) if isinstance(name, str) else name) + rng.normal(0, 0.04)
            a, b, j = edge[i], edge[i + 1], self.join * rng.uniform(0.7, 1.4)
            long = b - a > (0.2 if i == 0 else 0)
            fade_in = np.clip((at - a) / j + 0.5, 0, 1) if i else np.ones(N)
            fade_out = np.clip((b - at) / j + 0.5, 0, 1) if i < len(notes) - 1 else np.ones(N)
            s, e = max(0, int((a - 2 * self.join) * SR)), min(N, int((b + 2 * self.join) * SR))
            w = (np.sin(np.pi / 2 * fade_in) * np.sin(np.pi / 2 * fade_out))[s:e, None] * 10 ** (-0.03 * max(0, q - 74))        # the top notes would shout
            body = np.ones(e - s) if i or soft else np.zeros(e - s)
            if i == 0 and not soft:
                x, d = self.take(self.short, q, press[0])
                y = self.read(x, d + bend[s:e], 0)
                if long:
                    over = np.clip((at[s:e] - self.bite) / 0.07, 0, 1)
                    body = np.sin(np.pi / 2 * over)
                    y *= np.cos(np.pi / 2 * over)[:, None]
                out[s:e] += y * w
            if i or long or soft:
                x, d = self.take(self.held, q, press[i])
                out[s:e] += 0.8 * self.read(x, d + bend[s:e], rng.uniform(0.35, 2.6)) * w * body[:, None]
            if i:
                out *= (1 - rng.uniform(0.15, 0.4) * np.exp(-((at - a) / 0.009) ** 2))[:, None]
        edgy = dsp.filt(out, "highpass", 1900, 1)
        out += edgy * np.clip(4.2 * (p - 0.76) + rng.normal(0, 0.08), -0.75, 0.9)[:, None]
        air = dsp.filt(dsp.filt(rng.standard_normal((N, 2)), "highpass", 1000, 1), "lowpass", 5000, 2)
        out += air * (0.05 * np.maximum(p - 0.7, 0) * np.clip(at / 0.02, 0, 1))[:, None]
        bus.add(gain * dsp.fade(out * (1.6 * p ** self.force)[:, None], 0.03 if soft else 0.002, release), t0)


def meaning(tune, per):
    """How much a player means each note of a tune, from about -1 to 1: more towards the middle of two bars, on the strong
    beats, on long notes and at the top; less on short steps between beats. tune: as in `sing`."""
    bar = per * (3 if per == 2 else 4)
    out = []
    for i, (b, c, n, p, *_, turn) in enumerate(tune):
        two = [m(q[3]) for q in tune if q[0] // 2 == b // 2]
        where = ((b % 2) * bar + (c + n / 2) * per) / (2 * bar)
        w = 0.35 * (2 * np.sin(np.pi * where ** 0.85) - 1.1)
        w += 0.5 if c == 0 else 0.22 if c in (1, 2, 3) else -0.2 if per == 4 and c == 1.5 else -0.55        # with the quick tunes the drums push there too
        w += 0.42 if n >= 1.5 else -0.25 if n <= 0.5 else 0
        w += 0.2 if m(p) == max(two) else -0.15 if m(p) == min(two) else 0
        w += 0.2 if i and m(p) - m(tune[i - 1][3]) >= 3 else 0
        out.append(float(np.clip(w + 0.12 * bool(turn), -1.4, 1.35)))
    return out


class Harp:
    """A small harp. Each string keeps its own small faults: a few hundredths of a half step, its own brightness and force. Each
    pluck lands at another place on the string, which takes other overtones out of it."""

    def __init__(self, src, seed):
        self.rng, self.now = np.random.default_rng(seed), {}
        self.line = Line(src, "breaths", r"Folk Harp/", r"Folk Harp/", (1, 1), seed + 1, reach=2, low=60)

    def pluck(self, bus, t, note, ring, vel):
        note = m(note) if isinstance(note, str) else note
        own = np.random.default_rng(note * 7919)
        x, d = self.line.take(self.line.short, note, vel)
        n = int(ring * SR)
        y = self.line.read(x, np.full(n, d + own.normal(0, 0.045)), 0)
        at = self.rng.uniform(0.06, 0.4) / (440 * 2 ** ((note - 69) / 12)) * SR
        k = int(at)
        z = np.zeros_like(y)
        z[k:] = y[:n - k]
        y = dsp.filt(y - self.rng.uniform(0.35, 0.85) * z, "lowpass", min(15000, 6500 * 2 ** (own.uniform(-0.7, 0.7) + self.rng.normal(0, 0.3) + 2.6 * (vel - 0.55))), 1)
        bus.add(dsp.fade(y * (vel ** 1.5 * 10 ** (own.normal(0, 1.3) / 20)), 0.0015, min(0.6, ring * 0.5)), t)

    def roll(self, bus, t, notes, ring, vel, spread=0.05):
        """A chord under the fingers of one hand: every string has its own moment and its own force."""
        for i, n in enumerate(notes):
            self.pluck(bus, t + spread * i * self.rng.uniform(0.7, 1.35), n, ring, vel * self.rng.uniform(0.82, 1.08))


class Skin:
    """Drums: many recordings, sorted from soft to loud, none played twice in a row, each stroke a hair higher or lower and brighter or duller."""

    def __init__(self, src, lib, files, seed, tune=0.0, cut=None):
        self.h, self.rng, self.last = lands.Hits(src, lib, files, tune, cut), np.random.default_rng(seed), []

    def hit(self, bus, t, vel=0.7, pan=0.0):
        n = len(self.h.s)
        want = vel * (n - 1)
        i = min((k for k in range(n) if k not in self.last[-2:]), key=lambda k: abs(k - want) + self.rng.uniform(0, 1.4))
        self.last.append(i)
        x = self.h.s[i]
        x = np.stack([dsp.resample(x[:, c], 2 ** (r / 12)) for r in [self.rng.normal(0, 0.18)] for c in (0, 1)], 1)
        x = dsp.filt(x, "lowpass", 2600 * 2 ** (2.6 * vel + self.rng.uniform(-0.4, 0.4)), 1)
        a = (pan + 1) * np.pi / 4
        bus.add(x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2), t, vel ** 1.6)


GIANT, SKIN = lands.GIANT, lands.SKIN


class Band:
    """The players of the three versions."""

    def __init__(self, src, seed):
        self.src, self.hall = src, lands.Hall(src)
        make = {
            "fiddle": lambda: Line(src, "strokes", r"Solo Violin/spic/", r"Solo Violin/Arco Vib/", (1, 0), seed + 1),
            "flute": lambda: Breath(src, "breaths", r"Baroque Tenor Recorder/Staccato/", r"Baroque Tenor Recorder/Sus", (1, 1), seed + 2, join=0.024, bite=0.06, tint=2.2),
            "pipe": lambda: Breath(src, "breaths", r"Baroque Alto Recorder/Staccato/", r"Baroque Alto Recorder/Sus", (1, 1), seed + 3, join=0.02, bite=0.05, tint=2.2),
            "deepflute": lambda: Breath(src, "breaths", r"Baroque Bass Recorder/Staccato/", r"Baroque Bass Recorder/Sus", (1, 1), seed + 4, low=90, join=0.03, bite=0.07, tint=1.6),
            "harp": lambda: Harp(src, seed + 5),
            "giant": lambda: Skin(src, "strokes", [GIANT + f"mallet/EthnicLargeMallet_hit_{f}.wav" for f in ("pp_1", "mf_1", "f_1", "ff_1", "ff_2")], seed + 6, tune=-3),
            "palm": lambda: Skin(src, "strokes", [GIANT + f"hand/EthnicLargeHand_hit_{f}.wav" for f in ("ppp_1", "ppp_2", "pp_1", "pp_2", "pp_3", "p_1", "mp_1", "mp_2", "mp_3", "f_1", "f_2", "f_4", "ff_1", "ff_2")], seed + 7, tune=4, cut=0.34),
            "bodhran": lambda: Skin(src, "breaths", [SKIN + f"Frame Drum/HDrum{s}_Hit{q}_v{v}_rr{r}_Sum.wav" for v in (2, 3) for q in ("Muted", "") for s in "LS" for r in (1, 2)], seed + 9, tune=-1.5, cut=0.3),
            "thump": lambda: Skin(src, "breaths", [SKIN + f"Bass Drum 2/bassdrum_hit_{f}.wav" for f in ("mp1", "mf1", "f", "ff")], seed + 10, cut=0.9),
        }
        self.make = make

    def __getattr__(self, name):
        if name not in self.__dict__["make"]:
            raise AttributeError(name)
        self.__dict__[name] = made = self.make[name]()
        return made


HEARD = {}          # the players of the last piece made, apart, for the measurements


def tidy(src, d):
    """One row for each library in the license list, by whichever of our two lists its files were found."""
    HEARD["stage"] = d
    for ours, name in (("strokes", "vsco"), ("breaths", "vcsl")):
        if ours in src.used:
            src.used[name] = src.used.pop(ours)


def ring(x, notes=("G3", "D4", "A4", "E5"), much=0.05, long=0.55):
    """The open strings of the fiddle that are not being played sound along, and go on when the bow leaves."""
    out = 0
    for n in notes:
        k = int(round(SR / (440 * 2 ** ((m(n) - 69) / 12))))
        a = 10 ** (-3 * k / SR / long)
        c = np.zeros(k + 2)
        c[0], c[k], c[k + 1] = 1, -a * 0.5, -a * 0.5
        out = out + signal.lfilter([1 - a], c, x, axis=0)
    return x + much * out * 6


SCALE = (0, 2, 4, 7, 9, 11, 1)          # G, A, B, C, C sharp, D, E: what a finger may flick up to


def above(note):
    n = m(note) if isinstance(note, str) else note
    return next(s for s in (2, 3, 4) if (n + s) % 12 in SCALE)


def sing(line, bus, T, tune, per, rng, joins=(), late=0.0, loose=0.006, soft=False, louder=1.0, up=0, slides=0.3, let_go=0.05, over=()):
    """Play a tune written in bars as breaths or bows. tune: (bar, beat, beats, note, loudness, cut). `per` is how many steps of T
    make a beat, and T counts from the first bar given. joins: the places in the list that are slurred to the note before.
    over: soft notes that a flute player would not let sink, because the band is thick under them."""
    bar = per * (3 if per == 2 else 4)
    first = tune[0][0]
    pos = [(b - first) * bar + c * per for b, c, *_ in tune]
    means = meaning(tune, per) if isinstance(line, Breath) else None
    for k in over if means else ():
        means[k] = max(means[k], 0.15)
    i = 0
    while i < len(tune):
        j = i + 1
        while j < len(tune) and j in joins:
            j += 1
        when = [T(pos[k], loose) + late for k in range(i, j)]
        end = T(pos[j - 1] + tune[j - 1][2] * per) + late
        gap = 0.0 if j < len(tune) and pos[j] - pos[j - 1] - tune[j - 1][2] * per < 0.1 else 0.05
        v = np.array([tune[k][4] for k in range(i, j)]) * louder * rng.uniform(0.93, 1.07) * rng.uniform(0.95, 1.05, j - i)
        v = np.clip(0.76 + (v - 0.76) * (1.5 if line.lib == "breaths" else 1), 0.3, 1)            # a flute player leans on some notes and lets others go
        flicks = [(t, rng.uniform(0.034, 0.05), above(tune[k][3])) for t, k in zip(when, range(i, j)) if tune[k][5]]
        held = end - when[-1]
        if held > 1.1 and rng.uniform() < 0.8:                  # a long note is not left lying: a finger touches it once
            flicks.append((when[-1] + held * rng.uniform(0.3, 0.45), 0.045, above(tune[j - 1][3])))
        line.stroke(bus, [(t, m(tune[k][3]) + up, float(w)) for t, k, w in zip(when, range(i, j), v)], end - gap, float(v[0]), to=float(v[-1]) * (0.7 if held > 0.8 else 0.95), swell=0.35 if held > 0.8 else 0.12,
                    slide=rng.uniform(0.4, 1.1) if rng.uniform() < slides else 0, flicks=flicks, release=let_go if gap == 0 else 0.13, soft=soft and i > 0, vib=(5.0, 0.1, 0.55) if held > 0.9 and line.lib == "strokes" else None,
                    **({"lean": means[i:j]} if means else {}))
        i = j


# The groove of each version: (place in beats, player, force). It begins in the first bar and has a strong beat, a middle one and light
# strokes between, as a bodhran player would beat it, always together with plucked strings. It is never a row of equal strokes.
IN_THREE = ((0, "low", 0.56), (0, "skin", 0.5), (0.53, "skin", 0.2), (1, "skin", 0.4), (1.53, "skin", 0.24), (2, "mid", 0.4), (2, "skin", 0.44), (2.53, "skin", 0.3))
IN_SIX = ((0, "low", 0.6), (0, "skin", 0.5), (0.35, "skin", 0.22), (0.68, "skin", 0.3), (1, "mid", 0.46), (1, "skin", 0.44), (1.35, "skin", 0.22), (1.68, "skin", 0.34))
IN_FOUR = ((0, "low", 0.58), (0, "skin", 0.5), (0.5, "skin", 0.22), (1, "skin", 0.42), (1.5, "skin", 0.28), (2, "mid", 0.44), (2, "skin", 0.44), (2.5, "skin", 0.22), (3, "skin", 0.42), (3.5, "skin", 0.32))


def groove(band, d, G, first, pattern, rng, much=1.0):
    """One bar of the drums, from beat `first`. The hands are never quite alike, and now and then a light stroke is left out."""
    for c, who, v in pattern:
        if v < 0.3 and rng.uniform() < 0.15:
            continue
        v *= much * rng.uniform(0.93, 1.07) if c % 1 == 0 else much * rng.uniform(0.82, 1.15)
        t = G.at(first + c, 0.003)
        if who == "skin":
            band.bodhran.hit(d["skin"], t, v, pan=0.3)
        else:                                       # the great drum, struck softly, with the round thump of another one under it
            band.giant.hit(d["drum"], t, v, pan=-0.15 if who == "low" else 0.25)
            band.thump.hit(d["deep"], t, v * (1 if who == "low" else 0.7))


def pipes(hall, bus, t0, t1, notes, vel, swell=0.0):
    """The drones of a bagpipe, as in lands.py, but the low one is the G3 recording played an octave slower (`lean`). The recording
    of the low pipe itself, G2, has a row of loud overtones up to 11 kHz, which stood in the music as thin tones that never moved."""
    for n in notes:
        t = t0
        while t < t1:
            d = min(5.0, t1 - t)
            hall.drone.play(bus, t, n, d, vel + swell * (t - t0) / (t1 - t0), attack=0.5, release=0.5, start=0.15, lean=12 if m(n) < 50 else 0)
            t += 5.0


def mellow(x):
    """The drones from further away, without the reed's edge, so that no single overtone of a held note stands out."""
    return dsp.filt(x, "lowpass", 1300, 2)


def tip(x):
    """The hand drum and the plucked bass as a small speaker needs them: a little drive gives overtones, and the tap of the stick stands out."""
    y = np.tanh(2.0 * x / max(1e-9, np.percentile(np.abs(x), 99.8))) * 0.3
    return dsp.bell(dsp.bell(y, 1100, 9, 0.5), 80, -3, 0.7)


def even(x, much=0.5, slow=0.35):
    """Bring the loud notes of a low flute nearer to its soft ones."""
    e = np.sqrt(np.maximum(signal.sosfiltfilt(signal.butter(1, 1 / slow, fs=SR, output="sos"), (x ** 2).mean(1)), 1e-12))
    on = np.median(e[e > 0.1 * e.max()])
    return x * np.minimum(1, (on / np.maximum(e, 1e-9)) ** much)[:, None]


def pluck(band, bus, t, note, long, vel, rng):
    """A plucked double bass. Neighbouring recordings are borrowed in turn, so that a repeated note is not the same sound again,
    and the finger lands at another place on the string each time, which takes other overtones out of it."""
    one, hz = dsp.Bus(long + 0.4), 440 * 2 ** (((m(note) if isinstance(note, str) else note) - 69) / 12)
    band.hall.pizz.play(one, 0, note, long, vel * rng.uniform(0.92, 1.06), release=0.25, det=rng.normal(0, 0.03), lean=int(rng.choice((-3, -1, 0, 1, 2, 4))))
    k = int(rng.uniform(0.08, 0.32) / hz * SR)
    y = one.b.copy()
    y[k:] -= rng.uniform(0.2, 0.6) * one.b[:-k]
    bus.add(dsp.shelf(y, 500, rng.normal(0, 2)), t)


def a(src):
    """The slow tune in G, 66 beats a minute in threes, 21 bars: two bars of groove, the flute, the fiddle's answer, two bars of
    groove, and the second half of the tune once more on the fiddle."""
    band, d, rng = Band(src, 100), Stage(64), np.random.default_rng(101)
    G = Grid(66, 2, 102, lilt=0.03)                 # a step is half a beat, six to a bar
    tune = [(b - 2, *n) for b, *n in lands.MORIVIK_CALM]
    answer = [(b - 10, *n) for b, *n in lands.MORIVIK_FIDDLE]
    slurs = (1, 2, 5, 6, 7, 10, 11, 13, 15, 16, 17)
    sing(band.flute, d["lead"], G.later(12), tune, 2, rng, joins=slurs, slides=0.4, loose=0.008, late=0.004, over=(16,))
    sing(band.fiddle, d["second"], G.later(60), answer, 2, rng, joins=(1, 2, 5, 6, 8, 9, 10), soft=True, slides=0.5, let_go=0.09, loose=0.008, late=0.004)
    again = [(b - 6, *n) for b, *n in lands.MORIVIK_CALM if b >= 6]
    sing(band.fiddle, d["second"], G.later(96), again, 2, rng, joins=(1, 2, 4, 6, 7, 8), soft=True, slides=0.5, let_go=0.09, loose=0.008, late=0.004)
    for k, long, n, v in ((60, 5.5, "E5", 0.6), (66, 5.5, "D5", 0.6), (72, 5.5, "C5", 0.58), (78, 5.6, "D5", 0.6), (84, 5.5, "B4", 0.62), (90, 5.4, "C5", 0.6), (96, 5.5, "B4", 0.58), (102, 5.5, "G4", 0.58), (108, 5.5, "A4", 0.58), (114, 5, "B4", 0.58)):
        band.flute.stroke(d["under"], [(G(k, 0.008), n)], G(k + long), v, to=v * 0.7, swell=0.35, release=0.2, slide=0.3 if rng.uniform() < 0.3 else 0)
    for k, long, n, v in ((60, 5, "D4", 0.42), (66, 3.4, "G4", 0.4), (70, 1.8, "D4", 0.38), (78, 5.5, "D4", 0.42), (96, 3, "G4", 0.4), (102, 3, "G4", 0.4), (114, 5, "D4", 0.42)):       # the bow takes an open string along now and then
        band.fiddle.stroke(d["second"], [(G(k, 0.008) + 0.012, n)], G(k + long), v, to=v * 0.75, swell=0.3, soft=True, release=0.2)
    CH = {"G": ("G2", "D3", "G3", "B3"), "F": ("F2", "C3", "F3", "A3"), "C": ("C3", "G3", "C4", "E4"), "D": ("D3", "A3", "D4", "E4"), "A": ("A2", "E3", "A3", "C4")}
    for b, name in enumerate("GFGFCDGCAGCGAGGFGCAGG"):
        lo, f, o, t = CH[name]
        k, alone = 6 * b, b in (0, 1, 14, 15)       # while nobody leads, the groove comes forward a little
        v = 0.72 if alone else 0.62
        rows = ((lo, f, o, t, m(o) + 12, t), (lo, o, t, f, m(f) + 12, o), (lo, f, t, o, m(f) + 12, t))
        for c, (n, w) in enumerate(zip(rows[b % 3], (1.08, 0.8, 0.98, 0.78, 1.0, 0.8))):
            if b == 20 and c > 4:
                continue
            if c == 0 and b % 4 in (0, 2):         # a hand laid over the strings: the lowest lands on the beat, the others just after it
                band.harp.roll(d["harp"], G(k, 0.003), (lo, f, o), 2.8, v, 0.022)
            else:
                band.harp.pluck(d["harp"], G(k + c, 0.004), n, 2.4, v * w * rng.uniform(0.8, 1.14))
        low = m(lo) - (12 if m(lo) > 47 else 0)
        pluck(band, d["bass"], G(k, 0.003), low, 1.5, 0.72, rng)
        if b < 20:
            pluck(band, d["bass"], G(k + 4, 0.004), m(f) - 12 if b % 2 else low, 0.8, 0.5, rng)
        groove(band, d, G, 3 * b, IN_THREE if b < 20 else IN_THREE[:7], rng, 1.12 if alone else 1)
    end = G(120)
    band.flute.stroke(d["under"], [(end, "G4")], end + 2.2, 0.6, to=0.4, swell=0.2, release=0.5)
    pipes(band.hall, d["pipes"], 0.05, end + 2.5, ("G2", "G3"), 0.52, 0.02)
    wind(d["wind"], 64, 104, 200, 800)
    d.length = end + 3.1
    room = dsp.space(2.3, 105, 160, 4600, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 106, 0.25), 2500, 1)
    x = d.mix({"lead": (0, 0.05, 0.24, reed), "second": (-0.5, -0.25, 0.22, ring), "under": (-8.5, 0.35, 0.26, reed), "harp": (-5, -0.4, 0.14, lambda x: dsp.shelf(x, 900, 4)), "drum": (-6.5, 0, 0.14, hide), "deep": (-14, 0, 0.06, None),
               "skin": (-9, 0.2, 0.1, tip), "pipes": (-14, 0.1, 0.08, mellow), "bass": (-9, 0, 0.04, tip), "wind": (-30, 0, 0, None)}, room, "lead")
    tidy(src, d)
    return finish(x, d.length, 0.03, 2.0, 34, 3.5)


def by_ear(tune, rng, much=0.55, most=3):
    """Which notes of a flute tune are slurred: small steps mostly are, wide ones and new thoughts are tongued."""
    out, run = set(), 1
    for i in range(1, len(tune)):
        (b0, c0, n0, p0, *_), (b1, c1, _, p1, *_) = tune[i - 1], tune[i]
        close = abs(m(p1) - m(p0)) <= 5 and n0 <= 1.6
        run = run + 1 if close and run < most and rng.uniform() < much else 1
        if run > 1:
            out.add(i)
    return out


def b(src):
    """The flute tune in A, 70 beats a minute in a slow six: two beats to a bar, three light parts to a beat. The bars counted here hold four
    beats, as the tune is written: one of groove, eight of tune, two in which the low flute answers, half of the tune again an
    octave lower with the small flute over it, one of groove, and the last stroke."""
    band, d, rng = Band(src, 200), Stage(64), np.random.default_rng(201)
    G = Grid(70, 4, 202, lilt=1 / 6)                # a step is a quarter of a beat; the lilt sets the half of a beat on its third part
    song = [(b - 3, *n) for b, *n in lands.MORIVIK_SONG if b >= 3]
    sing(band.flute, d["lead"], G.later(16), song, 4, rng, joins=by_ear(song, rng), slides=0.3, loose=0.008, late=0.004, over=(1, 11, 15, 25, 29))
    half = [n for n in song if n[0] < 4]
    sing(band.deepflute, d["low"], G.later(176), half, 4, rng, joins=by_ear(half, rng), slides=0.3, loose=0.008, late=0.004, up=-12)
    sing(band.pipe, d["high"], G.later(176), half, 4, rng, joins=by_ear(half, rng, 0.8), slides=0.2, loose=0.008, late=0.008)
    reply = [(0, 0, 1, "E4", 0.76, 0), (0, 1, 0.5, "G4", 0.78, 0), (0, 1.5, 0.5, "A4", 0.78, 0), (0, 2, 1.8, "E4", 0.76, 1), (1, 0, 1, "D4", 0.76, 0), (1, 1, 0.5, "E4", 0.76, 0), (1, 1.5, 0.5, "D4", 0.74, 0), (1, 2, 1.8, "A3", 0.76, 0)]
    sing(band.deepflute, d["low"], G.later(144), reply, 4, rng, joins=(1, 2, 5, 6, 7), slides=0.3, loose=0.008, late=0.004)
    for k, long, notes, v in ((16, 15, ((0, "E4"), (8, "C#4")), 0.6), (32, 15, ((0, "D4"), (8, "E4")), 0.6), (48, 15, ((0, "D4"), (8, "B3")), 0.6), (64, 14, ((0, "E4"),), 0.6), (80, 15, ((0, "A4"), (8, "E4")), 0.6), (96, 15, ((0, "D4"), (8, "B3")), 0.6),
                              (112, 15, ((0, "D4"), (8, "G4")), 0.6), (128, 14, ((0, "E4"), (8, "C#4")), 0.6)):
        band.deepflute.stroke(d["under"], [(G(k + c, 0.008), n) for c, n in notes], G(k + long), v, to=v * 0.8, swell=0.3, release=0.16)
    for k, long, n in ((0, 14, "E4"), (144, 14, "E5"), (160, 7, "D5"), (240, 14, "E4")):        # and where the low flute or nobody leads, one long note above
        band.flute.stroke(d["under"], [(G(k, 0.008), n)], G(k + long), 0.62, to=0.5, swell=0.3, release=0.2)
    walk = {"A": ("A2", "E2", "A2", "E3"), "GA": ("G2", "D3", "A2", "E3"), "G": ("G2", "D3", "G2", "B2"), "GE": ("G2", "D3", "E2", "B2"), "DE": ("D3", "A2", "E2", "B2")}
    for b, name in enumerate(("A", "A", "GA", "GE", "A", "A", "DE", "GE", "A", "A", "GA", "A", "GA", "GE", "A", "A", "A")):
        last = b == 16
        for c, n in enumerate(walk[name][:3 if last else 4]):
            pluck(band, d["bass"], G.at(4 * b + c, 0.003), n, 0.95, (0.74, 0.56, 0.68, 0.58)[c] * (1.1 if b in (0, 15) else 1), rng)
            if c in (1, 3) and not last and rng.uniform() < 0.6:           # a light pluck that leads into the next beat, on the lilt
                pluck(band, d["bass"], G.at(4 * b + c + 0.68, 0.005), m(n) + (12 if m(n) < 43 else 0), 0.3, 0.36, rng)
        for h in (0, 2):
            groove(band, d, G, 4 * b + h, IN_SIX if not (last and h) else IN_SIX[:2], rng, 1.12 if b in (0, 9, 10, 15) else 1)
    end = G.at(64)
    band.flute.stroke(d["lead"], [(end, "A4")], end + 1.7, 0.7, to=0.45, swell=0.2, release=0.5)
    pipes(band.hall, d["pipes"], 0.05, end + 2.3, ("A2", "A3"), 0.52, 0.02)
    wind(d["wind"], 64, 204, 200, 800)
    d.length = end + 3.4
    room = dsp.space(2.6, 205, 150, 4400, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 206, 0.25), 2500, 1)
    x = d.mix({"lead": (0, -0.05, 0.24, reed), "low": (-1, 0.2, 0.22, lambda x: breathy(even(x), 207, 0.25, 400, 2600)), "high": (-5, 0.35, 0.24, reed), "under": (-9, 0.3, 0.26, reed), "drum": (-5, 0, 0.16, hide), "deep": (-13, 0, 0.06, None),
               "bass": (-7.5, -0.1, 0.05, tip), "skin": (-8.5, 0.2, 0.1, tip), "pipes": (-13, 0.1, 0.08, mellow), "wind": (-30, 0, 0, None)}, room, "lead")
    tidy(src, d)
    return finish(x, d.length, 0.03, 2.0, 34, 5)


# --- real players ------------------------------------------------------------------------------------------

def level(x, much=0.45, slow=0.5):
    """Bring a recording made close to a microphone nearer to one loudness, slowly, as a hand on a slider would. The player's accents stay."""
    e = np.sqrt(np.maximum(signal.sosfiltfilt(signal.butter(1, 1 / slow, fs=SR, output="sos"), x ** 2), 1e-9))
    return x * (np.maximum(e, 0.02 * e.max()) / np.median(e)) ** -much


def pulses(x, step, tight=40):
    """The moments of a player's own pulse: the row of steps of about `step` seconds that goes through most note starts. Also how
    clearly a string was struck at each (1 is usual)."""
    hop = 110
    w = np.lib.stride_tricks.sliding_window_view(np.pad(x, 512), 1024)[::hop] * np.hanning(1024)
    s = np.log1p(np.abs(np.fft.rfft(w)) / np.percentile(np.abs(x), 99.9))[:, 5:200]
    f = np.pad(np.maximum(s[4:] - s[:-4], 0).sum(1), (2, 2))
    f = np.maximum(f - np.convolve(f, np.ones(161) / 161, "same"), 0)
    f /= f.std()
    p = step * SR / hop
    lag = np.arange(int(p * 0.65), int(p * 1.45) + 1)
    pen = -tight * np.log(lag / p) ** 2
    best, back = f.copy(), np.full(len(f), -1)
    for t in range(lag[-1], len(f)):
        c = best[t - lag] + pen
        k = int(np.argmax(c))
        best[t], back[t] = f[t] + c[k], t - lag[k]
    t = len(f) - int(p) + int(np.argmax(best[len(f) - int(p):]))
    out = [t]
    while back[t] > 0:
        t = back[t]
        out.append(t)
    out = np.array(out[::-1])
    return out * hop / SR, np.array([f[max(0, i - 6):i + 7].max() for i in out])


def onto(x, marks, seconds, keep=0.045, reach=0.007):
    """Move a recording onto other times without changing its pitch. marks: (time in the recording, time wanted), one for each
    note start. The first `keep` seconds of a note stay as they were played, and what follows is made longer or shorter: short
    overlapping pieces are laid down again, each at the place within `reach` seconds where its waves meet those before it."""
    src, dst = [], []
    for i, (s, t) in enumerate(marks):
        src += [s - 0.012, s + keep]
        dst += [t - 0.012, t + keep]
    src += [src[-1] + 60]
    dst += [dst[-1] + 60]
    N = int(0.05 * SR) // 2 * 2
    H, r = N // 2, int(reach * SR)
    w = np.sin(np.pi * (np.arange(N) + 0.5) / N) ** 2
    x = np.pad(x, (N, 2 * N + int(2 * reach * SR)))
    out, last = np.zeros(int(seconds * SR) + 2 * N), None
    for i in range(int(seconds * SR) // H):
        mid = i * H / SR
        p = int(np.interp(mid, dst, src) * SR) - H + N
        if p < 0 or p + N + r >= len(x):
            last = None
            continue
        if last is not None:
            want, near = last + H, x[max(0, p - r):p + r + N]
            if abs(want - p) <= 2:
                p = want                    # nothing to change here
            elif want + N < len(x):
                a = x[want:want + N] * w
                c = signal.correlate(near, a, "valid", "fft") / np.sqrt(signal.fftconvolve(near ** 2, np.ones(N), "valid") + 1e-9)
                off = np.arange(len(c)) + max(0, p - r) - p
                p = p + int(off[int(np.argmax(c / (np.abs(c).max() + 1e-12) - 0.15 * np.abs(off) / r))])
        out[i * H:i * H + N] += x[p:p + N] * w
        last = p
    return out[H:H + int(seconds * SR)]


def phrase(d, bus, x, G, marks, start, stop, rise, fall, gain=0.5):
    """Lay a phrase of a recording over the beat. marks: (second in the recording, step of the grid). It is cut from `start` to `stop`."""
    t0 = G(marks[0][1]) - (marks[0][0] - start)
    length = G(marks[-1][1]) + (stop - marks[-1][0]) - t0
    y = onto(x[int(start * SR):int((stop + 0.2) * SR)], [(s - start, G(k, 0.005) + 0.004 - t0) for s, k in marks], length)
    d[bus].add(dsp.fade(y, rise, fall) * gain, t0)
    HEARD.setdefault("moved", []).append((bus, [(s1 - s0, G(k1) - G(k0)) for (s0, k0), (s1, k1) in zip(marks, marks[1:])]))


FLUTE_OVER_GUITAR = [       # in D with six notes and an F natural, written for this piece: (round of 16 pulses, pulse, pulses, note, loudness, cut)
    (1, 0, 3, "A4", 0.74, 1), (1, 3, 1, "D5", 0.7, 0), (1, 4, 2, "E5", 0.78, 0), (1, 6, 2, "F5", 0.84, 0), (1, 8, 2, "E5", 0.78, 1), (1, 10, 1, "D5", 0.72, 0), (1, 11, 1, "C5", 0.7, 0), (1, 12, 3.5, "A4", 0.74, 0),
    (2, 0, 3, "G4", 0.74, 0), (2, 3, 1, "A4", 0.7, 0), (2, 4, 2, "C5", 0.76, 1), (2, 6, 2, "E5", 0.8, 0), (2, 8, 6, "D5", 0.78, 1),
    (5, 0, 3, "F5", 0.84, 1), (5, 3, 1, "E5", 0.76, 0), (5, 4, 2, "D5", 0.76, 0), (5, 6, 2, "E5", 0.8, 0), (5, 8, 3, "G5", 0.9, 1), (5, 11, 1, "F5", 0.8, 0), (5, 12, 3.5, "E5", 0.8, 0),
    (6, 0, 2, "D5", 0.8, 1), (6, 2, 2, "C5", 0.74, 0), (6, 4, 2, "A4", 0.74, 0), (6, 6, 2, "C5", 0.78, 0), (6, 8, 5, "D5", 0.82, 1)]


def c(src):
    """People really playing, 68 beats a minute in fours, 16 bars. The guitar goes through the whole piece, each pulse of it
    moved onto the beat. Two fiddlers take turns over it with short phrases, and a flute with two, and between them there
    are a few beats of only the groove."""
    band, d, rng = Band(src, 300), Stage(64), np.random.default_rng(301)
    HEARD.pop("moved", None)
    G = Grid(68, 4, 302)                            # a step is a sixteenth, sixteen to a bar and to a round of the guitar
    g = dsp.load(src.freesound("dadgad"), 2).mean(1)
    beat, picked = pulses(g, 0.2295)
    first = int(np.argmin(np.abs(beat - 19.51)))    # a round of the guitar begins here, and every sixteen pulses before and after
    low = 2 ** (-0.15 / 12)                         # it is tuned 0.15 of a half step high
    g, beat = dsp.resample(dsp.filt(g, "highpass", 75), low), beat / low
    # Seven rounds as they were played, then eight rounds and the player's own ending. The one join lies just before a round begins.
    for r0, n, bar, fall in ((first - 32, 112, 0, 0.05), (first - 16, 138, 7, 0.4)):
        own = beat[r0:r0 + n + 1] - np.convolve(np.pad(beat[r0:r0 + n + 1], 4, "reflect", reflect_type="odd"), np.ones(9) / 9, "valid")     # how far the player's hand strayed from the pulse around it
        marks = [(beat[r0 + i], G(16 * bar + i) + float(np.clip(0.4 * own[i], -0.007, 0.007))) for i in range(min(n + 1, len(beat) - r0)) if i % 16 == 0 or picked[r0 + i] > 1]     # only where a string was really struck
        t0, s0 = marks[0][1] - 0.03, marks[0][0] - 0.03
        length = marks[-1][1] - t0 + (0.0 if bar == 0 else 0.5)
        y = onto(g[int(s0 * SR):int((marks[-1][0] + 1) * SR)], [(s - s0, t - t0) for s, t in marks], length)
        d["guitar"].add(dsp.fade(y, 0.02, fall) * 0.5, t0)
        HEARD.setdefault("moved", []).append(("guitar", [(s1 - s0, t1 - t0) for (s0, t0), (s1, t1) in zip(marks, marks[1:])]))

    up = 2 ** (0.1 / 12)
    imp = level(dsp.filt(dsp.resample(dsp.load(src.freesound("improv"), 2).mean(1), up), "highpass", 170))
    air = level(dsp.filt(dsp.load(src.freesound("slowair"), 2)[:int(38.5 * SR), 0], "highpass", 150))          # (the two sides of its file cancel each other, so one side is used)
    say = lambda bar, *marks: [(s / up, 16 * bar + k) for s, k in marks]
    phrase(d, "second", imp, G, say(1, (24.85, 12), (25.30, 14), (25.83, 16), (27.26, 23), (27.435, 24), (28.39, 28)), 24.8 / up, 31.5 / up, 0.05, 0.6)
    phrase(d, "lead", air, G, [(s, 16 * 5 + k) for s, k in ((1.15, 14), (1.62, 16), (2.46, 20), (3.17, 24), (3.82, 26), (4.20, 28), (4.64, 30), (5.14, 32), (8.80, 50), (9.30, 52), (9.67, 54), (10.12, 56))], 1.1, 12.0, 0.05, 0.3)
    phrase(d, "lead", air, G, [(s, 16 * 12 + k) for s, k in ((22.35, 0), (24.29, 8), (24.71, 10), (25.13, 12), (26.17, 16), (27.81, 24))], 22.34, 28.5, 0.06, 0.25)
    phrase(d, "second", imp, G, say(14, (32.93, 10), (33.375, 12), (33.82, 14), (34.35, 16)), 32.9 / up, 36.6 / up, 0.05, 0.8)

    for part, bar in (((1, 2), 4), ((5, 6), 9)):
        tune = [(r - part[0], p / 4, n / 4, q, v, c) for r, p, n, q, v, c in FLUTE_OVER_GUITAR if r in part]
        sing(band.flute, d["flute"], G.later(16 * bar), tune, 4, rng, joins=by_ear(tune, rng, 0.7), slides=0.3, loose=0.008, late=0.004, over=tuple(range(len(tune))))
    for bar, long, n in ((0, 14, "D4"), (3, 15, "A4"), (6, 15, "D4"), (7, 15, "A3"), (11, 15, "A4"), (12, 15, "E4"), (13, 15, "A3"), (14, 9, "D4")):        # a low flute lies under the fiddles
        band.deepflute.stroke(d["low"], [(G(16 * bar, 0.008), n)], G(16 * bar + long), 0.6, to=0.45, swell=0.35, release=0.25)
    for bar in range(16):
        last = bar == 15
        for c, n, v in ((0, "D2", 0.74), (2, "A2", 0.6)) + (() if last else ((3, "D3", 0.46), (3.5, "A2", 0.4)) if bar % 2 else ((3, "A2", 0.46),)):
            pluck(band, d["bass"], G.at(4 * bar + c, 0.003), n, 1.6 if c == 0 else 0.8, v, rng)
        groove(band, d, G, 4 * bar, IN_FOUR if not last else IN_FOUR[:7], rng, 1.08 if bar < 2 else 1)
    end = G(16 * 15)
    pipes(band.hall, d["pipes"], 0.05, end + 2.3, ("D3", "A3"), 0.5, 0.02)
    wind(d["wind"], 64, 304, 200, 800)
    d.length = end + 4.0
    room = dsp.space(2.4, 305, 160, 4600, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 306, 0.25), 2500, 1)
    x = d.mix({"lead": (0, -0.1, 0.16, None), "second": (0, -0.2, 0.22, None), "guitar": (-2.5, 0.15, 0.1, None), "flute": (0.5, 0.25, 0.22, reed), "low": (-9, 0.3, 0.24, lambda x: breathy(x, 307, 0.25, 400, 2600)), "drum": (-5.5, 0, 0.14, hide),
               "deep": (-13, 0, 0.06, None), "bass": (-8, -0.1, 0.04, tip), "skin": (-9, 0.2, 0.1, tip), "pipes": (-15, 0.1, 0.08, None), "wind": (-30, 0, 0, None)}, room, "lead")
    tidy(src, d)
    return finish(x, d.length, 0.03, 2.0, 34, 2.5)
