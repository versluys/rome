// The panel of one capital or town (#306): what it can train, who is in training, its men, losses, garrison and income.
import type { CampaignUnit, HouseOrder, PlaceId, RealmView, RecruitOffer } from '../shared/campaign';
import { TYPES } from '../data/units';
import { h } from '../ui/aar/dom';
import { term } from '../ui/tip';
import { accounts, around, fullMen, heading, many, num, purse, signed, unitLabel, type Holding } from './household';
import { button, explained, keyed, type Page } from './page';
import { storesOf, type TradeBook } from './trade';

export interface CityInput {
  readonly here: Holding;
  /** All his places, in the order of `holdings`. */
  readonly all: readonly Holding[];
  readonly realm: RealmView;
  /** What is on the road to it. Missing while the map does not tell. */
  readonly trade?: TradeBook;
  /** Why the last order was refused. */
  readonly wrong: string;
  order(o: HouseOrder): void;
  /** Ask before men are sent home, or before coin is lost. */
  dismiss(u: CampaignUnit): void;
  cancel(training: number, name: string): void;
  /** Units inside that he picked, to send them out as an army. */
  readonly picked: ReadonlySet<number>;
  pick(units: readonly number[]): void;
  sendOut(): void;
  /** `key`: where the keyboard goes on the new page. */
  go(place: PlaceId | null, key?: string): void;
}

/** Offers that are refused for one and the same reason share one line under the table. If it is so for all, the prices still stand. */
export function sortOffers(offers: readonly RecruitOffer[]): { readonly rows: readonly RecruitOffer[]; readonly notes: readonly string[]; readonly own: ReadonlySet<RecruitOffer> } {
  const same = new Map<string, RecruitOffer[]>();
  for (const o of offers) if (o.ok !== true) same.set(o.ok, [...(same.get(o.ok) ?? []), o]);
  const shared = [...same].filter(([, os]) => os.length > 1), all = shared.find(([, os]) => os.length === offers.length);
  if (all) return { rows: offers, notes: [all[0]], own: new Set() };
  const gone = new Set(shared.flatMap(([, os]) => os));
  return { rows: offers.filter(o => !gone.has(o)), notes: shared.map(([why, os]) => `${os.map(o => unitLabel(o.t)).join(', ')}: ${why}`), own: new Set(offers.filter(o => o.ok !== true && !gone.has(o))) };
}

