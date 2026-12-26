// The window with the whole supply chain of the realm (#359; Eric, Dec 25: "view the entire known supply chain and where I have
// capabilities and gaps"). The picture of it is rivers.ts. Under it stand the gaps, the worst first, then what he has, step by step,
// and what he knows of others. Every number and every sentence about a gap is the engine's.
import { FACTION_NAMES, type PlaceId, type PlaceView, type SupplyGap, type SupplyMine, type SupplyView, type SupplyWorks } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { BUILDING_ICON, KIT_ICON, MINE } from './building-icons';
import { heading, many, num } from './household';
import { button, explained, keyed, type Button, type Page } from './page';
import { chainPicture, pile, placeOf, type Step } from './rivers';
import { cap, goodsOf, goodsWords } from './smiths';
import type { TradeBook } from './trade';

export type { Step } from './rivers';

export interface ArsenalInput {
  readonly player: FactionCode;
  readonly places: ReadonlyMap<PlaceId, PlaceView>;
  /** Missing while the map does not tell of it. */
  readonly chain?: SupplyView;
  readonly trade?: TradeBook;
  /** Some of the types his cities train need bronze. */
  readonly bronzeMen: boolean;
  /** What he looks at more closely. Null: all of it. */
  readonly step: Step | null;
  pick(s: Step): void;
  /** `from`: the button he pressed, for the way back. `part`: where on that page. */
  city(place: PlaceId, from: string, part?: string): void;
  realm(from: string, part?: string): void;
  /** Whether the map can show a hex, and the way there. */
  shows(hex: string): boolean;
  show(hex: string): void;
  readonly armies?: (from: string) => void;
}

const see = (e: HTMLElement): void => { e.scrollIntoView({ block: 'start' }); e.focus({ preventScroll: true }); };
/** The part of a city's page where a gap is mended. */
const partOf = (g: SupplyGap): string | undefined => (g.kind === 'works' || g.kind === 'idle' ? 'building' : g.kind === 'men' ? 'arming' : undefined);
const NAMES: Readonly<Record<Step, string>> = { copper: 'Copper', tin: 'Tin', iron: 'Iron', bronze: 'Bronze', arms: 'Arms', armor: 'Armor', foundry: 'Foundries', forge: 'Forges', men: 'Men' };

