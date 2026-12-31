// Label layer (issues #162, #189): regional capitals, landmark summits with their heights, and
// approximate names of ranges and passes, drawn as page text over the canvas so it stays crisp at
// any zoom. Positions follow the camera; the page calls
// update() after each redraw. On by default, with a toggle in the top bar.
import { PASS_LABELS, RANGE_LABELS } from '../features';
import type { RiverName } from '../rivers';
import type { SideId } from '../../../shared/campaign';
import type { CapitalRecord, PeakRecord, RiverCrossing } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import { mapColorOf, sideOf } from './regions';
import { flagSize, flagSpot, flagSvg, footOf, type Edges, type FlagSpot } from './star-flags';
import type { MapContext, MapLayer } from './layer';

const CSS = `
#mapRoot .mlabels{position:absolute;inset:0;pointer-events:none;overflow:hidden;isolation:isolate}
#mapRoot .mlabels>.dot{z-index:-1}
#mapRoot .mlabels>div{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform}
#mapRoot .mlabels .rng{font:italic 700 14px/1 Georgia,serif;letter-spacing:.14em;color:#f3e6c4;text-shadow:0 0 2px #1d140a,0 0 4px #1d140a,0 1px 6px rgba(0,0,0,.7);opacity:.92}
#mapRoot .mlabels .pass{font:600 12px/1 system-ui,sans-serif;color:#fff6dc;text-shadow:0 0 3px #000,0 0 5px rgba(0,0,0,.8)}
#mapRoot .mlabels .pass::before{content:"";display:inline-block;width:6px;height:6px;margin:0 4px 1px 0;border-radius:50%;background:#ffcf5a;border:1px solid #2a1d0c;vertical-align:middle}
#mapRoot .mlabels .pass.dot{color:transparent;text-shadow:none}
#mapRoot .mlabels .pass.cor::before{border-radius:1px;background:#8fd0ff}
#mapRoot .mlabels .pass.shut{color:#dff1ff}
#mapRoot .mlabels .pass.shut::before{background:#fff;border-color:#4d86b8;box-shadow:0 0 0 2px #cfe8ff}
#mapRoot .mlabels .pass.shut::after{content:", snow"}
#mapRoot .mlabels .cap{font:700 14px/1 "Cinzel",Georgia,serif;color:#fffaf0;text-shadow:0 0 2px #000,0 0 4px #000,0 1px 6px rgba(0,0,0,.9)}
#mapRoot .mlabels .cap::before{content:"";display:inline-block;width:10px;height:10px;margin:0 6px 1px 0;border-radius:2px;background:var(--fc);border:2px solid #1b1209;box-shadow:0 0 0 1px #f3e6c4;vertical-align:middle}
#mapRoot .mlabels .cap.seat{font-size:17px;color:#ffe9b0}
#mapRoot .mlabels .cap.seat::before{width:14px;height:14px;border-radius:50%;box-shadow:0 0 0 2px #ffcf5a,0 0 8px 2px rgba(255,207,90,.6)}
#mapRoot .mlabels .cap.cand{font-style:italic;font-weight:500;color:#e6dcc6}
#mapRoot .mlabels .cap.cand::before{background:transparent;border:2px dashed #f3e6c4;box-shadow:none;border-radius:50%}
#mapRoot .mlabels .cap.held::before{display:none}
#mapRoot .mlabels .town{font:600 12.5px/1 "Cinzel",Georgia,serif;color:#fdf3dc;text-shadow:0 0 2px #1a1008,0 0 4px #1a1008,0 1px 5px rgba(0,0,0,.9)}
#mapRoot .mlabels .town.of{padding:2px 5px 2px 5px;border-left:4px solid var(--fc);border-radius:3px;background:rgba(24,16,8,.55)}
#mapRoot .mlabels .town.works{border:1px dashed #ffe9b0;border-left:4px solid var(--fc);padding:3px 6px 3px 4px;background:rgba(24,16,8,.74)}
#mapRoot .mlabels .town.works b{margin-left:6px;font:700 1em/1 "Alegreya Sans",system-ui,sans-serif;color:#ffd970}
#mapRoot .mlabels .town.works .ham{margin:0 5px 0 0;height:.95em;width:.95em;stroke-width:2.4}
#mapRoot .mlabels .town.works.ready{border:1px solid #ffb43c;border-left:4px solid var(--fc);box-shadow:0 0 0 1px rgba(255,180,60,.35),0 0 12px 2px rgba(238,106,44,.6)}
#mapRoot .mlabels .town.works.ready b{color:#ffb43c}
#mapRoot .mlabels .cap.none::before{background:rgba(24,16,8,.55);border-color:var(--fc)}
#mapRoot .mlabels svg{width:.92em;height:1.05em;margin:0 0 0 6px;vertical-align:-.12em;overflow:visible;fill:none;stroke:#ffe9b0;stroke-width:2.2;stroke-linejoin:round}
#mapRoot .mlabels svg.in{fill:#ffe9b0}
#mapRoot .mlabels svg.no{stroke-dasharray:3.4 2.6}
#mapRoot .mlabels svg.up{width:.8em;margin-left:5px;fill:#8fd46a;stroke:#1d2a12;stroke-width:1.4}
#mapRoot .mlabels .dot svg{visibility:hidden}
#mapRoot .mlabels .gflag{filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
#mapRoot .mlabels .gflag svg{position:relative;display:block;width:auto;height:auto;margin:0;stroke:none}
#mapRoot .mlabels .gflag i{position:absolute;left:0;top:-1px;width:4px;border:1px solid #1d120a;background:#e9d8b0}
#mapRoot .mlabels .cap.built{padding:3px 7px 3px 6px;border-left:5px solid var(--fc);border-radius:3px;background:rgba(24,16,8,.62)}
#mapRoot .mlabels .cap.built::before{display:none}
#mapRoot .mlabels .cap.built.walled{border-top:2px solid #f3e6c4;border-top-left-radius:0;border-top-right-radius:0}
#mapRoot .mlabels .cap.built.walled::after{content:"";position:absolute;left:-5px;right:0;top:-7px;height:6px;background:repeating-linear-gradient(90deg,#f3e6c4 0 6px,transparent 6px 11px);filter:drop-shadow(0 0 1px #1b1209)}
#mapRoot .mlabels .cap.built.walled.dot{border-top:0}
#mapRoot .mlabels .cap.built.walled.dot::after{display:none}
#mapRoot .mlabels .cap.sieged{color:#ffd0a0}
#mapRoot .mlabels .cap.built.sieged{outline:2px solid #ee6a2c;outline-offset:1px;background:repeating-linear-gradient(135deg,rgba(150,58,18,.85) 0 5px,rgba(40,20,10,.92) 5px 10px)}
#mapRoot .mlabels .cap.built.sieged.dot{outline:0}
#mapRoot .mlabels .cap.built.dot{width:0;padding:3px 0;overflow:hidden;background:none}
#mapRoot .mlabels .peak{font:700 13px/1.1 system-ui,sans-serif;color:#fff;text-align:center;text-shadow:0 0 2px #0b1a2a,0 0 4px #0b1a2a,0 1px 6px rgba(0,0,0,.9)}
#mapRoot .mlabels .peak small{display:block;font:600 11px/1.1 system-ui,sans-serif;color:#d5e6f2}
#mapRoot .mlabels .peak::after{content:"";display:block;width:0;height:0;margin:2px auto 0;border:6px solid transparent;border-top:0;border-bottom:10px solid #fff;filter:drop-shadow(0 0 1px #0b1a2a) drop-shadow(0 0 1px #0b1a2a)}
#mapRoot .mlabels .peak.t2{font-size:12px;font-weight:600}
#mapRoot .mlabels .peak.t2::after{border-width:0 4px 7px;border-bottom-color:#d5e6f2}
#mapRoot .mlabels .cap.dot,#mapRoot .mlabels .peak.dot,#mapRoot .mlabels .peak.dot small{color:transparent;text-shadow:none}
#mapRoot .mlabels .river{font:italic 600 13px/1 Georgia,serif;letter-spacing:.06em;color:#d3ecfa;text-shadow:0 0 2px #0a2233,0 0 4px #0a2233,0 0 6px #0a2233}
#mapRoot .mlabels .river.small{font-size:11px;font-weight:400}
#mapRoot .mlabels .xing{font:600 12px/1 system-ui,sans-serif;color:#e8f7ff;text-shadow:0 0 3px #04121c,0 0 5px #04121c}
#mapRoot .mlabels .xing::before{content:"";display:inline-block;width:9px;height:9px;margin:0 5px 1px 0;transform:rotate(45deg);background:#7fe08a;border:2px solid #10202b;box-shadow:0 0 0 1px #eafbff;vertical-align:middle}
#mapRoot .mlabels .xing.ferry::before{background:#ffd84d}
#mapRoot .mlabels .xing.dot{color:transparent;text-shadow:none}
@media (max-height:500px){
  #mapRoot .mlabels .rng{font-size:11px;letter-spacing:.08em}
  #mapRoot .mlabels .pass{font-size:10px}
  #mapRoot .mlabels .cap{font-size:11px}
  #mapRoot .mlabels .cap::before{width:7px;height:7px;margin-right:4px}
  #mapRoot .mlabels .cap.seat{font-size:13px}
  #mapRoot .mlabels .town{font-size:10px}
  #mapRoot .mlabels .cap.seat::before{width:9px;height:9px}
  #mapRoot .mlabels .river{font-size:11px}
  #mapRoot .mlabels .river.small{font-size:9px}
  #mapRoot .mlabels .xing{font-size:10px}
  #mapRoot .mlabels .xing::before{width:6px;height:6px;margin-right:4px}
  #mapRoot .mlabels .peak{font-size:10px}
  #mapRoot .mlabels .peak small{font-size:9px}
}
`;

