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


def test_curve_yield_and_scale_rules():
    cfg = resources.config()
    n = 4  # best wheat land, the same soil in a desert, the same desert on a floodplain, steep forest
    z = np.zeros(n)
    col = {c: z.copy() for c in resources.COLUMNS[1:]}
    col["k1"], col["f1"] = np.array([1, 1, 1, 0.0]), np.array([0, 0, 1.0, 0])
    col["rain"], col["gdd5"] = np.array([800, 100, 100, 2500.0]), np.full(n, 2500.0)
    col["graze"], col["forest"] = np.array([1, 1, 1, 0.0]), np.array([0, 0, 0, 1.0])
    raw = resources.raw_yields(col, np.ones(n), cfg)
    y = resources.scale(raw)
    assert y["grain"].tolist() == [100, 0, round(100 * cfg["grain"]["flood_water"]), 0]
    assert y["timber"].tolist() == [0, 0, 0, 100]
    assert y["cattle"][1] < y["cattle"][2] and y["cattle"][3] == 0  # wet meadow beats dry scrub
    dry = resources.raw_yields(col, np.zeros(n), cfg)["cattle"]
    assert np.allclose(dry[:3], raw["cattle"][:3] * cfg["cattle"]["water"][0][1])  # far from water


def _site(i, ore, x_km, size="", status="Past Producer", name=None):
    lon, lat = project.inverse(x_km * 1000.0, 0.0)
    return [str(i), name or f"Mine {i}", float(lat), float(lon), "NV", "Nye", ore, size, status, ""]


def test_minor_ore_rule_keeps_distance_and_skips_what_nobody_could_work():
    cfg = {"major": [{"id": "big", "name": "Big", "ore": "gold", "mrds": 1}], "hand_minor": [], "names": {4: "Tidy"},
           "not_workable": {"too fine": "pit"},
           "minor": {"apart_km": 60, "district_km": 20, "size_worth": {"L": 3, "M": 1, "other": 0.2}, "most": {"gold": 2, "tin": 5}}}
    sites = [_site(1, "gold", 0, "L"), _site(2, "gold", 30, "L"), _site(3, "gold", 100, "S"), _site(4, "gold", 200, "M"),
             _site(5, "gold", 300, "L", name="Deep Pit"), _site(6, "gold", 400, "M"), _site(7, "gold", 410, "M"), _site(8, "tin", 500, status="Occurrence")]
    got = resources.pick_ores(sites, cfg, lambda xy: "0,0")
    assert [(o["name"], o["size"]) for o in got] == [("Big", "major"), ("Mine 6", "minor"), ("Tidy", "minor")]
    assert got[2]["source"] == "USGS MRDS 4 (Mine 4)"
    with pytest.raises(SystemExit):  # a site off the map is an error, not a silent drop
        resources.pick_ores(sites, cfg, lambda xy: None)


def test_a_rule_can_bar_one_ore_and_an_override_a_whole_region():
    cfg = {"major": [], "hand_minor": [], "names": {}, "not_workable": {"underground": {"ore": "tin", "names": "deep hill"}},
           "minor": {"apart_km": 60, "district_km": 20, "size_worth": {"other": 0.2}, "most": {"gold": 9, "tin": 9}}}
    sites = [_site(1, "tin", 0, name="Deep Hill Mine"), _site(2, "gold", 0, name="Deep Hill Mine"), _site(3, "tin", 100), _site(4, "tin", 200)]
    pick = lambda **k: [int(o["source"].split()[2]) for o in resources.pick_ores(sites, cfg, lambda xy: "a" if xy[0] < 150000 else "b", **k)]  # noqa: E731
    assert pick() == [2, 3, 4]
    assert pick(left_out=lambda ore, h: (ore, h) == ("tin", "a")) == [2, 4]
    cfg["hand_minor"] = [{"id": "x", "name": "X", "ore": "tin", "mrds": 3}]
    with pytest.raises(SystemExit):  # a site placed by hand where an override forbids it is an error
        pick(left_out=lambda ore, h: (ore, h) == ("tin", "a"))


def test_verdicts():
    c = {"strong": {"holds": 0.3, "partly": 0.2}, "weak": {"holds": 0.15, "partly": 0.25},
         "list": [{"faction": f, "good": "grain", "claim": k} for k in ("strong", "weak") for f in ("a", "b", "c")]}
    share = {("a", "grain"): 0.35, ("b", "grain"): 0.2, ("c", "grain"): 0.1}
    assert [v["verdict"] for v in resources.judge(c, share, lambda f, g: "")] == ["holds", "partly", "fails", "fails", "partly", "holds"]


# ---- the committed file

needs = pytest.mark.skipif(not (HEX / "resources-10mi.json").exists(), reason="no resources file")


