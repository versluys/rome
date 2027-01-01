// Contract for the campaign (Phase 3): the state, the orders, the engine's surface, saves and the
// server routes. Owned by the Lead. Campaign, Render, Interface and Server all build on this file.
//
// It grows one spiral at a time (ROADMAP, "Phase 3"). A field a later spiral needs is added here first,
// as an optional field. SAVE_FORMAT goes up only when an existing field changes meaning or goes away,
// and then src/saves/ gets a step that upgrades the older format.
import type { ArmySpec, Kit, Side, SiegeSpec, Wall } from './battle';
import type { BattlefieldsFile, BattleMap, BattleSquare, BattleTagsFile, FactionCode, HexGridFile, HexTerrainFile, MovementFile, RegionsFile, ResourcesFile, RiverHexesFile, RoadsFile, Season, SettlementsFile, SettlementSize } from './hexmap';
import { SEASONS } from './march';
import type { SeaBattleResult, SeaBattleSetup } from './naval';

// ---- Names ----

/** What the player reads, for every side. The codes stay in data files and saves (Eric, Dec 21 and 22). */
export const FACTION_NAMES: Readonly<Record<SideId, string>> = { valley: 'Aquilar', basin: 'Tallas', southland: 'Almadena', cascadia: 'Morivik', tavian: 'Tavian', livara: 'Livara', cassor: 'Cassor', council: 'Council' };
/** The four peoples, in the order they are listed in. Who plays in a campaign is in `sidesOf`. */
export const FACTIONS: readonly FactionCode[] = ['valley', 'basin', 'southland', 'cascadia'];
export const GAME_NAME = 'Sierra';
export const GAME_SUBTITLE = 'Land of Fire and Gold';

/** Whoever plays Aquilar picks one heir (Eric, Dec 21). */
export type HeirId = 'tavian' | 'livara' | 'cassor';
export const HEIR_NAMES: Readonly<Record<HeirId, string>> = { tavian: 'Tavian', livara: 'Livara', cassor: 'Cassor' };

// ---- Sides (Phase 7, #418) ----

/**
 * Who owns something: a region, an army, a fleet, coin, a word given. The four factions, and in the civil war the three heirs and the
 * council, who share one people. `FactionCode` says which people somebody belongs to: what they field and build, how they look and what
 * they are called. Never use one for the other: go from a side to its people with `peopleOf`. No code may hold a `|` (`relations`).
 */
export type SideId = FactionCode | HeirId | 'council';
const OF_AQUILAR: ReadonlySet<SideId> = new Set<SideId>(['tavian', 'livara', 'cassor', 'council']);
/** The people a side belongs to. */
export const peopleOf = (side: SideId): FactionCode => (OF_AQUILAR.has(side) ? 'valley' : (side as FactionCode));
/** Who is in this campaign, in the order they are listed in and take their turns. Without `sides` it is the four factions, as in every save from before it. */
export const sidesOf = (s: { readonly sides?: readonly SideId[] }): readonly SideId[] => s.sides ?? FACTIONS;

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
  /** The turn in which it last went into a place. It cannot march out again in that same turn. */
  readonly since?: number;
  /** Arms and armor from a forge (#359). It keeps them until it is gone, and new men get theirs when losses are made up. */
  readonly kit?: Kit;
}

export interface CampaignArmy {
  readonly id: number;
  readonly faction: SideId;
  /** After whoever leads it (Eric, #321): "army of Captain Serrano", and for another faction than the player's "Tallas army of General Theron". "The" goes before it. */
  readonly name: string;
  readonly hex: string;
  /** March allowance left this turn, in hundredths (MARCH_UNIT). */
  readonly left: number;
  /** The general's unit first while he lives. After his death the army goes on without one (Eric, Dec 5). */
  readonly units: readonly CampaignUnit[];
  /** Where it is walking over several turns, if the player set a far goal. */
  readonly goal?: string;
  /** On its way to join this army of its own faction, wherever that one goes. A march, a halt or an order to hold ends it. */
  readonly joins?: number;
  /** On its way aboard this fleet of its own faction, or beside it and waiting for the next turn because too little of this one is left (Eric, Dec 25). What ends `joins` ends this too. */
  readonly boards?: number;
  /** Who leads it while no general is with it. No two armies of a faction have the same captain, as far as the names go round. */
  readonly captain?: string;
  /** Ordered to make a stand: it does not run from an army far bigger, but fights where it is. A march ends it. */
  readonly stand?: boolean;
  /** It is camped before a city with a stone wall (#373). A march, a battle, or the city changing hands ends it, and what it built is left behind. */
  readonly camp?: Camp;
}

/** An army camped before a walled city, building what it will break in with (#373; Eric, Dec 26: "a season before the city to build"). */
export interface Camp {
  readonly place: PlaceId;
  /** `ram`: against the gate. `roof`: sappers dig under it and bring a piece of the wall down. */
  readonly builds: SiegeEngine;
  /** The turn at whose start it stands. From then on `PendingBattle.siege` has it when this army attacks that city. */
  readonly ready: number;
}
export type SiegeEngine = 'ram' | 'roof';
export const SIEGE_ENGINES: readonly SiegeEngine[] = ['ram', 'roof'];

/** A capital or a town: `capital:<region id>` or `town:<town id>`. */
export type PlaceId = string;

/**
 * One setting for a faction's whole realm (Eric, Dec 23). High brings more coin now and slows the growth of men
 * to recruit; low does the reverse.
 */
export type TaxLevel = 'low' | 'normal' | 'high';
export const TAX_LEVELS: readonly TaxLevel[] = ['low', 'normal', 'high'];

/** A town that did not stand when the campaign began. */
export interface FoundedTown {
  readonly by: SideId;
  /** The turn at whose start it stands. Before that it is a building site, which any army of an enemy that comes in destroys. */
  readonly ready: number;
}

/** A harbor where a town could be founded, or is being built (#316). Once it stands it is a place like any other, in `places`. */
export interface SiteView {
  /** The harbor's id, which the town will have too: its `PlaceId` is `town:` and this. */
  readonly id: string;
  /** What the town will be called. */
  readonly name: string;
  readonly hex: string;
  readonly region: string;
  /** While it is being built. */
  readonly building?: { readonly by: SideId; readonly turns: number };
  /** For the player: what it costs, and for each of his armies in that hex which units may settle, or why not in plain words. Missing while it is being built. */
  readonly offer?: { readonly coin: number; /** The fewest and the most settlers. */ readonly men: readonly [number, number]; readonly turns: number; readonly armies: readonly { readonly army: number; readonly units: readonly number[]; readonly ok: true | string }[] };
}

/** What a faction owns. Never below 0. */
export interface Treasury { readonly coin: number; readonly grain: number }

/** Men in training. Coin and men are paid when it starts. */
export interface Training {
  readonly id: number;
  readonly place: PlaceId;
  readonly t: string;
  readonly name: string;
  /** The turn at whose start the unit joins the garrison of the place. */
  readonly ready: number;
  /** Arms and armor taken out of the stores for it when the training began (#359). It joins with them. */
  readonly kit?: Kit;
}

// ---- Buildings (#352; Eric, Dec 25: "All three parts, buildings first, and knock them down one if captured"). ----

/** What a capital or town can build. A foundry makes bronze of copper and tin. A forge makes arms of iron, and at level 2 armor of iron and bronze (#359). */
/** A `wall` is of stone, for capitals only (#373): its city has a gate that can be shut, so whoever comes for it has to break in. Every other place is stormed through an open gate, as ever. */
export type Building = 'barracks' | 'range' | 'stables' | 'market' | 'granary' | 'shipyard' | 'foundry' | 'forge' | 'wall';
export const BUILDINGS: readonly Building[] = ['barracks', 'range', 'stables', 'foundry', 'forge', 'market', 'granary', 'shipyard', 'wall'];
/** The level of each building that stands. One that is not in it does not. */
export type Built = Readonly<Partial<Record<Building, 1 | 2>>>;

/** A building going up, or going up a level. Coin is paid when it starts. One at a time in each place. */
export interface Work {
  readonly building: Building;
  readonly level: 1 | 2;
  /** The turn at whose start it stands. */
  readonly ready: number;
}

/** One building in the panel of a city, standing or not. */
export interface BuildingView {
  readonly building: Building;
  /** 0 when it does not stand. */
  readonly level: 0 | 1 | 2;
  /** What it does now, in plain words, or empty when it does not stand. */
  readonly does: string;
  /** The next level, or null when there is none in a place like this. `ok` is why it cannot begin now. */
  readonly next: { readonly level: 1 | 2; readonly coin: number; readonly turns: number; /** What it will do, in plain words. */ readonly does: string; readonly ok: true | string } | null;
  /** Why it goes no higher here, in plain words, when `next` is null. */
  readonly end?: string;
}

// ---- How a city grows (#352, second part). ----

/** A capital or town growing by one size. Coin is paid when it begins. It takes the place's one work: nothing else goes up meanwhile. */
export interface Growing { readonly size: SettlementSize; /** The turn at whose start it has grown. */ readonly ready: number }

/** One thing that has to go well for some turns before a place can grow. */
export interface Want {
  readonly want: 'men' | 'bread' | 'peace';
  /** Whether it goes well now, and what is wrong when it does not, in plain words. */
  readonly ok: true | string;
}

/** How a place stands with growing, for its panel. */
export interface GrowthView {
  readonly size: SettlementSize;
  /** While it grows. */
  readonly now: (Growing & { readonly turnsLeft: number }) | null;
  /** The next size, or null when a place like this grows no more. `does`: what it will be good for, each a short sentence. `ok`: why it cannot begin now. */
  readonly next: { readonly size: SettlementSize; readonly coin: number; readonly turns: number; readonly does: readonly string[]; readonly ok: true | string } | null;
  /** All of them have to go well for `of` turns in a row. `turns`: how many they have. */
  readonly wants: readonly Want[];
  readonly good: { readonly turns: number; readonly of: number };
}

/** Spiral 2 (#306). For all four factions, by the same rules. A screen reads it through `realm` and `city`, which know the fog of war. */
// ---- The tin road (spiral 3, #257, first slice). Every field is optional: a save from before it holds none of them. ----

/**
 * What lies in stores and travels. Copper, tin and iron come out of the mines. A foundry makes bronze, a forge arms and armor (#359).
 * 1 of arms or armor is for 10 men on foot or 5 riders, as with bronze. Grain, wine, cattle and timber may follow.
 */
