"""Rivers from NHDPlus Version 2.1 (issue #204, spiral 3).

`extract` runs in the pipeline-fetch workflow (`build --rivers-only`): it reads the flowlines and
writes `data/hex/rivers.json` (format `rome-rivers/1`), one main stem per record, points from source
to mouth, with the natural flow along it. Everything else is built from that file in any session.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import shapely
import shapely.ops
import yaml

from . import grid, project

HERE = Path(__file__).resolve().parent
# NHD feature codes left out: canals and ditches, pipelines and aqueducts, coastline.
SKIP_FTYPE = {"CanalDitch", "Pipeline", "Coastline"}
# EROM mean annual flow estimates: Q0001A from runoff alone, Q0001E corrected by every gage. The
# first runs high; the second is sound but measures today's dammed and diverted rivers.
FLOWS = ["q0001a", "q0001e"]
DRAINED = 0.6  # a river with less than this share of its runoff left counts as diverted
PERENNIAL = {46006, 55800, 33400}  # streams that run all year, paths through water bodies, connectors


def config(path: Path = HERE / "rivers.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def _table(path: Path, columns: list[str], geometry=False):
    """Columns of a shapefile or dbf by lower-case name (NHDPlus files differ in case), plus WKB."""
    from pyogrio.raw import read
    from pyogrio import read_info

    names = {str(f).lower(): str(f) for f in read_info(path)["fields"]}
    missing = [c for c in columns if c not in names]
    if missing:
        raise SystemExit(f"{path.name}: no column {missing}; it has {sorted(names)}")
    meta, _, geom, data = read(path, columns=[names[c] for c in columns], read_geometry=geometry)
    order = [str(f).lower() for f in meta["fields"]]
    return {c: data[order.index(c)] for c in columns}, geom


def _find(root: Path, name: str) -> Path:
    hits = sorted(p for p in root.rglob("*") if p.name.lower() == name.lower())
    if not hits:
        raise SystemExit(f"{name} not found under {root}")
    return hits[0]


def unpack(cache: Path) -> dict[str, Path]:
    """Extract the archives, one folder per unit."""
    out = {}
    for z in sorted(cache.glob("*.7z")):
        unit = z.name.split("_")[2]
        d = cache / "x" / unit
        done = d / f".{z.stem}"
        if not done.exists():
            d.mkdir(parents=True, exist_ok=True)
            subprocess.run(["7z", "x", "-y", "-bso0", f"-o{d}", str(z)], check=True)
            done.touch()
        out[unit] = d
    return out


def read_unit(d: Path) -> dict:
    """One unit's flowlines joined to their attributes and flow."""
    f, geom = _table(_find(d, "NHDFlowline.shp"), ["comid", "gnis_name", "ftype", "fcode"], geometry=True)
    v, _ = _table(_find(d, "PlusFlowlineVAA.dbf"), ["comid", "levelpathi", "hydroseq", "dnhydroseq", "terminalpa", "streamorde"])
    e, _ = _table(_find(d, "EROM_MA0001.dbf"), ["comid", *FLOWS])
    vi = {int(c): i for i, c in enumerate(v["comid"])}
    q = {int(c): i for i, c in enumerate(e["comid"])}
    keep = [i for i, c in enumerate(f["comid"]) if int(c) in vi and str(f["ftype"][i]) not in SKIP_FTYPE]
    j = np.array([vi[int(f["comid"][i])] for i in keep])
    out = {k: v[k][j].astype(np.int64) for k in ("levelpathi", "hydroseq", "dnhydroseq", "terminalpa", "streamorde")}
    out["name"] = np.array([str(f["gnis_name"][i] or "").strip() for i in keep], object)
    out["fcode"] = f["fcode"][keep].astype(np.int64)
    at = np.array([q.get(int(f["comid"][i]), -1) for i in keep])
    for k in FLOWS:
        out[k] = np.where(at >= 0, np.nan_to_num(e[k][at].astype(float)), 0.0)
    out["cfs"] = natural(out["q0001a"], out["q0001e"])
    out["geom"] = shapely.force_2d(shapely.from_wkb(geom[keep]))
    return out


