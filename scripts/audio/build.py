#!/usr/bin/env python3
"""Builds everything in assets/audio/ from pinned sources. Run it from anywhere:

    python scripts/audio/build.py <target> --cache <dir>

Targets: officer-voice (the sample the officer's voice is copied from), officer-1 to officer-6 (a sixth of his new lines and the war
cries each, #405), officer-rows (only their rows and cues), fight (the music of the battle and its six voices), fight-try (the same music into the cache only), fight-rows (only their
rows and cues, from the files on disk, for use after a merge), music, clash, cues, march, battle, battle-try, campaign, campaign-try, lands (or almadena, tallas, morivik for one of them), voices (or voices-qwen, voices-chatterbox for one tool's
takes, then voices), all, and check, which measures the files and changes nothing. battle-try builds the
battle effects into the cache only, and prints what they measure; campaign-try does the same for the campaign
map. search and look find and measure candidate
recordings (see look.py). mapnews builds the five smaller news of the map (#406); mapnews-rows writes only their license rows
and the manifest, from the files on disk; mapnews-hear listens for words. clash, cues, march, battle, campaign and voices need Freesound and Hugging Face, so they run in the audio-build workflow."""
import argparse
import importlib
import json
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
OUT = HERE.parents[1] / "assets" / "audio"

import numpy as np  # noqa: E402

import battle  # noqa: E402
import battlemusic  # noqa: E402
import campaign  # noqa: E402
import clash  # noqa: E402
import dsp  # noqa: E402
import lands  # noqa: E402
import look  # noqa: E402
import mapmusic  # noqa: E402
import mapnews  # noqa: E402
import march  # noqa: E402
import music  # noqa: E402
import officer  # noqa: E402
import sources  # noqa: E402
import voices  # noqa: E402

OURS = {"source": "scripts/audio/", "title": "Made in code for this game", "author": "Rome USA project", "license": sources.CC0}
# Loudness inside a group must match, or the loudest version wins instead of the best.
SR_TOP = dsp.SR / 2
LISTEN_LUFS = {"clash": -18.0, "music": -18.0, "voice": -16.0}

# Questions for Eric's ears, newest first. How each version was made, by its letter.
CHOICES = [("battle-morivik", 1, "New: the battle music of Morivik", "A battle in a minute: the armies wait, the lines close, they fight, and it is won. The game now uses A.")]
CHOICE_HOW = {
    "battle-morivik": [("a", "Grown out of the piece you kept: harp, flute, bowed strings, war horns and shields."),
                       ("b", "The band you picked for the map: wooden flutes, great drums, a hand drum, plucked bass and bagpipe drones. One steady beat, near that of the map.")],
}
# Eric answered all of these on Dec 28, 2026, so the page does not ask again. Their files stay: the voice cues are copies of the picked ones.
ANSWERED = {*(f"voice-{k}-3" for k in ("hold", "charge", "flank", "pursue", "cry", "crowd")), "new-marching", "new-murmur", "kept-clash", "kept-aquilar", "kept-morivik"}
ANSWERED_FILES = ("listen/voice-", "listen/clash-a", "listen/music-")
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

    def __init__(self, out=OUT):
        self.out, self.path = out, out / "licenses.json"
        self.rows = {r["file"]: r for r in json.loads(self.path.read_text())["files"]} if self.path.exists() else {}

    def ship(self, x, name, lufs, credits, did, **kw):
        dsp.ship(x, self.out / name, lufs, **kw)
        got = dsp.measure(self.out / name)
        self.rows[name] = {"file": name, "sources": credits, "license": self.sum(credits), "changes": did, "measured": got}
        print(f"  {name}: {got}", flush=True)

    @staticmethod
    def sum(credits):
        return " and ".join(sorted({c["license"] for c in credits}))

    def save(self):
        self.rows = {k: v for k, v in self.rows.items() if (self.out / k).exists()}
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


