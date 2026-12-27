// How a steward sees to arms and armor (#359), so that the player's men do not outclass everybody's. Called by treasurer.ts after
// everything else he spends coin on. He keeps one turn of bread and METAL_RESERVE coin: with two turns of bread, as for repairs, Morivik
// had no forge before the seventh year.
//   1. He builds a forge in his seat, or else in the first of his capitals that can draw on an iron mine, then a foundry if he has none, then the second level.
//   2. He arms the units that stand in his cities, the best first: arms before armor.
import type { CampaignState, Goods } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { raises } from './buildings';
import { levelOf, workAt } from './built';
import { typeOf } from './armies';
import { isElite } from './elites';
import { canArm, handOut, kitOf } from './kit';
import type { Land, Place } from './land';
import { drawsOn, lies, mined, PIECES } from './metal';
import { besieged, present } from './recruit';
import { METAL_RESERVE, STEWARD_SMITHS } from './rules';

/** `cities`: his capitals, the ones he cares most for first. `bread`: two turns of the grain he lacks, in coin. `busy`: he has begun a building this turn already. `keep`: what he saves for his elite. */
export function armory(l: Land, start: CampaignState, f: FactionCode, cities: readonly Place[], bread: number, busy: boolean, keep: Goods = {}): CampaignState {
  if (!STEWARD_SMITHS.on) return start;
  let s = start;
  const least = METAL_RESERVE + Math.ceil(bread / 2), top = (b: 'forge' | 'foundry'): number => Math.max(0, ...cities.map(p => { const w = workAt(s, p); return w?.building === b ? w.level : levelOf(s, p, b); }));
  if (!busy) {
    const inside = [...cities.filter(p => p.seat), ...cities.filter(p => !p.seat)]; // an army that comes over the border does not find his smiths first
    const digs = (p: Place): boolean => drawsOn(l, s, p).some(x => mined(l, s, x, 'iron') > 0);
    const next = !top('forge') ? inside.filter(digs).map(p => [p, 'forge', 1] as const) : !top('foundry') ? inside.map(p => [p, 'foundry', 1] as const) : top('forge') < 2 ? cities.filter(p => levelOf(s, p, 'forge') === 1).map(p => [p, 'forge', 2] as const) : [];
    for (const [p, b, level] of next) { const done = raises(l, s, p, b, level, least); if (done) { s = done; break; } }
  }
  for (const p of cities) {
    if (!PIECES.some(x => lies(l, s, p, x)) || besieged(s, p)) continue;
    const units = [...present(s, p)].filter(u => !isElite(u) && PIECES.some(x => !u.kit?.[x])).sort((a, b) => typeOf(b.t).val - typeOf(a.t).val || a.id - b.id);
    for (const u of units) for (const x of PIECES) {
      if (u.kit?.[x] || canArm(l, s, p, kitOf([u], [x])) !== true || lies(l, s, p, x) - (kitOf([u], [x])[x] ?? 0) < (keep[x] ?? 0)) continue;
      const done = handOut(l, s, p, [u], [x]);
      if (done.economy!.treasury[f].coin >= least) s = done;
    }
  }
  return s;
}
