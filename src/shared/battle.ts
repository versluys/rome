// Contracts between the battle simulation and everything that reads it.
// Owner: Lead. Change this file in its own PR before Sim or Render build on it.
//
// The simulation internals are still untyped (ported from the Battle Sandbox). This file
// types the surface other code relies on. Fields not listed here are internal and may change.

/** Simulation ticks per second. The sim always advances in steps of SIM_DT. */
export const SIM_HZ = 30;
export const SIM_DT = 1 / SIM_HZ;

export type Side = 0 | 1;
/** Broad unit class. 'cav' is line cavalry with its own battle AI; 'cap' is the general and his guard. */
export type UnitClass = 'inf' | 'archer' | 'skirm' | 'cav' | 'cap';
/** Special formations a unit type may offer. 'normal' is the default formation, not listed here. */
export type SpecialFormation = 'testudo' | 'wall' | 'phalanx';
export type UnitLifeState = 'ready' | 'routing' | 'gone' | 'destroyed';

export interface MissileStats {
  /** Damage per hit. */ readonly atk: number;
  /** Armour-piercing: ignores most armour. */ readonly ap: boolean;
  /** Maximum range in metres. */ readonly range: number;
  /** Shots per soldier. */ readonly ammo: number;
  /** Seconds between shots. */ readonly reload: number;
  /** Projectile horizontal speed in m/s. */ readonly hs: number;
  /** Projectile model: 0 arrow, 1 javelin, 2 the heavy bolt of a machine (#359). */ readonly kind: 0 | 1 | 2;
  /** Shoots while it rides and keeps its distance (#359): it does not have to halt, and draws away from whoever comes near. Mounted units only. */ readonly riding?: true;
}

/**
 * What a unit costs. Recruiting spends coin and draws men from a regional manpower pool;
 * every campaign turn the unit eats grain. Used by the campaign (Phase 3) and by QA for
 * cost-equal matchups. All three are set by the Unit Designer in src/data/units.ts.
 */
export interface UnitCost {
  /** Coin paid once to recruit the unit. */ readonly coin: number;
  /** Grain eaten per campaign turn while the unit exists. */ readonly grain: number;
  /** Men drawn from the recruiting region's manpower pool. Usually equal to the unit's men. */ readonly manpower: number;
  /** Bronze to arm the unit at full strength (#283). Missing means none. Replacing losses costs the same share, rounded up. */ readonly bronze?: number;
  /** Arms and armor the same way, for an elite (#359). It wears them already, so a forge can give it no kit on top. */ readonly arms?: number; readonly armor?: number;
}

/** Full battle and cost profile of one unit type. Owned by the Unit Designer (src/data/units.ts). */
export interface UnitType {
  readonly key: string;
  readonly label: string;
  /** Broad class used by AI, UI icons and missile logic. */
  readonly cls: UnitClass;
  readonly mounted?: boolean;
  /** Soldiers in the unit, and how many stand in the front rank by default. */
  readonly men: number; readonly files: number;
  /** Spacing between files and between ranks, in metres. */
  readonly sp: number; readonly rk: number;
  /** Walking and running speed, m/s. */
  readonly walk: number; readonly run: number;
  /** Melee attack, defence skill, armour, shield, charge bonus. */
  readonly atk: number; readonly dsk: number; readonly arm: number; readonly shd: number; readonly chg: number;
  /** Base morale. */
  readonly mor: number;
  /**
   * Discipline, 0 to 1 (#70): how long the unit keeps its ranks under pressure and how fast
   * survivors close up after losses. 1 is a drilled veteran, 0 is a mob. Separate from morale,
   * which decides when the unit runs. Missing means the Sim's middle default.
   */
  readonly disc?: number;
  /** Battle value per man, used for army strength and morale ratios. */
  readonly val: number;
  /** Body radius and melee strike distance, metres. */
  readonly rad: number; readonly reach: number;
  /**
   * Special formation the unit can adopt, toggled like the shield wall. 'phalanx' is a solid
   * spear block with a strong front that turns slowly and breaks if flanked (rule R10, issue #11).
   */
  readonly special?: SpecialFormation;
  /**
   * One of the four elites (#359; Eric, Dec 26: "A, D, G and J, one per general"). Only a city with a forge of level 2 trains it, and each general leads one at most.
   */
  readonly elite?: true;
  /**
   * Charge weight, for mounted units only (rule R11, issue #11): heavy cavalry hits harder and
   * beats light cavalry head-on; light cavalry is faster and escapes. Missing means light.
   */
  readonly weight?: 'light' | 'heavy';
  readonly mis?: MissileStats;
  /** Recruiting and upkeep cost. Optional until the Unit Designer prices the roster. */
  readonly cost?: UnitCost;
}

