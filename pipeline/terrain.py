"""Elevation, terrain classes and the relief heightmap (issue #153, spiral 1).

Two stages:

1. `analysis(...)` turns the cached source rasters into one fine "analysis grid" in the map
   projection (default 250 m cells): mean, minimum and maximum elevation per cell from the
   Copernicus DEM tiles, and the NLCD land cover class per cell when that layer is present.
   It is saved to `pipeline/out/analysis-<cell>m.npz` (not committed, too big), so the
   class rules can be re-run without the sources.
2. `hex_terrain(...)` and `heightmap(...)` reduce the analysis grid to per-hex records and a
   coarse 16-bit PNG, which are committed to `data/hex/`.

Terrain classes are decided per analysis cell, then counted per hex. The rules are in
`RULES` and `classify()`, and written out in `pipeline/README.md`.
"""

from __future__ import annotations

import io
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import hexgrid, project

CLASSES = ("plains", "hills", "mountains", "forest", "scrub", "marsh", "lake")
# Class codes in the analysis grid: 0 means no land.
CODE = {name: i + 1 for i, name in enumerate(CLASSES)}

# Parameters of the class rules. Relief is the highest minus the lowest mean elevation in a
# square window around the cell (a simplified form of Hammond's 1964 landform classes).
RULES = {
    "relief_window_m": 2250.0,
    "mountain_relief_m": 300.0,
    "mountain_slope_deg": 8.0,
    "hill_relief_m": 100.0,
    "hill_slope_deg": 3.0,
    # Impassable hexes for armies on foot (issue #167; rule in passable.py).
    "imp_alpine_elev_m": 2000.0,
    "imp_alpine_mountain_share": 0.3,
    "imp_rugged_elev_m": 1400.0,
    "imp_rugged_mountain_share": 0.6,
    "imp_rugged_slope_deg": 12.0,
}

# NLCD 2021 legend (https://www.mrlc.gov/data/legends/national-land-cover-database-class-legend-and-description).
NLCD_WATER = (11,)
NLCD_ICE = (12,)
NLCD_FOREST = (41, 42, 43)
NLCD_SCRUB = (31, 52)  # barren land; shrub and scrub
NLCD_MARSH = (90, 95)  # woody wetlands; emergent herbaceous wetlands
# Everything else (developed 21-24, grassland 71, pasture 81, crops 82) is open ground: it
# becomes plains or hills by relief. Farms and towns are modern; open ground is the nearest
# natural class for valley floors.

# The analysis grid covers the five states plus this margin, enough for every hex that holds
# any five-state land at 40 miles (a hex reaches 37 km from its centre).
ANALYSIS_MARGIN_M = 100_000.0

HEIGHT_OFFSET_M = 1000  # heightmap value = elevation in metres + 1000; 0 means no land


@dataclass
class AnalysisGrid:
    """A north-up raster in the map projection. Row 0 is the north edge."""

    x0: float  # west edge, projected metres
    y1: float  # north edge, projected metres
    cell: float
    width: int
    height: int

    @property
    def transform(self):
        from rasterio.transform import from_origin

        return from_origin(self.x0, self.y1, self.cell, self.cell)

    @property
    def bounds(self):
        return (self.x0, self.y1 - self.height * self.cell, self.x0 + self.width * self.cell, self.y1)

    def centres(self):
        xs = self.x0 + (np.arange(self.width) + 0.5) * self.cell
        ys = self.y1 - (np.arange(self.height) + 0.5) * self.cell
        return xs, ys


def grid_for(bounds, cell: float, margin_m: float) -> AnalysisGrid:
    """Snap bounds plus a margin outward to whole cells, so the grid is the same every run."""
    minx, miny, maxx, maxy = bounds
    x0 = math.floor((minx - margin_m) / cell) * cell
    y0 = math.floor((miny - margin_m) / cell) * cell
    x1 = math.ceil((maxx + margin_m) / cell) * cell
    y1 = math.ceil((maxy + margin_m) / cell) * cell
    return AnalysisGrid(x0, y1, cell, int(round((x1 - x0) / cell)), int(round((y1 - y0) / cell)))


# ---------------------------------------------------------------- stage 1: sources to grid