export function cityPage(i: CityInput): Page {
  const { at, city: c, free } = i.here, near = around(i.all, at.id), lord = i.all.find(x => x.at.kind === 'capital' && x.at.region === at.region);
  const { rows, notes, own } = sortOffers(c.offers), bronze = rows.some(o => o.bronze);
  const offer = (o: RecruitOffer) => {
    const go = keyed(button('Train', () => i.order({ kind: 'recruit', place: at.id, t: o.t }), 'main'), `train:${o.t}`);
    go.disabled = o.ok !== true;
    go.setAttribute('aria-label', `Train ${unitLabel(o.t)}`);
    return h('tr', {}, h('th', { scope: 'row' }, unitLabel(o.t), own.has(o) && h('small', { class: 'why', text: String(o.ok) })),
      h('td', { text: num(o.coin) }), bronze && h('td', { text: o.bronze ? num(o.bronze) : '' }), h('td', { text: num(o.men) }), h('td', { text: num(o.grain) }), h('td', { text: num(o.turns) }), h('td', {}, go));
  };
  const head = (text: string, tip: string) => h('th', { scope: 'col' }, term(text, tip, true));
  const train = h('section', { class: 'panel train' }, c.slots ? h('table', {}, h('thead', {}, h('tr', {}, h('td', {}, heading('Train', 'train')), head('Coin', 'Paid once, when the training begins.'), bronze && head('Bronze', 'Taken once, when the training begins: out of the stores here, and then out of those of your nearest cities that your own land joins to this one.'), head('Men', 'How many men of the region it takes. Horsemen and nobles count for more than one.'), head('Grain', 'What the unit eats every turn once it is trained.'), head('Turns', 'After so many turns the unit joins the garrison here. Call it out on the map.'), h('td', {}))), h('tbody', {}, ...rows.map(offer))) : heading('Train', 'train'),
    ...notes.map(t => h('p', { class: 'why', text: t })));
  const next = near.free && keyed(button(`Next that can train: ${near.free.at.name}`, () => i.go(near.free!.at.id, 'training:next'), 'wide'), 'training:next');
  const training = h('section', { class: 'panel' }, explained(h('div', { class: 'headline' }, heading('In training', 'training'), c.slots > 0 && h('b', { class: i.here.can ? 'good' : 'quiet', text: free ? `${num(free)} of ${num(c.slots)} free` : 'None free' })), `How many units can train here at a time depends on the size of the city.\nCancel\tIn the turn it began, ${bronze ? 'coin, bronze' : 'coin'} and men come back. Later the men do, and the coin${bronze ? ' and the bronze do' : ' does'} not.`),
    c.training.length > 0 && h('ul', { class: 'units' }, ...c.training.map(t => {
      const stop = keyed(button('Cancel', () => i.cancel(t.id, t.name)), `training:${t.id}`);
      stop.setAttribute('aria-label', `Cancel the ${t.name}`);
      return h('li', {}, h('span', {}, t.name, h('small', { text: `Ready in ${many(t.turnsLeft, 'turn')}` })), stop);
    })), next);
  const men = c.men.most > 0 && h('section', { class: 'panel' }, explained(h('div', { class: 'headline' }, heading('Men to recruit', 'men'), h('span', {}, h('b', { text: num(c.men.now) }), ` of ${num(c.men.most)}, `, h('b', { class: c.men.grows < 0 ? 'flag' : '', text: signed(c.men.grows) }), ' next turn')),
    `${lord && lord.at.id !== at.id ? `All places in the region of ${lord.at.name} draw on the same men.` : 'All places in the region draw on the same men.'} They grow back each turn, faster with low taxes. With high taxes a region holds fewer, and those over that number leave.`));
  let refill: Node | false = false;
  if (c.refill) {
    const r = c.refill, b = keyed(button('', () => i.order({ kind: 'refill', place: at.id, units: r.units })), 'refill:all');
    b.append('Make up losses', h('small', { text: `${many(r.coin, 'coin', 'coin')}, ${r.bronze ? `${num(r.bronze)} bronze, ` : ''}${many(r.men, 'man', 'men')}` }));
    b.disabled = r.ok !== true;
    refill = h('section', { class: 'panel' }, explained(h('div', { class: 'headline' }, heading('Losses', 'refill'), b), `Fills up the units inside and your armies that stand here, at once. If ${r.bronze ? 'coin, bronze' : 'coin'} or men run short, as many as there are. An army that takes in men marches no more this turn.`), r.ok !== true && h('p', { class: 'why', text: r.ok }));
  }
  const units = at.garrison?.units ?? [], picked = units.filter(u => i.picked.has(u.id)), led = picked.some(u => TYPES[u.t as keyof typeof TYPES]?.cls === 'cap') ? 'under a general' : 'under a captain';
  // Send men out (Eric, Dec 24): pick them, and one press puts them on the map as an army.
  const everybody = keyed(button(picked.length === units.length ? 'Pick none' : 'Pick all', () => i.pick(picked.length === units.length ? [] : units.map(u => u.id))), 'pick:all');
  const send = keyed(button(picked.length ? `Send out ${many(picked.length, 'unit')} ${led}` : 'Pick units to send out', () => i.sendOut(), 'main'), 'sendout');
  send.disabled = !picked.length;
  const inside = h('section', { class: 'panel' }, explained(heading('Inside', 'inside'), 'They guard the place and eat every turn.\nSend out\tThe units you pick stand on the map as an army of their own. Rested men can march at once. Men who came in this turn march next turn. Without a general a captain leads them, and his rally in battle reaches less far and lifts less.\nSend home\tThe unit is gone for good and eats no more. In your own land its men can be recruited again.'),
    units.length > 0 && h('div', { class: 'send' }, send, units.length > 1 && everybody),
    units.length ? h('ul', { class: 'units' }, ...units.map(u => {
      const b = keyed(button('Send home', () => i.dismiss(u)), `inside:${u.id}`), full = fullMen(u.t);
      b.setAttribute('aria-label', `Send the ${u.name} home`);
      const on = i.picked.has(u.id), who = keyed(button('', () => i.pick(on ? picked.filter(x => x !== u).map(x => x.id) : [...picked, u].map(x => x.id)), `who${on ? ' on' : ''}`), `pick:${u.id}`);
      who.setAttribute('aria-pressed', String(on));
      who.append(h('span', {}, u.name, h('small', { text: `${u.name.includes(unitLabel(u.t)) ? '' : `${unitLabel(u.t)}, `}${u.men < full ? `${num(u.men)} of ${num(full)} men` : many(u.men, 'man', 'men')}` })));
      return h('li', {}, who, b);
    })) : h('p', { text: 'Nobody guards it.' }));
  const brings = accounts(c.coin, c.grain);
  const step = (to: Holding | undefined, sign: string, says: string, key: string) => {
    if (!to) return [];
    const b = keyed(button(sign, () => i.go(to.at.id, key), 'step'), key, `${says}: ${to.at.name}`);
    b.setAttribute('aria-label', `${says}: ${to.at.name}`);
    return [b];
  };
  const steps = [...step(near.before, '\u2039', 'The city before', 'before'), ...step(near.after, '\u203a', 'The next city', 'after')];
  return {
    title: at.name, backLabel: 'Back to map', cls: 'house', wrong: i.wrong,
    under: at.kind === 'capital' ? 'Capital' : lord ? `Town in the ${lord.at.name} region` : 'Town',
    tools: [...steps, purse(i.realm, () => i.go(null))],
    body: [h('div', { class: 'cols' }, h('div', {}, train, storesOf(i.here, i.trade)), h('div', {}, ...[c.slots > 0 && training, men, refill, inside, brings].filter((x): x is HTMLElement => !!x)))],
  };
}
