// Map surveys (spirals 4 to 6): what each choice in the Survey menu colors, and what the hex card adds.
// Pure data in, colors and words out, so tests can run it. The files are optional: a menu entry shows
// only when its file is there.
import type { BattlefieldsFile, BattleMap, BattleTagsFile, CostPart, MovementFile, Ore, ResourcesFile, WaterKind, Yield } from '../../shared/hexmap';
import { ALL, type Known, type Row } from './holdings';

export type SurveyId = 'none' | Yield | 'ores' | 'march' | 'coast' | 'battle';
export type Rgba = [number, number, number, number];
export interface SurveyFiles { resources?: ResourcesFile; movement?: MovementFile; battle?: BattleTagsFile; fields?: BattlefieldsFile }
export interface Survey { id: SurveyId; label: string; fill: Map<string, Rgba>; legend: { color: string; text: string }[];
  /** What the colors mean, for a tooltip. */ note: string;
  /** The note in a campaign, where only what the player has found is shown. */ found?: string; /** The colors tell what a hex yields, so in a campaign only hexes he has seen have one. */ tells?: true }
export interface Mark { name: string; kind: Ore | 'harbor' | 'field'; big: boolean; xy: [number, number]; /** Page it opens. */ href?: string }

const rgb = (h: string): [number, number, number] => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
/** Light to dark, one hue each: more of the good is darker. By square root, because most hexes yield far less than the best one. */
const RAMP: Record<Yield, [string, string]> = { grain: ['#fff6c4', '#b34a00'], timber: ['#e2f5d2', '#064d22'], cattle: ['#fbe6d4', '#6e1f0a'], wine: ['#f8dcea', '#6a0640'] };
const YIELD_NAME: Record<Yield, string> = { grain: 'Grain', timber: 'Timber', cattle: 'Cattle', wine: 'Wine' };
/** One color for each ore, in the Survey menu and on the spoil heaps of the drawn mines (settlements/mines.ts). */
export const ORE_COLOR: Record<Ore, string> = { gold: '#ffc31f', silver: '#d3e0ee', copper: '#2f9e6b', tin: '#435680', iron: '#a13c22' };
/** Slow ground, blue to yellow to red: easy to hard. */
const MARCH: [number, string][] = [[1, '#2c7bb6'], [1.6, '#7fc3dc'], [2.3, '#ffffbf'], [3.4, '#f9a14a'], [5, '#c1191c']];
const SEA: Record<WaterKind, [string, string]> = { sheltered: ['#36c9b4', 'Sheltered'], coastal: ['#4f8fe0', 'Coastal'], open: ['#22407c', 'Open sea'] };
const OARS = 'Oared ships work in sheltered water.';
export const BATTLE: Record<BattleMap, [string, string]> = {
  'open-plain': ['#f2d670', 'Open plain'], 'rolling-hills': ['#c9a24e', 'Rolling hills'], 'steep-hills': ['#9a6a3a', 'Steep hills'], 'mountain-pass': ['#7d7f92', 'Mountain pass'],
  'pine-forest': ['#1f6b45', 'Pine forest'], 'oak-savanna': ['#8fae3c', 'Oak savanna'], 'desert-scrub': ['#e3a27a', 'Desert scrub'], marsh: ['#4fae9c', 'Marsh'], 'river-crossing': ['#2f74d0', 'River crossing'], coast: ['#a7d5ee', 'Coast'],
};
const PART_WORD: Record<CostPart, string> = { slope: 'slope', climb: 'climbing', forest: 'forest', dry: 'lack of water', ground: 'rough or soft ground' };

const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [0, 1, 2].map(i => a[i]! + (b[i]! - a[i]!) * t) as [number, number, number];
/** Cost of a hex to a color, along MARCH. */
export function marchColor(c: number): [number, number, number] {
  const k = MARCH.findIndex(([v]) => v >= c);
  if (k <= 0) return rgb(MARCH[k < 0 ? MARCH.length - 1 : 0]![1]);
  const [a, ca] = MARCH[k - 1]!, [b, cb] = MARCH[k]!;
  return mix(rgb(ca), rgb(cb), (c - a) / (b - a));
}
/** What a hex costs off the road in summer, before faction traits: 1 plus its parts. */
export const hexCost = (parts: Partial<Record<CostPart, number>>): number => 1 + Object.values(parts).reduce((a, b) => a + b, 0);

