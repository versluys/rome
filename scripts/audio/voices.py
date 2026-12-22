"""Five lines, spoken by free tools, then treated the same way so they carry like a shout over a field.

Each tool runs in its own Python environment because their needs clash. Round one: Eric heard one line
from each tool, preferred Chatterbox, and found it "a bit too rushed". Round two keeps those takes and
adds slower ones. Of the new takes an open speech recognizer drops those it cannot understand, and the
rest are ranked by how much they measure like a shout and how close they come to the wanted pace."""
import difflib
import hashlib
import json
import re
import shutil
import subprocess
import venv
from pathlib import Path

import numpy as np
from scipy import signal

import dsp
from dsp import SR

HERE = Path(__file__).parent
CPU = ["--extra-index-url", "https://download.pytorch.org/whl/cpu"]
TOOLS = {
    "qwen": {
        "script": "say_qwen.py", "minutes": 40,
        "pip": ["torch==2.8.0", "torchaudio==2.8.0", "qwen-tts==0.1.1"],
        "model": "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "revision": "5ecdb67327fd37bb2e042aab12ff7391903235d3",
        "credit": [{"source": "https://github.com/QwenLM/Qwen3-TTS", "title": "Qwen3-TTS (tool)", "author": "Alibaba Qwen team", "license": "Apache-2.0"},
                   {"source": "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "title": "Qwen3-TTS 1.7B VoiceDesign (model)", "author": "Alibaba Qwen team", "license": "Apache-2.0"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: described in our own words, no recording of a person given to the tool", "author": "Rome USA project", "license": "CC0 1.0"}]},
    "chatterbox": {
        "script": "say_chatterbox.py", "minutes": 60,
        "pip": ["setuptools<81", "chatterbox-tts==0.1.7"],
        "model": "ResembleAI/chatterbox", "revision": "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18",
        "credit": [{"source": "https://github.com/resemble-ai/chatterbox", "title": "Chatterbox (tool)", "author": "Resemble AI", "license": "MIT"},
                   {"source": "https://huggingface.co/ResembleAI/chatterbox", "title": "Chatterbox (model)", "author": "Resemble AI", "license": "MIT"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: a made-up one, first spoken by Qwen3-TTS (Apache-2.0)", "author": "Rome USA project", "license": "CC0 1.0"}]},
}
EAR = {"pip": ["faster-whisper==1.2.1"], "model": "Systran/faster-whisper-small", "revision": "536b0662742c02347bc0e980a01041f333bce120"}

LINES = {
    "hold": {"title": "\"Hold the line!\"", "text": "HOLD THE LINE!", "say": "Hold the line!", "mood": "Grim, commanding, stretching the word hold."},
    "charge": {"title": "\"Cavalry, charge!\"", "text": "CAVALRY! CHARGE!", "say": "Cavalry, charge!", "mood": "Fierce and exultant, the last word screamed long and loud."},
    "flank": {"title": "\"Our flank is failing!\"", "text": "OUR FLANK IS FAILING!", "say": "Our flank is failing!", "mood": "Alarmed, desperate, close to panic."},
    "pursue": {"title": "\"They are breaking! After them!\"", "text": "THEY ARE BREAKING! AFTER THEM!", "say": "They are breaking! After them!", "mood": "Triumphant and savage."},
    # Latin, read by an Italian voice, which says these words as Romans did: ahd AR-mah.
    "cry": {"title": "War cry: \"Ad arma!\"", "text": "AD ARMA! AD ARMA!", "say": "Ad arma! Ad arma!", "mood": "A savage call to arms, both times at full force.", "latin": True},
    # The same cry once, only as a source for the crowd: a crowd holds together better on short shouts.
    "chant": {"text": "AD ARMA!", "say": "Ad arma!", "mood": "A savage call to arms, one short violent shout.", "latin": True, "crowd": True},
}
# What Eric heard in round one, by the tag in the take's file name. The chants are the crowd's five voices.
HEARD = {"chatterbox": {"hold": ["52cbea5a"], "charge": ["564d0fa8"], "flank": ["201f11e3"], "pursue": ["9269d5aa"], "cry": ["7b3a60aa"],
                        "chant": ["30bd9e3c", "8d9da888", "6e1a9537", "a14200f0", "ee31a85a"]},
         "qwen": {"flank": ["5732bad6"], "cry": ["da0f3c35"]}}     # the two lines where he picked Qwen
# Round two: spellings that lean on the stressed word, so the time goes there and not between words.
SLOW = {
    "hold": ["Hold the line!", "Hooold the line!", "Hooold the liiine!", "Hold the liiiiine!"],
    "charge": ["Cavalry! Charge!", "Cavalry! Chaaarge!", "Cavalryyy! Chaaaarge!", "Caaavalry! Chaaaaaarge!"],
    "flank": ["Our flank is failing!", "Our flaaank is failing!", "Our flank is faaailing!", "Our flaaank is faaailing!"],
    "pursue": ["They are breaking! After them!", "They are breeeaking! After them!", "They are breeeaking! Aaafter them!", "They are breaking! Aaaafter theeem!"],
    "cry": ["Ad arma! Ad arma!", "Ad aaarma! Ad aaarma!", "Ad aaaaarma! Ad aaaaarma!", "AD AAARMA! AD AAARMA!"],
    "chant": ["Ad arma!", "Ad aaarma!", "Ad aaaaarma!", "AD AAARMA!"],
}
# A second set for the lines where the first gave a pace or a force too far off: the slow voice sample,
# but pushed as hard as in round one, because the first set lost force whenever it was pushed less.
SLOW_HARD = {
    "hold": ["HOLD the line!", "Hoold the line!", "HOOOLD THE LINE!", "Hold the liine!"],
    "flank": ["Our FLANK is failing!", "Our flaank is faailing!", "OUR FLANK IS FAAAILING!", "Our flank is faiiling!"],
    "pursue": ["They are BREAKING! After them!", "They are breaaking! After them!", "They are breeaking! Aafter them!", "THEY ARE BREAKING! AFTER THEM!"],
    "chant": ["AD AAARMA!", "AD AARMA!", "Ad aarma!", "AD ARMA!"],
}
LONGER = (1.25, 1.40)       # wanted length against the round one take
OFFICER = ("A Roman army officer in his forties. Very deep chest, rough, hoarse, gravelly male voice. He is SHOUTING at the very top of his lungs "
           "across a wide, noisy battlefield so that hundreds of men can hear him. Full-force screaming, strained vocal cords, high effort, "
           "raw anger. Never calm, never a narrator, no reading tone. ")
RANKER = ("A veteran soldier in his thirties, harsh, raspy, middle-pitched male voice. He is YELLING as loudly as a man can, "
          "throat tearing, in the open air, to men far away. Violent, urgent, breathless. Never calm, never a narrator. ")
YOUTH = ("A young soldier of twenty, bright, hard, high male voice, SCREAMING at full force in the middle of a battle, voice cracking. "
         "Not calm, not a narrator. ")
REFERENCE = "SHIELDS UP! STAND YOUR GROUND! Do not give them one step! KEEP THE RANKS CLOSED! STRIKE! STRIKE AND HOLD!"


def jobs(tool, takes):
    """What each tool is asked to say: the takes heard in round one again, then the slower ones, one of
    every line first so none is left out if time ends."""
    out = []
    for n in range(12):
        for k, L in LINES.items():
            latin = L.get("latin")
            if n >= (10 if L.get("crowd") else 5):
                continue
            j = {"line": k, "seed": 1000 + 37 * n, "longest": 6, "must": n == 0}
            if tool == "qwen":
                voice = [OFFICER, RANKER, YOUTH][n % 3] if latin else OFFICER
                j |= {"text": L["text"], "language": "Italian" if latin else "English", "voice": voice + L["mood"]}
            else:
                j |= {"text": L["text"] if latin else L["say"], "language": "it" if latin else "en", "push": [0.9, 1.3, 0.7][n % 3], "cfg": [0.3, 0.35, 0.5][n % 3],
                      "reference": n % (3 if latin else 1)}
            out.append(j)
    refs = [Path(j["out"]).name for j in jobs("qwen", takes) if j["line"] == "reference"] if tool == "chatterbox" else []
    if tool == "qwen":          # voices for Chatterbox to copy: made up here, so no real person is imitated
        made = [{"line": "reference", "seed": 7 + i, "longest": 14, "must": True, "text": REFERENCE, "language": "English", "voice": v}
                for i, v in enumerate((RANKER, OFFICER, YOUTH))]
        out = made + out
    if tool == "chatterbox":    # slower: less push, a looser hold on the text, and a voice sample that is itself slower
        for lines, seed, ways in ((SLOW, 5000, [(0.7, 0.2, 3), (1.0, 0.15, 3), (0.5, 0.15, 0)]), (SLOW_HARD, 7000, [(1.3, 0.2, 3), (1.3, 0.3, 3), (1.1, 0.3, 3)])):
            for n in range(12):
                for k, texts in lines.items():
                    push, cfg, ref = ways[n // 4]
                    out.append({"line": f"{k}-slow", "seed": seed + 41 * n, "longest": 8, "must": n < 2, "text": texts[n % 4],
                                "language": "it" if LINES[k].get("latin") else "en", "push": push, "cfg": cfg, "reference": ref})
    # A take is named by everything that shaped it, so a run makes only what is new or changed.
    for j in out:
        if "reference" in j:        # number 3 is the first voice slowed down: the same man, speaking slower
            j["reference"] = str(takes / (refs[j["reference"]] if j["reference"] < 3 else f"slowed-{refs[0]}"))
        tag = hashlib.sha1(json.dumps([TOOLS[tool]["revision"], {**j, "reference": Path(j.get("reference", "")).name}], sort_keys=True).encode()).hexdigest()[:8]
        j["out"] = str(takes / f"{tool}-{j['line']}-{tag}.wav")
    heard = {f"{tool}-{k}-{t}" for k, ts in HEARD[tool].items() for t in ts}
    return [j for j in out if j["line"] == "reference" or j["line"].endswith("-slow") or Path(j["out"]).stem in heard]


def env(cache, name, pips):
    """A Python environment for one tool, remade when its list of packages changes."""
    tag = hashlib.sha1(json.dumps(pips).encode()).hexdigest()[:8]
    d = cache / "envs" / f"{name}-{tag}"
    py = d / "bin" / "python"
    if not (d / "ready").exists():
        shutil.rmtree(d, ignore_errors=True)
        venv.create(d, with_pip=True)
        subprocess.run([py, "-m", "pip", "install", "-q", "--no-cache-dir", *CPU, *pips], check=True)
        (d / "ready").touch()
    return py


def close(a, b):
    """How near two lines of text are, 0 to 1, ignoring case and stops."""
    f = lambda s: re.sub(r"[^a-z ]", "", s.lower().replace("ch", "c").replace("ph", "f")).split()
    return difflib.SequenceMatcher(None, " ".join(f(a)), " ".join(f(b))).ratio()


def trim(x, floor=0.03):
    k = SR // 100
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, "same"))
    on = np.flatnonzero(e > floor * e.max())
    return dsp.fade(x[max(0, on[0] - k):on[-1] + 4 * k], 0.004, 0.06)


def tone(x):
    """Middle pitch of the voice in Hz, by matching the sound against itself a moment later."""
    y = signal.resample_poly(x, 1, 4)
    sr, f = SR // 4, []
    for i in range(0, len(y) - 600, 220):
        w = y[i:i + 600] * np.hanning(600)
        if np.sqrt((w ** 2).mean()) < 0.15 * np.sqrt((y ** 2).mean()):
            continue
        a = np.fft.irfft(np.abs(np.fft.rfft(w, 2048)) ** 2)[:300]
        lo = sr // 500
        k = lo + int(np.argmax(a[lo:sr // 75]))
        if a[k] > 0.35 * a[0]:
            f.append(sr / k)
    return float(np.median(f)) if f else 0.0


def effort(x):
    """Shouting moves energy from below 600 Hz to between 1 and 4 kHz. Difference in dB."""
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return float(10 * np.log10(p[(f > 1000) & (f < 4000)].sum() / p[(f > 80) & (f < 600)].sum()))


def pace(x):
    """Seconds of speech, and seconds of silence between words (only silences of 60 ms or more count)."""
    k = SR // 100
    x = trim(x)
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, "same"))[::k]
    quiet = np.concatenate([[0], (e < 0.05 * e.max()).astype(int), [0]])
    edges = np.flatnonzero(np.diff(quiet)).reshape(-1, 2)
    holes = [(a, b) for a, b in edges if b - a >= 6 and a > 0 and b < len(e)]
    return len(x) / SR - sum(b - a for a, b in holes) / 100, sum(b - a for a, b in holes) / 100, [(a * k, b * k) for a, b in holes]


def stretch(x, longer):
    """Make a take `longer` times as long with its pitch kept. Only speech is stretched; the silences stay."""
    x = trim(x)
    said, hush, holes = pace(x)
    tempo = said / (longer * (said + hush) - hush)
    out, at = [], 0
    for a, b in [*holes, (len(x), len(x))]:
        out.append(dsp.fade(dsp.through(np.pad(x[at:a], (0, 2048)), f"rubberband=tempo={tempo:.4f}:formant=preserved")[:int((a - at) / tempo)], 0.002, 0.01))
        out.append(x[a:b])
        at = b
    return trim(np.concatenate(out))


def attack(x):
    """How sharp the consonants are: the mean of the fastest 10 ms rises in level, dB. Smearing lowers it."""
    k = SR // 200
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, "same"))[::SR // 1000]
    d = 20 * np.log10(e / e.max() + 1e-3)
    return float(np.sort(d[10:] - d[:-10])[-25:].mean())


def clear(x):
    """How far the voice's tones stand above the noise between them, dB. Smearing lowers it."""
    f, _, z = signal.stft(x, SR, nperseg=2048, noverlap=1536)
    p = np.abs(z[(f > 200) & (f < 4000)]) ** 2
    w = p.sum(0)
    flat = np.exp(np.log(p + 1e-12).mean(0)) / (p.mean(0) + 1e-12)
    return float(-10 * np.log10((flat * w).sum() / w.sum()))


def shout(x, distance=14.0, room=True):
    """The same treatment for every tool: lift a low voice towards shouting pitch, squeeze, roughen, take
    out the chest boom of a close microphone, then set it out of doors at `distance` metres."""
    f0 = tone(x)
    up = float(np.clip(12 * np.log2(215 / f0), 0, 4)) if f0 else 0.0
    if up > 0.3:
        x = dsp.through(x, f"rubberband=pitch={2 ** (up / 12):.5f}:formant=preserved")
    x = dsp.filt(dsp.norm(x), "highpass", 170)
    x = dsp.bell(dsp.bell(x, 260, -4, 0.8), 2700, 6, 0.7)
    k = int(0.012 * SR)
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, "same")) + 1e-4
    x = dsp.norm(x * (e / e.max()) ** -0.3 * np.clip(e / e.max() / 0.03, 0, 1))    # gently, and hush the gaps
    x = np.tanh(1.4 * x) + 0.12 * dsp.filt(np.abs(x) * x, "highpass", 1500)
    x = trim(x)
    if not room:
        return x
    y = dsp.far(np.pad(x, (0, int(0.55 * SR))), distance, distance)
    slap = int(0.21 * SR)
    y[slap:] += 0.07 * dsp.filt(y[:-slap], "lowpass", 1800)
    return dsp.echo(y, dsp.space(0.8, 31, 250, 3000), 0.09)[:len(y)]


