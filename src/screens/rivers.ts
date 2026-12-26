// The picture of the supply chain (#359): metal runs from the mines on the left through foundry and forge into the stores, and
// from there to the men. A river is as wide as what flows in a turn, a dry bed is where nothing does. Everything it shows comes
// from the engine's `SupplyView`. The rivers are an SVG that stretches with the box, and the places on it are buttons over it,
// so letters and pictures keep their size on a phone and on a desktop.
import type { Good, Goods, SupplyGood, SupplyView } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { BUILDING_ICON, CARAVAN, KIT_ICON } from './building-icons';
import { portrait, wreath } from './elites';
import { many, num, unitLabel } from './household';
import { keyed, button, type Button } from './page';
import { cap, goodsOf, goodsWords } from './smiths';

/** What he can look at more closely. */
export type Step = Good | 'foundry' | 'forge' | 'men';

/** The colors of the metals: mixes of the five of the design guide. Fire for copper, pale light for tin, dusk stone for iron, gold for bronze. */
interface Hue { readonly deep: string; readonly body: string; readonly core: string }
const HUE: Readonly<Record<Good, Hue>> = {
  copper: { deep: '#8A3216', body: '#E2622B', core: '#FFB27F' }, tin: { deep: '#5E5877', body: '#A9A3BC', core: '#F4EEE4' }, iron: { deep: '#36405F', body: '#6F7DA6', core: '#C6D1EE' },
  bronze: { deep: '#7E4F12', body: '#D6962A', core: '#FFE09A' }, arms: { deep: '#8A5A1C', body: '#EDB64E', core: '#FFF1CC' }, armor: { deep: '#8A5A1C', body: '#EDB64E', core: '#FFF1CC' },
};

/** Pictures that are drawn once. */
const urls = new Map<string, string>();

// ---- the rivers ----

const el = (tag: string, attrs: Readonly<Record<string, string | number>>, ...kids: Element[]): SVGElement => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};
/** The places on a field of 1000 by 400. */
const AT = {
  copper: [112, 70], tin: [112, 202], iron: [112, 334], 'copper:store': [246, 70], 'tin:store': [246, 202], 'iron:store': [246, 334],
  foundry: [408, 134], bronze: [572, 134], forge: [622, 312], arms: [800, 238], armor: [800, 344], men: [928, 262],
} as const;
type Place = keyof typeof AT;
const [W, H] = [1000, 400];
const at = (p: Place): string => `left:${(AT[p][0] / W) * 100}%;top:${(AT[p][1] / H) * 100}%`;
/** From place to place, level at both ends, or falling onto the second from above. */
function way(from: Place, to: Place, falls = false): string {
  const [a, b] = AT[from], [c, d] = AT[to];
  if (falls) return `M${a} ${b}C${c + 40} ${b} ${c + 26} ${b + 62} ${c + 6} ${b + 96}S${c - 6} ${d - 40} ${c} ${d}`;
  const m = (c - a) * 0.5;
  if (Math.abs(d - b) > 30) return `M${a} ${b}C${a + m} ${b} ${c - m} ${d} ${c} ${d}`;
  // One that runs level winds a little, as water does.
  const x = (a + c) / 2, y = (b + d) / 2, bend = Math.min(13, (c - a) / 20);
  return `M${a} ${b}C${a + m * 0.35} ${b} ${a + m * 0.45} ${y - bend} ${x - m * 0.25} ${y - bend * 0.7}S${x + m * 0.3} ${y + bend} ${x + m * 0.55} ${y + bend * 0.8}S${c - m * 0.2} ${d} ${c} ${d}`;
}

/** Px of width for each that flows in a turn, on a phone. CSS makes all of it wider on a desktop. The scale stays the same from turn to turn and from realm to realm, so a strong one looks strong. */
const WIDE = 1.15, LEAST = 3.5, MOST = 40;
const width = (n: number): number => Math.min(MOST, LEAST + n * WIDE);

