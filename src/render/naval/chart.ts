// What is drawn over the water (#379): courses in the colors of the wind, the angle of a ram, crossings, and a sign for each squadron.
// A flat canvas over the 3D picture, so the lines stay sharp and equally wide at any distance.
import type { Scene } from '@babylonjs/core/scene';
import { FACTION_COLORS } from '../style/palettes';
import { LIVERY } from '../style/ships/livery';
import { rows, SEA, type Crossing, type Foretold, type Navy, type Point, type SeaBattle } from '../../naval';
import type { Owners } from './models';
import type { Seen } from './ships';
import { SIGN } from './signs';
import { clear, paceColor, strikeWords, SURE, type Box } from './trace';

export const MINE = '#ffe08a', THEIRS = '#ff7a5c';
export interface Drawn { readonly squad: number; readonly line: readonly Point[]; readonly told: Foretold; readonly target: number | null }
export interface Look {
  readonly battle: SeaBattle; readonly seen: readonly Seen[]; readonly picked: number | null; readonly drawn: Drawn | null;
  /** Pixels at the top that the bar covers. */ readonly top: number; /** He watches a boarding from close by. */ readonly close: boolean;
  readonly courses: ReadonlyMap<number, Foretold>; readonly crossings: readonly Crossing[];
  /** Words that rise from a place on the water, and the seconds since. */
  readonly calls: readonly { readonly x: number; readonly z: number; readonly text: string; readonly color: string; readonly ago: number }[];
}
const SIGNS = {} as Partial<Record<Navy, Path2D>>;

