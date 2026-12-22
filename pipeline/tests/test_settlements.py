"""Towns and villages (issue #231): Eric's decisions of Dec 22, checked on the committed file."""

import json
from pathlib import Path

import pytest

from pipeline import network, settlements

ROOT = Path(__file__).resolve().parents[2]
load = lambda n: json.loads((ROOT / "data" / "hex" / f"{n}-10mi.json").read_text(encoding="utf-8"))  # noqa: E731


@pytest.fixture(scope="module")
def f():
    return load("settlements")


def test_the_file_is_what_the_list_gives():
    assert settlements.validate(ROOT) == []


def test_every_region_has_a_town_and_the_capital_stays_the_main_prize(f):
    for r in load("regions")["regions"]:
        mine = [t for t in f["towns"] if t["region"] == r["id"]]
        assert 1 <= len(mine) <= (5 if len(r["hexes"]) > 300 else 3), r["id"]
        assert sum(t["share"] for t in mine) <= f["meta"]["rules"]["max_share"] + 1e-9 + 0.01 * len(mine)
    assert 80 <= len(f["towns"]) <= 90  # Eric was told about 80, and asked for a few more in the east


def test_towns_keep_clear_of_each_other_and_of_capitals(f):
    caps = [r["hex"] for r in load("regions")["regions"]]
    for i, t in enumerate(f["towns"]):
        near = min(settlements.dist(t["hex"], h) for h in caps + [o["hex"] for o in f["towns"][:i]])
        assert near >= (1 if t["name"] == "Descanso" else 2), t["name"]  # Catalina has room for no more


def test_no_pass_or_capital_name_is_used_twice(f):
    names = [r["name"] for r in load("regions")["regions"]] + [t["name"] for t in f["towns"]]
    names += [p["name"] for p in load("movement")["snow"]]
    assert len(names) == len(set(names))


def test_villages_stand_on_dry_ground(f):
    d = ROOT / "data" / "hex"
    h = network.Height(d)
    lake = network.lake_mask(d, h)
    wet = [v for v in f["villages"] if h.sea[h.rc(*v["xy"])] or lake[h.rc(*v["xy"])]]
    assert wet == []


def test_a_wrong_place_is_refused():
    cfg = settlements.config()
    town = next(t for t in cfg["towns"] if t["name"] == "Bodie")
    d = ROOT / "data" / "hex"
    h = network.Height(d)
    regions = {r["id"]: r for r in load("regions")["regions"]}
    rec = {settlements.key(i): {"impassable": False} for r in regions.values() for i in r["hexes"]}
    ores = {o["name"]: o for o in load("resources")["ores"]}
    args = (regions, h, network.lake_mask(d, h), rec, ores, {}, settlements.junctions(load("roads")["roads"]))
    assert len(settlements.place({**cfg, "towns": [town]}, *args)) == 1
    with pytest.raises(SystemExit, match="is in .* not mammoth"):
        settlements.place({**cfg, "towns": [{**town, "at": [36.0, -120.0]}]}, *args)


def test_an_army_can_walk_to_every_mainland_town(f):
    mv, shut = load("movement"), {frozenset((b["a"], b["b"])) for b in load("rivers")["blocked"]}
    land = {h["id"] for h in mv["hexes"] if h.get("parts")}
    start = next(r["hex"] for r in load("regions")["regions"] if r["id"] == "gabriel")
    seen, queue = {start}, [start]
    for h in queue:
        q, r = settlements.key(h)
        for n in ("{},{}".format(*k) for k in settlements.hexgrid.neighbours(q, r)):
            if n in land and n not in seen and frozenset((h, n)) not in shut:
                seen.add(n)
                queue.append(n)
    assert {t["name"] for t in f["towns"] if t["hex"] not in seen} <= {"Pelican", "Descanso", "Esquimalt"}  # islands
