// The window with everything the player has under arms (#341): his generals, armies, fleets, and who is inside his
// cities. The list and its order come from the engine through the map. Nothing here gives an order.
import { TYPES } from '../data/units';
import { hurt } from '../render/campaign/roster';
import { damage, SHIP_ICON } from '../render/campaign/sea';
import { EAGLE_D, ICONS } from '../render/hud/icons';
import { colorsOf } from '../render/style/palettes';
import type { UnitClass } from '../shared/battle';
import type { CampaignUnit, ForceView, PlaceId, PlaceView, Ship, SideId } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { apart } from '../ui/names';
import { faceOf } from '../ui/faces';
import { joinTips } from '../ui/tip';
import { eliteMark, elitesIn, isElite, leadOf, ledBy, theElite, wreath } from './elites';
import { fullMen, heading, many, num, unitLabel } from './household';
import { cap, KEEPS, kitMarks, kitWords } from './smiths';
import { button, explained, keyed, type Button, type Page } from './page';

export interface ArmiesInput {
  readonly player: SideId;
  /** Missing while the map does not tell of them. */
  readonly forces?: readonly ForceView[];
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  /** The elite of his faction. Missing while it has none. */
  readonly elite?: string;
  /** What is unfolded: the keys of the buttons that unfold. */
  readonly open: ReadonlySet<string>;
  /** The empty place he picked, to go to it. */
  readonly empty: PlaceId | null;
  fold(key: string): void;
  pickEmpty(place: PlaceId): void;
  /** Close the window and show it on the map. Missing when the map cannot. */
  readonly show?: (f: ForceView) => void;
  city(place: PlaceId, key: string): void;
}

const men = (units: readonly CampaignUnit[]): number => units.reduce((n, u) => n + u.men, 0);
const clsOf = (t: string): UnitClass => TYPES[t as keyof typeof TYPES]?.cls ?? 'inf';
export interface Strength { readonly men: number; readonly full: number }
/** An old save may hold more men than a type has today, so it is never over full. */
const strength = (units: readonly CampaignUnit[]): Strength => ({ men: men(units), full: units.reduce((n, u) => n + Math.max(u.men, fullMen(u.t)), 0) });
/** "512 of 640", or "640 men" when nobody is missing. */
const ofFull = (s: Strength): string => (s.men < s.full ? `${num(s.men)} of ${num(s.full)}` : many(s.men, 'man', 'men'));

/** What there is of each kind, in the order of the list. */
export function kinds<T extends { readonly t: string }>(all: readonly T[]): readonly { readonly t: string; readonly of: readonly T[] }[] {
  const by = new Map<string, T[]>();
  for (const x of all) by.set(x.t, [...(by.get(x.t) ?? []), x]);
  return [...by].map(([t, of]) => ({ t, of }));
}

// ---- pictures: the outlines of the unit cards, as masks, so that no page is made from strings ----

