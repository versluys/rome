"""Three versions of Morivik's music for the listening page (#403). Eric wrote of the first pieces: "The strings for the
three new factions sound too robotic." A plays the same tunes with a fiddle built from bow strokes, B gives the piece to
drums and wooden flutes, and C is built around two recordings of people playing.

docs/audio/options-morivik.md lists the sources, the measurements and what is weak. Nobody who works on this can hear it."""
import re

import numpy as np
from scipy import signal

import dsp
import lands
import sources
from dsp import SR
from lands import NOTE, Stage, astray, breathy, finish, hide, m, pipes, smooth_noise, wind

# More of two libraries we already use, at the same commits. They have lists of their own, so the lists of the game's music stay as they are.
sources.LIBS |= {"strokes": sources.LIBS["vsco"], "breaths": sources.LIBS["vcsl"]}
sources.FREESOUND |= {      # read on Dec 28, 2026. Each page says CC0, and each author writes that it is their own playing
    "slowair": {"id": 90061, "user": 1454243, "by": "cottager", "title": "mournful violin2.aif", "made": "the author playing a slow air on a violin, for a book on tape"},
    "dadgad": {"id": 91983, "user": 1454243, "by": "cottager", "title": "balalaika-esque.aiff", "made": "the author playing a small old guitar with 14 strings, tuned D A D G A D"},
    "improv": {"id": 276887, "user": 5315012, "by": "christopherbrooks", "title": "violin improv.wav", "made": "the author improvising on an old Italian violin in his living room"},
}

HOW = {
    "a": "The tunes you know. The fiddle now has real short bow strokes, slurs and slides, and nobody plays to a clock. Listen to the reel.",
    "b": "Great drums and wooden flutes carry it over pipe drones. No fiddle, no harp, one long low string. Listen for the space between strokes.",
    "c": "Real people: a fiddle air, then a 14-string guitar, each in the player's own time. The drums and flute follow them.",
}
OWN = "Original score written in scripts/audio/options_morivik.py"
DID = {
    "a": f"{OWN}; the tunes are those of the first Morivik pieces. Single notes and short bow strokes from the libraries, joined into slurs, brought in tune, shaped, mixed and given an echo. The breath in the flute is made in code.",
    "b": f"{OWN}; the tunes are those of the first Morivik pieces. Single notes from the libraries, joined into slurs, brought in tune, shaped, mixed and given an echo. The breath in the flutes is made in code.",
    "c": f"{OWN}, around whole phrases cut from three recordings of people playing, kept at their own speed and pitch, except that the improvised phrases are raised by a tenth of a half step. Drums, flute and drones from the libraries; mixed and given an echo.",
}


# --- people, not clocks ------------------------------------------------------------------------------------

