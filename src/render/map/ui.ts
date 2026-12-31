// The map's page furniture: the size toggle, the counts panel and the hex info card. What a line means and
// how the map is handled is in tooltips (#300): a mark on the bar and one on the card. It reuses index.html's .panel and button styles and hides the battle's DOM while open.
import { NARROW_PASSES, type HexCounts, type HexRecord, type HexTerrain, type LakeRecord, type RegionRecord, type TerrainClass } from '../../shared/hexmap';
import { FACTION_NAMES as SIDE_NAMES } from '../../shared/campaign';
import { mapColorOf, sideOf } from './layers/regions';
import { TERRAIN_COLORS, TERRAIN_LABELS } from './layers/relief';
import { joinTips, markHtml, termHtml, tipAttr } from '../../ui/tip';
import type { PanelFact } from './army/panel';
import type { Row } from './holdings';
import { SURVEY_TIP } from './layers/survey';
import { riverRows, type RiverPlace } from './river-places';
import { MAP_HEX_SIZES, type HexSize } from './data';

const CSS = `
body.mapview>*:not(#mapRoot):not(#tip):not(style):not(script){display:none!important}
body.mapview{background:#1d2a33}
/* As high as what is really visible: a phone's browser bars come and go (openMap keeps --seen). */
#mapRoot{position:fixed;left:0;right:0;top:var(--seen-top,0);height:var(--seen,100dvh)}
#mapCanvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none}
#mapRoot .mbar{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(8px,env(safe-area-inset-left));display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:6px 8px;max-width:calc(100% - 16px)}
#mapRoot .mbar h1{font:700 16px/1 "Cinzel",serif;color:var(--bronze2);margin:0 6px 0 2px;white-space:nowrap}
#mapRoot .mbar .lbl{font-size:13px;color:var(--mute);margin-left:4px}
#mapRoot .mbar a{color:var(--mute);font-size:13px;margin-left:6px;text-decoration:underline;white-space:nowrap}
#mapRoot .mcounts{position:absolute;top:max(8px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));padding:8px 10px;width:270px}
#mapRoot .mcounts h2,#mapRoot .minfo h2{font:600 15px/1.1 "Cinzel",serif;color:var(--bronze2);margin:0 0 4px}
#mapRoot table{font-size:13px;margin:0}
#mapRoot td{padding:2px 4px}
#mapRoot .minfo{position:absolute;left:max(8px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));padding:8px 10px;width:250px;max-height:calc(100% - 90px);display:flex;flex-direction:column}
#mapRoot .minfo>*{flex:none}
#mapRoot .minfo .mscroll{flex:0 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin}
#mapRoot .minfo .wall td:last-child{color:#ffb08a;font-weight:600}
#mapRoot .minfo .pass td:last-child{color:#ffd76e;font-weight:600}
#mapRoot .minfo td{white-space:normal}
#mapRoot .minfo .sub{color:var(--mute);font-size:13px;margin:0 0 4px}
#mapRoot .minfo.empty{display:none}
#mapRoot .minfo h2{display:flex;align-items:center;justify-content:space-between;gap:12px}
#mapRoot .mbar .tipm{margin:0 8px}
#mapRoot .mload{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:10px 16px;font:600 15px "Cinzel",serif}
#mapRoot [hidden]{display:none!important}
#mapRoot .sw{display:inline-block;width:9px;height:9px;margin-right:5px;border:1px solid rgba(0,0,0,.5);vertical-align:baseline}
#mapRoot .minfo .sep td{padding-top:5px;color:var(--mute)}
#mapRoot .mcounts.closed{display:none}
@media (max-height:500px){
  #mapRoot .mbar{padding:4px 6px;gap:4px}
  #mapRoot .mbar h1,#mapRoot .mbar .lbl{display:none}
  #mapRoot button{min-height:36px;min-width:36px;padding:0 8px;font-size:13px}
  #mapRoot .mcounts{top:auto;bottom:max(8px,env(safe-area-inset-bottom));width:240px;padding:6px 8px}
  #mapRoot .minfo{width:225px;padding:6px 8px;max-height:calc(100% - 64px)}
  #mapRoot td{padding:1px 4px}
  #mapRoot table{font-size:12px}
}
`;

