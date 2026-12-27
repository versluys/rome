// The tin road in the panels (#257): the stores of a city, and trade in the panel of the realm. Every number, state and
// reason comes from the engine through the map, and the words for roads and loads are those of the map.
import { roadFacts, roadsOf, roadTitle } from '../render/campaign/tin-road';
import { FACTION_NAMES, type CampaignView, type CaravanView, type CityView, type Good, type PlaceId, type PlaceView, type TradeApi, type TradeRoad } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { heading, many, num, signed, type Holding } from './household';
import { button, explained, keyed } from './page';
import { cap, GOODS, goodsOf, goodsWords } from './smiths';

/** `TradeApi` for the state of this moment. */
export type TradeBook = { readonly [K in keyof TradeApi]: () => ReturnType<NonNullable<TradeApi[K]>> };
export const tradeOf = (view: CampaignView): TradeBook | undefined => view.books.trade;

/** Where a caravan of his goes. Its way ends there. */
const goalOf = (c: CaravanView): string => c.way?.[c.way.length - 1] ?? c.hex;
/** How long it still takes. Without a number snow closes its way. */
const when = (c: CaravanView): string => (c.turns === undefined ? 'waits for the snow' : many(c.turns, 'turn'));

// ---- a city ----

const fields = (c: CityView): boolean => c.offers.some(o => o.bronze && !o.lacks);

/** What lies in a city, what the end of the turn adds, and what is on the road to it. Nothing for a city that has no metal and trains nobody who needs it. */
export function storesOf(here: Holding, trade: TradeBook | undefined, arsenal?: () => void): HTMLElement | false {
  const { city: c, at } = here, stores = c.stores ?? [];
  if (!stores.length && !(fields(c) && c.slots)) return false;
  const head = explained(heading('Stores', 'stores'), 'A foundry makes bronze of copper and tin when the turn ends, and a forge makes arms of iron. They take from their own city first, and then from the nearest of your cities that your own land joins to it.\nNext turn\tWhat its mines add, and what smiths here and elsewhere take or make. A city keeps only so much of each. Over that its mines and smiths stand still.'
    + '\nOn the road\tWhat caravans bring here, and when, if nothing stops them. If their road is cut they look for another. When there is none, they turn back.');
  if (!stores.length) return h('section', { class: 'panel' }, h('div', { class: 'headline' }, head, h('span', { class: 'quiet', text: 'Empty' })));
  const due = [...(trade?.caravans().values() ?? [])].filter(c => c.mine && c.to === at.faction && goalOf(c) === at.hex);
  const road = (good: Good, coming: number): (Node | string)[] => {
    const with_ = due.filter(c => c.load?.[good]);
    return with_.length ? with_.map(c => h('div', { text: `${num(c.load![good]!)}${c.turns === undefined ? ', ' : ' in '}${when(c)}` })) : [coming ? num(coming) : ''];
  };
  const col = (text: string) => h('th', { scope: 'col', text });
  return h('section', { class: 'panel train stores' }, h('table', {}, h('thead', {}, h('tr', {}, h('td', {}, head), col('Now'), col('Next turn'), col('On the road'))),
    h('tbody', {}, ...stores.map(x => h('tr', {}, h('th', { scope: 'row', text: cap(x.good) }), h('td', { text: num(x.now) }), h('td', { text: signed(x.change) }), h('td', {}, ...road(x.good, x.coming)))))), arsenal && keyed(button('See your arsenal', arsenal, 'wide'), 'stores:arsenal'));
}

// ---- the realm ----

export interface TradeInput {
  readonly player: FactionCode;
  readonly all: readonly Holding[];
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  readonly trade: TradeBook;
  /** Sell to this faction or not, and with his own: buy or not. */
  turn(to: FactionCode, open: boolean): void;
  /** To the whole supply chain. Missing while the map does not tell of it. */
  readonly arsenal?: () => void;
}

/** A box to tick. Its key is that of a button, so the keyboard finds it again. */
const tick = (words: string, says: string, on: boolean, key: string, set: (on: boolean) => void): HTMLElement => {
  const box = h('input', { type: 'checkbox', 'data-k': key, 'aria-label': says, onchange: () => set(!on) });
  box.checked = on;
  return h('label', { class: 'choice' }, box, words);
};

/** The roads to one faction behind its mark: how it goes, and what is left when the road in use is cut. */
function roadsTip(roads: readonly TradeRoad[], them: string): string {
  const open = roads.filter(r => !r.cut), [first, next] = open;
  const none = `No metal comes or goes between you and ${them}. What lies in the stores is all there is.`;
  if (!first) return `All roads are cut\t${none} Trade goes on when one of them is open again.`;
  return `${cap(first.name)}\t${roadFacts([first]).facts[0]!.tip}\nIf it is cut\t${next ? `The next caravan takes ${next.name}. ${many(next.turns, 'turn')}, and ${num(next.price)} coin for the same freight.` : none} A caravan on its way looks for another road, and turns back when there is none.`;
}

