// Contract for the campaign hex files the Data Pipeline writes to data/hex/ (Phase 2).
// Owned by the Lead. The pipeline's writer (pipeline/output.py) and the map viewer both follow it.
// A field added by a later pipeline spiral is added here first, in its own Lead PR, as an optional
// field, and the format version only changes when an existing field changes meaning.

/** The five states of the v1 map. */
export type StateCode = 'CA' | 'OR' | 'WA' | 'NV' | 'ID';

/**
 * Playable regions outside the five states (Eric, Dec 21, #179). VI: Vancouver Island and the Gulf
 * Islands south of the 49th parallel (British Columbia). EB (Eric, Dec 22, #234): the eastern Basin,
 * from Nevada and Idaho to the Wasatch crest and the Colorado River. No new capital: it belongs to
 * the regions Ruby, Groom, Portneuf and Vegas.
 */
export type RegionCode = 'VI' | 'EB';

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
  /** Share that is land outside the five states (Canada, Mexico, other US states). Includes any `regions` land. */
  other: number;
  /** #179: share in each playable region outside the five states; present only when nonzero. Also counted in `other`. */
  regions?: Partial<Record<RegionCode, number>>;
  /** Share that is land: sum of `states` plus `other`, within rounding. */
  land: number;
  /** 1 - land. */
  ocean: number;
  /** True when the hex holds playable land (five states or a region) and ocean. */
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
  /** #179: hexes with region land, and the region land area in square miles. */
  region_land_any?: number;
  region_sq_mi?: number;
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

/** Hex sizes the pipeline builds. 15 was added on Dec 20 for comparison, 10 on Dec 21 for Eric's trial (#179). */
export const HEX_SIZES_MILES = [10, 15, 20, 30, 40] as const;

/** The campaign's hex size, centre to centre: 10 miles (Eric, Dec 21, after trying 10 on the map view; 15 was his Dec 20 pick). */
export const HEX_MILES = 10;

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
  /** Spiral 1b: armies on foot cannot enter (a high hex that no pass route crosses). Rule in `HexTerrainMeta.impassable`. */
  impassable?: boolean;
  /** Spiral 1b: names of passes (pipeline/passes.yaml) whose route crosses this hex. Present only when not empty. */
  passes?: string[];
  /** #179: id of the hand override in pipeline/passability.yaml that set `impassable` here, overriding the rule and the passes. */
  override?: string;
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
  /** Spiral 1b: how impassable hexes were chosen and which ranges they wall off. */
  impassable?: HexImpassableReport;
  /** Spiral 1b: where the lake share comes from ('lakes.json' or 'NLCD open water'). */
  lakes?: string;
  [extra: string]: unknown;
}

/** One mountain range in the impassable report. */
export interface RangeWallResult {
  /** No passable chain joins the two sides once every pass route is closed. */
  sealedExceptPasses: boolean;
  /** The sides are joined with the pass routes open. */
  openWithPasses: boolean;
  /** Passes that open a sealed range on their own. */
  opensAlone: string[];
  /** When not sealed: the highest hex on the easiest crossing that avoids every pass route. */
  crossingAt?: { id: string; lat: number; lon: number; elevMean: number };
}