/**
 * What a forge gave a unit on top of what its type wears (#359). `arms`: better swords and spearheads, so it hits harder.
 * `armor`: mail and plate, so fewer blows and arrows kill. Both change the men's fight and nothing else: not their number, pace, reach or drill.
 */
export interface Kit { readonly arms?: true; readonly armor?: true }

/** One unit placed in an army list: type key, display name, starting position (x east, z north, metres). */
export interface ArmySlot {
  readonly t: string; readonly n: string; readonly x: number; readonly z: number;
  /** Men this unit brings, 1 to its type's `men`. Missing means full strength. A campaign unit keeps its losses (#254). */
  readonly men?: number;
  /** Missing means only what its type wears. */
  readonly kit?: Kit;
  /** How many times its usual arrows, javelins or bolts it has, for troops at a prepared place with bundles laid ready. Missing means 1. */
  readonly supply?: number;
}

/** A side's army for one battle. */
export interface ArmySpec {
  readonly name: string; readonly captain: string; readonly units: readonly ArmySlot[];
  /** Who takes up the banner after the general, rank and name, in order (Eric, Dec 23). Missing means the Sim's own list for that side. */
  readonly officers?: readonly string[];
  /**
   * The army makes a stand (Eric, Dec 23: "My men hold their ground"). None of its units breaks before half of the
   * men it brought are dead, whatever the odds and even when it is the last on the field. After that it breaks like
   * any other.
   */
  readonly stand?: boolean;
  /**
   * Nobody of the general's rank is with this army: a captain leads it, the first of `officers` (Eric, Dec 24). He
   * rides with the strongest foot. His rally reaches less far and lifts less than a general's, and his death shocks nobody.
   */
  readonly led?: 'captain';
  /**
   * The side fights as several armies, each under its own general, and the player commands the generals (Eric, Dec 26, #369).
   * Side by side from the west to the east on side 0, and `CommandSpec.units` of all of them together hold every unit once.
   * Missing means one army whose units he orders himself, as ever.
   */
  readonly commands?: readonly CommandSpec[];
}

/** One of the armies on a side that fights under several generals (#369). */
export interface CommandSpec {
  /** The general's name. His own unit is the one of class 'cap' among `units`; an army without one is led by its strongest foot, like `led: 'captain'`. */
  readonly general: string;
  /** Places in `ArmySpec.units`. */
  readonly units: readonly number[];
  /** What he does when the battle starts. Missing means the Sim's choice for where he stands. */
  readonly first?: ArmyOrder;
}

/**
 * What the commander tells a general (docs/screens/grand-battle.md). `foe` and `friend` count along the other side's and the own
 * side's `commands`. The general decides which unit does it, and he never changes the order in silence.
 *
 * - `advance`: march in battle order to (x, z), fight what stands in the way, then hold there.
 * - `hold`: take the best ground close to (x, z). Nobody chases.
 * - `attack`: fight that army until it is broken.
 * - `round`: go wide round that army, out of bowshot, and strike its side; from then on it is an attack. `hand` is the side of
 *   the enemy he passes, left or right as the ordered army sees it when it looks at that enemy.
 * - `support`: stand behind that army, relieve its tired units, and go in when it wavers. This is the reserve.
 * - `fallBack`: go back to (x, z) in steps, one line facing the enemy while the other walks, then hold there.
 */
export type ArmyOrder =
  | { readonly kind: 'advance' | 'hold' | 'fallBack'; readonly x: number; readonly z: number }
  | { readonly kind: 'attack'; readonly foe: number }
  | { readonly kind: 'round'; readonly foe: number; readonly hand: 'left' | 'right' }
  | { readonly kind: 'support'; readonly friend: number };