def crowd(takes, seed, men=60):
    """One man calls, then many answer twice. Every man is one of the takes moved in pitch, size of mouth,
    speed, place and time. Real crowds are never together, so each man starts a little early or late."""
    r = np.random.default_rng(seed)
    dry = [trim(shout(t, room=False)) for t in takes]
    dry = [d / np.sqrt((d ** 2).mean()) * 0.1 for d in dry]
    longest = float(np.median([len(d) for d in dry])) / SR
    gap = longest + 0.35
    bus = dsp.Bus(0.2 + 3 * gap + 1.4)
    bus.add(dsp.far(dry[0], 9, 9), 0.05, 1.0, 0.0)
    for i in range(men):
        s, body, speed = r.normal(-2.0, 2.0), r.random() < 0.5, r.uniform(0.94, 1.07)
        d = dsp.through(dry[i % len(dry)], f"rubberband=pitch={2 ** (s / 12):.5f}:tempo={speed:.4f}:formant={'preserved' if body else 'shifted'}")
        far = r.uniform(8, 40)
        late = r.normal(0, 0.055) + far / 343
        pan = float(np.clip(r.normal(0, 0.5), -0.95, 0.95))
        for k in (1, 2):
            bus.add(dsp.far(d, far), max(0, 0.05 + k * gap + late + r.normal(0, 0.02)), (0.8 if k == 1 else 1.0) * r.uniform(0.6, 1), pan)
    x = dsp.echo(bus.b, dsp.space(1.0, 19, 220, 3200, early=0.3), 0.16)[:bus.n]
    p = np.percentile(np.abs(x), 99.7)
    return dsp.fade(np.tanh(0.9 * x / p), 0.005, 0.5)


