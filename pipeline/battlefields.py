"""Battlefields (issue #218, spiral 6): real ground at 10 m, and battle map tags for every hex."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import shapely
import yaml

from . import project, terrain

HERE = Path(__file__).resolve().parent
CELL_M = 10.0
SIZE_M = 4000


def config(path: Path = HERE / "battlefields.yaml") -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


# ---- reading the sources (in the pipeline-fetch workflow)


def window(at, size_m: float, cell: float) -> terrain.AnalysisGrid:
    """A square window round [lat, lon], its middle on a whole cell."""
    x, y = project.forward(at[1], at[0])
    x, y = round(float(x) / 10) * 10, round(float(y) / 10) * 10
    n = int(round(size_m / cell))
    return terrain.AnalysisGrid(x - size_m / 2, y + size_m / 2, cell, n, n)


def read_dem(paths, g) -> np.ndarray:
    """Heights on the window's grid, metres, NaN where no tile has data."""
    import rasterio
    from rasterio.warp import Resampling, reproject, transform_bounds

    out = np.full((g.height, g.width), np.nan, np.float32)
    b = g.bounds
    for p in sorted(paths):
        with rasterio.open(p) as src:
            q = transform_bounds(src.crs, project.PROJ, *src.bounds, densify_pts=21)
            if q[0] > b[2] or q[2] < b[0] or q[1] > b[3] or q[3] < b[1]:
                continue
            part = np.full(out.shape, np.nan, np.float32)
            reproject(rasterio.band(src, 1), part, src_nodata=src.nodata, dst_transform=g.transform, dst_crs=project.PROJ, dst_nodata=np.nan,
                      resampling=Resampling.cubic if g.cell <= 12 else Resampling.average, num_threads=1)
            out = np.where(np.isnan(out), part, out)
    return out


def _lines(path, g, columns) -> list[tuple]:
    """(attributes..., line in projected metres) of the features that meet the window."""
    from pyogrio.raw import read
    from pyogrio import read_info

    w, s, e, n = g.bounds
    lon, lat = project.inverse(np.array([w, w, e, e]), np.array([s, n, s, n]))
    names = {str(f).lower(): str(f) for f in read_info(path)["fields"]}
    meta, _, geom, data = read(path, columns=[names[c] for c in columns], bbox=(lon.min(), lat.min(), lon.max(), lat.max()))
    order = [str(f).lower() for f in meta["fields"]]
    frame = shapely.box(w, s, e, n)
    out = []
    for i, q in enumerate(shapely.from_wkb(geom)):
        q = shapely.transform(shapely.force_2d(q), lambda c: np.column_stack(project.forward(c[:, 0], c[:, 1])))
        for part in getattr(q.intersection(frame), "geoms", [q.intersection(frame)]):
            if part.geom_type == "LineString":
                out.append((*(data[order.index(c)][i] for c in columns), part))
    return out


def works(cache: Path, g) -> dict:
    """Modern lines and natural streams in the window, as [kind, [[x, y], ...]] in whole metres."""
    from . import rivers

    out = []
    for z in sorted((cache / "modern_works").glob("*.zip")):
        rail = "rails" in z.name
        with zipfile.ZipFile(z) as zf:
            shp = next(n for n in sorted(zf.namelist()) if n.endswith(".shp"))
        for code, line in _lines(f"/vsizip/{z}/{shp}", g, ["mtfcc"]):
            out.append(["rail" if rail else str(code), line])
    unit = rivers.unpack(cache / "rivers_and_lakes")["18"]
    for ftype, name, line in _lines(rivers._find(unit, "NHDFlowline.shp"), g, ["ftype", "gnis_name"]):
        out.append([f"{ftype}|{name or ''}", line])
    out = [[k, np.round(shapely.get_coordinates(q)).astype(int).tolist()] for k, q in out]
    return {"lines": sorted(out)}