/** Trade, those a road leads to first. Or nothing for a faction that needs no bronze and that no road leads to. */
export function tradeSection(i: TradeInput): HTMLElement | false {
  const { player, all, trade } = i, needs = all.some(x => fields(x.city) || x.city.smiths?.length), roads = trade.roads(), to = (f: FactionCode) => roadsOf(roads, { from: f, to: player }), partners = [...trade.partners()].sort((a, b) => Number(!to(a.faction).length) - Number(!to(b.faction).length)), mine = [...trade.caravans().values()].filter(c => c.mine);
  if (!needs && !roads.length && !mine.length && partners.every(p => p.sells)) return false;

  const names = new Map([...i.places.values()].map(p => [p.hex, p.name])), total: Partial<Record<Good, { now: number; change: number }>> = {};
  for (const x of all) for (const s of x.city.stores ?? []) { const t = (total[s.good] ??= { now: 0, change: 0 }); t.now += s.now; t.change += s.change; }
  const lies = GOODS.flatMap(g => { const t = total[g]; return t ? [h('span', {}, h('b', { text: num(t.now) }), ` ${g}`, t.change !== 0 && h('i', { text: ` ${signed(t.change)}` }))] : []; });
  const stores = h('div', { class: 'headline' }, h('h3', { text: 'Stores' }), h('div', { class: 'lies' }, ...(lies.length ? lies : [h('span', { class: 'quiet', text: 'Empty' })])));

  const load = (c: CaravanView): string => goodsWords(c.load), goal = (c: CaravanView): string => names.get(goalOf(c)) ?? FACTION_NAMES[c.to];
  const going = (c: CaravanView): string => (c.to !== player ? `${load(c)} to ${FACTION_NAMES[c.to]}` : c.from === player ? `${load(c)} to ${goal(c)}` : `${load(c)} from ${FACTION_NAMES[c.from]} to ${goal(c)}`);
  const why = trade.idle() ?? (needs && 'The next caravan sets out when you end the turn.');
  const road: (HTMLElement | false)[] = [h('div', { class: 'headline' }, h('h3', { text: 'On the road' }), !mine.length && h('span', { class: 'quiet', text: 'Nothing' })),
    !mine.length && !!why && h('small', { class: 'quiet', text: why }),
    mine.length > 0 && h('ul', { class: 'units' }, ...mine.map(c => h('li', {}, h('span', { text: going(c) }), h('span', { text: cap(when(c)) }))))];

  /** The one reason all three share stands once. */
  const same = partners.every(p => p.why === partners[0]!.why) ? partners[0]!.why : undefined;
  const partner = (p: (typeof partners)[number]): HTMLElement => {
    const them = FACTION_NAMES[p.faction], ways = to(p.faction), shut = ways.length > 0 && ways.every(r => r.cut), cut = roadFacts(ways).lines;
    const costs = goodsOf(p.prices).length ? [h('small', { text: `A load of ${goodsOf(p.prices).map(g => `${g}: ${num(p.prices[g]!)} coin`).join(', ')}` })] : [];
    return h('li', {}, h('div', { class: 'partner' }, explained(h('b', { text: them }), ways.length ? roadsTip(ways, them) : undefined, 'near'),
      ...(!needs || (p.why !== undefined && p.why === same) ? [] : p.why ? [h('small', { text: p.why })] : costs),
      p.smugglers !== undefined && h('small', { text: `At war: only smugglers go, ${p.smugglers ? `next in ${many(p.smugglers, 'turn')}` : 'and they do this turn'}.` }), !!p.word && h('small', { text: p.word })),
    tick('Sell', `Sell metal to ${them}`, p.sells, `trade:${p.faction}`, on => i.turn(p.faction, on)),
    ways.length > 0 && h('div', { class: 'ways' }, ...ways.filter(r => !r.cut).map(r => h('small', { text: `${roadTitle(r)}, ${many(r.turns, 'turn')}` })),
      ...cut.map(t => h('small', {}, shut ? h('b', { class: 'flag', text: t }) : t))));
  };

  const buying = 'Your cities send for copper or tin by themselves when bronze runs short, and for iron, arms or armor when a forge lacks them, as long as enough coin is left for bread. You pay for the metal and its freight when the caravan sets out.';
  const tip = `${needs ? `A foundry makes bronze of copper and tin, and a forge makes arms and armor.\nBuy\t${buying}\n` : ''}Sell\tThe others arm their men with your metal. They pay you when it arrives.\nA tick you take away stops the next caravan. Those on the road go on.\nWar\tBetween two who are at war only smugglers carry metal: a small load every fifth turn, at one and a half times the price.`;
  return h('section', { class: 'panel trade' }, explained(h('div', { class: 'headline' }, heading('Trade', 'trade'), needs && tick('Buy metal', 'Buy metal', trade.buying(), `trade:${player}`, on => i.turn(player, on))), tip),
    stores, i.arsenal && keyed(button('See your arsenal', i.arsenal, 'wide'), 'trade:arsenal'), ...road, needs && same !== undefined && h('p', { class: 'why', text: same }), h('ul', { class: 'units' }, ...partners.map(partner)));
}
