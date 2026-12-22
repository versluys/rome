"""What it costs to cross every hex by land and sea, and the harbors (issue #217, spiral 5).

    python3 -m pipeline movement          # writes movement-10mi.json from committed files, about a minute

Weights and rules are in movement.yaml, harbors in harbors.yaml. The marching rules that use the file
are in src/shared/march.ts. `March` below is a copy of them for the route checks, and a test compares
the two.
"""

from __future__ import annotations

import heapq
import json
from pathlib import Path

import numpy as np
import yaml

from . import hexgrid, lakes, network, output, passable, project, terrain

HERE = Path(__file__).resolve().parent
PARTS = ("slope", "climb", "forest", "dry", "ground")
SP = network.MILES * project.METRES_PER_MILE


def config(path: Path = HERE / "movement.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def ground_cover(hexdir: Path, h: network.Height) -> dict[str, np.ndarray]:
    """Share of each heightmap pixel in each cover class, from the 125 m ground tiles."""
    from PIL import Image

    m = json.loads((hexdir / "ground" / "index.json").read_text(encoding="utf-8"))
    f = int(h.cell // m["cellM"])
    n = m["tilePx"] // f
    out = {k: np.zeros(h.m.shape, np.float32) for k in m["cover"]}
    out["off"][:] = 1.0
    for c, r in m["tiles"]:
        a = np.round(np.asarray(Image.open(hexdir / "ground" / f"{c}-{r}-c.webp").convert("L")) / m["codeStep"])
        for i, k in enumerate(m["cover"]):
            part = out[k][r * n:(r + 1) * n, c * n:(c + 1) * n]
            part[:] = (a == i).reshape(n, f, n, f).mean(axis=(1, 3))[:part.shape[0], :part.shape[1]]
    return out


class Cells:
    """Heightmap pixels by hex."""

    def __init__(self, h: network.Height, ids: dict[tuple[int, int], int]):
        g = terrain.AnalysisGrid(h.x0, h.y1, h.cell, h.m.shape[1], h.m.shape[0])
        key = terrain.hex_keys(g, SP)
        ks = np.array([int(terrain._key(np.int64(q), np.int64(r))) for q, r in ids])
        order = np.argsort(ks)
        at = np.clip(np.searchsorted(ks[order], key), 0, len(ks) - 1)
        self.of = np.where(ks[order][at] == key, order[at], -1)  # index of the hex each pixel is in
        self.n = len(ks)
        self.count = np.bincount(self.of[self.of >= 0], minlength=self.n)

    def mean(self, v: np.ndarray, where: np.ndarray) -> np.ndarray:
        """Mean of v over each hex's pixels in `where`; 0 for a hex with none."""
        ok = where & (self.of >= 0)
        s = np.bincount(self.of[ok], weights=v[ok], minlength=self.n)
        return s / np.maximum(np.bincount(self.of[ok], minlength=self.n), 1)


# ---- land


def ascent(z: np.ndarray, inside: np.ndarray, sides: list[np.ndarray], cell: float) -> float | None:
    """Metres gained and lost, halved, on the easiest way across a hex, averaged over its three
    crossings (each side to the opposite one). `sides[i]` masks the border cells on side i."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra

    H, W = z.shape
    idx = np.arange(H * W).reshape(H, W)
    I, J, V = [], [], []
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        a = (slice(0, H - dr), slice(max(0, -dc), W - max(0, dc)))
        b = (slice(dr, H), slice(max(0, dc), W - max(0, -dc)))
        ok = inside[a] & inside[b]
        d = cell * float(np.sqrt(dr * dr + dc * dc))
        I.append(idx[a][ok]); J.append(idx[b][ok]); V.append((d * network.step_cost(np.abs(z[a] - z[b]) / d))[ok])
    g = coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), shape=(H * W, H * W)).tocsr()
    flat, got = z.ravel(), []
    for opposite in (3, 2, 4):  # straight across; a cape or a lake shore may allow only a bent way
        for i in range(6 if opposite != 3 else 3):
            src, dst = idx[sides[i] & inside], idx[sides[(i + opposite) % 6] & inside]
            if not len(src) or not len(dst):
                continue
            dist, pred, _ = dijkstra(g, directed=False, indices=src, return_predecessors=True, min_only=True)
            n = int(dst[np.argmin(dist[dst])])
            if not np.isfinite(dist[n]):
                continue
            up = 0.0
            while pred[n] >= 0:
                up += abs(flat[n] - flat[pred[n]])
                n = int(pred[n])
            got.append(up / 2)
        if got:
            return float(np.mean(got))
    return None


def climbs(h: network.Height, cells: Cells, keys: list[tuple[int, int]], dry: np.ndarray, want) -> dict[int, float]:
    """`ascent` for every wanted hex index."""
    index = {k: i for i, k in enumerate(keys)}
    out = {}
    pad = int(SP / np.sqrt(3) // h.cell) + 2
    for i in want:
        q, r = keys[i]
        x, y = hexgrid.to_plane(q, r, SP)
        r0, c0 = h.rc(x, -y)
        box = (slice(max(0, r0 - pad), r0 + pad + 1), slice(max(0, c0 - pad), c0 + pad + 1))
        of = cells.of[box]
        mine = (of == i) & dry[box]
        sides = []
        for dq, dr in hexgrid.NEIGHBOURS:
            other = of == index.get((q + dq, r + dr), -2)
            near = np.zeros_like(other)
            near[1:] |= other[:-1]; near[:-1] |= other[1:]; near[:, 1:] |= other[:, :-1]; near[:, :-1] |= other[:, 1:]
            sides.append(near)
        got = ascent(h.m[box], mine, sides, h.cell) if mine.any() else None
        if got is None:  # hardly any dry ground: half the height range of what there is
            got = float(np.ptp(h.m[box][mine])) / 2 if mine.any() else 0.0
        out[i] = got
    return out


def upsample(path: Path, shape: tuple[int, int], cell: float, small: float, scale: float) -> np.ndarray:
    """A coarse committed grid on the heightmap's pixels (both start at its north-west corner)."""
    from PIL import Image

    a = np.asarray(Image.open(path)).astype(np.float32) * scale
    f = int(small // cell)
    r, c = np.minimum(np.arange(shape[0]) // f, a.shape[0] - 1), np.minimum(np.arange(shape[1]) // f, a.shape[1] - 1)
    return a[np.ix_(r, c)]


def fresh_lakes(hexdir: Path, h: network.Height) -> np.ndarray:
    """Metres to the nearest lake one can drink from, the restored ones (Tulare Lake) included."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy.ndimage import distance_transform_edt

    recs = json.loads((hexdir / "lakes.json").read_text(encoding="utf-8"))["lakes"]
    fresh = {r["id"] for r in recs if r["class"] != "alkaline"}
    geoms = [r["geom"] for r in lakes.parse((hexdir / "lakes.json").read_text(encoding="utf-8")) if r["id"] in fresh]
    m = rasterize(geoms, out_shape=h.m.shape, transform=from_origin(h.x0, h.y1, h.cell, h.cell), fill=0, default_value=1, dtype=np.uint8)
    return distance_transform_edt(m == 0) * h.cell


def aridity(hexdir: Path, keys, w: dict) -> np.ndarray:
    """1 where yearly rain (PRISM, read for spiral 4) is dry_mm or less, 0 at wet_mm or more. Vancouver
    Island has no US data and counts as wet, by hand from local patterns (Eric, Dec 21)."""
    f = json.loads((hexdir / f"resource-inputs-{network.MILES}mi.json").read_text(encoding="utf-8"))
    at = f["meta"]["columns"].index("rain")
    rain = {h[0]: h[at] for h in f["hexes"]}
    mm = np.array([rain.get(f"{q},{r}", w["wet_mm"]) for q, r in keys], float)
    return np.clip((w["wet_mm"] - mm) / (w["wet_mm"] - w["dry_mm"]), 0, 1)


def army_hexes(cfg: dict, gridh, terr, roads) -> list[int]:
    """Indexes of the hexes an army can enter: playable, not impassable, and not mostly water unless a road crosses."""
    on_road, w, out = {h for r in roads for h in r["hexes"]}, cfg["no_army"], []
    for i, (g, t) in enumerate(zip(gridh, terr)):
        lake = t["terrain"].get("lake", 0.0)
        wet = lake > w["lake_share"] * g["land"] or g["land"] - lake < w["dry_share"]
        if network.playable(g) and not t["impassable"] and (g["id"] in on_road or not wet):
            out.append(i)
    return out


def straits(cells: Cells, keys, gridh, dry: np.ndarray, want, roads, rivers) -> list[list[str]]:
    """Pairs of neighbouring hexes an army can enter with only water between them, such as the two sides of
    the Golden Gate, or with the larger part of their ground on different landmasses. Left out: pairs a road joins (it has a ferry) and pairs a big river already closes."""
    from scipy.ndimage import label

    joined, on = set(), set(want)
    lab, _ = label(dry, structure=np.ones((3, 3), int))
    ok = dry & (cells.of >= 0)
    pair, n = np.unique(cells.of[ok].astype(np.int64) * (lab.max() + 1) + lab[ok], return_counts=True)
    mass = {}
    for k in np.lexsort((-pair, n)):  # the largest piece of each hex is written last
        mass[int(pair[k] // (lab.max() + 1))] = int(pair[k] % (lab.max() + 1))
    for a, b in ((np.s_[1:, :], np.s_[:-1, :]), (np.s_[:, 1:], np.s_[:, :-1])):
        p, q = cells.of[a], cells.of[b]
        ok = (p != q) & (p >= 0) & (q >= 0) & dry[a] & dry[b]
        joined |= {frozenset(x) for x in zip(p[ok].tolist(), q[ok].tolist())}
    skip = {step(a, b) for r in roads for a, b in zip(r["hexes"][:-1], r["hexes"][1:])} | {step(s["a"], s["b"]) for s in rivers["blocked"]}
    index, out = {k: i for i, k in enumerate(keys)}, []
    for i in want:
        for n in hexgrid.neighbours(*keys[i]):
            j = index.get(n, -1)
            if j > i and j in on and (frozenset((i, j)) not in joined or mass.get(i) != mass.get(j)) and step(gridh[i]["id"], gridh[j]["id"]) not in skip:
                out.append(sorted((gridh[i]["id"], gridh[j]["id"])))
    return sorted(out)


def land_parts(root: Path, cfg: dict, h: network.Height, cells: Cells, keys, terr, cover, wet, want) -> dict[int, dict]:
    d, w = root / "data" / "hex", cfg["parts"]
    dry_land = (wet < 0.5) & ~h.sea
    canopy = sum(v * cover[k] for k, v in w["forest"]["canopy"].items())
    far = np.minimum(upsample(d / "water-near.png", h.m.shape, h.cell, 1000, 500), fresh_lakes(d, h))
    thirst = np.clip((far - w["dry"]["near_m"]) / (w["dry"]["far_m"] - w["dry"]["near_m"]), 0, 1)
    ground = sum(w["ground"][k] * cover[k] for k in ("scrub", "marsh", "bare"))
    m = {"forest": w["forest"]["full_canopy"] * cells.mean(canopy, dry_land), "dry": w["dry"]["full"] * cells.mean(thirst, dry_land) * aridity(d, keys, w["dry"]), "ground": cells.mean(ground, dry_land)}
    up = climbs(h, cells, keys, dry_land, want)
    out = {}
    for i in want:
        v = {"slope": w["slope"]["per_degree"] * max(0.0, terr[i]["slopeMean"] - w["slope"]["free_degrees"]),
             "climb": w["climb"]["per_1000_m"] * up[i] / 1000, **{k: float(a[i]) for k, a in m.items()}}
        out[i] = {k: round(x, 2) for k, x in v.items() if x >= cfg["min_part"]}
    return out


# ---- water


def seaway(h: network.Height, cover, wet: np.ndarray) -> np.ndarray:
    """Pixels of water joined to the open sea, bays and wide estuaries included."""
    from scipy.ndimage import label

    lab, _ = label(wet >= 0.5, structure=np.ones((3, 3), int))
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    return lab == int(np.argmax(sizes))


def water_kinds(cfg: dict, h: network.Height, cells: Cells, keys, sea: np.ndarray, ports: set[int]) -> dict[int, str]:
    w = cfg["water"]
    ok = cells.of >= 0
    share = np.bincount(cells.of[ok & sea], minlength=cells.n) / np.maximum(cells.count, 1)
    ships = {i for i in range(cells.n) if share[i] >= w["min_share"]} | ports
    index = {k: i for i, k in enumerate(keys)}
    landy = np.bincount(cells.of[ok & ~sea], minlength=cells.n) > 40  # 10 square km of land
    near = {i for i in range(cells.n) if landy[i]}
    ring = set(near)
    for _ in range(w["coastal_hexes"]):
        ring |= {index[n] for i in ring for n in hexgrid.neighbours(*keys[i]) if n in index}
    by_hex = {k: v for k, v in zip(*_group(cells.of, ok & sea))}
    out = {}
    for i in sorted(ships):
        if i not in ring:
            out[i] = "open"
        else:
            out[i] = "sheltered" if i in by_hex and closed(sea, by_hex[i], h.cell, w["fetch_km"]) >= w["closed_share"] else "coastal"
    return out


def _group(of: np.ndarray, where: np.ndarray):
    """Hex indexes, and the (row, col) of each one's pixels."""
    r, c = np.nonzero(where)
    k = of[r, c]
    o = np.argsort(k, kind="stable")
    r, c, k = r[o], c[o], k[o]
    u, at = np.unique(k, return_index=True)
    return [int(x) for x in u], [np.column_stack(x) for x in zip(np.split(r, at[1:]), np.split(c, at[1:]))]


def closed(sea: np.ndarray, pts: np.ndarray, cell: float, fetch_km: float) -> float:
    """Share of 24 bearings on which land lies within fetch_km, averaged over up to 12 spots of water."""
    pts = pts[np.linspace(0, len(pts) - 1, min(12, len(pts))).astype(int)]
    t = np.arange(1, int(fetch_km * 1000 / cell) + 1)
    hit = 0
    for a in range(24):
        s, c = np.sin(np.pi * a / 12), np.cos(np.pi * a / 12)
        r = np.clip(np.rint(pts[:, :1] + s * t).astype(int), 0, sea.shape[0] - 1)
        k = np.clip(np.rint(pts[:, 1:] + c * t).astype(int), 0, sea.shape[1] - 1)
        hit += (~sea[r, k]).any(axis=1).mean()
    return hit / 24


def cite(p: dict, books: dict) -> str:
    if "wpi" in p:
        return f"World Port Index (NGA, Pub. 150) no. {p['wpi']['number']}, {p['wpi']['port']}: shelter {p['wpi']['shelter']}; quality judged by hand"
    return books[p["source"]] + (" (not read yet; quality unverified)" if p["basis"] == "unverified" else "; quality judged by hand")


def load_harbors(path: Path = HERE / "harbors.yaml", river: bool = False) -> list[dict]:
    """All harbors, or only the river ports."""
    book, out = yaml.safe_load(path.read_text(encoding="utf-8")), []
    for p in book["harbors"]:
        if river and p.get("kind") != "river":
            continue
        x, y = project.forward(p["at"][1], p["at"][0])
        q, r = hexgrid.from_plane(x, -y, SP)
        out.append({"id": p["id"], "name": p["name"], "quality": p["quality"], "at": p["at"], "xy": [int(round(x)), int(round(y))], "hex": f"{q},{r}",
                    "source": cite(p, book["sources"])})
    return sorted(out, key=lambda p: p["id"])


def ashore(harbors: list[dict], at: dict[str, int], army: set[int]) -> list[dict]:
    """Harbors with their hex moved to the nearest neighbour an army can enter, when it cannot enter their own."""
    for p in harbors:
        if at[p["hex"]] not in army:
            q, r = map(int, p["hex"].split(","))
            near = [k for k in hexgrid.neighbours(q, r) if at.get(f"{k[0]},{k[1]}", -1) in army]
            q, r = min(near, key=lambda k: (np.hypot(hexgrid.to_plane(*k, SP)[0] - p["xy"][0], hexgrid.to_plane(*k, SP)[1] + p["xy"][1]), k))
            p["hex"] = f"{q},{r}"
    return harbors


def snow_line(cfg: dict, lat: float) -> float:
    """Height in feet above which winter closes a pass at this latitude."""
    return cfg["line_ft"] - cfg["fall_ft_per_degree"] * (lat - cfg["at_lat"])


def snow_passes(cfg: dict, passes: list[dict], gridh: list[dict], terr: list[dict], army: set[int]) -> list[dict]:
    """The named passes that close in winter, and the hexes that close with them."""
    out = []
    for p in passes:
        line = snow_line(cfg, p["at"][0])
        if p.get("corridor") or p["ft"] < line:
            continue
        x, y = project.forward(p["at"][1], p["at"][0])
        near = {i: float(np.hypot(*(np.array(project.forward(g["lon"], g["lat"])) - (x, y)))) for i, g in enumerate(gridh)
                if i in army and p["name"] in terr[i].get("passes", [])}
        hs = [i for i, d in near.items() if d <= cfg["reach_miles"] * project.METRES_PER_MILE and terr[i]["elevMax"] / network.FT >= line]
        out.append({"name": p["name"], "ft": p["ft"], "lineFt": int(round(line, -1)), "hexes": sorted(gridh[i]["id"] for i in hs)})
    return sorted(out, key=lambda p: -p["ft"])


# ---- the file


def build(root: Path) -> str:
    cfg, d = config(), root / "data" / "hex"
    gridh, terr = network.read_lines(d / f"grid-{network.MILES}mi.json"), network.read_lines(d / f"terrain-{network.MILES}mi.json")
    keys = [(g["q"], g["r"]) for g in gridh]
    ids = {k: i for i, k in enumerate(keys)}
    h = network.Height(d)
    cover = ground_cover(d, h)
    lake = network.lake_mask(d, h)
    wet = np.maximum(sum(cover[k] for k in ("sea", "shoal", "shallow", "lake", "salt")), (h.sea | lake) * cover["off"])
    cells = Cells(h, ids)
    roads, rivers = (json.loads((d / f"{f}-{network.MILES}mi.json").read_text(encoding="utf-8")) for f in ("roads", "rivers"))
    want = army_hexes(cfg, gridh, terr, roads["roads"])
    parts = land_parts(root, cfg, h, cells, keys, terr, cover, wet, want)
    at = {g["id"]: i for i, g in enumerate(gridh)}
    harbors, river_ports = (ashore(load_harbors(river=r), at, set(want)) for r in (False, True))
    kinds = water_kinds(cfg, h, cells, keys, seaway(h, cover, wet), {at[p["hex"]] for p in harbors})
    kinds.update({at[k]: "sheltered" for k in {p["hex"] for p in river_ports} | {k for b in rivers["navigable"] if b["id"] in cfg["water"]["lake_fleets"] for k in b["hexes"]}})
    hexes = []
    for i, g in enumerate(gridh):
        rec = {"id": g["id"], **({"parts": parts[i]} if i in parts else {}), **({"water": kinds[i]} if i in kinds else {})}
        if len(rec) > 1:
            hexes.append(rec)
    n = {k: sum(v == k for v in kinds.values()) for k in ("open", "coastal", "sheltered")}
    meta = {"format": "rome-movement/1", "hexMiles": network.MILES, "grid": f"grid-{network.MILES}mi.json", "projection": project.PROJ,
            "sources": SOURCES, "weights": cfg["parts"], "supply": cfg["supply"],
            "rule": "a flat, open, watered hex costs 1; each part adds to it (pipeline/movement.yaml, src/shared/march.ts)",
            "straits": straits(cells, keys, gridh, (wet < 0.5) & ~h.sea, want, roads["roads"], rivers),
            "straitsRule": "steps between two hexes an army can enter with only water between them; close them like the blocked steps of the rivers file",
            "counts": {"land": len(parts), "harbors": len(harbors), **n}}
    enc = network.enc
    return ('{"meta":' + enc(meta) + ',\n"rules":' + enc(cfg["rules"]) + ',\n"snow":[\n' + ",\n".join(map(enc, snow_passes(cfg["snow"], passable.load_passes(), gridh, terr, set(parts)))) + '\n],\n"harbors":[\n' + ",\n".join(map(enc, harbors))
            + '\n],\n"hexes":[\n' + ",\n".join(map(enc, hexes)) + "\n]}\n")


SOURCES = ["Copernicus DEM GLO-90 (slope, climb)", "NHDPlus Version 2.1 (year-round streams)", "Annual NLCD Collection 1.1 land cover, 2021 (canopy by class, brush, marsh, bare ground, water)",
           "PRISM 30-year normals 1991 to 2020, PRISM Climate Group, Oregon State University, https://prism.oregonstate.edu (rain)"]


def path_of(root: Path) -> Path:
    return root / "data" / "hex" / f"movement-{network.MILES}mi.json"


def run(root: Path) -> int:
    text = build(root)
    output.write(path_of(root), text)
    print(f"wrote {path_of(root)} ({len(text):,} bytes) {json.loads(text)['meta']['counts']}")
    return 0


# ---- the marching rules, copied from src/shared/march.ts


class March:
    def __init__(self, parts: dict[str, dict], roads: list[dict], rivers: dict, rules: dict, snow: list[dict] = ()):
        self.parts, self.rules, self.road, self.extra = parts, rules, {}, {}
        self.snow = {h: p["name"] for p in snow for h in p["hexes"]}
        self.blocked = {step(s["a"], s["b"]) for s in rivers["blocked"]}
        for s in rivers["slow"]:
            self._add(step(s["a"], s["b"]), rules["slowRiver"])
        for c in rivers["crossings"]:
            for a, b in c["steps"]:
                self._add(step(a, b), rules["ford" if c["kind"] == "ford" else "ferry"])
        for r in roads:
            hs = r["hexes"]
            for a, b in zip(hs[:-1], hs[1:]):
                if self.road.get(step(a, b)) != "paved":
                    self.road[step(a, b)] = r["surface"]
            for f in r.get("ferries", []):
                if f["hex"] in hs:
                    i = max(1, hs.index(f["hex"]))
                    self._add(step(hs[i - 1], hs[i]), rules["ferry"])

    @classmethod
    def load(cls, root: Path, roads: bool = True, rules: dict | None = None) -> "March":
        d = root / "data" / "hex"
        read = lambda f: json.loads((d / f"{f}-{network.MILES}mi.json").read_text(encoding="utf-8"))  # noqa: E731
        mv, rivers = read("movement"), read("rivers")
        rivers["blocked"] += [{"a": a, "b": b} for a, b in mv["meta"]["straits"]]
        return cls({x["id"]: x["parts"] for x in mv["hexes"] if "parts" in x}, read("roads")["roads"] if roads else [], rivers, rules or mv["rules"], mv["snow"])

    def _add(self, k, v):
        self.extra[k] = max(self.extra.get(k, 0), v)

    def step_cost(self, a: str, b: str, season: str, faction: str | None = None) -> float:
        k = step(a, b)
        if a not in self.parts or b not in self.parts or k in self.blocked:
            return float("inf")
        if season == "winter" and b in self.snow and self.snow[b] != self.snow.get(a):
            return float("inf")
        pa, pb, surface = self.parts[a], self.parts[b], self.road.get(k)
        trait = self.rules["traits"][faction] if faction else {}
        s = 1.0
        for p in PARTS:
            s += (pa.get(p, 0) + pb.get(p, 0)) / 2 * trait.get(p, 1) * (self.rules["roadParts"][p] if surface else 1)
        return s * (self.rules["road"][surface][season] if surface else self.rules["season"][season]) + self.extra.get(k, 0)

    def route(self, a: str, b: str, season: str = "summer", faction: str | None = None) -> tuple[list[str], list[float]]:
        """Hexes of the cheapest way and the cost up to each."""
        cost, back, heap = {a: 0.0}, {}, [(0.0, a)]
        while heap:
            d, k = heapq.heappop(heap)
            if d > cost[k]:
                continue
            if k == b:
                break
            q, r = map(int, k.split(","))
            for dq, dr in hexgrid.NEIGHBOURS:
                n = f"{q + dq},{r + dr}"
                c = d + self.step_cost(k, n, season, faction)
                if c < cost.get(n, float("inf")):
                    cost[n], back[n] = c, k
                    heapq.heappush(heap, (c, n))
        if b not in cost:
            raise ValueError(f"no way from {a} to {b}")
        out = [b]
        while out[-1] != a:
            out.append(back[out[-1]])
        out.reverse()
        return out, [cost[k] for k in out]

    def turns(self, costs: list[float]) -> int:
        """How many turns a march takes, starting fresh: `turnStops` in march.ts."""
        full = self.rules["allowance"]
        have, n = full, 1
        for a, b in zip(costs[:-1], costs[1:]):
            c = b - a
            if c > have + 1e-9 and have < full:
                n, have = n + 1, full
            have = max(0.0, have - c)
        return n


def step(a: str, b: str) -> str:
    return f"{a}|{b}" if a < b else f"{b}|{a}"