export type Good = 'copper' | 'tin' | 'iron' | 'bronze' | 'arms' | 'armor';
export type Goods = Readonly<Partial<Record<Good, number>>>;

/** A load on its way over land, hex by hex. Whoever's army stands in its way can stop or take it. */
export interface Caravan {
  /** Unique in the campaign, never reused. */
  readonly id: number;
  /** Whose people drive it, and who paid for it. The same when a faction moves its own goods. */
  readonly from: SideId;
  readonly to: SideId;
  readonly load: Goods;
  /** Where it set out and where it is going. */
  readonly start: PlaceId;
  readonly goal: PlaceId;
  readonly hex: string;
  /** The hexes still ahead, in order. The last is the goal's. */
  readonly way: readonly string[];
  /** The two were at war when it set out, so smugglers drive it. */
  readonly smugglers?: true;
  /** What it carries was paid with, given back when it never arrives, if the rules say so. */
  readonly paid?: number;
  /** Part of its way is by water (#316): the hexes of the harbors where it goes aboard a ship and ashore again. Once it is aboard only the second is left, and once it is ashore neither. Missing for one that keeps to the roads. */
  readonly ship?: readonly string[];
}

export interface Economy {
  /** What lies in the stores of each capital and town, by place id. A cut road hurts when these run out. */
  readonly stores?: Readonly<Record<PlaceId, Goods>>;
  /** By id, smallest first. Those of others are in it too: ask `TradeApi.caravans`, never read it. */
  readonly caravans?: readonly Caravan[];
  /** Whom each faction sells no metal to. Itself in its own list: it buys none. Missing means it sells to everybody it can reach, and buys. */
  readonly shut?: Readonly<Partial<Record<SideId, readonly SideId[]>>>;
  /** By side, only those in this campaign, as for `taxes`. */
  readonly treasury: Readonly<Partial<Record<SideId, Treasury>>>;
  readonly taxes: Readonly<Partial<Record<SideId, TaxLevel>>>;
  /** Men who can still be recruited, by region id. Whoever holds the region draws on them. */
  readonly men: Readonly<Record<string, number>>;
  /** Men a region has sent this turn to fill ranks in other regions (#439), by region id. Missing when none has, and in older saves. */
  readonly sent?: Readonly<Record<string, number>>;
  /** By id, smallest first. */
  readonly training: readonly Training[];
  /** What stands in a place, where that is no longer what every campaign begins with (#352). Missing in older saves. Ask `city`, never read it. */
  readonly built?: Readonly<Record<PlaceId, Built>>;
  /** What is going up, at most one in a place. */
  readonly works?: Readonly<Record<PlaceId, Work>>;
  /** The size of a place that has grown (#352), and what is growing. Missing where there is none, and in older saves. Ask `PlaceView.size`. */
  readonly sizes?: Readonly<Record<PlaceId, SettlementSize>>;
  readonly growing?: Readonly<Record<PlaceId, Growing>>;
  /** For how many turns in a row all has gone well in a region, by region id. 0 is left out. */
  readonly good?: Readonly<Record<string, number>>;
}

// ---- Diplomacy (Eric, Dec 26, #378). Every field of the state is optional: in a campaign saved before it, everybody is at war as it was. ----

/**
 * How two factions stand to each other. `war`: as ever. `peace`: how every campaign begins. Nobody attacks, takes a place,
 * a ship or a caravan, or enters the other's land with an army, and either may declare war at any time without breaking his
 * word. `truce`: the same for a set number of turns, and whoever declares war before it is over has broken his word. When it is over they are at peace.
 */
export type Stance = 'war' | 'peace' | 'truce';

/** How one pair stands. Read it through the engine, never by hand: a declared war and a truce that ran out change with the turn. */
export interface Relation {
  readonly stance: Stance;
  /** The turn it began. */
  readonly since: number;
  /** For a truce: the last turn it holds. */
  readonly until?: number;
  /** War has been declared, and begins with this turn. Until then the stance still holds, so nobody is attacked in the turn he hears of it. */
  readonly war?: number;
}

/** One thing in an offer. `by` is whoever gives it. */
export type Term =
  /** Ends a war, or binds two who are at peace. */
  | { readonly t: 'truce'; readonly turns: number }
  /** Paid at once, or at the end of every turn for so many turns. */
  | { readonly t: 'coin'; readonly by: SideId; readonly coin: number; readonly turns?: number }
  /** The other's ships, trade ships among them, may enter this mouth (`Harbor.id`) for so many turns. */
  | { readonly t: 'passage'; readonly by: SideId; readonly harbor: string; readonly turns: number }
  /** Sells the other metal for so many turns, whatever stood between them. With `not`: sells that third faction none. */
  | { readonly t: 'metal'; readonly by: SideId; readonly turns: number; readonly not?: SideId }
  /** Shows the other what it sees itself, for so many turns: its own armies and garrisons, and whoever its armies, fleets and land can see (Eric, Dec 31, #427). Only the player gets it: the computer's sides know where everybody is. */
  | { readonly t: 'intel'; readonly by: SideId; readonly turns: number }
  /** Gives up the claim to the throne for the other's, and is the other's ally from then on (Eric, Dec 31, #427). Only between heirs. It has no length: it holds until one of them declares war on the other. */
  | { readonly t: 'throne'; readonly by: SideId };

/** The city an heir has asked an ally to take (#427). */
export interface Call { readonly place: PlaceId; /** Who asked. */ readonly by: SideId; readonly since: number; /** An army of the one who was asked has been near it. */ readonly came?: true }

/** What runs between two factions after an offer was taken: coin every turn, passage, and metal, which `by` sells `to`, or does not sell a third (`not`). The truce is in `Relation`. */
export interface Pact { readonly by: SideId; readonly to: SideId; readonly coin?: number; readonly harbor?: string; readonly metal?: true; readonly not?: SideId; readonly intel?: true; /** The last turn it holds. */ readonly until: number }

/** Somebody who walks to another faction's city to speak for his own. No army: he holds no ground, fights nobody, and eats nothing. */
export interface Envoy {
  /** Unique in the campaign, never reused. */
  readonly id: number;
  readonly faction: SideId;
  readonly name: string;
  readonly hex: string;
  /** The city he is sent to, and whose it was then. When it changes hands on the way he turns back. */
  readonly goal: PlaceId;
  readonly to: SideId;
  /** The hexes still ahead, in order. Empty: he is there, and can make an offer. */
  readonly way: readonly string[];
  /** On the way home. He is gone when he gets there. */
  readonly home?: true;
  /** What he brings to the player from another faction. He waits for an answer from the turn he is there (`there`) and goes home without one. */
  readonly brings?: readonly Term[];
  readonly there?: number;
  /** What they would agree to instead, after they refused an offer of his. He may take it or make one more offer. */
  readonly asks?: readonly Term[];
}

/** Somebody who declared war while a truce held. Everybody remembers it for some years. */
export interface BrokenWord { readonly by: SideId; readonly to: SideId; readonly turn: number }

// ---- The siblings (#420). Only in a campaign of the story. Every field is optional: a campaign saved before it holds none of them. ----

/**
 * What the player promises a beaten brother or sister so that they join him (Eric's draft, `lore/2026-12-28-chapter-one.md`, "agreed"):
 * `ruling`: to strike the ruling that erased Cassor. `treaty`: to Livara, a treaty with Almadena instead of conquest. `boran`: to Tavian, to free Boran.
 */
export type Vow = 'ruling' | 'treaty' | 'boran';
export const VOW_OF: Readonly<Record<HeirId, Vow>> = { cassor: 'ruling', livara: 'treaty', tavian: 'boran' };
/** A promise of the player to an heir. It is open while neither `kept` nor `broken` is set; both are turns. */
export interface Promised { readonly to: HeirId; readonly vow: Vow; readonly made: number; readonly kept?: number; readonly broken?: number }
/** An heir the player has just beaten in the field, who can be spoken to there without an envoy. `until`: the last turn for it. */
export interface Parley { readonly heir: HeirId; readonly hex: string; readonly since: number; readonly until: number }
/** How an heir writes to the player. It is all he ever learns of the grudge: no number is shown anywhere, and no tooltip speaks of one (Eric, Dec 28). */
export type Tone = 'warm' | 'plain' | 'cold' | 'silent';
/** What a letter is about. `turned`: their tone has changed since the last one. */
export type LetterAbout = 'beaten' | 'spared' | 'sacked' | 'promised' | 'kept' | 'broken' | 'joined' | 'waiting' | 'turned';
/** A letter of an heir to the player. The engine says who, when, how and why; the words are written in the screens. */
export interface Letter { readonly id: number; readonly from: HeirId; readonly turn: number; readonly tone: Tone; readonly about: LetterAbout; /** The place it speaks of. */ readonly place?: PlaceId; readonly vow?: Vow }

// ---- Ships (spiral 5, #316, first slice). Every field is optional: a campaign where nobody has built a ship holds none of them. ----

/** One squadron of warships, bought like a unit of soldiers. */
export interface Ship {
  /** Unique in the campaign, never reused. */
  readonly id: number;
  /** Key in the engine's list of ship types. `SeaApi.ships` tells what each can do. */
  readonly t: string;
  readonly name: string;
  /** What is left of it, its people included, in a hundred: 1 to 100. One with nothing left is sunk or taken, and gone. */
  readonly hull: number;
}

/** Squadrons that sail together, and the army they carry. */
export interface CampaignFleet {
  readonly id: number;
  readonly faction: SideId;
  readonly name: string;
  /** Sea, a coast or a navigable river. An army may stand on the land of the same hex. */
  readonly hex: string;
  /** Allowance left this turn, in hundredths, on the same scale as an army's. */
  readonly left: number;
  readonly ships: readonly Ship[];
  /** Where it is sailing over several turns. */
  readonly goal?: string;
  /** The army aboard. It is not in `armies` while it is, and its own `hex` is where it went aboard. */
  readonly army?: CampaignArmy;
}

/** A squadron on the stocks. Coin and men are paid when it is laid down. */
export interface ShipBuild {
  readonly id: number;
  readonly faction: SideId;
  /** `Harbor.id` in the movement file. */
  readonly harbor: string;
  readonly t: string;
  readonly name: string;
  /** The turn at whose start it is afloat, if the faction still holds the harbor. */
  readonly ready: number;
}

