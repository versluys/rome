// The fog of war: what the player sees of the other factions' armies. Nobody but the player lives in it: the
// other factions' stewards know where everybody is until Phase 5.
import type { CampaignState, CampaignUnit, SideId, Sighting } from '../shared/campaign';
import { menOf } from './armies';
import { between, type Land, type Spot } from './land';
import { stanceOf } from './peace';
import { SIGHT_ARMY, SIGHT_FULL, SIGHT_LAND, SIZES } from './rules';

type Detail = Sighting['detail'];

/** The size of an army in words. Never a number. */
export const sizeOf = (a: { readonly units: readonly CampaignUnit[] }): string => { const n = menOf(a); return SIZES.find(([under]) => n < under)![1]; };

/** The player, and whoever has promised to show him what it sees (#427). */
export const sharers = (s: CampaignState): ReadonlySet<SideId> => new Set([s.player, ...(s.pacts ?? []).filter(p => p.intel && p.to === s.player && p.until >= s.turn && stanceOf(s, p.by, p.to) !== 'war').map(p => p.by)]);

/** Where his own armies stand and his fleets lie, and those of whoever shares with him. `moved` puts one of the armies in another hex. */
export const posts = (s: CampaignState, moved?: { readonly army: number; readonly hex: string }): string[] => { const who = sharers(s); return s.armies.filter(a => who.has(a.faction)).map(a => (a.id === moved?.army ? moved.hex : a.hex)).concat((s.fleets ?? []).filter(f => who.has(f.faction)).map(f => f.hex)); };

/** Where the player looks from: the hexes in `from`, his land, by the places of its regions in `l.regionIds`, and the towns he holds in the land of others. */
export interface Look { readonly from: readonly Spot[]; readonly land: readonly boolean[]; readonly towns: readonly Spot[] }
export const lookFrom = (l: Land, s: CampaignState, from: readonly string[]): Look => {
  const who = sharers(s), his = (f: SideId | undefined): boolean => !!f && who.has(f);
  return { from: from.map(l.spot), land: l.regionIds.map(r => his(s.regions[r])), towns: l.places.filter(p => p.kind === 'town' && his(s.towns[p.key]) && !his(s.regions[p.region])).map(p => l.spot(p.hex)) };
};

/**
 * The one rule of the fog: what the player would make out of an army standing in a hex, or null when he would
 * not see it. `sight` asks it for armies, `ground` for every hex of the map, so it has to be quick.
 */
export function made(look: Look, at: Spot): Detail | null {
  const { from, land, towns } = look;
  let near = SIGHT_ARMY + 1;
  for (let i = 0; i < from.length; i++) {
    if (Math.abs(from[i]!.r - at.r) > SIGHT_ARMY) continue; // the rows alone are too far apart
    const d = between(from[i]!, at);
    if (d < near) near = d;
  }
  if (near <= SIGHT_FULL) return 'full';
  if (near <= SIGHT_ARMY) return 'rough';
  for (let i = 0; i < at.near.length; i++) if (land[at.near[i]!]) return 'rough';
  for (let i = 0; i < towns.length; i++) if (between(towns[i]!, at) <= SIGHT_LAND) return 'rough';
  return null;
}
export function eyes(l: Land, s: CampaignState, from: readonly string[] = posts(s)): (hex: string) => Detail | null {
  const look = lookFrom(l, s, from);
  return hex => made(look, l.spot(hex));
}

/** The armies in sight, his own included, by id. */
export function sight(l: Land, s: CampaignState): Map<number, Sighting> {
  const see = eyes(l, s), who = sharers(s), out = new Map<number, Sighting>(), b = s.battle;
  for (const a of s.armies) {
    // Armies about to fight have a full look at each other. In a city all who are inside fight.
    const detail = who.has(a.faction) || a.id === b?.attacker || a.id === b?.defender || (b?.place !== undefined && a.hex === b.hex) ? 'full' : see(a.hex);
    if (detail) out.set(a.id, { detail, size: sizeOf(a) });
  }
  return out;
}
