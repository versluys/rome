// The view from high up that shows every army of a grand battle at once, clear of the panels (#369). Arithmetic only.
import type { View } from './over-land';

/** A picture `w` by `h` pixels, half its height as the tangent of an angle, and the pixels the panels take at each edge: `side` at both sides, `left` and `right` more at one. */
export interface Picture { readonly w: number; readonly h: number; readonly tan: number; readonly top: number; readonly bottom: number; readonly side: number; readonly left?: number; readonly right?: number }
type Point = readonly [x: number, y: number, z: number];

/** Where a point is in the picture, in pixels from its middle (right and up), and how far off. */
export function seenAt(v: View, y: number, p: Point, o: Pick<Picture, 'h' | 'tan'>): [number, number, number] {
  const fx = -Math.cos(v.alpha), fz = -Math.sin(v.alpha), s = Math.sin(v.beta), c = Math.cos(v.beta), dx = p[0] - v.x, dz = p[2] - v.z, dy = p[1] - y;
  const f = dx * fx + dz * fz, far = Math.max(1, v.radius + f * s - dy * c), k = o.h / 2 / o.tan / far;
  return [(dx * fz - dz * fx) * k, (f * c + dy * s) * k, far];
}

/** The nearest view along `alpha` and `beta` that has all these points between the panels, at most `most` metres off. `H`: height of the ground at its middle. */
export function highView(points: readonly Point[], alpha: number, beta: number, H: (x: number, z: number) => number, o: Picture, most: number): View {
  const n = points.length || 1, v: View = { x: points.reduce((s, p) => s + p[0], 0) / n, z: points.reduce((s, p) => s + p[2], 0) / n, alpha, beta, radius: 400 };
  if (!points.length) return v;
  v.radius = 2.5 * Math.max(...points.map(p => Math.hypot(p[0] - v.x, p[2] - v.z))); // from far enough out that all of them lie before the eye
  const wide = Math.max(20, (o.w - (o.left ?? 0) - (o.right ?? 0)) / 2 - o.side), across = ((o.left ?? 0) - (o.right ?? 0)) / 2, tall = Math.max(10, (o.h - o.top - o.bottom) / 2), mid = (o.bottom - o.top) / 2, fx = -Math.cos(alpha), fz = -Math.sin(alpha);
  for (let i = 0; i < 160; i++) {
    const y = H(v.x, v.z) + 1; let l = Infinity, r = -Infinity, d = Infinity, u = -Infinity;
    for (const p of points) { const [px, py] = seenAt(v, y, p, o); l = Math.min(l, px); r = Math.max(r, px); d = Math.min(d, py); u = Math.max(u, py); }
    const m = v.radius * o.tan / (o.h / 2), right = ((l + r) / 2 - across) * m * 0.4, ahead = ((u + d) / 2 - mid) * m / Math.max(0.3, Math.cos(beta)) * 0.25;
    v.x += fz * right + fx * ahead; v.z += -fx * right + fz * ahead;
    const was = v.radius; v.radius = Math.max(60, Math.min(most, v.radius * (1 + 0.3 * (Math.max((r - l) / 2 / wide, (u - d) / 2 / tall) - 1))));
    if (Math.abs(v.radius - was) + Math.abs(right) + Math.abs(ahead) < was * 1e-4) break;
  }
  return v;
}
