"""Build the hex grid over the five states and compute each hex's shares.

Shares are fractions of the hex's area (the projection is equal-area, so they are
fractions of real ground):
  states  share inside each of the five states (CA, OR, WA, NV, ID), nonzero only
  other   land outside the five states (other US states, Canada, Mexico)
  land    all land = sum(states) + other
  ocean   1 - land (open sea, straits and bays that the Census coastline leaves out)
  regions share in playable regions outside the five states, nonzero only. This land is
          also counted in `other`, so `other` keeps its meaning. VI is Vancouver Island
          and the Gulf Islands south of 49 N (Eric, Dec 21, issue #179). EB is the eastern
          Basin, west of the Wasatch crest and north of the Colorado (Eric, Dec 22, issue #234).
Lakes inside a state count as land for now; inland water arrives with the hydrography layer.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import box
from shapely.ops import unary_union

from . import hexgrid, project, topo

STATES = {"California": "CA", "Oregon": "OR", "Washington": "WA", "Nevada": "NV", "Idaho": "ID"}
STATE_CODES = sorted(STATES.values())

US_ATLAS = Path("node_modules/us-atlas/states-10m.json")
NATURAL_EARTH = Path("node_modules/sane-topojson/dist/north-america_50m.json")

# Census and Natural Earth draw the Canada and Mexico land borders a little differently.
# Growing the foreign land by this much closes the slivers between them, which would
# otherwise read as "ocean" along the 49th parallel and the Mexican border.
FOREIGN_BUFFER_M = 3000.0
# A five-state hex is coastal when at least this share of it is ocean (about 0.4 square
# miles at 30 miles), so that tiny slivers where the two coastlines disagree do not count.
COAST_MIN_OCEAN = 0.0005
DECIMALS = 4

# Playable regions outside the five states (Eric, Dec 21, issue #179): code -> Natural Earth
# country, lon/lat box, and the easternmost west edge a part may have. VI is the part of
# Vancouver Island (and the Gulf Islands Natural Earth draws) south of the 49th parallel, the
# horizontal Washington and British Columbia border. Natural Earth's 50m Canada also puts a
# sliver of the BC mainland just south of 49 N next to Point Roberts; parts that lie wholly
# east of -123.15 are that sliver and are dropped.
REGIONS = {"VI": {"country": "CAN", "box": (-126.5, 48.0, -123.0, 49.0), "max_west": -123.15},
           # US land from the Nevada and Idaho lines east to a traced ridge and river. `corners` close
           # the outline on the west, inside the five states. A hex that holds none of the five states
           # joins only when at least `min_share` of it is inside, so the edge has no slivers.
           "EB": {"edge": "pipeline/east-edge.json", "corners": [(-115.2, 36.0), (-115.2, 42.2), (-111.05, 42.2)], "min_share": 0.3}}
REGION_CODES = sorted(REGIONS)


@dataclass
class Layers:
    states: dict  # code -> projected geometry
    five: object  # union of the five states
    land: object  # all land near the map
    aoi: object  # area of interest box
    regions: dict  # code -> projected geometry of a playable region outside the five states

    @property
    def playable(self):
        """The five states plus the playable regions."""
        return unary_union([self.five, *self.regions.values()])


def load_layers(root: Path, margin_m: float) -> Layers:
    us = topo.load(root / US_ATLAS)
    states_ll = topo.features(us, "states", lambda g: g["properties"]["name"])
    states = {STATES[n]: project.project_geom(states_ll[n]) for n in STATES}
    five = unary_union([states[c] for c in STATE_CODES])
    minx, miny, maxx, maxy = five.bounds
    aoi = box(minx - margin_m, miny - margin_m, maxx + margin_m, maxy + margin_m)

    # Every US state that can reach the area of interest, plus Canada and Mexico.
    other_us = []
    for name, g in states_ll.items():
        if name in STATES:
            continue
        x0, y0, x1, y1 = g.bounds
        if x1 < -135 or x0 > -100 or y1 < 25 or y0 > 55:
            continue
        other_us.append(project.project_geom(g).intersection(aoi))
    ne = topo.load(root / NATURAL_EARTH)
    countries = topo.features(ne, "countries", lambda g: g.get("id"))
    foreign = [
        project.project_geom(countries[c].intersection(box(-140, 25, -100, 56)))
        .intersection(aoi)
        .buffer(FOREIGN_BUFFER_M)
        for c in ("CAN", "MEX")
    ]
    land = unary_union([five, *other_us, *foreign]).intersection(aoi)
    regions = {code: edge_geom(root, spec, five, aoi) if "edge" in spec else region_geom(countries, spec, five, aoi)
               for code, spec in REGIONS.items()}
    return Layers(states=states, five=five, land=land, aoi=aoi, regions=regions)


def edge_geom(root: Path, spec: dict, five, aoi):
    """A playable region of US land, from the five states out to the line in its edge file."""
    pts = json.loads((root / spec["edge"]).read_text(encoding="utf-8"))["points"] + [list(p) for p in spec["corners"]]
    x, y = project.forward(np.array([p[0] for p in pts]), np.array([p[1] for p in pts]))
    part = shapely.Polygon(np.column_stack([x, y])).buffer(0).difference(five).intersection(aoi)
    return max(getattr(part, "geoms", [part]), key=lambda g: g.area)


def region_geom(countries: dict, spec: dict, five, aoi):
    """A playable region in the projection: the country's land inside the box, with five-state
    land removed. Not grown by FOREIGN_BUFFER_M: that buffer closes slivers along land borders,
    and the region has none, so its share is the island's real area. It stays inside the
    hex's land share, because the land layer holds the grown country."""
    lon0, lat0, lon1, lat1 = spec["box"]
    part = countries[spec["country"]].intersection(box(lon0, lat0, lon1, lat1))
    parts = [g for g in getattr(part, "geoms", [part]) if g.bounds[0] <= spec["max_west"]]
    keep = project.project_geom(unary_union(parts))
    frame = project.project_geom(box(lon0, lat0, lon1, lat1))
    return keep.intersection(frame).intersection(aoi).difference(five)