def sample(at, size_m, cell, cache: Path) -> bytes:
    """Raw window for choosing and tuning: heights in decimetres, NLCD codes, lines."""
    from .__main__ import _landcover_source

    g = window(at, size_m, cell)
    z = read_dem((cache / "battlefield_elevation").glob("*.tif"), g)
    nlcd = terrain.warp_landcover(_landcover_source(cache), g, read_cell=30.0)
    buf = io.BytesIO()
    np.savez_compressed(buf, z=np.round((z + 100) * 10).astype(np.uint16), nlcd=nlcd, x0=g.x0, y1=g.y1, cell=cell,
                        lines=json.dumps(works(cache, g), separators=(",", ":")))
    return buf.getvalue()


# ---- from today's ground to the ground of the story

COVER = ("grass", "scrub", "forest", "oak", "marsh", "water", "bare")
C = {n: i for i, n in enumerate(COVER)}
CODE_STEP = 36
# Half width of the strip taken out along each kind of modern line, metres (TIGER feature classes).
STRIP_M = {"S1100": 60, "S1200": 40, "S1400": 20, "S1500": 10, "S1630": 25, "rail": 25, "CanalDitch": 45, "Pipeline": 20}
MODERN = (21, 22, 23, 24, 81, 82)  # NLCD: developed land, hay and crops


def gauss(a, m, cell):
    from scipy.ndimage import gaussian_filter

    return gaussian_filter(np.asarray(a, float), m / cell, mode="nearest")


def slope(z, cell):
    return terrain.slope_deg(z, cell)


def raster(geoms, g) -> np.ndarray:
    from rasterio.features import rasterize

    geoms = [q for q in geoms if not q.is_empty]
    if not geoms:
        return np.zeros((g.height, g.width), bool)
    return rasterize(geoms, out_shape=(g.height, g.width), transform=g.transform, all_touched=False, dtype=np.uint8).astype(bool)


