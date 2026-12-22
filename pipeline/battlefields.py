"""Battlefields (issue #218, spiral 6): real ground at 10 m, and battle map tags for every hex."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import shapely
import yaml

from . import project, terrain

HERE = Path(__file__).resolve().parent
CELL_M = 10.0
SIZE_M = 4000


def config(path: Path = HERE / "battlefields.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


# ---- reading the sources (in the pipeline-fetch workflow)


def window(at, size_m: float, cell: float) -> terrain.AnalysisGrid:
    """A square window round [lat, lon], its middle on a whole cell."""
    x, y = project.forward(at[1], at[0])
    x, y = round(float(x) / 10) * 10, round(float(y) / 10) * 10
    n = int(round(size_m / cell))
    return terrain.AnalysisGrid(x - size_m / 2, y + size_m / 2, cell, n, n)


def read_dem(paths, g) -> np.ndarray:
    """Heights on the window's grid, metres, NaN where no tile has data."""
    import rasterio
    from rasterio.warp import Resampling, reproject, transform_bounds

    out = np.full((g.height, g.width), np.nan, np.float32)
    b = g.bounds
    for p in sorted(paths):
        with rasterio.open(p) as src:
            q = transform_bounds(src.crs, project.PROJ, *src.bounds, densify_pts=21)
            if q[0] > b[2] or q[2] < b[0] or q[1] > b[3] or q[3] < b[1]:
                continue
            part = np.full(out.shape, np.nan, np.float32)
            reproject(rasterio.band(src, 1), part, src_nodata=src.nodata, dst_transform=g.transform, dst_crs=project.PROJ, dst_nodata=np.nan,
                      resampling=Resampling.cubic if g.cell <= 12 else Resampling.average, num_threads=1)
            out = np.where(np.isnan(out), part, out)
    return out


def _lines(path, g, columns) -> list[tuple]:
    """(attributes..., line in projected metres) of the features that meet the window."""
    from pyogrio.raw import read
    from pyogrio import read_info

    w, s, e, n = g.bounds
    lon, lat = project.inverse(np.array([w, w, e, e]), np.array([s, n, s, n]))
    names = {str(f).lower(): str(f) for f in read_info(path)["fields"]}
    meta, _, geom, data = read(path, columns=[names[c] for c in columns], bbox=(lon.min(), lat.min(), lon.max(), lat.max()))
    order = [str(f).lower() for f in meta["fields"]]
    frame = shapely.box(w, s, e, n)
    out = []
    for i, q in enumerate(shapely.from_wkb(geom)):
        q = shapely.transform(shapely.force_2d(q), lambda c: np.column_stack(project.forward(c[:, 0], c[:, 1])))
        for part in getattr(q.intersection(frame), "geoms", [q.intersection(frame)]):
            if part.geom_type == "LineString":
                out.append((*(data[order.index(c)][i] for c in columns), part))
    return out


def works(cache: Path, g) -> dict:
    """Modern lines and natural streams in the window, as [kind, [[x, y], ...]] in whole metres."""
    from . import rivers

    out = []
    for z in sorted((cache / "modern_works").glob("*.zip")):
        rail = "rails" in z.name
        with zipfile.ZipFile(z) as zf:
            shp = next(n for n in sorted(zf.namelist()) if n.endswith(".shp"))
        for code, line in _lines(f"/vsizip/{z}/{shp}", g, ["mtfcc"]):
            out.append(["rail" if rail else str(code), line])
    unit = rivers.unpack(cache / "rivers_and_lakes")["18"]
    for ftype, name, line in _lines(rivers._find(unit, "NHDFlowline.shp"), g, ["ftype", "gnis_name"]):
        out.append([f"{ftype}|{name or ''}", line])
    out = [[k, np.round(shapely.get_coordinates(q)).astype(int).tolist()] for k, q in out]
    return {"lines": sorted(out)}


def sample(at, size_m, cell, cache: Path) -> bytes:
    """Raw window for choosing and tuning: heights in decimetres, NLCD codes, lines."""
    from .__main__ import _landcover_source

    g = window(at, size_m, cell)
    z = read_dem((cache / "battlefield_elevation").glob("*.tif"), g)
    nlcd = terrain.warp_landcover(_landcover_source(cache), g, read_cell=30.0)
    buf = io.BytesIO()
    np.savez_compressed(buf, z=np.round((z + 100) * 10).astype(np.uint16), nlcd=nlcd, x0=g.x0, y1=g.y1, cell=cell,
                        lines=json.dumps(works(cache, g), separators=(",", ":")))
    return buf.getvalue()


def run(root: Path, cache: Path, mode: str) -> int:
    cfg = config()
    d = root / "data" / "hex" / "battlefields"
    d.mkdir(parents=True, exist_ok=True)
    for layer in ("battlefield_elevation", "modern_works"):  # comes back with the outputs, then moves to pipeline/locks/ by hand
        if not (HERE / "locks" / f"{layer}.json").exists():
            (d / f"lock-{layer}.json").write_text((cache / layer / "manifest.json").read_text(), encoding="utf-8")
    if mode == "scout":
        for k, at in cfg["scout"].items():
            data = sample(at, 12_000, 20.0, cache)
            (d / f"scout-{k}.npz").write_bytes(data)
            print(k, len(data), flush=True)
    if mode == "raw":
        for k, at in cfg["candidates"].items():
            (d / f"raw-{k}.npz").write_bytes(sample(at, SIZE_M + 1200, CELL_M, cache))
    return 0
