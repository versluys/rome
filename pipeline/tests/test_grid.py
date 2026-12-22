"""Tests on the built grid. They read us-atlas and sane-topojson from node_modules/
(CI runs `npm ci` first), so they skip with a clear reason if it is missing."""

import json
from pathlib import Path

import pytest

from pipeline import __main__ as cli
from pipeline import grid, hexgrid, output

ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.skipif(
    not (ROOT / grid.US_ATLAS).exists(), reason="node_modules/ missing: run npm ci"
)


@pytest.fixture(scope="module")
def grids():
    return {m: grid.build(ROOT, m) for m in cli.DEFAULT_SIZES}


def _at(g, lat, lon):
    return min(g["hexes"], key=lambda h: (h["lat"] - lat) ** 2 + (h["lon"] - lon) ** 2)


def test_shares_add_up(grids):
    for g in grids.values():
        for h in g["hexes"]:
            assert sum(h["states"].values()) + h["other"] == pytest.approx(h["land"], abs=6e-4)
            assert h["land"] + h["ocean"] == pytest.approx(1.0, abs=1e-9)
            assert all(0 < v <= 1 for v in h["states"].values())
            assert set(h["states"]) <= set(grid.STATE_CODES)


def test_five_state_area_matches_census(grids):
    # Census land plus inland water for the five states is about 517,000 square miles once
    # coastal water (Puget Sound, San Francisco Bay) is left out; total area is about 527,500.
    for m, g in grids.items():
        assert 505_000 < g["meta"]["counts"]["five_state_sq_mi"] < 530_000, m


def test_counts_near_roadmap_estimates(grids):
    estimates = {10: 6075, 15: 2700, 20: 1520, 30: 680, 40: 380}
    for m, g in grids.items():
        c = g["meta"]["counts"]
        assert abs(c["land_majority"] - estimates[m]) / estimates[m] < 0.05, (m, c)


def test_known_places(grids):
    g = grids[30]
    assert _at(g, 38.58, -121.49)["states"] == {"CA": 1.0}  # Sacramento
    assert _at(g, 38.58, -121.49)["coast"] is False
    assert "NV" in _at(g, 39.53, -119.81)["states"]  # Reno
    assert "ID" in _at(g, 43.62, -116.2)["states"]  # Boise
    assert _at(g, 47.61, -122.33)["coast"] is True  # Seattle, on Puget Sound
    assert _at(g, 32.72, -117.16)["coast"] is True  # San Diego
    # No coast east of the Sierra and Cascades: the Canada and Mexico borders are not coast.
    assert all(h["lon"] < -117.0 for h in g["hexes"] if h["coast"])


def test_vancouver_island_region(grids):
    """Issue #179: Vancouver Island south of 49 N is a playable region (VI), also counted in other."""
    for m, g in grids.items():
        vi = [h for h in g["hexes"] if "VI" in h.get("regions", {})]
        assert vi, m
        assert not any(h["states"].get("ID") or "EB" in h["regions"] for h in vi)
        assert all(h["regions"]["VI"] <= h["other"] + 1e-4 for h in vi)
        # Nothing north of the 49th parallel beyond what a border hex straddles.
        assert max(h["lat"] for h in vi) < 49.0 + 0.6 * m / 69.0, m
        # About 2,500 square miles of island south of 49 N (Natural Earth 50m).
        assert 51_000 < g["meta"]["counts"]["region_sq_mi"] < 53_000, m  # the island (about 2,500) and the eastern Basin (about 50,000)
        assert g["meta"]["counts"]["region_land_any"] == sum(bool(h.get("regions")) for h in g["hexes"])
    g = grids[15]
    victoria = _at(g, 48.43, -123.37)
    assert victoria["regions"]["VI"] > 0.2 and victoria["coast"] is True
    assert "VI" in _at(g, 48.85, -124.6)["regions"]  # the island's interior, near Cowichan Lake
    assert not _at(g, 49.6, -125.0).get("regions")  # Courtenay, north of 49 N: not playable
    assert not _at(g, 48.2, -123.0).get("regions")  # the Strait of Juan de Fuca side of Washington


def test_grid_is_connected(grids):
    for g in grids.values():
        keys = {(h["q"], h["r"]) for h in g["hexes"] if h["states"]}
        start = next(iter(keys))
        seen, todo = {start}, [start]
        while todo:
            for n in hexgrid.neighbours(*todo.pop()):
                if n in keys and n not in seen:
                    seen.add(n)
                    todo.append(n)
        # Offshore islands (the Channel Islands, San Juans) may sit apart from the mainland.
        assert len(seen) / len(keys) > 0.98


def test_ids_unique_and_sorted(grids):
    for g in grids.values():
        ids = [h["id"] for h in g["hexes"]]
        assert len(ids) == len(set(ids))
        assert [(h["row"], h["col"]) for h in g["hexes"]] == sorted(
            (h["row"], h["col"]) for h in g["hexes"]
        )


def test_two_runs_identical_and_committed_outputs_current(grids):
    for m, g in grids.items():
        text = output.dumps_grid(g)
        assert output.dumps_grid(grid.build(ROOT, m)) == text
        assert len(text.encode()) < 1_500_000  # 10-mile grid is about 1.1 MB (issue #179)
        committed = cli.grid_path(ROOT, m)
        assert committed.read_text(encoding="utf-8") == text, f"{committed} is stale"
        json.loads(text)


def test_the_eastern_basin(grids):
    """Issue #234 (Eric, Dec 22): the map runs east to the Wasatch crest and the Colorado River."""
    g = grids[10]
    eb = [h for h in g["hexes"] if "EB" in h.get("regions", {})]
    assert 500 < sum(not h["states"] for h in eb) < 620
    assert all(h["regions"]["EB"] >= 0.3 for h in eb if not h["states"])
    for lat, lon in ((40.76, -111.95), (37.69, -113.07), (37.1, -113.57), (36.5, -112.4)):  # Salt Lake, Cedar City, St. George, the North Rim
        assert _at(g, lat, lon)["regions"]["EB"] > 0.9, (lat, lon)
    for lat, lon in ((40.6, -111.0), (39.3, -110.8), (35.6, -112.8), (37.0, -111.0)):  # past the crest, and south of the river
        h = _at(g, lat, lon)  # the nearest hex of the map is well short of the place
        assert abs(h["lat"] - lat) + abs(h["lon"] - lon) > 0.15, (lat, lon)
