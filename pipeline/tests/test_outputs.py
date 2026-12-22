"""Sanity checks on the committed terrain files (issue #153 acceptance). They read only
data/hex/, so they need no downloads."""

import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from pipeline import hexgrid, project, terrain

ROOT = Path(__file__).resolve().parents[2]
HEX = ROOT / "data" / "hex"
pytestmark = pytest.mark.skipif(not (HEX / "terrain-30mi.json").exists(), reason="no terrain files")


def _load(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    meta = json.loads(lines[0][len('{"meta":'):-len(',"hexes":[')])
    return meta, [json.loads(line.rstrip(",")) for line in lines[1:-1]]


def _merged(miles):
    _, g = _load(HEX / f"grid-{miles}mi.json")
    _, t = _load(HEX / f"terrain-{miles}mi.json")
    return {a["id"]: {**a, **b} for a, b in zip(g, t)}


def _at(hexes, miles, lat, lon):
    x, y = project.forward(lon, lat)
    q, r = hexgrid.from_plane(x, -y, miles * project.METRES_PER_MILE)
    return hexes[f"{q},{r}"]


@pytest.fixture(scope="module", params=[15, 20, 30, 40])
def sized(request):
    return request.param, _merged(request.param)


def test_meta_and_shares(sized):
    m, hexes = sized
    meta, _ = _load(HEX / f"terrain-{m}mi.json")
    assert meta["format"] == "rome-hex-terrain/1" and meta["classes"] == list(terrain.CLASSES)
    for h in hexes.values():
        assert sum(h["terrain"].values()) == pytest.approx(h["land"], abs=2e-3)
        assert set(h["terrain"]) <= set(terrain.CLASSES)
        if h["land"] > 0.05:
            assert h["elevMin"] <= h["elevMean"] <= h["elevMax"]


def test_whitney_and_death_valley(sized):
    m, hexes = sized
    assert 4300 <= _at(hexes, m, 36.5785, -118.2923)["elevMax"] <= 4500  # Mount Whitney, 4,421 m
    assert _at(hexes, m, 36.2299, -116.7670)["elevMin"] <= 0  # Badwater Basin, -86 m


def test_central_valley_is_plains(sized):
    m, hexes = sized
    for lat, lon in [(36.74, -119.79), (38.58, -121.49), (36.2, -119.35), (39.15, -121.95)]:
        h = _at(hexes, m, lat, lon)  # Fresno, Sacramento, Tulare Lake bed, Colusa
        assert h["terrain"].get("plains", 0) > 0.5 * h["land"], (m, h["id"], h["terrain"])


@pytest.mark.parametrize("m", [15, 20, 30])
def test_crest_hexes_are_mountains(m):
    hexes = _merged(m)
    crests = [
        (36.5785, -118.2923),  # Mount Whitney, southern Sierra crest
        (37.10, -118.60),  # Sierra crest near Bishop Pass
        (37.91, -119.26),  # Tioga Pass, central Sierra crest
        (46.85, -121.76),  # Mount Rainier, Washington Cascades
        (48.11, -121.11),  # Glacier Peak, North Cascades
    ]
    for lat, lon in crests:
        h = _at(hexes, m, lat, lon)
        assert h["terrain"].get("mountains", 0) > 0.5 * h["land"], (m, lat, lon, h["terrain"])


def test_heightmap_matches_sidecar():
    meta = json.loads((HEX / "heightmap.json").read_text())
    img = np.array(Image.open(HEX / "heightmap.png"))
    assert img.dtype == np.uint16 and img.shape == (meta["height"], meta["width"])
    land = img[img > 0].astype(int) - meta["offsetM"]
    assert land.min() == meta["elevMinM"] and land.max() == meta["elevMaxM"]
    assert (HEX / "heightmap.png").stat().st_size < 16_000_000  # 500 m pixels (#189)


@pytest.mark.parametrize("m", [15, 20, 30])
def test_mount_hood_mountains_lead(m):
    # The Oregon Cascades are forested and gentler at 250 m cells, so mountains only lead
    # here (about 0.47 at 20 miles, 0.57 at 30) instead of holding a majority. Asked of Eric in #153.
    t = _at(_merged(m), m, 45.37, -121.70)["terrain"]
    assert max(t, key=t.get) == "mountains", t


# ---- issue #167: lakes and impassable hexes (committed outputs)

needs_lakes = pytest.mark.skipif(not (HEX / "lakes.json").exists(), reason="no lakes.json yet")


@needs_lakes
def test_tulare_hexes_mostly_lake_at_15_miles():
    hexes = _merged(15)
    for lat, lon in [(36.05, -119.75), (36.00, -119.90)]:  # Tulare Lake bed
        h = _at(hexes, 15, lat, lon)
        assert h["terrain"].get("lake", 0) > 0.5 * h["land"], (h["id"], h["terrain"])


@needs_lakes
def test_lakes_file_has_tahoe_and_the_restored_lakes():
    from shapely.geometry import Point

    from pipeline import lakes

    meta, recs = lakes.read_file(HEX / "lakes.json")
    assert meta["format"] == "rome-lakes/1"
    assert (HEX / "lakes.json").stat().st_size < 1_000_000
    by = {r["id"]: r for r in lakes.parse((HEX / "lakes.json").read_text())}
    tahoe = by["lake-tahoe"]
    assert tahoe["kind"] == "modern" and 400 < tahoe["areaKm2"] < 600  # 496 km2
    assert tahoe["geom"].contains(Point(*project.forward(-120.04, 39.09)))
    for i in ("tulare-lake", "tule-lake", "lower-klamath-lake", "owens-lake", "buena-vista-lake", "kern-lake"):
        assert by[i]["kind"] == "historic" and by[i]["source"] and by[i]["areaKm2"] > 5, i
    assert abs(by["owens-lake"]["areaKm2"] - 287.7) < 0.15 * 287.7  # 1872 area, Bacon et al. 2018


@needs_lakes
@pytest.mark.parametrize("m", [15, 20, 30, 40])
def test_impassable_flag_and_passes(m):
    hexes = _merged(m)
    assert all(isinstance(h["impassable"], bool) for h in hexes.values())
    donner = _at(hexes, m, 39.32, -120.33)
    assert donner["impassable"] is False and "Donner" in donner["passes"]


@needs_lakes
def test_sierra_crest_near_whitney_impassable_at_15_miles():
    assert _at(_merged(15), 15, 36.5785, -118.2923)["impassable"] is True
