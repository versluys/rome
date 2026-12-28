"""Spiral 4, the rest (#406): five pieces of news on the campaign map, in six files. A town stands, a building stands,
the smiths are ready, an elite unit is ready, an envoy waits. The older news (mapmusic.py) is a tune or a call.
These are small scenes made of recordings: things a man would hear if he stood there. Only the elite has an
instrument in it, one low horn on one note.

How they are kept apart: the town is slow deep blows and then people; the building is quick dry blows and one heavy
thing put down; the smiths are air, iron and steam; the elite is a wall of shields on the beat and a horn; the envoy
is hooves that slow down, and a small bell.

    python scripts/audio/build.py mapnews --cache <dir>        builds the six files, their license rows and the manifest
    python scripts/audio/build.py mapnews-rows                 writes the rows and the manifest again from the files on disk: no
                                                               network, no sound made. For after a merge.
    python scripts/audio/build.py mapnews-hear --cache <dir>   a speech recognizer listens for words in the town

Everything here is resampled, never stretched, so any ffmpeg with an MP3 writer builds it."""
import numpy as np
from scipy import signal

import dsp
import sources
from battle import Mix, ready, soft, tune
from clash import IDIO, MEM, choke, slices
from dsp import SR
from music import BR, V, Inst

# What the contract on issue #406 asks. As in campaign.py: fewest and most files, shortest and longest in seconds,
# loudness, and the least share of energy from 500 Hz to 4 kHz.
SPEC = {
    "news.town":   {"files": (1, 1), "seconds": (2, 3), "lufs": -21, "phone": 40, "kbps": 112},
    "news.built":  {"files": (2, 2), "seconds": (1, 2), "lufs": -23, "phone": 40, "kbps": 112},
    "news.smiths": {"files": (1, 1), "seconds": (1.5, 2.5), "lufs": -22, "phone": 40, "kbps": 112},
    "news.elite":  {"files": (1, 1), "seconds": (2, 3), "lufs": -21, "phone": 40, "kbps": 112},
    "news.envoy":  {"files": (1, 1), "seconds": (1.5, 2.5), "lufs": -22, "phone": 40, "kbps": 112},
}
LIMIT_MB = 0.35

# Recordings used only here, with their checksums beside them. An agent read each page on Dec 27, 2026, and the build reads
# it again: Creative Commons 0.
RECORDINGS = {
    "pillar": {"id": 154465, "user": 2592491, "by": "lucaslara", "title": "Hammering on Wood_1-2.aif", "made": "a steel hammer on a wooden pillar",
               "sha": "f4d7c3d2676823cd63e4184f8f43fea36ba3e72b8c24feabeca16028d3f43182"},
    "stump": {"id": 386226, "user": 1655965, "by": "ldezem", "title": "Wood - Steel on Wood 1", "made": "a tree stump hit once with a hammer",
              "sha": "82aa3300a05bcf00a21dff6223d4f92b33bd2dab8939a9758517d2dd6a4cab8a"},
    "cheer": {"id": 264377, "user": 1654262, "by": "HowardV", "title": "small crowd cheering", "made": "about twenty people cheering in a small hall, Somerset, for an amateur show",
              "sha": "b966896486d71242e6b4115947776b487c7b8436f0ceefaa1419b9ec83a1d36b"},
    "hammer": {"id": 125531, "user": 2273305, "by": "krissyeliot", "title": "hammering.L.wav", "made": "slow blows of a metal hammer on wood",
               "sha": "b41abc7f2844fa2a9d520b22bb5fef16ef311b69ce4e41c153b550cbf03c2150"},
    "logs": {"id": 734628, "user": 13973196, "by": "Vrymaa", "title": "Wood logs - woodshed", "made": "heavy logs thrown on other logs and on a pallet",
             "sha": "1def96c0fd6d27e142e34d9b9930e4b3380ac577156d8d46856db400c9be0cc9"},
    "batten": {"id": 577455, "user": 4996003, "by": "Manim8 (Richard Edwards)", "title": "Wood Fall 2.wav", "made": "a wooden batten dropped on a driveway",
               "sha": "b88dc7144b9c401ce14adfe56244e6f321d273681e3f8ac2858471dbf0263910"},
    "squeeze": {"id": 522208, "user": 3717585, "by": "fthrll", "title": "BREATHING SQUEEZE ORGAN.wav", "made": "the bellows of a children's accordion, no key pressed",
                "sha": "e460cf014b0b34d8f06cd2c5d41bf907f437f9a53fff01e595fb8e34a98c31f5"},
    "smithy": {"id": 609757, "user": 11576705, "by": "LarsErikErtzgaardRingen", "title": "Blacksmith.wav", "made": "a blacksmith hammering a glowing iron on his anvil",
               "sha": "7f2d6de2b604506f735d872abeee426989b93cf2af648553c8a7b11cdf80bf68"},
    "dip": {"id": 45579, "user": 203042, "by": "burriss", "title": "pan_hiss.wav", "made": "a hot aluminium pan dipped into cold water",
            "sha": "f8d6bfd1681e6429f69e2a3b5f57d57bbe9cdc02a48c33b745685b2384a9c916"},
    "bridle": {"id": 870711, "user": 18412227, "by": "CHallSmith", "title": "Bridle Movement, Foley for Running Horse", "made": "a bridle of metal and leather, moved by hand",
               "sha": "70c4640f0cc8e68d9826e7c4d32bc20c6192a01776eede301fa47530420a38ae"},
    "clomp": {"id": 343165, "user": 6071037, "by": "theatertech455", "title": "Clomping.wav", "made": "a horse running in a straight line and coming to a stop",
              "sha": "5bfe54491e070351204c3b0b6437fc3715d6824805f66520be5941b6daacead3"},
    "snort": {"id": 538697, "user": 11519060, "by": "bruno.auzet", "title": "horse snort.wav", "made": "a horse snorting as it walks, France, 2009",
              "sha": "19512ba41f174fdb9d4ac2febf78bbcee9cfbdace99a186a06b39180c3694407"},
}
sources.FREESOUND.update(RECORDINGS)

