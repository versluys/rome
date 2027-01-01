// Every number and stand-in the campaign's rules use, each with where it comes from. The march's numbers
// (allowance, costs, snow loss) are not here: they come from data/hex/movement-10mi.json.
import { ARMIES, FACTION_LISTS } from '../data/units';
import type { ArmySpec, UnitClass } from '../shared/battle';
import type { Building, Built, Good, TaxLevel, SideId } from '../shared/campaign';
import type { FactionCode, Ore, SettlementSize, Yield } from '../shared/hexmap';

/** Of the men who fled the field, how many in a hundred come back to the army. First guess. */
export const FLED_BACK_PERCENT = 50;

/** What a general is called before the name (`GENERALS` in src/data/officers.ts). A save from before #321 has the word alone. */
export const GENERAL_NAME = 'General';
/** Men of the guard an heir still has after getting away from a lost battle (#427). First guess. */
export const HEIR_GUARD = 4;

/**
 * The most units in one army, the computer's too (Eric, Dec 24: 20 for now, to be looked at again in the last phase).
 * A garrison has no limit. An army of a save from before this keeps what it has, and takes in nobody.
 */
export const ARMY_UNITS = 20;

// ---- Uneven armies (Eric, Dec 23: "Small means the difference between the two armies.") ----

/** This many times the other's men is far bigger. A far bigger attacker makes the defender flee, a far smaller one may not attack. First guess. */
export const FAR_BIGGER = 3;
/** How far a far smaller army slips away, in hexes (Eric, Dec 23: "Slips but farther. 8-10 hexes"). */
export const SLIP_LEAST = 8, SLIP_MOST = 10;

// ---- Settling a battle without playing it (Eric, Dec 24; #326). ----
// Read off battles in the real rules with the computer on both sides. tests/campaign/settling/run.ts fights them and prints what
// these rest on. Only SETTLE_LUCK, SETTLE_SURE and the second line of SETTLE_GATE are set by eye. "Settling: the measured battles" in docs/campaign-spec.md says how
// to read them again after the units change.

/** The chances of the two sides are as their strengths multiplied by themselves so many times over: at 10, a side a tenth stronger wins 72 in 100. */
export const SETTLE_POWER = 10;
/** The same in a narrow pass (#229). Numbers decide less there, since only a few men meet in the gap at a time: 199 battles fit 5 (4 to 6.5), and 10 far worse. */
export const SETTLE_NARROWS_POWER = 5;
/**
 * What a man of each type is worth in a battle of whole armies, for 100 of his `val` in src/data/units.ts. That value comes
 * from single units, and among many heavy horse is worth more and light foot less. A type that is not here counts as 100.
 */
export const SETTLE_WORTH: Readonly<Record<string, number>> = {
  al_axe: 109, al_kiln: 179, al_palm: 104, al_quarry: 71, al_shade: 126, archer: 104, cl_lance: 138, cl_ward: 101, hc_riders: 112,
  hc_torc: 112, heavy: 88, rr_horse: 112, rr_marine: 73, skirm: 152, ta_dust: 114, ta_hinge: 75, ta_levy: 76, warband: 74,
  // The elites, from battles with one of them on one side (docs/sim-spec.md, #359).
  al_sealed: 186, hc_mourned: 114, rr_bolts: 97, ta_whistle: 73,
};
/**
 * A worn unit fights better than the men it has left: of each man it lacks, so much still counts, in a hundred. In the field, a
 * stand included, more than at the gate of a city, where two or three units a side fight at a time and many small ones are no help.
 */
export const SETTLE_WORN = { field: 10, gate: 7 } as const;
/**
 * Archers and skirmishers need others to stand in front of them. Up to `each` of them for every other man count in full,
 * those beyond that `rest` in a hundred. The general's guard is no cover.
 */
export const SETTLE_SHOOTERS = { each: 2, rest: 58 } as const;
/** At the gate of a city a rider of the line is worth so much, for 100 anywhere else, on both sides: there is no room to charge. The general's guard is not counted here. */
export const SETTLE_GATE_HORSE = 58;
/** An army with a general is worth so much, for 100 without one. His guard is not counted besides. */
export const SETTLE_GENERAL = 114;
type By<T> = Readonly<Record<'open' | 'stand' | 'gate' | 'narrows', T>>;
type Gate = readonly [men: number, worth: number];
/** Defenders are worth so much, for 100 of the attackers: in the open, when they make a stand, and in a narrow pass (tests/campaign/settling/narrows.ts). */
export const SETTLE_HOLDS: Readonly<Record<'open' | 'stand' | 'narrows', number>> = { open: 99, stand: 115, narrows: 185 };
/**
 * And behind the open gate of a city, where they make a stand too: with so many men on the field, both sides counted, they are worth so much, with a
 * straight line between, and the same beyond either end. Only so many can fight in it at once, so in a very large battle it is worth more. The first
 * number is read off 980 battles, and 640 others on the battle AI as it ships gave the same. The last one would be 128 to 158 by the latest battles.
 * It is set so that an open gate is never harder than one that is shut against a ram (SETTLE_SHUT).
 */
export const SETTLE_GATE: readonly [Gate, Gate] = [[1000, 117], [2400, 132]];
/**
 * What the defenders are worth on a piece of real ground, for 100 on the open field, give or take 2. By the name of the ground
 * (`siteKey` in fields.ts). Read off 96 battles on each by tests/campaign/settling/ground.ts, and kept near 100 as far as luck could explain them.
 */
