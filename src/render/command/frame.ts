// The view from high up that has every army in it as large as fits, with its standard clear of the panels (#369), and where
// a cry for help may stand without lying over a standard. Arithmetic only.
import { highView, seenAt } from '../camera/high-view';
import type { View } from '../camera/over-land';

/** A rectangle of the screen in pixels, edges. */
export interface Rect { readonly l: number; readonly t: number; readonly r: number; readonly b: number }
type Point = readonly [x: number, y: number, z: number];
/** An army: the outline of its men, and the point its standard stands on, `w` by `h` pixels and `up` above that point. */
export interface Stood { readonly shape: readonly Point[]; readonly at: Point; readonly w: number; readonly h: number; readonly up: number }
/** The screen, with the pixels the panels take: all of the top down to `roof`, the cards at the bottom, a little at each side. */
export interface Room { readonly w: number; readonly h: number; readonly tan: number; readonly roof: number; readonly bottom: number; readonly side: number }

/** Standards one above the other where they would lie over each other: the nearest first. Returns the middle of each, and how far it stands above its point. Where the bar at the top leaves no room above, it steps aside. */
export function stack(list: readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly up: number }[], roof: number): { x: number; y: number; up: number }[] {
  const done: { x: number; y: number; w: number; h: number }[] = [];
  return list.map(({ x, y, w, h, up }) => {
    const b = { x, y: 0, w, h };
    for (let n = 0; n < 8; n++) { b.y = y - up - h / 2; const hit = done.find(p => Math.abs(b.x - p.x) < (w + p.w) / 2 + 3 && Math.abs(b.y - p.y) < (h + p.h) / 2 + 3); if (!hit) break; up = y - (hit.y - hit.h / 2 - 4); }
    if (up > 0 && b.y - h / 2 < roof) {
      up -= roof - (b.y - h / 2); b.y = roof + h / 2; const at = (q: number) => done.find(p => Math.abs(q - p.x) < (w + p.w) / 2 + 3 && Math.abs(b.y - p.y) < (h + p.h) / 2 + 3);
      for (let d = 4; d <= 200 && at(b.x); d += 4) for (const s of [1, -1]) if (!at(x + s * d)) { b.x = x + s * d; break; }
    }
    done.push(b); return { x: b.x, y: b.y, up };
  });
}
export const grown = (r: Rect, by: number): Rect => ({ l: r.l - by, t: r.t - by, r: r.r + by, b: r.b + by });
/** How large the ground looks in a view: the share of the screen a field would take. */
export const size = (v: Pick<View, 'radius' | 'beta'>): number => Math.cos(v.beta) / v.radius ** 2 * 1e6;
export const meet = (a: Rect, b: Rect): boolean => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** The standards as they would stand in this view. */
export function standards(v: View, ground: number, armies: readonly Stood[], o: Room): Rect[] {
  const at = armies.map(a => { const [x, y] = seenAt(v, ground, a.at, o); return { x: o.w / 2 + x, y: o.h / 2 - y, w: a.w, h: a.h, up: a.up }; }).sort((a, b) => b.y - a.y);
  return stack(at, -1e4).map((s, i) => { const a = at[i]!; return { l: a.x - a.w / 2, r: a.x + a.w / 2, t: s.y - a.h / 2, b: s.y + a.h / 2 }; });
}

/** The part of the screen the men of an army take. */
export function shadow(v: View, ground: number, shape: readonly Point[], o: Room): Rect {
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity; for (const p of shape) { const [x, y] = seenAt(v, ground, p, o); l = Math.min(l, o.w / 2 + x); r = Math.max(r, o.w / 2 + x); t = Math.min(t, o.h / 2 - y); b = Math.max(b, o.h / 2 - y); }
  return { l, r, t, b };
}

/** Tilts it may take, from the flattest to the steepest. */
const TILTS = [1.06, 0.98, 0.9, 0.82];
/** The view in which the armies are largest while no standard lies under the roof or under one of `blocks`. */
export function bestView(armies: readonly Stood[], alpha: number, H: (x: number, z: number) => number, o: Room, most: number, blocks: readonly Rect[], tilts: readonly number[] = TILTS): View {
  const all = armies.flatMap(a => [...a.shape, a.at]); let best: View | null = null, score = -Infinity;
  for (const beta of tilts) for (const way of blocks.length ? ['down', 'aside'] as const : ['down'] as const) {
    // Try, see how far the standards reach under a panel, and give them that much more room, until nothing is covered.
    let top = o.roof, left = 0, right = 0, v!: View, over = 0, even = 0;
    for (let n = 0; n < 12; n++) {
      v = highView(all, alpha, beta, H, { ...o, top, left, right }, most); let down = 0, l = 0, r = 0, high = Infinity, clear = o.roof; const y = H(v.x, v.z) + 1;
      for (const s of standards(v, y, armies, o)) {
        high = Math.min(high, s.t); down = Math.max(down, o.roof - s.t);
        for (const b of blocks) if (meet(s, b)) { if (way === 'down') { down = Math.max(down, b.b - s.t); clear = Math.max(clear, b.b); } else if (b.l + b.r < o.w) l = Math.max(l, b.r - s.l); else r = Math.max(r, s.r - b.l); }
      }
      over = Math.max(down, l, r);
      if (over > 1) { if (down > 0) top = Math.min(o.h - o.bottom - 40, top + down + 1); if (l > 0) left += l + 1; if (r > 0) right += r + 1; continue; }
      // Room to spare: the armies and their standards together stand in the middle of it.
      let low = -Infinity, wide = 0; for (const p of all) { const [px, py] = seenAt(v, y, p, o); low = Math.max(low, o.h / 2 - py); wide = Math.max(wide, Math.abs(px) - o.w / 2); }
      over = Math.max(over, wide, low - (o.h - o.bottom) - 20); // as far out as it goes, and still one of them is not in it
      const spare = (o.h - o.bottom - low) - (high - clear); if (spare < 6 || even++ > 2) break; top = Math.min(o.h - o.bottom - 40, top + spare * 0.9);
    }
    // A view that still covers a standard only when there is no other.
    const s = size(v) - (over > 3 ? 1e3 + over : 0); if (!best || s > score) { score = s; best = v; }
  }
  return best!;
}

/** Which of the places a panel fits best: the one that covers least of what matters. Earlier places win a draw. */
export function clearest(places: readonly Rect[], standards: readonly { readonly box: Rect; readonly weight: number }[]): number {
  let best = 0, least = Infinity;
  places.forEach((p, i) => { const c = standards.reduce((s, q) => s + (meet(p, q.box) ? q.weight : 0), 0); if (c < least) { least = c; best = i; } });
  return best;
}