def do_battle(src, book, cache):
    """Spiral 1. Loops go through `finish`, so their files start and end in full sound."""
    kit = clash.Recorded(src, 3)
    voice = {sources.FREESOUND[k]["title"] for k in ("charge", "riot", "running")}
    blows = [c for c in src.credits() if c["title"] not in voice]
    s, made = battle.Shelf(src, kit), {}
    for cue, want in battle.SPEC.items():
        print(cue, flush=True)
        made[cue] = battle.build(s, cue)
        if cue == "rout.crowd":
            src.freesound("running")
        credit = src.credits()
        credit += [c for c in blows if cue in battle.USES_KIT and c not in credit]
        old = [r for r in book.rows if r.startswith(f"cues/{cue.replace('.', '-')}")]
        for i, x in enumerate(made[cue]):
            name = f"cues/{cue.replace('.', '-')}{'' if want.get('loop') else f'-{i + 1}'}.mp3"
            old = [r for r in old if r != name]
            book.ship(x, name, want["lufs"], credit, battle.DID[cue], kbps=want["kbps"], peak=want.get("peak", -1.0))
        for r in old:
            (book.out / r).unlink(missing_ok=True)
    words = [f"cues/{f.name}" for c in ("rout-crowd", "charge-roar", "rout-break", "pain-near") for f in sorted((book.out / "cues").glob(f"{c}*.mp3"))]
    heard = voices.hear(cache, [(book.out / f, lang) for f in words for lang in ("en",)])
    for f in words:
        print(f"  the recognizer, told to expect English, hears in {f}: {heard[str(book.out / f)]!r}")
    for cue in battle.SPEC:
        for f in sorted((book.out / "cues").glob(f"{cue.replace('.', '-')}*.mp3")):
            print("  shape", f.name, battle.shape(f))


def once(credits):
    return list({c["source"]: c for c in credits}.values())


def do_charge(src, book, cache):
    """Only the blow of a charge, after Eric has chosen its version. The other cues stay as he heard them."""
    s, cue, want = battle.Shelf(src, clash.Recorded(src, 3)), "charge.hit", battle.SPEC["charge.hit"]
    blows = battle.build(s, cue)
    for i, x in enumerate(blows):
        name = f"cues/charge-hit-{i + 1}.mp3"
        book.ship(x, name, want["lufs"], src.credits(), battle.DID[cue], kbps=want["kbps"], peak=want["peak"])
        print(f"  over the clash by {battle.over(book.out / name, OUT / 'cues/clash-crowd.mp3')} dB in 500-1000, 1000-2000, 2000-4000 Hz; {battle.shape(book.out / name)}")


def try_battle(src, book, cache):
    out = cache / "try"
    book = Book(out)
    do_battle(src, book, cache)
    book.save()
    rows = {f: r["measured"] for f, r in book.rows.items()}
    print("\n".join(["PROBLEMS:"] + p) if (p := spiral_1(out, rows)) else "The battle effects keep to the contract.")


def spiral_1(out, got):
    """What in the battle effects breaks the contract on issue #272. got: measurements by file."""
    bad, size = [], 0
    for cue, want in battle.SPEC.items():
        files = sorted(f.relative_to(out).as_posix() for f in (out / "cues").glob(f"{cue.replace('.', '-')}*.mp3"))
        if not want["files"][0] <= len(files) <= want["files"][1]:
            bad.append(f"{cue}: {len(files)} files, wanted {want['files'][0]} to {want['files'][1]}")
        for f in files:
            m, phone = got[f], dsp.share(out / f, 500, 4000)
            size += (out / f).stat().st_size
            print(f"{cue:14s} {f:28s} {m['seconds']:6.2f} s {m['lufs']:6.1f} LUFS {m['dbtp']:6.1f} dBTP {phone:3d}% from 500 Hz to 4 kHz, weight in the first 0.4 s {battle.front(out / f)}%")
            if not want["seconds"][0] <= m["seconds"] <= want["seconds"][1] + 0.03:
                bad.append(f"{f}: {m['seconds']} s, wanted {want['seconds'][0]} to {want['seconds'][1]}")
            if abs(m["lufs"] - want["lufs"]) > 0.5:
                bad.append(f"{f}: {m['lufs']} LUFS, wanted {want['lufs']}")
            if phone < want["phone"]:
                bad.append(f"{f}: {phone}% of its energy where a phone speaks, wanted {want['phone']}%")
            if want.get("loop"):
                for pad in (0.0, 0.05):
                    j = dsp.seam(out / f, pad)
                    print(f"  loop join with {pad} s of silence at the ends:", j)
                    if j["step_vs_typical"] > 4 or abs(j["level_change_db"]) > max(1.5, 2 * j["usual_change_db"]):
                        bad.append(f"{f}: the loop does not join cleanly")
    print(f"battle effects: {size / 1e6:.2f} MB")
    return bad + ([f"battle effects are {size / 1e6:.2f} MB, over {battle.LIMIT_MB} MB"] if size > battle.LIMIT_MB * 1e6 else [])