export const SETTLE_GROUND: Readonly<Record<string, number>> = {
  'kern-bend@0,300,30': 97, 'grapevine@100,250,170': 100, 'caliente-gate@600,-300,150': 99, 'cahuenga@100,0,330': 99,
  'tujunga-wash@-300,-100,90': 101, 'swarthout-canyon@-800,600,335': 101, 'wrightwood@-300,0,330': 99, 'iron-canyon@400,-850,0': 101,
  'redding-ford@-136,636,315': 98, 'shasta-hummocks@600,750,150': 98, 'sutter-buttes@150,0,110': 99, 'grapevine@-700,600,150': 101,
  'redding-ford@1200,-800,90': 100, 'sutter-buttes@800,-100,240': 100, 'grapevine@500,100,270': 99, 'kern-bend@-850,750,170': 101,
  'cahuenga@950,-850,180': 102, 'sutter-buttes@-400,1000,70': 100, 'grapevine@600,-800,210': 100, 'grapevine@1250,-550,270': 100,
  'cahuenga@450,-1000,270': 99, 'grapevine@400,-1050,180': 102, 'caliente-gate@-600,550,90': 102, 'caliente-gate@800,-800,90': 100,
  'tujunga-wash@250,350,60': 100, 'wrightwood@-300,-150,135': 99, 'wrightwood@750,-750,150': 102, 'iron-canyon@-600,900,150': 103,
  'iron-canyon@700,-450,70': 102, 'iron-canyon@400,-1200,0': 100, 'tujunga-wash@-600,150,290': 100, 'shasta-hummocks@550,400,100': 101,
  'shasta-hummocks@-800,-1000,90': 98, 'sutter-buttes@-1200,-850,90': 98, 'sutter-buttes@700,-1100,0': 100, 'kern-bend@500,1200,180': 102,
  'kern-bend@-500,-800,210': 101, 'iron-canyon@-550,-500,110': 100, 'redding-ford@-400,-500,90': 100,
};
type Pair = readonly [number, number];
/**
 * What the winner pays, in a hundred of as many of his own men as are worth what the beaten side is worth: when the
 * attackers win, and when the defenders do. The middle 80 of 100 battles.
 */
export const SETTLE_PRICE: By<readonly [Pair, Pair]> = { open: [[21, 60], [20, 58]], stand: [[33, 70], [23, 66]], gate: [[32, 85], [18, 60]], narrows: [[47, 122], [22, 43]] };
/** Of the beaten, so many in a hundred are killed, again when the attackers win and when the defenders do. The others run. The middle 80 of 100 battles. */
export const SETTLE_KILLED: By<readonly [Pair, Pair]> = { open: [[35, 69], [31, 70]], stand: [[56, 83], [40, 66]], gate: [[52, 70], [36, 61]], narrows: [[56, 81], [43, 67]] };
/** Who does the dying, man for man, foot being 4: among the winners archers hardly fight, among the beaten they are ridden down. */
export const SETTLE_BLEEDS: Readonly<Record<'winner' | 'beaten', Readonly<Record<UnitClass, number>>>> = { winner: { inf: 4, cav: 5, cap: 3, skirm: 3, archer: 1 }, beaten: { inf: 4, cav: 4, cap: 3, skirm: 3, archer: 2 } };
/** Of a hundred beaten generals so many fall when the guard is at full strength, and so many more for each man it lacks. A general who wins lives: 7 of 1318 fell. */
export const SETTLE_GENERAL_FALLS = { full: 3, lacks: 2 } as const;
/** The luck of a single unit, in a hundred of what it would lose without any. By eye, from how far units differed. */
export const SETTLE_LUCK: Readonly<Record<'winner' | 'beaten', Pair>> = { winner: [10, 190], beaten: [50, 150] };
/** A winner never loses more than this for good, in a hundred of his men. One battle in a hundred cost more. */
export const SETTLE_MOST = 72;
/** From this strength on, for 100 of the other side's, one side cannot lose. By eye: of about 4,000 battles nobody lost with more than 210. */
export const SETTLE_SURE = 250;

// ---- The fog of war (Eric, Dec 23), in hexes of 10 miles. All first guesses. ----

/** This near one of the player's armies, he counts another army's units and men. */
export const SIGHT_FULL = 3;
/**
 * This near one of his armies, he sees that an army is there and roughly how big it is. Over the whole map
 * this covers 58% of the hexes an army could attack from in one summer, 75% in spring and 89% in winter.
 */
export const SIGHT_ARMY = 12;
/** The same inside his land and this far outside it. The nearest two capitals come to each other's land is 8. */
export const SIGHT_LAND = 4;
/** An army's size in words, never a number: fewer men than this, and what the player reads. First guess. */
export const SIZES: readonly (readonly [number, string])[] = [
  [25, 'a handful of men'], [100, 'a few dozen men'], [250, 'one or two hundred men'], [500, 'a few hundred men'],
  [900, 'several hundred men'], [1500, 'about a thousand men'], [3000, 'well over a thousand men'], [Infinity, 'thousands of men'],
];

// ---- Ground an army holds (Eric, Dec 23: an enemy army "blocks an advancing army ... even if its a small group") ----

/** A march goes round ground that enemies hold when that costs at most this share of a turn's allowance more, in a hundred. First guess (the Lead's). */
export const ROUND_PERCENT = 50;

// ---- What each faction fields at the start (src/data/units.ts) ----
export const START_LIST: Readonly<Record<FactionCode, { readonly units: ArmySpec['units'] }>> = {
  valley: { units: ARMIES[0].units },
  cascadia: { units: ARMIES[1].units },
  basin: { units: FACTION_LISTS.basin.units },
  southland: { units: FACTION_LISTS.southland.units },
};
type Kind = 'inf' | 'skirm' | 'archer';
/** The second army: these kinds, in the order of the faction's list. 242 to 320 men, more than a third of any main army, so that the two would fight. First guess. */
export const SECOND_ARMY: readonly Kind[] = ['inf', 'inf', 'skirm', 'archer'];
/** Units in a capital's garrison at the start, by its size, taken from the front of GARRISON_KINDS. First guess (the Lead's): small, from when he had to fight every one of them by hand. */
export const GARRISON_UNITS: Readonly<Record<SettlementSize, number>> = { 1: 0, 2: 0, 3: 1, 4: 2, 5: 3 };
/** A faction's seat has this many more. First guess. */
export const GARRISON_SEAT = 1;
/** Plain foot is the first foot of the faction's list. */
export const GARRISON_KINDS: readonly Kind[] = ['inf', 'archer', 'inf', 'archer'];
export const GARRISON_NAMES: Readonly<Record<Kind, string>> = { inf: 'Foot', archer: 'Bowmen', skirm: 'Javelins' };

