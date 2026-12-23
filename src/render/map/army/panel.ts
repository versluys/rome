// The army's page furniture (#219): name tags and turn flags over the map, the march panel at the
// bottom middle, and the turn box with the End turn button at the bottom right.
import type { MapCamera } from '../camera';

const CSS = `
#mapRoot .atag{position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;will-change:transform;font:600 13px/1 "Cinzel",Georgia,serif;color:#fff7e2;padding:4px 8px 4px 7px;border-radius:3px;background:rgba(24,16,8,.78);border:1px solid rgba(255,224,150,.45);border-left:5px solid var(--fc)}
#mapRoot .atag.sel{border-color:#ffd970;border-left-color:var(--fc);box-shadow:0 0 8px rgba(255,217,112,.5)}
#mapRoot .atag i{display:block;height:3px;margin-top:4px;background:rgba(255,255,255,.22)}
#mapRoot .atag i b{display:block;height:100%;background:#ffd970}
#mapRoot .tflag{position:absolute;left:0;top:0;pointer-events:none;width:30px;height:30px;will-change:transform}
#mapRoot .tflag svg{display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))}
#mapRoot .mturn{position:absolute;right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));padding:6px 6px 6px 12px;display:flex;align-items:center;gap:12px}
#mapRoot .mturn div{font:700 15px/1.15 "Cinzel",serif;color:var(--bronze2);min-width:62px}
#mapRoot .mturn small{display:block;font:12px/1.2 system-ui,sans-serif;color:var(--mute)}
#mapRoot .mturn button{min-height:44px;padding:0 14px;font-weight:700}
#mapRoot .mmarch{position:absolute;left:50%;bottom:max(34px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(470px,calc(100% - 560px));min-width:330px;padding:9px 12px}
#mapRoot .mmarch .mwords{display:flex;gap:12px;align-items:center}
#mapRoot .mmarch .txt{flex:1;min-width:0}
#mapRoot .mmarch h2{font:700 15px/1.2 "Cinzel",serif;color:var(--bronze2);margin:0}
#mapRoot .mmarch h2 span{font:12px system-ui,sans-serif;color:var(--mute);margin-left:8px;white-space:nowrap}
#mapRoot .mmarch p{margin:3px 0 0;font-size:13px;line-height:1.3}
#mapRoot .mmarch p.dim{color:var(--mute);font-size:12px}
#mapRoot .mmarch p.no{color:#ffb08a;font-weight:600}
#mapRoot .mmarch .btns{display:flex;flex-direction:column;gap:6px}
#mapRoot .mmarch button{min-height:40px;min-width:78px}
#mapRoot .mhint{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 66px)}
@media (max-height:500px){
  #mapRoot .atag{font-size:10px;padding:3px 5px}
  #mapRoot .atag i{margin-top:2px;height:2px}
  #mapRoot .mturn{gap:8px;padding:4px 4px 4px 9px}
  #mapRoot .mturn div{font-size:13px;min-width:50px}
  #mapRoot .mturn small{font-size:11px}
  #mapRoot .mturn button{min-height:44px;padding:0 10px}
  #mapRoot .mmarch{left:max(8px,env(safe-area-inset-left));right:calc(max(8px,env(safe-area-inset-right)) + 168px);bottom:max(8px,env(safe-area-inset-bottom));transform:none;width:auto;max-width:520px;min-width:0;padding:6px 9px}
  #mapRoot .mmarch .mwords{gap:8px}
  #mapRoot .mmarch h2{font-size:14px}
  #mapRoot .mmarch p{font-size:12px;margin-top:2px}
  #mapRoot .mmarch p.dim{font-size:11px}
  #mapRoot .mmarch button{min-height:40px;min-width:70px}
  #mapRoot .mcounts{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 58px)}
  #mapRoot.army .minfo{display:none}
}
#mapRoot.army .mlabels .note{display:none}
`;

/** Room between two stacked tags, CSS px: side by side, and one over the other. */
const TAG_GAP = 5, TAG_ROW = 1;

