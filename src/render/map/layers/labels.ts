// Label layer (issues #162, #189): regional capitals, landmark summits with their heights, and
// approximate names of ranges and passes, drawn as page text over the canvas so it stays crisp at
// any zoom. Positions follow the camera; the page calls
// update() after each redraw. On by default, with a toggle in the top bar.
import { PASS_LABELS, RANGE_LABELS } from '../features';
import type { CapitalRecord, PeakRecord } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import { FACTION_COLORS } from './regions';
import type { MapContext, MapLayer } from './layer';

const CSS = `
#mapRoot .mlabels{position:absolute;inset:0;pointer-events:none;overflow:hidden;isolation:isolate}
#mapRoot .mlabels>.dot{z-index:-1}
#mapRoot .mlabels>div{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform}
#mapRoot .mlabels .rng{font:italic 700 14px/1 Georgia,serif;letter-spacing:.14em;color:#f3e6c4;text-shadow:0 0 2px #1d140a,0 0 4px #1d140a,0 1px 6px rgba(0,0,0,.7);opacity:.92}
#mapRoot .mlabels .pass{font:600 12px/1 system-ui,sans-serif;color:#fff6dc;text-shadow:0 0 3px #000,0 0 5px rgba(0,0,0,.8)}
#mapRoot .mlabels .pass::before{content:"";display:inline-block;width:6px;height:6px;margin:0 4px 1px 0;border-radius:50%;background:#ffcf5a;border:1px solid #2a1d0c;vertical-align:middle}
#mapRoot .mlabels .pass.dot{color:transparent;text-shadow:none}
#mapRoot .mlabels .pass.cor::before{border-radius:1px;background:#8fd0ff}
#mapRoot .mlabels .cap{font:700 14px/1 "Cinzel",Georgia,serif;color:#fffaf0;text-shadow:0 0 2px #000,0 0 4px #000,0 1px 6px rgba(0,0,0,.9)}
#mapRoot .mlabels .cap::before{content:"";display:inline-block;width:10px;height:10px;margin:0 6px 1px 0;border-radius:2px;background:var(--fc);border:2px solid #1b1209;box-shadow:0 0 0 1px #f3e6c4;vertical-align:middle}
#mapRoot .mlabels .cap.seat{font-size:17px;color:#ffe9b0}
#mapRoot .mlabels .cap.seat::before{width:14px;height:14px;border-radius:50%;box-shadow:0 0 0 2px #ffcf5a,0 0 8px 2px rgba(255,207,90,.6)}
#mapRoot .mlabels .cap.cand{font-style:italic;font-weight:500;color:#e6dcc6}
#mapRoot .mlabels .cap.cand::before{background:transparent;border:2px dashed #f3e6c4;box-shadow:none;border-radius:50%}
#mapRoot .mlabels .peak{font:700 13px/1.1 system-ui,sans-serif;color:#fff;text-align:center;text-shadow:0 0 2px #0b1a2a,0 0 4px #0b1a2a,0 1px 6px rgba(0,0,0,.9)}
#mapRoot .mlabels .peak small{display:block;font:600 11px/1.1 system-ui,sans-serif;color:#d5e6f2}
#mapRoot .mlabels .peak::after{content:"";display:block;width:0;height:0;margin:2px auto 0;border:6px solid transparent;border-top:0;border-bottom:10px solid #fff;filter:drop-shadow(0 0 1px #0b1a2a) drop-shadow(0 0 1px #0b1a2a)}
#mapRoot .mlabels .peak.t2{font-size:12px;font-weight:600}
#mapRoot .mlabels .peak.t2::after{border-width:0 4px 7px;border-bottom-color:#d5e6f2}
#mapRoot .mlabels .cap.dot,#mapRoot .mlabels .peak.dot,#mapRoot .mlabels .peak.dot small{color:transparent;text-shadow:none}
#mapRoot .mlabels .note{position:absolute;left:50%;top:auto;bottom:10px;transform:translateX(-50%);font:12px system-ui,sans-serif;color:rgba(255,246,220,.75);text-shadow:0 0 3px #000}
@media (max-height:500px){
  #mapRoot .mlabels .rng{font-size:11px;letter-spacing:.08em}
  #mapRoot .mlabels .pass{font-size:10px}
  #mapRoot .mlabels .cap{font-size:11px}
  #mapRoot .mlabels .cap::before{width:7px;height:7px;margin-right:4px}
  #mapRoot .mlabels .cap.seat{font-size:13px}
  #mapRoot .mlabels .cap.seat::before{width:9px;height:9px}
  #mapRoot .mlabels .peak{font-size:10px}
  #mapRoot .mlabels .peak small{font-size:9px}
  #mapRoot .mlabels .note{display:none}
}
`;

type Kind = 'cap' | 'peak' | 'pass' | 'range';
interface Placed { el: HTMLDivElement; x: number; y: number; z: number; minor: boolean; kind: Kind; w: number; h: number }

export class LabelLayer implements MapLayer {
  private readonly root: HTMLDivElement;
  private items: Placed[] = [];
  private visible = true;
  private capitals = true;

