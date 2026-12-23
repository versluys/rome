"""Five lines, spoken by free tools, then treated the same way so they carry like a shout over a field.

Each tool runs in its own Python environment because their needs clash. Round one: Eric heard one line
from each tool and preferred Chatterbox, "but a bit too rushed". Round two: slower takes. Round three: he
wants "a bit more toughness" like Qwen's, "a bit of desperation". So Qwen makes up one new man, hoarse and
desperate, and Chatterbox speaks every line in his voice. An open speech recognizer drops the takes it
cannot understand; the rest are ranked by force, by pace and by how close they stay to that one voice."""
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
        "script": "say_qwen.py", "minutes": 35,
        "pip": ["torch==2.8.0", "torchaudio==2.8.0", "qwen-tts==0.1.1"],
        "model": "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "revision": "5ecdb67327fd37bb2e042aab12ff7391903235d3",
        "credit": [{"source": "https://github.com/QwenLM/Qwen3-TTS", "title": "Qwen3-TTS (tool)", "author": "Alibaba Qwen team", "license": "Apache-2.0"},
                   {"source": "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "title": "Qwen3-TTS 1.7B VoiceDesign (model)", "author": "Alibaba Qwen team", "license": "Apache-2.0"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: described in our own words, no recording of a person given to the tool", "author": "Rome USA project", "license": "CC0 1.0"}]},
    "chatterbox": {
        "script": "say_chatterbox.py", "minutes": 85,
        "pip": ["setuptools<81", "chatterbox-tts==0.1.7"],
        "model": "ResembleAI/chatterbox", "revision": "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18",
        "credit": [{"source": "https://github.com/resemble-ai/chatterbox", "title": "Chatterbox (tool)", "author": "Resemble AI", "license": "MIT"},
                   {"source": "https://huggingface.co/ResembleAI/chatterbox", "title": "Chatterbox (model)", "author": "Resemble AI", "license": "MIT"},
                   {"source": "scripts/audio/voices.py", "title": "The voice: a made-up one, first spoken by Qwen3-TTS (Apache-2.0)", "author": "Rome USA project", "license": "CC0 1.0"}]},
}
EAR = {"pip": ["faster-whisper==1.2.1"], "model": "Systran/faster-whisper-small", "revision": "536b0662742c02347bc0e980a01041f333bce120"}

ALIKE = ["torch==2.8.0", "setuptools<81", "librosa==0.11.0", "resemblyzer==0.1.4"]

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
OFFICER = ("A Roman army officer in his forties. Very deep chest, rough, hoarse, gravelly male voice. He is SHOUTING at the very top of his lungs "
           "across a wide, noisy battlefield so that hundreds of men can hear him. Full-force screaming, strained vocal cords, high effort, "
           "raw anger. Never calm, never a narrator, no reading tone. ")
RANKER = ("A veteran soldier in his thirties, harsh, raspy, middle-pitched male voice. He is YELLING as loudly as a man can, "
          "throat tearing, in the open air, to men far away. Violent, urgent, breathless. Never calm, never a narrator. ")
YOUTH = ("A young soldier of twenty, bright, hard, high male voice, SCREAMING at full force in the middle of a battle, voice cracking. "
         "Not calm, not a narrator. ")
REFERENCE = "SHIELDS UP! STAND YOUR GROUND! Do not give them one step! KEEP THE RANKS CLOSED! STRIKE! STRIKE AND HOLD!"
# Round three: the man every Chatterbox line now copies.
LAST_STAND = ["His men are dying around him. He is hoarse, strained, ragged, at the end of his strength, but he is not beaten and will not give in. "
              "Desperate, his voice tears and breaks on the loudest words.",
              "He has been screaming for hours and his throat is torn to gravel. He is losing his men and he knows it. Desperate fury, gasping for breath "
              "between shouts, pleading and commanding at once, refusing to die."]
TOUGH_WORDS = "HOLD THEM! STAY ON YOUR FEET! They are killing us! NOT ONE STEP BACK! We are not finished! FIGHT! FIGHT!"
# Two samples for Chatterbox to copy: the new man (the most forceful of 14 takes and the closest to Eric's Qwen
# picks), and those two Qwen picks themselves joined up. The one that gives the better lines speaks them all.
SAMPLES = {"new": "qwen-tough-8b455e70.wav", "liked": "liked-qwen.wav"}

