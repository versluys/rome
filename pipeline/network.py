"""Regions, roads and landmark peaks (issue #189, spiral 2).

Everything here is built from committed files only (grid, terrain, heightmap, lakes) plus
capitals.yaml and peaks.yaml, so it needs no downloads and runs in any session:

    python3 -m pipeline network          # writes regions-10mi.json, roads-10mi.json, peaks.json
    python3 -m pipeline network --check  # judges the committed files, without rebuilding roads

Regions: every playable land hex joins the capital it can reach most cheaply on foot (a
multi-source shortest path over hexes), so ranges and walls shape the borders.
Roads: least-cost tracks between capitals of neighbouring regions on the 500 m heightmap.

`hex_cost` and `step_cost` are the interim cost surface. Spiral 5 replaces them.
"""

from __future__ import annotations

import heapq
import json
from pathlib import Path

import numpy as np
import yaml

from . import hexgrid, lakes, passable, project, rivers

HERE = Path(__file__).resolve().parent
MILES = 10
FT = 0.3048

# ---- interim cost surface (spiral 5 replaces this block)
SLOPE_PER_DEG = 0.22  # hex cost per degree of mean slope
CLASS_COST = {"forest": 0.4, "marsh": 1.0, "scrub": 0.15, "mountains": 0.8, "hills": 0.2}
WALL_COST = 14.0  # an impassable hex still belongs to some region; reaching it is dear
WATER_COST = 9.0  # crossing sea or a lake hex, so islands join the nearest capital by water
GRADE_LINEAR, GRADE_SQUARE = 12.0, 1 / 0.08**2  # road cost of climbing: 1 + 12 g + (g / 0.08)^2
RIPPLE = 0.5  # a road on dead-flat ground still wanders: seeded cost noise of 0 to 50%
RIPPLE_M = 7000.0
ROAD_REUSE = 0.45  # following an existing road costs this fraction, so tracks merge
# Water: closed, except that a road may cross where it is narrow, at a steep price, so roads keep off
# the beach and cross only where going round is far worse. A crossing this wide or wider is a ferry.
WET_SHARE = 0.2  # a road cell is water when this share of it is, on the 125 m ground tiles
NARROW_M = 1300.0  # open water no farther than this from land can be crossed
FERRY_COST = 28.0
FERRY_MIN_M = 900.0
SHORE_COST = 1.6  # cells touching water
RIVER_COST = 24.0  # a road cell on a big river: roads cross rarely, where the ground is kind (issue #204)
BROOK_COST = 2.5  # and on a smaller one, so a road does not hop back and forth
RIVER_STEP = 9.0  # a region reaches across a big river only when it is far the better way
DETOUR = 1.3  # no new road when the network already joins two capitals within this factor


def hex_cost(rec: dict, land: float) -> float:
    if land < 0.3 or rec["terrain"].get("lake", 0) > 0.6 * land:
        return WATER_COST
    c = 1.0 + SLOPE_PER_DEG * rec["slopeMean"]
    c += sum(CLASS_COST.get(k, 0.0) * v for k, v in rec["terrain"].items()) / land
    return c + (WALL_COST if rec["impassable"] else 0.0)


def step_cost(grade: np.ndarray) -> np.ndarray:
    return 1.0 + GRADE_LINEAR * grade + GRADE_SQUARE * grade * grade


# ---- inputs


def read_lines(path: Path):
    lines = path.read_text(encoding="utf-8").splitlines()
    return [json.loads(x.rstrip(",")) for x in lines[1:-1]]


def load_capitals(path: Path = HERE / "capitals.yaml") -> list[dict]:
    caps = yaml.safe_load(path.read_text(encoding="utf-8"))["capitals"]
    ids = [c["id"] for c in caps]
    if len(set(ids)) != len(ids):
        raise ValueError("capitals.yaml: repeated id")
    for c in caps:
        if c["status"] not in ("selected", "candidate") or c["named"] not in ("eric", "suggested"):
            raise ValueError(f"capitals.yaml: {c['id']}: bad status or named")
    return caps


def load_routes(path: Path = HERE / "capitals.yaml") -> list[dict]:
    """Roads that must go through a named pass (`via`) or through places (`through`, latitude and longitude)."""
    return yaml.safe_load(path.read_text(encoding="utf-8")).get("routes") or []


