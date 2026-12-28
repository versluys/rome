// What a sea battle came to, on a small card over the water where it was (#316). After the film of one that was
// settled (sea-film.ts, #319), or on the way back from one he has fought (#379), this says what came of it: who won, the squadrons lost and
// the men drowned. The card stays until the next order, or until he closes it.
import type { SeaBattleReport } from '../../shared/campaign';
import { h } from '../../ui/aar/dom';
import type { MapCamera } from '../map/camera';
import { FACTION_COLORS } from '../style/palettes';
import { upper } from './roster';
import { reportWords } from './sea';

export const REPORT_CSS = `
#mapRoot.play .seafight{position:absolute;left:0;top:0;width:max-content;max-width:min(360px,calc(100% - 16px));padding:10px 8px 10px 14px;display:flex;gap:8px;align-items:flex-start;--edge:var(--ember);will-change:transform}
#mapRoot.play .seafight.there{animation:seafight .3s}
@keyframes seafight{from{opacity:0}}
#mapRoot.play .seafight h3{margin:0 0 5px;font:700 18px/1.15 Cinzel,Georgia,serif;color:var(--gold)}
#mapRoot.play .seafight small{display:block;margin:-3px 0 5px;font-size:15px;color:var(--quiet)}
#mapRoot.play .seafight p{margin:0;padding-left:9px;border-left:5px solid var(--fc);font-size:16px;line-height:1.25}
#mapRoot.play .seafight p+p{margin-top:6px}
#mapRoot.play .seafight p b{display:block}
#mapRoot.play .seafight .dead{color:var(--warn);font-weight:700}
#mapRoot.play .seafight button{flex:none;min-width:46px;padding:0}
@media (max-height:500px){#mapRoot.play .seafight{padding:5px 4px 6px 10px;gap:4px}#mapRoot.play .seafight h3{font-size:15px;margin-bottom:3px}#mapRoot.play .seafight small{font-size:14px;margin:-2px 0 3px}#mapRoot.play .seafight p{font-size:14px;line-height:1.15}#mapRoot.play .seafight p+p{margin-top:3px}#mapRoot.play .seafight p b{display:inline;margin-right:6px}#mapRoot.play .seafight button{min-width:44px}
/* The card of the next battle takes all the room there is. The news still tells how the last one ended. */
#mapRoot.play.facing .seafight{display:none}}
`;

/** Left, top, right, bottom, px. */
type Box = readonly [number, number, number, number];
const cross = (a: Box, b: Box): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
/**
 * Where a card goes beside a ship: right of it, left, under or over it, wherever it covers nothing. `keep`: where it is now,
 * which is good for as long as it is free, so that it does not hop about. With no free place, where it covers least.
 */
export function beside(ship: Box, w: number, h: number, W: number, H: number, taken: readonly Box[], keep: number | null = null): { x: number; y: number; side: number } {
  const mx = (ship[0] + ship[2]) / 2 - w / 2, my = (ship[1] + ship[3]) / 2 - h / 2, G = 10, inX = (x: number): number => Math.max(8, Math.min(W - w - 8, x)), inY = (y: number): number => Math.max(8, Math.min(H - h - 8, y));
  const spots: [number, number][] = [];
  for (const up of [0, -0.5, 0.5, -1, 1]) spots.push([ship[2] + G, my + up * h], [ship[0] - G - w, my + up * h]);
  for (const over of [0, -0.6, 0.6]) spots.push([mx + over * w, ship[3] + G], [mx + over * w, ship[1] - G - h]);
  for (const k of [0, 1, 2]) spots.push([(k * (W - w)) / 2, 8], [(k * (W - w)) / 2, H], [0, (k * (H - h)) / 2], [W, (k * (H - h)) / 2]);
  let best = { x: 0, y: 0, side: 0 }, least = Infinity;
  spots.forEach(([a, b], side) => {
    const x = inX(a), y = inY(b), box: Box = [x - 3, y - 3, x + w + 3, y + h + 3];
    const cost = 40 * cross(box, ship) + taken.reduce((n, t) => n + 25 * cross(box, t), 0) + side * 8 + Math.hypot(x - a, y - b) + 0.6 * Math.hypot(x + w / 2 - (ship[0] + ship[2]) / 2, y + h / 2 - (ship[1] + ship[3]) / 2) - (side === keep ? 60 : 0);
    if (cost < least) { least = cost; best = { x, y, side }; }
  });
  return best;
}

