"""The map projection: an Albers equal-area conic fitted to the five western states.

Equal area means every hex covers the same real ground area, so a share of a hex is a
share of real land, and resource output per hex is comparable from San Diego to Spokane.
"""

from __future__ import annotations

import numpy as np
import shapely
from pyproj import Transformer

# Standard parallels at 34 N and 46 N sit about one sixth in from each end of the map's
# latitude span (32.5 N to 49 N), the usual rule for keeping Albers shape error small.
# The centre (40 N, 118 W) is near the middle of the five states and is the hex grid origin.
PROJ = (
    "+proj=aea +lat_0=40 +lon_0=-118 +lat_1=34 +lat_2=46 "
    "+x_0=0 +y_0=0 +ellps=GRS80 +towgs84=0,0,0 +units=m +no_defs"
)
LONLAT = "+proj=longlat +ellps=GRS80 +towgs84=0,0,0 +no_defs"

METRES_PER_MILE = 1609.344

_fwd = Transformer.from_crs(LONLAT, PROJ, always_xy=True)
_inv = Transformer.from_crs(PROJ, LONLAT, always_xy=True)


def forward(lon, lat):
    """Longitude/latitude in degrees to projected (x east, y north) metres."""
    return _fwd.transform(lon, lat)


def inverse(x, y):
    """Projected metres back to longitude/latitude in degrees."""
    return _inv.transform(x, y)


def project_geom(geom, densify_deg: float = 0.05):
    """Project a lon/lat geometry. Long straight edges (the 42nd and 49th parallel borders,
    the California-Nevada diagonal) are split every densify_deg degrees first, because a
    straight line in degrees is a curve in the projection."""
    geom = shapely.segmentize(geom, densify_deg)

    def f(coords: np.ndarray) -> np.ndarray:
        x, y = _fwd.transform(coords[:, 0], coords[:, 1])
        return np.column_stack([x, y])

    out = shapely.transform(geom, f)
    return out if out.is_valid else out.buffer(0)