# What each cue is made of: recordings by key, then libraries. `build` stops if a cue used anything else, so that the license
# rows can be written again without building.
USES = {
    "news.town": ("pillar", "stump", "cheer", "mooring", "vcsl"),
    "news.built": ("hammer", "logs", "batten"),
    "news.smiths": ("squeeze", "smithy", "dip", "vcsl"),
    "news.elite": ("thud", "gear", "vcsl", "vsco"),
    "news.envoy": ("steps", "clomp", "bridle", "snort", "vcsl"),
}
DID = {
    "news.town": "Two men drive stakes in turn, each blow a little higher as the stake goes in; a mooring rope is drawn tight; a small crowd, lowered and cut into pieces of a third to half a second, shuffled and laid seven deep, swells and dies away.",
    "news.built": "The last blows of a hammer on wood, then a heavy beam put down, made of a thrown log and a dropped batten, and settling.",
    "news.smiths": "One breath of an accordion's bellows, shaped; blows on a glowing iron with a struck anvil under them; the hiss of a hot pan dipped in water, its highest part taken down.",
    "news.elite": "Ten shields struck together three times on an even beat, each made of a wooden thud, a box, a rim and a brake drum, with a little shaken gear; then one low horn on one note, played by a horn, a trombone and a tuba.",
    "news.envoy": "Single steps from two recordings of horses, laid out as one horse that comes near, slows and stops; a bridle, a short snort, and one stroke on a small Nepalese hand bell.",
}


class Hands:
    """Cuts single sounds out of the recordings."""

    def __init__(self, src):
        self.src, self.mem = src, {}

    def __call__(self, key, at=0.0, length=None, low=90, channels=1):
        f = self.src.freesound(key)
        if (key, channels) not in self.mem:
            self.mem[key, channels] = dsp.load(f, channels)
        x = self.mem[key, channels]
        a = int(max(0, at - 0.01) * SR)
        return dsp.filt(x[a:a + int((length + 0.01) * SR)] if length else x[a:], "highpass", low)

    def bit(self, key, at, length, out=0.05, low=90):
        return dsp.norm(dsp.fade(self(key, at, length, low), 0.002, out))

    def lib(self, path):
        x = dsp.norm(dsp.load(self.src.lib("vcsl", path)))
        return x[max(0, int(np.argmax(np.abs(x) > 0.05)) - 30):]


