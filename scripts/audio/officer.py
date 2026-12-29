"""The officer's new lines and the war cries of the four armies (#405). Eric chose all of them on Dec 27, 2026, from
lore/pitches/2026-12-27-battle-voices.md, to be made like the ones before.

So this is round three of voices.py again: Chatterbox speaks every line in the voice of the sample that won there ("liked":
two Qwen takes Eric had picked, joined up), with the same settings, ranking and treatment. The pace is that of version B,
which he picked for all six lines (#269): seconds a syllable. The sample is kept beside this script, so it cannot be lost.

One run takes about an hour and speaks a sixth of the lines. The six run beside each other, each on a branch of its own.
Words of the old tongues are spelled the way an Italian or French reader says them right. No tool speaks those tongues."""
import hashlib
import json
import re
import shutil
import subprocess
import unicodedata
from pathlib import Path

import numpy as np

import dsp
import voices
from dsp import SR

HERE = Path(__file__).parent
SAMPLE = HERE / "voice" / "officer.flac"
# What the log of round three says of the two takes the sample is joined from: force dB, pitch Hz, pitch movement, tone over noise dB.
WAS = {"flank": (9.7, 324, 6.1, 6.9), "cry": (10.8, 362, 5.6, 8.6)}
# Seconds a syllable in version B: hold 0.31, charge 0.43, flank 0.28, pursue 0.30, cry 0.29.
SYLLABLE, LEAST = 0.30, 0.75
LUFS, TAKES, PARTS = -16.0, 12, 6
MB = 2.6

# cue, letter in the pitch, words, syllables. Letter A of the first four is in the game already.
ENGLISH = [
    ("hold", "b", "Stand fast!", 2), ("hold", "c", "Steady! Hold your ground!", 5), ("hold", "d", "Stay in your ranks!", 4),
    ("flank", "b", "Guard the flank!", 3), ("flank", "c", "They are turning our flank!", 6), ("flank", "d", "Cover our side!", 4),
    ("charge", "b", "Ride them down!", 3), ("charge", "c", "Now, riders! Charge!", 4), ("charge", "d", "Send in the horse!", 4),
    ("pursue", "b", "They run! Press them!", 4), ("pursue", "c", "Their line is breaking!", 5), ("pursue", "d", "Keep on them!", 3),
    ("general", "a", "We have lost the general!", 7), ("general", "b", "The general is down!", 6), ("general", "c", "Fight on for the general!", 7), ("general", "d", "The general has fallen!", 7),
    ("leader", "a", "Their leader is down!", 5), ("leader", "b", "Their general has fallen!", 7), ("leader", "c", "Their leader is dead! Push!", 6), ("leader", "d", "No one leads them now!", 5),
    ("volley", "a", "That was the last volley!", 6), ("volley", "b", "No more arrows!", 4), ("volley", "c", "The quivers are empty!", 6), ("volley", "d", "We have nothing to throw!", 6),
    ("last", "a", "Back to back! Hold!", 4), ("last", "b", "No way out! Fight!", 4), ("last", "c", "Nobody runs now!", 5), ("last", "d", "We stand here!", 3),
    ("won", "a", "The field is ours!", 4), ("won", "b", "We have won the field!", 5), ("won", "c", "It is done! We won!", 5), ("won", "d", "Lower your swords! We won!", 6),
    ("lost", "a", "The field is lost!", 4), ("lost", "b", "Fall back! Save yourselves!", 5), ("lost", "c", "We are beaten! Go!", 5), ("lost", "d", "Save who you can!", 4),
]
# army and letter, the words, how one shout is spelled for the tool, its language, syllables, times one man calls it, does a crowd answer with it.
# A crowd cannot say a long line together. Where it does not answer with the line itself, ANSWERS says with which.
CRIES = [
    ("aquilar", "b", "Sequimini me!", "Sequìmini mé!", "it", 5, 1, False), ("aquilar", "c", "Ferte signa in hostem!", "Ferte sig-na in òstem!", "it", 7, 1, False),
    ("tallas", "a", "Eleleu!", "Eleléu!", "it", 4, 2, True), ("tallas", "b", "Alala!", "Alalà!", "it", 3, 2, True),
    ("tallas", "c", "O paides, ite!", "O pàides, ite!", "it", 5, 1, True), ("tallas", "d", "Hora tachynein, eleleu!", "Ora takunéin, eleléu!", "it", 9, 1, False),
    ("almadena", "a", "Peroz!", "Pérôze!", "fr", 2, 2, True), ("almadena", "b", "Jata!", "Giatà!", "it", 2, 2, True),
    ("almadena", "c", "Paraita! Jata!", "Paraità! Giatà!", "it", 6, 1, False), ("almadena", "d", "Mard o mard!", "Mard o mard!", "it", 3, 1, True),
    ("morivik", "a", "Boudi!", "Bòudi!", "it", 3, 2, True), ("morivik", "b", "Orge!", "Orghe!", "it", 2, 2, True),
    ("morivik", "c", "Buetid ollon!", "Buètid òllon!", "it", 4, 1, True), ("morivik", "d", "Regu cambion!", "Regu càmbion!", "it", 5, 1, True),
]
ANSWERS = {"aquilar-b": "aquilar-a", "aquilar-c": "aquilar-a", "tallas-d": "tallas-a", "almadena-c": "almadena-b"}
# Shouts of one short word that came out soft or unclear in the first twelve takes: they get more, and more forceful ones.
HARD = ("crowd-morivik-a", "crowd-almadena-a")
KEPT = ("hold", "flank", "charge", "pursue")


