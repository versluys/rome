"""Impassable rule and passes (issue #167), on hand-made records (no downloads)."""

from pipeline import hexgrid, passable, project, terrain

R = terrain.RULES


def _rec(elev, mtn, slope, lake=0.0, land=1.0):
    t = {"mountains": mtn * (land - lake), "plains": (1 - mtn) * (land - lake)}
    if lake:
        t["lake"] = lake
    return {"elevMean": elev, "slopeMean": slope, "terrain": t}


def test_high_tiers():
    assert passable.high(_rec(2500, 0.5, 8), 1.0, R)  # alpine: Sierra crest
    assert not passable.high(_rec(2200, 0.2, 6), 1.0, R)  # high Nevada valley, little mountain ground
    assert passable.high(_rec(1500, 0.8, 15), 1.0, R)  # rugged: Cascades crest
    assert not passable.high(_rec(1500, 0.8, 9), 1.0, R)  # too gentle for the rugged tier
    assert not passable.high(_rec(1000, 0.9, 20), 1.0, R)  # Klamath and Coast Range interiors
    assert not passable.high(_rec(0, 0, 0), 0.0, R)  # sea
    # Mountain share is of dry land: a lake hex with mountain shores counts the shores only.
    assert passable.high(_rec(2100, 0.35, 8, lake=0.5), 1.0, R)
    assert not passable.high(_rec(2100, 0.0, 8, lake=0.97), 1.0, R)


def test_route_hexes_cover_the_route():
    p = {"name": "Test", "at": [39.32, -120.33], "route": [[39.30, -120.67], [39.32, -120.33], [39.52, -119.99]]}
    hexes = passable.route_hexes([p], 15)
    assert passable.hex_of(39.32, -120.33, 15) in hexes
    assert passable.hex_of(39.30, -120.67, 15) in hexes and passable.hex_of(39.52, -119.99, 15) in hexes
    # Every pair of consecutive hexes along the route is joined: the set is one connected chain.
    ks = set(hexes)
    start = next(iter(sorted(ks)))
    seen, todo = {start}, [start]
    while todo:
        k = todo.pop()
        for n in hexgrid.neighbours(*k):
            if n in ks and n not in seen:
                seen.add(n)
                todo.append(n)
    assert seen == ks


def test_annotate_forces_pass_hexes_open():
    sp = 15 * project.METRES_PER_MILE
    q, r = passable.hex_of(39.32, -120.33, 15)
    hexes = [{"id": f"{q + dq},{r}", "q": q + dq, "r": r, "land": 1.0} for dq in (0, 5)]
    recs = [_rec(2500, 0.6, 15), _rec(2500, 0.6, 15)]
    passable.annotate(recs, hexes, 15, R, [{"name": "Donner", "at": [39.32, -120.33]}])
    assert recs[0]["impassable"] is False and recs[0]["passes"] == ["Donner"]
    assert recs[1]["impassable"] is True and "passes" not in recs[1]
    assert sp > 0


def test_passes_file():
    ps = passable.load_passes()
    names = [p["name"] for p in ps]
    for want in ("Donner", "Carson", "Sonora", "Tioga", "Walker", "Snoqualmie", "Stevens",
                 "White Pass", "Santiam", "Willamette Pass", "Columbia Gorge"):
        assert want in names
    for p in ps:
        assert p["at"] in p["route"], p["name"]  # the summit lies on its route
        assert p["range"]


def test_easiest_crossing_picks_lowest_top():
    # A 5 x 3 strip: the middle column is a ridge; its south hex is lower than the north one.
    hexes, elev = {}, {}
    for q in range(5):
        for r in range(-1, 2):
            k = (q, r - q // 2)
            hexes[k] = {"lat": 40.0, "land": 1.0, "id": f"{k[0]},{k[1]}"}
            elev[k] = {2: {-1: 900, 0: 1500, 1: 600}[r]}.get(q, 100)
    orig = passable.hex_of
    try:
        passable.hex_of = lambda a, b, m: (int(a), int(b))
        west = [(0, 0 - 0 // 2), (0, -1), (0, 1)]
        east = [(4, 0 - 2), (4, -1 - 2), (4, 1 - 2)]
        top = passable.easiest_crossing(hexes, elev, set(), (39, 41), west, east, 15)
        assert elev[top] == 600
        blocked = {k for k in hexes if elev[k] == 600}
        assert elev[passable.easiest_crossing(hexes, elev, blocked, (39, 41), west, east, 15)] == 900
    finally:
        passable.hex_of = orig


def _hexes_and_records(points, miles=15):
    hexes, recs = [], []
    for lat, lon in points:
        q, r = passable.hex_of(lat, lon, miles)
        hexes.append({"q": q, "r": r, "land": 1.0, "id": f"{q},{r}"})
        recs.append(_rec(1500, 0.8, 15))  # rugged: impassable by the rule
    return hexes, recs


def test_hand_overrides_decide_last():
    """Issue #179: passability.yaml entries override the rule and the passes, at any size."""
    pts = [(44.0, -121.8), (44.0, -121.0), (45.0, -120.0)]
    for miles in (10, 15, 40):
        hexes, recs = _hexes_and_records(pts, miles)
        recs[2] = _rec(200, 0.0, 1)  # low and gentle: passable by the rule
        ov = [{"id": "open-ridge", "set": "passable", "at": [44.0, -121.8]},
              {"id": "close-plain", "set": "impassable", "at": [45.0, -120.0]}]
        passable.annotate(recs, hexes, miles, R, passes=[], overrides=ov)
        assert recs[0]["impassable"] is False and recs[0]["override"] == "open-ridge"
        assert recs[1]["impassable"] is True and "override" not in recs[1]
        assert recs[2]["impassable"] is True and recs[2]["override"] == "close-plain"


def test_override_route_and_later_entry_wins():
    ov = [{"id": "a", "set": "impassable", "at": [44.0, -121.8], "route": [[44.0, -121.8], [44.0, -121.0]]},
          {"id": "b", "set": "passable", "at": [44.0, -121.0]}]
    cells = passable.override_hexes(ov, 15)
    assert cells[passable.hex_of(44.0, -121.8, 15)]["id"] == "a"
    assert cells[passable.hex_of(44.0, -121.4, 15)]["id"] == "a"
    assert cells[passable.hex_of(44.0, -121.0, 15)]["id"] == "b"


def test_committed_override_list_loads(tmp_path):
    assert isinstance(passable.load_overrides(), list)
    bad = tmp_path / "p.yaml"
    bad.write_text("overrides:\n  - {id: x, set: maybe, at: [44, -121]}\n")
    import pytest
    with pytest.raises(ValueError):
        passable.load_overrides(bad)