export function arsenalPage(i: ArsenalInput): Page {
  const base = { title: `Arsenal of ${FACTION_NAMES[i.player]}`, backLabel: 'Back to map', cls: 'house arsenal' } as const, c = i.chain;
  if (!c) return { ...base, body: [h('section', { class: 'panel' }, h('p', { text: 'The map does not tell of your metal.' }))] };
  const name = (p: PlaceId | undefined): string => (p !== undefined && i.places.get(p)?.name) || 'a city', whole = !c.gaps.length;
  const toCity = (place: PlaceId, key: string, part?: string, label = 'City'): Button => { const b = keyed(button(label, () => i.city(place, key, part), 'go'), key); b.setAttribute('aria-label', `Open ${name(place)}`); return b; };
  const toMap = (hex: string, key: string, what: string): Button | false => { if (!i.shows(hex)) return false; const b = keyed(button('Map', () => i.show(hex), 'go'), key); b.setAttribute('aria-label', `Show ${what} on the map`); return b; };

  // ---- the gaps ----
  const gap = (g: SupplyGap, n: number): HTMLElement => {
    const to = g.place !== undefined && i.places.get(g.place)?.faction === i.player ? toCity(g.place, `gap:${n}`, partOf(g), name(g.place)) : g.hex !== undefined ? toMap(g.hex, `gap:${n}`, 'the place') : undefined;
    const sellers = g.kind === 'source' && !to && i.trade ? keyed(button('Trade', () => i.realm(`gap:${n}`, 'trade'), 'go'), `gap:${n}`) : false;
    return h('li', {}, h('i', { class: 'seal', 'aria-hidden': 'true' }, h('span', { text: num(n) })), h('div', {}, h('p', { class: 'wrong', text: g.text }), h('p', { class: 'mend', text: g.mend })), to || sellers);
  };
  const h2 = { gaps: heading(whole ? 'The chain is whole' : 'Gaps', 'gaps'), step: heading(i.step ? NAMES[i.step] : 'What you have', 'arsenal:step'), others: heading('What others have', 'others') };
  const gaps = h('section', { class: `panel gaps${whole ? ' whole' : ''}` }, explained(h('div', { class: 'headline' }, h2.gaps, !whole && h('span', { class: 'quiet', text: 'The worst first' })), whole ? undefined : 'The numbers stand on the picture where the chain is broken.'),
    whole ? h('p', { text: 'Every metal you need flows, every smith has work, and your men are armed with what they make.' }) : h('ol', {}, ...c.gaps.map((g, n) => gap(g, n + 1))));

  // ---- what he has ----
  const mines = c.mines.filter(m => m.by === i.player), foreign = c.mines.filter(m => m.by !== i.player);
  const mine = (m: SupplyMine): HTMLElement => h('li', {}, h('span', { class: `pic site-pic ${m.metal}`, 'aria-hidden': 'true', style: MINE }), h('span', { class: 'what' }, h('b', { text: m.name }), h('small', { text: `${m.major ? 'Large' : 'Small'} ${m.metal} mine${m.to !== undefined ? `, to ${name(m.to)}` : ''}` })), m.gives !== undefined && h('b', { class: 'gives', text: `+${num(m.gives)}` }), toMap(m.hex, `mine:${m.site}`, m.name));
  const shop = (w: SupplyWorks): HTMLElement => {
    const key = `works:${w.building}:${w.place}`, makes = goodsOf(w.makes).length > 0;
    return h('li', { class: makes ? 'works' : w.level ? 'still' : 'rises' }, h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: BUILDING_ICON[w.building] }), h('span', { class: 'what' }, h('b', { text: `${cap(w.building)} at ${name(w.place)}` }),
      h('small', { text: w.level === 0 ? `Ready in ${many(w.turnsLeft ?? 1, 'turn')}` : makes ? `${cap(goodsWords(w.makes))} out of ${goodsWords(w.uses)}` : w.why ?? 'Stands still.' }), makes && w.why && h('small', { class: 'why', text: w.why })), toCity(w.place, key, 'building'));
  };
  const store = (g: SupplyView['goods'][number]): HTMLElement => h('li', {}, g.good === 'arms' || g.good === 'armor' ? h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: KIT_ICON[g.good] }) : h('span', { class: 'pile', 'aria-hidden': 'true', style: pile(g.good, g.now) }),
    h('span', { class: 'what' }, h('b', { text: `${num(g.now)} in store` }), h('small', { text: [g.coming && `${num(g.coming)} on the road`, g.mined && `${num(g.mined)} mined a turn`, g.made && `${num(g.made)} made a turn`, g.used && `${num(g.used)} used a turn`, g.lasts !== undefined && `lasts ${many(g.lasts, 'turn')} if nothing comes`].filter(Boolean).join(', ') || 'Nothing comes or goes' })));
  const good = (g: string) => c.goods.filter(x => x.good === g), at = (b: 'foundry' | 'forge') => c.works.filter(w => w.building === b);
  const armies = i.armies && keyed(button('Your armies', () => i.armies!('arsenal:armies'), 'wide'), 'arsenal:armies');
  const s = i.step, rows: readonly (HTMLElement | false | undefined)[] = !s ? [...[...c.works].sort((a, b) => Number(!goodsOf(a.makes).length) - Number(!goodsOf(b.makes).length)).map(shop), ...mines.map(mine)]
    : s === 'foundry' || s === 'forge' ? at(s).map(shop) : s === 'men' ? [] : [...good(s).map(store), ...mines.filter(m => m.metal === s).map(mine), ...(s === 'bronze' ? at('foundry') : s === 'arms' || s === 'armor' ? at('forge') : []).map(shop)];
  const none = s === 'men' ? `${num(c.men.arms)} of ${many(c.men.units, 'unit')} carry arms, and ${num(c.men.armor)} wear armor.` : s === 'foundry' ? 'You have no foundry.' : s === 'forge' ? 'You have no forge.' : 'You have no mine and no smithy.';
  const all = s && keyed(button('Show all', () => i.pick(s), 'way'), 'arsenal:all');
  const here = c.gaps.flatMap((g, n) => (s && placeOf(g) === s ? [h('li', { class: 'gapped' }, h('i', { class: 'seal', 'aria-hidden': 'true' }, h('span', { text: num(n + 1) })), h('span', { class: 'what' }, h('small', { text: `${g.text} ${g.mend}` })))] : []));
  const has = h('section', { class: 'panel has' }, h('div', { class: 'headline' }, h2.step, all), here.length > 0 && h('ul', { class: 'parts' }, ...here), rows.length ? h('ul', { class: 'parts' }, ...rows) : h('p', { text: none }), s === 'men' && armies);

  // ---- the others ----
  const partners = i.trade?.partners() ?? [];
  const other = (f: FactionCode): HTMLElement | false => {
    const p = partners.find(x => x.faction === f), seen = foreign.filter(m => m.by === f), sells = goodsOf(p?.prices);
    if (!p && !seen.length) return false;
    return h('li', {}, h('i', { class: 'swatch', 'aria-hidden': 'true', style: `--lead:var(--${f}-lead);--trim:var(--${f}-trim)` }), h('div', {}, h('b', { class: 'who', text: FACTION_NAMES[f] }),
      p && h('p', { class: sells.length ? '' : 'quiet', text: sells.length ? `Sells you ${sells.map(g => `${g} for ${num(p.prices[g]!)} coin a load`).join(', ')}.` : p.why ?? 'Sells you nothing now.' }),
      seen.length > 0 && h('p', { class: 'seen' }, ...seen.map(m => { const on = i.shows(m.hex), says = `${m.name}, ${m.major ? 'large' : 'small'} ${m.metal} mine`; if (!on) return h('span', { class: `chip ${m.metal}` }, h('span', { class: 'pic', 'aria-hidden': 'true', style: MINE }), m.name, h('small', { text: ` ${m.metal}` })); const b = keyed(button('', () => i.show(m.hex), `chip ${m.metal}`), `seen:${m.site}`); b.setAttribute('aria-label', `${says}. Show it on the map`); b.append(h('span', { class: 'pic', 'aria-hidden': 'true', style: MINE }), m.name, h('small', { text: ` ${m.metal}` })); return b; }))));
  };
  const rivals = (['valley', 'basin', 'southland', 'cascadia'] as const).filter(f => f !== i.player).map(other).filter((x): x is HTMLElement => !!x);
  const others = rivals.length > 0 && h('section', { class: 'panel others' }, explained(h('div', { class: 'headline' }, h2.others, i.trade && keyed(button('Trade', () => i.realm('others:trade', 'trade'), 'way'), 'others:trade')), 'Mines stand here once somebody of yours has seen the land. What lies in the stores of others nobody can tell.'), h('ul', {}, ...rivals));

  const total = (n: string, word: string, says: string, to: HTMLElement, key: string, cls = ''): Button => { const b = keyed(button('', () => see(to), `total ${cls}`.trim()), `to:${key}`); b.append(h('span', {}, h('b', { text: n }), word), h('small', { text: says })); return b; };
  return {
    ...base, under: 'From the mine to the men',
    tools: [h('nav', { class: 'totals', 'aria-label': 'Parts of this window' }, whole ? total('', 'Whole', 'No gaps', h2.gaps, 'gaps', 'fine') : total(num(c.gaps.length), c.gaps.length === 1 ? ' gap' : ' gaps', 'Worst first', h2.gaps, 'gaps', 'bad'), total(num(mines.length), mines.length === 1 ? ' mine' : ' mines', many(c.works.filter(w => w.level).length, 'smithy', 'smithies'), h2.step, 'step'),
      others && total(num(foreign.length), ' seen', 'Of others', h2.others, 'others'))],
    body: [chainPicture({ chain: c, step: s, pick: x => i.pick(x), bronzeMen: i.bronzeMen }), h('div', { class: 'under' }, gaps, has, others)],
  };
}
