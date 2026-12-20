import math

import pytest

from pipeline import hexgrid

SPACING = 30 * 1609.344


def test_neighbours_are_one_spacing_apart():
    for q, r in [(0, 0), (3, -2), (-5, 7), (1, 1)]:
        cx, cy = hexgrid.to_plane(q, r, SPACING)
        for nq, nr in hexgrid.neighbours(q, r):
            nx, ny = hexgrid.to_plane(nq, nr, SPACING)
            assert math.hypot(nx - cx, ny - cy) == pytest.approx(SPACING, rel=1e-12)
            assert hexgrid.distance((q, r), (nq, nr)) == 1


def test_adjacency_is_symmetric():
    for q in range(-3, 4):
        for r in range(-3, 4):
            for n in hexgrid.neighbours(q, r):
                assert (q, r) in hexgrid.neighbours(*n)


def test_flat_top_columns_run_north_south():
    # Flat-top: the neighbour at (0, +1) is straight south, one spacing away.
    x0, y0 = hexgrid.to_plane(4, -1, SPACING)
    x1, y1 = hexgrid.to_plane(4, 0, SPACING)
    assert x1 == pytest.approx(x0) and y1 - y0 == pytest.approx(SPACING)


def test_plane_round_trip_and_containment():
    for q in range(-6, 7):
        for r in range(-6, 7):
            x, y = hexgrid.to_plane(q, r, SPACING)
            assert hexgrid.from_plane(x, y, SPACING) == (q, r)
            # Points just inside each corner still belong to this hex.
            for cx, cy in hexgrid.corners(q, r, SPACING):
                px, py = x + 0.98 * (cx - x), y + 0.98 * (cy - y)
                assert hexgrid.from_plane(px, py, SPACING) == (q, r)


def test_offset_round_trip():
    for q in range(-5, 6):
        for r in range(-5, 6):
            assert hexgrid.from_offset(*hexgrid.to_offset(q, r)) == (q, r)


def test_hex_polygon_area():
    poly = hexgrid.polygon_xy(2, -3, SPACING)
    assert poly.area == pytest.approx(hexgrid.area(SPACING), rel=1e-12)
    assert hexgrid.area(30) == pytest.approx(779.42, abs=0.01)  # square miles at 30 miles