def load_ferries(path: Path = HERE / "capitals.yaml") -> tuple[list[dict], list[dict]]:
    """Named crossings, and narrow water that stays closed."""
    y = yaml.safe_load(path.read_text(encoding="utf-8"))
    return y.get("ferries") or [], y.get("no_ferry") or []


class Height:
    """The committed heightmap: metres (0 where sea), a sea mask, and pixel maths."""

    def __init__(self, hexdir: Path):
        from PIL import Image

        Image.MAX_IMAGE_PIXELS = None
        self.meta = json.loads((hexdir / "heightmap.json").read_text(encoding="utf-8"))
        v = np.array(Image.open(hexdir / "heightmap.png")).astype(np.int32)
        self.sea = v == 0
        self.m = np.where(self.sea, 0, v - self.meta["offsetM"]).astype(np.float64)
        self.cell = self.meta["cellM"]
        self.x0, self.y1 = self.meta["boundsM"][0], self.meta["boundsM"][3]

    def rc(self, x, y):
        return int((self.y1 - y) // self.cell), int((x - self.x0) // self.cell)

    def xy(self, r, c):
        return self.x0 + (c + 0.5) * self.cell, self.y1 - (r + 0.5) * self.cell


def water_share(hexdir: Path, h: Height, lake: np.ndarray) -> np.ndarray:
    """Share of each heightmap pixel that is water, from the fine ground tiles where they exist
    (issue #189), else from the heightmap's sea and the lake outlines."""
    from PIL import Image

    out = (h.sea | lake).astype(np.float32)
    ix = hexdir / "ground" / "index.json"
    if not ix.exists():
        return out
    m = json.loads(ix.read_text(encoding="utf-8"))
    wet = [i for i, n in enumerate(m["cover"]) if n in ("sea", "shoal", "shallow", "lake", "salt")]
    f = int(h.cell // m["cellM"])
    n = m["tilePx"] // f
    for c, r in m["tiles"]:
        a = np.round(np.asarray(Image.open(hexdir / "ground" / f"{c}-{r}-c.webp").convert("L")) / m["codeStep"])
        part = out[r * n:(r + 1) * n, c * n:(c + 1) * n]
        part[:] = np.isin(a, wet).reshape(n, f, n, f).mean(axis=(1, 3))[:part.shape[0], :part.shape[1]]
    return out


def lake_mask(hexdir: Path, h: Height) -> np.ndarray:
    from rasterio.features import rasterize
    from rasterio.transform import from_origin

    geoms = [r["geom"] for r in lakes.parse((hexdir / "lakes.json").read_text(encoding="utf-8"))]
    return rasterize(geoms, out_shape=h.m.shape, transform=from_origin(h.x0, h.y1, h.cell, h.cell),
                     fill=0, default_value=1, dtype=np.uint8).astype(bool)


# ---- regions


def playable(h: dict) -> bool:
    return bool(h["states"]) or bool(h.get("regions"))


def assign(hexes: dict, cost: dict, seeds: dict, extra: dict = {}) -> tuple[dict, dict]:
    """Hex -> capital id by cheapest walk from any seed (ties go to the smaller id)."""
    best = {k: (0.0, cid) for cid, k in seeds.items()}
    heap = [(0.0, cid, k) for cid, k in seeds.items()]
    heapq.heapify(heap)
    while heap:
        d, cid, k = heapq.heappop(heap)
        if best[k] != (d, cid):
            continue
        for n in hexgrid.neighbours(*k):
            if n not in hexes:
                continue
            c = (d + (cost[k] + cost[n]) / 2 + extra.get((min(k, n), max(k, n)), 0.0), cid)
            if n not in best or c < best[n]:
                best[n] = c
                heapq.heappush(heap, (c[0], cid, n))
    return {k: v[1] for k, v in best.items()}, {k: v[0] for k, v in best.items()}


def river_steps(hx: dict, seeds_xy: dict, rv, sp: float) -> dict:
    """The added cost of each step between neighbours that a big river separates."""
    from shapely.geometry import LineString

    spot = {k: (lambda p: (p[0], -p[1]))(hexgrid.to_plane(*k, sp)) for k in hx} | seeds_xy
    steps = [(k, n) for k in hx for n in hexgrid.neighbours(*k) if k < n and n in hx]
    return {steps[i]: RIVER_STEP for i in rivers.crossed(rv.big, [LineString([spot[a], spot[b]]) for a, b in steps])}


# Eric, Dec 22 (issue #234): the land east of Nevada belongs to these four regions.
EXTRA_OWNERS = {"EB": ("groom", "portneuf", "ruby", "vegas")}


def build_regions(grid_hexes, terr, caps, height, lake, rv=None):
    hx = {(h["q"], h["r"]): h for h in grid_hexes}
    rec = {k: t for k, t in zip(hx, terr)}
    cost = {k: hex_cost(rec[k], hx[k]["land"]) for k in hx}
    sel, cand, seeds = [], [], {}
    sp = MILES * project.METRES_PER_MILE
    for c in caps:
        x, y = snap(c["at"], height, lake, rec, sp)
        k = hexgrid.from_plane(x, -y, sp)
        lon, lat = project.inverse(x, y)
        out = {"id": c["id"], "name": c["name"], "named": c["named"], "faction": c["faction"],
               "near": c["near"], **({"seat": True} if c.get("seat") else {}), **({"renames": c["renames"]} if c.get("renames") else {}), "at": [round(lat, 4), round(lon, 4)], "xy": [int(x), int(y)],
               "hex": f"{k[0]},{k[1]}"}
        (sel if c["status"] == "selected" else cand).append(out)
        if c["status"] == "selected":
            if k in seeds.values():
                raise ValueError(f"two capitals in hex {k}")
            seeds[c["id"]] = k
    over = river_steps(hx, {seeds[c["id"]]: tuple(c["xy"]) for c in sel}, rv, sp) if rv else {}
    owner, dist = assign(hx, cost, seeds, over)
    for code, ids in EXTRA_OWNERS.items():  # land that joins only the regions Eric named
        near, _ = assign(hx, cost, {i: k for i, k in seeds.items() if i in ids}, over)
        owner |= {k: near[k] for k, h in hx.items() if code in h.get("regions", {}) and not h["states"] and k in near}
    land = [k for k in hx if playable(hx[k])]
    members, nb = {i: [] for i in seeds}, {i: set() for i in seeds}
    for k in land:
        members[owner[k]].append(k)
        for n in hexgrid.neighbours(*k):
            if n in hx and playable(hx[n]) and owner[n] != owner[k]:
                nb[owner[k]].add(owner[n])
    area = hexgrid.area(MILES)
    for c in sel:
        ks = members[c["id"]]
        c["hexes"] = [hx[k]["id"] for k in ks]
        c["neighbours"] = sorted(nb[c["id"]])
        c["areaSqMi"] = round(sum(sum(hx[k]["states"].values()) + sum(hx[k].get("regions", {}).values()) for k in ks) * area)
    return sorted(sel, key=lambda c: c["id"]), sorted(cand, key=lambda c: c["id"]), owner, dist, hx, rec


def snap(at, height, lake, rec, sp, reach_m=12000.0):
    """The nearest dry heightmap pixel to a capital's point whose hex is passable."""
    x, y = project.forward(at[1], at[0])
    r0, c0 = height.rc(x, y)
    n = int(reach_m // height.cell)
    best = None
    for r in range(r0 - n, r0 + n + 1):
        for c in range(c0 - n, c0 + n + 1):
            if height.sea[r, c] or lake[r, c]:
                continue
            px, py = height.xy(r, c)
            t = rec.get(hexgrid.from_plane(px, -py, sp))
            if t is None or t["impassable"]:
                continue
            d = (r - r0) ** 2 + (c - c0) ** 2
            if best is None or d < best[0]:
                best = (d, px, py)
    if best is None:
        raise ValueError(f"no passable land near {at}")
    return best[1], best[2]


# ---- roads


def ripple(shape, cell) -> np.ndarray:
    """Smooth seeded noise from 0 to 1, so tracks meander lightly where the ground does not steer."""
    f = RIPPLE_M / cell
    h, w = int(shape[0] / f) + 3, int(shape[1] / f) + 3
    g = np.random.Generator(np.random.PCG64(189)).random((h, w))
    r, c = np.arange(shape[0]) / f, np.arange(shape[1]) / f
    r0, c0 = r.astype(int), c.astype(int)
    s = lambda t: t * t * (3 - 2 * t)  # noqa: E731
    u, v = s(r - r0)[:, None], s(c - c0)[None, :]
    a, b = g[np.ix_(r0, c0)], g[np.ix_(r0, c0 + 1)]
    d, e = g[np.ix_(r0 + 1, c0)], g[np.ix_(r0 + 1, c0 + 1)]
    return (a * (1 - v) + b * v) * (1 - u) + (d * (1 - v) + e * v) * u


STEPS = ((0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (2, -1), (1, -2))


class Router:
    def __init__(self, height, closed, extra):
        self.h, self.closed = height, closed
        self.extra = extra  # cost multiplier per cell
        self.road = np.zeros(closed.shape, bool)

    def graph(self, win):
        from scipy.sparse import coo_matrix

        r0, r1, c0, c1 = win
        z, shut = self.h.m[r0:r1, c0:c1], self.closed[r0:r1, c0:c1]
        ex = np.where(self.road, ROAD_REUSE, 1.0)[r0:r1, c0:c1] * self.extra[r0:r1, c0:c1]
        H, W = z.shape
        idx = np.arange(H * W).reshape(H, W)
        I, J, V = [], [], []
        for dr, dc in STEPS:
            a = (slice(0, H - dr), slice(max(0, -dc), W - max(0, dc)))
            b = (slice(dr, H), slice(max(0, dc), W - max(0, -dc)))
            ok = ~(shut[a] | shut[b])
            if abs(dr) + abs(dc) == 3:  # a knight's move must not jump a closed cell
                for mr, mc in ((dr // 2, int(dc / 2)), (dr - dr // 2, dc - int(dc / 2))):
                    m = (slice(mr, mr + H - dr), slice(max(0, -dc) + mc, max(0, -dc) + mc + W - abs(dc)))
                    ok &= ~shut[m]
            d = self.h.cell * np.sqrt(float(dr * dr + dc * dc))
            v = d * step_cost(np.abs(z[a] - z[b]) / d) * (ex[a] + ex[b]) / 2
            I.append(idx[a][ok]); J.append(idx[b][ok]); V.append(v[ok])
        return coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), shape=(H * W, H * W)).tocsr()

    def solve(self, src, targets, pad_m):
        """Cost and cell path from src to each target, inside a window padded by pad_m."""
        from scipy.sparse.csgraph import dijkstra

        p = int(pad_m // self.h.cell)
        rs, cs = [src[0]] + [t[0] for t in targets], [src[1]] + [t[1] for t in targets]
        win = (max(0, min(rs) - p), min(self.closed.shape[0], max(rs) + p), max(0, min(cs) - p), min(self.closed.shape[1], max(cs) + p))
        W = win[3] - win[2]
        node = lambda rc: (rc[0] - win[0]) * W + rc[1] - win[2]  # noqa: E731
        dist, pred = dijkstra(self.graph(win), directed=False, indices=node(src), return_predecessors=True)
        out = []
        for t in targets:
            n = node(t)
            if not np.isfinite(dist[n]):
                out.append((None, None))
                continue
            path = [n]
            while path[-1] != node(src):
                path.append(int(pred[path[-1]]))
            out.append((float(dist[n]), [(win[0] + k // W, win[2] + k % W) for k in path[::-1]]))
        return out


def network_cost(edges: dict, a: str, b: str) -> float:
    best, heap = {a: 0.0}, [(0.0, a)]
    while heap:
        d, k = heapq.heappop(heap)
        if k == b:
            return d
        if d > best[k]:
            continue
        for (p, q), w in edges.items():
            n = q if p == k else p if q == k else None
            if n is not None and d + w < best.get(n, float("inf")):
                best[n] = d + w
                heapq.heappush(heap, (d + w, n))
    return float("inf")


def cut_loops(seq: list) -> list:
    """Drop detours that return to a hex already visited; neighbours stay neighbours."""
    out = []
    for k in seq:
        if k in out:
            del out[out.index(k) + 1:]
        else:
            out.append(k)
    return out


def path_hexes(path, height, sp, shut=frozenset()) -> list[tuple[int, int]]:
    """The hexes a cell path crosses, in order. Every cell is in an open hex; a step between two
    cells can still clip the corner of a shut one, which is left out (the hexes on either side of
    a corner touch, so the chain stays joined)."""
    seq = []
    for i, (r, c) in enumerate(path):
        pts = [(r, c)] if i == 0 else [((path[i - 1][0] * (4 - t) + r * t) / 4, (path[i - 1][1] * (4 - t) + c * t) / 4) for t in (1, 2, 3, 4)]
        for pr, pc in pts:
            x, y = height.xy(pr, pc)
            k = hexgrid.from_plane(x, -y, sp)
            if k not in shut and (not seq or seq[-1] != k):
                seq.append(k)
    return cut_loops(seq)


def chains(paths: list, stops: set) -> list[list]:
    """Split the union of cell paths into tracks between capitals, junctions and ends, each
    stretch once, so a shared trunk is drawn as one track."""
    adj: dict = {}
    for p in paths:
        for a, b in zip(p[:-1], p[1:]):
            adj.setdefault(a, set()).add(b)
            adj.setdefault(b, set()).add(a)
    nodes = sorted(k for k in adj if len(adj[k]) != 2 or k in stops)
    seen, out = set(), []
    for n in nodes:
        for m in sorted(adj[n]):
            if (n, m) in seen:
                continue
            line = [n, m]
            while line[-1] not in stops and len(adj[line[-1]]) == 2:
                line.append(next(x for x in sorted(adj[line[-1]]) if x != line[-2]))
            seen.update(((line[0], line[1]), (line[-1], line[-2])))
            out.append(line)
    return out


def smooth(line, height, tol_m=60.0) -> list[list[int]]:
    """Round a cell path off (three passes of a 1-2-1 average, ends fixed), then thin it."""
    from shapely.geometry import LineString

    p = np.array([height.xy(r, c) for r, c in line], float)
    for _ in range(3):
        if len(p) > 2:
            p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    return [[int(round(x)), int(round(y))] for x, y in LineString(p).simplify(tol_m).coords]


def ferry_runs(path, wet, cell) -> list[tuple[int, int]]:
    """Stretches of a cell path over water at least FERRY_MIN_M long, as (last dry index before, first
    dry index after)."""
    out, i = [], 0
    while i < len(path):
        if not wet[path[i]]:
            i += 1
            continue
        j = i
        while j + 1 < len(path) and wet[path[j + 1]]:
            j += 1
        a, b = max(0, i - 1), min(len(path) - 1, j + 1)
        if np.hypot(path[a][0] - path[b][0], path[a][1] - path[b][1]) * cell >= FERRY_MIN_M + cell:
            out.append((a, b))
        i = j + 1
    return out


def river_cells(parts: list[dict], height) -> np.ndarray:
    """Cells a river runs through, one cell wider each way so no diagonal step slips across."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy.ndimage import binary_dilation

    m = rasterize([p["line"] for p in parts], out_shape=height.m.shape, transform=from_origin(height.x0, height.y1, height.cell, height.cell),
                  fill=0, default_value=1, all_touched=True, dtype=np.uint8).astype(bool)
    return binary_dilation(m)


def build_roads(regions, rec, height, water, log=print, routes=(), names=(), never=(), rv=None):
    sp = MILES * project.METRES_PER_MILE
    from . import terrain

    g = terrain.AnalysisGrid(height.x0, height.y1, height.cell, height.m.shape[1], height.m.shape[0])
    key = terrain.hex_keys(g, sp)
    openk = {int(terrain._key(np.int64(k[0]), np.int64(k[1]))): 1.0 + sum(CLASS_COST.get(n, 0) * v for n, v in t["terrain"].items() if n in ("forest", "marsh"))
             for k, t in rec.items() if not t["impassable"]}
    uk, inv = np.unique(key, return_inverse=True)
    mult = np.array([openk.get(int(k), 0.0) for k in uk])[inv].reshape(key.shape)
    from scipy.ndimage import binary_dilation, distance_transform_edt

    wet = water >= WET_SHARE
    closed = (mult == 0) | (wet & (distance_transform_edt(wet) * height.cell > NARROW_M))
    for n in never:
        (r, c), k = height.rc(*project.forward(n["at"][1], n["at"][0])), int(n["km"] * 1000 / height.cell)
        rr, cc = np.ogrid[-k:k + 1, -k:k + 1]
        box = (slice(r - k, r + k + 1), slice(c - k, c + k + 1))
        closed[box] |= wet[box] & (rr * rr + cc * cc <= k * k)
    price = np.where(wet, FERRY_COST, np.where(binary_dilation(wet, np.ones((3, 3), bool)), SHORE_COST, 1.0))
    if rv:
        big, small = river_cells(rv.big, height), river_cells(rv.slow, height)
        price = np.where(big & ~wet, RIVER_COST, np.where(small & ~wet, np.maximum(price, BROOK_COST), price))
    router = Router(height, closed, mult * price * (1 + RIPPLE * ripple(closed.shape, height.cell)))
    cell = {c["id"]: height.rc(*c["xy"]) for c in regions}
    direct = {}
    for c in regions:
        ts = [n for n in c["neighbours"] if n > c["id"]]
        if ts:
            for n, (d, _) in zip(ts, router.solve(cell[c["id"]], [cell[n] for n in ts], 60_000)):
                if d is not None:
                    direct[(c["id"], n)] = d
    log(f"roads: {len(direct)} neighbouring pairs can be joined over land")
    owner_cap = {tuple(map(int, c["hex"].split(","))): c["id"] for c in regions}
    shut = {k for k, t in rec.items() if t["impassable"]}
    edges, roads, paths, stops = {}, [], [], set(cell.values())
    via = {tuple(sorted((r["from"], r["to"]))): r["via"] for r in routes if "via" in r}
    long = {tuple(sorted((r["from"], r["to"]))): r["through"] if r["from"] < r["to"] else r["through"][::-1] for r in routes if "through" in r}
    at = {p["name"]: p["at"] for p in [*passable.load_passes(), *names]}
    for (a, b), d in sorted((direct | dict.fromkeys(long, float("inf"))).items(), key=lambda e: (e[0] not in via, e[0] not in long, e[1], e[0])):
        if (a, b) in long:
            spots, path, d = [cell[a], *(height.rc(*project.forward(p[1], p[0])) for p in long[(a, b)]), cell[b]], [], 0.0
            for p, q in zip(spots, spots[1:]):
                part, leg = router.solve(p, [q], 60_000)[0]
                d, path = d + part, path + leg[1 if path else 0:]
        elif (a, b) in via:
            mid = height.rc(*project.forward(*at[via[(a, b)]][::-1]))
            (_, p1), (_, p2) = router.solve(mid, [cell[a], cell[b]], 60_000)
            path = p1[::-1] + p2[1:]
        elif network_cost(edges, a, b) <= DETOUR * d:
            continue
        else:
            path = router.solve(cell[a], [cell[b]], 60_000)[0][1]
        hexes = path_hexes(path, height, sp, shut)
        if any(owner_cap.get(k, a) not in (a, b) for k in hexes):
            continue  # it would only repeat the roads through a third capital
        for r, c in path:
            router.road[r, c] = True
        edges[(a, b)] = d
        length = sum(np.hypot(p[0] - q[0], p[1] - q[1]) for p, q in zip(path[:-1], path[1:])) * height.cell
        passes = sorted({n for k in hexes for n in rec[k].get("passes", [])})
        road = {"id": f"{a}-{b}", "from": a, "to": b, "surface": "dirt", "class": "major",
                "miles": int(round(length / project.METRES_PER_MILE)), "hexes": [f"{q},{r}" for q, r in hexes]}
        if passes:
            road["passes"] = passes
        ferries = []
        for i, j in ferry_runs(path, wet, height.cell):
            (x0, y0), (x1, y1) = height.xy(*path[i]), height.xy(*path[j])
            mx, my = (x0 + x1) / 2, (y0 + y1) / 2
            lon, lat = project.inverse(mx, my)
            k = min(hexes, key=lambda h: np.hypot(*(np.array(hexgrid.to_plane(*h, sp)) - (mx, -my))))
            f = {"hex": f"{k[0]},{k[1]}", "at": [round(lat, 3), round(lon, 3)], "km": round(float(np.hypot(x1 - x0, y1 - y0)) / 1000, 1)}
            for n in names:
                nx, ny = project.forward(n["at"][1], n["at"][0])
                if np.hypot(nx - mx, ny - my) < 10_000:
                    f["name"] = n["name"]
            ferries.append(f)
            stops.update((path[i], path[j]))
        if ferries:
            road["ferries"] = ferries
        roads.append(road)
        paths.append(path)
    tracks = []
    for x in chains(paths, stops):
        if len(x) > 2 and x[0] in stops and x[-1] in stops and all(wet[c] for c in x[1:-1]) and (x[0] not in cell.values()):
            tracks.append({"ferry": True, "points": [[int(v) for v in height.xy(*c)] for c in (x[0], x[-1])]})
        else:
            tracks.append({"points": smooth(x, height)})
    order = sorted(range(len(roads)), key=lambda i: roads[i]["id"])
    return [roads[i] for i in order], tracks, [paths[i] for i in order]


# ---- peaks


def build_peaks(height, path: Path = HERE / "peaks.yaml") -> dict:
    y = yaml.safe_load(path.read_text(encoding="utf-8"))
    out = []
    n = int(2000 // height.cell)
    for p in y["peaks"]:
        r, c = height.rc(*project.forward(p["at"][1], p["at"][0]))
        w = height.m[r - n:r + n + 1, c - n:c + n + 1]
        i, j = np.unravel_index(int(np.argmax(w)), w.shape)
        x, yy = height.xy(r - n + int(i), c - n + int(j))
        rec = {"id": p["id"], "name": p["name"], "elevFt": p["ft"], "elevM": int(round(p["ft"] * FT)),
               "at": p["at"], "xy": [int(x), int(yy)], "tier": p["tier"]}
        out.append(rec)
    return {"meta": {"format": "rome-peaks/1", "projection": project.PROJ, "source": y["source"], "confirmed": y["confirmed"]},
            "peaks": sorted(out, key=lambda p: (p["tier"], -p["elevFt"], p["id"]))}


# ---- files


def enc(o) -> str:
    return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def dumps(meta: dict, **lists) -> str:
    """Header line, then each list with one record per line."""
    body = ",\n".join(f'"{k}":[\n' + ",\n".join(enc(x) for x in v) + "\n]" for k, v in lists.items())
    return '{"meta":' + enc(meta) + ",\n" + body + "}\n"


def play_area(root: Path):
    from . import grid

    return grid.load_layers(root, margin_m=0.0).playable


def build(root: Path, log=print) -> dict[Path, str]:
    d = root / "data" / "hex"
    gridh, terr = read_lines(d / f"grid-{MILES}mi.json"), read_lines(d / f"terrain-{MILES}mi.json")
    height = Height(d)
    lake = lake_mask(d, height)
    water = water_share(d, height, lake)
    height.sea |= water >= WET_SHARE  # capitals stand on dry ground too
    rv = rivers.Rivers(d)
    sel, cand, _, _, hx, rec = build_regions(gridh, terr, load_capitals(), height, lake, rv)
    roads, tracks, paths = build_roads(sel, rec, height, water, log, load_routes(), *load_ferries(), rv=rv)
    pk = build_peaks(height)
    n = sorted(len(c["hexes"]) for c in sel)
    rmeta = {"format": "rome-regions/1", "hexMiles": MILES, "grid": f"grid-{MILES}mi.json", "projection": project.PROJ,
             "rule": "each playable land hex joins the capital with the cheapest walk (pipeline/network.py)",
             "counts": {"regions": len(sel), "hexes": sum(n), "smallest": n[0], "median": n[len(n) // 2], "largest": n[-1]}}
    dmeta = {"format": "rome-roads/1", "hexMiles": MILES, "grid": f"grid-{MILES}mi.json", "projection": project.PROJ,
             "rule": "least-cost track on the heightmap; impassable hexes and open water are closed, narrow water is crossed by ferry (pipeline/network.py)",
             "counts": {"roads": len(roads), "tracks": len(tracks), "miles": int(round(sum(
                 np.hypot(*(np.diff(np.array(t["points"], float), axis=0).T)).sum() for t in tracks) / project.METRES_PER_MILE))}}
    sp = MILES * project.METRES_PER_MILE
    play = {k for k in hx if playable(hx[k])}
    blocked, slow, cross, left = rivers.movement(rv, rec, play, sel, roads, paths, height, sp, play_area(root))
    for x in left:
        log(f"rivers: {x} changes banks where the road does not cross")
    boats = rivers.navigable(rv, height, sp, set(hx))
    near = rivers.water_share(d, height, sp, rv.cfg["water_near_m"])
    vmeta = {"format": "rome-river-hexes/1", "hexMiles": MILES, "grid": f"grid-{MILES}mi.json", "projection": project.PROJ,
             "bigCfs": rv.cfg["big_cfs"], "slowCfs": rv.cfg["slow_cfs"], "ferryCfs": rv.cfg["ferry_cfs"], "waterNearM": rv.cfg["water_near_m"],
             "rule": "a step between hexes on opposite sides of a big river is blocked unless a crossing opens it; a smaller river slows it (pipeline/rivers.py)",
             "counts": {"blocked": len(blocked), "slow": len(slow), "crossings": len(cross)}}
    return {d / f"rivers-{MILES}mi.json": dumps(vmeta, blocked=blocked, slow=slow, crossings=cross, navigable=boats,
                                                water=[{"id": h["id"], "near": round(near.get((h["q"], h["r"]), 0.0), 2)} for h in gridh if playable(h)]),
            d / f"regions-{MILES}mi.json": dumps(rmeta, regions=sel, candidates=cand),
            d / f"roads-{MILES}mi.json": dumps(dmeta, roads=roads, tracks=tracks),
            d / "peaks.json": dumps(pk["meta"], peaks=pk["peaks"])}


def validate(root: Path) -> list[str]:
    """Problems with the committed files, judged against the grid and terrain files."""
    d = root / "data" / "hex"
    f = d / f"regions-{MILES}mi.json"
    if not f.exists():
        return []
    gridh, terr = read_lines(d / f"grid-{MILES}mi.json"), read_lines(d / f"terrain-{MILES}mi.json")
    regs = json.loads(f.read_text(encoding="utf-8"))["regions"]
    roads = json.loads((d / f"roads-{MILES}mi.json").read_text(encoding="utf-8"))["roads"]
    errs = []
    want = sorted(h["id"] for h in gridh if playable(h))
    if sorted(i for r in regs for i in r["hexes"]) != want:
        errs.append("regions: hexes are not each playable land hex exactly once")
    sel = {c["id"]: c for c in load_capitals() if c["status"] == "selected"}
    if {r["id"]: (r["name"], r["faction"]) for r in regs} != {k: (c["name"], c["faction"]) for k, c in sel.items()}:
        errs.append("regions: capitals differ from capitals.yaml, run `python3 -m pipeline network`")
    shut = {t["id"] for t in terr if t["impassable"]}
    cap = {r["id"]: r["hex"] for r in regs}
    for r in roads:
        ks = [tuple(map(int, k.split(","))) for k in r["hexes"]]
        if [r["hexes"][0], r["hexes"][-1]] != [cap.get(r["from"]), cap.get(r["to"])]:
            errs.append(f"roads: {r['id']} does not join its capitals")
        if any(hexgrid.distance(a, b) != 1 for a, b in zip(ks[:-1], ks[1:])):
            errs.append(f"roads: {r['id']} skips a hex")
        if shut & set(r["hexes"]):
            errs.append(f"roads: {r['id']} enters an impassable hex")
    v = json.loads((d / f"rivers-{MILES}mi.json").read_text(encoding="utf-8"))
    ids = {h["id"] for h in gridh}
    apart = lambda a, b: hexgrid.distance(tuple(map(int, a.split(","))), tuple(map(int, b.split(",")))) != 1  # noqa: E731
    for k in ("blocked", "slow"):
        if any(s["a"] not in ids or s["b"] not in ids or apart(s["a"], s["b"]) for s in v[k]):
            errs.append(f"rivers: a {k} step does not join two neighbours")
    walls = {frozenset((s["a"], s["b"])) for s in v["blocked"]}
    for r in roads:
        if any(frozenset(p) in walls for p in zip(r["hexes"][:-1], r["hexes"][1:])):
            errs.append(f"rivers: road {r['id']} crosses a big river with no crossing")
    if any(frozenset(s) in walls for c in v["crossings"] for s in c["steps"]):
        errs.append("rivers: a crossing leads over a blocked step")
    known = {r["id"] for r in roads}
    if any(set(c["roads"]) - known for c in v["crossings"]):
        errs.append("rivers: a crossing names a road that does not exist")
    return errs


def run(root: Path, check: bool) -> int:
    if not check:
        for p, text in build(root).items():
            p.write_text(text, encoding="utf-8", newline="\n")
            print(f"wrote {p} ({len(text):,} bytes)")
    errs = validate(root)
    print(*errs, sep="\n", end="\n" if errs else "")
    return 1 if errs else 0
