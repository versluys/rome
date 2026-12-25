// The harbors the player has found, as small badges at their landings (#316): an anchor in the color of whoever holds
// it, and a gate where the harbor decides who sails through a mouth, with the mouth's name. Page elements over the map,
// like the names, so that they keep their size from afar. They are drawn under the armies' tags.
import type { MapCamera } from '../camera';
import type { MapContext } from './layer';

export interface HarborMark {
  readonly id: string; readonly hex: string; readonly x: number; readonly z: number;
  /** The holder's color. */ readonly color: string; readonly mine: boolean;
  /** Something is on the stocks. */ readonly busy?: boolean;
  /** The mouth it guards. */ readonly gate?: string;
}

const CSS = `
#mapRoot .hmarks{position:absolute;inset:0;overflow:hidden;pointer-events:none}
#mapRoot .hmark{position:absolute;left:0;top:0;display:flex;align-items:center;gap:5px;will-change:transform;white-space:nowrap}
#mapRoot .hmark svg{display:block;flex:none;width:20px;height:20px;border-radius:50%;background:#1a120c;border:2px solid var(--fc);box-shadow:0 0 0 1px #1a120c,0 1px 4px rgba(0,0,0,.6);fill:none;stroke:#fff5e0;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
#mapRoot .hmark.mine svg{width:24px;height:24px}
#mapRoot .hmark.busy svg{stroke:#ffd373}
#mapRoot .hmark.gate svg{width:26px;height:26px;border-radius:5px}
#mapRoot .hmark.on svg{box-shadow:0 0 0 1px #1a120c,0 0 0 4px #ffd970}
#mapRoot .hmark b{font:700 14px/1 "Alegreya Sans",system-ui,sans-serif;color:#fff5e0;padding:3px 6px;border-left:4px solid var(--fc);border-radius:3px;background:rgba(26,18,12,.8)}
@media (max-height:500px){#mapRoot .hmark svg{width:16px;height:16px}#mapRoot .hmark.mine svg{width:19px;height:19px}#mapRoot .hmark.gate svg{width:20px;height:20px}#mapRoot .hmark b{font-size:12px}}
`;
const ANCHOR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9V20M8 11H16M5 14C5 18 8 20 12 20C16 20 19 18 19 14"/><circle cx="12" cy="6.4" r="2.2"/></svg>';
const GATE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V8M19 20V8M3 8H7M17 8H21M5 12H19M5 16H19M9.7 12V20M14.3 12V20"/></svg>';

export class HarborMarks {
  private readonly box = document.createElement('div');
  private items: { m: HarborMark; el: HTMLElement; at: { x: number; y: number } | null; w: number }[] = [];
  private key = '';
  /** Where the badges are on the screen, for the names on the map: left, top, right, bottom. */
  boxes: [number, number, number, number][] = [];
  /** The harbor whose panel is open. */
  picked: string | null = null;
  /** The names of the mouths are read only when there is a reason to: a fleet is picked, or he is close. */
  names = false;

  constructor(root: HTMLElement, private readonly ctx: MapContext, private readonly camera: MapCamera) {
    const style = document.createElement('style');
    style.textContent = CSS;
    this.box.className = 'hmarks'; this.box.setAttribute('aria-hidden', 'true');
    root.append(style);
    root.insertBefore(this.box, root.querySelector('.aover'));
  }
  set(marks: readonly HarborMark[]): void {
    const key = JSON.stringify(marks);
    if (key === this.key) return;
    this.key = key;
    this.box.replaceChildren();
    this.items = marks.map(m => {
      const el = document.createElement('div');
      el.className = `hmark${m.mine ? ' mine' : ''}${m.busy ? ' busy' : ''}${m.gate ? ' gate' : ''}`;
      el.style.setProperty('--fc', m.color);
      el.innerHTML = m.gate ? GATE : ANCHOR;
      if (m.gate) { const b = document.createElement('b'); b.textContent = m.gate; el.append(b); }
      this.box.append(el);
      return { m, el, at: null, w: 0 };
    });
  }
  setVisible(on: boolean): void { this.box.hidden = !on; if (!on) this.boxes = []; }
  /** `over`: what figures cover on the screen. No anchor is drawn on a ship, and a mouth's gate steps aside for one, toward the sea. */
  update(over: readonly (readonly [number, number, number, number])[]): void {
    if (this.box.hidden) return;
    const w = this.box.clientWidth, h = this.box.clientHeight, small = this.ctx.small, named = this.names || this.camera.dist < this.camera.maxDist * 0.2;
    this.boxes = [];
    for (const it of this.items) {
      const { m, el } = it, s = this.camera.toScreen(m.x, this.ctx.groundY(m.x, m.z), m.z), half = (m.gate ? 13 : m.mine ? 12 : 10) * (small ? 0.8 : 1);
      let right = false;
      if (s && m.gate) {
        const hit = (x: number) => over.find(b => x + half > b[0] && x - half < b[2] && s.y + half > b[1] && s.y - half < b[3]), first = hit(s.x);
        if (first) { const west = first[0] - half - 3, east = Math.max(...over.filter(b => b[1] < s.y + half && b[3] > s.y - half && b[0] < first[2] && b[2] > first[0]).map(b => b[2])) + half + 3; right = !!hit(west) && !hit(east); s.x = right ? east : west; }
      }
      it.at = s && (m.gate || !over.some(b => s.x > b[0] && s.x < b[2] && s.y > b[1] && s.y < b[3])) && s.x > -20 && s.x < w + 20 && s.y > -20 && s.y < h + 20 ? { x: s.x, y: s.y } : null;
      el.style.display = it.at ? '' : 'none';
      if (!it.at) continue;
      el.classList.toggle('on', m.id === this.picked);
      const name = el.querySelector('b');
      if (name && name.hidden === named) { name.hidden = !named; it.w = 0; }
      if (!it.w) it.w = el.offsetWidth;
      // The name stands on the seaward side, so that it covers no town.
      const left = m.gate && named && !right;
      const from = left ? it.at.x + half - it.w : it.at.x + half, to = left ? it.at.x - half : it.at.x - half + it.w, bare = !!m.gate && named && over.some(b => from < b[2] && to > b[0] && it.at!.y + half > b[1] && it.at!.y - half < b[3]);
      if (name) name.style.visibility = bare ? 'hidden' : ''; // never half under a ship or its name
      el.style.flexDirection = left ? 'row-reverse' : '';
      el.style.transform = `translate(${(left ? it.at.x + half - it.w : it.at.x - half).toFixed(1)}px,${(it.at.y - half).toFixed(1)}px)`;
      this.boxes.push([left && !bare ? from : it.at.x - half, it.at.y - half, right && named && !bare ? to : it.at.x + half, it.at.y + half]);
    }
  }
  /** The harbor whose badge is under a point. */
  hit(px: number, py: number, touch: boolean): HarborMark | null {
    if (this.box.hidden) return null;
    let best: HarborMark | null = null, d = touch ? 24 : 15;
    for (const { m, at } of this.items) if (at) { const e = Math.hypot(at.x - px, at.y - py); if (e < d) { d = e; best = m; } }
    return best;
  }
}