def inpaint(z, hole) -> np.ndarray:
    """Fill the hole as a stretched skin would, from the ground round it (Laplace's equation)."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import spsolve

    if not hole.any():
        return z.copy()
    ids = np.full(z.shape, -1)
    r, c = np.nonzero(hole)
    ids[r, c] = np.arange(len(r))
    diag, rhs, i, j = np.zeros(len(r)), np.zeros(len(r)), [], []
    for dr, dc in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        rr, cc = r + dr, c + dc
        ok = (rr >= 0) & (cc >= 0) & (rr < z.shape[0]) & (cc < z.shape[1])
        diag += ok
        k = np.flatnonzero(ok)
        n = ids[rr[k], cc[k]]
        i.append(k[n >= 0])
        j.append(n[n >= 0])
        np.add.at(rhs, k[n < 0], z[rr[k], cc[k]][n < 0])
    i, j = np.concatenate(i), np.concatenate(j)
    m = coo_matrix((np.concatenate([diag, -np.ones(len(i))]), (np.concatenate([np.arange(len(r)), i]), np.concatenate([np.arange(len(r)), j])))).tocsc()
    out = z.copy()
    out[r, c] = spsolve(m, rhs)
    return out


def channel(line, z, g, reach_m) -> shapely.LineString:
    """The river line moved sideways onto the lowest ground near it. The source line is drawn at
    1:100,000 and can sit a few tens of metres off the bed."""
    from scipy.ndimage import gaussian_filter1d, map_coordinates, median_filter

    n = max(2, int(line.length // 20))
    s = np.linspace(0, line.length, n + 1)
    p = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    normal = np.column_stack([-t[:, 1], t[:, 0]])
    off = np.arange(-reach_m, reach_m + 1, 10.0)
    q = p[:, None, :] + normal[:, None, :] * off[None, :, None]
    h = map_coordinates(z, [(g.y1 - q[..., 1]) / g.cell - 0.5, (q[..., 0] - g.x0) / g.cell - 0.5], order=1, mode="nearest")
    low = h + 0.004 * np.abs(off)
    near = low <= low.min(axis=1, keepdims=True) + 0.25
    d = (near * off).sum(axis=1) / near.sum(axis=1)
    d = gaussian_filter1d(median_filter(d, 7, mode="nearest"), 2.0, mode="nearest")
    return shapely.LineString(p + normal * d[:, None])


def river_width(cfs: float) -> float:
    """Width in metres from mean flow: 7.2 times the square root of the flow in cubic metres a second
    (Andreadis, Schumann and Pavelsky 2013, a hydraulic geometry fit)."""
    return 7.2 * float(np.sqrt(cfs * 0.0283168))


def water_lines(lines, z, g, recs, given: dict) -> list[tuple]:
    """(name, line on the bed, width) of the streams that hold water: the rivers of rivers.json with
    the width of their flow there, and the streams the field names with a width."""
    out = []
    mid = shapely.Point((g.bounds[0] + g.bounds[2]) / 2, (g.bounds[1] + g.bounds[3]) / 2)
    flow = {}
    for r in recs:
        q = shapely.LineString(r["points"])
        if q.distance(mid) < 4000:
            k = int(np.argmin(np.hypot(*(np.array(r["points"], float) - (mid.x, mid.y)).T)))
            for name in {r.get("name")} | {n for _, n in r.get("names", [])}:
                flow[name] = max(flow.get(name, 0), [f for i, f in r["flow"] if i <= k][-1])
    for kind, pts in lines:
        ftype, _, name = kind.partition("|")
        if ftype not in ("StreamRiver", "ArtificialPath") or not name:
            continue
        w = given.get(name, river_width(flow[name]) if name in flow else 0)
        q = shapely.LineString(pts)
        if w and q.length > 30:
            out.append((name, q, w))
    # Pieces end to end become one line, so that moving it sideways leaves no gaps.
    done = []
    for name, w in sorted({(n, w) for n, _, w in out}):
        whole = shapely.line_merge(shapely.MultiLineString([q for n, q, v in out if (n, v) == (name, w)]))
        for q in getattr(whole, "geoms", [whole]):
            done.append((name, channel(q, z, g, max(40.0, 0.7 * w)) if q.length > 100 else q, w))
    return done


def islands(m, cells: float) -> np.ndarray:
    """The connected parts of a mask smaller than this many cells."""
    from scipy.ndimage import label

    parts, _ = label(m)
    return m & (np.bincount(parts.ravel())[parts] < cells)


def restore(z, nlcd, lines, g, field: dict, recs) -> tuple[np.ndarray, np.ndarray]:
    """Heights and cover with the modern works taken out. Rules are in pipeline/README.md."""
    from scipy.ndimage import binary_dilation, binary_opening, distance_transform_edt

    cell = g.cell
    z = z.astype(float)
    water = water_lines(lines, z, g, recs, field.get("water", {}))
    today = nlcd == 11
    bank = raster([q.buffer(w / 2 + 25) for _, q, w in water], g)
    river = raster([q.buffer(w / 2) for _, q, w in water], g) | today & bank  # and the land cover's own shoreline
    # 1. Strips along roads, rails and canals, and hand-drawn works, are filled from the ground beside them.
    cut = [shapely.LineString(p).buffer(STRIP_M[k.split("|")[0]]) for k, p in lines if k.split("|")[0] in STRIP_M]
    for w in field.get("remove", []):
        at = np.array(w["line"], float)
        cut.append(shapely.LineString(np.column_stack(project.forward(at[:, 1], at[:, 0]))).buffer(w["half_m"]))
    hole = raster(cut, g) & ~river
    z1 = inpaint(z, hole)
    f = np.clip(gauss(binary_dilation(hole), 8, cell) * 1.5, 0, 1) * ~river  # soft edges
    z1 = f * gauss(z1, 14, cell) + (1 - f) * z1
    # 2. Built and farmed land is smoothed: hard on the flat (streets, pads, furrows), lightly on slopes.
    modern = np.isin(nlcd, MODERN) | (today & ~river)
    if field.get("bare_is_modern"):
        modern |= nlcd == 31
    modern |= islands(~modern & ~river, 20_000 / cell**2)  # scraps of open ground inside a town count as town
    town = gauss(binary_opening(np.isin(nlcd, (22, 23, 24))), 60, cell)
    town = np.clip((town - 0.1) / 0.4, 0, 1)
    steep = np.clip((slope(gauss(z1, 60, cell), cell) - 3) / 6, 0, 1)
    soft = steep * gauss(z1, 25, cell) + (1 - steep) * (town * gauss(z1, 110, cell) + (1 - town) * gauss(z1, 45, cell))
    w = np.clip(gauss(binary_dilation(modern, iterations=2), 20, cell) * 1.6 - 0.2, 0, 1)
    concrete = field.get("concrete_river", False)
    if not concrete:  # a natural bed stays as it is
        w = w * (1 - np.clip(gauss(bank, 15, cell) * 1.5, 0, 1))
    z2 = w * soft + (1 - w) * z1
    # 3. A river in a concrete channel gets a plain bed 1.8 m under the ground beside it.
    if concrete:
        z2 = np.where(river, np.minimum(z2, gauss(z2, 40, cell) - np.clip(distance_transform_edt(river) * cell / 20, 0, 1) * 1.8), z2)
    return z2, cover(nlcd, z2, river, modern, water, lines, g, field)


def cover(nlcd, z, river, modern, water, lines, g, field) -> np.ndarray:
    """Cover codes. Built and farmed land takes the natural cover round it."""
    from scipy.ndimage import distance_transform_edt, gaussian_filter, label

    xs, ys = g.centres()
    lon, lat = project.inverse(*np.meshgrid(xs, ys))
    from .ground import oak_country

    oaks = oak_country(z, np.asarray(lat), np.asarray(lon))
    out = np.full(nlcd.shape, C["grass"], np.uint8)
    out[nlcd == 52] = C[field.get("scrub_is", "scrub")]
    out[nlcd == 41] = C["oak"]
    out[np.isin(nlcd, (42, 43))] = C["forest"]
    out[np.isin(nlcd, (42, 43)) & oaks] = C["oak"]
    out[nlcd == 90] = np.where(oaks, C["oak"], C["marsh"])[nlcd == 90]
    out[nlcd == 95] = C[field.get("marsh_is", "marsh")]
    out[nlcd == 31] = C["bare"]
    known = ~modern & (nlcd != 11) & (nlcd != 0)
    # The strip of riverside trees: about four river widths to each side, its edge uneven (seeded noise).
    rough = gauss(np.random.Generator(np.random.PCG64(218)).random(nlcd.shape), 70, g.cell)
    rough = (rough - rough.mean()) / rough.std()
    belt = np.zeros(nlcd.shape, bool)
    for _, q, w in water:
        belt |= distance_transform_edt(~raster([q.buffer(g.cell)], g)) * g.cell < max(50.0, 4 * w) * np.clip(1 + 0.22 * rough, 0.4, 1.6)
    # Wet patches under 4 hectares that do not reach a river are stock ponds and ditches.
    parts, n = label((out == C["marsh"]) & known)
    if n:
        bank = raster([q.buffer(w / 2 + 60) for _, q, w in water], g)
        by_river = np.zeros(n + 1, bool)
        by_river[np.unique(parts[bank])] = True
        known &= ~(islands(parts > 0, 40_000 / g.cell**2) & ~by_river[parts])
    # Hillside takes the commonest natural cover within a few hundred metres; the flat is grassland.
    sl = slope(gauss(z, 40, g.cell), g.cell)
    dry = [C[k] for k in ("grass", "scrub", "forest", "oak")]
    near = np.stack([gauss(known & (out == k), 200, g.cell) for k in dry])
    fill = np.where((sl > 6) & (near.sum(axis=0) > 1e-6), np.array(dry, np.uint8)[near.argmax(axis=0)], C["grass"])
    out = np.where(known, out, fill).astype(np.uint8)
    # Riverside trees, four river widths to each side, on land that is farmed or built on today.
    out[belt & ~known & (sl < 8)] = C["oak" if oaks.mean() > 0.5 else "marsh"]
    if "marsh_below_m" in field:  # a drained tule marsh put back on low farmed ground
        out[~known & ~belt & (gauss(z, 60, g.cell) < field["marsh_below_m"])] = C["marsh"]
    # Smooth the 30 m squares of the land cover: each cell takes the cover most common within about 30 m.
    votes = np.stack([gaussian_filter((out == k).astype(float), 2.5) for k in range(len(COVER))])
    out = votes.argmax(axis=0).astype(np.uint8)
    wash = field.get("wash", {})
    out[raster([shapely.LineString(p).buffer(wash[k.partition("|")[2]] / 2) for k, p in lines if k.partition("|")[2] in wash], g)] = C["bare"]
    out[river] = C["water"]
    return out


# ---- the battle box

ARMY_AT = 0.31  # each army stands this share of the box size from its middle, along `facing` (the viewer's rule)
ARMY_M = (400.0, 120.0)  # front and depth


def box_cells(box: dict, g, along: float, across: float, at: float = 0.0) -> np.ndarray:
    """Cells of a rectangle that faces the box's way, `at` metres from its middle toward the facing."""
    xs, ys = g.centres()
    mx, my = (g.bounds[0] + g.bounds[2]) / 2 + box["x"], (g.bounds[1] + g.bounds[3]) / 2 + box["y"]
    x, y = np.meshgrid(xs - mx, ys - my)
    a = np.radians(box["facing"])
    u, v = x * np.sin(a) + y * np.cos(a) - at, x * np.cos(a) - y * np.sin(a)
    return (np.abs(u) <= along / 2) & (np.abs(v) <= across / 2)


