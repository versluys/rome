// The strip under the film of a sea battle (#319): who fights whom, and a small ship for every squadron, which is hurt or
// crossed out at the moment it happens on the water. So he can follow it on a phone too, and count.
import type { FactionCode } from '../../shared/hexmap';
import { h } from '../../ui/aar/dom';
import { FACTION_COLORS } from '../style/palettes';
import { damage, SHIP_ICON } from './sea';

export const CAPTION_CSS = `
#mapRoot.play .seastrip{position:absolute;left:50%;bottom:max(8px,env(safe-area-inset-bottom));transform:translateX(-50%);display:grid;grid-template-columns:auto auto;gap:4px 26px;max-width:calc(100% - 600px);padding:9px 14px;pointer-events:none}
#mapRoot.play .seastrip div{border-left:5px solid var(--fc);padding-left:10px}
#mapRoot.play .seastrip b{display:block;font:700 17px/1.2 Cinzel,Georgia,serif;color:var(--gold);white-space:nowrap}
#mapRoot.play .seastrip span{display:flex;flex-wrap:wrap;gap:3px;margin-top:4px}
#mapRoot.play .seastrip i{position:relative;width:28px;height:25px;display:flex;align-items:center;justify-content:center;border-radius:3px;background:var(--fc)}
#mapRoot.play .seastrip svg{width:21px;height:21px;stroke:var(--on);fill:none;stroke-width:2.6;stroke-linecap:round}
#mapRoot.play .seastrip .hurt{box-shadow:inset 0 -5px 0 var(--ember)}
#mapRoot.play .seastrip .bad{box-shadow:inset 0 -13px 0 var(--ember)}
#mapRoot.play .seastrip .lost{background:var(--coin);opacity:.75}
#mapRoot.play .seastrip .lost svg{stroke:var(--quiet)}
#mapRoot.play .seastrip .lost::after{content:"";position:absolute;inset:0;background:linear-gradient(to top right,transparent 44%,var(--ember) 45% 55%,transparent 56%)}
@media (max-height:500px){#mapRoot.play .seastrip{left:max(8px,env(safe-area-inset-left));transform:none;max-width:calc(100% - 210px);padding:5px 10px;gap:2px 16px}#mapRoot.play .seastrip b{font-size:14px}#mapRoot.play .seastrip i{width:22px;height:19px}#mapRoot.play .seastrip svg{width:16px;height:16px}#mapRoot.play .seastrip span{margin-top:2px;gap:2px}}
/* Upright there is room for one fleet above the other, beside Skip. */
@media (max-width:600px){#mapRoot.play .seastrip{left:max(8px,env(safe-area-inset-left));transform:none;grid-template-columns:auto;gap:8px;max-width:calc(100% - 100px);padding:8px 12px}#mapRoot.play .seastrip b{font-size:15px}}
`;

export interface Caption { readonly name: string; readonly faction: FactionCode }
export class SeaCaption {
  private readonly el: HTMLElement; private readonly pips: HTMLElement[][];
  /** The sides as they are in the window, the left one first. */
  constructor(root: HTMLElement, sides: readonly [Caption, Caption], hulls: readonly [readonly number[], readonly number[]]) {
    this.pips = hulls.map(x => x.map(() => { const i = h('i', {}); i.innerHTML = SHIP_ICON; return i; }));
    this.el = h('div', { class: 'seastrip panel', role: 'img', 'aria-label': `Sea battle: the ${sides[0].name} and the ${sides[1].name}` }, ...sides.map((s, k) => { const d = h('div', {}, h('b', { text: s.name }), h('span', {}, ...this.pips[k]!)); d.style.setProperty('--fc', FACTION_COLORS[s.faction].lead); d.style.setProperty('--on', FACTION_COLORS[s.faction].ink); return d; }));
    root.append(this.el);
    this.set(hulls);
  }
  set(hulls: readonly [readonly number[], readonly number[]]): void {
    hulls.forEach((side, k) => side.forEach((hull, i) => { const word = damage({ hull }), cls = !hull ? 'lost' : word === 'Wrecked' ? 'bad' : word ? 'hurt' : '', p = this.pips[k]![i]!; if (p.className !== cls) p.className = cls; }));
  }
  gone(): void { this.el.remove(); }
}
