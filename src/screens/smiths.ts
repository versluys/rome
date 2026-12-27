// What foundries and forges bring to the panels (#359): goods in words, the marks for arms and armor on a unit, the choice of
// them when men are trained, and arming those who stand in a city. Every number and reason comes from the engine.
import type { Kit } from '../shared/battle';
import type { CampaignUnit, CityView, Good, Goods, KitOffer, RecruitOffer } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { KIT_ICON } from './building-icons';
import { heading, many, num, unitLabel } from './household';
import { button, explained, keyed, type Button } from './page';

export type Piece = KitOffer['piece'];
export const PIECES: readonly Piece[] = ['arms', 'armor'];
export const GOODS: readonly Good[] = ['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'];
export const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** "a", "a and b", "a, b and c". */
export const listed = (x: readonly string[]): string => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);
export const goodsOf = (g: Goods | undefined): Good[] => GOODS.filter(k => g?.[k]);
/** "6 iron and 2 bronze". */
export const goodsWords = (g: Goods | undefined): string => listed(goodsOf(g).map(k => `${num(g![k]!)} ${k}`));

// ---- marks ----

export const pieceMark = (p: Piece, cls = ''): HTMLElement => h('span', { class: `pic piece ${cls}`.trim(), 'aria-hidden': 'true', style: KIT_ICON[p] });
/** A unit, or one that is still in training. */
type Wearer = Pick<CampaignUnit, 'kit'>;
const having = (units: readonly Wearer[], p: Piece): number => units.filter(u => u.kit?.[p]).length;
/** In words: "with arms and armor" for one unit, "arms in 2 of 5" for several of which not all have them. Empty when none has any. */
export function kitWords(units: readonly Wearer[]): string {
  const whole = PIECES.filter(p => units.length > 0 && having(units, p) === units.length), some = PIECES.filter(p => { const n = having(units, p); return n > 0 && n < units.length; });
  return [whole.length && `with ${listed(whole)}`, ...some.map(p => `${p} in ${num(having(units, p))} of ${num(units.length)}`)].filter(Boolean).join(', ');
}
export const KEEPS = 'They keep them until the unit is gone.';
/** A sword and a breastplate, for one unit or for several of a kind. With a number when not all of them have it. Nothing when none has. */
export function kitMarks(units: readonly Wearer[], tip = true): HTMLElement | false {
  const words = kitWords(units);
  return words !== '' && h('span', { class: 'kit', role: 'img', 'aria-label': words, ...(tip && { 'data-tip': `${cap(words)}\t${KEEPS}` }) },
    ...PIECES.flatMap(p => { const n = having(units, p); return n ? [h('span', {}, pieceMark(p), n < units.length && num(n))] : []; }));
}

// ---- when men are trained ----

/** Whether the panel of a city speaks of arms and armor at all. */
export const kitsTold = (offers: readonly RecruitOffer[]): boolean => offers.some(o => o.kits?.length);
/** What he picked and this type can have. */
export const wanted = (o: RecruitOffer, kit: Kit): readonly KitOffer[] => (o.kits ?? []).filter(k => kit[k.piece]);
export const kitOf = (pieces: readonly Piece[]): Kit => Object.fromEntries(PIECES.filter(p => pieces.includes(p)).map(p => [p, true])) as Kit;

