"""Version B of the battle music of Morivik (#404), with the band of the map music Eric picked on Dec 28, 2026 (land_morivik.py):
wooden flutes over great drums, a hand drum, a plucked double bass and the drones of a bagpipe. No harp, nothing bowed, no
war horns. Version A is in battlemusic.py and grew out of an older piece that Eric kept.

A bar stays 2.5 seconds, as in all battle music, so the game may go from any loop to another at any bar line. Here a bar is
three slow beats at 72 a minute, each in three light parts: close to the 70 of the map, and the same lilt. The tempo never
changes. What grows from the wait to the fight is how many strokes fall in a beat and how hard they are.

The tunes are the slow air and its second part from land_morivik.travel, back in the bars of three they were first written in."""
import numpy as np

import dsp
import land_morivik as land
from battlemusic import BAR, PRE, Score, weigh
from dsp import SR
from music import m

BEAT = BAR / 3
DID = "Original score written in scripts/audio/battle_flutes.py, on tunes from scripts/audio/land_morivik.py. Single notes from the libraries, joined into slurs, brought in tune, shaped, mixed and given an echo. The breath in the flutes is made in code."

# (bar, beat, beats, note, loudness, cut), as in land_morivik, but three beats to a bar.
AIR = [(0, 0, 1.5, "E5", 0.76, 0), (0, 1.5, 0.5, "F#5", 0.86, 0), (0, 2, 1, "C#5", 0.76, 1), (1, 0, 2.7, "B4", 0.76, 0),
       (2, 0, 0.5, "B4", 0.74, 0), (2, 0.5, 1, "D5", 0.8, 1), (2, 1.5, 0.5, "C#5", 0.76, 0), (2, 2, 1, "A4", 0.76, 0), (3, 0, 2.7, "B4", 0.8, 1),
       (4, 0, 1.5, "E5", 0.8, 1), (4, 1.5, 0.5, "F#5", 0.84, 0), (4, 2, 1, "A5", 0.86, 0), (5, 0, 1, "F#5", 0.84, 1), (5, 1, 1.8, "E5", 0.8, 0),
       (6, 0, 1, "C#5", 0.8, 1), (6, 1, 0.5, "B4", 0.8, 0), (6, 1.5, 0.5, "D5", 0.8, 0), (6, 2, 1, "B4", 0.78, 0), (7, 0, 2.7, "A4", 0.82, 0)]
SECOND = [(0, 0, 1, "A4", 0.78, 0), (0, 1, 0.5, "F#4", 0.74, 0), (0, 1.5, 0.5, "A4", 0.76, 0), (0, 2, 1, "B4", 0.8, 1), (1, 0, 1.5, "C#5", 0.84, 0), (1, 1.5, 0.5, "B4", 0.78, 0), (1, 2, 1, "A4", 0.8, 1),
          (2, 0, 1, "F#4", 0.8, 0), (2, 1, 0.5, "D5", 0.84, 0), (2, 1.5, 0.5, "C#5", 0.8, 0), (2, 2, 1, "B4", 0.8, 1), (3, 0, 2.7, "A4", 0.82, 0)]
REPLY = [(0, 0, 1, "E4", 0.8, 0), (0, 1, 0.5, "D4", 0.78, 0), (0, 1.5, 0.5, "E4", 0.8, 0), (0, 2, 1, "F#4", 0.84, 1), (1, 0, 1, "E4", 0.8, 0), (1, 1, 0.5, "C#4", 0.78, 0), (1, 1.5, 0.5, "B3", 0.76, 0), (1, 2, 0.9, "A3", 0.8, 0)]
FIRST, LAST = [n for n in AIR if n[0] < 4], [n for n in AIR if n[0] >= 4]

WALK = {"A": ("A2", "E2", "A2"), "G": ("G2", "D3", "G2"), "D": ("D3", "A2", "D3"), "E": ("E2", "B2", "E2"), "B": ("B2", "F#2", "B2")}
UNDER = {"A": ("E4", "C#4"), "G": ("D4", "B3"), "D": ("D4", "A3"), "E": ("B3", "E4"), "B": ("D4", "B3")}
RUN = {"A": "A4 C#5 E5 A5 E5 C#5 B4 C#5 E5", "G": "G4 B4 D5 G5 D5 B4 A4 B4 D5", "D": "A4 D5 F#5 A5 F#5 D5 E5 D5 A4", "E": "B4 E5 G5 B5 G5 E5 D5 E5 B4", "B": "B4 D5 F#5 B5 F#5 D5 C#5 D5 B4"}

