"""Download source layers into a local cache (issue #153).

    python3 -m pipeline fetch --layers elevation,land_cover --cache .source-cache

It runs in the `pipeline-fetch` GitHub Actions workflow, never in an agent session (those
reach only PyPI, npm and GitHub). Each layer's `fetch` block in `sources.yaml` says how to
download it. Files already in the cache with the recorded size are skipped. Every file's
size and SHA-256 go into `<cache>/<layer>/manifest.json` and `pipeline/out/fetch-<layer>.json`.
When `pipeline/locks/<layer>.json` exists (a manifest committed from an earlier run), every
file must match it, so a changed upstream file fails the fetch instead of changing outputs.

A layer marked `optional: true` that cannot be downloaded is reported and skipped; the build
then works without it and says so in its outputs.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
USER_AGENT = "rome-pipeline/1 (build-time data fetch)"


class FetchError(RuntimeError):
    pass


def load_sources(path: Path = HERE / "sources.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))["layers"]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


# A server that sends less than this on average after a minute has stalled: try again, or the next mirror.
STALL_BYTES_PER_S = 50_000


def download(url: str, dest: Path, retries: int = 4) -> None:
    """Stream url to dest through a temporary file, with retries and backoff."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".part")
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            start = time.monotonic()
            with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
                while part := r.read1(1 << 20):
                    f.write(part)
                    spent = time.monotonic() - start
                    if spent > 60 and f.tell() < STALL_BYTES_PER_S * spent:
                        raise TimeoutError(f"stalled at {f.tell():,} bytes after {spent:.0f} s")
            tmp.replace(dest)
            print(f"got {dest.name}: {dest.stat().st_size:,} bytes in {time.monotonic() - start:.0f} s", flush=True)
            return
        except (urllib.error.URLError, OSError, TimeoutError) as e:
            last = e
            print(f"{url}: try {attempt + 1}: {e}", flush=True)
            if isinstance(e, urllib.error.HTTPError) and e.code in (403, 404):
                break
            time.sleep(2**attempt)
    tmp.unlink(missing_ok=True)
    raise FetchError(f"{url}: {last}")


def fetch_any(urls: list[str], dest: Path) -> None:
    """The first of a file's addresses that works (a `files` entry may list `mirrors`)."""
    errors = []
    for u in urls:
        try:
            return download(u, dest)
        except FetchError as e:
            errors.append(str(e))
    raise FetchError("; ".join(errors))


def copernicus_tile_names(spec: dict, tile_list: list[str]) -> list[str]:
    """Tiles from the bucket's tile list whose south-west corner is inside the spec's ranges.
    Ocean has no tiles, so the tile list leaves those out."""
    lat0, lat1 = spec["lat"]
    w0, w1 = spec["lon_west"]
    res = spec["resolution_code"]
    want = set()
    for lat in range(lat0, lat1 + 1):
        for w in range(w0, w1 + 1):
            ns = f"N{lat:02d}" if lat >= 0 else f"S{-lat:02d}"
            want.add(f"Copernicus_DSM_COG_{res}_{ns}_00_W{w:03d}_00_DEM")
    names = {t.strip() for t in tile_list if t.strip()}
    return sorted(want & names)


def newest(keys: list[str], pattern: str) -> str:
    """The key matching `pattern` with the highest version number (the pattern's one group)."""
    import re

    hits = [(int(m.group(1)), k) for k in keys if (m := re.search(pattern, k))]
    if not hits:
        raise FetchError(f"no file matches {pattern}; the listing has {len(keys)} keys, for example {keys[:3]}")
    return max(hits)[1]


def s3_files(layer: str, spec: dict, cache: Path) -> list[tuple[str, str]]:
    """Files picked from a public bucket's listing: for each prefix, the newest match of each
    pattern. The lock file then pins what was picked."""
    import urllib.parse
    import xml.etree.ElementTree as ET

    out = []
    for prefix in spec["prefixes"]:
        keys, token = [], None
        while True:
            q = {"list-type": "2", "prefix": prefix["path"], **({"continuation-token": token} if token else {})}
            dest = cache / layer / "listing.xml"
            download(f"{spec['bucket']}/?{urllib.parse.urlencode(q)}", dest)
            root = ET.parse(dest).getroot()
            ns = root.tag[:root.tag.index("}") + 1] if root.tag.startswith("{") else ""
            keys += [e.findtext(f"{ns}Key") for e in root.iter(f"{ns}Contents")]
            token = root.findtext(f"{ns}NextContinuationToken")
            if not token:
                break
        for pattern in spec["patterns"]:
            k = newest(keys, pattern.replace("{unit}", str(prefix["unit"])))
            out.append((f"{spec['bucket']}/{urllib.parse.quote(k)}", k.rsplit("/", 1)[1]))
    return out


