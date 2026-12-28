"""The two pieces of music for Morivik on the campaign map (#403): `calm`, which Eric picked on Dec 28, 2026, and `travel`, its
companion. The map plays them in turn for hours, so both keep one home note (A), one beat (70 a minute, a slow six) and one
band: wooden flutes over great drums played softly, a hand drum, a plucked double bass and the drones of a bagpipe.
Eric on the music of the map: "Don't increase the tempo later, just keep it chill for the whole song. It's background music."

docs/audio/land-morivik.md lists the sources, the leads and the measurements. Nobody who works on this can hear it."""
import re

import numpy as np
from scipy import signal

import dsp
import sources
from dsp import SR
from lands import GIANT, SKIN, Hits, Player, Stage, astray, finish, smooth_noise, wind
from music import NOTE, m

sources.LIBS |= {"recorders": sources.LIBS["vcsl"]}         # the same library at the same commit. recorders.files.txt lists its flutes

OWN = "Original score written in scripts/audio/land_morivik.py"
MADE = "Single notes from the libraries, joined into slurs, brought in tune, shaped, mixed and given an echo. The breath in the flutes is made in code"
DID = {"calm": f"{OWN}. {MADE}.", "travel": f"{OWN}. {MADE}."}


# --- one beat for everybody ----------------------------------------------------------------------------------

class Grid:
    """One straight row of beats, from the first stroke to the last. Four steps make a beat. A flute counts in halves of a beat, but the second
    half begins on the third of three light parts, which gives the slow six its lilt, the same in every beat. Players stand
    near the row, each by an own small, random amount, and the row itself never moves."""

    def __init__(self, seed, t0):
        self.beat, self.t0, self.rng = 60 / 70, t0, np.random.default_rng(seed)

    def at(self, beats, loose=0.0):
        """The time of a place counted in beats, plain, for the drums and the bass."""
        return float(self.t0 + beats * self.beat + (np.clip(self.rng.normal(0, loose), -2 * loose, 2 * loose) if loose else 0))

    def __call__(self, k, loose=0.0):
        """The time of step k, with the lilt."""
        whole, part = divmod(k / 4, 1)
        return self.at(whole + float(np.interp(part, (0, 0.5, 1), (0, 0.5 + 1 / 6, 1))), loose)

    def later(self, steps):
        return lambda k, loose=0.0: self(k + steps, loose)


# --- the flutes ------------------------------------------------------------------------------------------------

FINGERS = (0, 2, 4, 7, 9, 11, 1)          # C, D, E, G, A, B, C sharp: what a finger may flick up to


def above(note):
    n = m(note) if isinstance(note, str) else note
    return next(s for s in (2, 3, 4) if (n + s) % 12 in FINGERS)


