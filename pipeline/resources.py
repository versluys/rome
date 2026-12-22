"""What each hex can produce (issue #216, spiral 4): grain, timber, cattle, wine and ore sites.

Two steps:

1. `extract` runs in the pipeline-fetch workflow (`build --resources-only`). It reads the soil map,
   land cover, climate, wine appellations and mineral records, and writes two small files:
   `data/hex/resource-inputs-10mi.json` (measured facts per hex, no judgment) and
   `data/hex/mrds-sites.json` (the mineral records worth choosing from).
2. `build` (`python3 -m pipeline resources`) turns those and `resources.yaml` into
   `data/hex/resources-10mi.json`. It needs no download, so weights can change in any session.
"""

from __future__ import annotations

import csv
import io
import json
import re
import zipfile
from pathlib import Path

import numpy as np
import yaml

from . import grid, lakes, network, project, terrain

HERE = Path(__file__).resolve().parent
MILES = network.MILES
STATES = {"California": "CA", "Oregon": "OR", "Washington": "WA", "Nevada": "NV", "Idaho": "ID"}
ORES = ("gold", "silver", "copper", "tin", "iron")
CLASSES = 4  # land capability classes 1 to 4 can be ploughed; 5 to 8 cannot
NLCD = {"forest": (41, 42, 43, 90), "oak": (41, 43), "shrub": (52,), "grass": (21, 22, 23, 24, 71, 81, 82), "bare": (31,)}
# Shares are thousandths of the hex, over playable land that is not lake.
COLUMNS = ["id", "land", "k1", "k2", "k3", "k4", "f1", "f2", "f3", "f4", "rain", "gdd5", "gdd10", "cold",
           "forest", "wood", "woodKnown", "graze", "oak", "forage", "forageKnown", "ava", "avaSmall", "vineRain"]