/** A new general comes of age this many turns after the last one, at least and at most (Eric, Dec 24: "every year or two"). */
export const GENERAL_TURNS = [4, 8] as const;
/** A faction with this many living generals waits for the next. First guess (the Lead's): each brings a guard of horse for nothing. */
export const GENERALS_MOST = 3;

// ---- Coin, grain and men (#306). All first guesses, tuned with the seeded campaigns in docs/campaign-spec.md. ----

/** What the people of a capital or a town pay in a turn, by its size. */
export const CITY_COIN: Readonly<Record<'capital' | 'town', Readonly<Record<SettlementSize, number>>>> = { capital: { 1: 5, 2: 10, 3: 38, 4: 48, 5: 120 }, town: { 1: 3, 2: 6, 3: 15, 4: 25, 5: 50 } };
/** What a point of each good in data/hex/resources-10mi.json is worth beside the others, and how many points make 1 coin a turn. */
export const COIN_WORTH: Readonly<Record<Exclude<Yield, 'grain'>, number>> = { cattle: 4, timber: 4, wine: 6 };
export const GOODS_PER_COIN = 1000;
/** What a mine brings in a turn. Copper, tin and iron also go into the stores (MINE_METAL). */
export const MINE_COIN: Readonly<Record<Ore, Readonly<Record<'major' | 'minor', number>>>> = { gold: { major: 45, minor: 18 }, silver: { major: 32, minor: 14 }, copper: { major: 10, minor: 5 }, iron: { major: 10, minor: 5 }, tin: { major: 20, minor: 12 } };
/** So many points of grain feed ten men on foot for a turn (1 grain, docs/units/costs.md). */
export const YIELD_PER_GRAIN = 60;
/** Coin for grain. Poor: a full army then costs 225 coin a turn to feed. */
export const GRAIN_PRICE = { coin: 3, grain: 1 } as const;
/** Of the coin over HOARD at the end of a turn, so many in a hundred are spent by the court. So a treasury cannot grow without end. HOARD is about the price of a main army. */
export const HOARD = 4000, COURT_PERCENT = 25;
/** Grain a capital can store, by its size. */
export const GRANARY: Readonly<Record<SettlementSize, number>> = { 1: 20, 2: 40, 3: 60, 4: 100, 5: 250 };
/** Men one region can have ready: by the size of its capital, and one more for so many points of grain and cattle. */
export const MEN_CITY: Readonly<Record<SettlementSize, number>> = { 1: 40, 2: 70, 3: 100, 4: 180, 5: 400 };
export const MEN_LAND = 100;
/** An empty pool is full again after this many turns of normal taxes. */
export const MEN_TURNS = 7;
/** In a hundred of what normal taxes give: the coin, the men who come of age each turn, and the most a region holds. */
export const TAX: Readonly<Record<TaxLevel, { readonly coin: number; readonly grows: number; readonly most: number }>> = { low: { coin: 75, grows: 130, most: 120 }, normal: { coin: 100, grows: 100, most: 100 }, high: { coin: 130, grows: 60, most: 70 } };
/** Of the men who could serve in a region, so many in a hundred still do after it was taken. */
export const TAKEN_MEN_PERCENT = 10;
/** Of the men there is no grain for, so many in a hundred leave each turn. */
export const HUNGER_PERCENT = 40;
/** What a new campaign starts with. Grain and men in a hundred of the most a faction can hold. */
export const START_COIN = 1000, START_GRAIN_PERCENT = 50, MEN_START_PERCENT = 50;
/** Units in training at a time, by size. */
export const SLOTS: Readonly<Record<'capital' | 'town', Readonly<Record<SettlementSize, number>>>> = { capital: { 1: 0, 2: 0, 3: 1, 4: 2, 5: 3 }, town: { 1: 0, 2: 1, 3: 1, 4: 1, 5: 1 } };
/** Turns of training: archers and skirmishers, other foot, and horse and the best foot. So a full treasury alone does not bring an army back at once. */
export const TRAIN_TURNS = { light: 1, foot: 2, best: 3, elite: 4 } as const;

// ---- The elites (#359). Who they are Eric picked, Dec 26. What they cost is in src/data/units.ts. ----

/** The elite of each faction (docs/units/elite-options.md: A, D, G and J). */
export const ELITES: Readonly<Record<FactionCode, string>> = { valley: 'rr_bolts', basin: 'ta_whistle', southland: 'al_sealed', cascadia: 'hc_mourned' };
/** Whether elites that shoot while they ride can be trained. They waited for the Sim's rule (Eric, Dec 26: "Horse archers come last, they need a new rule"), which is there now. */
export const HORSE_ARCHERS = true;
/** Elites a city has room for besides one for each general in it: the one it trained, until a general fetches it. By Eric's rule of one for each general. */
export const ELITE_CITY = 1;

// ---- Buildings (#352). All first guesses, tried out with tests/campaign/plans/run.ts. See "Buildings" in docs/campaign-spec.md. ----

