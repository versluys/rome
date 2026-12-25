"""Entry point.

    python3 -m pipeline build                    # grids at 10, 15, 20, 30, 40 miles (no downloads needed)
    python3 -m pipeline build --hex-miles 30     # one size
    python3 -m pipeline fetch --layers elevation,land_cover --cache DIR   # pipeline-fetch workflow
    python3 -m pipeline build --cache DIR        # also terrain and heightmap from the sources
    python3 -m pipeline build --analysis pipeline/out/analysis-250m.npz   # terrain from a saved analysis grid
    python3 -m pipeline network                  # regions, roads and peaks (no downloads needed)
    python3 -m pipeline movement                 # what each hex costs to cross, and harbors (no downloads needed)
    python3 -m pipeline resources                # yields, ore sites, claims (no downloads needed)
    python3 -m pipeline settlements              # towns, villages and starting sizes (no downloads needed)
    python3 -m pipeline build --battlefields averages   # average battle maps and fords (no downloads needed)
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
import yaml

from . import battlefields, fetch, grid, ground, lakes, movement, network, output, passable, resources, rivers, settlements, terrain

DEFAULT_SIZES = (10, 15, 20, 30, 40)
SOURCES_TEXT = {
    "elevation": "Copernicus DEM GLO-90 (AWS open data, copernicus-dem-90m)",
    "land_cover": "Annual NLCD Collection 1.1 land cover, 2021 (USGS; Source Cooperative mirror)",
}


def grid_path(root: Path, miles: float) -> Path:
    return root / "data" / "hex" / f"grid-{miles:g}mi.json"


def terrain_path(root: Path, miles: float) -> Path:
    return root / "data" / "hex" / f"terrain-{miles:g}mi.json"


def lakes_path(root: Path) -> Path:
    return root / "data" / "hex" / "lakes.json"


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


def render_lakes(root: Path, a: dict, cache: Path | None) -> tuple[dict[Path, bytes], np.ndarray | None]:
    """lakes.json (rebuilt when the Natural Earth files are in the cache) and the lake cell mask.
    The mask is always rasterised from the file's own rounded polygons, so a later build from
    a saved analysis grid gives the same terrain bytes."""
    files: dict[Path, bytes] = {}
    text = None
    ne_dir = cache / "lakes_modern" if cache is not None else None
    if ne_dir is not None and ne_dir.exists():
        playable = grid.load_layers(root, margin_m=0.0).playable  # five states and regions (issue #179)
        text, _, _ = lakes.build(a, lakes.read_ne(ne_dir), playable)
        files[lakes_path(root)] = text.encode()
    elif lakes_path(root).exists():
        text = lakes_path(root).read_text(encoding="utf-8")
    if text is None:
        return files, None
    recs = lakes.parse(text)
    return files, lakes.water_mask(recs, terrain.unpack_grid(a), a["land"])


def hand_terrain(root: Path, g) -> list[tuple]:
    """Cell masks for the `terrain_by_hand` overrides: (mask, class, classes to keep)."""
    path = root / "pipeline" / "overrides.yaml"
    if not path.exists():
        return []
    items = yaml.safe_load(path.read_text(encoding="utf-8"))["overrides"]
    items = [o for o in items if o["kind"] == "terrain_by_hand"]
    if not items:
        return []
    layers = grid.load_layers(root, margin_m=0.0)
    return [(terrain.land_mask(layers.regions[o["region"]].buffer(o.get("grow_m", 0)).difference(layers.five), g),
             o["class"], o["keep"]) for o in items]


def render_terrain(root: Path, a: dict, grids: dict, heightmap_m: float,
                   rules=terrain.RULES, water=None) -> dict[Path, bytes]:
    files: dict[Path, bytes] = {}
    used = [str(s) for s in a.get("sources", ["elevation"])]
    g = terrain.unpack_grid(a)
    summary = {}
    hand = hand_terrain(root, g)
    for m, gr in grids.items():
        t = terrain.hex_terrain(a, gr["hexes"], m, rules, water, hand=hand)
        report = passable.wall_report(t["records"], gr["hexes"], m, rules)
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
            "lakes": "lakes.json" if water is not None else "NLCD open water",
            "impassable": {
                "rule": "high hexes are impassable for armies on foot (Eric, Dec 20): alpine (elevMean >= imp_alpine_elev_m and mountains >= imp_alpine_mountain_share of dry land) or rugged (elevMean >= imp_rugged_elev_m, mountains >= imp_rugged_mountain_share of dry land, slopeMean >= imp_rugged_slope_deg); hexes on a named pass route (pipeline/passes.yaml) stay passable; hand overrides in pipeline/passability.yaml decide last (record field override)",
                **report,
            },
        }
        files[terrain_path(root, m)] = output.dumps_grid(
            {"meta": meta, "hexes": t["records"]}).encode()
        summary[f"{m:g}"] = {**_terrain_summary(t["records"], gr["hexes"]), "impassable": report}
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
    meta = json.loads(lines[0][len('{"meta":'):-len(',"hexes":[')])
    if all("impassable" in r for r in recs):
        rules = {**terrain.RULES, **meta.get("rules", {})}
        want = [{k: v for k, v in r.items() if k not in ("impassable", "passes", "override")} for r in recs]
        passable.annotate(want, hexes, meta["hexMiles"], rules)
        bad = [r["id"] for r, w in zip(recs, want)
               if r["impassable"] != w["impassable"] or r.get("passes") != w.get("passes")
               or r.get("override") != w.get("override")]
        if bad:
            errs.append(f"{path.name}: impassable, passes or override differ from the rule, passes.yaml and passability.yaml at {len(bad)} hexes, first {bad[0]}")
    return errs


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="pipeline")
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--layers", required=True)
    f.add_argument("--cache", type=Path, required=True)
    f.add_argument("--root", type=Path, default=Path("."))
    n = sub.add_parser("network", help="regions, roads and peaks, from committed files only")
    n.add_argument("--check", action="store_true")
    n.add_argument("--root", type=Path, default=Path("."))
    mv = sub.add_parser("movement", help="what each hex costs to cross, from committed files only")
    mv.add_argument("--root", type=Path, default=Path("."))
    n = sub.add_parser("resources", help="yields, ore sites and claims, from committed files only")
    n.add_argument("--check", action="store_true")
    n.add_argument("--root", type=Path, default=Path("."))
    st = sub.add_parser("settlements", help="towns, villages and starting sizes, from committed files only")
    st.add_argument("--root", type=Path, default=Path("."))
    for name in ("build", "check"):
        s = sub.add_parser(name)
        s.add_argument("--hex-miles", type=float, nargs="*", default=list(DEFAULT_SIZES))
        s.add_argument("--sea-miles", type=float, default=60.0)
        s.add_argument("--root", type=Path, default=Path("."))
        s.add_argument("--cache", type=Path, default=None)
        s.add_argument("--analysis", type=Path, default=None)
        s.add_argument("--cell-m", type=float, default=250.0)
        s.add_argument("--heightmap-m", type=float, default=500.0)
        s.add_argument("--ground", action="store_true", help="also build the close-up ground tiles (needs --cache)")
        s.add_argument("--ground-sample", default=None, help="only raw arrays for these tiles, 'col,row;col,row' (for tuning)")
        s.add_argument("--rivers-only", action="store_true", help="only read the rivers from --cache (issue #204)")
        s.add_argument("--resources-only", action="store_true", help="only read soils, climate, wine and ores from --cache (issue #216)")
        s.add_argument("--battlefields", choices=("scout", "raw", "build", "averages", "tags"), help="only the battlefields, from --cache; averages and tags need no cache (issues #218, #229)")
        s.add_argument("--rules", type=json.loads, default={},
                       help="JSON object overriding terrain.RULES values")
    a = p.parse_args(argv)
    if a.cmd == "network":
        return network.run(a.root, a.check)
    if a.cmd == "movement":
        return movement.run(a.root)
    if a.cmd == "settlements":
        return settlements.run(a.root)
    if a.cmd == "resources":
        return resources.run(a.root, a.check)
    if a.cmd == "fetch":
        # Commas, plus signs or spaces separate layers. The workflow puts the layer list in an
        # actions/cache key, which may not contain commas, so use "elevation+land_cover" there.
        layers = [x for x in re.split(r"[,+\s]+", a.layers) if x]
        return fetch.run(layers, a.cache, a.root)

    if a.cmd == "build" and a.battlefields:
        return battlefields.run(a.root, a.cache, a.battlefields)
    if a.cmd == "build" and a.rivers_only:
        return rivers.extract(a.root, a.cache)

    if a.cmd == "build" and a.resources_only:
        return resources.extract(a.root, a.cache)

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
        lake_files, water = render_lakes(a.root, an, a.cache)
        files.update(lake_files)
        files.update(render_terrain(a.root, an, grids, a.heightmap_m, rules, water))

    if a.cmd == "build" and an is not None:
        for path, data in files.items():  # the steps below read these back
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        files.update({p: t.encode() for p, t in network.build(a.root).items()})  # follow the new ground
    if a.cmd == "build" and a.cache is not None:
        for sample in ([None] if a.ground else []) + ([a.ground_sample] if a.ground_sample else []):
            files.update(ground.build(a.root, sorted((a.cache / "elevation" / "tiles").glob("*.tif")), _landcover_source(a.cache), sample))

    stale, errs = [], []
    if an is None:
        for m, g in grids.items():
            errs += validate_terrain(terrain_path(a.root, m), g["hexes"])
        errs += lakes.validate(lakes_path(a.root))
        errs += network.validate(a.root)
        errs += resources.validate(a.root)
        errs += settlements.validate(a.root)
    for path, data in files.items():
        if a.cmd == "build":
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            print(f"wrote {path} ({len(data):,} bytes)")
        elif "pipeline/out" in path.as_posix():
            continue
        elif not path.exists() or path.read_bytes() != data:
            stale.append(path)
    if stale:
        print("stale outputs, run `python3 -m pipeline build`:", *stale, sep="\n  ")
    for e in errs:
        print(e)
    return 1 if stale or errs else 0


if __name__ == "__main__":
    sys.exit(main())
