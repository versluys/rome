// The fog of war: what the player sees of the other factions' armies. Nobody but the player lives in it: the
// other factions' stewards know where everybody is until Phase 5.
import type { CampaignArmy, CampaignState, Sighting } from '../shared/campaign';
import { enemies, menOf } from './armies';
import { between, type Land, type Spot } from './land';
import { SIGHT_ARMY, SIGHT_FULL, SIZES } from './rules';

type Detail = Sighting['detail'];

/** The size of an army in words. Never a number. */
export const sizeOf = (a: CampaignArmy): string => { const n = menOf(a); return SIZES.find(([under]) => n < under)![1]; };

/** Where his own armies stand. `moved` puts one of them in another hex. */
export const posts = (s: CampaignState, moved?: { readonly army: number; readonly hex: string }): string[] => s.armies.filter(a => a.faction === s.player).map(a => (a.id === moved?.army ? moved.hex : a.hex));

/** Where the player looks from: the hexes in `from`, and his land, by the places of its regions in `l.regionIds`. */
export interface Look { readonly from: readonly Spot[]; readonly land: readonly boolean[] }
export const lookFrom = (l: Land, s: CampaignState, from: readonly string[]): Look => ({ from: from.map(l.spot), land: l.regionIds.map(r => s.regions[r] === s.player) });

/**
 * The one rule of the fog: what the player would make out of an army standing in a hex, or null when he would
 * not see it. `sight` asks it for armies, `ground` for every hex of the map, so it has to be quick.
 */
export function made(look: Look, at: Spot): Detail | null {
  const { from, land } = look;
  let near = SIGHT_ARMY + 1;
  for (let i = 0; i < from.length; i++) {
    if (Math.abs(from[i]!.r - at.r) > SIGHT_ARMY) continue; // the rows alone are too far apart
    const d = between(from[i]!, at);
    if (d < near) near = d;
  }
  if (near <= SIGHT_FULL) return 'full';
  if (near <= SIGHT_ARMY) return 'rough';
  for (let i = 0; i < at.near.length; i++) if (land[at.near[i]!]) return 'rough';
  return null;
}
export function eyes(l: Land, s: CampaignState, from: readonly string[] = posts(s)): (hex: string) => Detail | null {
  const look = lookFrom(l, s, from);
  return hex => made(look, l.spot(hex));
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