/** What stands when a campaign begins: what a place needs to train what it trained before there were buildings. From the size named on, and nothing below it. */
export const STARTS: Readonly<Record<'capital' | 'town', readonly (readonly [SettlementSize, Built])[]>> = {
  capital: [[4, { barracks: 2, range: 1, stables: 2 }], [3, { barracks: 1, range: 1 }]], town: [[2, { barracks: 1 }]],
};
/** Coin and turns of each building, for level 1 and level 2. */
export const BUILD: Readonly<Record<Building, readonly (readonly [coin: number, turns: number])[]>> = {
  barracks: [[250, 2], [500, 3]], range: [[200, 2]], stables: [[300, 2], [500, 3]], market: [[350, 3], [600, 4]], granary: [[250, 2], [450, 3]], shipyard: [[400, 3]], foundry: [[300, 2], [450, 3]], forge: [[400, 3], [600, 3]], wall: [[800, 4]],
};
/** Levels a place has room for, by its size. */
export const ROOM: Readonly<Record<'capital' | 'town', Readonly<Record<SettlementSize, number>>>> = { capital: { 1: 2, 2: 3, 3: 5, 4: 8, 5: 10 }, town: { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 } };
/** A town builds no higher than this. */
export const TOWN_LEVEL = 1;
/** What a market brings on top, in a hundred of all the coin its place gives, at level 1 and 2. */
export const MARKET_PERCENT = [35, 75] as const;
/** Grain that can be stored on top, at level 1 and 2. */
export const GRANARY_MORE = [150, 350] as const;
/** Squadrons more that a harbor builds at a time. */
export const YARD_MORE = 1;

// ---- Foundries, forges, arms and armor (#359). All first guesses, tried out with tests/campaign/plans/run.ts. See "Foundries, forges and better arms" in docs/campaign-spec.md. ----

/** Besides STARTS: what the seat of a faction begins with. Almadena's army is called The Forge, and it has the most iron and the least of everything else. */
export const SEAT_STARTS: Readonly<Partial<Record<FactionCode, Built>>> = { southland: { forge: 1 } };
/** Batches of bronze (BATCH) a foundry makes in a turn, at level 1 and 2. Level 1 is a whole caravan of tin, so nobody makes less than before there were foundries. */
export const FOUNDRY_BATCHES = [4, 8] as const;
/** Pieces a forge makes in a turn, at level 1 and 2, arms and armor together. Six arms are what a large mine gives. */
export const FORGE_MAKES = [6, 10] as const;
/**
 * How a people forges, where it is not like the others: pieces in a turn at level 1 and 2, and how many it gets out of the iron for one.
 * Morivik is pre-Viking. Smiths there twisted and welded strips of little and poor iron into good blades, which took them longer. It
 * digs 2 iron a turn and buys the rest over the sea, so a forge like everybody's was a mistake for it. Slower and thriftier, it is not.
 */
export const SMITH_WAYS: Readonly<Partial<Record<FactionCode, { readonly makes: readonly [number, number]; readonly saves: number }>>> = { cascadia: { makes: [4, 7], saves: 2 } };
/** Bronze that goes into one armor, besides the iron. Each piece takes 1 iron. */
export const ARMOR_TAKES = 1;
/** A forge makes no armor out of the last bronze of a faction whose men need it for their own arms: two units of it, as at the start. */
export const FORGE_LEAVES = 16;
/** One of arms or armor is for so many men, as with bronze (docs/units/costs.md). Armor for a horse that wears it counts the same again. */
export const KIT_MEN = { foot: 10, riders: 5 } as const;
/** Coin for fitting one piece to the men. */
export const KIT_COIN = { arms: 3, armor: 5 } as const;
/**
 * What men are worth with arms, with armor and with both, for 100 without: wherever armies are compared or a battle is settled.
 * `plated`: types that wear KIT_PLATED points of armor anyway. The Sim measured 115, 115 and 132 between equal armies, and 106 and
 * 122 for `plated` ("Arms and armor" in docs/sim-spec.md). Armies out of campaigns that are fewer and better armed than their enemy
 * win less than that says: the battles fit 108, 106 and 120. These are between the two ("Settling" in docs/campaign-spec.md).
 */
export const KIT_WORTH = { plain: { arms: 111, armor: 111, both: 124 }, plated: { arms: 111, armor: 104, both: 115 } } as const;
export const KIT_PLATED = 8;
/** Who has a forge sends for iron, or for finished pieces, while he has fewer than this of what it makes. Two units on foot. So whoever arms nobody soon stops paying. */
export const KIT_AIM = 16;
/** He sends for as much iron as his forges work up in so many turns, less what he has and what his mines bring in that time. */
export const IRON_TURNS = 2;
/** Whether stewards build forges and arm their men. Off only in tests and measurements that are about something else. */
export const STEWARD_SMITHS = { on: true };
/** Finished arms and armor are sold only from what a city has over this: three units on foot. */
export const KIT_KEEPS = 24;

// ---- How a city grows (#352). All first guesses, tried out with tests/campaign/plans/run.ts. See "How a city grows" in docs/campaign-spec.md. ----

/**
 * A region has men enough for its cities to grow when it has so many in a hundred of the most it holds at normal taxes. At low
 * taxes people come of themselves, so fewer will do and some can still be recruited. At high ones a region never holds so many (TAX).
 */
export const GROW_FULL: Readonly<Record<TaxLevel, number>> = { low: 60, normal: 90, high: 90 };
/** So many good turns in a row before a place can grow. */
export const GROW_TURNS = 4;
/** Coin and turns to reach each size. A size that is not named is not reached. No capital on the map is smaller than 3. */
export const GROW: Readonly<Record<'capital' | 'town', Readonly<Partial<Record<SettlementSize, readonly [coin: number, turns: number]>>>>> = {
  capital: { 2: [300, 3], 3: [500, 4], 4: [800, 4], 5: [2500, 6] }, town: { 2: [150, 3], 3: [300, 4] },
};

