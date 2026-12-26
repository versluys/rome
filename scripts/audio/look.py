"""Measures candidate recordings from Freesound, so that an agent who cannot hear can choose between them.

    python scripts/audio/build.py look --cache <dir>

For each one: does its page say CC0, how long is it, and what single sounds are in it, with their time,
length, level, middle of the spectrum, share of energy from 500 Hz to 4 kHz, and pitch if it has one.
Writes nothing to assets/audio/. Put the numbers to look at in CANDIDATES. The target `search` lists what
Freesound has under CC0 for each line of SEARCHES, so that candidates can be found from the workflow too."""
import hashlib
import html as markup
import re
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import dsp
from dsp import SR
from sources import get

CANDIDATES = {          # those of Spiral 4, the campaign map, third round. The first two, and the lists for the battle, are in git
    "river": [414905, 394097, 588180, 831414, 454154, 557170, 869104],
    "flocks": [583401, 192035, 234879, 87306, 755876, 88423, 613869, 703642],
    "boats": [478973, 509322, 588308, 265553, 252670, 851577],
    "anvil": [137836, 321889, 640197, 254370, 434339, 363169],
    "carts": [518790, 443055, 36139, 36140, 173121],
    "creaks": [397620, 577648, 541322, 478667, 726217],
    "storm": [706466, 857837, 868990],
}
WHOLE = ("wind", "winter", "forest", "surf", "storm", "river", "flocks", "boats", "carts")          # long recordings: judged by their steadiest stretch
BANDS = ((100, 400), (400, 1200), (1200, 3500), (3500, 9000))
SEARCHES = """horse walk|horse hooves|hooves|horse walking|cow walking|cows|wagon|cart wheel|wheelbarrow wood|cart gravel|rowboat|rowing|paddle water|water splash small|wood creak|rope creak|boat creak
wood stress creak|wind grass|wind mountain|wind bare trees|snowstorm|arctic wind|wind plains prairie|axe chopping wood|hammer nail wood|wood knock|wooden box hit|medieval village|old market people|crowd murmur outdoor|waves distance|wind conifers|raven call""".replace("\n", "|").split("|")


def search():
    for q in SEARCHES:
        print(f"\n### {q}", flush=True)
        try:
            page = get("https://freesound.org/search/?" + urllib.parse.urlencode({"q": q, "f": 'license:"Creative Commons 0"', "s": "Downloads (most first)"})).decode("utf8", "replace")
        except Exception as e:
            print(f"  {type(e).__name__}: {e}")
            continue
        starts = [m.start() for m in re.finditer(r'<div[^>]*data-sound-id="', page)]
        if not starts:
            print("  no results read; the page has", len(page), "characters")
        for a, b in zip(starts, starts[1:] + [len(page)]):
            tag = page[a:page.index(">", a)]
            at = lambda k: (re.search(rf'data-{k}="([^"]*)"', tag) or [0, "?"])[1]
            user = re.search(r"/(\d+)_(\d+)-", at("mp3"))
            words = " ".join(markup.unescape(re.sub(r"<[^>]+>|\{[^}]*\}", " ", page[a:b])).split())
            print(f"  {at('sound-id')} u{user[2] if user else '?'} {at('duration')[:7]} s | {markup.unescape(at('title'))} | {words[-420:] if b == len(page) else words[:420]}")
        time.sleep(3)


def pitch_of(x):
    """Strongest pitch from 70 to 700 Hz and how clear it is, from 0 to 1."""
    k = int(0.06 * SR)
    if len(x) < 2 * k:
        return 0, 0.0
    e = np.diff(np.cumsum(np.concatenate([[0], x ** 2]))[::k])          # level of each 0.06 s
    i = min(int(np.argmax(e)) * k, len(x) - k)
    y = x[i:i + k] - x[i:i + k].mean()
    a = np.correlate(y, y, "full")[k - 1:] / (np.sum(y ** 2) + 1e-12)
    lo, hi = SR // 700, SR // 70
    j = lo + int(np.argmax(a[lo:hi]))
    return round(SR / j), round(float(a[j]), 2)


def about(x):
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return round(float((p * f).sum() / (p.sum() + 1e-12))), round(float(100 * p[(f >= 500) & (f < 4000)].sum() / (p.sum() + 1e-12)))


