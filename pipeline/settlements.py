"""Towns and villages inside the regions (issue #231): `data/hex/settlements-10mi.json`.

`python3 -m pipeline settlements` reads the committed regions, roads, resources and movement files and
the list in `towns.yaml`. It needs no download. The rules it applies are in that file.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import yaml

from . import hexgrid, network, project

HERE = Path(__file__).resolve().parent
MILES = network.MILES
SP = MILES * project.METRES_PER_MILE
GOODS = ("grain", "timber", "cattle", "wine")


def config(path: Path = HERE / "towns.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def key(i: str) -> tuple[int, int]:
    q, r = i.split(",")
    return int(q), int(r)


def dist(a: str, b: str) -> int:
    return hexgrid.distance(key(a), key(b))


def chance(i: str, salt: int) -> float:
    """A repeatable number from 0 to 1 for a hex, so villages never move between builds."""
    q, r = key(i)
    h = (q * 374761393 + r * 668265263 + salt * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFFFF) / 2**32


def junctions(roads: list[dict]) -> set[str]:
    """Hexes where three or more ways meet."""
    near: dict[str, set[str]] = {}
    for r in roads:
        for a, b in zip(r["hexes"], r["hexes"][1:]):
            near.setdefault(a, set()).add(b)
            near.setdefault(b, set()).add(a)
    return {h for h, n in near.items() if len(n) >= 3}


def lands(regions: list[dict], towns: list[dict], reach: int) -> dict[str, list[str]]:
    """The hexes that feed each town: near it, and nearer to it than to the capital or another town."""
    out = {t["id"]: [] for t in towns}
    for r in regions:
        mine = [t for t in towns if t["region"] == r["id"]]
        for h in r["hexes"]:
            d, i = min((dist(h, t["hex"]), t["id"]) for t in mine)
            if d <= reach and d < dist(h, r["hex"]):
                out[i].append(h)
    return out


def place(cfg: dict, regions: dict, height, lake, rec, ores: dict, harbors: dict, cross: set[str]) -> list[dict]:
    rules, out, errs = cfg["rules"], [], []
    for t in cfg["towns"]:
        name, r = t["name"], regions[t["region"]]
        x, y = network.snap(t["at"], height, lake, rec, SP)
        h = "{},{}".format(*hexgrid.from_plane(x, -y, SP))
        if h not in r["hexes"]:
            home = next((k for k, v in regions.items() if h in v["hexes"]), None)
            errs.append(f"{name}: hex {h} is in {home}, not {t['region']}")
            continue
        close = min((dist(h, o), n) for n, o in [(r2["name"], r2["hex"]) for r2 in regions.values()] + [(o["name"], o["hex"]) for o in out])
        if close[0] < (1 if t.get("close") else rules["apart_hexes"]):
            errs.append(f"{name}: {close[0]} hexes from {close[1]}")
        holds = []
        for v in t["holds"]:
            kind, _, ref = v.partition(":")
            if kind in ("ore", "harbor"):
                site = (ores if kind == "ore" else harbors).get(ref)
                if site is None:
                    errs.append(f"{name}: no {kind} {ref}")
                    continue
                if dist(h, site["hex"]) > rules["site_hexes"]:
                    errs.append(f"{name}: {ref} is {dist(h, site['hex'])} hexes off")
                holds.append({"kind": kind, "id": site["id"]})
            else:
                if kind == "crossroads" and min(dist(h, j) for j in cross) > rules["crossroads_hexes"]:
                    errs.append(f"{name}: no junction within {rules['crossroads_hexes']} hexes")
                holds.append({"kind": kind})
        lon, lat = project.inverse(x, y)
        out.append({"id": name.lower(), "name": name, "named": t.get("named", "suggested"), "region": t["region"], "near": t["near"],
                    "at": [round(float(lat), 4), round(float(lon), 4)], "xy": [int(round(x)), int(round(y))], "hex": h, "holds": holds})
    held = [h["id"] for t in out for h in t["holds"] if "id" in h]
    errs += [f"{i} is held by two towns" for i in sorted({i for i in held if held.count(i) > 1})]
    if errs:
        raise SystemExit("towns.yaml:\n  " + "\n  ".join(errs))
    return out


def villages(rules: dict, regions: list[dict], yields: dict, taken: list, height, wet) -> list[dict]:
    """One where a hex grows enough grain, at a repeatable spot on dry ground clear of capitals and towns."""
    out = []
    for r in regions:
        for h in r["hexes"]:
            grain = yields.get(h, {}).get("grain", 0)
            if grain < rules["grain"]:
                continue
            px, py = hexgrid.to_plane(*key(h), SP)
            for n in range(8):
                a, d = 2 * np.pi * chance(h, 2 * n), SP * 0.4 * np.sqrt(chance(h, 2 * n + 1))
                x, y = px + d * np.cos(a), -py + d * np.sin(a)
                i, j = height.rc(x, y)
                if not wet[i - 1:i + 2, j - 1:j + 2].any() and min(np.hypot(x - q[0], y - q[1]) for q in taken) >= rules["apart_km"] * 1000:
                    out.append({"xy": [int(round(x)), int(round(y))], "region": r["id"], "size": 2 if grain >= rules["large"] else 1})
                    break
    return out


def build(root: Path) -> str:
    d, cfg = root / "data" / "hex", config()
    load = lambda n: json.loads((d / f"{n}-{MILES}mi.json").read_text(encoding="utf-8"))  # noqa: E731
    regions, roads, res, move = load("regions")["regions"], load("roads")["roads"], load("resources"), load("movement")
    terr = {t["id"]: t for t in network.read_lines(d / f"terrain-{MILES}mi.json")}
    rec = {key(h): {"impassable": bool(terr[h].get("impassable"))} for r in regions for h in r["hexes"]}
    height = network.Height(d)
    lake = network.lake_mask(d, height)
    height.sea |= network.water_share(d, height, lake) >= network.WET_SHARE
    rules, by = cfg["rules"], {r["id"]: r for r in regions}
    ores, harbors, cross = {o["name"]: o for o in res["ores"]}, {h["id"]: h for h in move["harbors"]}, junctions(roads)
    towns = place(cfg, by, height, lake, rec, ores, harbors, cross)

    yields = {h["id"]: h["yields"] for h in res["hexes"]}
    worth = lambda hs: sum(yields.get(h, {}).get(g, 0) for h in hs for g in GOODS)  # noqa: E731
    major = {o["id"] for o in res["ores"] if o["size"] == "major"} | {h["id"] for h in move["harbors"] if h["quality"] != "poor"}
    land, sz = lands(regions, towns, rules["reach_hexes"]), rules["town_size"]
    for t in towns:
        t["share"] = worth(land[t["id"]]) / max(1, worth(by[t["region"]]["hexes"]))
        grain = sum(yields.get(h, {}).get("grain", 0) for h in land[t["id"]])
        t["size"] = min(3, 1 + (grain >= sz["grain"]) + any(h.get("id") in major for h in t["holds"]) * sz["major_site"]
                        + any(h["kind"] == "crossroads" for h in t["holds"]) * sz["crossroads"])
    for r in regions:
        mine = [t for t in towns if t["region"] == r["id"]]
        cut = min(1.0, rules["max_share"] / max(1e-9, sum(t["share"] for t in mine)))
        for t in mine:
            t["share"] = max(0.01, int(t["share"] * cut * 100) / 100)

    rank = sorted((worth(r["hexes"]) for r in regions), reverse=True)
    rich, great = rank[len(rank) // 3 - 1], [h["hex"] for h in move["harbors"] if h["quality"] == "great"]
    caps = {r["id"]: 5 if r.get("seat") else 4 if worth(r["hexes"]) >= rich or any(dist(r["hex"], g) <= 1 for g in great) else 3 for r in regions}
    vs = villages(rules["villages"], regions, yields, [r["xy"] for r in regions] + [t["xy"] for t in towns], height, height.sea | lake)
    meta = {"format": "rome-settlements/1", "hexMiles": MILES, "grid": f"grid-{MILES}mi.json", "projection": project.PROJ, "rules": rules,
            "counts": {"towns": len(towns), "villages": len(vs), "townsBySize": {str(s): sum(t["size"] == s for t in towns) for s in (1, 2, 3)},
                       "capitalsBySize": {str(s): sum(v == s for v in caps.values()) for s in (3, 4, 5)}}}
    text = network.dumps(meta, towns=towns, villages=vs)
    return text.replace(',\n"towns":[', ',\n"capitals":' + network.enc(caps) + ',\n"towns":[', 1)


def path_of(root: Path) -> Path:
    return root / "data" / "hex" / f"settlements-{MILES}mi.json"


def validate(root: Path) -> list[str]:
    p = path_of(root)
    return [] if p.exists() and p.read_text(encoding="utf-8") == build(root) else [f"{p.name}: stale, run `python3 -m pipeline settlements`"]


def run(root: Path) -> int:
    text = build(root)
    path_of(root).write_text(text, encoding="utf-8", newline="\n")
    print(f"wrote {path_of(root)} ({len(text):,} bytes)")
    return 0
