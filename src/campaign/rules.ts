// Every number and stand-in the campaign's rules use, each with where it comes from. The march's numbers
// (allowance, costs, snow loss) are not here: they come from data/hex/movement-10mi.json.
import type { FactionCode } from '../shared/hexmap';

/** Of the men who fled the field, how many in a hundred come back to the army. First guess. */
export const FLED_BACK_PERCENT = 50;

/** The unit that leads every starting army. The leaders in Notion are drafts Eric has not approved, so no names. */
export const GENERAL_NAME = 'General';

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

// ---- Where units stand when a battle opens, metres. Read off ARMIES in src/data/units.ts, which Eric has played. ----

/** From the middle of the field to the first row (the skirmishers). */
export const FRONT = 80;
/** From one row to the next: skirmishers, foot, archers, general. */
export const ROW_STEP = 30;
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
