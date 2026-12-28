// The moment a city changes, for the zoom at which the city itself is only a few px wide (#352): light in its holder's color
// spreads over the ground, dust goes up round it, and a standard rises over it with what has happened on its cloth, a mural
// crown for a city that has grown. A sacked one glows and smokes instead. A few seconds, and it is gone.
// Page elements over the canvas, like the names: they are as large at every zoom, and they cost the map nothing.
import type { Building } from '../../../shared/campaign';
import type { FactionCode } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import type { Craft } from '../settlements/grown';
import type { Place } from '../settlements/layout';
import { FACTION_COLORS } from './regions';

/** What has happened to a place: `grown`, `founded`, `lost` and `renamed`, a `road` that is paved, siege works that are `ready`, or the building that stands there now. */
export type Moment = 'grown' | 'founded' | 'lost' | 'road' | 'renamed' | 'ready' | Craft;

/** What became of a place between two pictures of it, or null when it is nothing to look up for. Works that have begun are not: he has just ordered them. */
export function momentOf(was: Place | undefined, now: Place): Moment | null {
  const burnt = (p: Place): boolean => !!p.city?.burnt || !!p.works?.burnt;
  if (burnt(now)) return was && burnt(was) ? null : 'lost';
  if (!was) return null;
  if (was.style !== now.style) return null; // its new holder has built nothing here
  if (now.camp) return was.camp?.works?.turns && now.camp.works?.turns === 0 ? 'ready' : null;
  if (was.works && !now.works) return 'founded';
  if (now.slip) return was.city?.work && !now.city?.work ? 'shipyard' : null;
  if (now.size > was.size) return 'grown';
  if (now.city?.walled && !was.city?.walled) return 'wall';
  const had = was.city?.stands ?? {}, has = now.city?.stands ?? {}, up = (Object.keys(has) as Craft[]).filter(b => has[b]! > (had[b] ?? 0));
  return up.find(b => was.city?.work?.building === b) ?? up[0] ?? null;
}

