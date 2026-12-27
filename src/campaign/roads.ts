// The roads by themselves, for whatever travels on them.
import type { Land } from './land';
import type { MarchMap } from '../shared/march';

const roads = new WeakMap<object, ReadonlySet<string>>();
const roadHexes = (l: Land): ReadonlySet<string> => { let on = roads.get(l.ground); if (!on) roads.set(l.ground, on = new Set([...l.map.road.keys()].flatMap(k => k.split('|')))); return on; };
/** The march map with nothing in it but roads through regions that are open, and the hexes in `also`, whoever has the region: a harbor of his own stays his there. What a step costs stays the shared rule. */
export const roadMap = (l: Land, open: (region: string) => boolean, shut?: ReadonlyMap<string, unknown>, also: readonly string[] = []): MarchMap =>
  ({ ...l.map, parts: new Map([...roadHexes(l), ...also].flatMap(h => { const p = l.map.parts.get(h); return p && (also.includes(h) || open(l.regionOf.get(h)!)) && !shut?.has(h) ? [[h, p] as const] : []; })) });