def _r(v: float) -> float:
    v = round(float(v), DECIMALS)
    return 0.0 if v == 0 else v


def build(root: Path, hex_miles: float, sea_miles: float = 60.0) -> dict:
    """Return {"meta": ..., "hexes": [...]} for one hex size."""
    spacing = hex_miles * project.METRES_PER_MILE
    sea_rings = max(1, math.ceil(sea_miles / hex_miles))
    layers = load_layers(root, margin_m=(sea_rings + 2) * spacing)
    hex_area = hexgrid.area(spacing)

    # Candidate hexes: every hex whose centre falls in the area of interest box.
    minx, miny, maxx, maxy = layers.aoi.bounds
    corners = [(minx, -miny), (minx, -maxy), (maxx, -miny), (maxx, -maxy)]
    ax = [hexgrid.from_plane(x, y, spacing) for x, y in corners]
    qs = range(min(a[0] for a in ax) - 1, max(a[0] for a in ax) + 2)
    rs = range(min(a[1] for a in ax) - 2 - len(qs), max(a[1] for a in ax) + 3 + len(qs))
    keys, polys = [], []
    for q in qs:
        for r in rs:
            x, y = hexgrid.to_plane(q, r, spacing)
            if minx <= x <= maxx and miny <= -y <= maxy:
                keys.append((q, r))
                polys.append(hexgrid.polygon_xy(q, r, spacing))
    polys_arr = np.array(polys, dtype=object)

    def shares(geom) -> np.ndarray:
        shapely.prepare(geom)
        out = np.zeros(len(polys_arr))
        hit = shapely.intersects(geom, polys_arr)
        out[hit] = shapely.area(shapely.intersection(polys_arr[hit], geom)) / hex_area
        return out

    st = {c: shares(layers.states[c]) for c in STATE_CODES}
    rg = {c: shares(layers.regions[c]) for c in REGION_CODES}
    land = shares(layers.land)
    five = sum(st.values())

    info, reg = {}, {}
    for i, k in enumerate(keys):
        s = {c: float(st[c][i]) for c in STATE_CODES}
        info[k] = (s, float(five[i]), float(land[i]))
        reg[k] = {c: min(float(rg[c][i]), float(land[i])) if five[i] > 0 or rg[c][i] >= REGIONS[c].get("min_share", 0) else 0.0
                  for c in REGION_CODES}

    # Playable hexes: any five-state or region land. The sea rings are counted from these.
    in_states = {k for k, v in info.items() if v[1] > 0 or any(_r(x) > 0 for x in reg[k].values())}
    keep = set(in_states)
    # Sea hexes: mostly-water hexes within sea_rings of the five states, so ships have room.
    for k, (_, _f, l) in info.items():
        if k in keep or l > 0.5:
            continue
        if any(True for _ in _near(k, sea_rings, in_states)):
            keep.add(k)

    hexes = []
    for q, r in keep:
        s, f, l = info[(q, r)]
        x, y = hexgrid.to_plane(q, r, spacing)
        lon, lat = project.inverse(x, -y)
        col, row = hexgrid.to_offset(q, r)
        land_r = _r(min(l, 1.0))
        states_r = {c: _r(v) for c, v in s.items() if _r(v) > 0}
        regions_r = {c: _r(v) for c, v in reg[(q, r)].items() if _r(v) > 0}
        ocean_r = _r(1.0 - land_r)
        rec = (
            {
                "id": f"{q},{r}",
                "q": q,
                "r": r,
                "col": col,
                "row": row,
                "lat": _r(lat),
                "lon": _r(lon),
                "states": states_r,
                "land": land_r,
                "other": _r(max(0.0, land_r - sum(states_r.values()))),
                "ocean": ocean_r,
                "coast": bool(states_r or regions_r) and ocean_r >= COAST_MIN_OCEAN,
            }
        )
        if regions_r:
            rec["regions"] = regions_r
        hexes.append(rec)
    hexes.sort(key=lambda h: (h["row"], h["col"]))
    return {"meta": _meta(hex_miles, spacing, sea_rings, hexes), "hexes": hexes}


