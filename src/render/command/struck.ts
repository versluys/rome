// Sees when an army is struck in its side (#369) and makes the player feel it: the ground breaks open where it happened
// (blow.ts), the picture jolts, and a line over the place says who broke into whom and how many units run from it.
// The Sim decides all of it. This reads `struck` and the time of the blow on each unit, and only finds the spot to draw at.
import type { Scene } from '@babylonjs/core/scene';
import type { CommandView } from '../../shared/battle';
import type { BattleStateView, UnitView } from '../sim-view';
import { Blows } from './blow';
import { meet, type Rect } from './frame';
import { button, flip, write, type Panel } from './panel';
import type { Block } from './strips';
import { blowWords, runWords, type Names } from './words';

/** Seconds of real time the line stays, and stays longer after the last unit ran. */
const STAY = 6, MORE = 3;
/** Seconds of battle time a blow may be old when it is first seen: later it is no news. */
const FRESH = 3;

type P = readonly [number, number];
/** Where they were hit, and the way it goes in: between the nearest two units of the one and the other, toward the middle of those who were hit. */
export function placeOf(hit: readonly P[], by: readonly P[], middle: P): { at: P; dir: number } | null {
  if (!hit.length) return null; let best = Infinity, a = hit[0]!, b: P | null = null;
  for (const p of hit) for (const q of by) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < best) { best = d; a = p; b = q; } }
  const x = b ? (a[0] + b[0]) / 2 : a[0], z = b ? (a[1] + b[1]) / 2 : a[1], from = b ?? a; let dx = middle[0] - from[0], dz = middle[1] - from[1]; if (Math.hypot(dx, dz) < 1) { dx = a[0] - from[0]; dz = a[1] - from[1]; }
  return { at: [x, z], dir: Math.atan2(dx, dz) };
}

interface Line { readonly side: 0 | 1; readonly army: number; readonly by: number | null; readonly x: number; readonly z: number; readonly stood: readonly number[]; runs: number; t: number; until: number; el: HTMLElement; off: number; aside: number }
export interface StruckDeps { readonly scene: Scene; readonly H: (x: number, z: number) => number; readonly me: 0 | 1; readonly names: Names; readonly panel: Panel; readonly canvas: HTMLCanvasElement; block(u: UnitView): Block | null; project(x: number, y: number, z: number): [number, number] | null }

export class Struck {
  private readonly blows: Blows; private last = new Map<string, number>(); private round = new Map<string, number>(); private lines: Line[] = []; private t = 0; private jolt = 0;
  constructor(private readonly d: StruckDeps) { this.blows = new Blows(d.scene, d.H); }

  clear(): void { this.blows.clear(); this.last.clear(); this.round.clear(); for (const l of this.lines) l.el.remove(); this.lines = []; this.word?.el.remove(); this.word = null; this.shake(false); }
  private shake(on: boolean, own = false): void { const { canvas, panel } = this.d, p = panel.q('.punch'); for (const e of [canvas, p]) e.classList.remove('gbBlow', 'own'); if (!on) return; void p.offsetWidth; canvas.classList.add('gbBlow'); p.classList.add('gbBlow'); flip(p, 'own', own); this.jolt = 1; }

  /** `dt`: real seconds. `running`: the battle goes on. `boxes`: what the line must not cover. `roof`: the lower edge of the bar at the top. */
  frame(S: BattleStateView, dt: number, running: boolean, radius: number, boxes: readonly Rect[], roof: number, phone: boolean): void {
    this.t += dt; if (this.jolt > 0 && (this.jolt -= dt) <= 0) this.shake(false);
    for (const side of [0, 1] as const) S.commands?.[side].forEach((c, k) => {
      const id = `${side}${k}`; let at = -1; if (c.struck > 0) for (const i of c.units) at = Math.max(at, S.units[i]!.struckT ?? -1);
      const had = this.last.get(id) ?? -1; if (at > had) { this.last.set(id, at); if (S.t - at < FRESH) this.hit(S, side, k, c, at, phone); }
    });
    // Whom each army is going round, as it was before the blow: from then on its order is an attack.
    for (const side of [0, 1] as const) S.commands?.[side].forEach((c, k) => { const id = `${side}${k}`; if (c.order.kind === 'round') this.round.set(id, c.order.foe); else if (c.order.kind !== 'attack') this.round.delete(id); });
    this.blows.frame(running ? dt : 0, radius); this.place(S, boxes, roof, phone);
  }

  /** Where its lines stand on the screen. */ rects: readonly Rect[] = [];
  private word: { el: HTMLElement; until: number; y: number } | null = null;
  /** One line for the whole field, in the middle below the bar at the top. */
  say(good: boolean, head: string, text: string): void { this.word?.el.remove(); const el = this.d.panel.mark(`blow verdict ${good ? 'ours' : 'theirs'}`, '<div><b></b><span></span></div>'); el.querySelector('b')!.textContent = head; el.querySelector('span')!.textContent = text; this.word = { el, until: this.t + STAY + 2, y: 0 }; }

