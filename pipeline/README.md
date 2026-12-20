# Data pipeline (Phase 2)

Build-time Python that turns real geography for the five states (California, Oregon, Washington, Nevada, Idaho) into compact hex files in `data/hex/`. It never runs at game time. Owner: the Data Pipeline agent (`.claude/agents/pipeline.md`).

## Run it

From the repo root, after `npm ci` (the boundary data comes from npm packages):

```
python3 -m pip install -r pipeline/requirements.txt pytest
python3 -m pipeline build                  # all three candidate sizes: 20, 30 and 40 miles
python3 -m pipeline build --hex-miles 25   # any other size, for experiments
python3 -m pipeline check                  # exit 1 if data/hex/ does not match a fresh build
python3 -m pytest -q pipeline
```

A full build takes about 2 seconds.

## Layout

| Path | What it holds |
|---|---|
| `__main__.py` | The entry point (`build`, `check`) |
| `topo.py` | Decodes TopoJSON (the compact format us-atlas and sane-topojson ship) into shapely polygons |
| `project.py` | The map projection |
| `hexgrid.py` | Hex math: axial coordinates, neighbours, distance, hex polygons |
| `grid.py` | Builds the grid and each hex's shares |
| `output.py` | Deterministic JSON writer |
| `sources.yaml` | Source manifest: every layer, its publisher, version, license and whether a session can reach it |
| `overrides.yaml` | Eric's five geography overrides, as data. Not applied yet |
| `tests/` | pytest tests for every transform |
| `requirements.txt` | Pinned packages (numpy, pyproj, PyYAML, shapely; all ship wheels, no GDAL) |

## Decisions

**Projection: Albers equal-area conic fitted to the five states.** Standard parallels 34 N and 46 N, centre 40 N 118 W, GRS80 ellipsoid (PROJ string in `project.py`). Albers is a conic projection that keeps area exact, so every hex covers the same ground and "share of a hex" means share of real land; that matters because resource output is computed per hex. The standard parallels sit about one sixth in from each end of the map's span (32.5 N to 49 N), the usual rule; scale error stays under 1% everywhere on the map (0.8% at the Canadian border). The ready-made choices were worse fits: California Albers (EPSG:3310) is centred on California only, and the us-atlas `*-albers-*` files are already projected to screen pixels for the whole country, so the pipeline reads the plain longitude and latitude file (`states-10m.json`) and projects it with pyproj. Long straight borders (the 42nd and 49th parallels, the California and Nevada diagonal) are split into short pieces before projecting, because a straight line in degrees is a curve on the map.

**Hexes: flat-top.** With flat-top hexes the columns run straight north and south, and rows zigzag east and west. The West's main corridors run north and south (the coast, the Central Valley, the Willamette Valley, the Sierra Nevada and Cascades, Interstate 5's route), so the ranges, valleys and the coast line up with hex columns instead of a zigzag. It also gives fewer rows for the tall map (39 at 30 miles instead of about 45). Hex size is the distance between neighbouring centres; a hex's area is (sqrt(3) / 2) times its size squared, 779 square miles at 30 miles.

**Coordinates.** Axial `q, r` as in Red Blob Games' hex guide (redblobgames.com/grids/hexagons). Hex `0,0` is centred on 40 N 118 W at every size, so the grid is stable when data changes. `col, row` are the matching "odd-q" offset coordinates (odd columns sit half a hex further south); row numbers grow southward as on a screen. Both can be negative.

**Shares.** Each hex is intersected with each state. Land outside the five states (Utah, Montana, Arizona, British Columbia, Baja California) is `other`. Canada and Mexico come from Natural Earth (1:50m) and are grown by 3 km so the small gaps between the Census and Natural Earth border lines are not read as sea. Everything that is not land is `ocean`: open sea, and coastal water the Census coastline leaves out (Puget Sound, San Francisco Bay). Lakes inside a state (Tahoe, the Salton Sea, Great Salt Lake in Utah) count as land until the hydrography layer splits them out.

**Coast.** A hex is coastal when it holds some of the five states and at least 0.05% of it is ocean. The tests check that no hex east of 117 W is coastal, so the land borders never count as coast.

**Which hexes are in a file.** Every hex with any share in the five states, plus mostly-water hexes (land below 50%) within 60 miles of them, so sea movement has room along the coast. Mostly-foreign land hexes beyond the border are left out.

## Hex record format

`data/hex/grid-<miles>mi.json` holds `meta` on the first line, then one hex per line, sorted by `row` then `col`. Keys are sorted, floats rounded to 4 decimals, no timestamps, so the same inputs give byte-identical files.

```json
{"coast":false,"col":-4,"id":"-4,-3","land":1.0,"lat":42.1452,"lon":-120.0334,"ocean":0.0,"other":0.0001,"q":-4,"r":-3,"row":-5,"states":{"CA":0.0684,"NV":0.0482,"OR":0.8833}}
```

That is the 30-mile hex where California, Nevada and Oregon meet (the `0.0001` of `other` is rounding).

| Field | Meaning |
|---|---|
| `id` | `"q,r"`, unique within a file |
| `q`, `r` | Axial coordinates |
| `col`, `row` | Odd-q offset coordinates |
| `lat`, `lon` | Hex centre, degrees |
| `states` | Share of the hex in each of `CA`, `OR`, `WA`, `NV`, `ID`; only nonzero entries; empty for sea hexes |
| `other` | Share that is land outside the five states |
| `land` | Share that is land: `sum(states) + other`, within rounding |
| `ocean` | `1 - land` |
| `coast` | True when the hex holds five-state land and ocean |

`meta` holds the format name (`rome-hex-grid/1`), hex size, orientation, PROJ string, spacing and radius in metres, hex area, the sources, and the counts below. `data/hex/counts.json` repeats the counts for every size.

## Counts

15 miles was added on Dec 20, when Eric reviewed the grid and asked to see a size below 20.

| | 15 miles | 20 miles | 30 miles | 40 miles |
|---|---|---|---|---|
| ROADMAP estimate, land hexes | about 2,700 (added Dec 20) | about 1,520 | about 680 | about 380 |
| Land hexes, majority in the five states | 2,649 | 1,495 | 665 | 377 |
| Land hexes, any share in the five states | 2,842 | 1,629 | 747 | 435 |
| Five-state area in whole hexes | 2,654.9 | 1,493.4 | 663.7 | 373.3 |
| Coastal hexes | 190 | 133 | 80 | 61 |
| Sea hexes in the file | 450 | 248 | 110 | 83 |
| Rows (north to south) | 77 | 59 | 39 | 30 |
| Columns (west to east) | 54 | 41 | 28 | 21 |
| File size | 490 KB | 279 KB | 127 KB | 77 KB |

The five states measure 517,328 square miles in these boundaries. The ROADMAP figure of about 527,000 is total area including coastal water (Puget Sound, San Francisco Bay), which the Census coastline leaves out; that difference is why every count is about 2% under the estimate. At 30 miles the map is 39 rows tall, one more than the ROADMAP's 38, because the grid's rows do not line up exactly with the southern and northern borders.

## Overrides

`overrides.yaml` lists Eric's five deliberate exceptions to real geography (ROADMAP.md, "Geography overrides"): what changes, the named features with approximate coordinates, the in-game note, and `confirmed: false` until QA confirms every fact from a cited source. The hydrography step will apply them on top of the real river data. Source data is never edited.