/** How long it lasts, seconds. */
export const MOMENT_S = 4.6;
const S = MOMENT_S;
const CSS = `
#mapRoot .mmoments{position:absolute;inset:0;overflow:hidden;pointer-events:none}
#mapRoot .mmoment{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
#mapRoot .mmoment>*{position:absolute}
#mapRoot .mmoment .lit{left:calc(var(--w)*-.5);top:calc(var(--w)*-.29);width:var(--w);height:calc(var(--w)*.58);border-radius:50%;background:radial-gradient(closest-side,rgba(255,240,190,.95),color-mix(in srgb,var(--fc) 78%,transparent) 42%,color-mix(in srgb,var(--fc) 34%,transparent) 70%,transparent);animation:mmlit 2.9s ease-out both}
#mapRoot .mmoment.near .lit{background:radial-gradient(closest-side,transparent 48%,color-mix(in srgb,var(--fc) 62%,transparent) 66%,rgba(255,240,190,.7) 76%,transparent);animation-duration:2s}
#mapRoot .mmoment .ring{left:calc(var(--w)*-.62);top:calc(var(--w)*-.36);width:calc(var(--w)*1.24);height:calc(var(--w)*.72);box-sizing:border-box;border-radius:50%;border:3px solid #ffe9b0;box-shadow:0 0 0 2px var(--fc),inset 0 0 0 2px var(--fc);opacity:0;animation:mmring 1.5s ease-out .1s both}
#mapRoot .mmoment .ring+.ring{animation-delay:.75s}
#mapRoot .mmoment .puff{width:var(--r);height:var(--r);margin:calc(var(--r)*-.5);border-radius:50%;background:radial-gradient(closest-side,rgba(233,215,178,.95),rgba(205,180,138,.6) 60%,transparent);opacity:0;animation:mmpuff 1.7s ease-out var(--d) both}
#mapRoot .mmoment .std{left:0;bottom:0;transform-origin:50% 100%;animation:mmstd ${S}s cubic-bezier(.2,.9,.3,1) both}
#mapRoot .mmoment .std svg{display:block;position:absolute;left:calc(var(--h)*-.32);bottom:0;height:var(--h);width:calc(var(--h)*.64);overflow:visible;filter:drop-shadow(0 2px 2px rgba(0,0,0,.6))}
#mapRoot .mmoment .cloth{transform-box:fill-box;transform-origin:50% 0;animation:mmcloth ${S}s ease-out both}
#mapRoot .mmoment.lost .lit{background:radial-gradient(closest-side,rgba(255,226,150,.95),rgba(255,122,35,.8) 40%,rgba(190,40,15,.4) 68%,transparent);animation:mmlit 4.2s ease-out both,mmfire .37s ease-in-out 6 alternate}
#mapRoot .mmoment.lost.near .lit{background:radial-gradient(closest-side,transparent 40%,rgba(255,122,35,.55) 64%,rgba(190,40,15,.35) 78%,transparent)}
#mapRoot .mmoment.lost .ring{border-color:#ffb060;box-shadow:0 0 0 2px #a3301a,inset 0 0 0 2px #a3301a}
#mapRoot .mmoment.lost .puff{background:radial-gradient(closest-side,rgba(48,40,36,.95),rgba(70,60,54,.65) 60%,transparent);animation:mmsmoke 2.6s ease-out var(--d) both}
@keyframes mmlit{0%{opacity:0;transform:scale(.35)}12%{opacity:1;transform:scale(1)}60%{opacity:.75;transform:scale(1)}100%{opacity:0;transform:scale(1.05)}}
@keyframes mmring{0%{opacity:0;transform:scale(.2)}18%{opacity:1}100%{opacity:0;transform:scale(1)}}
@keyframes mmpuff{0%{opacity:0;transform:scale(.3)}25%{opacity:.95}100%{opacity:0;transform:translate(var(--dx),-14px) scale(1.7)}}
@keyframes mmsmoke{0%{opacity:0;transform:scale(.35)}20%{opacity:.95}100%{opacity:0;transform:translate(calc(var(--dx) + 14px),calc(var(--w)*-.62)) scale(2.1)}}
@keyframes mmstd{0%,6%{opacity:0;transform:translateY(38%) scale(.55)}20%{opacity:1;transform:none}86%{opacity:1;transform:none}100%{opacity:0;transform:translateY(9%)}}
@keyframes mmcloth{0%,14%{transform:scaleY(.08)}26%{transform:scaleY(1.06)}31%,100%{transform:none}}
@keyframes mmfire{to{filter:brightness(1.35)}}
@media (prefers-reduced-motion:reduce){#mapRoot .mmoment .ring,#mapRoot .mmoment .puff{display:none}#mapRoot .mmoment .lit,#mapRoot .mmoment .std,#mapRoot .mmoment.lost .lit{animation:mmstill ${S}s linear both}#mapRoot .mmoment .cloth{animation:none}@keyframes mmstill{0%{opacity:0}8%,88%{opacity:1}100%{opacity:0}}}
`;