/** Screen px (CSS) a km must take at the middle of the window before town names show. */
const TOWN_NAME_PX = 5.2;

type Kind = 'cap' | 'town' | 'peak' | 'pass' | 'range' | 'river' | 'xing';
interface Placed { el: HTMLDivElement; x: number; y: number; z: number; minor: boolean; kind: Kind; w: number; h: number; /** Rivers: a point downstream that sets the slant, and how far out the name still shows (share of the farthest view). */ to?: [number, number, number]; upTo?: number; /** Capitals: their hex and region. */ hex?: string; region?: string; /** Towns: km from the middle to the edge as drawn, 0 when not drawn. */ edge?: () => number; town?: TownName; /** Whose it is and whether anybody guards it, as the name shows it now. */ mark?: string; /** The flag of the generals inside, and what it shows. */ flag?: { readonly el: HTMLDivElement; readonly key: string; readonly w: number; readonly h: number; at?: FlagSpot } }
/** Whether anybody guards a place: a full shield, a dashed empty one, or none when he cannot see in from here (#297). */
export interface PlaceMark { readonly faction: SideId; readonly guard?: 'in' | 'no'; /** How many generals he sees inside: each has a flag with a star over the place (#341). */ readonly generals?: number; /** It has a wall of stone, which everybody sees (#202): its name wears a battlement. */ readonly walled?: true; /** An enemy is camped before it and builds what he will break in with (#373). */ readonly sieged?: true; /** It is his and can begin to grow now (#352). */ readonly grows?: true }
export interface TownName { /** `town:<id>` */ id?: string; hex?: string; name: string; x: number; z: number; edge: () => number; /** Founded in this campaign (#316), so it lies right at its harbor, whose mark takes the place under it. */ founded?: true; /** It is the sign on a road that is being paved (#306), which everybody can see: a road is no secret. */ road?: true; /** A camp before a walled city (#373). */ camp?: true; /** Still being built (#316): its founder's color, and how long. It can be read from farther off, as long as the buildings are drawn. */ building?: { readonly color: string; readonly says: string; /** Done: it waits for him. */ readonly ready?: true } }
/** A place that can grow: a crenel with a point upward, as small as the shield beside it. */
const GROWS = '<svg class="up" viewBox="0 0 14 18"><path d="M7 2L13 9H9.5V16H4.5V9H1Z"/></svg>';
const HAMMER = '<svg class="ham" viewBox="0 0 18 18"><path d="M10.2 7.8L3.4 14.6M6.4 4.6L9 2L15.6 8.6L13 11.2Z"/></svg>';

