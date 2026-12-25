"""Average battle maps and fords (issue #229): every chosen square looks like its kind, is fair, and both armies fit on it."""

import json
import shutil
import subprocess
from itertools import combinations
from pathlib import Path

import numpy as np
import pytest
from scipy.ndimage import label

from pipeline import averages as av

ROOT = Path(__file__).resolve().parents[2]
CFG = av.config()
INDEX = json.loads((ROOT / "data" / "hex" / "battlefields" / "index.json").read_text(encoding="utf-8"))
RULES = json.loads((ROOT / "data" / "hex" / "battle-tags-10mi.json").read_text(encoding="utf-8"))["meta"]["rules"]
SQUARES = [(kind, s["field"], s["box"]) for kind, squares in INDEX["averages"].items() for s in squares]
NAMES = [f"{k}-{f}-{b['x']},{b['y']}" for k, f, b in SQUARES]


# ---- the measures, on made-up ground


def plane(per_m: float) -> np.ndarray:
    """Ground that rises to the east."""
    return av.lattice()[0] * per_m


def test_slope_and_steep_ground():
    assert av.slopes(plane(0.1)) == pytest.approx(np.degrees(np.arctan(0.1)))
    assert not av.steep(plane(0.36)).any() and av.steep(plane(0.37)).all()  # 19.8 and 20.3 degrees
    h = plane(0)
    h[60, 60] = 5.0  # a boulder makes 4 steep points, which do not count
    assert (av.slopes(h) > 20).sum() == 4 and not av.steep(h).any()


def test_the_way_is_as_wide_as_the_gap():
    a = [[x, -90, 20, 5] for x in (-60, 0, 60)]
    x, z = av.lattice()
    wall = np.abs(z) < 20
    assert av.way(wall, (a, a)) == 0
    for gap in (30, 60, 100):
        assert av.way(wall & (np.abs(x - 40) > gap / 2), (a, a)) == pytest.approx(gap, abs=5)
    assert av.way(wall & (np.abs(x - 40) > 15) & (np.abs(x + 90) > 40), (a, a)) == pytest.approx(80, abs=5)  # the wider of two


def test_a_ford_opens_the_water_inside_its_radius_only():
    x, z = av.lattice()
    c = {"cover": np.where(np.abs(z) < 20, 5, 0), "east": x, "north": z}
    deep, wade = av.water(c, 5, [{"x": 100, "y": 0, "r": 50}])
    assert wade.any() and not (deep & wade).any() and np.array_equal(deep | wade, np.abs(z) < 20)
    assert np.hypot(x[wade] - 100, z[wade]).max() <= 50


def test_the_second_side_is_the_first_turned_round():
    a = [[30, -80, 40, 10]]
    south, north = (av.footprints(a, s)[0] for s in (0, 1))
    assert south.tolist() == (av.N - 1 - north).tolist() and south[:, 0].min() == (320 + 80) / 5


def test_a_wrong_name_is_refused():
    with pytest.raises(SystemExit, match="pampas"):
        av.add(INDEX["fields"], {"averages": {"pampas": []}, "fords": {}})
    with pytest.raises(SystemExit, match="nowhere"):
        av.add(INDEX["fields"], {"averages": {}, "fords": {"nowhere": []}})


# ---- the file


def test_the_committed_file_is_the_one_this_step_writes():
    (path, data), = av.build(ROOT).items()
    assert path.read_bytes() == data
    # And the one a full build ends with: records that never had fords give the same bytes.
    bare = [{k: v for k, v in f.items() if k != "fords"} for f in INDEX["fields"]]
    assert av.dumps(INDEX["meta"], *av.add(bare)).encode() == data


def test_two_to_four_squares_for_each_kind_and_none_where_no_field_has_the_country():
    assert set(av.KINDS) - {"pine-forest", "coast"} <= set(INDEX["averages"]) <= set(av.KINDS) - {"coast"}
    assert all(2 <= len(v) <= 4 for v in INDEX["averages"].values())
    assert set(av.KINDS) == set(RULES) - {"order"}
    pines = {f["id"] for f in INDEX["fields"] if (av.load(ROOT, f["id"])[2] == INDEX["meta"]["cover"].index("forest")).mean() >= 0.01}
    assert "wrightwood" in pines and pines <= {"wrightwood", "swarthout-canyon"}  # the only conifer forest of all the fields


@pytest.mark.parametrize("kind", INDEX["averages"])
def test_the_squares_of_a_kind_differ(kind):
    for a, b in combinations(INDEX["averages"][kind], 2):
        p, q = a["box"], b["box"]
        turned = abs((p["facing"] - q["facing"] + 180) % 360 - 180)
        assert a["field"] != b["field"] or np.hypot(p["x"] - q["x"], p["y"] - q["y"]) >= av.APART_M or turned >= av.TURNED


# ---- the squares


@pytest.mark.parametrize("kind,field,box", SQUARES, ids=NAMES)
def test_a_square_looks_like_its_kind_and_is_fair(kind, field, box):
    t = np.radians(box["facing"])
    reach = box["sizeM"] / 2 * (abs(np.cos(t)) + abs(np.sin(t)))
    assert box["sizeM"] == 1500 and max(abs(box["x"]), abs(box["y"])) + reach <= 2000 + 1  # the turned square lies inside the field
    assert av.faults(av.measure(ROOT, field, box, CFG["armies"]), kind) == []