class Feel:
    """Where the beats fall when a person leads. Each step of the tune's smallest note may bend; a phrase leans forward and
    settles; before some phrases there is a breath. The numbers come from a real fiddler's reel, see docs/audio/options-morivik.md."""

    def __init__(self, t0, step, count, seed, phrase=16, lean=0.02, wander=0.011, breaths=(), breath=0.07, lilt=0.0, slow=0):
        rng = np.random.default_rng(seed)
        self.rng, self.step, self.lilt = rng, step, lilt
        k = np.arange(count + 1)
        arc = -lean * np.sin(2 * np.pi * (k % phrase) / phrase)               # quicker at first, slower at the end of the phrase
        drift = signal.sosfiltfilt(signal.butter(1, 0.12, output="sos"), rng.standard_normal(count + 1)) * wander * 3
        d = step * (1 + arc + drift)
        for b in breaths:
            d[b - 1] += breath
        if slow:
            d[-slow:] *= np.linspace(1, 1.28, slow)
        self.at = t0 + np.concatenate([[0], np.cumsum(d)])

    def __call__(self, k, loose=0.0):
        """The time of step k (it may lie between two steps). `loose` is how far one player strays from the others, in seconds."""
        i = np.interp(k, np.arange(len(self.at)), self.at)
        near = round(k)
        if self.lilt and near % 2 and abs(k - near) < 0.1:
            i += self.lilt * self.step
        return float(i + (np.clip(self.rng.normal(0, loose), -2.2 * loose, 2.2 * loose) if loose else 0))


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
        at = self.rng.uniform(0.1, 0.32) / (440 * 2 ** ((note - 69) / 12)) * SR
        k = int(at)
        z = np.zeros_like(y)
        z[k:] = y[:n - k]
        y = dsp.filt(y - self.rng.uniform(0.35, 0.7) * z, "lowpass", min(15000, 6500 * 2 ** (own.uniform(-0.7, 0.7) + 2.6 * (vel - 0.55))), 1)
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

    def __init__(self, src, seed, blown=Breath):
        self.src, self.hall = src, lands.Hall(src)
        make = {
            "fiddle": lambda: Line(src, "strokes", r"Solo Violin/spic/", r"Solo Violin/Arco Vib/", (1, 0), seed + 1),
            "flute": lambda: blown(src, "breaths", r"Baroque Tenor Recorder/Staccato/", r"Baroque Tenor Recorder/Sus", (1, 1), seed + 2, join=0.024, bite=0.06, tint=2.2),
            "pipe": lambda: blown(src, "breaths", r"Baroque Alto Recorder/Staccato/", r"Baroque Alto Recorder/Sus", (1, 1), seed + 3, join=0.02, bite=0.05, tint=2.2),
            "deepflute": lambda: blown(src, "breaths", r"Baroque Bass Recorder/Staccato/", r"Baroque Bass Recorder/Sus", (1, 1), seed + 4, low=90, join=0.03, bite=0.07, tint=1.6),
            "harp": lambda: Harp(src, seed + 5),
            "giant": lambda: Skin(src, "strokes", [GIANT + f"mallet/EthnicLargeMallet_hit_{f}.wav" for f in ("pp_1", "mf_1", "f_1", "ff_1", "ff_2")], seed + 6, tune=-3),
            "palm": lambda: Skin(src, "strokes", [GIANT + f"hand/EthnicLargeHand_hit_{f}.wav" for f in ("ppp_1", "ppp_2", "pp_1", "pp_2", "pp_3", "p_1", "mp_1", "mp_2", "mp_3", "f_1", "f_2", "f_4", "ff_1", "ff_2")], seed + 7, tune=4, cut=0.34),
            "sticks": lambda: Skin(src, "strokes", [GIANT + f"sticks/EthnicLargeSticks_hit_{f}.wav" for f in ("ppp_1", "ppp_2", "pp_1", "p_1", "mp_1", "mf_1", "mf_2", "f_1", "f_2", "fff_1")], seed + 8),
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


def ruff(player, bus, t, n, each, v0, v1, rng, pan=0.0):
    """Quick strokes that run up to the stroke at t. The hands are not alike."""
    for i in range(n):
        player.hit(bus, t - (n - i) * each * (1 + 0.05 * rng.normal()), (v0 + (v1 - v0) * i / max(1, n - 1)) * (1 if i % 2 else 0.86) * rng.uniform(0.92, 1.06), pan=pan * (-1) ** i)


def great(band, d, t, v, rng, wide=0.35):
    """One stroke of the great drums: two or three players who never land together."""
    band.giant.hit(d["drum"], t, v, pan=-0.15)
    band.giant.hit(d["drum"], t + rng.uniform(0.012, 0.03), v * rng.uniform(0.68, 0.85), pan=wide)
    if v > 0.6:
        band.thump.hit(d["deep"], t + rng.uniform(-0.004, 0.008), v)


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


def reel_bows(line, bus, T, bars, rng, late=0.0, vel=1.0, drones=True, first=0, up=0, only=None, slur=(0.45, 0.4, 0.15)):
    """A reel as a fiddler bows it: some notes with a bow of their own, some in pairs or threes under one bow, with a new bow
    where the reel wants a push. A long note is turned by the fingers alone. On the pushes the bow takes an open string with it."""
    notes = lands.reel(bars)
    push = {0: 1.0, 6: 0.95, 8: 0.9, 14: 0.93, 3: 0.86}
    i = 0
    while i < len(notes):
        want, j = int(rng.choice((1, 2, 3), p=slur)), i + 1
        while j < len(notes) and j - i < want and notes[j][1] not in (0, 6, 8) and notes[j - 1][2] == 1:
            j += 1
        b, at, n, p, turn = notes[i]
        k = b * 16 + at
        phrase = 0.86 + 0.2 * np.sin(np.pi * ((k % 32) + 2) / 32)          # louder towards the middle of the two bars
        v = push.get(at, 0.76 if at % 2 == 0 else 0.7) * phrase * vel * rng.uniform(0.92, 1.07)
        if only and at not in only:
            i = j
            continue
        when = [T(notes[q][0] * 16 + notes[q][1], 0.0055) + late for q in range(i, j)]
        lb, la, ln, lp, _ = notes[j - 1]
        end = T(lb * 16 + la + ln) + late
        flicks = []
        if n >= 2:                               # a roll: the note, a touch from above, the note, a touch from below
            d = end - when[0]
            flicks.append((when[0] + d * rng.uniform(0.28, 0.36), rng.uniform(0.032, 0.045), above(p)))
            if n == 2:
                flicks.append((when[0] + d * rng.uniform(0.62, 0.7), rng.uniform(0.03, 0.04), -2))
        elif turn or rng.uniform() < 0.05:
            flicks.append((when[0], rng.uniform(0.03, 0.042), above(p)))
        off = rng.uniform(0.008, 0.03)
        pitches = [m(notes[q][3]) + up for q in range(i, j)]
        line.stroke(bus, list(zip(when, pitches)), end - off, v, to=v * (0.86 if n > 1 else 0.92), slide=rng.uniform(0.3, 0.9) if at in (0, 8) and rng.uniform() < 0.4 else 0, flicks=flicks, release=0.035)
        if drones and at in (0, 6, 8, 14, 3, 11) and rng.uniform() < (0.8 if at in (0, 8) else 0.45):
            home = (first + b) % 2 == 0          # the odd bars lie on G
            low = pitches[0]
            string = "A4" if low > 70 and home else "E5" if low == 69 and home else "D4" if low in (67, 71, 69) else "A4" if low == 64 else None
            if string:
                line.stroke(bus, [(when[0] + rng.uniform(0, 0.008), string)], end - off, v * rng.uniform(0.5, 0.68), release=0.05)
        i = j


def a(src):
    """The tunes of the two first pieces, one after the other: the slow one in G for flute and then fiddle, and the reel in A."""
    band, d, rng = Band(src, 100, Line), Stage(62), np.random.default_rng(101)
    q = 60 / 63
    calm = Feel(0.35, q / 2, 57, 102, phrase=12, lean=0.03, wander=0.014, breaths=(6, 30, 53), breath=0.13, slow=5)
    # Bars of six half beats. One bar of drum and harp, four of flute, four of fiddle, half a bar of breath.
    tune = [(b - 2, c, n, p, v, g) for b, c, n, p, v, g in lands.MORIVIK_CALM if b < 6]
    air = [(b - 10, c, n, p, v, g) for b, c, n, p, v, g in lands.MORIVIK_FIDDLE]
    sing(band.flute, d["lead"], lambda k, loose=0: calm(k + 6, loose), tune, 2, rng, joins=(1, 2, 5, 6, 7), slides=0.5)
    sing(band.fiddle, d["second"], lambda k, loose=0: calm(k + 30, loose), air, 2, rng, joins=(1, 2, 5, 6, 8, 9, 10), soft=True, slides=0.6, let_go=0.09)
    for k, n, long in ((30, "D4", 4), (36, "G4", 3), (48, "D4", 5)):       # the open string beside the tune
        band.fiddle.stroke(d["second"], [(calm(k) + 0.03, n)], calm(k + long), 0.4, to=0.3, swell=0.3, soft=True, release=0.2)
    for k, long, n, v in ((30, 5.6, "D5", 0.5), (36, 3.6, "D5", 0.52), (40, 2.0, "E5", 0.52), (42, 2.8, "G5", 0.6), (45, 2.9, "E5", 0.56), (48, 5, "D5", 0.52)):
        band.flute.stroke(d["lead"], [(calm(k) + 0.02, n)], calm(k + long), v, to=v * 0.7, swell=0.4, release=0.2, slide=0.4 if n == "G5" else 0)
    chords = [("G2", "D3", "G3", "B3"), ("G2", "D3", "G3", "B3"), ("F2", "C3", "F3", "A3"), ("C3", "G3", "C4", "E4"), ("D3", "A3", "D4", "E4"),
              ("C3", "G3", "C4", "E4"), ("G2", "D3", "G3", "B3"), ("A2", "E3", "A3", "C4"), ("G2", "D3", "G3", "B3")]
    for b, (lo, f, o, t) in enumerate(chords):
        k, v = 6 * b, 0.6 + 0.03 * (b % 4)
        if b % 4 == 1 or b == 8:                 # the phrase begins with a hand laid on the strings, and then the harp waits
            band.harp.roll(d["harp"], calm(k) - 0.09, (lo, f, o, t, m(o) + 12), 3.2, v, 0.055)
            row = ((3, f, 0.8), (4, o, 0.86), (5, t, 0.95)) if b < 8 else ()
        else:
            row = ((0, lo, 1.05), (1, f, 0.8), (2, o, 0.9), (3, m(t if b % 2 else f) + 12, 1.0), (4, t, 0.78), (5, o, 0.86)) if b % 4 != 0 or b == 0 else ((0, lo, 1.05), (1, o, 0.85), (2, t, 0.9), (3, m(o) + 12, 1))
        for c, n, w in row:
            band.harp.pluck(d["harp"], calm(k + c, 0.009), n, 2.4, v * w * rng.uniform(0.9, 1.08))
        if b >= 5:
            band.hall.cello.play(d["low"], calm(k) - 0.05, lo, calm(k + 6) - calm(k) + 0.1, 0.44, end=0.56 if b % 2 else 0.4, attack=0.35, release=0.5)
    strokes = {0: ((0, 0.6), (4.5, 0.42)), 1: ((0, 0.62), (4.5, 0.44), (5, 0.5)), 2: ((0, 0.6), (3.5, 0.4)), 3: ((0, 0.66), (4, 0.42), (5.33, 0.5)), 4: ((0, 0.62), (3, 0.42)), 5: ((0, 0.72), (3, 0.42), (4.5, 0.52), (5, 0.58), (5.5, 0.62)),
               6: ((0, 0.7), (3.33, 0.46)), 7: ((0, 0.74), (3, 0.44), (4, 0.52)), 8: ((0, 0.72), (2.5, 0.42))}
    for b, row in strokes.items():
        for c, v in row:
            (great(band, d, calm(6 * b + c, 0.012), v, rng) if c == 0 else band.giant.hit(d["drum"], calm(6 * b + c, 0.012), v, pan=-0.3 if c < 4 else 0.35))
        if b >= 3 and b < 8:
            for c in ((1, 2.67) if b % 2 else (2, 4.67)):
                band.palm.hit(d["hand"], calm(6 * b + c, 0.012), 0.42, pan=0.4)
    for b in (3, 5, 7):
        ruff(band.sticks, d["sticks"], calm(6 * b), 5, 0.086, 0.28, 0.6, rng, 0.3)

    # The reel. Everybody follows the fiddle, a little behind it.
    s16, t0 = 60 / 112 / 4, calm(54) + 0.1
    go = Feel(t0, s16, 13 * 16 + 8, 103, phrase=32, lean=0.015, wander=0.014, breaths=(16, 48, 80, 112, 144, 176), breath=0.02, lilt=0.05, slow=6)
    R = lands.MORIVIK_REEL
    bars = [R[0], R[1], R[2], R[3], R[4], R[5], R[6], R[7], R[0], R[1], R[6], R[7]]
    lead = lambda k, loose=0: go(k + 16, loose)
    ruff(band.sticks, d["sticks"], go(1), 9, 0.1, 0.2, 0.7, rng, 0.3)           # the drums carry the change of key
    for k, v in ((1, 0.84), (4, 0.62), (7, 0.76), (10, 0.7), (12, 0.66), (13, 0.7), (14, 0.78), (15, 0.84)):
        band.giant.hit(d["drum"], go(k, 0.006), v, pan=0.3 if k % 2 else -0.2)
    ruff(band.sticks, d["sticks"], go(16), 8, s16 * 0.7, 0.36, 0.78, rng, 0.3)
    reel_bows(band.fiddle, d["lead2"], lead, bars, rng)
    reel_bows(band.pipe, d["answer"], lambda k, loose=0: lead(k + 128, loose + 0.004), bars[8:], rng, late=0.009, vel=0.86, drones=False, slur=(0.25, 0.45, 0.3))
    for k, long, n in ((0, 12, "A4"), (16, 7, "B4"), (24, 8, "D5"), (32, 14, "C#5"), (48, 14, "B4"), (64, 14, "E5"), (80, 14, "D5"), (96, 14, "E5"), (112, 12, "D5")):       # until the flute joins the reel it holds long notes under it
        band.flute.stroke(d["answer"], [(lead(k) + 0.01, n)], lead(k + long), 0.6, to=0.5, swell=0.3, release=0.12)
    tones = {"A": ("A2", "E3", "A3", "C#4", "E4"), "G": ("G2", "D3", "G3", "B3", "D4")}
    for b in range(12):
        full, k = b >= 4, 16 * b
        ch = [tones["G" if b % 2 else "A"], tones["A" if b in (3, 7, 11) else "G" if b % 2 else "A"]]
        shape = ((0, 1.0), (6, 0.8), (12, 0.86)) if b % 4 in (0, 2) else ((0, 0.96), (3, 0.6), (8, 0.84), (14, 0.74)) if b % 4 == 1 else ((0, 1.0), (6, 0.76), (10, 0.8), (12, 0.66), (13, 0.7), (14, 0.78), (15, 0.86))
        for c, w in shape:
            t = lead(k + c, 0.007) + 0.006
            great(band, d, t, 0.78 * w + 0.12 * full, rng) if w > 0.79 else band.giant.hit(d["drum"], t, 0.78 * w + 0.12 * full, pan=0.3)
        for c in range(16):                      # the hand drum breathes with the reel and leaves holes
            w = {0: 0.62, 3: 0.55, 6: 0.62, 8: 0.5, 10: 0.5, 11: 0.4, 14: 0.62}.get(c, 0.28)
            if w < 0.3 and rng.uniform() < (0.45 if b < 4 else 0.2):
                continue
            band.bodhran.hit(d["roll"], lead(k + c, 0.006) + 0.008, w * rng.uniform(0.85, 1.12) + 0.08 * full, pan=0.35)
        for i, c in enumerate((0, 6, 8, 12) if b % 2 else (0, 4, 6, 10, 14)):
            c4 = ch[c // 8]
            if i == 0:
                band.harp.roll(d["harp"], lead(k) - 0.01, (c4[0], c4[1], c4[3], c4[4]), 1.1, 0.7, 0.016)
            else:
                band.harp.pluck(d["harp"], lead(k + c, 0.008) + 0.006, m(c4[(2, 4, 1, 3, 4)[i]]) + (12 if i % 2 else 0), 0.8, 0.62 + 0.06 * rng.normal())
        for h in (0, 1):
            band.hall.pizz.play(d["bass"], lead(k + 8 * h, 0.006) + 0.004, ch[h][0], 0.75, 0.7 + 0.06 * rng.normal(), release=0.15)
        if full:
            band.hall.cello.play(d["low"], lead(k) - 0.02, ch[0][0], lead(k + 16) - lead(k), 0.5, end=0.62, attack=0.14, release=0.2)
        if b in (4, 8):
            ruff(band.sticks, d["sticks"], lead(k), 7, s16 / 1.5, 0.34, 0.72, rng, 0.3)
    end = lead(12 * 16) + 0.03
    great(band, d, end, 0.97, rng)
    band.giant.hit(d["drum"], end + 0.04, 0.8, pan=0.45)
    band.fiddle.stroke(d["lead2"], [(end - 0.01, "A4")], end + 1.5, 0.85, to=0.4, slide=0.5, release=0.8, vib=(5, 0.12, 0.4))
    band.fiddle.stroke(d["lead2"], [(end, "E5")], end + 1.3, 0.6, to=0.25, release=0.8)
    for i, n in enumerate(("A5", "E5", "C#5", "A4", "E4", "C#4", "A3", "E3", "A2")):
        band.harp.pluck(d["harp"], end + 0.03 + 0.075 * i * rng.uniform(0.9, 1.1), n, 2.6, 0.72 - 0.02 * i)
    pipes(band.hall, d["pipes"], 0.1, go(5), ("G2", "G3"), 0.52, 0.1)
    pipes(band.hall, d["pipes"], go(2), end + 0.5, ("A2", "A3"), 0.52, 0.16)
    pipes(band.hall, d["pipes"], lead(64), end + 0.3, ("E3",), 0.42, 0.12)
    wind(d["wind"], 62, 104, 200, 800)
    d.length = end + 3.6
    room = dsp.space(2.3, 105, 160, 4600, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 106, 0.42), 2500, 2)
    x = d.mix({"lead": (0, 0.05, 0.26, reed), "second": (-0.5, -0.25, 0.22, ring), "lead2": (0.5, -0.15, 0.14, ring), "answer": (-4, 0.3, 0.18, reed), "harp": (-6.5, -0.4, 0.16, None), "drum": (-0.5, 0, 0.17, hide), "deep": (-9, 0, 0.08, None),
               "roll": (-9, 0.2, 0.1, None), "sticks": (-8, 0.05, 0.18, hide), "hand": (-12, 0.3, 0.18, None), "pipes": (-10.5, 0.1, 0.08, None), "low": (-11, 0.25, 0.16, None), "bass": (-9.5, 0, 0.03, None), "wind": (-27, 0, 0, None)}, room, "lead")
    tidy(src, d)
    return finish(x, d.length, 0.06, 2.6, 34, 3.5)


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
    """The slow flute tune in G and the quick one in A, over great drums, pipe drones and one long note of a double bass."""
    band, d, rng = Band(src, 200), Stage(64), np.random.default_rng(201)
    q = 60 / 63
    calm = Feel(0.35, q / 2, 57, 202, phrase=12, lean=0.035, wander=0.016, breaths=(6, 18, 30, 42, 54), breath=0.16, slow=4)
    tune = [(b - 2, c, n, p, v, g) for b, c, n, p, v, g in lands.MORIVIK_CALM]
    at = lambda k, loose=0: calm(k + 6, loose)
    sing(band.flute, d["lead"], at, tune, 2, rng, joins=(1, 2, 5, 6, 7, 10, 11, 13, 15, 16, 17), slides=0.5, over=(16,))
    # A low flute answers where the tune holds still, and lies under the second half.
    for k, long, notes, v in ((9, 3.4, ((0, "E4"), (1, "D4")), 0.6), (21, 3.2, ((0, "D4"), (1, "E4")), 0.6), (24, 5.6, ((0, "G4"),), 0.52), (30, 5.6, ((0, "C4"), (3, "D4")), 0.56), (36, 5.5, ((0, "E4"), (4, "C4")), 0.56), (42, 4.6, ((0, "D4"),), 0.52)):
        band.deepflute.stroke(d["low"], [(at(k + c, 0.01) + 0.02, n) for c, n in notes], at(k + long), v, to=v * 0.7, swell=0.35, slide=0.4 if rng.uniform() < 0.4 else 0, release=0.2)
    # The great drums: never two bars alike, and room to ring.
    strokes = {0: ((0, 0.74), (4.5, 0.42)), 1: ((0, 0.6),), 2: ((0, 0.7), (3.5, 0.46), (5, 0.52)), 3: ((0, 0.62),), 4: ((0, 0.76), (4, 0.44), (4.67, 0.5), (5.33, 0.56)), 5: ((0, 0.7), (2.5, 0.42)), 6: ((0, 0.78), (3, 0.5)),
               7: ((0, 0.66), (4.5, 0.5), (5, 0.56), (5.5, 0.62)), 8: ((0, 0.84), (3, 0.5), (4, 0.6))}
    for b, row in strokes.items():
        for c, v in row:
            great(band, d, calm(6 * b + c, 0.012), v, rng) if c == 0 else band.giant.hit(d["drum"], calm(6 * b + c, 0.012), v, pan=-0.3 if c < 4 else 0.35)
        if b in (2, 4, 6, 7):
            for c in ((2, 2.67) if b % 2 else (1.33, 4.67)):
                band.palm.hit(d["hand"], calm(6 * b + c, 0.012), 0.45, pan=0.4)
        if b in (1, 4, 6, 8):
            ruff(band.sticks, d["sticks"], calm(6 * b), 5 if b < 8 else 9, 0.088, 0.26, 0.62, rng, 0.3)

    s16, t0 = 60 / 112 / 4, calm(54) + 0.12
    go = Feel(t0, s16, 13 * 16 + 8, 203, phrase=32, lean=0.018, wander=0.014, breaths=(16, 48, 80, 112, 144, 176), breath=0.06, slow=6)
    band.hall.bass.play(d["string"], calm(48), "A1", go(18) - calm(48), 0.3, end=0.7, attack=2.2, release=1.6)      # the one string of the piece
    song = [(b - 3, c, n, p, v, g) for b, c, n, p, v, g in lands.MORIVIK_SONG if b >= 3]
    again = [(b - 4, c, n, p, min(1, v * 1.05), 1 - g if c in (0, 2) else g) for b, c, n, p, v, g in song if b >= 4]
    lead = lambda k, loose=0: go(k + 16, loose)
    sing(band.flute, d["lead"], lead, song, 4, rng, joins=by_ear(song, rng), slides=0.35, over=(1, 11, 15, 25, 29))
    sing(band.flute, d["lead"], lambda k, loose=0: lead(k + 128, loose), again, 4, rng, joins=by_ear(again, rng), slides=0.35, over=(9,))
    sing(band.pipe, d["high"], lambda k, loose=0: lead(k + 128, loose), [(b, c, n, p, v * 0.85, 0) for b, c, n, p, v, g in again], 4, rng, joins=by_ear(again, rng, 0.8), late=0.012, loose=0.009, slides=0.2, up=12)
    for k, long, notes, v in ((0, 14, ((0, "E4"),), 0.56), (16, 14, ((0, "E4"), (8, "C#4")), 0.56), (32, 14, ((0, "D4"), (8, "G4")), 0.58), (48, 13, ((0, "E4"),), 0.56), (64, 14, ((0, "A4"), (8, "E4")), 0.6), (80, 14, ((0, "D4"), (8, "G4")), 0.6),
                              (96, 14, ((0, "D4"),), 0.6), (112, 13, ((0, "E4"), (6, "C#4")), 0.6), (128, 14, ((0, "A4"), (8, "E4")), 0.62), (144, 14, ((0, "D4"), (8, "G4")), 0.62), (160, 14, ((0, "D4"),), 0.62), (176, 13, ((0, "E4"), (6, "C#4")), 0.62)):
        band.deepflute.stroke(d["low"], [(lead(k + c, 0.008) + 0.015, n) for c, n in notes], lead(k + long), v, to=v * 0.8, swell=0.3, release=0.14)
    shapes = (((0, 1.0), (6, 0.8), (12, 0.86)), ((0, 0.96), (3, 0.6), (8, 0.84), (14, 0.74)), ((0, 1.0), (10, 0.8), (13, 0.7)), ((0, 1.0), (6, 0.76), (10, 0.8), (12, 0.64), (13, 0.7), (14, 0.78), (15, 0.86)))
    for b in range(13):
        k, lift = 16 * b, (0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.1, 0.12, 0.12, 0.16, 0.16, 0.18, 0.18)[b]
        for c, w in shapes[b % 4] if b else ((0, 1.0), (6, 0.7), (11, 0.6), (13, 0.7)):
            t = go(k + c, 0.008) + 0.006
            great(band, d, t, 0.74 * w + lift, rng) if w > 0.79 else band.giant.hit(d["drum"], t, 0.74 * w + lift, pan=0.3)
        for c in range(16):
            w = {0: 0.62, 3: 0.55, 6: 0.62, 8: 0.5, 10: 0.5, 11: 0.4, 14: 0.62}.get(c, 0.28)
            if w < 0.3 and rng.uniform() < (0.7 if b < 6 else 0.35) or b < 1:
                continue
            band.bodhran.hit(d["roll"], go(k + c, 0.006) + 0.008, w * rng.uniform(0.85, 1.12) + lift * 0.6, pan=0.35)
        if b in (1, 5, 9):
            ruff(band.sticks, d["sticks"], go(k), 7, s16 / 1.5, 0.34, 0.74, rng, 0.3)
    end = go(13 * 16) + 0.03
    ruff(band.sticks, d["sticks"], end, 6, s16 * 0.7, 0.5, 0.8, rng, 0.3)
    great(band, d, end, 0.98, rng)
    band.giant.hit(d["drum"], end + 0.045, 0.82, pan=0.45)
    band.flute.stroke(d["lead"], [(end, "A4")], end + 1.2, 0.72, to=0.4, release=0.6, flicks=((end, 0.045, 2),))
    pipes(band.hall, d["pipes"], 0.1, go(4), ("G2", "G3"), 0.52, 0.12)
    pipes(band.hall, d["pipes"], calm(24), go(2), ("D3",), 0.4, 0.1)
    pipes(band.hall, d["pipes"], go(1), end + 0.5, ("A2", "A3"), 0.52, 0.16)
    pipes(band.hall, d["pipes"], lead(64), end + 0.3, ("E3",), 0.42, 0.14)
    wind(d["wind"], 64, 204, 200, 800)
    d.length = end + 3.6
    room = dsp.space(2.8, 205, 150, 4400, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 206, 0.46), 2500, 2)
    x = d.mix({"lead": (3, -0.05, 0.26, reed), "high": (-7, 0.35, 0.24, reed), "low": (-8, 0.3, 0.24, lambda x: breathy(x, 207, 0.4, 400, 2600)), "drum": (0.5, 0, 0.2, hide), "deep": (-8, 0, 0.08, None), "string": (-10, 0.2, 0.12, None),
               "roll": (-8.5, 0.2, 0.12, None), "sticks": (-7.5, 0.05, 0.2, hide), "hand": (-11, 0.3, 0.2, None), "pipes": (-10.5, 0.1, 0.08, None), "wind": (-26, 0, 0, None)}, room, "lead")
    tidy(src, d)
    return finish(x, d.length, 0.06, 2.6, 34, 5)


