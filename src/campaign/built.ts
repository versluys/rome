// What stands in capitals and towns (#352): the levels, what is going up, and what a new holder finds. The state lists only
// places that are no longer as every campaign begins, so nobody else may read `built`: ask here. The orders and the panel are in buildings.ts.
import { BUILDINGS, type Building, type Built, type CampaignState, type Growing, type Work } from '../shared/campaign';
import type { SettlementSize } from '../shared/hexmap';
import type { Land, Place } from './land';
import { list, type News } from './news';
import { fieldsBronze } from './metal';
import { holderOf } from './places';
import { GRANARY_MORE, MARKET_PERCENT, SEAT_STARTS, STARTS, YARD_MORE } from './rules';
import type { Port } from './water';
import { startedWith } from './sides';

export type Level = 0 | 1 | 2;
const NONE: Built = {}, begun = new WeakMap<Place, Built>();
/**
 * What a place begins every campaign with, by the size it began with: growing hands out no buildings. A founded town begins with nothing.
 * The seat of a faction has a wall of stone (#373).
 * Where copper or tin is mined for a people whose men need bronze a foundry stands (#359), because bronze was made there before there were any.
 */
export function startOf(p: Place): Built {
  let b = begun.get(p);
  if (!b) {
    const was = p.born ?? p.size, smelts = p.kind === 'capital' && !!p.ores?.some(o => o === 'copper' || o === 'tin') && fieldsBronze(p.home);
    begun.set(p, b = p.founded ? NONE : { ...(was && STARTS[p.kind].find(([size]) => was >= size)?.[1]), ...(smelts && { foundry: 1 as const }), ...(p.seat && was && { wall: 1 as const }), ...(p.seat && SEAT_STARTS[p.home]) });
  }
  return b;
}
export const standing = (s: CampaignState, p: Place): Built => s.economy?.built?.[p.id] ?? startOf(p);
export const levelOf = (s: CampaignState, p: Place, b: Building): Level => standing(s, p)[b] ?? 0;
export const workAt = (s: CampaignState, p: Place): Work | undefined => s.economy?.works?.[p.id];
export const levels = (b: Built): number => BUILDINGS.reduce((n, x) => n + (b[x] ?? 0), 0);

/** The economy with one line of a list changed. A list with nothing in it is not there, so a campaign without buildings stays as it always was. */
function set<K extends 'built' | 'works' | 'sizes' | 'growing' | 'good'>(s: CampaignState, key: K, id: string, to: NonNullable<NonNullable<CampaignState['economy']>[K]>[string] | undefined): CampaignState {
  const { [key]: all, ...e } = s.economy!, { [id]: _, ...rest } = (all ?? {}) as Record<string, unknown>, next = to ? { ...rest, [id]: to } : rest;
  return { ...s, economy: { ...e, ...(Object.keys(next).length && { [key]: next }) } as CampaignState['economy'] & object };
}
export const withWork = (s: CampaignState, p: Place, w: Work | undefined): CampaignState => set(s, 'works', p.id, w);
/** How a city grows is in growth.ts. */
export const growingAt = (s: CampaignState, p: Place): Growing | undefined => s.economy?.growing?.[p.id];
export const withGrowing = (s: CampaignState, p: Place, g: Growing | undefined): CampaignState => set(s, 'growing', p.id, g);
export const withSize = (s: CampaignState, p: Place, size: SettlementSize): CampaignState => set(s, 'sizes', p.id, size);
export const withGood = (s: CampaignState, region: string, turns: number): CampaignState => ((s.economy!.good?.[region] ?? 0) === turns ? s : set(s, 'good', region, turns || undefined));
export function withBuilt(s: CampaignState, p: Place, to: Partial<Record<Building, Level>>): CampaignState {
  const start = startOf(p), same = BUILDINGS.every(b => (to[b] ?? 0) === (start[b] ?? 0));
  return set(s, 'built', p.id, same ? undefined : Object.fromEntries(BUILDINGS.flatMap(b => (to[b] ? [[b, to[b]]] : []))) as Built);
}

/** An old save (#359), told by `withStores` in metal.ts: every city that has something built also has the foundry and forge of the start. */
export const knowSmiths = (l: Land, s: CampaignState): CampaignState => l.places.reduce((x, p) => {
  const had = s.economy!.built?.[p.id], { foundry, forge } = startOf(p);
  return !had || had.foundry || had.forge || !(foundry || forge) ? x : withBuilt(x, p, { ...had, ...(foundry && { foundry }), ...(forge && { forge }) });
}, s);

/** It has a wall of stone, and so a gate that can be shut (#373). */
export const walled = (s: CampaignState, p: Place): boolean => levelOf(s, p, 'wall') > 0;
/** A save from before there were walls has no list of new names. The seats that lost nothing have the wall of the start there, also those that built something since. */
export function knowWalls(l: Land, s: CampaignState): CampaignState {
  if (s.renamed) return s;
  const next = !s.economy?.built ? s : l.places.reduce((x, p) => { const had = x.economy!.built![p.id]; return had && !had.wall && startOf(p).wall && holderOf(x, p) === startedWith(x, p) ? withBuilt(x, p, { ...had, wall: 1 }) : x; }, s);
  return { ...next, renamed: [] };
}