const pct = (f: number) => `${(f * 100).toFixed(f > 0 && f < 0.01 ? 1 : 0)}%`;
const num = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** A line of the card. `sw`: a small square of that color before it. `cls`: 'sep' is a heading, 'wall' and 'pass' stand out. */
interface Line { readonly k: string; readonly v: string; readonly tip?: string; readonly sw?: string; readonly cls?: 'sep' | 'wall' | 'pass'; readonly label?: string }
const row = (k: string, v: string, tip?: string): Line => ({ k, v, ...(tip && { tip }) });
const plain = (l: Line): string => (l.cls === 'sep' ? `<tr class="sep"><td colspan="2">${esc(l.k)}</td></tr>`
  : `<tr${l.cls ? ` class="${l.cls}"` : ''}><td>${l.label ? `<span class="sw" style="background:${l.label}"></span>` : ''}${esc(l.k)}</td><td>${l.sw ? `<span class="sw" style="background:${l.sw}"></span>` : ''}${termHtml(l.v, l.tip)}</td></tr>`);

/** What a line of the card means, by its name. A line can add its own. */
const MEANS: Readonly<Record<string, string>> = {
  Worth: 'Farm income is grain, timber, cattle and wine. What a mine or a harbor brings comes on top.',
  Yields: 'Out of 100, which is the best hex on the map for that good.',
  'Marching cost': 'What the hex costs an army off the road in summer. Flat, open, watered ground costs 1.',
  'Battle map': 'The ground a battle here would be fought on, the most likely first.',
  'Cannot cross': 'No army gets over the river from here. It has to go round by a ford or a ferry.',
  Crossing: 'Here an army gets over a river that stops it elsewhere. It costs extra movement.',
  'Slow to cross': 'An army can cross, for extra movement.', Ferry: 'Crossing by ferry is slightly slower.',
};
const meant = (l: Line): Line => { const tip = joinTips(l.tip, MEANS[l.k]); return tip ? { ...l, tip: tip.replace(/\n/g, ' ') } : l; };
/** The lines as they stand on a card, and behind its mark what they mean. A card that only follows the mouse has no tooltips: the mouse cannot reach it. */
export function cardHtml(title: string, sub: string, lines: readonly Line[], pinned: boolean): string {
  const all = pinned ? lines.map(meant) : lines.map(({ tip: _, ...l }) => l);
  return `<h2><span>${title}</span>${markHtml(joinTips(...all.map(l => 'tip' in l && l.tip && `${l.k}\t${l.tip}`)))}</h2>${sub}<div class="mscroll"><table>${all.map(plain).join('')}</table></div>`;
}

const m = (n: number) => `${num(n)} m`;

/** Terrain rows for the hex card: elevation, ruggedness, slope and class shares (largest first). */
function terrainRows(t: HexTerrain): Line[] {
  const classes = (Object.entries(t.terrain) as [TerrainClass, number][]).filter(([, f]) => f >= 0.005).sort((a, b) => b[1] - a[1]);
  if (!classes.length && !t.elevMax) return [];
  return [
    { k: 'Terrain', v: '', cls: 'sep' },
    ...(t.impassable ? [{ k: 'Movement', v: 'Impassable on foot', cls: 'wall' as const }] : t.passes?.length ? [{ k: t.passes.length > 1 ? 'Passes' : 'Pass', v: t.passes.join(', '), cls: 'pass' as const }] : []),
    row('Elevation', `${m(t.elevMean)} mean`),
    row('Low to high', `${num(t.elevMin)} to ${m(t.elevMax)}`),
    row('Ruggedness', `sd ${m(t.elevSd)}, ${t.slopeMean.toFixed(1)}°`, 'How much the height varies in the hex (one standard deviation), and its average slope.'),
    ...classes.map(([c, f]): Line => ({ k: TERRAIN_LABELS[c] ?? c, v: pct(f), label: TERRAIN_COLORS[c] })),
  ];
}

const LAKE_KIND: Record<LakeRecord['class'], string> = { lake: 'Lake', alkaline: 'Alkaline lake', reservoir: 'Reservoir (modern)' };

/** The lake under the pointer: name and kind; for a restored lake also how and when it was drained, and its source. */
function lakeRows(l: LakeRecord): Line[] {
  const past = l.kind === 'historic' ? `Restored to its pre-1850 extent.${l.drained ? ` Drained: ${l.drained}.` : ''} ` : '';
  return [{ k: l.name ?? 'Unnamed lake', v: '', cls: 'sep' },
    row('Kind', l.kind === 'historic' ? 'Restored lake' : LAKE_KIND[l.class] ?? l.class, `${past}Source: ${l.source}`),
    row('Area', `${num(Math.round(l.areaKm2))} km² (${num(Math.round(l.areaKm2 / 2.59))} sq mi)`),
    ...(l.levelM !== undefined ? [row('Level', `${num(Math.round(l.levelM))} m (${num(Math.round(l.levelM * 3.28084))} ft)`)] : [])];
}

