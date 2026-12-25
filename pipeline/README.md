# Data pipeline (Phase 2)

Build-time Python that turns real geography for the five states (California, Oregon, Washington, Nevada, Idaho) into compact hex files in `data/hex/`. It never runs at game time. Owner: the Data Pipeline agent (`.claude/agents/pipeline.md`).

## Run it

From the repo root, after `npm ci` (the boundary data comes from npm packages):

```
python3 -m pip install -r pipeline/requirements.txt pytest
python3 -m pipeline build                  # all five sizes: 10, 15, 20, 30 and 40 miles
python3 -m pipeline build --hex-miles 25   # any other size, for experiments
python3 -m pipeline network                # regions, roads and peaks; no downloads, about 40 seconds
python3 -m pipeline check                  # exit 1 if data/hex/ does not match a fresh build
python3 -m pytest -q pipeline
```

A grid build takes about 2 seconds. Terrain needs the source rasters, which only the `pipeline-fetch` workflow downloads:

```
python3 -m pipeline fetch --layers elevation+land_cover --cache .source-cache
python3 -m pipeline build --cache .source-cache
```

Without `--cache`, `build` and `check` leave `terrain-*.json` and the heightmap as committed, and `check` confirms they still match the grid files (same hexes in the same order, shares that add up to each hex's land share). Layers in `--layers` can be separated by `+`, commas or spaces; use `+` in the workflow, because its cache key may not contain commas.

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
| `overrides.yaml` | Eric's geography overrides, as data: the five from ROADMAP.md (river ones not applied yet) the five restored lakes of issue #167 and the five Great Basin lakes of issue #171 |
| `lakes.py`, `lakes.yaml` | Lake shorelines: modern from Natural Earth, historic from the elevation model; config and method per lake |
| `passable.py`, `passes.yaml` | The impassable rule and the named passes that keep crests open |
| `network.py` | Regions, roads and landmark peaks, from committed files only (issue #189) |
| `movement.py`, `movement.yaml`, `harbors.yaml` | What each hex costs to cross, by land and sea; every weight; natural harbors (issue #217) |
| `capitals.yaml`, `peaks.yaml` | Eric's regional capitals and named roads; landmark summits |
| `passability.yaml` | Eric's hand overrides of passability, placed by latitude and longitude (empty for now, issue #179) |
| `resources.py`, `resources.yaml` | Yields, ore sites, totals and faction claims; every weight and choice (issue #216) |
| `tests/` | pytest tests for every transform |
| `requirements.txt` | Pinned packages; all ship wheels (rasterio bundles its own GDAL) |

## Decisions

**Projection: Albers equal-area conic fitted to the five states.** Standard parallels 34 N and 46 N, centre 40 N 118 W, GRS80 ellipsoid (PROJ string in `project.py`). Albers is a conic projection that keeps area exact, so every hex covers the same ground and "share of a hex" means share of real land; that matters because resource output is computed per hex. The standard parallels sit about one sixth in from each end of the map's span (32.5 N to 49 N), the usual rule; scale error stays under 1% everywhere on the map (0.8% at the Canadian border). The ready-made choices were worse fits: California Albers (EPSG:3310) is centred on California only, and the us-atlas `*-albers-*` files are already projected to screen pixels for the whole country, so the pipeline reads the plain longitude and latitude file (`states-10m.json`) and projects it with pyproj. Long straight borders (the 42nd and 49th parallels, the California and Nevada diagonal) are split into short pieces before projecting, because a straight line in degrees is a curve on the map.

**Hexes: flat-top.** With flat-top hexes the columns run straight north and south, and rows zigzag east and west. The West's main corridors run north and south (the coast, the Central Valley, the Willamette Valley, the Sierra Nevada and Cascades, Interstate 5's route), so the ranges, valleys and the coast line up with hex columns instead of a zigzag. It also gives fewer rows for the tall map (39 at 30 miles instead of about 45). Hex size is the distance between neighbouring centres; a hex's area is (sqrt(3) / 2) times its size squared, 779 square miles at 30 miles.

**Coordinates.** Axial `q, r` as in Red Blob Games' hex guide (redblobgames.com/grids/hexagons). Hex `0,0` is centred on 40 N 118 W at every size, so the grid is stable when data changes. `col, row` are the matching "odd-q" offset coordinates (odd columns sit half a hex further south); row numbers grow southward as on a screen. Both can be negative.

**Shares.** Each hex is intersected with each state. Land outside the five states (Utah, Montana, Arizona, British Columbia, Baja California) is `other`. Canada and Mexico come from Natural Earth (1:50m) and are grown by 3 km so the small gaps between the Census and Natural Earth border lines are not read as sea. Everything that is not land is `ocean`: open sea, and coastal water the Census coastline leaves out (Puget Sound, San Francisco Bay). Lakes inside a state (Tahoe, the Salton Sea, Great Salt Lake in Utah) count as land in the grid files; the terrain files split them out as the `lake` class (see Lakes below).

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

`overrides.yaml` lists Eric's five deliberate exceptions to real geography (ROADMAP.md, "Geography overrides"): what changes, the named features with approximate coordinates, the in-game note, and `confirmed: false` until QA confirms every fact from a cited source. `rivers.py` applies the river entries (issue #204): the boat routes in `rivers.yaml` name the override that sets each one. Source data is never edited.

One later exception is about ore, not water: `silver-hill-tin-left-out` (kind `ore_left_out`, issue #255). Silver Hill, near Spokane, really holds a little tin. Eric leaves it off so that Tallas depends on Almadena for tin. The rule bars the ore in the whole region, so another record of the same hill cannot take its place.

## Elevation and terrain (spiral 1, issue #153)

### Sources

- **Elevation: Copernicus DEM GLO-90** (a digital elevation model, meaning a grid of ground heights, at 3 arc-seconds, about 90 m), 348 one-degree tiles from the public AWS bucket `copernicus-dem-90m`, 1.54 GB. Chosen because it covers the Canadian and Mexican border hexes too (USGS 3DEP stops near the border), needs no sign-in, ships a tile list that leaves out open ocean, and at 90 m keeps Mount Whitney and Badwater, which the 225 m and 450 m alternatives smooth away. Heights are metres above the EGM2008 geoid. It is a surface model (tree and roof tops), which does not matter at hex scale. Licence: free for any use with the attribution in `sources.yaml`, which the game credits must carry.
- **Land cover: Annual NLCD Collection 1.1, year 2021** (USGS, 30 m, public domain), 1.43 GB, from Source Cooperative's unchanged mirror of the USGS bucket. The older NLCD 2021 download link refused requests (HTTP 403). It covers the United States only, so Canadian and Mexican land is classed by relief alone.

### Analysis grid

Everything is computed on one raster in the map projection with 250 m cells, covering the five states plus 100 km. Each cell gets the average, lowest and highest DEM value that falls in it, the land cover class (read at about 120 m, then the most common class), and a land flag from the same boundaries as the grid files. Ocean has no DEM tiles and counts as 0 m. The grid is saved to `pipeline/out/analysis-250m.npz` on the runner, not committed.

### Terrain classes

Seven classes: `plains`, `hills`, `mountains`, `forest`, `scrub` (desert and scrub), `marsh`, `lake`. Each land cell gets one; the first rule that matches wins:

1. **lake**: inside a lake polygon of `lakes.json` (since issue #167). Before that it was NLCD open water (11); NLCD water outside the polygons (rivers, ponds below the size floor) now falls through to the rules below as open ground.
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

`data/hex/heightmap.png` is a 16-bit greyscale PNG, 2624 by 4084 pixels, 500 m per pixel (2 km until issue #189; 9.6 MB), in the grid's projection, north up. Pixel value = mean land elevation in metres + 1000; 0 = sea. `heightmap.json` gives the bounds in projected metres (west -640,500, south -929,500, east 671,500, north 1,112,500), the corner longitudes and latitudes, and the range at this resolution. Hex `q, r` centres map onto it with the plane formulas in `hexgrid.py` (plane y is minus northing).

## 10-mile grid, Vancouver Island, passability overrides (issue #179, Eric Dec 21)

- **10 miles** is built beside 15, 20, 30 and 40 for Eric's trial (7,373 hexes; grid 1.1 MB, terrain 1.4 MB). The campaign size stays 15 until he decides.
- **Region VI.** Vancouver Island and the Gulf Islands south of the 49th parallel are playable. Grid records there carry `regions: {"VI": share}`, the island's real land share from Natural Earth 50m, not grown by the 3 km foreign-land buffer. That land is also counted in `other`, so `other` keeps its meaning. Region hexes count as playable for the sea rings and the `coast` flag, and the lake clip covers them. Counts add `region_land_any` and `region_sq_mi` (about 2,540 square miles). `sea` no longer counts region hexes. Land cover (NLCD) stops at the border, so island hexes get classes from relief only: no forest, which the real island mostly is.
- **Hand overrides** in `passability.yaml` decide last, after the rule and the passes. Each entry has an `at` point and an optional `route` line, so one entry covers the right hexes at every size; a covered hex gets `override: <id>`. `check` confirms committed files against the list.

## Lakes and impassable hexes (spiral 1b, issue #167)

### Lakes: `data/hex/lakes.json` (format `rome-lakes/1`)

Header line, then one lake per line, sorted by `kind` then `id`. Coordinates are whole projected metres `[x east, y north]` in the grid's projection (the heightmap's `boundsM` use the same plane; the hex plane's y is minus this y). Each lake is a list of polygons, each a list of closed rings, outer ring first (counter-clockwise), then holes.

| Field | Meaning |
|---|---|
| `id`, `name` | Slug and name (`name` left out for unnamed Natural Earth lakes) |
| `kind` | `modern` (a lake today) or `historic` (drained or dried after 1850, drawn at its pre-1850 extent) |
| `class` | `lake`, `alkaline` or `reservoir`, as Natural Earth tags it; historic lakes are `lake` |
| `areaKm2` | Area of the drawn polygons, square km |
| `source` | Citation; for historic lakes also `sourceKey` (in `sources.yaml`), `method`, `levelM`, `how`, `drained`, `override`, and `targetKm2` or `checkKm2` |
| `areaAtLevelKm2` | Tulare only: contour areas at 207, 210 and 216 ft, for comparison |
| `polygons` | The shoreline |

**Modern lakes** are Natural Earth 1:10m lakes plus its North America supplement, version 5.1.2, fetched from the project's GitHub repository. Lakes of at least 8 square km within 65 km of the five states are kept; shorelines are simplified to 150 m. Reservoirs are kept and tagged until Eric decides whether the pre-1850 map drops them.

**Historic lakes** are drawn on the 250 m analysis grid: every cell at or below the lake level, connected to the lake's seed point, inside a basin box (less any `exclude` boxes) that stops the contour running into a lower neighbouring basin. The level is either a published lake level (`level`) or the whole-metre level whose area is closest to a published area (`area`). Method, box and citation per lake are in `lakes.yaml`; the citations are in `sources.yaml` under `lakes_historic`. The modern Natural Earth polygon of a restored lake (Lower Klamath, Mono, Walker and Pyramid lakes) is replaced by the historic one. A lake's `class` can be set in `lakes.yaml` (`alkaline` for the salt lakes); the default is `lake`.

The lake share in the terrain files is counted from these same polygons, read back from the committed file, so the drawn shorelines and the shares always agree.

### Impassable: `impassable` and `passes` in the terrain records

Eric, Dec 20: high hexes are impassable for armies on foot, and a hex that holds a named pass stays passable. "High" is two tiers judged on the terrain record (`passable.py`, thresholds in `terrain.RULES`, recorded in each file's `meta.rules`):

- **alpine**: `elevMean` at least 2,000 m and mountains at least 30% of the hex's dry land (land minus lake);
- **rugged**: `elevMean` at least 1,400 m, mountains at least 60% of dry land and `slopeMean` at least 12 degrees.

Every hex that a pass's route line crosses (`passes.yaml`, seeded from `scripts/map/features.mjs` with approach points added, all approximate) is passable and lists the pass in `passes`. `meta.impassable` in each terrain file holds the counts and, for the Sierra Nevada, the Washington and Oregon Cascades, the Klamath Mountains and the California Coast Ranges, whether the range is sealed except at its passes, which passes open it on their own, and otherwise where its easiest crossing tops out. `check` recomputes the flag from the committed records and `passes.yaml` and fails if they disagree.

### Results (run 50699659395, issue #171)

`lakes.json` is 143 KB: 61 modern lakes and 11 historic ones. Lake is 0.88% of five-state land at every hex size (0.8% before #171; it was 1.0% from NLCD water, which also counted rivers and reservoir arms). Hexes with some lake: 185 (15 miles), 151 (20), 105 (30), 95 (40). Impassable counts did not change.

| Historic lake | Method | Level | Drawn area | Published |
|---|---|---|---|---|
| Tulare Lake | area | 63 m (207 ft) | 1,989 km2 (768 sq mi) | 790 sq mi at 216 ft, 1862 and 1868 (EPA 2007) |
| Buena Vista and Kern lakes | area, one level | 86 m (282 ft) | 66 + 54 km2 | 44 sq mi (114 km2) with Goose Lake (EPA 2007) |
| Owens Lake | level | 1,096.4 m | 294 km2 | 287.7 km2 in 1872 (Bacon and others 2018) |
| Tule Lake | area | 1,237 m (4,058 ft) | 400 km2 | 100,000 acres, 405 km2 (USFWS) |
| Lower Klamath Lake | area | 1,247 m (4,091 ft) | 381 km2 | 94,000 acres of marsh, 380 km2 (Robbins) |
| Mono Lake | level | 1,955.9 m (6,417 ft), 1941 | 220 km2 | 55,180 acres, 223.3 km2 (State Water Board 2007) |
| Walker Lake | level | 1,244.2 m (4,082 ft), 1882 | 277 km2 | level only (Lopes and Smith 2007, USGS) |
| Pyramid Lake | level | 1,178 m, 1882 | 571 km2 | level only (Adams and Rhodes 2019) |
| Winnemucca Lake | level | 1,175 m, 1882 | 245 km2 | level only (Adams and Rhodes 2019) |
| Carson Sink | area | 1,180 m | 624 km2 | 105,000 acres, 425 km2, average wet-season flood (USGS 1993) |

Carson Sink overshoots: the playa floor is flat on the DEM, so the contour covers nothing at 1,179 m and 624 km2 at 1,180 m (802 km2 at 1,181 m); whole metres are the DEM's precision. Pyramid and Winnemucca lakes are kept apart by their boxes (they would join through Mud Lake Slough on the 250 m grid; the source says they were never at one level in the late 1800s). Winnemucca Lake was dry in the 1840s, so it is drawn at its 1882 size, before the diversions.

| Hex size | Impassable | of them majority five-state | High hexes opened by a pass route |
|---|---|---|---|
| 15 miles | 263 | 242 | 21 |
| 20 miles | 138 | 126 | 15 |
| 30 miles | 57 | 45 | 9 |
| 40 miles | 33 | 25 | 5 |

At 15 miles the Sierra Nevada is sealed except at its passes, and Donner, Carson, Sonora and Tioga each open it on their own. The Cascades are not sealed: their easiest crossings off the pass routes top out at hex means of 1,112 m (46.0 N, 121.8 W, between Mount St. Helens and Mount Adams) and 1,166 m (45.1 N, 121.7 W, south of Mount Hood). The Klamath Mountains and the California Coast Ranges stay open, as the issue asked.

## Regions, roads and peaks (spiral 2, issue #189)

`python3 -m pipeline network` builds three files from committed ones, so it runs in any session. All lie in the grid's projection, as whole metres `[x east, y north]`.

**Capitals.** `capitals.yaml` holds the 50 places Eric circled on the printed map and four he added to Basin on Dec 21, with the names he wrote (`named: eric`) and suggested names for the open circles (`named: suggested`). `status: candidate` would mark places the pipeline recommends; they get no region until Eric selects them (none are open). `seat: true` marks each faction's own capital. A capital that falls on water or in an impassable hex moves to the nearest open ground.

**`regions-10mi.json`** (`rome-regions/1`): one region per line with its capital, faction, hex list, neighbours and area, then the candidates. Every playable land hex belongs to the capital with the cheapest walk to it, so ranges and walls shape the borders. Impassable hexes belong to a region too, at a high cost, and islands join over water. 6,299 hexes; the smallest region has 11 (Avalon), the median 98, the largest 476 (Portneuf).

**`roads-10mi.json`** (`rome-roads/1`): `roads` are capital-to-capital links with the hexes they cross in order; `tracks` are the drawn lines, with a stretch that several roads share listed once. Roads follow the least-cost path on the 500 m heightmap. Impassable hexes and open water are closed, so a road crosses a wall only at a named pass. Water is read from the 125 m ground tiles, so coast roads stay off the beach. A road may cross narrow water at a steep price; a crossing of 900 m or more is recorded as a ferry (`ferries` on the road, a track with `ferry: true`), which costs an army a slight movement penalty that spiral 5 sets. There are two: Carquinez Strait and The Narrows in Puget Sound. The Golden Gate stays closed (`no_ferry`). A pair gets no road of its own when the network already joins it within 1.3 times the direct cost, or when its road would pass through a third capital. On flat ground a small seeded cost noise makes tracks wander lightly. `routes` in `capitals.yaml` lists roads that must use a named pass (Tehachapi). Islands have no roads.

**`peaks.json`** (`rome-peaks/1`): landmark summits with published heights. The marker sits on the highest heightmap pixel within 2 km. Heights are unconfirmed until QA checks them.

`hex_cost` and `step_cost` in `network.py` are the interim cost surface. Spiral 5 replaces them.

**Vancouver Island** is forest by hand wherever it is not mountains or lake (`terrain_by_hand` in `overrides.yaml`).

## Close-up ground (issue #189)

`data/hex/ground/` holds what the map draws when the camera is near: tiles of 64 by 64 km at 125 m per pixel (`rome-ground/1`, `ground.py`), 19 MB in all, fetched only where the player looks. Each tile is two WebP images: relief shading from the elevation model, and ground cover (`COVER` lists the codes). `overview-*.webp` holds the same two layers for the whole map at 500 m. Colors are mixed in the page, so restyling needs no rebuild. Build them in `pipeline-fetch` with `build_args` `--ground`; that run took about 12 minutes.

- They are for drawing only. Hex terrain, regions and roads do not read them.
- **Shoreline:** the elevation model holds open water at exactly 0 m, which gives a much finer coast than the Census outline. The heightmap uses it too.
- **Forest type:** NLCD deciduous forest is drawn as oak, evergreen as pine, mixed as both. NLCD counts California's live oaks as evergreen, so evergreen forest in California's inland foothills below about 700 m is drawn as oak. That last rule is from general knowledge, not data; a forest type dataset (USFS or LANDFIRE) would replace it.
- **Rivers** are not drawn yet (spiral 3).

## Rivers

`python3 -m pipeline build --rivers-only --cache <dir>` reads NHDPlus Version 2.1 (the national river network, from the EPA and USGS) and writes `data/hex/rivers.json` (each river from source to mouth, with its flow and name along it) and `water-near.png` (distance to the nearest year-round stream, 1 km squares). It runs in the `pipeline-fetch` workflow, because agent sessions cannot reach the source.

`python3 -m pipeline network` then works from the committed files and writes `rivers-10mi.json`:

- **blocked**: steps between neighbouring hexes that a big river separates. An army cannot take them.
- **slow**: steps across a smaller river. They cost extra (the amount comes in spiral 5).
- **crossings**: the fords and ferries that open a step across a big river. Roads pay a high price to cross, so they gather at few places. Land that rivers alone would cut off gets one ford marked `wild`.
- **navigable**: how far boats go, from Eric's overrides and, where he has not decided, from cited steamboat history.
- **water**: the share of each hex near a year-round stream.

The limits (5,000 cubic feet per second for a big river, 1,000 for a slow one, 20,000 for a ferry) are in `rivers.yaml`. Flow is the source's gage-corrected estimate, except where canals took more than 40 percent of the river, where its runoff estimate stands in.

## Resources (spiral 4, issue #216)

`python3 -m pipeline resources` writes `data/hex/resources-10mi.json` (format `rome-resources/1` in `src/shared/hexmap.ts`): grain, timber, cattle and wine from 0 to 100 for every playable hex, ore sites, totals per region, and a verdict on every strength and weakness in ROADMAP.md's faction table that is about a good. 100 is the best hex on the map for that good, so the scales of two goods cannot be compared. Yields are what the land could give; one hex can score on several goods, and the campaign decides what it is used for.

Two committed files feed it, both written on the runner by `build --resources-only` (layers `soils+mineral_sites+climate+rain+wine+land_cover`), so weights can change in any session without a download:

- `resource-inputs-10mi.json`: measured facts per hex and no judgment. Columns and units are in its header.
- `mrds-sites.json`: the US Geological Survey mineral records worth choosing from.

All weights are in `resources.yaml`, with a comment on each.

**Grain** is soil times rain times warmth.
- *Soil* is the land capability class from STATSGO2, the US soil map (class 1 has few limits, classes 5 to 8 are not ploughed). The better of a soil's irrigated and non-irrigated class is used. The non-irrigated class already marks a soil down for a dry climate; with rain as its own factor, using it alone would count drought twice.
- *Rain* is the PRISM yearly normal. Dry-farmed wheat starts at 200 mm and does fully well from 600 mm.
- *Modern irrigation is not counted.* The Imperial Valley scores 0.
- *Natural floods are.* Before levees and dams the Sacramento, San Joaquin, Colorado and Snake spread over their plains each year, and seed can go into the wet silt as the water falls. A 500 m square is natural floodplain when it is gentle, at most 6 m above the nearest river, and within a reach that grows with the river's flow before dams (1 km at 300 cubic feet per second, 8 km at 5,000, 15 km at 20,000). There the river's water is worth 0.75 of full rain. This covers about 11,200 square miles. It matters most on the lower Colorado and the San Joaquin; it hardly moves the faction totals, because the Sacramento Valley gets enough rain anyway.
- Delta ground at or below 1 m counts as tidal marsh, not farmland.

**Timber** is the forest share of modern land cover times a growth factor from rain and warmth. The soil map's forest growth figures would be better but are nearly absent in Oregon and Washington, so one curve, shaped on the figures from California and Idaho, serves every state. Clear-cuts show as scrub in the land cover, so the Coast Range reads a little low.

**Cattle** is open ground up to 10 degrees of slope times its forage times water. Forage is the soil map's range production (pounds per acre in a normal year). Where it has none, mostly ploughed valleys, a curve by rain fills in; it follows the medians of the hexes that have a figure. Water is the share of land within 5 km of a year-round stream, and dry ground keeps a quarter of its value. Modern herds are not used, because they follow feedlots and irrigated hay.

**Wine** is open ground, raised where a legal wine appellation (AVA) lies and again where a small one does, times warmth, winter cold and rain. Vines are not irrigated either, so the Yakima Valley, a leading wine country today, scores almost nothing.

**Ores.** Majors are picked by hand in `resources.yaml`, each with its MRDS record number and a reason: a leading district whose ore an Iron Age miner could find and work near the surface. Minor sites follow a rule, so nobody chooses who gets them: mines are ranked by the summed size of same-ore mines within 20 km and taken from the top, at least 60 km apart, up to a limit per ore. Gold too fine to see, deep ore bodies, and lead or paint pits listed under another ore are left out by name. So is the tin of Majuba Hill, Nevada, which was found underground in 1917 by miners exploring for copper. One minor site, Sterling Creek in south-west Oregon, is placed by hand, because the rule passes over that gold country. A deposit's real tonnage is not modelled.

**Claims.** A strength holds from 30% of the map's total and holds partly from 20% (an even share for four factions is 25%). A weakness holds up to 15% and partly up to 25%. A major ore site counts 3 and a minor one 1. The thresholds were set before the first result was seen. The verdicts live in the output file, not here, so they cannot go stale.

**Vancouver Island** has set values (`vancouver-island-resources` in `overrides.yaml`), because every source stops at 49 N. It has no ore sites.

**Known limits.** Today's climate stands in for the Iron Age's. Rain is 4 km data and soils are 1:250,000, so a small valley inside a rough hex can be missed. Only the 10-mile grid is built.

## Battlefields and battle tags (spiral 6, issue #218)

```
python3 -m pipeline build --cache DIR --battlefields build   # the fields and the tags (pipeline-fetch workflow)
python3 -m pipeline build --battlefields averages            # average maps and fords only, from committed files (issue #229)
python3 -m pipeline build --battlefields tags                # the tags only, from committed files
```

The workflow needs the layers `battlefield_elevation+modern_works+land_cover+rivers_and_lakes`. To try a new place, add it to `battlefields.yaml` and run `--battlefields scout` (12 km windows at 20 m) or `raw` (5.2 km at 10 m) with the places under `scout:` or `candidates:`. The windows come back as `.npz` files for looking at. Delete them before the PR.

**`data/hex/battlefields/`** (format `rome-battlefields/1`): `index.json` and, per field, a height PNG and a cover PNG, 400 by 400 pixels at 10 m, grid north up. `battlefields.yaml` holds each place, its battle box and every hand decision with its source. `meta.boxes` reports the slope and relief in each box, and the slope, height and wet share where each army stands (400 m front, 120 m deep, 465 m from the middle of the box).

Taking the modern world out, in order (`restore` in `battlefields.py`):

1. Strips along TIGER roads and railways and NHDPlus canals (60 m each side of a freeway, 20 m of a street, 45 m of a canal), and shapes drawn by hand under `remove`, are cut out and filled like a stretched skin from the ground beside them.
2. Land that NLCD calls built or farmed is smoothed: over 110 m in towns and 45 m on fields where it is flat, and over 25 m on slopes. River beds and banks keep their real shape. A scrap of open ground under 2 hectares inside a town counts as town.
3. A river in a concrete channel gets a plain bed 1.8 m deep.

Cover comes from NLCD. Evergreen forest is oak or pine by the same rule as the ground tiles. Built and farmed land becomes grass on the flat, and on hillsides the commonest natural cover within a few hundred metres. A strip of trees about four river widths to each side is put back beside a river on such land; its uneven edge is seeded noise, not data. Lone wet patches under 4 hectares are stock ponds and become grass. A river is the NHDPlus line moved onto the lowest ground near it, as wide as 7.2 times the square root of its flow in cubic metres a second (Andreadis, Schumann and Pavelsky 2013).

What this cannot do: it does not know what a hill looked like before it was graded, so ground under a city is a smooth guess. Rivers keep today's course. Heights come from the newest survey, so gravel pits and mine tailings that no data marks may remain.

**Places looked at and left out:** Newhall Pass (freeway junction, landfill and reservoirs), Santa Susana Pass (freeway cut and housing over the whole pass floor), Las Virgenes (good ground, but 12 degrees on average and no level place for two armies), the Panorama Bluffs at Bakersfield (city and oil field), the north foot of the Sutter Buttes (squared-off duck ponds), and Vincent Gap in the San Gabriel Mountains (20 degrees on average, more than half of it too steep to stand on).

**Average battle maps** (issue #229; Eric, Dec 10: a fixed set, a few for each kind of country). `averages` in `index.json` holds two to four squares of 1,500 m for each kind, cut from the fields. The choices are in `averages.yaml`, the rules in `averages.py` (`LOOKS` and `faults`), and `test_averages.py` holds every square to them. All of it is measured on the ground as a battle gets it, 640 m wide and 2.34 times smaller:

- It looks like its kind by the rules for the tags. Slope is measured between 250 m cells, as in the hex files. At 10 m the same hills read steeper, up to twice as steep where they are finely cut.
- 20 units of each faction fit: at most 10% of an army's places on ground over 20 degrees (15% in steep hills and passes), at most 3% in deep water.
- The armies stand level within 5 m, or 7 m in steep hills. In a pass the defender may stand up to 20 m higher.
- Battles between two computers do not favor a side. Measuring cannot promise that: two squares passed every rule above and side 0 still won 14 and 13 of 16 battles there, so they were changed. A new square needs 16 battles or more, equal armies, both ways round.
- A way at least 30 m wide joins the armies without steep ground or deep water. Where a river parts them, each of two fords or more gives such a way alone.
- Two squares of one field and kind lie 750 m apart, or are turned by 60 degrees.

Missing: `coast`, because no field touches the sea. `pine-forest` comes from Wrightwood, the one field with conifers. `desert-scrub` meets its rule (40% scrub and bare ground), but no field lies in the Great Basin or the Mojave, where many such hexes are. New fields need the workflow above.

**Fords** (`fords` on the six fields with water) are a judgment, not a record. The elevation survey sees only the surface of the water, so nothing here knows a depth. A ford stands where the surface falls fastest, where the river is widest, or on a straight between two bends, and never where a bank is a cliff.

**`battle-tags-10mi.json`** (format `rome-battle-tags/1`): one to three average battle maps for each playable hex that is not impassable. The rules are in `meta.rules`, in plain words, and in `tag`. Cover shares come from the 500 m overview of the ground tiles, which keeps the forest on mountains that the terrain file counts as mountains.

## Movement (spiral 5, issue #217)

`python3 -m pipeline movement` writes `data/hex/movement-10mi.json` (format `rome-movement/1`) from committed files in about 15 seconds. The rules that turn it into a march are in `src/shared/march.ts`. `movement.py` holds a copy of them, and a test compares the two on 22 routes. Every weight, with its reason, is in `movement.yaml`.

**Land.** A flat, open, watered hex off the road costs 1. Each part adds to that.

| Part | From | Weight |
|---|---|---|
| slope | `slopeMean` in the terrain file | 0.08 a degree above 1 degree, close to Tobler's hiking function |
| climb | Metres gained and lost, halved, on the easiest way through the hex on the 500 m heightmap, averaged over its three crossings | 1 per 1,000 m, twice Naismith's rule, for animals and baggage |
| forest | Canopy, a typical value for each forest class of the 125 m ground tiles | 0.8 at full canopy |
| dry | Distance to a year-round stream or fresh lake (0 at 5 km, full at 30 km), times how dry the climate is (PRISM rain: full at 200 mm a year, none at 500 mm) | 1 at most |
| ground | Shares of brush, marsh and bare ground | 0.2, 1.5 and 0.6 |

**Lakes and sea need boats.** A hex has no `parts` when lakes cover more than half of its land or less than a tenth of it is dry, unless a road runs through it. `meta.straits` lists steps between two enterable hexes with only water between them (the Golden Gate, Juan de Fuca, the San Juan Islands). `march.ts` does not read that list: a caller must add it to the blocked river steps, or an army can walk to Vancouver Island.

**Water.** A ship enters a hex when 8% of it is water joined to the sea. Within two hexes of land it is coastal, farther out open. It is sheltered when land closes off at least 80% of the bearings within 30 km. Lake Pend Oreille and the two river ports are sheltered by hand; other lakes carry no ships. Rivers are not in `water`: river travel follows `navigable` in the rivers file.

**Price or speed.** ORBIS, Stanford's model of Roman travel, gives freight prices of 1 by sea, 5 down a river, 10 up it and 52 by wagon. That is what moving grain costs, not how fast an army goes: ships were about 5 times as fast as marching men, not 52. `rules.sea`, `riverDown` and `riverUp` follow speed, because an army at sea spends the same allowance as on a march. `meta.supply` holds the prices, for supply and trade in Phase 3.

**Harbors.** 35, in `harbors.yaml`. The quality is a hand judgment of the place without modern works. Entries marked `basis: unverified` rest on general knowledge until QA reads the source they name.

**Known limits**
- Winter is mud, everywhere alike. The rules have one factor per season, so snow on Donner is no worse than mud in the valley.
- Canopy is by class, not measured: neither address tried for the Tree Canopy Cover data worked on the runner.
- Streams in the source are today's. Desert springs are missing, so some waterless country had water an army could find.
- No road runs straight from Shasta over the Siskiyou, and none joins Fresno and Merced directly, so the way Interstate 5 takes is longer here than in life.

**Winter passes** (Eric, Dec 22). A named pass closes in winter when its summit stands above the snow line: 7,000 ft at Donner, about 1,000 ft lower for every 175 miles north (`snow` in `movement.yaml`, summit heights in `passes.yaml`). That closes Tioga, Sonora, Carson, Donner, Lolo, Lookout, White Pass and Stevens. Snoqualmie, Santiam and Willamette Pass stay open. The list with its hexes is `snow` in the movement file. An army caught on a closed pass when winter comes loses a share of its men (`snowLoss`), once, and may then march out. No capital is cut off (tested). The line is close to Donner (about 100 ft), Santiam and Willamette Pass (about 200 ft): those three are Eric's choice as much as the data's.

## Settlements (issue #231)

`python3 -m pipeline settlements` writes `data/hex/settlements-10mi.json` (`rome-settlements/1`) from the committed regions, roads, resources and movement files and the list in `towns.yaml`. No download is needed.

Eric's decisions (Dec 22): a region has a capital, one to three towns (more in a region of over 300 hexes), and villages. Taking the capital takes the region. Taking a town takes what it holds and a share of the region's income. When the capital falls, a town with a garrison holds out and an empty one goes with it. Villages are only drawn.

- **Where towns stand.** On a real mine, harbor or road junction, chosen by hand from the sites the other files hold, or on farmland where a region has nothing better. The build refuses a town in the wrong region, too close to another settlement, or too far from what it says it holds. A site within one hex of a capital belongs to the capital.
- **Share.** The part of the region's yields (grain, timber, cattle and wine added together) from hexes within 3 of the town and nearer to it than to the capital or another town, at most 45% for a region's towns together. Ore and harbor income is not in the share: it comes with the site.
- **Size, 1 to 5.** A town starts at 1, plus 1 each for a grain total of 500, a major mine or good harbor, and a junction, up to 3. A capital starts at 3, at 4 in the richest third of regions or on a great harbor, and a faction's own capital at 5. Growth is Phase 3.
- **Villages.** One in each hex with a grain yield of 25 or more (of 100), at a repeatable spot on dry ground at least 9 km from a capital or town.
- **Names** are suggestions in Eric's pattern until he accepts them (`named: suggested`).

## The eastern Basin (issue #234)

Eric, Dec 22: the map does not stop at the lines of Nevada and Idaho. Region code `EB` in the grid files is the land out to the line in `east-edge.json`: the Wasatch crest and the high plateaus, traced on the heightmap as the highest path between points chosen by hand, then the Colorado River from NHDPlus. A hex with none of the five states joins when at least 30% of it is inside.

- **Regions.** `network.EXTRA_OWNERS` lets this land join only Ruby, Groom, Portneuf and Vegas, by the cheapest walk.
- **Road.** Portneuf to Vegas runs through Logan, Salt Lake City, Fillmore, Cedar City and St. George (`routes` with `through` in `capitals.yaml`).
- **Yields** come from the same sources as the five states; Utah and Arizona were added to the soil downloads. The mineral records are read for the five states only, so the two mines Eric chose (Bingham, Iron Springs) carry their own place and source in `resources.yaml`.
- **The far bank.** For a river in `border_rivers` (`rivers.yaml`), a hex belongs to the bank that holds most of its playable land. One that lies mostly beyond the river is closed to armies: no ford or ferry is made for it.