export class LabelLayer implements MapLayer {
  private readonly root: HTMLDivElement;
  private items: Placed[] = [];
  private visible = true;
  private capitals = true;
  private rivers = true;
  private crossings = true;
  /** Hexes where an army stands, and the room it takes, CSS px: a capital there drops its marker and moves its name aside. */
  armies: ReadonlyMap<string, { room: number; x: number }> = new Map();
  /** Km from a capital's middle to the edge of its buildings, or 0 when none are drawn. Its marker then gives way to them, and its name goes below. */
  edge: (region: string) => number = () => 0;
  /** Harbors and mines as drawn now, world km: a capital's or town's name looks for a place that hides none. */
  quays: readonly (readonly [number, number])[] = [];
  /** Boxes on the screen that no name may cover (left, top, right, bottom): the armies and their banners. */
  keepClear: [number, number, number, number][] = [];

  constructor(private readonly ctx: MapContext, parent: HTMLElement, private readonly camera: MapCamera, peaks: readonly PeakRecord[], capitals: readonly CapitalRecord[], candidates: readonly CapitalRecord[], rivers: { names: readonly RiverName[]; crossings: readonly RiverCrossing[] }) {
    const style = document.createElement('style');
    style.textContent = CSS;
    parent.append(style);
    this.root = document.createElement('div');
    this.root.className = 'mlabels';
    this.root.setAttribute('aria-hidden', 'true');
    const at = (lat: number, lon: number) => ctx.toWorld(lon, lat);
    const km = (xy: [number, number]): [number, number] => [xy[0] / 1000, xy[1] / 1000];
    const peak = (p: PeakRecord) => {
      const el = this.add(p.name, km(p.xy), p.tier === 1 ? 'peak' : 'peak t2', 'peak', p.tier === 2);
      const ft = document.createElement('small');
      ft.textContent = `${p.elevFt.toLocaleString('en-US')} ft`;
      el.appendChild(ft);
    };
    const capital = (c: CapitalRecord) => { this.add(c.name, km(c.xy), c.seat ? 'cap seat' : 'cap', 'cap', false).style.setProperty('--fc', mapColorOf(sideOf(c))); const it = this.items[this.items.length - 1]!; it.hex = c.hex; it.region = c.id; };
    // Placement priority on crowding: faction capitals, the main summits, capitals, passes, main ranges, then the minor ones.
    for (const c of capitals) if (c.seat) capital(c);
    for (const p of peaks) if (p.tier === 1) peak(p);
    for (const c of capitals) if (!c.seat) capital(c);
    for (const c of rivers.crossings) this.add(`${c.river.replace(/ River$/, '')} ${c.kind}`, km(c.xy), `xing ${c.kind}`, 'xing', false);
    for (const p of PASS_LABELS) this.add(p.name, at(...p.at), p.corridor ? 'pass cor' : 'pass', 'pass', false);
    for (const c of candidates) this.add(`${c.name}?`, km(c.xy), 'cap cand', 'cap', false);
    for (const r of RANGE_LABELS) if (!r.minor) this.add(r.name, at(...r.at), 'rng', 'range', false);
    const river = (r: RiverName, upTo: number) => {
      this.add(r.name, r.at, upTo < 0.6 ? 'river small' : 'river', 'river', false);
      const it = this.items[this.items.length - 1]!;
      it.to = [r.to[0], it.y, r.to[1]];
      it.upTo = upTo;
    };
    for (const r of rivers.names) if (r.cfs >= 15000) river(r, 1);
    for (const p of peaks) if (p.tier === 2) peak(p);
    for (const r of rivers.names) if (r.cfs < 15000) river(r, r.cfs >= 5000 ? 0.6 : r.cfs >= 1500 ? 0.35 : 0.16);
    for (const r of RANGE_LABELS) if (r.minor) this.add(r.name, at(...r.at), 'rng', 'range', true);
    // Below the page's panels, above the canvas.
    parent.insertBefore(this.root, parent.querySelector('#mapCanvas')!.nextSibling);
  }