def natural(runoff: np.ndarray, gaged: np.ndarray) -> np.ndarray:
    """Flow before dams and canals, as near as this data gives it: the gaged estimate, except where
    diversions took a large part of the river, where the runoff estimate stands in."""
    return np.where(gaged < DRAINED * runoff, runoff, gaged)


def stems(u: dict, cfg: dict, near) -> list[dict]:
    """Main stems worth keeping: each level path (a river from source to mouth) from where it first
    carries enough water, cut to the land near the play area."""
    out = []
    order = np.lexsort((-u["hydroseq"], u["levelpathi"]))  # source to mouth within a level path
    paths = u["levelpathi"][order]
    cuts = np.flatnonzero(np.diff(paths)) + 1
    always = set(cfg["always"])
    for idx in np.split(order, cuts):
        called = set(u["name"][idx])
        q = np.maximum.accumulate(u["cfs"][idx])  # the estimate can dip a little; a river does not shrink here
        floor = cfg["min_cfs"] if called & always else cfg["keep_cfs"]
        big = np.flatnonzero(q >= floor)
        if not len(big):
            continue
        idx, q = idx[big[0]:], q[big[0]:]
        pts, at, names = [], [], []
        for i, f in zip(idx, q):
            c = np.vstack([shapely.get_coordinates(p) for p in getattr(u["geom"][i], "geoms", [u["geom"][i]])])
            x, y = project.forward(c[:, 0], c[:, 1])
            at.append([max(0, len(pts) - 1), f])
            if u["name"][i] and (not names or names[-1][1] != u["name"][i]):
                names.append([at[-1][0], str(u["name"][i])])
            pts += list(zip(x, y)) if not pts else list(zip(x, y))[1:]
        line = shapely.LineString(pts)
        if not line.intersects(near):
            continue
        # The part near the play area, as one run from the first point inside to the last.
        inside = np.flatnonzero(shapely.contains_xy(near, np.array(pts)[:, 0], np.array(pts)[:, 1]))
        if len(inside) < 2:
            continue
        a, b = inside[0], inside[-1]
        last = idx[-1]
        out.append({"id": int(u["levelpathi"][last]), "pts": np.array(pts)[a:b + 1], "names": _shift(names, a, b),
                    "flow": _shift(at, a, b), "reachesEnd": bool(b >= len(pts) - 2),
                    "down": int(u["dnhydroseq"][last]), "terminal": int(u["terminalpa"][last])})
    return out


def _shift(marks: list, a: int, b: int) -> list[tuple]:
    """Marks [point index, value] after the line is cut to points a..b: the value in force at the
    cut comes along, later ones move."""
    before = [v for k, v in marks if k <= a]
    return ([(0, before[-1])] if before else []) + [(k - a, v) for k, v in marks if a < k < b]


def main_name(names: list[list], n: int) -> str:
    """What the river is called: the name nearest the mouth that covers a tenth of its points."""
    ends = [k for k, _ in names[1:]] + [n]
    long = [v for (k, v), e in zip(names, ends) if e - k >= n / 10]
    return long[-1] if long else names[-1][1] if names else ""


def thin(pts: np.ndarray, flow: list[tuple[int, float]], tol: float, names=()):
    """Simplify a stem, keeping flow steps of a tenth or more, and name changes, at their places.
    Returns whole-metre points, [[point index, cfs], ...] and [[point index, name], ...]."""
    steps = []
    for k, f in flow:
        if steps and steps[-1][0] == k:
            steps[-1] = (k, f)
        elif not steps or f >= 1.1 * steps[-1][1]:
            steps.append((k, f))
    marks = sorted({0, len(pts) - 1, *(k for k, _ in steps if k < len(pts)), *(k for k, _ in names)})
    out, where = [], {}
    for a, b in zip(marks[:-1], marks[1:]):
        part = np.array(shapely.LineString(pts[a:b + 1]).simplify(tol).coords)
        where[a] = len(out)
        out += [[int(round(x)), int(round(y))] for x, y in part[:-1]]
    out.append([int(round(v)) for v in pts[-1]])
    return out, [[where[k], int(round(f))] for k, f in steps if k in where], [[where[k], v] for k, v in names if k in where]