RANK, YOUNG = "qwen-reference-7b3d19fe.wav", "qwen-reference-17e13d05.wav"
E3 = {"longest": 6, "must": False}
# The takes Eric picked in rounds one and two, with everything that shaped them, so that they can be made again.
PICKED = {
    "qwen": [
        {"line": "reference", "seed": 7, "longest": 14, "must": True, "text": REFERENCE, "language": "English", "voice": RANKER},
        {"line": "reference", "seed": 9, "longest": 14, "must": True, "text": REFERENCE, "language": "English", "voice": YOUTH},
        {**E3, "line": "flank", "seed": 1074, "text": LINES["flank"]["text"], "language": "English", "voice": OFFICER + LINES["flank"]["mood"]},
        {**E3, "line": "cry", "seed": 1111, "text": LINES["cry"]["text"], "language": "Italian", "voice": OFFICER + LINES["cry"]["mood"]}],
    "chatterbox": [
        {"longest": 8, "must": False, "line": "hold-slow", "seed": 7205, "text": "Hoold the line!", "language": "en", "push": 1.3, "cfg": 0.3, "reference": f"slowed-{RANK}"},
        *({**E3, "line": k, "seed": n, "text": LINES[k]["say"], "language": "en", "push": 1.3, "cfg": 0.35, "reference": RANK} for k, n in (("charge", 1148), ("flank", 1037), ("pursue", 1037))),
        *({"longest": 6, "must": n == 1000, "line": "chant", "seed": n, "text": "AD ARMA!", "language": "it", "push": p, "cfg": c, "reference": w}
          for n, p, c, w in ((1185, 0.7, 0.5, YOUNG), (1296, 0.7, 0.5, YOUNG), (1222, 0.9, 0.3, RANK), (1000, 0.9, 0.3, RANK), (1333, 0.9, 0.3, RANK)))],
}
# Their tags, in the order they are used. "hold" is his slower take, "charge" is this take stretched.
HEARD = {"chatterbox": {"hold": ["slow-6338e127"], "charge": ["564d0fa8"], "flank": ["201f11e3"], "pursue": ["9269d5aa"],
                        "chant": ["30bd9e3c", "8d9da888", "6e1a9537", "a14200f0", "ee31a85a"]},
         "qwen": {"flank": ["5732bad6"], "cry": ["da0f3c35"]}}
# Seconds of speech in the versions he picked: the pace to keep. The crowd's is one shout.
PACE = {"hold": 1.06, "charge": 1.61, "flank": 1.11, "pursue": 1.95, "cry": 1.82, "chant": 0.67}
TOUGH_LINES = {
    "hold": ["Hoold the line!", "HOLD THE LINE!", "Hold the line!"],
    "charge": ["Cavalry! CHARGE!", "CAVALRY! CHARGE!", "Cavalry, chaarge!"],
    "flank": ["Our flank is failing!", "OUR FLANK IS FAILING!", "Our FLANK is failing!"],
    "pursue": ["They are breaking! After them!", "THEY ARE BREAKING! AFTER THEM!", "They are BREAKING! AFTER THEM!"],
    "cry": ["AD ARMA! AD ARMA!", "Ad arma! Ad arma!", "AD AARMA! AD AARMA!"],
    "chant": ["AD ARMA!", "Ad arma!", "AD ARMA!"],
}


