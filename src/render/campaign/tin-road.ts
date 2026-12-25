// What is said of caravans and trade roads, and which way one has walked (#257). No 3D and no page, so it is tested by
// itself. Everything here comes from `api.trade`: what the player cannot see is not in it, so it cannot get out.
import { FACTION_NAMES, type CampaignEvent, type CaravanView, type Good, type Goods, type TradeRoad } from '../../shared/campaign';
import { neighbours, stepKey } from '../../shared/march';
import type { PanelFact, PanelState, PanelTab } from '../map/army/panel';
import { count } from './seen';

const GOODS: readonly Good[] = ['copper', 'tin', 'bronze'];
export const goodsOf = (g: Goods | undefined): Good[] => GOODS.filter(k => g?.[k]);
/** "4 tin", "6 copper and 2 tin". */
export const loadWords = (g: Goods): string => goodsOf(g).map(k => `${g[k]} ${k}`).join(' and ');
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * What an event says became of a caravan. The contract has no field for it (#257), so it is read from the engine's
 * sentence. caravans.test.ts plays each of them with the real engine, so a sentence that changes fails there.
 */
export type Fate = 'sets out' | 'arrives' | 'turns back' | 'taken' | 'raided';
export function fateOf(e: Pick<CampaignEvent, 'kind' | 'text'>): Fate | null {
  if (e.kind !== 'caravan') return null;
  if (/ takes a caravan of /.test(e.text)) return 'raided';
  if (/ is taken /.test(e.text)) return 'taken';
  if (/ turns back\./.test(e.text)) return 'turns back';
  return / sets out /.test(e.text) ? 'sets out' : 'arrives';
}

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

/** The roads between the two sides of a caravan. A road is the same in both directions. */
export const roadsOf = (all: readonly TradeRoad[], c: Pick<CaravanView, 'from' | 'to'>): readonly TradeRoad[] => all.filter(r => r.between.includes(c.from) && r.between.includes(c.to));
export const roadsAt = (all: readonly TradeRoad[], hex: string): readonly TradeRoad[] => all.filter(r => r.hexes[0] === hex || r.hexes[r.hexes.length - 1] === hex);
export const stateOf = (r: TradeRoad): 'used' | 'open' | 'cut' => (r.cut ? 'cut' : r.used ? 'used' : 'open');
const STATE = { used: 'in use', open: 'open, not in use', cut: 'cut' } as const;
export const roadTitle = (r: TradeRoad): string => `${cap(r.name)}: ${STATE[stateOf(r)]}`;
const CHEAPEST = 'Caravans take the cheapest road that is open.';
const roadTip = (r: TradeRoad): string => `Tin goes from ${FACTION_NAMES[r.between[0]]} to ${FACTION_NAMES[r.between[1]]}, and copper the other way. ${count(r.turns, 'turn')} in this season. The freight for a full load of tin is ${r.price} coin. ${CHEAPEST}`;
/** For the panel: a fact for each road that is open, and a sentence for each that is cut. */
export const roadFacts = (all: readonly TradeRoad[]): { facts: PanelFact[]; lines: string[] } => ({
  facts: all.filter(r => !r.cut).map(r => ({ text: roadTitle(r), tip: roadTip(r), ...(!r.used && { more: true as const }) })),
  lines: all.filter(r => r.cut).map(r => `${cap(r.name)} is cut. ${r.cut!}`),
});

export const caravanTab = (c: CaravanView, on: boolean): PanelTab => ({ id: `c:${c.id}`, label: `Caravan${c.load ? `, ${loadWords(c.load)}` : ''}`, on });
const ROB = 'An army at war with one of the two sides takes a caravan that stands on the ground it holds, or comes to it, when the turn ends. The caravan passes where an army of either side holds the same ground, and in their cities it is safe.';
/** For the panel of an army that looks at a caravan's hex. */
export const caravanFact = (c: CaravanView): PanelFact => ({ text: `Caravan of ${FACTION_NAMES[c.from]} here${c.load ? `, ${loadWords(c.load)}` : ''}`, tip: ROB });

/** The panel of a caravan. `at`: where it is, in words. `goal`: the city it goes to. That is known only of his own. */
export function caravanWords(c: CaravanView, at: string, goal: string | undefined, roads: readonly TradeRoad[], touch: boolean): PanelState {
  const own = c.from === c.to, facts: PanelFact[] = [], r = roadFacts(roads);
  facts.push(c.load ? { text: cap(loadWords(c.load)), tip: 'Copper and tin make bronze where they come together, and the best units are armed with it.' } : { text: 'Load not in sight', tip: 'Bring an army closer to see what it carries.' });
  facts.push(own ? { text: goal ? `To ${goal}` : `Metal of ${FACTION_NAMES[c.to]}`, tip: 'Metal of its own that goes from one of its cities to another.' }
    : { text: `From ${FACTION_NAMES[c.from]} to ${goal ? `${goal}` : FACTION_NAMES[c.to]}`, tip: `${FACTION_NAMES[c.from]} sold it and drives it. ${FACTION_NAMES[c.to]} paid when it set out.` });
  if (c.mine) facts.push(c.turns === undefined ? { text: 'Waits for the snow', tip: 'Snow closes a pass on its way. It looks for another road when the turn ends, and turns back when there is none.' } : { text: `${count(c.turns, 'turn')} left`, tip: 'If nothing stops it. Winter and bad roads make it slower.' });
  facts.push({ text: at, more: true });
  return { name: `Caravan of ${FACTION_NAMES[c.from]}`, facts: [...facts, ...r.facts.map(f => ({ ...f, more: true as const }))], lines: r.lines, help: `${ROB}${touch ? '' : ' Its color says who drives it.'}` };
}