  private add(name: string, [x, z]: [number, number], cls: string, kind: Kind, minor: boolean): HTMLDivElement {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = name;
    this.root.appendChild(el);
    this.items.push({ el, x, y: this.ctx.groundY(x, z), z, minor, kind, w: 0, h: 0 });
    return el;
  }

  /** Names of towns: the last to find room, and only close in. The list is all there are now: a town left out has no name anywhere on the page. */
  setTowns(list: readonly TownName[]): void {
    if (list.length === this.towns.length && list.every((t, i) => t === this.towns[i])) return;
    this.towns = list;
    const old = new Map(this.items.filter(i => i.town).map(i => [i.town!, i]));
    this.items = this.items.filter(i => !i.town);
    for (const t of list) {
      const have = old.get(t);
      if (have) { this.items.push(have); old.delete(t); continue; }
      const el = this.add(t.name, [t.x, t.z], 'town', 'town', false), it = this.items[this.items.length - 1]!;
      it.town = t; it.edge = t.edge;
      if (t.building) { el.classList.add('works', 'of'); if (t.building.ready) el.classList.add('ready'); el.style.setProperty('--fc', t.building.color); el.insertAdjacentHTML('afterbegin', HAMMER); const b = document.createElement('b'); b.textContent = t.building.says; el.append(b); }
      this.dress(it); this.fly(it);
      it.w = el.offsetWidth; it.h = el.offsetHeight;
    }
    for (const it of old.values()) { it.el.remove(); it.flag?.el.remove(); }
  }
  private marks: ReadonlyMap<string, PlaceMark> = new Map();
  /** Who holds each capital and town he knows of, and whether he sees anybody inside, by place id (a campaign). */
  setPlaces(marks: ReadonlyMap<string, PlaceMark>): void {
    this.marks = marks;
    for (const it of this.items) if (it.region || it.town) this.fly(it);
    this.hide();
    for (const it of this.items) if ((it.region || it.town) && this.dress(it) && it.w) { const off = it.el.style.display; it.el.style.display = ''; it.w = it.el.offsetWidth || it.w; it.h = it.el.offsetHeight || it.h; it.el.style.display = off; }
  }
  private markOf(it: Placed): PlaceMark | undefined { return this.marks.get(it.region ? `capital:${it.region}` : it.town?.id ?? ''); }
  /** Put up the flag of the generals inside, or take it down. */
  private fly(it: Placed): void {
    const m = this.markOf(it), n = m?.generals ?? 0, key = n ? `${m!.faction}${n}` : '';
    if ((it.flag?.key ?? '') === key) return;
    it.flag?.el.remove(); delete it.flag;
    if (!n) return;
    const el = document.createElement('div');
    el.className = 'gflag'; el.innerHTML = flagSvg(n, mapColorOf(m!.faction), this.ctx.small); el.style.display = 'none';
    this.root.appendChild(el);
    it.flag = { el, key, ...flagSize(n, this.ctx.small) };
  }
  /** The flags on the screen now, by the hex of their place. */
  private flown: { readonly hex: string; readonly box: Edges }[] = [];
  /** The hex of the place whose flag is under a point, and where that flag is. A finger gets more room. */
  flagAt(x: number, y: number, touch: boolean): { readonly hex: string; readonly box: Edges } | undefined {
    const pad = touch ? 8 : 2;
    return this.root.hidden ? undefined : this.flown.find(({ box: [l, t, r, b] }) => x >= l - pad && x <= r + pad && y >= t - pad && y <= b + pad);
  }
  /** The names of capitals and towns that can be read now, by the hex of each. */
  private read: { readonly hex: string; readonly box: Edges }[] = [];
  /** The hex of the city or town whose name is under a point: a name often lies over the land of a neighbor, and stands for its own city. */
  nameAt(x: number, y: number, touch: boolean): string | undefined {
    if (this.root.hidden) return undefined;
    const over = (pad: number) => this.read.find(({ box: [l, t, r, b] }) => x >= l - pad && x <= r + pad && y >= t - pad && y <= b + pad)?.hex;
    return over(0) ?? (touch ? over(7) : undefined);
  }
  /** Stand the flags on their places, before any name is placed: a name gives way to them, and they to the armies. */
  private raise(w: number, h: number, boxes: [number, number, number, number][]): void {
    this.flown = [];
    for (const it of this.items) {
      if (!it.flag) continue;
      const s = this.camera.toScreen(it.x, it.y, it.z), { el } = it.flag;
      if (!s || s.x < -60 || s.x > w + 60 || s.y < -10 || s.y > h + it.flag.h) { el.style.display = 'none'; continue; }
      const edge = it.region ? this.edge(it.region) : it.edge?.() ?? 0, side = edge ? this.camera.toScreen(it.x + edge, it.y, it.z) : null;
      // On the roofs in the middle of the town. While no town is drawn, over the mark of its name.
      const { box, foot } = it.flag.at = flagSpot(s.x, edge || !it.region ? s.y : s.y - it.h / 2 - 1, it.flag, footOf(this.ctx.small), side ? side.x - s.x : 0, boxes, it.flag.at);
      boxes.push([box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1], [box[0], box[3], box[0] + 4, foot]);
      (el.firstElementChild as HTMLElement).style.height = `${(foot - box[1] + 1).toFixed(1)}px`;
      this.flown.push({ hex: it.hex ?? it.town!.hex!, box });
      el.style.display = '';
      el.style.transform = `translate(${box[0].toFixed(1)}px,${box[1].toFixed(1)}px)`;
    }
  }
  /** Put the holder's color and the shield on a name. True when its size may have changed. */
  private dress(it: Placed): boolean {
    const m = this.markOf(it), key = m ? `${m.faction}${m.guard ?? ''}${m.grows ? '+' : ''}${m.walled ? 'w' : ''}${m.sieged ? '!' : ''}` : '', el = it.el;
    if ((it.mark ?? '') === key) return false;
    it.mark = key;
    for (const old of ['svg.in', 'svg.no', 'svg.up']) el.querySelector(old)?.remove();
    el.classList.toggle('of', !!m && !!it.town);
    el.classList.toggle('walled', !!m?.walled);
    el.classList.toggle('sieged', !!m?.sieged);
    el.classList.toggle('none', m?.guard === 'no');
    if (m) el.style.setProperty('--fc', mapColorOf(m.faction));
    if (m?.guard) el.insertAdjacentHTML('beforeend', `<svg class="${m.guard}" viewBox="0 0 16 18"><path d="M8 1L15 3.4V9C15 13 12 15.8 8 17.2C4 15.8 1 13 1 9V3.4Z"/></svg>`);
    if (m?.grows) el.insertAdjacentHTML('beforeend', GROWS);
    return true;
  }
  private towns: readonly TownName[] = [];