# One bar of the drums: (place in beats, player, force). `low` and `mid` are the great drum with a round thump under it.
HEART = ((0, "low", 0.5), (0, "hand", 0.4), (0.68, "hand", 0.22), (2, "mid", 0.34), (2, "hand", 0.3), (2.68, "hand", 0.24))
STEP = ((0, "low", 0.64), (0, "hand", 0.52), (0.35, "hand", 0.24), (0.68, "hand", 0.32), (1, "mid", 0.42), (1, "hand", 0.44), (1.68, "hand", 0.34),
        (2, "mid", 0.52), (2, "hand", 0.48), (2.35, "hand", 0.24), (2.68, "hand", 0.38))
DRIVE = ((0, "low", 0.82), (0, "hand", 0.7), (1 / 3, "hand", 0.4), (2 / 3, "mid", 0.5), (2 / 3, "hand", 0.5), (1, "low", 0.66), (1, "hand", 0.62), (4 / 3, "hand", 0.4), (5 / 3, "hand", 0.52),
         (2, "low", 0.74), (2, "hand", 0.66), (7 / 3, "mid", 0.44), (7 / 3, "hand", 0.42), (8 / 3, "mid", 0.58), (8 / 3, "hand", 0.56))
TURN = DRIVE[:10] + tuple((2 + k / 6, who, 0.5 + 0.05 * k) for k in range(1, 6) for who in ("mid", "hand"))      # the last bar of four: the third beat rolls into the next


class Field(Score):
    """A Score (bars, the circle of a loop, the finish) for the players of land_morivik."""

    def __init__(self, src, bars, seed, loop=True):
        super().__init__(None, bars, 3, seed, loop)
        self.band, self.hits = land.Band(src, seed), np.random.default_rng(seed + 1)

    __getitem__ = Score.on

    def at(self, beats, loose=0.0):
        return float(PRE + beats * BEAT + (np.clip(self.rng.normal(0, loose), -2 * loose, 2 * loose) if loose else 0))

    def time(self, bar):
        """The clock of land_morivik.sing, which counts sixteen steps to a bar. The second half of a beat comes late: the lilt."""
        def T(k, loose=0.0):
            b, rest = divmod(k, 16)
            whole, part = divmod(rest / 4, 1)
            return self.at(3 * (bar + b) + whole + float(np.interp(part, (0, 0.5, 1), (0, 0.5 + 1 / 6, 1))), loose)
        return T

    def sing(self, who, to, bar, tune, up=0, much=0.55, late=0.004, slides=0.3):
        land.sing(getattr(self.band, who), self.on(to), self.time(bar), tune, self.rng, land.by_ear(tune, self.rng, much), late=late, up=up, slides=slides)

    def run(self, bar, root, v, to="run"):
        """Nine quick notes on the small flute, a fresh breath on each beat."""
        notes = RUN[root].split()
        for c in range(3):
            self.band.small.breath(self.on(to), [(self.at(3 * bar + c + k / 3, 0.004), notes[3 * c + k], v * (1 if k == 0 else 0.92)) for k in range(3)], self.at(3 * bar + c + 0.96), release=0.05)

    def under(self, bar, root, v=0.62):
        a, b = UNDER[root]
        self.band.deep.breath(self.on("under"), [(self.at(3 * bar, 0.006), a, v), (self.at(3 * bar + 1.5 + 1 / 6, 0.006), b, v)], self.at(3 * bar + 2.85), release=0.16)

    def drums(self, bar, pattern, much=1.0):
        land.groove(self.band, self, self, 3 * bar, pattern, self.hits, much)

    def bass(self, bar, root, much=1.0, beats=(0, 1, 2), lift=True):
        for c in beats:
            long = 0.95 * BEAT * (1 if len(beats) == 3 else 2)
            land.pluck(self.band, self.on("bass"), self.at(3 * bar + c, 0.003), WALK[root][c], long, min(1, much * (0.74, 0.56, 0.64)[c]), self.rng)
            if lift and c == 2:
                land.pluck(self.band, self.on("bass"), self.at(3 * bar + c + 2 / 3, 0.004), m(WALK[root][c]) + (12 if m(WALK[root][c]) < 43 else 0), 0.25, 0.38 * much, self.rng)

    def sticks(self, bar, v, places=(1, 2)):
        for c in places:
            self.band.hand.hit(self.on("rim"), self.at(3 * bar + c, 0.003), v, pan=-0.35)

    def pipes(self, v=0.52, until=None):
        """The drones on A in two octaves, laid end over end every two bars, so that a loop closes on itself."""
        for n in ("A2", "A3"):
            for b in np.arange(0, self.bars if until is None else until, 2):
                self.band.drone.play(self.on("pipes"), PRE + b * BAR, n, 2 * BAR, v, attack=0.5, release=0.5, start=0.15, lean=12 if n == "A2" else 0)

    def round(self, fx, x):
        """As in Score, but the piece is run on past its end as well: some of these effects look ahead."""
        k = 2 * SR if self.loop else 0
        return fx(np.concatenate([x[len(x) - k:], x, x[:k]]))[k:k + len(x)]

    def balance(self, table, seed):
        """table: player -> (dB against the lead, place from left to right, share of echo, change to its sound), as in land_morivik."""
        if missing := set(self.bus) ^ set(table):
            raise SystemExit(f"seated but not placed, or placed but not seated: {missing}")
        ir, out = dsp.space(2.6, seed, 150, 4400, early=0.3), 0
        self.stems = {}
        for k, (db, pan, wet, fx) in table.items():
            x = self.ring(self.bus[k].b)
            x = self.round(fx, x) if fx else x
            x = x * 10 ** ((db - weigh(x)) / 20)
            mid, a = x.mean(1, keepdims=True), (pan + 1) * np.pi / 4
            x = (mid + 0.6 * (1 - abs(pan)) * (x - mid)) * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)
            self.stems[k] = x = x + wet * (dsp.echo(x, ir, 1.0, wrap=self.loop)[:self.n] - x)
            out = out + x
        return out


