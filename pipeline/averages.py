"""Average battle maps and fords (issue #229): squares cut out of the nine real battlefields, and how each measures.

Reads the committed fields only, so it needs no downloads. The choices are in averages.yaml. What a square is like is
measured on the ground as a battle gets it: `cut` and `steep` are copies of `cutGround` and `readGround` in
src/sim/ground.ts, and a test holds the two together.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np
import yaml

HERE = Path(__file__).resolve().parent
KINDS = ("open-plain", "rolling-hills", "steep-hills", "mountain-pass", "pine-forest", "oak-savanna", "desert-scrub", "marsh", "river-crossing", "coast")

# The battle's field (HALF in src/sim/battle.ts, LATTICE, STEEP_DEG and STEEP_PATCH in src/sim/ground.ts), metres and degrees.
HALF_M, LATTICE_M, STEEP_DEG, STEEP_PATCH = 320, 5, 20.0, 8
N = 2 * HALF_M // LATTICE_M + 1
RULE_CELL_M = 250.0  # slopes in the hex files, and so in the rules for the tags, are between cells of this size


def config(path: Path = HERE / "averages.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


# ---- the file


def add(fields: list[dict], cfg: dict | None = None) -> tuple[dict, list[dict]]:
    """The squares by kind, and the field records with their fords. Everything else in the records stays."""
    cfg = config() if cfg is None else cfg
    known = {f["id"] for f in fields}
    averages = {k: [{"field": s["field"], "box": s["box"]} for s in cfg["averages"][k]] for k in KINDS if cfg["averages"].get(k)}
    unknown = (set(cfg["averages"]) - set(KINDS)) | (set(cfg["fords"]) - known) | ({s["field"] for q in averages.values() for s in q} - known)
    if unknown:
        raise SystemExit(f"averages.yaml: no such kind or field: {', '.join(sorted(unknown))}")
    records = []
    for f in fields:
        f = {k: v for k, v in f.items() if k != "fords"}
        if f["id"] in cfg["fords"]:
            f["fords"] = [{"x": q["x"], "y": q["y"], "r": q["r"]} for q in cfg["fords"][f["id"]]]
        records.append(f)
    return averages, records


def dumps(meta: dict, averages: dict, fields: list[dict]) -> str:
    """index.json: the header, a line for each kind, a line for each field."""
    from .network import enc

    kinds = ",\n".join(f'"{k}":' + enc(v) for k, v in averages.items())
    return '{"meta":' + enc(meta) + ',\n"averages":{\n' + kinds + '\n},\n"fields":[\n' + ",\n".join(enc(f) for f in fields) + "\n]}\n"


def build(root: Path) -> dict[Path, bytes]:
    """index.json again, with the squares and fords of averages.yaml. The records and the pictures stay as they are."""
    path = root / "data" / "hex" / "battlefields" / "index.json"
    f = json.loads(path.read_text(encoding="utf-8"))
    return {path: dumps(f["meta"], *add(f["fields"])).encode()}


# ---- the ground of a battle


@lru_cache(maxsize=None)
def load(root: Path, k: str) -> tuple[dict, np.ndarray, np.ndarray]:
    """A field's record, its heights in whole steps and its cover codes, row by row from the north-west."""
    from PIL import Image

    d = root / "data" / "hex" / "battlefields"
    f = json.loads((d / "index.json").read_text(encoding="utf-8"))
    r = next(r for r in f["fields"] if r["id"] == k)
    return r, np.asarray(Image.open(d / r["height"])).astype(float), np.asarray(Image.open(d / r["coverMap"])) // f["meta"]["codeStep"]


def lattice() -> tuple[np.ndarray, np.ndarray]:
    """East and north of every point of the battle's field, metres."""
    v = np.arange(N) * LATTICE_M - HALF_M
    return np.meshgrid(v, -v)


def cut(r: dict, height: np.ndarray, cover: np.ndarray, box: dict) -> dict:
    """The ground of a battle in this square, side 0 in the south: heights in metres, cover, and the place of each point in the field."""
    x, z = lattice()
    k, t, top = box["sizeM"] / (2 * HALF_M), np.radians(box["facing"]), len(height) - 1
    e, o = box["x"] + (x * np.cos(t) + z * np.sin(t)) * k, box["y"] + (z * np.cos(t) - x * np.sin(t)) * k
    col, row = np.clip(e / r["cellM"] + top / 2, 0, top), np.clip(top / 2 - o / r["cellM"], 0, top)
    p, q = np.minimum(top - 1, col.astype(int)), np.minimum(top - 1, row.astype(int))
    u, v = col - p, row - q
    h = (height[q, p] * (1 - u) + height[q, p + 1] * u) * (1 - v) + (height[q + 1, p] * (1 - u) + height[q + 1, p + 1] * u) * v
    return {"h": np.floor(h * r["heightStepM"] * 100 / k + 0.5) / 100, "cover": cover[np.floor(row + 0.5).astype(int), np.floor(col + 0.5).astype(int)], "east": e, "north": o, "k": k}