/** How an army is doing. `help`: he is losing and cannot turn it alone. `broken`: less than a quarter of his men still stand and fight. */
export type ArmyState = 'waiting' | 'marching' | 'inPlace' | 'even' | 'winning' | 'losing' | 'help' | 'broken';

/** One army of a side as the interface reads it. It works out none of this itself. */
export interface CommandView {
  readonly general: string;
  /** Ids of its units, those in the player's hand too. */
  readonly units: readonly number[];
  readonly order: ArmyOrder; readonly state: ArmyState;
  /** Men who still stand and fight, and men at the start. */
  readonly men: number; readonly start: number;
  /** Middle of the men who still fight, and the way the army looks (radians, forward is (sin, cos)). */
  readonly x: number; readonly z: number; readonly facing: number;
  /** 0 to 1: its own share of the strength in its fight. 0.5 while it fights nobody. */
  readonly balance: number;
  /** The enemy army it fights most, or null. */
  readonly foe: number | null;
  /** Seconds until the order is carried out, or null when that cannot be said. */
  readonly eta: number | null;
  /** Which own army could best come to its help, for the button in a cry. Null when none can. */
  readonly helper: number | null;
  /** Its foot has stood in its place for a while and holds better for it. */ readonly set: boolean;
  /** A friend stands close behind it in support, and it holds better for it. */ readonly backed: boolean;
  /** 0 to 1: what is left of the shock since an enemy army came into its side while it fought another. 1 just after the blow, 0 a minute later or without one. */ readonly struck: number;
}

/**
 * Something a general tells his commander. The interface writes the sentence, the Sim holds no text.
 * `met`: he has met `other`, an enemy army. `inPlace`, `done`, `cannot`: about the order he had. `relieves`: he goes in for `other`, an own army.
 * `winning`, `losing`, `help`, `broken`: his state has become this. `fellBack`: he went back on his own to save an army half lost.
 * `free`: `other`, the enemy army he fought, is broken and nobody else is near: he can be used elsewhere. Once for each.
 * `asksBack`: the enemy is close to units the player holds and has left standing. `struck`: `other`, an enemy army, has come into his side while he fought another.
 */
export interface ArmyReport {
  readonly side: Side; readonly army: number; readonly t: number;
  readonly kind: 'met' | 'inPlace' | 'done' | 'cannot' | 'relieves' | 'winning' | 'losing' | 'help' | 'broken' | 'fellBack' | 'asksBack' | 'struck' | 'free';
  readonly other?: number;
}

/** What would come of an order, for drawing it before and after it is given. `refused` means he cannot do it at all. */
export interface OrderPreview {
  readonly eta: number | null; readonly path: readonly (readonly [number, number])[];
  /** `closed`: another army shuts the way. `busy`: he is in a fight he cannot leave for that. */ readonly refused?: 'closed' | 'broken' | 'itself' | 'busy';
}

/** A straight piece of wall on the field, end to end in metres. Nobody walks through it. Arrows and javelins fly over it. */
export interface Wall { readonly x1: number; readonly z1: number; readonly x2: number; readonly z2: number }

/**
 * A city with a shut gate and what the attacker built before it (#373; Eric, Dec 26: "Gate, test hole ... sappers too"). Side 0 attacks
 * and side 1 holds the walls, as ever. It goes with `BattleConfig.walls`, which leave one gap: the gate. Missing means that gap stands
 * open, and such a battle is the same to the last bit as before there were gates.
 */
export interface SiegeSpec {
  /** Strength of the gate: about 300 for a town and 600 for a capital. Axes, the ram and nothing else wear it down, and all of it falls at once. */
  readonly gate: number;
  /** Built in a season before the city. They take no place in the army: men of its foot work them. */
  readonly ram?: true; readonly roof?: true;
  /** Jars of fire the holder can throw from the gate. Missing means 2. */ readonly jars?: number;
  /** The sandbox only: `orderBreach` drops a piece of wall at once, so that Eric can judge what a hole is worth. */ readonly trial?: true;
}

