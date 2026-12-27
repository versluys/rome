// The elites on the panels (#359; Eric, Dec 26: "All four picks: A, D, G and J, one per general"): the wreath, the picture, what each
// of them is, the card in a city, and who leads one. Which elite a faction has comes from the offers of its cities, so one that
// waits for its rule in battle shows nowhere until the engine offers it. Every reason is the engine's.
import { TYPES } from '../data/units';
import { ELITE_ICON, ELITE_WORDS } from '../render/style/elite-sign';
import type { UnitType } from '../shared/battle';
import type { Building, CampaignUnit, ForceView, Goods, RecruitOffer } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { term } from '../ui/tip';
import { picture } from './buildings';
import { KIT_ICON } from './building-icons';
import { many, num, unitLabel, type Holding } from './household';
import { button, keyed, type Button } from './page';
import sealed from './elites/al_sealed.webp';
import mourned from './elites/hc_mourned.webp';
import bolts from './elites/rr_bolts.webp';
import whistle from './elites/ta_whistle.webp';

type Typed = { readonly t: string };
const types: Readonly<Record<string, UnitType | undefined>> = TYPES, typeOf = (t: string): UnitType | undefined => types[t];
export const isElite = (u: Typed): boolean => !!typeOf(u.t)?.elite;
export const elitesIn = <T extends Typed>(units: readonly T[]): T[] => units.filter(isElite);
/** The elite of the player, out of what his cities offer. Nothing while his has to wait. */
export const eliteOf = (all: readonly Holding[]): string | undefined => all.flatMap(x => x.city.offers).find(isElite)?.t;
/** "the Long Bolts", "the Mourned", as the engine says it. */
export const theElite = (t: string): string => `the ${unitLabel(t).replace(/^The /, '')}`;
/** The metal in its price. It wears it already. */
export const metalOf = (t: string): Goods => { const c = typeOf(t)?.cost; return { ...(c?.bronze && { bronze: c.bronze }), ...(c?.arms && { arms: c.arms }), ...(c?.armor && { armor: c.armor }) }; };

/** From docs/units/elite-options.md. `is` and `loses` are a sentence each, `saying` is what people tell of them. */
interface Lore { readonly pic: string; readonly saying: string; readonly is: string; readonly loses: string }
const LORE: Readonly<Record<string, Lore>> = {
  rr_bolts: { pic: bolts, saying: 'They built the bridge at noon. At dusk they turned its winches on the far bank.', is: `Bridge builders with bolt shooters. They hit through armor from ${typeOf('rr_bolts')!.mis!.range} m, farther than any bow.`, loses: 'Beaten by horse that reaches them, and by Legions.' },
  ta_whistle: { pic: whistle, saying: 'The captain\u2019s arrow screams. Where it lands, thirty more are already on the way.', is: 'Horse archers. They shoot as they ride, and stay out of reach.', loses: 'Beaten by archers on foot, and by a phalanx or Legions they cannot get away from.' },
  al_sealed: { pic: sealed, saying: 'The smith closes them in at dawn. Only he can let them out.', is: 'Men shut in iron from head to foot. Arrows and most foot can hardly hurt them.', loses: 'Beaten by heavy horse, by clubs, and by two units at once.' },
  hc_mourned: { pic: mourned, saying: 'Their funeral was held before they left. Nobody is waiting for them.', is: 'Clubs swung with both hands. They hit hardest in the charge, and most foot cannot stand it.', loses: 'Beaten by Legions, Warbands and Ward Shields that hold, and by any two units that work together.' },
};
export const loreOf = (t: string): Lore | undefined => LORE[t];
/** The men themselves. */
export const portrait = (t: string, cls = ''): HTMLElement | false => { const l = LORE[t]; return !!l && h('span', { class: `portrait ${cls}`.trim(), 'aria-hidden': 'true' }, h('i', { style: `background-image:url("${l.pic}")` })); };

