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

/** Hex sizes the pipeline builds until Eric picks one (ROADMAP, "Open decisions"). */
export const HEX_SIZES_MILES = [20, 30, 40] as const;
