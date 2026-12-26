// Lines and shapes on the ground for the orders of the grand battle (#369). Plain geometry in metres (x east, z north).
export type P = readonly [number, number];
export const len = (a: P, b: P): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Points every `step` metres along a smooth line through `ps`, first and last point included. */
export function smooth(ps: readonly P[], step = 2.5): P[] {
  const n = ps.length; if (n < 2) return [...ps];
  const g = (i: number): P => ps[Math.max(0, Math.min(n - 1, i))]!, raw: P[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    for (let k = 0; k < 16; k++) {
      const t = k / 16, q = (j: 0 | 1): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      raw.push([q(0), q(1)]);
    }
  }
  raw.push(ps[n - 1]!);
  return even(raw, step);
}
/** The same line with a point every `step` metres. */
export function even(raw: readonly P[], step: number): P[] {
  const out: P[] = [raw[0]!]; let left = step;
  for (let i = 1; i < raw.length; i++) {
    let a = raw[i - 1]!, d = len(a, raw[i]!); const b = raw[i]!;
    while (d >= left && d > 0) { const t = left / d; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); d = len(a, b); left = step; }
    left -= d;
  }
  const last = raw[raw.length - 1]!; if (len(out[out.length - 1]!, last) > step * 0.2) out.push(last);
  return out;
}

const cross = (o: P, a: P, b: P): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function convex(pts: readonly P[]): P[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: readonly P[]): P[] => { const o: P[] = []; for (const p of l) { while (o.length > 1 && cross(o[o.length - 2]!, o[o.length - 1]!, p) <= 0) o.pop(); o.push(p); } return o.slice(0, -1); };
  return s.length < 3 ? s : [...half(s), ...half([...s].reverse())];
}
/** The line round all these points, `pad` metres outside them, with round corners. Counterclockwise. */
export function hull(pts: readonly P[], pad: number): P[] {
  return convex(convex(pts).flatMap(p => Array.from({ length: 12 }, (_, k): P => [p[0] + pad * Math.cos(k * Math.PI / 6), p[1] + pad * Math.sin(k * Math.PI / 6)])));
}
/** Without those that stand far off by themselves, so that one unit chasing a mile away does not stretch the army's outline. */
export function together<T extends { readonly x: number; readonly z: number }>(list: readonly T[]): T[] {
  if (list.length < 4) return [...list]; const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!, x = mid(list.map(p => p.x)), z = mid(list.map(p => p.z)), far = list.map(p => Math.hypot(p.x - x, p.z - z)), lim = Math.max(90, 2.4 * mid([...far]));
  return list.filter((_, i) => far[i]! <= lim);
}
/** Is (x, z) inside a convex shape that runs counterclockwise? */
export function inside(h: readonly P[], x: number, z: number): boolean {
  return h.length > 2 && h.every((a, i) => cross(a, h[(i + 1) % h.length]!, [x, z]) >= 0);
}
/** Round the shape and back to its first point, a point about every `step` metres. */
export const around = (h: readonly P[], step: number): P[] => even([...h, h[0]!], step);

/** Where the line x + z = v crosses a convex shape, or null. */
export function chord(h: readonly P[], v: number): [P, P] | null {
  const hit: P[] = [];
  h.forEach((a, i) => { const b = h[(i + 1) % h.length]!, fa = a[0] + a[1] - v, fb = b[0] + b[1] - v; if (fa * fb < 0) { const t = fa / (fa - fb); hit.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
  return hit.length === 2 ? [hit[0]!, hit[1]!] : null;
}
/** A path without its beginning inside `h`, so that an arrow starts at the edge of the army and not under it. */
export function leave(path: readonly P[], h: readonly P[]): P[] {
  const l = even(path, 4); let i = 0; while (i < l.length - 2 && inside(h, l[i]![0], l[i]![1])) i++;
  return l.length - i > 3 ? l.slice(i) : l;
}
/** How far the points reach to the left, to the right, ahead and behind of (x, z) looking along `a`. */
export function reach(pts: readonly P[], x: number, z: number, a: number): { left: number; right: number; ahead: number; behind: number } {
  const s = Math.sin(a), c = Math.cos(a); let left = 0, right = 0, ahead = 0, behind = 0;
  for (const p of pts) { const dx = p[0] - x, dz = p[1] - z, r = dx * c - dz * s, f = dx * s + dz * c; right = Math.max(right, r); left = Math.max(left, -r); ahead = Math.max(ahead, f); behind = Math.max(behind, -f); }
  return { left, right, ahead, behind };
}
/** Where a look from (ox, oy, oz) along (dx, dy, dz) meets the ground, or null for the sky. */
export function strike(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, H: (x: number, z: number) => number, far = 3000): P | null {
  const under = (t: number): boolean => o.y + d.y * t < H(o.x + d.x * t, o.z + d.z * t);
  let a = 0, step = 4; if (under(0)) return null;
  for (let b = step; b < far; b += step) { if (under(b)) { for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; } return [o.x + d.x * a, o.z + d.z * a]; } a = b; step = Math.max(4, b * 0.03); }
  return null;
}
