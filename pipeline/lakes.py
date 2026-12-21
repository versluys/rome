"""Lake shorelines: modern lakes from Natural Earth, historic lakes from the elevation layer
(issue #167, spiral 1b). Configuration and citations are in `lakes.yaml` and `sources.yaml`.

Outputs `data/hex/lakes.json` (format `rome-lakes/1`): every lake as polygons in the grid's
projection, and a cell mask on the analysis grid so the hex lake share matches the drawn
shorelines exactly (terrain.hex_terrain(water=...)).
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import shapely
import yaml
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.ops import unary_union

from . import project

HERE = Path(__file__).resolve().parent
NE_FILES = ("ne_10m_lakes.geojson", "ne_10m_lakes_north_america.geojson")
NE_CLASS = {"Lake": "lake", "Alkaline Lake": "alkaline", "Reservoir": "reservoir"}
FT_PER_M = 1 / 0.3048


def load_config(path: Path = HERE / "lakes.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def citations(path: Path = HERE / "sources.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))["layers"]["lakes_historic"]["citations"]


# ---------------------------------------------------------------- modern


def _slug(s: str) -> str:
    out = "".join(c.lower() if c.isalnum() else "-" for c in s)
    return "-".join(p for p in out.split("-") if p)


def modern_lakes(features: list[dict], clip, floor_km2: float, skip_names=()) -> list[dict]:
    """Natural Earth features (GeoJSON dicts in lon/lat) to projected lakes inside `clip`
    (a projected geometry), at least floor_km2 after clipping. Features with the same name are
    merged (the two Natural Earth files overlap for a few lakes). Unnamed lakes get an id from
    their position. Names in skip_names are left out (lakes replaced by a historic shoreline)."""
    by_name: dict[str, dict] = {}
    for f in features:
        p = f.get("properties") or {}
        name = (p.get("name") or "").strip()
        if name in skip_names:
            continue
        g = shape(f["geometry"])
        lon0, lat0, lon1, lat1 = g.bounds
        cx, cy = project.forward((lon0 + lon1) / 2, (lat0 + lat1) / 2)
        if not clip.envelope.buffer(200_000).contains(shapely.Point(cx, cy)):
            continue
        pg = project.project_geom(g, densify_deg=0.02).intersection(clip)
        if pg.is_empty or pg.area <= 0:
            continue
        cls = NE_CLASS.get(p.get("featurecla"), "lake")
        key = name or f"unnamed-{round(cx / 1000)}-{round(cy / 1000)}"
        if key in by_name:
            by_name[key]["geom"] = by_name[key]["geom"].union(pg)
        else:
            by_name[key] = {"name": name or None, "id": _slug(key), "class": cls, "geom": pg}
    out = [v for v in by_name.values() if v["geom"].area / 1e6 >= floor_km2]
    return sorted(out, key=lambda v: v["id"])


def read_ne(cache_dir: Path) -> list[dict]:
    feats = []
    for n in NE_FILES:
        p = cache_dir / n
        if p.exists():
            feats += json.loads(p.read_text(encoding="utf-8"))["features"]
    return feats


# ---------------------------------------------------------------- historic


def _cell_rc(g, lat: float, lon: float) -> tuple[int, int]:
    x, y = project.forward(lon, lat)
    return int((g.y1 - y) // g.cell), int((x - g.x0) // g.cell)


def box_mask(g, box) -> np.ndarray:
    """Cells whose centre falls inside [south, west, north, east] (degrees)."""
    s, w, n, e = box
    xs, ys = g.centres()
    # Project the box outline densely and test cells against its polygon in projected metres.
    ring = [(w, s), (e, s), (e, n), (w, n), (w, s)]
    poly = project.project_geom(Polygon(ring), densify_deg=0.01)
    x0, y0, x1, y1 = poly.bounds
    c0, c1 = max(0, int((x0 - g.x0) // g.cell)), min(g.width, int((x1 - g.x0) // g.cell) + 1)
    r0, r1 = max(0, int((g.y1 - y1) // g.cell)), min(g.height, int((g.y1 - y0) // g.cell) + 1)
    out = np.zeros((g.height, g.width), bool)
    if c1 <= c0 or r1 <= r0:
        return out
    X, Y = np.meshgrid(xs[c0:c1], ys[r0:r1])
    out[r0:r1, c0:c1] = shapely.contains_xy(poly, X, Y)
    return out


def snap_seed(g, elev, inside, lat, lon, snap_m) -> tuple[int, int]:
    """Lowest cell inside the box within snap_m of the seed coordinates."""
    r, c = _cell_rc(g, lat, lon)
    k = int(math.ceil(snap_m / g.cell))
    r0, r1 = max(0, r - k), min(g.height, r + k + 1)
    c0, c1 = max(0, c - k), min(g.width, c + k + 1)
    rr, cc = np.mgrid[r0:r1, c0:c1]
    ok = inside[r0:r1, c0:c1] & ((rr - r) ** 2 + (cc - c) ** 2 <= k * k)
    if not ok.any():
        raise ValueError(f"seed {lat},{lon} is outside its box or the analysis grid")
    sub = np.where(ok, elev[r0:r1, c0:c1], np.inf)
    i = int(np.argmin(sub))  # ties: first in row-major order, so deterministic
    return r0 + i // sub.shape[1], c0 + i % sub.shape[1]


def flood(elev, inside, seed, level) -> np.ndarray:
    """Cells at or below level, inside the box, connected (8 neighbours) to the seed."""
    from scipy.ndimage import label

    wet = inside & (elev <= level)
    if not wet[seed]:
        return np.zeros_like(wet)
    lab, _ = label(wet, structure=np.ones((3, 3), int))
    return lab == lab[seed]


def flood_many(elev, inside, seeds, level) -> np.ndarray:
    """Union of the floods from several seeds (one label pass)."""
    from scipy.ndimage import label

    wet = inside & (elev <= level)
    lab, _ = label(wet, structure=np.ones((3, 3), int))
    ids = {int(lab[s]) for s in seeds if wet[s]}
    return np.isin(lab, sorted(ids)) if ids else np.zeros_like(wet)


def calibrate(elev, inside, seeds, target_km2, cell, step=1.0, span=40.0) -> float:
    """The level (whole multiples of step metres above the lowest seed) whose flooded area
    from the seeds is closest to target_km2; on a tie, the higher one. The analysis grid
    stores whole metres, so 1 m steps lose nothing. Area grows with level, so a bisection
    finds the first level that reaches the target, then the level below is compared."""
    lo_m = min(float(elev[s]) for s in seeds)
    n = int(round(span / step))

    def level(i):
        return round(lo_m + i * step, 1)

    def area(i):
        return flood_many(elev, inside, seeds, level(i)).sum() * cell * cell / 1e6

    lo, hi = 0, n
    if area(hi) < target_km2:
        return level(hi)
    while lo < hi:
        mid = (lo + hi) // 2
        if area(mid) >= target_km2:
            hi = mid
        else:
            lo = mid + 1
    if lo > 0 and target_km2 - area(lo - 1) < area(lo) - target_km2:
        return level(lo - 1)
    return level(lo)


def historic_masks(a: dict, cfg: dict) -> list[dict]:
    """Cell mask, level and area for every historic lake in cfg, from the analysis grid."""
    from .terrain import unpack_grid

    g = unpack_grid(a)
    elev = a["mean"].astype(np.float32)
    elev[a["mean"] == -32768] = np.inf  # no DEM: never wet
    specs = cfg["historic"]
    prep = {}
    for s in specs:
        inside = box_mask(g, s["box"]) & a["land"]
        for ex in s.get("exclude", []):  # boxes cut out of the basin box (to keep two lakes apart)
            inside &= ~box_mask(g, ex)
        seed = snap_seed(g, elev, inside, *s["seed"], cfg["seed_snap_m"])
        rows, cols = np.nonzero(inside)
        sl = (slice(int(rows.min()), int(rows.max()) + 1), slice(int(cols.min()), int(cols.max()) + 1))
        prep[s["id"]] = (sl, elev[sl], inside[sl], (seed[0] - sl[0].start, seed[1] - sl[1].start))
    levels: dict[str, float] = {}
    for s in specs:
        if s["method"] == "level":
            levels[s["id"]] = float(s["level_m"])
        elif s["id"] not in levels:
            members = [t for t in specs if t.get("group") and t.get("group") == s.get("group")] or [s]
            # Group members share a box, so the group is one crop with several seeds.
            if len({tuple(t["box"]) for t in members}) != 1:
                raise ValueError(f"group {s.get('group')}: members must share one box")
            _, e, inside, _ = prep[s["id"]]
            lvl = calibrate(e, inside, [prep[t["id"]][3] for t in members], s["target_km2"], g.cell)
            for t in members:
                levels[t["id"]] = lvl
    km2 = g.cell * g.cell / 1e6
    out = []
    taken: dict[str, np.ndarray] = {}
    for s in specs:
        sl, e, inside, seed = prep[s["id"]]
        m = np.zeros((g.height, g.width), bool)
        m[sl] = flood(e, inside, seed, levels[s["id"]])
        grp = s.get("group")
        if grp:  # lakes of a group that merge at this level: the first one listed keeps the cells
            if grp in taken:
                m &= ~taken[grp]
                taken[grp] |= m
            else:
                taken[grp] = m.copy()
        if not m.any():
            print(f"lakes: {s['id']} merged into an earlier lake of group {grp}", flush=True)
            continue
        rec = {"spec": s, "mask": m, "levelM": levels[s["id"]], "cellKm2": round(float(m.sum()) * km2, 1)}
        rec["alsoReport"] = {f"{lv:g}": round(float(flood(e, inside, seed, lv).sum()) * km2, 1)
                             for lv in s.get("also_report_m", [])}
        out.append(rec)
    return out


def mask_polygons(mask: np.ndarray, g, simplify_m: float):
    """Raster mask to a simplified projected (Multi)Polygon."""
    from rasterio.features import shapes

    if not mask.any():
        return Polygon()
    polys = [shape(geom) for geom, v in shapes(mask.astype(np.uint8), mask=mask, transform=g.transform) if v == 1]
    u = unary_union(polys)
    return u.simplify(simplify_m, preserve_topology=True).buffer(0)


# ---------------------------------------------------------------- output


def _rings(geom) -> list:
    """(Multi)Polygon to [[ring, hole, ...], ...] with whole-metre [x, y] (y north), rings
    closed, polygons sorted, so the file is stable."""
    if geom.is_empty:
        return []
    polys = list(geom.geoms) if isinstance(geom, MultiPolygon) else [geom]
    out = []
    for p in polys:
        if p.is_empty or p.geom_type != "Polygon":
            continue
        p = shapely.geometry.polygon.orient(p, 1.0)
        rings = [p.exterior] + sorted(p.interiors, key=lambda r: tuple(r.coords[0]))
        out.append([[[int(round(x)), int(round(y))] for x, y in r.coords] for r in rings])
    return sorted(out, key=lambda pr: (pr[0][0][1], pr[0][0][0]))


def lake_records(modern: list[dict], historic: list[dict], g, cfg: dict, cites: dict) -> list[dict]:
    recs = []
    for m in modern:
        recs.append({
            "id": m["id"], "name": m["name"], "kind": "modern", "class": m["class"],
            "areaKm2": round(m["geom"].area / 1e6, 1),
            "source": "Natural Earth 1:10m lakes, v5.1.2", "geom": m["geom"],
        })
    for h in historic:
        s = h["spec"]
        geom = mask_polygons(h["mask"], g, cfg["simplify_m"])
        src_key = s.get("level_source") or s.get("area_source")
        how = (f"contour of Copernicus DEM GLO-90 at {h['levelM']:g} m "
               f"({h['levelM'] * FT_PER_M:.0f} ft), "
               + ("a published lake level" if s["method"] == "level"
                  else f"the level whose area reaches the published {s['target_km2']:g} square km"))
        recs.append({
            "id": s["id"], "name": s["name"], "kind": "historic", "class": s.get("class", "lake"),
            "areaKm2": round(geom.area / 1e6, 1), "levelM": h["levelM"],
            "method": s["method"], "how": how, "drained": s.get("drained"),
            "source": cites[src_key].split(". Copy read at")[0].strip(),
            "sourceKey": src_key, "override": s.get("override"),
            **({"targetKm2": s["target_km2"]} if s["method"] == "area" else {}),
            **({"checkKm2": s["check_km2"]} if "check_km2" in s else {}),
            **({"areaAtLevelKm2": h["alsoReport"]} if h["alsoReport"] else {}),
            "geom": geom,
        })
    return sorted(recs, key=lambda r: (r["kind"], r["id"]))


def dumps_lakes(recs: list[dict], meta: dict) -> str:
    """One lake per line, sorted keys, whole-metre coordinates; no timestamps."""
    def enc(o):
        return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=True)

    lines = ['{"meta":' + enc(meta) + ',"lakes":[']
    body = []
    for r in recs:
        d = {k: v for k, v in r.items() if k != "geom" and v is not None}
        d["polygons"] = _rings(r["geom"])
        body.append(enc(d))
    lines.append(",\n".join(body))
    lines.append("]}")
    return "\n".join(lines) + "\n"


def lakes_meta(cfg: dict) -> dict:
    return {
        "format": "rome-lakes/1",
        "projection": project.PROJ,
        "coordinates": "projected metres [x east, y north], whole metres; same projection as the grid files and the heightmap (hex plane y is minus y)",
        "polygons": "each lake is a list of polygons; each polygon is a list of rings, outer ring first (counter-clockwise), then holes; rings are closed",
        "kinds": {"modern": "a lake today (Natural Earth)", "historic": "a lake drained or dried after 1850, at its pre-1850 extent (Eric, Dec 20)"},
        "classes": {"lake": "natural fresh lake", "alkaline": "salt or alkaline lake", "reservoir": "Natural Earth tags it Reservoir (made or raised by a dam)"},
        "sizeFloorKm2": cfg["size_floor_km2"],
        "simplifyM": cfg["simplify_m"],
        "sources": [
            "Natural Earth 1:10m lakes and North America supplement, v5.1.2 (public domain)",
            "Copernicus DEM GLO-90 (historic shorelines; attribution in pipeline/sources.yaml)",
        ],
    }


def water_mask(recs: list[dict], g, land: np.ndarray) -> np.ndarray:
    """Analysis cells inside any lake polygon (cell centre test), on land."""
    from rasterio.features import rasterize

    geoms = [r["geom"] for r in recs if not r["geom"].is_empty]
    if not geoms:
        return np.zeros((g.height, g.width), bool)
    m = rasterize([mapping(x) for x in geoms], out_shape=(g.height, g.width), transform=g.transform,
                  fill=0, default_value=1, dtype=np.uint8).astype(bool)
    return m & land


def build(a: dict, ne_features: list[dict], five_geom, cfg: dict | None = None) -> tuple[str, list[dict], list[dict]]:
    """lakes.json text, the records, and the historic masks (levels and areas)."""
    from .terrain import unpack_grid

    cfg = cfg or load_config()
    g = unpack_grid(a)
    clip = five_geom.buffer(cfg["clip_buffer_m"])
    hist = historic_masks(a, cfg)
    skip = {h["spec"]["name"] for h in hist}
    modern = modern_lakes(ne_features, clip, cfg["size_floor_km2"], skip_names=skip)
    recs = lake_records(modern, hist, g, cfg, citations())
    return dumps_lakes(recs, lakes_meta(cfg)), recs, hist


def parse(text: str) -> list[dict]:
    """Records of a lakes.json text, each with its shapely `geom` rebuilt from the polygons."""
    lines = text.splitlines()
    recs = [json.loads(line.rstrip(",")) for line in lines[1:-1]]
    for r in recs:
        polys = [Polygon(p[0], p[1:]) for p in r["polygons"]]
        r["geom"] = MultiPolygon(polys) if len(polys) > 1 else (polys[0] if polys else Polygon())
    return recs


def read_file(path: Path) -> tuple[dict, list[dict]]:
    lines = path.read_text(encoding="utf-8").splitlines()
    meta = json.loads(lines[0][len('{"meta":'):-len(',"lakes":[')])
    return meta, [json.loads(line.rstrip(",")) for line in lines[1:-1]]


def validate(path: Path) -> list[str]:
    if not path.exists():
        return []
    try:
        meta, recs = read_file(path)
    except (ValueError, IndexError) as e:
        return [f"{path.name}: not readable: {e}"]
    errs = []
    if meta.get("format") != "rome-lakes/1":
        errs.append(f"{path.name}: format is {meta.get('format')!r}")
    ids = [r["id"] for r in recs]
    if len(set(ids)) != len(ids):
        errs.append(f"{path.name}: duplicate lake ids")
    if [(r["kind"], r["id"]) for r in recs] != sorted((r["kind"], r["id"]) for r in recs):
        errs.append(f"{path.name}: lakes not sorted by kind, id")
    for r in recs:
        if r["kind"] not in ("modern", "historic") or not r.get("source") or not r["polygons"]:
            errs.append(f"{path.name}: lake {r['id']} lacks kind, source or polygons")
    return errs
