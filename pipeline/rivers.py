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
    recs.sort(key=lambda r: (-r["cfs"], r["id"]))
    meta = {"format": "rome-rivers/1", "projection": project.PROJ, "units": "cubic feet per second, mean annual flow (NHDPlus V2.1 EROM Q0001E, or Q0001A where diversions took over 40 percent)",
            "keepCfs": cfg["keep_cfs"], "bigCfs": cfg["big_cfs"], "simplifyM": cfg["simplify_m"],
            "sources": ["NHDPlus Version 2.1, units 15, 16, 17 and 18 (U.S. EPA and USGS)"]}
    from . import network

    d = root / "data" / "hex"
    (d / "rivers.json").write_text(network.dumps(meta, rivers=recs), encoding="utf-8", newline="\n")
    save_water(d / "water-near.png", np.concatenate([w for w in water if len(w)]), root)
    # Comes back with the outputs, then moves to pipeline/locks/ by hand.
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