interface Flow { readonly good: Good; readonly from: Place; readonly to: Place; readonly n: number; /** Something is on the road where nothing flows of itself. */ readonly carts?: boolean; readonly falls?: boolean; /** A gap is why nothing flows. */ readonly hurts?: boolean }
const line = (d: string, cls: string, w: number, color?: string): SVGElement => el('path', { d, class: cls, style: `--w:${Math.round(w * 10) / 10}px${color ? `;stroke:${color}` : ''}` });
function river(f: Flow): SVGElement {
  const d = way(f.from, f.to, f.falls), hue = HUE[f.good], w = width(f.n);
  if (!f.n) return el('g', { class: `bed${f.carts ? ' carts' : ''}${f.hurts ? ' hurts' : ''}` }, line(d, 'bank', 11), line(d, 'floor', 8.5), line(d, 'crack', 8.5), line(d, 'crack more', 4), ...(f.carts ? [line(d, 'cart', 6, hue.core)] : []));
  // From the dark skin at the banks to the light in the middle, as metal that has just been poured.
  return el('g', { class: 'river' }, line(d, 'glow', w + 12, hue.body), line(d, 'bank', w + 5), line(d, 'metal', w, hue.deep), line(d, 'metal', w * 0.8, hue.body), line(d, 'soft', w * 0.5, hue.core), line(d, 'core', Math.max(1.2, w * 0.17), hue.core), line(d, 'run', Math.max(1.6, w * 0.34)), line(d, 'run late', Math.max(1, w * 0.12)));
}
/** From the stores to the men nothing flows by itself: he hands it out in his cities. So it is a path of steps, lit while there is something to hand out. */
const steps = (d: string, lit: boolean): SVGElement => line(d, lit ? 'steps lit' : 'steps', 4);

/** The mountain the mines go into, in front of where the rivers begin. */
const EDGE = '92 0 84 20 100 40 114 56 114 90 98 104 88 118 100 134 92 150 104 172 114 188 114 222 98 238 86 252 96 268 90 284 104 304 114 320 114 352 100 368 92 384 98 400';
const CLIFF: readonly (readonly [string, string])[] = [
  ['cliff', `M0 0H92L${EDGE}H0z`],
  // Faces of the rock that lie in the shade, the ones nearest to the edge darkest.
  ['face', 'M0 0H58L40 34 0 52zM0 96 44 108 62 128 30 160 0 150zM0 236 40 246 58 262 34 290 0 282zM0 366 46 376 60 400H0z'],
  ['shade', 'M92 0 84 20 100 40 114 56V90L98 104 88 118 100 134 92 150 104 172 114 188V222L98 238 86 252 96 268 90 284 104 304 114 320V352L100 368 92 384 98 400H74L80 378 70 366 92 340V318L78 296 64 280 74 264 60 250 78 232 94 212V190L80 168 66 146 76 130 62 114 78 98 94 82V58L78 38 62 20 72 0z'],
  ['rim', `M${EDGE}`],
];
const rock = (d: string, cls: string): SVGElement => el('path', { d, class: cls });

/** The mouth of a mine in the rock: lit from within when metal comes out of it, boarded up when there is none. */
export function adit(good: Good, open: boolean): string {
  const key = `adit:${good}:${open}`, had = urls.get(key);
  if (had) return had;
  const { body, core } = HUE[good], wood = open ? ['#E0A93A', '#8F6420'] : ['#737C95', '#474F66'], arch = 'M9 46V24C9 13 16 7 24 7s15 6 15 17v22z';
  const url = `--i:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><radialGradient id="g" cx=".5" cy=".9" r=".9"><stop offset="0" stop-color="${core}"/><stop offset=".45" stop-color="${body}"/><stop offset="1" stop-color="#12151D"/></radialGradient>
    <path d="${arch}" fill="${open ? 'url(#g)' : '#0E1016'}"/>${open ? '' : '<path d="M9 22l30 9v5L9 27zM9 38l30-12v5L9 43z" fill="#5C6580"/>'}
    <path d="M3.5 46V22h6.5v24zM38 46V22h6.5v24z" fill="${wood[0]}"/><path d="M8 46V22h2v24zM42.5 46V22h2v24z" fill="${wood[1]}"/><path d="M1.5 21.5 16 2.5h16l14.5 19-5 3.5L29 8.5H19L6.5 25z" fill="${wood[0]}"/><path d="M6.5 25 19 8.5h10L41.5 25l-1.8 1.2L28 10.5h-8L8.3 26.2z" fill="${wood[1]}"/></svg>`)}")`;
  urls.set(key, url);
  return url;
}