@pytest.mark.parametrize("field,box", [(f, b) for k, f, b in SQUARES if k == "river-crossing"] + [
    (f["id"], f["box"]) for f in INDEX["fields"] if f["id"] in ("kern-bend", "cahuenga", "redding-ford")])
def test_a_river_between_the_armies_has_two_fords_and_each_is_enough(field, box):
    fords = av.load(ROOT, field)[0]["fords"]
    army = {"valley": CFG["armies"]["valley"]}
    assert av.measure(ROOT, field, box, army, [])["way"] == 0
    assert sum(av.measure(ROOT, field, box, army, [f])["way"] >= av.WAY_M for f in fords) >= 2


def test_fords_lie_in_a_river_and_reach_a_gentle_bank_on_both_sides():
    for f in INDEX["fields"]:
        r, height, cover = av.load(ROOT, f["id"])
        gy, gx = np.gradient(height * r["heightStepM"], r["cellM"])
        cliff = np.degrees(np.arctan(np.hypot(gx, gy))) > av.STEEP_DEG
        wet = cover == INDEX["meta"]["cover"].index("water")
        assert ("fords" in r) == (wet.mean() > 0)
        at = (np.arange(len(wet)) - (len(wet) - 1) / 2) * r["cellM"]
        x, y = np.meshgrid(at, -at)
        for q in r.get("fords", []):
            d = np.hypot(x - q["x"], y - q["y"])
            assert wet[d <= 15].any()
            parts, _ = label((d <= q["r"]) & ~wet)  # the dry ground inside the circle: a piece of bank on each side
            banks = [parts == i + 1 for i, n in enumerate(np.bincount(parts.ravel())[1:]) if n * r["cellM"] ** 2 >= 1500]
            assert len(banks) >= 2 and max(cliff[b].mean() for b in banks) < 0.1, (f["id"], q)


# ---- the copies of the game's own rules

SCRIPT = """
import { readFileSync } from 'node:fs';
import { decodeGreyPng } from './src/render/map/png16';
import { SIM, cutGround } from './src/sim';
import { deploy } from './src/campaign/deploy';
const [squares, armies] = JSON.parse(process.argv.at(-1)!);
const dir = 'data/hex/battlefields/', file = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const picture = (n: string) => { const b = readFileSync(dir + n); return decodeGreyPng(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
(async () => {
  const cut = [];
  for (const s of squares) {
    const f = file.fields.find((q: any) => q.id === s.field), h = await picture(f.height), c = await picture(f.coverMap);
    const g = cutGround({ n: h.width, cellM: f.cellM, heightStepM: f.heightStepM, height: h.data, cover: Array.from(c.data, (v: number) => Math.round(v / file.meta.codeStep)) }, s.box, SIM.HALF);
    cut.push({ n: g.n, cell: g.cell, height: g.height, cover: g.cover });
  }
  console.log(JSON.stringify({ half: SIM.HALF, cut, places: armies.map((a: string[]) => [0, 1].map(s => deploy(a.map(t => ({ t })), s as 0 | 1))) }));
})();
"""
# The units of the four armies in averages.yaml, in the same order.
UNITS = {
    "valley": {"rr_legate": 1, "heavy": 7, "rr_marine": 3, "skirm": 2, "archer": 4, "rr_horse": 3},
    "clans": {"hc_hearth": 1, "warband": 7, "hc_torc": 3, "skirm": 3, "archer": 3, "hc_riders": 3},
    "tallas": {"ta_manes": 1, "cl_ward": 5, "ta_hinge": 3, "ta_levy": 2, "skirm": 2, "archer": 3, "cl_lance": 2, "ta_dust": 2},
    "almadena": {"al_noon": 1, "al_palm": 4, "al_axe": 3, "al_quarry": 3, "skirm": 3, "al_shade": 4, "al_kiln": 2},
}


def test_the_ground_and_the_places_are_the_games_own():
    tsx = ROOT / "node_modules" / ".bin" / "tsx"
    if not tsx.exists() or not shutil.which("node"):
        pytest.skip("node_modules is not installed")
    asked = [{"field": f, "box": b} for _, f, b in SQUARES[::6]]
    armies = [[t for t, n in UNITS[a].items() for _ in range(n)] for a in CFG["armies"]]
    out = subprocess.run([str(tsx), "-e", SCRIPT, json.dumps([asked, armies])], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    got = json.loads(out.splitlines()[-1])
    assert got["half"] == av.HALF_M
    for s, g in zip(asked, got["cut"]):
        c = av.cut(*av.load(ROOT, s["field"]), s["box"])
        assert (g["n"], g["cell"]) == (av.N, av.LATTICE_M)
        assert np.abs(np.array(g["height"]) - np.round(c["h"].ravel() * 100)).max() <= 1  # a centimetre of rounding
        assert np.array_equal(g["cover"], c["cover"].ravel())
    for (name, army), (south, north) in zip(CFG["armies"].items(), got["places"]):
        assert len(army) == 20
        for mine, a, b in zip(army, south, north):
            # A unit's size is the Unit Designer's to change. Only a real change of the order of battle has to be measured again.
            assert np.hypot(mine[0] - a["x"], mine[1] - a["z"]) <= 25 and (a["x"], a["z"]) == (-b["x"], -b["z"]), name
