import numpy as np
import pytest
from pyproj import Geod
from shapely.geometry import box

from pipeline import project


def test_round_trip_lonlat():
    lon = np.array([-124.7, -117.1, -111.05, -122.33, -116.2, -120.0])
    lat = np.array([42.0, 32.6, 49.0, 47.61, 43.6, 39.0])
    x, y = project.forward(lon, lat)
    lon2, lat2 = project.inverse(x, y)
    assert np.max(np.abs(lon2 - lon)) < 1e-9
    assert np.max(np.abs(lat2 - lat)) < 1e-9


def test_origin_is_grid_centre():
    x, y = project.forward(-118.0, 40.0)
    assert abs(x) < 1e-6 and abs(y) < 1e-6


@pytest.mark.parametrize("lon,lat", [(-124, 32.5), (-118, 40), (-112, 48), (-122, 46)])
def test_equal_area(lon, lat):
    # A one-degree cell has the same area in the projection as on the GRS80 ellipsoid.
    cell = box(lon, lat, lon + 1, lat + 1)
    geod_area = abs(Geod(ellps="GRS80").geometry_area_perimeter(cell)[0])
    assert project.project_geom(cell, densify_deg=0.01).area == pytest.approx(geod_area, rel=1e-4)
