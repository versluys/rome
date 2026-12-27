// The panels of the grand battle (#369): the bar at the top, a card for each general, what they say, the line about an
// order, the units of the army he leads. Strings and elements only: what they show is handed in by index.ts, and every
// button says what it does in `data-do`, which index.ts hears.
import type { ArmyOrder, UnitClass } from '../../shared/battle';
import { tipAttr } from '../../ui/tip';
import { STAR_D } from '../hud/icons';
import { SIDE } from '../hud/faction-colors';
import { battlePage } from '../page';
import stone from '../../screens/stone.svg?url';
import css from './command.css?raw';
import face0 from './face0.jpg?url';
import face1 from './face1.jpg?url';
import face2 from './face2.jpg?url';
import { STANDS } from './stands';
import { ORDER_TIPS } from './words';

const FACES = [face0, face1, face2];
const PATHS = {
  advance: 'M16 28V10M9 16l7-7 7 7M6 4h20', hold: 'M16 4l10 3.5V15c0 6.5-4 10.5-10 13C10 25.5 6 21.5 6 15V7.5z', attack: 'M7 7l18 18M25 7L7 25M9 19l4 4M23 19l-4 4',
  right: 'M7 28C7 15 11 9 24 9M18 3l7 6-7 6', left: 'M25 28C25 15 21 9 8 9M14 3L7 9l7 6', support: 'M5 5h22M5 12h22M16 29V18M11 22l5-5 5 5', fallBack: 'M16 4v18M9 16l7 7 7-7M6 28h20',
  close: 'M8 8l16 16M24 8L8 24', bad: 'M16 5v14M16 26v1', pause: 'M11 7v18M21 7v18', eye: 'M3 16c4-7 8-9 13-9s9 2 13 9c-4 7-8 9-13 9S7 23 3 16zM16 12.5a3.5 3.5 0 1 0 .01 0', menu: 'M6 9h20M6 16h20M6 23h20', undo: 'M12 6L5 13l7 7M5 13h14c5 0 8 3 8 7s-3 6-7 6',
  blow: 'M4 16h12M11 10l6 6-6 6M20 4l-2 7 7-1-5 6 7 3-8 1 2 8',
  to: 'M5 16h21M18 8l8 8-8 8', down: 'M4 26h24M16 4v14M10 13l6 6 6-6', wait: 'M9 5h14M9 27h14M10 5c0 7 12 15 12 22M22 5c0 7-12 15-12 22',
} as const;
export type Sign = keyof typeof PATHS;
/** The sign of an order. */
export const signFor = (o: ArmyOrder): Sign => o.kind === 'round' ? o.hand : o.kind;
export const sign = (k: Sign): string => `<svg class="i" viewBox="0 0 32 32" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;
/** Small signs that say an army stands firm: a full shield when it is set, two bars under it when a friend backs it. */
export const pip = (k: 'set' | 'backed'): string => `<svg class="pip" viewBox="0 0 32 32" aria-hidden="true">${k === 'set' ? '<path d="M16 3l11 4v9c0 7-4.5 11-11 13.5C9.5 27 5 23 5 16V7z"/>' : '<path d="M4 17L16 7l12 10v6L16 13 4 23zM4 26l12-10 12 10v4L16 21 4 30z"/>'}</svg>`;
export const face = (k: number): string => `<span class="face" style="background-image:url(${FACES[k % FACES.length]})"></span>`;
export const esc = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const button = (doing: string, text: string, o: { cls?: string; sign?: Sign; tip?: string; label?: string } = {}): string => `<button class="btn ${o.cls ?? ''}" data-do="${doing}"${tipAttr(o.tip)}${o.label ? ` aria-label="${esc(o.label)}"` : ''}>${o.sign ? sign(o.sign) : ''}${text ? `<span>${esc(text)}</span>` : ''}</button>`;

/** The cloth over an army: a star on its side's color, with a tail that the other side's has not. */
export function cloth(side: 0 | 1, own: boolean): string {
  const p = SIDE[side].palette.banner, d = own ? 'M4 5H42V48L23 60L4 48Z' : 'M4 5H42V58L23 46L4 58Z';
  return `<svg class="fl" viewBox="0 0 46 62" aria-hidden="true"><path d="M2 3H44" stroke="#3a2a1c" stroke-width="5" stroke-linecap="round"/><path d="${d}" fill="${p.field}" stroke="${p.trim}" stroke-width="4"/><path d="${d}" fill="none" stroke="rgba(10,12,20,.8)"/><path transform="translate(8.5 10) scale(.9)" d="${STAR_D}" fill="${p.ink}"/><path class="rent" d="${d}" fill="none" stroke="#FFB48C" stroke-width="2.4" stroke-dasharray="6 5"/></svg>`;
}

/** The five piles of an army, in the order they stand on the bar. */
export const PILES: readonly (readonly [UnitClass, string])[] = [['cap', 'Guard'], ['skirm', 'Javelins'], ['inf', 'Foot'], ['archer', 'Bowmen'], ['cav', 'Horse']];

const HTML = `<div class="field"></div><div class="rim"></div><div class="punch"></div>
<div class="slab pow" data-tip="Men&#9;Men who still fight, yours on the left. Those who run do not count. The bar is the fighting strength of the two sides."><div class="in"><b class="s0" data-t="men0"></b><span class="track"><i class="f0" data-w="str"></i><i class="f1"></i></span><b class="s1" data-t="men1"></b></div></div>
<div class="slab ctl"><div class="in"><span class="cz" data-t="clock"></span>${button('pause', '', { sign: 'pause', label: 'Pause' })}<span class="speeds">${[1, 2, 4].map(v => button('speed:' + v, v + 'x')).join('')}</span>${button('speed', '1x', { cls: 'cycle on', label: 'Speed' })}${button('high', 'High view', { sign: 'eye', cls: 'eye', tip: 'Every army at once, as large as fits.' })}${button('menu', 'Menu', { sign: 'menu', cls: 'more' })}</div></div>
<div class="slab menu" hidden><div class="in">${button('auto', 'Auto', { tip: 'The computer commands the three generals in your place. Any order of yours takes command back.' })}${button('map', 'Battlefield map')}${button('keys', 'Controls')}${button('restart', 'Restart')}</div></div>
<div class="cries"></div><div class="left"><div class="news" aria-live="polite"></div></div>
<div class="slab stands"><div class="in"><h2>How they stand</h2>${STANDS.map(([k, t, tip]) => button('stand:' + k, t, { tip })).join('')}</div></div>
<div class="slip slab" hidden></div><div class="lead slab" hidden></div>
<div class="gens"></div><div class="unitbar"></div>
${button('back', 'Fall back', { sign: 'down', cls: 'rear', tip: ORDER_TIPS.fallBack })}
${button('begin', 'Begin battle', { cls: 'main begin' })}`;

/** Set only what is new: the page works out its layout again after every change. */
export const words = (el: Element, t: string): void => { if (el.textContent !== t) el.textContent = t; };
const shown = new WeakMap<Element, string>();
/** True when it had to be written. */
export function write(el: Element, html: string): boolean { if (shown.get(el) === html) return false; shown.set(el, html); el.innerHTML = html; return true; }
export const flip = (el: Element, cls: string, on: boolean): void => { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); };

export class Panel {
  readonly root = document.createElement('div');
  private readonly at = new Map<string, HTMLElement>();
  /** `me`: the side the player commands. */
  constructor(names: readonly string[], readonly me: 0 | 1, hear: (doing: string) => void) {
    const { root } = this, style = document.createElement('style'); style.textContent = css;
    root.id = 'gb'; root.style.setProperty('--grain', `url("${stone}")`); root.innerHTML = HTML;
    const own = SIDE[me], foe = SIDE[me ? 0 : 1];
    for (const [k, v] of [['own', own.light], ['foe', foe.light], ['own-dot', own.dot], ['foe-dot', foe.dot]] as const) root.style.setProperty('--' + k, v);
    this.q('.gens').innerHTML = names.map((n, k) => `<button class="gen" data-do="army:${k}"><span class="in">${face(k)}<span class="tx"><b class="nm">${esc(n)}</b><span class="do"></span><span class="st"></span><span class="firm"></span><span class="men"><i></i></span></span></span><kbd>${k + 1}</kbd><em class="mine" hidden></em></button>`).join('');
    root.prepend(style); battlePage().root.append(root);
    root.addEventListener('click', e => { const b = (e.target as Element | null)?.closest<HTMLElement>('[data-do]'); if (b && !b.closest('[hidden]')) hear(b.dataset.do!); });
  }
  /** One element of the panel, by a selector that stays the same for the life of the page. */
  q(s: string): HTMLElement { let e = this.at.get(s); if (!e) { e = this.root.querySelector<HTMLElement>(s)!; this.at.set(s, e); } return e; }
  all(s: string): HTMLElement[] { return [...this.root.querySelectorAll<HTMLElement>(s)]; }
  /** A mark over the field, which moves with it. */
  mark(cls: string, html: string): HTMLElement { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; this.q('.field').append(e); return e; }
}