// ---- Stewards, who run the factions nobody plays. All first guesses. ----

/** A steward's fleet goes for a player's when it has at least this much of its worth, in a hundred. Armies go by STEWARD_EVEN. */
export const STEWARD_ODDS_PERCENT = 80;
/** It goes for an army in its land that is at most this many turns of marching away. */
export const STEWARD_TURNS = 3;
/** An enemy army within this many hexes of a capital is a threat to it. The same distance as SIGHT_ARMY: about half a summer's march. */
export const STEWARD_WATCH = 12;
/** Men who fled into a capital come out as an army again when there are at least this many of them more than its starting garrison. */
export const STEWARD_SALLY = 200;

/**
 * How strong the stewards play (#326, #342): the one place to turn them up or down. In a hundred turns outside winter without a
 * war aim a faction chooses one in `looks`. It wants places within `turns` turns of marching, and sets out when it wins at least
 * `sure` battles in a hundred by the rule that settles them. All first guesses, measured over ten years, see "Wars between the others" in the spec.
 */
export const WARLIKE = { quiet: { looks: 12, sure: 95, turns: 2 }, middle: { looks: 50, sure: 90, turns: 3 }, fierce: { looks: 70, sure: 75, turns: 3 } } as const;
export const STEWARD_WAR: { looks: number; sure: number; turns: number } = { ...WARLIKE.middle };
/** First guess. Nobody wants a place of a faction with less than this of the regions it began with, in a hundred, unless it was his own. */
export const STEWARD_SPARES = 60;

// ---- How a campaign ends (#344) ----

/** Eric, Dec 26. `regions`: of the 54, with his seat and another faction out. `withGoal`: with the place of his faction's own goal and his seat, and nobody has to be out. */
export const WIN = { regions: 27, withGoal: 14 } as const;

// ---- War aims (#342). All first guesses unless a line says otherwise. ----

/** An aim is given up after this many turns: two and a half years. */
export const AIM_TURNS = 10;
/** With a smaller chance than this, in a hundred, for all the men he could bring together, a place is hopeless. It is low because more men are raised while they gather. */
export const AIM_HOPE = 40;
/**
 * What a place is worth besides what it pays, in coin a turn. `region`: a capital brings its region, which pays about as much again
 * and will count for winning (Eric, Dec 25, #344). `harbor`: by its shelter. `goal`: the faction's own goal, about three good regions.
 * In a hundred: `own` for what was his from the start, `seat` for his own seat.
 */
export const AIM_WORTH = { region: 100, harbor: { great: 60, good: 30, poor: 10 }, goal: 400, own: 200, seat: 600 } as const;
/** Distance counts as if every place were this many turns farther, or the next village would always win. */
export const AIM_AWAY = 2;
/** Places worth at least so much of the best, in a hundred, are left to the lot. */
export const AIM_CLOSE = 75;
/** An enemy army within this many hexes of a seat could be there next turn. About a summer's march on fair ground. */
export const AIM_GUARD = 24;
/** While he has an aim, or more coin than STEWARD_COIN.plenty, the grain he buys may cost this share of the coin that comes in, in a hundred, instead of STEWARD_FEED_PERCENT. Without it Almadena, which buys most of its bread, sat on 6,000 coin and could not make good its losses. */
export const AIM_FEED_PERCENT = 75;

/** First guess: a little better than even. Against anybody's men he goes by the odds of the rule that settles the battle, garrison, wall and stand counted, and wants to win so many in a hundred. */
export const STEWARD_EVEN = 55;

/** With less coin than `short` he raises taxes, with more than `plenty` he lowers them. */
export const STEWARD_COIN = { short: 600, plenty: 2500 } as const;
/** He raises men as long as the grain he has to buy for all of them costs at most this share of the coin that comes in, in a hundred. */
export const STEWARD_FEED_PERCENT = 40;

// ---- The tin road (#257). What bronze a unit takes is in src/data/units.ts, what a road costs in data/hex/movement-10mi.json. All first guesses. ----

/** What a mine gives in a turn. Large to small is 3 to 1, as src/shared/hexmap.ts weighs them. */
export const MINE_METAL = { copper: { major: 6, minor: 2 }, tin: { major: 3, minor: 1 }, iron: { major: 6, minor: 2 } } as const;
/** Bronze is made in batches of so much. Real bronze has nearer nine parts of copper to one of tin. With three, a load of tin is still worth a raid and copper is not nine times the freight. */
export const BATCH = { copper: 3, tin: 1, bronze: 4 } as const;
/** The most of each metal one capital or town keeps. Over that its mines stand still. */
export const STORE_MOST = 40;
/** Bronze in the seat of each faction that fields units armed with it, at the start. Two units. */
export const START_BRONZE = 16;
/** So many turns of metal lie at every mine at the start, so that the first caravan can go at once. */
export const START_MINED = 3;
/** A faction sends for metal while it has less bronze than this, counted with what its metal will make and what is on the road. Three units, so a cut road hurts only when those are lost. */
export const BRONZE_AIM = 28;
/** Batches in one caravan, at least and at most. Each faction sends for one caravan a turn for its foundries, and one for its forges. */
export const LOAD = [2, 4] as const;
/** A faction that needs bronze itself sells from its large mines only, and keeps so many batches back there. So the small tin mine at Vegas does not feed Tallas when the road from Almadena's heart is cut. */
export const SELL_KEEPS = 2;
/** Between two who are at war only smugglers carry metal (Eric, Dec 26, #378: "at a much reduced rate"): at most so many batches every so many turns, at so many hundredths of the price.
 *  Measured over 24 turns with a buyer who always wants more: 10 batches in a war, 36 in peace. Five turns, so that they do not always go in the same season. */
