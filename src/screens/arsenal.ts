// The window with the whole supply chain of the realm (#359; Eric, Dec 25: "view the entire known supply chain and where I have
// capabilities and gaps"). The picture of it is rivers.ts. Under it stand the gaps, the worst first, then what he has, step by step,
// and what he knows of others. Every number and every sentence about a gap is the engine's.
import { FACTION_NAMES, type ForceView, type Good, type PlaceId, type PlaceView, type SupplyGap, type SupplyMine, type SupplyView, type SupplyWorks, type SideId } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { leadOf, metalOf, portrait, theElite, wreath, type nearest } from './elites';
import { BUILDING_ICON, KIT_ICON, MINE } from './building-icons';
import { heading, many, num, unitLabel } from './household';
import { button, explained, keyed, type Button, type Page } from './page';
import { adds, chainPicture, pile, placeOf, totals, type Step } from './rivers';
import { cap, goodsOf, goodsWords, listed } from './smiths';
import type { TradeBook } from './trade';

/** In what order the others stand in the window. Sides that are not among the four peoples come after them. */
const ORDER: readonly SideId[] = ['valley', 'basin', 'southland', 'cascadia'];

export type { Step } from './rivers';

export interface ArsenalInput {
  readonly player: SideId;
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  /** Missing while the map does not tell of it. */
  readonly chain?: SupplyView;
  readonly trade?: TradeBook;
  /** Some of the types his cities train need bronze. */
  readonly bronzeMen: boolean;
  /** The elite of his faction, and the city that comes closest to training one. Missing while it has none. */
  readonly goal?: NonNullable<ReturnType<typeof nearest>>;
  readonly forces?: readonly ForceView[];
  /** What he looks at more closely. Null: all of it. */
  readonly step: Step | null;
  pick(s: Step): void;
  /** `from`: the button he pressed, for the way back. `part`: where on that page. */
  city(place: PlaceId, from: string, part?: string): void;
  realm(from: string, part?: string): void;
  /** Whether the map can show a hex, and the way there. */
  shows(hex: string): boolean;
  /** `key`: the button he pressed, for the way back. */
  show(hex: string, key: string): void;
  readonly armies?: (from: string) => void;
}

const see = (e: HTMLElement): void => { e.scrollIntoView({ block: 'start' }); e.focus({ preventScroll: true }); };
/** Metal for an elite that lies ready names no unit of his. */
const eliteGap = (g: SupplyGap): boolean => g.kind === 'men' && g.unit === undefined && / make one unit of /.test(g.text);
/** The part of a city's page where a gap is mended. */
const partOf = (g: SupplyGap): string | undefined => { const at = placeOf(g); return g.kind === 'men' ? (eliteGap(g) ? 'elite' : g.good === 'armor' ? 'arming:armor' : 'arming:arms') : g.kind !== 'works' && g.kind !== 'idle' ? undefined : at === 'foundry' || at === 'forge' ? `building:${at}` : 'building'; };
/** The steps on the left half of the picture. */
const LEFT: ReadonlySet<Step> = new Set(['copper', 'tin', 'iron', 'foundry']);
const NAMES: Readonly<Record<Step, string>> = { copper: 'Copper', tin: 'Tin', iron: 'Iron', bronze: 'Bronze', arms: 'Arms', armor: 'Armor', foundry: 'Foundries', forge: 'Forges', men: 'Men' };

