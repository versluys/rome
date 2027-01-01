// The panel of one capital or town (#306): what it can train, what it builds, who is in training, its men, losses, garrison and income.
import type { Kit } from '../shared/battle';
import type { Building, CampaignUnit, ForceView, HouseOrder, PlaceId, RealmView, RecruitOffer } from '../shared/campaign';
import { TYPES } from '../data/units';
import { h } from '../ui/aar/dom';
import { apart } from '../ui/names';
import { term } from '../ui/tip';
import { accounts, around, fullMen, heading, many, num, purse, signed, unitLabel, type Holding } from './household';
import { buildingsOf, picture } from './buildings';
import { eliteCard, eliteMark, elitesIn, isElite, leadOf, theElite, wreath, type Ways } from './elites';
import { growthOf, type Garden } from './growth';
import { button, explained, keyed, type Page } from './page';
import { roadsOf, type Paver } from './roads';
import { armingOf, cap, kitChoice, kitLines, kitMarks, kitOf, kitsTold, listed, wanted, type Piece } from './smiths';
import { storesOf, type TradeBook } from './trade';
import { soldier } from './unit-pictures';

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
  /** The building he looks at. Null: none picked yet. `jump`: he comes from a unit that needs it, so the page goes there. */
  readonly building: Building | null;
  look(b: Building, jump?: boolean): void;
  erect(b: Building): void;
  grow(): void;
  /** To the panel of how it grows. */
  toGrowth(): void;
  /** Stop what is going up, or stop growing. */
  abandon(): void;
  /** Its roads: have one paved, or give that up. */
  readonly paver: Paver;
  /** Units inside that he picked, to send them out as an army. */
  readonly picked: ReadonlySet<number>;
  pick(units: readonly number[]): void;
  sendOut(): void;
  /** Arms, armor or both for whom he trains, until he takes them back. */
  readonly kit: Kit;
  pickKit(k: Kit): void;
  /** Everybody who stands there: the garrison, and his armies at the place. */
  readonly present: readonly CampaignUnit[];
  /** Arms for one unit there, or for as many of these as there is enough for. */
  equip(units: readonly number[], piece: Piece): void;
  /** Whether all who can be armed are listed. */
  readonly allArmed: boolean;
  /** The piece a gap in the arsenal sent him here for. */
  readonly armFirst?: Piece;
  /** What the last tap on arms or armor did. */
  readonly armed: string;
  unfoldArming(): void;
  /** To the whole supply chain of the realm. Missing while the map does not tell of it. */
  readonly arsenal?: (from: string) => void;
  /** To the window with all his armies, at his generals. Missing while the map does not tell of them. */
  readonly armies?: (from: string) => void;
  /** All his forces, to tell which generals lead an elite. */
  readonly forces?: readonly ForceView[];
  /** The card of the elite: all of it shows, or only who they are. Null: he has not said, so it does when they can be trained. */
  readonly eliteOpen: boolean | null;
  foldElite(open: boolean): void;
  /** Where the last order was given, when its refusal has to stand there and not on top. */
  readonly wrongAt: 'elite' | 'sendout' | null;
  trainElite(t: string): void;
  /** The elite that waits inside goes to the general at the gate. */
  fetch(units: readonly number[]): void;
  /** Down to a part of this page. */
  jump(key: string): void;
  /** `key`: where the keyboard goes on the new page. */
  go(place: PlaceId | null, key?: string): void;
}

export interface Offers {
  readonly rows: readonly RecruitOffer[];
  /** Under the table: who cannot be trained, and the one reason they share. `who` is empty when it is all of them. `building`: what would open them. */
  readonly notes: readonly { readonly who: string; readonly why: string; readonly building: Building | null }[];
  /** The rows with a reason of their own. */
  readonly own: ReadonlySet<RecruitOffer>;
}
/**
 * The table holds whom this place can train, now or once there is coin or men for them. Whoever lacks a building stands under it,
 * with the way to that building. Of the rest, those refused for one and the same reason share a line. If that is all of the rest, their rows
 * and prices stay, so that nothing moves under the finger when the last slot is taken.
 */
