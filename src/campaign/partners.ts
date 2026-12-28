// Who has his metal from whom (#326). Read off the map once: what each faction mines at the start of every campaign, and
// the roads. So it does not change when a store runs low or a road is cut, and nobody turns on his supplier for a season.
import { FACTIONS } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { reach } from '../shared/march';
import type { Land, Place } from './land';
import { fieldsBronze, METALS, pitsOf, type Metal } from './metal';
import { roadMap } from './roads';

const pairs = new WeakMap<object, ReadonlySet<string>>();
const key = (a: FactionCode, b: FactionCode): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** A faction that arms its men with bronze and lacks one of the two metals has it from the faction whose mines are nearest by road to where it digs the other. */
function read(l: Land): ReadonlySet<string> {
  const out = new Set<string>(), pits = pitsOf(l), at = (f: FactionCode, m: Metal): Place[] => pits.filter(p => p.metal === m && p.capital.home === f).map(p => p.capital);
  for (const f of FACTIONS) if (fieldsBronze(f)) for (const m of METALS) {
    const smiths = at(f, m === 'tin' ? 'copper' : 'tin');
    if (at(f, m).length || !smiths.length) continue;
    const map = roadMap({ ...l, map: l.unpaved }, () => true); // or a road somebody paves would choose the partner anew
    let best: FactionCode | undefined, least = Infinity;
    for (const s of smiths) {
      const cost = reach(map, s.hex, Infinity, { season: 'summer' });
      for (const x of FACTIONS) if (x !== f) for (const p of at(x, m)) { const c = cost.get(p.hex) ?? Infinity; if (c < least) { least = c; best = x; } }
    }
    if (best) out.add(key(f, best));
  }
  return out;
}
/** Whether one of the two factions has its copper or tin from the other. */
export function trades(l: Land, a: FactionCode, b: FactionCode): boolean {
  let all = pairs.get(l.ground);
  if (!all) pairs.set(l.ground, all = read(l));
  return all.has(key(a, b));
}