/** "8 arms, 24 coin". */
export const priceWords = (k: Pick<KitOffer, 'piece' | 'need' | 'coin'>): string => `${num(k.need)} ${k.piece}${k.coin ? `, ${num(k.coin)} coin` : ''}`;
const sameDoes = (offers: readonly RecruitOffer[], p: Piece): string | undefined => { const all = new Set(offers.flatMap(o => o.kits?.filter(k => k.piece === p).map(k => k.does) ?? [])); return all.size === 1 ? [...all][0] : undefined; };
/** Arms, armor or both for everybody he trains, until he takes them back. Both off is the plain way. */
export function kitChoice(offers: readonly RecruitOffer[], kit: Kit, pick: (k: Kit) => void): HTMLElement | false {
  if (!kitsTold(offers)) return false;
  const told = PIECES.filter(p => offers.some(o => o.kits?.some(k => k.piece === p)));
  // What a piece does is told once beside the choice, when it is the same for all of them.
  const says = PIECES.filter(p => kit[p]).flatMap(p => { const does = sameDoes(offers, p); return does ? [does] : []; });
  return h('div', { class: 'with', role: 'group', 'aria-label': 'Train them with' }, h('span', { text: 'With' }), ...told.map(p => {
    const on = !!kit[p], b = keyed(button('', () => pick(kitOf(PIECES.filter(x => (x === p ? !on : kit[x])))), `give${on ? ' on' : ''}`), `train:with:${p}`);
    b.setAttribute('aria-pressed', String(on));
    b.append(pieceMark(p), cap(p));
    return b;
  }), says.length > 0 && h('small', { text: says.join(' ') }));
}
/** Under the name of a type, while he trains with arms or armor: what it takes and does, or why it cannot be. */
export const kitLines = (o: RecruitOffer, kit: Kit, offers: readonly RecruitOffer[]): HTMLElement[] => wanted(o, kit).map(k => (k.ok === true
  ? h('small', { class: 'adds' }, pieceMark(k.piece), h('span', {}, priceWords(k), sameDoes(offers, k.piece) === undefined && h('i', { text: `. ${k.does}` })))
  : h('small', { class: 'why', text: k.ok })));

// ---- those who stand there ----

export interface ArmingInput {
  readonly city: CityView;
  /** Everybody who stands there: the garrison, and his armies at the place. */
  readonly units: readonly CampaignUnit[];
  /** All of them are listed, and not only the first. */
  readonly open: boolean;
  unfold(): void;
  /** The piece a gap in the arsenal speaks of: whoever gets it first stands on top. */
  readonly first?: Piece;
  /** What the last tap here did. */
  readonly did: string;
  one(unit: number, piece: Piece): void;
  /** Those the engine named for one piece, all in one order. */
  all(units: readonly number[], piece: Piece): void;
  /** To the whole supply chain. Missing while the map does not tell of it. */
  readonly arsenal?: () => void;
}
/** So many stand by name before the others unfold. */
export const ARM_ROWS = 4;

