// The standards over the armies, and the targets that take their place while an army is picked (#369). They lie over the
// canvas and never take a press themselves: index.ts asks what is under the finger (`hit`), so a drag may start on one.
import type { CommandView } from '../../shared/battle';
import type { Mark } from './aim';
import { stack, type Rect } from './frame';
import { cloth, esc, flip, pip, sign, write, type Panel, type Sign } from './panel';

/** One army as it is to be drawn. */
export interface Flown {
  readonly c: CommandView; readonly foe: boolean; readonly k: number;
  /** A point on the ground in its middle, on the screen, or null when it is behind the eye. */ readonly at: readonly [number, number] | null;
  /** How it is doing: '' | 'hot' | 'bad'. */ readonly mood: string; readonly sign: Sign; /** What is left of a blow into its side, 1 to 0. */ readonly shock: number;
  /** It has been picked. */ readonly pick: boolean;
  /** What a tap on it means now, or null at rest. */ readonly means: readonly [Sign, string] | null;
  /** Its sides as the picked army sees them, on the screen, when he can be sent round it. */ readonly hands: { readonly left: readonly [number, number]; readonly right: readonly [number, number]; /** Only an open way is offered. */ readonly open: { readonly left: boolean; readonly right: boolean }; /** Another holds him in a fight: a blow into his side would shake him. */ readonly ripe: boolean } | null;
  readonly hidden: boolean;
}
interface Box { x: number; y: number; w: number; h: number; mark: Mark }
interface Std { el: HTMLElement; box: HTMLElement; tag: HTMLElement; bal: HTMLElement; shock: HTMLElement; w: number; h: number; left: HTMLElement; right: HTMLElement }

const rect = (b: Box): Rect => ({ l: b.x - b.w / 2, r: b.x + b.w / 2, t: b.y - b.h / 2, b: b.y + b.h / 2 });
const over = (a: Box, b: Box, gap = 3): boolean => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;
/** Moves the two ways round an enemy army off its name, one to each side of it: from where its flanks are, but never over the name. */
export function beside(name: { x: number; w: number }, a: number, b: number, w: number): [number, number] {
  const off = (name.w + w) / 2 + 4, flip_ = a > b, lo = Math.min(Math.min(a, b), name.x - off), hi = Math.max(Math.max(a, b), name.x + off);
  return flip_ ? [hi, lo] : [lo, hi];
}

/** On a phone a standard hangs lower over its army, pixels: that leaves more ground free for a thumb. */
export const LIFT = 16;

export class Labels {
  private readonly std = new Map<string, Std>(); private readonly here: HTMLElement; private boxes: Box[] = [];
  /** The mark under the pointer, or the one he has just tapped. */ lit: Mark | null = null;
  constructor(private readonly panel: Panel) { this.here = panel.mark('here', '<div class="tgt"></div>'); this.here.hidden = true; }

  private of(f: Flown): Std {
    const id = (f.foe ? 'f' : 'o') + f.k; let s = this.std.get(id);
    if (!s) {
      const side = f.foe ? 1 : 0, el = this.panel.mark('std ' + (f.foe ? 'foe' : 'own'), `<div>${cloth(this.panel.me === 0 ? side : side ? 0 : 1, !f.foe)}<div class="t"></div><span class="shock" hidden><i></i></span><span class="bal" hidden><i class="f0"></i><i class="f1"></i><s></s></span><span class="pole"></span></div>`);
      const q = (c: string): HTMLElement => el.querySelector<HTMLElement>(c)!, hand = (h: 'left' | 'right'): HTMLElement => { const e = this.panel.mark('hand tgt', `${sign(h)}<span>${h === 'left' ? 'Left' : 'Right'}</span>`); e.hidden = true; return e; };
      s = { el, box: el.firstElementChild as HTMLElement, tag: q('.t'), bal: q('.bal'), shock: q('.shock'), w: 100, h: 100, left: hand('left'), right: hand('right') }; this.std.set(id, s);
    }
    return s;
  }