/** The signs on the cloth, gold, in a box of 24 by 24. */
const SIGN: Record<'grown' | 'founded' | 'road' | 'renamed' | 'ready' | Building | 'foundry' | 'forge', string> = {
  // A mural crown: a wall with three towers and its gates, bent to a ring.
  grown: '<path d="M2 21L1.6 8H4V5H1.4V2H3.4V3.4H5V2H7V3.4H8.4V8H9.2V4.4H8.6V1H10.6V2.4H11.2V1H12.8V2.4H13.4V1H15.4V4.4H14.8V8H15.6V3.4H17V2H19V3.4H20.6V2H22.6V5H20V8H22.4L22 21Q12 24 2 21Z"/><path class="dk" d="M4.4 18.6V14.2A1.7 1.7 0 0 1 7.8 14.2V18.9ZM10.1 19.3V13.6A1.9 1.9 0 0 1 13.9 13.6V19.3ZM16.2 18.9V14.2A1.7 1.7 0 0 1 19.6 14.2V18.6Z"/>',
  // The first gate of a new town, under the plough's furrow.
  founded: '<path d="M2 20V7H4V5H6V7H8V5H9V3H11V5H13V3H15V5H16V7H18V5H20V7H22V20H15.6V13.6A3.6 3.6 0 0 0 8.4 13.6V20Z"/><path d="M2 21.4H22V23.4H2Z"/>',
  // A wall of dressed stone with its gate shut.
  wall: '<path d="M1.5 7V2H5.6V4.6H9V2H15V4.6H18.4V2H22.5V7Z"/><path d="M2 8.4H22V22H2Z"/><path class="dk" d="M2 12H8V12.9H2ZM16 12H22V12.9H16ZM2 16.6H7.6V17.5H2ZM16.4 16.6H22V17.5H16.4ZM4.8 8.4H5.7V12H4.8ZM18.3 8.4H19.2V12H18.3ZM8.2 22V15A3.8 3.8 0 0 1 15.8 15V22Z"/><path d="M9.6 22V15.4A2.4 2.4 0 0 1 14.4 15.4V22H12.6V14H11.4V22Z"/>',
  // A paved road that runs to the horizon, with its milestone.
  road: '<path d="M9.4 1.5H14.6L23 22.5H1Z"/><path class="dk" d="M9 5.4H15V6.2H9ZM7.6 9.4H16.4V10.4H7.6ZM5.8 14.2H18.2V15.4H5.8ZM11.6 1.5H12.4V5.4H11.6ZM10.2 6.2H10.9V9.4H10.2ZM13.1 6.2H13.8V9.4H13.1ZM11.5 10.4H12.5V14.2H11.5ZM8 10.4H8.8V14.2H8ZM15.2 10.4H16V14.2H15.2ZM8.6 15.4H9.8V22.5H8.6ZM14.2 15.4H15.4V22.5H14.2Z"/>',
  // A star over a garland.
  renamed: '<path d="M12 1L14.5 7.6L21.6 7.9L16 12.3L18 19.1L12 15.2L6 19.1L8 12.3L2.4 7.9L9.5 7.6Z"/><path d="M1.6 14.6Q3 21.6 11.2 22.6V20.8Q4.8 19.8 3.4 14.2ZM22.4 14.6Q21 21.6 12.8 22.6V20.8Q19.2 19.8 20.6 14.2Z"/>',
  // A ram, its head to the right.
  ready: '<path d="M1 9.4H17V13.6H1Z"/><path d="M16 7.6Q23.4 7.8 23 11.5Q23.4 15.2 16 15.4Z"/><path d="M3.4 2L12 .8L20.6 2V4.4H3.4Z"/><path d="M5.4 4.4H6.8V9.4H5.4ZM12.6 4.4H14V9.4H12.6Z"/><circle cx="5.6" cy="19.4" r="3.2"/><circle cx="14" cy="19.4" r="3.2"/><circle class="dk" cx="5.6" cy="19.4" r="1.2"/><circle class="dk" cx="14" cy="19.4" r="1.2"/>',
  barracks: '<path d="M6 2H18Q20 12 18 22H6Q4 12 6 2Z"/><path class="dk" d="M11 4.5H13V9.2L16.8 7.4L17.4 9.2L14 11L17.4 14.8L16.8 16.6L13 14.6V19.5H11V14.6L7.2 16.6L6.6 14.8L10 11L6.6 9.2L7.2 7.4L11 9.2Z"/>',
  range: '<circle cx="12" cy="12" r="10.5"/><circle class="dk" cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="4.8"/><circle class="dk" cx="12" cy="12" r="2"/>',
  stables: '<path d="M7.2 22L3 20.6Q4.6 17 3.4 12A8.8 9.6 0 0 1 20.6 12Q19.4 17 21 20.6L16.8 22Q14.8 17 16.2 12.4A4.3 5 0 0 0 7.8 12.4Q9.2 17 7.2 22Z"/>',
  market: '<path d="M11 1.5H13V4H21V6H20.4L23.4 14.4Q19.6 18.6 15.8 14.4L18.6 6H13V19.6H17.4V22H6.6V19.6H11V6H5.4L8.2 14.4Q4.4 18.6 .6 14.4L3.6 6H3V4H11Z"/>',
  granary: '<path d="M11.2 9H12.8V23H11.2Z"/><path d="M12 .5Q14.8 4 12 7.6Q9.2 4 12 .5ZM11.2 10.8Q6.6 10.4 6.2 5.8Q10.8 6.2 11.2 10.8ZM12.8 10.8Q17.4 10.4 17.8 5.8Q13.2 6.2 12.8 10.8ZM11.2 15.4Q6.2 15 5.8 10.2Q10.8 10.6 11.2 15.4ZM12.8 15.4Q17.8 15 18.2 10.2Q13.2 10.6 12.8 15.4ZM11.2 20Q6 19.6 5.6 14.6Q10.8 15 11.2 20ZM12.8 20Q18 19.6 18.4 14.6Q13.2 15 12.8 20Z"/>',
  shipyard: '<path d="M1 14.5H20L23 11.5L22 19Q20 22 16 22H6Q2 22 1 14.5Z"/><path d="M10.2 1.5H12V13.4H10.2ZM13 3L20 11.6H13ZM9.2 4.6V11.6H3.4Z"/>',
  foundry: '<path d="M5 23L7.4 9H16.6L19 23H14.8V19A2.8 2.8 0 0 0 9.2 19V23Z"/><path d="M12 .5Q17.4 4 14.6 7.8H9.4Q7.8 5.4 10.4 3.8Q10.6 5.2 11.6 5.4Q13 3.4 12 .5Z"/>',
  forge: '<path d="M1 8.6H7V7H22.4Q21.4 12 15.4 12.4V15.6L18.4 19V21H6.6V19L9.6 15.6V12.4Q3 12.2 1 8.6Z"/><path d="M9.4 .8H17V4.6H9.4Z"/>',
};
const standard = (sign: string): string => `<svg viewBox="0 0 64 100"><path d="M30.6 6H33.4V100H30.6Z" fill="#6d4a28" stroke="#1d120a" stroke-width="1"/><path d="M32 0L36 6L32 11L28 6Z" fill="#ffd970" stroke="#1d120a" stroke-width="1.2"/><g class="cloth"><path d="M6 14H58V62L51.5 69L45 62L38.5 69L32 62L25.5 69L19 62L12.5 69L6 62Z" fill="var(--fc)" stroke="#1d120a" stroke-width="1.6"/><path d="M8.5 57H55.5V60.5H8.5ZM8.5 16.5H55.5V19H8.5Z" fill="#ffd970"/><g transform="translate(16 21.5) scale(1.34)" fill="#ffe9b0" stroke="#1d120a" stroke-width=".7">${sign.replace(/class="dk"/g, 'fill="#2a1a10" stroke="none"')}</g></g><path d="M3 11.5H61V15H3Z" fill="#ffd970" stroke="#1d120a" stroke-width="1.2"/></svg>`;

