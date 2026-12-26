// The panel of his whole realm (#306): hunger, his cities, who can train and who can build, taxes, buying grain, and the accounts.
import { FACTION_NAMES, TAX_LEVELS, type HouseOrder, type PlaceId, type PlaceView, type RealmView, type TaxLevel } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { accounts, heading, many, num, purse, signed, sum, unitLabel, type Holding } from './household';
import { HAMMER } from './building-icons';
import { button, explained, keyed, type Button, type Page } from './page';
import { tradeSection, type TradeBook } from './trade';

export interface RealmInput {
  readonly player: FactionCode;
  readonly realm: RealmView;
  readonly all: readonly Holding[];
  /** Every place he knows, for where a caravan goes. */
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  /** Missing while the map does not tell of trade. */
  readonly trade?: TradeBook;
  readonly wrong: string;
  order(o: HouseOrder): void;
  go(place: PlaceId, key?: string): void;
  /** The window with all his armies (#341). Missing while the map does not tell of them. */
  readonly armies?: () => void;
}

const TAX_WORDS: Readonly<Record<TaxLevel, string>> = { low: 'Low', normal: 'Normal', high: 'High' };
/** Grain he can buy with one press. */
export const AMOUNTS = [50, 100, 200] as const;

/** So many of the places that could build stand by name. All of them have a hammer in the list of cities. */
export const NEXT_TO_BUILD = 6;

export function realmPage(i: RealmInput): Page {
  const { realm: r, all } = i, price = (grain: number): number => Math.ceil((grain * r.price.coin) / r.price.grain);
  const buy = (grain: number, words: string, key: string, look = ''): Button => {
    const b = keyed(button('', () => i.order({ kind: 'buyGrain', grain }), look), key);
    b.append(words, h('small', { text: `${num(price(grain))} coin` }));
    return b;
  };

  const short = r.missing;
  const hunger = r.starving > 0 && h('section', { class: 'panel hunger' }, h('p', { class: 'trouble', text: `The grain runs out at the end of this turn. ${many(r.starving, 'man', 'men')} will leave.` }),
    short > 0 && buy(short, `Buy the ${num(short)} grain that is missing`, 'grain:short', 'main'));

  const capitals = all.filter(x => x.at.kind === 'capital'), towns = all.filter(x => x.at.kind === 'town'), able = all.filter(x => x.can > 0).length;
  const idle = r.idle ?? [], idles = new Set(idle);
  const row = (x: Holding): HTMLElement => {
    const lord = x.at.kind === 'town' ? capitals.find(c => c.at.region === x.at.region) : undefined;
    const b = keyed(button('', () => i.go(x.at.id), 'city'), `cities:${x.at.id}`);
    b.append(h('span', { class: 'n' }, h('b', {}, x.at.name, idles.has(x.at.id) && h('span', { class: 'pic hammer', role: 'img', 'aria-label': 'can build', style: HAMMER })), lord && h('small', { text: lord.at.name })), h('span', { text: `${signed(sum(x.city.coin))} coin` }),
      h('span', { text: x.at.kind === 'capital' ? many(x.city.men.now, 'man', 'men') : '' }),
      h('span', { class: x.can ? 'good' : 'quiet', text: x.free ? `${many(x.free, 'slot')} free` : '' }));
    if (x.city.training.length) b.append(h('small', { class: 'busy', text: `Training ${x.city.training.map(t => `${unitLabel(t.t)}, ${many(t.turnsLeft, 'turn')}`).join('; ')}` }));
    if (x.city.work) b.append(h('small', { class: 'busy', text: `Building ${x.city.work.building}, ${many(x.city.work.turnsLeft, 'turn')}` }));
    return h('li', {}, b);
  };
  const cities = h('section', { class: 'panel cities' }, explained(h('div', { class: 'headline' }, heading('Cities', 'cities'), h('b', { class: able ? 'good' : 'quiet', text: able ? `${num(able)} can train now` : 'None can train now' })),
    'Coin\tWhat the city brings next turn.\nMen\tWho can be recruited in the region. Its towns draw on the same men.\nSlots\tHow many more units it can train at a time. It is bright when there are coin and men for one.\nHammer\tNothing is going up there, and you can pay for a building.'),
    h('ul', {}, ...capitals.map(row)), towns.length > 0 && h('h3', { text: 'Towns' }), towns.length > 0 && h('ul', {}, ...towns.map(row)));

  // The way to the next city that can build, the largest first. One he has given work drops out of it.
  const near = new Map(all.map(x => [x.at.id, x.at.name])), build = idle.length > 0 && h('section', { class: 'panel idle' }, explained(h('div', { class: 'headline' }, heading('Buildings', 'idle'), h('b', { class: 'good', text: `${num(idle.length)} can build now` })),
    `Nothing is going up there, and you can pay for a building. A press takes you to its buildings.${idle.length > NEXT_TO_BUILD ? '\nThe largest are here. In the list of cities, all of them have a hammer.' : ''}`),
    h('div', { class: 'three' }, ...idle.slice(0, NEXT_TO_BUILD).map(p => keyed(button(near.get(p) ?? '', () => i.go(p, 'building')), `idle:${p}`))));

  const taxes = h('section', { class: 'panel' }, explained(heading('Taxes', 'tax'), 'Coin and men are what the next turn brings at each setting. One setting holds for the whole realm. It counts when you end the turn, so until then you can change it freely.\nHigh\tMore coin now. Fewer men grow up, and each region holds fewer.\nLow\tLess coin. More men grow up, and each region holds more.'),
    h('div', { class: 'three' }, ...TAX_LEVELS.map(level => {
      const b = keyed(button('', () => { if (level !== r.tax) i.order({ kind: 'tax', level }); }, level === r.tax ? 'picked' : ''), `tax:${level}`);
      b.setAttribute('aria-pressed', String(level === r.tax));
      b.append(TAX_WORDS[level], h('small', { text: `${signed(r.taxes[level].coin)} coin` }), h('small', { text: `${signed(r.taxes[level].men)} men` }));
      return b;
    })));

  // As much as fits, or as much as his coin buys. With fixed amounts beside it, so that he need not spend it all.
  const { room } = r, most = Math.min(room, Math.floor((r.treasury.coin * r.price.grain) / r.price.coin));
  const grain = h('section', { class: 'panel' }, explained(heading('Buy grain', 'grain'), 'Traders sell at a poor price, and nobody buys grain from you yet. Your granaries hold only so much: what is over that at the end of the turn rots.'),
    !room ? h('p', { text: 'Your granaries are full.' }) : h('div', { class: 'three' }, ...AMOUNTS.map(n => buy(n, `${n} grain`, `grain:${n}`)), most > 0 && !AMOUNTS.some(n => n === most) && buy(most, `${num(most)} grain, ${most === room ? 'all that fits' : 'all you can pay'}`, 'grain:most', 'all')));

  const trade = i.trade && tradeSection({ player: i.player, all, places: i.places, trade: i.trade, turn: (to, open) => i.order({ kind: 'trade', to, open }) });

  return {
    title: FACTION_NAMES[i.player], backLabel: 'Back to map', cls: 'house', wrong: i.wrong, tools: [...(i.armies ? [keyed(button('Armies', i.armies, 'toarmies'), 'armies', 'Your generals, armies and fleets, and who is inside your cities.')] : []), purse(r)],
    body: [...(hunger ? [hunger] : []), h('div', { class: 'cols' }, h('div', {}, cities), h('div', {}, build, taxes, grain, trade, accounts(r.coin, r.grain)))],
  };
}
