"""What the music of the three lands on the campaign map (#403) shares: players made of recorded notes, drums, wind, the mix and the
measurements. The pieces are in land_almadena.py, land_tallas.py and land_morivik.py, two for each land. The valley keeps the two
pieces of mapmusic.py. docs/audio/lands.md says how the soundtrack is built.

The notes are played on CC0 recordings of single notes and phrases (see sources.py), except for what is made in code.

Nobody who works on this can hear it, so the balance is set by measurement. `Stage.mix` brings every player to a
wanted loudness against the lead, counted over the moments in which that player plays."""
import re

import numpy as np
from scipy import signal

import dsp
from dsp import SR
from music import NOTE, m


# --- players -------------------------------------------------------------------------------------------

def astray(x, note):
    """How many semitones a recording lies above the note it is named after, from its first six overtones."""
    y = x[int(0.12 * SR):int(1.4 * SR)]
    if len(y) < SR // 5:
        y = x
    n = 1 << 18
    p = np.log1p(200 * (q := np.abs(np.fft.rfft(y * np.hanning(len(y)), n))) / q.max())
    off = np.arange(-0.6, 0.601, 0.01)
    h = np.arange(1, 7)
    at = np.outer(440 * 2 ** ((note + off - 69) / 12), h) / SR * n
    return float(off[int(np.argmax((np.interp(at, np.arange(len(p)), p) / h ** 0.5).sum(1)))])


class Player:
    """One instrument made of recorded notes. `octave` is what the library's note names are off by, measured. Each
    recording is measured and brought in tune, because some are a quarter of a semitone off; `tuned` is False for what has
    no plain pitch, such as a bell. A softer note is also duller, which one recording per note cannot be."""

    def __init__(self, src, lib, pattern, octave=0, tuned=True, skip="$^", dull=0.0, name=r"(?:^|[_/])([A-G]#?)(-?\d)(?=[_.])"):
        self.src, self.lib, self.tuned, self.dull, self.turn, self.mem, self.off, self.notes = src, lib, tuned, dull, 0, {}, {}, {}
        for f in src.listing(lib):
            if not re.search(pattern, f) or re.search(skip, f):
                continue
            k = re.search(name, f, re.I)
            note = k[1].upper().replace("AB", "G#").replace("BB", "A#").replace("DB", "C#").replace("EB", "D#").replace("GB", "F#")
            v = re.search(r"_vl?(\d)", f)
            loud = int(v[1]) if v else 0 if re.search(r"_(soft|p|pp)[_.]", f) else 5
            self.notes.setdefault(NOTE[note] + 12 * (int(k[2]) + 1 + octave), {}).setdefault(loud, []).append(f)
        if not self.notes:
            raise SystemExit(f"no samples for {lib} {pattern}")

    def sample(self, f, note):
        """One note at twice the rate, cut to its start and brought to one level. Notes down how far it is out of tune."""
        if f not in self.mem:
            x = dsp.load(self.src.lib(self.lib, f), 2)[:14 * SR]
            a = np.abs(x).max(1)
            x = x[max(0, int(np.argmax(a > 0.03 * a.max())) - int(0.004 * SR)):]
            k = SR // 10
            e = np.sqrt(np.convolve((x[:4 * SR] ** 2).mean(1), np.ones(k) / k, "valid").max())
            self.off[f] = astray(x.mean(1), note) if self.tuned else 0.0
            self.mem[f] = signal.resample_poly(x * 0.1 / e, 2, 1, axis=0)
        return self.mem[f]

    def play(self, bus, t, note, dur, vel=0.7, end=None, bend=None, release=0.18, attack=0.001, det=0.0, start=0.0, vib=None, lean=0):
        """vel 0..1 sets level, colour and which recording. `end` swells or fades to another level. `bend` lists
        (seconds, semitones). `start` begins that far into the recording, for a note slurred from the one before.
        `vib` is (rate in Hz, depth in semitones, seconds until it is full). `lean` borrows the recording that many
        semitones higher and plays it slower, which makes the body of the instrument larger and darker."""
        note = m(note) if isinstance(note, str) else note
        near = min(self.notes, key=lambda n: (abs(n - note - lean), n))
        layers = self.notes[near]
        keys = sorted(layers)
        pick = layers[keys[min(len(keys) - 1, int(max(vel, end or 0) * len(keys)))]]
        self.turn += 1
        f = pick[self.turn % len(pick)]
        x = self.sample(f, near)
        n = int((dur + release) * SR)
        at = np.arange(n) / SR
        semis = np.full(n, note - near + det - self.off[f])
        if bend:
            ts, ps = zip(*bend)
            semis = semis + np.interp(at, ts, ps)
        if vib:
            semis = semis + vib[1] * np.clip(at / vib[2], 0, 1) ** 2 * np.sin(2 * np.pi * vib[0] * at)
        pos = 2 * start * SR + 2 * np.cumsum(2 ** (semis / 12))
        pos = pos[pos < len(x) - 2]
        i = pos.astype(int)
        w = (pos - i)[:, None]
        y = x[i] * (1 - w) + x[i + 1] * w
        g = np.full(len(y), vel ** 1.5)
        if end is not None:
            g = np.interp(np.arange(len(y)) / SR, [0, dur], [vel ** 1.5, end ** 1.5])
        if self.dull:
            y = dsp.filt(y, "lowpass", min(16000, self.dull * 2 ** (3.2 * (vel - 0.5))), 1)
        bus.add(dsp.fade(y * g[:, None], attack, release), t)