def config(path: Path = HERE / "resources.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


# ---- step 1: the sources


def _rows(z: zipfile.ZipFile, name: str) -> list[list[str]]:
    hit = sorted(n for n in z.namelist() if n.lower().endswith("/tabular/" + name))
    if not hit:
        raise SystemExit(f"{name} not in the soil archive; it has {sorted(z.namelist())[:80]}")
    return list(csv.reader(io.StringIO(z.read(hit[0]).decode("latin-1")), delimiter="|", quotechar='"'))


def soil_table(z: zipfile.ZipFile, table: str, columns: list[str]) -> list[dict]:
    """Columns of one STATSGO2 table. The archive's own mstab and mstabcol files say which file holds
    a table and where each column sits, so nothing here depends on remembered positions."""
    head = [r for r in _rows(z, "mstab.txt") if r[0] == table]
    if not head:
        raise SystemExit(f"no table {table}: {[r[0] for r in _rows(z, 'mstab.txt')]}")
    file = [c for c in head[0] if c][-1]  # iefilename, the last column
    at = {r[2]: int(r[1]) - 1 for r in _rows(z, "mstabcol.txt") if r[0] == table}
    missing = [c for c in columns if c not in at]
    if missing:
        raise SystemExit(f"{table}: no column {missing}; it has {sorted(at)}")
    return [{c: r[at[c]] for c in columns} for r in _rows(z, file + ".txt") if r]


def _num(s: str) -> float | None:
    try:
        return float(s)
    except ValueError:
        return None


def soil_units(z: zipfile.ZipFile) -> dict[str, dict]:
    """Per map unit: the share in each ploughable capability class, forest growth (cubic feet per acre
    per year) and range production (pounds per acre in a normal year), each with the share that has it.

    A soil's class is the better of its irrigated and non-irrigated class. The non-irrigated class
    already marks a soil down for a dry climate, and rain is a separate factor here, so using it alone
    would count drought twice; the better class says what the soil is worth when it has water."""
    growth: dict[str, float] = {}
    for r in soil_table(z, "coforprod", ["cokey", "fprod_r"]):
        v = _num(r["fprod_r"])
        if v is not None:
            growth[r["cokey"]] = max(v, growth.get(r["cokey"], 0.0))
    units: dict[str, dict] = {}
    for r in soil_table(z, "component", ["mukey", "cokey", "comppct_r", "nirrcapcl", "irrcapcl", "rsprod_r"]):
        pct = _num(r["comppct_r"]) or 0.0
        u = units.setdefault(r["mukey"], {"pct": 0.0, "k": [0.0] * CLASSES, "wood": 0.0, "woodPct": 0.0, "range": 0.0, "rangePct": 0.0})
        u["pct"] += pct
        cls = [int(c) for c in (r["nirrcapcl"], r["irrcapcl"]) if c.strip().isdigit()]
        if cls and min(cls) <= CLASSES:
            u["k"][min(cls) - 1] += pct
        if r["cokey"] in growth:
            u["wood"] += pct * growth[r["cokey"]]
            u["woodPct"] += pct
        v = _num(r["rsprod_r"])
        if v is not None:
            u["range"] += pct * v
            u["rangePct"] += pct
    for u in units.values():
        t = u["pct"] or 1.0
        u["k"] = [k / t for k in u["k"]]
        u["wood"] = u["wood"] / u["woodPct"] if u["woodPct"] else 0.0
        u["range"] = u["range"] / u["rangePct"] if u["rangePct"] else 0.0
        u["woodPct"] /= t
        u["rangePct"] /= t
    return units


def read_soils(cache: Path) -> tuple[list, list[dict]]:
    """Projected polygons and their map unit records, for all five states."""
    import shapely
    from pyogrio.raw import read

    geoms, recs = [], []
    for p in sorted(cache.glob("*.zip")):
        with zipfile.ZipFile(p) as z:
            units = soil_units(z)
            shp = next(n for n in sorted(z.namelist()) if "/spatial/gsmsoilmu_a_" in n.lower() and n.lower().endswith(".shp"))
        meta, _, wkb, data = read(f"/vsizip/{p}/{shp}")
        key = [str(f).lower() for f in meta["fields"]].index("mukey")
        n = 0
        for g, k in zip(shapely.from_wkb(wkb), data[key]):
            if str(k) in units:
                geoms.append(project.project_geom(g))
                recs.append(units[str(k)])
                n += 1
        print(f"{p.name}: {len(units)} map units, {n} of {len(wkb)} polygons matched, "
              f"forest growth on {sum(u['woodPct'] > 0 for u in units.values())}, range production on {sum(u['rangePct'] > 0 for u in units.values())}", flush=True)
    return geoms, recs


def burn(shapes, g, dtype=np.int32, fill=0) -> np.ndarray:
    from rasterio.features import rasterize

    return rasterize(shapes, out_shape=(g.height, g.width), transform=g.transform, fill=fill, dtype=dtype)


def tif_in(path: Path) -> str:
    """The raster inside a PRISM zip, as GDAL opens it."""
    with zipfile.ZipFile(path) as z:
        return f"/vsizip/{path}/" + next(n for n in sorted(z.namelist()) if n.endswith((".tif", ".bil")))


def warp_climate(path: Path, g) -> np.ndarray:
    """A global raster on the analysis grid, in real units (the file's own scale and offset)."""
    import rasterio
    from rasterio.warp import Resampling, reproject, transform_bounds
    from rasterio.windows import Window, from_bounds

    out = np.full((g.height, g.width), np.nan, np.float32)
    with rasterio.open(str(path)) as src:
        b = transform_bounds(project.PROJ, src.crs, *g.bounds, densify_pts=51)
        w = from_bounds(*b, src.transform).round_offsets().round_lengths()
        w = Window(w.col_off - 2, w.row_off - 2, w.width + 4, w.height + 4).intersection(Window(0, 0, src.width, src.height))
        raw = src.read(1, window=w)
        data = raw.astype(np.float32) * src.scales[0] + src.offsets[0]
        if src.nodata is not None:
            data[raw == src.nodata] = np.nan
        reproject(data, out, src_transform=src.window_transform(w), src_crs=src.crs, src_nodata=np.nan,
                  dst_transform=g.transform, dst_crs=project.PROJ, dst_nodata=np.nan, resampling=Resampling.bilinear)
        print(f"{str(path).rsplit('/', 1)[1]}: scale {src.scales[0]}, offset {src.offsets[0]}, range here {np.nanmin(out):.1f} to {np.nanmax(out):.1f}", flush=True)
    return out


def cover_shares(path: str, g) -> dict[str, np.ndarray]:
    """Share of each 500 m square in each land cover group, from land cover at half that size."""
    fine = terrain.AnalysisGrid(g.x0, g.y1, g.cell / 2, g.width * 2, g.height * 2)
    c = terrain.warp_landcover(path, fine)
    return {k: np.isin(c, codes).reshape(g.height, 2, g.width, 2).mean(axis=(1, 3)).astype(np.float32) for k, codes in NLCD.items()}


def floodplain(elev: np.ndarray, land: np.ndarray, g, rivers: list[dict], cfg: dict) -> np.ndarray:
    """Ground the rivers flooded by themselves before levees and dams: gentle, low above the nearest
    river, and within a reach that grows with the river's flow."""
    from scipy.ndimage import distance_transform_edt, minimum_filter

    flow = np.zeros(elev.shape, np.float32)
    least = cfg["reach_km"][0][0]
    for r in rivers:
        for k, (i, f) in enumerate(r["flow"]):
            end = r["flow"][k + 1][0] if k + 1 < len(r["flow"]) else len(r["points"]) - 1
            if f < least or end <= i:
                continue
            p = np.array(r["points"][i:end + 1], float)
            for a, b in zip(p[:-1], p[1:]):
                n = max(2, int(np.hypot(*(b - a)) // (g.cell / 2)) + 2)
                xy = np.linspace(a, b, n)
                rr, cc = ((g.y1 - xy[:, 1]) // g.cell).astype(int), ((xy[:, 0] - g.x0) // g.cell).astype(int)
                ok = (rr >= 0) & (cc >= 0) & (rr < g.height) & (cc < g.width)
                flow[rr[ok], cc[ok]] = np.maximum(flow[rr[ok], cc[ok]], f)
    if not flow.any():
        return np.zeros(elev.shape, bool)
    dist, (ri, ci) = distance_transform_edt(flow == 0, return_indices=True)
    bed = minimum_filter(elev.astype(np.float32), 3)  # a 500 m square is mostly bank
    reach = np.interp(np.log(flow[ri, ci]), np.log([f for f, _ in cfg["reach_km"]]), [k * 1000.0 for _, k in cfg["reach_km"]])
    gentle = terrain.slope_deg(elev, g.cell) <= cfg["slope_deg"]
    return land & gentle & (dist * g.cell <= reach) & (elev - bed[ri, ci] <= cfg["rise_m"])


def hex_inputs(a: dict, hexes: list[dict], miles: float) -> list[list]:
    """Cell arrays to one row per hex (COLUMNS). `a` holds cell arrays on the grid a["g"]."""
    g, land = a["g"], a["land"]
    sp = miles * project.METRES_PER_MILE
    keys = terrain.hex_keys(g, sp)
    want = np.array(sorted(int(terrain._key(np.array(h["q"]), np.array(h["r"]))) for h in hexes))
    at = np.searchsorted(want, keys)
    at[at == len(want)] = 0
    use = land & (want[at] == keys)
    ix = at[use]
    per_hex = sp * sp * np.sqrt(3) / 2 / g.cell**2  # squares in a whole hex

    def total(v):
        return np.bincount(ix, weights=np.asarray(v, np.float64)[use], minlength=len(want))

    def mean(v, w):  # w falls back to all land where nothing is ploughable
        w0 = total(w)
        ok = np.isfinite(v)
        vv = np.where(ok, v, 0.0)
        num, den = total(vv * w * ok), total(w * ok)
        num2, den2 = total(vv * ok), total(ok.astype(float))
        return np.where((w0 > 0) & (den > 0), num / np.maximum(den, 1e-9), num2 / np.maximum(den2, 1e-9))

    k = a["k"]
    arable = sum(k)
    fl = a["flood"].astype(np.float32)
    open_ = a["graze"]
    cols = {"land": total(land.astype(float))}
    cols |= {f"k{i + 1}": total(v) for i, v in enumerate(k)}
    cols |= {f"f{i + 1}": total(v * fl) for i, v in enumerate(k)}
    cols |= {"forest": total(a["forest"]), "woodKnown": total(a["forest"] * a["woodOk"]), "graze": total(open_), "oak": total(a["oak"]),
             "forageKnown": total((open_ + a["oak"]) * a["rangeOk"]), "ava": total(a["ava"]), "avaSmall": total(a["avaSmall"])}
    out = {n: np.round(v / per_hex * 1000).astype(int) for n, v in cols.items()}
    for n in ("rain", "gdd5", "gdd10"):
        out[n] = np.round(mean(a[n], arable)).astype(int)
    out["cold"] = np.round(mean(a["cold"], arable)).astype(int)
    out["vineRain"] = np.round(mean(a["rain"], a["ava"].astype(float) + a["avaSmall"])).astype(int)
    out["wood"] = np.round(total(a["wood"] * a["forest"] * a["woodOk"]) / np.maximum(cols["woodKnown"], 1e-9)).astype(int)
    out["forage"] = np.round(total(a["range"] * (open_ + a["oak"]) * a["rangeOk"]) / np.maximum(cols["forageKnown"], 1e-9)).astype(int)
    where = {int(v): i for i, v in enumerate(want)}
    rows = []
    for h in hexes:
        i = where[int(terrain._key(np.array(h["q"]), np.array(h["r"])))]
        if out["land"][i] > 0:
            rows.append([h["id"], *(int(out[c][i]) for c in COLUMNS[1:])])
    return rows


def height_grid(height) -> terrain.AnalysisGrid:
    return terrain.AnalysisGrid(height.x0, height.y1, height.cell, height.m.shape[1], height.m.shape[0])


def extract(root: Path, cache: Path) -> int:
    import shapely

    cfg = config()["extract"]
    d = root / "data" / "hex"
    height = network.Height(d)
    g = height_grid(height)
    layers = grid.load_layers(root, margin_m=0.0)
    lake = network.lake_mask(d, height)
    five = terrain.land_mask(layers.five, g)  # Vancouver Island is by hand (overrides.yaml)
    slope = terrain.slope_deg(height.m, g.cell)
    marsh = np.zeros(five.shape, bool)
    s, n, w, e = cfg["tidal_marsh"]["box"]
    xs, ys = g.centres()
    x, y = np.meshgrid(xs, ys)
    lon, lat = project.inverse(x, y)
    marsh = (lat >= s) & (lat <= n) & (lon >= w) & (lon <= e) & (height.m <= cfg["tidal_marsh"]["below_m"])
    del x, y, lon, lat

    geoms, recs = read_soils(cache / "soils")
    mu = burn(((p, i + 1) for i, p in enumerate(geoms)), g)
    look = lambda f: np.array([0.0] + [f(r) for r in recs], np.float32)[mu]  # noqa: E731
    floor = cfg["soil_data_floor"]
    dry = five & ~lake
    print(f"soil covers {100 * (mu > 0)[dry].mean():.1f}% of the dry land", flush=True)
    from .__main__ import _landcover_source

    cover = cover_shares(_landcover_source(cache), g)
    gentle = (slope <= cfg["graze_slope_deg"]).astype(np.float32)
    rivers_ = json.loads((d / "rivers.json").read_text(encoding="utf-8"))["rivers"]
    ava = json.loads((cache / "wine" / "avas.geojson").read_text(encoding="utf-8"))["features"]
    small, every = [], []
    near = shapely.box(*g.bounds)
    for f in ava:
        p = project.project_geom(shapely.make_valid(shapely.from_geojson(json.dumps(f["geometry"]))))
        if p.intersects(near):
            every.append(p)
            if p.area <= cfg["ava_small_km2"] * 1e6:
                small.append(p)
    print(f"{len(every)} appellations, {len(small)} of them small", flush=True)
    a = {"g": g, "land": dry, "k": [look(lambda r, i=i: r["k"][i]) * ~marsh for i in range(CLASSES)],
         "flood": floodplain(height.m, dry, g, rivers_, cfg["flood"]),
         "forest": cover["forest"], "wood": look(lambda r: r["wood"]), "woodOk": look(lambda r: r["woodPct"] >= floor),
         "graze": (cover["shrub"] + cover["grass"] + cover["bare"]) * gentle, "oak": cover["oak"] * gentle,
         "range": look(lambda r: r["range"]), "rangeOk": look(lambda r: r["rangePct"] >= floor),
         "ava": burn(every, g, np.uint8), "avaSmall": burn(small, g, np.uint8)}
    c = cache / "climate"
    a |= {"rain": warp_climate(tif_in(cache / "rain" / "ppt.zip"), g), "gdd5": warp_climate(c / "gdd5.tif", g),
          "gdd10": warp_climate(c / "gdd10.tif", g), "cold": warp_climate(c / "bio06.tif", g)}
    hexes = [h for h in network.read_lines(d / f"grid-{MILES}mi.json") if h["states"]]
    rows = hex_inputs(a, hexes, MILES)
    meta = {"format": "rome-resource-inputs/1", "hexMiles": MILES, "columns": COLUMNS, "grid": f"grid-{MILES}mi.json",
            "units": "shares in thousandths of the hex over dry five-state land; k1 to k4 soil capability class, f1 to f4 the part on natural floodplain; rain and vineRain mm a year; gdd5 and gdd10 degree days C; cold C; wood cubic feet per acre per year; forage pounds per acre per year",
            "extract": cfg}
    write_rows(d / f"resource-inputs-{MILES}mi.json", meta, "hexes", rows)
    sites = read_mrds(cache / "mineral_sites" / "mrds-csv.zip", cfg, layers.five)
    write_rows(d / "mrds-sites.json", {"format": "rome-mrds-sites/1", "columns": SITE_COLUMNS, "source": "USGS MRDS",
                                       "sizes": cfg["mrds_sizes"]}, "sites", sites)
    print(f"{len(rows)} hexes, {len(sites)} mineral records")
    # New locks come back with the outputs, then move to pipeline/locks/ by hand.
    locks = {n: json.loads((cache / n / "manifest.json").read_text()) for n in ("soils", "climate", "rain", "mineral_sites", "wine")
             if not (HERE / "locks" / f"{n}.json").exists()}
    if locks:
        (d / "resources-locks.json").write_text(json.dumps(locks, sort_keys=True, indent=1) + "\n", encoding="utf-8")
    return 0


def write_rows(path: Path, meta: dict, name: str, rows: list[list]) -> None:
    path.write_text(network.dumps(meta, **{name: rows}), encoding="utf-8", newline="\n")
    print(f"wrote {path} ({path.stat().st_size:,} bytes)")


SITE_COLUMNS = ["id", "name", "lat", "lon", "state", "county", "ores", "size", "status", "also"]


def ores_in(text: str) -> list[str]:
    """Our ores in a commodity field, in the order given ("Gold, Silver, Lead")."""
    out = []
    for c in (t.strip().lower() for t in text.replace(";", ",").split(",")):
        if c in ORES and c not in out:
            out.append(c)
    return out


def read_mrds(path: Path, cfg: dict, land) -> list[list]:
    """Records of the five ores in the five states, by the rule in resources.yaml. `ores` are the main commodities; `also` lists by-products."""
    import collections

    import shapely

    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if n.lower().endswith("mrds.csv"))
        rows = csv.DictReader(io.TextIOWrapper(z.open(name), "latin-1"))
        seen, keep, sizes = collections.Counter(), [], collections.Counter()
        for r in rows:
            if r["state"] not in STATES or r["country"] != "United States":
                continue
            main = ores_in(r["commod1"])
            also = [o for o in ores_in(r["commod2"] + "," + r["commod3"]) if o not in main]
            sizes[r["prod_size"]] += 1
            mined = "Producer" in r["dev_stat"]
            if not ("tin" in main + also or (main and r["prod_size"] in cfg["mrds_sizes"]) or ("iron" in main and mined)
                    or (main and mined and re.search(cfg["mrds_names"], r["site_name"].lower()))):
                continue
            la, lo = _num(r["latitude"]), _num(r["longitude"])
            if la is None or lo is None:
                continue
            seen[STATES[r["state"]]] += 1
            keep.append([r["dep_id"], r["site_name"].strip(), round(la, 4), round(lo, 4), STATES[r["state"]], r["county"],
                         "|".join(main), r["prod_size"], r["dev_stat"], "|".join(also)])
    print(f"MRDS: {dict(sorted(seen.items()))} kept; production sizes {dict(sizes)}", flush=True)
    shapely.prepare(land)
    x, y = project.forward(np.array([k[3] for k in keep]), np.array([k[2] for k in keep]))
    ok = shapely.contains_xy(land, x, y)
    return sorted((k for k, o in zip(keep, ok) if o), key=lambda k: int(k[0]))