/** `shut`; `door`: only the small door in it stands open, for a sally; `down`: broken, a gap like today's. */
export type GateState = 'shut' | 'door' | 'down';
export interface GateView {
  /** Middle of the gap and its width, metres. */ readonly x: number; readonly z: number; readonly width: number;
  readonly state: GateState; /** What is left of its strength, and what it had. */ readonly strength: number; readonly full: number;
  /** Seconds until it falls at the pace of now, or null while nobody works at it. */ readonly eta: number | null;
  /** The watch above it, some 20 men who are drawn only and counted nowhere: false while arrows keep their heads down. */ readonly watch: boolean;
  /** Jars of fire left. */ readonly jars: number;
  /** The unit whose turn it is with the axes. The others wait before the gate. */ readonly cutter: Unit | null;
}

/**
 * A thing on the field that a unit of foot works: the ram, or the same roof without the trunk, under which sappers dig.
 * `idle`: nobody has it. `rolling`: on its way. `working`: the ram strikes, the sappers dig. `ready`: the props stand and wait for
 * `orderLight`. `lit`: the props burn and nothing stops it. `done`: its work is finished. `burned`: a black heap, for good.
 */
export interface EngineView {
  readonly id: number; readonly kind: 'ram' | 'roof';
  readonly x: number; readonly z: number; /** Radians, forward is (sin, cos). */ readonly facing: number;
  readonly state: 'idle' | 'rolling' | 'working' | 'ready' | 'lit' | 'done' | 'burned';
  /** Id of the unit that has it, or null; and its men at work under the roof, 24 at most. */ readonly unit: number | null; readonly crew: number;
  readonly strength: number; readonly full: number; /** Seconds it still burns if nobody puts it out, or 0. */ readonly fire: number;
  /** Seconds until it is there, or until its work is done, or null when that cannot be said. */ readonly eta: number | null;
  /** The sappers' tunnel, from the roof to the middle of the piece of wall it goes to. */
  readonly tunnel?: TunnelView;
}
export interface TunnelView {
  /** `tx`, `tz` are true from the start: a screen shows them to the holder only once `heard` is true or `falls` is set. */
  readonly x: number; readonly z: number; readonly tx: number; readonly tz: number;
  /** 0 to 1: how much is dug. The heap beside the roof grows with it, and that is all the holder sees. */ readonly dug: number;
  /** The holder has heard them, so he may be shown where it goes. */ readonly heard: boolean;
  /** Men of his dig against them and slow them. */ readonly countered: boolean;
  /** Seconds until the wall falls, once the props burn. */ readonly falls: number | null;
}

/** A hole in the wall. Men climb over the rubble at half their pace and without a charge. */
export interface BreachView {
  readonly x: number; readonly z: number; readonly width: number; /** Battle time it fell. */ readonly t: number;
  readonly by: 'sappers' | 'trial';
}

/** A stone or a jar on its way down from the gate: from (x, z) at time `t` to (tx, tz) at time `land`. It stays in the list for 2 s after that. */
export interface FallingView {
  readonly kind: 'stone' | 'jar'; readonly x: number; readonly z: number; readonly tx: number; readonly tz: number; readonly t: number; readonly land: number;
}
/** Ground that burns until battle time `until`. */
export interface BlazeView { readonly x: number; readonly z: number; readonly r: number; readonly until: number }

export interface SiegeState {
  readonly gate: GateView; readonly engines: readonly EngineView[];
  /** Grows when a piece of wall falls. `S.walls` of the engine is another list from then on, so draw the walls anew. */ readonly breaches: readonly BreachView[];
  readonly falling: readonly FallingView[]; readonly blazes: readonly BlazeView[];
}

/** What a unit is sent to. A piece of wall is named by any point on it: `wallPiece` tells which one that is. */
export type SiegeTarget = { readonly kind: 'gate' } | { readonly kind: 'engine'; readonly id: number } | { readonly kind: 'wall'; readonly x: number; readonly z: number };
/**
 * What would come of `orderSiege`. `bring`: the unit rolls the ram to the gate, or the roof to where the tunnel starts. `cut`: axes at the
 * gate. `shoot`: at the watch above it. `take`: it goes and takes up an engine nobody has. `wreck`: it goes at the enemy's engine.
 * `sally`: the holder's men go out by the door, at that engine or, sent to the gate, at whoever cuts it. Null when the order means nothing.
 */
