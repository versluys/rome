"""The soundtrack of three lands on the campaign map (#403): two pieces each for Almadena, Tallas and Morivik, one calm
and one that moves. The valley keeps the two pieces of mapmusic.py. Everything here is written as notes in this
file. docs/audio/lands.md lists the lead melodies and how they were checked.

The notes are played on CC0 recordings of single notes (see LIBS in sources.py), except for what is made in code
because no free recording would do: the whistle, the wordless choir, the breath on the flutes, the wind, the slides
and the spring echo.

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


def whistle(bus, line, seed, vel=1.0, glide=0.055):
    """A whistled line, made from a sine wave that slides from note to note, trembles once a note is held, and carries
    a narrow band of breath around it. line: (seconds, length, note, loudness) in order; notes that touch are slurred."""
    rng = np.random.default_rng(seed)
    t0 = line[0][0] - 0.2
    n = int((line[-1][0] + line[-1][1] + 0.6 - t0) * SR)
    pitch, amp, shake, last = np.zeros(n), np.zeros(n), np.zeros(n), None
    for i, (t, d, note, v) in enumerate(line):
        a, b = int((t - t0) * SR), int((t - t0 + d) * SR)
        p = m(note) if isinstance(note, str) else note
        slur = last is not None and a - last[1] < 0.06 * SR
        g = int(glide * SR)
        lift = last[0] if slur else p - 1.3
        pitch[a:] = p
        k = min(g, n - a)
        pitch[a:a + k] = lift + (p - lift) * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, k)))
        at = np.arange(b - a) / SR
        body = np.interp(at, [0, 0.05 if not slur else 0.02, 0.4 * d, d], [0.75 if slur else 0, 1, 0.92, 0.75]) * v
        amp[a:b] = np.maximum(amp[a:b], body)
        tail = min(int(0.13 * SR), n - b)
        amp[b:b + tail] = np.maximum(amp[b:b + tail], body[-1] * (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, tail))))
        shake[a:b] = np.clip((at - 0.28) / 0.5, 0, 1) * (d > 0.5)
        last = (p, b)
    pitch[:int((line[0][0] - t0) * SR)] = pitch[int((line[0][0] - t0) * SR)]
    amp = signal.sosfiltfilt(signal.butter(1, 30, fs=SR, output="sos"), amp)
    s = np.arange(n) / SR
    beat = np.sin(2 * np.pi * np.cumsum(5.3 + 0.35 * smooth_noise(rng, n, 1.5)) / SR)
    semis = pitch + 0.27 * shake * beat + 0.045 * smooth_noise(rng, n, 7)
    hz = 440 * 2 ** ((semis - 69) / 12)
    ph = 2 * np.pi * np.cumsum(hz) / SR
    tone = np.sin(ph) + 0.05 * np.sin(2 * ph + 0.6) + 0.018 * np.sin(3 * ph)
    # Breath: noise moved up to the note, so that it follows the tune, and a little plain air.
    air = signal.sosfilt(signal.butter(2, 170, fs=SR, output="sos"), rng.standard_normal((2, n)))
    band = (air[0] * np.cos(ph) + air[1] * np.sin(ph)) * 1.7
    wide = dsp.filt(dsp.filt(rng.standard_normal(n), "highpass", 1800, 1), "lowpass", 6500, 1) * 0.022
    y = amp * (1 + 0.16 * shake * np.sin(2 * np.pi * 5.3 * s + 0.9)) * (tone + 0.16 * band) + wide * amp ** 0.6
    bus.add(y * 0.14 * vel, t0)


VOWEL = {"oo": ((310, 1.0, 70), (780, 0.22, 90), (2350, 0.04, 160)), "ah": ((680, 1.0, 110), (1120, 0.55, 120), (2650, 0.16, 180), (3400, 0.07, 220))}


def choir(bus, t, notes, dur, vel, seed, a="oo", b="ah", rise=1.2, fall=1.2, each=5):
    """A wordless pad with no voice in it: rows of slightly different pulse waves, each with its own slow tremble, sent
    through the resonances of an open mouth. It moves from vowel a to vowel b and halfway back."""
    rng = np.random.default_rng(seed)
    n = int((dur + fall) * SR)
    s = np.arange(n) / SR
    out = np.zeros((n, 2))
    for note in notes:
        p = m(note) if isinstance(note, str) else note
        for j in range(each):
            semis = p + rng.normal(0, 0.09) + 0.16 * np.sin(2 * np.pi * rng.uniform(4.4, 5.8) * s + rng.uniform(0, 6.3)) * np.clip(s / 0.9, 0, 1) + 0.05 * smooth_noise(rng, n, 3)
            hz = 440 * 2 ** ((semis - 69) / 12)
            ph = np.cumsum(hz) / SR + rng.uniform()
            wave = np.zeros(n)
            for h in range(1, int(4200 / hz.mean()) + 1):
                wave += np.sin(2 * np.pi * h * ph) / h ** 1.15
            wave += 0.05 * rng.standard_normal(n)
            on = np.clip((s - rng.uniform(0, 0.25)) / rise, 0, 1)
            wave *= np.sin(on * np.pi / 2) ** 2
            pan = (rng.uniform(-0.85, 0.85) + 1) * np.pi / 4
            out += wave[:, None] * np.array([np.cos(pan), np.sin(pan)])
    mouth = lambda v: sum(g * signal.lfilter(*signal.iirpeak(f, f / w, fs=SR), out, axis=0) for f, g, w in VOWEL[v])
    w = np.interp(s, [0, 0.55 * dur, dur + fall], [0, 1, 0.4])[:, None]
    y = mouth(a) * (1 - w) + mouth(b) * w
    y *= np.interp(s, [0, dur, dur + fall], [1, 1, 0])[:, None] ** 2
    bus.add(y / np.sqrt((y ** 2).mean()) * 0.05 * vel, t)


def wind(bus, seconds, seed, low=220, high=900):
    """Moving air, very low, so that a rest in the music is never an empty file."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    x = dsp.filt(dsp.filt(rng.standard_normal((n, 2)), "lowpass", high, 1), "highpass", low, 1)
    whine = signal.lfilter(*signal.iirpeak(640, 9, fs=SR), x, axis=0) * (0.5 + 0.5 * np.sin(np.arange(n) / SR * 0.8)[:, None])
    slow = np.clip(1 + 0.5 * smooth_noise(rng, n, 0.35), 0.3, 2)[:, None]
    bus.add((x + 2.2 * whine) * slow * 0.03, 0)


def breathy(x, seed, amount=0.3, low=700, high=3400):
    """Breath for a wooden flute: noise that follows the loudness of the tone, more of it at the start of a note."""
    rng = np.random.default_rng(seed)
    e = np.abs(x).max(1)
    slow = signal.sosfilt(signal.butter(1, 9, fs=SR, output="sos"), e)
    quick = signal.sosfilt(signal.butter(1, 45, fs=SR, output="sos"), e)
    air = dsp.filt(dsp.filt(rng.standard_normal(x.shape), "highpass", low, 1), "lowpass", high, 2)
    return x + air * (amount * (0.55 * slow + 1.6 * np.maximum(quick - slow, 0)))[:, None]


def tremolo(x, hz, depth, seed=0):
    s = np.arange(len(x)) / SR
    return x * (1 - depth * (0.5 + 0.5 * np.sin(2 * np.pi * hz * s + seed)))[:, None]


def picked(x, drive):
    """An electric guitar played hard close to the bridge: little body, much edge."""
    return dsp.shelf(dsp.bell(dsp.bell(np.tanh(drive * x) / drive, 2600, 6, 0.8), 300, -4, 0.7), 1500, 5)


def spring(seconds=2.0, seed=3):
    """The echo of a spring in an old guitar amplifier: high notes run through a coil later than low ones, so every
    return is a little chirp."""
    n = 1 << 18
    w = np.fft.rfftfreq(n) * 2 * np.pi
    out = []
    for late, k in ((0.0371, 0.62), (0.0433, 0.60)):
        z = np.exp(-1j * w * 4)                         # a stretched all-pass: the chirp repeats above 5.5 kHz, where the filter below cuts
        one = ((0.62 + z) / (1 + 0.62 * z)) ** 42 * np.exp(-1j * w * late * SR)
        out.append(np.fft.irfft(one / (1 - k * one), n)[:int(seconds * SR)])
    h = np.stack(out, 1)
    return dsp.filt(dsp.filt(h, "lowpass", 3800, 3), "highpass", 180, 1) / np.sqrt((h ** 2).sum(0))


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


LEADS = ("lead", "lead2", "whistle", "trumpet", "harmonica", "answer", "second")      # what carries a tune, for the measurements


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

IDIO, SKIN = "Idiophones/Struck Idiophones/", "Membranophones/Struck Membranophones/"
GIANT = "VSCO 1 Percussion/drums/other/ethnic/giant/"