def desk(seed, drum, hand, high=-5, low=-1, run=-5, bass=-7.5, more=None):
    """Where each player stands. The drums come forward from the wait to the fight; the rest stays."""
    reed = lambda x: dsp.shelf(land.breathy(x, seed + 6), 2500, 1)
    return {"lead": (0, -0.05, 0.24, reed), "low": (low, 0.2, 0.22, lambda x: land.breathy(land.even(x), seed + 7, 400, 2600)), "high": (high, 0.35, 0.24, reed), "run": (run, 0.4, 0.2, reed),
            "under": (-9, 0.3, 0.26, reed), "drum": (drum, 0, 0.16, land.show), "thump": (drum - 8, 0, 0.06, None), "bass": (bass, -0.1, 0.05, land.tip), "hand": (hand, 0.2, 0.1, land.tip),
            "pipes": (-13, 0.1, 0.08, land.mellow)} | (more or {})


def done(s, table, seed, speak=5, end=2.0):
    x = s.balance({k: v for k, v in table.items() if k in s.bus}, seed + 5)
    return s.finish(x, 36, speak, end=end)


def wait(src):
    """Two armies look at each other. Drones, a heartbeat on the great drum and a plucked bass. The flute has the air in two halves,
    and after each the low flute answers."""
    s = Field(src, 16, 400)
    roots = "AAGDEAAAAADBAAAA"
    s.pipes()
    for b, r in enumerate(roots):
        s.drums(b, HEART, 1.0 if b % 4 else 1.08)
        s.bass(b, r, 0.95, (0, 2) if b % 2 else (0,), lift=False)
        if b in (1, 2, 3, 4, 9, 10, 11, 12):
            s.under(b, r, 0.56)
    s.sing("flute", "lead", 1, FIRST)
    s.sing("deep", "low", 6, REPLY)
    s.sing("flute", "lead", 9, LAST)
    s.sing("deep", "low", 14, REPLY)
    return done(s, desk(400, -5, -8.5, low=0), 400, 8.5)


def close(src):
    """The lines draw near. The drums walk from the first bar. The tune begins on the flute, goes to the low flute with the small one an octave above,
    and in the last four bars the air climbs over quick notes, while the great drums strike on every beat."""
    s = Field(src, 12, 410)
    roots = "DABADABAADBA"
    s.pipes(0.54)
    for b, r in enumerate(roots):
        g = b // 4
        s.drums(b, TURN if b % 4 == 3 else DRIVE if g == 2 else STEP, (0.98, 1.1, 0.96)[g] * (0.8 if b % 4 == 3 else 1.1 if b == 0 else 1) + 0.01 * (b % 4))
        s.bass(b, r, 1 + 0.05 * g)
        if g:
            s.sticks(b, 0.5 + 0.1 * g)
        if g == 2:
            s.run(b, r, 0.78)
        else:
            s.under(b, r)
    s.sing("flute", "lead", 0, SECOND)
    s.sing("deep", "low", 4, SECOND, up=-12)
    s.sing("small", "high", 4, SECOND, much=0.8, late=0.008, slides=0.2)
    s.sing("flute", "lead", 8, LAST)
    return done(s, desk(410, -3, -6.5, run=-7.5, more={"rim": (-11, -0.35, 0.16, land.tip)}), 410, 6)