// ---- what lies in store ----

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
  /** What matters most now, in words, for a phone where the list is out of sight. */
  readonly word?: { readonly n?: number; readonly text: string; go(): void };
  /** The elite all of it is for in the end: what it takes, or where it can be trained. */
  readonly goal?: { readonly t: string; readonly text: string; readonly ready: boolean; go(): void };
}
/** Which place on the picture a gap belongs to. The numbers there are those of the list. */
export function placeOf(g: Pick<SupplyView['gaps'][number], 'kind' | 'good'>): Step {
  const mined = g.good === 'copper' || g.good === 'tin' || g.good === 'iron';
  if (g.kind === 'men') return 'men';
  if (mined && (g.kind === 'source' || g.kind === 'thread')) return g.good;
  if (g.kind === 'works' || g.kind === 'idle') return g.good === 'copper' || g.good === 'tin' || g.good === 'bronze' ? 'foundry' : 'forge';
  return g.good;
}
/** What really comes to the stores in a turn: what finds no room is lost. */
export const adds = (n: number, g: SupplyGood): number => Math.max(0, n - (g.spilt ?? 0));
export const totals = (all: readonly Goods[]): Goods => Object.fromEntries((['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'] as const).map(g => [g, all.reduce((n, x) => n + (x[g] ?? 0), 0)]));

