// The land the campaign is played on, read once from the hex files: the marching map every rule shares
// (src/shared/march.ts), and what places are called.
import type { CampaignWorld } from '../shared/campaign';
import { MARCH_UNIT } from '../shared/campaign';
import { marchHexes, marchMap, neighbours, type MarchMap } from '../shared/march';
import { SIGHT_LAND } from './rules';

/** "Donner Pass", "White Pass". */
export const passName = (n: string): string => (/Pass$/.test(n) ? n : `${n} Pass`);

/** A hex with its id read, and the regions with land in it or within SIGHT_LAND hexes of it, as places in `regionIds`. */
export interface Spot { readonly id: string; readonly q: number; readonly r: number; readonly near: readonly number[] }

/** How many hexes lie from one to the other in a straight line, whatever the ground. */
export function between(a: { readonly q: number; readonly r: number }, b: { readonly q: number; readonly r: number }): number {
  const q = a.q - b.q, r = a.r - b.r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}
const read = (id: string): { q: number; r: number } => { const i = id.indexOf(','); return { q: +id.slice(0, i), r: +id.slice(i + 1) }; };
export const apart = (a: string, b: string): number => between(read(a), read(b));

export interface Land {
  readonly map: MarchMap;
  readonly regionIds: readonly string[];
  /** Every hex of the map, row by row, each row from the smallest q. */
  readonly spots: readonly Spot[];
  /** The place in `spots` where each row starts. */
  readonly rows: ReadonlyMap<number, number>;
  /** A hex, on the map or off it. */
  spot(hex: string): Spot;
  /** The places in `spots` of the hexes the regions' capitals stand in. */
  readonly capitals: readonly number[];
  /** The region each playable hex is in. */
  readonly regionOf: ReadonlyMap<string, string>;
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
  const regionOf = new Map(regions.flatMap(r => r.hexes.map(h => [h, r.id] as const))), near = new Map<string, number[]>();
  regions.forEach((r, i) => {
    const seen = new Set(r.hexes);
    let edge = r.hexes;
    for (let ring = 0; ring < SIGHT_LAND; ring++) edge = edge.flatMap(neighbours).filter(h => !seen.has(h) && !!seen.add(h));
    for (const h of seen) { const at = near.get(h); if (at) at.push(i); else near.set(h, [i]); }
  });
  const known = new Set(w.grid.hexes.map(h => h.id)), inPlay = new Set(playable);
  const spot = (id: string): Spot => ({ id, ...read(id), near: near.get(id) ?? [] }), spots = [...known].map(spot).sort((a, b) => a.r - b.r || a.q - b.q);
  const place = new Map(spots.map((x, i) => [x.id, i])), rows = new Map<number, number>();
  spots.forEach((x, i) => { if (!rows.has(x.r)) rows.set(x.r, i); });
  return {
    regionOf, regionIds: regions.map(r => r.id), spots, rows, spot: hex => { const i = place.get(hex); return i === undefined ? spot(hex) : spots[i]!; },
    capitals: regions.flatMap(r => place.get(r.hex) ?? []),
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