/** One side of a sea battle, before and after. */
export interface SeaSide {
  readonly fleet: number;
  /** Every fleet that fought on this side, the one named first (#319: fleets of one side in a hex fight as one). Missing when only `fleet` did. */
  readonly fleets?: readonly number[];
  readonly faction: SideId;
  readonly name: string;
  /** Squadrons that fought, and how many of them were sunk or taken. */
  readonly ships: number;
  readonly sunk: number;
  /** Squadrons it took from the other side and keeps (Eric, Dec 27). Only the winner keeps any. Missing when there are none. */
  readonly prizes?: number;
  /** Men of the army aboard, and how many of them drowned. Crews are not counted. */
  readonly aboard: number;
  readonly drowned: number;
}
/** A sea battle, settled or played. */
export interface SeaBattleReport {
  readonly hex: string;
  readonly seed: number;
  /** 0 when it was played. */
  readonly rounds: number;
  /** The player fought it himself (#379), so there is no film of it. */
  readonly played?: true;
  /** Whoever sailed at the other is first. */
  readonly sides: readonly [SeaSide, SeaSide];
  /** -1 is a draw. */
  readonly winner: Side | -1;
  /** For the short film on the map. Missing in reports of older saves. */
  readonly film?: SeaFilm;
}
/** What happened to every squadron, round by round. It shows a result that is settled already: nothing is decided while it plays. */
export interface SeaFilm {
  /** The kind of ship of each squadron of each side, in the order of the fleet when the battle began. */
  readonly ships: readonly [readonly string[], readonly string[]];
  /** The hull in a hundred of each squadron, before the first round and after every round. 0 is sunk or taken. */
  readonly hulls: readonly (readonly [readonly number[], readonly number[]])[];
  /** Those of the squadrons lost that were boarded and taken and not sunk, as [side, index]. */
  readonly taken: readonly (readonly [Side, number])[];
}

// ---- How a campaign ends (Eric, Dec 26, #344) ----

/** The player has won. By `regions`: enough of them with his own seat, and another faction out. By `goal`: his faction's own. */
export interface Victory { readonly how: 'regions' | 'goal'; readonly turn: number }

/** The city by which a player who gave up the throne claims it again, and who holds it now (Eric, Dec 31, #427). Missing while he holds it himself. */
export interface ClaimView { readonly place: PlaceId; readonly name: string; readonly hex: string; readonly holder: SideId }

/** How near the player is to winning or losing. All of it is common knowledge, so a screen may show every word. */
export interface Standing {
  /** His own seat, and who holds it now. */
  readonly seat: { readonly place: PlaceId; readonly name: string; readonly hex: string; readonly holder: SideId };
  /** Regions he holds, how many it takes, and how many there are. */
  readonly regions: { readonly now: number; readonly need: number; readonly of: number; /** So many of them are held by heirs who gave up the throne for him (#427). */ readonly allies?: number };
  /** He gave up the throne for this heir, so he cannot win until he takes his claim back (#427). */
  readonly yielded?: SideId;
  /** Only then: the city that makes the claim his again when he takes it. */
  readonly claim?: ClaimView;
  /** His own goal: a place to hold together with his seat and so many regions. Missing for a faction that has none yet. `only`: he can win in no other way, as an heir in the civil war, who has to take Gabriel (Eric, Jan 1). */
  readonly goal?: { readonly name: string; readonly hex: string; readonly holder: SideId; readonly need: number; readonly only?: true };
  /** The others. `out`: the turn in which it was eliminated. */
  readonly rivals: readonly { readonly faction: SideId; readonly regions: number; readonly seat: { readonly name: string; readonly hex: string; readonly holder: SideId }; readonly out?: number }[];
  /** He holds no capital: with his last army the campaign is lost. */
  readonly lastArmy?: true;
  readonly victory?: Victory;
  /** The turn in which he lost. No order is taken after it. */
  readonly lost?: number;
}

/** Two armies have met. Nothing else can be ordered until a `battle` order settles it. */
export interface PendingBattle {
  /** Side 0 in the battle, the army that marched. */
  readonly attacker: number;
  /** Side 1. 0 when only the garrison of `place` fights: it is not an army. */
  readonly defender: number;
  /**
   * The capital or town that is attacked. Its garrison and the army of its own faction that stands in it fight
   * together in one battle behind the gate (Eric, Dec 23): `defender` is then that army, and side 1 lists the
   * army's units first and the garrison's after them, in `battleArmies` and in the outcome of a `battle` order.
   */
  readonly place?: PlaceId;
  readonly hex: string;
  /** Seed for the 3D battle. */
  readonly seed: number;
  /** The gate of `place` is shut (#373): what `BattleConfig.siege` needs, with the engines the attacker has built. Missing in the open, and at a place without a stone wall. */
  readonly siege?: SiegeSpec;
  /** The attacker storms `hex` from this fleet, which lies there or right beside it (#316). Until the battle is settled it stands in the fleet's hex, or in one beside it when the fleet lies in `hex`. Unless it wins the ground, it goes back aboard. */
  readonly fleet?: number;
}

/**
 * Two fleets have met, and one of them is the player's (#379, step 3). Nothing else can be ordered until a `seaBattle` order
 * ends it. Never together with `CampaignState.battle`. Battles between others are settled at once, and a fleet that slips away never fights.
 */
export interface PendingSeaBattle {
  /** Side 0, the fleet that sailed at the other. */
  readonly attacker: number;
  /** Side 1: the fleets of one faction in that hex, the one that leads and gives its name first. */
  readonly defenders: readonly number[];
  /** Where the defenders lie. */
  readonly hex: string;
  readonly seed: number;
  /** Met while a turn began: the fleets that have not sailed yet, in their order. They go on after the battle, and then the armies march. Can be empty. Missing when the player's own order brought it about. */
  readonly waiting?: readonly number[];
}

/** A road of the file (`RoadRecord.id`) that somebody paves, or has paved (Eric, Dec 21: "dirt to paved"). Whoever holds the land later has the road as it is. */
export interface Paving {
  readonly by: SideId;
  /** The turn at whose start it is paved. */
  readonly ready: number;
}

/** A road between two capitals, for the panel of a city at either end. The roads themselves are common knowledge. */
export interface RoadView {
  readonly id: string;
  /** The capitals at its ends, the one asked about first. */
  readonly ends: readonly [PlaceId, PlaceId];
  /** What the other end is called. */
  readonly to: string;
  readonly miles: number;
  readonly paved: boolean;
  /** While it is being paved. */
  readonly turnsLeft?: number;
  /** To pave it: null when it is paved, or being paved. `saves`: what a march along it gains, in plain words with numbers he can check. */
  readonly next: { readonly coin: number; readonly turns: number; readonly saves: string; readonly ok: true | string } | null;
}

/** What it takes to break into a walled city, for whoever stands before it (#373). */
export interface CampOffer { readonly builds: SiegeEngine; readonly turns: number; /** What it does, in plain words. */ readonly does: string; readonly ok: true | string }

/**
 * What a faction nobody plays is at war for (Phase 5, #342): one place, kept over several turns. The player is never told, on the
 * screen, in news or in a refusal.
 */
export interface WarAim {
  /** The capital or town it wants. */
  readonly place: PlaceId;
  /** The turn it chose this aim. */
  readonly since: number;
  /** 'gather': its armies are meeting at `muster`. 'attack': they are marching on the place. */
  readonly stage: 'gather' | 'attack';
  /** The hex where they meet. */
  readonly muster: string;
  /** The armies taking part, by id, smallest first. The others guard. One may be gone until the next turn begins, because it was beaten or joined another, so check that it is there. */
  readonly armies: readonly number[];
}

/** A line of the campaign's news (#382), as the player was told it. `by`: whom it is about. */
export interface LogLine { readonly turn: number; readonly about: 'war' | 'move' | 'treaty' | 'realm' | 'trade' | 'season'; /** Why an order of his was refused. */ readonly refused?: true; readonly by: SideId; readonly text: string; readonly hex?: string }

