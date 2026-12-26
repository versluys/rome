// What stands over the map about the tin road (#257): the names of the roads on show, with why one is cut, and the few
// words over a caravan that is taken or has come in. Page elements, like the names, so that they read the same from afar.
import { h } from '../../ui/aar/dom';
import type { MapCamera } from '../map/camera';

export const CARAVAN_CSS = `
#mapRoot.play .troads{position:absolute;inset:0;overflow:hidden;pointer-events:none}
#mapRoot.play .troad{position:absolute;left:0;top:0;padding:4px 9px 5px;border-radius:4px;border:1px solid #cfdcea;background:rgba(26,18,12,.88);color:var(--text);font:15px/1.2 "Alegreya Sans",system-ui,sans-serif;white-space:nowrap;will-change:transform}
#mapRoot.play .troad b{display:block;font-weight:700}
#mapRoot.play .troad.open{border-style:dashed;color:var(--quiet)}
#mapRoot.play .troad.cut{border-color:var(--ember)}
#mapRoot.play .troad.cut b{color:var(--ember)}
#mapRoot.play .tcut{position:absolute;left:0;top:0;width:28px;height:28px;margin:-14px 0 0 -14px;will-change:transform}
#mapRoot.play .tcut svg,#mapRoot.play .fate svg{display:block;width:100%;height:100%;overflow:visible}
#mapRoot.play .fate{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;will-change:transform}
#mapRoot.play .fate p{position:absolute;left:0;bottom:var(--up,54px);transform:translateX(-50%);margin:0;padding:6px 14px 7px;border-radius:5px;border:2px solid var(--tone);background:rgba(26,18,12,.94);color:var(--text);font:700 16px/1.2 "Alegreya Sans",system-ui,sans-serif;text-align:center;white-space:nowrap;animation:fateword 2.3s ease-out both}
#mapRoot.play .fate p b{display:block;font:700 19px/1.15 Cinzel,Georgia,serif;color:var(--tone)}
#mapRoot.play .fate svg{position:absolute;left:-90px;top:-62px;width:180px;height:110px}
#mapRoot.play .fate circle{fill:#cdb48a;opacity:0;transform-box:fill-box;transform-origin:center;animation:fatedust 1.5s ease-out both}
#mapRoot.play .fate.wet circle{fill:#dff1f7}
#mapRoot.play .fate ellipse{fill:none;stroke:var(--tone);stroke-width:4;transform-box:fill-box;transform-origin:center;animation:fatering 1s ease-out both}
@keyframes fateword{0%{opacity:0;margin-bottom:-14px}12%{opacity:1;margin-bottom:0}80%{opacity:1;margin-bottom:4px}100%{opacity:0;margin-bottom:10px}}
@keyframes fatedust{0%{opacity:0;transform:scale(.3)}25%{opacity:.75}100%{opacity:0;transform:translate(var(--dx),-16px) scale(1.7)}}
@keyframes fatering{0%{opacity:1;transform:scale(.25)}100%{opacity:0;transform:scale(1.25)}}
@media (prefers-reduced-motion:reduce){#mapRoot.play .fate circle,#mapRoot.play .fate ellipse{animation:none;opacity:0}#mapRoot.play .fate p{animation:none}}
@media (max-height:500px){#mapRoot.play .troad{font-size:14px;padding:2px 7px 3px}#mapRoot.play .tcut{width:24px;height:24px;margin:-12px 0 0 -12px}#mapRoot.play .fate p{font-size:14px;padding:4px 10px 5px}#mapRoot.play .fate p b{font-size:16px}#mapRoot.play .fate svg{left:-63px;top:-43px;width:126px;height:77px}}
`;
const CROSS = '<svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="12.5" fill="#1a120c" stroke="#ee6a2c" stroke-width="2.5"/><path d="M9 9L19 19M19 9L9 19" stroke="#ffd9c4" stroke-width="3.4" stroke-linecap="round"/></svg>';
const DUST = `<svg viewBox="0 0 180 110" aria-hidden="true"><ellipse cx="90" cy="66" rx="66" ry="34"/>${[[40, 74, 15], [62, 60, 13], [88, 80, 18], [112, 62, 14], [138, 74, 16], [76, 90, 12], [120, 88, 13]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" style="--dx:${Math.round((x! - 90) * 0.4)}px;animation-delay:${i * 0.05}s"/>`).join('')}</svg>`;

export type Spot3 = readonly [number, number, number];
/** The name of a road. It is written where the road is in the window, as near as can be to `best`, a place in `spots`. */
export interface RoadName { readonly title: string; readonly text: string; readonly state: 'used' | 'open' | 'cut'; readonly spots: readonly Spot3[]; readonly best: number; /** Where it is cut. */ readonly cut?: Spot3 }
type Box = readonly [number, number, number, number];
const hits = (a: Box, b: Box): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

export class CaravanMarks {
  private readonly box = h('div', { class: 'troads', 'aria-hidden': 'true' }); // the panel says the same in words
  private names: { n: RoadName; el: HTMLElement; cross: HTMLElement | null; w: number; h: number }[] = [];
  private fates: { el: HTMLElement; at: () => Spot3; up: () => number; left: number }[] = [];
  boxes: Box[] = [];

  constructor(private readonly root: HTMLElement, private readonly camera: MapCamera) { root.insertBefore(this.box, root.querySelector('.aover')); }

  roads(names: readonly RoadName[]): void {
    this.box.replaceChildren(); this.boxes = [];
    this.names = names.map(n => {
      const el = h('div', { class: `troad ${n.state}` }, h('b', { text: n.title }), n.text), cross = n.cut ? h('div', { class: 'tcut' }) : null;
      if (cross) { cross.innerHTML = CROSS; this.box.append(cross); }
      this.box.append(el);
      return { n, el, cross, w: 0, h: 0 };
    });
  }
  /** A few words over a caravan for a moment. `up`: how far over the point `at`, px. `stirs`: what flies up round one that is lost. */
  fate(at: () => Spot3, up: () => number, title: string, text: string, bad: boolean, stirs: 'dust' | 'spray' | 'none' = 'dust'): void {
    const el = h('div', { class: `fate${stirs === 'spray' ? ' wet' : ''}`, 'aria-hidden': 'true' });
    el.style.setProperty('--tone', bad ? 'var(--ember)' : 'var(--light)');
    if (bad && stirs !== 'none') el.innerHTML = DUST;
    el.append(h('p', {}, h('b', { text: title }), text));
    this.root.insertBefore(el, this.root.querySelector('.aover'));
    this.fates.push({ el, at, up, left: 2.3 });
  }
  /** True while there are words to move. */
  tick(dt: number): boolean {
    for (const f of this.fates) f.left -= dt;
    if (this.fates.some(f => f.left <= 0)) this.fates = this.fates.filter(f => { if (f.left > 0) return true; f.el.remove(); return false; });
    return this.fates.length > 0;
  }
  clear(): void { for (const f of this.fates) f.el.remove(); this.fates = []; }

  /** Put them in place. `over`: what they must not cover. `foot`: how far down the map can be seen at an x, px. */
  update(over: readonly Box[], foot: (x: number) => number, top: number): void {
    const c = this.camera, W = this.root.clientWidth, put = (el: HTMLElement, s: { x: number; y: number } | null): void => { el.style.display = s ? '' : 'none'; if (s) el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`; };
    for (const f of this.fates) { put(f.el, c.toScreen(...f.at())); f.el.style.setProperty('--up', `${Math.round(f.up())}px`); }
    this.boxes = [];
    for (const it of this.names) {
      const { n, el } = it;
      if (!it.w) { el.style.display = ''; it.w = el.offsetWidth; it.h = el.offsetHeight; }
      const cut = n.cut ? c.toScreen(...n.cut) : null;
      if (it.cross) { put(it.cross, cut); if (cut) this.boxes.push([cut.x - 16, cut.y - 16, cut.x + 16, cut.y + 16]); }
      // From the best place outward, on either side of the road, the first where it covers nothing.
      let at: { x: number; y: number } | null = null, second: { x: number; y: number } | null = null;
      for (let k = 0; k < n.spots.length * 2 && !at; k++) {
        const i = n.best + (k % 2 ? -1 : 1) * Math.ceil(k / 2), p = n.spots[i], s = p && c.toScreen(...p);
        if (!s) continue;
        for (const x of [s.x + 20, s.x - 20 - it.w]) {
          const y = s.y - it.h / 2, b: Box = [x, y, x + it.w, y + it.h];
          if (x < 8 || x + it.w > W - 8 || y < top || y + it.h > Math.min(foot(x), foot(x + it.w)) - 4) continue;
          second ??= { x, y };
          if (!over.some(o => hits(b, o)) && !this.boxes.some(o => hits(b, o))) { at = { x, y }; break; }
        }
      }
      if (n.state !== 'open') at ??= second; // one that is not in use is named only where there is room, and the panel has them all
      put(el, at);
      if (at) this.boxes.push([at.x - 2, at.y - 2, at.x + it.w + 2, at.y + it.h + 2]);
    }
  }
}