export interface SiegeWork {
  readonly does: 'bring' | 'cut' | 'shoot' | 'take' | 'wreck' | 'sally';
  /** Seconds until it is done, or null when that cannot be said. */ readonly eta: number | null;
  /** A sally at an engine that is still too far out: they wait behind the shut door and go when it is nearer. */ readonly waits?: true;
}

/** What grows on a piece of ground, or that it is water. The numbers in `Ground.cover` count along this list. Same names and order as the battlefield files. */
export const GROUND_COVER = ['grass', 'scrub', 'forest', 'oak', 'marsh', 'water', 'bare'] as const;
export type GroundCover = (typeof GROUND_COVER)[number];
/** How deep water is. The numbers in `Ground.water` count along this list: dry land, a ford men can wade, too deep to cross. */
export const GROUND_WATER = ['dry', 'ford', 'deep'] as const;
export type GroundWater = (typeof GROUND_WATER)[number];

/**
 * The real ground of a battle (Phase 4, issue #229): a square grid of `n` by `n` points, `cell` metres apart, whose
 * middle is the middle of the field. Row by row from the north-west: point (i, j) lies at x = (i - (n - 1) / 2) * cell,
 * z = ((n - 1) / 2 - j) * cell. Side 0 starts in the south and faces north (+z), as on the open field.
 *
 * Every number in the lists is a whole number, so the ground is the same on every browser and survives a save. They
 * are plain lists and not typed arrays, because typed arrays do not come back from JSON as they were.
 */
export interface Ground {
  /** Name of the place, for messages and saves. The sim does not read it. */ readonly id?: string;
  readonly n: number; readonly cell: number;
  /** Heights in whole centimetres above any fixed level, n * n of them. Between points the height is blended. */
  readonly height: readonly number[];
  /** Index into GROUND_COVER for each point. No rule reads it yet. */
  readonly cover?: readonly number[];
  /** Index into GROUND_WATER for each point. Deep water stops men like steep ground; a ford slows them (docs/sim-spec.md). */
  readonly water?: readonly number[];
}

/**
 * Where a side may set up its army before the battle starts (Phase 4, #124): a rectangle on the field, in metres.
 * x1 < x2 and z1 < z2. Inside it steep ground, deep water and the far side of a wall are still closed.
 */
export interface DeployZone { readonly x1: number; readonly z1: number; readonly x2: number; readonly z2: number }

export interface Soldier {
  readonly side: Side; readonly alive: boolean; readonly state: string;
  readonly x: number; readonly z: number; readonly a: number; readonly isCap: boolean;
  readonly u: Unit;
  /** He works at an engine (#373): which one, and his place there, 0 to 23. In a crew that digs, 16 to 23 carry earth to the heap. */
  readonly job?: { readonly e: EngineView; readonly i: number } | null;
}

export interface Unit {
  readonly id: number; readonly side: Side; readonly name: string; readonly T: UnitType;
  /** What a forge gave it (#359). `T` stays the plain type; Render draws the men by this. */
  readonly kit?: Kit;
  readonly state: UnitLifeState; readonly mlabel: string; readonly morale: number;
  /** Men still alive, men at the start, and men lost by cause. */
  readonly n: number; readonly start: number; readonly killed: number; readonly fled: number;
  /** Centre of mass of living soldiers. */
  readonly mx: number; readonly mz: number;
  readonly soldiers: readonly Soldier[];
  readonly group: number; readonly form: 'normal' | SpecialFormation; readonly loose: boolean;
  readonly guard: boolean; readonly fireAtWill: boolean; readonly skirmish: boolean; readonly runToggle: boolean;
  /** Which of its side's `commands` it belongs to (#369). Missing without commands. */
  readonly army?: number;
  /** The player leads it himself: its general leaves it alone until `giveBack`. */
  readonly inHand?: boolean;
  /** The engine this unit has (#373). */ readonly tow?: EngineView | null;
}

/** Kinds a siege adds (#373): `gate` it is down, `wall` a piece came down, `fire` an engine burns, `doused` the fire on it is out, `engine` one is lost, `smoke` the props are lit, `heard` digging under the wall. */
export interface BattleEvent { readonly side: Side | -1; readonly text: string; readonly t: number; readonly kind: string; }

/** An order stamped with the tick it takes effect. Replaying the log reproduces the battle. */
export interface StampedOrder { readonly tick: number; readonly kind: OrderKind; readonly args: readonly unknown[]; }

