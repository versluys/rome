// The fog of war: what the player sees of the other factions' armies. Nobody but the player lives in it: the
// other factions' stewards know where everybody is until Phase 5.
import type { CampaignArmy, CampaignState, Sighting } from '../shared/campaign';
import { enemies, menOf } from './armies';
import { apart, type Land } from './land';
import { SIGHT_ARMY, SIGHT_FULL, SIZES } from './rules';

type Detail = Sighting['detail'];

/** The size of an army in words. Never a number. */
export const sizeOf = (a: CampaignArmy): string => { const n = menOf(a); return SIZES.find(([under]) => n < under)![1]; };

/** What the player would make out of an army standing in a hex, or null when he would not see it. */
export function eyes(l: Land, s: CampaignState): (hex: string) => Detail | null {
  const own = s.armies.filter(a => a.faction === s.player).map(a => a.hex);
  return hex => {
    let near = Infinity;
    for (const h of own) near = Math.min(near, apart(h, hex));
    if (near <= SIGHT_FULL) return 'full';
    return near <= SIGHT_ARMY || l.regionsNear(hex).some(r => s.regions[r] === s.player) ? 'rough' : null;
  };
}

/** The armies in sight, his own included, by id. */
export function sight(l: Land, s: CampaignState): Map<number, Sighting> {
  const see = eyes(l, s), out = new Map<number, Sighting>();
  for (const a of s.armies) {
    // Two armies about to fight have a full look at each other.
    const detail = a.faction === s.player || a.id === s.battle?.attacker || a.id === s.battle?.defender ? 'full' : see(a.hex);
    if (detail) out.set(a.id, { detail, size: sizeOf(a) });
  }
  return out;
}

/** The enemies an army's faction knows of. The player knows only the ones he sees, so no answer to him can give another away. */
export function knownFoes(l: Land, s: CampaignState, a: CampaignArmy): CampaignArmy[] {
  const see = a.faction === s.player ? eyes(l, s) : null;
  return s.armies.filter(x => enemies(x.faction, a.faction) && (!see || see(x.hex)));
}