def box_report(z, cov, g, box: dict) -> dict:
    """Slope and wet ground in the box and where the two armies stand."""
    sl, m = slope(z, g.cell), box_cells(box, g, box["sizeM"], box["sizeM"])
    wet = np.isin(cov, (C["water"], C["marsh"]))
    armies = [box_cells(box, g, ARMY_M[1], ARMY_M[0], s * ARMY_AT * box["sizeM"]) for s in (-1, 1)]
    return {"slopeMean": round(float(sl[m].mean()), 1), "slopeMax": round(float(sl[m].max()), 1), "reliefM": round(float(np.ptp(z[m]))),
            "water": round(float((cov[m] == C["water"]).mean()), 3), "armySlope": [round(float(sl[a].mean()), 1) for a in armies],
            "armyWet": [round(float(wet[a].mean()), 3) for a in armies], "armyM": [round(float(z[a].mean())) for a in armies]}


# ---- the files


def make_field(k: str, f: dict, z, nlcd, lines, g, recs, spacing_m: float) -> tuple[dict, dict, dict]:
    """One field from its window (which is wider than the field by a margin): record, report, images."""
    from . import hexgrid

    z, cov = restore(z, nlcd, lines, g, f, recs)
    m = (g.width - int(SIZE_M / g.cell)) // 2
    z, cov = z[m:-m, m:-m], cov[m:-m, m:-m]
    g = terrain.AnalysisGrid(g.x0 + m * g.cell, g.y1 - m * g.cell, g.cell, z.shape[1], z.shape[0])
    x, y = g.x0 + SIZE_M / 2, g.y1 - SIZE_M / 2
    lon, lat = project.inverse(x, y)
    lo = int(np.floor(z.min()))
    v = np.round((z - lo) / STEP_M).astype(np.uint16)
    q, r = hexgrid.from_plane(x, -y, spacing_m)
    rec = {"id": k, "name": f["name"], "area": f["area"], **({"draft": True} if f.get("draft") else {}), "at": [round(float(lat), 4), round(float(lon), 4)],
           "xy": [int(x), int(y)], "hex": f"{q},{r}", "sizeM": SIZE_M, "cellM": int(g.cell), "height": f"{k}-height.png", "heightStepM": STEP_M,
           "elevMinM": lo, "elevMaxM": round(lo + int(v.max()) * STEP_M, 2), "coverMap": f"{k}-cover.png", "box": f["box"],
           "why": " ".join(f["why"].split()), "changes": [" ".join(c.split()) for c in f["changes"]]}
    return rec, box_report(z, cov, g, f["box"]), {rec["height"]: terrain.png16(v), rec["coverMap"]: png8(cov * CODE_STEP)}


