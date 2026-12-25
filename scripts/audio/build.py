#!/usr/bin/env python3
"""Builds everything in assets/audio/ from pinned sources. Run it from anywhere:

    python scripts/audio/build.py <target> --cache <dir>

Targets: music, clash, cues, march, voices (or voices-qwen, voices-chatterbox for one tool's
takes, then voices), all, and check, which measures the files and changes nothing. clash, cues and
voices need Freesound and Hugging Face, so they run in the audio-build workflow."""
import argparse
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
OUT = HERE.parents[1] / "assets" / "audio"

import numpy as np  # noqa: E402

import clash  # noqa: E402
import dsp  # noqa: E402
import look  # noqa: E402
import march  # noqa: E402
import music  # noqa: E402
import sources  # noqa: E402
import voices  # noqa: E402

OURS = {"source": "scripts/audio/", "title": "Made in code for this game", "author": "Rome USA project", "license": sources.CC0}
# Loudness inside a group must match, or the loudest version wins instead of the best.
SR_TOP = dsp.SR / 2
LISTEN_LUFS = {"clash": -18.0, "music": -18.0, "voice": -16.0}

# Round three: only the voices are a choice. The rest is listed because the build keeps it.
PICKED = "Kept from round one, unchanged."
NEW = [
    {"id": "new-marching", "title": "New: marching", "about": "Plays while troops are on the move.", "loop": True,
     "how": "Free recordings of single steps, mail, buckles and gear, laid out as about 260 men on grass and dirt.", "file": "cues/march-feet.mp3"},
    {"id": "new-murmur", "title": "New: murmur", "about": "Plays under the marching.", "loop": True,
     "how": "Free recordings of talking crowds, lowered and shuffled so that no words are left.", "file": "cues/march-murmur.mp3"},
]
KEPT = [
    {"id": "kept-clash", "title": "Kept: the clash", "about": PICKED, "how": "Free recordings of blades, wood, drums, running feet and a crowd, cut up and layered.", "file": "listen/clash-a.mp3"},
    {"id": "kept-aquilar", "title": "Kept: Aquilar, before the lines meet", "about": PICKED, "how": "Roman horns over a Spanish 12-beat with hand claps and plucked strings.", "file": "listen/music-a.mp3"},
    {"id": "kept-morivik", "title": "Kept: Morivik, before the lines meet", "about": PICKED, "how": "Harp, flute and drone, then war horns, drums and beaten shields.", "file": "listen/music-b.mp3"},
]
VERSIONS = {        # letter on the page: file ending, and what it is
    "a": ("picked", "The version you picked"), "b": ("tough", "Chatterbox copying a new voice: a hoarse, desperate officer"),
    "c": ("rasp", "The same take as B with more rasp and strain added by the computer"),
}
ABOUT_CRY = "Latin for \"To arms!\", the shout of a Roman army hurrying out to fight, in Caesar's Civil War."


class Book:
    """The license list, one row per file, rewritten as files are built."""

    def __init__(self):
        self.path = OUT / "licenses.json"
        self.rows = {r["file"]: r for r in json.loads(self.path.read_text())["files"]} if self.path.exists() else {}

    def ship(self, x, name, lufs, credits, did, **kw):
        dsp.ship(x, OUT / name, lufs, **kw)
        got = dsp.measure(OUT / name)
        self.rows[name] = {"file": name, "sources": credits, "license": self.sum(credits), "changes": did, "measured": got}
        print(f"  {name}: {got}", flush=True)

    @staticmethod
    def sum(credits):
        return " and ".join(sorted({c["license"] for c in credits}))

    def save(self):
        self.rows = {k: v for k, v in self.rows.items() if (OUT / k).exists()}
        dsp.dump({"version": 1, "files": [self.rows[k] for k in sorted(self.rows)]}, self.path)