def do_campaign(src, book, cache):
    """Spiral 4: the campaign map with its music. No file of the battle is touched."""
    band = mapmusic.Band(src)
    played = {f"turn.{k}": [mapmusic.turn(band, k, kind)] for k, kind in mapmusic.TURNS.items()}
    played |= {f"news.{k}": [mapmusic.news(band, k, i) for i in range(2)] for k in ("battle", "good", "bad")}
    played |= {"music.calm": [mapmusic.wide(src)], "music.travel": [mapmusic.travel(src)]}
    band_credit = src.credits() + [OURS]
    kit = campaign.Kit(src)
    kit_credit = src.credits()
    s = battle.Shelf(src, None)
    for cue, want in campaign.SPEC.items():
        print(cue, flush=True)
        made = played.get(cue) or campaign.build(s, kit, src, cue)
        credit = band_credit if cue in played else once(src.credits() + (kit_credit if cue in campaign.USES_KIT else []))
        stem = cue.replace(".", "-")
        names = [f"cues/{stem}{'' if want.get('loop') else f'-{i + 1}'}.mp3" for i in range(len(made))]
        for x, name in zip(made, names):
            book.ship(x, name, want["lufs"], credit, campaign.DID.get(cue) or campaign.DID[cue.split(".")[0]], kbps=want["kbps"], rate=32000 if want.get("loop") else None)
        for r in [r for r in book.rows if r.startswith(f"cues/{stem}") and r not in names]:
            (book.out / r).unlink(missing_ok=True)
    town = book.out / "cues/map-town.mp3"
    for lang in ("en", "nl", "it", "es", "de"):
        print(f"  the recognizer, told to expect {lang}, hears in the town: {voices.hear(cache, [(town, lang)])[str(town)]!r}")
    for cue in ("map.wagons", "map.oars", "map.town"):
        x = dsp.load(book.out / f"cues/{cue.replace('.', '-')}.mp3")
        k = dsp.SR // 5
        print(f"  {cue}, level of each fifth of a second, dB:", " ".join(f"{10 * np.log10(np.mean(x[i:i + k] ** 2) + 1e-12):.0f}" for i in range(0, len(x) - k, k)))


def try_campaign(src, book, cache):
    out = cache / "try-map"
    shutil.rmtree(out, ignore_errors=True)
    book = Book(out)
    do_campaign(src, book, cache)
    book.save()
    print("\n".join(["PROBLEMS:"] + p) if (p := spiral_4(out, {f: r["measured"] for f, r in book.rows.items()})) else "The sounds of the campaign map keep to the contract.")


def spiral_4(out, got):
    """What in the sounds of the campaign map breaks the contract on issue #340. got: measurements by file."""
    bad, size = [], sum(f.stat().st_size for f in (out / "listen").glob("map-*.mp3"))
    for cue, want in campaign.SPEC.items():
        files = sorted(f.relative_to(out).as_posix() for f in (out / "cues").glob(f"{cue.replace('.', '-')}*.mp3"))
        if not want["files"][0] <= len(files) <= want["files"][1]:
            bad.append(f"{cue}: {len(files)} files, wanted {want['files'][0]} to {want['files'][1]}")
        for f in files:
            # A file of one blow is read both ways: see dsp.share.
            m, phone = got[f], min(dsp.share(out / f, 500, 4000, short) for short in ((False,) if want.get("loop") else (False, True)))
            size += (out / f).stat().st_size
            seconds = dsp.seam(out / f)["seconds"] if want.get("loop") else m["seconds"]
            print(f"{cue:12s} {f:24s} {seconds:6.2f} s {m['lufs']:6.1f} LUFS {m['dbtp']:6.1f} dBTP {phone:3d}% from 500 Hz to 4 kHz, silent ends {m['head_ms']} and {m['tail_ms']} ms, {m['kb']} KB")
            if not want["seconds"][0] - 0.005 <= seconds <= want["seconds"][1] + 0.03:
                bad.append(f"{f}: {seconds} s, wanted {want['seconds'][0]} to {want['seconds'][1]}")
            if abs(m["lufs"] - want["lufs"]) > 0.5:
                bad.append(f"{f}: {m['lufs']} LUFS, wanted {want['lufs']}")
            if phone < want["phone"]:
                bad.append(f"{f}: {phone}% of its energy where a phone speaks, wanted {want['phone']}%")
            if want.get("loop"):
                x = dsp.load(out / f)
                rise, e = look.stands_out(x), look.levels(x)
                print("  middle of the spectrum", look.about(x)[0], "Hz; rings at [Hz, dB over its neighbours]:", look.ringing(x), "; usual spread of the quarter seconds in each band, dB:", [round(float(v), 1) for v in e.std(1)])
                print("  loudest quarter second over the usual level, dB, in 100-400, 400-1200, 1200-3500, 3500-9000 Hz:", rise)
                if max(rise) > want["rise"]:
                    bad.append(f"{f}: a moment stands out by {max(rise)} dB, our limit is {want['rise']}")
                for pad in (0.0, 0.05):
                    j = dsp.seam(out / f, pad)
                    print(f"  loop join with {pad} s of silence at the ends:", j)
                    if j["step_vs_typical"] > 4 or abs(j["level_change_db"]) > max(1.5, 2 * j["usual_change_db"]):
                        bad.append(f"{f}: the loop does not join cleanly")
    print(f"campaign map, with its listening pair: {size / 1e6:.2f} MB")
    return bad + ([f"campaign map sounds are {size / 1e6:.2f} MB, over {campaign.LIMIT_MB} MB"] if size > campaign.LIMIT_MB * 1e6 else [])


