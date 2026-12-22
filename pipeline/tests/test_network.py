"""Regions, roads and peaks (issue #189). The transforms run on small made-up ground; the
committed files are then checked against the acceptance criteria."""

import json
from pathlib import Path

import numpy as np
import pytest

from pipeline import hexgrid, network, project

ROOT = Path(__file__).resolve().parents[2]
HEX = ROOT / "data" / "hex"


def test_assign_goes_round_a_wall():
    hx = {(q, r): {} for q in range(-4, 5) for r in range(-4, 5)}
    cost = {k: (50.0 if k[0] == 1 and k[1] != 4 else 1.0) for k in hx}
    owner, dist = network.assign(hx, cost, {"west": (0, 0), "east": (4, 0)})
    assert owner[(2, 0)] == "east" and owner[(0, 3)] == "west"  # the wall at q = 1 is the border
    assert set(owner) == set(hx) and dist[(0, 0)] == 0


def test_cut_loops_keeps_neighbours():
    assert network.cut_loops([(0, 0), (1, 0), (1, 1), (1, 0), (2, 0)]) == [(0, 0), (1, 0), (2, 0)]


def test_chains_draw_a_shared_trunk_once():
    a, b = [(0, 0), (0, 1), (0, 2), (1, 3)], [(0, 0), (0, 1), (0, 2), (-1, 3)]
    out = network.chains([a, b], {(0, 0), (1, 3), (-1, 3)})
    assert sorted(len(c) for c in out) == [2, 2, 3]


class Flat:
    def __init__(self, m):
        self.m, self.cell, self.x0, self.y1 = m, 500.0, 0.0, m.shape[0] * 500.0


def test_router_avoids_closed_cells_and_steep_ground():
    shut = np.zeros((40, 40), bool)
    shut[:30, 20] = True  # a wall with a gap at the south
    cost, path = network.Router(Flat(np.zeros((40, 40))), shut, np.ones((40, 40))).solve((5, 5), [(5, 35)], 60_000)[0]
    assert path[0] == (5, 5) and path[-1] == (5, 35) and max(r for r, _ in path) >= 29
    assert not any(shut[p] for p in path)
    ridge = np.zeros((40, 40))
    ridge[:30, 18:23] = 600.0
    _, path = network.Router(Flat(ridge), np.zeros((40, 40), bool), np.ones((40, 40))).solve((20, 5), [(20, 35)], 60_000)[0]
    assert max(r for r, _ in path) >= 29  # round the end of the ridge, not over it
    none = np.zeros((40, 40), bool)
    none[:, 20] = True
    assert network.Router(Flat(np.zeros((40, 40))), none, np.ones((40, 40))).solve((5, 5), [(5, 35)], 60_000)[0] == (None, None)


def test_capitals_file():
    caps = network.load_capitals()
    sel = [c for c in caps if c["status"] == "selected"]
    assert len(sel) == 54  # every circle Eric drew, less the one he crossed out, plus the four he added to Basin
    by = {f: sum(c["faction"] == f for c in sel) for f in ("cascadia", "basin", "valley", "southland")}
    assert by == {"cascadia": 11, "basin": 15, "valley": 14, "southland": 14}
    names = {c["name"] for c in sel if c["named"] == "eric"}
    assert names == {"Victoria", "Adriatica", "Rainier", "Lamore", "Lassen", "Tonopah", "Groom", "Shasta", "Solano", "Moraga", "Gabriel",
                     "Carmel", "Joaquin", "Robles", "Tejon", "Mammoth", "Inyo", "Mojave", "Avalon", "Angeles", "Coronado", "Eagle", "Indio"}
    assert len({c["name"] for c in caps}) == len(caps)


needs = pytest.mark.skipif(not (HEX / "regions-10mi.json").exists(), reason="network not built yet")


@needs
def test_committed_files_pass_their_checks():
    assert network.validate(ROOT) == []


@needs
def test_regions_and_peaks_rebuild_byte_identical():
    d = json.loads((HEX / "regions-10mi.json").read_text())
    h = network.Height(HEX)
    lake = network.lake_mask(HEX, h)
    h.sea |= network.water_share(HEX, h, lake) >= network.WET_SHARE
    sel, cand, *_ = network.build_regions(network.read_lines(HEX / "grid-10mi.json"), network.read_lines(HEX / "terrain-10mi.json"),
                                          network.load_capitals(), h, lake, network.rivers.Rivers(HEX))
    assert network.enc(sel) == network.enc(d["regions"]) and network.enc(cand) == network.enc(d["candidates"])
    pk = network.build_peaks(h)
    assert network.dumps(pk["meta"], peaks=pk["peaks"]) == (HEX / "peaks.json").read_text()


@needs
def test_named_roads_use_their_passes():
    roads = json.loads((HEX / "roads-10mi.json").read_text())["roads"]
    assert any("Donner" in r.get("passes", []) for r in roads)
    assert any(r["id"] == "coso-tejon" and "Tehachapi" in r["passes"] for r in roads)


@needs
def test_roads_stay_out_of_the_water():
    h = network.Height(HEX)
    share = network.water_share(HEX, h, network.lake_mask(HEX, h))
    pts = [p for t in json.loads((HEX / "roads-10mi.json").read_text())["tracks"] if not t.get("ferry") for p in t["points"]]
    wet = sum(bool(share[h.rc(*p)] > 0.5) for p in pts)
    assert wet <= 0.01 * len(pts)  # small river mouths, and smoothing may graze a shore


@needs
def test_ferries_and_seats():
    d = json.loads((HEX / "roads-10mi.json").read_text())
    ferries = [f for r in d["roads"] for f in r.get("ferries", [])]
    assert any(f.get("name") == "Carquinez Strait" for f in ferries)
    assert all(f["km"] < 4.5 for f in ferries)
    assert all(f["hex"] in r["hexes"] for r in d["roads"] for f in r.get("ferries", []))
    assert any(t.get("ferry") for t in d["tracks"])
    regs = json.loads((HEX / "regions-10mi.json").read_text())["regions"]
    assert [r["renames"] for r in regs if r.get("renames")] == [{"to": "Bonksinko", "when": ["garrison", "wall"]}]
    assert not any(abs(f["at"][0] - 37.815) < 0.05 and abs(f["at"][1] + 122.48) < 0.05 for f in ferries)  # no Golden Gate ferry
    seats = {r["faction"]: r["name"] for r in json.loads((HEX / "regions-10mi.json").read_text())["regions"] if r.get("seat")}
    assert seats == {"valley": "Gabriel", "basin": "Payette", "cascadia": "Adriatica", "southland": "Coronado"}


def test_ferry_runs_need_width():
    wet = np.zeros((1, 12), bool)
    wet[0, 2] = wet[0, 6:9] = True
    assert network.ferry_runs([(0, c) for c in range(12)], wet, 500.0) == [(5, 9)]


@needs
def test_peaks_sit_on_their_summits():
    h = network.Height(HEX)
    for p in json.loads((HEX / "peaks.json").read_text())["peaks"]:
        drawn = h.m[h.rc(*p["xy"])]
        x, y = project.forward(p["at"][1], p["at"][0])
        assert np.hypot(x - p["xy"][0], y - p["xy"][1]) < 3000, p["id"]
        assert 0 <= p["elevM"] - drawn < 300, (p["id"], drawn)  # a 500 m average is a little under the top
