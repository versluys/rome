"""Flat-top hex math in axial coordinates (q, r).

Conventions follow Red Blob Games' hex guide (redblobgames.com/grids/hexagons), the
de facto reference: flat-top hexes, axial (q, r), "odd-q" offset columns. The hex plane
uses screen orientation: x grows east, y grows SOUTH (y = -northing), so row numbers
grow from north to south as on a screen.

`spacing` is the centre-to-centre distance between neighbours, the "hex size" in miles
that ROADMAP.md talks about. The circumradius (centre to corner) is spacing / sqrt(3).
"""

from __future__ import annotations

import math

from shapely.geometry import Polygon

SQRT3 = math.sqrt(3.0)

# Axial neighbour offsets, clockwise from east-south-east in screen orientation.
NEIGHBOURS = ((1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1))


def radius(spacing: float) -> float:
    return spacing / SQRT3


def area(spacing: float) -> float:
    """Area of one hex: (sqrt(3) / 2) * spacing^2."""
    return SQRT3 / 2.0 * spacing * spacing


def to_plane(q: int, r: int, spacing: float) -> tuple[float, float]:
    """Axial (q, r) to plane (x east, y south)."""
    s = radius(spacing)
    return s * 1.5 * q, s * SQRT3 * (r + q / 2.0)


def from_plane(x: float, y: float, spacing: float) -> tuple[int, int]:
    """Plane point to the axial hex that contains it (cube rounding)."""
    s = radius(spacing)
    qf = (2.0 / 3.0 * x) / s
    rf = (-1.0 / 3.0 * x + SQRT3 / 3.0 * y) / s
    return cube_round(qf, rf)


def cube_round(qf: float, rf: float) -> tuple[int, int]:
    sf = -qf - rf
    q, r, s = round(qf), round(rf), round(sf)
    dq, dr, ds = abs(q - qf), abs(r - rf), abs(s - sf)
    if dq > dr and dq > ds:
        q = -r - s
    elif dr > ds:
        r = -q - s
    return int(q), int(r)


def neighbours(q: int, r: int) -> list[tuple[int, int]]:
    return [(q + dq, r + dr) for dq, dr in NEIGHBOURS]


def distance(a: tuple[int, int], b: tuple[int, int]) -> int:
    dq, dr = a[0] - b[0], a[1] - b[1]
    return (abs(dq) + abs(dr) + abs(dq + dr)) // 2


def to_offset(q: int, r: int) -> tuple[int, int]:
    """Axial to odd-q offset (col, row): odd columns sit half a hex lower (further south)."""
    return q, r + (q - (q & 1)) // 2


def from_offset(col: int, row: int) -> tuple[int, int]:
    return col, row - (col - (col & 1)) // 2


def corners(q: int, r: int, spacing: float) -> list[tuple[float, float]]:
    cx, cy = to_plane(q, r, spacing)
    s = radius(spacing)
    return [
        (cx + s * math.cos(math.radians(60 * i)), cy + s * math.sin(math.radians(60 * i)))
        for i in range(6)
    ]


def polygon_xy(q: int, r: int, spacing: float) -> Polygon:
    """The hex as a polygon in projected metres (x east, y NORTH), ready to intersect."""
    return Polygon([(x, -y) for x, y in corners(q, r, spacing)])
