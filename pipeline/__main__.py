"""Entry point.

    python3 -m pipeline build                    # grids at 15, 20, 30, 40 miles (no downloads needed)
    python3 -m pipeline build --hex-miles 30     # one size
    python3 -m pipeline fetch --layers elevation,land_cover --cache DIR   # pipeline-fetch workflow
    python3 -m pipeline build --cache DIR        # also terrain and heightmap from the sources
    python3 -m pipeline build --analysis pipeline/out/analysis-250m.npz   # terrain from a saved analysis grid
    python3 -m pipeline check                    # rebuild in memory, fail if data/hex/ is stale

Run from the repo root (it reads node_modules/ and writes data/hex/ and pipeline/out/).
Without --cache or --analysis, build leaves the terrain files as they are, and check only
confirms they match the grid files (same hexes, shares that add up).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import zipfile
from pathlib import Path

import numpy as np

from . import fetch, grid, output, terrain

DEFAULT_SIZES = (15, 20, 30, 40)
SOURCES_TEXT = {
    "elevation": "Copernicus DEM GLO-90 (AWS open data, copernicus-dem-90m)",
    "land_cover": "Annual NLCD Collection 1.1 land cover, 2021 (USGS; Source Cooperative mirror)",
}
# Rule variants printed by --diagnose, so a single workflow run shows how sensitive the
# classes are to the thresholds.
VARIANTS = {
    "loose": {"mountain_relief_m": 250.0, "mountain_slope_deg": 6.0, "hill_relief_m": 80.0, "hill_slope_deg": 2.5},
    "strict": {"mountain_relief_m": 400.0, "mountain_slope_deg": 10.0, "hill_relief_m": 120.0, "hill_slope_deg": 4.0},
}


def grid_path(root: Path, miles: float) -> Path:
    return root / "data" / "hex" / f"grid-{miles:g}mi.json"


def terrain_path(root: Path, miles: float) -> Path:
    return root / "data" / "hex" / f"terrain-{miles:g}mi.json"


def analysis_path(root: Path, cell: float) -> Path:
    return root / "pipeline" / "out" / f"analysis-{cell:g}m.npz"


def render_grids(root: Path, sizes, sea_miles: float):
    files: dict[Path, str] = {}
    grids, summary = {}, {}
    for m in sizes:
        g = grid.build(root, m, sea_miles=sea_miles)
        grids[m] = g
        files[grid_path(root, m)] = output.dumps_grid(g)
        summary[f"{m:g}"] = g["meta"]["counts"]
    if tuple(sizes) == DEFAULT_SIZES:
        files[root / "data" / "hex" / "counts.json"] = (
            json.dumps(summary, sort_keys=True, indent=1) + "\n"
        )
    return files, grids


def _landcover_source(cache: Path) -> str | None:
    d = cache / "land_cover"
    if not d.exists():
        return None
    for p in sorted(d.iterdir()):
        if p.suffix.lower() in (".tif", ".img"):
            return str(p)
        if p.suffix.lower() == ".zip":
            with zipfile.ZipFile(p) as z:
                for n in sorted(z.namelist()):
                    if n.lower().endswith((".img", ".tif")):
                        return f"/vsizip/{p}/{n}"
    return None


def make_analysis(root: Path, cache: Path, cell: float) -> dict:
    tiles = sorted((cache / "elevation" / "tiles").glob("*.tif"))
    if not tiles:
        raise SystemExit(f"no elevation tiles in {cache}/elevation/tiles: run fetch first")
    lc = _landcover_source(cache)
    layers = grid.load_layers(root, margin_m=0.0)
    full = grid.load_layers(root, margin_m=terrain.ANALYSIS_MARGIN_M + 10_000)
    print(f"analysis: {len(tiles)} DEM tiles, land cover: {lc or 'none'}", flush=True)
    a = terrain.analysis(tiles, lc, full.land, layers.five.bounds, cell=cell,
                         margin_m=terrain.ANALYSIS_MARGIN_M)
    a["sources"] = np.array(["elevation"] + ([f"land_cover:{Path(lc).name}"] if lc else []))
    return a


def _source_text(s: str) -> str:
    name, _, detail = s.partition(":")
    return SOURCES_TEXT[name] + (f", {detail}" if detail else "")


def render_terrain(root: Path, a: dict, grids: dict, heightmap_m: float,
                   rules=terrain.RULES) -> dict[Path, bytes]:
    files: dict[Path, bytes] = {}
    used = [str(s) for s in a.get("sources", ["elevation"])]
    g = terrain.unpack_grid(a)
    summary = {}
    for m, gr in grids.items():
        t = terrain.hex_terrain(a, gr["hexes"], m, rules)
        meta = {
            "format": "rome-hex-terrain/1",
            "hexMiles": m,
            "grid": grid_path(root, m).name,
            "classes": list(terrain.CLASSES),
            "rules": rules,
            "analysisCellM": g.cell,
            "landCover": any(s.startswith("land_cover") for s in used),
            "sources": [_source_text(s) for s in used],
            "units": "elevations in metres above sea level (EGM2008 geoid); slopeMean in degrees; terrain shares are fractions of hex area and sum to the grid file's land share",
            "hexesWithoutCells": t["no_cells"],
        }
        files[terrain_path(root, m)] = output.dumps_grid(
            {"meta": meta, "hexes": t["records"]}).encode()
        summary[f"{m:g}"] = _terrain_summary(t["records"], gr["hexes"])
    val, hm = terrain.heightmap(a, heightmap_m)
    files[root / "data" / "hex" / "heightmap.png"] = terrain.png16(val)
    files[root / "data" / "hex" / "heightmap.json"] = (
        json.dumps(hm, sort_keys=True, indent=1) + "\n").encode()
    files[root / "pipeline" / "out" / "terrain-summary.json"] = (
        json.dumps(summary, sort_keys=True, indent=1) + "\n").encode()
    return files


def _terrain_summary(records, hexes) -> dict:
    """Area-weighted class totals over five-state land, for the PR and README."""
    tot = {c: 0.0 for c in terrain.CLASSES}
    land = 0.0
    for t, h in zip(records, hexes):
        f = sum(h["states"].values())
        if f <= 0 or h["land"] <= 0:
            continue
        land += f
        for c, v in t["terrain"].items():
            tot[c] += v * f / h["land"]
    return {c: round(v / land, 4) for c, v in tot.items()} if land else {}


def validate_terrain(path: Path, hexes: list[dict]) -> list[str]:
    """Problems with a committed terrain file, judged against its grid file."""
    if not path.exists():
        return []
    lines = path.read_text(encoding="utf-8").splitlines()
    recs = [json.loads(line.rstrip(",")) for line in lines[1:-1]]
    errs = []
    if [r["id"] for r in recs] != [h["id"] for h in hexes]:
        errs.append(f"{path.name}: hex ids differ from the grid file")
        return errs
    for r, h in zip(recs, hexes):
        if abs(sum(r["terrain"].values()) - h["land"]) > 2e-3:
            errs.append(f"{path.name}: hex {r['id']} shares do not add up to land {h['land']}")
            break
    return errs


def emit_log(root: Path, paths) -> None:
    """Print the outputs as a base64 tar.gz between markers, so they can be read back from the
    job log (agent sessions cannot reach the artifact storage host)."""
    import base64
    import hashlib
    import io
    import tarfile

    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for p in sorted(paths, key=lambda x: x.as_posix()):
            if p.exists() and "grid-" not in p.name and p.name != "counts.json":
                tar.add(p, arcname=p.relative_to(root).as_posix())
        for p in sorted((root / "pipeline" / "out").glob("fetch-*.json")):
            tar.add(p, arcname=p.relative_to(root).as_posix())
    data = buf.getvalue()
    text = base64.b64encode(data).decode()
    print(f"BEGIN-OUTPUTS sha256={hashlib.sha256(data).hexdigest()} bytes={len(data)}")
    for i in range(0, len(text), 76):
        print("B64 " + text[i:i + 76])
    print("END-OUTPUTS", flush=True)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="pipeline")
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--layers", required=True)
    f.add_argument("--cache", type=Path, required=True)
    f.add_argument("--root", type=Path, default=Path("."))
    for name in ("build", "check"):
        s = sub.add_parser(name)
        s.add_argument("--hex-miles", type=float, nargs="*", default=list(DEFAULT_SIZES))
        s.add_argument("--sea-miles", type=float, default=60.0)
        s.add_argument("--root", type=Path, default=Path("."))
        s.add_argument("--cache", type=Path, default=None)
        s.add_argument("--analysis", type=Path, default=None)
        s.add_argument("--cell-m", type=float, default=250.0)
        s.add_argument("--heightmap-m", type=float, default=2000.0)
        s.add_argument("--rules", type=json.loads, default={},
                       help="JSON object overriding terrain.RULES values")
        s.add_argument("--diagnose", action="store_true",
                       help="print rule variants' class totals and the outputs (base64) to the log")
    a = p.parse_args(argv)
    if a.cmd == "fetch":
        # Commas, plus signs or spaces separate layers. The workflow puts the layer list in an
        # actions/cache key, which may not contain commas, so use "elevation+land_cover" there.
        layers = [x for x in re.split(r"[,+\s]+", a.layers) if x]
        return fetch.run(layers, a.cache, a.root)

    sizes = tuple(int(m) if float(m).is_integer() else m for m in a.hex_miles)
    texts, grids = render_grids(a.root, sizes, a.sea_miles)
    files: dict[Path, bytes] = {k: v.encode() for k, v in texts.items()}

    an = None
    if a.cache is not None:
        an = make_analysis(a.root, a.cache, a.cell_m)
        terrain.save(analysis_path(a.root, a.cell_m), an)
    else:
        ap = a.analysis or analysis_path(a.root, a.cell_m)
        if a.analysis is not None or (a.cmd == "check" and ap.exists()):
            an = terrain.load(ap)
    if an is not None:
        rules = {**terrain.RULES, **a.rules}
        files.update(render_terrain(a.root, an, grids, a.heightmap_m, rules))
        if a.diagnose:
            for name, v in VARIANTS.items():
                vf = render_terrain(a.root, an, {30: grids[30]} if 30 in grids else grids,
                                    a.heightmap_m, {**rules, **v})
                for path, data in vf.items():
                    if path.name.startswith("terrain-"):
                        files[a.root / "pipeline" / "out" / "variants" / f"{name}-{path.name}"] = data

    stale, errs = [], []
    if an is None:
        for m, g in grids.items():
            errs += validate_terrain(terrain_path(a.root, m), g["hexes"])
    for path, data in files.items():
        if a.cmd == "build":
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            print(f"wrote {path} ({len(data):,} bytes)")
        elif "pipeline/out" in path.as_posix():
            continue
        elif not path.exists() or path.read_bytes() != data:
            stale.append(path)
    if a.cmd == "build" and a.diagnose:
        emit_log(a.root, [p for p in files if p.suffix in (".json", ".png")])
    if stale:
        print("stale outputs, run `python3 -m pipeline build`:", *stale, sep="\n  ")
    for e in errs:
        print(e)
    return 1 if stale or errs else 0


if __name__ == "__main__":
    sys.exit(main())