export interface CampaignState {
  /** All the news since the campaign began, the oldest first (#382). A screen may show it: nothing is in it that he was not told. A save from before it starts one with the next news. */
  readonly log?: readonly LogLine[];
  readonly seed: number;
  /** State of the campaign's own random numbers, so a loaded save rolls on where it stopped. */
  readonly rng: number;
  readonly turn: number;
  /** Who is in it (#418), when that is not the four factions. The four keep their order and come first. Ask `sidesOf`, never read it. */
  readonly sides?: readonly SideId[];
  /** Who held each region at the start, by region id, its towns with it, where that is not the side of the same code as its people (#418). Ask `startedWith` in src/campaign/sides.ts, never read it. */
  readonly began?: Readonly<Record<string, SideId>>;
  /** The seat of a side, where that is not the one the map gives its people (#418). Ask `seatOf`, never read it. */
  readonly seats?: Readonly<Partial<Record<SideId, PlaceId>>>;
  readonly player: SideId;
  readonly heir?: HeirId;
  /** Owner by region id, then by town id. */
  readonly regions: Readonly<Record<string, SideId>>;
  readonly towns: Readonly<Record<string, SideId>>;
  /** Towns founded in this campaign, by the harbor they stand at (`HarborView.id`), which is the town's id in `towns` too (#316). Not in `towns` while it is being built. Missing when there is none, and in older saves. */
  readonly founded?: Readonly<Record<string, FoundedTown>>;
  /** By id, smallest first. */
  readonly armies: readonly CampaignArmy[];
  /** The men inside capitals and towns (spiral 1). A place that is not in it stands empty. Missing in older saves: then every place does. Ask `places`, never read it. */
  readonly garrisons?: Readonly<Record<PlaceId, readonly CampaignUnit[]>>;
  readonly nextId: number;
  /** Roads that are paved or being paved, by `RoadRecord.id`. Every other is as the file says. Missing while nobody has paved one, and in older saves. Ask `CampaignApi.roads`, never read it. */
  readonly paving?: Readonly<Record<string, Paving>>;
  /** Capitals that have taken their new name for good (`CapitalRecord.renames`; Eric, Dec 21: "Name doesn't change back"), by region id. Never told beforehand. Ask `places`, never read it. */
  readonly renamed?: readonly string[];
  /**
   * All the ground the player has ever seen (Eric, Dec 23), as runs along a row of hexes: "r,q1,q2" is every
   * hex of row r from q1 to q2. Sorted, never overlapping. Missing in older saves: then it starts from what he
   * sees now. Ask `ground`, never read it.
   */
  readonly explored?: readonly string[];
  readonly battle?: PendingBattle;
  /** Missing while no two fleets face each other, and in every older save. */
  readonly seaBattle?: PendingSeaBattle;
  /** Missing in saves from before spiral 2: then it starts as in a new campaign, for the regions each faction holds now. */
  readonly economy?: Economy;
  /** The turn in which the next general of each faction comes of age (Eric, Dec 24). Missing in older saves. */
  readonly generals?: Readonly<Partial<Record<SideId, number>>>;
  /** How many generals of each people have been given a name, so that no name comes back (#321). Missing in older saves. */
  readonly namedGenerals?: Readonly<Partial<Record<FactionCode, number>>>;
  /** By id, smallest first. Missing while nobody has any. Other factions' fleets are in it too: ask `SeaApi.fleets`, never read it. */
  readonly fleets?: readonly CampaignFleet[];
  /** By id, smallest first. Missing while nobody builds any. */
  readonly shipyards?: readonly ShipBuild[];
  /** War aims of the factions nobody plays (#342). A faction without one is not in it. Missing in older saves: then each chooses when its turn comes. */
  readonly aims?: Readonly<Partial<Record<SideId, WarAim>>>;
  /** How each pair stands (#378), by the two codes in the order of the alphabet with a | between. Missing in older saves: everybody is at war. Ask `DiplomacyApi`, never read it. */
  readonly relations?: Readonly<Record<string, Relation>>;
  /** By id, smallest first. Those of others are in it too: ask `DiplomacyApi.envoys`, never read it. */
  readonly envoys?: readonly Envoy[];
  readonly pacts?: readonly Pact[];
  readonly broken?: readonly BrokenWord[];
  /** Which heir has given up the throne, and for whom (#427). The two are allies while it is in here. */
  readonly yielded?: Readonly<Partial<Record<SideId, SideId>>>;
  /** What each ally has been asked to take, by the one who was asked. */
  readonly called?: Readonly<Partial<Record<SideId, Call>>>;
  /** The last turn in which the player let an ally down who had asked for help. */
  readonly slighted?: Readonly<Partial<Record<SideId, number>>>;
  /** Against whom the player has sent an ally while he had no war with them himself, and when: they hold it against him for a while (#427). */
  readonly goaded?: Readonly<Partial<Record<SideId, number>>>;
  /** What each other heir holds against the player, in whole numbers, more is worse (#420). Secret: no view, event, letter or `Reason` may give it away as a number. */
  readonly grudges?: Readonly<Partial<Record<HeirId, number>>>;
  readonly promised?: readonly Promised[];
  readonly parleys?: readonly Parley[];
  /** By id, smallest first. The engine keeps only the last ones. */
  readonly letters?: readonly Letter[];
  /** The last turn each of the others sent the player an envoy (#378). Ask `DiplomacyApi`, never read it. */
  readonly approached?: Readonly<Partial<Record<SideId, number>>>;
  /** Set once, and kept while he plays on after it (#344). */
  readonly victory?: Victory;
  /**
   * Who is out, and since which turn (#344). Another faction: its seat was captured and it had no general left in the field. Its
   * cities stand alone from then on. The player: he held no capital and had no army left, and the campaign is lost.
   */
  readonly out?: Readonly<Partial<Record<SideId, number>>>;
  /** The player's battles, those at sea among them. */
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
  /** These units leave the army and stand beside it as a new one. At least one has to stay. `units` are unit ids, here and below. */
  | { readonly kind: 'split'; readonly army: number; readonly units: readonly number[] }
  /** The army makes a stand where it is, or no longer does (Eric, Dec 23: garrisons, and any army he orders to hold). */
  | { readonly kind: 'stand'; readonly army: number; readonly on: boolean }
  /** The army becomes part of another of his in the same hex. */
  | { readonly kind: 'join'; readonly army: number; readonly into: number }
  /** These units go into the capital or town in the army's hex, which has to be his. All of them: the army is gone from the field. */
  | { readonly kind: 'garrison'; readonly army: number; readonly units: readonly number[] }
  /** These armies march to where the army `into` stands, and join it when they are there, this turn or later (Eric, Dec 24). */
  | { readonly kind: 'gather'; readonly into: number; readonly armies: readonly number[] }
  /** These units come out of one of his places and stand there as an army. */
  | { readonly kind: 'muster'; readonly place: PlaceId; readonly units: readonly number[] }
  /** The setting for the whole realm. It counts from the end of this turn. */
  | { readonly kind: 'tax'; readonly level: TaxLevel }
  /** Sell metal to this faction, or no longer (#257). With `to` his own faction: buy metal from others, or no longer. Caravans already on the road go on. */
  | { readonly kind: 'trade'; readonly to: SideId; readonly open: boolean }
  /** Train a new unit in one of his places. */
  /** `kit` (#359): trained with arms, armor or both out of the stores a city can draw on. */
  | { readonly kind: 'recruit'; readonly place: PlaceId; readonly t: string; readonly kit?: Kit }
  /** Gives units standing in a place of his the arms, armor or both that they do not have yet (#359). All of them, or it is refused. */
  | { readonly kind: 'equip'; readonly place: PlaceId; readonly units: readonly number[]; readonly kit: Kit }
  /** Stop a training that has not finished. Started this turn, all of it comes back. Later the men do, and the coin does not. */
  | { readonly kind: 'cancel'; readonly training: number }
  /** Make up the losses of these units, as far as coin and men allow. They are in the garrison of the place, or in an army of his that stands there. */
  | { readonly kind: 'refill'; readonly place: PlaceId; readonly units: readonly number[] }
  /** Send these units home for good: they eat no more. In land of his own their men can be recruited again. */
  | { readonly kind: 'disband'; readonly units: readonly number[] }
  /** Begin a building, or its next level (#352). `build` is the order to lay down ships. */
  | { readonly kind: 'erect'; readonly place: PlaceId; readonly building: Building }
  /** Stop what is going up in a place. Begun this turn, the coin comes back. Later it does not. */
  | { readonly kind: 'abandon'; readonly place: PlaceId }
  /** Let a place grow by one size (#352). `abandon` stops it. */
  | { readonly kind: 'grow'; readonly place: PlaceId }
  /** Pave a road between two capitals, both of them his. Coin is paid at once. With `stop`: give it up. Begun this turn, the coin comes back. */
  | { readonly kind: 'pave'; readonly road: string; readonly stop?: true }
  /** The army stands before a walled city of an enemy and builds this there (#373). It takes the army's march of this turn. Another engine, or `march`, begins anew. */
  | { readonly kind: 'camp'; readonly army: number; readonly place: PlaceId; readonly builds: SiegeEngine }
  /** Buy this much grain with coin, at a poor price. For land that cannot feed its army before there is trade (Eric, Dec 23). */
  | { readonly kind: 'buyGrain'; readonly grain: number }
  /**
   * Found a town at a harbor that has none (Eric, Dec 25, #316): the army stands in the harbor's hex. `settlers` are units
   * of it whose men put down their arms and stay for good. Coin is paid at once, and the town stands some turns later.
   */
  | { readonly kind: 'found'; readonly army: number; readonly settlers: readonly number[] }
  /** War on this faction from the next turn on (#378). Needs no envoy. While a truce holds it breaks his word. */
  | { readonly kind: 'declare'; readonly on: SideId }
  /** Sends an envoy from one of his capitals to a city of another faction. */
  | { readonly kind: 'envoy'; readonly from: PlaceId; readonly to: PlaceId }
  /** The envoy goes home. */
  | { readonly kind: 'recall'; readonly envoy: number }
  /** An envoy who has arrived offers all of this together. The answer is in the events: they take all of it or nothing. He goes home afterwards. */
  | { readonly kind: 'offer'; readonly envoy: number; readonly terms: readonly Term[] }
  /** The player's answer to what an envoy of another faction brings him. The envoy goes home afterwards. */
  | { readonly kind: 'answer'; readonly envoy: number; readonly yes: boolean }
  /** Names the city an heir who has given up the throne for the player is to take (#427), or none any more. Its own generals gather and march when they expect to win. */
  | { readonly kind: 'call'; readonly ally: SideId; readonly place: PlaceId | null }
  /** To an heir he has beaten in the field and can still speak to there (`RelationView.parley`). `spare`: lets them and their men go, and asks nothing. `join`: they give up the throne for him, against the promise that is theirs (`VOW_OF`). */
  | { readonly kind: 'parley'; readonly heir: HeirId; readonly say: 'spare' | 'join' }
  /** He keeps a promise that is open and can be kept now (`PromiseView.may`). */
  | { readonly kind: 'honor'; readonly heir: HeirId }
  /** Before the pending battle: his army falls back, he gives the city up, or he calls his own attack off. It costs ground and no men (Eric, Jan 1, #439). Ask `CampaignApi.withdrawing` first. */
  | { readonly kind: 'withdraw' }
  /** How the pending battle ended. winner -1 is a draw. */
  | { readonly kind: 'battle'; readonly winner: Side | -1; readonly units: readonly [readonly UnitOutcome[], readonly UnitOutcome[]] }
  /** Ends the pending sea battle. `played`: how the player fought it. Without it the engine settles it, always the same way for the same battle. */
  | { readonly kind: 'seaBattle'; readonly played?: SeaBattleResult }
  | { readonly kind: 'endTurn' };

/** Orders to ships (#316). `apply` takes them like any other. */
export type SeaOrder =
  /** Lay down a squadron in one of his harbors (`Harbor.id`). */
  | { readonly kind: 'build'; readonly harbor: string; readonly t: string }
  /** Sail toward a hex as far as this turn allows, and keep the goal for the turns after. At an enemy fleet in sight there, it is an attack, though a faster and weaker one may slip away. At one of his own, it joins that one. The hex it is in: stop. */
  | { readonly kind: 'sail'; readonly fleet: number; readonly to: string }
  /**
   * The army goes aboard the fleet, or only these `units` of it do and the others stay where they are. From another hex it
   * marches there first, and with too little of the season left it goes aboard next turn (`boards`). Men who are aboard
   * already and those who come become one army. Refused when they do not all find room.
   */
  | { readonly kind: 'embark'; readonly army: number; readonly fleet: number; readonly units?: readonly number[] }
  /** The army aboard goes ashore in the fleet's hex or one beside it. */
  | { readonly kind: 'land'; readonly fleet: number; readonly to: string }
  /** These squadrons (`ships` ids, some but not all) leave the fleet and become one of their own in the same hex, with the movement it has left. An army aboard stays with the old fleet, which must still be able to carry it. */
  | { readonly kind: 'detach'; readonly fleet: number; readonly ships: readonly number[] };

/** Orders that keep house: nobody walks far and no battle comes of them. `muster` sends men out of a place under a captain, or a general who is among them. The panels over the map give these. */
export type HouseOrder = Extract<CampaignOrder, { kind: 'muster' | 'tax' | 'recruit' | 'cancel' | 'refill' | 'disband' | 'buyGrain' | 'trade' | 'erect' | 'abandon' | 'grow' | 'pave' | 'equip' | 'declare' | 'envoy' | 'recall' | 'offer' | 'answer' | 'call' | 'parley' | 'honor' }>;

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

/** A capital or town as the player knows it. */
export interface PlaceView {
  readonly id: PlaceId;
  readonly kind: 'capital' | 'town';
  readonly name: string;
  readonly hex: string;
  readonly region: string;
  /** Who holds it. Common knowledge, like the borders. */
  readonly faction: SideId;
  /** It has a wall of stone, and a gate that can be shut (#373). Anybody can see that. */
  readonly walled?: true;
  /** How big it is now, from 1 to 5. */
  readonly size?: SettlementSize;
  /** Founded in this campaign (#316): it is not in the settlement file, so the map draws it from here. */
  readonly founded?: true;
  /** The garrison, by the rules of `Sighting`: `units` only at `full`, an empty list when nobody is inside. Missing when he cannot see the place now. */
  readonly garrison?: Sighting & { readonly units?: readonly CampaignUnit[] };
}

/** One line of an account: plain words ready to show, and an amount, below 0 when it is paid. `tip` is for its tooltip. */
export interface AccountLine { readonly label: string; readonly amount: number; readonly tip?: string }

/** The player's own realm. What the next end of turn brings is worked out as if he gave no more orders. */
export interface RealmView {
  readonly treasury: Treasury;
  readonly tax: TaxLevel;
  /** What each tax level would bring in coin next turn, and how many men would grow up in the whole realm. */
  readonly taxes: Readonly<Record<TaxLevel, { readonly coin: number; readonly men: number }>>; // of his places: without the court and the metal
  /** Next turn. The sum of the lines is the change. */
  readonly coin: readonly AccountLine[];
  readonly grain: readonly AccountLine[];
  /** The grain runs out at the end of this turn: how many men would then leave or die. 0 when all are fed. */
  readonly starving: number;
  /** The grain that is not there when they do. 0 when all are fed. */
  readonly missing: number;
  /** How much more grain his granaries take now. */
  readonly room: number;
  /** Coin for one grain, as a fraction: `coin` buys `grain`. */
  readonly price: { readonly coin: number; readonly grain: number };
  /** His places where nothing is going up and something could begin this turn, the largest first (#352). */
  readonly idle?: readonly PlaceId[];
}

/** A unit type a place can train. Never listed when his faction does not field it at all. */
export interface RecruitOffer {
  readonly t: string;
  readonly coin: number;
  readonly men: number;
  /** Eaten every turn once it is trained. */
  readonly grain: number;
  readonly turns: number;
  /** Bronze (#257), out of this place's stores and then those of his nearest places joined to it over his own land. Missing means it needs none. */
  readonly bronze?: number;
  /** True, or why not now, in plain words. */
  readonly ok: true | string;
  /** The building level it takes, when that does not stand (#352). `here`: whether this place could ever have it. */
  readonly lacks?: { readonly building: Building; readonly level: 1 | 2; readonly here: boolean };
  /** Arms and armor it can be trained with (#359). Missing while no city of his has or can make any. */
  readonly kits?: readonly KitOffer[];
}

/** What it takes to give a type or a unit arms or armor (#359), out of the same stores as bronze. */
export interface KitOffer {
  readonly piece: 'arms' | 'armor';
  /** Of that good. `coin` on top, or missing. */
  readonly need: number;
  readonly coin?: number;
  /** What it does for this type, in plain words. */
  readonly does: string;
  readonly ok: true | string;
}

// ---- The whole supply chain of the realm (#359; Eric, Dec 25: "view the entire known supply chain and where I have capabilities and gaps"). ----

/** A mine he knows of. His own, and others' only where he has seen the place or the hex. */
export interface SupplyMine {
  /** The ore site's id in ResourcesFile. */
  readonly site: string; readonly name: string; readonly hex: string;
  readonly metal: 'copper' | 'tin' | 'iron';
  readonly major: boolean;
  /** Who has its metal now. */
  readonly by: SideId;
  /** Where its metal is taken, and how much a turn. Only for his own. */
  readonly to?: PlaceId; readonly gives?: number;
}
/** One foundry or forge of his, standing or going up. */
export interface SupplyWorks {
  readonly place: PlaceId; readonly building: 'foundry' | 'forge';
  /** 0 while the first level goes up. */
  readonly level: 0 | 1 | 2; readonly turnsLeft?: number;
  readonly makes: Goods; readonly uses: Goods;
  /** Why it makes less than it could next turn, or nothing, in plain words. */
  readonly why?: string;
  /** It makes nothing because its city is full of what it makes. That is well, and no gap. */
  readonly full?: true;
}
/** One good, over all his cities. All but `now` and `coming` are for a turn, as things stand. */
export interface SupplyGood {
  readonly good: Good;
  readonly now: number; readonly coming: number;
  readonly mined: number; readonly made: number;
  /** Of what is mined and made, how much finds no room in a full city and is lost. Missing when none is. */
  readonly spilt?: number;
  /** What his foundries and forges take of it. */
  readonly used: number;
  /** For how many turns the stores last when nothing comes in. Missing when nothing uses it. */
  readonly lasts?: number;
}
/** Something that is missing, or that hangs on one thread. */
export interface SupplyGap {
  /**
   * `source`: he mines none of a metal and nobody brings it. `works`: metal or need, and no foundry or forge for it. `idle`: one stands
   * still. `thread`: all of it comes by one road, one seller or one mine. `men`: men could be armed, and nothing reaches them.
   */
  readonly kind: 'source' | 'works' | 'idle' | 'thread' | 'men';
  readonly good: Good;
  /** What is wrong, and what would mend it: one short sentence each, in plain words, with numbers he can check. */
  readonly text: string; readonly mend: string;
  /** Where to go for it. */
  readonly place?: PlaceId; readonly hex?: string;
  /** For `men`: the unit that `mend` names, the first in `equipAll` of that place. */
  readonly unit?: number;
}
export interface SupplyView {
  readonly mines: readonly SupplyMine[];
  readonly works: readonly SupplyWorks[];
  /** In the order copper, tin, iron, bronze, arms, armor. */
  readonly goods: readonly SupplyGood[];
  /**
   * The worst first, and few: at most six. Whatever stands still for want of something is one, also when somebody could sell it to him:
   * then `mend` names the seller and the price. An empty list does not mean that the chain is whole: see `whole`.
   */
  readonly gaps: readonly SupplyGap[];
  /** True only when his smiths can make both arms and armor next turn, or have them in full stores. */
  readonly whole?: boolean;
  /** What is on its way to mend a gap, so that there is nothing to do but wait: "The forge in Gabriel is ready in 3 turns." The soonest first. */
  readonly waits?: readonly { readonly text: string; readonly turns?: number; readonly place?: PlaceId; readonly hex?: string }[];
  /** What it takes to make a good he cannot make yet, in plain words: "Armor takes a forge of level 2, iron and bronze." */
  readonly takes?: Readonly<Partial<Record<Good, string>>>;
  /** His units in armies and cities, generals left out: all of them, and how many carry arms and armor. */
  readonly men: { readonly units: number; readonly arms: number; readonly armor: number };
}

/** One of the player's own places and the region round it. */
export interface CityView {
  readonly place: PlaceId;
  /** What this place brings next turn, by source. */
  readonly coin: readonly AccountLine[];
  readonly grain: readonly AccountLine[];
  /** Men left to recruit in the region, the most it can hold, and how many are added next turn. */
  readonly men: { readonly now: number; readonly most: number; readonly grows: number };
  readonly offers: readonly RecruitOffer[];
  readonly training: readonly (Training & { readonly turnsLeft: number })[];
  /** How many it can train at a time. */
  readonly slots: number;
  /** Every building this place could ever have, in the order of `BUILDINGS` (#352). Optional only until every stub has it, as are the two below. */
  readonly buildings?: readonly BuildingView[];
  /** The levels that stand or are going up, together, and the most a place of this size has room for. */
  readonly room?: { readonly used: number; readonly most: number };
  readonly work?: (Work & { readonly turnsLeft: number }) | null;
  readonly growth?: GrowthView;
  /** The roads from this capital (#306), the nearest other end first. Empty for a town. */
  readonly roads?: readonly RoadView[];
  /** What units standing here can still be given (#359), by unit id. */
  readonly equip?: Readonly<Record<number, readonly KitOffer[]>>;
  /** All units standing here that lack a piece and could have it, together (#359): who they are, and what it takes. When it does not reach, those it would reach, in the order they should get it. */
  readonly equipAll?: Readonly<Partial<Record<'arms' | 'armor', { readonly units: readonly number[]; readonly need: number; readonly coin?: number; readonly ok: true | string }>>>;
  /** What the foundry and forge here make next turn, and why one stands still, in plain words. */
  readonly smiths?: readonly { readonly building: 'foundry' | 'forge'; readonly makes: Goods; readonly uses: Goods; readonly why?: string; readonly full?: true }[];
  /** What making up all losses here costs, or null when nobody here has any. */
  readonly refill: { readonly coin: number; readonly men: number; readonly units: readonly number[]; readonly bronze?: number; /** Out of the stores for men who join units with a kit (#359). */ readonly arms?: number; readonly armor?: number; /** Of the men it needs, those who come from other regions of his, by the name of the capital, nearest first (#439). Missing when none do. */ readonly from?: readonly { readonly name: string; readonly men: number }[]; readonly ok: true | string } | null;
  /** Its stores, what they gain or lose next turn, and what is on the road to it (#257). */
  readonly stores?: readonly { readonly good: Good; readonly now: number; readonly change: number; readonly coming: number }[];
}

/**
 * Something worth telling the player. `text` is plain words with display names, ready to show, or empty when
 * there is nothing to say: a march cut in pieces by a sighting has words only on its last piece.
 * `apply` returns only what the player may know: nothing about an army he cannot see, no number he cannot
 * count, and a `path` cut to the part he saw.
 */
export interface CampaignEvent {
  /**
   * `spotted`: another faction's army came into sight. `slipped`: an army ran, because it was far smaller than its
   * attacker or had lost the battle. `sheltered`: it ran to a capital and is part of the garrison there now, so it
   * is no army any more. `taken`: a capital or town has a new holder. `ranks`: units were split off, joined, sent
   * into a place or called out of one. `trained`: a new unit is ready. `hungry`: men left or died for want of
   * grain, or will at the end of this turn. `sailed`: a fleet of the player's moved, or took an army aboard or put it
   * ashore. `ships`: a ship is ready, lost with its harbor, or another faction's fleet came into sight. `seaBattle`: see `sea`.
   * `road`: one of his roads is paved. `camp`: what his army builds before a city is ready, or was left behind, or a camp stands before one of his cities. `renamed`: a capital has a new name.
   * `caravan`: one of his set out, came in, was stopped or was taken, or he took another's. `end`: see `end` (#344).
   */
  readonly kind: 'marched' | 'met' | 'battle' | 'snow' | 'turn' | 'spotted' | 'slipped' | 'sheltered' | 'taken' | 'ranks' | 'trained' | 'hungry' | 'general' | 'sailed' | 'ships' | 'seaBattle' | 'caravan' | 'town' | 'works' | 'end' | 'treaty' | 'road' | 'camp' | 'renamed';
  readonly text: string;
  /** For `treaty` (#378): what happened between `faction` and `on`. `declared`: war begins next turn. `broken`: the same, and a truce was broken by it. `over`: a truce ran out. `offer`: an envoy of theirs is in his city and waits for an answer. `unpaid`: coin that was promised did not come, or somebody went back on his word about metal, and the treaty is over. `yes`, `no`: the answer to an offer. `envoy`: one arrived, turned back, was stopped or came home. */
  readonly treaty?: 'declared' | 'begun' | 'broken' | 'yes' | 'no' | 'over' | 'envoy' | 'offer' | 'unpaid';
  readonly on?: SideId;
  readonly envoy?: number;
  /** For `end`. `won`, `lost`: the campaign. `out`: `faction` is eliminated. `seat`, `seatBack`: he lost his seat, or has it again. `lastArmy`: he holds no capital any more. */
  readonly end?: 'won' | 'lost' | 'out' | 'seat' | 'seatBack' | 'lastArmy';
  /** Whom it is about, for `end` and `treaty`, and for `spotted` when his own army stops for another. For `caravan`: who bought the load, or he himself when he took it. */
  readonly faction?: SideId;
  readonly hex?: string;
  readonly army?: number;
  readonly place?: PlaceId;
  readonly fleet?: number;
  /** For `caravan`: which one, and what became of it. `raided`: he took it from others. `sunk`: a winter storm took the ship it was on (#316). */
  readonly caravan?: number;
  /** For `works` (#352): a building stands, a place that was taken lost some, or a place has grown. `first`: his smiths made the first of `good` (#359). */
  readonly works?: 'stands' | 'lost' | 'grown' | 'first';
  readonly good?: Good;
  /** For `works` `lost`: the towns that fell with `place` and lost buildings too. The line names them. */
  readonly also?: readonly PlaceId[];
  /** For `works` `stands`: which building. */
  readonly building?: Building;
  /** For `town` (#316): a town was begun, stands now, or was destroyed while it was being built. */
  readonly town?: 'begun' | 'stands' | 'lost';
  readonly fate?: 'sets out' | 'arrives' | 'turns back' | 'taken' | 'raided' | 'sunk';
  /** For `seaBattle`. */
  readonly sea?: SeaBattleReport;
  /** For `marched`, `slipped`, `sheltered` and `sailed`: the hexes walked, start included, so the map can show it. */
  readonly path?: readonly string[];
}

export type OrderResult =
  | { readonly ok: true; readonly state: CampaignState; readonly events: readonly CampaignEvent[] }
  /** Refused; the state has not changed. `reason` is plain words, ready to show. */
  | { readonly ok: false; readonly reason: string };

/**
 * What `withdraw` does now (#439). `way`: his army falls back, he gives up the capital or town `place`, or he calls off his own attack.
 * `to`: the cities of his that men get to, by name. Empty when they stay in the field. `ok`: why it cannot be done, in plain words.
 */
export interface WithdrawOffer { readonly way: 'fallBack' | 'giveUp' | 'callOff'; readonly place?: PlaceId; readonly men: number; readonly to: readonly string[]; readonly ok: true | string }

/** What settling the pending battle without playing it brings (Eric, Dec 24). Offered for a battle that one side cannot win, and from #326 for every land battle. */
export interface SettleOffer {
  /** Men each side loses for good, at least and at most, side 0 first: the killed, and those who run and do not come back. For the player to see beforehand. */
  readonly losses: readonly [SettleLoss, SettleLoss];
  /** The same two, apart for each way it can end: if side 0 wins, and if side 1 does. Null for a side that cannot win. `losses` spans both, so it says little about a close battle. */
  readonly byWinner?: readonly [SettleLosses | null, SettleLosses | null];
  /** Out of a hundred battles like this one, how many side 0 wins, in whole tens. 0 and 100 are only for battles that one side cannot win. Missing in an engine that settles only those: then `order.winner` wins. The player sees this and `losses`, and never the winner in `order`. */
  readonly odds?: number;
  /** The order that settles it, the same each time it is asked for. A played battle ends with the same kind of order, so what follows is the same. */
  readonly order: Extract<CampaignOrder, { kind: 'battle' }>;
}
export interface SettleLoss { readonly least: number; readonly most: number }
export type SettleLosses = readonly [SettleLoss, SettleLoss];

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
  /** What country each hex is, and the real fields (#229). Without both, every battle is fought on the open field. */
  readonly tags?: BattleTagsFile;
  readonly fields?: BattlefieldsFile;
}