def shape(x, points):
    """Draw the loudness by hand: (second, gain) points."""
    t, g = zip(*points)
    g = np.interp(np.arange(len(x)) / SR, t, g)
    return x * (g if x.ndim == 1 else g[:, None])


def finish(b, seconds, room, seed, wet, out):
    """Set a scene out of doors, start it on its first sound and end it by dying away."""
    x = dsp.echo(b, dsp.space(room, seed, 250, 4000, early=0.4), wet)
    x = dsp.filt(x, "highpass", 90)
    return dsp.fade(soft(x, 0.8)[:int(seconds * SR)], 0.001, out)


def people(h, seconds, seed):
    """A few dozen people who are glad. Pieces too short for a word, lowered by 2 to 5 half-steps, each beginning
    where another has not ended, and no two in step."""
    r = np.random.default_rng(seed)
    y = h("cheer", 1.0, 20.0, 180, 2)
    bus = dsp.Bus(seconds + 1)
    for layer in range(7):
        t = -r.uniform(0, 0.4)
        while t < seconds:
            n = int(r.uniform(0.34, 0.5) * SR)
            i = r.integers(0, len(y) - n)
            p = np.stack([tune(y[i:i + n, c], s) for s in (r.uniform(-5, -2),) for c in (0, 1)], 1)
            p = dsp.fade(p, 0.12, 0.12)
            bus.add(p[:, ::-1] if r.random() < 0.5 else p, max(0, t), r.uniform(0.7, 1))
            t += len(p) / SR - 0.14
    return dsp.rms_norm(bus.b[:int(seconds * SR)], 0.1)


