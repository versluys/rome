// The map's page furniture: the size toggle, the counts panel, the hex info card and a controls
// hint. It reuses index.html's .panel and button styles and hides the battle's DOM while open.
import type { HexCounts, HexRecord, HexTerrain, LakeRecord, RegionRecord, TerrainClass } from '../../shared/hexmap';
import { FACTION_COLORS, FACTION_NAMES } from './layers/regions';
import { TERRAIN_COLORS, TERRAIN_LABELS } from './layers/relief';
import { riverRows, type RiverPlace } from './river-places';
import { MAP_HEX_SIZES, type HexSize } from './data';

const CSS = `
body.mapview>*:not(#mapRoot):not(style):not(script){display:none!important}
body.mapview{background:#1d2a33}
#mapRoot{position:fixed;inset:0}
#mapCanvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none}
#mapRoot .mbar{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(8px,env(safe-area-inset-left));display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:6px 8px;max-width:calc(100% - 16px)}
#mapRoot .mbar h1{font:700 16px/1 "Cinzel",serif;color:var(--bronze2);margin:0 6px 0 2px;white-space:nowrap}
#mapRoot .mbar .lbl{font-size:13px;color:var(--mute);margin-left:4px}
#mapRoot .mbar a{color:var(--mute);font-size:13px;margin-left:6px;text-decoration:underline;white-space:nowrap}
#mapRoot .mcounts{position:absolute;top:max(8px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));padding:8px 10px;width:270px}
#mapRoot .mcounts h2,#mapRoot .minfo h2{font:600 15px/1.1 "Cinzel",serif;color:var(--bronze2);margin:0 0 4px}
#mapRoot table{font-size:13px;margin:0}
#mapRoot td{padding:2px 4px}
#mapRoot .minfo{position:absolute;left:max(8px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));padding:8px 10px;width:250px;max-height:calc(100% - 90px);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y}
#mapRoot .minfo .wall td:last-child{color:#ffb08a;font-weight:600}
#mapRoot .minfo .pass td:last-child{color:#ffd76e;font-weight:600}
#mapRoot .minfo .note{font-size:12px;line-height:1.3;margin:2px 0 0;color:var(--ink,#e8dcc0)}
#mapRoot .minfo .src{font-size:11px;line-height:1.3;color:var(--mute);margin:3px 0 0}
#mapRoot .minfo .src.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#mapRoot .minfo td{white-space:normal}
#mapRoot .minfo .sub{color:var(--mute);font-size:13px;margin:0 0 4px}
#mapRoot .minfo.empty table{display:none}
#mapRoot .mhint{position:absolute;right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));padding:6px 10px;font-size:13px;color:var(--mute);max-width:260px}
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
  #mapRoot .mhint{display:none}
}
`;