STEP_M = 0.05  # height step in the PNG, metres


def png8(a: np.ndarray) -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    Image.fromarray(np.ascontiguousarray(a, dtype=np.uint8)).save(buf, format="PNG", optimize=True)
    return buf.getvalue()


SOURCES = ["USGS 3DEP 1/3 arc-second DEM (heights)", "Annual NLCD Collection 1.1, 2021 (cover)", "NHDPlus Version 2.1 (rivers, canals)", "Census TIGER/Line 2023 (roads and railways taken out)"]


def build(root: Path, cache: Path) -> dict[Path, bytes]:
    from . import averages
    from .__main__ import _landcover_source

    cfg, d = config(), root / "data" / "hex"
    recs = json.loads((d / "rivers.json").read_text(encoding="utf-8"))["rivers"]
    out, fields, boxes = {}, [], {}
    for k, f in cfg["fields"].items():
        g = window(f["at"], SIZE_M + 2 * MARGIN_M, CELL_M)
        z = read_dem((cache / "battlefield_elevation").glob("*.tif"), g)
        if np.isnan(z).any():
            raise SystemExit(f"{k}: the elevation tiles do not cover the field")
        nlcd = terrain.warp_landcover(_landcover_source(cache), g, read_cell=30.0)
        rec, boxes[k], images = make_field(k, f, z, nlcd, works(cache, g)["lines"], g, recs, HEX_MILES * project.METRES_PER_MILE)
        fields.append(rec)
        out.update({d / "battlefields" / n: b for n, b in images.items()})
        print(k, rec["hex"], boxes[k], {n: len(b) for n, b in images.items()}, flush=True)
    meta = {"format": "rome-battlefields/1", "projection": project.PROJ, "cover": list(COVER), "codeStep": CODE_STEP, "sources": SOURCES, "boxes": boxes,
            "note": "heights in metres above NAVD88; north is grid north; no modern works are drawn (rules in pipeline/README.md)"}
    out[d / "battlefields" / "index.json"] = averages.dumps(meta, *averages.add(fields)).encode()
    return out


