"""Every recording we take from outside, pinned. GitHub files are pinned to a commit. Freesound files are
pinned to a sound number and to a checksum in freesound.sha256.json. When one is downloaded its page is
read again, and the build stops if the page no longer says Creative Commons 0."""
import hashlib
import json
import urllib.parse
import urllib.request
from pathlib import Path

CC0 = "CC0 1.0"
LIBS = {
    "vsco": {"repo": "sgossner/VSCO-2-CE", "commit": "440300901dfe9275fd84e0b7763af1f8443ae62e",
             "name": "VSCO 2 Community Edition", "author": "Versilian Studios (Sam Gossner) and Simon Dalzell"},
    "vcsl": {"repo": "sgossner/VCSL", "commit": "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e",
             "name": "Versilian Community Sample Library", "author": "Versilian Studios (Sam Gossner) and contributors"},
}

# Freesound (freesound.org, a library of recordings by its members). Each page was read on Dec 22, 2026
# and says Creative Commons 0. We take the site's public preview file (MP3, about 128 kbit/s), because
# the original needs an account. "made" is what the author says it is a recording of.
FREESOUND = {
    "clashes":  {"id": 658736, "user": 1224849, "by": "courter", "title": "Sword Clashes (Assorted)", "made": "sword hits, all made by the author"},
    "machete":  {"id": 345308, "user": 5487341, "by": "SamsterBirdies", "title": "Sword sounds compilation", "made": "a machete struck on metal"},
    "crowbar":  {"id": 182112, "user": 3371145, "by": "PixelsphereStudios", "title": "Shield / sword hits", "made": "a hammer and a crowbar"},
    "sickle":   {"id": 815763, "user": 13504080, "by": "xkeril", "title": "Sword hit (low metal)", "made": "a sickle and a blade struck on metal"},
    "thud":     {"id": 449955, "user": 9159316, "by": "Breviceps", "title": "Wooden Thud (Mono)", "made": "a wooden thud"},
    "running":  {"id": 635051, "user": 5756735, "by": "sillygrizzlies", "title": "Running Footsteps on Grass", "made": "running through grass"},
    "charge":   {"id": 764049, "user": 11744683, "by": "ShangusBurger (Shane Vincent)", "title": "Crowd Yells Charge, Continues", "made": "a crowd of volunteers at GameSoundCon 2024"},
    "riot":     {"id": 763821, "user": 11744683, "by": "ShangusBurger (Shane Vincent)", "title": "Crowd Commotion, Battle, Riot", "made": "a crowd of volunteers at GameSoundCon 2024"},
    "grass":    {"id": 206030, "user": 770707, "by": "Yuval", "title": "footsteps grass", "made": "a man in leather shoes walking on artificial grass"},
    "dirt":     {"id": 264469, "user": 1042839, "by": "aglinder", "title": "Footsteps Dirt 01", "made": "walking and running on dirt and gravel"},
    "gear":     {"id": 180231, "user": 3279921, "by": "juryduty", "title": "armor", "made": "shuffling gear or armor"},
    "plates":   {"id": 467120, "user": 8323375, "by": "CalGre", "title": "Armor", "made": "metal armor dinging on a man"},
    "buckle":   {"id": 331719, "user": 2887210, "by": "IndigoRay", "title": "Belt Buckle", "made": "a metal buckle on a leather belt, shaken"},
    "foyer":    {"id": 546676, "user": 5637404, "by": "trezz77", "title": "Crowd talking / murmur", "made": "steady talk in a large theatre foyer"},
    "hall":     {"id": 432331, "user": 2628405, "by": "jentlemen", "title": "Medium Crowd Murmering", "made": "a crowd in a small conference hall in Delft"},
    **{f"mailstep{i}": {"id": 384891 + i, "user": 984733, "by": "Ali_6868", "title": f"Knight Footstep Forest/Grass (With Chainmail), {384891 + i}",
                        "made": "one step on forest floor in chain mail"} for i in range(12)},
}
PINS = Path(__file__).with_name("freesound.sha256.json")
UA = {"User-Agent": "Mozilla/5.0 (audio build script)"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
        return r.read()


class Sources:
    def __init__(self, cache):
        self.cache = Path(cache)
        self.used = {}

    def lib(self, lib, path):
        """One file from a GitHub sample library, at the pinned commit."""
        L = LIBS[lib]
        out = self.cache / lib / L["commit"][:10] / path
        if not out.exists():
            out.parent.mkdir(parents=True, exist_ok=True)
            data = get(f"https://raw.githubusercontent.com/{L['repo']}/{L['commit']}/{urllib.parse.quote(path)}")
            out.write_bytes(data)
        self.used[lib] = {"source": f"https://github.com/{L['repo']}/tree/{L['commit']}", "title": L["name"], "author": L["author"], "license": CC0}
        return out

    def listing(self, lib):
        """Names of all files in the library, kept beside the script so the build needs no GitHub API."""
        return Path(__file__).with_name(f"{lib}.files.txt").read_text().splitlines()

    def freesound(self, key):
        f = FREESOUND[key]
        out = self.cache / "freesound" / f"{f['id']}.mp3"
        page = f"https://freesound.org/s/{f['id']}/"
        if not out.exists():
            try:
                html = get(page).decode("utf8", "replace")
            except Exception as e:  # the page is a second check; the first was a person or agent reading it
                print(f"  note: could not re-read {page} ({e})")
            else:
                if "creativecommons.org/publicdomain/zero/" not in html:
                    raise SystemExit(f"{page} no longer says CC0. Remove it from sources.py.")
                print(f"  {page} still says CC0")
            data = get(f"https://cdn.freesound.org/previews/{f['id'] // 1000}/{f['id']}_{f['user']}-hq.mp3")
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)
        sha = hashlib.sha256(out.read_bytes()).hexdigest()
        pins = json.loads(PINS.read_text()) if PINS.exists() else {}
        if key not in pins:
            print(f"  not pinned yet: \"{key}\": \"{sha}\"")
        elif pins[key] != sha:
            raise SystemExit(f"Freesound {f['id']} changed since it was pinned.")
        self.used[f"freesound:{f['id']}"] = {"source": page, "title": f["title"], "author": f["by"], "license": CC0}
        return out

    def credits(self):
        """What this build has used so far, for the license list; then start afresh."""
        c, self.used = [self.used[k] for k in sorted(self.used)], {}
        return c
