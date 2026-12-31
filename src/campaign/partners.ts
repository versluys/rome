// Who has his metal from whom (#326). Read off the map once: what each faction mines at the start of every campaign, and
// the roads. So it does not change when a store runs low or a road is cut, and nobody turns on his supplier for a season.
import { sidesOf, type CampaignState, type SideId } from '../shared/campaign';
import { reach } from '../shared/march';
import type { Land, Place } from './land';
import { fieldsBronze, METALS, pitsOf, type Metal } from './metal';
import { roadMap } from './roads';
import { startedWith } from './sides';

/** By what never changes in a campaign: the land, and who began where. The key of the last map is who is in the campaign. */
const pairs = new WeakMap<object, WeakMap<object, Map<string, ReadonlySet<string>>>>(), AS_ON_MAP = {};
const key = (a: SideId, b: SideId): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** A faction that arms its men with bronze and lacks one of the two metals has it from the faction whose mines are nearest by road to where it digs the other. */
function read(l: Land, start: CampaignState): ReadonlySet<string> {
  const out = new Set<string>(), pits = pitsOf(l), sides = sidesOf(start), at = (f: SideId, m: Metal): Place[] => pits.filter(p => p.metal === m && startedWith(start, p.capital) === f).map(p => p.capital);
  for (const f of sides) if (fieldsBronze(f)) for (const m of METALS) {
    const smiths = at(f, m === 'tin' ? 'copper' : 'tin');
    if (at(f, m).length || !smiths.length) continue;
    const map = roadMap({ ...l, map: l.unpaved }, () => true); // or a road somebody paves would choose the partner anew
    let best: SideId | undefined, least = Infinity;
    for (const s of smiths) {
      const cost = reach(map, s.hex, Infinity, { season: 'summer' });
      for (const x of sides) if (x !== f) for (const p of at(x, m)) { const c = cost.get(p.hex) ?? Infinity; if (c < least) { least = c; best = x; } }
    }
    if (best) out.add(key(f, best));
  }
  return out;
}
/** Whether one of the two factions has its copper or tin from the other. */
export function trades(l: Land, s: CampaignState, a: SideId, b: SideId): boolean {
  let byStart = pairs.get(l.ground);
  if (!byStart) pairs.set(l.ground, byStart = new WeakMap());
  let bySides = byStart.get(s.began ?? AS_ON_MAP);
  if (!bySides) byStart.set(s.began ?? AS_ON_MAP, bySides = new Map());
  const who = sidesOf(s).join('|');
  let all = bySides.get(who);
  if (!all) bySides.set(who, all = read(l, s));
  return all.has(key(a, b));
}