MARGIN_M = 600  # read round each field, so smoothing has ground to work with at the edge
HEX_MILES = 10

# ---- battle tags

TAG_RULES = {
    "order": "At most three maps a hex, most likely first: pass and crossing, then oak savanna on open or rolling ground, then ground cover that holds half the land or more, then coast, then relief, then lesser cover.",
    "mountain-pass": "A named pass route runs through the hex.",
    "river-crossing": "The hex is one side of a crossing of a big river, or a road wades a smaller river (1,000 cubic feet a second or more) to or from it.",
    "coast": "The hex holds both land and sea, and sea is at least 5 percent of it.",
    "marsh": "Marsh covers at least 10 percent of the land.",
    "pine-forest": "Forest that is not oak covers at least 30 percent of the land: conifers, with the alder, maple and aspen among them. Forest counts wherever it stands, on mountains too.",
    "oak-savanna": "Oak woodland covers at least 5 percent of the land. Land cover marks oak only where the trees stand close, so that much means oaks scattered over the grass between. It comes first where mean slope is under 8 degrees, unless other forest covers more. Only California south of 41 N has this map. There, broadleaf forest counts as oak below 1,200 m, and evergreen and mixed forest below about 700 m inland of the redwoods.",
    "desert-scrub": "Scrub, bare ground and salt flat cover at least 40 percent of the land.",
    "open-plain": "Relief: mean slope under 2.5 degrees.",
    "rolling-hills": "Relief: mean slope from 2.5 to 8 degrees.",
    "steep-hills": "Relief: mean slope 8 degrees or more.",
}