@pytest.fixture(scope="module")
def out():
    f = json.loads((HEX / "resources-10mi.json").read_text())
    return f, {h["id"]: h["yields"] for h in f["hexes"]}


def _at(by, lat, lon):
    from pipeline import hexgrid

    x, y = project.forward(lon, lat)
    return by.get("{},{}".format(*hexgrid.from_plane(x, -y, 10 * project.METRES_PER_MILE)), {})


@needs
def test_committed_file_is_current():
    assert resources.validate(ROOT) == []
    for g in resources.GOODS:
        assert max(h["yields"].get(g, 0) for h in json.loads((HEX / "resources-10mi.json").read_text())["hexes"]) == 100


@needs
def test_known_places(out):
    _, by = out
    grain = lambda la, lo: _at(by, la, lo).get("grain", 0)  # noqa: E731
    assert grain(44.94, -123.04) > 80 and grain(39.21, -122.01) > 70 and grain(46.73, -117.18) > 55  # Salem, Colusa, Pullman
    assert grain(34.9, -117.02) == 0 and grain(32.79, -115.56) == 0  # Barstow; the Imperial Valley has soil but no rain
    assert _at(by, 33.61, -114.6)["grain"] > 20  # Blythe, on the Colorado's floodplain
    assert _at(by, 47.8, -123.9)["timber"] > 80 and _at(by, 36.74, -119.79).get("timber", 0) == 0  # Hoh valley, Fresno
    assert _at(by, 38.4, -122.36)["wine"] > 60 and _at(by, 46.6, -120.5).get("wine", 0) < 10  # Napa; Yakima needs irrigation
    assert _at(by, 48.5, -123.5)["timber"] > 50  # Vancouver Island, by hand


@needs
def test_ores_and_totals(out):
    f, by = out
    assert 40 <= len(f["ores"]) <= 90
    big = {(o["id"], o["ore"]) for o in f["ores"] if o["size"] == "major"}
    assert {("temescal", "tin"), ("eagle-mountain", "iron"), ("comstock", "silver"), ("ely", "copper"), ("yerington", "copper"), ("grass-valley", "gold")} <= big
    assert all(o["source"].startswith("USGS MRDS ") or o["id"] == "bingham" for o in f["ores"])
    for g in resources.GOODS:
        assert sum(r["yields"].get(g, 0) for r in f["regions"]) == sum(y.get(g, 0) for y in by.values())
        assert sum(v[g] for v in f["meta"]["factions"].values()) == pytest.approx(1, abs=0.002)


@needs
def test_tin_is_only_in_almadena(out):
    """Issue #255: Talassa (basin) depends on Almadena (southland) for tin."""
    f, _ = out
    tin = {o["id"] for o in f["ores"] if o["ore"] == "tin"}
    assert tin == {"temescal", "blue-bell-10262475", "evening-star-10035358", "gorman-10110529"}  # nothing moved up
    assert {r["faction"] for r in f["regions"] if tin & set(r["ores"])} == {"southland"}
    assert {k: v["tin"] for k, v in f["meta"]["factions"].items()} == {"southland": 1, "basin": 0, "cascadia": 0, "valley": 0}
    assert {c["faction"]: (c["claim"], c["verdict"]) for c in f["claims"] if c["good"] == "tin"}["basin"] == ("weak", "holds")


@needs
def test_no_other_record_of_the_two_hills_can_return():
    """Give every record of Majuba Hill and every tin record in the Palouse the best rank there is, and
    room for all of them. None may come back as tin."""
    from pipeline import hexgrid

    sites = json.loads((HEX / "mrds-sites.json").read_text())["sites"]
    home = {h: r["id"] for r in json.loads((HEX / "regions-10mi.json").read_text())["regions"] for h in r["hexes"]}
    status, size, ores = (resources.SITE_COLUMNS.index(c) for c in ("status", "size", "ores"))

    def hex_of(xy):
        k = "{},{}".format(*hexgrid.from_plane(xy[0], -xy[1], 10 * project.METRES_PER_MILE))
        return k if k in home else None

    changed = 0
    for s in sites:
        h = hex_of(project.forward(s[3], s[2]))
        if s[1].startswith("Majuba Hill") or ("tin" in s[ores].split("|") and h and home[h] == "palouse"):
            s[status], s[size], s[ores] = "Producer", "L", "tin"
            changed += 1
    assert changed >= 6  # two records of Majuba Hill, four of Silver Hill
    cfg = resources.config()["ores"]
    cfg["minor"]["most"]["tin"] = 99
    got = resources.pick_ores(sites, cfg, hex_of, resources.left_out(ROOT, home))
    assert {home[o["hex"]] for o in got if o["ore"] == "tin"} == {"bernardino", "indio", "vegas", "antelope"}