def _files_for(layer: str, spec: dict, cache: Path) -> list[tuple[str, str]]:
    """(url, relative path in the layer cache) for every file of a layer."""
    kind = spec["kind"]
    if kind == "copernicus_tiles":
        base = spec["base"].rstrip("/")
        list_path = cache / layer / "tileList.txt"
        if not list_path.exists():
            download(f"{base}/{spec['tile_list']}", list_path)
        names = copernicus_tile_names(spec, list_path.read_text(encoding="utf-8").splitlines())
        if not names:
            raise FetchError(f"{layer}: no tiles matched")
        return [(f"{base}/{n}/{n}.tif", f"tiles/{n}.tif") for n in names]
    if kind == "single_file":
        return [(spec["url"], spec["file"])]
    if kind == "s3_listing":
        return s3_files(layer, spec, cache)
    if kind == "files":
        return [(f["url"], f["file"]) for f in spec["files"]]
    raise FetchError(f"{layer}: unknown fetch kind {kind!r}")


def _single_file_candidates(spec: dict) -> list[dict]:
    """A single_file layer may list fallbacks under `candidates` (tried in order)."""
    return [spec] + list(spec.get("candidates", []))


def fetch_layer(layer: str, spec: dict, cache: Path, lock: dict | None, workers: int = 16) -> dict:
    files = None
    if spec["kind"] == "single_file":
        errors = []
        for cand in _single_file_candidates(spec):
            c = {**spec, **cand, "kind": "single_file"}
            try:
                rel = c["file"]
                dest = cache / layer / rel
                if not dest.exists():
                    download(c["url"], dest)
                files = [(c["url"], rel)]
                break
            except FetchError as e:
                errors.append(str(e))
        if files is None:
            raise FetchError(f"{layer}: every candidate failed: " + "; ".join(errors))
    else:
        files = _files_for(layer, spec, cache)
    known = {f["path"]: f for f in (lock or {}).get("files", [])}
    mirrors = {f["file"]: f.get("mirrors", []) for f in spec.get("files", [])}

    def one(item):
        url, rel = item
        dest = cache / layer / rel
        k = known.get(rel)
        if not (dest.exists() and (k is None or dest.stat().st_size == k["bytes"])):
            fetch_any([url, *mirrors.get(rel, [])], dest)
        digest = sha256(dest)
        if k is not None and digest != k["sha256"]:
            raise FetchError(f"{layer}/{rel}: checksum differs from pipeline/locks/{layer}.json")
        return {"path": rel, "url": url, "bytes": dest.stat().st_size, "sha256": digest}

    with ThreadPoolExecutor(max_workers=workers) as ex:
        entries = sorted(ex.map(one, files), key=lambda e: e["path"])
    if lock is not None:
        missing = set(known) - {e["path"] for e in entries}
        if missing:
            raise FetchError(f"{layer}: lock lists files no longer fetched: {sorted(missing)[:5]}")
    manifest = {"layer": layer, "files": entries, "total_bytes": sum(e["bytes"] for e in entries)}
    text = json.dumps(manifest, sort_keys=True, indent=1) + "\n"
    (cache / layer / "manifest.json").write_text(text, encoding="utf-8")
    return manifest


def run(layers: list[str], cache: Path, root: Path, sources: dict | None = None) -> int:
    sources = sources or load_sources()
    out = root / "pipeline" / "out"
    out.mkdir(parents=True, exist_ok=True)
    failed = 0
    for layer in layers:
        spec = (sources.get(layer) or {}).get("fetch")
        if not spec:
            print(f"{layer}: no fetch block in sources.yaml", file=sys.stderr)
            return 2
        lock_path = root / "pipeline" / "locks" / f"{layer}.json"
        lock = json.loads(lock_path.read_text()) if lock_path.exists() else None
        try:
            m = fetch_layer(layer, spec, cache, lock)
        except FetchError as e:
            if spec.get("optional"):
                print(f"{layer}: optional layer skipped: {e}", file=sys.stderr)
                (out / f"fetch-{layer}.json").write_text(
                    json.dumps({"layer": layer, "skipped": str(e)}, indent=1) + "\n"
                )
                continue
            print(f"{layer}: {e}", file=sys.stderr)
            failed += 1
            continue
        shutil.copyfile(cache / layer / "manifest.json", out / f"fetch-{layer}.json")
        print(f"{layer}: {len(m['files'])} files, {m['total_bytes'] / 1e6:,.1f} MB")
    return 1 if failed else 0
