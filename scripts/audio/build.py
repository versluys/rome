#!/usr/bin/env python3
"""Builds everything in assets/audio/ from pinned sources. Run it from anywhere:

    python scripts/audio/build.py <target> --cache <dir>

Targets: music, clash, cues, voices (or voices-qwen, voices-chatterbox for one tool's
takes, then voices), all, and check, which measures the files and changes nothing. clash, cues and
voices need Freesound and Hugging Face, so they run in the audio-build workflow."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
OUT = HERE.parents[1] / "assets" / "audio"

import clash  # noqa: E402
import dsp  # noqa: E402
import music  # noqa: E402
import sources  # noqa: E402
import voices  # noqa: E402

OURS = {"source": "scripts/audio/", "title": "Made in code for this game", "author": "Rome USA project", "license": sources.CC0}
# Loudness inside a group must match, or the loudest version wins instead of the best.
LISTEN_LUFS = {"clash": -18.0, "music": -18.0, "voice": -16.0}

PAGE = [
    {"id": "clash", "title": "Clash", "about": "Two lines of men with shields and iron meet, heard from about 20 metres.", "versions": [
        {"id": "a", "label": "A", "how": "Free recordings of blades, wood, drums, running feet and a crowd, cut up and layered.", "file": "listen/clash-a.mp3"},
        {"id": "b", "label": "B", "how": "No recordings: every blow, step and voice is calculated in code.", "file": "listen/clash-b.mp3"},
        {"id": "c", "label": "C", "how": "A and B together.", "file": "listen/clash-c.mp3"}]},
    # One piece for each army, not rivals, so each is its own group: good enough to build on, or not.
    {"id": "music-aquilar", "title": "Aquilar, before the lines meet", "about": "About 30 seconds that build and then stop.", "versions": [
        {"id": "a", "label": "A", "how": "Roman horns over a Spanish 12-beat with hand claps and plucked strings.", "file": "listen/music-a.mp3"}]},
    {"id": "music-morivik", "title": "Morivik, before the lines meet", "about": "About 30 seconds that build and then stop.", "versions": [
        {"id": "a", "label": "A", "how": "Harp, flute and drone, then war horns, drums and beaten shields.", "file": "listen/music-b.mp3"}]},
]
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


def kits(src):
    a = clash.Recorded(src, 3)
    return a, src.credits(), clash.Coded(4)


def do_clash(src, book, cache):
    A, credit, B = kits(src)
    for letter, ks, cr, did in (
            ("a", [A], credit, "Blows cut out one by one, lowered in pitch, choked and layered; the crowd lowered and doubled; laid out in space by scripts/audio/clash.py."),
            ("b", [B], [OURS], "Calculated in scripts/audio/clash.py. No recording used."),
            ("c", [A, B], credit + [OURS], "The sounds of versions A and B in one scene.")):
        book.ship(clash.fight(ks, 8.5, 11), f"listen/clash-{letter}.mp3", LISTEN_LUFS["clash"], cr, did, kbps=160)


def do_cues(src, book, cache):
    A, credit, B = kits(src)
    for i, x in enumerate(clash.near([A, B], 5)):
        book.ship(x, f"cues/clash-near-{i + 1}.mp3", -19.5, credit + [OURS], "One blow: a recorded one and a coded one layered.", kbps=96)
    book.ship(clash.crowd_loop([A, B], 10.0, 9), "cues/clash-crowd.flac", -20.0, credit + [OURS],
              "Hundreds of blows, steps and voices laid on a 10 s circle so the end runs into the start.", wrap=True)
    print("  loop join:", dsp.seam(OUT / "cues/clash-crowd.flac"))


def do_voices(src, book, cache, only=None):
    pools, dropped = {}, []
    for tool in ([only] if only else voices.TOOLS):
        try:
            pools[tool] = voices.make_takes(cache, tool)
        except subprocess.CalledProcessError as e:
            print(f"!! {tool} did not run: {e}", flush=True)
            dropped.append(tool)
    if only:
        return
    shipped = []
    for tool, takes in pools.items():
        T = voices.TOOLS[tool]
        print(f"{tool}: takes, best first", flush=True)
        best = voices.choose(cache, takes)
        for k, L in voices.LINES.items():
            if not best[k] or L.get("crowd"):
                continue
            name = f"listen/voice-{k}-{T['letter']}.mp3"
            book.ship(voices.shout(dsp.load(best[k][0])), name, LISTEN_LUFS["voice"], T["credit"],
                      f"Best of {len(takes[k])} takes; raised in pitch, squeezed and roughened, set about 14 m away out of doors.", kbps=112)
            shipped.append((name, k))
        if len(best["chant"]) >= 2:
            name = f"listen/voice-crowd-{T['letter']}.mp3"
            pool = [dsp.load(f) for f in best["chant"][:8]]
            book.ship(voices.crowd(pool, 40), name, LISTEN_LUFS["voice"], T["credit"],
                      f"{len(pool)} takes copied to 60 men, each moved in pitch, speed, place and time.", kbps=128)
            shipped.append((name, "cry"))
    print("What the recognizer hears in the finished files:")
    heard = voices.hear(cache, [(OUT / n, "it" if k == "cry" else "en") for n, k in shipped])
    for n, k in shipped:
        book.rows[n]["recognizer_heard"] = heard[str(OUT / n)]
        print(f"  {n}: {heard[str(OUT / n)]!r}")
    if dropped:
        print("Dropped tools:", dropped)


def manifest():
    """The list the game reads: only files that exist get in."""
    page = [dict(g) for g in PAGE]
    for k, L in voices.LINES.items():
        latin = L.get("latin")
        if L.get("crowd"):
            continue
        page.append({"id": f"voice-{k}", "title": L["title"] + (", one man" if latin else ""),
                     "about": ABOUT_CRY if latin else "An officer shouts across the field.",
                     "versions": [{"id": T["letter"], "label": T["label"], "how": T["how"], "file": f"listen/voice-{k}-{T['letter']}.mp3"} for T in voices.TOOLS.values()]})
    page.append({"id": "voice-crowd", "title": "War cry, a crowd", "about": "The same cry: one man calls it, then a rank of men answers twice.",
                 "versions": [{"id": T["letter"], "label": T["label"], "how": T["how"], "file": f"listen/voice-crowd-{T['letter']}.mp3"} for T in voices.TOOLS.values()]})
    listen = []
    for g in page:
        vs = [{**v, "loop": False} for v in g["versions"] if (OUT / v["file"]).exists()]
        if vs:
            listen.append({"id": g["id"], "title": g["title"], "about": g["about"], "versions": vs})
    rel = lambda ps: [p.relative_to(OUT).as_posix() for p in ps]
    near = sorted((OUT / "cues").glob("clash-near-*.mp3"), key=lambda p: int(p.stem.split("-")[-1]))
    cues = {"clash.near": rel(near), "clash.crowd": rel(sorted((OUT / "cues").glob("clash-crowd.*")))}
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
    for f in man["cues"].get("clash.crowd", []):
        print("loop join:", f, dsp.seam(OUT / f))
    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"total {size / 1e6:.2f} MB")
    if size > 8e6:
        bad.append("over 8 MB")
    print("\n".join(["PROBLEMS:"] + bad) if bad else "All checks pass.")
    return not bad


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    tools = {f"voices-{t}": (lambda s, b, c, t=t: do_voices(s, b, c, t)) for t in voices.TOOLS}
    steps = {"music": do_music, "clash": do_clash, "cues": do_cues, "voices": do_voices, **tools}
    ap.add_argument("target", choices=[*steps, "all", "check"])
    ap.add_argument("--cache", default=".audio-cache")
    a = ap.parse_args()
    if a.target == "check":
        sys.exit(0 if check() else 1)
    cache = Path(a.cache).resolve()
    cache.mkdir(parents=True, exist_ok=True)
    src, book = sources.Sources(cache), Book()
    for t in (["music", "clash", "cues", "voices"] if a.target == "all" else [a.target]):
        print(f"== {t}", flush=True)
        steps[t](src, book, cache)
        book.save()
        manifest()
    if not a.target.startswith("voices-"):
        check()


if __name__ == "__main__":
    main()