export const SMUGGLERS = { turns: 5, load: LOAD[0], price: 150 } as const;
/** Coin for the metal of one batch, before the freight. The seller gets it when the caravan is there. */
export const BATCH_COIN = 12;
/** What caravans are sent for (#359): how much is one batch, and the coin for it before the freight. Iron costs what copper does. Arms cost twice their iron, and armor its iron and bronze and as much again. */
export const WARES: Readonly<Record<Exclude<Good, 'bronze'>, { readonly batch: number; readonly coin: number }>> = {
  copper: { batch: BATCH.copper, coin: BATCH_COIN }, tin: { batch: BATCH.tin, coin: BATCH_COIN }, iron: { batch: 3, coin: BATCH_COIN }, arms: { batch: 4, coin: 32 }, armor: { batch: 4, coin: 56 },
};
/** Bronze on top of BRONZE_AIM, or alone, that a faction sends for while its forge makes armor and has little of it. */
export const ARMOR_BRONZE = 16;
/** So much of the movement file's land freight, times what the road costs to march, is 1 coin for each metal carried. */
export const FREIGHT_PER_COIN = 100;
/** Nobody sends for metal when it would leave him with less coin than this. So bread and wages come first. */
export const METAL_RESERVE = 300;
/**
 * Metal by ship (#316). `pace` is that of the slowest warships (SEA_PACE at speed 4), so a trade ship too crosses the map
 * in two seasons (Eric, Dec 24). `hull` is what a winter storm meets, the middle of the warships: about 1 in 10 of those it
 * strikes sink. First guesses. What the freight costs is no guess: `supply` in data/hex/movement-10mi.json has 1 by sea, 10 up
 * a river and 5 down beside 52 by land, and `board` what it takes to load and unload in a harbor.
 */
export const TRADE_SHIP = { pace: 40, hull: 5 } as const;
/** What a road is called when it goes through a region, the first that fits. Eric's names (Dec 22). They are only names: the way itself comes from the map. */
export const ROAD_NAMES: readonly (readonly [string, string])[] = [['vegas', 'the Mojave road'], ['inyo', 'the Owens road']];

// ---- Ships (#316). What each type costs and does is in ships.ts. All first guesses, except what a voyage costs: that is in data/hex/movement-10mi.json. ----

/**
 * The mouths that decide who passes (Eric, Dec 22; "The tin road" in ROADMAP.md). `gate` and `inside` are harbors of the
 * movement file: whoever holds the first decides, and the water behind it is the part that holds the second.
 */
export const PASSAGES = [
  { id: 'columbia', name: 'the mouth of the Columbia', gate: 'columbia-mouth', inside: 'multnomah' },
  { id: 'golden-gate', name: 'the Golden Gate', gate: 'san-francisco-bay', inside: 'carquinez' },
] as const;
/** ERIC'S QUESTION, switched off: should the summer wind slow ships that sail north? When on, a step north at sea in summer costs `percent` in a hundred. Not on rivers or in sheltered water. */
export const SUMMER_WIND = { on: false, percent: 150 } as const;
/** Ships a harbor builds at a time, by its natural shelter. */
export const YARD_SLOTS = { great: 3, good: 2, poor: 1 } as const;
/**
 * Founding a town (Eric, Dec 25; #316). First guesses, all of them: the coin, the fewest and the most settlers, the turns until
 * it stands, its size, and how much in a hundred of what the region's land gives goes to it from the capital's part.
 */
export const FOUND = { coin: 400, men: [60, 160], turns: 4, size: 1, share: 15 } as const;
/** What a ship in a harbor of its own gets back at the start of a turn, in a hundred of its hull. Free. */
export const REFIT = 50;
/**
 * The pace of a voyage at sea, in a hundred of what the movement file sets, from a squadron's speed: 40 at speed 4, 60
 * at speed 8. So the coast from end to end takes every fleet two seasons (Eric, Dec 24).
 */
export const SEA_PACE = { base: 20, each: 5 } as const;
/** On a river the same ships make so much of their pace at sea, in a hundred. Eric's two seasons are about the coast, so rivers stay as they were. */
export const RIVER_PACE = 200;
/**
 * Winter at sea (Eric, Dec 24). `percent` is the chance of a storm in a hundred for a whole winter turn out on open or
 * coastal water, and less in step with the time. A storm takes `least` to `most` in a hundred off a squadron with hull
 * 5: lighter ships suffer more and sturdy ones less (weather.ts). First guesses.
 */
export const STORM = { percent: 60, least: 10, most: 110 } as const;
/** A sea battle is a draw after so many rounds. With 20, one of four between 4 Sunbeaks and 8 Fin Boats ended so, and none that was fought. */
export const SEA_ROUNDS = 30;
/**
 * How a sea battle that is settled goes, fitted to battles fought in src/naval with the computer on both sides (#379,
 * docs/campaign-spec.md, "Settling at sea: the measured battles"). Of a hundred strokes `lands` reach the enemy, and `quick` more for
 * each point of speed over his. With every other squadron of the own side, up to 8 in all, a point of speed counts `swarm` hundredths
 * more: many fast boats get around an enemy. A stroke that lands takes `ram` times ram over hull off his hull, in a hundred. After the
 * first round it also takes `board`, in a hundred, times the third power of its own marines over the enemy's off his men. Hull and men
 * are counted apart: without a hull a squadron sinks, without men it is taken. The first round is the charge: later a ram has only
 * `later` in a hundred of its weight. `worn` in a hundred of a ram is as weak as the hull it comes from is worn. The marines of a worn
 * ship are whole when the battle begins.
 */