/** Arming the men in a city, or nothing where nobody lacks anything or nobody has heard of a forge. */
export function armingOf(i: ArmingInput): HTMLElement | false {
  const all = i.city.equipAll, order = (i.first === 'armor' ? (['armor', 'arms'] as const) : PIECES).flatMap(p => all?.[p]?.units ?? []), rank = (u: CampaignUnit): number => { const n = order.indexOf(u.id); return n < 0 ? order.length : n; };
  const lacks = [...i.units].sort((a, b) => rank(a) - rank(b)).flatMap(u => { const k = i.city.equip?.[u.id]; return k?.length ? [{ u, k }] : []; });
  const did = i.did !== '' && h('p', { class: 'did', role: 'status', text: i.did });
  if (!lacks.length) return did && h('section', { class: 'panel arming' }, heading('Arm the men', 'arming'), did);
  /** The one that takes least says best how much is missing. */
  const least = (of: typeof lacks, before = ''): string => {
    const { u, k } = of.flatMap(x => x.k.map(k => ({ u: x.u, k }))).reduce((a, b) => (b.k.need < a.k.need ? b : a)), why = String(k.ok);
    // How much it takes is that of one unit, so it says which one.
    return /^It takes \d/.test(why) ? `${before ? `${before} for ` : ''}${u.name}: ${why}` : `${before ? `${before}: ` : ''}${why}`;
  };
  const can = lacks.filter(x => x.k.some(k => k.ok === true)), pieces = PIECES.filter(p => can.some(x => x.k.some(k => k.piece === p && k.ok === true)));
  const tip = 'Arms let men hit harder, and armor keeps more of them alive. They come out of the stores here, and then out of those of your nearest cities that your own land joins to this one.\nThe men keep them until the unit is gone, and an army that is armed can still march this turn.\nFor 2 of 14\tWhen arms or coin run short, those who are worth most in battle get them. They stand first here.';
  const head = (n: string): Node => explained(h('div', { class: 'headline' }, heading('Arm the men', 'arming'), h('span', { class: 'quiet', text: n })), tip);
  if (!can.length) {
    return h('section', { class: 'panel arming' }, head(many(lacks.length, 'unit')), did, h('p', { class: 'why', text: least(lacks) }), i.arsenal && keyed(button('See your arsenal', i.arsenal, 'wide'), 'arming:arsenal'));
  }
  const both = PIECES.flatMap(p => {
    const a = all?.[p], n = a?.units.length ?? 0, of = lacks.filter(x => x.k.some(k => k.piece === p)).length;
    if (!a || !n || of < 2) return [];
    const b = keyed(button('', () => i.all(a.units, p)), `arming:all:${p}`), words = priceWords({ piece: p, need: a.need, ...(a.coin !== undefined && { coin: a.coin }) }), who = n < of ? `${num(n)} of ${num(of)}` : `all ${num(of)}`;
    b.append(h('span', {}, pieceMark(p), `${cap(p)} for ${who}`), h('small', { text: words }));
    b.setAttribute('aria-label', `${cap(p)} for ${who} units, ${words}`);
    return [b];
  });
  const give = (u: CampaignUnit, k: KitOffer): Button => {
    const b = keyed(button('', () => i.one(u.id, k.piece), 'give'), `arming:${k.piece}:${u.id}`);
    b.append(h('span', {}, pieceMark(k.piece), num(k.need)), h('small', { text: k.coin ? `${num(k.coin)} coin` : k.piece }));
    b.setAttribute('aria-label', `Give the ${u.name} ${priceWords(k)}. ${k.ok === true ? k.does : k.ok}`);
    b.disabled = k.ok !== true;
    return b;
  };
  const shown = i.open ? can : can.slice(0, ARM_ROWS), more = can.length - shown.length, rest = lacks.filter(x => !can.includes(x));
  return h('section', { class: 'panel arming' }, head(`${num(can.length)} can be armed`), did, both.length > 0 && h('div', { class: 'both' }, ...both), ...PIECES.flatMap(p => { const a = all?.[p]; return a?.units.length && a.ok !== true ? [h('p', { class: 'why', text: `For all: ${a.ok}` })] : []; }),
    h('ul', { class: 'units' }, ...shown.map(({ u, k }) => h('li', {}, h('span', {}, u.name, h('small', {}, `${u.name.includes(unitLabel(u.t)) ? '' : `${unitLabel(u.t)}, `}${many(u.men, 'man', 'men')}`, kitMarks([u]))), h('span', { class: 'gives' }, ...PIECES.flatMap(p => { const x = k.find(o => o.piece === p); return !pieces.includes(p) ? [] : [x ? give(u, x) : h('i')]; }))))),
    more > 0 && keyed(button(`Show ${num(more)} more`, i.unfold, 'wide'), 'arming:more'),
    // A piece nobody here can have is told once, and not beside each of them.
    ...PIECES.filter(p => !pieces.includes(p)).flatMap(p => { const of = lacks.map(x => ({ u: x.u, k: x.k.filter(k => k.piece === p) })).filter(x => x.k.length); return of.length ? [h('p', { class: 'why', text: least(of, cap(p)) })] : []; }),
    rest.length > 0 && h('p', { class: 'why', text: `${many(rest.length, 'more unit')}. ${least(rest)}` }));
}

// ---- in the panel of the buildings ----

export type Smith = NonNullable<CityView['smiths']>[number];
/** What a foundry or forge makes next turn and out of what, and why it does not make more. */
export const smithLines = (s: Smith | undefined, full = false): HTMLElement[] => (s ? [
  ...(goodsOf(s.makes).length ? [h('p', { class: 'makes' }, 'Next turn ', h('b', { text: goodsWords(s.makes) }), ` out of ${goodsWords(s.uses)}.`)] : []),
  ...(s.why ? [h('p', { class: full ? 'filled' : 'idles', text: s.why })] : []),
] : []);