class Flute:
    """A flute blown by a person. It plays breaths, not notes. A breath begins with a recording of a short note, which has the tongue
    in it. If it goes on, a held recording takes over, from another place in it each time. Further notes in the same breath
    are the fingers only: they have no new start. Recordings of neighbouring notes are borrowed, so that none is heard again soon.

    One pressure, for each moment of a breath, drives everything a harder breath changes at once: loudness, brightness, the air
    in the tone and a little of the pitch. Notes that lead are pushed, passing notes are let go."""

    push, lo, hi, force = 0.38, 0.75, 0.93, 4.2

    def __init__(self, src, which, seed, low, join, bite, tint):
        self.src, self.rng, self.mem, self.last, self.clock = src, np.random.default_rng(seed), {}, {}, 0
        self.low, self.join, self.bite, self.tint = low, join, bite, tint
        self.short, self.held = self.find(f"Baroque {which} Recorder/Staccato/"), self.find(f"Baroque {which} Recorder/Sus")

    def find(self, pattern):
        """(file, note) of each recording. The library names its notes an octave too low."""
        found = [(f, re.search(r"_([A-G]#?)(-?\d)[_.]", f)) for f in self.src.listing("recorders") if pattern in f]
        return [(f, NOTE[k[1]] + 12 * (int(k[2]) + 2)) for f, k in found]

    def take(self, pool, note):
        """The best recording that has not been used just now. Returns samples at twice the rate and how far off the note they are."""
        self.clock += 1
        reach = max(3, min(abs(n - note) for _, n in pool))
        near = [p for p in pool if abs(p[1] - note) <= reach]
        f, n = min(near, key=lambda p: 0.9 * abs(p[1] - note) + 9.0 / (self.clock - self.last.get(p[0], -99)) + self.rng.uniform(0, 1.6))
        self.last[f] = self.clock
        if f not in self.mem:
            x = dsp.filt(dsp.load(self.src.lib("recorders", f), 2)[:9 * SR], "highpass", self.low, 2)
            a = np.abs(x).max(1)
            x = x[max(0, int(np.argmax(a > 0.05 * a.max())) - int(0.006 * SR)):]
            k = int(0.04 * SR)
            e = np.sqrt(np.convolve((x[:3 * SR] ** 2).mean(1), np.ones(k) / k, "valid"))
            self.mem[f] = signal.resample_poly(x * 0.1 / (e.max() if pool is self.short else np.median(e[SR // 3:])), 2, 1, axis=0), astray(x.mean(1), n)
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

    def breath(self, bus, notes, end, slide=0.0, flicks=(), release=0.045, lean=None):
        """notes: [(seconds, note, loudness), ...] in one breath. slide: how many half steps below the first note the pitch begins.
        flicks: (seconds, length, half steps), a finger that lifts and falls again. lean: for each note, how much the player
        means it, from about -1 (passing) to 1 (leading)."""
        t0, rng = notes[0][0], self.rng
        release = release * float(np.clip(np.exp(rng.normal(0.25, 0.55)), 0.6, 3.2))        # no two notes are let go alike
        N = int((end - t0 + release) * SR)
        at = np.arange(N) / SR
        press = [n[2] for n in notes]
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
        for i, (_, name, _) in enumerate(notes):
            q = (m(name) if isinstance(name, str) else name) + rng.normal(0, 0.04)
            a, b, j = edge[i], edge[i + 1], self.join * rng.uniform(0.7, 1.4)
            long = b - a > (0.2 if i == 0 else 0)
            fade_in = np.clip((at - a) / j + 0.5, 0, 1) if i else np.ones(N)
            fade_out = np.clip((b - at) / j + 0.5, 0, 1) if i < len(notes) - 1 else np.ones(N)
            s, e = max(0, int((a - 2 * self.join) * SR)), min(N, int((b + 2 * self.join) * SR))
            w = (np.sin(np.pi / 2 * fade_in) * np.sin(np.pi / 2 * fade_out))[s:e, None] * 10 ** (-0.03 * max(0, q - 74))        # the top notes would shout
            body = np.ones(e - s) if i else np.zeros(e - s)
            if i == 0:
                x, d = self.take(self.short, q)
                y = self.read(x, d + bend[s:e], 0)
                if long:
                    over = np.clip((at[s:e] - self.bite) / 0.07, 0, 1)
                    body = np.sin(np.pi / 2 * over)
                    y *= np.cos(np.pi / 2 * over)[:, None]
                out[s:e] += y * w
            if i or long:
                x, d = self.take(self.held, q)
                out[s:e] += 0.8 * self.read(x, d + bend[s:e], rng.uniform(0.35, 2.6)) * w * body[:, None]
            if i:           # a finger falls: the tone stops for a moment
                out *= (1 - rng.uniform(0.15, 0.4) * np.exp(-((at - a) / 0.009) ** 2))[:, None]
        edgy = dsp.filt(out, "highpass", 1900, 1)
        out += edgy * np.clip(4.2 * (p - 0.76) + rng.normal(0, 0.08), -0.75, 0.9)[:, None]
        air = dsp.filt(dsp.filt(rng.standard_normal((N, 2)), "highpass", 1000, 1), "lowpass", 5000, 2)
        out += air * (0.05 * np.maximum(p - 0.7, 0) * np.clip(at / 0.02, 0, 1))[:, None]
        bus.add(dsp.fade(out * (1.6 * p ** self.force)[:, None], 0.002, release), t0)


def meaning(tune):
    """How much a player means each note of a tune, from about -1 to 1: more towards the middle of two bars, on the strong
    beats, on long notes and at the top; less on short steps between beats. tune: as in `sing`."""
    out = []
    for i, (b, c, n, p, _, turn) in enumerate(tune):
        two = [m(q[3]) for q in tune if q[0] // 2 == b // 2]
        where = ((b % 2) * 4 + c + n / 2) / 8
        w = 0.35 * (2 * np.sin(np.pi * where ** 0.85) - 1.1)
        w += 0.5 if c == 0 else 0.22 if c in (1, 2, 3) else -0.2 if c == 1.5 else -0.55
        w += 0.42 if n >= 1.5 else -0.25 if n <= 0.5 else 0
        w += 0.2 if m(p) == max(two) else -0.15 if m(p) == min(two) else 0
        w += 0.2 if i and m(p) - m(tune[i - 1][3]) >= 3 else 0
        out.append(float(np.clip(w + 0.12 * bool(turn), -1.4, 1.35)))
    return out


def by_ear(tune, rng, much=0.55, most=3):
    """Which notes of a tune are slurred to the one before: small steps mostly are, wide ones and new thoughts are tongued."""
    out, run = set(), 1
    for i in range(1, len(tune)):
        close = abs(m(tune[i][3]) - m(tune[i - 1][3])) <= 5 and tune[i - 1][2] <= 1.6
        run = run + 1 if close and run < most and rng.uniform() < much else 1
        if run > 1:
            out.add(i)
    return out


def sing(flute, bus, T, tune, rng, joins, late=0.004, up=0, slides=0.3, over=()):
    """Play a tune as breaths. tune: (bar of four beats, beat, beats, note, loudness, cut). T counts from the first bar given.
    joins: the places in the list that are slurred to the note before. over: soft notes that a player would not let sink,
    because the band is thick under them."""
    first = tune[0][0]
    pos = [((b - first) * 4 + c) * 4 for b, c, *_ in tune]
    means = meaning(tune)
    for k in over:
        means[k] = max(means[k], 0.15)
    i = 0
    while i < len(tune):
        j = i + 1
        while j < len(tune) and j in joins:
            j += 1
        when = [T(pos[k], 0.008) + late for k in range(i, j)]
        end = T(pos[j - 1] + tune[j - 1][2] * 4) + late
        gap = 0.0 if j < len(tune) and pos[j] - pos[j - 1] - tune[j - 1][2] * 4 < 0.1 else 0.05
        v = np.array([tune[k][4] for k in range(i, j)]) * rng.uniform(0.93, 1.07) * rng.uniform(0.95, 1.05, j - i)
        v = np.clip(0.76 + (v - 0.76) * 1.5, 0.3, 1)            # a player leans on some notes and lets others go
        flicks = [(t, rng.uniform(0.034, 0.05), above(tune[k][3])) for t, k in zip(when, range(i, j)) if tune[k][5]]
        held = end - when[-1]
        if held > 1.1 and rng.uniform() < 0.8:                  # a long note is not left lying: a finger touches it once
            flicks.append((when[-1] + held * rng.uniform(0.3, 0.45), 0.045, above(tune[j - 1][3])))
        flute.breath(bus, [(t, m(tune[k][3]) + up, float(w)) for t, k, w in zip(when, range(i, j), v)], end - gap,
                     slide=rng.uniform(0.4, 1.1) if rng.uniform() < slides else 0, flicks=flicks, release=0.05 if gap == 0 else 0.13, lean=means[i:j])
        i = j


def breathy(x, seed, low=700, high=3400):
    """A little more breath: noise that follows the loudness of the tone, more of it at the start of a note."""
    rng = np.random.default_rng(seed)
    e = np.abs(x).max(1)
    slow = signal.sosfilt(signal.butter(1, 9, fs=SR, output="sos"), e)
    quick = signal.sosfilt(signal.butter(1, 45, fs=SR, output="sos"), e)
    air = dsp.filt(dsp.filt(rng.standard_normal(x.shape), "highpass", low, 1), "lowpass", high, 2)
    return x + air * (0.25 * (0.55 * slow + 1.6 * np.maximum(quick - slow, 0)))[:, None]


def even(x):
    """Bring the loud notes of a low flute nearer to its soft ones."""
    e = np.sqrt(np.maximum(signal.sosfiltfilt(signal.butter(1, 1 / 0.35, fs=SR, output="sos"), (x ** 2).mean(1)), 1e-12))
    on = np.median(e[e > 0.1 * e.max()])
    return x * np.minimum(1, (on / np.maximum(e, 1e-9)) ** 0.5)[:, None]


# --- drums, bass and drones --------------------------------------------------------------------------------------

class Skin:
    """Drums: many recordings, sorted from soft to loud, none played twice in a row, each stroke a hair higher or lower and brighter or duller."""

    def __init__(self, src, lib, files, seed, tune=0.0, cut=None):
        self.s, self.rng, self.last = Hits(src, lib, files, tune, cut).s, np.random.default_rng(seed), []

    def hit(self, bus, t, vel, pan=0.0):
        n = len(self.s)
        want = vel * (n - 1)
        i = min((k for k in range(n) if k not in self.last[-2:]), key=lambda k: abs(k - want) + self.rng.uniform(0, 1.4))
        self.last.append(i)
        r = self.rng.normal(0, 0.18)
        x = np.stack([dsp.resample(self.s[i][:, c], 2 ** (r / 12)) for c in (0, 1)], 1)
        x = dsp.filt(x, "lowpass", 2600 * 2 ** (2.6 * vel + self.rng.uniform(-0.4, 0.4)), 1)
        a = (pan + 1) * np.pi / 4
        bus.add(x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2), t, vel ** 1.6)


class Band:
    """The players. The seeds decide what each does by chance, so a piece comes out the same each time it is built."""

    def __init__(self, src, seed):
        self.flute = Flute(src, "Tenor", seed + 2, 150, 0.024, 0.06, 2.2)
        self.small = Flute(src, "Alto", seed + 3, 150, 0.02, 0.05, 2.2)
        self.deep = Flute(src, "Bass", seed + 4, 90, 0.03, 0.07, 1.6)
        self.giant = Skin(src, "vsco", [GIANT + f"mallet/EthnicLargeMallet_hit_{f}.wav" for f in ("pp_1", "mf_1", "f_1", "ff_1", "ff_2")], seed + 6, tune=-3)
        self.thump = Skin(src, "vcsl", [SKIN + f"Bass Drum 2/bassdrum_hit_{f}.wav" for f in ("mp1", "mf1", "f", "ff")], seed + 10, cut=0.9)
        self.hand = Skin(src, "vcsl", [SKIN + f"Frame Drum/HDrum{s}_Hit{q}_v{v}_rr{r}_Sum.wav" for v in (2, 3) for q in ("Muted", "") for s in "LS" for r in (1, 2)], seed + 9, tune=-1.5, cut=0.3)
        self.bass = Player(src, "vsco", r"Solo Contrabass/Pizz/", octave=1, skip=r"_(B2|G#2|D1)_")
        self.drone = Player(src, "pipes", r"samples/drone_G3", name=r"_([A-G]#?)(\d)_")         # not G2: that recording has loud overtones up to 11 kHz, which would stand in the music as thin tones that never move


# One bar of the slow six: (place in beats, player, force). A strong beat, a middle one and light strokes between, as a player of the
# bodhran, the Irish frame drum, would beat it, with a plucked string on both beats. It is never a row of equal strokes.
SIX = ((0, "low", 0.6), (0, "hand", 0.5), (0.35, "hand", 0.22), (0.68, "hand", 0.3), (1, "mid", 0.46), (1, "hand", 0.44), (1.35, "hand", 0.22), (1.68, "hand", 0.34))


def groove(band, d, G, first, pattern, rng, much):
    """One bar of the drums, from beat `first`. The hands are never quite alike, and now and then a light stroke is left out."""
    for c, who, v in pattern:
        if v < 0.3 and rng.uniform() < 0.15:
            continue
        v *= much * rng.uniform(0.93, 1.07) if c % 1 == 0 else much * rng.uniform(0.82, 1.15)
        t = G.at(first + c, 0.003)
        if who == "hand":
            band.hand.hit(d["hand"], t, v, pan=0.3)
        else:                                       # the great drum, struck softly, with the round thump of another one under it
            band.giant.hit(d["drum"], t, v, pan=-0.15 if who == "low" else 0.25)
            band.thump.hit(d["thump"], t, v * (1 if who == "low" else 0.7))


def pluck(band, bus, t, note, long, vel, rng):
    """A plucked double bass. Neighbouring recordings are borrowed in turn, so that a repeated note is not the same sound again,
    and the finger lands at another place on the string each time, which takes other overtones out of it."""
    note = m(note) if isinstance(note, str) else note
    one = dsp.Bus(long + 0.4)
    band.bass.play(one, 0, note, long, vel * rng.uniform(0.92, 1.06), release=0.25, det=rng.normal(0, 0.03), lean=int(rng.choice((-3, -1, 0, 1, 2, 4))))
    k = int(rng.uniform(0.08, 0.32) / (440 * 2 ** ((note - 69) / 12)) * SR)
    y = one.b.copy()
    y[k:] -= rng.uniform(0.2, 0.6) * one.b[:-k]
    bus.add(dsp.shelf(y, 500, rng.normal(0, 2)), t)


def ground(band, d, G, walks, alone, rng):
    """Bass and drums from the first beat to the last: a walk of four beats for each bar of four, and three beats in the last bar.
    alone: the bars in which nobody leads. There the ground comes forward a little."""
    for b, walk in enumerate(walks):
        last = b == len(walks) - 1
        for c, n in enumerate(walk[:3 if last else 4]):
            pluck(band, d["bass"], G.at(4 * b + c, 0.003), n, 0.95, (0.74, 0.56, 0.68, 0.58)[c] * (1.1 if b in (0, len(walks) - 2) else 1), rng)
            if c in (1, 3) and not last and rng.uniform() < 0.6:           # a light pluck that leads into the next beat, on the lilt
                pluck(band, d["bass"], G.at(4 * b + c + 0.68, 0.005), m(n) + (12 if m(n) < 43 else 0), 0.3, 0.36, rng)
        for h in (0, 2):
            groove(band, d, G, 4 * b + h, SIX if not (last and h) else SIX[:2], rng, 1.12 if b in alone else 1)


def drones(band, bus, t1):
    """The bagpipe holds A in two octaves to the end, the recording laid end over end. The low A is the same recording played an octave slower."""
    for n in ("A2", "A3"):
        t = 0.05
        while t < t1:
            long = min(5.0, t1 - t)
            band.drone.play(bus, t, n, long, 0.52 + 0.02 * (t - 0.05) / (t1 - 0.05), attack=0.5, release=0.5, start=0.15, lean=12 if n == "A2" else 0)
            t += 5.0


# --- the mix --------------------------------------------------------------------------------------------------

def show(x):
    """Great drums that a small speaker can still show: the skin is driven until it has overtones."""
    y = np.tanh(2.2 * x / max(1e-9, np.percentile(np.abs(x), 99.8))) * 0.3
    return dsp.bell(dsp.bell(y, 1000, 9, 0.6), 62, 2, 0.8)


def tip(x):
    """The hand drum and the plucked bass as a small speaker needs them: a little drive gives overtones, and the tap of the stick stands out."""
    y = np.tanh(2.0 * x / max(1e-9, np.percentile(np.abs(x), 99.8))) * 0.3
    return dsp.bell(dsp.bell(y, 1100, 9, 0.5), 80, -3, 0.7)


def mellow(x):
    """The drones from further away, without the reed's edge, so that no single overtone of a held note stands out."""
    return dsp.filt(x, "lowpass", 1300, 2)


HEARD = {}          # the players of the last piece made, apart, for the measurements


def close(band, d, G, src, seed, tail):
    """The last long note, the drones and the air under everything; then the balance, the same for both pieces, and the end."""
    end = G.at(64)
    band.flute.breath(d["lead"], [(end, "A4", 0.7)], end + 1.7, release=0.5)
    drones(band, d["pipes"], end + 2.3)
    wind(d["wind"], 64, seed + 4, 200, 800)
    room = dsp.space(2.6, seed + 5, 150, 4400, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, seed + 6), 2500, 1)
    x = d.mix({"lead": (0, -0.05, 0.24, reed), "low": (-1, 0.2, 0.22, lambda x: breathy(even(x), seed + 7, 400, 2600)), "high": (-5, 0.35, 0.24, reed), "under": (-9, 0.3, 0.26, reed),
               "drum": (-5, 0, 0.16, show), "thump": (-13, 0, 0.06, None), "bass": (-7.5, -0.1, 0.05, tip), "hand": (-8.5, 0.2, 0.1, tip), "pipes": (-13, 0.1, 0.08, mellow), "wind": (-30, 0, 0, None)}, room, "lead")
    HEARD["stage"] = d
    if "recorders" in src.used:                 # one row for the library in the license list, not two
        src.used["vcsl"] = src.used.pop("recorders")
    return finish(x, end + tail, 0.03, FALL, 34, 5)


FALL = 2.6          # seconds over which the end falls away: soft enough before the next piece begins, 1.8 s before the end

SONG = [     # A with C sharp and G and no F: (bar of four beats, beat, beats, note, loudness, cut)
    (0, 0, 1.5, "A4", 0.76, 1), (0, 1.5, 0.5, "B4", 0.7, 0), (0, 2, 0.5, "C#5", 0.74, 0), (0, 2.5, 1.5, "E5", 0.84, 0), (1, 0, 0.5, "D5", 0.76, 1), (1, 0.5, 0.5, "C#5", 0.72, 0), (1, 1, 1, "B4", 0.74, 0), (1, 2, 1.8, "A4", 0.78, 1),
    (2, 0, 1.5, "B4", 0.78, 0), (2, 1.5, 0.5, "D5", 0.74, 0), (2, 2, 1.5, "G5", 0.88, 0), (2, 3.5, 0.5, "E5", 0.78, 0), (3, 0, 0.5, "D5", 0.76, 1), (3, 0.5, 0.5, "C#5", 0.72, 0), (3, 1, 0.5, "B4", 0.72, 0), (3, 1.5, 2.2, "A4", 0.8, 0),
    (4, 0, 1.5, "C#5", 0.8, 1), (4, 1.5, 0.5, "E5", 0.78, 0), (4, 2, 1.9, "A5", 0.92, 0), (5, 0, 0.5, "G5", 0.84, 1), (5, 0.5, 0.5, "E5", 0.78, 0), (5, 1, 1, "D5", 0.78, 0), (5, 2, 1.8, "E5", 0.84, 1),
    (6, 0, 1, "G5", 0.86, 1), (6, 1, 0.5, "E5", 0.78, 0), (6, 1.5, 0.5, "D5", 0.76, 0), (6, 2, 1, "B4", 0.76, 1), (6, 3, 1, "D5", 0.78, 0), (7, 0, 0.5, "C#5", 0.78, 0), (7, 0.5, 0.5, "B4", 0.74, 0), (7, 1, 2.6, "A4", 0.82, 1)]
SONG_REPLY = [(0, 0, 1, "E4", 0.76, 0), (0, 1, 0.5, "G4", 0.78, 0), (0, 1.5, 0.5, "A4", 0.78, 0), (0, 2, 1.8, "E4", 0.76, 1), (1, 0, 1, "D4", 0.76, 0), (1, 1, 0.5, "E4", 0.76, 0), (1, 1.5, 0.5, "D4", 0.74, 0), (1, 2, 1.8, "A3", 0.76, 0)]


def calm(src):
    """The song. Bars of four beats, which are two bars of six: one of ground, eight of tune, two in which the low flute answers, half
    of the tune again an octave lower with the small flute over it, one of ground, and the last stroke."""
    band, d, rng = Band(src, 200), Stage(64), np.random.default_rng(201)
    G = Grid(202, 0.3)
    sing(band.flute, d["lead"], G.later(16), SONG, rng, by_ear(SONG, rng), over=(1, 11, 15, 25, 29))
    half = [n for n in SONG if n[0] < 4]
    sing(band.deep, d["low"], G.later(176), half, rng, by_ear(half, rng), up=-12)
    sing(band.small, d["high"], G.later(176), half, rng, by_ear(half, rng, 0.8), late=0.008, slides=0.2)
    sing(band.deep, d["low"], G.later(144), SONG_REPLY, rng, (1, 2, 5, 6, 7))
    under(band, d, G, ((16, 15, "E4", "C#4"), (32, 15, "D4", "E4"), (48, 15, "D4", "B3"), (64, 14, "E4"), (80, 15, "A4", "E4"), (96, 15, "D4", "B3"), (112, 15, "D4", "G4"), (128, 14, "E4", "C#4")),
          ((0, 14, "E4"), (144, 14, "E5"), (160, 7, "D5"), (240, 14, "E4")))
    A, GA, GE = ("A2", "E2", "A2", "E3"), ("G2", "D3", "A2", "E3"), ("G2", "D3", "E2", "B2")
    ground(band, d, G, (A, A, GA, GE, A, A, ("D3", "A2", "E2", "B2"), GE, A, A, GA, A, GA, GE, A, A, A), (0, 9, 10, 15), rng)
    return close(band, d, G, src, 200, 3.4)


def under(band, d, G, deep, high):
    """Long soft notes under the tune: the low flute's (step, steps, note, and a second note eight steps later), then, where the low flute or nobody leads, the flute's."""
    for k, long, *notes in deep:
        band.deep.breath(d["under"], [(G(k + 8 * i, 0.008), n, 0.6) for i, n in enumerate(notes)], G(k + long), release=0.16)
    for k, long, n in high:
        band.flute.breath(d["under"], [(G(k, 0.008), n, 0.62)], G(k + long), release=0.2)


AIR = [      # the slow air of the first Morivik piece, from G up to A and set into the six: each of its bars of three takes four beats, the first of the three twice as long
    (0, 0, 2.5, "E5", 0.74, 0), (0, 2.5, 0.5, "F#5", 0.86, 0), (0, 3, 1, "C#5", 0.74, 1), (1, 0, 3.6, "B4", 0.7, 0), (2, 0, 1, "B4", 0.7, 0), (2, 1, 1.5, "D5", 0.78, 1), (2, 2.5, 0.5, "C#5", 0.72, 0), (2, 3, 1, "A4", 0.74, 0), (3, 0, 3.6, "B4", 0.78, 1),
    (4, 0, 2.5, "E5", 0.78, 1), (4, 2.5, 0.5, "F#5", 0.84, 0), (4, 3, 1, "A5", 0.82, 0), (5, 0, 2, "F#5", 0.8, 1), (5, 2, 1.8, "E5", 0.78, 0), (6, 0, 2, "C#5", 0.78, 1), (6, 2, 0.5, "B4", 0.8, 0), (6, 2.5, 0.5, "D5", 0.76, 0), (6, 3, 1, "B4", 0.74, 0), (7, 0, 3.6, "A4", 0.8, 0)]
SECOND = [   # its second part, which a fiddle had, for the low flute
    (0, 0, 2, "A4", 0.76, 0), (0, 2, 0.5, "F#4", 0.72, 0), (0, 2.5, 0.5, "A4", 0.74, 0), (0, 3, 1, "B4", 0.78, 1), (1, 0, 2.5, "C#5", 0.84, 0), (1, 2.5, 0.5, "B4", 0.76, 0), (1, 3, 1, "A4", 0.78, 1),
    (2, 0, 2, "F#4", 0.78, 0), (2, 2, 0.5, "D5", 0.82, 0), (2, 2.5, 0.5, "C#5", 0.78, 0), (2, 3, 1, "B4", 0.78, 1), (3, 0, 3.6, "A4", 0.8, 0)]
AIR_REPLY = [(0, 0, 1, "E4", 0.82, 0), (0, 1, 0.5, "D4", 0.78, 0), (0, 1.5, 0.5, "E4", 0.8, 0), (0, 2, 1.8, "F#4", 0.86, 1), (1, 0, 1, "E4", 0.82, 0), (1, 1, 0.5, "C#4", 0.8, 0), (1, 1.5, 0.5, "B3", 0.78, 0), (1, 2, 1.8, "A3", 0.8, 0)]


def travel(src):
    """The air. The same band, beat and length as the song, in another order: one bar of ground, four of the air's second part on the low flute with
    the small flute an octave higher, eight of the air on the flute, two in which the low flute answers, one of ground, and the
    last stroke. It begins and ends so that its beats fall in with those of the song when one follows the other."""
    band, d, rng = Band(src, 300), Stage(64), np.random.default_rng(301)
    G = Grid(302, 0.114)
    sing(band.deep, d["low"], G.later(16), SECOND, rng, by_ear(SECOND, rng), up=-12)
    sing(band.small, d["high"], G.later(16), SECOND, rng, by_ear(SECOND, rng, 0.8), late=0.008, slides=0.2)
    sing(band.flute, d["lead"], G.later(80), AIR, rng, by_ear(AIR, rng), over=(1, 6, 10, 15, 16))
    sing(band.deep, d["low"], G.later(208), AIR_REPLY, rng, (1, 2, 5, 6, 7), over=(1, 2, 6, 7))
    under(band, d, G, ((80, 15, "E4", "C#4"), (96, 15, "D4", "B3"), (112, 15, "D4", "A3"), (128, 14, "B3", "E4"), (144, 15, "C#4", "E4"), (160, 15, "D4", "A3"), (176, 15, "D4", "B3"), (192, 14, "C#4")),
          ((0, 14, "E4"), (208, 14, "E5"), (224, 7, "C#5"), (240, 14, "E4")))
    A, D, E, B = ("A2", "E2", "A2", "E3"), ("D3", "A2", "D3", "A2"), ("E2", "B2", "E2", "B2"), ("B2", "F#2", "E2", "B2")
    ground(band, d, G, (A, D, A, B, A, A, ("G2", "D3", "G2", "D3"), D, E, A, D, B, A, ("A2", "E2", "D3", "A2"), A, A, A), (0, 13, 14, 15), rng)
    return close(band, d, G, src, 300, 3.214)
