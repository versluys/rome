// What a sea battle came to, on a small card over the water where it was (#316). It is settled at once (Eric,
// Dec 11). After the film of it (sea-film.ts, #319) this says what came of it: who won, the squadrons lost and the men drowned. The card stays
// until the next order, or until he closes it.
import type { SeaBattleReport } from '../../shared/campaign';
import { h } from '../../ui/aar/dom';
import type { MapCamera } from '../map/camera';
import { FACTION_COLORS } from '../style/palettes';
import { upper } from './roster';
import { reportWords } from './sea';

export const REPORT_CSS = `
#mapRoot.play .seafight{position:absolute;left:0;top:0;width:max-content;max-width:min(360px,calc(100% - 16px));padding:10px 8px 10px 14px;display:flex;gap:8px;align-items:flex-start;border-color:var(--gold);will-change:transform}
#mapRoot.play .seafight h3{margin:0 0 5px;font:700 18px/1.15 Cinzel,Georgia,serif;color:var(--gold)}
#mapRoot.play .seafight p{margin:0;padding-left:9px;border-left:5px solid var(--fc);font-size:16px;line-height:1.25}
#mapRoot.play .seafight p+p{margin-top:6px}
#mapRoot.play .seafight p b{display:block}
#mapRoot.play .seafight .dead{color:var(--ember);font-weight:700}
#mapRoot.play .seafight button{flex:none;min-width:46px;padding:0}
@media (max-height:500px){#mapRoot.play .seafight{padding:5px 4px 6px 10px;gap:4px}#mapRoot.play .seafight h3{font-size:15px;margin-bottom:3px}#mapRoot.play .seafight p{font-size:14px;line-height:1.15}#mapRoot.play .seafight p+p{margin-top:3px}#mapRoot.play .seafight p b{display:inline;margin-right:6px}#mapRoot.play .seafight button{min-width:44px}}
`;

export class SeaReports {
  private cards: { el: HTMLElement; at: readonly [number, number]; w: number; h: number }[] = [];
  constructor(private readonly root: HTMLElement, private readonly camera: MapCamera, private readonly groundY: (x: number, z: number) => number) {}
  clear(): void { for (const c of this.cards) c.el.remove(); this.cards = []; }
  add(b: SeaBattleReport, at: readonly [number, number]): void {
    const w = reportWords(b), el = h('section', { class: 'seafight panel', role: 'status', 'aria-label': 'Sea battle' },
      h('div', {}, h('h3', { text: upper(w.title) }), ...w.sides.map(s => { const p = h('p', {}, h('b', { text: s.name }), s.ships, s.drowned && h('span', { class: 'dead', text: `, ${s.drowned}` })); p.style.setProperty('--fc', FACTION_COLORS[s.faction].lead); return p; })),
      h('button', { type: 'button', 'aria-label': 'Close', text: '\u00d7', onclick: () => { el.remove(); this.cards = this.cards.filter(c => c.el !== el); } }));
    this.root.append(el);
    this.cards.push({ el, at, w: 0, h: 0 });
  }
  /** Over its place on the map, but whole inside the window, and clear of the panel at the bottom and of the news, which tells the same battle. */
  update(foot: (x: number) => number | null): void {
    const W = this.root.clientWidth, H = this.root.clientHeight, news = this.cards.length ? this.root.querySelector<HTMLElement>('.news:not([hidden])') : null, done: { x: number; y: number; w: number; h: number }[] = [];
    for (const c of this.cards) {
      const s = this.camera.toScreen(c.at[0], this.groundY(...c.at), c.at[1]);
      c.el.style.display = s && s.x > -c.w && s.x < W + c.w && s.y > -c.h && s.y < H + c.h ? '' : 'none';
      if (!s || c.el.style.display) continue;
      if (!c.w) { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; }
      const mid = Math.max(8, Math.min(W - c.w - 8, s.x - c.w / 2)), low = (foot(s.x) ?? H) - c.h - 8;
      let x = mid, y = Math.max(8, Math.min(low, s.y - c.h - 22));
      if (news && x + c.w > news.offsetLeft - 6 && y < news.offsetTop + news.offsetHeight + 6) x = Math.max(8, news.offsetLeft - c.w - 6);
      for (const o of done) if (Math.abs(o.x - x) < Math.max(o.w, c.w) && Math.abs(o.y - y) < Math.max(o.h, c.h)) y = o.y + o.h + 6;
      done.push({ x, y, w: c.w, h: c.h });
      c.el.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
    }
  }
}