/** Where the dust goes up round the city: shares of the width of its light, and the size of each. */
const PUFFS = [[-0.34, 0.06, 0.2], [-0.2, 0.16, 0.24], [0, 0.2, 0.27], [0.2, 0.15, 0.24], [0.35, 0.05, 0.2], [-0.27, -0.1, 0.16], [0.28, -0.11, 0.16]] as const;

/** A city wider than twice this on the screen is seen itself, and the light only lies round it. */
const NEAR_PX = 26;

interface Shown { readonly id: string; readonly what: Moment; /** Show the same once more. */ readonly again: () => void; readonly el: HTMLElement; /** Its standard, over the names. */ readonly std: HTMLElement | null; readonly at: readonly [number, number, number]; readonly km: number; left: number }

export class MomentLayer {
  /** The light and the dust lie under the names and signs of the map, the standards rise over them. */
  private readonly root = document.createElement('div'); private readonly over = document.createElement('div');
  private list: Shown[] = [];

  constructor(parent: HTMLElement, private readonly camera: Pick<MapCamera, 'toScreen'>, private readonly groundY: (x: number, z: number) => number, private readonly small: boolean) {
    const style = document.createElement('style');
    style.textContent = CSS;
    for (const d of [this.root, this.over]) { d.className = 'mmoments'; d.setAttribute('aria-hidden', 'true'); } // the news says it in words
    parent.append(style);
    const names = parent.querySelector('.mlabels');
    parent.insertBefore(this.root, names); parent.insertBefore(this.over, names?.nextSibling ?? null);
  }

