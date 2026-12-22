"""Close-up ground tiles (issue #189): what the map draws when the camera is near.

Each tile covers TILE_KM x TILE_KM at CELL_M metres per pixel and is two small WebP images:

  <col>-<row>-s.webp  relief shading, 8-bit grey, lossy (`shade`)
  <col>-<row>-c.webp  ground cover, lossless; pixel value = code * CODE_STEP (`COVER`)

`overview-s.webp` and `overview-c.webp` are the same two layers for the whole map at the
heightmap's own pixel size, for the zoomed-out view.

Tiles line up with the heightmap: column 0, row 0 starts at its north-west corner. Only tiles near
the play area are written. `index.json` lists them. They are for drawing only: hex terrain, regions
and roads never read them. The shoreline is the elevation model's own (it holds open water at
exactly 0 m), which is far finer than the Census outline the hex shares use.

Built by `python3 -m pipeline build --cache DIR --ground` in the pipeline-fetch workflow.
"""

from __future__ import annotations

import io
import json
import math
from pathlib import Path

import numpy as np

from . import grid, lakes, project, terrain

CELL_M = 125.0
PX = 512
TILE_KM = CELL_M * PX / 1000
PAD = 40  # extra pixels all round, so shading runs across tile edges without a seam
NEAR_PLAY_M = 25_000.0
CODE_STEP = 19
COVER = ("sea", "grass", "scrub", "pine", "bare", "marsh", "ice", "lake", "salt", "oak", "mixed", "shoal", "shallow", "off")
C = {n: i for i, n in enumerate(COVER)}


def tile_grid(x0: float, y1: float, col: int, row: int) -> terrain.AnalysisGrid:
    t = CELL_M * PX
    return terrain.AnalysisGrid(x0 + col * t - PAD * CELL_M, y1 - row * t + PAD * CELL_M, CELL_M, PX + 2 * PAD, PX + 2 * PAD)


def read_dem(tiles: dict, g: terrain.AnalysisGrid):
    """(elevation, share of open water) on a tile's grid. `tiles`: path -> projected bounds."""
    import rasterio
    from rasterio.warp import Resampling, reproject

    elev = np.full((g.height, g.width), np.nan, np.float32)
    wet = np.full((g.height, g.width), np.nan, np.float32)
    b = g.bounds
    for path, q in tiles.items():
        if q[0] > b[2] or q[2] < b[0] or q[1] > b[3] or q[3] < b[1]:
            continue
        with rasterio.open(path) as src:
            data = src.read(1).astype(np.float32)
            for out, a, how in ((elev, data, Resampling.cubic), (wet, (data == 0).astype(np.float32), Resampling.bilinear)):
                reproject(a, out, src_transform=src.transform, src_crs=src.crs, dst_transform=g.transform, dst_crs=project.PROJ,
                          dst_nodata=np.nan, init_dest_nodata=False, resampling=how)
    return np.nan_to_num(elev), np.where(np.isnan(wet), 1.0, wet)


