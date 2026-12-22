"""Rivers (issue #204): the readers and joins, on a small made-up unit written in NHDPlus's file layout."""

import json

import numpy as np
import pytest
import shapely

from pathlib import Path

from pipeline import fetch, hexgrid, network, project, rivers

HEX = Path(__file__).resolve().parents[2] / "data" / "hex"


def _unit(tmp_path):
    from pyogrio.raw import write

    d = tmp_path / "NHDPlusPN" / "NHDPlus17"
    for s in ("NHDSnapshot/Hydrography", "NHDPlusAttributes", "EROMExtension"):
        (d / s).mkdir(parents=True)
    # A main river of three pieces running south, and a creek that joins it after the first.
    lines = [[(-118, 44), (-118, 43.9)], [(-118, 43.9), (-118, 43.8), (-118, 43.7)], [(-118, 43.7), (-118, 43.6)], [(-117.9, 43.95), (-118, 43.9)], [(-118.2, 44), (-118.1, 44)]]
    geom = shapely.to_wkb(np.array([shapely.LineString([(*p, 0.0) for p in q]) for q in lines]))
    cols = {"ComID": np.array([1, 2, 3, 4, 5]), "GNIS_NAME": np.array(["Big River", "Big River", "", "Dry Creek", "A Ditch"], object),
            "FType": np.array(["StreamRiver", "StreamRiver", "ArtificialPath", "StreamRiver", "CanalDitch"], object), "FCODE": np.array([46006, 46006, 55800, 46003, 33600])}
    write(d / "NHDSnapshot/Hydrography/NHDFlowline.shp", geom, list(cols.values()), list(cols), geometry_type="LineString Z", crs="EPSG:4269", driver="ESRI Shapefile")

    def dbf(path, c):
        write(path, None, [np.asarray(v) for v in c.values()], list(c), geometry_type=None, crs=None, driver="ESRI Shapefile")

    dbf(d / "NHDPlusAttributes/PlusFlowlineVAA.dbf", {"ComID": [1, 2, 3, 4, 5], "LevelPathI": [100, 100, 100, 400, 500], "Hydroseq": [120, 110, 100, 400, 500],
                                                     "DnHydroseq": [110, 100, 0, 110, 0], "TerminalPa": [100] * 5, "StreamOrde": [3, 4, 4, 1, 1]})
    dbf(d / "EROMExtension/EROM_MA0001.dbf", {"ComID": [1, 2, 3, 4, 5], **{k: [120.0, 400.0, 390.0, 200.0, 9000.0] for k in ("Q0001A", "Q0001E")}})
    return tmp_path


def test_a_unit_becomes_main_stems(tmp_path):
    u = rivers.read_unit(_unit(tmp_path))
    assert len(u["cfs"]) == 4  # the ditch is left out
    cfg = {"keep_cfs": 150, "min_cfs": 8, "always": []}
    out = {r["names"][0][1]: r for r in rivers.stems(u, cfg, shapely.box(-3e5, -3e5, 3e5, 8e5))}
    assert set(out) == {"Big River", "Dry Creek"}
    big = out["Big River"]
    x, y = project.forward(-118, 43.9)
    assert np.allclose(big["pts"][0], (x, y), atol=1)  # starts where it first carries 150 cfs
    assert big["pts"][-1][1] < big["pts"][0][1] and out["Dry Creek"]["down"] == 110
    assert [f for _, f in big["flow"]] == [400.0, 400.0]  # the later dip to 390 is evened out
    cfg["always"] = ["Big River"]
    assert len(rivers.stems(u, cfg, shapely.box(-3e5, -3e5, 3e5, 8e5))[0]["flow"]) == 3


def test_thin_keeps_flow_steps_in_place():
    pts = np.array([(0, 0), (10, 1), (100, 0), (200, 3), (300, 0)], float)
    out, flow, names = rivers.thin(pts, [(0, 100.0), (1, 101.0), (2, 200.0)], 5.0, [(0, "Selway River"), (3, "Clearwater River")])
    assert out == [[0, 0], [100, 0], [200, 3], [300, 0]] and flow == [[0, 100], [1, 200]]
    assert names == [[0, "Selway River"], [2, "Clearwater River"]] and rivers.main_name(names, 4) == "Clearwater River"


def test_newest_release_is_picked():
    keys = ["a/NHDPlusV21_PN_17_NHDSnapshot_07.7z", "a/NHDPlusV21_PN_17_NHDSnapshot_08.7z", "a/NHDPlusV21_PN_17_EROMExtension_06.7z"]
    assert fetch.newest(keys, r"_17_NHDSnapshot_(\d+)\.7z$").endswith("_08.7z")
    with pytest.raises(fetch.FetchError):
        fetch.newest(keys, r"_18_NHDSnapshot_(\d+)\.7z$")


def test_s3_listing(tmp_path, monkeypatch):
    xml = '<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Contents><Key>p/X_17_NHDSnapshot_08.7z</Key></Contents></ListBucketResult>'

    def fake(url, dest, retries=4):
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(xml)

    monkeypatch.setattr(fetch, "download", fake)
    spec = {"kind": "s3_listing", "bucket": "https://b", "prefixes": [{"path": "p/", "unit": 17}], "patterns": [r"_{unit}_NHDSnapshot_(\d+)\.7z$"]}
    assert fetch._files_for("r", spec, tmp_path) == [("https://b/p/X_17_NHDSnapshot_08.7z", "X_17_NHDSnapshot_08.7z")]


