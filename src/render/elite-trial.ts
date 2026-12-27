// A battle to try the elites in (#359): `/battle?elite=aquilar,tallas` sets the starting armies of these two factions against
// each other, each with its elite in the place of the unit it stands in for. The player commands the first one, in the south.
// In a campaign the first elite comes after years. Nothing here runs without `elite` in the address.
import { ARMIES, FACTION_LISTS } from '../data/units';
import type { ArmySpec } from '../shared/battle';
import { FACTION_NAMES } from '../shared/campaign';
import { FACTION_IDS } from './style/palettes';
import type { FactionId } from './style';

/** The elite of each faction, and the unit of its starting army that makes room for it, as in the battles it was tuned in. */
export const ELITE: Readonly<Record<FactionId, readonly [elite: string, name: string, instead: string]>> = {
  valley: ['rr_bolts', 'Long Bolts', 'archer'], basin: ['ta_whistle', 'Whistling Bows', 'ta_dust'],
  southland: ['al_sealed', 'Sealed Men', 'al_axe'], cascadia: ['hc_mourned', 'The Mourned', 'hc_torc'],
};
const LIST: Readonly<Record<FactionId, ArmySpec>> = { valley: ARMIES[0], cascadia: ARMIES[1], ...FACTION_LISTS };
const nameOf = (f: FactionId): string => FACTION_NAMES[f];

/** The two factions the address asks for, or null. A name that is missing or unknown becomes the first other faction. */
export function elitesAsked(search: string): readonly [FactionId, FactionId] | null {
  const q = new URLSearchParams(search).get('elite'); if (q === null) return null;
  const [a, b] = q.toLowerCase().split(',').map(n => FACTION_IDS.find(f => nameOf(f).toLowerCase() === n.trim()));
  const me = a ?? FACTION_IDS.find(f => f !== b)!; return [me, b && b !== me ? b : FACTION_IDS.find(f => f !== me)!];
}

/** Both armies, side 0 first. */
export function eliteArmies(who: readonly [FactionId, FactionId]): [ArmySpec, ArmySpec] {
  const army = (f: FactionId, s: 0 | 1): ArmySpec => {
    const { units, captain } = LIST[f], [t, n, instead] = ELITE[f], at = units.findIndex(u => u.t === instead), turn = (units[0]!.z! > 0 ? 1 : 0) === s ? 1 : -1;
    return { name: nameOf(f), captain, units: units.map((u, i) => ({ ...u, ...(i === at && { t, n }), x: u.x! * turn, z: u.z! * turn })) };
  };
  return [army(who[0], 0), army(who[1], 1)];
}
