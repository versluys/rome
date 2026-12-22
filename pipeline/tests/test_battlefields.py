"""Battlefields and battle tags (issue #218): the transforms on made-up ground, and the committed files."""

import json
from pathlib import Path

import numpy as np
import pytest
import shapely
from PIL import Image

from pipeline import battlefields as bf
from pipeline import project, terrain

ROOT = Path(__file__).resolve().parents[2]
HEX = ROOT / "data" / "hex"
C = bf.C


def grid(n=200, at=(35.4, -119.0)):
    return bf.window(at, n * 10, 10.0)


def ramp(g):
    """A plane that rises 2 m in 100 m toward the east."""
    return np.tile(np.arange(g.width) * 0.2 + 100, (g.height, 1))


def test_inpaint_restores_a_plane():
    g = grid()
    z = ramp(g)
    hole = np.zeros(z.shape, bool)
    hole[50:80, 90:110] = True
    assert np.allclose(bf.inpaint(np.where(hole, 500.0, z), hole), z, atol=1e-6)


def test_a_freeway_bank_goes_and_a_natural_bluff_stays():
    g = grid()
    z = ramp(g)
    z[:, 150:] += 30  # a bluff
    natural = z.copy()
    z[:, 48:52] += 9  # a bank under a freeway
    x = g.x0 + 500
    out, cov = bf.restore(z, np.full(z.shape, 71, np.uint8), [["S1100", [[x, g.bounds[1]], [x, g.y1]]]], g, {}, [])
    assert np.abs(out - natural)[:, :140].max() < 0.5
    assert np.array_equal(out[:, 140:], natural[:, 140:])
    assert (cov == C["grass"]).all()


def test_streets_are_smoothed_and_towns_take_the_cover_round_them():
    g = grid()
    z = ramp(g) + np.where(np.arange(200) % 12 < 2, 2.0, 0.0)  # street kerbs every 120 m
    nlcd = np.full(z.shape, 52, np.uint8)
    nlcd[40:160, 40:160] = 23
    out, cov = bf.restore(z, nlcd, [], g, {}, [])
    inner = (slice(80, 120), slice(80, 120))
    assert np.std((out - ramp(g))[inner]) < 0.1 < np.std((z - ramp(g))[inner])
    assert (cov[inner] == C["grass"]).all() and cov[5, 5] == C["scrub"]  # the flat floor is grassland
    steep = np.tile(np.arange(200) * 2.0, (200, 1))
    assert (bf.restore(steep, nlcd, [], g, {}, [])[1][inner] == C["scrub"]).all()  # a built hillside takes its neighbours' cover


def test_a_river_is_wet_dry_or_drained_as_told():
    g = grid()
    z = np.full((200, 200), 20.0)
    z[103:108] = 15.0  # the bed, 50 m south of where the line is drawn
    line = [[g.x0 + 5, g.y1 - 1000], [g.bounds[2] - 5, g.y1 - 1000]]
    crops = np.full(z.shape, 82, np.uint8)
    out, cov = bf.restore(z, crops, [["StreamRiver|Test River", line]], g, {"water": {"Test River": 40}}, [])
    rows = np.flatnonzero((cov == C["water"])[:, 100])
    assert 102 <= rows.min() and rows.max() <= 108 and out[105, 100] == pytest.approx(15, abs=0.2)
    assert cov[95, 100] == C["oak"] and cov[20, 100] == C["grass"]
    _, dry = bf.restore(z, crops, [["StreamRiver|Test River", line]], g, {"wash": {"Test River": 40}}, [])
    assert dry[100, 100] == C["bare"] and not (dry == C["water"]).any()
    low = z.copy()
    low[:60] = 10.0
    _, wet = bf.restore(low, crops, [], g, {"marsh_below_m": 14}, [])
    assert wet[20, 100] == C["marsh"] and wet[150, 100] == C["grass"]