# --- real players ------------------------------------------------------------------------------------------

def level(x, much=0.45, slow=0.5):
    """Bring a recording made close to a microphone nearer to one loudness, slowly, as a hand on a slider would. The player's accents stay."""
    e = np.sqrt(np.maximum(signal.sosfiltfilt(signal.butter(1, 1 / slow, fs=SR, output="sos"), x ** 2), 1e-9))
    return x * (np.maximum(e, 0.02 * e.max()) / np.median(e)) ** -much


def pulses(x, step, tight=40):
    """The moments of a player's own pulse: the row of steps of about `step` seconds that goes through most note starts."""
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
    return np.array(out[::-1]) * hop / SR


FLUTE_OVER_GUITAR = [       # in D with six notes and an F natural, written for this piece: (round of 16 pulses, pulse, pulses, note, loudness, cut)
    (1, 0, 3, "A4", 0.74, 1), (1, 3, 1, "D5", 0.7, 0), (1, 4, 2, "E5", 0.78, 0), (1, 6, 2, "F5", 0.84, 0), (1, 8, 2, "E5", 0.78, 1), (1, 10, 1, "D5", 0.72, 0), (1, 11, 1, "C5", 0.7, 0), (1, 12, 3.5, "A4", 0.74, 0),
    (2, 0, 3, "G4", 0.74, 0), (2, 3, 1, "A4", 0.7, 0), (2, 4, 2, "C5", 0.76, 1), (2, 6, 2, "E5", 0.8, 0), (2, 8, 6, "D5", 0.78, 1),
    (5, 0, 3, "F5", 0.84, 1), (5, 3, 1, "E5", 0.76, 0), (5, 4, 2, "D5", 0.76, 0), (5, 6, 2, "E5", 0.8, 0), (5, 8, 3, "G5", 0.9, 1), (5, 11, 1, "F5", 0.8, 0), (5, 12, 3.5, "E5", 0.8, 0),
    (6, 0, 2, "D5", 0.8, 1), (6, 2, 2, "C5", 0.74, 0), (6, 4, 2, "A4", 0.74, 0), (6, 6, 2, "C5", 0.78, 0), (6, 8, 5, "D5", 0.82, 1)]