export interface PanelState {
  name: string;
  /** March left this turn. Missing for an army that is not the player's. */ left?: number; allowance?: number;
  /** Beside the name, small. */ note?: string;
  /** First line, plain lines, small print. */
  title?: string; lines: string[]; small?: string; blocked?: boolean;
  march?: string; stop?: boolean;
  /** Under the rest: a campaign army's unit cards, as HTML (src/render/campaign/roster.ts). */
  roster?: string;
}

export interface Tag { x: number; y: number; z: number; /** What is left of its march. Missing for an army whose march is not the player's to know. */ left?: number; selected: boolean; /** Over its banner, this many px above its feet, and not under them: an army that runs, so that the one behind it stays in the open. */ above?: number }

export class ArmyPanel {
  private readonly box: HTMLDivElement;
  private readonly turnBox: HTMLDivElement;
  private readonly over: HTMLDivElement;
  private readonly tags = new Map<string, HTMLDivElement>();
  private flags: { el: HTMLDivElement; at: [number, number, number] }[] = [];
  private readonly main: HTMLDivElement;
  private readonly foot: HTMLDivElement;
  private shownHtml = ''; private shownFoot = '';
  /** Tag sizes, measured once after each change of name. */
  private readonly sizes = new Map<string, { w: number; h: number }>();
  /** Tags that would cover each other stand one under the other (a campaign, where enemies are neighbours). */
  stack = false;
  onMarch: () => void = () => {};
  onStop: () => void = () => {};
  onClose: () => void = () => {};
  onEndTurn: () => void = () => {};

