// The land the campaign is played on, read once from the hex files: the marching map every rule shares
// (src/shared/march.ts), and what places are called.
import type { CampaignWorld } from '../shared/campaign';
import { MARCH_UNIT } from '../shared/campaign';
import { marchHexes, marchMap, type MarchMap } from '../shared/march';

/** "Donner Pass", "White Pass". */
export const passName = (n: string): string => (/Pass$/.test(n) ? n : `${n} Pass`);

export interface Land {
  readonly map: MarchMap;
  /** A full march allowance, in hundredths. */
  readonly full: number;
  /** "Yuba", "Donner Pass", "the Yuba region": after "to" or "toward". */
  place(hex: string): string;
  /** "at Yuba", "on Donner Pass", "in the Yuba region". */
  at(hex: string): string;
  /** Why no army can ever stand in a hex, or null when one can. */
  noGround(hex: string): string | null;
}

export function readLand(w: CampaignWorld): Land {
  const { regions } = w.regions, terrain = new Map(w.terrain.hexes.map(t => [t.id, t])), playable = regions.flatMap(r => r.hexes);
  // Built exactly as the map view builds it (src/render/map/army/index.ts), so both agree on every step.
  const map = marchMap({
    hexes: marchHexes(playable, terrain, new Map(w.movement.hexes.map(h => [h.id, h]))),
    roads: w.roads.roads, rivers: w.rivers, rules: w.movement.rules, straits: w.movement.meta.straits, snow: w.movement.snow,
  });
  const names = new Map<string, readonly [string, string]>(); // hex -> [in or at or on, name]
  for (const r of regions) for (const h of r.hexes) names.set(h, ['in', `the ${r.name} region`]);
  for (const [h, pass] of map.snow) names.set(h, ['on', passName(pass)]);
  for (const t of w.settlements.towns) names.set(t.hex, ['at', t.name]);
  for (const r of regions) names.set(r.hex, ['at', r.name]);
  const known = new Set(w.grid.hexes.map(h => h.id)), inPlay = new Set(playable);
  return {
    map, full: Math.round(w.movement.rules.allowance * MARCH_UNIT),
    place: hex => names.get(hex)?.[1] ?? 'open country',
    at: hex => (names.get(hex) ?? ['in', 'open country']).join(' '),
    noGround(hex) {
      if (map.parts.has(hex)) return null;
      if (inPlay.has(hex)) return terrain.get(hex)?.impassable ? 'That ground is too high for an army to cross.' : 'That is water. Armies march on land.';
      return known.has(hex) ? 'That is open sea or beyond the edge of the land you can play on.' : 'That is off the edge of the map.';
    },
  };
}