export type OrderKind =
  | 'orderMove' | 'orderAttack' | 'orderHalt' | 'orderNextWave' | 'setRun' | 'setFire' | 'setSkirm' | 'setGuard'
  | 'setLoose' | 'setSpecial' | 'setWidth' | 'turnUnits' | 'setGroup' | 'applyPreset'
  | 'captainRally' | 'start' | 'setAI' | 'orderPlace' | 'orderArmy' | 'takeUnits' | 'giveBack' | 'placeArmy'
  | 'orderSiege' | 'orderDrop' | 'orderLight' | 'orderFire' | 'orderBreach';

/** Battle state. Read freely; change it only through SimApi orders. */
export interface BattleState {
  readonly seed: number; readonly tick: number; readonly t: number;
  readonly started: boolean; readonly over: boolean; readonly winner: Side | -1;
  readonly units: readonly Unit[]; readonly soldiers: readonly Soldier[];
  readonly events: readonly BattleEvent[]; readonly orderLog: readonly StampedOrder[];
  readonly aiSides: readonly [boolean, boolean];
  /** Where each side may set up, side 0 first (#124). Fixed when the battle is set up. Optional until the Sim has it. */
  readonly zones?: readonly [DeployZone, DeployZone];
  /** Fighting strength per side, weighted by unit quality. */
  readonly str: readonly [number, number];
  /** The armies of each side, side 0 first; empty for a side without `ArmySpec.commands` (#369). Optional until the Sim has it. */
  readonly commands?: readonly [readonly CommandView[], readonly CommandView[]];
  /** What the generals have said, oldest first. Each speaks at most every 15 s; only `help`, `broken` and `fellBack` break in, and the same cry waits a minute. */
  readonly reports?: readonly ArmyReport[];
  /** The gate, the engines and the holes of a battle with `BattleConfig.siege` (#373). Missing without one. */
  readonly siege?: SiegeState;
  readonly [internal: string]: unknown;
}

export interface BattleConfig {
  readonly seed?: number;
  /** Override the default armies, for example for QA matchup battles. Logged orders replay only with the same armies. */
  readonly armies?: readonly [ArmySpec, ArmySpec];
  /** QA one-on-one mode: turns off the last-unit-on-the-field morale penalty so matchups measure the units, not that rule. */
  readonly matchup?: boolean;
  /** Missing means the open field. A replay needs the same walls. */
  readonly walls?: readonly Wall[];
  /** Missing means that the gate in `walls` stands open. A replay needs the same. */
  readonly siege?: SiegeSpec;
  /** Real ground (#229). Missing means the made-up rolling field, with none of the rules for slope and high ground. A replay needs the same ground. */
  readonly ground?: Ground;
  /** Half the width of the field, metres. Missing means 320. Not with `ground` or `walls`, which are cut for 320. A replay needs the same. */
  readonly half?: number;
}

type Units = readonly Unit[];

export interface SimApi {
  readonly DT: number;
  /** Half the width of the field `init` set up last, metres. */
  readonly HALF: number;
  readonly TYPES: Readonly<Record<string, UnitType>>;
  readonly ARMIES: readonly ArmySpec[];
  /** Terrain height in metres at (x, z) in the battle that `init` set up last: from `BattleConfig.ground`, else the made-up field. */
  H(x: number, z: number): number;
  /** Is the ground at (x, z) too steep for a formation? Always false without `BattleConfig.ground`. For drawing it, and for saying why a unit goes round. */
  tooSteep(x: number, z: number): boolean;
  init(config?: BattleConfig): BattleState;
  step(dt?: number): void;
  replay(config: BattleConfig, log: readonly StampedOrder[], ticks: number): BattleState;
  hash(): string;
  unitAmmo(u: Unit): number;
  active(u: Unit): boolean;
  readonly S: BattleState;

  /**
   * Where `orderPlace` would put this unit if it were asked for (x, z): the point itself, or the nearest one its side's zone and
   * the ground allow. Null when the battle has started or there is no such place. Changes nothing. For drawing while the player drags.
   */
  placeAt?(u: Unit, x: number, z: number, facing?: number): { readonly x: number; readonly z: number } | null;

