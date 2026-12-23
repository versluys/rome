// Contract for the campaign (Phase 3): the state, the orders, the engine's surface, saves and the
// server routes. Owned by the Lead. Campaign, Render, Interface and Server all build on this file.
//
// It grows one spiral at a time (ROADMAP, "Phase 3"). A field a later spiral needs is added here first,
// as an optional field. SAVE_FORMAT goes up only when an existing field changes meaning or goes away,
// and then src/saves/ gets a step that upgrades the older format.
import type { ArmySpec, Side } from './battle';
import type { FactionCode, HexGridFile, HexTerrainFile, MovementFile, RegionsFile, ResourcesFile, RiverHexesFile, RoadsFile, Season, SettlementsFile } from './hexmap';
import { SEASONS } from './march';

// ---- Names ----

/** What the player reads. The codes stay in data files and saves (Eric, Dec 21 and 22). */
export const FACTION_NAMES: Readonly<Record<FactionCode, string>> = { valley: 'Aquilar', basin: 'Talassa', southland: 'Almadena', cascadia: 'Morivik' };
/** The order factions are listed in and take their turns. */
export const FACTIONS: readonly FactionCode[] = ['valley', 'basin', 'southland', 'cascadia'];
export const GAME_NAME = 'Sierra';
export const GAME_SUBTITLE = 'Land of Fire and Gold';

/** Whoever plays Aquilar picks one heir (Eric, Dec 21). */
export type HeirId = 'tavian' | 'livara' | 'cassor';
export const HEIR_NAMES: Readonly<Record<HeirId, string>> = { tavian: 'Tavian', livara: 'Livara', cassor: 'Cassor' };

// ---- State. Plain JSON, whole numbers only. ----

/** Turn 1 is a spring. A turn is one season (Eric, Dec 22). */
export const seasonOf = (turn: number): Season => SEASONS[(turn - 1) % SEASONS.length]!;
/** Year 1 holds turns 1 to 4. */
export const yearOf = (turn: number): number => Math.floor((turn - 1) / SEASONS.length) + 1;

/** March costs have decimals (march.ts). The state keeps what an army has left in hundredths, so it stays whole. */
export const MARCH_UNIT = 100;

export interface CampaignUnit {
  /** Unique in the campaign, never reused. */
  readonly id: number;
  /** Key in src/data/units.ts. */
  readonly t: string;
  readonly name: string;
  /** Men now, 1 to the type's `men`. A unit with none is gone. */
  readonly men: number;
}

export interface CampaignArmy {
  readonly id: number;
  readonly faction: FactionCode;
  readonly name: string;
  readonly hex: string;
  /** March allowance left this turn, in hundredths (MARCH_UNIT). */
  readonly left: number;
  /** The general's unit first while he lives. After his death the army goes on without one (Eric, Dec 5). */
  readonly units: readonly CampaignUnit[];
  /** Where it is walking over several turns, if the player set a far goal. */
  readonly goal?: string;
}

/** Two armies have met. Nothing else can be ordered until a `battle` order settles it. */
export interface PendingBattle {
  /** Side 0 in the battle, the army that marched. */
  readonly attacker: number;
  /** Side 1. */
  readonly defender: number;
  readonly hex: string;
  /** Seed for the 3D battle. */
  readonly seed: number;
}

export interface CampaignState {
  readonly seed: number;
  /** State of the campaign's own random numbers, so a loaded save rolls on where it stopped. */
  readonly rng: number;
  readonly turn: number;
  readonly player: FactionCode;
  readonly heir?: HeirId;
  /** Owner by region id, then by town id. */
  readonly regions: Readonly<Record<string, FactionCode>>;
  readonly towns: Readonly<Record<string, FactionCode>>;
  /** By id, smallest first. */
  readonly armies: readonly CampaignArmy[];
  readonly nextId: number;
  /**
   * All the ground the player has ever seen (Eric, Dec 23), as runs along a row of hexes: "r,q1,q2" is every
   * hex of row r from q1 to q2. Sorted, never overlapping. Missing in older saves: then it starts from what he
   * sees now. Ask `ground`, never read it.
   */
  readonly explored?: readonly string[];
  readonly battle?: PendingBattle;
  /** The player's battles. */
  readonly won: number;
  readonly lost: number;
}

// ---- Orders. The only way the state changes. ----

/** What became of one unit, in the order of the ArmySpec the battle was given. */
export interface UnitOutcome { readonly left: number; readonly killed: number; readonly fled: number }

export type CampaignOrder =
  /** Walk toward a hex as far as this turn allows, and keep the goal for the turns after. */
  | { readonly kind: 'march'; readonly army: number; readonly to: string }
  | { readonly kind: 'halt'; readonly army: number }
  /** How the pending battle ended. winner -1 is a draw. */
  | { readonly kind: 'battle'; readonly winner: Side | -1; readonly units: readonly [readonly UnitOutcome[], readonly UnitOutcome[]] }
  | { readonly kind: 'endTurn' };