def cover_shares(hexdir: Path, keys: set, spacing_m: float) -> dict[tuple, dict]:
    """Share of each hex's land under each ground cover, from the 500 m overview of the ground tiles."""
    from PIL import Image

    from . import hexgrid

    meta = json.loads((hexdir / "ground" / "index.json").read_text())
    hm = json.loads((hexdir / "heightmap.json").read_text())
    a = np.asarray(Image.open(hexdir / "ground" / "overview-c.webp").convert("RGB"))[..., 0]
    a = np.round(a / meta["codeStep"]).astype(int)
    names, count = meta["cover"], {}
    x0, y1, cell = hm["boundsM"][0], hm["boundsM"][3], hm["cellM"]
    skip = {names.index(n) for n in ("sea", "shoal", "shallow", "off", "lake")}
    rows, cols = np.nonzero(~np.isin(a, list(skip)))
    for r, c in zip(rows.tolist(), cols.tolist()):
        k = hexgrid.from_plane(x0 + (c + 0.5) * cell, -(y1 - (r + 0.5) * cell), spacing_m)
        if k in keys:
            t = count.setdefault(k, {})
            t[names[a[r, c]]] = t.get(names[a[r, c]], 0) + 1
    return {k: {n: v / sum(t.values()) for n, v in t.items()} for k, t in count.items()}


def tag(g: dict, t: dict, cov: dict, crossing: bool) -> list[str]:
    """Battle maps of one hex, by TAG_RULES."""
    from .ground import oak_country

    land = max(g["land"], 1e-9)
    california = g["states"].get("CA", 0) > 0 and g["lat"] < 41
    broadleaf = cov.get("oak", 0)  # deciduous forest: oaks in California, but alder, maple and aspen farther north and inland
    mixed = cov.get("mixed", 0)  # oak or conifer, by the rule the ground tiles use for evergreen forest
    oak = broadleaf * (california and t["elevMean"] < 1200) + mixed * (california and bool(oak_country(t["elevMean"], g["lat"], g["lon"])))
    share = {"pine-forest": cov.get("pine", 0) + broadleaf + mixed - oak, "oak-savanna": oak,
             "desert-scrub": cov.get("scrub", 0) + cov.get("bare", 0) + cov.get("salt", 0), "marsh": max(cov.get("marsh", 0), t["terrain"].get("marsh", 0) / land)}
    least = {"pine-forest": 0.30, "oak-savanna": 0.05, "desert-scrub": 0.40, "marsh": 0.10}
    ground = sorted((k for k in share if share[k] >= least[k]), key=lambda k: (-share[k], k))
    relief = "open-plain" if t["slopeMean"] < 2.5 else "rolling-hills" if t["slopeMean"] < 8 else "steep-hills"
    maps = ["mountain-pass"] * bool(t.get("passes")) + ["river-crossing"] * crossing
    if "oak-savanna" in ground:
        ground.remove("oak-savanna")
        first = relief != "steep-hills" and share["oak-savanna"] >= share["pine-forest"]
        maps += ["oak-savanna"] if first else [relief, "oak-savanna"] if relief == "steep-hills" else []
        ground += [] if "oak-savanna" in maps else ["oak-savanna"]
    maps += [k for k in ground if share[k] >= 0.5]
    maps += ["coast"] * (g["coast"] and g["ocean"] >= 0.05) + [relief] + [k for k in ground if share[k] < 0.5]
    return list(dict.fromkeys(maps))[:3]