def rename(recs: list[dict], names: dict[str, str]) -> None:
    """Names to correct, from rivers.yaml."""
    for r in recs:
        if "name" in r:
            r["name"] = names.get(r["name"], r["name"])
        for m in r.get("names", []):
            m[1] = names.get(m[1], m[1])


def extract(root: Path, cache: Path) -> int:
    cfg = config()
    src = cache / "rivers_and_lakes"
    play = grid.load_layers(root, margin_m=0.0).playable
    near = play.buffer(cfg["near_play_m"]).simplify(1000)
    shapely.prepare(near)
    found, owner, water = [], {}, []
    for unit, d in unpack(src).items():
        u = read_unit(d)
        print(f"unit {unit}: {len(u['cfs']):,} flowlines", flush=True)
        for h, l in zip(u["hydroseq"], u["levelpathi"]):
            owner[int(h)] = int(l)
        found += stems(u, cfg, near)
        water.append(perennial(u, near))
    ids = {r["id"] for r in found}
    recs = []
    for r in found:
        pts, flow, names = thin(r["pts"], r["flow"], cfg["simplify_m"], r["names"])
        into = owner.get(r["down"])
        rec = {"id": r["id"], "points": pts, "flow": flow, "cfs": flow[-1][1]}
        if names:
            rec["name"] = main_name(names, len(pts))
        if len(names) > 1:
            rec["names"] = names
        if r["reachesEnd"] and into in ids and into != r["id"]:
            rec["into"] = into
        recs.append(rec)
    rename(recs, cfg["rename"])
    recs.sort(key=lambda r: (-r["cfs"], r["id"]))
    meta = {"format": "rome-rivers/1", "projection": project.PROJ, "units": "cubic feet per second, mean annual flow (NHDPlus V2.1 EROM Q0001E, or Q0001A where diversions took over 40 percent)",
            "keepCfs": cfg["keep_cfs"], "bigCfs": cfg["big_cfs"], "simplifyM": cfg["simplify_m"],
            "sources": ["NHDPlus Version 2.1, units 15, 16, 17 and 18 (U.S. EPA and USGS)"]}
    from . import network

    d = root / "data" / "hex"
    (d / "rivers.json").write_text(network.dumps(meta, rivers=recs), encoding="utf-8", newline="\n")
    save_water(d / "water-near.png", np.concatenate([w for w in water if len(w)]), root)
    # Comes back with the outputs, then moves to pipeline/locks/ by hand.
    if not (HERE / "locks" / "rivers_and_lakes.json").exists():
        (d / "rivers-lock.json").write_text((src / "manifest.json").read_text(), encoding="utf-8")
    for r in recs[:60]:
        print(r["cfs"], r.get("name", "?"), len(r["points"]))
    print(f"{len(recs)} rivers, {sum(len(r['points']) for r in recs):,} points, {(d / 'rivers.json').stat().st_size:,} bytes")
    return 0


def perennial(u: dict, near) -> np.ndarray:
    """Points every 250 m or so along streams that run all year."""
    sel = np.isin(u["fcode"], list(PERENNIAL)) & (u["cfs"] >= 1.0)
    g = shapely.segmentize(u["geom"][sel], 0.0025)
    c = shapely.get_coordinates(g)
    x, y = project.forward(c[:, 0], c[:, 1])
    ok = shapely.contains_xy(near, x, y)
    return np.column_stack([x[ok], y[ok]])