/**
 * How much the player knows of another faction's army (Eric, Dec 23: the fog of war is real). An army he
 * cannot see is not in the map at all. His own armies are always `full`.
 * `rough`: he sees the banner, whose it is and a size in words, never a number.
 * `full`: close enough to count units and men.
 */
export interface Sighting {
  readonly detail: 'rough' | 'full';
  /** Plain words for the size, ready to show, such as "a few hundred men". */
  readonly size: string;
}

/**
 * What the player knows of the land, as hexes. The land itself, its rivers, roads and names are common
 * knowledge, and so is the capital of every region. Towns, villages, mines and harbors have to be found
 * (Eric, Dec 23): one is drawn, named or listed only when its hex is in `known`, and stays so afterwards.
 */
export interface Ground {
  /** In sight now: another faction's army standing there would not be hidden. */
  readonly sight: ReadonlySet<string>;
  /** Seen at least once. Holds all of `sight`, and the hex of every region's capital. */
  readonly known: ReadonlySet<string>;
}

/**
 * Something worth telling the player. `text` is plain words with display names, ready to show, or empty when
 * there is nothing to say: a march cut in pieces by a sighting has words only on its last piece.
 * `apply` returns only what the player may know: nothing about an army he cannot see, no number he cannot
 * count, and a `path` cut to the part he saw.
 */
export interface CampaignEvent {
  /** `spotted`: another faction's army came into sight. `slipped`: an army far smaller than its attacker got away without a battle. */
  readonly kind: 'marched' | 'met' | 'battle' | 'snow' | 'turn' | 'spotted' | 'slipped';
  readonly text: string;
  readonly hex?: string;
  readonly army?: number;
  /** For `marched`: the hexes walked, start included, so the map can show it. */
  readonly path?: readonly string[];
}

export type OrderResult =
  | { readonly ok: true; readonly state: CampaignState; readonly events: readonly CampaignEvent[] }
  /** Refused; the state has not changed. `reason` is plain words, ready to show. */
  | { readonly ok: false; readonly reason: string };

// ---- The engine's surface: src/campaign/index.ts exports `createCampaign: CreateCampaign`. ----

/** The hex files the rules read, all at the campaign's size. */
export interface CampaignWorld {
  readonly grid: HexGridFile;
  readonly terrain: HexTerrainFile;
  readonly regions: RegionsFile;
  readonly roads: RoadsFile;
  readonly rivers: RiverHexesFile;
  readonly movement: MovementFile;
  readonly settlements: SettlementsFile;
  readonly resources: ResourcesFile;
}

export interface NewCampaign { readonly seed: number; readonly faction: FactionCode; /** Aquilar only, and required there. */ readonly heir?: HeirId }

export interface PlannedMarch {
  readonly hexes: readonly string[];
  /** Index in `hexes` where the army stands at the end of this turn and of each one after. */
  readonly stops: readonly number[];
}

/** Every function is pure: same input, same output, and the state passed in is never changed. */
export interface CampaignApi {
  newGame(o: NewCampaign): CampaignState;
  apply(s: CampaignState, o: CampaignOrder): OrderResult;
  /**
   * What the player sees of every army, by army id. An army that is not in it must not be drawn, listed,
   * counted or hinted at. The state holds everything, so this is the only thing a screen may ask.
   */
  sight(s: CampaignState): ReadonlyMap<number, Sighting>;
  /** What the player sees and knows of the land. Cheap enough to ask for every hex an army walks. */
  ground(s: CampaignState): Ground;
  /**
   * The same with one of his armies standing in another hex: the sight from there, and what is known once it
   * has been there. For the map, while the army walks a path the engine gave.
   */
  groundFrom(s: CampaignState, army: number, hex: string): Ground;
  /**
   * Whether an army may attack another, and if not why, in plain words. One far smaller than its foe may not
   * (Eric, Dec 23). About a foe the player cannot see it answers as if that army did not exist, and the words
   * never tell more of a foe than `sight` does.
   */
  canAttack(s: CampaignState, army: number, foe: number): true | string;
  /** Hexes an army can reach this turn, with what each costs. Never shaped by an enemy the player cannot see; nor is `plan`. */
  reach(s: CampaignState, army: number): ReadonlyMap<string, number>;
  /** The way `march` would take, or null when there is none. */
  plan(s: CampaignState, army: number, to: string): PlannedMarch | null;
  /** The armies for the pending battle, side 0 then side 1, with the men each unit has left. Null when none is pending. */
  battleArmies(s: CampaignState): readonly [ArmySpec, ArmySpec] | null;
  summary(s: CampaignState): CampaignSummary;
  /** Same state, same text, on every browser. */
  hash(s: CampaignState): string;
}

export type CreateCampaign = (world: CampaignWorld) => CampaignApi;