  private hit(S: BattleStateView, side: 0 | 1, k: number, c: CommandView, at: number, phone: boolean): void {
    const { d } = this, other = side ? 0 : 1, them = S.commands![other], us = c.units.map(i => S.units[i]!), hurt = us.filter(u => u.struckT === at && u.n > 0), mid = (u: UnitView): P => { const b = d.block(u); return b ? [b.x, b.z] : [u.mx, u.mz]; };
    const told = [...(S.reports ?? [])].reverse().find(r => r.kind === 'struck' && r.side === side && r.army === k && r.t >= at - 1)?.other, near = (a: CommandView): number => Math.min(...a.units.map(i => S.units[i]!).filter(u => u.state === 'ready' && u.T.cls === 'inf').map(u => { const p = mid(u); return Math.min(...hurt.map(h => { const q = mid(h); return Math.hypot(p[0] - q[0], p[1] - q[1]); })); }));
    let by: number | null = told ?? null; if (by === null) for (const own of [true, false]) { let best = Infinity; them.forEach((a, i) => { if (own && this.round.get(`${other}${i}`) !== k) return; const n = near(a); if (n < best) { best = n; by = i; } }); if (by !== null) break; }
    const foot = by === null ? [] : them[by]!.units.map(i => S.units[i]!).filter(u => u.state === 'ready' && u.T.cls === 'inf').map(mid), p = placeOf(hurt.filter(u => u.T.cls === 'inf').map(mid), foot, [c.x, c.z]) ?? placeOf(hurt.map(mid), foot, [c.x, c.z]); if (!p) return;
    if (by !== null) this.round.delete(`${other}${by}`);
    this.blows.strike(p.at[0], p.at[1], p.dir, () => { let left = 0; const now = S.commands![side][k]; if (now) for (const u of hurt) if (u.struckT === at) left = Math.max(left, 1 - (S.t - at) / 60); return left; });
    const mine = side !== d.me, el = d.panel.mark(`blow ${mine ? 'ours' : 'theirs'}`, '<div><b></b><span></span></div>'), name = blowWords(by, k, mine, d.names, phone);
    el.querySelector('b')!.textContent = name; for (const l of this.lines) if (l.army === k && l.side === side) l.until = 0;
    this.lines.push({ side, army: k, by, x: p.at[0], z: p.at[1], stood: us.filter(u => u.state === 'ready').map(u => u.id), runs: 0, t: this.t, until: this.t + STAY, el, off: phone ? -58 : -96, aside: 0 });
    const s = d.project(p.at[0], d.H(p.at[0], p.at[1]), p.at[1]); if (s && s[0] > 0 && s[0] < d.canvas.clientWidth && s[1] > 0 && s[1] < d.canvas.clientHeight) this.shake(true, !mine);
  }

  private place(S: BattleStateView, boxes: readonly Rect[], roof: number, phone: boolean): void {
    const v = this.word; if (v) { flip(v.el, 'past', this.t > v.until); if (this.t > v.until + 0.5 || S.over) { v.el.remove(); this.word = null; } else {
        // As high as it can stand without lying over a standard or over what the generals say.
        const e = v.el.firstElementChild as HTMLElement, w = e.offsetWidth / 2, h = e.offsetHeight / 2, x = this.d.canvas.clientWidth / 2, end = this.d.canvas.clientHeight - (phone ? 84 : 200) - h, free = (y: number): boolean => !boxes.some(b => meet(b, { l: x - w, r: x + w, t: y - h - 4, b: y + h + 4 }));
        if (!v.y || !free(v.y)) { let y = roof + h; while (y < end && !free(y)) y += 8; v.y = y < end ? y : roof + h; } v.el.style.transform = `translate(${x}px,${v.y}px)`; } }
    const W = this.d.canvas.clientWidth, Hh = this.d.canvas.clientHeight, floor = Hh - (phone ? 80 : 134), placed: Rect[] = [];
    this.lines = this.lines.filter(l => {
      const runs = l.stood.reduce((n, i) => n + (S.units[i]!.state === 'ready' ? 0 : 1), 0); if (runs > l.runs) { l.runs = runs; l.until = Math.max(l.until, Math.min(l.t + 16, this.t + MORE)); }
      if (this.t > l.until + 0.5 || S.over) { l.el.remove(); return false; } flip(l.el, 'past', this.t > l.until);
      const p = this.d.project(l.x, this.d.H(l.x, l.z), l.z), out = !p || p[0] < 0 || p[0] > W || p[1] < roof || p[1] > floor, box = l.el.firstElementChild as HTMLElement, text = runWords(l.runs, l.side === this.d.me);
      write(box.lastElementChild!, out ? button(`see:${l.x.toFixed(0)}:${l.z.toFixed(0)}`, text || 'Look', { sign: 'to', label: 'Go there' }) : text); flip(l.el, 'out', out);
      const w = box.offsetWidth / 2, h = box.offsetHeight / 2, x0 = p ? p[0] : W / 2, y0 = p ? p[1] : Hh / 2, into = (v: number): number => Math.max(w + 8, Math.min(W - w - 8, v)), at = (x: number, y: number): Rect => ({ l: x - w, r: x + w, t: y - h, b: y + h }), spot: Rect = { l: x0 - 60, r: x0 + 60, t: y0 - 26, b: y0 + 26 };
      const clear = (x: number, y: number): boolean => y - h >= roof && y + h <= floor && ![...boxes, ...placed].some(b => meet(b, at(x, y)));
      // Over the place, or as near to that as nothing lies under it. It stays where it is for as long as it can.
      if (!clear(into(x0 + l.aside), y0 + l.off)) { let d = Infinity, to: [number, number] = [l.aside, l.off]; for (let i = -9; i <= 9; i++) for (let o = -300; o <= 240; o += 10) { const x = into(x0 + i * 40), e = Math.hypot(i * 28, o - (phone ? -58 : -96)) + (o > 0 ? 30 : 0) + (!out && meet(spot, at(x, y0 + o)) ? 90 : 0); if (e < d && clear(x, y0 + o)) { d = e; to = [i * 40, o]; } } [l.aside, l.off] = to; }
      const x = into(x0 + l.aside), y = Math.max(roof + h, Math.min(floor - h, y0 + l.off)); l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; placed.push(at(x, y)); return true;
    });
    this.rects = placed;
  }
}