def do_music(src, book, cache):
    for letter, piece in (("a", music.aquilar), ("b", music.morivik)):
        x = piece(src)
        book.ship(x, f"listen/music-{letter}.mp3", LISTEN_LUFS["music"], src.credits() + [OURS],
                  "Original score written in scripts/audio/music.py; single notes from the libraries retuned, shaped, mixed and given an echo.", kbps=160)


def do_clash(src, book, cache):
    kit = clash.Recorded(src, 3)
    book.ship(clash.fight(kit, 8.5, 11), "listen/clash-a.mp3", LISTEN_LUFS["clash"], src.credits(),
              "Blows cut out one by one, lowered in pitch, choked and layered; the crowd lowered and doubled; laid out in space by scripts/audio/clash.py.", kbps=160)


def joins(path):
    print(f"  {path.name}: energy {dsp.share(path, 300, 4000)}% from 300 Hz to 4 kHz, {dsp.share(path, 500, 4000)}% from 500 Hz to 4 kHz, {dsp.share(path, 500, SR_TOP)}% above 500 Hz")
    for pad in (0.0, 0.05):
        print(f"  loop join with {pad} s of silence at the ends:", dsp.seam(path, pad))


def do_cues(src, book, cache):
    kit = clash.Recorded(src, 3)
    credit = src.credits()
    for i, x in enumerate(clash.near(kit, 5)):
        book.ship(x, f"cues/clash-near-{i + 1}.mp3", -19.5, credit, "One blow, from the recordings only: cut out, lowered in pitch, choked and layered.", kbps=96)
    book.ship(clash.crowd_loop(kit, 14.0, 9), "cues/clash-crowd.mp3", -20.0, credit,
              "Hundreds of recorded blows and steps and a recorded crowd, laid on a 14 s circle so the end runs into the start; voices and iron lifted for small speakers.",
              kbps=160, wrap=True)
    joins(OUT / "cues/clash-crowd.mp3")


def do_march(src, book, cache):
    book.ship(march.feet(src, 17), "cues/march-feet.mp3", -20.0, src.credits(),
              f"Single steps and clanks cut out and laid as 260 men walking near {march.PACE} steps a minute, each a little off the others.", kbps=160)
    print("  tread:", march.tread(OUT / "cues/march-feet.mp3"), "| level swing, dB:", march.life(dsp.load(OUT / "cues/march-feet.mp3", 2)))
    joins(OUT / "cues/march-feet.mp3")
    name = "cues/march-murmur.mp3"
    book.ship(march.murmur(src, 23), name, -20.0, src.credits() + [OURS],
              "Talking crowds chopped into pieces about a third of a second long, lowered in pitch, shuffled and laid six deep; faint breath made in code.", kbps=160)
    print("  level swing in the loop, dB:", march.life(dsp.load(OUT / name, 2)))
    joins(OUT / name)
    for lang in ("en", "nl", "it", "es"):
        print(f"  the recognizer, told to expect {lang}, hears: {voices.hear(cache, [(OUT / name, lang)])[str(OUT / name)]!r}")