const pct = (f: number) => `${(f * 100).toFixed(f > 0 && f < 0.01 ? 1 : 0)}%`;
const num = (n: number) => n.toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const row = (k: string, v: string) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`;

const m = (n: number) => `${num(n)} m`;

/** Terrain rows for the hex card: elevation, ruggedness, slope and class shares (largest first). */
function terrainRows(t: HexTerrain): string[] {
  const classes = (Object.entries(t.terrain) as [TerrainClass, number][]).filter(([, f]) => f >= 0.005).sort((a, b) => b[1] - a[1]);
  if (!classes.length && !t.elevMax) return [];
  const move = t.impassable ? ['<tr class="wall"><td>Movement</td><td>Impassable on foot</td></tr>']
    : t.passes?.length ? [`<tr class="pass"><td>${t.passes.length > 1 ? 'Passes' : 'Pass'}</td><td>${esc(t.passes.join(', '))}</td></tr>`] : [];
  return [
    '<tr class="sep"><td colspan="2">Terrain</td></tr>',
    ...move,
    row('Elevation', `${m(t.elevMean)} mean`),
    row('Low to high', `${num(t.elevMin)} to ${m(t.elevMax)}`),
    row('Ruggedness', `sd ${m(t.elevSd)}, ${t.slopeMean.toFixed(1)}°`),
    ...classes.map(([c, f]) => `<tr><td><span class="sw" style="background:${TERRAIN_COLORS[c]}"></span>${esc(TERRAIN_LABELS[c] ?? c)}</td><td>${pct(f)}</td></tr>`),
  ];
}

const LAKE_KIND: Record<LakeRecord['class'], string> = { lake: 'Lake', alkaline: 'Alkaline lake', reservoir: 'Reservoir (modern)' };

/** The lake under the pointer: name and kind; for a restored lake also how and when it was drained, and its source. */
function lakeBlock(l: LakeRecord, pinned: boolean): string {
  const rows = [row('Kind', l.kind === 'historic' ? 'Restored lake' : LAKE_KIND[l.class] ?? l.class), row('Area', `${num(Math.round(l.areaKm2))} km² (${num(Math.round(l.areaKm2 / 2.59))} sq mi)`)];
  if (l.levelM !== undefined) rows.push(row('Level', `${num(Math.round(l.levelM))} m (${num(Math.round(l.levelM * 3.28084))} ft)`));
  const notes = l.kind === 'historic'
    ? `<p class="note">Restored to its pre-1850 extent.${l.drained ? ` Drained: ${esc(l.drained)}.` : ''}</p>`
    : '';
  return `<table><tr class="sep"><td colspan="2">${esc(l.name ?? 'Unnamed lake')}</td></tr>${rows.join('')}</table>${notes}`
    + `<p class="src${pinned ? '' : ' clamp'}">Source: ${esc(l.source)}</p>`;
}

/** What spiral 2 knows about a hex: its region, the roads through it, a ferry and any landmark summit in it. */
export interface HexPlace { region?: RegionRecord; roads?: string[]; peaks?: string[]; ferry?: string; river?: RiverPlace; /** Its town, and the mines and harbors in it or held from it (holdings.ts). */ holdings?: [string, string][]; /** Only in a campaign: that he cannot see this ground. */ sight?: string; /** Only in a campaign: who holds the place in it, its garrison, and the army whose ground it is. */ held?: [string, string][]; /** Lines from the surveys (surveys.ts). */ more?: [string, string][] }

function placeRows(id: string, p: HexPlace): string[] {
  const r = p.region;
  return [
    ...(r ? [`<tr><td>Region</td><td><span class="sw" style="background:${FACTION_COLORS[r.faction]}"></span>${esc(r.name)}${r.hex === id ? (r.seat ? ' (faction capital)' : ' (capital)') : ''}</td></tr>`, row(p.held?.some(([k]) => k === 'Town held by') ? 'Region held by' : 'Held by', FACTION_NAMES[r.faction]),
      ...(r.hex === id ? [row('Region size', `${num(r.hexes.length)} hexes`), row('Near', r.near)] : [])] : []),
    ...(p.held ?? []).map(([k, v]) => row(k, v)),
    ...(p.sight ? [row('Sight', p.sight)] : []),
    ...(p.holdings ?? []).map(([k, v]) => row(k, v)),
    ...(p.peaks ?? []).map(n => row('Summit', n)),
    ...(p.roads?.length ? [row('Road', p.roads.length > 3 ? `${p.roads.slice(0, 3).join('; ')}; ${p.roads.length - 3} more` : p.roads.join('; ')), row('Surface', 'Dirt track')] : []),
    ...riverRows(p.river).map(([k, v]) => row(k, v)),
    ...(p.more ?? []).map(([k, v]) => row(k, v)),
    ...(p.ferry ? [row('Ferry', `${p.ferry}, slightly slower`)] : []),
  ];
}

/** Rows for checking the map's data, not for playing on it. */
const REVIEW_ROWS = ['Region size', 'Near', 'Near water', 'Surface'];
/** The hex card in a campaign. */
function placeCard(h: HexRecord, t: HexTerrain | undefined, lake: LakeRecord | undefined, p: HexPlace | undefined, pinned: boolean): string {
  const r = p?.region, town = p?.holdings?.find(([k]) => k === 'Town')?.[1], ground = t ? (Object.entries(t.terrain) as [TerrainClass, number][]).filter(([, f]) => f >= 0.15).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => (TERRAIN_LABELS[c] ?? c).toLowerCase()) : [];
  const title = town ?? (r ? (r.hex === h.id ? r.name : `${r.name} region`) : lake ? lake.name ?? 'A lake' : h.land < 0.5 ? 'Open sea' : 'Beyond the map');
  const said = p ? placeRows(h.id, { ...p, holdings: p.holdings?.filter(([k]) => k !== 'Town'), more: pinned ? p.more : undefined }).filter(l => !REVIEW_ROWS.some(k => l.startsWith(`<tr><td>${k}</td>`))) : [];
  return `<h2>${esc(title)}</h2><table>${[
    ...said,
    ...(ground.length ? [row('Ground', ground.join(', '))] : []),
    ...(t?.impassable ? ['<tr class="wall"><td>Movement</td><td>Too high to cross</td></tr>'] : t?.passes?.length ? [`<tr class="pass"><td>Pass</td><td>${esc(t.passes.join(', '))}</td></tr>`] : []),
    ...(lake && r ? [row('Lake', lake.name ?? 'Unnamed lake')] : []),
  ].join('')}</table>`;
}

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
        <button class="mrbtn on" aria-label="Show regions and capitals">Regions</button><button class="mvbtn on" aria-label="Show rivers and crossings">Rivers</button><button class="mxbtn" aria-label="Show where rivers stop armies">Barriers</button><button class="mdbtn on" aria-label="Show roads">Roads</button><button class="mlbtn on" aria-label="Show summit, range and pass labels">Labels</button><button class="mwbtn on" aria-label="Show impassable hexes and passes">Walls</button><button class="mcbtn" aria-label="Show counts">Counts</button>${host ? '' : '<a href="./">Battle</a><a href="/play">Campaign</a>'}</div>
      <div class="mcounts panel closed"></div>
      <div class="minfo panel empty"></div>
      <div class="mhint panel">${touch ? 'One finger pans. Pinch zooms. Tap a hex.' : 'Drag or WASD to pan. Wheel or +/- to zoom. Hover a hex, click to pin it.'}</div>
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
    ].join('')}</table>`;
  }

  /** Hex details; `pinned` says whether it was clicked or tapped (true) or is only hovered. */
  showHex(h: HexRecord | undefined, pinned: boolean, t?: HexTerrain, lake?: LakeRecord, place?: HexPlace): void {
    if (!h) {
      this.info.classList.add('empty');
      this.info.innerHTML = `<h2>Hex</h2><p class="sub">${matchMedia('(hover: hover)').matches ? 'Hover or click a hex' : 'Tap a hex'}</p>`;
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
    this.info.innerHTML = `<h2>Hex ${esc(h.id)}${pinned ? '' : ' <span class="sub">(hover)</span>'}</h2>
      <p class="sub">${lat} ${lon}, col ${h.col}, row ${h.row}</p><table>${[
        ...(place ? placeRows(h.id, place) : []),
        ...(playable > 0.0005 ? [row('Playable land', pct(playable))] : []),
        ...(offMap > 0.0005 ? [row('Land off the map', pct(offMap))] : []),
        ...(h.ocean > 0.0005 ? [row('Land', pct(h.land)), row('Ocean', pct(h.ocean))] : []),
        row('Coast', h.coast ? 'yes' : 'no'),
        ...(t ? terrainRows(t) : []),
      ].join('')}</table>${lake ? lakeBlock(lake, pinned) : ''}`;
  }
}
