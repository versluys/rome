"""Shared sound tools: read, write, filter, place in space, limit and measure. No agent can hear, so
everything that is shipped goes through `ship`, which measures the finished file, not the plan."""
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.ndimage import minimum_filter1d

SR = 44100


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True)
    if r.returncode:
        raise RuntimeError(f"{' '.join(map(str, cmd))}\n{r.stderr.decode(errors='replace')[-2000:]}")
    return r


def load(path, channels=1, af=None):
    """Any audio file as float samples at SR: shape (n,) for mono, (n, 2) for stereo."""
    cmd = ["ffmpeg", "-v", "error", "-i", path]
    if af:
        cmd += ["-af", af]
    raw = run(cmd + ["-ac", channels, "-ar", SR, "-f", "f32le", "-"]).stdout
    x = np.frombuffer(raw, dtype="<f4").astype(np.float64)
    return x if channels == 1 else x.reshape(-1, channels)


def through(x, af):
    """Run mono samples through an ffmpeg filter (used for pitch moves that keep the timing)."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", af,
                        "-ar", str(SR), "-ac", "1", "-f", "f32le", "-"], input=x.astype("<f4").tobytes(), capture_output=True)
    if r.returncode:
        raise RuntimeError(r.stderr.decode(errors="replace")[-2000:])
    return np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)


def filt(x, kind, freq, order=2):
    return signal.sosfilt(signal.butter(order, freq, kind, fs=SR, output="sos"), x, axis=0)


def shelf(x, freq, db, high=True):
    """Gentle tilt: lift or cut everything above (or below) freq."""
    part = filt(x, "highpass" if high else "lowpass", freq, 1)
    return x + (10 ** (db / 20) - 1) * part


def bell(x, freq, db, q=1.0):
    a, w = 10 ** (db / 40), 2 * np.pi * freq / SR
    al = np.sin(w) / (2 * q)
    b = [1 + al * a, -2 * np.cos(w), 1 - al * a]
    c = [1 + al / a, -2 * np.cos(w), 1 - al / a]
    return signal.lfilter(np.array(b) / c[0], np.array(c) / c[0], x, axis=0)


def resample(x, ratio):
    """Play faster (ratio > 1, higher pitch) or slower, by linear steps on a 2x finer grid."""
    up = signal.resample_poly(x, 2, 1)
    pos = np.arange(0, len(up) - 2, 2 * ratio)
    return np.interp(pos, np.arange(len(up)), up)


def fade(x, a=0.002, b=0.02):
    x = np.array(x, dtype=np.float64)
    na, nb = min(int(a * SR), len(x) // 2), min(int(b * SR), len(x) // 2)
    shape = (-1,) + (1,) * (x.ndim - 1)
    if na:
        x[:na] *= (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, na))).reshape(shape)
    if nb:
        x[-nb:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, nb))).reshape(shape)
    return x


def norm(x, peak=1.0):
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x


def rms_norm(x, level=0.1):
    r = np.sqrt(np.mean(x ** 2))
    return x * (level / r) if r > 0 else x


class Bus:
    """A stereo mixing desk. `wrap` makes it a circle, so what runs off the end lands at the start:
    that is what makes a loop join cleanly."""

    def __init__(self, seconds, wrap=False):
        self.n, self.wrap = int(round(seconds * SR)), wrap
        self.b = np.zeros((self.n, 2))

    def add(self, x, t, gain=1.0, pan=0.0):
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            x = np.stack([x * np.cos(a), x * np.sin(a)], 1) * np.sqrt(2)
        i = int(round(t * SR))
        if self.wrap:
            np.add.at(self.b, (i + np.arange(len(x))) % self.n, gain * x)
            return
        if i < 0:
            x, i = x[-i:], 0
        k = min(len(x), self.n - i)
        if k > 0:
            self.b[i:i + k] += gain * x[:k]


def far(x, d, near=6.0):
    """What air and ground do over d metres: quieter, duller, with one bounce off the ground."""
    x = filt(x, "lowpass", float(np.clip(19000 * np.exp(-d / 45), 2500, 18000)), 1)
    lag = max(1, int(SR * (np.hypot(d, 3.2) - d) / 343))
    y = np.zeros(len(x) + lag)
    y[:len(x)] += x
    y[lag:] += 0.45 * filt(x, "lowpass", 3500, 1)
    return y * near / max(d, near)


def space(seconds, seed, low=250, high=5000, early=0.0):
    """A made-up echo of a place: decaying noise, a little different in each ear."""
    rng = np.random.default_rng(seed)
    n = int(seconds * 1.3 * SR)
    t = np.arange(n) / SR
    h = rng.standard_normal((n, 2)) * np.exp(-6.9 * t / seconds)[:, None]
    dull = filt(h, "lowpass", high / 3, 1)
    mix = np.clip(t / (seconds * 0.7), 0, 1)[:, None]
    h = filt(filt(h * (1 - mix) + dull * mix, "lowpass", high, 1), "highpass", low, 1)
    h[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]
    if early:
        for _ in range(9):
            i = int(rng.uniform(0.008, 0.07) * SR)
            h[i] += early * rng.choice([-1, 1]) * rng.uniform(0.4, 1, 2) * np.abs(h).max()
    return h / np.sqrt((h ** 2).sum(0))


def echo(x, ir, wet, wrap=False):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    if wrap:
        n = len(x)
        h = np.zeros((n, 2))
        for i in range(0, len(ir), n):
            h[:len(ir[i:i + n])] += ir[i:i + n]
        w = np.fft.irfft(np.fft.rfft(x, axis=0) * np.fft.rfft(h, axis=0), n, axis=0)
        return x + wet * w
    w = signal.fftconvolve(x, ir, axes=0)
    w[:len(x)] *= wet
    w[len(x):] *= wet
    w[:len(x)] += x
    return w


def limit(x, ceiling_db=-1.5, wrap=False):
    """Hold the true peak (the height of the curve between samples too) under the ceiling, by turning
    down smoothly for a few thousandths of a second instead of cutting the tops off."""
    c = 10 ** (ceiling_db / 20)
    pad = 2048
    y = np.concatenate([x[-pad:], x, x[:pad]]) if wrap else np.concatenate([np.zeros((pad,) + x.shape[1:]), x, np.zeros((pad,) + x.shape[1:])])
    up = np.abs(signal.resample_poly(y, 4, 1, axis=0))
    env = up.reshape(len(y), 4, -1).max(axis=(1, 2))
    env = np.maximum(env, np.roll(env, -1))
    g = np.minimum(1, c / np.maximum(env, 1e-9))
    w = int(0.004 * SR) | 1
    g = minimum_filter1d(g, 2 * w + 1)
    h = np.hanning(2 * w + 1)
    g = np.convolve(g, h / h.sum(), "same")
    y = y * (g[:, None] if y.ndim == 2 else g)
    return y[pad:-pad]


def write_raw(x, path, codec):
    ch = 1 if x.ndim == 1 else x.shape[1]
    path.parent.mkdir(parents=True, exist_ok=True)
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
                        "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", *map(str, codec), str(path)],
                       input=x.astype("<f4").tobytes(), capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode(errors="replace")[-2000:])


def loudness(path):
    """Integrated loudness (LUFS) and true peak (dBTP) of a finished file, by ffmpeg's ebur128 meter. The meter
    needs 0.4 s of sound. A shorter file is set in silence, and its loudest 0.4 s counts."""
    probe = run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", SR, "-f", "f32le", "-"]).stdout
    if len(probe) / 4 < 0.4 * SR:
        err = run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "adelay=500:all=1,apad=pad_dur=0.5,ebur128=peak=true:framelog=info", "-f", "null", "-"]).stderr.decode()
        return max(float(v) for v in re.findall(r"M:\s*(-?[\d.]+)", err)), float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", err[err.rindex("Summary:"):])[1])
    err = run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"]).stderr.decode()
    s = err[err.rindex("Summary:"):]
    return float(re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", s)[1]), float(re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", s)[1])


def ship(x, path, lufs, kbps=128, peak=-1.0, wrap=False, rate=None):
    """Write x at the wanted loudness with its true peak under `peak`, measured after compression. A lower sample
    `rate` spends a small file's bits on what is under 16 kHz."""
    path = Path(path)
    codec = ["-c:a", "flac", "-compression_level", "12", "-sample_fmt", "s16"] if path.suffix == ".flac" else ["-c:a", "libmp3lame", "-b:a", f"{kbps}k", *(["-ar", rate] if rate else [])]
    gain, ceil = 1.0, peak - 0.6
    x = rms_norm(x, 0.08)
    for _ in range(9):
        write_raw(limit(x * gain, ceil, wrap), path, codec)
        i, tp = loudness(path)
        if abs(i - lufs) <= 0.25 and tp <= peak:
            break
        if tp > peak:
            ceil -= tp - peak + 0.1
        gain *= 10 ** ((lufs - i) / 20)
    return i, tp