export function chainPicture(i: PictureInput): HTMLElement {
  const { chain: c } = i, good = (g: Good): SupplyGood => c.goods.find(x => x.good === g) ?? { good: g, now: 0, coming: 0, mined: 0, made: 0, used: 0 };
  const own = c.mines.filter(m => m.gives !== undefined), works = { foundry: c.works.filter(w => w.building === 'foundry'), forge: c.works.filter(w => w.building === 'forge') };
  const does = { foundry: { makes: totals(works.foundry.map(w => w.makes)), uses: totals(works.foundry.map(w => w.uses)) }, forge: { makes: totals(works.forge.map(w => w.makes)), uses: totals(works.forge.map(w => w.uses)) } };
  const f = (g: Good, from: Place, to: Place, n: number | undefined, more: Partial<Flow> = {}): Flow => ({ good: g, from, to, n: n ?? 0, hurts: c.gaps.some(x => (x.kind === 'source' && x.good === g && from !== 'bronze') || (x.kind === 'works' && (x.good === to || (from === placeOf(x) && x.good !== 'armor' && x.good !== 'arms')))), ...more });
  const raw = (['copper', 'tin', 'iron'] as const).map(g => f(g, g, `${g}:store`, good(g).mined, { carts: good(g).coming > 0 }));
  const flows: Flow[] = [...raw,
    f('copper', 'copper:store', 'foundry', does.foundry.uses.copper), f('tin', 'tin:store', 'foundry', does.foundry.uses.tin), f('bronze', 'foundry', 'bronze', does.foundry.makes.bronze),
    f('iron', 'iron:store', 'forge', does.forge.uses.iron), f('bronze', 'bronze', 'forge', does.forge.uses.bronze, { falls: true }), f('arms', 'forge', 'arms', does.forge.makes.arms), f('armor', 'forge', 'armor', does.forge.makes.armor)];
  const lit = (g: Good): boolean => good(g).now > 0;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'rivers' },
    // Beds first, so that a river that meets one runs over it.
    ...flows.filter(x => !x.n).map(river), steps(`M${AT.arms}C856 238 870 262 928 262`, lit('arms')), steps(`M${AT.armor}C868 344 880 290 928 290`, lit('armor')), ...(i.bronzeMen ? [steps(`M${AT.bronze}C690 116 860 110 928 220`, lit('bronze'))] : []), ...flows.filter(x => x.n).map(river),
    ...CLIFF.map(([cls, d]) => rock(d, cls)));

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
    return [node(g, g, `mine ${g} ${x.mined ? 'flows' : gapsAt(g) ? 'dry' : 'bare'}`, `${cap(g)}. ${of.length ? `${many(of.length, 'mine')} ${of.length === 1 ? 'gives' : 'give'} ${num(x.mined)} a turn.${x.spilt ? ` ${num(x.spilt)} of it finds no room and is lost.` : ''}` : 'You have no mine of it.'} ${stock(x)}${gapsAt(g)}`,
      h('span', { class: 'tag' }, h('span', { class: 'nm', text: cap(g) }), x.mined ? h('b', { text: `+${num(adds(x.mined, x))}` }) : h('b', { class: 'none', text: 'No mine' }), !!x.spilt && h('small', { class: 'spilt', text: 'Stores full' }), of.length > 0 && h('small', { class: 'long', text: of.length === 1 ? (big ? '1 large mine' : '1 mine') : `${many(of.length, 'mine')}${big ? `, ${num(big)} large` : ''}` })), h('span', { class: 'adit', 'aria-hidden': 'true', style: adit(g, x.mined > 0) }), seals(g)),
    node(`${g}:store`, g, `store ${x.now ? '' : 'empty'}`, '', h('span', { class: 'pile', style: pile(g, x.now) }), h('span', { class: 'tag' }, h('b', { text: num(x.now) }), cart(x.coming)))];
  });
  const smithy = (b: 'foundry' | 'forge'): Button => {
    const all = works[b], up = all.filter(w => w.level === 0), stand = all.filter(w => w.level > 0), out = does[b].makes, makes = goodsOf(out).length > 0;
    const full = stand.length > 0 && stand.every(w => w.full);
    const state = makes ? 'works' : full ? 'full' : stand.length ? 'still' : up.length ? 'rises' : 'bare', says = makes ? goodsOf(out).map(g => `+${num(out[g]!)}`).join(' ') : full ? 'Full' : stand.length ? 'Stands still' : up.length ? `In ${many(Math.min(...up.map(w => w.turnsLeft ?? 1)), 'turn')}` : 'None yet';
    return node(b, b, `smithy ${state}`, `${stand.length > 1 ? `${num(stand.length)} ${b === 'foundry' ? 'foundries' : 'forges'}` : cap(b)}. ${makes ? `Next turn ${goodsWords(out)} out of ${goodsWords(does[b].uses)}.` : full ? 'The city is full of what it makes.' : stand.length ? 'Stands still.' : up.length ? 'It is being built.' : 'You have none.'}${gapsAt(b)}`,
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
      ...(['arms', 'armor'] as const).map(p => h('span', { class: (p === 'arms' ? arms : armor) ? 'share' : 'share none' }, h('span', { class: 'pic', 'aria-hidden': 'true', style: KIT_ICON[p] }), h('b', { text: num(p === 'arms' ? arms : armor) }), h('small', { text: `of ${num(units)}` })))), seals('men'));

  // What all of it is for, in one line.
  const out = goodsOf(totals(c.works.map(w => w.makes))).filter(g => g !== 'bronze' || !does.forge.makes.arms), all = totals(c.works.map(w => w.makes));
  const stands = c.works.filter(w => w.level > 0), yields = h('p', { class: `yields${out.length ? '' : ' none'}` }, ...(out.length ? out.flatMap((g, k): (Node | string)[] => [...(k ? [' and '] : []), h('b', { text: num(all[g]!) }), ` ${g}`]) : [stands.length && stands.every(w => w.full) ? 'The stores are full' : stands.length || good('arms').now || good('armor').now ? 'Nothing next turn' : 'Nothing made yet']), out.length > 0 && h('small', { text: 'a turn' }));
  const w = i.word, word = w && keyed(button('', () => w.go(), 'word'), 'word');
  if (w && word) word.append(...(w.n ? [h('i', { class: 'seal', 'aria-hidden': 'true' }, h('span', { text: num(w.n) }))] : []), h('span', { text: w.text }));
  const g = i.goal, aim = g && keyed(button('', () => g.go(), `aimed${g.ready ? ' ready' : ''}`), 'aimed');
  if (g && aim) aim.append(portrait(g.t, 'bust') || '', h('span', {}, h('b', {}, wreath(), unitLabel(g.t)), h('small', { text: g.text })));
  return h('div', { class: `chain${c.whole ? ' whole' : ''}`, role: 'group', 'aria-label': `Your metal from the mine to the men. ${c.gaps.length ? `${many(c.gaps.length, 'gap')}.` : c.whole ? 'Nothing is missing.' : 'No gaps, and not whole yet.'}` },
    svg as unknown as HTMLElement, h('div', { class: 'told' }, yields, word), aim, ...mines, smithy('foundry'), store('bronze'), smithy('forge'), store('arms'), store('armor'), men);
}
