// The controls overlay (issue #62): every control of the active profile, the hotkeys, and the
// switch between the desktop and touch profiles. Opened with ? or F1, the ? button by the clock or the one on
// the start card. Built from the same tables the input code runs on. With touch it also says what each order
// button does, because a finger cannot point at one. How a battle goes used to be on the start card (#300).
import { $, $button } from '../dom';
import { MOUSE_CONTROLS } from './desktop-profile';
import { TOUCH_CONTROLS } from './default-profile';
import { HOTKEYS, type HotkeySection } from './keyboard';
import { deviceProfile, type InputPrefs } from './prefs';
import { ELITE_RULE } from '../hud/elite-mark';
import { signTips } from '../hud/kit-marks';

const SECTIONS: readonly HotkeySection[] = ['Orders', 'Selection', 'Camera', 'Battle'];

/** How a battle goes. */
export const RULES: readonly (readonly [string, string])[] = [
  ['Morale', 'Units break when it fails: losses, flank and rear attacks, arrows, and friends fleeing nearby all count. Hit them in the flank.'],
  ['Shape', 'Wider, Deeper and the turn arrows reshape the selected units. Deep units keep refilling their front rank. Wide ones overlap and wrap the enemy\'s flank.'],
  ['Formations', 'Select two or more units for Formation, and for Group, which locks them together at the pace of the slowest.'],
  ['General', 'He rides with a mounted guard. Units within 70 m of him fight harder. If he falls, the whole army shakes. Rally brings back routing units near him, once every 50 seconds.'],
  ...signTips().split('\n').map(t => t.split('\t') as [string, string]),
  ELITE_RULE,
  ['Men, Strength', 'The bars at the top: men alive on the field, and how much fight is left in each army.'],
];
/** Every order button with its own words, without the key. */
const buttonRows = (): [string, string][] => [...document.querySelectorAll<HTMLElement>('#orders button, #oWave')].map(b => [b.dataset.name || b.textContent || '', (b.dataset.base || b.dataset.tip || '').trim()] as [string, string]).filter(([, tip]) => tip);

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
    // A phone has no mouse to choose for.
    $('kDesk').parentElement!.hidden = !desk && deviceProfile() === 'touch';
    const edge = $button('kEdge');
    edge.hidden = !desk; edge.classList.toggle('on', p.edgeScroll);
    edge.textContent = p.edgeScroll ? 'Edge scrolling: on' : 'Edge scrolling: off';
    const out: HTMLElement[] = [];
    if (desk) out.push(heading('Mouse'), rows(MOUSE_CONTROLS), heading('Touch'), rows(TOUCH_CONTROLS));
    else out.push(heading('Touch'), rows(TOUCH_CONTROLS), heading('Order buttons'), rows(buttonRows()));
    out.push(heading('How a battle goes'), rows(RULES));
    for (const s of SECTIONS) out.push(heading('Keys: ' + s.toLowerCase()), rows(HOTKEYS.filter(h => h.section === s).map(h => [h.keys, h.does] as const)));
    $('kBody').replaceChildren(...out);
  }
}