def slopes(h: np.ndarray) -> np.ndarray:
    """Degrees at each point, between its neighbours on both sides (one-sided at the edge of the field)."""
    p = np.pad(h, 1, mode="edge")
    w = np.pad(np.full(N - 2, 2 * LATTICE_M), 1, constant_values=LATTICE_M)
    return np.degrees(np.arctan(np.hypot((p[1:-1, 2:] - p[1:-1, :-2]) / w, (p[:-2, 1:-1] - p[2:, 1:-1]) / w[:, None])))


def steep(h: np.ndarray) -> np.ndarray:
    """Where no formation can stand: over 20 degrees, in patches of 8 points or more."""
    from scipy.ndimage import label

    parts, _ = label(slopes(h) > STEEP_DEG, np.ones((3, 3)))
    return (parts > 0) & (np.bincount(parts.ravel())[parts] >= STEEP_PATCH)


def water(c: dict, water_code: int, fords=()) -> tuple[np.ndarray, np.ndarray]:
    """Water too deep to cross, and water men can wade."""
    wet = c["cover"] == water_code
    wade = np.zeros(wet.shape, bool)
    for f in fords:
        wade |= np.hypot(c["east"] - f["x"], c["north"] - f["y"]) <= f["r"]
    return wet & ~wade, wet & wade


def footprints(units: list, side: int) -> np.ndarray:
    """Row and column of points under each unit of an army: [units, points, 2]. `units` are [x, z, front, depth] of side 0."""
    out = []
    for x, z, front, deep in units:
        a, b = np.meshgrid(np.linspace(-0.5, 0.5, 7) * front + x, z - np.linspace(0, 1, 3) * deep)
        s = 1 if side == 0 else -1
        out.append(np.column_stack([(HALF_M - s * b.ravel()) / LATTICE_M, (HALF_M + s * a.ravel()) / LATTICE_M]))
    return np.clip(np.round(np.array(out)), 0, N - 1).astype(int)


def way(shut: np.ndarray, armies: tuple[list, list]) -> int:
    """Width in metres of the widest way from army to army that is not steep and not deep water, 0 without one.
    The narrowest place on that way decides. Both armies count as reached when most of their units stand on or beside it."""
    from scipy.ndimage import distance_transform_edt, label

    room = distance_transform_edt(np.pad(~shut, 1))[1:-1, 1:-1] * LATTICE_M  # the edge of the field is shut too
    mids = [footprints(a, s)[:, 3] for s, a in enumerate(armies)]

    def joined(d: float) -> bool:
        parts, n = label(room >= d)
        near = [[set(np.unique(parts[max(0, r - 8): r + 9, max(0, c - 8): c + 9])) for r, c in m] for m in mids]
        return any(all(sum(k in s for s in side) > len(side) / 2 for side in near) for k in range(1, n + 1))

    # The wider the way asked for, the fewer places are left, so the widest is found by halving.
    steps = np.unique(room[room > 0])
    lo, hi = 0, len(steps)
    while lo < hi:
        m = (lo + hi) // 2
        lo, hi = (m + 1, hi) if joined(steps[m]) else (lo, m)
    if lo == 0:
        return 0
    best = steps[lo - 1]
    return round(max(0.0, 2 * float(best) - LATTICE_M))  # the points on both sides are half open


