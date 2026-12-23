// What the player knows of the land: the ground in sight now, and all he has ever seen (Eric, Dec 23). It asks
// the same rule as the fog of war (sight.ts), hex by hex. The state keeps the ground he has seen as runs along
// a row, so the same ground is always the same text, in whatever order he found it.
import type { CampaignState, Ground } from '../shared/campaign';
import type { Land } from './land';
import { lookFrom, made, posts } from './sight';

/** Mark the ground of the state's runs. A run may reach over hexes that are not on the map: those stay out. */
function mark(l: Land, runs: readonly string[], seen: Uint8Array): void {
  for (const run of runs) {
    const [r, from, to] = run.split(',').map(Number) as [number, number, number];
    for (let i = l.rows.get(r) ?? l.spots.length; i < l.spots.length && l.spots[i]!.r === r && l.spots[i]!.q <= to; i++) if (l.spots[i]!.q >= from) seen[i] = 1;
  }
}

/** The ground he has ever seen, with all he sees now and saw from the hexes in `walked` added to it. */
export function explore(l: Land, s: CampaignState, walked: Iterable<string> = []): string[] {
  const seen = new Uint8Array(l.spots.length), look = lookFrom(l, s, [...new Set([...posts(s), ...walked])]), runs: string[] = [];
  mark(l, s.explored ?? [], seen);
  l.spots.forEach((x, i) => { if (!seen[i] && made(look, x)) seen[i] = 1; });
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    const a = l.spots[i]!;
    while (seen[i + 1] && l.spots[i + 1]!.r === a.r && l.spots[i + 1]!.q === l.spots[i]!.q + 1) i++;
    runs.push(`${a.r},${a.q},${l.spots[i]!.q}`);
  }
  return runs;
}

/** What he sees and knows, or what he would with one of his armies in another hex. */
export function ground(l: Land, s: CampaignState, moved?: { readonly army: number; readonly hex: string }): Ground {
  const seen = new Uint8Array(l.spots.length), sight = new Set<string>(), known = new Set<string>(), look = lookFrom(l, s, posts(s, moved));
  // An older save has nothing yet, so it starts from where his armies stand.
  mark(l, s.explored ?? (moved ? explore(l, s) : []), seen);
  for (const i of l.capitals) seen[i] = 1;
  for (let i = 0; i < l.spots.length; i++) {
    const x = l.spots[i]!;
    if (made(look, x)) { sight.add(x.id); known.add(x.id); } else if (seen[i]) known.add(x.id);
  }
  return { sight, known };
}
