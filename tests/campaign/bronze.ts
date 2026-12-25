// What the tin road needs from the Unit Designer and is not in src/data/units.ts yet (#283, #276, #277): the bronze of
// docs/units/costs.md and roster.md, and an army list for Tallas with its own horse. Only for tests, through vi.mock.
import type * as Units from '../../src/data/units';
import type * as Rules from '../../src/campaign/rules';

/** Cornel Lances 8, Kiln Riders 10 (docs/units/roster.md). */
export const withBronze = (u: typeof Units): typeof Units => {
  const arm = (t: 'cl_lance' | 'al_kiln', bronze: number) => ({ ...u.TYPES[t], cost: { ...u.TYPES[t].cost, bronze } });
  return { ...u, TYPES: { ...u.TYPES, cl_lance: arm('cl_lance', 8), al_kiln: arm('al_kiln', 10) } };
};
const list = [['ta_manes', 'General'], ['skirm', 'Javelins I'], ['skirm', 'Javelins II'], ['ta_hinge', 'Hinge Guards I'], ['ta_hinge', 'Hinge Guards II'], ['ta_hinge', 'Hinge Guards III'], ['ta_levy', 'Hide Shields'], ['cl_lance', 'Lances I'], ['cl_lance', 'Lances II'], ['archer', 'Bowmen I'], ['archer', 'Bowmen II']] as const;
export const withLances = (r: typeof Rules): typeof Rules => ({ ...r, START_LIST: { ...r.START_LIST, basin: { units: list.map(([t, n]) => ({ t, n, x: 0, z: 0 })) } } });
