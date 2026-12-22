"""Movement costs, water and harbors (issue #217), and a check that the Python marching rules match march.ts."""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest
import yaml

from pipeline import hexgrid, movement

ROOT = Path(__file__).resolve().parents[2]
HEX = ROOT / "data" / "hex"
read = lambda f: json.loads((HEX / f"{f}-10mi.json").read_text(encoding="utf-8"))  # noqa: E731


@pytest.fixture(scope="module")
def m():
    return movement.March.load(ROOT)


@pytest.fixture(scope="module")
def wild():
    return movement.March.load(ROOT, roads=False)


@pytest.fixture(scope="module")
def at():
    return {r["id"]: r["hex"] for r in read("regions")["regions"]}


@pytest.fixture(scope="module")
def mv():
    return read("movement")


def test_a_fresh_build_gives_the_committed_bytes():
    assert movement.path_of(ROOT).read_text(encoding="utf-8") == movement.build(ROOT)


def test_ascent_counts_a_ridge_once_and_flat_ground_not_at_all():
    z = np.zeros((20, 20))
    side = [np.zeros((20, 20), bool) for _ in range(6)]
    side[0][:, 0] = side[3][:, -1] = True
    inside = np.ones((20, 20), bool)
    assert movement.ascent(z, inside, side, 500.0) == 0
    z[:, 10] = 300  # a wall-to-wall ridge: 300 m up and 300 m down
    assert movement.ascent(z, inside, side, 500.0) == pytest.approx(300)
    z[5, 10] = 40  # and with a gap, the way goes through the gap
    assert movement.ascent(z, inside, side, 500.0) == pytest.approx(40)


# ---- where an army can go


def test_lakes_need_boats(mv):
    by = {h["id"]: h for h in mv["hexes"]}
    roads = {h for r in read("roads")["roads"] for h in r["hexes"]}
    grid = {g["id"]: g for g in read("grid")["hexes"]}
    lakes = 0
    for t in read("terrain")["hexes"]:
        if t["terrain"].get("lake", 0) > 0.5 * grid[t["id"]]["land"] and t["id"] not in roads:
            assert "parts" not in by.get(t["id"], {}), t["id"]
            lakes += 1
    assert lakes > 20
    assert "parts" not in by.get("-11,33", {})  # the middle of Tulare Lake
    fleet = next(b for b in read("rivers")["navigable"] if b["id"] == "pend-oreille")["hexes"]
    assert {by[h].get("water") for h in fleet} == {"sheltered"}


def pieces(ids: set[str], shut: set[str]) -> list[set[str]]:
    out, seen = [], set()
    for s in sorted(ids):
        if s in seen:
            continue
        got, todo = {s}, [s]
        while todo:
            k = todo.pop()
            for n in (f"{q},{r}" for q, r in hexgrid.neighbours(*map(int, k.split(",")))):
                if n in ids and n not in got and movement.step(k, n) not in shut:
                    got.add(n)
                    todo.append(n)
        seen |= got
        out.append(got)
    return sorted(out, key=len, reverse=True)


def test_closing_the_lakes_cuts_nothing_off(mv):
    """Every hex an army could walk to before the lakes closed, it still can."""
    grid = {g["id"]: g for g in read("grid")["hexes"]}
    before = {t["id"] for t in read("terrain")["hexes"] if not t["impassable"] and (grid[t["id"]]["states"] or grid[t["id"]].get("regions"))}
    after = {h["id"] for h in mv["hexes"] if "parts" in h}
    inland = {h for h in pieces(before, set())[0] & after if grid[h]["ocean"] == 0}
    assert not inland - pieces(after, set())[0]


def test_the_sea_divides_what_it_should(m, at):
    for a, b in (("victoria", "adriatica"), ("avalon", "angeles"), ("rosa", "ventura")):
        with pytest.raises(ValueError):
            m.route(at[a], at[b])
    main = pieces(set(m.parts), m.blocked)
    islands = {"victoria", "avalon", "rosa"}
    assert len({i for i, p in enumerate(main) for k in at if k not in islands and at[k] in p}) == 1
    assert "-28,28|-28,29" in m.blocked  # the Golden Gate


# ---- water and harbors


def test_harbors(mv):
    by, book = {h["id"]: h for h in mv["hexes"]}, yaml.safe_load((ROOT / "pipeline" / "harbors.yaml").read_text())
    q = {p["id"]: p["quality"] for p in mv["harbors"]}
    assert 20 <= len(q) <= 36
    assert [q[k] for k in ("san-francisco-bay", "san-diego-bay", "elliott-bay")] == ["great"] * 3
    assert {q[k] for k in ("columbia-mouth", "monterey", "san-pedro", "humboldt-bay", "coos-bay")} == {"poor"}
    assert all(by[p["hex"]].get("water") and "parts" in by[p["hex"]] for p in mv["harbors"])  # an army can board
    raw = {p["id"]: p for p in book["harbors"]}
    for p in mv["harbors"]:
        assert ("unverified" in p["source"]) == (raw[p["id"]]["basis"] == "unverified")


def test_ships_go_from_san_diego_to_puget_sound(mv):
    water = {h["id"] for h in mv["hexes"] if "water" in h}
    at = {p["id"]: p["hex"] for p in mv["harbors"]}
    sea = next(p for p in pieces(water, set()) if at["san-diego-bay"] in p)
    assert {at[p["id"]] for p in mv["harbors"]} - sea == {at["lewiston"], at["multnomah"]}  # up the rivers