def warp_dem(tiles: list[Path], g: AnalysisGrid):
    """Mosaic DEM tiles into the analysis grid: (mean, min, max) float32, NaN where no tile."""
    import rasterio
    from rasterio.warp import Resampling, reproject, transform_bounds
    from rasterio.windows import from_bounds

    out = {k: np.full((g.height, g.width), np.nan, np.float32) for k in ("mean", "min", "max")}
    how = {"mean": Resampling.average, "min": Resampling.min, "max": Resampling.max}
    for path in sorted(tiles):
        with rasterio.open(path) as src:
            b = transform_bounds(src.crs, project.PROJ, *src.bounds, densify_pts=21)
            pad = 2 * g.cell
            w = from_bounds(b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad, g.transform)
            r0, c0 = max(0, int(math.floor(w.row_off))), max(0, int(math.floor(w.col_off)))
            r1 = min(g.height, int(math.ceil(w.row_off + w.height)))
            c1 = min(g.width, int(math.ceil(w.col_off + w.width)))
            if r1 <= r0 or c1 <= c0:
                continue
            data = src.read(1).astype(np.float32)
            nodata = src.nodata
            sub_t = g.transform @ g.transform.translation(c0, r0)
            for k, arr in out.items():
                sub = arr[r0:r1, c0:c1].copy()
                reproject(
                    data, sub, src_transform=src.transform, src_crs=src.crs,
                    src_nodata=nodata, dst_transform=sub_t, dst_crs=project.PROJ,
                    dst_nodata=np.nan, init_dest_nodata=False, resampling=how[k],
                )
                arr[r0:r1, c0:c1] = sub
    return out["mean"], out["min"], out["max"]