def fight(src):
    """The lines are locked. The same beat, now with great drums on every beat and between, and a roll into every fifth bar. The
    air goes through once on two flutes, then its second part, and its last half once more over quick notes."""
    s = Field(src, 16, 420)
    roots = "AGDEADBADABAADBA"
    s.pipes(0.56)
    for b, r in enumerate(roots):
        s.drums(b, TURN if b % 4 == 3 else DRIVE, 1.12)
        s.bass(b, r, 1.15)
        s.sticks(b, 0.8, (1 / 3, 1, 5 / 3, 2, 8 / 3))
        if b >= 8 or b % 4 in (1, 3):
            s.run(b, r, 0.82)
        else:
            s.under(b, r, 0.66)
    for k, tune in ((0, FIRST), (4, LAST), (8, SECOND), (12, LAST)):
        loud = [(b, c, d, n, min(1, v + 0.08), cut) for b, c, d, n, v, cut in tune]
        s.sing("flute", "lead", k, loud)
        s.sing("small", "high", k, loud, much=0.8, late=0.008, slides=0.2)
    return done(s, desk(420, -0.5, -5, high=-3, run=-7, bass=-7, more={"rim": (-9, -0.35, 0.14, land.tip)}), 420, 6)


def won(src):
    """The air climbs to its top and stays there. One great stroke, a bright chord of flutes, and the drums run out under it."""
    s = Field(src, 4.4, 430, loop=False)
    s.pipes(0.55, until=2)
    for b, r in enumerate("ADE"):
        s.drums(b, TURN if b == 2 else DRIVE, 0.95 + 0.07 * b)
        s.bass(b, r, 1.1)
        s.sticks(b, 0.7)
        s.run(b, r, 0.8)
    climb = [(0, 0, 1.5, "E5", 0.84, 1), (0, 1.5, 0.5, "F#5", 0.84, 0), (0, 2, 1, "A5", 0.88, 0), (1, 0, 1, "F#5", 0.86, 1), (1, 1, 1, "E5", 0.82, 0), (1, 2, 1, "D5", 0.82, 0),
             (2, 0, 1, "E5", 0.86, 1), (2, 1, 1, "G5", 0.88, 0), (2, 2, 0.95, "B5", 0.9, 0)]
    s.sing("flute", "lead", 0, climb)
    end = s.at(9)
    for who, to, n, v in (("flute", "lead", "A5", 0.88), ("small", "high", "E5", 0.8), ("small", "high", "C#5", 0.78), ("deep", "low", "A3", 0.84), ("deep", "low", "E4", 0.78)):
        getattr(s.band, who).breath(s.on(to), [(end, n, v)], end + 2.5, release=0.6)
    land.pluck(s.band, s.on("bass"), end, "A2", 2.6, 0.95, s.rng)
    for c, v in ((0, 1.0), (1, 0.62), (5 / 3, 0.5), (2, 0.5), (8 / 3, 0.4), (3, 0.36)):
        s.drums(3, ((c, "low" if c in (0, 2) else "mid", v), (c, "hand", 0.8 * v)))
    return done(s, desk(430, -0.5, -5, more={"rim": (-10, -0.35, 0.16, land.tip)}), 430, end=2.4)


def lost(src):
    """The flute comes down the end of the air. The low flute answers, with the flute far off above it, over a heartbeat that slows. Both rest on A."""
    s = Field(src, 4.5, 440, loop=False)
    s.pipes(0.5, until=2)
    s.sing("flute", "lead", 0, [(0, 0, 1, "C#5", 0.78, 1), (0, 1, 0.5, "B4", 0.76, 0), (0, 1.5, 0.5, "D5", 0.76, 0), (0, 2, 1, "B4", 0.74, 0), (1, 0, 2.6, "A4", 0.74, 0)])
    answer = [(0, 0, 1, "E4", 0.78, 0), (0, 1, 0.5, "C#4", 0.76, 0), (0, 1.5, 0.5, "B3", 0.74, 0), (0, 2, 1, "B3", 0.72, 0)]
    s.sing("deep", "low", 2, answer)
    s.sing("flute", "high", 2, answer, up=12, late=0.012, slides=0)
    s.band.deep.breath(s.on("low"), [(s.at(9), "A3", 0.74)], s.at(9) + 2.3, release=0.7)
    s.band.flute.breath(s.on("high"), [(s.at(9), "A4", 0.7)], s.at(9) + 2.1, release=0.7)
    for b, c, v in ((0, 0, 0.6), (0, 2, 0.4), (1, 0, 0.52), (1, 2, 0.32), (2, 0, 0.46), (3, 0, 0.42)):
        s.drums(b, ((c, "low", v),))
    for b, r in enumerate("BADA"):
        s.bass(b, r, 0.9 - 0.08 * b, (0,), lift=False)
    return done(s, desk(440, -7, -10, high=-2.5, low=-1, bass=-10), 440, 10.5, end=2.8)
