"""Two short scores for the moment before two lines meet, and the small sample player that plays them.

Both are original, written here as notes. The players are CC0 recordings of single notes from VSCO 2 CE
and VCSL. Those libraries name every note one octave low (checked by measuring the pitch), hence the 12."""
import re

import numpy as np

import dsp
from dsp import SR

NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}


def m(name):
    """'E3' -> MIDI number, middle C being C4 = 60."""
    k = re.fullmatch(r"([A-G]#?)(-?\d)", name)
    return NOTE[k[1]] + 12 * (int(k[2]) + 1)


class Inst:
    """One instrument: picks the nearest recorded note, retunes it, and shapes it."""

    def __init__(self, src, lib, prefix, pan=0.0, gain=1.0, must="", length=None):
        self.src, self.lib, self.pan, self.gain, self.length = src, lib, pan, gain, length
        self.notes, self.mem, self.turn = {}, {}, 0
        for f in src.listing(lib):
            if not f.startswith(prefix) or must not in f:
                continue
            k = re.search(r"[_/]([A-G]#?)(-?\d)(?=[_.])", f)
            v = re.search(r"_vl?(\d)", f)
            self.notes.setdefault(NOTE[k[1]] + 12 * (int(k[2]) + 2), {}).setdefault(int(v[1]) if v else 1, []).append(f)
        if not self.notes:
            raise SystemExit(f"no samples for {prefix}")

    def sample(self, f):
        if f not in self.mem:
            x = dsp.load(self.src.lib(self.lib, f), 2)
            a = np.abs(x).max(1)
            i = max(0, int(np.argmax(a > 0.03 * a.max())) - int(0.004 * SR))
            x = x[i:]
            k = SR // 10
            e = np.sqrt(np.convolve((x[:4 * SR] ** 2).mean(1), np.ones(k) / k, "valid").max())
            self.mem[f] = x * 0.1 / e
        return self.mem[f]

    def play(self, bus, t, note, dur, vel=0.7, end=None, bend=None, release=0.18, pan=None, det=0.0):
        """vel 0..1 sets level and which recording (soft or loud); `end` swells or fades towards another
        level; `bend` lists (seconds, semitones) for a sliding pitch."""
        note = m(note) if isinstance(note, str) else note
        near = min(self.notes, key=lambda n: (abs(n - note), n))
        layers = self.notes[near]
        keys = sorted(layers)
        top = max(vel, end or 0)
        pick = layers[keys[min(len(keys) - 1, int(top * len(keys)))]]
        self.turn += 1
        x = self.sample(pick[self.turn % len(pick)])
        n = int((dur + release) * SR)
        semis = np.full(n, note - near + det)
        if bend:
            ts, ps = zip(*bend)
            semis = semis + np.interp(np.arange(n) / SR, ts, ps)
        pos = np.cumsum(2 ** (semis / 12))
        pos = pos[pos < len(x) - 2]
        y = np.stack([np.interp(pos, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
        g = np.ones(len(y)) * vel ** 1.5
        if end is not None:
            g = np.interp(np.arange(len(y)) / SR, [0, dur], [vel ** 1.5, end ** 1.5])
        y = dsp.fade(y * g[:, None], 0.001, release)
        p = self.pan if pan is None else pan
        y = y * np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)]) * np.sqrt(2)
        bus.add(y, t, self.gain)


class Drum:
    """Unpitched hits: a list of recordings from soft to loud."""

    def __init__(self, src, lib, files, pan=0.0, gain=1.0, tune=0.0, cut=None):
        self.s = []
        for f in files:
            x = dsp.load(src.lib(lib, f), 2)
            a = np.abs(x).max(1)
            x = x[max(0, int(np.argmax(a > 0.05 * a.max())) - 40):]
            if tune:
                x = np.stack([dsp.resample(x[:, c], 2 ** (tune / 12)) for c in (0, 1)], 1)
            if cut:
                x = dsp.fade(x[:int(cut * SR)], 0, cut * 0.6)
            self.s.append(x / np.abs(x).max())
        self.pan, self.gain, self.turn = pan, gain, 0

    def hit(self, bus, t, vel=0.7, pan=None):
        self.turn += 1
        half = max(1, len(self.s) // 2)
        pool = self.s[-half:] if vel > 0.55 else self.s[:half]
        x = pool[self.turn % len(pool)]
        p = self.pan if pan is None else pan
        bus.add(x * np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)]), t, self.gain * vel ** 1.6)