def do_voices(src, book, cache, only=None):
    for tool in ([only] if only else voices.TOOLS):
        takes = voices.make_takes(cache, tool)
        if only == "qwen":
            voices.show_samples(cache, takes)
    if only:
        return
    get = lambda tool, k: [dsp.load(takes / f"{tool}-{k}-{t}.wav") for t in voices.HEARD[tool].get(k, [])]
    ranked, sample = voices.tougher(cache, takes)
    treated = "raised in pitch if low, squeezed and roughened, set about 14 m away out of doors."
    men = "copied to 60 men, each moved in pitch, speed, place and time."
    shipped, whole = [], {}

    def ship(k, letter, x, tool, did, raw):
        """raw: the untreated speech in it, for its length, manner and voice."""
        name = f"listen/voice-{'crowd' if k == 'chant' else k}-{VERSIONS[letter][0]}.mp3"
        book.ship(x, name, LISTEN_LUFS["voice"], voices.TOOLS[tool]["credit"], did, kbps=128 if k == "chant" else 112)
        raw = [voices.trim(t) for t in raw]
        each = [voices.manner(t) for t in raw]
        book.rows[name]["speech"] = {"seconds": round(float(np.median([len(t) / dsp.SR for t in raw])), 2), **{m: round(float(np.median([e[m] for e in each])), 1) for m in each[0]}}
        shipped.append((name, k))
        whole[name] = cache / "tries" / f"{k}-{letter}.wav"
        dsp.write_raw(np.concatenate(raw), whole[name], ["-c:a", "pcm_s16le"])

    for k in voices.LINES:
        many = k == "chant"
        make = (lambda xs: voices.crowd(xs, 40)) if many else (lambda xs: voices.shout(xs[0]))
        qwen = k == "cry"
        old = get("qwen" if qwen else "chatterbox", k)
        if k == "charge":
            old = [voices.stretch(old[0], 1.25)]
        what = "The take picked in round two" + (", its speech made 1.25 times as long with its pitch kept" if k == "charge" else "")
        ship(k, "a", make(old), "qwen" if qwen else "chatterbox", f"The {len(old)} takes picked in round two, {men}" if many else f"{what}; {treated}", old)
        new = [dsp.load(f) for f in ranked[k][:6 if many else 1]]
        made = len(list(takes.glob(f"chatterbox-{k}-{ranked[k][0].stem.split('-')[2]}-*")))
        ship(k, "b", make(new), "chatterbox", f"The best {len(new)} of {made} takes in the new voice, {men}" if many else f"Best of {made} takes in the new voice; {treated}", new)
        if not many:
            rough = [voices.rasp(voices.trim(new[0]))]
            ship(k, "c", make(rough), "chatterbox", f"The take of version B with a wobble at half the voice's pitch, unsteadiness and breath added; {treated}", rough)
    who = voices.alike(cache, [sample, *whole.values()])
    for n, k in shipped:
        book.rows[n]["speech"]["like_new_voice"] = round(float(who[whole[n]] @ who[sample]), 2)
    for letter, (ending, _) in VERSIONS.items():
        v = [who[whole[n]] for n, k in shipped if n.endswith(f"-{ending}.mp3") and k != "chant"]
        pairs = [float(a @ b) for i, a in enumerate(v) for b in v[:i]]
        print(f"  one voice across the five lines, version {letter.upper()}: likeness {np.mean(pairs):.2f} on average, {min(pairs):.2f} at worst")
    print("What the recognizer hears in the finished files:")
    heard = voices.hear(cache, [(OUT / n, "it" if voices.LINES[k].get("latin") else "en") for n, k in shipped])
    for n, k in shipped:
        book.rows[n]["recognizer_heard"] = heard[str(OUT / n)]
        print(f"  {n}: {heard[str(OUT / n)]!r} {book.rows[n]['speech']}")


def manifest():
    """The list the game reads: only files that exist get in."""
    rows = {r["file"]: r for r in json.loads((OUT / "licenses.json").read_text())["files"]}
    listen = []
    for k, L in voices.LINES.items():
        crowd, vs = L.get("crowd"), []
        for letter, (ending, what) in VERSIONS.items():
            f = f"listen/voice-{'crowd' if crowd else k}-{ending}.mp3"
            if (OUT / f).exists() and "speech" in rows.get(f, {}):
                how = f"{what}. {'Each shout lasts' if crowd else 'Lasts'} {rows[f]['speech']['seconds']:.1f} seconds."
                vs.append({"id": letter, "label": letter.upper(), "how": how, "file": f, "loop": False})
        if vs:
            listen.append({"id": f"voice-{'crowd' if crowd else k}-3", "title": "War cry, a crowd: \"Ad arma!\"" if crowd else L["title"] + (", one man" if L.get("latin") else ""),
                           "about": "One man calls it, then a rank of men answers twice." if crowd else ABOUT_CRY if L.get("latin") else "An officer shouts across the field.", "versions": vs})
    for g in NEW + KEPT:
        if (OUT / g["file"]).exists():
            listen.append({"id": g["id"], "title": g["title"], "about": g["about"], "versions": [{"id": "a", "label": "A", "how": g["how"], "file": g["file"], "loop": g.get("loop", False)}]})
    rel = lambda ps: [p.relative_to(OUT).as_posix() for p in ps]
    near = sorted((OUT / "cues").glob("clash-near-*.mp3"), key=lambda p: int(p.stem.split("-")[-1]))
    cues = {"clash.near": rel(near), "clash.crowd": rel(sorted((OUT / "cues").glob("clash-crowd.*"))),
            "march.feet": rel(sorted((OUT / "cues").glob("march-feet.*"))), "march.murmur": rel(sorted((OUT / "cues").glob("march-murmur.*")))}
    dsp.dump({"version": 1, "listen": listen, "cues": {k: v for k, v in cues.items() if v}}, OUT / "manifest.json")


