"""Lake transforms on small synthetic grids (no downloads), issue #167."""

import numpy as np
import pytest
from shapely.geometry import box, mapping

from pipeline import lakes, project, terrain

CELL = 250.0


def _bowls():
    """Two bowls 40 km apart on a 120 x 60 km grid centred on 36 N 119.5 W: the west bowl's
    floor is 50 m, the east bowl's 80 m, joined by a valley at 70 m, so a contour at 75 m from
    the west seed leaks into the east bowl unless the box stops it."""
    cx, cy = project.forward(-119.5, 36.0)
    g = terrain.grid_for((cx - 60_000, cy - 30_000, cx + 60_000, cy + 30_000), CELL, 0.0)
    xs, ys = g.centres()
    x, y = np.meshgrid(xs - cx, ys - cy)
    west = 50 + ((x + 20_000) ** 2 + y**2) / 4e6
    east = 80 + ((x - 20_000) ** 2 + y**2) / 4e6
    valley = 70 + (y**2) / 4e6
    elev = np.minimum(np.minimum(west, east), np.maximum(valley, 70)).astype(np.float32)
    land = np.ones(elev.shape, bool)
    return g, terrain.pack(g, elev, elev, elev, np.zeros(elev.shape, np.uint8), land), (cx, cy)


def _lonlat(g, x, y):
    lon, lat = project.inverse(x, y)
    return lat, lon


def test_flood_follows_box_and_seed():
    g, a, (cx, cy) = _bowls()
    elev = a["mean"].astype(np.float32)
    seed_lat, seed_lon = _lonlat(g, cx - 20_000, cy)
    everywhere = np.ones(elev.shape, bool)
    seed = lakes.snap_seed(g, elev, everywhere, seed_lat, seed_lon, 3000)
    assert elev[seed] == elev.min()
    leak = lakes.flood(elev, everywhere, seed, 75.0)
    lat_c, lon_c = _lonlat(g, cx, cy)
    inside = lakes.box_mask(g, [lat_c - 0.3, lon_c - 1.0, lat_c + 0.3, lon_c - 0.05])
    kept = lakes.flood(elev, inside, seed, 75.0)
    assert leak.sum() > kept.sum() > 0
    xs, _ = g.centres()
    assert xs[np.nonzero(kept)[1]].max() < cx  # the box keeps it in the west basin
    assert not lakes.flood(elev, inside, seed, 40.0).any()  # below the floor: dry


def test_calibrate_reaches_target_area():
    g, a, (cx, cy) = _bowls()
    elev = a["mean"].astype(np.float32)
    everywhere = np.ones(elev.shape, bool)
    seed = lakes.snap_seed(g, elev, everywhere, *_lonlat(g, cx - 20_000, cy), 3000)
    lvl = lakes.calibrate(elev, everywhere, [seed], 100.0, CELL, step=0.1)
    area = lakes.flood(elev, everywhere, seed, lvl).sum() * CELL * CELL / 1e6
    for other in (round(lvl - 0.1, 1), round(lvl + 0.1, 1)):  # no neighbouring level is closer
        a2 = lakes.flood(elev, everywhere, seed, other).sum() * CELL * CELL / 1e6
        assert abs(area - 100.0) <= abs(a2 - 100.0)
    # A bowl r^2/4e6 deep: area pi*r^2 = 100 km2 at r = 5.64 km, about 8 m above the floor.
    assert lvl == pytest.approx(50 + 5642**2 / 4e6, abs=0.5)
    # In whole metres (the default, the DEM's precision) the level is a whole metre.
    whole = lakes.calibrate(elev, everywhere, [seed], 100.0, CELL)
    assert whole == round(whole) and abs(whole - lvl) <= 1.0