V, C = "vsco", "vcsl"
STR, BR = "Strings/", "Brass/"
FRAME = "Membranophones/Struck Membranophones/Frame Drum/"
BIG = "Membranophones/Struck Membranophones/Bass Drum 2/"
ROPE = "Membranophones/Struck Membranophones/Snare Drum, Rope Tension/Low/"
TOM = "Membranophones/Struck Membranophones/Tom 1/"
IDIO = "Idiophones/Struck Idiophones/"


def aquilar(src):
    """A. E Phrygian major (the Andalusian scale), a 12-count with flamenco stresses on 1, 4, 7, 9 and 11,
    horn and trombone calls in open fifths, frame drum, hand claps, box drum, plucked strings."""
    rng = np.random.default_rng(12)
    e = 0.262                       # one count
    bar = 12 * e
    dry, wet = dsp.Bus(31), dsp.Bus(31)

    def T(b, c=0.0):
        return 0.25 + b * bar + c * e + rng.normal(0, 0.005)

    bass = Inst(src, V, STR + "Solo Contrabass/SusNV/", 0.15, 1.1)
    cello = Inst(src, V, STR + "Cello Section/susvib/", 0.35, 0.8)
    cspic = Inst(src, V, STR + "Cello Section/spic/", 0.4, 0.75)
    vspic = Inst(src, V, STR + "Viola Section/spic/", 0.1, 0.6)
    vtrem = Inst(src, V, STR + "Violin Section/Trem/", -0.4, 0.8)
    horn = Inst(src, V, BR + "F Horn/sus/", -0.3, 1.0)
    bone = Inst(src, V, BR + "Tenor Trombone/sus/", 0.3, 0.9)
    bstac = Inst(src, V, BR + "Tenor Trombone/stac/", 0.3, 1.0)
    tuba = Inst(src, V, BR + "Tuba/sus/", 0.2, 0.9)
    trump = Inst(src, V, BR + "Trumpet/susvib/", -0.1, 0.65)
    pluck = Inst(src, C, "Chordophones/Composite Chordophones/Strumstick/Finger/", -0.35, 0.72)
    harp = Inst(src, C, "Chordophones/Composite Chordophones/Folk Harp/", -0.45, 0.5)
    frame = Drum(src, C, [FRAME + f"HDrumL_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], 0, 0.75)
    big = Drum(src, C, [BIG + f for f in ("bassdrum_hit_mp1.wav", "bassdrum_hit_mf1.wav", "bassdrum_hit_f.wav", "bassdrum_hit_ff.wav")], 0, 0.8)
    cajon = Drum(src, C, [IDIO + f"Cajon/Cajon_hit{h}_{d}_rr{r}.wav" for d in ("mp", "f") for h in (2, 3) for r in (1, 2)], 0.2, 0.5)
    claps = Drum(src, C, [IDIO + f"Claps/Clap_rr{r}.wav" for r in range(1, 7)], -0.2, 0.42)
    solo = Drum(src, C, [IDIO + f"Claps/SoloClap_vl{r}.wav" for r in range(1, 5)], 0.35, 0.42)
    rope = Drum(src, C, [ROPE + f"RopeSnare_low_ns_Main_vl{v}_rr2.wav" for v in (1, 2, 3)], 0.1, 0.45)
    cym = Drum(src, C, [IDIO + "Suspended Cymbal 1/susCymb1_cresc_4s.wav"], 0, 0.3)

    # The floor: a held low E that thickens all the way.
    bass.play(dry, T(0), "E1", 4 * bar, 0.45, end=0.75, release=0.6)
    bass.play(dry, T(2), "E2", 2 * bar, 0.35, end=0.65, release=0.5)
    cello.play(dry, T(1), "B2", 3 * bar, 0.2, end=0.6, release=0.5)
    # Drums: the five stresses of the 12-count.
    for b in range(8):
        loud = 0.45 + 0.065 * b
        for c in (0, 3, 6, 8, 10):
            if b < 2 and c in (3, 8):
                continue
            (big if c in (0, 6) and b >= 4 else frame).hit(dry, T(b, c), loud + (0.12 if c == 0 else 0))
        if b >= 2:
            for c in range(12):
                cajon.hit(dry, T(b, c), (0.75 if c in (3, 8, 10) else 0.4) * (0.7 + 0.05 * b))
        if b >= 3:
            for c in (1, 2, 4, 5, 7, 9, 11):
                claps.hit(dry, T(b, c), 0.5 + 0.04 * b, pan=rng.uniform(-0.6, 0.1))
            for c in (3, 6, 8, 10):
                solo.hit(dry, T(b, c + 0.5), 0.45 + 0.04 * b)
        if b >= 5:
            for c in np.arange(0, 12, 0.5):
                rope.hit(dry, T(b, c), (0.8 if c in (0, 3, 6, 8, 10) else 0.35 + 0.02 * c) * (0.6 + 0.05 * b))
    # Plucked strings: a turning figure that leans on the flat second, F against E.
    figure = [(0, "E3"), (1, "B3"), (2, "E4"), (3, "F4"), (4, "E4"), (5, "D4"), (6, "G#4"), (7, "F4"), (8, "E4"), (9, "D4"), (10, "C4"), (11, "B3")]
    answer = [(0, "A3"), (1, "E4"), (2, "A4"), (3, "B4"), (4, "A4"), (5, "G#4"), (6, "A4"), (7, "F4"), (8, "E4"), (9, "F4"), (10, "G#4"), (11, "E4")]
    for b in (1, 2, 3, 4, 5, 6, 7):
        for c, n in (figure if b % 2 else answer):
            v = 0.55 + 0.04 * b + (0.15 if c in (0, 3, 6, 8, 10) else 0)
            pluck.play(dry, T(b, c), n, 0.5, min(v, 1))
            if b >= 3:
                harp.play(dry, T(b, c), m(n) - 12, 0.6, 0.5)
    roots = {3: ("E", "B", "G#"), 4: ("A", "E", "C"), 5: ("G", "D", "B"), 6: ("F", "C", "A"), 7: ("E", "B", "G#")}

    def strum(b, c, v):
        r, f, t = roots[b]
        for i, n in enumerate((f"{r}3", f"{f}4" if r in "AGF" else f"{f}3", f"{r}4", f"{t}4", f"{f}5" if r in "AGF" else f"{f}4")):
            pluck.play(dry, T(b, c) + 0.011 * i, n, 0.35, v)

    for b in (4, 5, 6, 7):
        for c in (2.5, 3, 5.5, 6, 7.5, 8, 9.5, 10):
            strum(b, c, 0.75 if c % 1 == 0 else 0.5)
    # Short bowed strings drive the count from bar 3.
    for b in range(2, 8):
        r, f, t = roots.get(b, ("E", "B", "G#"))
        for c in range(12):
            acc = c in (0, 3, 6, 8, 10)
            v = min(1, (0.8 if acc else 0.45) * (0.65 + 0.06 * b))
            cspic.play(dry, T(b, c), f"{r}2" if not acc or c == 0 else f"{f}2" if r == "E" else f"{r}3", 0.22, v)
            if b >= 4:
                vspic.play(dry, T(b, c), f"{t}4" if acc else f"{r}4" if r in "EF" else f"{r}3", 0.2, v)
    # The horns call in open fifths, far off, then nearer.
    call = [(0, 2.8, "E3"), (3, 2.8, "B3"), (6, 5.0, "E4")]
    for c, d, n in call:
        horn.play(wet, T(1, c), n, d * e, 0.4, end=0.55)
    for c, d, n in [(0, 2.8, "E3"), (3, 2.8, "B3"), (6, 1.8, "F4"), (8, 1.8, "E4"), (10, 1.8, "B3")]:
        horn.play(dry, T(3, c), n, d * e, 0.62)
        bone.play(dry, T(3, c), m(n) - 12, d * e, 0.55)
    for c, d, n in [(6, 1.8, "B4"), (8, 1.8, "C5"), (10, 2.4, "B4")]:
        trump.play(wet, T(3, c), n, d * e, 0.6)
    lines = {4: [(0, 5.8, "A3", "E4", "C5"), (6, 5.6, "A3", "E4", "E5")], 5: [(0, 5.8, "G3", "D4", "D5"), (6, 5.6, "G3", "D4", "B4")],
             6: [(0, 5.8, "F3", "C4", "C5"), (6, 5.6, "F3", "C4", "A4")]}
    for b, hs in lines.items():
        for c, d, lo, mid, hi in hs:
            v = 0.55 + 0.08 * (b - 4)
            bone.play(dry, T(b, c), lo, d * e, v, end=v + 0.12)
            horn.play(dry, T(b, c), mid, d * e, v, end=v + 0.12)
            tuba.play(dry, T(b, c), m(lo) - 12, d * e, v)
            cello.play(dry, T(b, c), lo, d * e, v)
            trump.play(dry, T(b, c), hi, d * e, v - 0.05, end=v + 0.1)
    for b, n in ((5, "D5"), (6, "C5"), (7, "B4")):
        vtrem.play(dry, T(b), n, bar, 0.45 + 0.1 * (b - 5), end=0.55 + 0.12 * (b - 5))
        vtrem.play(dry, T(b), m(n) + 12, bar, 0.35 + 0.1 * (b - 5), end=0.5 + 0.12 * (b - 5))
    for c in (0, 3, 6, 8, 10):      # bar 8: low brass on every stress
        for n in ("E2", "E3", "B3"):
            bstac.play(dry, T(7, c), n, 0.5, 0.75 + 0.02 * c)
    horn.play(dry, T(7), "E4", 6 * e, 0.75, end=0.85)
    horn.play(dry, T(7, 6), "F4", 5.6 * e, 0.8, end=1)
    trump.play(dry, T(7), "E5", 6 * e, 0.7, end=0.8)
    trump.play(dry, T(7, 6), "F5", 5.6 * e, 0.75, end=1)
    cym.hit(dry, T(8, 6) - 4.0, 1)
    # Bar 9: three blows, F, F, E, then only the ring of the low E. The lines are about to meet.
    for c, ns, d in ((0, ("F2", "F3", "C4", "A4"), 0.6), (3, ("F2", "F3", "C4", "A4"), 0.6), (6, ("E2", "E3", "B3", "G#4"), 1.0)):
        big.hit(dry, T(8, c), 1)
        frame.hit(dry, T(8, c), 1)
        rope.hit(dry, T(8, c), 1)
        for n in ns:
            bstac.play(dry, T(8, c), n, d, 1)
            horn.play(dry, T(8, c), n, d, 0.95, release=0.35)
        trump.play(dry, T(8, c), m(ns[-1]) + 12, d, 0.85, release=0.3)
        tuba.play(dry, T(8, c), m(ns[0]) - 12, d, 0.9, release=0.4)
        for i, n in enumerate(ns[1:]):
            pluck.play(dry, T(8, c) + 0.012 * i, n, 1.0, 0.9)
        cspic.play(dry, T(8, c), ns[0], 0.5, 1)
    bass.play(dry, T(8, 6), "E1", 1.6, 0.8, end=0.3, release=0.9)
    x = dry.b + 0.55 * wet.b
    ir = dsp.space(1.9, 3, 160, 5200, early=0.25)
    y = dsp.echo(x, ir, 0.16) + 0
    y[:len(wet.b)] += 0
    y[:len(wet.b) + len(ir) - 1] += 0.5 * (dsp.echo(wet.b, ir, 1.0) - np.pad(wet.b, ((0, len(ir) - 1), (0, 0))))
    return dsp.fade(dsp.filt(dsp.shelf(y[:int(30.5 * SR)], 3000, 2), "highpass", 32), 0.01, 1.4)


def morivik(src):
    """B. D minor with five main notes, over a held drone. A small harp for a lyre, a recorder for a bone
    flute, a bowed psaltery, an old trombone bent and driven to stand for the carnyx (the tall Gaulish war
    horn), skin drums, and shields beaten in time."""
    rng = np.random.default_rng(21)
    q = 60 / 92
    bar = 4 * q
    dry, wet = dsp.Bus(31), dsp.Bus(31)

    def T(b, c=0.0):
        return 0.25 + b * bar + c * q + rng.normal(0, 0.007)

    bass = Inst(src, V, STR + "Solo Contrabass/SusNV/", 0.1, 1.0)
    cello = Inst(src, V, STR + "Cello Section/susvib/", 0.3, 0.7)
    ctrem = Inst(src, V, STR + "Cello Section/trem/", 0.35, 0.6)
    reed = Inst(src, V, "Woodwinds/Bassoon/sus/", -0.25, 0.5)
    harp = Inst(src, C, "Chordophones/Composite Chordophones/Folk Harp/", -0.35, 0.9)
    flute = Inst(src, C, "Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/SusVib/", 0.25, 1.15)
    lyre = Inst(src, C, "Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/", -0.15, 0.95)
    old = Inst(src, V, BR + "OldTrombone/Sustain/", 0, 1.0)
    tuba = Inst(src, V, BR + "Tuba/sus/", 0.15, 0.8)
    big = Drum(src, C, [BIG + f for f in ("bassdrum_hit_mp1.wav", "bassdrum_hit_mf1.wav", "bassdrum_hit_f.wav", "bassdrum_hit_ff.wav")], 0, 1.1, tune=-2)
    frame = Drum(src, C, [FRAME + f"HDrumL_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], -0.2, 0.85, tune=-3)
    small = Drum(src, C, [FRAME + f"HDrumS_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], 0.3, 0.65, tune=-2)
    tom = Drum(src, C, [TOM + f"Mallet/TomH_HitM_v{v}_rr{r}_Mid.wav" for v in (2, 3, 4) for r in (1, 2)], 0.1, 0.5, tune=-5)
    wood = Drum(src, C, [TOM + f"TomH_rimS_v{v}_rr{r}_Mid.wav" for v in (2, 4) for r in (1, 2)] +
                [IDIO + f"Cajon/Cajon_hit1_{d}_rr{r}.wav" for d in ("f", "fff") for r in (1, 2)], 0, 0.55, tune=-4, cut=0.25)

    def shields(t, v, n=9):
        """A rank of men striking shields together, never quite at once."""
        for _ in range(n):
            wood.hit(dry, t + abs(rng.normal(0, 0.022)), v * rng.uniform(0.6, 1), pan=rng.uniform(-0.9, 0.9))

    # Drone.
    for b, v0, v1 in ((0, 0.3, 0.55), (4, 0.5, 0.65), (7, 0.62, 0.85)):
        d = (4 if b == 0 else 3) * bar
        bass.play(dry, T(b), "D1", d, v0 + 0.08, end=v1, release=0.8)
        cello.play(dry, T(b), "D2", d, v0, end=v1, release=0.8)
        cello.play(dry, T(b), "A2", d, v0 - 0.05, end=v1, release=0.8)
        reed.play(dry, T(b), "D3", min(d, 6.5), v0, end=v1, release=0.6)
    # Lyre figure, 3+3+2.
    fig = ["D3", "A3", "D4", "F4", "D4", "A3", "G4", "F4"]
    alt = ["C3", "G3", "C4", "E4", "C4", "G3", "F4", "E4"]
    for b in range(1, 10):
        for i, n in enumerate(alt if b in (4, 7) else fig):
            harp.play(dry, T(b, i / 2), n, 1.2, 0.5 + 0.035 * b + (0.18 if i in (0, 3, 6) else 0))
            if b >= 5 and i in (0, 3, 6):
                harp.play(dry, T(b, i / 2), m(n) - 12, 1.2, 0.7)
    # Bone flute, alone at first. Grace notes slide up from below.
    tune = [(2, 0, 1.5, "A4"), (2, 1.5, 0.5, "C5"), (2, 2, 1.9, "D5"), (3, 0, 0.75, "F5"), (3, 0.75, 0.75, "D5"), (3, 1.5, 0.5, "C5"), (3, 2, 1.9, "A4"),
            (4, 0, 1, "G4"), (4, 1, 0.5, "A4"), (4, 1.5, 0.5, "C5"), (4, 2, 1.9, "A4")]
    for b, c, d, n in tune:
        flute.play(dry, T(b, c), n, d * q, 0.6, bend=[(0, -1.6), (0.07, 0), (9, 0)], release=0.12)
        flute.play(wet, T(b, c), n, d * q, 0.5, release=0.12)
    bowed = [(5, 0, 1.5, "D5"), (5, 1.5, 0.5, "F5"), (5, 2, 1, "E5"), (5, 3, 1, "C5"), (6, 0, 2, "D5"), (6, 2, 1, "A4"), (6, 3, 1, "C5"),
             (7, 0, 1.5, "E5"), (7, 1.5, 0.5, "G5"), (7, 2, 1, "F5"), (7, 3, 1, "E5"), (8, 0, 1.5, "D5"), (8, 1.5, 0.5, "F5"), (8, 2, 2, "G5"), (9, 0, 2, "A5"), (9, 2, 2, "A5")]
    for b, c, d, n in bowed:
        lyre.play(dry, T(b, c), n, d * q, 0.7 + 0.03 * (b - 5), release=0.3)
        lyre.play(dry, T(b, c), m(n) - 12, d * q, 0.6, release=0.3, pan=0.25)
        flute.play(dry, T(b, c), n, d * q, 0.5)
    # Drums gather.
    for b in range(1, 10):
        v = 0.45 + 0.055 * b
        big.hit(dry, T(b, 0), v + 0.05)
        if b >= 3:
            big.hit(dry, T(b, 1.5), v - 0.05)
            frame.hit(dry, T(b, 3), v)
        if b >= 4:
            for c in (0.5, 1, 2, 2.5, 3.5):
                small.hit(dry, T(b, c), v - 0.12)
        if b >= 6:
            shields(T(b, 1), v)
            shields(T(b, 3), v)
        if b >= 7:
            for c in np.arange(0, 4, 0.5 if b < 9 else 0.25):
                tom.hit(dry, T(b, c), v - 0.05 + (0.12 if c in (0, 1.5, 3) else 0), pan=0.3 * np.sin(c * 2))
    for b in (8, 9):
        ctrem.play(dry, T(b), "D3", bar, 0.6, end=0.9)
        ctrem.play(dry, T(b), "A3", bar, 0.6, end=0.9)
        tuba.play(dry, T(b), "D2", bar, 0.65, end=0.9)

    # The carnyx: calls from three men, not quite in tune.
    horns = dsp.Bus(31)

    def carnyx(t, n, d, v, men=3):
        for k in range(men):
            fall = -5 if d > 1 else -2
            wob = [(d * u, 0.35 * np.sin(9 * u + k)) for u in np.linspace(0.3, 0.85, 8)]
            old.play(horns, t + 0.03 * k, n, d, v, end=min(1, v + 0.15), det=rng.normal(0, 0.12), pan=-0.6 + 0.6 * k,
                     bend=[(0, -3), (0.12 + 0.03 * k, 0)] + wob + [(d, 0), (d + 0.3, fall)], release=0.3)

    carnyx(T(3, 2), "D3", 2 * q, 0.5, 1)
    carnyx(T(5, 2), "A3", 2 * q, 0.6, 2)
    carnyx(T(7), "D3", 1.4 * q, 0.75)
    carnyx(T(7, 1.5), "A3", 2.3 * q, 0.8)
    carnyx(T(9), "D3", 3.8 * q, 0.9)
    carnyx(T(9), "A3", 3.8 * q, 0.95)
    carnyx(T(9, 2), "D4", 1.8 * q, 1.0)
    # Last blow, then the drone alone.
    end = T(10)
    for d in (big, frame, tom):
        d.hit(dry, end, 1)
    shields(end, 1, 16)
    carnyx(end, "D3", 0.9, 1)
    for n in ("D1", "D2"):
        bass.play(dry, end, n, 1.2, 0.9, end=0.3, release=1.2)
    tuba.play(dry, end, "D2", 0.8, 0.9, release=0.5)
    h = horns.b
    h = np.tanh(3.2 * h) / 2.2                       # brass bell driven hard
    h = dsp.bell(dsp.bell(h, 720, 5, 1.4), 1500, 4, 1.6)
    h = dsp.filt(h, "highpass", 130)
    ir = dsp.space(2.6, 8, 140, 4200, early=0.2)
    y = dsp.echo(dry.b + 0.42 * h, ir, 0.17)
    y += 0.45 * (dsp.echo(wet.b + 0.25 * h, ir, 1.0) - np.pad(wet.b + 0.25 * h, ((0, len(ir) - 1), (0, 0))))
    # A little wind behind it, ours.
    n = int(31 * SR)
    t = np.arange(n) / SR
    wind = dsp.filt(dsp.filt(rng.standard_normal((n, 2)), "lowpass", 700, 1), "highpass", 180, 1)
    wind *= (0.006 * (1.3 + np.sin(0.9 * t) * np.sin(0.37 * t + 1)) * np.interp(t, [0, 1, 10, 24, 31], [0, 1, 0.6, 0.3, 0.9]))[:, None]
    y = dsp.shelf(y[:n], 2200, 5) + wind
    return dsp.fade(dsp.filt(y[:int(29.5 * SR)], "highpass", 30), 0.01, 1.6)
