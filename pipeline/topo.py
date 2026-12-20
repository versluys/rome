"""Decode TopoJSON (the format us-atlas and sane-topojson ship) into shapely geometries.

TopoJSON stores each shared border once as an "arc", quantized to integers and delta
encoded. A polygon ring is a list of arc indices; a negative index ~i means arc i reversed.
"""

from __future__ import annotations

import json
from pathlib import Path

from shapely.geometry import MultiPolygon, Polygon
from shapely.ops import unary_union


def load(path: Path) -> dict:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _decode_arcs(topo: dict) -> list[list[tuple[float, float]]]:
    t = topo.get("transform")
    out = []
    for arc in topo["arcs"]:
        if t:
            (sx, sy), (tx, ty) = t["scale"], t["translate"]
            x = y = 0
            pts = []
            for dx, dy in arc:
                x += dx
                y += dy
                pts.append((x * sx + tx, y * sy + ty))
        else:
            pts = [tuple(p[:2]) for p in arc]
        out.append(pts)
    return out


def _ring(arcs: list, idxs: list[int]) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in idxs:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        pts.extend(a if not pts else a[1:])
    return pts


def _polygon(arcs: list, rings: list[list[int]]) -> Polygon:
    shell, *holes = (_ring(arcs, r) for r in rings)
    return Polygon(shell, holes)


def geometry(topo: dict, geom: dict, arcs: list | None = None):
    """Return a shapely (Multi)Polygon for one TopoJSON geometry object."""
    arcs = arcs if arcs is not None else _decode_arcs(topo)
    if geom["type"] == "Polygon":
        g = _polygon(arcs, geom["arcs"])
    elif geom["type"] == "MultiPolygon":
        g = MultiPolygon([_polygon(arcs, p) for p in geom["arcs"]])
    else:
        raise ValueError(f"unsupported geometry type {geom['type']}")
    # Quantized, simplified rings can self-touch; buffer(0) repairs them without moving edges.
    return g if g.is_valid else g.buffer(0)


def features(topo: dict, obj: str, key) -> dict:
    """Map key(geometry) -> shapely geometry for every polygon in a TopoJSON object."""
    arcs = _decode_arcs(topo)
    out: dict = {}
    for g in topo["objects"][obj]["geometries"]:
        if g.get("type") not in ("Polygon", "MultiPolygon"):
            continue
        k = key(g)
        geom = geometry(topo, g, arcs)
        out[k] = unary_union([out[k], geom]) if k in out else geom
    return out