export function sortOffers(offers: readonly RecruitOffer[]): Offers {
  const group = (of: readonly RecruitOffer[]): [string, RecruitOffer[]][] => { const same = new Map<string, RecruitOffer[]>(); for (const o of of) if (o.ok !== true) same.set(o.ok, [...(same.get(o.ok) ?? []), o]); return [...same]; };
  const note = ([why, os]: [string, RecruitOffer[]]): Offers['notes'][number] => ({ who: os.map(o => unitLabel(o.t)).join(', '), why, building: os[0]!.lacks?.here ? os[0]!.lacks.building : null });
  const lacks = (o: RecruitOffer): boolean => !!o.lacks, rest = offers.filter(o => !lacks(o));
  // What he can do something about comes first.
  const missing = group(offers.filter(lacks)).map(note), under = [...missing.filter(n => n.building), ...missing.filter(n => !n.building)], shared = group(rest).filter(([, os]) => os.length > 1), all = shared.find(([, os]) => os.length === rest.length);
  if (all) return { rows: rest, notes: [{ who: '', why: all[0], building: null }, ...under], own: new Set() };
  const gone = new Set(shared.flatMap(([, os]) => os)), rows = rest.filter(o => !gone.has(o));
  return { rows, notes: [...shared.map(note), ...under], own: new Set(rows.filter(o => o.ok !== true)) };
}