def test_historic_masks_level_area_and_group(monkeypatch):
    g, a, (cx, cy) = _bowls()
    lat_c, lon_c = _lonlat(g, cx, cy)
    wlat, wlon = _lonlat(g, cx - 20_000, cy)
    elat, elon = _lonlat(g, cx + 20_000, cy)
    cfg = {"seed_snap_m": 3000, "historic": [
        {"id": "w", "name": "West", "seed": [wlat, wlon], "box": [lat_c - 0.3, lon_c - 1, lat_c + 0.3, lon_c - 0.05],
         "method": "level", "level_m": 60.0, "also_report_m": [55.0]},
        {"id": "e1", "name": "East", "seed": [elat, elon], "box": [lat_c - 0.3, lon_c + 0.05, lat_c + 0.3, lon_c + 1],
         "method": "area", "group": "g", "target_km2": 50.0},
        {"id": "e2", "name": "East again", "seed": [elat, elon], "box": [lat_c - 0.3, lon_c + 0.05, lat_c + 0.3, lon_c + 1],
         "method": "area", "group": "g", "target_km2": 50.0},
    ]}
    out = {h["spec"]["id"]: h for h in lakes.historic_masks(a, cfg)}
    assert out["w"]["levelM"] == 60.0 and out["w"]["alsoReport"]["55"] < out["w"]["cellKm2"]
    # Same seed twice: one shared flood reaches the target, and the second lake of the group
    # merges into the first (left out instead of drawn twice).
    assert out["e1"]["cellKm2"] >= 50.0 and "e2" not in out


def test_modern_lakes_clip_floor_and_merge():
    tahoe = box(-120.15, 38.93, -119.93, 39.25)
    pond = box(-118.0, 40.0, -117.99, 40.01)
    far = box(-100.0, 40.0, -99.5, 40.5)
    feats = [{"properties": {"name": n, "featurecla": c}, "geometry": mapping(gm)} for n, c, gm in [
        ("Lake Tahoe", "Lake", tahoe), ("Lake Tahoe", "Lake", box(-120.0, 39.0, -119.95, 39.05)),
        ("Pond", "Reservoir", pond), ("Far", "Lake", far), ("Tulare Lake", "Lake", box(-119.9, 36.0, -119.7, 36.1)),
    ]]
    x0, y0 = project.forward(-124.0, 35.0)
    x1, y1 = project.forward(-114.0, 42.0)
    clip = box(x0, y0, x1, y1)
    out = lakes.modern_lakes(feats, clip, 8.0, skip_names={"Tulare Lake"})
    assert [o["id"] for o in out] == ["lake-tahoe"]
    assert 600 < out[0]["geom"].area / 1e6 < 750  # the 0.22 by 0.32 degree box, about 676 km2


def _records(g):
    m = np.zeros((g.height, g.width), bool)
    m[50:90, 60:120] = True
    m[60:70, 80:90] = False  # an island
    geom = lakes.mask_polygons(m, g, 0.0)
    return [{"id": "x", "name": "X", "kind": "historic", "class": "lake", "areaKm2": round(geom.area / 1e6, 1),
             "source": "test", "geom": geom},
            {"id": "y", "name": None, "kind": "modern", "class": "reservoir", "areaKm2": 1.0,
             "source": "test", "geom": box(g.x0 + 1000, g.y1 - 3000, g.x0 + 3000, g.y1 - 1000)}], m


def test_dumps_parse_and_water_mask_roundtrip():
    g, a, c = _bowls()
    recs, m = _records(g)
    recs = sorted(recs, key=lambda r: (r["kind"], r["id"]))
    text = lakes.dumps_lakes(recs, {"format": "rome-lakes/1"})
    assert text == lakes.dumps_lakes(recs, {"format": "rome-lakes/1"})  # deterministic
    back = lakes.parse(text)
    assert [r["id"] for r in back] == ["x", "y"]
    assert len(back[0]["polygons"][0]) == 2  # outer ring and the island's hole
    assert "name" not in back[1]  # None values are left out
    water = lakes.water_mask(back, g, a["land"])
    assert (water[50:90, 60:120] == m[50:90, 60:120]).all()


