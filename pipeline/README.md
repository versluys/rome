# Data pipeline (Phase 2)

Build-time Python that turns real geography for the five states (California, Oregon, Washington, Nevada, Idaho) into compact hex files in `data/hex/`. It never runs at game time. Owner: the Data Pipeline agent (`.claude/agents/pipeline.md`).

## Run it

From the repo root, after `npm ci` (the boundary data comes from npm packages):

```
python3 -m pip install -r pipeline/requirements.txt pytest
python3 -m pipeline build                  # all four candidate sizes: 15, 20, 30 and 40 miles
python3 -m pipeline build --hex-miles 25   # any other size, for experiments
python3 -m pipeline check                  # exit 1 if data/hex/ does not match a fresh build
python3 -m pytest -q pipeline
```

A grid build takes about 2 seconds. Terrain needs the source rasters, which only the `pipeline-fetch` workflow downloads:

```
python3 -m pipeline fetch --layers elevation+land_cover --cache .source-cache
python3 -m pipeline build --cache .source-cache [--diagnose]
```

Without `--cache`, `build` and `check` leave `terrain-*.json` and the heightmap as committed, and `check` confirms they still match the grid files (same hexes in the same order, shares that add up to each hex's land share). Layers in `--layers` can be separated by `+`, commas or spaces; use `+` in the workflow, because its cache key may not contain commas. `--diagnose` also prints the outputs as base64 into the job log, between `BEGIN-OUTPUTS` and `END-OUTPUTS`, because agent sessions cannot reach the host that serves workflow artifacts. Decode with `grep -oP '(?<=Z B64 ).*' log | tr -d '\r\n' | base64 -d > out.tgz` and check the printed SHA-256.

## Layout

| Path | What it holds |
|---|---|
| `__main__.py` | The entry point (`build`, `check`) |
| `topo.py` | Decodes TopoJSON (the compact format us-atlas and sane-topojson ship) into shapely polygons |
| `project.py` | The map projection |
| `hexgrid.py` | Hex math: axial coordinates, neighbours, distance, hex polygons |
| `grid.py` | Builds the grid and each hex's shares |
| `output.py` | Deterministic JSON writer |
| `fetch.py` | The `fetch` command: downloads layers named in `sources.yaml`, checks sizes and SHA-256 against `locks/` |
| `terrain.py` | Elevation, terrain classes and the heightmap |
| `locks/` | Size and SHA-256 of every source file used for the committed outputs |
| `sources.yaml` | Source manifest: every layer, its publisher, version, license and whether a session can reach it |
| `overrides.yaml` | Eric's five geography overrides, as data. Not applied yet |
| `tests/` | pytest tests for every transform |
| `requirements.txt` | Pinned packages; all ship wheels (rasterio bundles its own GDAL) |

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

## Elevation and terrain (spiral 1, issue #153)

### Sources

- **Elevation: Copernicus DEM GLO-90** (a digital elevation model, meaning a grid of ground heights, at 3 arc-seconds, about 90 m), 348 one-degree tiles from the public AWS bucket `copernicus-dem-90m`, 1.54 GB. Chosen because it covers the Canadian and Mexican border hexes too (USGS 3DEP stops near the border), needs no sign-in, ships a tile list that leaves out open ocean, and at 90 m keeps Mount Whitney and Badwater, which the 225 m and 450 m alternatives smooth away. Heights are metres above the EGM2008 geoid. It is a surface model (tree and roof tops), which does not matter at hex scale. Licence: free for any use with the attribution in `sources.yaml`, which the game credits must carry.
- **Land cover: Annual NLCD Collection 1.1, year 2021** (USGS, 30 m, public domain), 1.43 GB, from Source Cooperative's unchanged mirror of the USGS bucket. The older NLCD 2021 download link refused requests (HTTP 403). It covers the United States only, so Canadian and Mexican land is classed by relief alone.

### Analysis grid

Everything is computed on one raster in the map projection with 250 m cells, covering the five states plus 100 km. Each cell gets the average, lowest and highest DEM value that falls in it, the land cover class (read at about 120 m, then the most common class), and a land flag from the same boundaries as the grid files. Ocean has no DEM tiles and counts as 0 m. The grid is saved to `pipeline/out/analysis-250m.npz` on the runner, not committed.

### Terrain classes

Seven classes: `plains`, `hills`, `mountains`, `forest`, `scrub` (desert and scrub), `marsh`, `lake`. Each land cell gets one; the first rule that matches wins:

1. **lake**: NLCD open water (11).
2. **mountains**: NLCD ice and snow (12), or relief of at least 300 m and slope of at least 8 degrees.
3. **marsh**: NLCD woody or herbaceous wetland (90, 95).
4. **forest**: NLCD deciduous, evergreen or mixed forest (41, 42, 43).
5. **hills**: relief of at least 100 m and slope of at least 3 degrees.
6. **scrub**: NLCD shrub and scrub (52) or barren land (31).
7. **plains**: everything else: grassland, farms, pasture and towns on gentle ground. Farms and towns are modern; open ground is the nearest natural class for a valley floor.

**Relief** is the highest minus the lowest elevation in a 2.25 km square around the cell, a simplified form of Hammond's 1964 landform classes. **Slope** is measured on the 250 m cells, which reads gentler than slope on 30 m data, so the slope limits are set lower than a hiker would use. Forest on steep, high-relief ground counts as mountains; forest on gentle ground stays forest. The limits are parameters (`terrain.RULES`, or `build --rules '{...}'`), recorded in each terrain file's `meta.rules`.

A hex's share of a class is its land share times the fraction of its land cells in that class, so the shares add up to the land share in `grid-<miles>mi.json` within rounding.

Over five-state land (nearly the same at every hex size): mountains 25.3%, scrub 22.0%, hills 21.2%, plains 16.5%, forest 12.7%, marsh 1.3%, lake 1.0%. A looser rule set (250 m relief, 6 degrees for mountains; 80 m, 2.5 degrees for hills) gives mountains 32.9% and forest 9.7%; a stricter one (400 m, 10 degrees; 120 m, 4 degrees) gives mountains 16.3% and forest 16.8%.

### Terrain record format

`data/hex/terrain-<miles>mi.json` (15, 20, 30 and 40 miles: 594, 348, 162 and 97 KB) sits beside each grid file and holds one record per grid hex, in the same order, with the same `id`. A parallel file keeps the grid files buildable in CI without any download. `meta` holds the format (`rome-hex-terrain/1`), hex size, class list, rules, sources, units, and `hexesWithoutCells` (hexes with a land sliver too small for any 250 m cell, given all plains and 0 m).

```json
{"elevMax":4404,"elevMean":2876,"elevMin":1163,"elevSd":694,"id":"-1,8","slopeMean":18.2,"terrain":{"forest":0.04,"hills":0.13,"mountains":0.81,"scrub":0.02}}
```

| Field | Meaning |
|---|---|
| `id` | Same as the grid file |
| `elevMean`, `elevMin`, `elevMax` | Mean, lowest and highest ground in metres above sea level, over the hex's land; 0 for a hex with no land |
| `elevSd` | Standard deviation of the 250 m cell elevations, metres: a ruggedness measure |
| `slopeMean` | Mean slope of the 250 m cells, degrees |
| `terrain` | Share of the hex in each class; only nonzero entries; sums to `land` |

### Heightmap

`data/hex/heightmap.png` is a 16-bit greyscale PNG, 656 by 1021 pixels, 2 km per pixel, in the grid's projection, north up. Pixel value = mean land elevation in metres + 1000; 0 = sea. `heightmap.json` gives the bounds in projected metres (west -640,500, south -929,500, east 671,500, north 1,112,500), the corner longitudes and latitudes, and the range (-86 m to 4,106 m at this resolution). Hex `q, r` centres map onto it with the plane formulas in `hexgrid.py` (plane y is minus northing).
