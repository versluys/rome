// A winter storm over a ship on the map (#316): a dark cloud, rain and one flash of lightning, for as long as the storm
// shakes the ship. A page element, like the names, so that it reads the same from afar and costs nothing when it is gone.
import { h } from '../../ui/aar/dom';

export const SQUALL_CSS = `
#mapRoot.play .squall{position:absolute;left:0;top:0;width:190px;height:170px;margin:-160px 0 0 -95px;pointer-events:none;will-change:transform}
#mapRoot.play .squall svg{display:block;width:100%;height:100%;overflow:visible;animation:squall 2s ease-in-out both}
#mapRoot.play .squall.long svg{animation-duration:2.6s}
#mapRoot.play .squall .rain{stroke:#bcd3e6;stroke-width:2;stroke-linecap:round;stroke-dasharray:12 16;animation:rain .32s linear infinite}
#mapRoot.play .squall .bolt{fill:#fff3b8;opacity:0;animation:bolt 2s linear both}
@keyframes squall{0%{opacity:0}18%,72%{opacity:1}100%{opacity:0}}
@keyframes rain{to{stroke-dashoffset:-28}}
@keyframes bolt{0%,30%,37%,43%,54%,100%{opacity:0}32%,45%{opacity:1}}
@media (prefers-reduced-motion:reduce){#mapRoot.play .squall .rain{animation:none}#mapRoot.play .squall .bolt{animation:none}}
@media (max-height:500px){#mapRoot.play .squall{width:120px;height:108px;margin:-100px 0 0 -60px}}
`;
const RAIN = Array.from({ length: 13 }, (_, i) => { const x = 28 + i * 11; return `M${x} ${72 + (i % 3) * 5}l-14 ${72 - (i % 4) * 6}`; }).join('');
const SKY = `<svg viewBox="0 0 190 170" aria-hidden="true"><defs><radialGradient id="squall-dark"><stop offset="0" stop-color="#0d1620" stop-opacity=".62"/><stop offset="1" stop-color="#0d1620" stop-opacity="0"/></radialGradient></defs><ellipse cx="95" cy="100" rx="112" ry="82" fill="url(#squall-dark)"/><path class="rain" d="${RAIN}" fill="none"/><path class="bolt" d="M104 62L84 104H98L88 142L120 94H105L116 62Z"/><path d="M36 76A22 22 0 0 1 40 33A32 32 0 0 1 99 22A27 27 0 0 1 146 36A21 21 0 0 1 154 76Z" fill="#2a3440" stroke="#111a23" stroke-width="2"/><path d="M46 70A15 15 0 0 1 52 44A24 24 0 0 1 94 34" fill="none" stroke="#5d6e7e" stroke-width="3" stroke-linecap="round"/></svg>`;

/** The cloud of one ship. `put`: where its water line is on the screen, or null when it is not in the window. */
export class Squall {
  private readonly el: HTMLElement;
  constructor(root: HTMLElement, long: boolean) { this.el = h('div', { class: `squall${long ? ' long' : ''}`, 'aria-hidden': 'true' }); this.el.innerHTML = SKY; root.insertBefore(this.el, root.querySelector('.aover')); }
  put(at: { x: number; y: number } | null): void { this.el.style.display = at ? '' : 'none'; if (at) this.el.style.transform = `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`; }
  gone(): void { this.el.remove(); }
}