def test_a_stock_pond_goes_and_a_real_marsh_stays():
    g = grid()
    nlcd = np.full((200, 200), 71, np.uint8)
    nlcd[20:30, 20:30], nlcd[100:140, 100:140] = 95, 95
    _, cov = bf.restore(ramp(g), nlcd, [], g, {}, [])
    assert cov[25, 25] == C["grass"] and cov[120, 120] == C["marsh"]


def test_restore_gives_the_same_bytes_twice():
    g = grid()
    z = ramp(g) + np.random.default_rng(1).random((200, 200))
    nlcd = np.random.default_rng(2).choice([22, 52, 71, 82, 42], (200, 200)).astype(np.uint8)
    lines = [["S1400", [[g.x0, g.y1 - 300], [g.bounds[2], g.y1 - 900]]], ["StreamRiver|R", [[g.x0, g.y1 - 1200], [g.bounds[2], g.y1 - 1100]]]]
    a, b = (bf.restore(z.copy(), nlcd.copy(), lines, g, {"water": {"R": 30}}, []) for _ in range(2))
    assert a[0].tobytes() == b[0].tobytes() and a[1].tobytes() == b[1].tobytes()


def test_box_faces_the_bearing():
    g = grid()
    box = {"x": 0, "y": 0, "sizeM": 1000, "facing": 90}
    r = bf.box_report(ramp(g), np.zeros((200, 200), np.uint8), g, box)
    assert r["armyM"][1] > r["armyM"][0]  # the second side stands east, uphill
    assert r["slopeMean"] == pytest.approx(np.degrees(np.arctan(0.02)), abs=0.06) and r["armyWet"] == [0, 0]


def test_river_width_and_dem_window(tmp_path):
    assert bf.river_width(9436) == pytest.approx(117.7, abs=0.5)
    import rasterio
    from rasterio.transform import from_origin

    lon, lat = np.meshgrid(-119.05 + (np.arange(1200) + 0.5) / 10800, 35.45 - (np.arange(1200) + 0.5) / 10800)
    x, y = project.forward(lon, lat)
    p = tmp_path / "t.tif"
    with rasterio.open(p, "w", driver="GTiff", height=1200, width=1200, count=1, dtype="float32", crs="EPSG:4269",
                       transform=from_origin(-119.05, 35.45, 1 / 10800, 1 / 10800), nodata=-999999) as d:
        d.write((x / 100).astype("f4"), 1)
    g = grid()
    z = bf.read_dem([p], g)
    assert np.allclose(z, np.tile(g.centres()[0] / 100, (200, 1)), atol=0.02)


def test_tag_rules():
    g = {"land": 1.0, "ocean": 0.0, "coast": False, "states": {"OR": 1.0}, "lat": 44.0, "lon": -120.0}
    t = {"slopeMean": 1.0, "elevMean": 300, "terrain": {}}
    assert bf.tag(g, t, {"grass": 1.0}, False) == ["open-plain"]
    assert bf.tag(g, {**t, "slopeMean": 9, "passes": ["X"]}, {"pine": 0.6}, True) == ["mountain-pass", "river-crossing", "pine-forest"]
    hill = {**t, "slopeMean": 4}
    foothill = {**g, "states": {"CA": 1.0}, "lat": 37.5, "lon": -120.2}
    assert bf.tag(foothill, hill, {"oak": 0.2, "grass": 0.8}, False) == ["oak-savanna", "rolling-hills"]
    assert bf.tag(foothill, hill, {"mixed": 0.1}, True) == ["river-crossing", "oak-savanna", "rolling-hills"]
    assert bf.tag(foothill, {**t, "slopeMean": 9}, {"oak": 0.6}, False) == ["steep-hills", "oak-savanna"]  # steep ground stays steep first
    assert bf.tag(foothill, hill, {"oak": 0.1, "pine": 0.6}, False) == ["pine-forest", "rolling-hills", "oak-savanna"]
    assert bf.tag(g, hill, {"oak": 0.4}, False) == ["rolling-hills", "pine-forest"]  # Oregon's broadleaf forest is not California oak
    assert bf.tag({"land": 0.6, "ocean": 0.4, "coast": True, "states": {"CA": 1.0}, "lat": 34.0, "lon": -119.0}, t, {"scrub": 0.7}, False) == ["desert-scrub", "coast", "open-plain"]