export interface HexImpassableReport {
  rule: string;
  impassable: number;
  impassableFiveStateMajority: number;
  highBeforePasses: number;
  openedByPasses: number;
  ranges: Record<string, RangeWallResult>;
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

// ---- Spiral 1b: lakes (format rome-lakes/1), Dec 20 ----

export type LakeKind = 'modern' | 'historic';
export type LakeClass = 'lake' | 'alkaline' | 'reservoir';
/** Rings of [x, y] in whole projected metres (x east, y north), outer ring first and counter-clockwise, then holes; every ring closed. */
export type LakePolygon = [number, number][][];

/** One lake of `data/hex/lakes.json`. Historic lakes are drained lakes restored to their pre-1850 extent (ROADMAP override 6). */
export interface LakeRecord {
  id: string;
  /** Left out for unnamed lakes. */
  name?: string;
  kind: LakeKind;
  class: LakeClass;
  areaKm2: number;
  /** Citation for the shoreline. */
  source: string;
  polygons: LakePolygon[];
  /** Historic lakes only: */
  sourceKey?: string;
  /** Drawn at a published level, or at the level that matches a published area. */
  method?: 'level' | 'area';
  /** Contour level in metres above the geoid. */
  levelM?: number;
  /** One sentence: how the shoreline was drawn. */
  how?: string;
  /** When and how people drained it, for an in-game note. */
  drained?: string;
  /** Id in pipeline/overrides.yaml. */
  override?: string;
  targetKm2?: number;
  checkKm2?: number;
  /** Contour area at other levels, keyed by level in metres. */
  areaAtLevelKm2?: Record<string, number>;
}

export interface LakesMeta {
  format: 'rome-lakes/1';
  /** Same PROJ string as the grid files. */
  projection: string;
  sizeFloorKm2: number;
  simplifyM: number;
  sources: string[];
  [extra: string]: unknown;
}

/** Header plus lakes sorted by kind, then id. */
export interface LakesFile {
  meta: LakesMeta;
  lakes: LakeRecord[];
}

// ---- Spiral 2: regions, roads and landmark peaks (rome-regions/1, rome-roads/1, rome-peaks/1), Dec 21 ----

export type FactionCode = 'valley' | 'southland' | 'cascadia' | 'basin';

/** A place that is, or could become, a regional capital. */
export interface CapitalRecord {
  /** Stable slug. */
  id: string;
  name: string;
  /** Whether Eric wrote the name or it is a suggestion for him to accept or change. */
  named: 'eric' | 'suggested';
  /** Who holds it at the start (inferred from Eric's page; draft). */
  faction: FactionCode;
  /** The real place, for finding it on a modern map. */
  near: string;
  /** True for a faction's own capital: one per faction. */
  seat?: true;
  /**
   * A new name the capital takes once it has everything in `when` (Eric, Dec 21). For the campaign
   * (Phase 3) to apply. It is a surprise: nothing on the map may show it before then.
   */
  renames?: { to: string; when: ('garrison' | 'wall')[] };
  /** Latitude, longitude. */
  at: [number, number];
  /** Whole projected metres, x east and y north. */
  xy: [number, number];
  /** Id of the hex the capital stands in. */
  hex: string;
}

/** One region of `data/hex/regions-<miles>mi.json`: a capital and the land that reaches it most cheaply. */
export interface RegionRecord extends CapitalRecord {
  /** Ids of every hex in the region, impassable ones included. */
  hexes: string[];
  /** Ids of the regions it touches. */
  neighbours: string[];
  areaSqMi: number;
}

export interface RegionsFile {
  meta: { format: 'rome-regions/1'; hexMiles: number; grid: string; projection: string; [extra: string]: unknown };
  /** Each playable land hex is in exactly one region. */
  regions: RegionRecord[];
  /** Recommended capitals Eric has not selected. They have no region. */
  candidates: CapitalRecord[];
}

export type RoadSurface = 'dirt' | 'paved';

/** Where a road crosses narrow water. An army may cross for a slight movement penalty (Eric, Dec 21), set in spiral 5. */
export interface FerryRecord {
  name?: string;
  /** The hex the penalty applies in, one of the road's. */
  hex: string;
  /** Latitude, longitude of mid-water. */
  at: [number, number];
  /** Shore to shore. */
  km: number;
}

/** A road between two capitals. */
export interface RoadRecord {
  id: string;
  /** Region ids. */
  from: string;
  to: string;
  surface: RoadSurface;
  class: 'major';
  miles: number;
  /** Hex ids in order from one capital to the other; each touches the next. Never an impassable hex. */
  hexes: string[];
  /** Named passes it uses. */
  passes?: string[];
  ferries?: FerryRecord[];
}

export interface RoadsFile {
  meta: { format: 'rome-roads/1'; hexMiles: number; grid: string; projection: string; [extra: string]: unknown };
  roads: RoadRecord[];
  /** What the map draws: lines in whole projected metres, with a stretch several roads share listed once. */
  tracks: { points: [number, number][]; /** Over water, shore to shore. */ ferry?: true }[];
}

/** One summit of `data/hex/peaks.json`. */
export interface PeakRecord {
  id: string;
  name: string;
  /** Published height. The drawn ground is a little lower, because the heightmap averages 500 m squares. */
  elevFt: number;
  elevM: number;
  at: [number, number];
  /** Highest heightmap pixel near `at`, in projected metres. */
  xy: [number, number];
  /** 1 is named at every zoom, 2 only closer in. */
  tier: 1 | 2;
}

export interface PeaksFile {
  meta: { format: 'rome-peaks/1'; projection: string; source: string; confirmed: boolean; [extra: string]: unknown };
  peaks: PeakRecord[];
}

// ---- Spiral 3: rivers (rome-rivers/1, rome-river-hexes/1), Dec 21 ----

/** One river of `data/hex/rivers.json`, from where it first matters to its mouth or the edge of the data. */
export interface RiverRecord {
  /** NHDPlus level path number, which stays the same between builds. */
  id: number;
  name?: string;
  /** Whole projected metres, source to mouth. */
  points: [number, number][];
  /** Mean yearly flow in cubic feet per second: `[point index, cfs]`, in force from that point on. It never falls. */
  flow: [number, number][];
  /** Flow at the last point. */
  cfs: number;
  /** Where the name changes along the way: `[point index, name]`. */
  names?: [number, string][];
  /** Id of the river it joins, when that river is in the file. */
  into?: number;
}

export interface RiversFile {
  meta: { format: 'rome-rivers/1'; projection: string; [extra: string]: unknown };
  /** Largest first. */
  rivers: RiverRecord[];
}

/** The step between two neighbouring hexes, in either direction. */
export interface RiverStep { a: string; b: string; river: string }

/**
 * A place where an army can cross a big river (Eric, Dec 21: big rivers stop armies except at fords,
 * bridges and ferries; small rivers only slow them). Bridges are a later campaign upgrade of a crossing.
 */
export interface RiverCrossing {
  id: string;
  river: string;
  kind: 'ford' | 'ferry';
  /** Flow there. */
  cfs: number;
  at: [number, number];
  xy: [number, number];
  /** Roads that use it. */
  roads: string[];
  /** The hex steps it opens. None of them is in `blocked`. */
  steps: [string, string][];
  /** No road: it is there because rivers alone would otherwise cut the land off. */
  wild?: true;
}

/** How far boats go on one river system. */
export interface BoatRoute {
  id: string;
  name: string;
  /** Hex ids from the sea (or `from`) to the head; each touches the next. */
  hexes: string[];
  points: [number, number][];
  miles: number;
  from?: { name: string; at: [number, number] };
  /** Where boats stop. */
  head: { name: string; at: [number, number] };
  /** The entry of pipeline/overrides.yaml that sets it, and that entry's map note. */
  override?: string;
  note?: string;
  /** Citation, where history decides instead of an override. */
  source?: string;
  /** A lake fleet: boats here never reach the sea. */
  landlocked?: true;
}

export interface RiverHexesFile {
  meta: { format: 'rome-river-hexes/1'; hexMiles: number; grid: string; projection: string; bigCfs: number; slowCfs: number; ferryCfs: number; waterNearM: number; [extra: string]: unknown };
  /** Steps an army cannot take. */
  blocked: RiverStep[];
  /** Steps that cost extra (the amount is spiral 5's). */
  slow: RiverStep[];
  crossings: RiverCrossing[];
  navigable: BoatRoute[];
  /** For each playable land hex, the share of its land near a year-round stream. */
  water: { id: string; near: number }[];
}

// ---- Spiral 4: resources (rome-resources/1), Dec 21 ----

/** Goods a hex yields. */
export type Yield = 'grain' | 'timber' | 'cattle' | 'wine';
/** Goods that come from single places. */
export type Ore = 'gold' | 'silver' | 'copper' | 'tin' | 'iron';

export interface HexResources {
  id: string;
  /** 0 to 100, whole numbers, only nonzero entries. 100 is the best hex on the map for that good. */
  yields: Partial<Record<Yield, number>>;
}

export interface OreSite {
  id: string;
  name: string;
  ore: Ore;
  size: 'major' | 'minor';
  at: [number, number];
  xy: [number, number];
  hex: string;
  /** Record number and data set, or a citation. */
  source: string;
}

/** One strength or weakness the faction design rests on, judged against the data. */
export interface FactionClaim {
  faction: FactionCode;
  good: Yield | Ore;
  claim: 'strong' | 'weak';
  verdict: 'holds' | 'partly' | 'fails';
  /** The faction's share of the five-state total, 0 to 1. */
  share: number;
  note: string;
}

export interface ResourcesFile {
  meta: { format: 'rome-resources/1'; hexMiles: number; grid: string; projection: string; sources: string[]; rules: Record<string, unknown>; [extra: string]: unknown };
  /** Playable land hexes with at least one yield. */
  hexes: HexResources[];
  ores: OreSite[];
  /** Sum of hex yields per region, and the ids of its ore sites. */
  regions: { id: string; faction: FactionCode; yields: Partial<Record<Yield, number>>; ores: string[] }[];
  claims: FactionClaim[];
}

// ---- Spiral 5: movement (rome-movement/1), Dec 21. The rules that use it are in march.ts. ----

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** What makes land slow. Each part adds to 1, the cost of a flat, open, watered hex. */
export type CostPart = 'slope' | 'climb' | 'forest' | 'dry' | 'ground';
export type WaterKind = 'open' | 'coastal' | 'sheltered';

export interface HexMovement {
  id: string;
  /** Added cost of each part, two decimals, only nonzero entries. Absent on hexes no army can enter (impassable, sea, lake). */
  parts?: Partial<Record<CostPart, number>>;
  /** Set on every hex a ship can enter. A coastal land hex can have both. */
  water?: WaterKind;
}

export interface Harbor {
  id: string;
  name: string;
  /** Natural shelter, as a ship without modern works would find it. */
  quality: 'great' | 'good' | 'poor';
  at: [number, number];
  xy: [number, number];
  hex: string;
  source: string;
}

/** Multipliers on single parts, `river` on river travel. 1 when absent. Traits work anywhere (Eric, Dec 20). */
export type MarchTraits = Partial<Record<CostPart | 'river', number>>;

export interface MovementRules {
  /** Cost points an army on foot may spend in a turn (one season). */
  allowance: number;
  /** On a road, the surface factor by season, applied to 1 plus the parts below. */
  road: Record<RoadSurface, Record<Season, number>>;
  /** How much of each part a road still feels. */
  roadParts: Record<CostPart, number>;
  /** Off-road factor by season. */
  season: Record<Season, number>;
  /** Added cost of the step across: a slow river, a ford, a ferry (big river or strait). */
  slowRiver: number;
  ford: number;
  ferry: number;
  /** Cost per hex by water, on the same scale as land. */
  sea: Record<WaterKind, number>;
  riverDown: number;
  riverUp: number;
  /** Cost of boarding or landing, at a harbor and on open shore. */
  board: { harbor: number; shore: number };
  traits: Record<FactionCode, MarchTraits>;
  /** Share of its men an army loses when winter catches it on a closed pass (Eric, Dec 22). Paid once; it may then march out. */
  snowLoss?: number;
}

/** A named pass that snow closes every winter (Eric, Dec 22): its summit stands above the snow line, which is lower in the north. */
export interface SnowPass {
  name: string;
  /** Summit, and the snow line at its latitude, feet. */
  ft: number;
  lineFt: number;
  /** The hexes no army can enter in winter. */
  hexes: string[];
}

export interface MovementFile {
  meta: { format: 'rome-movement/1'; hexMiles: number; grid: string; projection: string; sources: string[]; /** Steps between land hexes with only water between them, as `[hex, hex]`. An army needs a ship, unless a road's ferry crosses there. */ straits?: [string, string][]; [extra: string]: unknown };
  rules: MovementRules;
  snow?: SnowPass[];
  hexes: HexMovement[];
  harbors: Harbor[];
}

// ---- Spiral 6: battlefields (rome-battlefields/1, rome-battle-tags/1), Dec 21 ----

export type FieldCover = 'grass' | 'scrub' | 'forest' | 'oak' | 'marsh' | 'water' | 'bare';

/** One real place to fight, `data/hex/battlefields/`. */
export interface BattlefieldRecord {
  id: string;
  name: string;
  area: 'bakersfield' | 'san-fernando' | 'cajon' | 'shasta-redding' | 'yuba';
  /** True when the place rests on a story draft Eric has not approved. */
  draft?: true;
  /** Middle of the field. */
  at: [number, number];
  xy: [number, number];
  hex: string;
  /** Edge length and pixel size, metres. North is up; `grid north` of the map projection. */
  sizeM: number;
  cellM: number;
  /** 16-bit grey PNG: value * heightStepM + elevMinM is metres above sea level. */
  height: string;
  heightStepM: number;
  elevMinM: number;
  elevMaxM: number;
  /** 8-bit grey PNG: code * codeStep, codes in the file's `cover` order. */
  coverMap: string;
  /** Proposed battle square: its middle in metres east and north of the field's middle, edge, and the compass bearing the first side faces. */
  box: { x: number; y: number; sizeM: number; facing: number };
  /** Where men can wade the river (#229): middle in metres east and north of the field's middle, and radius. Water elsewhere is too deep to cross. */
  fords?: { x: number; y: number; r: number }[];
  /** Why armies would meet here, in a sentence or two. */
  why: string;
  /** Real things changed: modern works taken out, a drained water body put back. */
  changes: string[];
}

/**
 * The two narrow passes (Eric, Dec 31, #229): the hex where each is narrowest on the real ground, both about 50 m. A battle in the open there is fought on
 * the ground of the Narrow Pass (src/render/land/made.ts), from whatever side the attacker comes. Every other pass is a standard one.
 */
export const NARROW_PASSES: Readonly<Record<string, string>> = { '-10,16': 'Sonora', '-8,18': 'Tioga' };

/** A square to fight in, cut from one of the fields. The same shape as `BattlefieldRecord.box`. */
export interface BattleSquare { field: string; box: BattlefieldRecord['box'] }

export interface BattlefieldsFile {
  /**
   * The average battle maps (Eric, Dec 10): for each kind of country a few squares cut from the real fields (#229).
   * A kind without squares, or a file without the list, means the open field as before.
   */
  averages?: Partial<Record<BattleMap, BattleSquare[]>>;
  meta: { format: 'rome-battlefields/1'; projection: string; cover: FieldCover[]; codeStep: number; sources: string[]; [extra: string]: unknown };
  fields: BattlefieldRecord[];
}

/** The fixed set of average battle maps (Eric, Dec 10). */
export type BattleMap = 'open-plain' | 'rolling-hills' | 'steep-hills' | 'mountain-pass' | 'pine-forest' | 'oak-savanna' | 'desert-scrub' | 'marsh' | 'river-crossing' | 'coast';

export interface BattleTagsFile {
  meta: { format: 'rome-battle-tags/1'; hexMiles: number; grid: string; projection: string; rules: Record<string, string>; [extra: string]: unknown };
  /** Every hex an army can enter. Most likely map first. `field` is a battlefield that stands in this hex. */
  hexes: { id: string; maps: BattleMap[]; field?: string }[];
}

// ---- Settlements (rome-settlements/1), Dec 22 (issue #231). Capitals are in RegionsFile. ----

/** 1 a hamlet, 2 a small town, 3 a town, 4 a walled city, 5 a great city. Growth is the campaign's (Phase 3). */
export type SettlementSize = 1 | 2 | 3 | 4 | 5;

/** What a town sits on. Whoever takes the town takes this. */
export interface TownHold {
  kind: 'harbor' | 'ore' | 'crossroads' | 'farmland';
  /** The harbor's id in MovementFile or the ore site's id in ResourcesFile. Absent on the other two. */
  id?: string;
}

/**
 * A place to fight over inside a region (Eric, Dec 22). Taking it takes what it holds and its share
 * of the region's income, not the region. When the capital falls, a town with a garrison holds out
 * and an empty one goes with the capital. It starts with the region's faction.
 */
export interface TownRecord {
  id: string;
  name: string;
  named: 'eric' | 'suggested';
  /** Id of its region in RegionsFile. */
  region: string;
  /** The real place, for finding it on a modern map. */
  near: string;
  at: [number, number];
  xy: [number, number];
  hex: string;
  size: SettlementSize;
  /** At least one, the most valuable first. */
  holds: TownHold[];
  /** Part of the region's yields that comes from the land round it, 0 to 0.5. */
  share: number;
}

/** Drawn only: nobody fights over a village. */
export interface VillageRecord { xy: [number, number]; region: string; size: 1 | 2 }

export interface SettlementsFile {
  meta: { format: 'rome-settlements/1'; hexMiles: number; grid: string; projection: string; rules: Record<string, unknown>; [extra: string]: unknown };
  /** Starting size of every capital, by region id. */
  capitals: Record<string, SettlementSize>;
  towns: TownRecord[];
  villages: VillageRecord[];
}