def do_lands(src, book, cache, only=None):
    """The soundtrack of the lands (#403). Each piece gets players of its own, so it comes out the same whether it is built
    alone or with the others, and its license row names only what it plays."""
    for cue, want in campaign.LANDS.items():
        _, land, mood = cue.split(".")
        if only and land != only:
            continue
        print(cue, flush=True)
        src.credits()
        own = importlib.import_module(f"land_{land}") if (HERE / f"land_{land}.py").exists() else None          # a land that has left lands.py
        x = getattr(own, mood)(src) if own else getattr(lands, f"{land}_{mood}")(lands.Hall(src))
        did = own.DID[mood] if own else lands.DID[cue]
        book.ship(x, f"cues/{cue.replace('.', '-')}-1.mp3", want["lufs"], src.credits() + [OURS], did, kbps=want["kbps"], rate=32000)


def the_lands(out, got):
    """What in the soundtrack of the lands breaks its contract. got: measurements by file."""
    bad, size = [], 0
    for cue, want in campaign.LANDS.items():
        f = f"cues/{cue.replace('.', '-')}-1.mp3"
        if f not in got:
            bad.append(f"{cue}: no file")
            continue
        m, phone, size = got[f], dsp.share(out / f, 500, 4000), size + (out / f).stat().st_size
        flow = lands.flow(out / f)
        print(f"{cue:21s} {m['seconds']:6.2f} s {m['lufs']:6.1f} LUFS {m['dbtp']:6.1f} dBTP {phone:3d}% from 500 Hz to 4 kHz, {m['kb']} KB; {flow}")
        if not want["seconds"][0] <= m["seconds"] <= want["seconds"][1]:
            bad.append(f"{f}: {m['seconds']} s, wanted {want['seconds'][0]} to {want['seconds'][1]}")
        if abs(m["lufs"] - want["lufs"]) > 0.5:
            bad.append(f"{f}: {m['lufs']} LUFS, wanted {want['lufs']}")
        if phone < want["phone"]:
            bad.append(f"{f}: {phone}% of its energy where a phone speaks, wanted {want['phone']}%")
        if flow["silence_s"] > 0.5:
            bad.append(f"{f}: {flow['silence_s']} s of silence inside")
        if flow["first_second_db"] > 0:
            bad.append(f"{f}: the first second is louder than the piece")
        if flow["last_db"] > -10:
            bad.append(f"{f}: still sounds when the next piece begins")
    print(f"soundtrack of the lands: {size / 1e6:.2f} MB")
    return bad + ([f"the soundtrack of the lands is {size / 1e6:.2f} MB, over {campaign.LANDS_MB} MB"] if size > campaign.LANDS_MB * 1e6 else [])


def do_fight(src, book, cache, only=None):
    """The music of the battle (#404) and the six voice cues (#405)."""
    battlemusic.render(src, OUT, only)
    do_fight_rows(src, book, cache)


def do_fight_pair(src, book, cache):
    """The two versions of the battle music of Morivik for the listening page. The game's own files are not touched."""
    battlemusic.pair(src, book, OURS)


def do_fight_rows(src, book, cache):
    battlemusic.rows(OUT, book, OURS)