// ---- the wreath ----

export const wreath = (cls = ''): HTMLElement => h('span', { class: `pic wreath ${cls}`.trim(), 'aria-hidden': 'true', style: ELITE_ICON });
const LED = 'Each general leads one unit of them at most.';
/** On every row and card with an elite in it. With a number when there are several. Nothing when there is none. */
export function eliteMark(units: readonly Typed[], tip = true): HTMLElement | false {
  const n = elitesIn(units).length;
  return n > 0 && h('span', { class: 'kit laurel', role: 'img', 'aria-label': n > 1 ? `${num(n)} elite units` : ELITE_WORDS, ...(tip && { 'data-tip': `${ELITE_WORDS}\t${LED}` }) }, h('span', {}, wreath(), n > 1 && num(n)));
}

// ---- one for each general ----

export interface Lead { readonly generals: number; readonly elites: number; /** Generals who lead none yet. */ readonly room: number; /** Elites nobody leads. */ readonly alone: number }
/** One for each general, as `UnitType.elite` says. */
export const leadOf = (f: Pick<ForceView, 'generals' | 'units'>): Lead => { const generals = f.generals.length, elites = elitesIn(f.units).length; return { generals, elites, room: Math.max(0, generals - elites), alone: Math.max(0, elites - generals) }; };
/** Beside a general: the elite he leads, or the room for one. `t`: the elite of his faction. */
export const ledBy = (t: string, leads: boolean): HTMLElement => h('small', { class: `leads${leads ? ' on' : ''}` }, wreath(), leads ? unitLabel(t) : 'Room for an elite');
/** All his generals in a row of wreaths, struck gold for each who leads one. */
export function wreaths(forces: readonly ForceView[]): { readonly generals: number; readonly led: number } {
  return forces.map(leadOf).reduce((n, l) => ({ generals: n.generals + l.generals, led: n.led + l.generals - l.room }), { generals: 0, led: 0 });
}

// ---- in a city ----

/** Where a way leads when something is missing. */
export interface Ways {
  building(b: Building): void;
  /** A part of this page. */
  part(key: string): void;
  arsenal?(from: string): void;
  armies?(from: string): void;
  realm(): void;
}
/** The place where he comes closest to one: it can be trained, or only metal, coin or men are missing, or a building. */
export function nearest(all: readonly Holding[]): { readonly at: Holding; readonly offer: RecruitOffer } | undefined {
  const forge = (x: Holding): number => x.city.buildings?.find(b => b.building === 'forge')?.level ?? 0, rank = (x: { at: Holding; offer: RecruitOffer }): number => (x.offer.ok === true ? 0 : !x.offer.lacks ? 1 : x.offer.lacks.here ? 4 - forge(x.at) : 9);
  return all.flatMap(at => { const offer = at.city.offers.find(isElite); return offer ? [{ at, offer }] : []; }).sort((a, b) => rank(a) - rank(b))[0];
}
/** What the card shows for the one thing that is missing, and what a press does. */
export function wayTo(o: RecruitOffer, w: Ways): { readonly go: () => void; readonly pic?: Building } | undefined {
  const why = o.ok === true ? '' : o.ok, key = 'elite:way';
  if (o.lacks) return o.lacks.here ? { go: () => w.building(o.lacks!.building), pic: o.lacks.building } : undefined;
  if (/can draw on/.test(why)) return w.arsenal && { go: () => w.arsenal!(key), pic: 'forge' };
  if (/wait for a general/.test(why)) return w.armies && { go: () => w.armies!(key) };
  if (/^It costs .* coin/.test(why)) return { go: w.realm };
  if (/ men, and the region has /.test(why)) return { go: () => w.part('men') };
  if (/at a time\.$/.test(why)) return { go: () => w.part('training') };
  return undefined;
}

