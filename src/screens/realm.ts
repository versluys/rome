// The panel of his whole realm (#306): hunger, his cities, who can train, build and grow, taxes, buying grain, and the accounts.
import { FACTION_NAMES, TAX_LEVELS, type HouseOrder, type PlaceId, type PlaceView, type RealmView, type Standing, type TaxLevel } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { endSection } from './ending';
import { accounts, heading, many, num, purse, signed, sum, unitLabel, type Holding } from './household';
import { HAMMER, TOWN } from './building-icons';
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
  /** How near he is to winning or losing (#344). Missing while the map does not tell of it. */
  readonly standing?: Standing;
  readonly wrong: string;
  order(o: HouseOrder): void;
  go(place: PlaceId, key?: string): void;
  /** The window with all his armies (#341). Missing while the map does not tell of them. */
  readonly armies?: () => void;
  /** The window with the whole supply chain (#359), from this button. Missing while the map does not tell of it. */
  readonly arsenal?: (from: string) => void;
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
  const idle = r.idle ?? [], of = new Map(all.map(x => [x.at.id, x]));
  const grows = idle.filter(p => of.get(p)?.city.growth?.next?.ok === true), builds = idle.filter(p => of.get(p)?.city.buildings?.some(b => b.next?.ok === true) ?? true), canGrow = new Set(grows), canBuild = new Set(builds);
  const sign = (what: 'grow' | 'build', said = true): HTMLElement => h('span', { class: 'pic hammer', ...(said ? { role: 'img', 'aria-label': `can ${what}` } : { 'aria-hidden': 'true' }), style: what === 'grow' ? TOWN : HAMMER });
  const row = (x: Holding): HTMLElement => {
    const lord = x.at.kind === 'town' ? capitals.find(c => c.at.region === x.at.region) : undefined;
    const b = keyed(button('', () => i.go(x.at.id), 'city'), `cities:${x.at.id}`);
    b.append(h('span', { class: 'n' }, h('b', {}, x.at.name, canGrow.has(x.at.id) && sign('grow'), canBuild.has(x.at.id) && sign('build')), lord && h('small', { text: lord.at.name })), h('span', { text: `${signed(sum(x.city.coin))} coin` }),
      h('span', { text: x.at.kind === 'capital' ? many(x.city.men.now, 'man', 'men') : '' }),
      h('span', { class: x.can ? 'good' : 'quiet', text: x.free ? `${many(x.free, 'slot')} free` : '' }));
    if (x.city.training.length) b.append(h('small', { class: 'busy', text: `Training ${x.city.training.map(t => `${unitLabel(t.t)}, ${many(t.turnsLeft, 'turn')}`).join('; ')}` }));
    if (x.city.work) b.append(h('small', { class: 'busy', text: `Building ${x.city.work.building}, ${many(x.city.work.turnsLeft, 'turn')}` }));
    if (x.city.growth?.now) b.append(h('small', { class: 'busy', text: `Growing to size ${x.city.growth.now.size}, ${many(x.city.growth.now.turnsLeft, 'turn')}` }));
    return h('li', {}, b);
  };
  const cities = h('section', { class: 'panel cities' }, explained(h('div', { class: 'headline' }, heading('Cities', 'cities'), h('b', { class: able ? 'good' : 'quiet', text: able ? `${num(able)} can train now` : 'None can train now' })),
    'Coin\tWhat the city brings next turn.\nMen\tWho can be recruited in the region. Its towns draw on the same men.\nSlots\tHow many more units it can train at a time. It is bright when there are coin and men for one.\nHammer\tNothing is going up there, and you can pay for a building.\nHouses\tIt can grow by a size now, and you can pay for it.'),
    h('ul', {}, ...capitals.map(row)), towns.length > 0 && h('h3', { text: 'Towns' }), towns.length > 0 && h('ul', {}, ...towns.map(row)));

  // The way to the next city that has nothing to do, the largest first. One he has given work drops out of it. Growing comes first,
  // because it is rare and took turns to earn. It takes one of the two rows, so that the window stays as long as it was.
  const first = grows.slice(0, builds.some(p => !canGrow.has(p)) ? NEXT_TO_BUILD / 2 : NEXT_TO_BUILD), then = builds.filter(p => !first.includes(p)).slice(0, NEXT_TO_BUILD - first.length);
  const chip = (what: 'grow' | 'build') => (p: PlaceId): Button => { const b = keyed(button('', () => i.go(p, what === 'grow' ? 'growth' : 'building')), `${what === 'grow' ? 'grow' : 'idle'}:${p}`); b.append(h('span', {}, sign(what, false), of.get(p)?.at.name ?? '')); b.setAttribute('aria-label', `${of.get(p)?.at.name} can ${what}`); return b; };
  const work = idle.length > 0 && h('section', { class: 'panel idle' }, explained(h('div', { class: 'headline' }, heading('Build and grow', 'idle'), h('b', { class: 'good', text: [grows.length && `${num(grows.length)} can grow`, builds.length && `${num(builds.length)} can build`].filter(Boolean).join(', ') })),
    `Nothing is going up there, and you can pay for it. Houses stand for a city that can grow by a size, a hammer for one that can build. A press takes you there.${idle.length > first.length + then.length ? '\nThe largest are here. In the list of cities all of them have the same marks.' : ''}`),
    h('div', { class: 'three' }, ...first.map(chip('grow')), ...then.map(chip('build'))));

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

  const trade = i.trade && tradeSection({ player: i.player, all, places: i.places, trade: i.trade, turn: (to, open) => i.order({ kind: 'trade', to, open }), ...(i.arsenal && { arsenal: () => i.arsenal!('trade:arsenal') }) });

  return {
    title: FACTION_NAMES[i.player], backLabel: 'Back to map', cls: 'house', wrong: i.wrong, tools: [...(i.arsenal ? [keyed(button('Arsenal', () => i.arsenal!('arsenal'), 'toarmies'), 'arsenal', 'Your metal from the mine to the men: what flows, what is missing, and what would mend it.')] : []), ...(i.armies ? [keyed(button('Armies', i.armies, 'toarmies'), 'armies', 'Your generals, armies and fleets, and who is inside your cities.')] : []), purse(r)],
    body: [...(hunger ? [hunger] : []), h('div', { class: 'cols' }, h('div', {}, cities), h('div', {}, work, taxes, grain, trade, accounts(r.coin, r.grain), i.standing && endSection(i.standing, i.player)))],
  };
}