def test_diverted_rivers_use_the_runoff_estimate():
    assert rivers.natural(np.array([37302.0, 24988.0]), np.array([3617.0, 18752.0])).tolist() == [37302.0, 18752.0]


def test_a_step_is_crossed_only_when_it_ends_on_the_far_bank():
    river = [{"line": shapely.LineString([(0, -10), (0, 10), (6, 10), (6, -10)])}]  # a hairpin
    seg = lambda a, b: shapely.LineString([a, b])  # noqa: E731
    assert rivers.crossed(river, [seg((-3, 0), (3, 0)), seg((-3, 0), (9, 0)), seg((9, 0), (12, 0))]) == {0: [0]}


def test_land_cut_off_by_rivers_gets_one_ford():
    a, b, c, d = (0, 0), (1, 0), (2, 0), (3, 0)
    steps = [(a, b), (b, c), (c, d)]
    out = rivers.wild_fords(steps, {1: [7]}, {}, lambda i, j: i)
    assert out == [(1, 7, False)]
    assert rivers.wild_fords(steps, {1: [7]}, {1: {7}}, lambda i, j: i) == []


def _hexes():
    return json.loads((HEX / "rivers-10mi.json").read_text())


def test_big_rivers_are_real_borders():
    v = _hexes()
    walls = {frozenset((s["a"], s["b"])) for s in v["blocked"]}
    assert sum(s["river"] == "Columbia River" for s in v["blocked"]) > 80
    by = {}
    for c in v["crossings"]:
        by.setdefault(c["river"], []).append(c)
        assert c["cfs"] >= v["meta"]["bigCfs"] and (c["kind"] == "ferry") == (c["cfs"] >= v["meta"]["ferryCfs"])
    assert 3 <= len(by["Columbia River"]) <= 8 and len(by["Snake River"]) >= 3
    # The rivers cut no land off: everything joined on foot before is still joined, but for the far bank of
    # the Colorado, the map's own edge (issue #234).
    grid = {h["id"]: h for h in network.read_lines(HEX / "grid-10mi.json")}
    ours = lambda h: sum(grid[h]["states"].values()) + sum(grid[h].get("regions", {}).values())  # noqa: E731
    far = {tuple(map(int, h.split(","))) for b in v["blocked"] if b["river"] == "Colorado River" for h in (b["a"], b["b"]) if ours(h) < 0.5}
    G = {(h["q"], h["r"]) for h in network.read_lines(HEX / "grid-10mi.json") if network.playable(h)}
    P = G - {tuple(map(int, t["id"].split(","))) for t in network.read_lines(HEX / "terrain-10mi.json") if t["impassable"]} - far

    def pieces(shut):
        seen, n = set(), 0
        for k in P:
            if k in seen:
                continue
            n += 1
            todo = [k]
            seen.add(k)
            while todo:
                a = todo.pop()
                for m in hexgrid.neighbours(*a):
                    if m in P and m not in seen and frozenset((f"{a[0]},{a[1]}", f"{m[0]},{m[1]}")) not in shut:
                        seen.add(m)
                        todo.append(m)
        return n

    assert pieces(walls) == pieces(set())


def test_boats_follow_erics_overrides():
    n = {r["id"]: r for r in _hexes()["navigable"]}
    assert n["columbia-snake"]["head"]["name"] == "Lewiston" and 430 < n["columbia-snake"]["miles"] < 480  # 465 river miles
    assert n["willamette"]["head"]["name"] == "Eugene" and n["pend-oreille"]["landlocked"]
    for r in n.values():
        ks = [tuple(map(int, k.split(","))) for k in r["hexes"]]
        assert all(hexgrid.distance(a, b) == 1 for a, b in zip(ks[:-1], ks[1:])), r["id"]
        x, y = project.forward(r["head"]["at"][1], r["head"]["at"][0])
        assert np.hypot(r["points"][-1][0] - x, r["points"][-1][1] - y) < 4000, r["id"]


def test_the_rivers_eric_would_look_for():
    r = {x.get("name"): x["cfs"] for x in json.loads((HEX / "rivers.json").read_text())["rivers"][::-1]}
    assert r["Columbia River"] > r["Snake River"] > r["Willamette River"] > r["Klamath River"] > 5000
    assert {"Humboldt River", "Owens River", "Truckee River", "Mojave River"} <= set(r)


def test_the_colorado_stops_armies():
    """Eric, Dec 22 (issue #234): the river is the map's edge, with no crossing and a closed far bank."""
    import json
    from pathlib import Path

    d = Path(__file__).resolve().parents[2] / "data" / "hex"
    f = json.loads((d / "rivers-10mi.json").read_text())
    grid = {h["id"]: h for h in json.loads((d / "grid-10mi.json").read_text())["hexes"]}
    ours = lambda h: sum(grid[h]["states"].values()) + sum(grid[h].get("regions", {}).values())  # noqa: E731
    steps = [b for b in f["blocked"] if b["river"] == "Colorado River"]
    assert len(steps) > 30
    assert all(min(ours(b["a"]), ours(b["b"])) < 0.6 for b in steps)  # every closed step leads to a border hex
    assert not [c for c in f["crossings"] if "Colorado" in c["river"]]