/** Where a battle is fought (#229): a square of real ground, which the battle view cuts out of the field's files. */
export interface BattleSite extends BattleSquare {
  /** The kind of country it stands for, for the words on the card. */
  readonly map: BattleMap;
  /** The name of the real place, when the battle is fought at one: "Cahuenga Pass". */
  readonly name?: string;
  /** The ground is made up, as in a narrow pass (#229). So it has no compass, and the attacker stands in the south. */
  readonly made?: true;
}

export interface NewCampaign { readonly seed: number; readonly faction: FactionCode; /** Aquilar only, and required there. */ readonly heir?: HeirId; /** Everybody begins at peace (Eric, Dec 26, #378). Without it everybody is at war from the first turn and there are no treaties, as before. */ readonly peace?: true; /** The civil war (Phase 7, #419): Aquilar is divided among its three heirs and the council, and the player is `heir`. War and peace at the start are the story's, whatever `peace` says. */ readonly story?: true }

export interface PlannedMarch {
  readonly hexes: readonly string[];
  /** Index in `hexes` where the army stands at the end of this turn and of each one after. */
  readonly stops: readonly number[];
  /** The enemy army in sight that ends the way before the goal, because it holds the ground there. */
  readonly blockedBy?: number;
  /** The capital or town whose garrison ends it, when that is what stands in the way. Never both. */
  readonly blockedAt?: PlaceId;
}