export const SEA_STROKE = { lands: 37, quick: 5, swarm: 27, ram: 75, later: 22, board: 49, worn: 72 } as const;
/**
 * A squadron that holds out better in a sea battle than its ratings say, as the battle has it (src/naval/ships.ts): `hull` against rams, and
 * `held`, for its marines when it is boarded. On the high deck of a Sunbeak only 55 in 100 of the boarders can fight at once, so its 8 hold
 * like 14 (Eric, Dec 28: stronger at the same price). Storms go by the rating of the hull.
 */
export const SEA_OWN: Readonly<Record<string, { readonly hull: number; readonly held: number }>> = { sunbeak: { hull: 16, held: 14 } };
/** Luck of each stroke, at least and at most, in a hundred. Fitted with it. */
export const SEA_LUCK = [5, 155] as const;
/** A fleet that is attacked by a slower one and is worth less than this of it, in a hundred, slips away, unless it lies in a harbor of its own. */
export const SEA_SLIP_PERCENT = 100;
/** A side breaks off when it has less than this left of what it came with, in a hundred, and less than the other. Fitted with SEA_STROKE. */
export const SEA_BREAK = 38;
/** What a squadron that was taken has left of its hull at most, in a hundred: a wreck that a harbor of its new owner mends in two turns. That it holds for a played battle too (#379) is an assumption of the Lead's, for Eric to judge. */
export const PRIZE_HULL = 30;
/** How many ships a squadron is drawn as in a sea battle that is played (#379). What is left of it is the hulls of the ships it still has, divided by this. An assumption of the Lead's, for Eric to judge. */
export const SQUADRON_SHIPS = 3;
/**
 * After a played sea battle the winner keeps a beaten squadron when he holds at least this share of its ships, 2 of 3, boarded or
 * stuck, and he gets back his own (Eric, Dec 27). Assumptions of the Lead's, for Eric to judge: the third ship of a squadron he
 * keeps is lost if it escaped, and after a draw nobody keeps anything.
 */
export const PRIZE_SHIPS = [2, 3] as const;
/** So many battles with other dice tell the odds of settling a sea battle. A first guess: right to about 5 in a hundred, and quick with 20 squadrons on each side. */
export const SEA_ODDS_RUNS = 100;
/** A fleet's size in words, never a number: fewer ships than this, and what the player reads. */
export const FLEET_SIZES: readonly (readonly [number, string])[] = [[3, 'a ship or two'], [6, 'a few ships'], [12, 'a strong fleet'], [Infinity, 'a great fleet']];
/** A steward builds warships only while the player has some, up to the same worth in coin and never more than this. */
export const STEWARD_FLEET = 3000;
/** He goes for a player's fleet that is this near one of his harbors, in hexes, and that he can beat by STEWARD_ODDS_PERCENT. */
export const STEWARD_SEA_WATCH = 12;

/**
 * A small army that stood near the player's capital in campaigns started before Dec 24, 2026, for him to chase.
 * New campaigns have none (Eric, Dec 24). In a saved one a steward still leaves an army whose name ends so where it is.
 */
export const SCOUTS_NAME = 'scouting party';

// ---- Where units stand when a battle opens, metres. Read off ARMIES in src/data/units.ts, which Eric has played. ----

/** From the middle of the field to the first row (the skirmishers). */
export const FRONT = 80;
/** From one row to the next: skirmishers, foot, archers, general. */
export const ROW_STEP = 30;
/** A worn unit stands no narrower than this many men, or all it has. The Sim's MIN_FILES (src/sim/battle.ts). */
export const NARROWEST = 4;
/** Open ground between two units in a row (52 m between Legions 23 m wide). */
export const UNIT_GAP = 28;
/** The horse on the wings stands this much behind the first line of foot. */
export const WING_BACK = 10;
/** Widest row of foot, so that two units of horse fit outside it on each side. First guess: seven Legions. */
export const ROW_WIDTH = 340;
/** Most units of horse on one wing. The rest wait in rows behind the archers. First guess. */
export const WING_UNITS = 2;
// ---- The wall of a city (#301; Eric, Dec 23: cities get "one narrow gate"). First guesses, from the Sim's measurements in docs/sim-spec.md. ----
/**
 * The eastern half of the wall round a defended capital or town, corner by corner, metres east and north of the
 * middle of the field. The western half is its mirror image. It starts at the gate, 30 m wide in all, 14 m in front
 * of the first row, and ends on the northern edge of the field (HALF in src/sim/battle.ts), which closes it.
 */
export const CITY_WALL: readonly (readonly [number, number])[] = [[15, 66], [130, 66], [200, 136], [200, 320]];
/** Widest row inside it, so that every row has the straight front of the wall before it. */
export const CITY_ROW = 240;
/** Nobody stands farther out than this. The battle keeps its orders inside 290 m (src/sim/battle.ts). */
export const FIELD_EDGE = 290;

/**
 * Treaties (#378), first guesses. Turns a truce can be for, at least and at most, and up to which length nobody minds. A war
 * is `fresh` for so many turns, and tires after `long`. A broken word is remembered for three years (Eric). Whoever has
 * `stronger` in a hundred of the other's strength counts as stronger. Two stewards without a war aim against each other end a war after `ends` turns.
 * So many regions before he wins (`near`) nobody makes a new truce with the player, and the others turn on him together.
 * Coin: a quarter of what a faction takes in each turn, or `unit` at least, moves it by one, and `bought` is the most coin can do.
 * When passage ends, ships inside have `leave` turns to get out. Their envoys wait `waits` turns for an answer, and come again after
 * `again` turns at the soonest. In a turn one is sent with a chance of `sends` in a hundred, with no more than `purse` percent of their coin.
 */
export const TREATY = { least: 4, most: 20, usual: 8, fresh: 3, long: 8, remembers: 12, stronger: 130, ends: 8, near: 5, unit: 150, bought: 12, leave: 2, waits: 3, again: 12, purse: 25, sends: 40 } as const;

