"""What the campaign map plays on instruments: the season figure, the news, and two calm pieces for the
listening page. All of it is written here as notes and played by the sample player in music.py on the same
free instruments (VSCO 2 CE and VCSL, both CC0).

THE FIGURE is four notes: up a fourth, up a third, down a step: A, D, F, E. Both long pieces are built on it
as well, so that a season turning on the map will one day sound like the music under it. In spring and summer
its third note is F sharp, which makes it major. In autumn and winter it is F, which makes it minor."""
import numpy as np

import dsp
from dsp import SR
from music import BIG, BR, C, FRAME, IDIO, STR, TOM, Drum, Inst, V, m

BARREL = "Chordophones/Composite Chordophones/"
PIPE = "Aerophones/Edge-blown Aerophones/"
MAJOR, MINOR = ("A3", "D4", "F#4", "E4"), ("A3", "D4", "F4", "E4")


class Band:
    """The players, seated once. Each has a place from left to right and a level."""

    def __init__(self, src):
        self.bass = Inst(src, V, STR + "Solo Contrabass/SusNV/", 0.1, 0.9)
        self.cello = Inst(src, V, STR + "Cello Section/susvib/", 0.3, 0.7)
        self.reed = Inst(src, V, "Woodwinds/Bassoon/sus/", -0.25, 0.6)
        self.horn = Inst(src, V, BR + "F Horn/sus/", -0.3, 0.9)
        self.mute = Inst(src, V, BR + "F Horn/mute/", 0.2, 0.9)
        self.bone = Inst(src, V, BR + "Tenor Trombone/sus/", 0.3, 0.8)
        self.old = Inst(src, V, BR + "OldTrombone/Sustain/", 0, 0.9)
        self.tuba = Inst(src, V, BR + "Tuba/sus/", 0.2, 0.8)
        self.trump = Inst(src, V, BR + "Trumpet/susvib/", 0.15, 0.6)
        self.pluck = Inst(src, C, BARREL + "Strumstick/Finger/", -0.35, 0.8)
        self.harp = Inst(src, C, BARREL + "Folk Harp/", -0.3, 0.9)
        self.flute = Inst(src, C, PIPE + "Baroque Alto Recorder/SusVib/", 0.25, 0.9)
        self.pipe = Inst(src, C, PIPE + "Baroque Tenor Recorder/SusVib/", 0.3, 0.9)
        self.lyre = Inst(src, C, "Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/", -0.15, 0.7)
        self.frame = Drum(src, C, [FRAME + f"HDrumL_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], -0.1, 0.8, tune=-2)
        self.small = Drum(src, C, [FRAME + f"HDrumS_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], 0.3, 0.6)
        self.big = Drum(src, C, [BIG + f for f in ("bassdrum_hit_mp1.wav", "bassdrum_hit_mf1.wav", "bassdrum_hit_f.wav", "bassdrum_hit_ff.wav")], 0, 0.9)
        self.tom = Drum(src, C, [TOM + f"Mallet/TomH_HitM_v{v}_rr{r}_Mid.wav" for v in (2, 3, 4) for r in (1, 2)], 0.1, 0.6, tune=-4)
        self.box = Drum(src, C, [IDIO + f"Cajon/Cajon_hit{h}_mp_rr{r}.wav" for h in (2, 3) for r in (1, 2)], 0.2, 0.5)
        self.claps = Drum(src, C, [IDIO + f"Claps/Clap_rr{r}.wav" for r in range(1, 7)], -0.2, 0.45)
        self.wood = Drum(src, C, [TOM + f"TomH_rimS_v{v}_rr{r}_Mid.wav" for v in (2, 4) for r in (1, 2)] + [IDIO + f"Cajon/Cajon_hit1_{d}_rr{r}.wav" for d in ("f", "fff") for r in (1, 2)], 0, 0.5, tune=-4, cut=0.25)


class Desk(dict):
    """One bus for each player, so that the balance can be measured before it is mixed."""

    def __init__(self, seconds):
        self.seconds = seconds

    def __missing__(self, k):
        self[k] = dsp.Bus(self.seconds)
        return self[k]

    def mix(self, wet, ir, far=()):
        """wet: how much echo each player gets. Those in `far` are heard mostly through the echo."""
        loud = {k: 10 * np.log10((b.b ** 2).sum() + 1e-12) for k, b in self.items()}
        top = max(loud.values())
        print("    balance, dB under the loudest player:", {k: round(float(top - v), 1) for k, v in sorted(loud.items(), key=lambda q: -q[1])})
        out = 0
        for k, b in self.items():
            y = dsp.echo(b.b, ir, 1.0)
            dry = np.pad(b.b, ((0, len(y) - len(b.b)), (0, 0)))
            out = out + ((0.35 * dry + 0.75 * (y - dry)) if k in far else (dry + wet * (y - dry)))
        return out


def up(notes, semis):
    return [m(n) + semis for n in notes]


# --- the seasons ---------------------------------------------------------------------------------------

def turn(band, season, kind="a"):
    """THE FIGURE once, 2.6 to 3.9 seconds. Same notes and same rhythm all year; what changes is who plays it, how fast,
    and whether the third note is bright or dark. Kind a is carried by horns. Kind b is the same figure on
    plucked strings and flute with the drum, for the listening page."""
    d = Desk(5.0)
    beat = {"spring": 0.27, "summer": 0.25, "autumn": 0.30, "winter": 0.36}[season]
    at = [0.02 + beat * k for k in (0, 1, 2, 3.5)]
    hold = [beat * 0.95, beat * 0.95, beat * 1.45, {"spring": 1.25, "summer": 1.2, "autumn": 1.35, "winter": 1.5}[season]]
    notes = MAJOR if season in ("spring", "summer") else MINOR

    def line(who, vel, semis=0, end=0.35, late=0.0, only=None, **kw):
        for i, (t, n, h) in enumerate(zip(at, up(notes, semis), hold)):
            if only is None or i in only:
                getattr(band, who).play(d[who], t + late, n, h, vel + (0.06 if i in (2, 3) else 0), end=end if i == 3 else None, release=0.45 if i == 3 else 0.12, **kw)

    drum = lambda who, t, v: getattr(band, who).hit(d[who], t, v)
    if kind == "b":
        lead = {"spring": "harp", "summer": "pluck", "autumn": "pluck", "winter": "lyre"}[season]
        line(lead, 0.85, 12 if season != "autumn" else 0, end=None)
        line("flute" if season != "autumn" else "pipe", {"spring": 0.5, "summer": 0.65, "autumn": 0.55, "winter": 0.4}[season], 12, only=(2, 3))
        band.harp.play(d["harp"], at[3], "A2", 1.2, 0.6)
        drum("frame", at[0], 0.6)
        if season != "winter":
            drum("small", at[2], 0.5)
    elif season == "spring":            # a horn, answered by harp and a high flute: first green
        line("horn", 0.62)
        line("flute", 0.6, 12, only=(2, 3))
        for i, n in enumerate(("D3", "A3", "D4", "F#4", "A4", "E5")):
            band.harp.play(d["harp"], at[3] + 0.075 * i, n, 1.2, 0.55)
        drum("frame", at[0], 0.42)
    elif season == "summer":            # all the brass, wide and bright, hand claps on the way up
        line("horn", 0.8)
        line("trump", 0.72, 12)
        line("bone", 0.62, -12)
        for i, n in enumerate(("D3", "A3", "D4", "A4")):
            band.pluck.play(d["pluck"], at[3] + 0.015 * i, n, 1.0, 0.8)
        for k in (0, 2):
            drum("frame", at[k], 0.65)
        for t in (at[1], at[2], at[3]):
            for j in range(3):
                band.claps.hit(d["claps"], t + 0.012 * j, 0.8, pan=0.5 * (j - 1))
        drum("big", at[3], 0.5)
    elif season == "autumn":            # low reed and horn, a plucked string under them: the year going down
        line("reed", 0.7)
        line("horn", 0.55)
        line("cello", 0.5, -12)
        for i, n in enumerate(("A2", "E3", "A3", "C4")):
            band.pluck.play(d["pluck"], at[3] + 0.09 * i, n, 1.0, 0.55)
        drum("frame", at[0], 0.55)
        drum("frame", at[3], 0.5)
    else:                               # one muted horn far off, a bowed string like ice, one drum, much room
        line("mute", 0.62)
        line("lyre", 0.72, 12, only=(3,), end=0.5)
        band.cello.play(d["cello"], at[0], "A2", at[3] + 1.2, 0.35, end=0.4, release=0.6)
        drum("big", at[0], 0.36)
    ir = dsp.space({"spring": 1.4, "summer": 1.2, "autumn": 1.6, "winter": 2.4}[season], 5, 180, 5200, early=0.2)
    x = d.mix({"spring": 0.2, "summer": 0.16, "autumn": 0.22, "winter": 0.42}[season], ir)
    n = int({"spring": 3.0, "summer": 2.7, "autumn": 3.2, "winter": 3.9}[season] * SR)
    x = dsp.filt(x[:n], "highpass", 70)
    x = dsp.bell(x, 1200, {"spring": 2, "summer": 2, "autumn": 5, "winter": 8}[season], 0.6)
    return dsp.fade(x, 0.004, 0.9)


# --- the news ------------------------------------------------------------------------------------------

def news(band, what, i):
    """battle: far war horns and drums, no tune, only alarm. good: rises and ends high with claps. bad: falls and ends low."""
    d = Desk(4.5)
    drum = lambda who, t, v: getattr(band, who).hit(d[who], t, v)
    if what == "battle":
        if i == 0:                       # Roman horns in a bare fifth, called twice, drums rolling up
            for t, h, v in ((0.0, 0.42, 0.7), (0.5, 1.35, 0.85)):
                for k, (who, n) in enumerate((("horn", "D4"), ("bone", "A3"), ("horn", "A4"), ("bone", "D3"))):
                    getattr(band, who).play(d[who], t + 0.012 * k, n, h, v, end=v + 0.1, release=0.3)
            for t, v in ((0, 0.95), (0.5, 0.95), (0.75, 0.6), (1.0, 0.7), (1.25, 0.8), (1.375, 0.65), (1.5, 1.0)):
                drum("big", t, v)
                drum("tom", t + 0.008, v)
        else:                            # the tall war horn, sliding up into its note, and shields
            for k, (n, t) in enumerate((("D3", 0), ("A3", 0.04), ("D4", 0.5))):
                h = 1.9 - t
                band.old.play(d["old"], t, n, h, 0.75, end=0.95, release=0.35, pan=-0.5 + 0.5 * k, det=0.1 * (k - 1),
                              bend=[(0, -3), (0.16, 0), (0.7, 0.25), (0.9, -0.2), (1.1, 0.25), (h, 0), (h + 0.3, -4)])
            for t in (0.0, 0.62, 1.24):
                drum("big", t, 0.95)
                for j in range(7):
                    band.wood.hit(d["wood"], t + 0.31 + 0.011 * j, 0.6 + 0.05 * (j % 3), pan=-0.8 + 0.26 * j)
    elif what == "good":
        rise = (("D4", 0.0, 0.16), ("F#4", 0.17, 0.16), ("A4", 0.34, 0.95)) if i == 0 else (("A3", 0.0, 0.2), ("E4", 0.21, 0.2), ("F#4", 0.42, 0.16), ("A4", 0.59, 0.95))
        for n, t, h in rise:
            band.horn.play(d["horn"], t, n, h, 0.8, end=0.6 if h > 0.5 else None, release=0.35 if h > 0.5 else 0.08)
            band.trump.play(d["trump"], t, m(n) + (12 if i == 0 else 0), h, 0.8, end=0.65 if h > 0.5 else None, release=0.35 if h > 0.5 else 0.08)
            band.bone.play(d["bone"], t, "D3" if h > 0.5 else m(n) - 12, h, 0.65, release=0.3 if h > 0.5 else 0.08)
        last = rise[-1][1]
        for k, n in enumerate(("D3", "A3", "D4", "F#4", "A4", "D5")):
            (band.pluck if i == 0 else band.harp).play(d["pluck" if i == 0 else "harp"], last + 0.02 * k, n, 0.9, 0.85)
        for t in ((0, last) if i == 0 else (0, 0.42, last)):
            drum("frame", t, 0.6)
        drum("big", last, 0.55)
        for t in (last + 0.3, last + 0.45, last + 0.75) if i == 0 else (last + 0.35, last + 0.7):
            for j in range(4):
                band.claps.hit(d["claps"], t + 0.01 * j, 0.85, pan=-0.6 + 0.4 * j)
    else:
        fall = (("F4", 0.0, 0.34), ("E4", 0.36, 0.34), ("A3", 0.72, 0.9)) if i == 0 else (("D4", 0.0, 0.5), ("A#3", 0.52, 1.15))
        for n, t, h in fall:
            for who, semis, v in (("horn", 0, 0.5), ("reed", 0, 0.7), ("bone", -12, 0.6), ("cello", -12, 0.6)):
                last = h > 0.6
                getattr(band, who).play(d[who], t, m(n) + semis, h, v, end=0.25 if last else v - 0.1, release=0.45 if last else 0.12,
                                        bend=[(0, 0), (h * 0.5, 0), (h, -0.7), (h + 0.5, -1.4)] if last and who in ("horn", "reed") else None)
        drum("big", 0.0, 0.32)
        drum("frame", fall[-1][1], 0.42)
        drum("big", fall[-1][1] + 0.01, 0.4)
        drum("big", fall[-1][1] + 0.55, 0.24)
    ir = dsp.space(1.6 if what == "battle" else 1.2, 9, 160, 4200, early=0.25)
    x = d.mix(0.45 if what == "battle" else 0.2, ir)
    if "old" in d:
        x = np.tanh(1.6 * x / np.percentile(np.abs(x), 99.5))
    x = dsp.filt(x, "highpass", 75)
    x = dsp.shelf(dsp.bell(x, 1200, 5 if what == "bad" else 3, 0.6), 4500, -5 if what == "battle" else 0)
    n = {"battle": (2.7, 2.9), "good": (2.0, 2.3), "bad": (2.3, 2.4)}[what][i]
    return dsp.fade(x[:int(n * SR)], 0.003, 0.8)


# --- two calm pieces -----------------------------------------------------------------------------------

def wide(src):
    """A. Calm and wide, few notes. No beat: a low held D, a harp that rolls one chord every four seconds, a
    flute that plays THE FIGURE slowly and waits, a horn that answers from far off."""
    band, rng = Band(src), np.random.default_rng(41)
    q, d = 1.06, Desk(52)
    T = lambda bar, beat=0.0: 0.3 + (bar * 4 + beat) * q + rng.normal(0, 0.012)
    # The ground: D under everything, breathing.
    for bar, n, v0, v1 in ((0, "D2", 0.3, 0.45), (2, "D2", 0.45, 0.35), (4, "A#1", 0.4, 0.42), (5, "C2", 0.42, 0.42), (6, "D2", 0.42, 0.35), (8, "D2", 0.38, 0.45)):
        beats = 4 if bar in (4, 5) else 8
        band.bass.play(d["bass"], T(bar), n, beats * q, v0, end=v1, release=1.6)
    for bar, n, beats in ((0, "A2", 15), (4, "F3", 4), (5, "G3", 4), (6, "A2", 8), (8, "A2", 8)):
        band.cello.play(d["cello"], T(bar), n, beats * q, 0.36, end=0.5, release=1.6)
    # The harp: one rolled chord to a bar, a single late note now and then.
    chords = [("D3", "A3", "D4", "E4"), ("C3", "G3", "C4", "E4"), ("D3", "A3", "D4", "F4"), ("A2", "E3", "A3", "C4"), ("A#2", "F3", "A#3", "D4"),
              ("C3", "G3", "C4", "E4"), ("D3", "A3", "C4", "F4"), ("G2", "D3", "G3", "B3"), ("D3", "A3", "D4", "F#4"), ("D3", "A3", "E4", "A4")]
    for b, ch in enumerate(chords):
        for i, n in enumerate(ch):
            band.harp.play(d["harp"], T(b) + 0.16 * i, n, 3.6, 0.54 - 0.03 * i, release=1.2)
        if b % 2 == 0 and b < 9:
            band.harp.play(d["harp"], T(b, 2.5), m(ch[-1]) + 12, 2.0, 0.42, release=0.8)
    # The flute: THE FIGURE, then a reply, then the figure turned bright.
    for bar, beat, dur, n, v in ((1, 1, 0.95, "A4", 0.5), (1, 2, 0.95, "D5", 0.55), (1, 3, 1.9, "F5", 0.6), (2, 1, 2.8, "E5", 0.55),
                                 (3, 1.5, 0.9, "C5", 0.5), (3, 2.5, 3.0, "A4", 0.5),
                                 (6, 1, 0.95, "C5", 0.5), (6, 2, 0.95, "D5", 0.55), (6, 3, 1.4, "A4", 0.55), (7, 0.5, 3.0, "B4", 0.5),
                                 (8, 0, 0.95, "A4", 0.5), (8, 1, 0.95, "D5", 0.55), (8, 2, 1.9, "F#5", 0.6), (9, 0, 3.4, "E5", 0.5)):
        band.flute.play(d["flute"], T(bar, beat), n, dur * q, v + 0.08, end=v * 0.7, release=0.35, bend=[(0, -0.5), (0.08, 0), (9, 0)])
    # The horn: the same figure, lower, slower and far away, while the flute rests; then one long note at the end.
    for bar, beat, dur, n, v in ((3, 3, 0.95, "A3", 0.45), (4, 0, 1.9, "D4", 0.5), (4, 2, 1.9, "F4", 0.55), (5, 0, 3.4, "E4", 0.5), (8, 3, 4.6, "D4", 0.45)):
        band.horn.play(d["horn"], T(bar, beat), n, dur * q, v, end=v + 0.08 if dur < 3 else 0.3, release=0.8)
    for bar in (0, 4, 8):
        band.big.hit(d["drum"], T(bar), 0.35)
    x = d.mix(0.3, dsp.space(3.2, 14, 160, 4600, early=0.15), far=("horn",))
    x = dsp.filt(dsp.shelf(dsp.bell(x[:int(44.5 * SR)], 1000, 3, 0.5), 2500, 2), "highpass", 35)
    return dsp.fade(x, 0.3, 3.0)


def travel(src):
    """B. A slow pulse of travel: twelve counts to a bar as in the Aquilar piece, at an ox's walk instead of a
    charge. A plucked string keeps going, a hand drum steps, claps come from a few people walking along, and
    the horn, then the flute, sing THE FIGURE over it."""
    band, rng = Band(src), np.random.default_rng(43)
    e, d = 0.285, Desk(52)
    bar = 12 * e
    T = lambda b, c=0.0: 0.3 + b * bar + c * e + rng.normal(0, 0.007)
    roots = ["D", "D", "C", "D", "F", "C", "G", "D", "A#", "C", "D", "D"]
    fifth = {"D": "A", "C": "G", "F": "C", "G": "D", "A#": "F"}
    third = {"D": "F", "C": "E", "F": "A", "G": "B", "A#": "D"}
    low = {"D": 38, "C": 36, "F": 41, "G": 43, "A#": 34}
    above = lambda note, floor: next(k for k in range(floor, floor + 12) if k % 12 == m(note + "4") % 12)
    for b, r in enumerate(roots):
        grow = 0.02 * min(b, 8)
        base = low[r] + 12
        f, t = above(fifth[r], base), above(third[r], base + 12)
        # The plucked string never stops: root, fifth, root above, third, leaning on 1, 4, 7, 9 and 11.
        for c, n in ((0, base), (2, f), (3, base + 12), (5, f), (6, t), (8, base + 12), (9, f), (10, base + 12), (11, f)):
            if b == 11 and c > 6:
                break
            band.pluck.play(d["pluck"], T(b, c), n, 0.8, 0.52 + grow + (0.14 if c in (0, 3, 6, 8, 10) else 0), release=0.3)
        band.harp.play(d["harp"], T(b), base, 2.2, 0.55 + grow, release=0.6)
        if b >= 2:
            band.harp.play(d["harp"], T(b, 6), t, 1.4, 0.45, release=0.5)
        band.bass.play(d["bass"], T(b), low[r], bar, 0.3 + grow, end=0.34 + grow, release=0.5)
        if b >= 4:
            band.cello.play(d["cello"], T(b), f, bar, 0.38, end=0.5, release=0.6)
        # Two steps to a bar, like a walk, and small sounds between them.
        band.frame.hit(d["frame"], T(b), 0.55 + grow)
        if b < 11:
            band.frame.hit(d["frame"], T(b, 6), 0.45 + grow)
            for c in (3, 8, 10):
                if b >= 1:
                    band.box.hit(d["box"], T(b, c), 0.42 + grow)
            if b >= 6:
                for c in (4, 10):
                    for j in range(3):
                        band.claps.hit(d["claps"], T(b, c) + 0.013 * j, 0.68, pan=-0.5 + 0.4 * j)
    # Horn: THE FIGURE over bars 3 and 4, then answered.
    for b, c, dur, n, v in ((2, 6, 2.8, "A3", 0.5), (2, 9, 2.8, "D4", 0.55), (3, 0, 5.6, "F4", 0.6), (3, 6, 7.5, "E4", 0.55),
                            (5, 0, 2.8, "E4", 0.5), (5, 3, 2.8, "D4", 0.5), (5, 6, 5.6, "C4", 0.5), (6, 0, 8.0, "D4", 0.5),
                            (9, 6, 2.8, "A3", 0.55), (9, 9, 2.8, "D4", 0.6), (10, 0, 5.6, "F#4", 0.62), (10, 6, 5.8, "E4", 0.58), (11, 0, 7.0, "D4", 0.52)):
        band.horn.play(d["horn"], T(b, c), n, dur * e, v, end=v + 0.05 if dur < 5 else v - 0.15, release=0.35)
    # Flute: over the second half, higher and freer.
    for b, c, dur, n, v in ((6, 6, 2.8, "B4", 0.5), (6, 9, 2.8, "D5", 0.55), (7, 0, 5.6, "F5", 0.6), (7, 6, 2.8, "E5", 0.55), (7, 9, 2.8, "C5", 0.5),
                            (8, 0, 5.6, "D5", 0.55), (8, 6, 2.8, "A#4", 0.5), (8, 9, 2.8, "D5", 0.55), (9, 0, 5.6, "E5", 0.55), (10, 6, 2.8, "A4", 0.5), (10, 9, 2.8, "B4", 0.5), (11, 0, 7.0, "D5", 0.5)):
        band.flute.play(d["flute"], T(b, c), n, dur * e, v + 0.06, end=v * 0.9, release=0.25, bend=[(0, -0.6), (0.07, 0), (9, 0)])
    x = d.mix(0.2, dsp.space(2.2, 15, 170, 5000, early=0.2))
    x = dsp.filt(dsp.shelf(x[:int(43.2 * SR)], 2800, 2), "highpass", 38)
    return dsp.fade(x, 0.05, 2.6)


def scene_seasons(turns):
    """Four seasons one after another, for the listening page."""
    out = np.zeros((int((sum(len(x) for x in turns) / SR + 0.35 * 3) * SR) + 8, 2))
    i = 0
    for x in turns:
        x = x / np.sqrt((x ** 2).mean()) * 0.1
        out[i:i + len(x)] += x
        i += len(x) + int(0.35 * SR)
    return out
