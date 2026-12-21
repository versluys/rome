// Reference label layer (issue #162): approximate names of ranges and passes, drawn as page text
// over the canvas so it stays crisp at any zoom. Positions follow the camera; the page calls
// update() after each redraw. On by default, with a toggle in the top bar.
import { PASS_LABELS, RANGE_LABELS } from '../features';
import type { MapCamera } from '../camera';
import type { MapContext, MapLayer } from './layer';

const CSS = `
#mapRoot .mlabels{position:absolute;inset:0;pointer-events:none;overflow:hidden}
#mapRoot .mlabels>div{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform}
#mapRoot .mlabels .rng{font:italic 700 14px/1 Georgia,serif;letter-spacing:.14em;color:#f3e6c4;text-shadow:0 0 2px #1d140a,0 0 4px #1d140a,0 1px 6px rgba(0,0,0,.7);opacity:.92}
#mapRoot .mlabels .pass{font:600 12px/1 system-ui,sans-serif;color:#fff6dc;text-shadow:0 0 3px #000,0 0 5px rgba(0,0,0,.8)}
#mapRoot .mlabels .pass::before{content:"";display:inline-block;width:6px;height:6px;margin:0 4px 1px 0;border-radius:50%;background:#ffcf5a;border:1px solid #2a1d0c;vertical-align:middle}
#mapRoot .mlabels .pass.dot{color:transparent;text-shadow:none}
#mapRoot .mlabels .pass.cor::before{border-radius:1px;background:#8fd0ff}
#mapRoot .mlabels .note{position:absolute;left:50%;top:auto;bottom:10px;transform:translateX(-50%);font:12px system-ui,sans-serif;color:rgba(255,246,220,.75);text-shadow:0 0 3px #000}
@media (max-height:500px){
  #mapRoot .mlabels .rng{font-size:11px;letter-spacing:.08em}
  #mapRoot .mlabels .pass{font-size:10px}
  #mapRoot .mlabels .note{display:none}
}
`;

interface Placed { el: HTMLDivElement; x: number; y: number; z: number; minor: boolean; pass: boolean; w: number; h: number }

export class LabelLayer implements MapLayer {
  private readonly root: HTMLDivElement;
  private readonly items: Placed[] = [];
  private visible = true;

  constructor(ctx: MapContext, parent: HTMLElement, private readonly camera: MapCamera) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.root = document.createElement('div');
    this.root.className = 'mlabels';
    this.root.setAttribute('aria-hidden', 'true');
    const add = (name: string, lat: number, lon: number, cls: string, minor: boolean, pass: boolean) => {
      const el = document.createElement('div');
      el.className = cls;
      el.textContent = name;
      this.root.appendChild(el);
      const [x, z] = ctx.toWorld(lon, lat);
      this.items.push({ el, x, y: ctx.groundY(x, z), z, minor, pass, w: 0, h: 0 });
    };
    // Placement priority on crowding: passes, then main ranges, then minor ranges.
    for (const p of PASS_LABELS) add(p.name, p.at[0], p.at[1], p.corridor ? 'pass cor' : 'pass', false, true);
    for (const r of RANGE_LABELS) if (!r.minor) add(r.name, r.at[0], r.at[1], 'rng', false, false);
    for (const r of RANGE_LABELS) if (r.minor) add(r.name, r.at[0], r.at[1], 'rng', true, false);
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = 'Range and pass names are approximate reference labels';
    this.root.appendChild(note);
    // Below the page's panels, above the canvas.
    parent.insertBefore(this.root, parent.querySelector('#mapCanvas')!.nextSibling);
  }

  /** Reposition every label for the current camera. */
  update(): void {
    if (!this.visible) return;
    const w = this.root.clientWidth, h = this.root.clientHeight;
    // Minor ranges only once zoomed in to about a third of the whole-map view.
    const showMinor = this.camera.dist < this.camera.maxDist * 0.45;
    // Sizes change only with fonts and the phone media query, so measure once while all are shown.
    if (!this.items[0]!.w) {
      for (const it of this.items) { it.el.style.display = ''; it.el.classList.remove('dot'); }
      for (const it of this.items) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
    }
    // Greedy declutter: a label that would overlap one already placed loses its name (a pass keeps
    // its dot) until the camera moves in far enough to separate them.
    const boxes: [number, number, number, number][] = [];
    const hits = (b: [number, number, number, number]) => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    for (const it of this.items) {
      const s = it.minor && !showMinor ? null : this.camera.toScreen(it.x, it.y, it.z);
      if (!s || s.x < -100 || s.x > w + 100 || s.y < -20 || s.y > h + 20) { it.el.style.display = 'none'; continue; }
      // Ranges centre on their point; a pass's dot sits on its point.
      const left = it.pass ? s.x - 4 : s.x - it.w / 2, top = it.pass ? s.y - 6 : s.y - it.h / 2;
      const box: [number, number, number, number] = [left, top, left + it.w, top + it.h];
      const crowded = hits(box);
      if (crowded && !it.pass) { it.el.style.display = 'none'; continue; }
      it.el.style.display = '';
      it.el.classList.toggle('dot', crowded);
      boxes.push(crowded ? [left, top, left + 10, top + it.h] : box);
      it.el.style.transform = `translate(${left}px,${top}px)`;
    }
  }

  setVisible(on: boolean): void { this.visible = on; this.root.hidden = !on; if (on) this.update(); }
  get isVisible(): boolean { return this.visible; }
  dispose(): void { this.root.remove(); }
}