class Hall:
    """All players, seated when they are first called for, so a piece loads only what it uses."""

    def __init__(self, src):
        self.src = src

    def __getattr__(self, name):
        s = self.__dict__["src"]
        make = {
            "twang": lambda: Player(s, "twang", r"samples/bridge/[A-G]#?\d_", dull=11000),
            "nylon": lambda: Player(s, "nylon", r"samples/", dull=4200),
            "zither": lambda: Player(s, "zither", r"Samples/mel/", dull=7000, name=r"zither_([a-g]b?)(\d)_"),
            "harp": lambda: Player(s, "vcsl", r"Folk Harp/", octave=1, dull=6000),
            "pizz": lambda: Player(s, "vsco", r"Solo Contrabass/Pizz/", octave=1, skip=r"_(B2|G#2|D1)_"),
            "bass": lambda: Player(s, "vsco", r"Solo Contrabass/SusNV/", octave=1),
            "cello": lambda: Player(s, "vsco", r"Cello Section/susvib/", octave=1),
            "viola": lambda: Player(s, "vsco", r"Viola Section/susvib/", octave=1),
            "violins": lambda: Player(s, "vsco", r"Violin Section/susVib/", octave=1),
            "fiddle": lambda: Player(s, "vsco", r"Solo Violin/Arco Vib/"),
            "trumpet": lambda: Player(s, "vsco", r"Trumpet/susvib/", octave=1),
            "ocarina": lambda: Player(s, "vcsl", r"Ocarina, Typical/Sustains/SusVib/", octave=1),
            "harmonica": lambda: Player(s, "vcsl", r"Special20-F/Sustains/HandVib/", octave=1, skip="_F6"),
            "flute": lambda: Player(s, "vcsl", r"Baroque Tenor Recorder/SusVib/", octave=1),
            "whistlepipe": lambda: Player(s, "vcsl", r"Baroque Alto Recorder/SusVib/", octave=1),
            "drone": lambda: Player(s, "pipes", r"samples/drone_", name=r"_([A-G]#?)(\d)_"),
            "bell": lambda: Player(s, "vcsl", r"Tubular Bells 1/", octave=1, tuned=False),
            "anvil": lambda: Hits(s, "vcsl", [IDIO + f"Anvil/Anvil_Hit{h}_v{v}_rr1_Mid.wav" for v in (1, 2, 3) for h in (1, 3)]),
            "whip": lambda: Hits(s, "vcsl", [IDIO + f"Slapstick/slapstick_rr{r}.wav" for r in (1, 2, 3)]),
            "shaker": lambda: Hits(s, "vcsl", [IDIO + f"Shaker, Small/Mid_ShakerHighFaster_{d}_rr{r}.wav" for d in ("Down", "Up") for r in (1, 2)]),
            "block": lambda: Hits(s, "vcsl", [IDIO + f"Woodblock/{f}.wav" for f in ("wood_click_mp", "wood_click3_vl1", "wood_click3_vl2", "wood_click_f_rr1", "wood_click_f_rr2")], tune=-7, cut=0.16),
            "snare": lambda: Hits(s, "vcsl", [SKIN + f"Snare Drum, Rope Tension/Low/RopeSnare_low_{f}.wav" for f in ("tsn_Main_vl1_rr1", "tsn_Main_vl1_rr2", "sn_Main_vl1_rr1", "sn_Main_vl2_rr1", "sn_Main_vl2_rr2", "tsn_Main_vl3_rr1")], cut=0.22),
            "big": lambda: Hits(s, "vcsl", [SKIN + f"Bass Drum 2/bassdrum_hit_{f}.wav" for f in ("mp1", "mf1", "f", "ff")]),
            "thump": lambda: Hits(s, "vcsl", [SKIN + f"Bass Drum 2/bassdrum_hit_{f}.wav" for f in ("mp1", "mf1", "f", "ff")], cut=0.55),
            "giant": lambda: Hits(s, "vsco", [GIANT + f"mallet/EthnicLargeMallet_hit_{f}.wav" for f in ("pp_1", "mf_1", "f_1", "ff_1", "ff_2")], tune=-3),
            "sticks": lambda: Hits(s, "vsco", [GIANT + f"sticks/EthnicLargeSticks_hit_{f}.wav" for f in ("mp_1", "mf_1", "mf_2", "f_1", "f_2", "fff_1")]),
            "hand": lambda: Hits(s, "vsco", [GIANT + f"hand/EthnicLargeHand_hit_{f}.wav" for f in ("mp_1", "mp_2", "f_1", "f_2", "ff_1", "ff_2")], tune=5, cut=0.3),
            "frame": lambda: Hits(s, "vcsl", [SKIN + f"Frame Drum/HDrumL_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], tune=-1),
            "small": lambda: Hits(s, "vcsl", [SKIN + f"Frame Drum/HDrumS_Hit_v{v}_rr{r}_Sum.wav" for v in (2, 3) for r in (1, 2)], cut=0.45),
            "dum": lambda: Hits(s, "world", [f"samples/Darbuka/doom_01_{i:02d}.flac" for i in (2, 6, 1, 3, 7, 9)]),
            "tak": lambda: Hits(s, "world", [f"samples/Darbuka/{f}.flac" for f in ("tak_02_04", "tak_02_05", "tak_02_07", "tak_02_02", "tak_02_03", "tak_02_06")]),
            "slap": lambda: Hits(s, "world", [f"samples/Darbuka/pa_03_{i:02d}.flac" for i in (7, 5, 2, 4, 1, 3)]),
            "clap": lambda: Hits(s, "world", [f"samples/HandClap/{f}.flac" for f in ("02_02", "02_05", "01_09", "01_03", "01_06", "01_02", "01_05", "01_07")]),
            "castanet": lambda: Hits(s, "world", [f"samples/Castanets/{i:02d}.flac" for i in (5, 6, 9, 8, 7, 4, 2, 3)]),
            "zil": lambda: Hits(s, "vcsl", [IDIO + "Finger Cymbals/Fing_Cymb.wav"]),
            "tamb": lambda: Hits(s, "vcsl", [IDIO + f"Tambourine 1/Tamb1_Hit_v{v}_rr1_Mid.wav" for v in (1, 2)], cut=0.4),
            "swell": lambda: Hits(s, "vcsl", [IDIO + "Suspended Cymbal 1/susCymb1_cresc_4s.wav"]),
        }.get(name)
        if not make:
            raise AttributeError(name)
        self.__dict__[name] = made = make()
        return made


# --- Tallas ----------------------------------------------------------------------------------------------
# A wide, dry western. Both pieces leave out every F and F sharp, so the calls of the seasons never rub against them.
# The leads never move up by a fourth, so none can swing back and forth over one.

TALLAS_CALM = [     # whistle, in E minor: (bar, beat, beats, note, loudness). Each half phrase waits before the next one
    (1, 0.5, 1.5, "E5", 0.62), (1, 2, 0.5, "G5", 0.7), (1, 2.5, 1.9, "D6", 0.95), (2, 1.5, 0.5, "C6", 0.8), (2, 2, 0.5, "B5", 0.78), (2, 2.5, 1.6, "G5", 0.82),
    (3, 1.5, 1, "A5", 0.7), (3, 2.5, 0.5, "C6", 0.78), (3, 3, 1.3, "B5", 0.85), (4, 1, 1.9, "E5", 0.7),
    (7, 0, 1.5, "E6", 1.0), (7, 1.5, 0.5, "D6", 0.88), (7, 2, 1, "B5", 0.85), (7, 3, 1, "C6", 0.9), (8, 0, 1.8, "A5", 0.85),
    (8, 3, 0.5, "G5", 0.72), (8, 3.5, 0.5, "A5", 0.78), (9, 0, 1.5, "B5", 0.85), (9, 1.5, 0.5, "D6", 0.9), (9, 2, 1.1, "C6", 0.88), (9, 3.5, 0.5, "B5", 0.8), (10, 0, 1.4, "G5", 0.75), (10, 1.4, 2.6, "E5", 0.68)]
TALLAS_ANSWER = [   # harmonica, low and far
    (5, 0, 2.4, "D5", 0.62), (5, 2.4, 1.6, "B4", 0.6), (6, 0, 0.9, "C5", 0.62), (6, 0.9, 2.9, "A4", 0.66)]


def tallas_calm(hall):
    """E minor without its F sharp, 66 beats a minute, 12 bars of 4. A guitar with a trembling amplifier, a whistle, a
    harmonica that answers once, a bell, a choir that is not one, and wind."""
    q, d, rng = 60 / 66, Stage(50), np.random.default_rng(61)
    T = lambda b, c=0.0: 0.25 + (b * 4 + c) * q + rng.normal(0, 0.008)
    chords = [("E2", "B2", "E3", "G3"), ("E2", "B2", "E3", "G3"), ("C2", "G2", "E3", "B3"), ("A2", "E3", "C4", "B3"), ("E2", "B2", "E3", "B3"), ("G2", "D3", "G3", "B3"),
              ("A2", "E3", "A3", "C4"), ("C2", "G2", "E3", "B3"), ("A2", "E3", "A3", "C4"), ("G2", "D3", "B3", "D4"), ("E2", "B2", "E3", "G3"), ("E2", "B2", "E3", "B3")]
    for b, (lo, f, o, t) in enumerate(chords):
        v = 0.5 if b == 0 else 0.66
        # Three low notes that let the bar hang open. Every other bar a fourth one asks.
        for c, n, w in ((0, lo, 0), (1.5, f, -0.08), (2, o, -0.03)):
            if b < 11 or c == 0:
                hall.twang.play(d["twang"], T(b, c), n, (4 - c) * q + 0.7, v + w, release=0.5, bend=[(0, 0.12), (0.12, 0), (9, 0)])
        if b in (0, 2, 4, 6, 10):
            hall.twang.play(d["twang"], T(b, 3), t, q + 0.9, v - 0.04, release=0.5, bend=[(0, -1.0), (0.13, 0), (9, 0)] if b in (0, 4, 10) else None)
        hall.pizz.play(d["bass"], T(b), lo, 2.2, 0.55, release=0.6)
        if b not in (0, 11):
            hall.pizz.play(d["bass"], T(b, 2.5), f, 1.2, 0.42, release=0.4)
        # From the harmonica on, a second guitar with soft strings rolls each chord.
        if 5 <= b <= 10:
            for i, n in enumerate((o, t, m(o) + 12, m(t) + 12)):
                hall.nylon.play(d["nylon"], T(b, 0.5) + 0.055 * i, n, 2.6, 0.5 - 0.03 * i, release=0.6)
            for i, c in enumerate((2.5, 3, 3.5)):
                hall.nylon.play(d["nylon"], T(b, c), (m(t) + 12, m(o) + 12, t)[i], 0.9, 0.4, release=0.4)
    whistle(d["lead"], [(T(b, c), n * q, p, v) for b, c, n, p, v in TALLAS_CALM], 71)
    for b, c, n, p, v in TALLAS_ANSWER:
        hall.harmonica.play(d["harmonica"], T(b, c), p, n * q, v, end=v - 0.12, attack=0.05, release=0.22, bend=[(0, -0.7), (0.14, 0), (9, 0)])
    for b, n, v in ((0, "E3", 0.5), (4, "E3", 0.6), (7, "C3", 0.68), (9, "G3", 0.55), (11, "E3", 0.6)):
        hall.bell.play(d["bell"], T(b), n, 5.0, v, release=1.8)
    for b, bars, ns, v, s in ((2, 1, ("E4", "G4", "B4"), 0.5, 1), (3, 1, ("E4", "A4", "C5"), 0.55, 2), (6, 1, ("E4", "A4", "C5"), 0.65, 3), (7, 1, ("G4", "C5", "E5"), 1.0, 4),
                              (8, 1, ("E4", "A4", "C5"), 0.95, 5), (9, 1, ("G4", "B4", "D5"), 0.95, 6), (10, 1.2, ("E4", "G4", "B4"), 0.6, 7)):
        choir(d["choir"], T(b), ns, bars * 4 * q, v, 80 + s)
    # One high string note held over the return of the whistle, as thin as heat over a road.
    hall.violins.play(d["high"], T(6, 2), "E6", 9.5 * q, 0.3, end=0.6, attack=1.2, release=1.6)
    hall.cello.play(d["low"], T(7), "C3", 3.9 * q, 0.5, end=0.6, attack=0.3, release=0.5)
    hall.cello.play(d["low"], T(8), "A2", 3.9 * q, 0.55, end=0.6, attack=0.2, release=0.5)
    hall.cello.play(d["low"], T(9), "G2", 3.9 * q, 0.55, end=0.6, attack=0.2, release=0.5)
    hall.cello.play(d["low"], T(10), "E2", 5.5 * q, 0.55, end=0.3, attack=0.2, release=1.5)
    for b, v in ((0, 0.4), (4, 0.5), (7, 0.62), (8, 0.5), (9, 0.55), (11, 0.4)):
        hall.big.hit(d["drum"], T(b), v)
    # A dry rattle in the grass, four times.
    for b, c in ((2, 0.2), (4, 2.6), (6, 2.8), (10, 2.4)):
        for i in range(17):
            hall.shaker.hit(d["rattle"], T(b, c) - 0.008 + i * 0.058 + rng.normal(0, 0.004), 0.75 * np.sin(np.pi * (i + 1) / 18) + 0.1, pan=0.4 - 0.05 * i)
    hall.anvil.hit(d["anvil"], T(7), 0.6)
    hall.anvil.hit(d["anvil"], T(9), 0.45)
    wind(d["wind"], 50, 90)
    coil, room = spring(), dsp.space(3.4, 62, 220, 4800, early=0.3)
    amp = lambda x: dsp.echo(tremolo(picked(x, 9), 5.1, 0.5), coil, 0.42)
    far = lambda x: x + 0.34 * np.pad(x, ((int(0.41 * SR), 0), (0, 0)))[:len(x)] + 0.13 * np.pad(x, ((int(0.82 * SR), 0), (0, 0)))[:len(x)]
    x = d.mix({"lead": (0, 0.05, 0.3, far), "twang": (-4.5, -0.35, 0.14, amp), "nylon": (-10.5, 0.45, 0.18, None), "bass": (-9, 0, 0.05, None), "harmonica": (-1.5, 0.3, 0.32, far),
               "bell": (-10, -0.15, 0.4, None), "choir": (-7.5, 0, 0.3, None), "high": (-14, -0.3, 0.3, None), "low": (-11, 0.2, 0.2, None), "drum": (-10, 0, 0.3, None),
               "rattle": (-17, 0.55, 0.15, None), "anvil": (-14, 0.4, 0.45, None), "wind": (-25, 0, 0, None)}, room, "lead")
    return finish(x, 46.6, 0.12, 3.2)


TALLAS_RIDE_A = [   # ocarina with the whistle an octave over it, in A minor: (bar, twelfth, length, note, loudness)
    (1, 9, 1, "A4", 0.6), (1, 10, 1, "B4", 0.64), (1, 11, 1, "C5", 0.7), (2, 0, 5, "G5", 0.9), (2, 5, 1, "E5", 0.75), (2, 6, 5.2, "D5", 0.8),
    (3, 0, 3, "C5", 0.78), (3, 3, 2, "E5", 0.8), (3, 5, 1, "D5", 0.75), (3, 6, 5.4, "B4", 0.8),
    (4, 0, 3, "A4", 0.76), (4, 3, 2, "C5", 0.8), (4, 5, 1, "D5", 0.8), (4, 6, 5.4, "E5", 0.86), (5, 0, 2, "G5", 0.86), (5, 2, 1, "E5", 0.78), (5, 3, 3, "D5", 0.8), (5, 6, 5, "A4", 0.8)]
TALLAS_RIDE_B = [   # trumpet, four steps that climb and one bar that comes down
    (8, 0, 3, "C5", 0.76), (8, 3, 2, "D5", 0.76), (8, 5, 1, "E5", 0.76), (8, 6, 5.4, "G5", 0.84), (9, 0, 3, "E5", 0.78), (9, 3, 2, "G5", 0.8), (9, 5, 1, "A5", 0.8), (9, 6, 5.4, "C6", 0.9),
    (10, 0, 5, "B5", 0.86), (10, 5, 1, "A5", 0.78), (10, 6, 5.4, "G5", 0.82), (11, 0, 3, "E5", 0.76), (11, 3, 3, "G5", 0.8), (11, 6, 5.4, "A5", 0.86)]


def tallas_travel(hall):
    """A minor without its F, a canter: 104 beats a minute, each of three parts, 18 bars. The hooves fall on the last two
    parts of a beat and the first of the next. Low guitar riff, ocarina and whistle, then a trumpet, then all."""
    e, d, rng = 60 / 104 / 3, Stage(50), np.random.default_rng(63)
    T = lambda b, c=0.0: 0.3 + (b * 12 + c) * e + rng.normal(0, 0.004)
    roots = ["A", "A", "C", "G", "A", "D", "A", "A", "A", "C", "G", "A", "C", "G", "A", "D", "A", "A"]
    low = {"A": "A2", "C": "C3", "G": "G2", "D": "D3"}
    chord = {"A": ("A3", "E4", "A4", "C5"), "C": ("G3", "E4", "G4", "C5"), "G": ("G3", "D4", "G4", "B4"), "D": ("A3", "D4", "A4", "D5")}
    riff = ((0, 0, 0.8), (5, 0, 0.55), (6, -2, 0.72), (9, 0, 0.7), (11, 3, 0.62))
    over = ((0, 0, 0.8), (3, 3, 0.66), (5, 5, 0.66), (6, 3, 0.74), (9, 0, 0.66), (11, -2, 0.6))
    last = 16
    for b, r in enumerate(roots):
        full = 12 <= b < last
        grow = 0 if b < 2 else 0.05 if b < 12 else 0.1
        # The low twanging guitar carries the riff on A, and plain steps on the other chords.
        if b < last:
            tune = (over if b % 2 else riff) if r == "A" else ((0, 0, 0.78), (5, 0, 0.55), (6, 7, 0.66), (9, 0, 0.66), (11, 0 if r != "G" else 2, 0.56))
            for i, (c, s, v) in enumerate(tune):
                until = tune[i + 1][0] if i + 1 < len(tune) else 12
                hall.twang.play(d["twang"], T(b, c), m(low[r]) + s, (until - c) * e * 0.96, v * (0.72 if b == 0 else 1) + grow * 0.5, release=0.07)
        # Hooves: wood and hide, two short and one long.
        for beat in range(4):
            c = beat * 3
            if b >= last and beat > (3 if b == 16 else -1):
                continue
            fade = 0.55 if b == 0 else 0.8 if b == 1 else 0.6 if b == 16 else 1
            hall.block.hit(d["hoof"], T(b, c), 0.72 * fade, pan=-0.2)
            hall.block.hit(d["hoof"], T(b, c + 2), 0.5 * fade, pan=0.25)
            hall.snare.hit(d["snare"], T(b, c), (0.6 if beat in (1, 3) else 0.42) * fade + grow)
            hall.snare.hit(d["snare"], T(b, c + 2), 0.36 * fade + grow)
            if b >= 2:
                hall.snare.hit(d["snare"], T(b, c + 1), 0.22 + grow)
                hall.tamb.hit(d["tamb"], T(b, c), 0.6 if beat in (1, 3) else 0.35)
        if b >= 1 and b < last:
            hall.thump.hit(d["drum"], T(b), 0.62 + grow)
            hall.thump.hit(d["drum"], T(b, 6), 0.5 + grow)
            if full:
                hall.thump.hit(d["drum"], T(b, 11), 0.42)
        if b < last:
            hall.pizz.play(d["bass"], T(b), low[r], 5.6 * e, 0.62 + grow, release=0.15)
            hall.pizz.play(d["bass"], T(b, 6), m(low[r]) + 7, 5.6 * e, 0.54 + grow, release=0.15)
        # A strummed guitar on the weak beats, up on the skip.
        if 2 <= b < last:
            for c, v, down in ((3, 0.62, 1), (5, 0.42, 0), (9, 0.62, 1), (11, 0.42, 0)):
                for i, n in enumerate(chord[r][::1 if down else -1]):
                    hall.nylon.play(d["nylon"], T(b, c) + 0.009 * i, n, 0.3, v + grow, release=0.12)
    line = [(T(b, c), n * e * 0.97, p, v) for b, c, n, p, v in TALLAS_RIDE_A]
    for t, n, p, v in line:
        hall.ocarina.play(d["lead"], t, p, n, v, end=v * 0.9, attack=0.02, release=0.12, bend=[(0, -0.6), (0.05, 0), (9, 0)])
    # The second time all play it: whistle on top, trumpet and ocarina under it.
    again = [(T(b + 10, c), n * e * 0.97, p, v) for b, c, n, p, v in TALLAS_RIDE_A]
    whistle(d["whistle"], [(t, n, m(p) + 12, v) for t, n, p, v in line[7:]], 72)
    whistle(d["whistle"], [(t, n, m(p) + 12, v) for t, n, p, v in again], 73)
    for t, n, p, v in again:
        hall.ocarina.play(d["lead"], t, p, n, v, end=v * 0.9, attack=0.02, release=0.12, bend=[(0, -0.6), (0.05, 0), (9, 0)])
        hall.trumpet.play(d["trumpet"], t, p, n, v * 0.9, end=v * 0.92, attack=0.015, release=0.12)
    for b, c, n, p, v in TALLAS_RIDE_B:
        hall.trumpet.play(d["trumpet"], T(b, c), p, n * e * 0.97, v, end=v + 0.06 if n > 4 else None, attack=0.012, release=0.16, vib=(5.4, 0.16, 0.6))
    # The choir that is not one and the strings stand behind the trumpet and the end.
    for b, s in ((8, 1), (9, 2), (10, 3), (11, 4), (12, 5), (13, 6), (14, 7), (15, 8)):
        ns = chord[roots[b]][1:]
        choir(d["choir"], T(b), ns, 11.5 * e, 1.0 if b >= 10 else 0.8, 100 + s, "ah", "ah", rise=0.35, fall=0.35)
        hall.violins.play(d["high"], T(b), m(ns[-1]) + 12, 11.5 * e, 0.6, end=0.7, attack=0.15, release=0.3)
        hall.cello.play(d["low"], T(b), m(low[roots[b]]), 11.5 * e, 0.6, end=0.66, attack=0.08, release=0.25)
    for b, n, v in ((0, "A3", 0.5), (2, "C4", 0.5), (6, "A3", 0.55), (8, "A3", 0.7), (12, "C4", 0.75), (14, "A3", 0.7), (16, "A3", 0.72)):
        hall.bell.play(d["bell"], T(b), n, 4.0, v, release=1.6)
    for b, c in ((3, 9), (7, 9), (9, 9), (11, 9), (13, 9), (15, 9)):
        hall.anvil.hit(d["anvil"], T(b, c), 0.6 if b < 8 else 0.8)
    for b, c in ((7, 6), (11, 6), (15, 6)):
        hall.whip.hit(d["whip"], T(b, c), 0.8)
    hall.swell.hit(d["swell"], T(12) - 4.0, 0.9)
    # The rider goes over the hill: one open chord, the last hooves, the bell.
    for i, n in enumerate(("A2", "E3", "A3", "B3", "E4", "A4")):
        hall.twang.play(d["twang"], T(16) + 0.035 * i, n, 4.2, 0.72 - 0.03 * i, release=1.0)
    hall.big.hit(d["drum"], T(16), 0.7)
    hall.pizz.play(d["bass"], T(16), "A2", 2.5, 0.7, release=1.0)
    hall.twang.play(d["twang"], T(17, 0), "E3", 1.4, 0.45, release=0.8)
    hall.twang.play(d["twang"], T(17, 3), "A2", 2.4, 0.5, release=1.0)
    wind(d["wind"], 50, 91)
    coil, room = spring(1.6), dsp.space(2.3, 64, 230, 5200, early=0.3)
    amp = lambda x: dsp.echo(tremolo(picked(x, 11), 6.9, 0.22), coil, 0.3)
    far = lambda x: x + 0.24 * np.pad(x, ((int(3 * e * SR), 0), (0, 0)))[:len(x)]
    x = d.mix({"lead": (0, 0.1, 0.22, far), "whistle": (-2.5, -0.1, 0.25, far), "trumpet": (-0.5, -0.05, 0.24, far), "twang": (-3.5, -0.4, 0.08, amp), "nylon": (-8.5, 0.5, 0.1, None),
               "bass": (-8, 0, 0.04, None), "hoof": (-11, 0, 0.12, None), "snare": (-10, 0.12, 0.1, None), "tamb": (-17, 0.35, 0.1, None), "drum": (-6.5, 0, 0.16, None),
               "choir": (-6.5, 0, 0.25, None), "high": (-11, -0.35, 0.25, None), "low": (-10, 0.25, 0.15, None), "bell": (-10.5, -0.2, 0.4, None), "anvil": (-13, 0.45, 0.35, None),
               "whip": (-13, 0.3, 0.3, None), "swell": (-16, 0, 0.1, None), "wind": (-28, 0, 0, None)}, room, "lead")
    return finish(x, 43.8, 0.06, 2.8, 38, 2)


# --- Almadena --------------------------------------------------------------------------------------------
# A guitar in front, on the scale A, B flat, C sharp, D, E, F, G: Hijaz to an oud player, Phrygian dominant to a guitarist.
# D, E, F, G and A are in it, so the calls of autumn and winter lie on its notes.

def fall(hall, bus, t, steps, each, vel, shape=0.0, **kw):
    """A quick run on the guitar: notes one after another on one string, each cut by the next. `shape` lets it swell or fade."""
    for i, n in enumerate(steps):
        hall.nylon.play(bus, t + i * each, n, each * 1.05, vel + shape * i / len(steps), release=0.09, start=0.0 if i % 3 == 0 else 0.012, **kw)


def strum(player, bus, t, notes, vel, each=0.013, dur=0.5, down=True, release=0.25):
    ns = notes if down else notes[::-1]
    for i, n in enumerate(ns):
        player.play(bus, t + each * i, n, dur, vel * (1 - 0.03 * i), release=release)


def ornament(player, bus, t, note, dur, vel, kind="turn", scale=(), **kw):
    """turn: the note, its upper neighbour and the note again, struck once and slurred. slide: from the neighbour below."""
    p = m(note) if isinstance(note, str) else note
    if kind == "turn":
        up = next(s for s in range(1, 4) if (p + s) % 12 in scale)
        player.play(bus, t, p, 0.075, vel, release=0.03, **kw)
        player.play(bus, t + 0.075, p + up, 0.075, vel * 0.86, release=0.03, start=0.02, **kw)
        player.play(bus, t + 0.15, p, dur - 0.15, vel * 0.93, release=0.25, start=0.02, vib=(5.2, 0.12, 0.9), **kw)
    else:
        down = next(s for s in range(1, 4) if (p - s) % 12 in scale)
        player.play(bus, t, p, dur, vel, release=0.25, bend=[(0, -down), (0.05, -down), (0.13, 0), (9, 0)], vib=(5.2, 0.12, 0.9), **kw)


HIJAZ = tuple(m(n + "4") % 12 for n in ("A", "A#", "C#", "D", "E", "F", "G"))
ALMADENA_CALM = [    # guitar alone: (bar, beat, beats, note, loudness, how)
    (0, 1, 0.75, "E4", 0.72, "turn"), (0, 1.75, 0.25, "F4", 0.7, ""), (0, 2, 0.25, "E4", 0.64, ""), (0, 2.25, 0.25, "D4", 0.62, ""), (0, 2.5, 0.25, "C#4", 0.64, ""), (0, 2.75, 0.75, "A#3", 0.72, ""), (0, 3.5, 0.5, "D4", 0.66, ""),
    (1, 0, 1.25, "C#4", 0.74, "turn"), (1, 1.25, 0.25, "D4", 0.6, ""), (1, 1.5, 0.25, "C#4", 0.6, ""), (1, 1.75, 0.25, "A#3", 0.62, ""), (1, 2, 1.0, "A3", 0.72, "slide"),
    (2, 0.5, 1.0, "A4", 0.82, "slide"), (2, 1.5, 0.25, "G4", 0.68, ""), (2, 1.75, 0.25, "F4", 0.66, ""), (2, 2, 0.75, "E4", 0.72, "turn"), (2, 2.75, 0.5, "F4", 0.7, ""), (2, 3.25, 0.75, "D4", 0.68, ""),
    (3, 0, 0.5, "E4", 0.72, ""), (3, 0.5, 0.25, "D4", 0.62, ""), (3, 0.75, 0.25, "C#4", 0.62, ""), (3, 1, 0.5, "A#3", 0.66, ""), (3, 1.5, 1.6, "A3", 0.74, "turn")]
ALMADENA_TREMOLO = [   # the held tune, struck eight times a second: (bar, beat, beats, note)
    (4, 0, 1.5, "F5"), (4, 1.5, 0.5, "E5"), (4, 2, 1, "D5"), (4, 3, 1, "F5"), (5, 0, 1.5, "E5"), (5, 1.5, 0.5, "F5"), (5, 2, 1, "G5"), (5, 3, 1, "E5"),
    (6, 0, 1.5, "D5"), (6, 1.5, 0.5, "F5"), (6, 2, 1, "D5"), (6, 3, 1, "A#4"), (7, 0, 1, "C#5"), (7, 1, 0.5, "A#4"), (7, 1.5, 0.5, "C#5"), (7, 2, 1.5, "E5"), (7, 3.5, 0.5, "C#5")]
ALMADENA_DULCIMER = [  # the hammered strings alone, over the drone
    (8, 0, 1.5, "A5", 0.8), (8, 1.5, 0.25, "A#5", 0.62), (8, 1.75, 0.25, "A5", 0.6), (8, 2, 0.5, "G5", 0.68), (8, 2.5, 0.5, "F5", 0.66), (8, 3, 1.0, "G5", 0.72),
    (9, 0, 0.5, "F5", 0.7), (9, 0.5, 0.25, "G5", 0.6), (9, 0.75, 0.25, "F5", 0.58), (9, 1, 1.0, "E5", 0.72), (9, 2, 0.5, "D5", 0.62), (9, 2.5, 0.5, "E5", 0.64), (9, 3, 1.0, "C#5", 0.7)]


def hammered(hall, bus, t, note, dur, vel, rng, roll=0.085):
    """The dulcimer: a plucked zither string doubled a hair out of tune. A long note is struck again and again, softer and then louder."""
    n = max(1, int(dur / roll)) if dur > 0.5 else 1
    for i in range(n):
        v = vel if i == 0 else vel * (0.5 + 0.22 * np.sin(np.pi * i / n))
        for det in (-0.05, 0.05):
            hall.zither.play(bus, t + i * roll + rng.normal(0, 0.003) + 0.004 * (det > 0), note, min(dur - i * roll + 0.25, 1.4), v, release=0.3, det=det)


def almadena_calm(hall):
    """72 beats a minute with free bars, 13 bars of 4. The guitar speaks alone, then sings in tremolo over the falling
    chords D minor, C, B flat, A. A dulcimer answers over a drone, and the guitar closes."""
    q, d, rng = 60 / 72, Stage(50), np.random.default_rng(51)
    lengths = [1.05, 1.02, 1.0, 1.08, 1.0, 1.0, 1.0, 1.06, 1.0, 1.02, 0.96, 1.0, 1.1, 1.0]      # some bars breathe
    starts = np.concatenate([[0], np.cumsum(lengths)]) * 4 * q
    T = lambda b, c=0.0: 0.25 + starts[b] + c * q * lengths[b] + rng.normal(0, 0.006)
    A, B, D, C = ("A2", "E3", "A3", "C#4", "E4"), ("A#2", "F3", "A#3", "D4", "E4"), ("D3", "A3", "D4", "F4"), ("C3", "G3", "C4", "E4")
    lead, gtr = d["lead"], hall.nylon
    for b, ch, v in ((0, A, 0.52), (1, A[:3], 0.5), (2, B, 0.6), (3, A[:4], 0.56)):
        strum(gtr, d["guitar"], T(b), ch, v, each=0.07, dur=3.0, release=0.9)
    for b, c, n, p, v, how in ALMADENA_CALM:
        if how:
            ornament(gtr, lead, T(b, c), p, n * q, v, how, HIJAZ)
        else:
            gtr.play(lead, T(b, c), p, n * q, v, release=0.16)
    fall(hall, lead, T(1, 3), ("A3", "A#3", "C#4", "D4", "E4", "F4", "G4", "F4", "G4"), q / 9 * 1.45, 0.56, 0.16)
    for i, n in enumerate(("E5", "F5", "E5", "D5")):
        hammered(hall, d["answer"], T(3, 2) + 0.12 * i, n, 0.2, 0.52, rng)
    hammered(hall, d["answer"], T(3, 2) + 0.48, "C#5", 1.3 * q, 0.62, rng)
    # Tremolo: the thumb plays the chord, three fingers repeat the tune between its notes.
    chords = {4: ("D3", "A3", "D4", "A3", "F4", "A3", "D4", "A3"), 5: ("C3", "G3", "C4", "G3", "E4", "G3", "C4", "G3"),
              6: ("A#2", "F3", "A#3", "F3", "D4", "F3", "A#3", "F3"), 7: ("A2", "E3", "A3", "E3", "C#4", "E3", "A3", "E3")}
    for b, thumb in chords.items():
        for i, n in enumerate(thumb):
            gtr.play(d["guitar"], T(b, i / 2), n, 1.5 * q, 0.68 if i % 4 == 0 else 0.56, release=0.3)
    for b, c, n, p in ALMADENA_TREMOLO:
        for i in range(int(round(n * 8))):
            if i % 4:
                gtr.play(lead, T(b, c + i / 8), p, q / 8 * 1.6, 0.6 + 0.05 * (i % 4 == 1) + 0.07 * (b in (5, 6)) + 0.03 * np.sin(np.pi * i / (8 * n)), release=0.07)
        if n >= 1:
            hall.zither.play(d["answer"], T(b, c), p, n * q, 0.4, release=0.5)
    for b, c, n, p, v in ALMADENA_DULCIMER:
        hammered(hall, d["second"], T(b, c), p, n * q, v, rng)
    # A low lute under the dulcimer: the same guitar strings played four steps slower, in pairs, sliding.
    for b, c, n, p, how in ((8, 0, 2, "A2", ""), (8, 2, 1, "E3", ""), (8, 3, 1, "G3", "slide"), (9, 0, 1, "A3", "slide"), (9, 1, 0.5, "G3", ""), (9, 1.5, 0.5, "F3", ""), (9, 2, 2, "E3", "slide")):
        for det in (-0.04, 0.04):
            gtr.play(d["lute"], T(b, c) + 0.006 * (det > 0), p, n * q, 0.72, det=det, lean=4, release=0.3, bend=[(0, -1.0), (0.06, -1.0), (0.17, 0), (9, 0)] if how else None)
    # Close: D minor, C, B flat and A, the fastest run of the piece, and one last rolled chord.
    strum(gtr, d["guitar"], T(10), D + ("A4",), 0.74, each=0.03, dur=1.6)
    for c, p, n in ((0, "A4", 1.0), (1, "D5", 0.5), (1.5, "E5", 0.5)):
        gtr.play(lead, T(10, c), p, n * q, 0.76, release=0.2)
    strum(gtr, d["guitar"], T(10, 2), C + ("G4",), 0.72, each=0.03, dur=1.6)
    for c, p, n in ((2, "G5", 0.75), (2.75, "F5", 0.25), (3, "E5", 0.5), (3.5, "D5", 0.5)):
        gtr.play(lead, T(10, c), p, n * q, 0.76, release=0.2)
    strum(gtr, d["guitar"], T(11), B, 0.74, each=0.03, dur=3.0)
    ornament(gtr, lead, T(11), "D5", 0.9 * q, 0.76, "turn", HIJAZ)
    fall(hall, lead, T(11, 1), ("E5", "F5", "E5", "D5", "C#5", "D5", "C#5", "A#4", "A4", "A#4", "A4", "G4", "F4", "G4", "F4", "E4", "D4", "E4"), 0.098, 0.72, -0.1)
    ornament(gtr, lead, T(11, 3.2), "C#4", 0.75 * q, 0.66, "turn", HIJAZ)
    strum(gtr, d["guitar"], T(12), ("A2", "E3", "A3", "C#4", "E4", "A4"), 0.62, each=0.1, dur=3.6, release=1.2)
    gtr.play(lead, T(12, 2), "E4", 0.5 * q, 0.5, release=0.3)
    gtr.play(lead, T(12, 2.5), "C#4", 0.5 * q, 0.48, release=0.3)
    gtr.play(lead, T(12, 3), "A3", 2.2, 0.54, release=1.0)
    # Drone and frame drum. The drum is a slow walk: low, light, low, light.
    for b0, bars, v in ((2, 2, 0.4), (4, 4, 0.5), (8, 2, 0.6), (10, 3, 0.5)):
        long = starts[min(b0 + bars, 13)] - starts[b0]
        low = {4: (("D3", 1), ("C3", 1), ("A#2", 1), ("A2", 1)), 10: (("D3", 0.5), ("C3", 0.5), ("A#2", 1), ("A2", 1))}.get(b0, (("A2", bars),))
        at = 0.0
        for n, k in low:
            size = long * k / bars
            hall.cello.play(d["drone"], 0.25 + starts[b0] + at, n, size, v, end=v + 0.06, attack=0.35, release=0.5)
            hall.bass.play(d["drone"], 0.25 + starts[b0] + at, m(n) - 12, size, v * 0.9, end=v, attack=0.3, release=0.5)
            at += size
        hall.viola.play(d["drone"], 0.25 + starts[b0], "E4" if b0 in (2, 8) else "A3", long, v * 0.8, end=v, attack=0.8, release=0.8)
    for b in range(2, 13):
        v = 0.42 if b < 4 else 0.62 if b < 10 else 0.7
        for c, low, w in ((0, 1, 0), (1.5, 0, -0.12), (2, 1, -0.1), (3, 0, -0.06), (3.5, 0, -0.2)):
            if b == 12 and c > 0:
                break
            if b < 4 and c not in (0, 2):
                continue
            (hall.frame if low else hall.small).hit(d["drum"] if low else d["skin"], T(b, c), v + w, pan=0 if low else 0.25)
        if b in (4, 6, 8, 10):
            hall.zil.hit(d["zil"], T(b), 0.5)
    wind(d["wind"], 50, 52, 160, 600)
    room = dsp.space(2.6, 53, 200, 5200, early=0.35)
    wood = lambda x: dsp.shelf(dsp.bell(dsp.bell(x, 210, -3, 0.8), 2600, 5, 0.8), 3500, 5)
    x = d.mix({"lead": (0, -0.1, 0.16, wood), "guitar": (-4.5, 0.15, 0.14, wood), "answer": (-8, 0.5, 0.3, None), "second": (-2, 0.3, 0.26, None), "lute": (-5, -0.45, 0.16, None),
               "drone": (-12, 0, 0.2, None), "drum": (-7.5, 0, 0.18, None), "skin": (-10, 0.2, 0.2, None), "zil": (-19, -0.5, 0.4, None), "wind": (-32, 0, 0, None)}, room, "lead")
    return finish(x, 46.8, 0.03, 3.0, 34, 2)


ALMADENA_RIDE = [    # guitar: (round, count of twelve, counts, note, loudness, how)
    (2, 0, 2, "E4", 0.86, "turn"), (2, 2, 1, "F4", 0.76, ""), (2, 3, 2, "E4", 0.84, ""), (2, 5, 1, "D4", 0.72, ""), (2, 6, 2, "C#4", 0.82, "turn"), (2, 8, 1, "D4", 0.8, ""), (2, 9, 1, "E4", 0.74, ""), (2, 10, 2, "C#4", 0.84, ""),
    (3, 0, 2, "D4", 0.84, "turn"), (3, 2, 1, "E4", 0.74, ""), (3, 3, 2, "F4", 0.86, ""), (3, 5, 1, "E4", 0.74, ""), (3, 6, 2, "D4", 0.82, ""), (3, 8, 1, "E4", 0.8, ""), (3, 9, 1, "D4", 0.74, ""), (3, 10, 2, "A#3", 0.84, "slide"),
    (4, 0, 2, "E4", 0.86, ""), (4, 2, 1, "F4", 0.76, ""), (4, 3, 3, "G4", 0.9, "turn"), (4, 6, 2, "A4", 0.92, "slide"), (4, 8, 1, "G4", 0.82, ""), (4, 9, 1, "F4", 0.76, ""), (4, 10, 2, "E4", 0.86, ""),
    (5, 0, 1, "F4", 0.84, ""), (5, 1, 1, "E4", 0.74, ""), (5, 2, 1, "D4", 0.74, ""), (5, 3, 3, "E4", 0.86, "turn"), (5, 6, 1, "C#4", 0.8, ""), (5, 7, 1, "D4", 0.72, ""), (5, 8, 1, "C#4", 0.8, ""), (5, 9, 1, "A#3", 0.74, ""), (5, 10, 2, "A3", 0.86, "")]
ALMADENA_SEQUENCE = [  # dulcimer and lute: one shape that steps down round by round
    (7, 0, 2, "A5", 0.84), (7, 2, 1, "A#5", 0.7), (7, 3, 1, "A5", 0.8), (7, 4, 1, "G5", 0.7), (7, 5, 1, "F5", 0.7), (7, 6, 2, "A5", 0.82), (7, 8, 1, "G5", 0.78), (7, 9, 1, "F5", 0.7), (7, 10, 2, "E5", 0.82),
    (8, 0, 2, "G5", 0.84), (8, 2, 1, "A5", 0.7), (8, 3, 1, "G5", 0.8), (8, 4, 1, "F5", 0.7), (8, 5, 1, "E5", 0.7), (8, 6, 2, "G5", 0.82), (8, 8, 1, "F5", 0.78), (8, 9, 1, "E5", 0.7), (8, 10, 2, "D5", 0.82),
    (9, 0, 2, "F5", 0.84), (9, 2, 1, "G5", 0.7), (9, 3, 1, "F5", 0.8), (9, 4, 1, "E5", 0.7), (9, 5, 1, "D5", 0.7), (9, 6, 2, "F5", 0.82), (9, 8, 1, "E5", 0.78), (9, 9, 1, "D5", 0.7), (9, 10, 2, "C#5", 0.82),
    (10, 0, 1, "E5", 0.82), (10, 1, 1, "F5", 0.7), (10, 2, 1, "E5", 0.7), (10, 3, 1, "D5", 0.78), (10, 4, 1, "E5", 0.7), (10, 5, 1, "D5", 0.7), (10, 6, 2, "C#5", 0.82), (10, 8, 1, "A#4", 0.76), (10, 9, 1, "C#5", 0.72), (10, 10, 2, "A4", 0.84)]


def almadena_travel(hall):
    """Rounds of twelve quick counts, 2.4 seconds each, 17 of them, stressed on 1, 4, 7, 9 and 11 as in flamenco, while the
    skin drum walks through them in two broad sixes as a Persian dance does. Guitar, then dulcimer and lute, then all."""
    e, d, rng = 0.202, Stage(50), np.random.default_rng(55)
    T = lambda r, c=0.0: 0.3 + (r * 12 + c) * e + rng.normal(0, 0.0045)
    A, B, C, D = ("A2", "E3", "A3", "C#4", "E4"), ("A#2", "F3", "A#3", "D4", "F4"), ("C3", "G3", "C4", "E4", "G4"), ("D3", "A3", "D4", "F4", "A4")
    turn = ((0, A), (3, B), (6, C), (8, B), (10, A))
    stay = lambda ch, last=None: ((0, ch), (3, ch), (6, ch), (8, last or ch), (10, last or ch))
    plan = {0: turn, 1: turn, 2: stay(A), 3: stay(B), 4: stay(C), 5: ((0, B), (3, A), (6, A), (8, B), (10, A)), 6: turn, 7: stay(D), 8: stay(C), 9: stay(B, A), 10: stay(A), 11: turn,
            12: stay(A), 13: stay(B), 14: stay(C), 15: ((0, B), (3, A), (6, A), (8, B), (10, A))}
    gtr = hall.nylon
    for r, chords in plan.items():
        full = r >= 12
        hard = 0.56 if r == 0 else 0.66 if r == 1 else 0.86 if full or r in (6, 11) else 0.64
        for i, (c, ch) in enumerate(chords):
            # The hand opens finger by finger into the stressed counts, and brushes back up between them.
            if full or r in (1, 6, 11):
                for k in range(3):
                    strum(gtr, d["guitar"], T(r, c) - 0.055 * (3 - k), ch[2:], hard * (0.5 + 0.09 * k), each=0.004, dur=0.05, release=0.03)
            strum(gtr, d["guitar"], T(r, c), ch, hard, each=0.007, dur=0.9 * e * (2 if c != 0 else 2.6), release=0.08)
            if r not in (0, 7, 8, 9):
                strum(gtr, d["guitar"], T(r, c + 1.5), ch[2:], hard * 0.66, each=0.006, dur=0.4 * e, down=False, release=0.06)
        root = chords[0][1][0]
        if r:
            hall.pizz.play(d["bass"], T(r), root, 2.7 * e, 0.68, release=0.1)
            hall.pizz.play(d["bass"], T(r, 6), chords[2][1][1], 1.8 * e, 0.6, release=0.1)
            hall.pizz.play(d["bass"], T(r, 10), chords[4][1][0], 1.8 * e, 0.62, release=0.1)
        # Skins. dum on 1, 5 and 7, bright strokes on the stresses, a whisper between.
        lift = 0.1 if full else 0
        for c, v in ((0, 0.7), (4, 0.5), (6, 0.62)):
            if r or c == 0:
                hall.dum.hit(d["dum"], T(r, c), v + lift)
        if r:
            hall.frame.hit(d["drum"], T(r), 0.62 + lift)
            hall.frame.hit(d["drum"], T(r, 6), 0.5 + lift)
            for c in (3, 8, 10):
                hall.slap.hit(d["tak"], T(r, c), 0.62 + lift, pan=0.3)
            for c in (1, 2, 5, 7, 9, 11):
                hall.tak.hit(d["tak"], T(r, c), 0.36 + 0.08 * (c in (2, 5, 11)) + lift, pan=0.3)
            if full or r in (6, 10):
                for c in (1.5, 2.5, 4.5, 7.5, 9.5, 11.5):
                    hall.tak.hit(d["tak"], T(r, c), 0.27 + lift, pan=0.35)
        # Two people clap: one on the stresses, one in between them.
        for c in (0, 3, 6, 8, 10):
            hall.clap.hit(d["claps"], T(r, c), (0.5 if r == 0 else 0.68) + lift, pan=-0.45)
        if r in (1, 6, 11) or full:
            for c in (1.5, 2.5, 4.5, 5.5, 7, 9, 11):
                hall.clap.hit(d["claps"], T(r, c), 0.42 + lift, pan=0.5)
        if r >= 2:
            for c in range(12):
                hall.tamb.hit(d["tamb"], T(r, c), 0.5 if c in (0, 6) else 0.22 + 0.1 * (c in (3, 8, 10)))
        if full or r in (6, 11):
            for k in range(5):
                hall.castanet.hit(d["castanet"], T(r, 10) + 0.062 * k, 0.42 + 0.07 * k, pan=0.55)
            hall.castanet.hit(d["castanet"], T(r, 3), 0.7, pan=0.55)
            hall.castanet.hit(d["castanet"], T(r, 8), 0.7, pan=0.55)

    def sing(shift, up=0, bus="lead"):
        for r, c, n, p, v, how in ALMADENA_RIDE:
            p = m(p) + up
            if how:
                ornament(gtr, d[bus], T(r + shift, c), p, n * e, v, how, HIJAZ)
            else:
                gtr.play(d[bus], T(r + shift, c), p, n * e, v, release=0.1)

    sing(0)
    for r, up in ((6, 0), (11, 0)):      # two breaks: the guitar runs over the claps
        steps = ("A3", "A#3", "C#4", "D4", "E4", "F4", "G4", "F4", "E4", "F4", "G4", "A4", "A#4", "A4", "G4", "F4", "G4", "A4", "A#4", "C#5", "D5", "C#5", "A#4", "C#5") if r == 6 else \
                ("E5", "F5", "E5", "D5", "C#5", "D5", "C#5", "A#4", "A4", "A#4", "A4", "G4", "F4", "G4", "F4", "E4", "F4", "G4", "A4", "A#4", "C#5", "D5", "E5", "G5")
        fall(hall, d["lead"], T(r), steps, e / 2, 0.76, 0.14)
    for r, c, n, p, v in ALMADENA_SEQUENCE:
        hammered(hall, d["second"], T(r, c), p, n * e, v, rng, roll=e / 2 if n >= 2 else 9)
        if n >= 2:
            hammered(hall, d["second"], T(r, c + 1), p, 0.2, v * 0.7, rng)
        for det in (-0.04, 0.04):
            gtr.play(d["lute"], T(r, c) + 0.005 * (det > 0), m(p) - 24, n * e * 0.95, v, det=det, lean=4, release=0.08, bend=[(0, -1.0), (0.03, -1.0), (0.09, 0), (9, 0)] if n >= 2 else None)
    # All together: the guitar tune with the dulcimer an octave over it and bowed strings that climb behind.
    sing(10)
    sing(10, 12, "answer")
    for r, c, n, p, v, how in ALMADENA_RIDE:
        hammered(hall, d["second"], T(r + 10, c), m(p) + 12, n * e, v * 0.9, rng, roll=e / 2 if n >= 2 else 9)
    for r, ns in ((7, ("D3", "A3")), (8, ("C3", "G3")), (9, ("A#2", "F3")), (10, ("A2", "E3")), (12, ("A2", "E4", "C#5")), (13, ("A#2", "F4", "D5")), (14, ("C3", "G4", "E5")), (15, ("A2", "E4", "E5"))):
        for n in ns:
            (hall.cello if m(n) < 58 else hall.viola if m(n) < 68 else hall.violins).play(d["strings"], T(r), n, 11.6 * e, 0.5 if r < 12 else 0.62, end=0.7, attack=0.12, release=0.2)
    # The stop: three strokes and an open string that rings away.
    for c, v in ((0, 0.9), (3, 0.62)):
        strum(gtr, d["guitar"], T(16, c), A + ("A4",), v, each=0.011 if c == 0 else 0.06, dur=0.45 if c == 0 else 2.4, release=0.12 if c == 0 else 0.8)
        hall.pizz.play(d["bass"], T(16, c), "A2", 0.5 if c == 0 else 2.0, v * 0.8, release=0.5)
        hall.frame.hit(d["drum"], T(16, c), v * 0.85)
        hall.dum.hit(d["dum"], T(16, c), v * 0.8)
    hall.clap.hit(d["claps"], T(16), 0.85, pan=-0.45)
    hall.clap.hit(d["claps"], T(16) + 0.012, 0.8, pan=0.5)
    for i, n in enumerate(("E4", "C#4", "A#3")):
        gtr.play(d["lead"], T(16, 6 + i), n, 0.9 * e, 0.6 - 0.04 * i, release=0.1)
    gtr.play(d["lead"], T(16, 9), "A3", 1.6, 0.58, release=0.9, vib=(5, 0.1, 0.8))
    hall.zil.hit(d["zil"], T(12), 0.8)
    hall.zil.hit(d["zil"], T(16, 3), 0.5)
    room = dsp.space(1.7, 56, 200, 5600, early=0.4)
    wood = lambda x: dsp.shelf(dsp.bell(dsp.bell(x, 210, -4, 0.8), 2600, 5, 0.8), 3500, 6)
    x = d.mix({"lead": (0, -0.05, 0.12, wood), "guitar": (-5, 0.3, 0.1, wood), "second": (-2, 0.35, 0.16, None), "answer": (-4.5, 0.15, 0.14, wood), "lute": (-3.5, -0.4, 0.1, None), "bass": (-8, 0, 0.03, None),
               "dum": (-7, 0, 0.08, None), "drum": (-9.5, 0, 0.1, None), "tak": (-9.5, 0.2, 0.1, None), "claps": (-8, 0, 0.16, None), "tamb": (-18, -0.3, 0.1, None),
               "castanet": (-16, 0.4, 0.16, None), "strings": (-9.5, -0.2, 0.2, None), "zil": (-18, -0.5, 0.3, None)}, room, "lead")
    return finish(x, 43.4, 0.03, 2.6, 38, 4)


# --- Morivik ---------------------------------------------------------------------------------------------
# Great drums in front, wooden flute, harp, fiddle and the drones of a bagpipe. The tunes are in the manner of a slow air
# and a reel, with a bright third under a flat seventh, the scale of the pipes. What Eric asked for beyond the Celtic is heard in two things only, the
# size of the drums and the breath in the flute. There is no voice, no chant and no steady even drum beat.

MORIVIK_CALM = [     # flute, a slow air in G with only G, A, B, C, D, E: (bar of 3, beat, beats, note, loudness, cut)
    (2, 0, 1.5, "D5", 0.72, 0), (2, 1.5, 0.5, "E5", 0.7, 0), (2, 2, 1, "B4", 0.72, 1), (3, 0, 2.3, "A4", 0.78, 0), (4, 0, 0.5, "A4", 0.64, 0), (4, 0.5, 1, "C5", 0.74, 1), (4, 1.5, 0.5, "B4", 0.68, 0), (4, 2, 1, "G4", 0.7, 0), (5, 0, 2.3, "A4", 0.76, 1),
    (6, 0, 1.5, "D5", 0.76, 1), (6, 1.5, 0.5, "E5", 0.74, 0), (6, 2, 1, "G5", 0.86, 0), (7, 0, 1.6, "E5", 0.84, 1), (7, 1.6, 1.0, "D5", 0.74, 0), (8, 0, 1, "B4", 0.74, 1), (8, 1, 0.5, "A4", 0.68, 0), (8, 1.5, 0.5, "C5", 0.72, 0), (8, 2, 1, "A4", 0.7, 0), (9, 0, 2.3, "G4", 0.76, 0)]
MORIVIK_FIDDLE = [   # fiddle takes the tune higher, the flute holds long notes over it
    (10, 0, 1, "G4", 0.7, 0), (10, 1, 0.5, "E4", 0.64, 0), (10, 1.5, 0.5, "G4", 0.68, 0), (10, 2, 1, "A4", 0.74, 1), (11, 0, 1.5, "B4", 0.82, 0), (11, 1.5, 0.5, "A4", 0.72, 0), (11, 2, 1, "G4", 0.74, 1),
    (12, 0, 1, "E4", 0.76, 0), (12, 1, 0.5, "C5", 0.8, 0), (12, 1.5, 0.5, "B4", 0.76, 0), (12, 2, 1, "A4", 0.74, 1), (13, 0, 3.4, "G4", 0.74, 0)]


def pipes(hall, bus, t0, t1, notes, vel, swell=0.0):
    """The drones of a bagpipe, held as long as needed: the recording laid end over end, so that no join is heard."""
    for n in notes:
        size = 1.5 if m(n) < 50 else 5.0
        t = t0
        while t < t1:
            d = min(size, t1 - t)
            v = vel + swell * (t - t0) / (t1 - t0)
            hall.drone.play(bus, t, n, d, v, attack=0.5, release=0.5, start=0.15)
            t += size


def cut(player, bus, t, note, dur, vel, grace, **kw):
    """A note with the short higher note before it that pipers and flute players use to mark a beat."""
    if grace:
        up = next(s for s in (2, 3, 4) if (m(note) + s) % 12 in (0, 2, 4, 7, 9, 11, 1))
        player.play(bus, t, m(note) + up, 0.045, vel * 0.8, release=0.02, attack=0.008)
        t, dur = t + 0.045, dur - 0.045
    player.play(bus, t, note, dur, vel, **kw)


def ruff(hall, bus, t, n, each, v0, v1, who="sticks", pan=0.0):
    """Quick strokes that run up to the stroke at t."""
    for i in range(n):
        getattr(hall, who).hit(bus, t - (n - i) * each, v0 + (v1 - v0) * i / max(1, n - 1), pan=pan * (-1) ** i)


def hide(x):
    """Great drums that a small speaker can still show: the skin is driven until it has overtones."""
    y = np.tanh(2.2 * x / max(1e-9, np.percentile(np.abs(x), 99.8))) * 0.3
    return dsp.bell(dsp.bell(y, 1000, 9, 0.6), 62, 2, 0.8)


def morivik_calm(hall):
    """G with six notes in the tune and an F in the harp, 63 beats a minute in threes, 15 bars. One great stroke opens each bar, with a run of sticks into it
    now and then, never at the same place twice in a row."""
    q, d, rng = 60 / 63, Stage(50), np.random.default_rng(71)
    T = lambda b, c=0.0: 0.3 + (b * 3 + c) * q + rng.normal(0, 0.009)
    chords = [("G2", "D3", "G3", "B3"), ("F2", "C3", "F3", "A3"), ("G2", "D3", "G3", "B3"), ("F2", "C3", "F3", "A3"), ("C3", "G3", "C4", "E4"), ("D3", "A3", "D4", "E4"), ("G2", "D3", "B3", "D4"),
              ("C3", "G3", "C4", "E4"), ("A2", "E3", "A3", "C4"), ("G2", "D3", "G3", "B3"), ("C3", "G3", "C4", "E4"), ("G2", "D3", "G3", "B3"), ("A2", "E3", "A3", "C4"), ("G2", "D3", "G3", "B3"), ("G2", "D3", "G3", "D4")]
    pipes(hall, d["pipes"], 0.1, T(14, 1.5), ("G2", "G3"), 0.56, 0.14)
    pipes(hall, d["pipes"], T(6), T(13, 2), ("D3",), 0.42, 0.1)
    for b, (lo, f, o, t) in enumerate(chords):
        v = 0.5 if b < 2 else 0.62 if b < 6 else 0.7
        walk = (lo, f, o, t, m(o) + 12, t) if b % 2 or b == 0 else (lo, f, o, m(f) + 12, t, o)
        for i, n in enumerate(walk if b < 13 else (lo, f, o, t, m(o) + 12, m(t) + 12)):
            hall.harp.play(d["harp"], T(b, i / 2) if b < 13 else T(b) + 0.11 * i, n, 2.4, v - 0.03 * (i % 2) - 0.1 * (b == 14), release=0.8)
        if b >= 2 and b < 14:
            hall.cello.play(d["low"], T(b), lo, 2.9 * q, 0.45 if b < 6 else 0.58, end=0.55, attack=0.2, release=0.5)
        if b >= 6 and b < 14:
            hall.viola.play(d["low"], T(b), t, 2.9 * q, 0.42, end=0.5, attack=0.3, release=0.5)
    # The drums. Each bar has its own answer to the great stroke.
    grow = [0.56, 0.62, 0.66, 0.66, 0.68, 0.7, 0.74, 0.76, 0.74, 0.76, 0.86, 0.9, 0.88, 0.84, 0.5]
    after = {0: (), 1: ((2.25, 0.7), (2.5, 0.8)), 2: ((1.75, 0.6),), 3: ((2, 0.62), (2.67, 0.72)), 4: ((1.5, 0.66),), 5: ((1.5, 0.55), (2.25, 0.7), (2.5, 0.78), (2.75, 0.84)), 6: ((1.67, 0.62),), 7: ((2, 0.66),),
             8: ((1.25, 0.55), (2.5, 0.75)), 9: ((1, 0.55), (1.5, 0.62), (2, 0.7), (2.25, 0.74), (2.5, 0.8), (2.75, 0.86)), 10: ((1.75, 0.7),), 11: ((1.5, 0.7), (2.5, 0.78)), 12: ((1, 0.62), (2, 0.74), (2.67, 0.8)), 13: ((1.5, 0.5),), 14: ()}
    for b, v in enumerate(grow):
        hall.big.hit(d["deep"], T(b), v)
        hall.giant.hit(d["drum"], T(b), v)
        hall.giant.hit(d["drum"], T(b) + 0.021, v * 0.8, pan=0.3)
        for c, w in after[b]:
            hall.giant.hit(d["drum"], T(b, c), v * w, pan=-0.3 if c < 2 else 0.35)
        if b in (2, 6, 8, 10, 13):
            ruff(hall, d["sticks"], T(b), 5 if b != 10 else 11, 0.088, 0.3, 0.62, pan=0.35)
        if b >= 4 and b < 14:
            for c in ((0.5, 1.33) if b % 2 else (1, 2.33)):
                hall.hand.hit(d["hand"], T(b, c), 0.42, pan=0.4)
    for b, c, n, p, v, g in MORIVIK_CALM:
        long = n > 1.4
        cut(hall.flute, d["lead"], T(b, c), p, n * q * 0.98, v, g, end=v * 0.8 if long else None, attack=0.03, release=0.14, vib=(4.7, 0.13, 0.9) if long else None,
            bend=None if g else [(0, -0.5), (0.06, 0), (9, 0)])
    for b, c, n, p, v in ((10, 0, 2.8, "E5", 0.66), (11, 0, 1.8, "D5", 0.66), (11, 2, 0.9, "E5", 0.66), (12, 0, 1.4, "G5", 0.74), (12, 1.5, 1.4, "E5", 0.68), (13, 0, 2.8, "D5", 0.62)):
        hall.flute.play(d["lead"], T(b, c), p, n * q, v, end=v * 0.8, attack=0.05, release=0.25, vib=(4.7, 0.13, 0.9))
    for b, c, n, p, v, g in MORIVIK_FIDDLE:
        cut(hall.fiddle, d["second"], T(b, c), p, n * q, v, g, end=v * (0.45 if b == 13 else 0.95), attack=0.05, release=0.16 if b < 13 else 0.7)
    for b, n in ((6, "D4"), (7, "C4"), (8, "C4"), (9, "B3")):       # before that it hums a low second part
        hall.fiddle.play(d["hum"], T(b), n, 2.9 * q, 0.5, end=0.56, attack=0.25, release=0.35)
    wind(d["wind"], 50, 72, 200, 800)
    room = dsp.space(3.2, 73, 150, 4300, early=0.25)
    reed = lambda x: dsp.shelf(breathy(x, 74, 0.45), 2500, 2)
    x = d.mix({"lead": (0, 0.05, 0.3, reed), "second": (-1.5, -0.3, 0.26, None), "hum": (-9, -0.4, 0.25, None), "harp": (-6.5, -0.35, 0.2, None), "drum": (-1.5, 0, 0.22, hide), "deep": (-9, 0, 0.1, None),
               "sticks": (-8, 0.1, 0.22, hide), "hand": (-12, 0.3, 0.2, None), "pipes": (-10, 0.1, 0.1, None), "low": (-10, 0.25, 0.2, None), "wind": (-26, 0, 0, None)}, room, "lead")
    return finish(x, 45.2, 0.08, 3.0, 32, 3)


MORIVIK_SONG = [     # flute over the drums, in A with only A, B, C sharp, D, E, G: (bar of 4, beat, beats, note, loudness, cut)
    (0, 2, 1.9, "E5", 0.62, 0), (1, 0, 0.5, "D5", 0.62, 1), (1, 0.5, 0.5, "C#5", 0.6, 0), (1, 1, 1.7, "A4", 0.64, 0),
    (3, 0, 1.5, "A4", 0.76, 1), (3, 1.5, 0.5, "B4", 0.7, 0), (3, 2, 0.5, "C#5", 0.74, 0), (3, 2.5, 1.5, "E5", 0.84, 0), (4, 0, 0.5, "D5", 0.76, 1), (4, 0.5, 0.5, "C#5", 0.72, 0), (4, 1, 1, "B4", 0.74, 0), (4, 2, 1.8, "A4", 0.78, 1),
    (5, 0, 1.5, "B4", 0.78, 0), (5, 1.5, 0.5, "D5", 0.74, 0), (5, 2, 1.5, "G5", 0.88, 0), (5, 3.5, 0.5, "E5", 0.78, 0), (6, 0, 0.5, "D5", 0.76, 1), (6, 0.5, 0.5, "C#5", 0.72, 0), (6, 1, 0.5, "B4", 0.72, 0), (6, 1.5, 2.2, "A4", 0.8, 0),
    (7, 0, 1.5, "C#5", 0.8, 1), (7, 1.5, 0.5, "E5", 0.78, 0), (7, 2, 1.9, "A5", 0.92, 0), (8, 0, 0.5, "G5", 0.84, 1), (8, 0.5, 0.5, "E5", 0.78, 0), (8, 1, 1, "D5", 0.78, 0), (8, 2, 1.8, "E5", 0.84, 1),
    (9, 0, 1, "G5", 0.86, 1), (9, 1, 0.5, "E5", 0.78, 0), (9, 1.5, 0.5, "D5", 0.76, 0), (9, 2, 1, "B4", 0.76, 1), (9, 3, 1, "D5", 0.78, 0), (10, 0, 0.5, "C#5", 0.78, 0), (10, 0.5, 0.5, "B4", 0.74, 0), (10, 1, 2.6, "A4", 0.82, 1)]
# The reel, sixteen quick notes to a bar. A number after a note is its length in sixteenths, a dash marks a cut.
MORIVIK_REEL = ("A4-2 E5 A4 C#5 E5 A5-2 G5 E5 D5 E5 C#5 A4 B4 C#5", "D5-2 B4 D5 G4 B4 D5 B4 G5-2 E5 D5 B4 G4 A4 B4",
                "C#5 B4 A4 C#5 E5 A4 C#5 E5 A5 B5 A5 G5 E5 D5 C#5 B4", "D5 B4 G4 B4 D5 G5 E5 D5 C#5 A4 B4 G4 A4-4",
                "A5-2 E5 A5 C#5 E5 A5 B5 G5-2 E5 G5 D5 E5 C#5 A4", "B4 D5 G5 D5 B5 G5 D5 B4 A4 B4 D5 E5 G5 E5 D5 B4",
                "C#5 E5 A5 E5 C#5 A4 E4 A4 C#5 E5 A5 B5 A5-2 G5 E5", "D5 G5 E5 D5 B4 D5 A4 B4 C#5 A4 E4 G4 A4-4")


def reel(bars):
    """(bar, sixteenth, length, note, cut) of every note, and a check that each bar is full."""
    out = []
    for b, bar in enumerate(bars):
        at = 0
        for w in bar.split():
            k = re.fullmatch(r"([A-G]#?\d)(-?)(\d?)", w)
            n = int(k[3] or 1)
            out.append((b, at, n, k[1], bool(k[2]) and n < 4))
            at += n
        assert at == 16, (b, at)
    return out


def morivik_travel(hall):
    """A with a flat seventh and no F, 112 beats a minute in fours, 19 bars. The great drums lean on 1, on the half after 2
    and on 4, then on other places in the next bar. Flute alone over them, then a reel on the fiddle that the flute joins."""
    q, d, rng = 60 / 112, Stage(50), np.random.default_rng(75)
    s16 = q / 4
    T = lambda b, c=0.0: 0.3 + (b * 4 + c) * q + rng.normal(0, 0.005)
    roots = "A A A A A G A A A G A A G A G A G A G".split()       # one to a bar; the last bars of each part turn halfway
    half = {10: "A", 14: "A", 18: "A", 8: "G"}
    tones = {"A": ("A2", "E3", "A3", "C#4", "E4"), "G": ("G2", "D3", "G3", "B3", "D4")}
    pipes(hall, d["pipes"], 0.1, T(18, 3.8), ("A2", "A3"), 0.55, 0.15)
    pipes(hall, d["pipes"], T(7), T(18, 3.8), ("E3",), 0.45, 0.15)
    for b, r in enumerate(roots):
        full = b >= 11
        lift = 0 if b < 3 else 0.06 if b < 11 else 0.14
        ch = [tones[r], tones[half.get(b, r)]]
        # Great drums: two shapes that alternate, a third one every fourth bar.
        shape = ((0, 1.0), (1.5, 0.8), (3, 0.86)) if b % 4 in (0, 2) else ((0, 0.96), (0.75, 0.62), (2, 0.84), (3.5, 0.74)) if b % 4 == 1 else ((0, 1.0), (1.5, 0.78), (2.5, 0.8), (3, 0.72), (3.25, 0.76), (3.5, 0.82), (3.75, 0.88))
        base = 0.56 + 0.06 * b if b < 3 else 0.72
        for c, w in shape:
            hall.giant.hit(d["drum"], T(b, c), (base + lift) * w, pan=-0.12)
            hall.giant.hit(d["drum"], T(b, c) + 0.016, (base + lift) * w * 0.8, pan=0.4)
            if w > 0.79:
                hall.thump.hit(d["deep"], T(b, c), (base + lift) * w)
        # Small frame drum, played with both ends of a stick: a rolling row of sixteenths, leaning off the beat.
        if b >= 1:
            for i in range(16):
                lean = {0: 0.62, 3: 0.56, 6: 0.6, 8: 0.5, 10: 0.52, 11: 0.4, 14: 0.6}.get(i, 0.27)
                if b < 3 and lean < 0.5:
                    continue
                (hall.hand if lean > 0.45 else hall.small).hit(d["roll"], T(b, i / 4), lean + lift, pan=0.35)
        if b in (3, 7, 11, 15):
            ruff(hall, d["sticks"], T(b), 7, s16 / 1.5, 0.34, 0.74, pan=0.3)
        # Harp: chords broken in groups of three over the four beats.
        for i in range(8):
            c4 = ch[i // 4]
            hall.harp.play(d["harp"], T(b, i / 2), m(c4[(0, 2, 4, 1, 3, 4, 2, 3)[i]]) + (12 if i % 3 == 2 else 0), 0.9, 0.56 + lift + (0.1 if i in (0, 3, 6) else 0), release=0.4)
        if b >= 3:
            for k in (0, 1):
                hall.cello.play(d["low"], T(b, 2 * k), ch[k][0], 1.95 * q, 0.62 + lift, end=0.66, attack=0.03, release=0.12)
                hall.pizz.play(d["bass"], T(b, 2 * k), ch[k][0], 1.4 * q, 0.62 + lift, release=0.15)
    for b, c, n, p, v, g in MORIVIK_SONG:
        cut(hall.flute, d["lead"], T(b, c), p, n * q * 0.96, v, g, end=v * 0.86 if n > 1.2 else None, attack=0.02, release=0.09, vib=(5, 0.13, 0.6) if n > 1.2 else None, bend=None if g else [(0, -0.4), (0.045, 0), (9, 0)])
    # A second fiddle line, low and slow, under the last half of the flute tune.
    for b, c, n, p in ((7, 0, 3.9, "E4"), (8, 0, 3.9, "D4"), (9, 0, 3.9, "D4"), (10, 0, 2.5, "C#4")):
        hall.fiddle.play(d["hum"], T(b, c), p, n * q, 0.56, end=0.66, attack=0.12, release=0.2)
    for b, at, n, p, g in reel(MORIVIK_REEL):
        t = T(b + 11, at / 4)
        v = 0.84 if at in (0, 6, 8, 14) else 0.68 if at % 2 == 0 else 0.6
        cut(hall.fiddle, d["lead2"], t, p, n * s16 * 0.8, v, g, end=v * 0.66, attack=0.006, release=0.022, start=0.05)     # the bow leaves each note, or the row would smear
        if at % 8 == 0 and p[0] in "AE":            # the open string next to it sounds along
            hall.fiddle.play(d["lead2"], t, "A4" if p != "A4" else "E4", 1.6 * s16, 0.45, attack=0.012, release=0.05, start=0.05)
        if b >= 4:
            cut(hall.whistlepipe, d["second"], t, p, n * s16 * 0.78, v - 0.06, g, end=(v - 0.06) * 0.7, attack=0.006, release=0.022, start=0.05)
        elif at in (0, 6, 8, 14):                   # at first the flute only marks the stresses
            hall.flute.play(d["second"], t, p, 1.8 * s16, 0.66, attack=0.012, release=0.06, start=0.03)
    # The great stroke at the end, a harp that falls through it, and the drones going down.
    end = 0.3 + 19 * 4 * q
    hall.big.hit(d["deep"], end, 0.95)
    for k in range(3):
        hall.giant.hit(d["drum"], end + 0.018 * k, 0.95 - 0.1 * k, pan=-0.4 + 0.4 * k)
    for i, n in enumerate(("A5", "E5", "C#5", "B4", "A4", "E4", "C#4", "A3", "E3", "A2")):
        hall.harp.play(d["harp"], end + 0.07 * i, n, 2.2, 0.7 - 0.025 * i, release=0.8)
    hall.fiddle.play(d["lead2"], end, "A4", 1.2, 0.7, end=0.3, attack=0.012, release=0.7)
    hall.cello.play(d["low"], end, "A2", 1.6, 0.7, end=0.3, attack=0.02, release=1.0)
    hall.drone.play(d["pipes"], end - 0.1, "A3", 0.5, 0.5, end=0.35, attack=0.2, release=1.0)
    room = dsp.space(2.0, 76, 170, 4800, early=0.3)
    reed = lambda x: dsp.shelf(breathy(x, 77, 0.36), 2500, 2)
    x = d.mix({"lead": (0, 0.05, 0.22, reed), "lead2": (0, -0.2, 0.14, None), "second": (-3.5, 0.25, 0.16, reed), "hum": (-8, -0.4, 0.2, None), "harp": (-6.5, -0.45, 0.12, None),
               "drum": (0, 0, 0.14, hide), "deep": (-9, 0, 0.06, None), "roll": (-8.5, 0.2, 0.1, None), "sticks": (-7, 0, 0.16, hide), "pipes": (-9.5, 0.1, 0.06, None),
               "low": (-10, 0.25, 0.1, None), "bass": (-9, 0, 0.03, None)}, room, "lead")
    return finish(x, 44.3, 0.05, 3.0, 36, 4)


SCORE = "Original score written in scripts/audio/lands.py"
MIXED = "single notes from the libraries brought in tune, shaped, mixed and given an echo"
DID = {
    "music.tallas.calm": f"{SCORE}; {MIXED}. The whistle, the wordless choir, the wind and the guitar's trembling amplifier and spring are made in code.",
    "music.tallas.travel": f"{SCORE}; {MIXED}. The whistle, the wordless choir, the wind and the guitar's amplifier and spring are made in code.",
    "music.almadena.calm": f"{SCORE}; {MIXED}. The low lute is the guitar played slower and in pairs, the dulcimer a zither struck again and again.",
    "music.almadena.travel": f"{SCORE}; {MIXED}. The low lute is the guitar played slower and in pairs, the dulcimer a zither struck again and again.",
    "music.morivik.calm": f"{SCORE}; {MIXED}. The breath in the flute and the wind are made in code, and the great drums are driven until a small speaker can play them.",
    "music.morivik.travel": f"{SCORE}; {MIXED}. The breath in the flute is made in code, and the great drums are driven until a small speaker can play them.",
}
