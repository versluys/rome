// What is said of caravans, trade ships and the ways they take, and which way one has gone (#257, #316). A trade ship is a
// caravan that is at sea for a while: the same load, the same number. No 3D and no page, so it is tested by itself. Everything here comes from `api.trade`: what the player cannot see is not in it, so it cannot get out.
import { FACTION_NAMES, type CampaignEvent, type CaravanView, type Good, type Goods, type TradeRoad } from '../../shared/campaign';
import { neighbours, stepKey } from '../../shared/march';
import type { PanelFact, PanelState, PanelTab } from '../map/army/panel';
import { count } from './seen';

const GOODS: readonly Good[] = ['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'];
export const goodsOf = (g: Goods | undefined): Good[] => GOODS.filter(k => g?.[k]);
/** "4 tin", "6 copper and 2 tin", "4 iron, 2 arms and 3 armor". */
export const loadWords = (g: Goods): string => { const w = goodsOf(g).map(k => `${g[k]} ${k}`); return w.length > 2 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w.join(' and '); };
/** What each load is good for, a sentence for each kind. */
const loadTip = (g: Goods): string => [
  (g.copper || g.tin) && 'Copper and tin make bronze where they come together, and the best units are armed with it.',
  g.iron && 'A forge makes arms out of iron, and armor out of iron and bronze.',
  g.bronze && 'The best units are armed with bronze, and a forge needs it for armor.',
  (g.arms || g.armor) && `A city gives its troops better ${g.arms && g.armor ? 'arms and armor' : g.arms ? 'arms' : 'armor'} out of these.`,
].filter(Boolean).join(' ');
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

export type Fate = NonNullable<CampaignEvent['fate']>;

/** The hexes one of his has walked along the way it had, both ends included. Null when it has taken another way. */
export function walked(was: CaravanView, to: string): readonly string[] | null {
  if (was.hex === to) return [to];
  const k = was.way?.indexOf(to) ?? -1;
  return k < 0 ? null : [was.hex, ...was.way!.slice(0, k + 1)];
}
/** The shortest way by road between two hexes, over hexes that `open` lets through, or null when there is none within `most` steps. For a caravan of others, whose way is not told. */
export function byRoad(road: ReadonlyMap<string, unknown>, from: string, to: string, open: (hex: string) => boolean, most = 30): readonly string[] | null {
  const back = new Map([[from, '']]);
  for (let edge = [from], n = 0; edge.length && n < most && !back.has(to); n++) edge = edge.flatMap(a => neighbours(a).filter(b => { if (back.has(b) || !road.has(stepKey(a, b)) || !open(b)) return false; back.set(b, a); return true; }));
  if (!back.has(to)) return null;
  const out = [to];
  while (out[0] !== from) out.unshift(back.get(out[0]!)!);
  return out;
}