/** What a squadron of a type costs and does. */
export interface ShipView {
  readonly t: string;
  readonly label: string;
  readonly coin: number;
  /** Taken from the stores of the region's capital when it is laid down, as for soldiers. Missing when it needs none. */
  readonly bronze?: number;
  /** Rowers and marines, from the region's pool. */
  readonly men: number;
  /** Eaten by the crew every turn. */
  readonly grain: number;
  readonly turns: number;
  /** Men of an army it can carry. */
  readonly carries: number;
  /** From 1, poor, to 10, best (docs/units/warship-options.md). */
  readonly hull: number;
  readonly speed: number;
  readonly ram: number;
  readonly marines: number;
}
/** A harbor the player has found. */
export interface HarborView {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly faction: SideId;
  /** Only for his own: what it can build, true or why not now, and what is on the stocks. */
  readonly offers?: readonly (ShipView & { readonly ok: true | string })[];
  readonly building?: readonly ShipBuild[];
  /** Only for his own that he took from others: whose people build there. Crew and bronze they lack come over the water from his other harbors. */
  readonly from?: FactionCode;
  /** How many it can build at a time. */
  readonly slots: number;
}
/** The mouth of a river or a bay. Whoever holds the harbor in it decides who passes (Eric, Dec 22). */
export interface PassageView { readonly id: string; readonly name: string; readonly hex: string; readonly holder: SideId }

/** What settling the pending sea battle brings. The player sees it before he chooses, as on land. */
export interface SeaSettleOffer {
  /** Out of a hundred battles like this one, how many each side wins, in whole tens. What is missing to a hundred are draws. */
  readonly odds: readonly [number, number];
  /** Squadrons each side loses, sunk or taken, at least and at most, side 0 first: if side 0 wins, and if side 1 does. Null for a side that cannot win. */
  readonly byWinner: readonly [SettleLosses | null, SettleLosses | null];
  /** The order that settles it. */
  readonly order: Extract<CampaignOrder, { kind: 'seaBattle' }>;
}

/** The questions about ships. Like the rest of the engine they are pure, and never give away what the player cannot see. */
export interface VoyagePlan {
  readonly hexes: readonly string[];
  /** Where each turn of it ends, as places in `hexes`. */
  readonly stops: readonly number[];
  /** For each stop, the chance in a hundred that a winter storm strikes in that turn, lying at sea until it ends included (Eric, Dec 24). Missing when there is no danger on the whole way. */
  readonly storms?: readonly number[];
}
export interface SeaApi {
  /** By id, his own included. `fleet` only at `full`. `army` of another faction's fleet is never told: only that it carries one. */
  fleets(s: CampaignState): ReadonlyMap<number, Sighting & { readonly name: string; readonly faction: SideId; readonly hex: string; readonly fleet?: Omit<CampaignFleet, 'army' | 'goal' | 'left'>; readonly carries?: boolean }>;
  /** Hexes one of his fleets can stop in this turn, with what each costs. */
  reach(s: CampaignState, fleet: number): ReadonlyMap<string, number>;
  /** The way `sail` would take, or null when there is none. */
  plan(s: CampaignState, fleet: number, to: string): VoyagePlan | null;
  /** The chance in a hundred that a winter storm strikes one of his fleets if it stays where it is until this turn ends. 0 in harbor, in sheltered water and outside winter. */
  storm?(s: CampaignState, fleet: number): number;
  /** The harbor or sheltered water one of his fleets reaches with the least danger of a storm, and the way there. Null when it lies safe already or there is none. For one press on "Run for harbor": the order is `sail` to `to`. */
  refuge?(s: CampaignState, fleet: number): { readonly to: string; readonly name: string; readonly plan: VoyagePlan } | null;
  /** The ways metal can go by sea (#316): the cheapest between him and each other faction, as `TradeApi.roads` lists roads, when there is one. `ship` is always there, and none is ever `cut`: while a mouth on the way is shut there is none. */
  lanes?(s: CampaignState): readonly TradeRoad[];
  /** The pending sea battle as the naval battle needs it, or null when none is pending. With more than MOST_SQUADRONS on a side the map offers only settling. */
  battle?(s: CampaignState): SeaBattleSetup | null;
  /** What settling the pending sea battle brings, or null when none is pending. */
  settling?(s: CampaignState): SeaSettleOffer | null;
  /** Every type of warship there is. */
  ships(): readonly ShipView[];
  /** Every harbor he has found, by id. */
  harbors(s: CampaignState): readonly HarborView[];
  /** Common knowledge, like the borders. */
  passages(s: CampaignState): readonly PassageView[];
}