  /** Words and looks, a few times a second. */
  dress(list: readonly Flown[]): void {
    for (const f of list) {
      const s = this.of(f), fight = f.mood && f.c.foe !== null && !f.foe && !f.means;
      flip(s.el, 'pick', f.pick); flip(s.el, 'bad', f.mood === 'bad' && !f.means); flip(s.el, 'gone', f.c.state === 'broken'); const met = f.mood === 'hot' || f.mood === 'bad'; if (s.el.classList.contains('met') !== met) { flip(s.el, 'met', met); s.w = 0; }
      if (write(s.tag, f.means ? `<div class="tgt${f.foe ? '' : ' own'}">${sign(f.means[0])}<span>${esc(f.means[1])}</span></div>` : `<div class="tag">${sign(f.sign)}${esc(f.c.general)}${f.c.set ? pip('set') : ''}${f.c.backed ? pip('backed') : ''}</div>`)) s.w = 0;
      const hit = f.shock > 0; flip(s.el, 'hit', hit); if (s.shock.hidden !== (!hit || !!f.means)) { s.shock.hidden = !hit || !!f.means; s.w = 0; } if (hit) (s.shock.firstElementChild as HTMLElement).style.width = Math.round(f.shock * 100) + '%';
      flip(s.left, 'ripe', !!f.hands?.ripe); flip(s.right, 'ripe', !!f.hands?.ripe);
      if (s.bal.hidden !== !fight) { s.bal.hidden = !fight; s.w = 0; }
      if (fight) (s.bal.firstElementChild as HTMLElement).style.width = Math.round(f.c.balance * 100) + '%';
    }
  }
  /** Where everything is, every frame. `ground`: what a tap on the ground under the pointer would mean, and where it is. */
  place(list: readonly Flown[], phone: boolean, W: number, roof: number, ground: { readonly x: number; readonly y: number; readonly says: readonly [Sign, string] } | null): void {
    const placed: Box[] = [], hw = phone ? 44 : 92, hh = phone ? 44 : 46; this.boxes = [];
    const sorted = [...list].sort((a, b) => (b.at?.[1] ?? 0) - (a.at?.[1] ?? 0)), sides: { x: number; y: number; lim: number; dir: 1 | -1; el: HTMLElement; mark: Mark }[] = [], flying: { f: Flown; s: Std; pole: HTMLElement; mark: Mark; x: number; y: number; w: number; h: number; up: number }[] = [];
    for (const f of sorted) {
      const s = this.of(f), on = !!f.at && !f.hidden && f.at[0] > -40 && f.at[0] < W + 40 && f.at[1] > -20;
      if (s.el.hidden !== !on) { s.el.hidden = !on; if (on) s.w = 0; }
      if (!on) { s.left.hidden = s.right.hidden = true; continue; }
      const pole = s.box.lastElementChild as HTMLElement;
      if (!s.w) { s.w = s.box.offsetWidth; s.h = s.box.offsetHeight - pole.offsetHeight; }
      const [x, y] = f.at!, mark: Mark = { on: f.foe ? 'foe' : 'own', army: f.k }, rise = phone ? f.pick && f.means ? -22 : LIFT : 40; // on a phone the ground before the army he picked stays free for his next tap
      flying.push({ f, s, pole, mark, x, y, w: s.w, h: s.h, up: rise });
    }
    const stood = stack(flying, roof);
    for (const [i, { f, s, pole, mark, y }] of flying.entries()) {
      const { up, x } = stood[i]!, b: Box = { x, y: stood[i]!.y, w: s.w, h: s.h, mark };
      const z = String(Math.round(y)); if (s.el.style.zIndex !== z) s.el.style.zIndex = z;
      s.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; const px = Math.max(0, Math.round(up)) + 'px'; s.box.style.bottom = up < 0 ? up + 'px' : '0'; if (pole.style.height !== px) pole.style.height = px;
      placed.push(b); this.boxes.push(b);
      flip(s.tag.firstElementChild as HTMLElement, 'on', !!f.means && !!this.lit && this.lit.on === mark.on && 'army' in this.lit && this.lit.army === f.k);
      const hands = f.hands; s.left.hidden = !hands?.open.left; s.right.hidden = !hands?.open.right; if (!hands) continue;
      const [lx, rx] = beside({ x, w: s.w }, hands.left[0], hands.right[0], hw), ty = b.y + b.h / 2 - 23;
      for (const [h, hx, hy] of [['left', lx, hands.left[1]], ['right', rx, hands.right[1]]] as const) {
        if (!hands.open[h]) continue; const dir = hx < x ? -1 : 1, joined = x + dir * ((s.w + hw) / 2 + 4), t = Math.min(1, Math.abs(hx - joined) / 60);
        sides.push({ x: hx, y: ty + (hy - 12 - ty) * t, lim: joined, dir, el: s[h], mark: { on: 'round', army: f.k, hand: h } });
      }
    }
    sides.sort((a, b) => a.x - b.x);
    for (let i = 0; i + 1 < sides.length; i++) for (let j = i + 1; j < sides.length; j++) { // two that touch give way, each toward its own army
      const a = sides[i]!, b = sides[j]!, o = hw + 5 - (b.x - a.x); if (o <= 0 || Math.abs(a.y - b.y) >= hh + 4) continue;
      const ra = a.dir > 0 ? Math.max(0, a.x - a.lim) : 0, rb = b.dir < 0 ? Math.max(0, b.lim - b.x) : 0, ga = Math.min(ra, Math.max(o / 2, o - rb)), gb = Math.min(rb, o - ga); a.x -= ga; b.x += gb;
      if (ga + gb < o - 1) { const low = a.y > b.y ? a : b; low.y = (low === a ? b : a).y + hh + 5; }
    }
    for (const s of sides) {
      const b: Box = { x: s.x, y: s.y, w: hw, h: hh, mark: s.mark }; b.y = Math.max(roof + hh / 2, b.y);
      // The nearest place where it lies over nothing else.
      if (placed.some(p => over(b, p, 2))) { const { x, y } = b; let best = Infinity, to: [number, number] = [x, y]; for (let i = -13; i <= 13; i++) for (let j = -13; j <= 13; j++) { const d = Math.hypot(i, j); if (d >= best || y + j * 9 - hh / 2 < roof) continue; b.x = x + i * 9; b.y = y + j * 9; if (!placed.some(p => over(b, p, 2))) { best = d; to = [b.x, b.y]; } } [b.x, b.y] = to; }
      s.el.style.zIndex = '2000'; s.el.hidden = b.x < 0 || b.x > W; if (s.el.hidden) continue;
      s.el.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`; placed.push(b); this.boxes.push(b);
      const l = this.lit; flip(s.el, 'on', !!l && l.on === 'round' && s.mark.on === 'round' && l.army === s.mark.army && l.hand === s.mark.hand);
    }
    if (this.here.hidden !== !ground) this.here.hidden = !ground;
    if (ground) { this.here.style.transform = `translate(${ground.x}px,${ground.y}px)`; write(this.here.firstElementChild!, `${sign(ground.says[0])}<span>${esc(ground.says[1])}</span>`); }
  }

  /** The standards as they stand on the screen now, and the ways round an enemy while they are offered. */
  get stood(): { readonly on: 'own' | 'foe'; readonly army: number; readonly box: Rect }[] { return this.boxes.flatMap(b => b.mark.on === 'own' || b.mark.on === 'foe' ? [{ on: b.mark.on, army: b.mark.army, box: rect(b) }] : b.mark.on === 'round' ? [{ on: 'foe' as const, army: b.mark.army, box: rect(b) }] : []); }

  /** Everything of theirs on the screen, also the ways round. */
  get all(): Rect[] { return this.boxes.map(rect); }

  /** The target or the standard at a point of the screen. A finger may miss it by a few pixels. */
  hit(x: number, y: number, miss = 3): Mark | null {
    let best: Mark | null = null, bd = Infinity;
    for (const b of this.boxes) if (Math.abs(x - b.x) <= b.w / 2 + miss && Math.abs(y - b.y) <= b.h / 2 + miss) { const d = (b.mark.on === 'round' ? 0 : 1) + Math.hypot(x - b.x, y - b.y) / 1000; if (d < bd) { bd = d; best = b.mark; } }
    return best;
  }
}
