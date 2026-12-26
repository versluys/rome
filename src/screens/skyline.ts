// The city itself, drawn for this game (#352): what stands at a size, and what the next one adds. Each size adds its own
// parts, so a city that grows keeps what it had. What stands is struck gold, what could come is a drawing in cold stone, and
// what is going up burns. Everything stands on one line, y = 100. Like the pictures of the buildings, no page is made from strings.
import type { SettlementSize } from '../shared/hexmap';
import { LOOK } from './look';

/** One piece: its outline, its side in the shade, and its doors and windows. `z`: who stands in front. */
interface Part { readonly size: SettlementSize; readonly z: number; readonly body: string; readonly shade?: string; readonly dark?: string }
type Shape = Omit<Part, 'size' | 'z'>;

const G = 100;
const box = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`;
/** An opening with a round head, standing on `foot`. */
const arch = (x: number, foot: number, w: number, h: number): string => `M${x} ${foot}v${-(h - w / 2)}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}z`;
/** A house with its gable to us. */
const gable = (x: number, w: number, h: number, roof: number): Shape => { const m = x + w / 2, top = G - h; return { body: `M${x} ${G}V${top}L${m} ${top - roof}L${x + w} ${top}V${G}z`, shade: `M${m} ${top - roof}L${x + w} ${top}V${G}H${m}z`, dark: `${arch(m - 2, G, 4, 6)}${box(m - 1, top - 2, 2, 3)}` }; };
/** A house with its long side to us. */
const long = (x: number, w: number, h: number, roof: number): Shape => { const top = G - h, n = Math.max(2, Math.floor(w / 8)); return { body: `M${x} ${G}V${top}l3 ${-roof}h${w - 6}l3 ${roof}V${G}z`, shade: `M${x} ${top}l3 ${-roof}h${w - 6}l3 ${roof}z`, dark: Array.from({ length: n }, (_, i) => box(x + (w / n) * (i + 0.5) - 1.2, top + 2.5, 2.4, 3.2)).join('') }; };
const teeth = (x: number, w: number, y: number): string => { const n = Math.max(2, Math.round(w / 5)), t = w / (2 * n - 1); return `M${x} ${y}` + Array.from({ length: n }, (_, i) => `v-3h${t}${i < n - 1 ? `v3h${t}` : 'v3'}`).join(''); };
/** A tower with a battlement, or with a roof. */
const tower = (x: number, w: number, h: number, roof = 0): Shape => { const top = G - h, m = x + w / 2; return {
  body: roof ? `M${x} ${G}V${top}h-1.5L${m} ${top - roof}L${x + w + 1.5} ${top}h-1.5V${G}z` : `${teeth(x - 1.5, w + 3, top)}v3h-1.5V${G}H${x}V${top + 3}h-1.5z`,
  shade: roof ? `M${m} ${top - roof}L${x + w + 1.5} ${top}h-1.5V${G}H${m}z` : box(x + w * 0.6, top + 3, w * 0.4, h - 3), dark: [0.3, 0.6].filter(p => h * p > 10 || p === 0.3).map(p => box(m - 1, top + h * p - 2, 2, 5)).join('') }; };
const wall = (x: number, w: number, h: number): Shape => ({ body: `${teeth(x, w, G - h)}V${G}H${x}z`, shade: box(x, G - h + 2.5, w, 1.6) });
/** The gate of a city, with a tower on each side. */
const gate = (x: number): Shape => ({ body: `${teeth(x, 10, 79)}v5h12v-5${teeth(x + 22, 10, 79).replace(/^M[\d.]+ [\d.]+/, '')}V${G}H${x}z`, shade: `${box(x + 7, 80, 3, 20)}${box(x + 29, 80, 3, 20)}`, dark: arch(x + 12, G, 8, 11) });
/** Steps, columns and a gable. */
const temple = (x: number, w: number, h: number): Shape => { const top = G - h, n = Math.round(w / 7), at = (w - 6) / (n - 0.45); return { body: `M${x} ${G}V${G - 3}h2V${top}h-2v-3L${x + w / 2} ${top - 12}L${x + w} ${top - 3}v3h-2V${G - 3}h2V${G}z`, shade: `M${x + 6} ${top - 3}L${x + w / 2} ${top - 9}L${x + w - 6} ${top - 3}z`, dark: Array.from({ length: n - 1 }, (_, i) => box(x + 3 + at * i + at * 0.55, top + 1.5, at * 0.45, h - 5)).join('') }; };
/** Arches that bring the water. */
const arches = (x: number, w: number, h: number, n: number): Shape => { const t = w / n; return { body: `M${x} ${G}V${G - h}h${w}V${G}z${Array.from({ length: n }, (_, i) => arch(x + t * i + t * 0.17, G, t * 0.66, h - 6)).join('')}`, shade: box(x, G - h + 2.5, w, 1.2) }; };
/** A round hall under a dome. */
const dome = (x: number, w: number, h: number): Shape => { const r = w / 2, spring = G - h + r * 0.8 + 6, m = x + r; return { body: `M${x - 2} ${G}V${spring + 5}h2V${spring}a${r} ${r * 0.8} 0 0 1 ${r - 2} ${-r * 0.8}v-5l2-3 2 3v5a${r} ${r * 0.8} 0 0 1 ${r - 2} ${r * 0.8}v5h2V${G}z`, shade: `M${m + r * 0.25} ${spring - r * 0.76}A${r} ${r * 0.8} 0 0 1 ${x + w} ${spring}v5h2V${G}h${-r * 0.75}V${spring}z`, dark: Array.from({ length: Math.round(w / 8) }, (_, i, all = Math.round(w / 8)) => arch(x + (w / all) * (i + 0.5) - 1.6, spring + 14, 3.2, 8)).join('') }; };
const tree = (x: number, h: number): Shape => ({ body: `M${x} ${G}v-3c-5-2-4.5-${Math.round(h * 0.55)} 0-${h}c4.5 ${h - Math.round(h * 0.55)} 5 ${h - 2} 0 ${h}v3z`, shade: `M${x} ${G - 3 - h + 2}c4.5 ${h - Math.round(h * 0.55)} 5 ${h - 4} 0 ${h - 2}z` });
/** A column with somebody on it. */
const column = (x: number, h: number): Shape => ({ body: `M${x - 5} ${G}v-5h2.5V${G - h}h-1.5v-3h2c0-4-1-7 .8-9a2.2 2.2 0 1 1 2.4 0c1.8 2 .8 5 .8 9h2v3h-1.5V${G - 5}h2.5v5z`, shade: box(x + 0.5, G - h, 2, h - 5) });

/** The wall stands before the houses. While it is only a drawing they show through it. */
const FRONT = 70;
const on = (size: SettlementSize, z: number, ...shapes: Shape[]): Part[] => shapes.map(s => ({ size, z, ...s }));
const PARTS: readonly Part[] = [
  // A few houses and a tree.
  ...on(1, 50, tree(168, 21), gable(173, 17, 10, 9), long(191, 24, 9, 7), gable(216, 14, 8, 8)),
  // A street, and a tower with a bell.
  ...on(2, 44, tower(203, 9, 33, 10)), ...on(2, 46, gable(150, 17, 12, 10), long(231, 27, 11, 8), gable(133, 15, 9, 8), tree(263, 19), gable(267, 14, 8, 7)),
  // A wall with a gate, and a temple over the roofs.
  ...on(3, 34, temple(219, 42, 27), long(150, 34, 25, 9)), ...on(3, FRONT, wall(104, 192, 10), tower(98, 13, 25), tower(289, 13, 25), gate(184)),
  // Water, high towers, and houses outside the wall.
  ...on(4, 20, arches(10, 90, 31, 6)), ...on(4, 26, tower(138, 14, 52), dome(262, 30, 47)), ...on(4, 60, gable(306, 16, 11, 9), long(323, 26, 10, 8), gable(350, 14, 9, 8), tree(368, 20)),
  // The great hall, and all that a seat of power has round it.
  ...on(5, 10, dome(170, 52, 86), tower(154, 13, 62), tower(225, 13, 62)), ...on(5, 12, column(306, 58), tower(112, 12, 43, 12), arches(318, 78, 27, 6)), ...on(5, 62, gable(76, 15, 11, 9), long(49, 26, 10, 8), gable(34, 14, 9, 8), tree(28, 20)),
].sort((a, b) => a.z - b.z);

export interface City { readonly size: SettlementSize; /** What the next size adds is shown too: how near it is from 0 to 1, or that it is going up. */ readonly next: number | 'burns' | null; /** Only what lies within the walls, for a small picture. */ readonly near?: boolean }

/** How much of the plain is in the picture. A village would be lost in all of it. */
const WIDE: Readonly<Record<SettlementSize, number>> = { 1: 200, 2: 270, 3: 400, 4: 400, 5: 400 }, NEAR: typeof WIDE = { 1: 76, 2: 158, 3: 216, 4: 216, 5: 216 };

const seen = new Map<string, string>();
/** The style of an element that is this city. */
export function skyline({ size, next, near }: City): string {
  const key = `${size}:${next}:${near}`, had = seen.get(key);
  if (had) return had;
  const ink = '#12151D', wide = near ? NEAR[size] : WIDE[size], high = near ? Math.max(wide * 0.36, size * 20) : wide / 4, faint = typeof next === 'number' ? 0.5 + 0.4 * next : 1;
  const part = (p: Part): string => {
    const up = p.size > size, cold = up && next !== 'burns', shade = `fill="${ink}" fill-opacity="${cold ? 0.35 : 0.34}"`;
    return `<g${cold ? ` opacity="${faint}"` : ''}><path d="${p.body}" fill-rule="evenodd" fill="${cold ? (p.z === FRONT ? 'none' : '#252C3C') : up ? 'url(#f)' : 'url(#g)'}" stroke="${cold ? '#8089A3' : ink}" stroke-width="${cold ? 0.9 : 1.1}" stroke-linejoin="round"/>${p.shade ? `<path d="${p.shade}" ${shade}/>` : ''}${p.dark ? `<path d="${p.dark}" fill="${cold ? '#8089A3' : up ? LOOK.text : ink}" fill-opacity="${cold ? 0.55 : 0.9}"/>` : ''}</g>`;
  };
  const down = (id: string, ...stops: [number, string][]): string => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="14" x2="0" y2="${G}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${G * 2 - wide / 2} ${G - high} ${wide} ${high}"><defs>${down('g', [0, LOOK.light], [0.62, LOOK.gold], [1, '#C97A2E'])}${down('f', [0, LOOK.light], [0.5, LOOK.ember], [1, '#7A3A20'])}</defs>${PARTS.filter(p => p.size <= size + (next === null ? 0 : 1)).map(part).join('')}</svg>`;
  const style = `--i:url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  seen.set(key, style);
  return style;
}