def try_fight(src, book, cache):
    out = cache / "try-fight"
    shutil.rmtree(out, ignore_errors=True)
    battlemusic.render(src, out)
    got = {f.relative_to(out).as_posix(): dsp.measure(f) for f in out.rglob("*.mp3")}
    print("\n".join(["PROBLEMS:"] + [b for b in battlemusic.check(out, got) if not b.startswith("voice.")]))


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
    for k, n, title, about in CHOICES:
        vs = [{"id": v, "label": v.upper(), "how": how, "file": f"listen/{k}-{v}.mp3", "loop": False} for v, how in CHOICE_HOW[k] if (OUT / f"listen/{k}-{v}.mp3").exists()]
        if vs:
            listen.append({"id": f"{k}-{n}", "title": title, "about": about, "versions": vs})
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
    cues |= mapnews.cues(OUT)
    order = lambda p: int(p.stem.split("-")[-1]) if p.stem[-1].isdigit() else 0
    cues |= {cue: rel(sorted((OUT / "cues").glob(f"{cue.replace('.', '-')}*.mp3"), key=order)) for cue in (*battle.SPEC, *campaign.SPEC, *campaign.LANDS)}
    cues |= {cue: rel(sorted((OUT / "cues").glob(f"{cue.replace('.', '-')}*.mp3"))) for cue in battlemusic.CUES}
    cues |= officer.cues(OUT)
    listen = [g for g in listen if g["id"] not in ANSWERED]
    dsp.dump({"version": 1, "listen": listen, "cues": {k: v for k, v in cues.items() if v}}, OUT / "manifest.json")


def check():
    """Measure every file as it is on disk and say what breaks the rules."""
    man = json.loads((OUT / "manifest.json").read_text())
    rows = {r["file"] for r in json.loads((OUT / "licenses.json").read_text())["files"]}
    files = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*") if p.is_file() and p.suffix != ".json"}
    bad = [f"no license row: {f}" for f in files - rows] + [f"row without a file: {f}" for f in rows - files]
    named = [v["file"] for g in man["listen"] for v in g["versions"]] + [f for c in man["cues"].values() for f in c]
    bad += [f"in the manifest but missing: {f}" for f in set(named) - files] + [f"not in the manifest: {f}" for f in files - set(named) if not f.startswith(ANSWERED_FILES)]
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
    bad += spiral_1(OUT, got) + spiral_4(OUT, got) + the_lands(OUT, got)
    bad += battlemusic.check(OUT, got)
    for f in [f for cue in ("clash.crowd", "march.feet", "march.murmur") for f in man["cues"].get(cue, [])]:
        joins(OUT / f)
    bad += mapnews.check(OUT, got)
    bad += officer.check(OUT, got)
    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"total {size / 1e6:.2f} MB")
    # 8 MB until Dec 27, 2026. The lands (#403) raise it to 11, and the music of the battle (#404) adds 2.8 of its own.
    # The officer's new lines and the war cries (#405) take it to 16.
    if size > 16e6:
        bad.append("over 16 MB")
    print("\n".join(["PROBLEMS:"] + bad) if bad else "All checks pass.")
    return not bad


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    tools = {f"voices-{t}": (lambda s, b, c, t=t: do_voices(s, b, c, t)) for t in voices.TOOLS}
    steps = {"music": do_music, "clash": do_clash, "cues": do_cues, "march": do_march, "battle": do_battle, "charge": do_charge, "battle-try": try_battle, "campaign": do_campaign, "campaign-try": try_campaign, "lands": do_lands, **{k: (lambda s, b, c, k=k: do_lands(s, b, c, k)) for k in ("almadena", "tallas", "morivik")}, "voices": do_voices, "mapnews": mapnews.build, "mapnews-rows": mapnews.rows, "mapnews-hear": mapnews.hear, **tools}
    steps |= officer.STEPS
    steps |= {"fight": do_fight, "fight-rows": do_fight_rows, "fight-try": try_fight, "fight-pair": do_fight_pair}
    ap.add_argument("target", choices=[*steps, "all", "check", "look", "search"])
    ap.add_argument("--cache", default=".audio-cache")
    a = ap.parse_args()
    if a.target == "check":
        sys.exit(0 if check() else 1)
    cache = Path(a.cache).resolve()
    cache.mkdir(parents=True, exist_ok=True)
    if a.target == "look":
        return look.look(cache)
    if a.target == "search":
        return look.search()
    src, book = sources.Sources(cache), Book()
    for t in (["music", "clash", "cues", "march", "battle", "campaign", "lands", "voices", "mapnews", "fight"] if a.target == "all" else [a.target]):
        print(f"== {t}", flush=True)
        steps[t](src, book, cache)
        if t.endswith(("-try", "-hear")):
            return
        if not t.startswith("voices-"):          # those only record takes
            book.save()
            manifest()
    if not a.target.startswith("voices-"):
        check()


if __name__ == "__main__":
    main()