def save_water(path: Path, pts: np.ndarray, root: Path) -> None:
    """A 1 km grid, 8-bit: distance to the nearest year-round stream in steps of 500 m (255 = 127 km or more)."""
    from PIL import Image
    from scipy.ndimage import distance_transform_edt

    m = json.loads((root / "data" / "hex" / "heightmap.json").read_text())
    w, s, e, n = m["boundsM"]
    shape = (int((n - s) // 1000), int((e - w) // 1000))
    hit = np.zeros(shape, bool)
    r, c = ((n - pts[:, 1]) // 1000).astype(int), ((pts[:, 0] - w) // 1000).astype(int)
    ok = (r >= 0) & (c >= 0) & (r < shape[0]) & (c < shape[1])
    hit[r[ok], c[ok]] = True
    Image.fromarray(np.clip(distance_transform_edt(~hit) * 2, 0, 255).astype(np.uint8)).save(path)


# ---- movement: what a river does to an army, on the hexes


class Rivers:
    """The committed rivers, with the parts an army cannot wade."""

    def __init__(self, hexdir: Path, cfg: dict | None = None):
        self.cfg = cfg or config()
        self.recs = json.loads((hexdir / "rivers.json").read_text(encoding="utf-8"))["rivers"]
        self.big = self._parts(self.cfg["big_cfs"], float("inf"))
        self.slow = self._parts(self.cfg["slow_cfs"], self.cfg["big_cfs"])

    def _parts(self, lo: float, hi: float) -> list[dict]:
        """Each river's stretch with a flow from lo up to hi, as one line."""
        out = []
        for r in self.recs:
            ks = [k for k, f in r["flow"] if f >= lo]
            if not ks:
                continue
            end = next((k for k, f in r["flow"] if f >= hi), len(r["points"]) - 1)
            if end > ks[0]:
                out.append({"rec": r, "line": shapely.LineString(r["points"][ks[0]:end + 1])})
        return out

    def flow_at(self, r: dict, x: float, y: float) -> int:
        k = int(np.argmin(np.hypot(*(np.array(r["points"], float) - (x, y)).T)))
        return [f for i, f in r["flow"] if i <= k][-1]

    def name_at(self, r: dict, x: float, y: float) -> str:
        k = int(np.argmin(np.hypot(*(np.array(r["points"], float) - (x, y)).T)))
        return ([n for i, n in r.get("names", []) if i <= k] or [r.get("name", "river")])[-1]


def crossed(parts: list[dict], segs: list) -> dict[int, list[int]]:
    """Segment index -> rivers it ends up on the far side of: those it crosses an odd number of times."""
    if not parts:
        return {}
    lines = np.array([p["line"] for p in parts], object)
    tree = shapely.STRtree(lines)
    si, li = tree.query(np.array(segs, object), predicate="intersects")
    out: dict[int, list[int]] = {}
    for a, b in zip(si, li):
        n = shapely.get_num_geometries(segs[a].intersection(lines[b]))
        if n % 2:
            out.setdefault(int(a), []).append(int(b))
    return {k: sorted(v) for k, v in sorted(out.items())}


def slug(s: str) -> str:
    return "-".join("".join(c if c.isalnum() else " " for c in s.lower().replace("'", "")).split())


def movement(rv: Rivers, rec: dict, playable: set, capitals: list[dict], roads: list[dict], paths: list, height, sp: float, land=None) -> tuple[list, list, list, list]:
    """Blocked steps, slow steps and crossings.

    Each hex is judged at one spot: its capital, else where a road comes nearest its middle, else its
    middle. A step between two neighbours is blocked when the spots lie on opposite sides of a big
    river, unless a road crosses that river there."""
    from . import hexgrid

    spot = {k: (lambda p: (p[0], -p[1]))(hexgrid.to_plane(*k, sp)) for k in playable}
    far: set = set()
    if land is not None:  # a border hex is judged at a point on our side of the line
        shapely.prepare(land)
        ks = sorted(spot)
        inside = shapely.contains_xy(land, [spot[k][0] for k in ks], [spot[k][1] for k in ks])
        edge = [p["line"] for p in rv.big if p["rec"].get("name") in rv.cfg["border_rivers"]]
        cut_by = {k for k in ks if any(q.intersects(shapely.Polygon([(x, -y) for x, y in hexgrid.corners(*k, sp)])) for q in edge)}
        for k in (k for k, ok in zip(ks, inside) if not ok or k in cut_by):
            whole = shapely.Polygon([(x, -y) for x, y in hexgrid.corners(*k, sp)])
            part = whole.intersection(land)
            if not part.is_empty:
                # The largest piece that no big river cuts, so the point is on the bank that holds most of our land.
                near = [p["line"] for p in rv.big if p["line"].intersects(part)]
                cut = part.difference(shapely.union_all(near).buffer(50)) if near else part
                cut = max(getattr(cut, "geoms", [cut]), key=lambda q: q.area)
                ours = tuple(shapely.get_coordinates(shapely.point_on_surface(cut))[0].tolist())
                if part.area < whole.area / 2 and crossed(rv.big, [shapely.LineString([spot[k], ours])]):
                    far.add(k)  # most of it lies across a big border river (the Colorado): it stays on the far bank (Eric, Dec 22)
                else:
                    spot[k] = ours
    own: list[dict] = []  # per road, the point of the road nearest the middle of each hex it uses
    for path in paths:
        pts: dict = {}
        for r, c in path:
            x, y = height.xy(r, c)
            k = hexgrid.from_plane(x, -y, sp)
            if k in playable:
                cx, cy = hexgrid.to_plane(*k, sp)
                d = float(np.hypot(x - cx, y + cy))
                if k not in pts or d < pts[k][0]:
                    pts[k] = (d, (x, y))
        own.append(pts)
    fixed = {tuple(map(int, c["hex"].split(","))): tuple(c["xy"]) for c in capitals}
    for pts in own:
        for k, v in pts.items():
            if spot[k] not in {o[k][1] for o in own if k in o} or v[0] < min(o[k][0] for o in own if k in o and o[k][1] == spot[k]):
                spot[k] = v[1]
    spot.update(fixed)
    chain = [[tuple(map(int, k.split(","))) for k in road["hexes"]] for road in roads]
    lines = [shapely.LineString([height.xy(r, c) for r, c in path]) for path in paths]
    hits = [{j: shapely.get_coordinates(line.intersection(p["line"])) for j, p in enumerate(rv.big) if line.intersects(p["line"])} for line in lines]

    def phantoms(users: list[int]) -> list[tuple[int, tuple, int]]:
        """Steps of these roads that change banks where the road itself does not cross."""
        out = []
        for n in users:
            pairs = list(zip(chain[n][:-1], chain[n][1:]))
            segs = [shapely.LineString([spot[a], spot[b]]) for a, b in pairs]
            for i, js in crossed(rv.big, segs).items():
                for j in js:
                    at, m = hits[n].get(j), segs[i].centroid
                    if at is None or np.hypot(at[:, 0] - m.x, at[:, 1] - m.y).min() > 1.2 * sp:
                        out.append((n, pairs[i], j))
        return out

    # A hex two roads share can be judged on the wrong bank for one of them. Try each road's own point.
    for n, pair, _ in phantoms(list(range(len(roads)))):
        for k in pair:
            if k in fixed:
                continue
            users = [m for m in range(len(roads)) if k in chain[m]]
            before = spot[k]
            choices = [before] + [own[m][k][1] for m in users if k in own[m]]
            score = []
            for c in choices:
                spot[k] = c
                score.append(len(phantoms(users)))
            spot[k] = choices[int(np.argmin(score))]

    steps = [(k, n) for k in sorted(playable) for n in sorted(hexgrid.neighbours(*k)) if k < n and n in playable
             and not rec[k]["impassable"] and not rec[n]["impassable"]]
    segs = [shapely.LineString([spot[a], spot[b]]) for a, b in steps]
    index = {s: i for i, s in enumerate(steps)}
    big, slow = crossed(rv.big, segs), crossed(rv.slow, segs)
    found: list[dict] = []
    open_: dict[tuple, set] = {}
    for n, road in enumerate(roads):
        for a, b in zip(chain[n][:-1], chain[n][1:]):
            i = index.get((min(a, b), max(a, b)))
            for j in big.get(i, []):
                open_.setdefault(i, set()).add(j)
                at, mid = hits[n].get(j), segs[i].centroid
                if at is None:
                    continue  # it passes the mouth of j: the crossing is of the river j joins
                x, y = at[int(np.argmin(np.hypot(at[:, 0] - mid.x, at[:, 1] - mid.y)))]
                c = next((c for c in found if c["j"] == j and np.hypot(c["xy"][0] - x, c["xy"][1] - y) < 8000), None)
                if c is None:
                    c = {"j": j, "xy": (x, y), "steps": set(), "roads": set()}
                    found.append(c)
                c["steps"].add(i)
                c["roads"].add(road["id"])
    left = [(roads[n]["id"], pair, rv.big[j]["rec"].get("name")) for n, pair, j in phantoms(list(range(len(roads))))]
    for i, j, lone in wild_fords(steps, big, open_, lambda i, j: (rv.flow_at(rv.big[j]["rec"], *segs[i].centroid.coords[0]), i), far - set().union(*map(set, own), fixed)):
        open_.setdefault(i, set()).update(big[i])
        if lone:  # one hex that only clips the far bank of a border river: no real ford
            continue
        x, y = shapely.get_coordinates(segs[i].intersection(rv.big[j]["line"]))[0]
        found.append({"j": j, "xy": (x, y), "steps": {i}, "roads": set()})
    hid = lambda k: f"{k[0]},{k[1]}"  # noqa: E731
    out, used = [], {}
    for c in sorted(found, key=lambda c: (-c["xy"][1], c["xy"][0])):
        r, (x, y) = rv.big[c["j"]]["rec"], c["xy"]
        cfs, name = rv.flow_at(r, x, y), rv.name_at(r, x, y)
        base = slug(name.replace(" River", ""))
        used[base] = used.get(base, 0) + 1
        lon, lat = project.inverse(x, y)
        out.append({"id": f"{base}-{used[base]}", "river": name, "kind": "ferry" if cfs >= rv.cfg["ferry_cfs"] else "ford", "cfs": cfs,
                    "at": [round(lat, 4), round(lon, 4)], "xy": [int(round(x)), int(round(y))], **({} if c["roads"] else {"wild": True}), "roads": sorted(c["roads"]),
                    "steps": [[hid(a), hid(b)] for a, b in (steps[i] for i in sorted(c["steps"]))]})
    label = lambda parts, i, js: {"a": hid(steps[i][0]), "b": hid(steps[i][1]), "river": rv.name_at(parts[js[0]]["rec"], *segs[i].centroid.coords[0])}  # noqa: E731
    blocked = [label(rv.big, i, js) for i, js in big.items() if set(js) - open_.get(i, set())]
    shut = {i for i, js in big.items() if set(js) - open_.get(i, set())}
    return blocked, [label(rv.slow, i, js) for i, js in slow.items() if i not in shut], out, left


def wild_fords(steps: list, big: dict, open_: dict, price, far=frozenset()) -> list[tuple[int, int, bool]]:
    """One ford for each piece of land that only big rivers cut off, where the river is smallest.
    `far` hexes are the bank beyond the map's edge: they get no ford."""
    group: dict = {}

    def top(k):
        while group.setdefault(k, k) != k:
            k = group[k]
        return k

    shut = {i for i, js in big.items() if set(js) - open_.get(i, set())}
    size: dict = {}
    for i, (a, b) in enumerate(steps):
        a, b = top(a), top(b)
        if i not in shut and a != b:
            group[max(a, b)] = min(a, b)
    for k in list(group):
        size[top(k)] = size.get(top(k), 0) + 1
    out = []
    while True:
        across = [i for i in shut if top(steps[i][0]) != top(steps[i][1]) and not far & set(steps[i])]
        if not across:
            return out
        # The smallest piece first, by its best step.
        piece = min({top(k) for i in across for k in steps[i]}, key=lambda t: (size[t], t))
        mine = [i for i in across if piece in (top(steps[i][0]), top(steps[i][1]))]
        i = min(mine, key=lambda i: (len(big[i]), price(i, big[i][0])))
        out.append((i, big[i][0], size[piece] == 1))
        a, b = top(steps[i][0]), top(steps[i][1])
        group[max(a, b)] = min(a, b)
        size[min(a, b)] = size[a] + size[b]


def navigable(rv: Rivers, height, sp: float, hexes: set) -> list[dict]:
    """Boat routes: the river line from the sea (or `from`) up to the head, and the hexes along it."""
    from . import hexgrid

    notes = {o["id"]: " ".join(o["note"].split()) for o in yaml.safe_load((HERE / "overrides.yaml").read_text(encoding="utf-8"))["overrides"] if "note" in o}
    out = []
    for n in rv.cfg["navigable"]:
        line, start = [], None
        for i, name in enumerate(n["up"]):
            r = next(r for r in rv.recs if r.get("name") == name)
            pts = np.array(r["points"], float)[::-1]  # mouth to source
            near = lambda at: int(np.argmin(np.hypot(*(pts - project.forward(at[1], at[0])).T)))  # noqa: E731,B023
            a = near(n["from"]["at"]) if i == 0 and "from" in n else 0
            if i + 1 < len(n["up"]):
                nxt = next(r for r in rv.recs if r.get("name") == n["up"][i + 1])["points"][-1]
                b = int(np.argmin(np.hypot(*(pts - nxt).T)))
            else:
                b = near(n["head"]["at"])
            line += pts[a:b + 1].tolist()
        dense = shapely.get_coordinates(shapely.segmentize(shapely.LineString(line), 400))
        ks = []
        for x, y in dense:
            k = hexgrid.from_plane(x, -y, sp)
            if k in hexes and (not ks or ks[-1] != k):
                ks.append(k)
        from .network import cut_loops

        rec = {"id": n["id"], "name": n["name"], "head": n["head"], "miles": int(round(shapely.LineString(line).length / project.METRES_PER_MILE)),
               "hexes": [f"{q},{r}" for q, r in cut_loops(ks)], "points": [[int(x), int(y)] for x, y in line]}
        if "override" in n:
            rec["note"] = notes[n["override"]]
        for k in ("from", "override", "source", "landlocked"):
            if k in n:
                rec[k] = n[k]
        out.append(rec)
    return out


def water_share(hexdir: Path, height, sp: float, near_m: float) -> dict[tuple[int, int], float]:
    """Share of each hex's land within `near_m` of a year-round stream."""
    from PIL import Image

    from . import hexgrid

    near = np.asarray(Image.open(hexdir / "water-near.png")).astype(np.int32) * 500 <= near_m
    f = int(1000 // height.cell)
    land = ~height.sea[::f, ::f][:near.shape[0], :near.shape[1]]
    tot, wet = {}, {}
    for r, c in zip(*np.nonzero(land)):
        k = hexgrid.from_plane(height.x0 + (c + 0.5) * 1000, -(height.y1 - (r + 0.5) * 1000), sp)
        tot[k] = tot.get(k, 0) + 1
        wet[k] = wet.get(k, 0) + bool(near[r, c])
    return {k: wet[k] / tot[k] for k in tot}