/** What spiral 2 knows about a hex: its region, the roads through it, a ferry and any landmark summit in it. */
export interface RoadWords { readonly name: string; readonly paved?: true; /** He is having it paved: the turns that are left. */ readonly turns?: number }
export interface HexPlace { region?: RegionRecord; roads?: readonly RoadWords[]; peaks?: string[]; ferry?: string; river?: RiverPlace; /** Its town, and the mines and harbors in it or held from it (holdings.ts). */ holdings?: Row[]; /** Only in a campaign: that he cannot see this ground. */ sight?: PanelFact; /** Only in a campaign: who holds the place in it, its garrison, and the army whose ground it is. */ held?: Row[]; /** Lines from the surveys (surveys.ts). */ more?: Row[] }

/** The roads through a hex: the paved ones first, and one that is being paved with how long it takes. */
export function roadRows(roads: readonly RoadWords[]): Line[] {
  const list = (all: readonly string[]): string => (all.length > 3 ? `${all.slice(0, 3).join('; ')}; ${all.length - 3} more` : all.join('; ')), stone = roads.filter(r => r.paved).map(r => r.name), rest = roads.filter(r => !r.paved);
  const words = [...rest].sort((a, b) => Number(b.turns !== undefined) - Number(a.turns !== undefined)).map(r => (r.turns === undefined ? r.name : `${r.name}, paved in ${r.turns === 1 ? '1 turn' : `${r.turns} turns`}`));
  return [...(stone.length ? [row('Paved road', list(stone))] : []), ...(words.length ? [row('Road', list(words)), row('Surface', 'Dirt track')] : [])];
}
function placeRows(id: string, p: HexPlace): Line[] {
  const r = p.region, rows = (list: readonly Row[] | undefined): Line[] => (list ?? []).map(x => row(...x));
  return [
    ...(r ? [{ k: 'Region', v: `${r.name}${r.hex === id ? (r.seat ? ' (faction capital)' : ' (capital)') : ''}`, sw: mapColorOf(sideOf(r)) }, row(p.held?.some(([k]) => k === 'Town held by') ? 'Region held by' : 'Held by', SIDE_NAMES[sideOf(r)]),
      ...(r.hex === id ? [row('Region size', `${num(r.hexes.length)} hexes`), row('Near', r.near)] : [])] : []),
    ...rows(p.held),
    ...(p.sight ? [row('Sight', p.sight.text, p.sight.tip)] : []),
    ...rows(p.holdings),
    ...(p.peaks ?? []).map(n => row('Summit', n)),
    ...roadRows(p.roads ?? []),
    ...rows(riverRows(p.river)),
    ...rows(p.more),
    ...(p.ferry ? [row('Ferry', p.ferry)] : []),
  ];
}

/** Rows for checking the map's data, not for playing on it. */
const REVIEW_ROWS = ['Region size', 'Near', 'Near water', 'Surface'];
/** What a narrow pass is, for a tooltip (#229). */
const NARROW = 'Rock closes in on both sides. An army that is attacked here holds the gap until half of its men are dead, so a few can hold many. It still runs from an army far bigger, unless you order it to hold.';
/** The hex card in a campaign. */
export function placeCard(h: HexRecord, t: HexTerrain | undefined, lake: LakeRecord | undefined, p: HexPlace | undefined, pinned: boolean): string {
  const r = p?.region, town = p?.holdings?.find(([k]) => k === 'Town')?.[1], ground = t ? (Object.entries(t.terrain) as [TerrainClass, number][]).filter(([, f]) => f >= 0.15).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => (TERRAIN_LABELS[c] ?? c).toLowerCase()) : [];
  const title = town ?? (r ? (r.hex === h.id ? r.name : `${r.name} region`) : lake ? lake.name ?? 'A lake' : h.land < 0.5 ? 'Open sea' : 'Beyond the map');
  return cardHtml(esc(title), '', [
    ...(p ? placeRows(h.id, { ...p, holdings: p.holdings?.filter(([k]) => k !== 'Town'), more: pinned ? p.more : undefined }).filter(l => !REVIEW_ROWS.includes(l.k)) : []),
    ...(ground.length ? [row('Ground', ground.join(', '))] : []),
    ...(t?.impassable ? [{ k: 'Movement', v: 'Too high to cross', cls: 'wall' as const }] : t?.passes?.length ? [{ k: 'Pass', v: `${t.passes.join(', ')}${h.id in NARROW_PASSES ? ', narrow' : ''}`, cls: 'pass' as const, ...(h.id in NARROW_PASSES && { tip: NARROW }) }] : []),
    ...(lake && r ? [row('Lake', lake.name ?? 'Unnamed lake')] : []),
  ], pinned);
}