/** Every function is pure: same input, same output, and the state passed in is never changed. */
/** Why a faction leans to yes or no, in plain words. `leans`: above 0 to yes, below to no. The screens show the words, and never the number. */
export interface Reason { readonly text: string; readonly leans: number }
/** A promise of his to an heir. `may`: whether he can keep it now, or in plain words what it still takes. `turns`: how many he has left before it counts as broken, this one included; missing while it cannot run out. */
export interface PromiseView { readonly vow: Vow; readonly state: 'open' | 'kept' | 'broken'; readonly may: true | string; readonly turns?: number }
/** Something that runs between the player and another faction for some turns. `words`: as he reads it. `turns`: how many are left, this one included. */
export interface PactView { readonly mine: boolean; readonly words: string; readonly turns: number; /** For metal they promised him: why no load of theirs sets out for him at the end of this turn. */ readonly note?: string }
/** A mouth that can be part of an offer now. `mine`: he opens it to them; else they open it to him. */
export interface MouthView { readonly harbor: string; readonly name: string; readonly mine: boolean }
/** A promise on metal that can be part of an offer now. `mine`: he gives it. `not`: the third faction that gets none. `note`: what he should know before he pays them to sell to him: that they do so already, and why no load would come now. */
export interface MetalView { readonly mine: boolean; readonly not?: SideId; readonly note?: string }
/** How the player stands with one other faction. */
export interface RelationView {
  readonly faction: SideId;
  readonly stance: Stance;
  /** For a truce: the turns it still holds, this one included. */
  readonly turns?: number;
  /** War is declared and begins next turn. */
  readonly war?: true;
  /** The others it is at war with, as everybody knows. */
  readonly wars: readonly SideId[];
  /** How it thinks of a truce with him now, the heaviest reason first. */
  readonly mood: readonly Reason[];
  /** Whether declaring war now would break his word. */
  readonly bound: boolean;
  /** Why he cannot declare war, in plain words. */
  readonly mayDeclare: true | string;
  /** What runs between them by treaty besides a truce, the one that ends first in front. */
  readonly pacts?: readonly PactView[];
  /** The mouths of rivers and bays that can be part of an offer. */
  readonly mouths?: readonly MouthView[];
  readonly metal?: readonly MetalView[];
  /** An envoy of theirs in one of his cities waits for his answer. `words`: each thing in the offer. `turns`: how long he waits, this one included. */
  readonly brings?: { readonly envoy: number; readonly at: PlaceId; readonly hex: string; readonly words: readonly string[]; readonly turns: number; /** Why he cannot say yes now. */ readonly may: true | string };
  /** Both are heirs with a claim, so the throne can be part of an offer. */
  readonly throne?: true;
  /** How an heir writes to him now (#420). Missing for everybody else. */
  readonly tone?: Tone;
  /** Their letters to him, the newest first. */
  readonly letters?: readonly Letter[];
  /** He has beaten them in the field and can speak to them there. `turns`: for how long, this one included. `join`: whether they would give up the throne for the promise `vow`, or in plain words why not. */
  readonly parley?: { readonly hex: string; readonly turns: number; readonly vow: Vow; readonly join: true | string };
  /** What he has promised them. */
  readonly promise?: PromiseView;
  /** They are allies (#427). `yields`: who gave up the throne for the other. */
  readonly ally?: {
    readonly yields: 'they' | 'you';
    /** Where he gave up his own: the city that makes the claim his again. */
    readonly claim?: ClaimView;
    /** What the one who yielded has been asked to take, and in plain words what has come of it. */
    readonly call?: { readonly place: PlaceId; readonly name: string; readonly hex: string; readonly holder: SideId; readonly words: string };
    /** The cities he can ask them for, the nearest to their main army first. */
    readonly targets?: readonly { readonly place: PlaceId; readonly name: string; readonly holder: SideId; /** Their generals would not dare to yet, and would wait. */ readonly hard?: true; /** What it costs the ally to go there: a new war, or its word as well. */ readonly costs?: 'war' | 'word' }[];
  };
}
/** An envoy as the player sees him. His own always, those of others when they are in sight. */
export interface EnvoyView {
  readonly id: number; readonly faction: SideId; readonly name: string; readonly hex: string; readonly mine: boolean;
  /** For his own. `turns`: until he is there, 0 when he can speak. */
  readonly to?: SideId; readonly goal?: PlaceId; readonly turns?: number; readonly way?: readonly string[]; readonly home?: true;
  /** One of theirs who is in his city (`goal`) with an offer and waits for the answer: see `RelationView.brings`. */
  readonly waits?: true;
  /** What they would agree to instead, after a refusal, and in words. He may offer just that. */
  readonly asks?: { readonly terms: readonly Term[]; readonly words: string };
}
/** Diplomacy (#378). Tells nothing the fog of war hides. */
export interface DiplomacyApi {
  /** How two factions stand this turn. Common knowledge. */
  stance(s: CampaignState, a: SideId, b: SideId): Stance;
  relations(s: CampaignState): readonly RelationView[];
  envoys(s: CampaignState): ReadonlyMap<number, EnvoyView>;
  /** The shortest way for an envoy of his to a capital of that faction now, and how many turns it takes. Null when none can get there. */
  route(s: CampaignState, to: SideId): { readonly from: PlaceId; readonly to: PlaceId; readonly turns: number } | null;
  /** True when these terms can be offered by this envoy now, else why not. It does not tell what the answer would be. */
  canOffer(s: CampaignState, envoy: number, terms: readonly Term[]): true | string;
}

export interface CampaignApi {
  newGame(o: NewCampaign): CampaignState;
  apply(s: CampaignState, o: CampaignOrder | SeaOrder): OrderResult;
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
  /** The same for a capital or town of another faction. An empty one is simply taken. */
  canTake(s: CampaignState, army: number, place: PlaceId): true | string;
  /**
   * What this army of the player's could build before a walled city of an enemy (#373). Null when the place has no stone wall or
   * is not an enemy's: then there is nothing to build. An army that attacks without an engine has only axes. Optional only for the stub, as `sea` is.
   */
  camps?(s: CampaignState, army: number, place: PlaceId): readonly CampOffer[] | null;
  /** Every road that is paved now, by `RoadRecord.id`, for the map to draw. Optional only for the stub, as `sea` is. */
  paved?(s: CampaignState): ReadonlySet<string>;
  /** Every capital, and every town he has found, by id. */
  places(s: CampaignState): ReadonlyMap<PlaceId, PlaceView>;
  /**
   * The ground that enemy armies in sight hold against one of the player's (Eric, Dec 23): its march ends in the
   * first of these hexes it enters, and it goes on only by attacking or by turning away. Hex to the army that holds it.
   */
  holds(s: CampaignState, army: number): ReadonlyMap<string, number>;
  /** Hexes an army can reach this turn, with what each costs. Never shaped by an enemy the player cannot see; nor is `plan`. */
  reach(s: CampaignState, army: number): ReadonlyMap<string, number>;
  /** The way `march` would take, or null when there is none. */
  plan(s: CampaignState, army: number, to: string): PlannedMarch | null;
  /** The armies for the pending battle, side 0 then side 1, with the men each unit has left. Null when none is pending. */
  battleArmies(s: CampaignState): readonly [ArmySpec, ArmySpec] | null;
  /** The walls on the field of the pending battle: those of `place`, with one narrow gate. Empty in the open. */
  battleWalls(s: CampaignState): readonly Wall[];
  /**
   * The ground of the pending battle (#229), or null for the open field: at a city, and wherever no field fits.
   * The same step from hex to hex always leads to the same ground, so where to fight is a choice he can learn. May be missing, as `settling` may.
   */
  battleSite?(s: CampaignState): BattleSite | null;
  /** How the pending battle can be settled without playing it, or null when none is pending or it has to be fought. May be missing: an engine without it never offers it. */
  settling?(s: CampaignState): SettleOffer | null;
  /** What leaving the pending battle before it begins brings (#439), or null when none is pending. May be missing, as `settling` may. */
  withdrawing?(s: CampaignState): WithdrawOffer | null;
  /** Who leads an army: "General Theron", or "Captain Nikandros" for one without a general. The same army keeps its captain. */
  leader(a: Pick<CampaignArmy, 'id' | 'faction' | 'units' | 'captain'>): string;
  /** The player's treasury, taxes and accounts. */
  realm(s: CampaignState): RealmView;
  /** One of the player's own places, or null when it is not his: what he cannot see of another's is not told. */
  city(s: CampaignState, place: PlaceId): CityView | null;
  summary(s: CampaignState): CampaignSummary;
  /** The harbors he has found where a town could be founded or is being built (#316). Optional only until the stub in tests/gates/campaign.test.ts has it. */
  sites?(s: CampaignState): readonly SiteView[];
  /** Everything the player has under arms (#341): armies, those under a general first, then fleets, then what is inside his places. Optional only until the stub in tests/gates/campaign.test.ts has it. */
  forces?(s: CampaignState): readonly ForceView[];
  /** How near he is to winning or losing (#344). Optional only until the stub in tests/gates/campaign.test.ts has it. */
  standing?(s: CampaignState): Standing;
  /** The state with the reason why an order was refused in its log (#382). Nothing else in it changes. Optional only for the stub, as `sea` is. */
  refused?(s: CampaignState, order: CampaignOrder | SeaOrder, reason: string): CampaignState;
  /** Same state, same text, on every browser. */
  hash(s: CampaignState): string;
  /** A state from a save, before it is shown: one from an older version gets what it lacks, such as the names of its generals. Optional only for the stub, as `sea` is. */
  open?(s: CampaignState): CampaignState;
  /** Ships (#316). Optional only until the stub in tests/gates/campaign.test.ts has it. */
  readonly sea?: SeaApi;
  /** Trade (#257). Optional for the same reason. */
  readonly trade?: TradeApi;
  /** Missing in an engine without it. */
  readonly diplomacy?: DiplomacyApi;
}

