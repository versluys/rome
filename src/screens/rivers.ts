// The picture of the supply chain (#359): metal runs from the mines on the left through foundry and forge into the stores, and
// from there to the men. A river is as wide as what flows in a turn, a dry bed is where nothing does. Everything it shows comes
// from the engine's `SupplyView`. The rivers are an SVG that stretches with the box, and the places on it are buttons over it,
// so letters and pictures keep their size on a phone and on a desktop.
import type { Good, Goods, SupplyGood, SupplyView } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { BUILDING_ICON, CARAVAN, KIT_ICON, MINE } from './building-icons';
import { many, num } from './household';
import { keyed, button, type Button } from './page';
import { cap, goodsOf, goodsWords, listed } from './smiths';

/** What he can look at more closely. */
export type Step = Good | 'foundry' | 'forge' | 'men';

/** The colors of the metals: mixes of the five of the design guide. Fire for copper, pale light for tin, dusk stone for iron, gold for bronze. */
interface Hue { readonly body: string; readonly core: string }
const HUE: Readonly<Record<Good, Hue>> = {
  copper: { body: '#E2662F', core: '#FFB385' }, tin: { body: '#A9A3BC', core: '#FFF5E0' }, iron: { body: '#6F7DA6', core: '#CDD6EE' },
  bronze: { body: '#D99B2F', core: '#FFE3A0' }, arms: { body: '#F2BC55', core: '#FFF5E0' }, armor: { body: '#F2BC55', core: '#FFF5E0' },
};

// ---- the rivers ----

const el = (tag: string, attrs: Readonly<Record<string, string | number>>, ...kids: Element[]): SVGElement => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};
/** The places on a field of 1000 by 400. */
const AT = {
  copper: [70, 66], tin: [70, 200], iron: [70, 334], 'copper:store': [236, 66], 'tin:store': [236, 200], 'iron:store': [236, 334],
  foundry: [405, 133], bronze: [572, 133], forge: [622, 318], arms: [806, 250], armor: [806, 350], men: [934, 236],
} as const;
type Place = keyof typeof AT;
const [W, H] = [1000, 400];
const at = (p: Place): string => `left:${(AT[p][0] / W) * 100}%;top:${(AT[p][1] / H) * 100}%`;
/** From place to place, level at both ends, or falling onto the second from above. */
function way(from: Place, to: Place, falls = false): string {
  const [a, b] = AT[from], [c, d] = AT[to];
  if (falls) return `M${a} ${b}C${c + 34} ${b} ${c + 14} ${b + 60} ${c} ${d}`;
  if (b === d) return `M${a} ${b}H${c}`;
  const m = (c - a) * 0.5;
  return `M${a} ${b}C${a + m} ${b} ${c - m} ${d} ${c} ${d}`;
}

/** Px of width for each that flows in a turn, on a phone. CSS makes all of it wider on a desktop. The scale stays the same from turn to turn and from realm to realm, so a strong one looks strong. */
const WIDE = 1.15, LEAST = 3.5, MOST = 40;
const width = (n: number): number => Math.min(MOST, LEAST + n * WIDE);

interface Flow { readonly good: Good; readonly from: Place; readonly to: Place; readonly n: number; /** Something is on the road where nothing flows of itself. */ readonly carts?: boolean; readonly falls?: boolean }
const line = (d: string, cls: string, w: number, color?: string): SVGElement => el('path', { d, class: cls, style: `--w:${Math.round(w * 10) / 10}px${color ? `;stroke:${color}` : ''}` });
function river(f: Flow): SVGElement {
  const d = way(f.from, f.to, f.falls), hue = HUE[f.good], w = width(f.n);
  if (!f.n) return el('g', { class: f.carts ? 'bed carts' : 'bed' }, line(d, 'bank', 11), line(d, 'floor', 8), line(d, 'crack', 8), ...(f.carts ? [line(d, 'cart', 6, hue.core)] : []));
  return el('g', { class: 'river' }, line(d, 'glow', w + 16, hue.body), line(d, 'bank', w + 6), line(d, 'metal', w, hue.body), line(d, 'core', Math.max(1.4, w * 0.36), hue.core), line(d, 'run', Math.max(1.2, w * 0.62)));
}
/** From the stores to the men nothing flows by itself: he hands it out in his cities. So it is a path of steps, lit while there is something to hand out. */
const steps = (d: string, lit: boolean): SVGElement => line(d, lit ? 'steps lit' : 'steps', 4);