/** The buttons of the bar: name, class, whether it is on at first, and what it shows. */
export const MAP_BUTTONS: readonly (readonly [string, string, boolean, string])[] = [
  ['Regions', 'mrbtn', true, 'Shows the regions, their borders and their capitals.'], ['Rivers', 'mvbtn', true, 'Shows the rivers, and where they can be crossed.'],
  ['Barriers', 'mxbtn', false, 'Shows where rivers stop armies.'], ['Roads', 'mdbtn', true, 'Shows the roads.'],
  ['Labels', 'mlbtn', true, 'Shows the names of summits, ranges and passes.'], ['Walls', 'mwbtn', true, 'Shows the ground too high to cross, and the passes through it.'],
];
const COUNTS = 'Shows how many hexes there are of each kind.';
export const moveTip = (touch: boolean): string => (touch ? 'One finger moves the map, two zoom.' : 'Drag the map or use W A S D to move it. The wheel, + and - zoom.');

export class MapUi {
  readonly root: HTMLDivElement;
  readonly canvas: HTMLCanvasElement;
  private readonly sizeButtons = new Map<HexSize, HTMLButtonElement>();
  private readonly counts: HTMLDivElement;
  private readonly info: HTMLDivElement;
  private readonly loading: HTMLDivElement;
  /** In a campaign the card says what a place is and who holds it, without the review tool's measurements. */
  private readonly play: boolean;
  onSize: (s: HexSize) => void = () => {};
  onLabels: (on: boolean) => void = () => {};
  onWalls: (on: boolean) => void = () => {};
  onRegions: (on: boolean) => void = () => {};
  onRivers: (on: boolean) => void = () => {};
  onBarriers: (on: boolean) => void = () => {};
  onRoads: (on: boolean) => void = () => {};