def warp_landcover(path: str, g: AnalysisGrid, read_cell: float = 120.0) -> np.ndarray:
    """NLCD classes on the analysis grid (uint8, 0 where no data). The source is read at about
    read_cell metres (GDAL uses the file's overviews), then resampled by majority."""
    import rasterio
    from rasterio.warp import Resampling, reproject, transform_bounds
    from rasterio.windows import from_bounds

    out = np.zeros((g.height, g.width), np.uint8)
    with rasterio.open(path) as src:
        b = transform_bounds(project.PROJ, src.crs, *g.bounds, densify_pts=51)
        w = from_bounds(*b, src.transform).round_offsets().round_lengths()
        w = w.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        f = max(1, int(read_cell // abs(src.transform.a)))
        shape = (max(1, int(w.height // f)), max(1, int(w.width // f)))
        data = src.read(1, window=w, out_shape=shape, resampling=Resampling.nearest)
        t = src.window_transform(w) @ src.window_transform(w).scale(w.width / shape[1], w.height / shape[0])
        reproject(
            data, out, src_transform=t, src_crs=src.crs, src_nodata=src.nodata,
            dst_transform=g.transform, dst_crs=project.PROJ, dst_nodata=0,
            resampling=Resampling.mode,
        )
    return out


def land_mask(land_geom, g: AnalysisGrid) -> np.ndarray:
    from rasterio.features import rasterize

    return rasterize([land_geom], out_shape=(g.height, g.width), transform=g.transform,
                     fill=0, default_value=1, dtype=np.uint8).astype(bool)


def analysis(tiles, landcover, land_geom, bounds, cell=250.0, margin_m=100_000.0) -> dict:
    g = grid_for(bounds, cell, margin_m)
    mean, lo, hi = warp_dem(tiles, g)
    cover = warp_landcover(landcover, g) if landcover else np.zeros((g.height, g.width), np.uint8)
    return pack(g, mean, lo, hi, cover, land_mask(land_geom, g))


def pack(g, mean, lo, hi, cover, land) -> dict:
    """Arrays as stored in the .npz: elevations rounded to whole metres (int16), with
    -32768 for no data. Ocean has no DEM tiles; the publisher says to read it as 0 m."""

    def i16(a):
        a = np.where(np.isnan(a), -32768, np.round(a))
        return a.astype(np.int16)

    return {
        "grid": np.array([g.x0, g.y1, g.cell, g.width, g.height], np.float64),
        "mean": i16(mean), "min": i16(lo), "max": i16(hi),
        "cover": cover.astype(np.uint8), "land": land.astype(bool),
    }


def save(path: Path, a: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, **a)


def load(path: Path) -> dict:
    with np.load(path) as z:
        return {k: z[k] for k in z.files}


def unpack_grid(a: dict) -> AnalysisGrid:
    x0, y1, cell, w, h = a["grid"].tolist()
    return AnalysisGrid(x0, y1, cell, int(w), int(h))


# ---------------------------------------------------------------- stage 2: classes


def slope_deg(elev: np.ndarray, cell: float) -> np.ndarray:
    gy, gx = np.gradient(elev.astype(np.float64), cell)
    return np.degrees(np.arctan(np.hypot(gx, gy))).astype(np.float32)


def relief(elev: np.ndarray, cell: float, window_m: float) -> np.ndarray:
    from scipy.ndimage import maximum_filter, minimum_filter

    n = max(1, int(round(window_m / cell)) | 1)  # odd window
    e = elev.astype(np.float32)
    return maximum_filter(e, n, mode="nearest") - minimum_filter(e, n, mode="nearest")


def classify(elev, cover, land, cell, rules=RULES, water=None):
    """Terrain class code per cell. Order of precedence, first match wins:
    lake, mountains (ice, or steep and high relief), marsh, forest,
    hills (moderate relief and slope), scrub (shrub or barren), plains.

    Lake is NLCD open water, or, when `water` (a cell mask from the lake polygons in
    lakes.py) is given, exactly the cells in that mask. NLCD water outside the mask (rivers,
    ponds below the size floor) then falls through to the other rules as open ground."""
    s = slope_deg(elev, cell)
    rel = relief(elev, cell, rules["relief_window_m"])
    mountain = (rel >= rules["mountain_relief_m"]) & (s >= rules["mountain_slope_deg"])
    hill = (rel >= rules["hill_relief_m"]) & (s >= rules["hill_slope_deg"])
    isin = lambda codes: np.isin(cover, codes)  # noqa: E731
    out = np.full(elev.shape, CODE["plains"], np.uint8)
    out[isin(NLCD_SCRUB)] = CODE["scrub"]
    out[hill] = CODE["hills"]
    out[isin(NLCD_FOREST)] = CODE["forest"]
    out[isin(NLCD_MARSH)] = CODE["marsh"]
    out[mountain | isin(NLCD_ICE)] = CODE["mountains"]
    out[isin(NLCD_WATER) if water is None else water] = CODE["lake"]
    out[~land] = 0
    return out, s


# ---------------------------------------------------------------- stage 2: per hex


def hex_index(g: AnalysisGrid, spacing: float, rows=None):
    """Axial (q, r) of every analysis cell, vectorised cube rounding as in hexgrid.from_plane."""
    xs, ys = g.centres()
    if rows is not None:
        ys = ys[rows]
    x, y = np.meshgrid(xs, -ys)  # hex plane: y grows south
    s = hexgrid.radius(spacing)
    qf = (2.0 / 3.0 * x) / s
    rf = (-1.0 / 3.0 * x + hexgrid.SQRT3 / 3.0 * y) / s
    sf = -qf - rf
    q, r, ss = np.round(qf), np.round(rf), np.round(sf)
    dq, dr, ds = np.abs(q - qf), np.abs(r - rf), np.abs(ss - sf)
    fix_q = (dq > dr) & (dq > ds)
    fix_r = ~fix_q & (dr > ds)
    q = np.where(fix_q, -r - ss, q)
    r = np.where(fix_r, -q - ss, r)
    return q.astype(np.int32), r.astype(np.int32)


def hex_keys(g: AnalysisGrid, spacing: float, block: int = 512) -> np.ndarray:
    """Packed hex key of every cell, computed a block of rows at a time to bound memory."""
    out = np.empty((g.height, g.width), np.int64)
    for r0 in range(0, g.height, block):
        rows = slice(r0, min(g.height, r0 + block))
        q, r = hex_index(g, spacing, rows)
        out[rows] = _key(q, r)
    return out


def _key(q, r):
    return (q.astype(np.int64) + 100_000) * 1_000_000 + (r.astype(np.int64) + 100_000)


def terrain_by_hand(cls: np.ndarray, hand) -> np.ndarray:
    """Apply overrides of kind `terrain_by_hand` (overrides.yaml, issue #189). `hand` is a list
    of (cell mask, class name, class names to keep): every land cell in the mask takes the
    class, unless its own class is one of those to keep."""
    out = cls.copy()
    for mask, name, keep in hand or []:
        kept = np.isin(cls, [CODE[k] for k in keep])
        out[mask & (cls != 0) & ~kept] = CODE[name]
    return out


def hex_terrain(a: dict, hexes: list[dict], hex_miles: float, rules=RULES, water=None,
                passes=None, hand=None) -> dict:
    """Terrain record for every hex of a grid file, in the grid file's order, with the
    impassable flag (passable.annotate). `water`: lake cell mask (see classify)."""
    g = unpack_grid(a)
    spacing = hex_miles * project.METRES_PER_MILE
    elev = a["mean"].astype(np.float32)
    nodata = a["mean"] == -32768
    elev[nodata] = 0.0  # ocean: no tiles, 0 m
    lo = np.where(a["min"] == -32768, 0, a["min"]).astype(np.int32)
    hi = np.where(a["max"] == -32768, 0, a["max"]).astype(np.int32)
    land = a["land"]
    cls, slope = classify(elev, a["cover"], land, g.cell, rules, water)
    cls = terrain_by_hand(cls, hand)

    key = hex_keys(g, spacing)
    m = land.ravel()
    k = key.ravel()[m]
    uk, inv = np.unique(k, return_inverse=True)
    n = np.bincount(inv)
    e = elev.ravel()[m].astype(np.float64)
    e_sum, e_sq = np.bincount(inv, e), np.bincount(inv, e * e)
    s_sum = np.bincount(inv, slope.ravel()[m].astype(np.float64))
    mn = np.full(len(uk), np.iinfo(np.int32).max, np.int64)
    mx = np.full(len(uk), np.iinfo(np.int32).min, np.int64)
    np.minimum.at(mn, inv, lo.ravel()[m])
    np.maximum.at(mx, inv, hi.ravel()[m])
    c = cls.ravel()[m]
    counts = np.zeros((len(uk), len(CLASSES) + 1), np.int64)
    np.add.at(counts, (inv, c), 1)
    pos = {int(v): i for i, v in enumerate(uk)}

    def rnd(v, d=4):
        v = round(float(v), d)
        return 0.0 if v == 0 else v

    records, empty = [], 0
    for h in hexes:
        i = pos.get(int(_key(np.int64(h["q"]), np.int64(h["r"]))))
        rec = {"id": h["id"]}
        if i is None or h["land"] <= 0:
            if h["land"] > 0:
                empty += 1
            rec.update(elevMean=0, elevMin=0, elevMax=0, elevSd=0, slopeMean=0.0,
                       terrain=({"plains": h["land"]} if h["land"] > 0 else {}))
        else:
            mean = e_sum[i] / n[i]
            sd = math.sqrt(max(0.0, e_sq[i] / n[i] - mean * mean))
            shares = {}
            for j, name in enumerate(CLASSES, start=1):
                v = rnd(h["land"] * counts[i, j] / n[i])
                if v > 0:
                    shares[name] = v
            rec.update(elevMean=int(round(mean)), elevMin=int(mn[i]), elevMax=int(mx[i]),
                       elevSd=int(round(sd)), slopeMean=rnd(s_sum[i] / n[i], 1), terrain=shares)
        records.append(rec)
    from . import passable

    passable.annotate(records, hexes, hex_miles, rules, passes)
    return {"records": records, "no_cells": empty}


# ---------------------------------------------------------------- stage 2: heightmap


def heightmap(a: dict, cell_m: float = 500.0):
    """Block-average the analysis grid's land elevation into a coarse grid.
    Returns (uint16 array, meta dict). Value = metres + 1000; 0 = no land (sea)."""
    g = unpack_grid(a)
    f = max(1, int(round(cell_m / g.cell)))
    h, w = g.height // f * f, g.width // f * f
    e = np.where(a["mean"] == -32768, 0, a["mean"]).astype(np.float64)[:h, :w]
    # Drawn land is wherever the elevation model has ground: it holds open water at exactly 0 m, a much
    # finer shoreline than the Census outline that the hex shares use (issue #189).
    land = ~((a["mean"] == -32768) | ((a["min"] == 0) & (a["max"] == 0)))[:h, :w]
    shape = (h // f, f, w // f, f)
    s = np.where(land, e, 0.0).reshape(shape).sum(axis=(1, 3))
    n = land.reshape(shape).sum(axis=(1, 3))
    val = np.zeros(s.shape, np.uint16)
    ok = n > 0
    val[ok] = np.clip(np.round(s[ok] / n[ok]) + HEIGHT_OFFSET_M, 1, 65535).astype(np.uint16)
    x0, y1 = g.x0, g.y1
    x1, y0 = x0 + (w // f) * f * g.cell, y1 - (h // f) * f * g.cell
    corners = {k: [round(v, 4) for v in project.inverse(x, y)]
               for k, (x, y) in {"nw": (x0, y1), "ne": (x1, y1), "sw": (x0, y0), "se": (x1, y0)}.items()}
    meta = {
        "format": "rome-heightmap/1",
        "file": "heightmap.png",
        "encoding": "16-bit greyscale PNG; value = mean land elevation in metres + 1000; 0 = no land (sea)",
        "offsetM": HEIGHT_OFFSET_M,
        "projection": project.PROJ,
        "cellM": f * g.cell,
        "width": int(val.shape[1]),
        "height": int(val.shape[0]),
        "boundsM": [x0, y0, x1, y1],
        "boundsNote": "projected metres [west, south, east, north]; pixel 0,0 is the north-west corner; row grows southward",
        "cornersLonLat": corners,
        "elevMinM": int(val[ok].min()) - HEIGHT_OFFSET_M if ok.any() else 0,
        "elevMaxM": int(val[ok].max()) - HEIGHT_OFFSET_M if ok.any() else 0,
    }
    return val, meta


def png16(val: np.ndarray) -> bytes:
    """Deterministic 16-bit greyscale PNG (no timestamp or text chunks)."""
    from PIL import Image

    img = Image.fromarray(np.ascontiguousarray(val, dtype="<u2"))
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
