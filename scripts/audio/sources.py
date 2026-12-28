"""Every recording we take from outside, pinned. GitHub files are pinned to a commit. Freesound files are
pinned to a sound number and to a checksum in freesound.sha256.json. When one is downloaded its page is
read again, and the build stops if the page no longer says Creative Commons 0."""
import hashlib
import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

CC0 = "CC0 1.0"
LIBS = {
    "vsco": {"repo": "sgossner/VSCO-2-CE", "commit": "440300901dfe9275fd84e0b7763af1f8443ae62e",
             "name": "VSCO 2 Community Edition", "author": "Versilian Studios (Sam Gossner) and Simon Dalzell"},
    "vcsl": {"repo": "sgossner/VCSL", "commit": "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e",
             "name": "Versilian Community Sample Library", "author": "Versilian Studios (Sam Gossner) and contributors"},
    # The soundtrack of the lands (#403), Dec 27, 2026. An agent read the license file and the readme of each at this commit: CC0 1.0.
    "nylon": {"repo": "freepats/spanish-classical-guitar", "commit": "6f4eb1b092acc88f5448cea1a0001bd07b971af8",
              "name": "Spanish classical guitar", "author": "FreePats project, recorded by Roberto (zenvoid.org)"},
    "twang": {"repo": "freepats/electric-guitar-FSBS-clean", "commit": "192cf0d9bf2c4ba6ead8e3524ba3f78818e4fe91",
              "name": "Electric Guitar FSBS (clean)", "author": "FreePats project"},
    "world": {"repo": "freepats/world-percussion", "commit": "e54eb2912a0d6d4444ab205d52f778e27da0fc96",
              "name": "World percussion", "author": "FreePats project, played by Xavimart, recorded by Gonzalo and Roberto (zenvoid.org)"},
    "pipes": {"repo": "freepats/bagpipe", "commit": "496f2f6e82f226d650e270c0f0ad5febbebec249",
              "name": "Bagpipe", "author": "FreePats project, recorded by Gilles Sadowski"},
    "zither": {"repo": "sfzinstruments/hungarian_zither", "commit": "973d9445ba890661a4f4cd8e417d36134fb5f337",
               "name": "Hungarian zither", "author": "D. Smolken (sfzinstruments)"},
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
    # Spiral 1, Dec 25, 2026. The build read every page and found CC0. An agent also read each page, or for
    # further takes in a set by one author, its entry in the set.
    "herd": {"id": 547967, "user": 969948, "by": "gurek", "title": "a_herd_of_horses.wav", "made": "about a dozen horses running past"},
    "six": {"id": 527430, "user": 11519060, "by": "bruno.auzet", "title": "6 horses gallop.wav", "made": "six horses galloping over desert stones, Palmyra, 2007"},
    "whinny": {"id": 347036, "user": 1708499, "by": "Kubuzz", "title": "horse's whinny", "made": "a horse's whinny at a local event"},
    "door": {"id": 211450, "user": 3839718, "by": "FlatHill", "title": "Body Hitting Wooden Door", "made": "a body hitting a wooden door"},
    "blocks": {"id": 343164, "user": 6001460, "by": "benjaminpotter", "title": "Wood Crash.mp3", "made": "wooden blocks dropped on a plank"},
    "slam": {"id": 389811, "user": 6136319, "by": "krnash", "title": "Wooden Door Slamming Open.wav", "made": "a wooden door slammed open"},
    "dirtfall": {"id": 504626, "user": 4437257, "by": "leonelmail", "title": "BODY FALL - V HVY - DIRT", "made": "a heavy body fall on dirt"},
    "falls": {"id": 266346, "user": 364527, "by": "Ephisus", "title": "body falls.wav", "made": "thumps and body falls"},
    "plank0": {"id": 569714, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 9", "made": "planks struck together"},
    "plank1": {"id": 569715, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 10", "made": "planks struck together"},
    "plank2": {"id": 569716, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 11", "made": "planks struck together"},
    "plank3": {"id": 569717, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 12", "made": "planks struck together"},
    "plank4": {"id": 569718, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 13", "made": "planks struck together"},
    "plank5": {"id": 569719, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 14", "made": "planks struck together"},
    "plank6": {"id": 569720, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 15", "made": "planks struck together"},
    "plank7": {"id": 569721, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 16", "made": "planks struck together"},
    "plank8": {"id": 569722, "user": 3248005, "by": "Sheyvan", "title": "Wood Impact Multiple Planks 1 17", "made": "planks struck together"},
    "scrap": {"id": 587443, "user": 5487341, "by": "SamsterBirdies", "title": "Scrap metal dropping / crashing", "made": "scrap metal dropped on concrete"},
    "clatter": {"id": 344420, "user": 4986214, "by": "jawbutch", "title": "Metal Clatter 2.wav", "made": "metal items clattering"},
    "copper": {"id": 477435, "user": 9453283, "by": "Rvgerxini", "title": "Copper and Metal pieces dropping on hardwood surface", "made": "copper and metal pieces dropped on wood"},
    "hastings1": {"id": 521830, "user": 3718141, "by": "joelcarrsound", "title": "Middle Ages War Cry.wav", "made": "men shouting at a re-enactment of the Battle of Hastings"},
    "hastings2": {"id": 521831, "user": 3718141, "by": "joelcarrsound", "title": "Middle Ages War Cry 3.wav", "made": "men shouting at a re-enactment of the Battle of Hastings"},
    "hastings3": {"id": 521832, "user": 3718141, "by": "joelcarrsound", "title": "Middle Ages War Cry 2.wav", "made": "men shouting at a re-enactment of the Battle of Hastings"},
    "rugby": {"id": 324756, "user": 3839718, "by": "FlatHill", "title": "Sports Crowd Various Sounds", "made": "a sports crowd in Gloucester, England"},
    "panic": {"id": 491405, "user": 9616576, "by": "IENBA", "title": "Crowd in panic", "made": "a crowd of men and women yelling in panic, recorded by students in Uruguay"},
    "fear": {"id": 391364, "user": 7364394, "by": "guamorims", "title": "Cry of fear - Collective.wav", "made": "a group of people shouting with fear"},
    "marc": {"id": 556976, "user": 12497831, "by": "marc3122", "title": "Male Screams [1]", "made": "the author screaming"},
    "archeos": {"id": 325548, "user": 2826150, "by": "Archeos", "title": "Man screaming.wav", "made": "a male actor screaming"},
    "unfa": {"id": 610998, "user": 1038806, "by": "unfa", "title": "Medium Male Pain Grunts", "made": "the author's grunts of pain"},
    "pujol": {"id": 221544, "user": 4096172, "by": "joseppujol", "title": "Wounded man scream", "made": "the scream of a wounded man, acted"},
    "nox": {"id": 474651, "user": 9250976, "by": "Nox_Sound", "title": "Voice_Male_Attack_Mono.wav", "made": "a man's shouts of attack"},
    "lipa": {"id": 427972, "user": 4687265, "by": "lipalearning", "title": "male grunt.wav", "made": "a man's grunts"},
    "hurtman": {"id": 839522, "user": 18261551, "by": "iampatrick", "title": "Video Game Character Grunt", "made": "a man's grunt"},
    "halgrimm": {"id": 218895, "user": 2834921, "by": "Halgrimm", "title": "human grunts 3", "made": "the author grunting"},
    "fighter": {"id": 511023, "user": 1484610, "by": "ale-batec", "title": "Male Fight Grunts", "made": "a man's grunts while fighting"},
    "fossy5": {"id": 547207, "user": 129727, "by": "MrFossy", "title": "Voice_AdultMale_PainGrunts_05.wav", "made": "one grunt of an adult man"},
    "fossy8": {"id": 547204, "user": 129727, "by": "MrFossy", "title": "Voice_AdultMale_PainGrunts_08.wav", "made": "one grunt of an adult man"},
    "fossy9": {"id": 547209, "user": 129727, "by": "MrFossy", "title": "Voice_AdultMale_PainGrunts_09.wav", "made": "one grunt of an adult man"},
    "longbow": {"id": 394178, "user": 7280678, "by": "saturdaysoundguy", "title": "Longbow Release 1.wav", "made": "a longbow let go"},
    "loosefly": {"id": 394180, "user": 7280678, "by": "saturdaysoundguy", "title": "Arrow Loose and Flyby", "made": "an arrow let go and flying past the microphone"},
    "bowhit": {"id": 536068, "user": 10912485, "by": "EminYILDIRIM", "title": "Bow Release Hit", "made": "a bow let go"},
    "childbow": {"id": 179996, "user": 3033176, "by": "calvarychurchatlanta", "title": "Arrow Release and Hit.wav", "made": "a child's bow shot at a target"},
    "bow0": {"id": 384915, "user": 984733, "by": "Ali_6868", "title": "Bow Release (Bow and Arrow)", "made": "a bow let go"},
    "bow1": {"id": 384916, "user": 984733, "by": "Ali_6868", "title": "Bow Release (Bow and Arrow) 2", "made": "a bow let go"},
    "bow2": {"id": 384917, "user": 984733, "by": "Ali_6868", "title": "Bow Release (Bow and Arrow) 4", "made": "a bow let go"},
    "bow3": {"id": 384918, "user": 984733, "by": "Ali_6868", "title": "Bow Release (Bow and Arrow) 3", "made": "a bow let go"},
    "fly": {"id": 384910, "user": 984733, "by": "Ali_6868", "title": "Arrow Flying 2", "made": "an arrow in flight"},
    "bamboo": {"id": 427823, "user": 2247456, "by": "Kinoton", "title": "Whoosh #1", "made": "a swung bamboo stick"},
    "swish": {"id": 60013, "user": 71257, "by": "qubodup", "title": "Whoosh", "made": "a swung stick"},
    "target": {"id": 521242, "user": 3249650, "by": "cyoung510", "title": "arrow_.hits_target.wav", "made": "arrows hitting a target"},
    "foam": {"id": 708223, "user": 14777969, "by": "Mythmazter", "title": "Arrow_Hit_1", "made": "an arrow hitting a foam target"},
    "english": {"id": 534948, "user": 579267, "by": "JoeDinesSound", "title": "ARROW_TARGET_IMPACT_SINGLE_ARCHERY_05", "made": "an arrow from an English longbow hitting a cloth target"},
    "strike0": {"id": 384914, "user": 984733, "by": "Ali_6868", "title": "Arrow Impact 1", "made": "an arrow striking"},
    "strike1": {"id": 384913, "user": 984733, "by": "Ali_6868", "title": "Arrow Impact 2", "made": "an arrow striking"},
    "strike2": {"id": 384912, "user": 984733, "by": "Ali_6868", "title": "Arrow Impact 3", "made": "an arrow striking"},
    "strike3": {"id": 384911, "user": 984733, "by": "Ali_6868", "title": "Arrow Impact 4", "made": "an arrow striking"},
    "knock": {"id": 174633, "user": 3015949, "by": "altfuture", "title": "Hitting Wood", "made": "wood struck with a hard object"},
    "tallgrass": {"id": 666175, "user": 1661766, "by": "felix.blume", "title": "Wind in dry tall grass bulrush type, close recording with muffled air sometimes, gust of wind, far away tree, recorded in Arivaca Road desert in Arizona", "made": "wind in tall dry grass, Arizona"},
    "chile": {"id": 146436, "user": 1661766, "by": "felix.blume", "title": "Dry grass rustling in the wind, in the desert of Chile.", "made": "dry grass in the wind, desert of Chile"},
    "stalks": {"id": 454364, "user": 612689, "by": "kyles", "title": "wind medium brisk breeze through stiff dry corn stalks or grass sharp whistle.flac", "made": "wind through dry stalks or grass"},
    # Spiral 4, the campaign map, Dec 25, 2026. The build read every page and found CC0; an agent also read each page.
    "kitt": {"id": 135193, "user": 1661766, "by": "felix.blume", "title": "Wind blowing in the bush on the top of Kitt Peak mountain. (USA, Arizona)", "made": "wind in the bushes on top of Kitt Peak, Arizona"},
    "atacama": {"id": 156414, "user": 1661766, "by": "felix.blume", "title": "Wind blowing into some cactus spine, on the top of the mountain, in the desert of Atacama (Chile).", "made": "wind in cactus spines on a mountain in the Atacama desert, Chile"},
    "saleve": {"id": 816725, "user": 6921828, "by": "YannSauvin", "title": "Wind on top of Saleve mountains Switzerland, MS", "made": "wind on top of the Saleve, above Geneva"},
    "snow": {"id": 754256, "user": 12863902, "by": "HECKFRICKER", "title": "Winter Snowstorm Ambience", "made": "a snowstorm in Danville, Kentucky"},
    "toronto": {"id": 117513, "user": 181941, "by": "klangfabrik", "title": "winter wind 01c.aiff", "made": "a howling winter wind"},
    "pines": {"id": 670307, "user": 11519060, "by": "bruno.auzet", "title": "silent windy pine forest.wav", "made": "wind in a forest of high pines, France"},
    "tallpines": {"id": 73708, "user": 29263, "by": "Akacie", "title": "Akacie_AFW2007_01.aif", "made": "autumn wind in tall pines, Sweden"},
    "pine": {"id": 202989, "user": 1667744, "by": "sinewave1kHz", "title": "Wind_pine.wav", "made": "strong wind in a pine tree, Croatia"},
    "simeon": {"id": 238507, "user": 4212462, "by": "magnesium1", "title": "San Simeon Beach at Midnight 2", "made": "surf at San Simeon, California, at midnight"},
    "oregon1": {"id": 717146, "user": 7036691, "by": "ghosttropic", "title": "Short Sand Beach: Waves 3", "made": "waves on Short Sand Beach, Oregon, on a stormy day"},
    "oregon2": {"id": 717147, "user": 7036691, "by": "ghosttropic", "title": "Short Sand Beach: Waves 4", "made": "waves on Short Sand Beach, Oregon, on a stormy day"},
    "cliff": {"id": 31435, "user": 189568, "by": "greysound", "title": "018_OceanFrom250Feet_JMAustin_24Bit_48K.wav", "made": "the ocean from about 250 feet up"},
    "brittany": {"id": 706466, "user": 11519060, "by": "bruno.auzet", "title": "strong waves on rocks.wav", "made": "strong waves on rocks, Brittany"},
    "bournemouth": {"id": 426076, "user": 3380363, "by": "chris_dagorne", "title": "Storm waves breaking on sandy beach in Bournemouth - clean recording", "made": "storm waves on a sandy beach, Bournemouth"},
    "baltic": {"id": 441008, "user": 7834424, "by": "GirlWithSoundRecorder", "title": "Rough Baltic Sea", "made": "the rough Baltic Sea at Rowy, Poland"},
    "rapid": {"id": 414905, "user": 428137, "by": "DanGasior", "title": "Rapid Wide Mountain River.wav", "made": "a rapid, wide mountain river in Poland, from about 30 m"},
    "rivers": {"id": 394097, "user": 6544544, "by": "Bini_trns", "title": "River with small rapids", "made": "four rivers, recorded and mixed by the author"},
    "rapids": {"id": 454154, "user": 612689, "by": "kyles", "title": "river rushing rapids close smooth liquidy detail.flac", "made": "river rapids from close by"},
    "oldcart": {"id": 538438, "user": 11519060, "by": "bruno.auzet", "title": "horse with old cart.wav", "made": "a horse pulling an old cart over a bumpy path, France, 2009"},
    "oxcart": {"id": 36140, "user": 321601, "by": "plotzki", "title": "Carroca na colheita do Cafe.aif", "made": "an old cart with oxen, Brazil"},
    "steps": {"id": 159498, "user": 1177772, "by": "davilca", "title": "sfx-horse-steps-1.wav", "made": "two horses walking down a dirt road"},
    "boards": {"id": 698823, "user": 14953219, "by": "Funky_Audio", "title": "WOODFric_floor boards creaking slowly 2_Funky Audio_FASS.wav", "made": "floor boards creaking in an old house"},
    "floor": {"id": 154655, "user": 2592500, "by": "crcavol", "title": "Wood_Creeks.aif", "made": "creaks of the author's kitchen floor"},
    "mooring": {"id": 145721, "user": 981371, "by": "Rmutt", "title": "Mooring Rope.wav", "made": "a large mooring rope holding a ferry, San Francisco Bay"},
    "slosh": {"id": 166313, "user": 2104797, "by": "deleted_user_2104797", "title": "Sloshing.wav", "made": "small movements in water, in a studio"},
    "paddle": {"id": 316598, "user": 2291325, "by": "EpicWizard", "title": "Water_Paddle_soft_023.wav", "made": "one paddle stroke on a lake"},
    "goats": {"id": 755876, "user": 2061858, "by": "Garuda1982", "title": "Goats and sheep eating and bleating", "made": "goats and sheep eating and bleating, Leipzig"},
    "hens": {"id": 192035, "user": 3151527, "by": "Dann93", "title": "Chickens", "made": "chickens walking around the recorder"},
}
PINS = Path(__file__).with_name("freesound.sha256.json")
UA = {"User-Agent": "Mozilla/5.0 (audio build script)"}


def get(url):
    """Fetch a page or file. A busy server (429 or 5xx) or a broken connection gets nine more tries, further and
    further apart, about six minutes in all: GitHub's file server often says 503 and is well again a second later."""
    for wait in (1, 2, 4, 8, 15, 30, 60, 90, 150, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return r.read()
        except (urllib.error.URLError, OSError) as e:           # an HTTPError is a URLError too
            code = getattr(e, "code", None)
            if wait is None or isinstance(getattr(e, "reason", None), ssl.SSLCertVerificationError) or (code is not None and code != 429 and code < 500):
                raise
            print(f"  waiting {wait} s, {e}: {url[:120]}", flush=True)
            time.sleep(wait)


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
        pins |= {key: f["sha"]} if "sha" in f else {}           # a script may keep the pins of its own recordings (mapnews.py)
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