export interface EliteInput {
  readonly offer: RecruitOffer;
  /** All of it shows. Folded, it says who they are and what is missing. */
  readonly open: boolean;
  fold(): void;
  train(): void;
  readonly ways: Ways;
  /** Everybody he has, to tell which generals lead one. Missing while the map does not tell. */
  readonly forces?: readonly ForceView[];
  /** Why the last order from this card was refused. */
  readonly wrong: string;
}

export const priceOf = (o: RecruitOffer): { readonly text: string; readonly says: string; readonly pic?: string; readonly tip?: string }[] => {
  const metal = metalOf(o.t);
  return [{ text: num(o.coin), says: 'coin' }, ...(metal.bronze ? [{ text: num(metal.bronze), says: 'bronze' }] : []), ...(['arms', 'armor'] as const).flatMap(g => (metal[g] ? [{ text: num(metal[g]!), says: g, pic: KIT_ICON[g] }] : [])),
    { text: num(o.men), says: 'men', tip: 'So many men of the region it takes to find them. Not all are good enough.' }, { text: num(o.grain), says: 'grain a turn' }, { text: num(o.turns), says: 'turns' }];
};

/** The elite of the faction in one of its capitals: who they are, what they take, and the one thing that is missing. */
export function eliteCard(i: EliteInput): HTMLElement {
  const { offer: o } = i, name = unitLabel(o.t), lore = LORE[o.t], ready = o.ok === true, way = wayTo(o, i.ways);
  const head = keyed(button('', () => i.fold(), 'who-they-are'), 'elite:open');
  head.setAttribute('aria-expanded', String(i.open));
  head.setAttribute('aria-label', `${name}, your elite. ${lore?.is ?? ''}${i.open && lore ? ` ${lore.loses}` : ''}`);
  head.append(portrait(o.t) || '', h('span', { class: 'nm' }, wreath(), name), h('span', { class: 'is' }, lore?.is ?? '', i.open && !!lore && h('span', { class: 'loses', text: lore.loses })));
  const count = i.forces && wreaths(i.forces);
  const generals = (): Button | false => {
    if (!count?.generals || !i.ways.armies) return false;
    const b = keyed(button('', () => i.ways.armies!('elite:generals'), 'pips-row'), 'elite:generals');
    b.append(h('span', { class: 'pipset', 'aria-hidden': 'true' }, ...Array.from({ length: Math.min(6, count.generals) }, (_, n) => wreath(n < count.led ? 'on' : ''))), h('small', { text: count.led === count.generals ? (count.led === 1 ? 'Your general leads one' : 'All your generals lead one') : count.generals === 1 ? 'Your general has room for one' : `${num(count.led)} of ${many(count.generals, 'general')} ${count.led === 1 ? 'leads' : 'lead'} one` }));
    return b;
  };
  let act: HTMLElement;
  if (ready) {
    act = keyed(button('', () => i.train(), 'main'), `train:${o.t}`);
    act.append(`Train ${theElite(o.t)}`);
  } else if (way) {
    act = keyed(button('', way.go, 'who opens'), 'elite:way');
    act.append(way.pic ? picture(way.pic) : wreath(), h('span', {}, h('small', { class: 'lack', text: String(o.ok) })));
  } else act = h('p', { class: 'why', text: String(o.ok) });
  return h('section', { class: `panel elite${ready ? ' ready' : ''}${i.open ? ' whole' : ''}` }, h('div', { 'data-k': 'elite', tabindex: '-1' }, head),
    i.open && lore && h('p', { class: 'saying', text: lore.saying }),
    i.open && h('ul', { class: 'price', 'aria-label': 'What they take' }, ...priceOf(o).map(p => h('li', {}, p.pic && h('span', { class: 'pic', 'aria-hidden': 'true', style: p.pic }), h('b', { text: p.text }), ' ', p.tip ? term(p.says, p.tip, true) : p.says))),
    i.wrong !== '' && h('p', { class: 'why', role: 'alert', text: i.wrong }), act, i.open && generals());
}
