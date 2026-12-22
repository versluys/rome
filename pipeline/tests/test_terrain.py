"""Terrain transforms on small synthetic rasters (no downloads)."""

import io
import json

import numpy as np
import pytest
import rasterio
from PIL import Image
from rasterio.transform import from_origin
from shapely.geometry import box

from pipeline import __main__ as cli
from pipeline import hexgrid, project, terrain

CELL = 250.0


def _tile(path, lon0, lat0, fn, n=240):
    """A 1/10-degree synthetic DEM tile in lon/lat with elevations fn(lon, lat)."""
    step = 0.1 / n
    lons = lon0 + (np.arange(n) + 0.5) * step
    lats = lat0 + 0.1 - (np.arange(n) + 0.5) * step
    lo, la = np.meshgrid(lons, lats)
    data = fn(lo, la).astype(np.float32)
    with rasterio.open(path, "w", driver="GTiff", width=n, height=n, count=1, dtype="float32",
                       crs="EPSG:4326", transform=from_origin(lon0, lat0 + 0.1, step, step)) as d:
        d.write(data, 1)
    return path


def _bounds_m(lon0, lat0, lon1, lat1):
    x0, y0 = project.forward(lon0, lat0)
    x1, y1 = project.forward(lon1, lat1)
    return (min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))


def test_grid_for_snaps_to_cells():
    g = terrain.grid_for((10.0, -260.0, 990.0, 740.0), CELL, 0.0)
    assert (g.x0, g.y1, g.width, g.height) == (0.0, 750.0, 4, 5)


def test_warp_dem_keeps_peak_and_sink(tmp_path):
    # A cone peaking at 4400 m and a pit at -80 m, on two neighbouring tiles.
    peak = lambda lo, la: 4400 - 60000 * np.hypot(lo + 117.95, la - 40.05)  # noqa: E731
    pit = lambda lo, la: np.where(np.hypot(lo + 117.85, la - 40.05) < 0.002, -80.0, 50.0)  # noqa: E731
    tiles = [_tile(tmp_path / "a.tif", -118.0, 40.0, peak), _tile(tmp_path / "b.tif", -117.9, 40.0, pit)]
    g = terrain.grid_for(_bounds_m(-118.0, 40.0, -117.8, 40.1), CELL, 0.0)
    mean, lo, hi = terrain.warp_dem(tiles, g)
    assert np.nanmax(hi) == pytest.approx(4400, abs=30)
    assert np.nanmin(lo) == pytest.approx(-80, abs=1)
    assert np.nanmax(mean) < np.nanmax(hi)  # averaging lowers the peak, max keeps it
    assert np.isfinite(mean).mean() > 0.9


def test_classify_rules():
    n = 60
    flat = np.zeros((n, n), np.float32)
    ramp = np.tile(np.arange(n, dtype=np.float32) * CELL * np.tan(np.radians(20)), (n, 1))
    gentle = np.tile(np.arange(n, dtype=np.float32) * CELL * np.tan(np.radians(4)), (n, 1))
    land = np.ones((n, n), bool)
    none = np.zeros((n, n), np.uint8)
    assert (terrain.classify(flat, none, land, CELL)[0] == terrain.CODE["plains"]).all()
    assert (terrain.classify(ramp, none, land, CELL)[0] == terrain.CODE["mountains"]).all()
    # The relief window is cut short at the raster edge, so check the interior.
    assert (terrain.classify(gentle, none, land, CELL)[0][:, 6:-6] == terrain.CODE["hills"]).all()
    cover = np.full((n, n), 42, np.uint8)
    cover[:10] = 11
    cover[10:20] = 52
    cover[20:30] = 95
    cls = terrain.classify(flat, cover, land, CELL)[0]
    assert (cls[:10] == terrain.CODE["lake"]).all()
    assert (cls[10:20] == terrain.CODE["scrub"]).all()
    assert (cls[20:30] == terrain.CODE["marsh"]).all()
    assert (cls[30:] == terrain.CODE["forest"]).all()
    # Forest on a steep slope reads as mountains; ocean is no class.
    assert (terrain.classify(ramp, cover, land, CELL)[0][30:] == terrain.CODE["mountains"]).all()
    assert (terrain.classify(flat, none, ~land, CELL)[0] == 0).all()


def test_hex_index_matches_scalar():
    g = terrain.AnalysisGrid(-200_000.0, 150_000.0, 5000.0, 80, 60)
    sp = 30 * project.METRES_PER_MILE
    q, r = terrain.hex_index(g, sp)
    xs, ys = g.centres()
    for i in range(0, 60, 7):
        for j in range(0, 80, 9):
            assert (q[i, j], r[i, j]) == hexgrid.from_plane(xs[j], -ys[i], sp)


def _synthetic_analysis():
    # West half: flat plain at 100 m. East half: steep mountains. A lake in the plain.
    g = terrain.AnalysisGrid(-150_000.0, 100_000.0, CELL, 1200, 800)
    xs, ys = g.centres()
    x, _ = np.meshgrid(xs, ys)
    elev = np.where(x < 0, 100.0, 100.0 + (x * np.tan(np.radians(25))) % 1500.0).astype(np.float32)
    cover = np.zeros(elev.shape, np.uint8)
    cover[380:420, 200:240] = 11
    land = np.ones(elev.shape, bool)
    land[:, :40] = False  # a strip of sea on the west edge
    return terrain.pack(g, elev, elev - 5, elev + 5, cover, land)