def town(h):
    bus = dsp.Bus(4)
    blow = [h.bit("pillar", t, 0.24, 0.12) for t in (0.80, 1.46, 4.65, 0.13)]
    stump = h.bit("stump", 0, 0.3, 0.12)
    earth = choke(h.lib(MEM + "Frame Drum/HDrumL_HitMuted_v3_rr1_Sum.wav"), 0.12)
    for k, t in enumerate((0.0, 0.27, 0.62, 0.89)):       # one near, one farther off, in turn
        far, m = k % 2, Mix(0.6)
        up = 0.9 * (k // 2) + (2.5 if far else 0)               # what still stands of the stake grows shorter, and sounds higher
        m.add(tune(blow[k], -6 + up), 0, 1.0)
        m.add(tune(stump, -5 + up), 0.002, 0.6)
        m.add(earth, 0.003, 0.35)
        bus.add(dsp.far(dsp.bell(m.x, 1100, 4, 0.7), 18 if far else 7, 7), t, 1.0 if not far else 1.3, 0.4 if far else -0.3)
    rope = dsp.fade(dsp.rms_norm(np.clip(h("mooring", 55.5, 0.75, 250), -0.5, 0.5), 0.1), 0.12, 0.25)
    bus.add(tune(rope, -5), 1.05, 1.2, 0.15)
    glad = shape(people(h, 2.3, 61), ((0, 0), (0.3, 0.4), (0.65, 1), (0.95, 0.9), (1.6, 0)))
    bus.add(dsp.filt(glad, "lowpass", 4500, 1), 1.35, 1.9)
    return finish(bus.b, 2.95, 0.6, 61, 0.14, 0.5)


def built(h, i):
    """Blows quick and dry, then the weight of the beam. The first file has three blows and the second two, and another beam."""
    bus = dsp.Bus(3)
    times, at = ((0.0, 0.23, 0.46), 0.86) if i == 0 else ((0.0, 0.29), 0.74)
    for k, t in enumerate(times):
        y = choke(tune(h.bit("hammer", (2.00, 3.46, 6.55, 5.02, 9.44)[k + 3 * i], 0.2, 0.08), (0.5, 1.5, 2.5)[k] - i), 0.16)
        bus.add(y, t, 1.05 + 0.12 * k, -0.2)
    m = Mix(1.6)
    log, drop = ((3.01, 0.5), (0.12, 0.45)) if i == 0 else ((11.17, 0.8), (0.65, 0.7))
    m.add(tune(h.bit("logs", *log, 0.25), (-4, -3)[i]), 0, 1.0)
    m.add(tune(h.bit("batten", *drop, 0.25), (-7, -5)[i]), 0.012, 0.75)
    m.add(tune(h.bit("logs", 10.03, 0.4, 0.2), -5), (0.21, 0.26)[i], 0.3)            # the other end comes to rest
    bus.add(dsp.bell(m.x, 1100, 5, 0.6), at, 1.1, 0.15)
    return finish(bus.b, (1.6, 1.75)[i], 0.45, 71 + i, 0.12, 0.45)


def smiths(h):
    bus = dsp.Bus(4)
    air = dsp.filt(tune(h("squeeze", 9.2, 1.4, 250), 3), "lowpass", 2600, 2)
    air = shape(dsp.rms_norm(air, 0.1), ((0, 0), (0.28, 1), (0.42, 0.9), (0.66, 0)))[:int(0.68 * SR)]
    bus.add(air, 0, 3.2, -0.35)
    ring = [h.lib(IDIO + f"Anvil/Anvil_Hit{k}_v3_rr1_Mid.wav") for k in (2, 3)]
    for k, (t, g) in enumerate(((0.62, 0.9), (0.98, 1.0), (1.22, 0.45))):       # two blows and the small one a smith lets fall after them
        m = Mix(1.2)
        m.add(tune(h.bit("smithy", (9.84, 10.39, 7.47)[k], 0.26, 0.1), (0, 0, 2)[k]), 0, 1.0)
        m.add(choke(tune(ring[k % 2], -9), 0.45), 0, 0.5)
        bus.add(dsp.shelf(m.x, 4500, -5), t, g, 0.1)
    water = dsp.rms_norm(h("dip", 6.62, 1.6, 200), 0.1)
    water = dsp.shelf(dsp.bell(water, 1500, 6, 0.5), 4000, -12)
    bus.add(shape(dsp.rms_norm(water, 0.1), ((0, 0), (0.05, 1), (0.25, 0.75), (0.85, 0))), 1.5, 1.8, 0.3)
    return finish(bus.b, 2.4, 0.4, 81, 0.1, 0.4)


def shields(h, r):
    """One stroke on ten shields. They fall within a thirtieth of a second: drilled men, not a machine."""
    wood = [h("thud"), h.lib(IDIO + "Cajon/Cajon_hit1_f_rr1.wav"), h.lib(IDIO + "Cajon/Cajon_hit1_fff_rr2.wav")]
    rim = [h.lib(MEM + f"Tom 1/TomH_rimS_v4_rr{k}_Mid.wav") for k in (1, 2)]
    iron = [h.lib(IDIO + f"Brake Drum/BrakeDrum{n}_v3_rr1_Mid.wav") for n in ("1_Hammer", "2_Hammer3")]
    b = dsp.Bus(1.2)
    for k in range(10):
        m = Mix(0.8)
        m.add(choke(tune(dsp.norm(wood[k % 3]), r.uniform(-7, -3)), 0.3), 0, 1.0)
        m.add(choke(tune(rim[k % 2], r.uniform(-7, -3)), 0.15), 0.001, 0.8)
        m.add(choke(tune(iron[k % 2], r.uniform(-4, 1)), 0.09), 0.002, 0.35)
        b.add(dsp.far(m.x, 8 + k, 8), abs(r.normal(0, 0.012)), r.uniform(0.8, 1), -0.8 + 1.6 * k / 9)
    return b.b


def elite(h):
    r, bus = np.random.default_rng(91), dsp.Bus(5)
    for k in range(3):
        bus.add(shields(h, r), 0.42 * k, (0.8, 0.85, 1.0)[k])
        shake = dsp.rms_norm(h("gear", 1.0 + 0.7 * k, 0.35, 400), 0.1)
        bus.add(dsp.fade(shake, 0.02, 0.2), 0.42 * k + 0.03, 0.5, 0.3)
    horn = dsp.Bus(5)
    for who, note, pan, g in (("F Horn/sus/", "D3", -0.2, 1.0), ("Tenor Trombone/sus/", "D3", 0.2, 0.6), ("Tuba/sus/", "D2", 0.0, 0.5)):
        Inst(h.src, V, BR + who, pan, g).play(horn, 0.92, note, 1.45, 0.7, end=0.5, release=0.45)
    call = dsp.bell(dsp.filt(horn.b, "highpass", 130), 900, 10, 0.5)              # so that a phone, which has no low notes, still plays it
    call = dsp.shelf(call, 420, -6, high=False)
    call = call * 0.28 * np.abs(bus.b).max() / np.abs(call).max()
    return finish(bus.b + call, 2.8, 1.0, 91, 0.16, 0.7)


def envoy(h):
    r, bus = np.random.default_rng(101), dsp.Bus(4)
    dirt = [choke(y, 0.09) for y in slices(h("steps"), 0.16, 0.24, 0.15)]
    own = lambda y: (y[:SR // 50] ** 2).mean() / (y[-SR // 20:] ** 2).mean()              # how far a step stands over the road behind it
    dirt = sorted(dirt, key=own)[-8:]
    body = [choke(dsp.bell(h.bit("clomp", t, 0.28, 0.12), 1000, 8, 0.6), 0.14) for t in (0.47, 0.82, 1.38)]
    # A trot is two beats, a pair of feet to each. He comes on, breaks into a walk, and stands.
    for k, (t, d) in enumerate(((0.0, 26), (0.19, 22), (0.38, 18), (0.58, 14), (0.80, 11), (1.05, 9), (1.17, 8))):
        for foot in (0, 1):
            m = Mix(0.4)
            m.add(tune(body[(2 * k + foot) % 3], r.uniform(-1, 3)), 0, 1.0)
            m.add(tune(dirt[(2 * k + foot) % len(dirt)], r.uniform(-4, -1)), 0, 0.6)
            y = m.x
            bus.add(dsp.far(y, d, 10), t + foot * (0.018 if k < 4 else 0.05), (1.0 if k < 6 else 0.6) * r.uniform(0.85, 1), -0.6 + 0.09 * k)
    tack = dsp.shelf(dsp.rms_norm(np.clip(h("bridle", 6.9, 0.7, 500), -0.12, 0.12), 0.1), 5000, -9)
    bus.add(dsp.fade(tack, 0.05, 0.35), 0.95, 0.25, 0.05)
    bus.add(dsp.fade(dsp.rms_norm(h("snort", 7.8, 0.5, 200), 0.1), 0.05, 0.25), 1.22, 0.75, 0.0)
    bell = tune(h.lib(IDIO + "Hand Bells, Nepalese/HB_3.wav"), 0)
    bus.add(shape(bell, ((0, 1), (0.25, 0.7), (0.95, 0.2), (1.2, 0))), 1.6, 0.42, 0.3)
    return finish(bus.b, 2.45, 0.5, 101, 0.12, 0.5)


def files(cue):
    n = SPEC[cue]["files"][1]
    return [f"cues/{cue.replace('.', '-')}-{i + 1}.mp3" for i in range(n)]


def credit(cue):
    """The rows of `sources` for the license list, from USES alone."""
    fs = sources.FREESOUND
    rows = [{"source": f"https://freesound.org/s/{fs[k]['id']}/", "title": fs[k]["title"], "author": fs[k]["by"], "license": sources.CC0} for k in USES[cue] if k in fs]
    for k in USES[cue]:
        if k in sources.LIBS:
            L = sources.LIBS[k]
            rows.append({"source": f"https://github.com/{L['repo']}/tree/{L['commit']}", "title": L["name"], "author": L["author"], "license": sources.CC0})
    return rows


def build(src, book, cache):
    """The six files and their rows. No other file is touched."""
    make = {"news.town": lambda h: [town(h)], "news.built": lambda h: [built(h, 0), built(h, 1)], "news.smiths": lambda h: [smiths(h)],
            "news.elite": lambda h: [elite(h)], "news.envoy": lambda h: [envoy(h)]}
    for cue, want in SPEC.items():
        print(cue, flush=True)
        src.credits()
        made = make[cue](Hands(src))
        used, said = {c["source"] for c in src.credits()}, {c["source"] for c in credit(cue)}
        if used != said:
            raise SystemExit(f"{cue} used {used - said} and did not use {said - used}: mend USES in mapnews.py.")
        for x, name in zip(made, files(cue)):
            book.ship(x, name, want["lufs"], credit(cue), DID[cue], kbps=want["kbps"])


def rows(src, book, cache):
    """The license rows again, from the files as they are."""
    for cue in SPEC:
        for name in files(cue):
            book.rows[name] = {"file": name, "sources": credit(cue), "license": book.sum(credit(cue)), "changes": DID[cue], "measured": dsp.measure(book.out / name)}


def hear(src, book, cache):
    import voices
    f = book.out / files("news.town")[0]
    for lang in ("en", "nl", "it", "es", "de", "fr"):
        print(f"  the recognizer, told to expect {lang}, hears in the town: {voices.hear(cache, [(f, lang)])[str(f)]!r}")


def cues(out):
    """For the manifest: the files of each cue that exist."""
    got = {cue: [f for f in files(cue) if (out / f).exists()] for cue in SPEC}
    return {k: v for k, v in got.items() if v}


# --- telling them apart --------------------------------------------------------------------------------

def print_of(path):
    """What one short sound is like, as numbers: the level of 12 bands from 150 Hz to 9 kHz in every twentieth of a second of
    its first 3 seconds, in dB under its loudest, held at -40."""
    x = dsp.load(path)[:3 * SR]
    x = np.pad(x, (0, 3 * SR - len(x)))
    f, _, z = signal.stft(x, SR, nperseg=2205, noverlap=0, boundary=None, padded=False)
    edge = np.geomspace(150, 9000, 13)
    e = np.array([(np.abs(z[(f >= a) & (f < b)]) ** 2).sum(0) for a, b in zip(edge, edge[1:])])
    return np.maximum(10 * np.log10(e / e.max() + 1e-9), -40)


def apart(a, b):
    """Mean difference between two sounds in dB. The second may begin up to 0.15 s sooner or later; the nearest fit counts."""
    return min(float(np.abs(a - np.roll(b, k, 1)).mean()) for k in range(-3, 4))


def check(out, got):
    """What breaks the contract on issue #406. got: measurements by file."""
    bad, size = [], 0
    for cue, want in SPEC.items():
        have = [f for f in files(cue) if f in got]
        if len(have) != want["files"][1]:
            bad.append(f"{cue}: {len(have)} files, wanted {want['files'][1]}")
        for f in have:
            m, phone = got[f], min(dsp.share(out / f, 500, 4000, short) for short in (False, True))
            size += (out / f).stat().st_size
            print(f"{cue:12s} {f:24s} {m['seconds']:6.2f} s {m['lufs']:6.1f} LUFS {m['dbtp']:6.1f} dBTP {phone:3d}% from 500 Hz to 4 kHz, silent ends {m['head_ms']} and {m['tail_ms']} ms, {m['kb']} KB")
            if not want["seconds"][0] <= m["seconds"] <= want["seconds"][1]:
                bad.append(f"{f}: {m['seconds']} s, wanted {want['seconds'][0]} to {want['seconds'][1]}")
            if abs(m["lufs"] - want["lufs"]) > 0.5:
                bad.append(f"{f}: {m['lufs']} LUFS, wanted {want['lufs']}")
            if phone < want["phone"]:
                bad.append(f"{f}: {phone}% of its energy where a phone speaks, wanted {want['phone']}%")
    mine = {f for cue in SPEC for f in files(cue)}
    prints = {f: print_of(out / f) for f in sorted(got) if f.startswith(("cues/news-", "cues/turn-"))}
    for f in sorted(mine & set(prints)):
        near = sorted((round(apart(prints[f], p), 1), g) for g, p in prints.items() if g != f)[:3]
        print(f"  most like {f}:", ", ".join(f"{g[5:]} ({d} dB apart)" for d, g in near))
    print(f"news of the map (#406): {size / 1e6:.3f} MB")
    return bad + ([f"news of the map is {size / 1e6:.2f} MB, over {LIMIT_MB} MB"] if size > LIMIT_MB * 1e6 else [])