export function surveys(f: SurveyFiles): Survey[] {
  const out: Survey[] = [];
  if (f.resources) {
    for (const y of ['grain', 'timber', 'cattle', 'wine'] as const) {
      const [lo, hi] = RAMP[y].map(rgb) as [[number, number, number], [number, number, number]], fill = new Map<string, Rgba>();
      for (const h of f.resources.hexes) { const v = h.yields[y]; if (v) { const t = Math.sqrt(v / 100); fill.set(h.id, [...mix(lo, hi, t), 0.5 + 0.4 * t]); } }
      out.push({ id: y, label: YIELD_NAME[y], fill, legend: [{ color: RAMP[y][0], text: 'A little' }, { color: RAMP[y][1], text: 'The most on the map' }], note: 'The darker the color, the more a hex yields. Uncolored hexes yield none.', found: 'The darker the color, the more a hex yields. Only ground you have seen is colored. An uncolored hex there yields none.', tells: true });
    }
    out.push({ id: 'ores', label: 'Ores', fill: new Map(), legend: (Object.keys(ORE_COLOR) as Ore[]).map(o => ({ color: ORE_COLOR[o], text: o[0]!.toUpperCase() + o.slice(1) })), note: 'Large marks are major sites.', found: 'Only mines you have found are marked. Large marks are major sites.' });
  }
  if (f.movement) {
    const cost = new Map<string, Rgba>(), sea = new Map<string, Rgba>();
    for (const h of f.movement.hexes) {
      if (h.parts) cost.set(h.id, [...marchColor(hexCost(h.parts)), 0.62]);
      if (h.water) sea.set(h.id, [...rgb(SEA[h.water][0]), 0.6]);
    }
    out.push({ id: 'march', label: 'Marching cost', fill: cost, legend: MARCH.map(([v, color], i) => ({ color, text: i === MARCH.length - 1 ? `${v} or more` : String(v) })), note: 'What a hex costs an army off the road in summer. 1 is flat, open, watered ground. Uncolored land cannot be entered.' });
    out.push({ id: 'coast', label: 'Coast and harbors', fill: sea, legend: Object.values(SEA).map(([color, text]) => ({ color, text })), note: `${OARS} Large marks are great harbors.`, found: `${OARS} Only harbors you have found are marked. Large marks are great harbors.` });
  }
  if (f.battle) {
    const fill = new Map<string, Rgba>(), used = new Set<BattleMap>();
    for (const h of f.battle.hexes) { const m = h.maps[0]!; used.add(m); fill.set(h.id, [...rgb(BATTLE[m][0]), 0.62]); }
    out.push({ id: 'battle', label: 'Battle maps', fill, legend: (Object.keys(BATTLE) as BattleMap[]).filter(m => used.has(m)).map(m => ({ color: BATTLE[m][0], text: BATTLE[m][1] })), note: 'The most likely map in each hex. Tap a hex for the others, or a named battlefield to stand on it.' });
  }
  return out;
}

/** `known`: a mine or a harbor is marked only in a hex the player has seen. */
export function marks(f: SurveyFiles, id: SurveyId, known: Known = ALL): Mark[] {
  if (id === 'ores') return (f.resources?.ores ?? []).filter(o => known(o.hex)).map(o => ({ name: o.name, kind: o.ore, big: o.size === 'major', xy: o.xy }));
  if (id === 'coast') return (f.movement?.harbors ?? []).filter(h => known(h.hex)).map(h => ({ name: `${h.name} (${h.quality})`, kind: 'harbor' as const, big: h.quality === 'great', xy: h.xy }));
  if (id === 'battle') return (f.fields?.fields ?? []).map(b => ({ name: b.name, kind: 'field' as const, big: true, xy: b.xy, href: `?view=field&f=${encodeURIComponent(b.id)}` }));
  return [];
}

/** Lines the hex card adds, by hex. Towns, mines and harbors are in holdings.ts. */
export function surveyRows(f: SurveyFiles): (id: string, known?: Known) => Row[] {
  const res = new Map(f.resources?.hexes.map(h => [h.id, h.yields])), mov = new Map(f.movement?.hexes.map(h => [h.id, h])), bat = new Map(f.battle?.hexes.map(h => [h.id, h.maps]));
  return (id, known = ALL) => {
    const rows: Row[] = [], y = known(id) ? res.get(id) : undefined, m = mov.get(id), b = bat.get(id);
    if (y) rows.push(['Yields', (Object.entries(y) as [Yield, number][]).sort((a, c) => c[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')]);
    if (m?.parts) {
      const worst = (Object.entries(m.parts) as [CostPart, number][]).filter(([, v]) => v >= 0.25).sort((a, c) => c[1] - a[1]).slice(0, 2).map(([k]) => PART_WORD[k]);
      rows.push(['Marching cost', hexCost(m.parts).toFixed(1), ...(worst.length ? [`Because of its ${worst.join(' and ')}.`] : []) as [string?]]);
    }
    if (b) rows.push(['Battle map', b.map(k => BATTLE[k][1]).join(', ')]);
    return rows;
  };
}