# ---- the committed files


def index():
    return json.loads((HEX / "battlefields" / "index.json").read_text())


def test_committed_fields():
    f, cfg = index(), bf.config()["fields"]
    assert f["meta"]["format"] == "rome-battlefields/1" and f["meta"]["cover"] == list(bf.COVER)
    assert [r["id"] for r in f["fields"]] == list(cfg)
    enter = {h["id"] for h in json.loads((HEX / "battle-tags-10mi.json").read_text())["hexes"]}
    names = {"index.json"}
    for r in f["fields"]:
        assert r["hex"] in enter and r["hex"] == ",".join(map(str, bf_hex(r["xy"])))
        assert r["box"] == cfg[r["id"]]["box"] and r["why"] == " ".join(cfg[r["id"]]["why"].split())
        half = r["sizeM"] / 2 - r["box"]["sizeM"] / 2 * np.sqrt(2) * max(np.abs(np.cos(np.radians(r["box"]["facing"] % 90 - 45))), 0)
        assert max(abs(r["box"]["x"]), abs(r["box"]["y"])) <= half + 1  # the turned box lies inside the field
        z = np.asarray(Image.open(HEX / "battlefields" / r["height"])).astype(float) * r["heightStepM"] + r["elevMinM"]
        code = np.asarray(Image.open(HEX / "battlefields" / r["coverMap"]))
        names |= {r["height"], r["coverMap"]}
        assert z.shape == code.shape == (400, 400) and z.max() == pytest.approx(r["elevMaxM"], abs=0.03)
        assert set(np.unique(code)) <= {i * f["meta"]["codeStep"] for i in range(len(bf.COVER))}
        g = terrain.AnalysisGrid(r["xy"][0] - 2000, r["xy"][1] + 2000, 10.0, 400, 400)
        got, want = bf.box_report(z, code // f["meta"]["codeStep"], g, r["box"]), f["meta"]["boxes"][r["id"]]
        assert got["slopeMean"] == pytest.approx(want["slopeMean"], abs=0.2)
        assert max(got["armyWet"]) < 0.02 and max(got["armySlope"]) < 8  # both armies stand on dry ground they can form on
        if r["area"] == "yuba":
            assert r["draft"] is True
    assert {p.name for p in (HEX / "battlefields").iterdir()} == names  # no raw windows left behind
    assert sum(p.stat().st_size for p in (HEX / "battlefields").iterdir()) < 4_000_000


def bf_hex(xy):
    from pipeline import hexgrid

    return hexgrid.from_plane(xy[0], -xy[1], bf.HEX_MILES * project.METRES_PER_MILE)


def test_committed_tags_match_a_rebuild():
    (path, data), = bf.build_tags(ROOT).items()
    assert path.read_bytes() == data
    f = json.loads(data)
    known = set(bf.TAG_RULES) - {"order"}
    assert all(1 <= len(h["maps"]) <= 3 and set(h["maps"]) <= known and len(set(h["maps"])) == len(h["maps"]) for h in f["hexes"])
    assert {h["field"] for h in f["hexes"] if "field" in h} == {r["id"] for r in index()["fields"]}


def test_no_canal_or_road_kind_counts_as_water():
    g = grid()
    q = shapely.LineString([[g.x0, g.y1 - 500], [g.bounds[2], g.y1 - 500]])
    lines = [["CanalDitch|Big Canal", shapely.get_coordinates(q).tolist()]]
    assert bf.water_lines(lines, ramp(g), g, [], {"Big Canal": 30}) == []
