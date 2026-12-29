"""The music of a battle (#404): for each of two armies three loops (the armies wait, the lines close, the lines
fight) and two endings (won, lost). Everything is written here as notes, on the same free instruments as the two
pieces Eric kept in Spiral 0 (music.py), and grown out of them: Aquilar keeps the horn call in open fifths, the turning
plucked figure that leans on F against E, and the 12-count with its stresses on 1, 4, 7, 9 and 11. Morivik keeps the
drone on D, the harp in 3+3+2, the flute that slides up into its notes, the bowed lyre, the shields and the bent war horn.

ONE BAR IS 2.5 SECONDS everywhere, and bar 1 beat 1 is the first sample of the file. So the game may leave any loop
for another at any bar line. Aquilar counts 12 to a bar, or 12 to two bars while the armies wait. Morivik counts 4.

A LOOP IS A CIRCLE: what rings past the end lands at the start (`Score.ring`). The file then carries the first quarter
second once more at its end, shaped so that the fold in src/audio/loop.ts gives back the circle as it was written.

Morivik has a version B in battle_flutes.py. `pair` makes the clips by which Eric compares the two.

Also here: the six voice files Eric picked, copied to be cues (#405), and the check that holds both contracts."""
import json
import shutil

import numpy as np

import dsp
import look
from dsp import SR
from march import FOLD
from music import BIG, BR, C, FRAME, IDIO, ROPE, STR, TOM, V, Drum, Inst, m
from sources import CC0, LIBS

BAR = 2.5
ARMIES = ("aquilar", "morivik")
MORIVIK = "a"      # the version the game plays: "a" is in this file, "b" has the band of land_morivik.py and is in battle_flutes.py. Eric chooses.
# What the contract on issue #404 asks: bars and whether it loops, or shortest and longest in seconds.
KINDS = {"wait": {"bars": 16}, "close": {"bars": 12}, "fight": {"bars": 16}, "won": {"seconds": (8, 12)}, "lost": {"seconds": (8, 12)}}
SPEC = {f"battle.{a}.{k}": want for a in ARMIES for k, want in KINDS.items()}
LUFS, PHONE, KBPS, RATE, LIMIT_MB = -18.0, 40, 80, 32000, 2.8
ONCE = 5        # our own limit: dB by which the loudest moment of one phrase may beat that of the usual phrase, in any band
# Which version of each line Eric picked last, on Dec 28, 2026: B, whose files end in -tough, or A, whose files end in -picked.
VOICES = {"hold": "tough", "flank": "tough", "charge": "tough", "pursue": "picked", "cry": "picked", "crowd": "picked"}
CUES = (*SPEC, *(f"voice.{k}" for k in VOICES))
USES = ("vcsl", "vsco")


# --- the players ---------------------------------------------------------------------------------------