  /** Reposition every label for the current camera. */
  update(): void {
    if (this.root.hidden) return;
    const w = this.root.clientWidth, h = this.root.clientHeight;
    // Minor ranges and summits only once zoomed in to about a third of the whole-map view.
    const showMinor = this.camera.dist < this.camera.maxDist * 0.45;
    // Sizes change only with fonts and the phone media query, so measure once while all are shown.
    if (!this.items[0]!.w) {
      for (const it of this.items) { it.el.style.display = ''; it.el.classList.remove('dot'); }
      for (const it of this.items) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
    }
    // Greedy declutter: a label that would overlap one already placed loses its name (a capital,
    // summit or pass keeps its marker) until the camera moves in far enough to separate them.
    const boxes: [number, number, number, number][] = [...this.keepClear];
    this.raise(w, h, boxes);
    const hits = (b: [number, number, number, number]) => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    const quays = this.quays.flatMap(([x, z]) => this.camera.toScreen(x, this.ctx.groundY(x, z), z) ?? []);
    this.read = [];
    const kmPx = h / (2 * this.camera.dist * Math.tan(this.camera.cam.fov / 2)) * (h < 500 ? 1.35 : 1);
    for (const it of this.items) {
      if (it.edge) {
        // Under the town, or over it when that place is taken; otherwise not at all.
        const e = (kmPx > TOWN_NAME_PX || it.town?.building) && this.capitals ? it.edge() : 0, f = e ? this.camera.toScreen(it.x, this.ctx.groundY(it.x, it.z - e), it.z - e) : null, n = e ? this.camera.toScreen(it.x, this.ctx.groundY(it.x, it.z + e), it.z + e) : null;
        const under = f && n && f.x > -60 && f.x < w + 60 && f.y > 0 && f.y < h + 20 ? [[f.x - it.w / 2, f.y + 3], [f.x - it.w / 2, n.y - it.h - 8]] as [number, number][] : [];
        // Under a new town is its harbor, and over it an army or the flag of a general inside. Its name then goes beside it.
        // A camp has its army on one side and the city on the other, and how long it still takes has to be read all the same.
        if (under.length && it.town?.camp) for (const y of [f!.y + 34, n!.y - it.h - 40, f!.y + 62]) under.push([f!.x - it.w / 2, y], [f!.x - it.w - 12, y], [f!.x + 12, y]);
        if (under.length && it.town?.founded) { const r = this.camera.toScreen(it.x + e, it.y, it.z), c = this.camera.toScreen(it.x, it.y, it.z); if (r && c) { const right = r.x + 6, left = 2 * c.x - right - it.w; for (const top of [r.y - it.h / 2, n!.y - it.h - 8, f!.y + 3]) under.push([right, top], [left, top], [left - 24, top]); } } // the last is past its own harbor's mark
        const open = under.filter(([l, t]) => !hits([l, t, l + it.w, t + it.h]));
        const spot = open.find(([l, t]) => !quays.some(q => q.x > l - 12 && q.x < l + it.w + 12 && q.y > t - 6 && q.y < t + it.h + 14)) ?? open[0];
        it.el.style.display = spot === undefined ? 'none' : '';
        if (spot === undefined) continue;
        const [l, t] = spot;
        boxes.push([l, t, l + it.w, t + it.h]);
        if (it.town?.hex) this.read.push({ hex: it.town.hex, box: [l, t, l + it.w, t + it.h] });
        it.el.style.transform = `translate(${l}px,${t}px)`;
        continue;
      }
      const on = it.kind === 'cap' ? this.capitals : it.kind === 'river' ? this.rivers && this.visible : it.kind === 'xing' ? this.rivers && this.crossings : this.visible;
      const s = !on || (it.minor && !showMinor) || (it.kind === 'xing' && this.camera.dist > this.camera.maxDist * 0.5) || (it.upTo !== undefined && this.camera.dist > this.camera.maxDist * it.upTo) ? null : this.camera.toScreen(it.x, it.y, it.z);
      if (!s || s.x < -100 || s.x > w + 100 || s.y < -20 || s.y > h + 40) { it.el.style.display = 'none'; continue; }
      // Ranges centre on their point, a summit's label stands on it, and a pass's or capital's marker sits on it.
      if (it.to) {
        const t = this.camera.toScreen(...it.to), a = t ? Math.atan2(t.y - s.y, t.x - s.x) : 0, turn = a > Math.PI / 2 ? a - Math.PI : a < -Math.PI / 2 ? a + Math.PI : a;
        const bw = Math.abs(Math.cos(turn)) * it.w + Math.abs(Math.sin(turn)) * it.h, bh = Math.abs(Math.sin(turn)) * it.w + Math.abs(Math.cos(turn)) * it.h;
        const box: [number, number, number, number] = [s.x - bw / 2, s.y - bh / 2, s.x + bw / 2, s.y + bh / 2];
        if (hits(box)) { it.el.style.display = 'none'; continue; }
        boxes.push(box);
        it.el.style.display = '';
        it.el.style.transform = `translate(${s.x - it.w / 2}px,${s.y - it.h / 2}px) rotate(${turn}rad)`;
        continue;
      }
      const edge = it.region ? this.edge(it.region) : 0;
      it.el.classList.toggle('built', edge > 0);
      if (edge > 0) {
        // Under the city's near edge, else over it or beside it. An army's name tag, about 50 px either side of his feet, keeps its place.
        const at = (dx: number, dz: number) => this.camera.toScreen(it.x + dx * edge, this.ctx.groundY(it.x + dx * edge, it.z + dz * edge), it.z + dz * edge) ?? s;
        const f = at(0, -1), e = at(1, 0), n = at(0, 1), bw = it.w + 4, bh = it.h + 4, man = it.hex ? this.armies.get(it.hex) : undefined, mid = man ? Math.min(s.x - bw / 2, man.x - 54 - bw) : s.x - bw / 2;
        const tries: [number, number][] = [[mid, f.y + 5], [s.x - bw / 2, n.y - bh - 9], [2 * s.x - e.x - bw - 5, s.y - bh / 2], [e.x + 5, s.y - bh / 2]];
        const clear = tries.filter(([l, t]) => !hits([l, t, l + bw, t + bh])), free = clear.find(([l, t]) => !quays.some(q => q.x > l - 14 && q.x < l + bw + 14 && q.y > t - 6 && q.y < t + bh + 14)) ?? clear[0], [left, top] = free ?? tries[0]!;
        it.el.style.display = '';
        it.el.classList.remove('held');
        const [l, t] = tries[0]!, flag = !free && this.flown.some(({ box: b }) => l < b[2] && l + bw > b[0] && t < b[3] && t + bh > b[1]);
        const dot = flag || (!free && this.camera.dist > this.camera.maxDist * 0.12);
        it.el.classList.toggle('dot', dot); // close in, the name always shows, but never over the flag of another city
        if (free) boxes.push([left, top, left + bw, top + bh]);
        if (it.hex && !dot) this.read.push({ hex: it.hex, box: [left, top, left + bw, top + bh] });
        boxes.push([2 * s.x - e.x, n.y - 4, e.x, f.y]); // no later name over the roofs
        it.el.style.transform = `translate(${left}px,${top}px)`;
        continue;
      }
      const aside = (it.hex && this.armies.get(it.hex)?.room) || 0;
      it.el.classList.toggle('held', aside > 0);
      const marker = it.kind === 'cap' ? 7 : it.kind === 'xing' ? 6 : 4;
      const left = it.kind === 'pass' || it.kind === 'cap' || it.kind === 'xing' ? s.x - marker + aside : s.x - it.w / 2;
      const top = it.kind === 'peak' ? s.y - it.h : it.kind === 'range' ? s.y - it.h / 2 : s.y - it.h / 2;
      const box: [number, number, number, number] = [left, top, left + it.w, top + it.h];
      const crowded = hits(box);
      if (crowded && it.kind === 'range') { it.el.style.display = 'none'; continue; }
      it.el.style.display = '';
      it.el.classList.toggle('dot', crowded);
      if (it.hex && !crowded) this.read.push({ hex: it.hex, box });
      boxes.push(!crowded ? box : it.kind === 'peak' ? [s.x - 6, s.y - 12, s.x + 6, s.y] : [left, top, left + 2 * marker + 2, top + it.h]);
      it.el.style.transform = `translate(${left}px,${top}px)`;
    }
  }