def plain(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))


def things():
    """Everything there is to speak: name, words, spellings, language, seconds wanted, is it a crowd's shout."""
    out = []
    loud = lambda t: [t, t.upper(), re.sub(r"(\S+)$", lambda m: m[1].upper(), t)]
    for cue, letter, words, n in ENGLISH:
        out.append({"name": f"{cue}-{letter}", "words": words, "say": loud(words), "language": "en", "wanted": max(LEAST, n * SYLLABLE), "crowd": False})
    for army, letter, words, spelled, lang, n, times, answers in CRIES:
        out.append({"name": f"cry-{army}-{letter}", "words": words, "say": [" ".join([t] * times) for t in loud(spelled)], "language": lang, "wanted": max(LEAST, n * times * SYLLABLE), "crowd": False})
        if answers:
            out.append({"name": f"crowd-{army}-{letter}", "words": words, "say": loud(spelled), "language": lang, "wanted": max(0.6, n * 0.24), "crowd": True})
    return out


def part(n):
    """The English and the other lines need different models, so four runs speak the one and two the other."""
    all_ = things()
    en, other = [t for t in all_ if t["language"] == "en"], [t for t in all_ if t["language"] != "en"]
    return en[n - 1::4] if n <= 4 else other[n - 5::2]


def make_sample(src, book, cache):
    """The voice sample of round three once more, joined up as voices.make_takes did. Refused when its takes are not those of the log."""
    takes, T = cache / "takes", voices.TOOLS["qwen"]
    takes.mkdir(parents=True, exist_ok=True)
    todo = [j for j in voices.jobs("qwen", takes) if j["line"] in WAS]
    if any(not Path(j["out"]).exists() for j in todo):
        plan = cache / "qwen.plan.json"
        plan.write_text(json.dumps({"model": T["model"], "revision": T["revision"], "minutes": T["minutes"], "models": str(cache / "models" / "qwen"), "jobs": todo}))
        subprocess.run([voices.env(cache, "qwen", T["pip"]), HERE / "tools" / T["script"], plan], check=True)
        shutil.rmtree(cache / "models", ignore_errors=True)
        shutil.rmtree(cache / "envs", ignore_errors=True)
    got = {}
    for j in todo:
        got[j["line"]] = x = voices.trim(dsp.load(j["out"]))
        m = voices.manner(x)
        print(f"  {Path(j['out']).name}: {m}, in the log {WAS[j['line']]}")
        for a, b, room in zip((m["effort_db"], m["pitch_hz"], m["pitch_moves"], m["tone_over_noise_db"]), WAS[j["line"]], (0.3, 6, 0.3, 0.4)):
            if abs(a - b) > room:
                raise SystemExit(f"{j['line']}: this is not the take of round three")
    x = np.concatenate([np.pad(got[k] / np.sqrt((got[k] ** 2).mean()) * 0.1, (0, SR // 8)) for k in ("flank", "cry", "flank")])
    out = book.out / "officer-voice.flac"        # the workflow commits only assets/audio; it is then moved to SAMPLE by hand
    dsp.write_raw(x, out, ["-c:a", "flac", "-sample_fmt", "s16"])
    print(f"  {out.name}: {len(x) / SR:.2f} s")


def near(heard, t):
    """How much of a line the recognizer understood, 0 to 1. A shouted line may be written down once or twice."""
    return max(voices.close(plain(heard), plain(s)) for s in (t["say"][0], t["words"], t["say"][0].split("! ")[0]))


def speak(n):
    def run(src, book, cache):
        takes, T, todo = cache / "takes", voices.TOOLS["chatterbox"], part(n)
        takes.mkdir(parents=True, exist_ok=True)
        jobs = []
        dsp.write_raw(dsp.load(SAMPLE), takes / "officer.wav", ["-c:a", "pcm_s16le"])
        for i in range(TAKES * 3):          # one of every line first, so that none is left out if time ends
            for t in todo:
                if i >= TAKES and t["name"] not in HARD:
                    continue
                push, cfg = [(1.3, 0.35), (1.0, 0.3), (1.6, 0.35), (1.3, 0.5)][i % 4] if i < TAKES else [(1.8, 0.35), (1.6, 0.5), (2.0, 0.4)][i // 3 % 3]
                j = {"line": t["name"], "seed": 9000 + 43 * i, "longest": 7, "must": i < 4, "text": t["say"][i % 3], "language": t["language"], "push": push, "cfg": cfg, "reference": str(takes / "officer.wav")}
                tag = hashlib.sha1(json.dumps([T["revision"], {**j, "reference": "officer"}], sort_keys=True).encode()).hexdigest()[:8]
                jobs.append({**j, "out": str(takes / f"officer-{t['name']}-{tag}.wav")})
        if any(not Path(j["out"]).exists() for j in jobs):
            plan = cache / "chatterbox.plan.json"
            plan.write_text(json.dumps({"model": T["model"], "revision": T["revision"], "minutes": 75, "models": str(cache / "models" / "chatterbox"), "jobs": jobs}))
            subprocess.run([voices.env(cache, "chatterbox", T["pip"]), HERE / "tools" / T["script"], plan], check=True)
            shutil.rmtree(cache / "models", ignore_errors=True)
            shutil.rmtree(cache / "envs", ignore_errors=True)
        choose(book, cache, todo, {t["name"]: [Path(j["out"]) for j in jobs if j["line"] == t["name"] and Path(j["out"]).exists()] for t in todo})
    return run


def choose(book, cache, todo, files):
    """Rank the takes as round three did (voices.tougher), treat the best, listen again, and ship the one that is understood."""
    lang = {t["name"]: t["language"] for t in todo}
    heard = voices.hear(cache, [(f, lang[k]) for k, fs in files.items() for f in fs])
    who = voices.alike(cache, [cache / "takes" / "officer.wav"] + [f for fs in files.values() for f in fs])
    man, ranked, tries = who[cache / "takes" / "officer.wav"], {}, {}
    for t in todo:
        rows = []
        print(f"  {t['name']} \"{t['words']}\", wanted {t['wanted']:.2f} s")
        for f in files[t["name"]]:
            x = voices.trim(dsp.load(f))
            c, m, (said, hush, _), same = near(heard[str(f)], t), voices.manner(x), voices.pace(x), float(who[f] @ man)
            ratio = (said + hush) / t["wanted"]
            off = max(0, 0.93 - ratio, ratio - 1.1)
            score = 40 * min(c, 0.93) + m["effort_db"] + 25 * same + min(m["pitch_moves"], 6) - 0.4 * m["tone_over_noise_db"] - 0.08 * max(0, m["pitch_hz"] - 380) - 60 * off - 40 * max(0, hush - 0.3 * t["wanted"])
            rows.append((score, f, c, ratio))
            print(f"    {f.stem[-8:]} score {score:5.1f}  {said + hush:.2f} s (silence {hush:.2f})  {m}  same man {same:.2f}  match {c:.2f}  heard: {heard[str(f)][:60]}")
        rows.sort(key=lambda q: -q[0])
        # Understood and at the pace of version B; then a little less clear but at that pace; then clear at any pace.
        # A crowd needs two takes at least, and among sixty men a blurred word does less harm than a slow one.
        some = lambda clear, paced: [q[1] for q in rows if q[2] >= clear and (not paced or 0.75 <= q[3] <= 1.4)]
        ranked[t["name"]] = next((r for r in (some(0.8, True), some(0.7, True), *([some(0.6, True)] if t["crowd"] else []), some(0.8, False)) if len(r) > t["crowd"]), [q[1] for q in rows])
        if not t["crowd"]:
            for f in ranked[t["name"]][:5]:
                tries[t["name"], f] = out = cache / "tries" / f"{f.stem}.mp3"
                dsp.ship(voices.shout(dsp.load(f)), out, LUFS, kbps=112)
    again = voices.hear(cache, [(out, lang[k]) for (k, _), out in tries.items()])
    for t in todo:
        k, fs, made = t["name"], ranked[t["name"]], len(files[t["name"]])
        match = {f: near(again[str(tries[k, f])], t) for f in fs[:5]} if not t["crowd"] else {}
        best = fs[:6] if t["crowd"] else sorted(fs[:5], key=lambda f: -min(match[f], near(heard[str(f)], t), 0.92))[:1]
        raw = [voices.trim(dsp.load(f)) for f in best]
        x = voices.crowd(raw, 40) if t["crowd"] else voices.shout(raw[0])
        did = (f"The best {len(best)} of {made} takes in the officer's voice, copied to 60 men, each moved in pitch, speed, place and time." if t["crowd"]
               else f"Best of {made} takes in the officer's voice; raised in pitch if low, squeezed and roughened, set about 14 m away out of doors.")
        name = f"cues/voice-{k}.mp3"
        book.ship(x, name, LUFS, voices.TOOLS["chatterbox"]["credit"], did, kbps=112 if t["crowd"] else 80)
        each = [voices.manner(r) for r in raw]
        book.rows[name]["speech"] = {"words": t["words"], "seconds": round(float(np.median([len(r) / SR for r in raw])), 2), "wanted": round(t["wanted"], 2),
                                     **{m: round(float(np.median([e[m] for e in each])), 1) for m in each[0]},
                                     "like_the_sample": round(float(np.mean([who[f] @ man for f in best])), 2),
                                     "understood": round(match[best[0]] if match else float(np.mean([near(heard[str(f)], t) for f in best])), 2),
                                     "heard_as": (again[str(tries[k, best[0]])] if match else heard[str(best[0])])[:60]}
        print(f"  SHIPPED {k}: {book.rows[name]['speech']}")


def gather(src, book, cache):
    """After the six branches are merged: their rows, from the copies of licenses.json laid in `cache`/rows as 1.json to 6.json, and the manifest.
    Of each only the rows of its own part: a branch that ran again also holds the old rows of the others."""
    for f in sorted((cache / "rows").glob("*.json")):
        book.rows |= {r["file"]: r for r in json.loads(f.read_text())["files"] if r["file"] in {f"cues/voice-{t['name']}.mp3" for t in part(int(f.stem))} and r.get("speech")}


STEPS = {"officer-voice": make_sample, **{f"officer-{n}": speak(n) for n in range(1, PARTS + 1)}, "officer-rows": gather}


def cues(out):
    """voice.hold and so on hold all the ways he says it. A war cry is a cue by itself, because the crowd's answer must match it."""
    here = lambda *names: [f"cues/voice-{n}.mp3" for n in names if (out / f"cues/voice-{n}.mp3").exists()]
    got = {f"voice.{c}": here(*([c] if c in KEPT else []), *(f"{k}-{a}" for k, a, *_ in ENGLISH if k == c)) for c in dict.fromkeys(e[0] for e in ENGLISH)}
    # What fits only bows, or only javelins, is a cue by itself.
    # The first cry of Aquilar is alone in its cue too: found by the start of its name, it would hold every army's.
    got |= {"voice.cry": here("cry"), "voice.crowd": here("crowd")}
    got |= {"voice.volley": here("volley-a"), "voice.volley.bow": here("volley-a", "volley-b", "volley-c"), "voice.volley.throw": here("volley-a", "volley-d")}
    return got | {f"voice.{t['name'].replace('-', '.', 1)}": here(t["name"]) for t in things() if t["language"] != "en"}


def check(out, got):
    bad, size = [], 0
    for t in things():
        f = f"cues/voice-{t['name']}.mp3"
        if f not in got:
            bad.append(f"voice {t['name']}: no file")
            continue
        size += (out / f).stat().st_size
        if abs(got[f]["lufs"] - LUFS) > 0.4:
            bad.append(f"{f}: {got[f]['lufs']} LUFS, wanted {LUFS}")
    print(f"the officer's new lines and the war cries: {size / 1e6:.2f} MB")
    return bad + ([f"they are {size / 1e6:.2f} MB, over {MB}"] if size > MB * 1e6 else [])