def check():
    """Measure every file as it is on disk and say what breaks the rules."""
    man = json.loads((OUT / "manifest.json").read_text())
    rows = {r["file"] for r in json.loads((OUT / "licenses.json").read_text())["files"]}
    files = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*") if p.is_file() and p.suffix != ".json"}
    bad = [f"no license row: {f}" for f in files - rows] + [f"row without a file: {f}" for f in rows - files]
    named = [v["file"] for g in man["listen"] for v in g["versions"]] + [f for c in man["cues"].values() for f in c]
    bad += [f"in the manifest but missing: {f}" for f in set(named) - files] + [f"not in the manifest: {f}" for f in files - set(named)]
    got = {}
    print(f"{'file':32s} {'s':>6s} {'LUFS':>6s} {'dBTP':>6s} {'head ms':>8s} {'tail ms':>8s} {'KB':>5s}")
    for f in sorted(files):
        m = got[f] = dsp.measure(OUT / f)
        print(f"{f:32s} {m['seconds']:6.2f} {m['lufs']:6.1f} {m['dbtp']:6.1f} {m['head_ms']:8d} {m['tail_ms']:8d} {m['kb']:5d}")
        if m["dbtp"] > -1:
            bad.append(f"true peak over -1 dBTP: {f}")
    for g in man["listen"]:
        l = [got[v["file"]]["lufs"] for v in g["versions"] if v["file"] in got]
        if max(l) - min(l) > 1:
            bad.append(f"{g['id']}: versions differ by {max(l) - min(l):.1f} LU")
    for f in [f for cue in ("clash.crowd", "march.feet", "march.murmur") for f in man["cues"].get(cue, [])]:
        joins(OUT / f)
    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"total {size / 1e6:.2f} MB")
    if size > 8e6:
        bad.append("over 8 MB")
    print("\n".join(["PROBLEMS:"] + bad) if bad else "All checks pass.")
    return not bad


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    tools = {f"voices-{t}": (lambda s, b, c, t=t: do_voices(s, b, c, t)) for t in voices.TOOLS}
    steps = {"music": do_music, "clash": do_clash, "cues": do_cues, "march": do_march, "voices": do_voices, **tools}
    ap.add_argument("target", choices=[*steps, "all", "check", "look"])
    ap.add_argument("--cache", default=".audio-cache")
    a = ap.parse_args()
    if a.target == "check":
        sys.exit(0 if check() else 1)
    cache = Path(a.cache).resolve()
    cache.mkdir(parents=True, exist_ok=True)
    if a.target == "look":
        return look.look(cache)
    src, book = sources.Sources(cache), Book()
    for t in (["music", "clash", "cues", "march", "voices"] if a.target == "all" else [a.target]):
        print(f"== {t}", flush=True)
        steps[t](src, book, cache)
        if not t.startswith("voices-"):          # those only record takes
            book.save()
            manifest()
    if not a.target.startswith("voices-"):
        check()


if __name__ == "__main__":
    main()
