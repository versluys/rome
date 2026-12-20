"""Entry point.

    python3 -m pipeline build                    # all candidate sizes: 15, 20, 30, 40 miles
    python3 -m pipeline build --hex-miles 30     # one size
    python3 -m pipeline check                    # rebuild in memory, fail if data/hex/ is stale

Run from the repo root (it reads node_modules/ and writes data/hex/).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import grid, output

DEFAULT_SIZES = (15, 20, 30, 40)


def grid_path(root: Path, miles: float) -> Path:
    return root / "data" / "hex" / f"grid-{miles:g}mi.json"


def render_all(root: Path, sizes, sea_miles: float) -> dict[Path, str]:
    files: dict[Path, str] = {}
    summary = {}
    for m in sizes:
        g = grid.build(root, m, sea_miles=sea_miles)
        files[grid_path(root, m)] = output.dumps_grid(g)
        summary[f"{m:g}"] = g["meta"]["counts"]
    if tuple(sizes) == DEFAULT_SIZES:
        files[root / "data" / "hex" / "counts.json"] = (
            json.dumps(summary, sort_keys=True, indent=1) + "\n"
        )
    return files


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="pipeline")
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("build", "check"):
        s = sub.add_parser(name)
        s.add_argument("--hex-miles", type=float, nargs="*", default=list(DEFAULT_SIZES))
        s.add_argument("--sea-miles", type=float, default=60.0)
        s.add_argument("--root", type=Path, default=Path("."))
    a = p.parse_args(argv)
    sizes = tuple(int(m) if float(m).is_integer() else m for m in a.hex_miles)
    files = render_all(a.root, sizes, a.sea_miles)
    stale = []
    for path, text in files.items():
        if a.cmd == "build":
            output.write(path, text)
            print(f"wrote {path} ({len(text.encode()):,} bytes)")
        elif not path.exists() or path.read_text(encoding="utf-8") != text:
            stale.append(path)
    if stale:
        print("stale outputs, run `python3 -m pipeline build`:", *stale, sep="\n  ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