def _hexes(miles):
    sp = miles * project.METRES_PER_MILE
    out = []
    for q in range(-3, 4):
        for r in range(-3, 4):
            x, y = hexgrid.to_plane(q, r, sp)
            if abs(x) < 120_000 and abs(y) < 80_000:
                poly = hexgrid.polygon_xy(q, r, sp)
                land = poly.intersection(box(-150_000 + 40 * CELL, -100_000, 150_000, 100_000)).area / poly.area
                out.append({"id": f"{q},{r}", "q": q, "r": r, "land": round(land, 4),
                            "states": {"CA": round(land, 4)}})
    return out


def test_hex_terrain_shares_and_stats():
    a = _synthetic_analysis()
    hexes = _hexes(20)
    t = terrain.hex_terrain(a, hexes, 20)
    recs = {r["id"]: r for r in t["records"]}
    assert [r["id"] for r in t["records"]] == [h["id"] for h in hexes]
    for h in hexes:
        r = recs[h["id"]]
        assert sum(r["terrain"].values()) == pytest.approx(h["land"], abs=2e-3)
        assert r["elevMin"] <= r["elevMean"] <= r["elevMax"]
    sp = 20 * project.METRES_PER_MILE
    west = min(hexes, key=lambda h: hexgrid.to_plane(h["q"], h["r"], sp)[0] + abs(hexgrid.to_plane(h["q"], h["r"], sp)[1]))
    east = max(hexes, key=lambda h: hexgrid.to_plane(h["q"], h["r"], sp)[0] - abs(hexgrid.to_plane(h["q"], h["r"], sp)[1]))
    assert recs[west["id"]]["terrain"].get("plains", 0) > 0.6 * west["land"]
    assert recs[east["id"]]["terrain"].get("mountains", 0) > 0.6 * east["land"]
    assert recs[east["id"]]["elevSd"] > 100 and recs[east["id"]]["slopeMean"] > 10


def test_heightmap_and_png_roundtrip():
    a = _synthetic_analysis()
    for k in ("min", "max"):  # open water is exactly 0 m in the elevation model
        a[k] = np.where(a["land"], a[k], 0).astype(np.int16)
    val, meta = terrain.heightmap(a, 2000.0)
    assert val.shape == (meta["height"], meta["width"]) == (100, 150)
    assert (val[:, 0] == 0).all()  # sea strip
    assert int(val[50, 10]) - terrain.HEIGHT_OFFSET_M == 100
    png = terrain.png16(val)
    back = np.array(Image.open(io.BytesIO(png)))
    assert (back == val).all()
    assert terrain.png16(val) == png  # deterministic bytes
    assert meta["boundsM"] == [-150_000.0, -100_000.0, 150_000.0, 100_000.0]


def test_terrain_file_deterministic_and_valid(tmp_path):
    a = _synthetic_analysis()
    path = tmp_path / "a.npz"
    terrain.save(path, a)
    b = terrain.load(path)
    grids = {20: {"hexes": _hexes(20)}}
    f1 = cli.render_terrain(tmp_path, a, grids, 2000.0)
    f2 = cli.render_terrain(tmp_path, b, grids, 2000.0)
    assert f1 == f2
    tp = cli.terrain_path(tmp_path, 20)
    tp.parent.mkdir(parents=True)
    tp.write_bytes(f1[tp])
    assert cli.validate_terrain(tp, grids[20]["hexes"]) == []
    meta = json.loads(f1[tp].decode().splitlines()[0][len('{"meta":'):-len(',"hexes":[')])
    assert meta["format"] == "rome-hex-terrain/1" and meta["landCover"] is False


def test_warp_landcover_from_albers_zip(tmp_path):
    # NLCD ships in its own Albers projection (EPSG:5070), zipped. West half forest, east half water.
    from pyproj import Transformer

    t = Transformer.from_crs("EPSG:4326", "EPSG:5070", always_xy=True)
    x, y = t.transform(-118.0, 40.0)
    n = 400
    data = np.full((n, n), 42, np.uint8)
    data[:, n // 2:] = 11
    tif = tmp_path / "nlcd.img"
    with rasterio.open(tif, "w", driver="HFA", width=n, height=n, count=1, dtype="uint8",
                       crs="EPSG:5070", transform=from_origin(x - 6000, y + 6000, 30, 30), nodata=250) as d:
        d.write(data, 1)
    import zipfile

    z = tmp_path / "lc" / "land_cover" / "nlcd.zip"
    z.parent.mkdir(parents=True)
    with zipfile.ZipFile(z, "w") as zf:
        for p in tmp_path.glob("nlcd.*"):
            zf.write(p, p.name)
    src = cli._landcover_source(tmp_path / "lc")
    assert src.startswith("/vsizip/") and src.endswith("nlcd.img")
    x0, y0 = project.forward(-118.0, 40.0)
    g = terrain.grid_for((x0 - 4000, y0 - 4000, x0 + 4000, y0 + 4000), CELL, 0.0)
    cover = terrain.warp_landcover(src, g)
    w, e = cover[:, :8], cover[:, -8:]
    assert (w == 42).mean() > 0.9 and (e == 11).mean() > 0.9


def test_terrain_by_hand_keeps_mountains_lakes_and_sea():
    c = terrain.CODE
    cls = np.array([[c["plains"], c["hills"], c["mountains"]], [c["lake"], 0, c["scrub"]]], np.uint8)
    mask = np.array([[True, True, True], [True, True, False]])
    out = terrain.terrain_by_hand(cls, [(mask, "forest", ["mountains", "lake"])])
    assert out.tolist() == [[c["forest"], c["forest"], c["mountains"]], [c["lake"], 0, c["scrub"]]]
    assert cls[0, 0] == c["plains"]  # the input is not changed
    assert terrain.terrain_by_hand(cls, None).tolist() == cls.tolist()
