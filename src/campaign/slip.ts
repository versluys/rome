// An army attacked by one far bigger slips away instead of fighting (Eric, Dec 23): 8 to 10 hexes, over ground it could march,
// toward its own land. It is never destroyed by being caught.
import type { CampaignArmy, CampaignState } from '../shared/campaign';
import { neighbours, stepCost } from '../shared/march';
import { enemies, whoMarches, withArmy } from './armies';
import { apart, type Land } from './land';
import type { News } from './news';
import { SLIP_LEAST, SLIP_MOST } from './rules';
import { knownFoes } from './sight';

/** The best way out round the hexes in `held`, from its own hex to the one where it ends. Null when it cannot leave. */
function wayOut(l: Land, s: CampaignState, d: CampaignArmy, held: ReadonlySet<string>): string[] | null {
  const who = whoMarches(s, d), back = new Map([[d.hex, '']]);
  let edge = [d.hex];
  for (let step = 0; step < SLIP_MOST; step++) {
    const next: string[] = [];
    for (const a of edge) for (const b of neighbours(a)) if (!back.has(b) && !held.has(b) && Number.isFinite(stepCost(l.map, a, b, who))) { back.set(b, a); next.push(b); }
    edge = next;
  }
  // It ends in a hex where no army stands at all, of its own faction either.
  const taken = new Set(s.armies.map(a => a.hex)), foes = [...held];
  const home = [...l.regionOf].filter(([, r]) => s.regions[r] === d.faction).map(([h]) => h);
  const spots = [...back.keys()].filter(h => !taken.has(h)).map(h => ({ h, far: apart(d.hex, h), own: s.regions[l.regionOf.get(h)!] === d.faction }));
  // Far enough first, or as far as it goes, and not beside another enemy if it can help it. Of those, the
  // nearest to its own land; then the farthest from any enemy.
  const least = Math.min(SLIP_LEAST, spots.reduce((m, x) => Math.max(m, x.far), 0)), enough = spots.filter(x => x.far >= least), clear = enough.filter(x => foes.every(h => apart(h, x.h) > 1)), far = clear.length ? clear : enough, any = far.some(x => x.own);
  const rank = far.filter(x => x.own || !any).map(x => ({ h: x.h, home: any ? 0 : home.reduce((m, h) => Math.min(m, apart(h, x.h)), Infinity), safe: foes.reduce((m, h) => Math.min(m, apart(h, x.h)), Infinity) }));
  if (!rank.length) return null;
  const best = rank.reduce((x, y) => (y.home < x.home || (y.home === x.home && (y.safe > x.safe || (y.safe === x.safe && y.h < x.h))) ? y : x));
  const path = [best.h];
  while (path[0] !== d.hex) path.unshift(back.get(path[0]!)!);
  return path;
}

/**
 * The army slips away from the attacker `by`, who stands in the hex `from`, or null when it is shut in. It loses
 * its goal and keeps what it has left of its march: otherwise an enemy who caught it every turn would hold
 * it for ever.
 */
export function slip(l: Land, s: CampaignState, d: CampaignArmy, from: string, by: CampaignArmy, news: News): CampaignState | null {
  // It picks its way by the enemies its side knows of. When that way runs into one it did not, it tries again.
  const held = new Set(knownFoes(l, s, d).map(a => a.hex)), foes = new Set(s.armies.filter(a => enemies(a.faction, d.faction)).map(a => a.hex));
  for (;;) {
    // With no other way it gets past the attacker himself. Otherwise the end of a valley would be a place where nobody could touch it.
    const path = wayOut(l, s, d, held) ?? wayOut(l, s, d, new Set([...held].filter(h => h !== from)));
    if (!path) return null;
    const met = path.find(h => h !== from && foes.has(h) && !held.has(h));
    if (met) { held.add(met); continue; }
    news.slipped(s, d, path, { ...by, hex: from });
    const next = withArmy(s, d.id, { hex: path[path.length - 1]!, goal: null });
    news.look(next);
    return next;
  }
}