/** A piece of a way that is all by land or all by sea, both ends included. Where one ends the next begins, in a harbor. */
export interface Leg { readonly sea: boolean; readonly hexes: readonly string[] }
/** A way cut where it goes aboard and where it comes ashore. `ship`: the harbors where, or only the second when it is `afloat` from the start. */
export function legsOf(way: readonly string[], ship: readonly string[] | undefined, afloat = false): Leg[] {
  const out: { sea: boolean; hexes: string[] }[] = [], land = ship?.[ship.length - 1], load = ship && ship.length > 1 ? ship[0] : undefined;
  let sea = afloat, been = afloat;
  way.forEach((h, i) => {
    if (i && out.length) out[out.length - 1]!.hexes.push(h);
    if (!i) { if (!sea && h === load) sea = been = true; out.push({ sea, hexes: [h] }); }
    else if (sea ? h === land : !been && h === load) { sea = !sea; been = true; out.push({ sea, hexes: [h] }); }
  });
  return out.length > 1 ? out.filter(l => l.hexes.length > 1) : out;
}
/** The water as ships of any side go on it: from hex to hex, and where a caravan can go aboard. */
export interface SeaMap { readonly next: (hex: string) => readonly string[]; readonly harbor: (hex: string) => boolean }
export function seaMap(wet: ReadonlySet<string>, rivers: readonly { readonly hexes: readonly string[] }[], harbors: ReadonlySet<string>): SeaMap {
  const along = new Map<string, Set<string>>(), join = (a: string, b: string): void => { let x = along.get(a); if (!x) along.set(a, x = new Set()); x.add(b); };
  for (const { hexes } of rivers) for (let i = 1; i < hexes.length; i++) { join(hexes[i - 1]!, hexes[i]!); join(hexes[i]!, hexes[i - 1]!); }
  return { harbor: h => harbors.has(h), next: h => [...new Set([...(wet.has(h) ? neighbours(h).filter(n => wet.has(n)) : []), ...(along.get(h) ?? [])])] };
}
/** As `byRoad`, for one that has been at sea on the way: the pieces of the shortest way he can have seen, or null. */
export function bySea(road: ReadonlyMap<string, unknown>, sea: SeaMap, from: string, afloat: boolean, to: string, ends: boolean, open: (hex: string) => boolean, most = 130): Leg[] | null {
  type At = readonly [hex: string, sea: boolean];
  const key = ([h, w]: At): string => `${h}${w ? '~' : ''}`, back = new Map<string, At | null>([[key([from, afloat]), null]]), goal = key([to, ends]);
  for (let edge: At[] = [[from, afloat]], n = 0; edge.length && n < most && !back.has(goal); n++) edge = edge.flatMap(at => {
    const [a, w] = at, go: At[] = (w ? sea.next(a) : neighbours(a).filter(b => road.has(stepKey(a, b)))).filter(open).map(b => [b, w]);
    if (sea.harbor(a)) go.push([a, !w]);
    return go.filter(b => !back.has(key(b)) && !!back.set(key(b), at));
  });
  if (!back.has(goal)) return null;
  const legs: { sea: boolean; hexes: string[] }[] = [];
  for (let at: At | null | undefined = [to, ends]; at; at = back.get(key(at))) { const l = legs[0]; if (l?.sea === at[1]) l.hexes.unshift(at[0]); else legs.unshift({ sea: at[1], hexes: [at[0]] }); }
  return legs.filter(l => l.hexes.length > 1 || legs.length === 1);
}

/** The roads between the two sides of a caravan. A road is the same in both directions. */
export const roadsOf = (all: readonly TradeRoad[], c: Pick<CaravanView, 'from' | 'to'>): readonly TradeRoad[] => all.filter(r => r.between.includes(c.from) && r.between.includes(c.to));
export const roadsAt = (all: readonly TradeRoad[], hex: string): readonly TradeRoad[] => all.filter(r => r.hexes[0] === hex || r.hexes[r.hexes.length - 1] === hex);
export const stateOf = (r: TradeRoad): 'used' | 'open' | 'cut' => (r.cut ? 'cut' : r.used ? 'used' : 'open');
const STATE = { used: 'in use', open: 'open, not in use', cut: 'cut' } as const;
export const roadTitle = (r: TradeRoad): string => `${cap(r.name)}: ${STATE[stateOf(r)]}`;
const CHEAPEST = 'Metal takes the cheapest way that is open, by road or by sea.', STORMS = 'No ship sails when a winter storm could find it at sea: it waits in harbor for spring.';
const roadTip = (r: TradeRoad): string => `Tin goes from ${FACTION_NAMES[r.between[0]]} to ${FACTION_NAMES[r.between[1]]}, and copper the other way. ${count(r.turns, 'turn')} in this season. The freight for a full load of tin is ${r.price} coin. ${CHEAPEST}${r.ship ? ` ${STORMS}` : ''}`;
/** For the panel: a fact for each road that is open, and a sentence for each that is cut. */
export const roadFacts = (all: readonly TradeRoad[]): { facts: PanelFact[]; lines: string[] } => ({
  facts: all.filter(r => !r.cut).map(r => ({ text: roadTitle(r), tip: roadTip(r), ...(!r.used && { more: true as const }) })),
  lines: all.filter(r => r.cut).map(r => `${cap(r.name)} is cut. ${r.cut!}`),
});