def hear(cache, files):
    """What the recognizer hears in each file: {path: text}."""
    py = env(cache, "ear", EAR["pip"])
    plan = cache / "hear.json"
    plan.write_text(json.dumps({**EAR, "models": str(cache / "models" / "ear"), "out": str(cache / "heard.json"),
                                "jobs": [{"file": str(f), "language": lang} for f, lang in files]}))
    subprocess.run([py, HERE / "tools" / "hear.py", plan], check=True)
    return json.loads((cache / "heard.json").read_text())


def make_takes(cache, tool):
    T = TOOLS[tool]
    takes = cache / "takes"
    takes.mkdir(parents=True, exist_ok=True)
    todo = jobs(tool, takes)
    for f in set(takes.glob(f"{tool}-*")) - {Path(j["out"]) for j in todo}:
        f.unlink()
    if any(not Path(j["out"]).exists() for j in todo):
        for f in takes.glob("qwen-reference-*.wav"):
            dsp.write_raw(stretch(dsp.load(f), 1.25), takes / f"slowed-{f.name}", ["-c:a", "pcm_s16le"])
        py = env(cache, tool, T["pip"])
        plan, models = cache / f"{tool}.plan.json", cache / "models" / tool
        plan.write_text(json.dumps({"model": T["model"], "revision": T["revision"], "minutes": T["minutes"], "models": str(models), "jobs": todo}))
        subprocess.run([py, HERE / "tools" / T["script"], plan], check=True)
        shutil.rmtree(cache / "models", ignore_errors=True)            # several GB; the takes are what we keep
        shutil.rmtree(cache / "envs", ignore_errors=True)
    return takes