  /** `host`: the box a campaign gives the map. Without one the map is a page of its own. */
  constructor(touch: boolean, host?: HTMLElement) {
    this.play = !!host;
    if (!host) { document.body.classList.add('mapview'); document.title = 'Rome USA: Campaign Map'; }

    this.root = document.createElement('div');
    this.root.id = 'mapRoot';
    this.root.innerHTML = `
      <canvas id="mapCanvas" aria-label="Campaign map" tabindex="0"></canvas>
      <div class="mbar panel"><h1>Campaign map</h1>
        ${(/[?&]hex=(?!10\b)|[?&]sizes\b/.test(location.search) ? MAP_HEX_SIZES : []).map(s => `<button data-size="${s}">${s} mi</button>`).join('')}
        ${MAP_BUTTONS.map(([name, cls, on, tip]) => `<button class="${cls}${on ? ' on' : ''}"${tipAttr(tip)}>${name}</button>`).join('')}<button class="mcbtn"${tipAttr(COUNTS)}>Counts</button>
        ${markHtml(joinTips(...(host ? [] : [moveTip(touch), touch ? 'Tap a hex to see what is there.' : 'Point at a hex to see what is there, and click to keep its card open.']), ...(touch ? [...MAP_BUTTONS.map(([name, , , tip]) => `${name}\t${tip}`), ...(host ? [] : [`Counts\t${COUNTS}`]), `Survey\t${SURVEY_TIP}`] : host ? ['The gold ones are on show.'] : []), !host && 'The names of ranges and passes are approximate.'))}
        ${host ? '' : '<a href="/battle">Battle</a><a href="/">Main menu</a>'}</div>
      <div class="mcounts panel closed"></div>
      <div class="minfo panel empty"></div>
      <div class="mload panel">Loading map</div>`;
    const style = document.createElement('style');
    style.textContent = CSS;
    this.root.append(style);
    this.root.classList.toggle('play', !!host);
    (host ?? document.body).append(this.root);
    this.canvas = this.root.querySelector('#mapCanvas')!;
    this.counts = this.root.querySelector('.mcounts')!;
    this.info = this.root.querySelector('.minfo')!;
    this.loading = this.root.querySelector('.mload')!;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('button[data-size]')) {
      const s = Number(b.dataset.size) as HexSize;
      this.sizeButtons.set(s, b);
      b.addEventListener('click', () => this.onSize(s));
    }
    const lb = this.root.querySelector<HTMLButtonElement>('.mlbtn')!;
    lb.addEventListener('click', () => this.onLabels(lb.classList.toggle('on')));
    const wb = this.root.querySelector<HTMLButtonElement>('.mwbtn')!;
    wb.addEventListener('click', () => this.onWalls(wb.classList.toggle('on')));
    const rb = this.root.querySelector<HTMLButtonElement>('.mrbtn')!;
    rb.addEventListener('click', () => this.onRegions(rb.classList.toggle('on')));
    const vb = this.root.querySelector<HTMLButtonElement>('.mvbtn')!;
    vb.addEventListener('click', () => this.onRivers(vb.classList.toggle('on')));
    const xb = this.root.querySelector<HTMLButtonElement>('.mxbtn')!;
    xb.addEventListener('click', () => this.onBarriers(xb.classList.toggle('on')));
    const db = this.root.querySelector<HTMLButtonElement>('.mdbtn')!;
    db.addEventListener('click', () => this.onRoads(db.classList.toggle('on')));
    const cb = this.root.querySelector<HTMLButtonElement>('.mcbtn')!;
    cb.addEventListener('click', () => {
      const closed = this.counts.classList.toggle('closed');
      cb.classList.toggle('on', !closed);
    });
    this.showHex(undefined, false);
  }

  /** Bottom edge of the top bar, CSS px. */
  barBottom(): number { return this.root.querySelector('.mbar')!.getBoundingClientRect().bottom; }

  setLoading(msg: string | null): void {
    this.loading.hidden = msg === null;
    if (msg) this.loading.textContent = msg;
  }

  setSize(size: HexSize): void {
    for (const [s, b] of this.sizeButtons) b.classList.toggle('on', s === size);
  }

  setCounts(size: HexSize, c: HexCounts, hexSqMi: number): void {
    this.counts.innerHTML = `<h2>${size}-mile hexes</h2><table>${[
      row('Hex area', `${num(Math.round(hexSqMi))} sq mi`),
      row('Land, majority five-state', num(c.land_majority)),
      row('Land, any five-state share', num(c.land_any)),
      row('Five-state area in hexes', num(c.land_area_equiv)),
      row('Coastal', num(c.coastal)),
      row('Sea', num(c.sea)),
      row('Hexes in file', num(c.hexes_in_file)),
      row('Rows x columns', `${c.rows} x ${c.cols}`),
    ].map(plain).join('')}</table>`;
  }

  /** Hex details; `pinned` says whether it was clicked or tapped (true) or is only hovered. */
  showHex(h: HexRecord | undefined, pinned: boolean, t?: HexTerrain, lake?: LakeRecord, place?: HexPlace): void {
    if (!h) {
      this.info.classList.add('empty');
      this.info.innerHTML = '';
      return;
    }
    this.info.classList.remove('empty');
    if (this.play) { this.info.innerHTML = placeCard(h, t, lake, place, pinned); return; }
    // No modern state or province names on the card (Eric, Dec 21): only how much of the hex is in
    // the play area (five states plus Vancouver Island and the land east of Nevada, which is also counted in `other`).
    const regionTotal = Object.values(h.regions ?? {}).reduce((a, f) => a + (f ?? 0), 0);
    const playable = Object.values(h.states).reduce((a, f) => a + (f ?? 0), 0) + regionTotal;
    const offMap = h.other - regionTotal;
    const lat = `${Math.abs(h.lat).toFixed(2)}${h.lat >= 0 ? 'N' : 'S'}`, lon = `${Math.abs(h.lon).toFixed(2)}${h.lon >= 0 ? 'E' : 'W'}`;
    this.info.innerHTML = cardHtml(`Hex ${esc(h.id)}`, `<p class="sub">${lat} ${lon}, col ${h.col}, row ${h.row}</p>`, [
      ...(place ? placeRows(h.id, place) : []),
      ...(playable > 0.0005 ? [row('Playable land', pct(playable))] : []),
      ...(offMap > 0.0005 ? [row('Land off the map', pct(offMap))] : []),
      ...(h.ocean > 0.0005 ? [row('Land', pct(h.land)), row('Ocean', pct(h.ocean))] : []),
      row('Coast', h.coast ? 'yes' : 'no'),
      ...(t ? terrainRows(t) : []),
      ...(lake ? lakeRows(lake) : []),
    ], pinned);
  }
}
