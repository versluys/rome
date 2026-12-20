"""Deterministic JSON writer: sorted keys, no spaces, one hex per line, no timestamps."""

from __future__ import annotations

import json
from pathlib import Path


def dumps_grid(grid: dict) -> str:
    def enc(o):
        return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=True)

    lines = ['{"meta":' + enc(grid["meta"]) + ',"hexes":[']
    lines.append(",\n".join(enc(h) for h in grid["hexes"]))
    lines.append("]}")
    return "\n".join(lines) + "\n"


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