def slower(cache, takes, now):
    """The slower takes of each line, best first. `now` holds the round one take(s) of each line, which set
    the wanted pace. The best four are treated and heard again, because treatment can blur a word."""
    lang = lambda k: "it" if LINES[k].get("latin") else "en"
    files = {k: sorted(takes.glob(f"chatterbox-{k}-slow-*.wav")) for k in SLOW}
    heard = hear(cache, [(f, lang(k)) for k, fs in files.items() for f in fs])
    ranked = {}
    for k, fs in files.items():
        said0, hush0 = np.median([pace(x)[:2] for x in now[k]], axis=0)
        e0 = float(np.median([effort(trim(x)) for x in now[k]]))
        print(f"  {k}: round one {said0 + hush0:.2f} s (silence {hush0:.2f}), effort {e0:+.1f} dB")
        rows = []
        for f in fs:
            x = trim(dsp.load(f))
            c, f0, e, (said, hush, _) = close(heard[str(f)], LINES[k]["say"]), tone(x), effort(x), pace(x)
            longer = (said + hush) / (said0 + hush0)
            off = 2.5 * max(0, LONGER[0] - longer) + max(0, longer - LONGER[1]) + max(0, hush - hush0 - 0.12)
            score = 40 * min(c, 0.95) + e - 2 * max(0, e0 - 2 - e) + 0.04 * min(f0, 300) - 0.08 * max(0, f0 - 360) - 40 * off
            rows.append((score, f, c))
            print(f"    {f.stem[11:]:22s} score {score:5.1f}  {longer:.2f}x as long, {said + hush:.2f} s (silence {hush:.2f})  effort {e:+5.1f} dB  pitch {f0:4.0f} Hz  match {c:.2f}  heard: {heard[str(f)][:50]}")
        rows.sort(key=lambda q: -q[0])
        ranked[k] = [q[1] for q in rows if q[2] >= (0.8 if k == "chant" else 0.85) and q[0] > 25] or [rows[0][1]]
    tries = cache / "tries"
    tests = {(k, f): tries / f"{f.stem}.mp3" for k, fs in ranked.items() if not LINES[k].get("crowd") for f in fs[:4]}
    for (k, f), out in tests.items():
        dsp.ship(shout(dsp.load(f)), out, -16.0, kbps=112)
    again = hear(cache, [(out, lang(k)) for (k, _), out in tests.items()])
    for (k, f), out in tests.items():
        tests[(k, f)] = close(again[str(out)], LINES[k]["say"])
        print(f"    treated {f.stem[11:]:22s} match {tests[(k, f)]:.2f}  heard: {again[str(out)][:60]}")
    for k, fs in ranked.items():
        ranked[k] = sorted(fs, key=lambda f: -min(tests.get((k, f), 0), 0.92))     # a stable sort keeps the first order among equals
    return ranked
