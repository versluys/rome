"""Five lines, spoken by free tools, then treated the same way so they carry like a shout over a field.

Each tool runs in its own Python environment because their needs clash. A tool makes several takes of a
line. An open speech recognizer drops the takes it cannot understand, and of the rest we keep the one
that measures most like shouting: higher voice, more energy between 1 and 4 kHz."""
import difflib
import hashlib
import json
import re
import shutil
import subprocess
import sys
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
        "letter": "a", "label": "A", "script": "say_qwen.py", "minutes": 40,
        "pip": ["torch==2.8.0", "torchaudio==2.8.0", "qwen-tts==0.1.1"],
        "model": "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "revision": "5ecdb67327fd37bb2e042aab12ff7391903235d3",
        "how": "Qwen3-TTS, a free voice model that builds a new voice from a description in words.",
        "credit": [{"source": "https://github.com/QwenLM/Qwen3-TTS", "title": "Qwen3-TTS (tool)", "author": "Alibaba Qwen team", "license": "Apache-2.0"},
                   {"source": "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "title": "Qwen3-TTS 1.7B VoiceDesign (model)", "author": "Alibaba Qwen team", "license": "Apache-2.0"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: described in our own words, no recording of a person given to the tool", "author": "Rome USA project", "license": "CC0 1.0"}]},
    "chatterbox": {
        "letter": "b", "label": "B", "script": "say_chatterbox.py", "minutes": 30,
        "pip": ["setuptools<81", "chatterbox-tts==0.1.7"],
        "model": "ResembleAI/chatterbox", "revision": "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18",
        "how": "Chatterbox, a free voice model with a setting for intensity, copying a made-up voice from tool A.",
        "credit": [{"source": "https://github.com/resemble-ai/chatterbox", "title": "Chatterbox (tool)", "author": "Resemble AI", "license": "MIT"},
                   {"source": "https://huggingface.co/ResembleAI/chatterbox", "title": "Chatterbox (model)", "author": "Resemble AI", "license": "MIT"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: a made-up one, first spoken by Qwen3-TTS (Apache-2.0)", "author": "Rome USA project", "license": "CC0 1.0"}]},
    "parler": {
        "letter": "c", "label": "C", "script": "say_parler.py", "minutes": 25,
        "pip": ["torch==2.6.0", "torchaudio==2.6.0", "soundfile", "sentencepiece==0.2.0", "git+https://github.com/huggingface/parler-tts.git@d108732cd57788ec86bc857d99a6cabd66663d68"],
        "after": ["protobuf==4.25.8"],      # one of its needs asks for an older protobuf that the text reader cannot use
        "model": "parler-tts/parler-tts-mini-v1.1", "revision": "fbb2dd281092c5b414ef29cf9d8895f386f1feef",
        "how": "Parler-TTS, a free voice model trained on audiobooks, asked in words to shout.",
        "credit": [{"source": "https://github.com/huggingface/parler-tts", "title": "Parler-TTS (tool)", "author": "Hugging Face", "license": "Apache-2.0"},
                   {"source": "https://huggingface.co/parler-tts/parler-tts-mini-v1.1", "title": "Parler-TTS Mini v1.1 (model)", "author": "Hugging Face", "license": "Apache-2.0"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: described in our own words, no named speaker", "author": "Rome USA project", "license": "CC0 1.0"}]},
}
EAR = {"pip": ["faster-whisper==1.2.1"], "model": "Systran/faster-whisper-small", "revision": "536b0662742c02347bc0e980a01041f333bce120"}

LINES = {
    "hold": {"title": "\"Hold the line!\"", "text": "HOLD THE LINE!", "say": "Hold the line!", "mood": "Grim, commanding, stretching the word hold."},
    "charge": {"title": "\"Cavalry, charge!\"", "text": "CAVALRY! CHARGE!", "say": "Cavalry, charge!", "mood": "Fierce and exultant, the last word screamed long and loud."},
    "flank": {"title": "\"Our flank is failing!\"", "text": "OUR FLANK IS FAILING!", "say": "Our flank is failing!", "mood": "Alarmed, desperate, close to panic."},
    "pursue": {"title": "\"They are breaking! After them!\"", "text": "THEY ARE BREAKING! AFTER THEM!", "say": "They are breaking! After them!", "mood": "Triumphant and savage."},
    # Latin, spelled for an Italian reader so the c is hard, as Romans said it: MEE-les, FAH-kee-em FEH-ree.
    "cry": {"title": "War cry: \"Miles, faciem feri!\"", "text": "Miles! Fachiem feri!", "say": "Miles, faciem feri!", "mood": "A savage war cry.", "latin": True},
}
OFFICER = ("A Roman army officer in his forties. Very deep chest, rough, hoarse, gravelly male voice. He is SHOUTING at the very top of his lungs "
           "across a wide, noisy battlefield so that hundreds of men can hear him. Full-force screaming, strained vocal cords, high effort, "
           "raw anger. Never calm, never a narrator, no reading tone. ")
RANKER = ("A veteran soldier in his thirties, harsh, raspy, middle-pitched male voice. He is YELLING as loudly as a man can, "
          "throat tearing, in the open air, to men far away. Violent, urgent, breathless. Never calm, never a narrator. ")
YOUTH = ("A young soldier of twenty, bright, hard, high male voice, SCREAMING at full force in the middle of a battle, voice cracking. "
         "Not calm, not a narrator. ")
REFERENCE = "SHIELDS UP! STAND YOUR GROUND! Do not give them one step! KEEP THE RANKS CLOSED! STRIKE! STRIKE AND HOLD!"
PARLER = ("A man with a deep, rough voice is shouting very loudly and angrily at the top of his lungs. His tone is extremely expressive and animated, "
          "high-pitched for a man, and he speaks fast. The recording is very clear, with very close sound and no background noise.")


def jobs(tool, takes):
    """What each tool is asked to say. One take of every line comes first, so none is left out if time ends."""
    out = []
    for n in range(12):
        for k, L in LINES.items():
            latin = L.get("latin")
            if n >= (9 if latin else 5):
                continue
            j = {"line": k, "seed": 1000 + 37 * n, "longest": 6, "must": n == 0}
            if tool == "qwen":
                voice = [OFFICER, RANKER, YOUTH][n % 3] if latin else OFFICER
                j |= {"text": L["text"], "language": "Italian" if latin else "English", "voice": voice + L["mood"]}
            elif tool == "chatterbox":
                j |= {"text": L["text"] if latin else L["say"], "language": "it" if latin else "en", "push": [0.9, 1.3, 0.7][n % 3], "cfg": [0.3, 0.35, 0.5][n % 3],
                      "reference": str(takes / f"qwen-reference-{n % (3 if latin else 1)}.wav")}
            else:
                j |= {"text": "Mee-less! Fah-kee-em, feh-ree!" if latin else L["say"], "voice": PARLER}
            out.append(j)
    if tool == "qwen":          # voices for Chatterbox to copy: made up here, so no real person is imitated
        refs = [{"line": "reference", "seed": 7 + i, "longest": 14, "must": True, "text": REFERENCE, "language": "English", "voice": v}
                for i, v in enumerate((RANKER, OFFICER, YOUTH))]
        out = refs + out
    count = {}
    for j in out:
        i = count[j["line"]] = count.get(j["line"], -1) + 1
        j["out"] = str(takes / f"{tool}-{j['line']}-{i}.wav")
    return out


def env(cache, name, pips, after=()):
    """A Python environment for one tool, remade when its list of packages changes."""
    tag = hashlib.sha1(json.dumps([pips, *after]).encode()).hexdigest()[:8]
    d = cache / "envs" / f"{name}-{tag}"
    py = d / "bin" / "python"
    if not (d / "ready").exists():
        shutil.rmtree(d, ignore_errors=True)
        venv.create(d, with_pip=True)
        subprocess.run([py, "-m", "pip", "install", "-q", "--no-cache-dir", *CPU, *pips], check=True)
        if after:
            subprocess.run([py, "-m", "pip", "install", "-q", "--no-cache-dir", *after], check=True)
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
    x = dsp.norm(x * (e / e.max()) ** -0.5 * np.clip(e / e.max() / 0.03, 0, 1))    # 2 to 1, and hush the gaps
    x = np.tanh(2.0 * x) / 1.2 + 0.12 * dsp.filt(np.abs(x) * x, "highpass", 1500)
    x = trim(x)
    if not room:
        return x
    y = np.pad(dsp.far(np.pad(x, (0, int(0.55 * SR))), distance, distance), (0, 0))
    slap = int(0.21 * SR)
    y[slap:] += 0.07 * dsp.filt(y[:-slap], "lowpass", 1800)
    return dsp.echo(y, dsp.space(0.8, 31, 250, 3000), 0.09)[:len(y)]


def crowd(takes, seed, seconds=4.6, men=60):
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
        s, body, speed = r.normal(-0.5, 2.0), r.random() < 0.5, r.uniform(0.94, 1.07)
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
    # Takes are kept between runs; a change in what is asked makes a new set.
    mark, sig = takes / f"{tool}.json", json.dumps([T["model"], T["revision"], todo])
    if not mark.exists() or mark.read_text() != sig:
        for f in takes.glob(f"{tool}-*.wav"):
            f.unlink()
        py = env(cache, tool, T["pip"], T.get("after", ()))
        plan = cache / f"{tool}.plan.json"
        models = cache / "models" / tool
        plan.write_text(json.dumps({"model": T["model"], "revision": T["revision"], "minutes": T["minutes"], "models": str(models), "jobs": todo}))
        subprocess.run([py, HERE / "tools" / T["script"], plan], check=True)
        shutil.rmtree(models, ignore_errors=True)            # several GB; the takes are what we keep
        shutil.rmtree(cache / "envs", ignore_errors=True)
        mark.write_text(sig)
    return {k: sorted(takes.glob(f"{tool}-{k}-*.wav")) for k in LINES}


def choose(cache, takes):
    """Rank the takes of each line, best first, and print the table."""
    every = [(f, "it" if k == "cry" else "en") for k, fs in takes.items() for f in fs]
    heard = hear(cache, every)
    best = {}
    for k, fs in takes.items():
        rows = []
        for f in fs:
            x = trim(dsp.load(f))
            c = close(heard[str(f)], LINES[k]["say"])
            f0, e, s = tone(x), effort(x), len(x) / SR
            fits = 0.6 < s < 4.5
            rows.append((min(c, 0.9 if k != "cry" else 0.7) * 30 + e + 0.04 * min(f0, 330) - (0 if fits else 40), f, c, f0, e, s))
        rows.sort(key=lambda r: -r[0])
        for sc, f, c, f0, e, s in rows:
            print(f"    {f.name:24s} match {c:.2f}  pitch {f0:4.0f} Hz  effort {e:+5.1f} dB  {s:.1f} s  heard: {heard[str(f)][:60]}")
        best[k] = [r[1] for r in rows if r[2] >= (0.4 if k == "cry" else 0.7)] or [r[1] for r in rows[:1]]
    return best