  // Orders. Each is logged with the current tick.
  start(): void;
  setAI(side: Side, on: boolean): void;
  /**
   * Set up one unit before the battle starts (#124): it stands at `placeAt(u, x, z, facing)` at once, men and all, with nobody
   * walking. `facing` in radians, forward is (sin, cos); missing keeps the way it faces. `files` is the men in its front rank;
   * missing keeps them. After `start` it does nothing. Logged and replayed like any order. Until `start`, setWidth, turnUnits,
   * setLoose, setSpecial and applyPreset also show at once.
   */
  orderPlace?(u: Unit, x: number, z: number, facing?: number, files?: number): void;
  orderMove(us: Units, x: number, z: number, run?: boolean): void;
  orderAttack(us: Units, target: Unit): void;
  orderHalt(us: Units): void;
  /**
   * The next wave at a gate (#315). Of his units `us`, those that are tired and fight at a gate are called back out, and as many
   * fresh ones as there is room for go in at the same enemy. `nextWave` tells who would: null when nobody fights at a gate
   * or no fresh unit is near. Logged and replayed as one order.
   */
  orderNextWave?(us: Units): void;
  nextWave?(us: Units): { readonly out: Units; readonly in: Units } | null;
  setRun(us: Units, on: boolean): void;
  setFire(us: Units, on: boolean): void;
  setSkirm(us: Units, on: boolean): void;
  setGuard(us: Units, on: boolean): void;
  setLoose(us: Units, on: boolean): void;
  setSpecial(us: Units, on: boolean): void;
  setWidth(us: Units, delta: number): void;
  turnUnits(us: Units, angle: number): void;
  setGroup(us: Units): number | false;
  applyPreset(us: Units, kind: string): void;
  /** `army`: which general rallies his men, on a side with `commands` (#369). */
  captainRally(side: Side, army?: number): void;

  // A side with `ArmySpec.commands` (#369). Its generals carry out their orders whether or not `setAI` is on; `setAI` puts the
  // computer in the commander's place above them. A side without commands ignores all of these.
  /** Give an army its order. It goes to the units its general leads, not to those in the player's hand. */
  orderArmy?(side: Side, army: number, order: ArmyOrder): void;
  /** What `orderArmy` would come to if it were given now. Changes nothing and is not logged. */
  previewArmy?(side: Side, army: number, order: ArmyOrder): OrderPreview;
  /** Take units into the player's own hand. They stand where they are, or go on with what they are doing, until he orders them. */
  takeUnits?(us: Units): void;
  /** Return units to their generals, who take them from where they stand. */
  giveBack?(us: Units): void;
  /** Move a whole army before the battle starts, as it stands, its middle to the nearest place to (x, z) that has room. */
  placeArmy?(side: Side, army: number, x: number, z: number): void;

  // A battle with `BattleConfig.siege` (#373). Any other ignores all of these. An order to a point beyond a shut gate stops before it.
  /** Send units to the gate, to an engine or, with the sappers' roof, to a piece of wall. `siegeWork` tells beforehand what each would do. */
  orderSiege?(us: Units, at: SiegeTarget): void;
  /** What `orderSiege` would come to for this unit now. Changes nothing and is not logged. */
  siegeWork?(u: Unit, at: SiegeTarget): SiegeWork | null;
  /** Leave the ram or the roof where it stands. */
  orderDrop?(us: Units): void;
  /** Light the props in a tunnel that is dug. The wall above falls a minute later. */
  orderLight?(engine: number): void;
  /** The holder throws a jar of fire at whatever stands at his gate, the engine first. */
  orderFire?(side: Side): void;
  /** Whether a jar would fly now: true, or why not. `none`: no jar left. `wait`: the next one is not lit yet. `empty`: nobody stands under the gate. `down`: the gate is broken, or there is none. */
  mayFire?(side: Side): true | 'none' | 'wait' | 'empty' | 'down';
  /** Drop the piece of wall at this point at once. Only with `SiegeSpec.trial`. */
  orderBreach?(x: number, z: number): void;
  /** The piece of wall nearest to a point that can be brought down, 14 m wide, or null when none is near: not close to the gate, a tower, a corner or an old hole. */
  wallPiece?(x: number, z: number): Wall | null;
}