def test_validate(tmp_path):
    g, a, c = _bowls()
    recs, _ = _records(g)
    p = tmp_path / "lakes.json"
    p.write_text(lakes.dumps_lakes(sorted(recs, key=lambda r: (r["kind"], r["id"])), {"format": "rome-lakes/1"}))
    assert lakes.validate(p) == []
    p.write_text(lakes.dumps_lakes(recs[::-1], {"format": "rome-lakes/0"}))
    errs = lakes.validate(p)
    assert any("format" in e for e in errs) and any("sorted" in e for e in errs)


def test_classify_uses_water_mask():
    n = 40
    flat = np.zeros((n, n), np.float32)
    cover = np.full((n, n), 11, np.uint8)  # NLCD says water everywhere
    land = np.ones((n, n), bool)
    water = np.zeros((n, n), bool)
    water[:10] = True
    cls = terrain.classify(flat, cover, land, CELL, water=water)[0]
    assert (cls[:10] == terrain.CODE["lake"]).all()
    assert (cls[10:] == terrain.CODE["plains"]).all()  # river or pond outside the polygons


def test_config_and_citations_agree():
    import yaml

    overrides = {o["id"] for o in yaml.safe_load((lakes.HERE / "overrides.yaml").read_text())["overrides"]}
    cfg = lakes.load_config()
    assert {h["override"] for h in cfg["historic"]} <= overrides
    cites = lakes.citations()
    ids = [h["id"] for h in cfg["historic"]]
    assert {"tulare-lake", "tule-lake", "lower-klamath-lake", "owens-lake", "buena-vista-lake", "kern-lake",
            "mono-lake", "walker-lake", "pyramid-lake", "winnemucca-lake", "carson-sink"} <= set(ids)
    over = {o["id"]: o for o in yaml.safe_load((lakes.HERE / "overrides.yaml").read_text())["overrides"]}
    for h in cfg["historic"]:
        key = h.get("level_source") or h.get("area_source")
        assert key in cites, h["id"]
        s, w, n, e = h["box"]
        assert s < h["seed"][0] < n and w < h["seed"][1] < e, h["id"]
        assert h.get("class", "lake") in ("lake", "alkaline"), h["id"]
        assert over[h["override"]]["kind"] == "water_body_restored", h["id"]
        assert over[h["override"]]["confirmed"] is False, h["id"]


def test_pyramid_and_winnemucca_boxes_do_not_overlap():
    """Eric (issue #171): two lakes unless a source shows them joined before 1850."""
    from shapely.geometry import box as sbox

    def region(h):
        b = sbox(h["box"][1], h["box"][0], h["box"][3], h["box"][2])
        for s, w, n, e in h.get("exclude", []):
            b = b.difference(sbox(w, s, e, n))
        return b

    by = {h["id"]: h for h in lakes.load_config()["historic"]}
    assert region(by["pyramid-lake"]).intersection(region(by["winnemucca-lake"])).area < 1e-12



def test_exclude_box_cuts_the_basin():
    g, a, (cx, cy) = _bowls()
    lat_c, lon_c = _lonlat(g, cx, cy)
    wlat, wlon = _lonlat(g, cx - 20_000, cy)
    spec = {"id": "w", "name": "West", "seed": [wlat, wlon], "box": [lat_c - 0.3, lon_c - 1, lat_c + 0.3, lon_c - 0.05],
            "method": "level", "level_m": 60.0}
    full = lakes.historic_masks(a, {"seed_snap_m": 3000, "historic": [spec]})[0]["cellKm2"]
    cut = dict(spec, exclude=[[lat_c - 0.3, lon_c - 1, wlat - 0.01, lon_c - 0.05]])  # south of the seed
    part = lakes.historic_masks(a, {"seed_snap_m": 3000, "historic": [cut]})[0]["cellKm2"]
    assert 0 < part < full