export class Chart {
  private readonly c: CanvasRenderingContext2D; private k = 1;
  constructor(private readonly el: HTMLCanvasElement, private readonly scene: Scene, private readonly owners: Owners) { this.c = el.getContext('2d')!; }
  resize(): void { this.k = Math.min(devicePixelRatio || 1, 2); this.el.width = Math.round(this.el.clientWidth * this.k); this.el.height = Math.round(this.el.clientHeight * this.k); }
  /** A place on the water, or over it, on the screen in CSS pixels. Null behind the camera. */
  at(x: number, z: number, y = 0): Point | null {
    const m = this.scene.getTransformMatrix().m, w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
    if (w <= 0.1) return null;
    return [((m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w + 1) / 2 * this.el.clientWidth, (1 - (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w) / 2 * this.el.clientHeight];
  }
  private path(ps: readonly Point[], close = false): boolean {
    this.c.beginPath(); let on = false;
    for (const [x, z] of ps) { const p = this.at(x, z); if (!p) { on = false; continue; } if (on) this.c.lineTo(...p); else this.c.moveTo(...p); on = true; }
    if (close) this.c.closePath();
    return on;
  }
  private ring(x: number, z: number, r: number, color: string, wide: number, dash: number[] = []): void {
    this.path(Array.from({ length: 33 }, (_, i) => [x + r * Math.cos(i * Math.PI / 16), z + r * Math.sin(i * Math.PI / 16)] as const));
    this.c.setLineDash(dash); this.c.strokeStyle = color; this.c.lineWidth = wide; this.c.stroke(); this.c.setLineDash([]);
  }
  private wide(text: string, size: number): number { this.c.font = `700 ${size}px "Alegreya Sans",system-ui,sans-serif`; return this.c.measureText(text).width; }
  private words(x: number, y: number, text: string, color = '#fff', size = 14): void {
    const c = this.c; c.font = `700 ${size}px "Alegreya Sans",system-ui,sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(12,20,28,.85)'; c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
  }
  /** The way a squadron will row, stretch by stretch in the color of its pace, with an arrow head at the end. */
  private course(f: Foretold, strong: boolean): void {
    const c = this.c, t = f.track; if (t.length < 2) return;
    c.lineCap = c.lineJoin = 'round'; c.globalAlpha = strong ? 1 : 0.6;
    if (strong && this.path(t.map(m => [m.x, m.z] as const))) { c.strokeStyle = 'rgba(12,20,28,.6)'; c.lineWidth = 8; c.stroke(); }
    for (let i = 0; i < t.length - 1;) {
      const color = paceColor(t[i]!.pace); let j = i + 1; while (j < t.length - 1 && paceColor(t[j]!.pace) === color) j++;
      this.path(t.slice(i, j + 1).map(m => [m.x, m.z] as const)); c.strokeStyle = color; c.lineWidth = strong ? 4 : 2.5; c.setLineDash(strong ? [] : [7, 7]); c.stroke(); i = j;
    }
    c.setLineDash([]);
    const end = t[t.length - 1]!, p = this.at(end.x, end.z), before = t[Math.max(0, t.length - 4)]!, q = this.at(before.x, before.z);
    // Without an arrow the way goes on: it is longer than the line looks ahead.
    if (f.ends && p && q) { const a = Math.atan2(p[1] - q[1], p[0] - q[0]), r = strong ? 13 : 9; c.beginPath(); for (const [i, d] of [0, 2.6, -2.6].entries()) { const x = p[0] + r * Math.cos(a + d), y = p[1] + r * Math.sin(a + d); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.closePath(); c.fillStyle = paceColor(end.pace); c.fill(); }
    c.globalAlpha = 1;
  }
  draw(l: Look): void {
    const c = this.c, b = l.battle, W = this.el.clientWidth;
    c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, W, this.el.clientHeight);
    if (this.path([[-SEA[0], -SEA[1]], [SEA[0], -SEA[1]], [SEA[0], SEA[1]], [-SEA[0], SEA[1]], [-SEA[0], -SEA[1]]])) { c.setLineDash([12, 10]); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.5; c.stroke(); c.setLineDash([]); }
    for (const [id, f] of l.courses) if (id !== l.drawn?.squad) this.course(f, id === l.picked);
    if (l.drawn) {
      if (this.path(l.drawn.line)) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.setLineDash([3, 6]); c.stroke(); c.setLineDash([]); }
      this.course(l.drawn.told, true);
    }
    for (const x of l.crossings) { this.ring(x.x, x.z, 26, '#ff5a3c', 3); const p = this.at(x.x, x.z); if (p) this.words(p[0], p[1] + 5, '!', '#ff8a6c', 20); }
    const flags: Box[] = [];
    for (const q of b.squads) {
      const on = b.afloat(q.id); if (!on.length) continue;
      const mine = q.side === 0, color = mine ? MINE : THEIRS, sel = q.id === l.picked, aimed = l.drawn?.target === q.id || (l.picked !== null && b.squads[l.picked]!.target === q.id);
      // A thin line from the leader to his mates: these belong together.
      // Close to a boarding, only the ships are of interest.
      if (!l.close || sel || aimed) for (const s of on.slice(1)) if (this.path([on[0]!, s].map(m => [l.seen[m.id]!.x, l.seen[m.id]!.z] as const))) { c.strokeStyle = sel || aimed ? color : `${color}66`; c.lineWidth = sel || aimed ? 2.5 : 1.5; c.stroke(); }
      if (!l.close || sel || aimed) for (const s of on) this.ring(l.seen[s.id]!.x, l.seen[s.id]!.z, s.navy === 'fin' ? 11 : 17, sel || aimed ? color : `${color}77`, sel || aimed ? 3 : 1.5, rows(s) ? [] : [5, 5]);
      const lead = l.seen[on[0]!.id]!, p = this.at(lead.x, lead.z, 17); if (!p) continue;
      const hull = on.reduce((n, s) => n + s.hull, 0) / (100 * q.ships.length), f = this.owners[q.side], { lead: a, trim } = FACTION_COLORS[f], w = 34, x = Math.round(p[0] - w / 2), y = Math.round(p[1] - 27);
      flags.push([x - 2, y - 2, x + w + 2, y + 27]);
      c.fillStyle = 'rgba(12,20,28,.8)'; c.fillRect(x - 2, y - 2, w + 4, 29); c.fillStyle = a; c.fillRect(x, y, w, 15); c.fillStyle = trim; c.fillRect(x + w - 7, y, 7, 15);
      c.save(); c.translate(x + 1.5, y + 1.5); c.fillStyle = LIVERY[f].ink; c.fill(SIGNS[q.navy] ??= new Path2D(SIGN[q.navy])); c.restore();
      c.fillStyle = '#39423a'; c.fillRect(x, y + 17, w, 4); c.fillStyle = hull > 0.6 ? '#7fd08a' : hull > 0.3 ? '#f0cf6a' : '#f07a5a'; c.fillRect(x, y + 17, w * hull, 4);
      // The breath of the rowers, in blue under the hulls.
      const fresh = on.reduce((n, s) => n + s.fresh, 0) / on.length; c.fillStyle = '#39423a'; c.fillRect(x, y + 22, w, 3); c.fillStyle = fresh > 0.3 ? '#8cc8ee' : '#c98a4a'; c.fillRect(x, y + 22, w * fresh, 3);
      c.strokeStyle = color; c.lineWidth = sel ? 3 : 1.5; c.strokeRect(x - 2, y - 2, w + 4, 29);
    }
    // The marines of both sides over every deck that is fought for.
    for (const a of b.ships) {
      const x = a.grip === null ? null : b.ships[a.grip]!, p = x && this.at(l.seen[x.id]!.x, l.seen[x.id]!.z, 8); if (!x || !p) continue;
      const me = a.side === 0 ? a : x, foe = a.side === 0 ? x : a, left = `${me.men}`, right = `${foe.men}`, half = Math.max(this.wide(left, 17), this.wide(right, 17)) + 14, y = p[1] + 34;
      c.fillStyle = 'rgba(12,20,28,.82)'; c.fillRect(p[0] - half, y - 17, half * 2, 24); c.strokeStyle = '#fff6'; c.lineWidth = 1; c.strokeRect(p[0] - half, y - 17, half * 2, 24); flags.push([p[0] - half, y - 17, p[0] + half, y + 7]);
      this.words(p[0] - half / 2, y + 1, left, MINE, 17); this.words(p[0], y + 1, ':', '#fff', 17); this.words(p[0] + half / 2, y + 1, right, THEIRS, 17);
    }
    // What a ram will do: for the line that is being drawn, and for the picked squadron shortly before it strikes.
    const told = l.drawn?.told ?? (l.picked === null ? undefined : l.courses.get(l.picked)), s = told?.strike, end = told?.track.at(-1), p = end && this.at(end.x, end.z), taken: Box[] = [];
    if (s && p && (l.drawn || s.t <= SURE) && p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < this.el.clientHeight) {
      const text = strikeWords(s), half = this.wide(text, 16) / 2 + 6, x = Math.max(half, Math.min(W - half, p[0]));
      // Over the enemy's sign, or under his ships when the bar is in the way.
      let y = p[1] - 62; while (y > l.top + 18 && flags.some(o => o[0] < x + half && x - half < o[2] && o[1] < y + 5 && y - 15 < o[3])) y -= 12;
      if (y < l.top + 18) y = Math.max(l.top + 18, p[1] + 40);
      taken.push([x - half, y - 15, x + half, y + 5]); this.words(x, y, text, (s.square > 0.7 && s.part === 'side') || (s.men && s.men[0] > s.men[1]) ? '#9be8a4' : s.part === 'bow' || (s.men && s.men[0] * 1.5 < s.men[1]) ? '#ff9c80' : '#ffe08a', 16);
    }
    // The newest first, and what finds no room is left out.
    for (const w of [...l.calls].sort((a, b) => a.ago - b.ago)) {
      const at = this.at(w.x, w.z, 14); if (!at) continue;
      const half = this.wide(w.text, 16) / 2 + 2, y = at[1] - 34 - w.ago * 14, box = clear([at[0] - half, y - 14, at[0] + half, y + 4], taken); if (!box) continue;
      taken.push(box); c.globalAlpha = Math.max(0, Math.min(1, 2.6 - w.ago)); this.words(at[0], box[3] - 4, w.text, w.color, 16); c.globalAlpha = 1;
    }
  }
}