def measure(path):
    x = load(path, 2)
    i, tp = loudness(path)
    loud = np.abs(x).max(1) > 10 ** (-50 / 20)
    on = np.flatnonzero(loud)
    head, tail = (on[0] / SR, (len(x) - 1 - on[-1]) / SR) if len(on) else (len(x) / SR, 0)
    return {"seconds": round(len(x) / SR, 2), "lufs": round(i, 1), "dbtp": round(tp, 1),
            "head_ms": round(head * 1000), "tail_ms": round(tail * 1000), "kb": round(Path(path).stat().st_size / 1024)}


def seam(path, pad=0.0):
    """How a loop joins after the game's player has prepared it. This repeats src/audio/loop.ts: cut quiet
    ends (up to 0.12 s), then fold the last 0.25 s into the start. `pad` adds the silence some browsers
    leave at each end of an MP3. Gives the step at the join against the usual step, the level of the 0.1 s
    after the join against the 0.1 s before it, and how much such neighbours differ inside the loop."""
    x = load(path, 2)
    x = np.pad(x, ((int(pad * SR), int(pad * SR)), (0, 0)))
    n, loud = len(x), np.abs(x).max(1) >= 1e-3
    cap = int(min(0.12 * SR, n / 4))
    a = int(np.argmax(loud[:cap])) if loud[:cap].any() else cap
    b = n - (int(np.argmax(loud[::-1][:cap])) if loud[-cap:].any() else cap)
    f = int(min(0.25 * SR, (b - a) / 3))
    m = b - a - f
    y = x[a:a + m].copy()
    k = (np.arange(f) / f * np.pi / 2)[:, None]
    y[:f] = x[a:a + f] * np.sin(k) + x[a + m:a + m + f] * np.cos(k)
    y = y.mean(1)
    w = SR // 10
    level = 10 * np.log10(np.mean(np.roll(y, -(m // 2))[:m // w * w].reshape(-1, w) ** 2, 1))      # join now mid-file
    db = lambda q: 10 * np.log10(np.mean(q ** 2))
    return {"seconds": round(m / SR, 2), "step_vs_typical": round(float(abs(y[0] - y[-1]) / np.sqrt(np.mean(np.diff(y) ** 2))), 2),
            "level_change_db": round(float(db(y[:w]) - db(y[-w:])), 1), "usual_change_db": round(float(np.abs(np.diff(level)).mean()), 1),
            "fold_vs_loop_db": round(float(db(y[:f]) - db(y)), 1)}


def share(path, low, high, short=False):
    """Percent of a file's energy between two frequencies. `short` counts every sample alike, for a file of one
    blow: the usual reading weighs the first and last tenth of a second less, and the blow is in the first."""
    x = load(path)
    if short:
        p, f = np.abs(np.fft.rfft(x)) ** 2, np.fft.rfftfreq(len(x), 1 / SR)
    else:
        f, p = signal.welch(x, SR, nperseg=min(8192, len(x)))
    return round(float(100 * p[(f >= low) & (f < high)].sum() / p.sum()))


def picture(paths, out, cols=2):
    """Spectrogram pictures of finished files, stacked, for an agent to look at."""
    args, labels = [], []
    for k, p in enumerate(paths):
        args += ["-i", p]
        labels.append(f"[{k}:a]aformat=channel_layouts=mono,showspectrumpic=s=700x220:legend=0:scale=log:drange=80:stop=12000[p{k}]")
    n = len(paths)
    lay = "|".join(f"{(k % cols) * 710}_{(k // cols) * 230}" for k in range(n))
    tail = ";" + "".join(f"[p{k}]" for k in range(n)) + f"xstack=inputs={n}:layout={lay}:fill=gray[o]" if n > 1 else ""
    run(["ffmpeg", "-v", "error", "-y", *args, "-filter_complex", ";".join(labels) + tail, "-map", "[o]" if n > 1 else "[p0]", "-frames:v", "1", out])


def dump(obj, path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")