const KIND = (c: Pick<CaravanView, 'afloat'>): string => (c.afloat ? 'Trade ship' : 'Caravan');
export const caravanTab = (c: CaravanView, on: boolean): PanelTab => ({ id: `c:${c.id}`, label: `${KIND(c)}${c.load ? `, ${loadWords(c.load)}` : ''}`, on });
const ROB = 'An army at war with one of the two sides takes a caravan that stands on the ground it holds, or comes to it, when the turn ends. The caravan passes where an army of either side holds the same ground, and in their cities it is safe.';
const PIRATES = 'A fleet at war with one of the two sides takes a trade ship that lies in the water it guards, or comes to it, when the turn ends: its own hex and the water around it. The ship passes where a fleet of either side guards the same water, and in their harbors it is safe. A winter storm can sink it.';
/** For the panel of an army or a fleet that looks at a caravan's hex. */
export const caravanFact = (c: CaravanView): PanelFact => ({ text: `${KIND(c)} of ${FACTION_NAMES[c.from]} here${c.load ? `, ${loadWords(c.load)}` : ''}`, tip: c.afloat ? PIRATES : ROB });
const turnsWords = (c: CaravanView): string | undefined => (!c.mine || (c.waits && c.turns === undefined) ? undefined : c.turns === undefined ? 'waits for the snow' : `${count(c.turns, 'turn')} left`);
/** At the mouse, over one that is not picked: who, what for whom, and how long still. */
export const caravanTip = (c: CaravanView, goal: string | undefined): string => `${KIND(c)} of ${FACTION_NAMES[c.from]}\n${[`${c.load ? cap(loadWords(c.load)) : 'Metal'} for ${goal ?? FACTION_NAMES[c.to]}`, c.waits ? 'waits for spring' : undefined, turnsWords(c)].filter(Boolean).join(', ')}`;
/** What is said over one that is lost, and how much of it is his. */
export const fateWords = (c: Pick<CaravanView, 'load' | 'afloat'> | undefined, fate: Fate | undefined): { title: string; text: string } => {
  const load = c?.load && loadWords(c.load), own = fate !== 'raided';
  return { title: fate === 'sunk' ? 'Trade ship lost' : c?.afloat ? 'Trade ship taken' : 'Caravan taken', text: fate === 'sunk' ? (load ? `With ${load} aboard` : 'With all its load') : load ? (own ? `${load} lost` : `You take ${load}`) : own ? 'Its load is lost' : 'Its load is yours' };
};
/** Where one at sea is, from the name of the water. */
export const seaPlace = (water: string): string => `Now ${/^the (open )?sea/.test(water) ? 'on ' : / region$/.test(water) ? 'on the water of ' : 'at '}${water}`;

/** The panel of a caravan or a trade ship. `at`: where it is, in words. `goal`: the city it goes to. That is known only of his own. `port`: the name of a harbor. */
export function caravanWords(c: CaravanView, at: string, goal: string | undefined, roads: readonly TradeRoad[], touch: boolean, port: (hex: string) => string = h => h): PanelState {
  const own = c.from === c.to, facts: PanelFact[] = [], r = roadFacts(roads);
  facts.push(c.load ? { text: cap(loadWords(c.load)), tip: loadTip(c.load) } : { text: 'Load not in sight', tip: 'Bring an army closer to see what it carries.' });
  facts.push(own ? { text: goal ? `To ${goal}` : `Metal of ${FACTION_NAMES[c.to]}`, tip: 'Metal of its own that goes from one of its cities to another.' }
    : { text: `From ${FACTION_NAMES[c.from]} to ${goal ? `${goal}` : FACTION_NAMES[c.to]}`, tip: `${FACTION_NAMES[c.from]} sold it and drives it. ${FACTION_NAMES[c.to]} paid when it set out.` });
  if (c.waits) facts.push({ text: 'Waits for spring', tip: 'Its ship lies in harbor. It does not sail when a winter storm could find it at sea.' });
  if (c.mine && !(c.waits && c.turns === undefined)) facts.push(c.turns === undefined ? { text: 'Waits for the snow', tip: 'Snow closes a pass on its way. It looks for another road when the turn ends, and turns back when there is none.' } : { text: `${count(c.turns, 'turn')} left`, tip: c.ship ? 'If nothing stops it. A winter in harbor is among them.' : 'If nothing stops it. Winter and bad roads make it slower.' });
  if (c.ship?.length === 2) facts.push({ text: `By ship from ${port(c.ship[0]!)} to ${port(c.ship[1]!)}`, tip: 'It goes by road to the first harbor, by sea to the second, and on by road.', more: true });
  else if (c.afloat && c.ship?.length) facts.push({ text: `Lands at ${port(c.ship[0]!)}`, tip: 'It goes on by road from there.', more: true });
  facts.push({ text: at, more: true });
  return { name: `${KIND(c)} of ${FACTION_NAMES[c.from]}`, facts: [...facts, ...r.facts.map(f => ({ ...f, more: true as const }))], lines: r.lines, help: `${c.afloat ? PIRATES : ROB}${touch ? '' : c.afloat ? ' The color of its sail says who sent it.' : ' Its color says who drives it.'}` };
}
