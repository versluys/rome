"""Resources (issue #216): the source readers on small files in the real formats, the rules, and
the committed outputs."""

import json
import zipfile
from pathlib import Path

import numpy as np
import pytest
import shapely

from pipeline import project, resources, terrain

ROOT = Path(__file__).resolve().parents[2]
HEX = ROOT / "data" / "hex"
COMP = ["comppct_r", "nirrcapcl", "irrcapcl", "rsprod_r", "mukey", "cokey"]


def soil_zip(path, comps, growth, shp=None):
    """A STATSGO2 state archive as NRCS ships it: pipe-delimited text without headers, plus the
    tables that say which column is which."""
    top = "wss_gsmsoil_NV_[2016-10-13]"
    cols = [f"component|{i + 1}|{c}|x" for i, c in enumerate(COMP)]
    cols += [f"coforprod|{i + 1}|{c}|x" for i, c in enumerate(["plantcomname", "fprod_r", "cokey"])]
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(f"{top}/tabular/mstab.txt", '"component"|"component"|"Component"|"about soils"|"comp"\n"coforprod"|"x"|"X"|"y"|"cfprod"\n')
        z.writestr(f"{top}/tabular/mstabcol.txt", "\n".join(cols) + "\n")
        z.writestr(f"{top}/tabular/comp.txt", "\n".join("|".join(map(str, c)) for c in comps) + "\n")
        z.writestr(f"{top}/tabular/cfprod.txt", "\n".join("|".join(map(str, c)) for c in growth) + "\n")
        for p in sorted(shp.glob("*")) if shp else []:
            z.write(p, f"{top}/spatial/{p.name}")


def test_soil_units_take_the_better_class_and_weigh_by_share(tmp_path):
    p = tmp_path / "gsmsoil_NV.zip"
    soil_zip(p, [(60, 6, 1, 800, "11", "a"), (30, 3, "", "", "11", "b"), (10, 8, "", 200, "11", "c")],
             [("Douglas fir", 150, "b"), ("Red alder", 90, "b")])
    with zipfile.ZipFile(p) as z:
        u = resources.soil_units(z)["11"]
    assert u["k"] == pytest.approx([0.6, 0, 0.3, 0])  # irrigated class 1 beats dry class 6
    assert (u["wood"], u["woodPct"]) == (pytest.approx(150), pytest.approx(0.3))  # the best species counts
    assert u["range"] == pytest.approx((60 * 800 + 10 * 200) / 70) and u["rangePct"] == pytest.approx(0.7)


def test_read_soils_joins_polygons_to_units(tmp_path):
    from pyogrio.raw import write

    shp = tmp_path / "shp"
    shp.mkdir()
    write(shp / "gsmsoilmu_a_nv.shp", np.array([shapely.to_wkb(shapely.box(-117, 40, -116, 41))], object),
          [np.array(["NV"], object), np.array(["11"], object)], ["AREASYMBOL", "MUKEY"], geometry_type="Polygon", crs="EPSG:4326")
    soil_zip(tmp_path / "gsmsoil_NV.zip", [(100, 2, "", "", "11", "a")], [], shp)
    geoms, recs = resources.read_soils(tmp_path)
    assert len(geoms) == 1 and recs[0]["k"][1] == 1
    assert geoms[0].contains(shapely.Point(*project.forward(-116.5, 40.5)))


def test_mrds_reader_keeps_large_sites_and_any_tin(tmp_path):
    head = "dep_id,url,site_name,latitude,longitude,country,state,county,commod1,commod2,commod3,prod_size,dev_stat\n"
    rows = ['7,u,Big Lode,40.5,-116.5,United States,Nevada,Eureka,"Gold, Silver",Copper,,L,Past Producer',
            '3,u,Tin Hill,40.6,-116.5,United States,Nevada,Eureka,Tin,,,N,Prospect',
            '4,u,Small Lode,40.5,-116.5,United States,Nevada,Eureka,Gold,,,S,Producer',
            '8,u,Iron Pit,40.5,-116.5,United States,Nevada,Eureka,Iron,,,S,Past Producer',
            '9,u,Iron Show,40.5,-116.5,United States,Nevada,Eureka,Iron,,,N,Occurrence',
            '2,u,Union Copper,40.5,-116.5,United States,Nevada,Eureka,Copper,,,,Past Producer',
            '5,u,Zinc Pit,40.5,-116.5,United States,Nevada,Eureka,Zinc,,,L,Producer',
            '6,u,Off Map,10.0,-116.5,United States,Nevada,Eureka,Gold,,,L,Producer']
    p = tmp_path / "m.zip"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("mrds.csv", head + "\n".join(rows) + "\n")
    land = shapely.box(*project.forward(-118, 39), *project.forward(-115, 42))
    got = resources.read_mrds(p, {"mrds_sizes": ["L", "M"], "mrds_names": "^union"}, land)
    assert [r[0] for r in got] == ["2", "3", "7", "8"]  # by record number
    assert got[2][6] == "gold|silver" and got[2][9] == "copper"


def test_climate_raster_uses_its_scale_and_offset(tmp_path):
    import rasterio
    from rasterio.transform import from_origin

    p = tmp_path / "bio06.tif"
    with rasterio.open(p, "w", driver="GTiff", width=100, height=100, count=1, dtype="uint16", crs="EPSG:4326",
                       transform=from_origin(-120, 42, 0.05, 0.05), nodata=65535) as d:
        d.write(np.full((1, 100, 100), 2700, np.uint16))
        d.scales, d.offsets = (0.1,), (-273.15,)
    x, y = project.forward(-117.5, 39.5)
    v = resources.warp_climate(p, terrain.AnalysisGrid(x - 2000, y + 2000, 500, 8, 8))
    assert np.allclose(v, -3.15, atol=0.01)


def test_floodplain_is_low_gentle_ground_near_the_river():
    g = terrain.AnalysisGrid(0, 20000, 500, 60, 40)
    elev = np.full((40, 60), 10.0)
    elev[:, 40:] = 60.0  # a terrace east of the plain
    river = {"points": [[10000, 20000], [10000, 0]], "flow": [[0, 5000]]}
    cfg = {"rise_m": 6, "slope_deg": 1.0, "reach_km": [[1000, 3], [5000, 8]]}
    f = resources.floodplain(elev, np.ones(elev.shape, bool), g, [river], cfg)
    assert f[20, 20] and f[20, 33] and not f[20, 38] and not f[20, 45]  # by the river, 6.5 km off, 9 km off, terrace
    assert not resources.floodplain(elev, np.ones(elev.shape, bool), g, [{**river, "flow": [[0, 500]]}], cfg).any()
