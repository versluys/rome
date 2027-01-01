// Whoever loses runs (Eric, Dec 23): an army far smaller than the one that attacks it, a beaten defender and a
// beaten attacker. In land its own faction holds it goes to a capital and joins the garrison. Anywhere else it
// runs 8 to 10 hexes toward its own land.
import type { CampaignArmy, CampaignState } from '../shared/campaign';
import { findPath, neighbours, reach, stepCost, type March } from '../shared/march';
import { goneIn, enemies, inOrder, whoMarches, withArmy, withoutArmy } from './armies';
import { allBlocks, knownBlocks } from './blocks';
import { apart, type Land, type Place } from './land';
import { without } from './marching';
import type { News } from './news';
import { garrisonOf, holderOf, withGarrison, withPlayer } from './places';
import { SLIP_LEAST, SLIP_MOST } from './rules';
import { trample } from './towns';

/**
 * The nearest capital of its own, by the cost of the march and round the hexes in `shut`, that has no enemy army in
 * it or beside it, and the way there. Of equals the one of the region it is in, then the first of the regions.
 */
export function shelter(l: Land, s: CampaignState, a: CampaignArmy, shut: ReadonlySet<string>): { place: Place; path: string[] } | null {
  const who: March = whoMarches(s, a), foes = new Set(s.armies.filter(x => enemies(x.faction, a.faction)).map(x => x.hex)), here = l.regionOf.get(a.hex);
  const open = l.places.filter(p => p.kind === 'capital' && holderOf(s, p) === a.faction && !shut.has(p.hex) && !foes.has(p.hex) && !neighbours(p.hex).some(h => foes.has(h)));
  if (!open.length) return null;
  // Near by first: the nearest is the nearest however far one looks, and most of the time it is less than a turn away.
  const map = without(l.map, shut, a.hex), close = reach(map, a.hex, l.map.rules.allowance, who), cost = open.some(p => close.has(p.hex)) ? close : reach(map, a.hex, Infinity, who);
  let best: Place | undefined;
  const far = (p: Place): number => cost.get(p.hex) ?? Infinity;
  for (const p of open) if (far(p) < Infinity && (!best || far(p) < far(best) - 1e-9 || (far(p) <= far(best) + 1e-9 && p.region === here))) best = p;
  return best ? { place: best, path: findPath(map, a.hex, best.hex, who)!.hexes } : null;
}

/** The best way out round the hexes in `shut`, from its own hex to the one where it ends. Null when it cannot leave. */
function wayOut(l: Land, s: CampaignState, d: CampaignArmy, shut: ReadonlySet<string>): string[] | null {
  const who = whoMarches(s, d), back = new Map([[d.hex, '']]);
  let edge = [d.hex];
  for (let step = 0; step < SLIP_MOST; step++) {
    const next: string[] = [];
    for (const a of edge) for (const b of neighbours(a)) if (!back.has(b) && !shut.has(b) && Number.isFinite(stepCost(l.map, a, b, who))) { back.set(b, a); next.push(b); }
    edge = next;
  }
  // It ends in a hex where no army stands at all, of its own faction either, and in no place of another faction.
  const taken = new Set(s.armies.map(a => a.hex)), foes = [...shut];
  const theirs = (h: string): boolean => { const p = l.placeAt.get(h); return !!p && holderOf(s, p) !== d.faction; };
  const home = [...l.regionOf].filter(([, r]) => s.regions[r] === d.faction).map(([h]) => h);
  const spots = [...back.keys()].filter(h => !taken.has(h) && !theirs(h)).map(h => ({ h, far: apart(d.hex, h), own: s.regions[l.regionOf.get(h)!] === d.faction }));
  // Far enough first, or as far as it goes, and not beside another enemy or on a pass that snow closes if it can
  // help it. Of those, the nearest to its own land; then the farthest from any enemy.
  const least = Math.min(SLIP_LEAST, spots.reduce((m, x) => Math.max(m, x.far), 0)), enough = spots.filter(x => x.far >= least), clear = enough.filter(x => foes.every(h => apart(h, x.h) > 1)), some = clear.length ? clear : enough;
  const dry = some.filter(x => !l.map.snow.has(x.h)), far = dry.length ? dry : some, any = far.some(x => x.own);
  const rank = far.filter(x => x.own || !any).map(x => ({ h: x.h, home: any ? 0 : home.reduce((m, h) => Math.min(m, apart(h, x.h)), Infinity), safe: foes.reduce((m, h) => Math.min(m, apart(h, x.h)), Infinity) }));
  if (!rank.length) return null;
  const best = rank.reduce((x, y) => (y.home < x.home || (y.home === x.home && (y.safe > x.safe || (y.safe === x.safe && y.h < x.h))) ? y : x));
  const path = [best.h];
  while (path[0] !== d.hex) path.unshift(back.get(path[0]!)!);
  return path;
}