export function arsenalPage(i: ArsenalInput): Page {
  const base = { title: `Arsenal of ${FACTION_NAMES[i.player]}`, backLabel: 'Back to map', cls: 'house arsenal' } as const, c = i.chain;
  if (!c) return { ...base, body: [h('section', { class: 'panel' }, h('p', { text: 'The map does not tell of your metal.' }))] };
  const name = (p: PlaceId | undefined): string => (p !== undefined && i.places.get(p)?.name) || 'a city', gone = c.gaps.length === 0, whole = gone && c.whole === true, waits = c.waits ?? [];
  /** What he cannot make yet and what it takes. */
  const takes = (of: readonly Good[]): string[] => of.flatMap(g => c.takes?.[g] ?? []);
  const toCity = (place: PlaceId, key: string, part?: string, label = 'City'): Button => { const b = keyed(button(label, () => i.city(place, key, part), 'go'), key); b.setAttribute('aria-label', `Open ${name(place)}`); return b; };
  const toMap = (hex: string, key: string, what: string): Button | false => { if (!i.shows(hex)) return false; const b = keyed(button('Map', () => i.show(hex, key), 'go'), key); b.setAttribute('aria-label', `Show ${what} on the map`); return b; };

  // ---- the gaps ----
  const gap = (g: SupplyGap, n: number, key = `gap:${n}`): HTMLElement => {
    // Men in the field are shown where they stand, and not in the city they should go to.
    const far = g.kind === 'men' && g.hex !== undefined && g.place !== undefined && i.places.get(g.place)?.hex !== g.hex && i.shows(g.hex);
    const to = !far && g.place !== undefined && i.places.get(g.place)?.faction === i.player ? toCity(g.place, key, partOf(g), name(g.place)) : g.hex !== undefined ? toMap(g.hex, key, 'the place') : undefined;
    const sellers = (g.kind === 'source' || g.kind === 'idle') && !to && i.trade ? keyed(button('Trade', () => i.realm(key, 'trade'), 'go'), key) : false;
    return h('li', {}, h('i', { class: 'seal' }, h('span', { text: num(n) })), h('div', {}, h('p', { class: 'wrong', text: g.text }), h('p', { class: 'mend', text: g.mend })), to || sellers);
  };
  const s = i.step, h2 = { gaps: heading(whole ? 'The chain is whole' : !gone ? 'Gaps' : waits.length ? 'On its way' : 'Not whole yet', 'gaps'), step: heading(s ? NAMES[s] : 'What you have', 'arsenal:step'), others: heading('What others have', 'others'), goal: heading('What it is for', 'goal') };
  const good = (g: string) => c.goods.find(x => x.good === g), at = (b: 'foundry' | 'forge') => c.works.filter(w => w.building === b);
  const { men } = c, carry = (p: 'arms' | 'armor'): string => `${num(men[p])} of ${many(men.units, 'unit')} ${p === 'arms' ? 'carry' : 'wear'} ${p}`;
  /** What a whole chain gives: the reward for closing the last gap. */
  const strength = (['arms', 'armor', 'bronze'] as const).flatMap(g => { const x = good(g); return x && (x.made || x.now) ? [h('li', {}, h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: g === 'bronze' ? BUILDING_ICON.foundry : KIT_ICON[g] }), h('span', { class: 'what' }, h('b', { text: `${num(x.made)} ${g} a turn` }), h('small', { text: `${num(x.now)} in store${g === 'bronze' ? '' : `, ${carry(g)}`}` })))] : []; });
  /** Nothing to do but wait: how many turns, what it is, and where. */
  const wait = (w: (typeof waits)[number], n: number): HTMLElement => h('li', {}, h('i', { class: 'turns', 'aria-hidden': 'true', text: w.turns === undefined ? '' : num(w.turns) }), h('span', { class: 'what' }, h('b', { text: w.text })),
    w.place !== undefined && i.places.get(w.place)?.faction === i.player ? toCity(w.place, `wait:${n}`, undefined, name(w.place)) : w.hex !== undefined && toMap(w.hex, `wait:${n}`, 'the place'));
  const lacks = takes(['arms', 'armor', 'bronze']);
  const gaps = h('section', { class: `panel gaps${whole ? ' fine' : ''}` }, explained(h('div', { class: 'headline' }, h2.gaps, c.gaps.length > 1 && h('span', { class: 'quiet', text: 'The worst first' })), gone ? undefined : 'The same numbers stand on the picture, where the chain is broken.'),
    !gone && h('ol', {}, ...c.gaps.map((g, n) => gap(g, n + 1))),
    !gone && waits.length > 0 && h('h3', { text: 'On its way' }), waits.length > 0 && h('ul', { class: 'parts waits' }, ...waits.map(wait)),
    gone && !whole && h('ul', { class: 'parts takes' }, ...(lacks.length ? lacks : ['Your smiths cannot make both arms and armor yet.']).map(text => h('li', { text }))),
    whole && h('ul', { class: 'parts' }, ...strength));

  const partners = i.trade?.partners() ?? [];
  // ---- what he has: in a few rows, or one step of it in full ----
  const mines = c.mines.filter(m => m.by === i.player), foreign = c.mines.filter(m => m.by !== i.player);
  const mine = (m: SupplyMine): HTMLElement => h('li', {}, h('span', { class: `pic site-pic ${m.metal}`, 'aria-hidden': 'true', style: MINE }), h('span', { class: 'what' }, h('b', { text: m.name }), h('small', { text: `${m.major ? 'Large' : 'Small'} ${m.metal} mine${m.to !== undefined ? `, to ${name(m.to)}` : ''}` })), m.gives !== undefined && h('b', { class: 'gives', text: `+${num(m.gives)}` }), toMap(m.hex, `mine:${m.site}`, m.name));
  const shop = (w: SupplyWorks): HTMLElement => {
    const makes = goodsOf(w.makes).length > 0;
    return h('li', {}, h('span', { class: `pic site-pic ${makes ? 'works' : w.full ? 'full' : w.level ? 'still' : 'rises'}`, 'aria-hidden': 'true', style: BUILDING_ICON[w.building] }), h('span', { class: 'what' }, h('b', { text: `${name(w.place)}${w.level ? `, level ${w.level}` : ''}` }),
      h('small', { text: w.level === 0 ? `Ready in ${many(w.turnsLeft ?? 1, 'turn')}` : makes ? `${cap(goodsWords(w.makes))} out of ${goodsWords(w.uses)}` : w.why ?? 'Stands still.' }), makes && w.why && h('small', { class: 'why', text: w.why })), toCity(w.place, `works:${w.building}:${w.place}`, `building:${w.building}`));
  };
  const store = (g: SupplyView['goods'][number]): HTMLElement => h('li', {}, g.good === 'arms' || g.good === 'armor' ? h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: KIT_ICON[g.good] }) : h('span', { class: 'pile', 'aria-hidden': 'true', style: pile(g.good, g.now) }),
    h('span', { class: 'what' }, h('b', { text: `${num(g.now)} in store` }), h('small', { text: [g.coming && `${num(g.coming)} on the road`, g.mined && `${num(g.mined)} mined a turn`, g.made && `${num(g.made)} made a turn`, g.spilt && `${num(g.spilt)} of it lost for want of room`, g.used && `${num(g.used)} used a turn`, g.lasts !== undefined && (g.lasts ? `lasts ${many(g.lasts, 'turn')} if nothing comes` : 'not enough for a turn if nothing comes')].filter(Boolean).join(', ') || 'Nothing comes or goes' })));
  /** One row for all of a kind. A press shows each of them. */
  const sum = (to: Step, look: string, style: string, what: string, says: string, gives: string): HTMLElement => {
    const b = keyed(button('', () => i.pick(to), 'opens'), `has:${to}`);
    b.append(h('span', { class: `pic site-pic ${look}`, 'aria-hidden': 'true', style }), h('span', { class: 'what' }, h('b', { text: what }), h('small', { text: says })), h('b', { class: 'gives', text: gives }));
    return h('li', { class: 'whole-row' }, b);
  };
  const three = (of: readonly string[]): string => (of.length > 4 ? `${of.slice(0, 3).join(', ')} and ${num(of.length - 3)} more` : listed(of));
  const shops = (b: 'foundry' | 'forge'): HTMLElement[] => {
    const all = at(b), run = all.filter(w => goodsOf(w.makes).length), full = all.filter(w => w.full && !run.includes(w)), rest = all.filter(w => w.level > 0 && !w.full && !run.includes(w)), up = all.filter(w => !w.level), out = totals(run.map(w => w.makes));
    return all.length ? [sum(b, run.length ? 'works' : rest.length ? 'still' : full.length ? 'full' : 'rises', BUILDING_ICON[b], b === 'foundry' ? many(all.length, 'foundry', 'foundries') : many(all.length, 'forge'), [run.length && `At work: ${three(run.map(w => name(w.place)))}`, full.length && `full: ${three(full.map(w => name(w.place)))}`, rest.length && `standing still: ${three(rest.map(w => name(w.place)))}`, up.length && `going up: ${three(up.map(w => name(w.place)))}`].filter((x): x is string => !!x).map((x, k) => (k ? x : cap(x))).join('. ').replace(/\. ([a-z])/g, (_, x: string) => `. ${x.toUpperCase()}`), goodsOf(out).map(g => `+${num(out[g]!)}`).join(' '))] : [];
  };
  const digs = (g: 'copper' | 'tin' | 'iron'): HTMLElement[] => { const of = mines.filter(m => m.metal === g); return of.length ? [sum(g, g, MINE, `${many(of.length, `${g} mine`)}`, `${three(of.map(m => m.name))}${good(g)?.spilt ? `. ${num(good(g)!.spilt!)} a turn finds no room` : ''}`, `+${num(good(g) ? adds(good(g)!.mined, good(g)!) : 0)}`)] : []; };
  const rows: readonly HTMLElement[] = !s ? [...shops('foundry'), ...shops('forge'), ...digs('copper'), ...digs('tin'), ...digs('iron')]
    : s === 'foundry' || s === 'forge' ? at(s).map(shop) : s === 'men' ? [] : [...[good(s)].flatMap(x => (x ? [store(x)] : [])), ...mines.filter(m => m.metal === s).map(mine), ...(s === 'bronze' ? at('foundry') : s === 'arms' || s === 'armor' ? at('forge') : []).map(shop)];
  /** For a metal he looks at: what is done about it where he digs none, who sells it, and where others dig it. */
  const metal = s === 'copper' || s === 'tin' || s === 'iron' ? s : null, sold = metal ? partners.flatMap(p => (p.prices[metal] ? [`${FACTION_NAMES[p.faction]} sells it for ${num(p.prices[metal]!)} coin a load.`] : [])) : [];
  const wants = metal && !good(metal)?.mined && !good(metal)?.coming && (i.bronzeMen || at('forge').length > 0) ? i.trade?.idle() ?? (sold.length ? 'The next caravan sets out when you end the turn.' : '') : '';
  const market = [...sold, ...(wants ? [wants] : [])].map((text, n) => h('p', { class: n ? 'quiet next' : 'quiet', text })), theirs = metal ? foreign.filter(m => m.metal === metal).map(m => h('li', {}, h('span', { class: `pic site-pic ${m.metal}`, 'aria-hidden': 'true', style: MINE }), h('span', { class: 'what' }, h('b', { text: m.name }), h('small', { text: `${m.major ? 'Large' : 'Small'} mine of ${FACTION_NAMES[m.by]}` })), toMap(m.hex, `their:${m.site}`, m.name))) : [];
  const none = s === 'men' ? `${carry('arms')}, and ${num(men.armor)} wear armor.` : s === 'foundry' ? 'You have no foundry.' : s === 'forge' ? 'You have no forge.' : 'You have no mine and no smithy.';
  const armies = i.armies && keyed(button('Your armies', () => i.armies!('arsenal:armies'), 'wide'), 'arsenal:armies');
  const here = c.gaps.flatMap((g, n) => (s && placeOf(g) === s ? [gap(g, n + 1, `here:${n + 1}`)] : []));
  const needs = takes(s === 'foundry' || s === 'bronze' ? ['bronze'] : s === 'forge' ? ['arms', 'armor'] : s === 'arms' || s === 'armor' ? [s] : []);
  // On a phone one step lies over the picture, on the side away from it.
  const has = h('section', { class: `panel has${s ? ` one${LEFT.has(s) ? ' right' : ''}` : ''}` }, h('div', { class: 'headline' }, h2.step, s && keyed(button('Close', () => i.pick(s), 'way'), 'arsenal:close')), here.length > 0 && h('ol', {}, ...here), ...needs.map(text => h('p', { class: 'needs', text })), rows.length ? h('ul', { class: 'parts' }, ...rows) : h('p', { text: none }), ...market, theirs.length > 0 && h('ul', { class: 'parts' }, ...theirs), s === 'men' && armies);

  // ---- what it is for: the elite of his faction ----
  const goal = i.goal, elite = goal && ((): HTMLElement => {
    const { t, ok } = goal.offer, need = metalOf(t), place = goal.at.at, room = (i.forces ?? []).reduce((n, f) => n + leadOf(f).room, 0);
    return h('section', { class: `panel goal${ok === true ? ' ready' : ''}` }, h2.goal, h('div', { class: 'aim' }, portrait(t), h('div', { class: 'tells' }, h('h3', {}, wreath(), unitLabel(t)),
      h('ul', { class: 'needs-of', 'aria-label': 'Metal for one unit' }, ...goodsOf(need).map(g => { const has = good(g)?.now ?? 0, part = Math.min(1, has / need[g]!); return h('li', { class: part < 1 ? 'short' : '' }, g === 'bronze' ? h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: BUILDING_ICON.foundry }) : h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: KIT_ICON[g as 'arms' | 'armor'] }), h('span', {}, h('b', { text: `${num(need[g]!)} ${g}` }), h('small', { text: ` ${num(has)} in store` })), h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(part * 100)}%` }))); })),
      h('p', { class: ok === true ? 'good' : 'mend', text: ok === true ? `${place.name} can train ${theElite(t)} now.` : ok }), room > 0 && h('p', { class: 'mend', text: room === 1 ? 'One of your generals has room for them.' : `${num(room)} of your generals have room for one unit each.` })),
    toCity(place.id, 'goal:city', 'elite', name(place.id))));
  })();

  // ---- the others ----
  const same = partners.length > 1 && partners.every(p => p.why && p.why === partners[0]!.why) ? partners[0]!.why : undefined;
  const other = (f: SideId): HTMLElement | false => {
    const p = partners.find(x => x.faction === f), seen = foreign.filter(m => m.by === f), sells = goodsOf(p?.prices);
    if ((!p || same) && !seen.length) return false;
    return h('li', {}, h('i', { class: 'swatch', 'aria-hidden': 'true', style: `--lead:var(--${f}-lead);--trim:var(--${f}-trim)` }), h('div', {}, h('b', { class: 'who', text: FACTION_NAMES[f] }),
      p && !same && h('p', { class: sells.length ? '' : 'quiet', text: sells.length ? `Sells you ${sells.map(g => `${g} for ${num(p.prices[g]!)} coin a load`).join(', ')}.` : p.why ?? 'Sells you nothing now.' }),
      seen.length > 0 && h('p', { class: 'seen' }, ...seen.map(m => { const on = i.shows(m.hex), says = `${m.name}, ${m.major ? 'large' : 'small'} ${m.metal} mine`; if (!on) return h('span', { class: `chip ${m.metal}` }, h('span', { class: 'pic', 'aria-hidden': 'true', style: MINE }), m.name, h('small', { text: ` ${m.metal}` })); const b = keyed(button('', () => i.show(m.hex, `seen:${m.site}`), `chip ${m.metal}`), `seen:${m.site}`); b.setAttribute('aria-label', `${says}. Show it on the map`); b.append(h('span', { class: 'pic', 'aria-hidden': 'true', style: MINE }), m.name, h('small', { text: ` ${m.metal}` })); return b; }))));
  };
  const rivals = [...new Set([...ORDER, ...partners.map(p => p.faction), ...foreign.map(m => m.by)])].filter(f => f !== i.player).map(other).filter((x): x is HTMLElement => !!x);
  const others = (rivals.length > 0 || same) && h('section', { class: 'panel others' }, explained(h('div', { class: 'headline' }, h2.others, i.trade && keyed(button('Trade', () => i.realm('others:trade', 'trade'), 'way'), 'others:trade')), 'Mines stand here once somebody of yours has seen the land. What lies in the stores of others nobody can tell.'), same && h('p', { class: 'why', text: same }), rivals.length > 0 && h('ul', {}, ...rivals));

  // On a phone the list lies below the picture, so what matters most stands in the picture too. A press tells what mends it.
  const first = c.gaps[0], soon = first?.text ?? (whole ? undefined : waits[0]?.text ?? lacks[0]), word = soon === undefined ? undefined : { text: soon, ...(first && { n: 1 }), go: () => (!first ? see(h2.gaps) : i.step === placeOf(first) ? undefined : i.pick(placeOf(first))) };
  const total = (n: string, word: string, says: string, to: HTMLElement, key: string, cls = ''): Button => { const b = keyed(button('', () => see(to), `total ${cls}`.trim()), `to:${key}`); b.append(h('span', {}, h('b', { text: n }), word), h('small', { text: says })); return b; };
  return {
    ...base, under: 'From the mine to the men',
    tools: [h('nav', { class: 'totals', 'aria-label': 'Parts of this window' }, gone ? (whole ? total('', 'Whole', 'No gaps', h2.gaps, 'gaps', 'fine') : waits.length ? total('', 'Waiting', waits[0]!.turns === undefined ? 'On its way' : many(waits[0]!.turns, 'turn'), h2.gaps, 'gaps') : total('', 'Not whole', 'No gaps', h2.gaps, 'gaps')) : total(num(c.gaps.length), c.gaps.length === 1 ? ' gap' : ' gaps', c.gaps.length === 1 ? 'To mend' : 'Worst first', h2.gaps, 'gaps', 'bad'), total(num(mines.length), mines.length === 1 ? ' mine' : ' mines', c.works.some(w => w.level) ? many(c.works.filter(w => w.level).length, 'smithy', 'smithies') : 'No smithy', h2.step, 'step'),
      others && total(num(foreign.length), ' seen', 'Of others', h2.others, 'others'))],
    body: [chainPicture({ chain: c, step: s, pick: x => i.pick(x), bronzeMen: i.bronzeMen, ...(word && { word }), ...(goal && { goal: { t: goal.offer.t, text: goal.offer.ok === true ? `Ready in ${goal.at.at.name}` : goodsWords(metalOf(goal.offer.t)), ready: goal.offer.ok === true, go: () => see(h2.goal) } }) }), h('div', { class: 'under' }, gaps, has, elite, others)],
  };
}