class Hits:
    """Drums, claps, bells without a note: recordings sorted from soft to loud. `tune` in semitones, `cut` in seconds."""

    def __init__(self, src, lib, files, tune=0.0, cut=None):
        self.s, self.turn = [], 0
        for f in files:
            x = dsp.load(src.lib(lib, f), 2)
            a = np.abs(x).max(1)
            x = x[max(0, int(np.argmax(a > 0.05 * a.max())) - 60):]
            if tune:
                x = np.stack([dsp.resample(x[:, c], 2 ** (tune / 12)) for c in (0, 1)], 1)
            if cut:
                x = dsp.fade(x[:int(cut * SR)], 0, cut * 0.7)
            self.s.append(x / np.abs(x).max())

    def hit(self, bus, t, vel=0.7, pan=0.0):
        self.turn += 1
        n = len(self.s)
        lo = int(np.clip(vel, 0, 0.999) * max(1, n - 1))
        x = self.s[min(n - 1, lo + self.turn % 2)]
        a = (pan + 1) * np.pi / 4
        bus.add(x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2), t, vel ** 1.6)


# --- made in code ----------------------------------------------------------------------------------------

def smooth_noise(rng, n, hz):
    """A slow random wander of about size one."""
    k = max(4, int(n / SR * hz) + 4)
    y = np.interp(np.linspace(0, k - 1, n), np.arange(k), rng.standard_normal(k))
    return y


def wind(bus, seconds, seed, low=220, high=900):
    """Moving air, very low, so that a rest in the music is never an empty file."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    x = dsp.filt(dsp.filt(rng.standard_normal((n, 2)), "lowpass", high, 1), "highpass", low, 1)
    whine = signal.lfilter(*signal.iirpeak(640, 9, fs=SR), x, axis=0) * (0.5 + 0.5 * np.sin(np.arange(n) / SR * 0.8)[:, None])
    slow = np.clip(1 + 0.5 * smooth_noise(rng, n, 0.35), 0.3, 2)[:, None]
    bus.add((x + 2.2 * whine) * slow * 0.03, 0)


# --- the mix ---------------------------------------------------------------------------------------------

def weigh(x):
    """Loudness of a player over the moments in which it plays, in dB, with the ear's weighting (ITU-R BS.1770, near enough)."""
    y = dsp.shelf(dsp.filt(x, "highpass", 60), 1700, 4)
    k = int(0.4 * SR)
    e = (y[:len(y) // k * k].reshape(-1, k, 2) ** 2).mean(1).sum(1)
    if e.max() <= 0:
        return -120.0
    e = e[e > e.max() * 0.03]
    return 10 * np.log10(e.mean() + 1e-15)


class Stage(dict):
    """One bus for each player."""

    def __init__(self, seconds):
        self.seconds, self.stems = seconds, {}

    def __missing__(self, k):
        self[k] = dsp.Bus(self.seconds)
        return self[k]

    def mix(self, table, ir, lead):
        """table: player -> (dB against the lead, place from -1 to 1, share of echo, change to its sound or None).
        Keeps the finished stems, so that lead and ground can be measured apart."""
        ref, out = None, 0
        for k in sorted(self, key=lambda q: q != lead):
            db, pan, wet, fx = table[k]
            x = fx(self[k].b) if fx else self[k].b
            x = np.pad(x, ((0, max(0, self[k].n - len(x))), (0, 0)))[:self[k].n]
            x = x * 10 ** ((db - weigh(x)) / 20)
            mid, a = x.mean(1, keepdims=True), (pan + 1) * np.pi / 4
            width = 0.6 * (1 - abs(pan))                # a player at the side is narrow, one in the middle keeps its room
            x = (mid + width * (x - mid)) * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)
            y = dsp.echo(x, ir, wet)[:self[k].n]
            self.stems[k] = y
            out = out + y
        return out


def finish(x, seconds, start=0.05, end=2.6, low=34, speak=0.0):
    """`speak` lifts the middle, in dB, so that a phone can play the piece."""
    x = dsp.filt(x[:int(seconds * SR)], "highpass", low)
    return dsp.fade(dsp.bell(x, 1350, speak, 0.5) if speak else x, start, end)


def flow(path):
    """How a finished piece runs, in dB against its own usual level: the first second, the loudest half second, the last 1.8 s
    (over which the next piece begins), and the longest silence before those. Silence is 35 dB under the usual level."""
    x = dsp.load(path, 2)
    k = SR // 20
    e = 10 * np.log10((x[:len(x) // k * k].reshape(-1, k, 2) ** 2).mean((1, 2)) + 1e-12)
    usual, body = float(np.median(e)), e[8:-36]
    run = longest = 0
    for v in body:
        run = run + 1 if v < usual - 35 else 0
        longest = max(longest, run)
    level = lambda q: round(float(10 * np.log10(np.mean(10 ** (q / 10))) - usual), 1)
    return {"first_second_db": level(e[:20]), "loudest_db": max(level(e[i:i + 10]) for i in range(0, len(e) - 10, 5)), "last_db": level(e[-36:]), "silence_s": round(longest / 20, 2)}


# --- the instruments -------------------------------------------------------------------------------------

SKIN = "Membranophones/Struck Membranophones/"
GIANT = "VSCO 1 Percussion/drums/other/ethnic/giant/"


class Hall:
    """The players that a land takes as they are, seated when they are first called for, so a piece loads only what it uses."""

    def __init__(self, src):
        self.src = src

    def __getattr__(self, name):
        s = self.__dict__["src"]
        make = {
            "nylon": lambda: Player(s, "nylon", r"samples/", dull=4200),
            "pizz": lambda: Player(s, "vsco", r"Solo Contrabass/Pizz/", octave=1, skip=r"_(B2|G#2|D1)_"),
            "bell": lambda: Player(s, "vcsl", r"Tubular Bells 1/", octave=1, tuned=False),
        }.get(name)
        if not make:
            raise AttributeError(name)
        self.__dict__[name] = made = make()
        return made