// ---- Between the screens and the map. src/render/campaign/index.ts exports `openCampaign: OpenCampaign`. ----

/** What the screens (src/screens/) do for the map while a campaign is open. */
export interface CampaignHost {
  /** Keep this state. The map calls it with `auto` after every turn and after every battle, and with `battle` just before a battle opens (Eric, Dec 22; the save after a battle is the Lead's addition). */
  save(s: CampaignState, kind: 'auto' | 'battle'): Promise<void>;
  /** The player asked for the menu: save under a name, load, settings, leave. */
  menu(): void;
  /** After every order that changed the state, so panels over the map can follow. */
  changed(s: CampaignState, events: readonly CampaignEvent[]): void;
}

/** The campaign map, open and playing. */
export interface CampaignView {
  state(): CampaignState;
  /** False while a battle is open: there is no saving during one (Eric, Dec 22). */
  canSave(): boolean;
  /** True while the menu covers the map: it stops drawing and takes no input. */
  pause(on: boolean): void;
  /** Take everything off the page and free it, so another campaign can open. */
  close(): void;
}

/** Opens the map in `root`, with a new game or a loaded one. A state with a pending battle opens at that battle. */
export type OpenCampaign = (root: HTMLElement, start: CampaignState | NewCampaign, host: CampaignHost) => Promise<CampaignView>;

// ---- Saves ----

export const SAVE_FORMAT = 1;

/** All the admin may see of a campaign (Eric, Dec 22, #236). Never add the state or anything typed by the player. */
export interface CampaignSummary {
  readonly faction: FactionCode;
  readonly heir?: HeirId;
  readonly turn: number;
  readonly regions: number;
  readonly won: number;
  readonly lost: number;
}

export interface SaveMeta {
  /** Random, made by the browser that started it. One id per slot: `auto` keeps being replaced, a named save has its own. */
  readonly id: string;
  /** The campaign it belongs to, the same for all its saves. */
  readonly campaign: string;
  readonly kind: 'auto' | 'battle' | 'named';
  /** Given by the player for a named save. */
  readonly name?: string;
  readonly format: number;
  /** Goes up by one each time the server stores this id. 0 until it has. */
  readonly rev: number;
  /** When the browser saved it, ISO 8601. For show only: never use it to decide which copy is newer. */
  readonly savedAt: string;
  readonly summary: CampaignSummary;
}

export interface SaveFile extends SaveMeta { readonly state: CampaignState }

// ---- Server routes (worker/). Every answer is JSON. The server checks who is asking on every request. ----
//
//   GET    /api/me                      Me
//   GET    /api/signin?back=<path>      starts the Google sign-in, comes back to a path on this site
//   POST   /api/signout                 204
//   GET    /api/saves                   SaveMeta[], newest first, the player's own only
//   GET    /api/saves/<id>              SaveFile, or 404 (also when it is somebody else's)
//   PUT    /api/saves/<id>              body SaveFile, `rev` the one it was based on. 200 SaveMeta, or 409 SaveConflict
//   DELETE /api/saves/<id>              204
//   GET    /api/admin/players           PlayerRow[]
//   POST   /api/admin/players           body { email }: let someone in before he has signed in. 200 PlayerRow
//   PUT    /api/admin/players/<id>      body { status }: approve, refuse or remove. 200 PlayerRow
//   DELETE /api/admin/players/<id>/saves   204, deletes a removed player's saves
//
// Not signed in: 401. Signed in but not allowed: 403. Both with ApiError.

export type PlayerStatus = 'waiting' | 'player' | 'admin' | 'removed';
/** `out` is not signed in. `test` is a PR preview: saves stay in this browser. */
export interface Me { readonly status: PlayerStatus | 'out' | 'test'; readonly name?: string }
export interface SaveConflict { readonly current: SaveMeta }
export interface PlayerRow {
  readonly id: string; readonly name?: string; readonly email: string; readonly status: PlayerStatus;
  /** Server time of the last save. */
  readonly lastPlayed?: string;
  /** From the newest save. */
  readonly summary?: CampaignSummary;
}
export interface ApiError { readonly error: string }

/** What src/saves/ gives the screens. It works with no signal: a save is kept in the browser and sent later. */
export interface SaveStore {
  me(): Promise<Me>;
  /** Server and browser copies together, newest first. `waiting` has not reached the server yet. */
  list(): Promise<readonly (SaveMeta & { readonly waiting: boolean })[]>;
  load(id: string): Promise<SaveFile>;
  /** Kept in the browser before it returns. Sending happens after. */
  save(s: Omit<SaveFile, 'rev'>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Called when two devices moved on separately. The player picks; `both` keeps the other copy under a new id. */
  onConflict(ask: (mine: SaveMeta, theirs: SaveMeta) => Promise<'mine' | 'theirs' | 'both'>): void;
}
