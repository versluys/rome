// The player's envoys on the map (#378), and those of others who wait in his cities: a sign with an olive branch where one is, which walks with him when a turn begins.
// A press opens the window with the other factions. Page elements, like the names, so that they are found from afar.
import { FACTION_NAMES, type EnvoyView, type PlaceId } from '../../shared/campaign';
import { h } from '../../ui/aar/dom';
import type { MapCamera } from '../map/camera';
import { FACTION_COLORS } from '../style/palettes';

export const ENVOY_CSS = `
#mapRoot.play .envoy{position:absolute;left:0;top:0;width:46px;height:46px;min-width:0;min-height:0;margin:-46px 0 0 -23px;padding:4px;border:0;background:none;will-change:transform}
#mapRoot.play .envoy svg{display:block;width:100%;height:100%;overflow:visible}
#mapRoot.play .envoy:is(:hover,:focus-visible) circle{stroke-width:3.4}
#mapRoot.play.facing .envoy{display:none}
#mapRoot.play .cbar button:has(.callers){white-space:nowrap}
#mapRoot.play .cbar .callers{display:inline-block;min-width:20px;margin-left:6px;padding:0 5px;border-radius:10px;background:linear-gradient(var(--light),var(--gold));color:var(--coin);text-align:center}
`;
const SIGN = (lead: string, trim: string): string => `<svg viewBox="0 0 38 46" aria-hidden="true"><path d="M19 45L13 34H25Z" fill="${trim}"/><circle cx="19" cy="19" r="16.5" fill="${lead}" stroke="${trim}" stroke-width="2.6"/>
<path d="M11 28C17 25 23 19 27 10" fill="none" stroke="#f3ead2" stroke-width="2" stroke-linecap="round"/><g fill="#f3ead2"><ellipse cx="14.5" cy="21.5" rx="2.1" ry="4.4" transform="rotate(-20 14.5 21.5)"/><ellipse cx="19" cy="16.5" rx="2.1" ry="4.4" transform="rotate(-10 19 16.5)"/><ellipse cx="23" cy="11.5" rx="1.9" ry="4" transform="rotate(5 23 11.5)"/><ellipse cx="21" cy="25" rx="2.1" ry="4.4" transform="rotate(75 21 25)"/><ellipse cx="25.5" cy="19.5" rx="2.1" ry="4.4" transform="rotate(68 25.5 19.5)"/></g></svg>`;

/** Seconds a turn's walk takes on the map. */
const WALK_S = 1.8;
/** How far over the middle of a city its name ends, px. */
const NAME_PX = 46;
type At = readonly [number, number];
interface Mark { view: EnvoyView; readonly el: HTMLButtonElement; from: At; to: At; t: number }

/** "Your envoy to Tallas: 2 turns to Payette." */
export function envoyWords(e: EnvoyView, place: (p: PlaceId) => string | undefined): string {
  if (!e.mine) return `An envoy of ${FACTION_NAMES[e.faction]} is in ${place(e.goal!) ?? 'your city'} with an offer.`;
  const to = FACTION_NAMES[e.to!], city = place(e.goal!) ?? 'the city', turns = `${e.turns} ${e.turns === 1 ? 'turn' : 'turns'}`;
  return e.home ? `Your envoy to ${to} is on the way home, ${turns} to ${city}.` : e.turns ? `Your envoy to ${to}, ${turns} to ${city}.` : `Your envoy to ${to} is in ${city} and waits for your offer.`;
}

export class EnvoyMarks {
  private readonly marks = new Map<number, Mark>();
  private on = true;
  constructor(private readonly d: { readonly root: HTMLElement; readonly camera: MapCamera; centre(hex: string): At; groundY(x: number, z: number): number; place(p: PlaceId): string | undefined; /** A city or town he knows stands in this hex. */ built(hex: string): boolean; press(): void }) {}

  sync(envoys: Iterable<EnvoyView>, still: boolean): void {
    const mine = new Map([...envoys].filter(e => e.mine || e.waits).map(e => [e.id, e]));
    for (const [id, m] of this.marks) if (!mine.has(id)) { m.el.remove(); this.marks.delete(id); }
    for (const e of mine.values()) {
      const to = this.d.centre(e.hex), text = envoyWords(e, this.d.place);
      let m = this.marks.get(e.id);
      if (!m) {
        const c = FACTION_COLORS[e.faction], el = h('button', { type: 'button', class: 'envoy', onclick: () => this.d.press() });
        el.innerHTML = SIGN(c.lead, c.trim);
        this.d.root.insertBefore(el, this.d.root.querySelector('.aover'));
        this.marks.set(e.id, m = { view: e, el, from: to, to, t: 1 });
      } else if (m.view.hex !== e.hex) { m.from = this.at(m); m.to = to; m.t = still ? 1 : 0; }
      m.view = e;
      m.el.setAttribute('aria-label', text); m.el.dataset.tip = text;
    }
  }
  private at(m: Mark): At { const k = m.t * m.t * (3 - 2 * m.t); return [m.from[0] + (m.to[0] - m.from[0]) * k, m.from[1] + (m.to[1] - m.from[1]) * k]; }
  /** True while one walks. */
  step(dt: number): boolean {
    let moving = false;
    for (const m of this.marks.values()) if (m.t < 1) { m.t = Math.min(1, m.t + dt / WALK_S); moving = true; }
    return moving;
  }
  setVisible(on: boolean): void { this.on = on; }
  update(): void {
    const seen: [number, number][] = [];
    for (const m of this.marks.values()) {
      const [x, z] = this.at(m), s = this.on ? this.d.camera.toScreen(x, this.d.groundY(x, z), z) : null;
      m.el.style.display = s ? '' : 'none';
      if (!s) continue;
      // In a city it stands over the name.
      const y = s.y - (m.t === 1 && this.d.built(m.view.hex) ? NAME_PX : 0);
      // Two in one city stand side by side.
      let left = s.x;
      while (seen.some(([a, b]) => Math.abs(a - left) < 40 && Math.abs(b - y) < 40)) left += 42;
      seen.push([left, y]);
      m.el.style.transform = `translate(${left.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
  }
  get qa(): readonly { id: number; hex: string; walking: boolean }[] { return [...this.marks.values()].map(m => ({ id: m.view.id, hex: m.view.hex, walking: m.t < 1 })); }
}