# ---- routes people know


def cost(march, at, a, b, season="summer", faction=None):
    return march.route(at[a], at[b], season, faction)[1]


def test_crossing_the_map_takes_5_to_8_turns_in_every_season(m, at):
    for s in ("spring", "summer", "autumn", "winter"):
        assert 5 <= m.turns(cost(m, at, "coronado", "adriatica", s)) <= 8


def test_over_tejon_is_harder_than_up_the_valley(m, wild, at):
    for s in ("summer", "winter"):
        assert cost(m, at, "angeles", "tejon", s)[-1] > cost(m, at, "tejon", "fresno", s)[-1]
    assert cost(wild, at, "angeles", "tejon")[-1] > 1.2 * cost(wild, at, "tejon", "fresno")[-1]


def test_mojave_to_vegas_is_dry_and_slow_without_the_road(m, wild, at):
    path, c = wild.route(at["mojave"], at["vegas"])
    thirst = lambda hs: np.mean([wild.parts[h].get("dry", 0) for h in hs])  # noqa: E731
    assert thirst(path) > 0.15 and thirst(path) > 3 * thirst(wild.route(at["gabriel"], at["shasta"])[0])  # it bends towards water
    assert c[-1] > 1.1 * cost(m, at, "mojave", "vegas")[-1]
    valley = cost(wild, at, "tejon", "fresno")
    assert c[-1] / (len(c) - 1) > 1.3 * valley[-1] / (len(valley) - 1)
    assert cost(wild, at, "mojave", "vegas", faction="southland")[-1] < c[-1]


def test_the_snow_line_closes_the_passes_eric_agreed(at):
    mv = json.loads(movement.path_of(ROOT).read_text())
    assert [p["name"] for p in mv["snow"]] == ["Tioga", "Sonora", "Carson", "Donner", "Lolo", "Lookout", "White Pass", "Stevens"]
    assert all(p["ft"] >= p["lineFt"] and p["hexes"] for p in mv["snow"])
    assert not {h for p in mv["snow"] for h in p["hexes"]} & set(at.values())  # no capital stands on one
    cfg = movement.config()["snow"]
    assert movement.snow_line(cfg, 39.3) == 7000 and movement.snow_line(cfg, 47.42) > 3015  # Snoqualmie stays open


def test_winter_is_far_worse_over_donner(m, at):
    assert cost(m, at, "gabriel", "lahontan", "winter")[-1] > 2 * cost(m, at, "gabriel", "lahontan")[-1]


def test_the_inland_way_north_beats_the_coast(m, at):
    legs = lambda *ids: sum(cost(m, at, a, b)[-1] for a, b in zip(ids, ids[1:]))  # noqa: E731
    inland = legs("angeles", "tejon", "fresno", "merced", "gabriel", "yuba", "shasta", "lassen", "willamette", "multnomah", "adriatica")
    coast = legs("angeles", "ventura", "robles", "joaquin", "carmel", "moraga", "solano", "mendocino", "humboldt", "umpqua", "willamette", "multnomah", "adriatica")
    assert inland < 0.9 * coast


# ---- the same rules as the game


PAIRS = [("coronado", "adriatica"), ("coronado", "payette"), ("moraga", "portneuf"), ("angeles", "tejon"), ("tejon", "fresno"), ("mojave", "vegas"),
         ("gabriel", "lahontan"), ("umpqua", "humboldt"), ("adriatica", "clearwater"), ("rainier", "coulee"), ("vegas", "ruby")]
SCRIPT = """
import { readFileSync } from 'node:fs';
import { findPath, marchMap, turnStops } from './src/shared/march';
const read = (f: string) => JSON.parse(readFileSync(`data/hex/${f}-10mi.json`, 'utf8'));
const mv = read('movement'), rivers = read('rivers');
rivers.blocked.push(...mv.meta.straits.map(([a, b]: string[]) => ({ a, b, river: '' })));
const hexes = mv.hexes.filter((h: any) => h.parts);
const maps = [read('roads').roads, []].map(roads => marchMap({ hexes, roads, rivers, rules: mv.rules, snow: mv.snow }));
const asked = JSON.parse(process.argv[process.argv.length - 1]!);
console.log(JSON.stringify(asked.map(([road, a, b, season, faction]: any[]) => {
  const p = findPath(maps[road ? 0 : 1]!, a, b, { season, faction: faction ?? undefined })!;
  return [p.total, turnStops(p, mv.rules.allowance, mv.rules.allowance).length];
})));
"""


def test_the_python_rules_match_march_ts(m, wild, at):
    tsx = ROOT / "node_modules" / ".bin" / "tsx"
    if not tsx.exists() or not shutil.which("node"):
        pytest.skip("node_modules is not installed")
    asked = [(road, at[a], at[b], s, f) for a, b in PAIRS for road, s, f in ((True, "winter", None), (False, "summer", "basin"))]
    got = json.loads(subprocess.run([str(tsx), "-e", SCRIPT, json.dumps(asked)], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()[-1])
    assert len(got) == 22
    for (road, a, b, s, f), (total, turns) in zip(asked, got):
        march = m if road else wild
        c = march.route(a, b, s, f)[1]
        assert c[-1] == pytest.approx(total, abs=1e-6), (a, b, s)
        assert march.turns(c) == turns