const mask = (svg: string, look: string): string => `--i:url("data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', `<svg xmlns="http://www.w3.org/2000/svg" ${look}`))}")`;
const LINE = 'fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round"', SOLID = 'fill="#000"';
const PIN = '<svg viewBox="0 0 32 32"><path fill-rule="evenodd" d="M16 2a10 10 0 0 0-10 10c0 7 10 18 10 18s10-11 10-18A10 10 0 0 0 16 2zM16 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/></svg>';
const PICTURES = {
  ...Object.fromEntries((Object.keys(ICONS) as UnitClass[]).map(c => [c, mask(ICONS[c], c === 'cap' ? SOLID : LINE)])) as Record<UnitClass, string>,
  ship: mask(SHIP_ICON, LINE), captain: mask(`<svg viewBox="0 0 32 32"><path d="${EAGLE_D}"/></svg>`, SOLID), pin: mask(PIN, SOLID),
};
const picture = (of: keyof typeof PICTURES, cls = 'pic'): HTMLElement => h('span', { class: cls, 'aria-hidden': 'true', style: PICTURES[of] });
const star = (): HTMLElement => picture('cap', 'pic star');
const bar = (part: number, cls = ''): HTMLElement => h('span', { class: `meter ${cls}`.trim(), 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(part > 0 ? 4 : 0, Math.min(100, Math.round(part * 100)))}%` }));

// ---- what every card is made of ----

const HURT = { Hurt: 'More than a tenth of the men are gone.', Mauled: 'Half of the men or more are gone.' } as const;
const DAMAGE = { Damaged: 'More than a tenth of the hulls are gone.', Wrecked: 'Half of the hulls or more are gone.' } as const;
const woe = (word: string): string => (word === '' ? '' : word === 'Hurt' || word === 'Damaged' ? 'hurt' : 'hurt bad');

/** One kind of troops or ships in a card. */
const tile = (pic: keyof typeof PICTURES, n: number, label: string, says: string, part: number, word: string, tip: string, marks: readonly (HTMLElement | false)[] = [], best = false): HTMLElement =>
  h('span', { class: `kind ${woe(word)}${best ? ' best' : ''}`.trim(), 'data-tip': tip }, picture(pic, 'pic badge'), h('span', { class: 'what' }, h('b', { text: num(n) }), ` ${label}`), h('span', { class: 'says' }, says, ...marks), bar(part));
const troopTile = ({ t, of }: { t: string; of: readonly CampaignUnit[] }): HTMLElement => {
  const s = strength(of), word = hurt(s), kit = kitWords(of);
  return tile(clsOf(t), of.length, unitLabel(t), ofFull(s), s.men / s.full, word, joinTips(`${unitLabel(t)}\t${many(of.length, 'unit')}, ${num(s.men)} of ${num(s.full)} men.`, word && `${word}\t${HURT[word]}`, kit && `${cap(kit)}\t${KEEPS}`), [eliteMark(of.slice(0, 1), false), kitMarks(of, false)], isElite({ t }));
};
const hullOf = (ships: readonly Ship[]): number => (ships.length ? Math.round(ships.reduce((n, x) => n + x.hull, 0) / ships.length) : 0);
type Squadron = NonNullable<ForceView['ships']>[number];
const shipTile = ({ of }: { of: readonly Squadron[] }): HTMLElement => {
  const hull = hullOf(of), label = of[0]!.label, word = damage({ hull });
  return tile('ship', of.length, label, `Hulls ${hull}%${word && `, ${word.toLowerCase()}`}`, hull / 100, word, joinTips(`${label}\t${many(of.length, 'squadron')}, hulls at ${hull} of 100.`, word && `${word}\t${DAMAGE[word]}`));
};
/** One unit or squadron, when the card is unfolded. */
const single = (pic: keyof typeof PICTURES, name: string, says: string, part: number, word: string, marks: readonly (HTMLElement | false)[] = [], best = false): HTMLElement =>
  h('li', { class: `${woe(word)}${best ? ' best' : ''}`.trim() }, picture(pic, 'pic badge'), h('span', { class: 'nm', text: name }), h('span', { class: 'ct' }, says, word && h('small', { text: ` ${word}` }), ...marks), bar(part));

const words = (all: readonly { readonly t: string; readonly of: readonly unknown[] }[], label: (t: string) => string): string => all.map(k => `${label(k.t)} ${num(k.of.length)}`).join(', ');

/** Everything on the page that one press can lead to. */
const see = (el: HTMLElement | undefined): void => { el?.scrollIntoView({ block: 'start' }); el?.focus({ preventScroll: true }); };

export function armiesPage(i: ArmiesInput): Page {
  const base = { title: 'Your armies', backLabel: 'Back to map', cls: 'house' } as const;
  if (!i.forces) return { ...base, body: [h('section', { class: 'panel' }, h('p', { text: 'The map does not tell of your armies.' }))] };
  const all = i.forces, armies = all.filter(f => f.kind === 'army'), fleets = all.filter(f => f.kind === 'fleet'), inside = all.filter(f => f.kind === 'garrison'), c = colorsOf(i.player);
  /** Few armies leave room for the garrisons under them, beside each other. */
  const few = armies.length < 4, none = (n: number): string => (n ? '' : ' none');
  const cards = new Map<ForceView, HTMLElement>(), keyOf = (f: ForceView): string => `${f.kind}:${f.id ?? f.place}`;
  const card = (f: ForceView, cls: string, ...kids: (Node | string | false | undefined)[]): HTMLElement => { const el = h('li', { class: cls, tabindex: '-1' }, ...kids); cards.set(f, el); return el; };

  const toMap = (f: ForceView, label = 'Show on map'): Button | false => {
    if (!i.show) return false;
    const b = keyed(button('', () => i.show!(f), 'tomap'), `map:${keyOf(f)}`);
    b.setAttribute('aria-label', `${label}: ${f.name}`);
    b.append(picture('pin'), label);
    return b;
  };
  /** The row of kinds is what unfolds the single ones. */
  const folds = (f: ForceView, tiles: readonly HTMLElement[], says: string, singles: () => readonly HTMLElement[]): (HTMLElement | false)[] => {
    const key = `units:${keyOf(f)}`, open = i.open.has(key), b = keyed(button('', () => i.fold(key), 'kinds'), key);
    b.setAttribute('aria-expanded', String(open));
    b.setAttribute('aria-label', `${f.name}: ${says}`);
    b.append(...tiles);
    return [b, open && h('ul', { class: 'singles' }, ...singles())];
  };
  const pace = (f: ForceView, what: string): HTMLElement | false => f.left !== undefined && h('span', { class: 'pace' }, f.left ? `${what} left ${f.left}%` : `No ${what.toLowerCase()} left`, bar(f.left / 100));
  /** Where it is, and where it is going. */
  const whereabouts = (f: ForceView, goes: string): HTMLElement => h('small', { class: 'at' }, cap(f.where), f.going !== undefined && h('b', { text: `, ${goes} ${f.going}` }));

  /** His own, or any his men have, when no city of his offers one. */
  const elite = i.elite ?? all.flatMap(f => f.units).find(isElite)?.t;
  /** Elites that no general leads: in a city they wait for one. */
  const alone = (f: ForceView): HTMLElement | false => { const n = leadOf(f).alone, u = elitesIn(f.units)[0]; return n > 0 && !!u && h('small', { class: 'leads alone' }, wreath(), f.kind === 'garrison' ? `${cap(theElite(u.t))} wait for a general` : `No general leads ${theElite(u.t)}`); };
  // The generals first: they are what he looks for.
  const generals = all.flatMap(f => f.generals.map((name, n) => ({ name, f, first: n === 0, leads: n < elitesIn(f.units).length }))), home = generals.filter(g => g.f.kind === 'garrison').length;
  const general = ({ name, f, first, leads }: (typeof generals)[number]): HTMLElement => {
    const s = strength(f.units), go = i.show, face = faceOf(name), b = keyed(button('', () => (go ? go(f) : see(cards.get(f))), 'general'), `general:${name}`, go ? 'Show on the map.' : undefined);
    b.setAttribute('aria-label', `${name}, ${f.where}${elite === undefined ? '' : leads ? `, leads ${theElite(elite)}` : ', has room for an elite'}`);
    b.append(face ? h('img', { class: 'face', src: face, alt: '' }) : star(), h('span', { class: 'n' }, ...(name.startsWith('General ') ? [h('span', { class: 'rank', text: 'General ' }), name.slice(8)] : [name])), h('small', { class: 'at' }, cap(f.where), f.going !== undefined && h('b', { text: `, to ${f.going}` })),
      h('small', { class: `men ${woe(hurt(s))}`.trim(), text: f.kind === 'garrison' ? `${ofFull(s)} inside` : first ? `Leads ${ofFull(s)}` : `With ${f.name}` }), elite !== undefined && ledBy(elite, leads) || '', bar(s.men / s.full, woe(hurt(s))));
    return h('li', {}, b);
  };
  const h2 = { generals: heading('Generals', 'generals'), armies: heading('Armies', 'armies'), fleets: heading('Fleets', 'fleets'), garrisons: heading('Garrisons', 'garrisons') };
  const leaders = h('section', { class: generals.length ? 'leaders' : 'panel leaders none' }, h2.generals, generals.length ? h('ul', {}, ...generals.map(general)) : h('p', { text: 'You have no general.' }));

  const army = (f: ForceView): HTMLElement => {
    const s = strength(f.units), word = hurt(s), ks = kinds(f.units), led = f.generals.length > 0;
    return card(f, led ? 'force led' : 'force',
      h('div', { class: 'head' }, picture(led ? 'cap' : 'captain', 'pic pennon'), h('div', { class: 'who' }, h('h3', { text: f.name }), whereabouts(f, f.going?.startsWith('the ') ? 'to join' : 'marches to'),
        f.generals.length > 1 && h('small', { class: 'also' }, star(), `Also ${f.generals.slice(1).join(', ')}`), alone(f)), toMap(f)),
      h('div', { class: 'state' }, h('span', { class: `men ${woe(word)}`.trim() }, h('b', { text: num(s.men) }), s.men < s.full ? ` of ${num(s.full)} men` : ' men', word && h('strong', { text: word }), bar(s.men / s.full)), pace(f, 'March'), f.stand && h('span', { class: 'stand', text: 'Stands to fight' })),
      ...folds(f, ks.map(troopTile), [words(ks, unitLabel), f.units.some(isElite) && 'with an elite', kitWords(f.units)].filter(Boolean).join(', '), () => f.units.map((u, n) => { const x = strength([u]); return single(clsOf(u.t), apart(f.units.map(o => o.name))[n]!, `${num(x.men)}/${num(x.full)}`, x.men / x.full, hurt(x), [eliteMark([u]), kitMarks([u])], isElite(u)); })));
  };
  const MARKS = `Hurt\t${HURT.Hurt}\nMauled\t${HURT.Mauled}`;
  const field = h('section', { class: `panel armies${none(armies.length)}` }, explained(h2.armies, `Star\tA general leads it. An eagle stands for a captain.\nHeir\tEach heir leads the main army in person at the start. An heir whose army is lost gets away to the nearest city of that side with a few of the guard. Any other general can die.\n${elite === undefined ? '' : 'Wreath\tAn elite unit. Each general leads one at most, so an army has room for as many as it has generals. A city keeps one until a general fetches it.\n'}March left\tHow much of this turn's march it still has.\nStands to fight\tIt does not run from an army far bigger.\n${MARKS}\nPress the troops of an army to see each unit.`, 'near'),
    armies.length ? h('ul', { class: 'forces' }, ...armies.map(army)) : h('p', { text: 'You have no army in the field.' }));

  const fleet = (f: ForceView): HTMLElement => {
    const ships = f.ships ?? [], ks = kinds(ships), on = armies.find(a => a.aboard && a.id === f.carrying);
    return card(f, 'force',
      h('div', { class: 'head' }, picture('ship', 'pic pennon'), h('div', { class: 'who' }, h('h3', { text: f.name }), whereabouts(f, 'sails to')), toMap(f)),
      h('div', { class: 'state' }, h('span', { class: 'load' }, ...(on ? ['Carries ', on.generals.length > 0 && star(), h('b', { text: on.name }), `, ${many(men(on.units), 'man', 'men')}`].filter((x): x is string | HTMLElement => !!x) : [f.room ? `Nobody aboard, room for ${num(f.room)} men` : 'Nobody aboard'])), pace(f, 'Voyage')),
      ...folds(f, ks.map(shipTile), words(ks, t => ships.find(x => x.t === t)!.label), () => ships.map(x => single('ship', x.name, `${x.hull}%`, x.hull / 100, damage(x)))));
  };
  const sea = h('section', { class: `panel fleets${none(fleets.length)}` }, fleets.length ? explained(h2.fleets, `Voyage left\tHow far it can still sail this turn.\nDamaged\t${DAMAGE.Damaged}\nWrecked\t${DAMAGE.Wrecked}\nPress the ships to see each squadron.`, 'near') : h2.fleets,
    fleets.length ? h('ul', { class: 'forces' }, ...fleets.map(fleet)) : h('p', { text: 'You have no fleet.' }));

  // An empty capital stands among the garrisons: with it he would lose the region. Empty towns are told together.
  const kindOf = (f: ForceView) => i.places.get(f.place!), capitalOf = (f: ForceView): string | undefined => [...i.places.values()].find(p => p.kind === 'capital' && p.region === kindOf(f)?.region)?.name;
  const isCapital = (f: ForceView): boolean => kindOf(f)?.kind === 'capital';
  /** The towns of a region come right after its capital. The regions stay in the order of the list, by their strongest place. */
  const regionOf = (f: ForceView): string => kindOf(f)?.region ?? f.place!, byRegion = (fs: readonly ForceView[]): ForceView[] => [...new Set(fs.map(regionOf))].flatMap(r => { const here = fs.filter(f => regionOf(f) === r); return [...here.filter(isCapital), ...here.filter(f => !isCapital(f))]; });
  const manned = byRegion(inside.filter(f => f.units.length)), open = inside.filter(f => !f.units.length), bare = open.filter(isCapital), towns = byRegion(open.filter(f => !isCapital(f)));
  const toCity = (f: ForceView, label: string): Button => { const key = `city:${f.place}`, b = keyed(button(label, () => i.city(f.place!, key), 'tocity'), key); b.setAttribute('aria-label', `Open city: ${f.name}`); return b; };
  const townOf = (f: ForceView): string => { const lord = capitalOf(f); return lord ? `Town of ${lord}` : 'Town'; };
  const garrison = (f: ForceView): HTMLElement => {
    const s = strength(f.units), word = f.units.length ? hurt(s) : '';
    return card(f, `post ${woe(word)}`.trim(), h('div', { class: 'who' }, h('h3', {}, f.name, h('small', { text: isCapital(f) ? 'Capital' : townOf(f) })),
      f.generals.length > 0 && h('div', { class: 'gs' }, ...f.generals.map(g => h('span', {}, star(), g))),
      f.units.length ? h('small', {}, h('b', { text: ofFull(s) }), word && h('strong', { text: word }), eliteMark(f.units), kitMarks(f.units), `: ${words(kinds(f.units), unitLabel)}`) : h('small', { class: 'flag', text: 'Nobody guards it' }), alone(f)),
    toCity(f, 'City'), toMap(f, 'Map'));
  };
  const picked = towns.find(f => f.place === i.empty), listed = i.open.has('empty');
  const more = keyed(button(listed ? 'Close' : 'Pick one', () => i.fold('empty'), 'pickone'), 'empty');
  more.setAttribute('aria-expanded', String(listed));
  const nobody = towns.length > 0 && h('div', { class: 'nobody' }, h('div', { class: 'headline' }, ...(picked && listed ? [h('h3', {}, picked.name, h('small', { text: townOf(picked) })), toCity(picked, 'City'), toMap(picked, 'Map')] : [h('h3', { text: `${many(towns.length, 'town')} with nobody inside` })]), more),
    !listed ? h('p', { class: 'quiet', text: `${towns.map(f => f.name).join(', ')}.` }) : h('div', { class: 'chips' }, ...towns.map(f => { const on = f === picked, b = keyed(button(f.name, () => i.pickEmpty(f.place!), on ? 'picked' : ''), `empty:${f.place}`); b.setAttribute('aria-pressed', String(on)); return b; })));
  const posts = h('section', { class: 'panel garrisons' }, explained(h2.garrisons, `City\tOpens its panel, where you train men and send them out.\nAn enemy who marches into a place with nobody inside takes it. With a capital goes its region.\n${MARKS}`, 'near'),
    !inside.length ? h('p', { text: 'You hold no city and no town.' }) : !manned.length && h('p', { class: 'flag', text: 'Nobody is inside any of your cities.' }),
    bare.length + manned.length > 0 && h('ul', { class: 'posts' }, ...bare.map(garrison), ...manned.map(garrison)), nobody);

  const total = (n: number, one: string, more_: string, says: string, short: string, to: HTMLElement, key: string, tip?: string): Button => {
    const b = keyed(button('', () => see(to), 'total'), `to:${key}`, tip);
    b.append(h('span', {}, h('b', { text: num(n) }), ` ${n === 1 ? one : more_}`), h('small', { class: 'long', text: says }), h('small', { class: 'short', 'aria-hidden': 'true', text: short }));
    return b;
  };
  const atSea = armies.filter(a => a.aboard).length, out = generals.length - home;
  const sum = all.reduce((n, f) => n + men(f.units), 0);
  return {
    ...base, cls: 'house war', under: sum ? `${many(sum, 'man', 'men')} under arms` : 'Nobody under arms',
    tools: [h('nav', { class: 'totals', 'aria-label': 'Your forces', style: `--lead:${c.lead};--on:${c.ink}` },
      total(generals.length, 'general', 'generals', [out && `${num(out)} in the field`, home && `${num(home)} in a city`].filter(Boolean).join(', ') || 'None', [out && `${num(out)} field`, home && `${num(home)} city`].filter(Boolean).join(', ') || 'None', h2.generals, 'generals'),
      total(armies.length, 'army', 'armies', atSea ? `${num(atSea)} aboard ship` : armies.length ? 'On land' : 'None', atSea ? `${num(atSea)} aboard` : armies.length ? 'On land' : 'None', h2.armies, 'armies'),
      total(fleets.length, 'fleet', 'fleets', fleets.length ? many(fleets.reduce((n, f) => n + (f.ships?.length ?? 0), 0), 'squadron') : 'None', fleets.length ? many(fleets.reduce((n, f) => n + (f.ships?.length ?? 0), 0), 'squad.', 'squad.') : 'None', h2.fleets, 'fleets'),
      total(manned.length, 'garrison', 'garrisons', open.length ? `${num(open.length)} empty` : 'None empty', open.length ? `${num(open.length)} empty` : 'None empty', h2.garrisons, 'garrisons'))],
    body: [h('div', { class: few ? 'forcesof few' : 'forcesof', style: `--lead:${c.lead};--on:${c.ink}` }, leaders, h('div', { class: 'cols' }, h('div', {}, field), h('div', {}, sea, posts)))],
  };
}