  constructor(private readonly ctx: MapContext, parent: HTMLElement, private readonly camera: MapCamera, peaks: readonly PeakRecord[], capitals: readonly CapitalRecord[], candidates: readonly CapitalRecord[]) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.root = document.createElement('div');
    this.root.className = 'mlabels';
    this.root.setAttribute('aria-hidden', 'true');
    const at = (lat: number, lon: number) => ctx.toWorld(lon, lat);
    const km = (xy: [number, number]): [number, number] => [xy[0] / 1000, xy[1] / 1000];
    const peak = (p: PeakRecord) => {
      const el = this.add(p.name, km(p.xy), p.tier === 1 ? 'peak' : 'peak t2', 'peak', p.tier === 2);
      const ft = document.createElement('small');
      ft.textContent = `${p.elevFt.toLocaleString('en-US')} ft`;
      el.appendChild(ft);
    };
    const capital = (c: CapitalRecord) => { this.add(c.name, km(c.xy), c.seat ? 'cap seat' : 'cap', 'cap', false).style.setProperty('--fc', FACTION_COLORS[c.faction]); };
    // Placement priority on crowding: faction capitals, the main summits, capitals, passes, main ranges, then the minor ones.
    for (const c of capitals) if (c.seat) capital(c);
    for (const p of peaks) if (p.tier === 1) peak(p);
    for (const c of capitals) if (!c.seat) capital(c);
    for (const p of PASS_LABELS) this.add(p.name, at(...p.at), p.corridor ? 'pass cor' : 'pass', 'pass', false);
    for (const c of candidates) this.add(`${c.name}?`, km(c.xy), 'cap cand', 'cap', false);
    for (const r of RANGE_LABELS) if (!r.minor) this.add(r.name, at(...r.at), 'rng', 'range', false);
    for (const p of peaks) if (p.tier === 2) peak(p);
    for (const r of RANGE_LABELS) if (r.minor) this.add(r.name, at(...r.at), 'rng', 'range', true);
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = `Range and pass names are approximate.${candidates.length ? ' Dashed circles are suggested extra capitals.' : ''}`;
    this.root.appendChild(note);
    // Below the page's panels, above the canvas.
    parent.insertBefore(this.root, parent.querySelector('#mapCanvas')!.nextSibling);
  }

  private add(name: string, [x, z]: [number, number], cls: string, kind: Kind, minor: boolean): HTMLDivElement {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = name;
    this.root.appendChild(el);
    this.items.push({ el, x, y: this.ctx.groundY(x, z), z, minor, kind, w: 0, h: 0 });
    return el;
  }

  /** Reposition every label for the current camera. */
  update(): void {
    if (this.root.hidden) return;
    const w = this.root.clientWidth, h = this.root.clientHeight;
    // Minor ranges and summits only once zoomed in to about a third of the whole-map view.
    const showMinor = this.camera.dist < this.camera.maxDist * 0.45;
    // Sizes change only with fonts and the phone media query, so measure once while all are shown.
    if (!this.items[0]!.w) {
      for (const it of this.items) { it.el.style.display = ''; it.el.classList.remove('dot'); }
      for (const it of this.items) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
    }
    // Greedy declutter: a label that would overlap one already placed loses its name (a capital,
    // summit or pass keeps its marker) until the camera moves in far enough to separate them.
    const boxes: [number, number, number, number][] = [];
    const hits = (b: [number, number, number, number]) => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    for (const it of this.items) {
      const on = it.kind === 'cap' ? this.capitals : this.visible;
      const s = !on || (it.minor && !showMinor) ? null : this.camera.toScreen(it.x, it.y, it.z);
      if (!s || s.x < -100 || s.x > w + 100 || s.y < -20 || s.y > h + 40) { it.el.style.display = 'none'; continue; }
      // Ranges centre on their point, a summit's label stands on it, and a pass's or capital's marker sits on it.
      const marker = it.kind === 'cap' ? 7 : 4;
      const left = it.kind === 'pass' || it.kind === 'cap' ? s.x - marker : s.x - it.w / 2;
      const top = it.kind === 'peak' ? s.y - it.h : it.kind === 'range' ? s.y - it.h / 2 : s.y - it.h / 2;
      const box: [number, number, number, number] = [left, top, left + it.w, top + it.h];
      const crowded = hits(box);
      if (crowded && it.kind === 'range') { it.el.style.display = 'none'; continue; }
      it.el.style.display = '';
      it.el.classList.toggle('dot', crowded);
      boxes.push(!crowded ? box : it.kind === 'peak' ? [s.x - 6, s.y - 12, s.x + 6, s.y] : [left, top, left + 2 * marker + 2, top + it.h]);
      it.el.style.transform = `translate(${left}px,${top}px)`;
    }
  }

  private refresh(): void { this.root.hidden = !this.visible && !this.capitals; this.update(); }
  /** Summits, ranges and passes. */
  setVisible(on: boolean): void { this.visible = on; this.refresh(); }
  /** Regional capitals (off for hex sizes that have no regions, or with the Regions button). */
  setCapitals(on: boolean): void { this.capitals = on; this.refresh(); }
  dispose(): void { this.root.remove(); }
}