  constructor(private readonly root: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = CSS;
    root.append(style);
    const div = (cls: string) => { const d = document.createElement('div'); d.className = cls; return d; };
    this.over = div('aover'); this.over.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
    root.insertBefore(this.over, root.querySelector('.mbar'));
    this.box = div('mmarch panel'); this.box.hidden = true;
    this.main = div('mwords'); this.foot = div('mfoot'); this.foot.hidden = true;
    this.box.append(this.main, this.foot);
    this.turnBox = div('mturn panel');
    this.turnBox.innerHTML = '<div></div><button aria-label="End turn">End turn</button>';
    root.append(this.box, this.turnBox);
    this.turnBox.querySelector('button')!.addEventListener('click', () => this.onEndTurn());
    this.box.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (b) ({ march: this.onMarch, stop: this.onStop, close: this.onClose } as Record<string, () => void>)[b.dataset.do!]?.();
    });
  }

  setTurn(season: string, note: string): void { this.turnBox.firstElementChild!.innerHTML = `${season}<small>${note}</small>`; }
  /** What the button at the bottom right does now: end the turn, or skip the march on show. */
  setButton(label: string): void { const b = this.turnBox.querySelector('button')!; b.textContent = label; b.setAttribute('aria-label', label); }
  /** The turn box, while the player may end the turn. */
  showTurn(on: boolean): void { this.turnBox.style.display = on ? '' : 'none'; }

  /** The march panel, or null to hide it. */
  show(s: PanelState | null): void {
    this.root.classList.toggle('army', !!s);
    this.box.hidden = !s;
    if (!s) return;
    const esc = (t: string) => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
    const html = `<div class="txt"><h2>${esc(s.title ?? s.name)}<span>${esc([s.title ? s.name : '', s.note ?? '', s.left === undefined ? '' : `${s.left.toFixed(1)} of ${s.allowance} movement`].filter(Boolean).join(', '))}</span></h2>${s.lines.map(l => `<p${s.blocked ? ' class="no"' : ''}>${esc(l)}</p>`).join('')}${s.small ? `<p class="dim">${esc(s.small)}</p>` : ''}</div>`
      + `<div class="btns">${s.march ? `<button data-do="march" class="on">${esc(s.march)}</button>` : ''}${s.stop ? '<button data-do="stop">Stop</button>' : ''}${!s.stop && !s.march ? '<button data-do="close">Done</button>' : ''}</div>`;
    if (html !== this.shownHtml) { this.main.innerHTML = html; this.shownHtml = html; }
    // Apart from the words, so that the cards keep their place and how far they are scrolled.
    const foot = s.roster ?? '';
    if (foot !== this.shownFoot) { this.foot.innerHTML = foot; this.shownFoot = foot; }
    this.foot.hidden = !foot;
    this.box.classList.toggle('cards', !!foot);
  }

  /** Where the panel begins on the screen, px from the top, or null when it is hidden or `x` is beside it. */
  topAt(x: number): number | null { const b = this.box; if (b.hidden) return null; const r = b.getBoundingClientRect(), o = this.root.getBoundingClientRect(); return x < r.left - o.left - 40 || x > r.right - o.left + 40 ? null : r.top - o.top; }

  /** One tag for each army, by faction on the open map and by id in a campaign. */
  addTag(code: string, name: string, color: string): void {
    this.dropTag(code);
    const el = document.createElement('div');
    el.className = 'atag'; el.style.setProperty('--fc', color);
    el.innerHTML = `<span></span><i><b></b></i>`; el.firstChild!.textContent = name;
    this.over.appendChild(el);
    this.tags.set(code, el);
  }

  dropTag(code: string): void { this.tags.get(code)?.remove(); this.tags.delete(code); this.sizes.delete(code); }
  nameTag(code: string, name: string): void { const s = this.tags.get(code)?.firstChild; if (s && s.textContent !== name) { s.textContent = name; this.sizes.delete(code); } }

  /** Flags where each turn ends; the last is the goal. */
  setFlags(at: { p: [number, number, number]; goal: boolean }[]): void {
    for (const f of this.flags) f.el.remove();
    this.flags = at.map(({ p, goal }, i) => {
      const el = document.createElement('div');
      el.className = 'tflag';
      const c = goal ? '#ffd23c' : '#f3ead2';
      el.innerHTML = `<svg width="30" height="30" viewBox="0 0 30 30"><path d="M4 29V2" stroke="#1d120a" stroke-width="4"/><path d="M4 29V2" stroke="#e9d8b0" stroke-width="2"/><path d="M5 3h21l-5 6.5 5 6.5H5z" fill="${c}" stroke="#1d120a" stroke-width="1.5"/><text x="12.5" y="14" font-family="system-ui,sans-serif" font-size="12" font-weight="800" text-anchor="middle" fill="#1d120a">${i + 1}</text></svg>`;
      this.over.appendChild(el);
      return { el, at: p };
    });
  }

  /** Put the tags and flags in place for the camera. */
  update(camera: MapCamera, tags: ReadonlyMap<string, Tag>, allowance: number, visible: boolean): void {
    this.over.hidden = !visible;
    this.turnBox.hidden = !visible;
    if (!visible) return;
    const put = (el: HTMLElement, x: number, y: number, z: number, dx: string, dy: string) => {
      const s = camera.toScreen(x, y, z);
      el.style.display = s ? '' : 'none';
      if (s) el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(${dx},${dy})`;
    };
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const sizeOf = (code: string, el: HTMLElement) => { let z = this.sizes.get(code); if (!z) { z = { w: el.offsetWidth, h: el.offsetHeight }; if (z.w) this.sizes.set(code, z); } return z; };
    // The picked one first: it keeps its place.
    for (const [code, t] of this.stack ? [...tags].sort((a, b) => Number(b[1].selected) - Number(a[1].selected)) : tags) {
      const el = this.tags.get(code);
      if (!el) continue;
      let down = t.above === undefined ? 10 : -t.above - sizeOf(code, el).h - 4;
      if (this.stack) {
        const s = camera.toScreen(t.x, t.y, t.z);
        if (s) { const { w, h } = sizeOf(code, el), hit = (p: (typeof placed)[number]) => Math.abs(p.x - s.x) < (p.w + w) / 2 + TAG_GAP && s.y + down < p.y + p.h + TAG_ROW && p.y < s.y + down + h + TAG_ROW; while (placed.some(hit)) down += 4; placed.push({ x: s.x, y: s.y + down, w, h }); }
      }
      el.classList.toggle('sel', t.selected);
      const bar = el.querySelector('i') as HTMLElement;
      if (bar.hidden !== (t.left === undefined)) { bar.hidden = !bar.hidden; this.sizes.delete(code); }
      if (t.left !== undefined) (bar.firstChild as HTMLElement).style.width = `${Math.round((100 * t.left) / allowance)}%`;
      put(el, t.x, t.y, t.z, '-50%', `${down}px`);
    }
    for (const f of this.flags) put(f.el, ...f.at, '-4px', '-29px');
  }
}