def events(x, gap=0.12):
    """Stretches of sound that stand 12 dB or more over the quiet of the recording, split at gaps."""
    k = SR // 100
    e = 10 * np.log10((dsp.filt(x, "highpass", 120)[:len(x) // k * k].reshape(-1, k) ** 2).mean(1) + 1e-12)
    floor = max(np.percentile(e, 15) + 12, e.max() - 38)
    on = np.flatnonzero(e > floor)
    out = []
    for i in on:
        if out and i - out[-1][1] <= gap * 100:
            out[-1][1] = i
        else:
            out.append([i, i])
    return [(a * k, (b + 1) * k, float(e[a:b + 1].max())) for a, b in out if b - a >= 1]


def levels(x):
    """Level in dB of each quarter second in each of BANDS."""
    k = SR // 4
    out = []
    for lo, hi in BANDS:
        y = dsp.filt(dsp.filt(x, "highpass", lo, 3), "lowpass", hi, 3)
        out.append(10 * np.log10((y[:len(y) // k * k].reshape(-1, k) ** 2).mean(1) + 1e-12))
    return np.array(out)


def stands_out(x):
    """How far the loudest quarter second of a bed of sound rises over its usual level, in each band, in dB: a
    moment that rises far is one the ear will know again when a loop comes round."""
    e = levels(x)
    return [round(float(v), 1) for v in e.max(1) - np.median(e, 1)]


def steadiest(x, seconds=26, step=2.0, best=3):
    """The stretches of a long recording in which nothing stands out: start, worst rise in each band, spread."""
    e, n, got = levels(x), int(seconds * 4), []
    for i in range(0, max(1, e.shape[1] - n), int(step * 4)):
        w = e[:, i:i + n]
        rise = w.max(1) - np.median(w, 1)
        got.append((float(rise.max() + np.std(w, 1).mean()), i / 4, [round(float(v), 1) for v in rise], round(float(np.std(w, 1).mean()), 1)))
    got.sort()
    out = []
    for g in got:
        if all(abs(g[1] - o[1]) > seconds / 2 for o in out):
            out.append(g)
    return out[:best]


def ringing(x):
    """The frequencies over 300 Hz that stand most over their neighbours: a hum, a cricket, a bird."""
    from scipy import ndimage, signal
    f, p = signal.welch(x, SR, nperseg=8192)
    d = 10 * np.log10(p + 1e-20)
    d = d - ndimage.median_filter(d, 61)
    d[(f < 300) | (f > 10000)] = -99
    return [(round(float(f[i])), round(float(d[i]), 1)) for i in np.argsort(d)[::-1][:2]]


def fetch(n, cache):
    """Page and preview of one recording, kept in the cache. Freesound is slow to answer a runner, so `look` asks for three at a time."""
    t = time.time()
    try:
        html = get(f"https://freesound.org/s/{n}/").decode("utf8", "replace")
        m = re.search(rf"previews/\d+/{n}_(\d+)-", html)
        f = cache / "freesound" / f"{n}.mp3"
        if m and "creativecommons.org/publicdomain/zero/" in html and not f.exists():
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(get(f"https://cdn.freesound.org/previews/{n // 1000}/{n}_{m[1]}-hq.mp3"))
    except Exception as e:
        return e
    print(f"  fetched {n} in {time.time() - t:.0f} s", flush=True)
    return html


def look(cache):
    with ThreadPoolExecutor(3) as pool:
        pages = {n: pool.submit(fetch, n, cache) for ids in CANDIDATES.values() for n in ids}
    for group, ids in CANDIDATES.items():
        print(f"\n### {group}", flush=True)
        for n in ids:
            try:
                html = pages[n].result()
                if isinstance(html, Exception):
                    raise html
                free = "creativecommons.org/publicdomain/zero/" in html
                m = re.search(rf"previews/\d+/{n}_(\d+)-", html)
                title = re.search(r"<title>(.*?)</title>", html, re.S)
                title = " ".join(title[1].split()) if title else "?"
                told = re.search(r'name="description" content="(.*?)"', html, re.S)
                print(f"\n{n} user {m[1] if m else '?'} {'CC0' if free else 'NOT CC0'} | {title} | {' '.join(told[1].split())[:300] if told else ''}")
                if not free or not m:
                    continue
                f = cache / "freesound" / f"{n}.mp3"
                x = dsp.load(f)
                print(f"  sha {hashlib.sha256(f.read_bytes()).hexdigest()} | {len(x) / SR:.2f} s | peak {20 * np.log10(np.abs(x).max() + 1e-9):.1f} dB | middle, share: {about(x)}")
                if group in WHOLE:
                    x = x[:420 * SR]
                    e = levels(x)
                    print("  bands, dB:", [round(float(v)) for v in np.median(e, 1)], "| rings at [Hz, dB]:", ringing(x), "| steadiest [score, at s, rise by band, spread]:", steadiest(x))
                ev = events(x) if len(x) < 200 * SR else []
                print(f"  {len(ev)} sounds [at s, length s, dB, middle Hz, share %, pitch Hz, clear]:")
                rows = ["{:.2f} {:.2f} {:.0f} {} {} {} {}".format(a / SR, (b - a) / SR, db, *about(x[a:min(b, a + 3 * SR)]), *pitch_of(x[a:min(b, a + 3 * SR)])) for a, b, db in ev[:36]]
                for i in range(0, len(rows), 5):
                    print("   " + " | ".join(rows[i:i + 5]))
                if group in WHOLE:
                    k = SR // 2
                    print("  each half second, dB and middle Hz: " + " ".join(f"{10 * np.log10(np.mean(x[i:i + k] ** 2) + 1e-12):.0f}/{about(x[i:i + k])[0]}" for i in range(0, min(len(x) - k, 80 * k), k)))
            except Exception as e:
                print(f"  {n}: {type(e).__name__}: {e}")
            sys.stdout.flush()
