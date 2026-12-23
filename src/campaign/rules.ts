// Every number and stand-in the campaign's rules use, each with where it comes from. The march's numbers
// (allowance, costs, snow loss) are not here: they come from data/hex/movement-10mi.json.
import type { FactionCode } from '../shared/hexmap';

/** Of the men who fled the field, how many in a hundred come back to the army. First guess. */
export const FLED_BACK_PERCENT = 50;

/** The unit that leads every starting army. The leaders in Notion are drafts Eric has not approved, so no names. */
export const GENERAL_NAME = 'General';

// ---- Uneven armies (Eric, Dec 23: "Small means the difference between the two armies.") ----

/** This many times the other's men is far bigger. A far bigger attacker makes the defender flee, a far smaller one may not attack. First guess. */
export const FAR_BIGGER = 3;
/** How far a far smaller army slips away, in hexes (Eric, Dec 23: "Slips but farther. 8-10 hexes"). */
export const SLIP_LEAST = 8, SLIP_MOST = 10;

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

// ---- STAND-IN ROSTERS, until Talassa and Almadena have their own (#256) ----
// Which list in ARMIES (src/data/units.ts) a faction starts with: 0 River Republic, 1 Highland Clans.
// Aquilar and Morivik have their own. Talassa borrows the Republic's and Almadena the Clans', because then
// only one pair of neighbours (Aquilar and Talassa) fights with the same units. When #256 is built, only
// this table changes.
export const START_LIST: Readonly<Record<FactionCode, { readonly list: 0 | 1; readonly borrowed?: true }>> = {
  valley: { list: 0 },
  cascadia: { list: 1 },
  basin: { list: 0, borrowed: true },
  southland: { list: 1, borrowed: true },
};

// ---- STAND-IN SCOUTS, until recruiting in spiral 2 (#286; Eric, Dec 23: "Put a nominal army on the field"). ----
// One small army of another faction near the player's capital, so that he can see a chase at once. To take it
// out, delete this block, the block with the same name in start.ts and tests/campaign/scouts.test.ts.
/** Whose scouts he finds. Morivik's (Eric), or Aquilar's when he plays Morivik. Both have their own list. */
export const SCOUTS_OF: Readonly<Record<FactionCode, FactionCode>> = { valley: 'cascadia', basin: 'cascadia', southland: 'cascadia', cascadia: 'valley' };
/** One unit of each of these, the first in their list: 148 men of Morivik or 140 of Aquilar. A third of the smallest army is 192. */
export const SCOUT_UNITS = ['cav', 'skirm', 'archer'] as const;
/** This many hexes from his capital: he sees its banner there, but cannot count it from where he stands. First guess. */
export const SCOUTS_OUT = 6;
/** At least this share of the hexes within SLIP_MOST of it, in a hundred, is ground an army can stand on, so that it has somewhere to go. First guess. */
export const SCOUTS_ROOM_PERCENT = 50;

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
/** Nobody stands farther out than this. The battle keeps its orders inside 290 m (src/sim/battle.ts). */
export const FIELD_EDGE = 290;
