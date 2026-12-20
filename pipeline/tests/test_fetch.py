"""The fetch command, against file:// URLs (no network)."""

import json

import pytest

from pipeline import fetch


def _bucket(tmp_path):
    b = tmp_path / "bucket"
    names = ["Copernicus_DSM_COG_30_N40_00_W118_00_DEM", "Copernicus_DSM_COG_30_N41_00_W118_00_DEM",
             "Copernicus_DSM_COG_30_N10_00_W118_00_DEM"]
    for n in names:
        (b / n).mkdir(parents=True)
        (b / n / f"{n}.tif").write_bytes(n.encode())
    (b / "tileList.txt").write_text("\n".join(names) + "\n")
    spec = {"kind": "copernicus_tiles", "base": b.as_uri(), "tile_list": "tileList.txt",
            "resolution_code": "30", "lat": [39, 42], "lon_west": [117, 119]}
    return spec


def test_tile_names_filter_by_range():
    spec = {"lat": [40, 40], "lon_west": [118, 119], "resolution_code": "30"}
    names = fetch.copernicus_tile_names(spec, ["Copernicus_DSM_COG_30_N40_00_W118_00_DEM", "x", ""])
    assert names == ["Copernicus_DSM_COG_30_N40_00_W118_00_DEM"]


def test_fetch_downloads_skips_and_locks(tmp_path):
    spec = _bucket(tmp_path)
    cache, root = tmp_path / "cache", tmp_path / "root"
    sources = {"elevation": {"fetch": spec}}
    assert fetch.run(["elevation"], cache, root, sources) == 0
    m = json.loads((root / "pipeline/out/fetch-elevation.json").read_text())
    assert [f["path"] for f in m["files"]] == [
        "tiles/Copernicus_DSM_COG_30_N40_00_W118_00_DEM.tif",
        "tiles/Copernicus_DSM_COG_30_N41_00_W118_00_DEM.tif",
    ]
    # Second run: files are already cached, so a dead bucket does not matter.
    dead = {**spec, "base": (tmp_path / "gone").as_uri()}
    assert fetch.run(["elevation"], cache, root, {"elevation": {"fetch": dead}}) == 0
    # With a lock, a changed file fails the fetch.
    (root / "pipeline/locks").mkdir(parents=True)
    m["files"][0]["sha256"] = "0" * 64
    (root / "pipeline/locks/elevation.json").write_text(json.dumps(m))
    assert fetch.run(["elevation"], cache, root, sources) == 1


def test_optional_layer_failure_is_skipped(tmp_path):
    sources = {"land_cover": {"fetch": {"kind": "single_file", "optional": True, "file": "x.zip",
                                        "url": (tmp_path / "missing.zip").as_uri()}}}
    assert fetch.run(["land_cover"], tmp_path / "c", tmp_path / "r", sources) == 0
    assert "skipped" in json.loads((tmp_path / "r/pipeline/out/fetch-land_cover.json").read_text())
    sources["land_cover"]["fetch"]["optional"] = False
    assert fetch.run(["land_cover"], tmp_path / "c", tmp_path / "r", sources) == 1


def test_sources_have_fetch_blocks():
    s = fetch.load_sources()
    assert s["elevation"]["fetch"]["kind"] == "copernicus_tiles"
    assert s["land_cover"]["fetch"]["optional"] is True
    with pytest.raises(fetch.FetchError):
        fetch._files_for("x", {"kind": "nope"}, None)