def jobs(tool, takes):
    """What each tool is asked to say: the takes Eric picked, then the new ones, one of every line first so
    that none is left out if time ends."""
    out = [dict(j) for j in PICKED[tool]]
    if tool == "qwen":
        out += [{"line": "tough", "seed": 300 + 11 * n, "longest": 14, "must": n < 4, "text": TOUGH_WORDS, "language": "English", "voice": OFFICER + LAST_STAND[n % 2]} for n in range(14)]
    else:
        for n in range(30):
            for k, texts in TOUGH_LINES.items():
                push, cfg = [(1.3, 0.35), (1.0, 0.3), (1.6, 0.35), (1.3, 0.5)][n // 2 % 4]
                name = ["new", "liked"][n % 2]
                out.append({"line": f"{k}-{name}", "seed": 9000 + 43 * n, "longest": 7, "must": n < 4, "text": texts[n // 2 % 3],
                            "language": "it" if LINES[k].get("latin") else "en", "push": push, "cfg": cfg, "reference": SAMPLES[name]})
    # A take is named by everything that shaped it, so a run makes only what is new or changed.
    for j in out:
        tag = hashlib.sha1(json.dumps([TOOLS[tool]["revision"], {**j, "reference": j.get("reference", "")}], sort_keys=True).encode()).hexdigest()[:8]
        j["out"] = str(takes / f"{tool}-{j['line']}-{tag}.wav")
        if "reference" in j:
            j["reference"] = str(takes / j["reference"])
    return out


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


def track(x):
    """The voice's pitch (Hz) and how clean its tone is (dB of tone over noise: lower is hoarser), every 10 ms
    where there is a voice, with the time of each reading in samples."""
    y, sr = signal.resample_poly(dsp.filt(x, "lowpass", 4500), 1, 4), SR // 4
    w = int(0.04 * sr)
    win = np.hanning(w)
    own = np.fft.irfft(np.abs(np.fft.rfft(win, 4096)) ** 2)[:w // 2]
    own, loud = own / own[0], np.sqrt((y ** 2).mean())
    lo, hi, rows = sr // 520, sr // 120, []
    for i in range(0, len(y) - w, sr // 100):
        q = y[i:i + w] - y[i:i + w].mean()
        if np.sqrt((q ** 2).mean()) < 0.25 * loud:
            continue
        a = np.fft.irfft(np.abs(np.fft.rfft(q * win, 4096)) ** 2)[:w // 2]
        a = a / a[0] / own
        k = lo + int(np.argmax(a[lo:hi]))
        c = float(np.clip(a[k], 0.01, 0.999))
        if c > 0.4:
            rows.append(((i + w // 2) * 4, sr / k, 10 * np.log10(c / (1 - c))))
    return np.array(rows) if rows else np.array([[0, 250.0, 0.0]])


def manner(x):
    """The measures that set the Qwen lines he likes apart from the Chatterbox lines: more force, more pitch
    movement. Also pitch and hoarseness."""
    q = track(x)
    return {"effort_db": round(effort(x), 1), "pitch_hz": round(float(np.median(q[:, 1]))), "pitch_moves": round(float(np.std(12 * np.log2(q[:, 1] / np.median(q[:, 1])))), 1),
            "tone_over_noise_db": round(float(q[:, 2].mean()), 1)}


def rasp(x, seed=5):
    """Roughness and strain laid on a take. A strained throat beats at half its pitch, wavers from one pulse to
    the next, and leaks breath. So: a wobble in level at half the pitch, a tiny unsteadiness in time, and hiss
    that rises and falls with the voice. No clipping."""
    r = np.random.default_rng(seed)
    x = dsp.norm(x)
    q = track(x)
    n = np.arange(len(x))
    f0 = np.interp(n, q[:, 0], signal.medfilt(q[:, 1], 5) if len(q) >= 5 else q[:, 1])
    k = SR // 60
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, "same"))
    e = e / e.max()
    slow = lambda hz: (lambda z: z / z.std())(dsp.filt(r.standard_normal(len(x)), "lowpass", hz, 1))
    beat = np.sin(2 * np.pi * np.cumsum(f0 / 2) / SR + 0.6 * slow(12))
    depth = 0.30 * np.clip(e * 1.6, 0, 1) * np.clip(0.75 + 0.35 * slow(5), 0.2, 1.2)
    y = x * (1 + depth * beat) / (1 + 0.4 * depth)
    y = np.interp(n + 0.00003 * SR * slow(90), n, y)
    hiss = dsp.filt(dsp.filt(r.standard_normal(len(x)), "highpass", 1300, 2), "lowpass", 4500, 2)
    y = y + 0.055 * hiss / hiss.std() * e ** 1.2 * (1 + 0.7 * beat)
    return dsp.bell(y, 3000, 3, 0.8)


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
        for f in takes.glob(RANK):
            dsp.write_raw(stretch(dsp.load(f), 1.25), takes / f"slowed-{f.name}", ["-c:a", "pcm_s16le"])
        if tool == "chatterbox":
            liked = [trim(dsp.load(takes / f"qwen-{k}-{HEARD['qwen'][k][0]}.wav")) for k in ("flank", "cry", "flank")]
            dsp.write_raw(np.concatenate([np.pad(x / np.sqrt((x ** 2).mean()) * 0.1, (0, SR // 8)) for x in liked]), takes / SAMPLES["liked"], ["-c:a", "pcm_s16le"])
        py = env(cache, tool, T["pip"])
        plan, models = cache / f"{tool}.plan.json", cache / "models" / tool
        plan.write_text(json.dumps({"model": T["model"], "revision": T["revision"], "minutes": T["minutes"], "models": str(models), "jobs": todo}))
        subprocess.run([py, HERE / "tools" / T["script"], plan], check=True)
        shutil.rmtree(cache / "models", ignore_errors=True)            # several GB; the takes are what we keep
        shutil.rmtree(cache / "envs", ignore_errors=True)
    return takes


def alike(cache, files):
    """The voice in each file as a list of numbers from a free speaker recognizer; multiply two for likeness, 1 is the same."""
    py = env(cache, "alike", ALIKE)
    plan = cache / "alike.json"
    plan.write_text(json.dumps({"files": [str(f) for f in files], "out": str(cache / "voices.json")}))
    subprocess.run([py, HERE / "tools" / "alike.py", plan], check=True)
    return {Path(k): np.array(v) for k, v in json.loads((cache / "voices.json").read_text()).items()}


def show_samples(cache, takes):
    """The made-up voices to choose from for SAMPLES["new"], against the two Qwen lines Eric picked."""
    files = sorted(takes.glob("qwen-tough-*.wav"))
    liked = [takes / f"qwen-{k}-{HEARD['qwen'][k][0]}.wav" for k in ("flank", "cry")]
    heard, who = hear(cache, [(f, "en") for f in files]), alike(cache, files + liked)
    for f in liked + files:
        x = trim(dsp.load(f))
        print(f"    {f.stem:22s} {manner(x)} {pace(x)[0]:.1f} s of speech, like his picks {np.mean([who[f] @ who[g] for g in liked]):.2f}  heard: {heard.get(str(f), '')[:130]}")


def tougher(cache, takes):
    """The new takes of each line, best first, all from the one voice sample that did better over the whole set."""
    lang = lambda k: "it" if LINES[k].get("latin") else "en"
    files = {(k, name): sorted(takes.glob(f"chatterbox-{k}-{name}-*.wav")) for k in TOUGH_LINES for name in SAMPLES}
    heard = hear(cache, [(f, lang(k)) for (k, _), fs in files.items() for f in fs])
    man = {name: takes / f for name, f in SAMPLES.items()}
    who = alike(cache, [*man.values()] + [f for fs in files.values() for f in fs])
    ranked, best = {}, dict.fromkeys(SAMPLES, 0.0)
    for (k, name), fs in files.items():
        rows = []
        print(f"  {k}, voice sample {name}: wanted {PACE[k]:.2f} s")
        for f in fs:
            x = trim(dsp.load(f))
            c, m, (said, hush, _), same = close(heard[str(f)], LINES[k]["say"]), manner(x), pace(x), float(who[f] @ who[man[name]])
            ratio = (said + hush) / PACE[k]
            off = max(0, 0.93 - ratio, ratio - 1.1)
            score = 40 * min(c, 0.93) + m["effort_db"] + 25 * same + min(m["pitch_moves"], 6) - 0.4 * m["tone_over_noise_db"] - 0.08 * max(0, m["pitch_hz"] - 380) - 60 * off - 40 * max(0, hush - 0.3 * PACE[k])
            rows.append((score, f, c))
            print(f"    {f.stem[11:]:22s} score {score:5.1f}  {said + hush:.2f} s (silence {hush:.2f})  {m}  same man {same:.2f}  match {c:.2f}  heard: {heard[str(f)][:48]}")
        rows.sort(key=lambda q: -q[0])
        ranked[k, name] = [q[1] for q in rows if q[2] >= (0.8 if k == "chant" else 0.85)] or [rows[0][1]]
        best[name] += np.mean([q[0] for q in rows if q[1] in ranked[k, name]][:3]) / len(TOUGH_LINES)
    win = max(best, key=best.get)
    print(f"  mean score of the best takes: {best}; the voice of every line is '{win}'")
    ranked = {k: fs for (k, name), fs in ranked.items() if name == win}
    tests = {(k, f, how): cache / "tries" / f"{f.stem}-{how}.mp3" for k, fs in ranked.items() if k != "chant" for f in fs[:5] for how in ("plain", "rasp")}
    for (k, f, how), out in tests.items():
        x = dsp.load(f)
        dsp.ship(shout(rasp(trim(x)) if how == "rasp" else x), out, -16.0, kbps=112)
    again = hear(cache, [(out, lang(k)) for (k, _, _), out in tests.items()])
    ok = {(k, f): 1.0 for k, fs in ranked.items() for f in fs}
    for (k, f, how), out in tests.items():
        c = close(again[str(out)], LINES[k]["say"])
        ok[k, f] = min(ok[k, f], c)
        print(f"    treated {f.stem[11:]:22s} {how:5s} match {c:.2f}  heard: {again[str(out)][:60]}")
    for k, fs in ranked.items():
        ranked[k] = fs if k == "chant" else sorted(fs[:5], key=lambda f: -min(ok[k, f], 0.92))      # a stable sort keeps the first order among equals
    return ranked, man[win]