export class SeaReports {
  private cards: { el: HTMLElement; at: readonly [number, number]; w: number; h: number; side: number | null }[] = [];
  /** What else of the page lies over the map. Measured now and then: it costs a layout. */
  private page: Box[] = []; private seen = 0;
  constructor(private readonly root: HTMLElement, private readonly camera: MapCamera, private readonly groundY: (x: number, z: number) => number) {}
  clear(): void { for (const c of this.cards) c.el.remove(); this.cards = []; }
  add(b: SeaBattleReport, at: readonly [number, number]): void {
    const w = reportWords(b), el = h('section', { class: 'seafight panel', role: 'status', 'aria-label': 'Sea battle' },
      h('div', {}, h('h3', { text: upper(w.title) }), w.how && h('small', { text: w.how }), ...w.sides.map(s => { const p = h('p', {}, h('b', { text: s.name }), s.ships, s.prizes && `, ${s.prizes}`, s.drowned && h('span', { class: 'dead', text: `, ${s.drowned}` })); p.style.setProperty('--fc', FACTION_COLORS[s.faction].lead); return p; })),
      h('button', { type: 'button', 'aria-label': 'Close', text: '\u00d7', onclick: () => { el.remove(); this.cards = this.cards.filter(c => c.el !== el); } }));
    this.root.append(el);
    el.style.visibility = 'hidden';
    this.cards.push({ el, at, w: 0, h: 0, side: null }); this.seen = 0;
  }
  /** Beside the ships at its place on the map, never on them, whole inside the window, and clear of everything else on the page. `wait`: the film of it still goes on. */
  update(wait: boolean, figures: () => readonly Box[]): void {
    if (!this.cards.length) return;
    if (wait) { for (const c of this.cards) c.el.style.visibility = 'hidden'; return; }
    const W = this.root.clientWidth, H = this.root.clientHeight, all = figures();
    if (this.seen-- <= 0) {
      this.seen = 12;
      const o = this.root.getBoundingClientRect();
      this.page = ['.mturn', '.cbar', '.mbar', '.mmarch', '.news', '.minfo', '.meet'].flatMap(q => { const r = this.root.querySelector(q)?.getBoundingClientRect(); return r?.width ? [[r.left - o.left - 5, r.top - o.top - 5, r.right - o.left + 5, r.bottom - o.top + 5] as Box] : []; });
    }
    const taken: Box[] = [...all, ...this.page];
    for (const c of this.cards) {
      const s = this.camera.toScreen(c.at[0], this.groundY(...c.at), c.at[1]), on = !!s && s.x > -c.w && s.x < W + c.w && s.y > -c.h && s.y < H + c.h;
      c.el.style.visibility = on ? '' : 'hidden';
      if (!s || !on) continue;
      if (!c.w) { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; c.el.classList.add('there'); }
      // Everything of the ships that lie there: hull, banner and name.
      const ship = all.filter(b => s.x > b[0] - 12 && s.x < b[2] + 12 && s.y > b[1] - 12 && s.y < b[3] + 12).reduce<Box>((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [s.x - 8, s.y - 8, s.x + 8, s.y + 8]);
      const p = beside(ship, c.w, c.h, W, H, taken, c.side);
      c.side = p.side; taken.push([p.x, p.y, p.x + c.w, p.y + c.h]);
      c.el.style.transform = `translate(${p.x.toFixed(0)}px,${p.y.toFixed(0)}px)`;
    }
  }
}