BARREL, PIPE = "Chordophones/Composite Chordophones/", "Aerophones/Edge-blown Aerophones/"
SEATS = {       # as in music.py: library, recordings, place from left to right
    "bass": (V, STR + "Solo Contrabass/SusNV/", 0.1), "cello": (V, STR + "Cello Section/susvib/", 0.35),
    "cspic": (V, STR + "Cello Section/spic/", 0.4), "vspic": (V, STR + "Viola Section/spic/", 0.1),
    "vtrem": (V, STR + "Violin Section/Trem/", -0.4), "ctrem": (V, STR + "Cello Section/trem/", 0.35),
    "horn": (V, BR + "F Horn/sus/", -0.3), "bone": (V, BR + "Tenor Trombone/sus/", 0.3), "bstac": (V, BR + "Tenor Trombone/stac/", 0.3),
    "tuba": (V, BR + "Tuba/sus/", 0.2), "trump": (V, BR + "Trumpet/susvib/", -0.1), "old": (V, BR + "OldTrombone/Sustain/", 0),
    "reed": (V, "Woodwinds/Bassoon/sus/", -0.25), "pluck": (C, BARREL + "Strumstick/Finger/", -0.35), "harp": (C, BARREL + "Folk Harp/", -0.4),
    "flute": (C, PIPE + "Baroque Alto Recorder/SusVib/", 0.25), "pipe": (C, PIPE + "Baroque Tenor Recorder/SusVib/", 0.3),
    "lyre": (C, "Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/", -0.15),
}
HIDE = lambda size: [FRAME + f"HDrum{size}_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)]
BASSDRUM = [BIG + f"bassdrum_hit_{f}.wav" for f in ("mp1", "mf1", "f", "ff")]
DRUMS = {       # recordings, place, and how they are treated
    "frame": (HIDE("L"), 0, {}), "big": (BASSDRUM, 0, {}),
    "cajon": ([IDIO + f"Cajon/Cajon_hit{h}_{d}_rr{r}.wav" for d in ("mp", "f") for h in (2, 3) for r in (1, 2)], 0.2, {}),
    "claps": ([IDIO + f"Claps/Clap_rr{r}.wav" for r in range(1, 7)], -0.2, {}), "solo": ([IDIO + f"Claps/SoloClap_vl{r}.wav" for r in range(1, 5)], 0.35, {}),
    "rope": ([ROPE + f"RopeSnare_low_ns_Main_vl{v}_rr2.wav" for v in (1, 2, 3)], 0.1, {}),
    "bigD": (BASSDRUM, 0, {"tune": -2}), "frameD": (HIDE("L"), -0.2, {"tune": -3}), "small": (HIDE("S"), 0.3, {"tune": -2}),
    "tom": ([TOM + f"Mallet/TomH_HitM_v{v}_rr{r}_Mid.wav" for v in (2, 3, 4) for r in (1, 2)], 0.1, {"tune": -5}),
    "wood": ([TOM + f"TomH_rimS_v{v}_rr{r}_Mid.wav" for v in (2, 4) for r in (1, 2)] + [IDIO + f"Cajon/Cajon_hit1_{d}_rr{r}.wav" for d in ("f", "fff") for r in (1, 2)], 0, {"tune": -4, "cut": 0.25}),
}


def astray(x, note):
    """Semitones by which a recorded note lies above its name, read from its first six overtones."""
    y = x[int(0.12 * SR):int(1.4 * SR)]
    y = x if len(y) < SR // 5 else y
    n = 1 << 18
    p = np.log1p(200 * (q := np.abs(np.fft.rfft(y * np.hanning(len(y)), n))) / q.max())
    off, h = np.arange(-0.5, 0.501, 0.01), np.arange(1, 7)
    at = np.outer(440 * 2 ** ((note + off - 69) / 12), h) / SR * n
    return float(off[int(np.argmax((np.interp(at, np.arange(len(p)), p) / h ** 0.5).sum(1)))])


class Tuned(Inst):
    """The sample player of music.py, with each recorded note measured first and brought in tune."""
    off = None

    def play(self, bus, t, note, dur, vel=0.7, det=0.0, **kw):
        note = m(note) if isinstance(note, str) else note
        near = min(self.notes, key=lambda n: (abs(n - note), n))
        self.off = self.off or {}
        if near not in self.off:
            self.off[near] = float(np.median([astray(self.sample(f).mean(1), near) for fs in self.notes[near].values() for f in fs[:2]]))
        super().play(bus, t, note, dur, vel, det=det - self.off[near], **kw)


class Players:
    """Each is seated when first called for."""

    def __init__(self, src):
        self.src = src

    def __getattr__(self, k):
        if k in SEATS:
            lib, where, pan = SEATS[k]
            who = Tuned(self.src, lib, where, pan)
        else:
            files, pan, how = DRUMS[k]
            who = Drum(self.src, C, files, pan, **how)
        setattr(self, k, who)
        return who


# --- the desk --------------------------------------------------------------------------------------------

PRE, TAIL = 1.0, 9.0


def weigh(x):
    """Loudness of a player over the moments in which it plays, in dB, with the ear's weighting (BS.1770, near enough)."""
    y = dsp.shelf(dsp.filt(x, "highpass", 60), 1700, 4)
    k = int(0.4 * SR)
    e = (y[:len(y) // k * k].reshape(-1, k, 2) ** 2).mean(1).sum(1)
    e = e[e > e.max() * 0.03]
    return 10 * np.log10(e.mean() + 1e-15)


class Score:
    """One piece: its players, its bars and one bus for each player. `count` is how many counts make a bar."""

    def __init__(self, players, bars, count, seed, loop=True, sway=0.004):
        self.p, self.n, self.unit, self.loop, self.sway = players, int(round(bars * BAR * SR)), BAR / count, loop, sway
        self.bars, self.rng, self.bus = bars, np.random.default_rng(seed), {}

    def on(self, k):
        if k not in self.bus:
            self.bus[k] = dsp.Bus(PRE + self.n / SR + TAIL)
        return self.bus[k]

    def t(self, b, c=0.0):
        return PRE + b * BAR + c * self.unit + self.rng.normal(0, self.sway)

    def play(self, who, b, c, note, d, v, to=None, late=0.0, **kw):
        """A note of d counts, on count c of bar b. `to` names another bus, for a player heard from far off."""
        getattr(self.p, who).play(self.on(to or who), self.t(b, c) + late, note, d * self.unit, v, **kw)

    def line(self, who, b, notes, v, up=0, **kw):
        for c, d, n in notes:
            self.play(who, b, c, m(n) + up, d, v, **kw)

    def hold(self, who, b, bars, note, v, end=None, **kw):
        """A held note, bowed again every two bars on the bar line, so that a cross-fade there meets a fresh stroke."""
        end = v if end is None else end
        for k in range(0, bars, 2):
            n = min(2, bars - k)
            at = lambda q: v + (end - v) * q / bars
            getattr(self.p, who).play(self.on(who), self.t(b + k), note, n * BAR + 0.15, at(k), end=at(k + n), release=0.5, **kw)

    def hit(self, who, b, c, v, pan=None, late=0.0):
        getattr(self.p, who).hit(self.on(who), self.t(b, c) + late, min(v, 1), pan=pan)

    def ring(self, x):
        """Fold everything outside the piece back into it (a loop), or cut it to its length (an ending)."""
        i = int(PRE * SR)
        if not self.loop:
            return x[i:i + self.n]
        x = np.concatenate([np.zeros((self.n - i, 2)), x])
        x = np.concatenate([x, np.zeros((-len(x) % self.n, 2))])
        return x.reshape(-1, self.n, 2).sum(0)

    def round(self, fx, x):
        """Send x through an effect that has a memory. A loop is run up from its own last two seconds."""
        k = 2 * SR if self.loop else 0
        return fx(np.concatenate([x[len(x) - k:], x]))[k:]

    def mix(self, table, ir, fx=None):
        """table: player -> (dB against the leading player, share of echo). Nobody here can hear, so each player is
        brought to its place by measurement. A share of 1 or more is a player heard mostly through the echo."""
        out = 0
        if missing := set(self.bus) ^ set(table):
            raise SystemExit(f"seated but not placed, or placed but not seated: {missing}")
        for k, (db, wet) in table.items():
            x = self.ring(self.bus[k].b)
            if fx and k in fx:
                x = self.round(fx[k], x)
            x = x * 10 ** ((db - weigh(x)) / 20)
            y = dsp.echo(x, ir, 1.0, wrap=self.loop)[:self.n]
            out = out + ((0.4 * x + 0.8 * (y - x)) if wet >= 1 else x + wet * (y - x))
        return out

    def finish(self, x, low, speak, air=0.0, end=2.0):
        """`speak` lifts the middle, in dB, so that a phone can carry the piece. `air` tilts what lies above 3 kHz."""
        x = self.round(lambda q: dsp.shelf(dsp.bell(dsp.filt(q, "highpass", low), 1250, speak, 0.5), 3000, air), x)
        if not self.loop:
            return dsp.fade(x, 0.002, end)
        # The player folds the last FOLD seconds into the start: start * sin + end * cos. With this shape on the end the sum is
        # the circle itself. The floor keeps the last samples above what the player takes for silence.
        k = np.arange(int(round(FOLD * SR))) / (FOLD * SR) * np.pi / 2
        return np.concatenate([x, x[:len(k)] * np.maximum((1 - np.sin(k)) / np.maximum(np.cos(k), 1e-9), 0.05)[:, None]])


# --- Aquilar: E, the Andalusian scale, a 12-count ----------------------------------------------------------

STRESS = (0, 3, 6, 8, 10)
CHORD = {"E": ("E", "B", "G#"), "A": ("A", "E", "C"), "G": ("G", "D", "B"), "F": ("F", "C", "A"), "D": ("D", "A", "F"), "C": ("C", "G", "E")}
# The plucked figure of music.py on E and A, and the same turn on the other steps of the scale.
FIGURE = {"E": "E3 B3 E4 F4 E4 D4 G#4 F4 E4 D4 C4 B3", "A": "A3 E4 A4 B4 A4 G#4 A4 F4 E4 F4 G#4 E4", "G": "G3 D4 G4 A4 G4 F4 B4 A4 G4 F4 D4 B3",
          "F": "F3 C4 F4 G4 F4 E4 A4 G4 F4 E4 C4 A3", "D": "D3 A3 D4 E4 D4 C4 F4 E4 D4 C4 A3 F3", "C": "C3 G3 C4 D4 C4 B3 E4 D4 C4 B3 G3 E3"}
STAGE_A = lambda: dsp.space(1.9, 3, 160, 5200, early=0.25)      # the room of music.aquilar


def aquilar_wait(p):
    """Two armies look at each other. A held low E, the 12-count spread over two bars, a few plucked notes that lean on F, a
    horn call from far off every four bars and violins trembling between B and C."""
    s = Score(p, 16, 12, 101)
    for b in range(0, 16, 4):
        s.hold("bass", b, 4, "E1", 0.45, 0.55)
        s.hold("bass", b, 4, "E2", 0.4, 0.5)
        s.hold("cello", b, 4, "B2", 0.35, 0.45)
    for b, n in zip(range(0, 16, 4), ("B4", "C5", "B4", "A4")):
        s.hold("vtrem", b, 2, n, 0.3, 0.5)
        s.hold("vtrem", b + 2, 2, n, 0.5, 0.3)
    # Two bars are one slow round of twelve, so a slow count is two of ours.
    for k, counts in enumerate(((0, 6, 10), (0, 3, 6), (0, 6, 8, 10), (0, 6), (0, 6, 10), (0, 3, 6, 10), (0, 6, 8), (0, 3, 6))):
        for c in counts:
            s.hit("frame", 2 * k, 2 * c, {0: 0.6, 6: 0.5}.get(c, 0.4))
        for c in ((8, 10), (3, 10), (8, 11), (4, 10))[k % 4]:
            s.hit("solo", 2 * k, 2 * c + (k % 2), 0.4, pan=(-0.7, 0.6, 0.2, -0.3)[k % 4])
    says = ("0E3 2B3 3E4 4F4 6E4", "0E3 3D4 4C4 6B3 9F3", "0E3 2B3 3E4 4F4 6G#4 8F4", "0F3 3C4 4A3 6B3 10E3",
            "0E3 2B3 3F4 4E4 6D4 8B3", "0A3 3E4 4F4 6E4 9C4", "0E3 2B3 3E4 4F4 6E4 8D4", "0F3 2C4 3E4 4C4 6B3 10G#3")
    for k, phrase in enumerate(says):
        for w in phrase.split():
            c = int(w[0]) if not w[:2].isdigit() else int(w[:2])
            s.play("pluck", 2 * k, 2 * c, w[len(str(c)):], 9, 0.72 if c in (0, 6) else 0.6, release=0.5)
        s.play("harp", 2 * k, 0, phrase.split()[0][1:], 11, 0.5, release=0.8)
    for b, call in ((2, ((0, 6, "E3"), (6, 15, "B3"))), (6, ((0, 6, "E3"), (6, 6, "C4"), (12, 9, "B3"))), (10, ((0, 6, "F3"), (6, 15, "C4"))), (14, ((0, 6, "E3"), (6, 6, "D4"), (12, 9, "B3")))):
        for c, d, n in call:
            s.play("horn", b, c, n, d, 0.5, end=0.6 if d < 9 else 0.35, release=0.6)
    y = s.mix({"pluck": (0, 0.25), "harp": (-7, 0.3), "horn": (-1, 1), "vtrem": (-6, 0.5), "cello": (-6, 0.25), "bass": (-5, 0.15), "frame": (-5, 0.4), "solo": (-14, 0.8)}, STAGE_A())
    return s.finish(y, 40, 4)


def drive(s, b, r, v, violas=True):
    """Short bowed strings on every count, as in music.aquilar."""
    root, fifth, third = CHORD[r]
    for c in range(12):
        hard = c in STRESS
        q = min(1, v * (1 if hard else 0.6))
        s.play("cspic", b, c, f"{root}2" if not hard or c == 0 else f"{fifth}2" if r == "E" else f"{root}3", 1, q)
        if violas:
            s.play("vspic", b, c, f"{third}4" if hard else f"{root}4" if r in "EFD" else f"{root}3", 1, q)


def figure(s, b, r, v, harp=True):
    for c, n in enumerate(FIGURE[r].split()):
        s.play("pluck", b, c, n, 2, min(1, v + (0.15 if c in STRESS else 0)))
        if harp:
            s.play("harp", b, c, m(n) - 12, 2.5, 0.5)


def strum(s, b, c, r, v):
    root, fifth, third = CHORD[r]
    high = r in "AGF"
    for i, n in enumerate((f"{root}3", f"{fifth}{4 if high else 3}", f"{root}4", f"{third}{5 if r == 'A' else 4}", f"{fifth}{5 if high else 4}")):
        s.play("pluck", b, c, n, 1.5, v, late=0.011 * i)


def aquilar_close(p):
    """The lines draw near. The full 12-count is there from the first bar. Every four bars something joins: hand claps, then
    strummed chords and a rope drum. The horns call at the end of each four, higher each time."""
    s = Score(p, 12, 12, 102)
    roots = "EEFEEAGFAGFE"
    for b, r in enumerate(roots):
        g = b // 4                  # 0, 1, 2
        v = 0.68 + 0.013 * b
        s.hold("bass", b, 1, "E1" if r == "E" else f"{r}1", v, v + 0.03)
        s.hold("cello", b, 1, f"{CHORD[r][1]}{3 if r in 'AGF' else 2}", v - 0.1, v)
        for c in STRESS:
            s.hit("big" if c in (0, 6) and g else "frame", b, c, v + (0.12 if c == 0 else 0))
        for c in range(12):
            s.hit("cajon", b, c, (0.8 if c in (3, 8, 10) else 0.45) * (0.75 + 0.02 * b))
        if g >= 1:
            for c in (1, 2, 4, 5, 7, 9, 11):
                s.hit("claps", b, c, v, pan=s.rng.uniform(-0.6, 0.1))
            for c in (3, 6, 8, 10):
                s.hit("solo", b, c + 0.5, v - 0.05)
        if g == 2:
            for c in np.arange(0, 12, 0.5):
                s.hit("rope", b, c, (0.75 if c in STRESS else 0.42) * (0.7 + 0.02 * b))
            for c in (2.5, 3, 5.5, 6, 7.5, 8, 9.5, 10):
                strum(s, b, c, r, 0.75 if c % 1 == 0 else 0.5)
        figure(s, b, r, v, harp=g > 0)
        drive(s, b, r, 0.72 + 0.016 * b)
    for b, up in ((2, 0), (6, 0), (10, 0)):
        lo, hi = {2: ("F3 C4 F4", "E3 B3 E4 F4 E4"), 6: ("G3 D4 G4", "F3 C4 A4 G4 F4"), 10: ("F3 C4 A4", "E3 B3 E4 G#4 B4")}[b]
        for c, d, n in zip((0, 3, 6), (2.8, 2.8, 5.6), lo.split()):
            s.play("horn", b, c, n, d, 0.6 + 0.01 * b, end=0.68 + 0.01 * b)
            s.play("bone", b, c, m(n) - 12, d, 0.55 + 0.01 * b)
        for c, d, n in zip(STRESS, (2.8, 2.8, 1.8, 1.8, 1.8), hi.split()):
            s.play("horn", b + 1, c, n, d, 0.68 + 0.01 * b)
            s.play("bone", b + 1, c, m(n) - 12, d, 0.6 + 0.01 * b)
    for b, n, v in ((0, "B4", 0.3), (1, "B4", 0.32), (2, "C5", 0.36), (3, "B4", 0.4), (4, "B4", 0.42), (5, "C5", 0.45), (6, "D5", 0.48), (7, "C5", 0.52), (8, "E5", 0.56), (9, "D5", 0.6), (10, "C5", 0.64), (11, "B4", 0.7)):
        s.hold("vtrem", b, 1, n, v, v + 0.04)
    y = s.mix({"horn": (0, 0.3), "bone": (-4, 0.2), "pluck": (-2, 0.15), "harp": (-9, 0.2), "vtrem": (-8, 0.25), "cspic": (-4, 0.15), "vspic": (-7, 0.15), "cello": (-9, 0.15), "bass": (-7, 0.1),
               "frame": (-3, 0.18), "big": (-3, 0.18), "cajon": (-6, 0.12), "claps": (-9, 0.2), "solo": (-10, 0.2), "rope": (-10, 0.15)}, STAGE_A())
    return s.finish(y, 42, 4)


def aquilar_fight(p):
    """The lines are locked. Four phrases of four bars. The brass sings the first, runs in the second, drops to horns and
    trombones in the third and sings the first again, changed. Every fourth bar the low brass hits all five stresses."""
    s = Score(p, 16, 12, 103)
    roots = "AGFEAGFEDCFEAGFE"
    tune = (
        "0.5.8.C5 6.5.6.E5|0.5.8.D5 6.5.6.B4|0.5.8.C5 6.3.6.A4 10.1.8.B4|0.5.8.B4 6.1.8.G#4 8.1.8.F4 10.1.8.E4",
        "0.2.8.E5 3.2.8.D5 6.1.8.C5 8.1.8.D5 10.1.8.E5|0.2.8.D5 3.2.8.C5 6.1.8.B4 8.1.8.C5 10.1.8.D5|0.2.8.C5 3.2.8.B4 6.1.8.A4 8.1.8.B4 10.1.8.C5|0.5.8.B4 6.5.6.G#4",
        "0.2.8.D4 3.2.8.A3 6.1.8.F4 8.1.8.E4 10.1.8.D4|0.2.8.C4 3.2.8.G3 6.1.8.E4 8.1.8.D4 10.1.8.C4|0.2.8.F4 3.2.8.C4 6.1.8.A4 8.1.8.G4 10.1.8.F4|0.5.8.E4 6.5.6.F4",
        "0.5.8.E5 6.5.6.C5|0.5.8.D5 6.3.6.B4 10.1.8.C5|0.5.8.C5 6.5.6.A4|0.2.8.B4 3.2.8.C5 6.1.8.B4 8.1.8.A4 10.1.8.G#4")
    for b, r in enumerate(roots):
        k, last = b // 4, b % 4 == 3
        root, fifth, third = CHORD[r]
        s.hold("bass", b, 1, f"{root}{2 if r in 'DC' else 1}", 0.7, 0.75)
        for c in (0, 6):
            d, v = 5.7, 0.62 if k != 2 else 0.55
            s.play("bone", b, c, f"{root}3" if r != "E" else "E3", d, v, end=v + 0.1)
            s.play("tuba", b, c, f"{root}2", d, v)
            s.play("cello", b, c, f"{root}3", d, v)
            if k != 2:
                s.play("horn", b, c, f"{fifth}{4 if r in 'AGF' else 3}", d, v, end=v + 0.1)
        for w in tune[k].split("|")[b % 4].split():
            c, whole, part, n = w.split(".")
            d = float(f"{whole}.{part}")
            if k == 2:              # the tune goes to the horns, doubled below by trombones
                s.play("horn", b, float(c), n, d, 0.85, to="call", end=0.9)
                s.play("bone", b, float(c), m(n) - 12, d, 0.75, to="call", end=0.8)
            else:
                s.play("trump", b, float(c), n, d, 0.72, end=0.8)
                if k == 3:
                    s.play("horn", b, float(c), m(n) - 12, d, 0.7, to="call")
        if last:
            for c in STRESS:
                for n in ("E2", "E3", "B3"):
                    s.play("bstac", b, c, n, 2, 0.8 + 0.01 * c)
        for c in STRESS:
            s.hit("big" if c in (0, 6) else "frame", b, c, 0.85 + (0.1 if c == 0 else 0))
        for c in range(12):
            s.hit("cajon", b, c, 0.85 if c in (3, 8, 10) else 0.5)
        for c in (1, 2, 4, 5, 7, 9, 11):
            s.hit("claps", b, c, 0.75, pan=s.rng.uniform(-0.6, 0.1))
        for c in (3, 6, 8, 10):
            s.hit("solo", b, c + 0.5, 0.7)
        for c in np.arange(0, 12, 1 if k == 2 and not last else 0.5):
            s.hit("rope", b, c, 0.85 if c in STRESS else 0.42 + 0.015 * c)
        if k % 2:
            figure(s, b, r, 0.8)
        else:
            for c in (0, 1.5, 2.5, 3, 5.5, 6, 7.5, 8, 9.5, 10):
                strum(s, b, c, r, 0.85 if c % 1 == 0 else 0.55)
        drive(s, b, r, 0.9)
        if k != 2:
            n = {"A": "E5", "G": "D5", "F": "C5", "E": "B4"}[r]
            s.hold("vtrem", b, 1, n, 0.6, 0.7)
            s.hold("vtrem", b, 1, m(n) + 12, 0.5, 0.6)
        else:
            s.hold("vtrem", b, 1, f"{fifth}4", 0.6, 0.7)
    y = s.mix({"trump": (0, 0.2), "call": (0, 0.2), "horn": (-5, 0.2), "bone": (-5, 0.16), "bstac": (-3, 0.16), "tuba": (-7, 0.12), "cello": (-9, 0.12), "bass": (-7, 0.1), "vtrem": (-9, 0.2),
               "cspic": (-6, 0.12), "vspic": (-8, 0.12), "pluck": (-5, 0.12), "harp": (-12, 0.12), "big": (-1, 0.16), "frame": (-3, 0.16), "cajon": (-6, 0.1), "claps": (-9, 0.18), "solo": (-10, 0.18), "rope": (-8, 0.14)}, STAGE_A())
    return s.finish(y, 45, 4)


def aquilar_won(p):
    """The horn call of the piece, answered, then F falls to E and the chord opens in the major. Claps run out after it."""
    s = Score(p, 4.4, 12, 104, loop=False)
    for c, d, n in ((0, 2.8, "E3"), (3, 2.8, "B3"), (6, 1.8, "E4"), (8, 1.8, "G#4"), (10, 1.8, "B4")):
        s.play("horn", 0, c, n, d, 0.8)
        s.play("bone", 0, c, m(n) - 12, d, 0.7)
    for b, c, d, chord in ((1, 0, 5.7, "A3 E4 C5"), (1, 6, 5.7, "G3 D4 D5"), (2, 0, 5.7, "F3 C4 C5"), (2, 6, 1.6, "F3 C4 A4"), (2, 8, 1.6, "F3 C4 A4"), (2, 10, 1.6, "F3 C4 C5"), (3, 0, 13, "E3 B3 G#4")):
        lo, mid, hi = chord.split()
        end = 0.55 if d > 6 else 0.9
        for who, n, v in (("bone", lo, 0.8), ("tuba", m(lo) - 12, 0.75), ("horn", mid, 0.8), ("trump", hi, 0.78)):
            s.play(who, b, c, n, d, v, end=end, release=0.8 if d > 6 else 0.12)
    s.play("trump", 3, 0, "B4", 13, 0.7, end=0.5, release=0.8)
    s.play("trump", 3, 0, "E5", 13, 0.75, end=0.55, release=0.8)
    s.hold("bass", 3, 1, "E1", 0.8, 0.5)
    for b, r in enumerate("EAF"):
        drive(s, b, r, 0.75 + 0.07 * b)
    figure(s, 0, "E", 0.75)
    for c in (0, 3, 5.5, 6, 8, 10):
        strum(s, 1, c, "A" if c < 5.5 else "G", 0.85)
        strum(s, 2, c, "F", 0.85)
    for k in range(3):
        strum(s, 3, 3 * k, "E", 0.9 - 0.15 * k)
    for b in range(3):
        for c in STRESS:
            s.hit("big" if c in (0, 6) else "frame", b, c, 0.75 + 0.08 * b)
        for c in range(12):
            s.hit("claps", b, c, 0.7, pan=s.rng.uniform(-0.6, 0.1))
            if b == 2:
                s.hit("rope", b, c, 0.5 + 0.04 * c)
    s.hit("big", 3, 0, 1)
    s.hit("frame", 3, 0, 1)
    for i, c in enumerate(STRESS):
        s.hit("claps", 3, c, 0.8 - 0.1 * i, pan=0.4 * (-1) ** i)
        s.hit("frame", 3, c, 0.7 - 0.1 * i)
    y = s.mix({"trump": (0, 0.25), "horn": (-2, 0.25), "bone": (-4, 0.2), "tuba": (-7, 0.15), "bass": (-9, 0.1), "cspic": (-7, 0.15), "vspic": (-9, 0.15), "pluck": (-5, 0.15), "harp": (-12, 0.15),
               "big": (-3, 0.2), "frame": (-4, 0.2), "claps": (-8, 0.25), "rope": (-10, 0.2)}, STAGE_A())
    return s.finish(y, 42, 4, end=2.4)


def aquilar_lost(p):
    """The same call upside down: one horn comes down from F to the low E, the drum slows, and the plucked figure stops on its
    leaning note before it settles."""
    s = Score(p, 4.5, 12, 105, loop=False)
    for b, c, d, n, v in ((0, 0, 5.8, "E4", 0.7), (0, 6, 5.8, "F4", 0.75), (1, 0, 2.9, "E4", 0.68), (1, 3, 2.9, "D4", 0.64), (1, 6, 5.8, "C4", 0.62), (2, 0, 8.7, "B3", 0.6), (2, 9, 2.8, "F3", 0.5), (3, 0, 13, "E3", 0.55)):
        s.play("horn", b, c, n, d, v, end=v - 0.08 if d < 12 else 0.25, release=0.35 if d < 12 else 0.9)
    for b, lo, mid in ((0, "E2", "B3"), (1, "A2", "E3"), (2, "F2", "C3"), (3, "E2", "B2")):
        s.hold("cello", b, 1, lo, 0.6 - 0.05 * b, 0.55 - 0.05 * b)
        s.hold("cello", b, 1, mid, 0.55 - 0.05 * b, 0.5 - 0.05 * b)
    s.hold("bass", 0, 2, "E1", 0.55, 0.5)
    s.hold("bass", 2, 2, "E1", 0.5, 0.3)
    for b, n in enumerate(("B4", "C5", "A4", "B4")):
        s.hold("vtrem", b, 1, n, 0.45 - 0.05 * b, 0.4 - 0.05 * b)
    for b, c, v in ((0, 0, 0.75), (0, 6, 0.55), (1, 0, 0.65), (1, 8, 0.45), (2, 0, 0.55), (3, 0, 0.5)):
        s.hit("big" if c == 0 else "frame", b, c, v)
    for b, c, n, v in ((1, 0, "A3", 0.6), (1, 3, "E4", 0.55), (1, 6, "C4", 0.55), (2, 0, "F3", 0.6), (2, 3, "C4", 0.55), (2, 6, "F4", 0.6), (3, 0, "E3", 0.6), (3, 2, "B3", 0.5), (3, 4, "E4", 0.5), (3, 7, "F4", 0.5), (3, 10, "E4", 0.42)):
        s.play("pluck", b, c, n, 9, v, release=0.6)
    y = s.mix({"horn": (0, 0.6), "cello": (-7, 0.3), "bass": (-9, 0.15), "vtrem": (-10, 0.5), "pluck": (-5, 0.3), "big": (-6, 0.35), "frame": (-8, 0.35)}, STAGE_A())
    return s.finish(y, 40, 5, end=2.8)


# --- Morivik: D minor over a drone, four beats, five main notes --------------------------------------------

LYRE = {"D": "D3 A3 D4 F4 D4 A3 G4 F4", "C": "C3 G3 C4 E4 C4 G3 F4 E4", "F": "F3 C4 F4 A4 F4 C4 G4 F4", "G": "G3 D4 G4 A4 G4 D4 C5 A4"}
STAGE_M = lambda: dsp.space(2.6, 8, 140, 4200, early=0.2)       # the room of music.morivik
SCOOP = [(0, -1.6), (0.07, 0), (9, 0)]


def horn_bell(h):
    """The war horn: an old trombone driven hard through a brass bell, as in music.morivik."""
    h = np.tanh(3.2 * h) / 2.2
    return dsp.filt(dsp.bell(dsp.bell(h, 720, 5, 1.4), 1500, 4, 1.6), "highpass", 130)


def carnyx(s, b, c, n, d, v, men=3, to="old"):
    """War horns that slide up into the note, waver, and fall away. d in beats. The men are not quite in tune."""
    d *= s.unit
    for k in range(men):
        waver = [(d * u, 0.35 * np.sin(9 * u + k)) for u in np.linspace(0.3, 0.85, 8)]
        s.p.old.play(s.on(to), s.t(b, c) + 0.03 * k, n, d, v, end=min(1, v + 0.15), det=s.rng.normal(0, 0.1), pan=-0.6 + 0.6 * k if men > 1 else 0.3,
                     bend=[(0, -3), (0.12 + 0.03 * k, 0)] + waver + [(d, 0), (d + 0.3, -5 if d > 1 else -2)], release=0.3)


def shields(s, b, c, v, n=9):
    """A rank of men striking shields together, never quite at once."""
    for _ in range(n):
        s.hit("wood", b, c, v * s.rng.uniform(0.6, 1), pan=s.rng.uniform(-0.9, 0.9), late=abs(s.rng.normal(0, 0.022)))


def wind(s, level):
    """Moving air, whole turns to a round so that it closes on itself."""
    n = len(s.on("wind").b)
    t = np.arange(n) / SR - PRE
    x = dsp.filt(dsp.filt(s.rng.standard_normal((n, 2)), "lowpass", 700, 1), "highpass", 180, 1)
    w = 2 * np.pi / (s.n / SR)
    x *= ((t >= 0) & (t < s.n / SR))[:, None] * (1.3 + np.sin(5 * w * t) * np.sin(2 * w * t + 1))[:, None]
    s.on("wind").b += level * x


def drone(s, b, bars, v, end, reed=True):
    s.hold("bass", b, bars, "D1", v + 0.08, end + 0.08)
    s.hold("cello", b, bars, "D2", v, end)
    s.hold("cello", b, bars, "A2", v - 0.05, end - 0.05)
    if reed:
        s.hold("reed", b, bars, "D3", v, end)


def harp(s, b, r, v, low=False):
    for i, n in enumerate(LYRE[r].split()):
        s.play("harp", b, i / 2, n, 2, v + (0.18 if i in (0, 3, 6) else 0))
        if low and i in (0, 3, 6):
            s.play("harp", b, i / 2, m(n) - 12, 2, 0.7)


def sung(s, b, words, v, flute=0.5):
    """The bowed lyre with its lower octave, and the flute along with it. words: beat, length, note."""
    for w in words.split():
        c, whole, part, n = w.split(".")
        c, d = float(c) / 2, float(f"{whole}.{part}")       # c in half beats
        s.play("lyre", b, c, n, d, v, release=0.3)
        s.play("lyre", b, c, m(n) - 12, d, v - 0.1, release=0.3, pan=0.25)
        if flute:
            s.play("flute", b, c, n, d, flute, bend=SCOOP)


def morivik_wait(p):
    """Mist between two armies. The drone breathes, the harp figure at half its speed drops a note here and there, a
    flute speaks and a bowed lyre answers lower, and every four bars one war horn sounds far away."""
    s = Score(p, 16, 4, 201, sway=0.007)
    for b in range(0, 16, 4):
        drone(s, b, 2, 0.4, 0.55)
        drone(s, b + 2, 2, 0.55, 0.4, reed=False)
    drops = ((5, 7), (2, 6), (1, 7), (1, 5), (5, 6), (2, 7), (3, 6), (2, 5))       # never 0 or 4, which are bar lines
    for k in range(8):
        r = "C" if k in (3, 7) else "D"
        for i, n in enumerate(LYRE[r].split()):
            if i not in drops[k]:
                s.play("harp", 2 * k, i, n, 3.4, 0.55 + (0.12 if i in (0, 3, 6) else 0), release=0.8)
        s.hit("bigD", 2 * k, 0, 0.5)
        s.hit("bigD", 2 * k, 0.75, 0.36)
        s.hit("frameD", 2 * k + 1, (0, 2, 0, 1.5)[k % 4], 0.42)
        for c in ((3,), (2, 3), (3.5,), (1, 3))[k % 4]:
            s.hit("small", 2 * k + 1, c, 0.34)
    flute = {0: ((0, 1.5, "A4"), (1.5, 0.5, "C5"), (2, 1.9, "D5"), (4, 3, "A4")), 4: ((0, 0.75, "F5"), (0.75, 0.75, "D5"), (1.5, 0.5, "C5"), (2, 1.9, "A4"), (4, 3, "G4")),
             8: ((0, 1.5, "A4"), (1.5, 0.5, "G4"), (2, 1.9, "C5"), (4, 3, "D5")), 12: ((0, 1, "G4"), (1, 0.5, "A4"), (1.5, 0.5, "C5"), (2, 1.9, "A4"), (4, 3, "F4"))}
    for b, notes in flute.items():
        for c, d, n in notes:
            s.play("flute", b, c + 1, n, d, 0.6, end=0.45 if d > 2 else None, bend=SCOOP, release=0.25)
    for b, n1, n2 in ((2, "D4", "C4"), (6, "F4", "E4"), (10, "D4", "F4"), (14, "E4", "D4")):
        s.play("lyre", b, 2, n1, 2, 0.6, release=0.4)
        s.play("lyre", b + 1, 0, n2, 3, 0.6, end=0.4, release=0.6)
    for b, n, d in ((3, "D3", 2.4), (7, "A2", 2.6), (11, "D3", 2.8), (15, "C3", 2.2)):
        carnyx(s, b, 1, n, d, 0.55, 1)
    wind(s, 0.01)
    y = s.mix({"flute": (0, 0.6), "harp": (-2, 0.3), "lyre": (-5, 0.5), "old": (-6, 1), "cello": (-7, 0.2), "bass": (-7, 0.15), "reed": (-11, 0.2), "bigD": (-7, 0.35), "frameD": (-10, 0.4), "small": (-14, 0.45), "wind": (-17, 0)},
              STAGE_M(), {"old": horn_bell})
    return s.finish(y, 38, 4, 3)


def beat(s, b, v, shield=True, toms=0):
    """The drums of music.morivik, 3+3+2."""
    s.hit("bigD", b, 0, v + 0.05)
    s.hit("bigD", b, 1.5, v - 0.05)
    s.hit("frameD", b, 3, v)
    for c in (0.5, 1, 2, 2.5, 3.5):
        s.hit("small", b, c, v - 0.12)
    if shield:
        shields(s, b, 1, v)
        shields(s, b, 3, v)
    if toms:
        for c in np.arange(0, 4, toms):
            s.hit("tom", b, c, v - 0.05 + (0.12 if c in (0, 1.5, 3) else 0), pan=0.3 * np.sin(c * 2))


def morivik_close(p):
    """The lines draw near. Harp and skin drums in 3+3+2 from the first bar. Shields join after four bars, low drums and
    trembling cellos after eight. The bowed lyre climbs, and the war horns call at the end of each four."""
    s = Score(p, 12, 4, 202, sway=0.006)
    roots = "DDCDDFCDGFCC"
    for b, r in enumerate(roots):
        g = b // 4
        v = 0.66 + 0.017 * b
        harp(s, b, r, 0.62 + 0.013 * b, low=g > 0)
        beat(s, b, v, shield=g > 0, toms=0.5 if g == 2 else 0)
        if g == 2:
            for n in ("D3", "A3") if r in "DGF" else ("C3", "G3"):
                s.hold("ctrem", b, 1, n, 0.55 + 0.03 * (b - 8), 0.6 + 0.03 * (b - 8))
    drone(s, 0, 4, 0.5, 0.55)
    drone(s, 4, 4, 0.55, 0.62)
    drone(s, 8, 4, 0.6, 0.7)
    for b, words in ((1, "0.1.5.A4 3.0.5.C5 4.1.9.D5"), (2, "0.1.5.E5 3.0.5.D5 4.1.9.C5"), (4, "0.1.5.D5 3.0.5.F5 4.1.0.E5 6.1.0.C5"), (5, "0.2.0.C5 4.1.0.A4 6.1.0.C5"), (6, "0.1.5.E5 3.0.5.G5 4.1.9.E5"),
                     (8, "0.1.5.G5 3.0.5.A5 4.1.0.G5 6.1.0.D5"), (9, "0.1.5.F5 3.0.5.G5 4.1.0.A5 6.1.0.F5"), (10, "0.1.5.E5 3.0.5.G5 4.2.0.G5"), (11, "0.2.0.E5 4.2.0.G5")):
        sung(s, b, words, 0.66 + 0.015 * b)
    carnyx(s, 3, 0, "D3", 1.4, 0.62)
    carnyx(s, 3, 1.5, "A3", 2.2, 0.66)
    carnyx(s, 7, 0, "D3", 1.4, 0.7)
    carnyx(s, 7, 1.5, "A3", 2.2, 0.74)
    carnyx(s, 11, 0, "C3", 3.4, 0.78)
    carnyx(s, 11, 1.5, "G3", 2.2, 0.82)
    y = s.mix({"lyre": (0, 0.3), "flute": (-6, 0.4), "harp": (-2, 0.17), "old": (-1, 0.3), "cello": (-8, 0.17), "ctrem": (-9, 0.2), "bass": (-7, 0.12), "reed": (-12, 0.17),
               "bigD": (-5, 0.17), "frameD": (-7, 0.2), "small": (-6, 0.17), "tom": (-7, 0.17), "wood": (-4, 0.22)}, STAGE_M(), {"old": horn_bell})
    return s.finish(y, 42, 6, 3)


def morivik_fight(p):
    """The lines are locked. War horns call and answer in the first and third phrase, lyre and flute sing over the drums in
    the second and fourth. Shields on two and four throughout, low drums on every half beat, doubled in every fourth bar."""
    s = Score(p, 16, 4, 203, sway=0.006)
    roots = "DDCDDFCDGDFCDFCD"
    for b, r in enumerate(roots):
        last = b % 4 == 3
        harp(s, b, r, 0.72, low=True)
        beat(s, b, 0.85, toms=0.25 if last else 0.5)
        s.hold("bass", b, 1, "D1" if r in "DF" else f"{r}1", 0.75, 0.8)
        s.play("tuba", b, 0, f"{r}2", 3.9, 0.7, end=0.8)
        for n in {"D": ("D3", "A3"), "C": ("C3", "G3"), "F": ("F3", "C4"), "G": ("G3", "D4")}[r]:
            s.hold("ctrem", b, 1, n, 0.7, 0.8)
        s.hold("cello", b, 1, f"{r}2" if r != "G" else "G2", 0.7, 0.75)
        s.play("bone", b, 0, f"{r}3", 1.4, 0.7)             # short horns under everything, on the 3+3+2
        s.play("bone", b, 1.5, f"{r}3", 1.4, 0.7)
        s.play("bone", b, 3, m(f"{r}3") + 7, 0.9, 0.75)
    calls = {0: ((0, 1.4, "D3"), (1.5, 2.3, "A3")), 1: ((0, 1.4, "D3"), (1.5, 1.4, "A3"), (3, 0.9, "C4")), 2: ((0, 1.4, "C3"), (1.5, 2.3, "G3")), 3: ((0, 1.4, "D3"), (1.5, 2.3, "D4")),
             8: ((0, 1.4, "G3"), (1.5, 2.3, "D4")), 9: ((0, 1.4, "D3"), (1.5, 1.4, "A3"), (3, 0.9, "D4")), 10: ((0, 1.4, "F3"), (1.5, 2.3, "C4")), 11: ((0, 1.4, "C3"), (1.5, 2.3, "G3")),
             7: ((1.5, 2.3, "A3"),), 15: ((1.5, 2.3, "A3"),)}
    for b, call in calls.items():
        for c, d, n in call:
            carnyx(s, b, c, n, d, 0.85)
    for b, words in ((4, "0.1.5.D5 3.0.5.F5 4.1.0.E5 6.1.0.D5"), (5, "0.1.5.C5 3.0.5.D5 4.1.0.F5 6.1.0.C5"), (6, "0.1.5.E5 3.0.5.G5 4.1.0.E5 6.1.0.C5"), (7, "0.2.0.D5 4.1.0.A4 6.1.0.C5"),
                     (12, "0.1.5.A5 3.0.5.G5 4.1.0.F5 6.1.0.D5"), (13, "0.1.5.F5 3.0.5.G5 4.2.0.A5"), (14, "0.1.5.G5 3.0.5.E5 4.1.0.C5 6.1.0.E5"), (15, "0.2.0.D5 4.2.0.A5"),
                     (1, "4.2.0.D5"), (3, "4.2.0.F5"), (9, "4.2.0.A5"), (11, "4.2.0.G5")):
        sung(s, b, words, 0.85, flute=0.65)
    y = s.mix({"old": (0, 0.28), "lyre": (-1, 0.25), "flute": (-6, 0.3), "harp": (-5, 0.15), "bone": (-6, 0.17), "tuba": (-7, 0.14), "cello": (-10, 0.15), "ctrem": (-7, 0.17), "bass": (-7, 0.1),
               "bigD": (-3, 0.16), "frameD": (-6, 0.18), "small": (-6, 0.16), "tom": (-5, 0.16), "wood": (-3, 0.2)}, STAGE_M(), {"old": horn_bell})
    return s.finish(y, 45, 6, 3)


def morivik_won(p):
    """The war horns climb, lyre and flute rise with them, and the drone opens into the major while the men beat their shields
    freely until it dies away."""
    s = Score(p, 4.4, 4, 204, loop=False, sway=0.006)
    for b, r in enumerate("DFC"):
        harp(s, b, r, 0.7, low=True)
        beat(s, b, 0.78 + 0.05 * b, toms=0.5)
        s.play("tuba", b, 0, f"{r}2", 3.9, 0.7, end=0.8)
    drone(s, 0, 2, 0.55, 0.65)
    drone(s, 2, 2, 0.65, 0.4)
    carnyx(s, 0, 0, "D3", 1.4, 0.75)
    carnyx(s, 0, 1.5, "A3", 2.3, 0.8)
    carnyx(s, 2, 0, "C3", 1.4, 0.8)
    carnyx(s, 2, 1.5, "G3", 2.3, 0.85)
    sung(s, 0, "4.1.0.D5 6.1.0.E5", 0.75)
    sung(s, 1, "0.1.5.F5 3.0.5.G5 4.2.0.A5", 0.8)
    sung(s, 2, "0.1.5.G5 3.0.5.E5 4.1.0.G5 6.1.0.C6", 0.85)
    for n, v in (("D3", 0.95), ("A3", 0.9), ("D4", 0.9)):
        carnyx(s, 3, 0, n, 3.0, v)
    for n in ("A5", "D5", "F#5"):
        s.play("lyre", 3, 0, n, 4.4, 0.85, end=0.5, release=0.8)
    s.play("flute", 3, 0, "D5", 4, 0.65, end=0.4, bend=SCOOP, release=0.6)
    for i, n in enumerate("D3 A3 D4 F#4 A4 D5".split()):
        s.play("harp", 3, 0.12 * i, n, 5, 0.85, release=1)
    s.play("tuba", 3, 0, "D2", 4, 0.8, end=0.45, release=0.7)
    for d in ("bigD", "frameD", "tom"):
        s.hit(d, 3, 0, 1)
    shields(s, 3, 0, 1, 16)
    for k in range(70):             # no more beat: every man for himself, fewer and fewer
        c = 4.6 * (k / 70) ** 1.25
        s.hit("wood", 3, 0.5 + c, s.rng.uniform(0.45, 0.8) * (1 - 0.13 * c), pan=s.rng.uniform(-0.9, 0.9), late=s.rng.uniform(0, 0.06))
    y = s.mix({"old": (0, 0.3), "lyre": (-1, 0.3), "flute": (-6, 0.35), "harp": (-4, 0.2), "tuba": (-8, 0.15), "cello": (-9, 0.17), "bass": (-9, 0.12), "reed": (-13, 0.17), "bigD": (-2, 0.2), "frameD": (-5, 0.2), "small": (-7, 0.17), "tom": (-6, 0.17), "wood": (-4, 0.25)},
              STAGE_M(), {"old": horn_bell})
    return s.finish(y, 40, 4, 3, end=2.4)


def morivik_lost(p):
    """The flute alone comes down the tune it climbed. One war horn sounds and sinks. A last harp chord without its third."""
    s = Score(p, 4.5, 4, 205, loop=False, sway=0.007)
    drone(s, 0, 2, 0.5, 0.5)
    drone(s, 2, 2, 0.45, 0.25)
    for b, c, d, n, v in ((0, 0, 1.5, "F5", 0.65), (0, 1.5, 0.5, "D5", 0.6), (0, 2, 1.9, "C5", 0.62), (1, 0, 1.5, "A4", 0.6), (1, 1.5, 0.5, "C5", 0.55), (1, 2, 1.9, "G4", 0.58), (2, 0, 1.5, "F4", 0.55), (2, 1.5, 2.4, "E4", 0.52), (3, 0, 4, "D4", 0.5)):
        s.play("flute" if b < 2 else "pipe", b, c, n, d, v, end=0.25 if d > 3 else None, bend=SCOOP, release=0.25 if d < 3 else 0.8, to="flute")
    for b, n in ((0, "D4"), (1, "C4"), (2, "A3"), (3, "A3")):
        s.play("lyre", b, 0, n, 3.8, 0.5 - 0.04 * b, end=0.4 - 0.06 * b, release=0.5)
    t = s.t(1, 2)
    s.p.old.play(s.on("old"), t, "D3", 2.0, 0.6, end=0.45, bend=[(0, -3), (0.15, 0), (0.9, 0), (2.0, -4), (2.4, -5)], release=0.4)
    for b, c, v in ((0, 0, 0.7), (0, 1.5, 0.5), (1, 0, 0.6), (2, 0, 0.5), (3, 0, 0.45)):
        s.hit("bigD", b, c, v)
    for b, notes in ((0, "D3 A3 D4 F4"), (1, "C3 G3 C4 E4"), (2, "A2 E3 A3 C4"), (3, "D3 A3 D4 A4")):
        for i, n in enumerate(notes.split()):
            s.play("harp", b, i * (0.5 if b < 3 else 0.35), n, 4, 0.62 - 0.05 * b, release=0.9)
    y = s.mix({"flute": (0, 0.6), "lyre": (-6, 0.4), "old": (-6, 1), "harp": (-4, 0.3), "cello": (-8, 0.2), "bass": (-9, 0.15), "reed": (-12, 0.2), "bigD": (-7, 0.35)}, STAGE_M(), {"old": horn_bell})
    return s.finish(y, 38, 4, 3, end=2.8)


DID = {
    "aquilar": "Original score written in scripts/audio/battlemusic.py, grown out of listen/music-a.mp3; single notes retuned, shaped, mixed and given an echo.",
    "morivik": "Original score written in scripts/audio/battlemusic.py, grown out of listen/music-b.mp3; single notes retuned, shaped, mixed and given an echo; the war horn is an old trombone bent and driven.",
}


# --- files, rows and the check -------------------------------------------------------------------------------

def path(cue):
    return f"cues/{cue.replace('.', '-')}{'' if 'bars' in SPEC[cue] else '-1'}.mp3"


def piece(src, p, army, kind, version=None):
    if army == "morivik" and (version or MORIVIK) == "b":
        import battle_flutes
        return getattr(battle_flutes, kind)(src)
    return globals()[f"{army}_{kind}"](p)


def pair(src, book, ours):
    """The listening pair for Morivik: a battle in a minute, as the game would lead from piece to piece. It changes on a bar line,
    the piece before fades out over a second, and the new loop comes up from 7 dB below (src/audio/battle-music.ts)."""
    import battle_flutes
    second = np.arange(SR) / SR
    up, down = (10 ** (-7 * (1 - second) / 20))[:, None], np.cos(second * np.pi / 2)[:, None]
    for version, did in (("a", DID["morivik"]), ("b", battle_flutes.DID)):
        src.credits()
        p, out, at = Players(src), np.zeros((int(61 * SR), 2)), 0
        for kind, first, bars in PAIR:
            x = piece(src, p, "morivik", kind, version)
            i, n = int(first * BAR * SR), int(bars * BAR * SR)
            x = np.concatenate([x[i:i + n], x[(i + n) % (len(x) - int(FOLD * SR)):][:SR] if kind != "won" else x[i + n:]])
            if kind != "won":
                x[n:n + SR] *= down[:len(x) - n]
                if at:
                    x[:SR] *= up
            out[at:at + len(x)] += x[:len(out) - at]
            at += n
        if "recorders" in src.used:         # the same library under a second name
            src.used["vcsl"] = src.used.pop("recorders")
        book.ship(out, f"listen/battle-morivik-{version}.mp3", LUFS, src.credits() + [ours], f"{did} Parts of four of its pieces, one after another.", kbps=64, rate=RATE)


PAIR = (("wait", 0, 6), ("close", 6, 6), ("fight", 0, 8), ("won", 0, 4.4))         # piece, first bar, bars: a minute in all


def render(src, out, only=None):
    """Make the music files in `out`. Writes no rows."""
    p = Players(src)
    for cue in SPEC:
        if only and only not in cue:
            continue
        _, army, kind = cue.split(".")
        x = piece(src, p, army, kind)
        i, tp = dsp.ship(x, out / path(cue), LUFS, kbps=KBPS, rate=RATE)
        print(f"  {path(cue)}: {i} LUFS, {tp} dBTP, {(out / path(cue)).stat().st_size / 1e3:.0f} KB", flush=True)
    print("  brought in tune, semitones:", {k: {n: round(o, 2) for n, o in w.off.items() if abs(o) > 0.1} for k, w in vars(p).items() if getattr(w, "off", None)})


def rows(out, book, ours):
    """The license rows of all sixteen cues, from the files on disk. Needs no network and renders nothing, so it can be run
    again after another branch has changed licenses.json. The voices are byte for byte the files Eric picked (VOICES)."""
    row = lambda k: {"source": f"https://github.com/{LIBS[k]['repo']}/tree/{LIBS[k]['commit']}", "title": LIBS[k]["name"], "author": LIBS[k]["author"], "license": CC0}
    libs = [row(k) for k in USES]
    for cue in SPEC:
        f = path(cue)
        if (out / f).exists():
            credit, did = libs + [ours], DID[cue.split(".")[1]]
            if ".morivik." in cue and MORIVIK == "b":
                import battle_flutes
                credit, did = libs + [row("pipes"), ours], battle_flutes.DID
            book.rows[f] = {"file": f, "sources": credit, "license": book.sum(credit), "changes": did, "measured": dsp.measure(out / f)}
    for k, version in VOICES.items():
        f, old = f"cues/voice-{k}.mp3", f"listen/voice-{k}-{version}.mp3"
        shutil.copyfile(out / old, out / f)
        book.rows[f] = {**book.rows[old], "file": f, "changes": f"{book.rows[old]['changes']} Copied from {old}, not encoded again."}


def turn_of(file):
    """How a loop runs: level of each bar in dB against the loop; how many bar lines have an attack on them (within 50 ms); by how
    much the level steps up over a bar line inside the loop (least, usual, most); and by how much the loudest moment of one
    four-bar phrase beats that of the usual phrase, in the four bands of look.py. A thing that happens once stands out there."""
    x = dsp.load(file)
    n, k, w = int(round((len(x) / SR - FOLD) / BAR)), int(BAR * SR), SR // 10
    x = x[:n * k]
    db = lambda q: 10 * np.log10(np.mean(q ** 2) + 1e-12)
    round_ = np.concatenate([x[-w:], x])
    steps = [db(round_[w + b * k:2 * w + b * k]) - db(round_[b * k:w + b * k]) for b in range(n)]
    h = SR // 100
    y = np.concatenate([x[-SR:], x, x[:SR]])
    e = np.log((y[:len(y) // h * h].reshape(-1, h) ** 2).mean(1) + 1e-7)
    up = np.maximum(0, e[2:] - e[:-2])
    struck = [up[100 + b * 250 - 5:100 + b * 250 + 4].max() > np.percentile(up, 80) for b in range(n)]
    tops = look.levels(x).reshape(4, n // 4, -1).max(2)           # the loudest quarter second of each phrase, in each band
    return {"bars_db": [round(float(db(x[b * k:b * k + k]) - db(x)), 1) for b in range(n)], "bar_lines_struck": f"{sum(struck)} of {n}",
            "step_at_other_bar_lines_db": [round(float(f(steps[1:])), 1) for f in (min, np.median, max)],
            "once_db": [round(float(v), 1) for v in tops.max(1) - np.median(tops, 1)]}


def check(out, got):
    """What breaks the contracts on issues #404 and #405. got: measurements by file."""
    bad, size = [], 0
    for cue, want in SPEC.items():
        f, loop = path(cue), "bars" in want
        if f not in got:
            bad.append(f"{cue}: no file")
            continue
        g, phone, size = got[f], dsp.share(out / f, 500, 4000), size + (out / f).stat().st_size
        join = [dsp.seam(out / f, pad) for pad in (0.0, 0.05)] if loop else []
        seconds = join[0]["seconds"] if loop else g["seconds"]
        print(f"{cue:21s} {seconds:6.2f} s {g['lufs']:6.1f} LUFS {g['dbtp']:6.1f} dBTP {phone:3d}% from 500 Hz to 4 kHz, {g['kb']} KB")
        if loop and abs(seconds - want["bars"] * BAR) > 0.01:
            bad.append(f"{f}: plays {seconds} s, wanted {want['bars']} bars, {want['bars'] * BAR} s")
        if loop and abs(g["seconds"] - want["bars"] * BAR - FOLD) > 0.011:
            bad.append(f"{f}: the file is {g['seconds']} s, wanted {want['bars'] * BAR + FOLD}")
        if not loop and not want["seconds"][0] <= seconds <= want["seconds"][1]:
            bad.append(f"{f}: {seconds} s, wanted {want['seconds'][0]} to {want['seconds'][1]}")
        if abs(g["lufs"] - LUFS) > 0.5:
            bad.append(f"{f}: {g['lufs']} LUFS, wanted {LUFS}")
        if phone < PHONE:
            bad.append(f"{f}: {phone}% of its energy where a phone speaks, wanted {PHONE}%")
        x = dsp.load(out / f, 2)
        if np.abs(x[:, 0] - x[:, 1]).max() < 1e-3:
            bad.append(f"{f}: not stereo")
        if loop:
            t = turn_of(out / f)
            for pad, j in zip((0.0, 0.05), join):
                print(f"  loop join with {pad} s of silence at the ends:", j)
                # The join is a bar line with a stroke on it, so the level steps up there by design. It joins cleanly if it steps
                # no more, and no less, than the other bar lines of the same loop do.
                low, _, high = t["step_at_other_bar_lines_db"]
                if j["step_vs_typical"] > 4 or not low - 1.5 <= j["level_change_db"] <= high + 1.5:
                    bad.append(f"{f}: the loop does not join cleanly")
            print("  ", t)
            if t["bar_lines_struck"] != f"{want['bars']} of {want['bars']}":
                bad.append(f"{f}: only {t['bar_lines_struck']} bar lines have a stroke on them")
            if max(t["once_db"]) > ONCE:
                bad.append(f"{f}: a moment stands out by {max(t['once_db'])} dB, our limit is {ONCE}")
        else:
            last = 10 * np.log10((x[-SR // 4:] ** 2).mean() / (x ** 2).mean() + 1e-12)
            print(f"  last quarter second, dB against the piece: {last:.0f}")
            if last > -25:
                bad.append(f"{f}: does not end by itself")
    print(f"music of the battle: {size / 1e6:.2f} MB")
    if size > LIMIT_MB * 1e6:
        bad.append(f"the music of the battle is {size / 1e6:.2f} MB, over {LIMIT_MB} MB")
    for k, version in VOICES.items():
        a, b = out / f"cues/voice-{k}.mp3", out / f"listen/voice-{k}-{version}.mp3"
        if not a.exists() or (b.exists() and a.read_bytes() != b.read_bytes()):
            bad.append(f"voice.{k}: not the file Eric picked")
    named = json.loads((out / "manifest.json").read_text())["cues"] if (out / "manifest.json").exists() else {}
    return bad + [f"{c}: not in the manifest" for c in CUES if named and not (named.get(c) and (c.startswith("voice.") or len(named[c]) == 1))]