def _near(k, rings, pool):
    """Yield the hexes of pool within `rings` steps of hex k."""
    q, r = k
    for dq in range(-rings, rings + 1):
        for dr in range(max(-rings, -dq - rings), min(rings, -dq + rings) + 1):
            h = (q + dq, r + dr)
            if h in pool:
                yield h


def counts(hexes: list[dict], hex_miles: float) -> dict:
    land = [h for h in hexes if h["states"]]
    rows = {h["row"] for h in land}
    cols = {h["col"] for h in land}
    five_area_hexes = sum(sum(h["states"].values()) for h in land)
    return {
        "hexes_in_file": len(hexes),
        "land_any": len(land),
        "land_majority": sum(1 for h in land if sum(h["states"].values()) >= 0.5),
        "land_area_equiv": round(five_area_hexes, 1),
        "five_state_sq_mi": round(five_area_hexes * hexgrid.area(hex_miles)),
        "coastal": sum(1 for h in land if h["coast"]),
        "sea": sum(1 for h in hexes if not h["states"] and not h.get("regions")),
        "region_land_any": sum(1 for h in hexes if h.get("regions")),
        "region_sq_mi": round(sum(sum(h.get("regions", {}).values()) for h in hexes) * hexgrid.area(hex_miles)),
        "rows": max(rows) - min(rows) + 1,
        "cols": max(cols) - min(cols) + 1,
    }


def _meta(hex_miles, spacing, sea_rings, hexes) -> dict:
    return {
        "format": "rome-hex-grid/1",
        "hexMiles": hex_miles,
        "orientation": "flat-top",
        "coordinates": "axial q,r; odd-q offset col,row (global, may be negative); row grows southward",
        "projection": project.PROJ,
        "spacingM": _r(spacing),
        "radiusM": _r(hexgrid.radius(spacing)),
        "hexSqMi": _r(hexgrid.area(hex_miles)),
        "origin": "hex 0,0 is centred on 40N 118W",
        "seaRings": sea_rings,
        "shares": "fractions of hex area; land = sum(states) + other; ocean = 1 - land; regions (playable land outside the five states) is part of other",
        "regions": {"VI": "Vancouver Island and the Gulf Islands south of 49 N (British Columbia), playable (Eric, Dec 21)"},
        "sources": ["us-atlas 3.0.1 states-10m", "sane-topojson 4.0.0 north-america_50m"],
        "counts": counts(hexes, hex_miles),
    }