  private hide(): void { this.root.hidden = !this.visible && !this.capitals && !this.rivers && !this.items.some(i => i.flag); }
  private refresh(): void { this.hide(); this.update(); }
  /** Summits, ranges and passes. */
  setVisible(on: boolean): void { this.visible = on; this.refresh(); }
  /** Regional capitals (off for hex sizes that have no regions, or with the Regions button). */
  setCapitals(on: boolean): void { this.capitals = on; this.refresh(); }
  /** Capitals in the colors of who holds them now. */
  setOwners(regions: readonly CapitalRecord[]): void { const by = new Map(regions.map(r => [r.id, sideOf(r)])); for (const i of this.items) { const f = i.region && by.get(i.region); if (f) i.el.style.setProperty('--fc', mapColorOf(f)); } }
  /** What the capitals are called now, by region. */
  setNames(names: ReadonlyMap<string, string>): void {
    for (const i of this.items) {
      const n = i.region && names.get(i.region), text = i.el.firstChild;
      if (!n || !text || text.nodeValue === n) continue;
      text.nodeValue = n;
      const off = i.el.style.display, dot = i.el.classList.contains('dot'); i.el.style.display = ''; i.el.classList.remove('dot');
      i.w = i.el.offsetWidth || i.w; i.el.style.display = off; i.el.classList.toggle('dot', dot);
    }
    this.update();
  }
  /** Mark the passes that snow has closed. */
  setSnow(closed: ReadonlySet<string>): void { for (const i of this.items) if (i.kind === 'pass') { i.el.classList.toggle('shut', closed.has(i.el.textContent!)); i.w = i.el.offsetWidth || i.w; } this.update(); }
  /** River names, and the crossings, which belong to the campaign's hex size. */
  setRivers(on: boolean, crossings: boolean): void { this.rivers = on; this.crossings = crossings; this.refresh(); }
  dispose(): void { this.root.remove(); }
}
