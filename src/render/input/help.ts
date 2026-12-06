// The controls overlay (issue #62): every control of the active profile, the hotkeys, and the
// switch between the desktop and touch profiles. Opened with ? or F1, or the ? button by the clock
// (shown on devices with a mouse). Built from the same tables the input code runs on.
import { $, $button } from '../dom';
import { MOUSE_CONTROLS } from './desktop-profile';
import { TOUCH_CONTROLS } from './default-profile';
import { HOTKEYS, type HotkeySection } from './keyboard';
import type { InputPrefs } from './prefs';

const SECTIONS: readonly HotkeySection[] = ['Orders', 'Selection', 'Camera', 'Battle'];

function rows(list: readonly (readonly [string, string])[]): HTMLTableElement {
  const t = document.createElement('table'), body = document.createElement('tbody');
  for (const [k, v] of list) {
    const tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td');
    const kbd = document.createElement('kbd'); kbd.textContent = k; a.append(kbd); b.textContent = v;
    tr.append(a, b); body.append(tr);
  }
  t.className = 'keys'; t.append(body);
  return t;
}

function heading(text: string): HTMLElement { const h = document.createElement('h2'); h.textContent = text; return h; }

export class HelpOverlay {
  private readonly ov = $('keysOv');

  constructor(private readonly prefs: InputPrefs) {
    $button('kClose').onclick = () => this.close();
    $button('kDesk').onclick = () => prefs.setProfile('desktop');
    $button('kTouch').onclick = () => prefs.setProfile('touch');
    $button('kEdge').onclick = () => prefs.setEdgeScroll(!prefs.edgeScroll);
    this.ov.addEventListener('pointerdown', e => { if (e.target === this.ov) this.close(); });
    prefs.onChange(() => { if (this.isOpen()) this.build(); });
  }

  isOpen(): boolean { return !this.ov.classList.contains('hide'); }
  open(): void { this.build(); this.ov.classList.remove('hide'); }
  close(): void { this.ov.classList.add('hide'); }
  toggle(): void { if (this.isOpen()) this.close(); else this.open(); }

  private build(): void {
    const p = this.prefs, desk = p.desktop;
    $('kDesk').classList.toggle('on', desk); $('kTouch').classList.toggle('on', !desk);
    const edge = $button('kEdge');
    edge.hidden = !desk; edge.classList.toggle('on', p.edgeScroll);
    edge.textContent = p.edgeScroll ? 'Edge scrolling: on' : 'Edge scrolling: off';
    const out: HTMLElement[] = [];
    if (desk) out.push(heading('Mouse'), rows(MOUSE_CONTROLS), heading('Touch'), rows(TOUCH_CONTROLS));
    else out.push(heading('Touch'), rows(TOUCH_CONTROLS));
    for (const s of SECTIONS) out.push(heading('Keys: ' + s.toLowerCase()), rows(HOTKEYS.filter(h => h.section === s).map(h => [h.keys, h.does] as const)));
    $('kBody').replaceChildren(...out);
  }
}