/** Of what a place holder gets a turn. In a hundred of the coin the place gives, more grain than its size stores, and squadrons more at a time in its harbors. */
export const marketPercent = (s: CampaignState, p: Place): number => { const n = levelOf(s, p, 'market'); return n ? MARKET_PERCENT[n - 1]! : 0; };
export const granaryMore = (s: CampaignState, p: Place): number => { const n = levelOf(s, p, 'granary'); return n ? GRANARY_MORE[n - 1]! : 0; };
/** The harbors a place holds: a town its own, and a capital those of its region that have no town. */
export const portsAt = (l: Land, p: Place): Port[] => l.water.ports.filter(x => (x.town ? x.town.id === p.id : p.kind === 'capital' && x.region === p.region));
/** How many squadrons a harbor builds at a time. */
export const yardSlots = (l: Land, s: CampaignState, x: Port): number => { const p = x.town ? l.placeById.get(x.town.id) : l.placeById.get(`capital:${x.region}`); return x.slots + (p && levelOf(s, p, 'shipyard') ? YARD_MORE : 0); };

/** "barracks" and "stables" are many, the others one. */
export const many = (b: Building): boolean => b === 'barracks' || b === 'stables';

/** The start of a turn: what is ready stands. Works go on with an enemy at the gate. */
export function completed(l: Land, start: CampaignState, turn: number, news: News): CampaignState {
  let s = start;
  for (const p of start.economy!.works ? l.places : []) {
    const w = workAt(s, p);
    if (!w || w.ready > turn) continue;
    s = withBuilt(withWork(s, p, undefined), p, { ...standing(s, p), [w.building]: w.level });
    if (holderOf(s, p) === s.player) news.add({ kind: 'works', works: 'stands', hex: p.hex, place: p.id, building: w.building, text: `The ${w.building} in ${p.name} ${many(w.building) ? 'are' : 'is'} finished${w.level > 1 ? `, now level ${w.level}` : ''}.` });
  }
  return s;
}

/**
 * Whoever takes a place finds every building one level lower, and one of level 1 gone (Eric, Dec 25). What was going up is lost.
 * It keeps the size it has, and stops growing. With a capital the good turns of its region are counted anew.
 * `fallen` in economy.ts asks this for every place that has another holder than before, and it is the only one who does.
 */
export function sacked(s: CampaignState, taken: readonly Place[]): CampaignState {
  let next = s;
  for (const p of taken) next = withBuilt(withWork(withGrowing(p.kind === 'capital' ? withGood(next, p.region, 0) : next, p, undefined), p, undefined), p, Object.fromEntries(BUILDINGS.map(b => [b, Math.max(0, levelOf(s, p, b) - 1)])) as Partial<Record<Building, Level>>);
  return next;
}

/** One line on the buildings, when the player took a place or lost it. The place that was marched into comes first, and towns that fell with it are only named. */
export function tellSack(l: Land, before: CampaignState, s: CampaignState, first: Place, news: News): void {
  const his = (p: Place): boolean => holderOf(before, p) !== holderOf(s, p) && [holderOf(before, p), holderOf(s, p)].includes(s.player), wasHis = (p: Place): boolean => holderOf(before, p) === s.player, half = (p: Place): string => (!wasHis(p) ? '' : growingAt(before, p) ? 'stops its growth' : workAt(before, p) ? `ends the work on its ${workAt(before, p)!.building}` : '');
  const hit = [first, ...l.places.filter(p => p.kind === 'town' && p !== first && p.region === first.region && news.knows(p.hex))].filter(p => his(p) && (levels(standing(before, p)) || half(p))), [p, ...more] = hit, too = more.filter(x => levels(standing(before, x)) || workAt(before, x)), still = more.filter(x => !too.includes(x));
  if (!p) return;
  const had = BUILDINGS.filter(b => levelOf(before, p, b)), gone = had.filter(b => !levelOf(s, p, b)), less = had.filter(b => levelOf(s, p, b)), w = half(p);
  const parts = [...(gone.length ? [`destroys its ${list(gone)}`] : []), ...(less.length ? [`leaves its ${list(less)} a level lower`] : []), ...(w ? [w] : [])];
  news.add({ kind: 'works', works: 'lost', hex: p.hex, place: p.id, ...(too.length && { also: too.map(x => x.id) }), text: `The sack of ${p.name} ${list(parts)}.${too.length ? ` ${list(too.map(x => x.name))} lost buildings too.` : ''}${still.length ? ` ${list(still.map(x => x.name))} no longer ${still.length > 1 ? 'grow' : 'grows'}.` : ''}` });
}