/** A caravan the player sees. `load` is there when it is his, or near enough to count. `way` and `turns` only for his own; no `turns` while snow closes the way.
 * By water (#316): `afloat` while it is aboard a ship, for others' too. Only for his own `ship`, as in `Caravan`, and `waits` while it lies in harbor until the winter is over; its `turns` count the wait. */
export interface CaravanView { readonly id: number; readonly from: SideId; readonly to: SideId; readonly hex: string; readonly mine: boolean; readonly load?: Goods; readonly way?: readonly string[]; readonly turns?: number; readonly afloat?: true; readonly ship?: readonly string[]; readonly waits?: true }
/** A road that metal can take between two factions, as the player knows it. `used`: the cheapest open one, while one of the two sells to the other and that one buys. `price`: the freight alone, for a full load of tin. `cut`: why nothing gets through now, in plain words, and `cutAt` the hex on the road where. `ship`: a way that goes by sea between these two harbor hexes, both of which are in `hexes` (#316). */
export interface TradeRoad { readonly id: string; readonly name: string; readonly between: readonly [SideId, SideId]; readonly hexes: readonly string[]; readonly turns: number; readonly price: number; readonly used: boolean; readonly cut?: string; readonly cutAt?: string; readonly ship?: readonly string[] }
/** The tin road (#257). Never tells of a caravan or an army the player cannot see. */
export interface TradeApi {
  caravans(s: CampaignState): ReadonlyMap<number, CaravanView>;
  /** The roads to and from the player's lands, the one in use first. None is in use between two factions whose cheapest way is by sea: ask `SeaApi.lanes`. */
  roads(s: CampaignState): readonly TradeRoad[];
  /** Whether his cities buy metal from others. Off after `trade` with his own faction and `open: false`. */
  buying(s: CampaignState): boolean;
  /** Why none of his cities will send for metal at the end of this turn, in plain words. Undefined when one will, or when none of his men need bronze. */
  idle(s: CampaignState): string | undefined;
  /** The whole chain from mine to men, as he knows it (#359). Tells nothing the fog of war hides. May be missing, as `settling` may. */
  chain?(s: CampaignState): SupplyView;
  /** For each other faction: whether he sells to it and it to him, and what a load of tin or copper costs now, metal and freight together. */
  partners(s: CampaignState): readonly { readonly faction: SideId; readonly sells: boolean; readonly buys: boolean; readonly prices: Goods; readonly why?: string; /** They are at war: only smugglers go, and next in so many turns, 0 at the end of this one. The prices are theirs. */ readonly smugglers?: number; /** What he promised by treaty about selling to it. Changing it now breaks his word. */ readonly word?: string }[];
}

export type CreateCampaign = (world: CampaignWorld) => CampaignApi;

/**
 * One of the player's own forces, for the window with all of them (#341). `army`: on the map, or aboard a fleet. `garrison`:
 * what is inside a city or town of his, with no units when nobody guards it.
 */
export interface ForceView {
  readonly kind: 'army' | 'fleet' | 'garrison';
  /** Of an army or a fleet. */
  readonly id?: number;
  /** Of a garrison. */
  readonly place?: PlaceId;
  /** Who leads the army ("General Theron", "Captain Serrano"), or what the fleet or the place is called. */
  readonly name: string;
  readonly hex: string;
  /** "at Yuba", "in the Kern region", "off the Willapa region", "aboard the Almadena fleet". */
  readonly where: string;
  /** Where it is going over several turns, or whom it goes to join: "Yuba", "the army of General Theron". */
  readonly going?: string;
  /** The names of the generals in it, the one who leads first. */
  readonly generals: readonly string[];
  readonly units: readonly CampaignUnit[];
  /** Of a fleet: its squadrons, each with what its kind is called. */
  readonly ships?: readonly (Ship & { readonly label: string })[];
  /** Of a fleet: how many men it can carry, and the army aboard, by id, which is in the list too. */
  readonly room?: number;
  readonly carrying?: number;
  /** How much of this turn's march or voyage is left, in a hundred. Missing for a garrison and for an army aboard. */
  readonly left?: number;
  readonly aboard?: true;
  /** Ordered to make a stand. */
  readonly stand?: true;
}

// ---- Between the screens and the map. src/render/campaign/index.ts exports `openCampaign: OpenCampaign`. ----

/** What the screens (src/screens/) do for the map while a campaign is open. */
export interface CampaignHost {
  /** Keep this state. The map calls it with `auto` after every turn and after every battle, and with `battle` just before a battle opens (Eric, Dec 22; the save after a battle is the Lead's addition). */
  save(s: CampaignState, kind: 'auto' | 'battle'): Promise<void>;
  /** The player asked for the menu: save under a name, load, settings, leave. */
  menu(): void;
  /** The player asked for the panel of one of his places, or with null for that of his whole realm. */
  city(place: PlaceId | null): void;
  /** The player asked for the window with all his armies (#341). The map shows its button only when this is there. */
  armies?(): void;
  /** The player asked for the window with the other factions (#378). The map shows its button only when this is there and the campaign has treaties. */
  treaties?(): void;
  /** The player asked for the news of the whole campaign (#382). The map shows its button only when this is there. */
  news?(): void;
  /** After every order that changed the state, so panels over the map can follow, and the screens can keep it: they save it some seconds later, or at once when the page goes out of sight. */
  changed(s: CampaignState, events: readonly CampaignEvent[]): void;
  /** The campaign was won or lost just now, and he has seen on the map how (#344). */
  ended?(how: 'won' | 'lost'): void;
}

/** The campaign map, open and playing. */
export interface CampaignView {
  state(): CampaignState;
  /** False while a battle is open: there is no saving during one (Eric, Dec 22). */
  canSave(): boolean;
  /** What a panel shows, worked out by the engine from the state of this moment. */
  readonly books: { realm(): RealmView; city(place: PlaceId): CityView | null; places(): ReadonlyMap<PlaceId, PlaceView>; forces?(): readonly ForceView[]; standing?(): Standing | undefined; readonly trade?: { readonly [K in keyof TradeApi]: () => ReturnType<NonNullable<TradeApi[K]>> };
    /** The other factions (#378). Missing in a campaign that has no treaties. */
    readonly diplomacy?: { relations(): readonly RelationView[]; envoys(): ReadonlyMap<number, EnvoyView>; route(to: SideId): ReturnType<DiplomacyApi['route']>; canOffer(envoy: number, terms: readonly Term[]): true | string } };
  /** What the last order brought, for a panel that gave it. */
  answered?(): readonly CampaignEvent[];
  /** Carries out an order from a panel at once, and the map follows. True, or why it was refused, in plain words. */
  keep(o: HouseOrder): true | string;
  /** Moves the map to one of his forces and picks it, as a tap on it would (#341). The caller has closed its panel. */
  showForce?(f: Pick<ForceView, 'kind' | 'id' | 'hex'>): void;
  /** Moves the map to a hex, near enough to see what lies there, and shows its card. The caller has closed its panel. `back`: opens it again where he left it; the map offers that until he does something else. */
  showHex?(hex: string, back?: () => void): void;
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
  /** How the campaign ended (#344). Won and then lost counts as won. Missing while it goes on. */
  readonly ended?: 'won' | 'lost';
}

export interface SaveMeta {
  /** Random, made by the browser that started it. One id per slot: `auto` keeps being replaced, a named save has its own. */
  readonly id: string;
  /** The campaign it belongs to, the same for all its saves. */
  readonly campaign: string;
  readonly kind: 'auto' | 'battle' | 'named';
  /** Given by the player for a named save. An `auto` save has none, or the one fixed name of the copy from the start of the turn (START_OF_TURN in src/saves/wire.ts). */
  readonly name?: string;
  readonly format: number;
  /** Goes up by one each time the server stores this id. 0 until it has. */
  readonly rev: number;
  /** When the browser saved it, ISO 8601. For show only: never use it to decide which copy is newer. */
  readonly savedAt: string;
  /** Random, new with every write, so a browser knows its own copy on the server. */
  readonly stamp?: string;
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
//   PUT    /api/saves/<id>              body SaveFile, `rev` the one it was based on. 200 SaveMeta, or 409 SaveConflict,
//                                       410 deleted on another device, 413 too large, 422 too many saves
//   DELETE /api/saves/<id>?rev=<n>      204, or 409 SaveConflict when another device has sent a newer copy
//          Requests for saves carry X-Rome-Player: Me.id. 403 when somebody else is signed in by now.
//   GET    /api/admin/players           PlayerRow[]
//   POST   /api/admin/players           body { email }: let someone in before he has signed in. 200 PlayerRow
//   PUT    /api/admin/players/<id>      body { status }: approve, refuse or remove. 200 PlayerRow
//   DELETE /api/admin/players/<id>/saves   204, deletes a removed player's saves
//
// Not signed in: 401. Signed in but not allowed: 403. Both with ApiError.

export type PlayerStatus = 'waiting' | 'player' | 'admin' | 'removed';
/** `out` is not signed in. `test` is a PR preview: saves stay in this browser. */
export interface Me {
  readonly status: PlayerStatus | 'out' | 'test'; readonly name?: string;
  /** The player's number in our list, for players and admins only. It keeps their saves apart in one browser. */
  readonly id?: string;
}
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
  list(): Promise<readonly (SaveMeta & { readonly waiting: boolean; /** Why it waits, when it is not just the signal. */ readonly note?: string })[]>;
  load(id: string): Promise<SaveFile>;
  /** Kept in the browser before it returns. Sending happens after. */
  save(s: Omit<SaveFile, 'rev'>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Called when two devices moved on separately. The player picks; `both` keeps the other copy under a new id. */
  onConflict(ask: (mine: SaveMeta, theirs: SaveMeta) => Promise<'mine' | 'theirs' | 'both'>): void;
}
