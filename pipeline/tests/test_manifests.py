from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parents[1]
LAYER_FIELDS = {"status", "dataset", "publisher", "url", "license", "reachable", "size"}


def test_sources_manifest_complete():
    layers = yaml.safe_load((HERE / "sources.yaml").read_text())["layers"]
    for name in ("boundaries", "elevation", "rivers_and_lakes", "soils", "mineral_sites",
                 "harbors", "transport_costs"):
        assert name in layers
    for name, layer in layers.items():
        missing = LAYER_FIELDS - set(layer)
        assert not missing, (name, missing)


def test_overrides_list():
    ov = yaml.safe_load((HERE / "overrides.yaml").read_text())["overrides"]
    assert len(ov) == 17  # Eric's five (ROADMAP.md), five restored lakes (#167), five more (#171), island forest (#189) and resources (#216)
    for o in ov:
        assert o["confirmed"] == bool(o["sources"]), o["id"]  # a confirmed note names its sources
        assert o["note"] and o["change"] and o["features"]
        for f in o["features"]:
            assert 32 < f["lat"] < 49.5 and -125 < f["lon"] < -111