export function cityPage(i: CityInput): Page {
  const { at, city: c, free } = i.here, near = around(i.all, at.id), lord = i.all.find(x => x.at.kind === 'capital' && x.at.region === at.region);
  const best = c.offers.find(isElite), { rows, notes, own } = sortOffers(c.offers.filter(o => o !== best)), bronze = rows.some(o => o.bronze);
  const offer = (o: RecruitOffer) => {
    const with_ = wanted(o, i.kit), kit = kitOf(with_.map(k => k.piece));
    const go = keyed(button('Train', () => i.order({ kind: 'recruit', place: at.id, t: o.t, ...(with_.length > 0 && { kit }) }), 'main'), `train:${o.t}`);
    go.disabled = o.ok !== true || with_.some(k => k.ok !== true);
    go.setAttribute('aria-label', `Train ${unitLabel(o.t)}${with_.length ? ` with ${with_.map(k => k.piece).join(' and ')}` : ''}`);
    return h('tr', {}, h('th', { scope: 'row' }, soldier(o.t, at.faction), unitLabel(o.t), own.has(o) && h('small', { class: 'why', text: String(o.ok) }), ...(o.ok === true ? kitLines(o, i.kit, rows) : [])),
      h('td', { text: num(o.coin) }), bronze && h('td', { text: o.bronze ? num(o.bronze) : '' }), h('td', { text: num(o.men) }), h('td', { text: num(o.grain) }), h('td', { text: num(o.turns) }), h('td', {}, go));
  };
  const head = (text: string, tip: string) => h('th', { scope: 'col' }, term(text, tip, true));
  const wants = (n: Offers['notes'][number]): HTMLElement => {
    // Short of bronze: the arsenal shows where it is broken.
    if (!n.building && i.arsenal && /\bbronze\b/.test(n.why)) {
      const go = keyed(button('', () => i.arsenal!('train:arsenal'), 'who opens'), 'train:arsenal', 'See your arsenal.');
      go.append(picture('foundry'), h('span', {}, n.who || 'See your arsenal', h('small', { text: n.why })));
      return go;
    }
    if (!n.building || !c.buildings) return h('p', { class: 'why', text: n.who ? `${n.who}: ${n.why}` : n.why });
    const b = n.building, go = keyed(button('', () => i.look(b, true), 'who opens'), `train:needs:${n.who}`);
    go.append(picture(b), h('span', {}, n.who, h('small', { text: n.why }), c.work?.building === b && h('small', { class: 'soon', text: `Level ${c.work.level} is ready in ${many(c.work.turnsLeft, 'turn')}.` })));
    return go;
  };
  const train = h('section', { class: 'panel train' }, rows.length > 0 && kitChoice(rows, i.kit, i.pickKit), rows.length ? h('table', {}, h('thead', {}, h('tr', {}, h('td', {}, heading('Train', 'train')), head('Coin', 'Paid once, when the training begins.'), bronze && head('Bronze', 'Taken once, when the training begins: out of the stores here, and then out of those of your nearest cities that your own land joins to this one.'), head('Men', 'How many men of the region it takes. Horsemen and nobles count for more than one.'), head('Grain', 'What the unit eats every turn once it is trained.'), head('Turns', 'After so many turns the unit joins the garrison here. Call it out on the map.'), h('td', {}))), h('tbody', {}, ...rows.map(offer))) : heading('Train', 'train'),
    ...notes.map(wants));
  // The elite of his faction has a card of its own in a capital. In a town one line tells where it is trained.
  const ways: Ways = { building: b => i.look(b, true), part: k => i.jump(k), realm: () => i.go(null), ...(i.arsenal && { arsenal: i.arsenal }), ...(i.armies && { armies: i.armies }) };
  const elsewhere = (o: RecruitOffer): HTMLElement => {
    const who = [wreath(), h('span', {}, unitLabel(o.t), h('small', { text: String(o.ok) }))];
    if (!lord || lord.at.id === at.id) return h('p', { class: 'why elsewhere' }, ...who);
    const b = keyed(button('', () => i.go(lord.at.id, 'elite'), 'who opens'), 'elite', `To ${lord.at.name}, the capital of this region.`);
    b.append(...who);
    return b;
  };
  const elite = best && (best.lacks && !best.lacks.here ? h('section', { class: 'panel train' }, elsewhere(best)) : eliteCard({ offer: best, open: i.eliteOpen ?? best.ok === true, fold: () => i.foldElite(!(i.eliteOpen ?? best.ok === true)), train: () => i.trainElite(best.t), ways, ...(i.forces && { forces: i.forces }), wrong: i.wrongAt === 'elite' ? i.wrong : '' }));
  const next = near.free && keyed(button(`Next that can train: ${near.free.at.name}`, () => i.go(near.free!.at.id, 'training:next'), 'wide'), 'training:next');
  const kitted = kitsTold(c.offers) || c.training.some(t => t.kit);
  const training = h('section', { class: 'panel' }, explained(h('div', { class: 'headline' }, heading('In training', 'training'), c.slots > 0 && h('b', { class: i.here.can ? 'good' : 'quiet', text: free ? `${num(free)} of ${num(c.slots)} free` : 'None free' })), `How many units can train here at a time depends on the size of the city.\nCancel\tIn the turn it began, ${listed(['coin', ...(bronze ? ['bronze'] : []), ...(kitted ? ['arms', 'armor'] : []), 'men'])} come back. Later the men do, and the coin${kitted ? `, ${bronze ? 'the bronze, ' : ''}the arms and the armor do` : bronze ? ' and the bronze do' : ' does'} not.`),
    c.training.length > 0 && h('ul', { class: 'units' }, ...c.training.map(t => {
      const stop = keyed(button('Cancel', () => i.cancel(t.id, t.name)), `training:${t.id}`);
      stop.setAttribute('aria-label', `Cancel the ${t.name}`);
      return h('li', { class: isElite(t) ? 'best' : '' }, h('span', {}, t.name, h('small', {}, `Ready in ${many(t.turnsLeft, 'turn')}`, eliteMark([t]), kitMarks([t]))), stop);
    })), next);
  const men = c.men.most > 0 && h('section', { class: 'panel' }, explained(h('div', { class: 'headline' }, heading('Men to recruit', 'men'), h('span', {}, h('b', { text: num(c.men.now) }), ` of ${num(c.men.most)}, `, h('b', { class: c.men.grows < 0 ? 'flag' : '', text: signed(c.men.grows) }), ' next turn')),
    `${lord && lord.at.id !== at.id ? `All places in the region of ${lord.at.name} draw on the same men.` : 'All places in the region draw on the same men.'} They grow back each turn, faster with low taxes. With high taxes a region holds fewer, and those over that number leave.`));
  let refill: Node | false = false;
  if (c.refill) {
    const r = c.refill, b = keyed(button('', () => i.order({ kind: 'refill', place: at.id, units: r.units })), 'refill:all');
    b.append('Make up losses', h('small', { text: `${many(r.coin, 'coin', 'coin')}, ${(['bronze', 'arms', 'armor'] as const).map(g => (r[g] ? `${num(r[g]!)} ${g}, ` : '')).join('')}${many(r.men, 'man', 'men')}` }));
    b.disabled = r.ok !== true;
    refill = h('section', { class: 'panel' }, explained(h('div', { class: 'headline' }, heading('Losses', 'refill'), b), `Fills up the units inside and your armies that stand here, at once. If ${['coin', ...(['bronze', 'arms', 'armor'] as const).filter(g => r[g])].join(', ')} or men run short, as many as there are. An army that takes in men marches no more this turn.\nFrom farther away\tWhen the region has too few men, your other regions send some, if an unbroken chain of your own land leads to them. In one turn the next ones send up to half of their men, those behind them a quarter, and so on.`), !!r.from && h('p', { class: 'quiet', text: `${listed(r.from.map(x => `${num(x.men)} from ${x.name}`))}` }), r.ok !== true && h('p', { class: 'why', text: r.ok }));
  }
  const arming = armingOf({ city: c, units: i.present, open: i.allArmed, unfold: () => i.unfoldArming(), one: (u, p) => i.equip([u], p), all: (us, p) => i.equip(us, p), did: i.armed, ...(i.armFirst && { first: i.armFirst }), ...(i.arsenal && { arsenal: () => i.arsenal!('arming:arsenal') }) });
  const force = i.forces?.find(f => f.kind === 'garrison' && f.place === at.id), units = at.garrison?.units ?? [], picked = units.filter(u => i.picked.has(u.id)), general = picked.some(u => TYPES[u.t as keyof typeof TYPES]?.cls === 'cap'), led = general ? 'under a general' : elitesIn(picked).length ? 'to a general' : 'under a captain';
  // An elite inside goes out only with a general: with one from here, or to one at the gate who leads none.
  const waiting = force ? leadOf(force).alone : 0, gate = (i.forces ?? []).filter(f => f.kind === 'army' && !f.aboard && f.hex === at.hex && leadOf(f).room > 0), theirs = elitesIn(units).slice(0, waiting);
  const fetched = (): HTMLElement | false => {
    if (!theirs.length) return false;
    const b = gate.length ? keyed(button(gate.length === 1 ? `Send to ${gate[0]!.generals[0]}` : 'Send to a general here', () => i.fetch(theirs.slice(0, 1).map(u => u.id)), 'main'), 'inside:fetch') : i.armies && keyed(button('Your generals', () => i.armies!('inside:generals')), 'inside:generals');
    return h('div', { class: 'awaits' }, wreath(), h('p', {}, h('b', { text: `${cap(theElite(theirs[0]!.t))} wait for a general.` }), h('small', { text: gate.length ? 'One with room stands here.' : 'One who leads no elite can fetch them here.' })), b);
  };
  // Send men out (Eric, Dec 24): pick them, and one press puts them on the map as an army.
  const everybody = keyed(button(picked.length === units.length ? 'Pick none' : 'Pick all', () => i.pick(picked.length === units.length ? [] : units.map(u => u.id))), 'pick:all');
  const send = keyed(button(picked.length ? `Send out ${many(picked.length, 'unit')} ${led}` : 'Pick units to send out', () => i.sendOut(), 'main'), 'sendout');
  send.disabled = !picked.length;
  const inside = h('section', { class: 'panel' }, explained(heading('Inside', 'inside'), 'They guard the place and eat every turn.\nSend out\tThe units you pick stand on the map as an army of their own. Rested men can march at once. Men who came in this turn march next turn. Without a general a captain leads them, and his rally in battle reaches less far and lifts less.\nSend home\tThe unit is gone for good and eats no more. In your own land its men can be recruited again.'),
    fetched(), units.length > 0 && h('div', { class: 'send' }, send, units.length > 1 && everybody), i.wrongAt === 'sendout' && i.wrong !== '' && h('p', { class: 'why refused', role: 'alert', text: i.wrong }),
    units.length ? h('ul', { class: 'units' }, ...units.map((u, n) => {
      const name = apart(units.map(o => o.name))[n]!, b = keyed(button('Send home', () => i.dismiss(u)), `inside:${u.id}`), full = fullMen(u.t);
      b.setAttribute('aria-label', `Send the ${name} home`);
      const on = i.picked.has(u.id), who = keyed(button('', () => i.pick(on ? picked.filter(x => x !== u).map(x => x.id) : [...picked, u].map(x => x.id)), `who${on ? ' on' : ''}`), `pick:${u.id}`);
      who.setAttribute('aria-pressed', String(on));
      who.append(soldier(u.t, at.faction) || '', h('span', {}, name, h('small', { text: `${u.name.includes(unitLabel(u.t)) ? '' : `${unitLabel(u.t)}, `}${u.men < full ? `${num(u.men)} of ${num(full)} men` : many(u.men, 'man', 'men')}` })), ...[eliteMark([u]), kitMarks([u])].filter((x): x is HTMLElement => !!x));
      return h('li', { class: isElite(u) ? 'best' : '' }, who, b);
    })) : h('p', { text: 'Nobody guards it.' }));
  const brings = accounts(c.coin, c.grain);
  const step = (to: Holding | undefined, sign: string, says: string, key: string) => {
    if (!to) return [];
    const b = keyed(button(sign, () => i.go(to.at.id, key), 'step'), key, `${says}: ${to.at.name}`);
    b.setAttribute('aria-label', `${says}: ${to.at.name}`);
    return [b];
  };
  const steps = [...step(near.before, '\u2039', 'The city before', 'before'), ...step(near.after, '\u203a', 'The next city', 'after')];
  const garden: Garden = { kind: at.kind, grow: () => i.grow(), jump: () => i.toGrowth(), ...(i.realm.tax !== 'low' && { taxes: () => i.go(null, 'tax') }) };
  // Only the arsenal tells a smithy that is full from one that lacks something.
  const full = new Set(c.smiths?.some(s => s.why) ? i.trade?.chain?.().works.filter(w => w.place === at.id && w.full).map(w => w.building) : []);
  const growth = growthOf(c, garden), building = buildingsOf(c, { garden, picked: i.building, pick: b => i.look(b), erect: b => i.erect(b), abandon: () => i.abandon(), full, ...(best?.lacks?.here && { elite: { building: best.lacks.building, line: () => h('p', { class: 'crowns' }, wreath(), `With level ${best.lacks!.level} it trains ${theElite(best.t)}.`) } }), ...(i.arsenal && { arsenal: () => i.arsenal!('building') }) });
  // On a phone the third column is no box of its own: buildings stand between the units in training and the rest, beside the table.
  const rest = [c.slots > 0 && training, arming, men, refill, inside, roadsOf(c.roads, i.paver), brings].filter((x): x is HTMLElement => !!x);
  return {
    title: at.name, backLabel: 'Back to map', cls: 'house place', wrong: i.wrongAt ? '' : i.wrong,
    under: `${at.kind === 'capital' ? 'Capital' : 'Town'}${c.growth ? `, size ${c.growth.size}` : ''}${lord && at.kind === 'town' ? `${c.growth ? ',' : ''} in the ${lord.at.name} region` : ''}`,
    tools: [...steps, purse(i.realm, () => i.go(null))],
    body: [h('div', { class: `cols${building ? ' built' : ''}`, style: `--n:${rest.length + 2}` }, growth, h('div', {}, best?.lacks?.here !== false && elite, train, best?.lacks?.here === false && elite, storesOf(i.here, i.trade, i.arsenal && (() => i.arsenal!('stores')))), building, h('div', {}, ...rest))],
  };
}