def build_tags(root: Path) -> dict[Path, bytes]:
    from .network import dumps, playable

    d = root / "data" / "hex"
    read = lambda n: json.loads((d / n).read_text(encoding="utf-8"))  # noqa: E731
    grid_file, rivers = read(f"grid-{HEX_MILES}mi.json"), read(f"rivers-{HEX_MILES}mi.json")
    terr = {t["id"]: t for t in read(f"terrain-{HEX_MILES}mi.json")["hexes"]}
    hx = {(h["q"], h["r"]): h for h in grid_file["hexes"] if playable(h) and not terr[h["id"]].get("impassable")}
    cov = cover_shares(d, set(hx), HEX_MILES * project.METRES_PER_MILE)
    wade = {frozenset((s["a"], s["b"])) for s in rivers["slow"]}
    cross = {h for c in rivers["crossings"] for s in c["steps"] for h in s}
    for road in read(f"roads-{HEX_MILES}mi.json")["roads"]:
        cross |= {h for s in zip(road["hexes"], road["hexes"][1:]) if frozenset(s) in wade for h in s}
    index = d / "battlefields" / "index.json"
    here = {}
    for f in json.loads(index.read_text(encoding="utf-8"))["fields"] if index.exists() else []:
        here.setdefault(f["hex"], f["id"])
    hexes, counts = [], {k: 0 for k in TAG_RULES if k != "order"}
    for k, h in hx.items():
        maps = tag(h, terr[h["id"]], cov.get(k, {}), h["id"] in cross)
        for m in maps:
            counts[m] += 1
        hexes.append({"id": h["id"], "maps": maps, **({"field": here[h["id"]]} if h["id"] in here else {})})
    meta = {"format": "rome-battle-tags/1", "hexMiles": HEX_MILES, "grid": f"grid-{HEX_MILES}mi.json", "projection": project.PROJ, "rules": TAG_RULES, "counts": {"hexes": len(hexes), **counts}}
    return {d / f"battle-tags-{HEX_MILES}mi.json": dumps(meta, hexes=hexes).encode()}


def run(root: Path, cache: Path | None, mode: str) -> int:
    if mode == "averages":  # from the committed fields, no downloads (issue #229)
        from . import averages

        for path, data in averages.build(root).items():
            path.write_bytes(data)
            print(f"wrote {path} ({len(data):,} bytes)")
        return 0
    cfg = config()
    d = root / "data" / "hex" / "battlefields"
    d.mkdir(parents=True, exist_ok=True)
    for layer in () if mode == "tags" else ("battlefield_elevation", "modern_works"):  # comes back with the outputs, then moves to pipeline/locks/ by hand
        if not (HERE / "locks" / f"{layer}.json").exists():
            (d / f"lock-{layer}.json").write_text((cache / layer / "manifest.json").read_text(), encoding="utf-8")
    if mode == "scout":
        for k, at in cfg["scout"].items():
            data = sample(at, 12_000, 20.0, cache)
            (d / f"scout-{k}.npz").write_bytes(data)
            print(k, len(data), flush=True)
    if mode == "raw":
        for k, at in cfg["candidates"].items():
            (d / f"raw-{k}.npz").write_bytes(sample(at, SIZE_M + 1200, CELL_M, cache))
    files = build(root, cache) if mode == "build" else {}
    for path, data in files.items():
        path.write_bytes(data)
    if mode in ("build", "tags"):
        for path, data in build_tags(root).items():
            path.write_bytes(data)
            print(path.name, len(data), json.loads(data)["meta"]["counts"])
    return 0