  /** A new name waits until the sign for what has just been built there has come down: he sees the one and then the other. */
  private readonly after = new Map<string, () => void>();

  /** `km`: from the middle of the place to its edge, as drawn. */
  show(id: string, x: number, z: number, by: FactionCode, what: Moment, km: number): void {
    const on = this.list.find(s => s.id === id && s.left > 0);
    if (on && (what === 'renamed') !== (on.what === 'renamed')) {
      this.after.set(id, what === 'renamed' ? () => this.show(id, x, z, by, what, km) : on.again);
      if (what === 'renamed') return;
    }
    if (on) on.left = 0;
    const el = document.createElement('div'), std = what === 'lost' ? null : document.createElement('div'), lit = '<i class="lit"></i><i class="ring"></i>';
    el.className = `mmoment${what === 'lost' ? ' lost' : ''}`; el.dataset.what = what;
    for (const e of [el, std]) { e?.style.setProperty('--fc', FACTION_COLORS[by]); e?.style.setProperty('--h', `${this.small ? 74 : 92}px`); }
    const puffs = PUFFS.map(([u, v, r], i) => `<i class="puff" style="left:calc(var(--w)*${u});top:calc(var(--w)*${v});--r:calc(var(--w)*${r});--d:${(0.15 + 0.11 * ((i * 3) % 7)).toFixed(2)}s;--dx:${Math.round(u * 40)}px"></i>`).join('');
    el.innerHTML = what === 'lost' ? `${lit}${puffs}` : `${lit}<i class="ring"></i>${puffs}`;
    if (std && what !== 'lost') { std.className = 'mmoment'; std.innerHTML = `<div class="std">${standard(SIGN[what])}</div>`; this.over.append(std); }
    this.root.append(el);
    this.list.push({ id, what, again: () => this.show(id, x, z, by, what, km), el, std, at: [x, this.groundY(x, z), z], km, left: MOMENT_S });
    this.update();
  }
  /** Time passes. The page moves it by itself, so nothing has to be drawn for it. */
  tick(dt: number): void {
    if (!this.list.length) return;
    this.list = this.list.filter(s => { s.left -= dt; if (s.left > 0) return true; s.el.remove(); s.std?.remove(); return false; });
    for (const [id, then] of this.after) if (!this.list.some(s => s.id === id)) { this.after.delete(id); then(); }
  }
  /** The camera has moved. */
  update(): void {
    for (const s of this.list) {
      const [x, y, z] = s.at, p = this.camera.toScreen(x, y, z), e = this.camera.toScreen(x + s.km, y, z), n = this.camera.toScreen(x, y, z + s.km);
      s.el.style.display = p ? '' : 'none'; if (s.std) s.std.style.display = s.el.style.display;
      if (!p) continue;
      const half = e ? e.x - p.x : 0, up = n ? p.y - n.y : 0;
      s.el.style.setProperty('--w', `${Math.max(this.small ? 104 : 132, half * 3.2).toFixed(0)}px`);
      s.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      // From near, the standard stands behind the city, not on its roofs.
      s.el.classList.toggle('near', half > NEAR_PX);
      if (s.std) s.std.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y - (half > NEAR_PX ? up * 0.8 : 0)).toFixed(1)}px)`;
    }
  }
  setVisible(on: boolean): void { this.root.hidden = this.over.hidden = !on; }
}
