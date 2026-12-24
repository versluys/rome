// The panel of his whole realm (#306): hunger, his cities and who can train, taxes, buying grain, and the accounts.
import { FACTION_NAMES, TAX_LEVELS, type HouseOrder, type PlaceId, type RealmView, type TaxLevel } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { account, heading, many, num, purse, signed, sum, unitLabel, type Holding } from './household';
import { button, explained, keyed, type Button, type Page } from './page';

export interface RealmInput {
  readonly player: FactionCode;
  readonly realm: RealmView;
  readonly all: readonly Holding[];
  /** See `askRoom`. */
  readonly room: { readonly room?: number; readonly words: string };
  readonly wrong: string;
  order(o: HouseOrder): void;
  go(place: PlaceId): void;
}

const TAX_WORDS: Readonly<Record<TaxLevel, string>> = { low: 'Low', normal: 'Normal', high: 'High' };
/** Grain he can buy with one press. */
export const AMOUNTS = [50, 100, 200] as const;
/** What is not there at the end of the turn stands in the account under this name. */
const MISSING = 'Missing';

export function realmPage(i: RealmInput): Page {
  const { realm: r, all } = i, price = (grain: number): number => Math.ceil((grain * r.price.coin) / r.price.grain);
  const buy = (grain: number, words: string, key: string, look = ''): Button => {
    const b = keyed(button('', () => i.order({ kind: 'buyGrain', grain }), look), key);
    b.append(words, h('small', { text: `${num(price(grain))} coin` }));
    return b;
  };

  const short = r.starving > 0 ? r.grain.find(l => l.label === MISSING)?.amount ?? 0 : 0;
  const hunger = r.starving > 0 && h('section', { class: 'panel hunger' }, h('p', { class: 'trouble', text: `The grain runs out at the end of this turn. ${many(r.starving, 'man', 'men')} will leave.` }),
    short > 0 && buy(short, `Buy the ${num(short)} grain that is missing`, 'grain:short', 'main'));

  const capitals = all.filter(x => x.at.kind === 'capital'), towns = all.filter(x => x.at.kind === 'town'), able = all.filter(x => x.can > 0).length;
  const row = (x: Holding): HTMLElement => {
    const lord = x.at.kind === 'town' ? capitals.find(c => c.at.region === x.at.region) : undefined;
    const b = keyed(button('', () => i.go(x.at.id), 'city'), `cities:${x.at.id}`);
    b.append(h('span', { class: 'n' }, h('b', { text: x.at.name }), lord && h('small', { text: lord.at.name })), h('span', { text: `${signed(sum(x.city.coin))} coin` }),
      h('span', { text: x.at.kind === 'capital' ? many(x.city.men.now, 'man', 'men') : '' }),
      h('span', { class: x.can ? 'good' : 'quiet', text: x.free ? `${many(x.free, 'slot')} free` : '' }));
    if (x.city.training.length) b.append(h('small', { class: 'busy', text: `Training ${x.city.training.map(t => `${unitLabel(t.t)}, ${many(t.turnsLeft, 'turn')}`).join('; ')}` }));
    return h('li', {}, b);
  };
  const cities = h('section', { class: 'panel cities' }, explained(h('div', { class: 'headline' }, heading('Cities', 'cities'), h('b', { class: able ? 'good' : 'quiet', text: able ? `${num(able)} can train now` : 'None can train now' })),
    'Coin\tWhat the city brings next turn.\nMen\tWho can be recruited in the region. Its towns draw on the same men.\nSlots\tHow many more units it can train at a time. It is bright when there are coin and men for one.'),
    h('ul', {}, ...capitals.map(row)), towns.length > 0 && h('h3', { text: 'Towns' }), towns.length > 0 && h('ul', {}, ...towns.map(row)));

  const taxes = h('section', { class: 'panel' }, explained(heading('Taxes', 'tax'), 'Coin and men are what the next turn brings at each setting. One setting holds for the whole realm. It counts when you end the turn, so until then you can change it freely.\nHigh\tMore coin now. Fewer men grow up, and each region holds fewer.\nLow\tLess coin. More men grow up, and each region holds more.'),
    h('div', { class: 'three' }, ...TAX_LEVELS.map(level => {
      const b = keyed(button('', () => { if (level !== r.tax) i.order({ kind: 'tax', level }); }, level === r.tax ? 'picked' : ''), `tax:${level}`);
      b.setAttribute('aria-pressed', String(level === r.tax));
      b.append(TAX_WORDS[level], h('small', { text: `${signed(r.taxes[level].coin)} coin` }), h('small', { text: `${signed(r.taxes[level].men)} men` }));
      return b;
    })));

  // As much as fits, or as much as his coin buys. With fixed amounts beside it, so that he need not spend it all.
  const { room, words } = i.room, most = room === undefined ? 0 : Math.min(room, Math.floor((r.treasury.coin * r.price.grain) / r.price.coin));
  const grain = h('section', { class: 'panel' }, explained(heading('Buy grain', 'grain'), 'Traders sell at a poor price, and nobody buys grain from you yet. Your granaries hold only so much: what is over that at the end of the turn rots.'),
    room === undefined && words ? h('p', { text: words }) : h('div', { class: 'three' }, ...AMOUNTS.filter(n => room === undefined || n < most).map(n => buy(n, `${n} grain`, `grain:${n}`)), most > 0 && buy(most, `${num(most)} grain, ${most === room ? 'all that fits' : 'all you can pay'}`, 'grain:most', 'all')));

  return {
    title: FACTION_NAMES[i.player], backLabel: 'Back to map', cls: 'house', wrong: i.wrong, tools: [purse(r)],
    body: [...(hunger ? [hunger] : []), h('div', { class: 'cols' }, h('div', {}, cities), h('div', {}, taxes, grain, h('section', { class: 'panel two' }, account('Coin next turn', r.coin), account('Grain next turn', r.grain))))],
  };
}