def latlon(g):
    """Latitude and longitude of every pixel, blended from the tile's corners and middle (well under a pixel at 64 km)."""
    from pyproj import Transformer

    xs, ys = g.centres()
    x, y = np.meshgrid(xs[[0, len(xs) // 2, -1]], ys[[0, len(ys) // 2, -1]])
    lon, lat = Transformer.from_crs(project.PROJ, "EPSG:4326", always_xy=True).transform(x, y)
    from scipy.ndimage import map_coordinates

    r, c = np.meshgrid(np.linspace(0, 2, g.height), np.linspace(0, 2, g.width), indexing="ij")
    return tuple(map_coordinates(v, [r, c], order=1) for v in (lat, lon))


def shade(elev: np.ndarray, cell: float = CELL_M) -> np.ndarray:
    """Relief shading 0..1 (0.5 = flat): broad light from the north-west, finer light at gentler
    exaggeration, and darker hollows."""
    from scipy.ndimage import gaussian_filter

    def lit(z, k, az=315.0, alt=42.0):
        gy, gx = np.gradient(z, cell)
        a, h = math.radians(az), math.radians(alt)
        n = (-gx * k * math.sin(a) * math.cos(h) + gy * k * math.cos(a) * math.cos(h) + math.sin(h)) / np.sqrt(1 + (gx * k) ** 2 + (gy * k) ** 2)
        return n / math.sin(h) - 1

    e = elev.astype(np.float64)
    broad = lit(gaussian_filter(e, 375.0 / cell), 4.0)
    fine = 0.65 * lit(e, 2.6) + 0.35 * lit(e, 2.6, az=270.0)
    hollow = np.clip((e - gaussian_filter(e, 1125.0 / cell)) / 130.0, -1, 1)
    return np.clip(0.5 + 0.17 * broad + 0.26 * fine + 0.13 * hollow, 0, 1)


def cover(nlcd, wet, lake_cls, vi, playable, oaks) -> np.ndarray:
    """Ground cover code per pixel. Steepness is left to the shading, so forest on a mountain is
    drawn as forest: oak where the land cover says deciduous, pine where evergreen. NLCD water outside the known lakes (rivers, ponds) is drawn as grass until spiral 3."""
    from scipy.ndimage import distance_transform_edt, median_filter

    out = np.full(nlcd.shape, C["grass"], np.uint8)
    for name, codes in (("scrub", (52,)), ("oak", (41,)), ("pine", (42,)), ("mixed", (43,)), ("bare", (31,)), ("marsh", terrain.NLCD_MARSH), ("ice", terrain.NLCD_ICE)):
        out[np.isin(nlcd, codes)] = C[name]
    out[nlcd == 0] = C["scrub"]
    out = median_filter(out, 3)
    out[~playable] = C["off"]  # beyond the play area: drawn neutral
    out[vi] = C["pine"]
    out[(out == C["pine"]) & oaks] = C["oak"]
    out[lake_cls == 1] = C["lake"]
    out[lake_cls == 2] = C["salt"]
    sea = wet > 0.5
    out[sea] = C["sea"]
    if sea.any() and not sea.all():  # paler water by the shore, for drawing only (not real depths)
        d = distance_transform_edt(sea) * CELL_M
        out[sea & (d < 2600)] = C["shallow"]
        out[sea & (d < 900)] = C["shoal"]
    return out


def oak_country(elev, lat, lon) -> np.ndarray:
    """Where evergreen forest in the land cover is drawn as oak. NLCD calls California's live oaks
    evergreen, so its "evergreen" cannot tell them from pines. This is a drawing rule from general
    knowledge, not data: California foothills and valleys below about 700 m, inland of the redwood
    coast. A forest type dataset (USFS or LANDFIRE) would replace it."""
    inland = lon > -123.4 + (40.5 - lat) * 0.62  # east of a line down the coast from Eureka to Monterey
    return (lat < 41.0) & (elev < 700) & (inland | (lat < 36.0))


def lake_raster(recs, nlcd, g):
    """1 fresh, 2 alkaline, 0 none. A modern lake takes the land cover's own shoreline (its water
    pixels within 1.5 km of the mapped outline) where that finds most of the lake."""
    from rasterio.features import rasterize
    from shapely.geometry import box

    out = np.zeros((g.height, g.width), np.uint8)
    frame = box(*g.bounds)

    def mask(geom):
        return rasterize([geom], out_shape=out.shape, transform=g.transform, fill=0, default_value=1, dtype=np.uint8).astype(bool)

    for r in recs:
        near = r["geom"].buffer(1500)
        if not near.intersects(frame):
            continue
        m = mask(r["geom"]) if r["geom"].intersects(frame) else np.zeros(out.shape, bool)
        if r["kind"] == "modern":
            fine = (nlcd == 11) & mask(near)
            if (fine & m).sum() >= 0.6 * m.sum():
                m = fine
        out[m] = 2 if r["class"] == "alkaline" else 1
    return out


def webp(a: np.ndarray, lossless: bool) -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    im = Image.fromarray(a, mode="L").convert("RGB")
    im.save(buf, "WEBP", lossless=lossless, quality=100 if lossless else 78, method=6)
    return buf.getvalue()


def encode(elev, cov) -> tuple[bytes, bytes]:
    cut = slice(PAD, PAD + PX)
    s = np.round(shade(elev)[cut, cut] * 255).astype(np.uint8)
    return webp(s, False), webp((cov[cut, cut] * CODE_STEP).astype(np.uint8), True)


def build(root: Path, dem_paths, landcover, sample=None, log=print) -> dict[Path, bytes]:
    """All tiles, or with `sample` ("col,row;col,row") only raw arrays for tuning the drawing."""
    import rasterio
    from rasterio.warp import transform_bounds
    from shapely.geometry import box

    meta = json.loads((root / "data/hex/heightmap.json").read_text())
    x0, y1 = meta["boundsM"][0], meta["boundsM"][3]
    t = CELL_M * PX
    cols, rows = math.ceil((meta["boundsM"][2] - x0) / t), math.ceil((y1 - meta["boundsM"][1]) / t)
    dem = {}
    for p in sorted(dem_paths):
        with rasterio.open(p) as src:
            dem[p] = transform_bounds(src.crs, project.PROJ, *src.bounds, densify_pts=21)
    layers = grid.load_layers(root, margin_m=0.0)
    play, vi = layers.playable, layers.regions["VI"].buffer(3000).difference(layers.five)
    near = play.buffer(NEAR_PLAY_M)
    recs = lakes.parse((root / "data/hex/lakes.json").read_text(encoding="utf-8"))
    out: dict[Path, bytes] = {}
    d = root / "data" / "hex" / "ground"
    from PIL import Image

    v = np.array(Image.open(root / "data/hex/heightmap.png")).astype(np.float64)
    over_s = shade(np.where(v > 0, v - meta["offsetM"], 0), meta["cellM"])
    over_c = np.where(v > 0, C["off"], C["sea"]).astype(np.uint8)
    f = int(meta["cellM"] // CELL_M)
    n = PX // f
    want = [tuple(map(int, s.split(","))) for s in sample.split(";")] if sample else [
        (c, r) for r in range(rows) for c in range(cols) if near.intersects(box(x0 + c * t, y1 - (r + 1) * t, x0 + (c + 1) * t, y1 - r * t))]
    names = []
    for c, r in want:
        g = tile_grid(x0, y1, c, r)
        elev, wet = read_dem(dem, g)
        nlcd = terrain.warp_landcover(landcover, g, read_cell=60.0)
        cov = cover(nlcd, wet, lake_raster(recs, nlcd, g), terrain.land_mask(vi, g), terrain.land_mask(play, g), oak_country(elev, *latlon(g)))
        if sample:
            buf = io.BytesIO()
            np.savez_compressed(buf, elev=np.round(elev * 2).astype(np.int16), cover=cov, nlcd=nlcd, wet=(wet > 0.5))
            out[d / f"raw-{c}-{r}.npz"] = buf.getvalue()
            continue
        inner = cov[PAD:-PAD, PAD:-PAD]
        part = over_c[r * n:(r + 1) * n, c * n:(c + 1) * n]
        part[:] = inner[f // 2::f, f // 2::f][:part.shape[0], :part.shape[1]]
        fine = shade(elev)[PAD:-PAD, PAD:-PAD].reshape(n, f, n, f).mean(axis=(1, 3))
        over_s[r * n:(r + 1) * n, c * n:(c + 1) * n] = fine[:part.shape[0], :part.shape[1]]
        if (cov[PAD:-PAD, PAD:-PAD] == C["sea"]).all():
            continue
        s, k = encode(elev, cov)
        out[d / f"{c}-{r}-s.webp"], out[d / f"{c}-{r}-c.webp"] = s, k
        names.append([c, r])
    if not sample:
        out[d / "overview-s.webp"] = webp(np.round(over_s * 255).astype(np.uint8), False)
        out[d / "overview-c.webp"] = webp((over_c * CODE_STEP).astype(np.uint8), True)
        out[d / "index.json"] = (json.dumps({
            "format": "rome-ground/1", "projection": project.PROJ, "cellM": CELL_M, "tilePx": PX, "originM": [x0, y1],
            "cols": cols, "rows": rows, "cover": list(COVER), "codeStep": CODE_STEP, "tiles": names}, sort_keys=True, separators=(",", ":")) + "\n").encode()
    log(f"ground: {len(want)} tiles considered, {sum(map(len, out.values())):,} bytes")
    return out
