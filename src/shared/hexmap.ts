// Contract for the campaign hex files the Data Pipeline writes to data/hex/ (Phase 2).
// Owned by the Lead. The pipeline's writer (pipeline/output.py) and the map viewer both follow it.
// A field added by a later pipeline spiral is added here first, in its own Lead PR, as an optional
// field, and the format version only changes when an existing field changes meaning.

/** The five states of the v1 map. */
export type StateCode = 'CA' | 'OR' | 'WA' | 'NV' | 'ID';

/** One hex of `data/hex/grid-<miles>mi.json` (format `rome-hex-grid/1`). Shares are fractions of the hex's area. */
export interface HexRecord {
  /** `"q,r"`, unique within a file. */
  id: string;
  /** Axial coordinates. Flat-top hexes; hex 0,0 is centred on 40N 118W at every size. */
  q: number;
  r: number;
  /** Odd-q offset coordinates; row grows southward. */
  col: number;
  row: number;
  /** Hex centre in degrees. */
  lat: number;
  lon: number;
  /** Share of the hex in each of the five states; only nonzero entries; empty for sea hexes. */
  states: Partial<Record<StateCode, number>>;
  /** Share that is land outside the five states (Canada, Mexico, other US states). */
  other: number;
  /** Share that is land: sum of `states` plus `other`, within rounding. */
  land: number;
  /** 1 - land. */
  ocean: number;
  /** True when the hex holds five-state land and ocean. */
  coast: boolean;
}

/** Counts the pipeline reports for one hex size. */
export interface HexCounts {
  coastal: number;
  cols: number;
  rows: number;
  five_state_sq_mi: number;
  hexes_in_file: number;
  land_any: number;
  land_area_equiv: number;
  land_majority: number;
  sea: number;
}

/** File header. Extra keys may appear; readers ignore what they do not know. */
export interface HexGridMeta {
  format: 'rome-hex-grid/1';
  hexMiles: number;
  hexSqMi: number;
  orientation: 'flat-top';
  /** PROJ string of the equal-area projection the grid was built in. */
  projection: string;
  /** Centre-to-corner radius in metres. */
  radiusM: number;
  counts: HexCounts;
  [extra: string]: unknown;
}

/** The whole file: header plus hexes sorted by row, then col. */
export interface HexGridFile {
  meta: HexGridMeta;
  hexes: HexRecord[];
}

/** Hex sizes the pipeline builds. 15 was added on Dec 20 for comparison. */
export const HEX_SIZES_MILES = [15, 20, 30, 40] as const;

/** The campaign's hex size, centre to centre (Eric, Dec 20, after comparing 15 and 20 on the map view). */
export const HEX_MILES = 15;

// ---- Spiral 1: terrain and relief (format rome-hex-terrain/1, rome-heightmap/1), Dec 20 ----

/** Terrain classes a hex is split into. Shares of a hex sum to its grid record's `land`. */
export type TerrainClass = 'plains' | 'hills' | 'mountains' | 'forest' | 'scrub' | 'marsh' | 'lake';

/** One hex of `data/hex/terrain-<miles>mi.json`, same order and ids as the grid file of that size. */
export interface HexTerrain {
  id: string;
  /** Mean, lowest and highest ground over the hex's land, whole metres above sea level. 0 when the hex has no land. */
  elevMean: number;
  elevMin: number;
  elevMax: number;
  /** Standard deviation of cell elevations in whole metres: a ruggedness measure. */
  elevSd: number;
  /** Mean slope of cells, degrees. */
  slopeMean: number;
  /** Share of the hex area in each class; only nonzero entries. */
  terrain: Partial<Record<TerrainClass, number>>;
}

/** Terrain file header. Extra keys may appear; readers ignore what they do not know. */
export interface HexTerrainMeta {
  format: 'rome-hex-terrain/1';
  hexMiles: number;
  /** File name of the grid this terrain belongs to. */
  grid: string;
  classes: TerrainClass[];
  /** Thresholds behind the class rules (documented in pipeline/README.md). */
  rules: Record<string, number>;
  /** Size of the analysis cells, metres. */
  analysisCellM: number;
  /** True when land cover was used, false when classes come from elevation and slope only. */
  landCover: boolean;
  sources: string[];
  units: string;
  /** Land slivers too small for any cell: recorded as all plains at 0 m. */
  hexesWithoutCells: number;
  [extra: string]: unknown;
}

export interface HexTerrainFile {
  meta: HexTerrainMeta;
  hexes: HexTerrain[];
}

/** `data/hex/heightmap.json`, describing `data/hex/heightmap.png` (16-bit grey, value = metres + offsetM, 0 = sea). */
export interface HeightmapMeta {
  format: 'rome-heightmap/1';
  file: 'heightmap.png';
  /** Same PROJ string as the grid files. */
  projection: string;
  /** Pixel size, metres. */
  cellM: number;
  width: number;
  height: number;
  /** West, south, east, north, in projected metres. */
  boundsM: [number, number, number, number];
  cornersLonLat: Record<'nw' | 'ne' | 'sw' | 'se', [number, number]>;
  offsetM: number;
  elevMinM: number;
  elevMaxM: number;
  [extra: string]: unknown;
}