// ---- what lies in store ----

const urls = new Map<string, string>();
/** A pile, one piece for each four that lie there, so that a full store looks full. */
export function pile(good: Good, now: number): string {
  const n = Math.min(10, Math.ceil(now / 4)), key = `${good}:${n}`, had = urls.get(key);
  if (had) return had;
  const { body, core } = HUE[good], ingot = (x: number, y: number): string => `<path d="M${x + 2.5} ${y}h13l2.5 7h-18z" fill="${body}" stroke="#12151D" stroke-width="1.1"/><path d="M${x + 2.5} ${y}h13l.7 2H${x + 1.8}z" fill="${core}"/>`;
  // Ten in rows of four, three, two and one, the lowest first.
  const spots: [number, number][] = [4, 3, 2, 1].flatMap((k, r) => Array.from({ length: k }, (_, i): [number, number] => [2 + (4 - k) * 9.5 + i * 19, 32 - r * 8]));
  const body_ = n ? spots.slice(0, n).map(([x, y]) => ingot(x, y)).join('') : `<path d="M8 38.5h64" stroke="#4A5268" stroke-width="2" stroke-dasharray="6 5"/>`;
  const url = `--i:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40">${body_}</svg>`)}")`;
  urls.set(key, url);
  return url;
}

/** Five of his men with spear and shield, and more behind them. A mask: from the left as many are gold as carry arms. */
const RANKS = ((): string => {
  const man = (x: number, y: number, k = 1): string => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M15.5 1l2.5 6h-1.5v45h-2V7H13z"/><path d="M4 9.5C4 5 10.5 5 10.5 9.5V14H4z"/><path d="M6.3 2h2.2v4H6.3z"/><path d="M1.5 18c0-2.5 11.5-2.5 11.5 0v14c0 5-3 8-5.75 9.5C4.5 40 1.5 37 1.5 32z"/><path d="M3.5 42h3v10h-3zM8.5 42h3v10h-3z"/></g>`;
  const row = (n: number, x: number, y: number): string => Array.from({ length: n }, (_, i) => man(x + i * 19, y)).join('');
  return `--i:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 98 64"><g opacity=".42">${row(4, 11, 0)}</g>${row(5, 1, 12)}</svg>`)}")`;
})();

// ---- the picture ----

export interface PictureInput {
  readonly chain: SupplyView;
  /** What he looks at, and a press on another. */
  readonly step: Step | null;
  pick(s: Step): void;
  /** Some of his types need bronze besides, so it goes to the men too. */
  readonly bronzeMen: boolean;
}
/** Which place on the picture a gap belongs to. The numbers there are those of the list. */
export function placeOf(g: Pick<SupplyView['gaps'][number], 'kind' | 'good'>): Step {
  const mined = g.good === 'copper' || g.good === 'tin' || g.good === 'iron';
  if (g.kind === 'men') return 'men';
  if (mined && (g.kind === 'source' || g.kind === 'thread')) return g.good;
  if (g.kind === 'works' || g.kind === 'idle') return g.good === 'copper' || g.good === 'tin' || g.good === 'bronze' ? 'foundry' : 'forge';
  return g.good;
}
export const totals = (all: readonly Goods[]): Goods => Object.fromEntries((['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'] as const).map(g => [g, all.reduce((n, x) => n + (x[g] ?? 0), 0)]));