def measure(root: Path, k: str, box: dict, armies: dict[str, list], fords=None) -> dict:
    """What a square is like, on the ground as the battle gets it. `armies` are lists of [x, z, front, depth] for side 0."""
    r, height, cover = load(root, k)
    names = json.loads((root / "data" / "hex" / "battlefields" / "index.json").read_text(encoding="utf-8"))["meta"]["cover"]
    c = cut(r, height, cover, box)
    s, sl = steep(c["h"]), slopes(c["h"])
    deep, wade = water(c, names.index("water"), r.get("fords", []) if fords is None else fords)
    x, z = lattice()
    # The slope the hex rules mean: between the means of 250 m cells of the real ground.
    m = int(round(box["sizeM"] / RULE_CELL_M))
    cell = np.minimum(np.arange(N) * m // N, m - 1)
    big = np.zeros((m, m))
    np.add.at(big, np.ix_(cell, cell), c["h"])
    big *= c["k"] / np.outer(np.bincount(cell), np.bincount(cell))
    gy, gx = np.gradient(big, RULE_CELL_M)
    foot = {n: [footprints(a, side).reshape(-1, 2).T for side in (0, 1)] for n, a in armies.items()}
    worst = lambda a: [round(max(float(a[tuple(f[side])].mean()) for f in foot.values()), 3) for side in (0, 1)]  # noqa: E731
    homes = [(np.abs(x) <= 170) & (np.abs(z - q * 125) <= 45) for q in (-1, 1)]
    return {"slope": round(float(sl.mean()), 1), "ruleSlope": round(float(np.degrees(np.arctan(np.hypot(gx, gy))).mean()), 1), "steep": round(float(s.mean()), 3),
            "relief": round(float(np.ptp(c["h"]) * c["k"])), "cover": {n: round(float((c["cover"] == i).mean()), 3) for i, n in enumerate(names) if (c["cover"] == i).any()},
            "rise": round(float(c["h"][homes[1]].mean() - c["h"][homes[0]].mean()), 1), "homeSlope": [round(float(sl[q].mean()), 1) for q in homes],
            "homeSteep": worst(s), "homeDeep": worst(deep), "homeWet": worst(deep | wade | (c["cover"] == names.index("marsh"))),
            "way": min(way(s | deep, (a, a)) for a in armies.values()), "wayNoFord": min(way(s | deep | wade, (a, a)) for a in armies.values())}


# ---- what makes a square good

# How each kind has to look. Slopes are `ruleSlope`, the way the rules for the tags measure them (battle-tags-10mi.json, `meta.rules`).
LOOKS = {
    "open-plain": lambda m: m["ruleSlope"] < 2.5 and m["steep"] < 0.01 and m["cover"].get("grass", 0) > 0.85,
    "rolling-hills": lambda m: 2.5 <= m["ruleSlope"] < 8 and m["steep"] < 0.1,
    "steep-hills": lambda m: m["ruleSlope"] >= 8,
    "mountain-pass": lambda m: m["steep"] >= 0.15 and m["way"] <= 160,  # up to 370 m of real ground, a wide defile
    "pine-forest": lambda m: m["cover"].get("forest", 0) >= 0.3,
    "oak-savanna": lambda m: 0.2 <= m["cover"].get("oak", 0) <= 0.6 and m["ruleSlope"] < 8,
    "desert-scrub": lambda m: m["cover"].get("scrub", 0) + m["cover"].get("bare", 0) >= 0.4,
    "marsh": lambda m: m["cover"].get("marsh", 0) >= 0.3,  # the rule asks for 10 percent of a hex; a square has to show it
    "river-crossing": lambda m: m["wayNoFord"] == 0 and m["cover"].get("water", 0) >= 0.03,
    "coast": lambda m: False,  # no field has any sea
}
WAY_M = 30  # a way between the armies at least this wide, in battle metres
WADE = 0.03  # at most this share of an army's ground in deep water
STEEP_HOME = {"steep-hills": 0.15, "mountain-pass": 0.15}  # at most this share on steep ground, elsewhere a tenth
# How much higher the second side stands, in battle metres; elsewhere 5 m either way. Hills are never quite even: with 7 m
# between them equal armies still won about as often from below (11 of 24 battles on the first of the steep hills).
RISE_M = {"mountain-pass": (-5, 20), "steep-hills": (-7, 7)}
APART_M, TURNED = 750, 60  # two squares of one field and kind lie this far apart, or are turned this many degrees


def faults(m: dict, kind: str | None = None) -> list[str]:
    """What is wrong with a measured square; with a kind, also whether it looks like it."""
    low, high = RISE_M.get(kind, (-5, 5))
    out = [f"does not look like {kind}"] if kind and not LOOKS[kind](m) else []
    out += [f"side {i}: {v:.0%} of its places are too steep" for i, v in enumerate(m["homeSteep"]) if v > STEEP_HOME.get(kind, 0.1)]
    out += [f"side {i}: {v:.1%} of its places are in deep water" for i, v in enumerate(m["homeDeep"]) if v > WADE]
    out += [f"side 1 stands {m['rise']} m higher"] if not low <= m["rise"] <= high else []
    return out + ([f"the way between the armies is {m['way']} m wide"] if m["way"] < WAY_M else [])