def c(src):
    """Two people really playing. First the fiddle air, in its own free time, with the drums answering its long notes. Then the
    guitar, whose own pulse is found and followed: every drum stroke and flute note is set to the place where the player was,
    not to a clock. The fiddle improviser comes in twice on top."""
    band, d, rng = Band(src, 300), Stage(64), np.random.default_rng(301)

    # The air: two phrases of the recording, 14.3 and 15 seconds. (The two sides of its file cancel each other, so one side is used.)
    one, two = 2.3, 16.9
    for t, a0, a1, fi, fo in ((one, 0.25, 14.62, 0.03, 0.35), (two, 22.34, 37.6, 0.06, 0.8)):
        x = dsp.load(src.freesound("slowair"), 2)[:, 0]
        x = level(dsp.filt(x[:int(38.5 * SR)], "highpass", 150))
        d["lead"].add(dsp.fade(x[int(a0 * SR):int(a1 * SR)], fi, fo) * 0.5, t)
    air = lambda s: s - 0.25 + one if s < 20 else s - 22.34 + two
    # The guitar: from the start of its second round to its own end. Rounds of sixteen pulses.
    g = dsp.load(src.freesound("dadgad"), 2).mean(1)
    beat = pulses(g, 0.2295)
    beat = beat[int(np.argmin(np.abs(beat - 19.51))):]
    cut_at, start = beat[0] - 0.03, air(34.55) + 0.02          # it begins under the last long note of the air
    d["guitar"].add(dsp.fade(dsp.filt(g[int(cut_at * SR):], "highpass", 75), 0.02, 0.25) * 0.5, start - 0.03)
    beat = beat - cut_at + start - 0.03
    T = lambda k, loose=0: float(np.interp(k, np.arange(len(beat)), beat) + max(0, k - len(beat) + 1) * 0.23 + (np.clip(rng.normal(0, loose), -2 * loose, 2 * loose) if loose else 0))
    # The improviser, over rounds 3 and 4 and at the end. It was played a tenth of a half step low.
    for t, a0, a1, fo in ((T(48) - 0.05, 24.8, 31.62, 0.35), (T(112) - 1.41, 32.95, 36.8, 0.7)):
        x = dsp.load(src.freesound("improv"), 2).mean(1)
        x = level(dsp.filt(x, "highpass", 170))[int(a0 * SR):int(a1 * SR)]
        d["second"].add(dsp.fade(dsp.resample(x, 2 ** (0.1 / 12)), 0.05, fo) * 0.5, t)

    # The drums under the air: a stroke where the fiddle comes to rest, and now and then an answer while it holds.
    for s, v in ((0.38, 0.6), (3.2, 0.5), (5.2, 0.7), (9.7, 0.5), (12.42, 0.68), (22.42, 0.7), (25.16, 0.62), (26.15, 0.7), (27.8, 0.6), (29.96, 0.74), (33.18, 0.78)):
        great(band, d, air(s) + rng.uniform(0.0, 0.03), v, rng)
    for s, v in ((6.5, 0.42), (7.1, 0.5), (7.35, 0.55), (13.6, 0.42), (14.1, 0.5), (23.5, 0.42), (30.9, 0.5), (31.2, 0.55)):
        band.giant.hit(d["drum"], air(s), v, pan=0.35 if s % 1 > 0.4 else -0.3)
    for s in (5.2, 22.42, 29.96, 33.18):
        ruff(band.sticks, d["sticks"], air(s), 6, 0.088, 0.25, 0.6, rng, 0.3)
    great(band, d, 0.35, 0.72, rng)
    band.giant.hit(d["drum"], 1.75, 0.45, pan=0.3)
    # A low flute breathes under the fiddle's long notes.
    for s, long, n, v in ((5.3, 2.8, "D4", 0.55), (12.5, 2.4, "E4", 0.52), (23.0, 1.9, "E4", 0.52), (26.2, 1.4, "A4", 0.52), (30.0, 1.5, "D4", 0.55), (33.2, 3.2, "A4", 0.55)):
        band.deepflute.stroke(d["low"], [(air(s), n)], air(s) + long, v, to=v * 0.7, swell=0.4, slide=0.3, release=0.3)
    ruff(band.sticks, d["sticks"], T(0), 9, 0.095, 0.26, 0.7, rng, 0.3)

    # With the guitar. The strokes lie on its own pulse and lean another way in each round.
    shapes = (((0, 1.0), (6, 0.78), (11, 0.7)), ((0, 0.96), (3, 0.6), (8, 0.82), (14, 0.74)), ((0, 1.0), (6, 0.8), (12, 0.84), (13, 0.62)), ((0, 1.0), (5, 0.62), (8, 0.8), (12, 0.64), (13, 0.7), (14, 0.78), (15, 0.84)))
    for r in range(8):
        lift = 0.02 * r
        for k, w in shapes[r % 4] if r < 7 else ((0, 1.05), (4, 0.7), (6, 0.8)):
            t = T(16 * r + k, 0.006) + 0.004
            great(band, d, t, 0.72 * w + lift, rng) if w > 0.79 else band.giant.hit(d["drum"], t, 0.72 * w + lift, pan=0.3)
        for k in np.arange(0, 16 if r < 7 else 8, 0.5):       # hand drum: two strokes to a pulse, with holes
            w = {0: 0.6, 3: 0.52, 6: 0.6, 8: 0.48, 11: 0.5, 14: 0.6}.get(float(k), 0.4 if k % 1 == 0 else 0.26)
            if rng.uniform() < (0.75 if r < 1 else 0.45 if k % 1 else 0.12) and w < 0.5:
                continue
            band.bodhran.hit(d["roll"], T(16 * r + k, 0.007) + 0.008, w * rng.uniform(0.85, 1.12) + lift, pan=0.35)
        if r in (1, 3, 5, 7):
            ruff(band.sticks, d["sticks"], T(16 * r), 7, 0.09, 0.32, 0.7, rng, 0.3)
    for part in ((1, 2), (5, 6)):
        tune = [n for n in FLUTE_OVER_GUITAR if n[0] in part]
        i = 0
        joins = by_ear([(r, p, n / 4, q, v, c) for r, p, n, q, v, c in tune], rng, 0.7)
        means = meaning([(r - part[0], p / 4, n / 4, q, v, c) for r, p, n, q, v, c in tune], 4)
        for k, w in {1: ((1, 0.05), (2, 0.2), (3, 0.05), (5, 0.05), (11, 0.35)), 5: ((1, 0.15), (10, 0.7))}[part[0]]:         # here the guitar is thickest: blow over it
            means[k] = max(means[k], w)
        while i < len(tune):
            j = i + 1
            while j < len(tune) and j in joins:
                j += 1
            when = [T(16 * tune[k][0] + tune[k][1], 0.008) + 0.006 for k in range(i, j)]
            end = T(16 * tune[j - 1][0] + tune[j - 1][1] + tune[j - 1][2])
            long = end - when[-1] > 0.8
            flicks = [(t, 0.042, above(tune[k][3])) for t, k in zip(when, range(i, j)) if tune[k][5]]
            band.flute.stroke(d["flute"], [(t, tune[k][3], 0.76 + 1.5 * (tune[k][4] - 0.76) * rng.uniform(0.8, 1.2)) for t, k in zip(when, range(i, j))], end - 0.03, tune[i][4], to=tune[j - 1][4] * (0.75 if long else 0.95), swell=0.3 if long else 0.1, slide=0.5 if rng.uniform() < 0.35 else 0, flicks=flicks, release=0.12 if long else 0.05, lean=means[i:j])
            i = j
    stop = T(118)
    great(band, d, stop, 0.98, rng)
    band.giant.hit(d["drum"], stop + 0.04, 0.8, pan=0.45)
    pipes(band.hall, d["pipes"], 0.1, stop + 0.4, ("A2", "A3"), 0.5, 0.14)
    pipes(band.hall, d["pipes"], air(8.4), T(2), ("E3",), 0.38, 0.08)
    pipes(band.hall, d["pipes"], T(0), stop + 0.6, ("D3",), 0.5, 0.12)
    wind(d["wind"], 64, 304, 200, 800)
    d.length = stop + 3.4
    room = dsp.space(2.4, 305, 160, 4600, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 306, 0.44), 2500, 2)
    x = d.mix({"lead": (0, -0.1, 0.14, None), "second": (-0.5, -0.2, 0.2, None), "guitar": (-1.5, 0.15, 0.1, None), "flute": (4, 0.25, 0.22, reed), "low": (-9, 0.3, 0.24, lambda x: breathy(x, 307, 0.4, 400, 2600)), "drum": (-1, 0, 0.18, hide),
               "deep": (-9, 0, 0.08, None), "roll": (-10, 0.25, 0.1, None), "sticks": (-9, 0.05, 0.18, hide), "pipes": (-11, 0.1, 0.08, None), "wind": (-27, 0, 0, None)}, room, "lead")
    tidy(src, d)
    return finish(x, d.length, 0.06, 2.4, 34, 2.5)