/**
 * The throne in a treaty (Eric, Dec 31, #427). What it weighs for an heir to give it up, beside all that weighs for a truce, and what moves that: the
 * player is so many times as strong (in a hundred), or the seat is lost. What it is worth to be given it. How long an ally is asked for one city, how near
 * to it an army has to come, and what it costs the player to stay away. `sure`: the generals of an ally set out for the city he named when they win so many battles in a hundred. `goaded`: what those think of the player on whom he has set an ally while he had no war with them himself. First guesses, measured with tests/campaign/story/throne.ts.
 */
export const THRONE = { gives: -14, strong: 200, leans: 5, seatless: 5, gets: 10, waits: 8, near: 2, slight: -2, asks: 200, sure: 70, goaded: -4 } as const;

/**
 * What the other heirs hold against the player (#420; docs/campaign-spec.md, "Grudges"). First guesses, all of them. `start`: what Yuba left, with Livara
 * in it and between the two brothers. What each thing he does adds or takes away: a battle won against the heir in person, or only against men of theirs, a
 * place taken, a promise or a word broken, and below, letting them go, a free way home for their army, joining him, a promise kept and a truce that
 * ran to its end. It stays between `least` and `most`. `tones`: the highest number at which they still write so; above `cold` they are silent.
 * `leans`: what each tone weighs in a treaty. Three weights and no more, because with the number in it the player could work it out.
 */
export const GRUDGE = {
  start: { livara: 2, brothers: 4 }, beaten: 3, skirmish: 1, sacked: { seat: 4, city: 2, town: 1, backer: 1 }, broken: 6, spared: -3, home: -1, joined: -2, kept: -6, truce: -2, least: -4, most: 18,
  tones: { warm: 0, plain: 7, cold: 11 }, leans: { warm: 2, cold: -3, silent: -8 },
} as const;
/** Speaking to an heir he has beaten (#420): for so many turns, that one included, and what the promise and the lost battle weigh beside all that weighs in a treaty. First guesses. */
export const PARLEY = { turns: 2, vow: 12, beaten: 3 } as const;
/** A promise on the field (#420): so many turns to keep it once it can be kept, and after how many the heir reminds him while it cannot. First guesses. */
export const PROMISE = { turns: 8, reminds: 4 } as const;
/** An heir is the leader with so many regions more than the next one, allies counted. What that weighs for two others who are both at war with him, and in how many turns of a hundred the two the computer leads settle on a truce. First guesses. */
export const SIBLINGS = { ahead: 2, foe: 3, sends: 40 } as const;
/** Letters of one heir that a campaign keeps. A line takes about 90 bytes. */
export const LETTERS_MOST = 12;

/** What it weighs for a side to show the player what it sees (Eric, Dec 31, #427), beside one more for every year: as it is, and with an enemy in common. First guesses. */
export const INTEL = { costs: 4, foe: 2 } as const;

/** Lines of news a campaign keeps (#382), about 130 turns of them. A line takes about 145 bytes, so a full log has 290 KB. The largest save without one has 183, and a save may have 512. */
export const LOG_MOST = 2000;

// ---- Paved roads (#306; Eric, Dec 21: "dirt to paved"). First guesses. What a paved road costs to march is in data/hex/movement-10mi.json. ----

/**
 * Coin for each mile, a turn of work for so many miles, and at least so many turns. Of the 98 roads the shortest is then 132 coin,
 * the middle one 351, as much as a market, and the longest inside one people's land 972. All of Morivik's own roads are 5,010 coin,
 * a main army and a half. So nobody paves everything, and the road to the front stands beside a building or half a dozen units.
 */
export const PAVE = { coin: 3, miles: 100, least: 2 } as const;
/** Whether stewards pave. They do it only when STEWARD_COIN.plenty and their bread are left after the price. Off only in tests and measurements. */
export const STEWARD_PAVES = { on: true };

// ---- Sieges (#373; Eric, Dec 26: "Gate, test hole ... sappers too", and a season before the city to build). ----

/** The strength of a capital's gate, as src/shared/battle.ts gives it. No town has a gate that can be shut. Turns before the city until each engine stands: a season, as Eric picked it, for both. */
export const SIEGE = { gate: 600, turns: { ram: 1, roof: 1 }, /** Of a hundred men inside, so many are lost each season an enemy is camped before the city. */ hunger: 10 } as const;
/**
 * A battle at a shut gate, by what the attacker breaks in with: what the defenders are worth for 100 on the open field, beside
 * SETTLE_HOLDS, and what the winner pays, beside SETTLE_PRICE. Measured in 85 battles each way, where the same battles at an open
 * gate gave its 116 again (tests/campaign/settling/sieges.ts; "Settling: a shut gate" in the spec). On the battle AI as
 * it ships 60 battles each way gave 131, 147 and 149, within the error of 10. To be measured again when it changes. All else is as at any gate.
 */
export const SETTLE_SHUT: Readonly<Record<'ram' | 'roof' | 'axes', { readonly holds: number; readonly price: readonly [Pair, Pair] }>> = {
  ram: { holds: 133, price: [[42, 92], [15, 53]] }, roof: { holds: 152, price: [[55, 108], [15, 42]] }, axes: { holds: 154, price: [[57, 99], [7, 39]] },
};

/**
 * Who holds a narrow pass, in metres from the middle of the field (#229): the first foot in the gap, the step to the next and how many stand in it, how far
 * to the side the ledges are and where on them the missile troops stand, the nearest to the enemy last. Everybody else waits `behind`.
 */
export const PASS_POSTS = { gap: 168, step: 14, foot: 4, side: 40, ledges: [132, 150, 114, 96], behind: 240 } as const;
/** On a ledge lie this many times the usual arrows and javelins, as in the battle Eric played (#410). With the usual ones they run out just when the attackers are stuck. */
export const PASS_SUPPLY = 4;