/**
 * The army runs from `by`, who stands in the hex `from`. Null when it is shut in. It loses its goal and keeps what
 * it has left of its march: otherwise an enemy who caught it every turn would hold it for ever. Ground that
 * enemies hold does not stop it.
 */
export function run(l: Land, s: CampaignState, d: CampaignArmy, from: string, by: CampaignArmy, beaten: boolean | 'withdraws', news: News): CampaignState | null {
  // It picks its way by the enemies its side knows of. When that way runs into one it did not, it tries again.
  const shut = new Set(knownBlocks(l, s, d).map(b => b.hex)), foes = new Set(allBlocks(l, s, d).map(b => b.hex)), athome = s.regions[l.regionOf.get(d.hex)!] === d.faction;
  // With no other way it gets past the attacker himself. Otherwise the end of a valley would be a place where nobody could touch it.
  const either = <T>(way: (shut: ReadonlySet<string>) => T | null): T | null => way(shut) ?? way(new Set([...shut].filter(h => h !== from)));
  for (;;) {
    const home = athome ? either(x => shelter(l, s, d, x)) : null, path = home?.path ?? either(x => wayOut(l, s, d, x));
    if (!path) return null;
    const met = path.find(h => h !== from && foes.has(h) && !shut.has(h));
    if (met) { shut.add(met); continue; }
    news.ran(s, d, path, { ...by, hex: from }, beaten, home?.place);
    const next = home ? withGarrison(withoutArmy(s, d.id), home.place.id, inOrder([...garrisonOf(s, home.place.id), ...goneIn(d.units, s.turn)])) : withArmy(s, d.id, { hex: path[path.length - 1]!, goal: null });
    news.look(next);
    return trample(l, next, d, path.slice(1), news);
  }
}

/** Where the men of a garrison go when their place is lost. Null when there is no capital of theirs they can reach. */
export function refuge(l: Land, s: CampaignState, men: CampaignArmy, by: CampaignArmy): { place: Place; path: string[] } | null {
  const shut = new Set(allBlocks(l, s, men).map(b => b.hex));
  return shelter(l, s, men, shut) ?? shelter(l, s, men, new Set([...shut].filter(h => h !== by.hex)));
}
/** What is left of a garrison after its place has fallen: the men go to the next capital, or are lost when there is none. `s` is the state with nobody in the place any more. */
export function abandon(l: Land, s: CampaignState, men: CampaignArmy, by: CampaignArmy, news: News, why: true | 'withdraws' = true): CampaignState {
  const to = refuge(l, s, men, by);
  if (!to) { if (withPlayer(s, men.faction, by.faction)) news.add({ kind: 'battle', hex: men.hex, text: `The ${men.name} has nowhere to go and scatters.` }); return s; }
  news.ran(s, men, to.path, by, why, to.place);
  const next = withGarrison(s, to.place.id, inOrder([...garrisonOf(s, to.place.id), ...goneIn(men.units, s.turn)]));
  news.look(next);
  return next;
}