export function chainPicture(i: PictureInput): HTMLElement {
  const { chain: c } = i, good = (g: Good): SupplyGood => c.goods.find(x => x.good === g) ?? { good: g, now: 0, coming: 0, mined: 0, made: 0, used: 0 };
  const own = c.mines.filter(m => m.gives !== undefined), works = { foundry: c.works.filter(w => w.building === 'foundry'), forge: c.works.filter(w => w.building === 'forge') };
  const does = { foundry: { makes: totals(works.foundry.map(w => w.makes)), uses: totals(works.foundry.map(w => w.uses)) }, forge: { makes: totals(works.forge.map(w => w.makes)), uses: totals(works.forge.map(w => w.uses)) } };
  const f = (g: Good, from: Place, to: Place, n: number | undefined, more: Partial<Flow> = {}): Flow => ({ good: g, from, to, n: n ?? 0, ...more });
  const raw = (['copper', 'tin', 'iron'] as const).map(g => f(g, g, `${g}:store`, good(g).mined, { carts: good(g).coming > 0 }));
  const flows: Flow[] = [...raw,
    f('copper', 'copper:store', 'foundry', does.foundry.uses.copper), f('tin', 'tin:store', 'foundry', does.foundry.uses.tin), f('bronze', 'foundry', 'bronze', does.foundry.makes.bronze),
    f('iron', 'iron:store', 'forge', does.forge.uses.iron), f('bronze', 'bronze', 'forge', does.forge.uses.bronze, { falls: true }), f('arms', 'forge', 'arms', does.forge.makes.arms), f('armor', 'forge', 'armor', does.forge.makes.armor)];
  const lit = (g: Good): boolean => good(g).now > 0;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'rivers' },
    // Beds first, so that a river that meets one runs over it.
    ...flows.filter(x => !x.n).map(river), steps(`M${AT.arms}C870 250 870 262 934 262`, lit('arms')), steps(`M${AT.armor}C884 350 884 276 934 276`, lit('armor')), ...(i.bronzeMen ? [steps(`M${AT.bronze}C700 104 850 96 934 200`, lit('bronze'))] : []), ...flows.filter(x => x.n).map(river));

  const seals = (s: Step): HTMLElement | false => { const n = c.gaps.flatMap((g, k) => (placeOf(g) === s ? [k + 1] : [])); return n.length > 0 && h('span', { class: 'seals' }, ...n.map(k => h('i', { class: 'seal' }, h('span', { text: num(k) })))); };
  const gapsAt = (s: Step): string => c.gaps.filter(g => placeOf(g) === s).map(g => ` ${g.text}`).join('');
  const node = (p: Place, s: Step, cls: string, says: string, ...kids: (Node | string | false)[]): Button => {
    const b = button('', () => i.pick(s), `node ${cls}${i.step === s ? ' on' : ''}`);
    b.setAttribute('style', at(p));
    if (p.endsWith(':store')) { b.setAttribute('tabindex', '-1'); b.setAttribute('aria-hidden', 'true'); } // the mine says it too
    else { keyed(b, `step:${s}`); b.setAttribute('aria-pressed', String(i.step === s)); b.setAttribute('aria-label', says); }
    b.append(...kids.filter((x): x is Node | string => x !== false));
    return b;
  };
  const cart = (n: number): HTMLElement | false => n > 0 && h('span', { class: 'coming' }, h('span', { class: 'pic cart', 'aria-hidden': 'true', style: CARAVAN }), num(n));
  const stock = (x: SupplyGood): string => `${x.now ? `${num(x.now)} in store.` : 'None in store.'}${x.coming ? ` ${num(x.coming)} on the road.` : ''}`;

  const mines = (['copper', 'tin', 'iron'] as const).flatMap(g => {
    const x = good(g), of = own.filter(m => m.metal === g), big = of.filter(m => m.major).length;
    return [node(g, g, `mine ${g} ${x.mined ? 'flows' : 'dry'}`, `${cap(g)}. ${of.length ? `${many(of.length, 'mine')} ${of.length === 1 ? 'gives' : 'give'} ${num(x.mined)} a turn.` : 'You have no mine of it.'} ${stock(x)}${gapsAt(g)}`,
      h('span', { class: 'pic art', 'aria-hidden': 'true', style: MINE }), h('span', { class: 'tag' }, h('span', { class: 'nm', text: cap(g) }), x.mined ? h('b', { text: `+${num(x.mined)}` }) : h('b', { class: 'none', text: 'No mine' }), of.length > 0 && h('small', { class: 'long', text: `${many(of.length, 'mine')}${big ? `, ${num(big)} large` : ''}` })), seals(g)),
    node(`${g}:store`, g, `store ${x.now ? '' : 'empty'}`, '', h('span', { class: 'pile', style: pile(g, x.now) }), h('span', { class: 'tag' }, h('b', { text: num(x.now) }), cart(x.coming)))];
  });
  const smithy = (b: 'foundry' | 'forge'): Button => {
    const all = works[b], up = all.filter(w => w.level === 0), stand = all.filter(w => w.level > 0), out = does[b].makes, makes = goodsOf(out).length > 0;
    const state = makes ? 'works' : stand.length ? 'still' : up.length ? 'rises' : 'bare', says = makes ? goodsOf(out).map(g => `+${num(out[g]!)}`).join(' ') : stand.length ? 'Stands still' : up.length ? `In ${many(Math.min(...up.map(w => w.turnsLeft ?? 1)), 'turn')}` : 'None yet';
    return node(b, b, `smithy ${state}`, `${stand.length > 1 ? `${num(stand.length)} ${b === 'foundry' ? 'foundries' : 'forges'}` : cap(b)}. ${makes ? `Next turn ${goodsWords(out)} out of ${goodsWords(does[b].uses)}.` : stand.length ? 'Stands still.' : up.length ? 'It is being built.' : 'You have none.'}${gapsAt(b)}`,
      h('span', { class: 'hearth', 'aria-hidden': 'true' }, h('span', { class: 'pic art', style: BUILDING_ICON[b] }), makes && h('span', { class: 'embers' }, ...Array.from({ length: 6 }, () => h('i')))),
      h('span', { class: 'tag' }, h('span', { class: 'nm', text: `${cap(b)}${stand.length > 1 ? ` \u00d7${stand.length}` : ''}` }), h('b', { class: makes ? '' : 'none', text: says })), seals(b));
  };
  const store = (g: 'bronze' | 'arms' | 'armor'): Button => {
    const x = good(g);
    return node(g, g, `store named ${x.now ? '' : 'empty'}`, `${cap(g)}. ${x.made ? `${num(x.made)} made a turn. ` : ''}${stock(x)}${gapsAt(g)}`, g === 'bronze' ? h('span', { class: 'pile', style: pile(g, x.now) }) : h('span', { class: 'pic art', 'aria-hidden': 'true', style: KIT_ICON[g] }),
      h('span', { class: 'tag' }, h('span', { class: 'nm', text: cap(g) }), h('b', { text: num(x.now) }), cart(x.coming)), seals(g));
  };
  const { units, arms, armor } = c.men, part = (n: number): number => (units ? Math.round((n / units) * 100) : 0);
  const men = node('men', 'men', `men ${arms || armor ? 'armed' : ''}`, `Your men. ${num(arms)} of ${many(units, 'unit')} carry arms, and ${num(armor)} wear armor.${gapsAt('men')}`,
    h('span', { class: 'ranks', 'aria-hidden': 'true', style: `${RANKS};--p:${part(arms)}%` }), h('span', { class: 'tag' }, h('span', { class: 'nm', text: 'Men' }),
      ...(['arms', 'armor'] as const).map(p => h('span', { class: 'share' }, h('span', { class: 'pic', 'aria-hidden': 'true', style: KIT_ICON[p] }), h('b', { text: num(p === 'arms' ? arms : armor) }), h('small', { text: `of ${num(units)}` })))), seals('men'));

  return h('div', { class: `chain${c.gaps.length ? '' : ' whole'}`, role: 'group', 'aria-label': `Your metal from the mine to the men. ${c.gaps.length ? `${many(c.gaps.length, 'gap')}.` : 'Nothing is missing.'}` },
    svg as unknown as HTMLElement, ...mines, smithy('foundry'), store('bronze'), smithy('forge'), store('arms'), store('armor'), men);
}
/** "Bronze, arms": what his smiths make now. */
export const makesNow = (c: SupplyView): string => listed(goodsOf(totals(c.works.map(w => w.makes))));
