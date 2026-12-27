// A piece of wall that comes down, and the heap it leaves (#373). First it leans and cracks, then it falls into the blocks it
// was made of, and they lie on a heap that men climb: `heapHeight` is what they stand on. Worked out from the time since it fell.
import type { Wall } from '../../shared/battle';
import { shade, Shape, hash, type Col, type V } from './shape';
import { after, loosePose, turnAbout, type Loose, type Pose, type Quat } from './tumble';

type HeightFn = (x: number, z: number) => number;
/** The wall as scene/wall-shape.ts draws it: half its thickness, the walk on it, parapet and teeth. */
const THICK = 1, WALK = 4.6, PARAPET = 0.7, TOOTH = 0.7;
const STONE: Col = [0.66, 0.58, 0.45], FOOT: Col = [0.5, 0.43, 0.33], INNER: Col = [0.56, 0.5, 0.41], PALE: Col = [0.74, 0.68, 0.56], EARTH: Col = [0.44, 0.36, 0.26];
/** The heap reaches this far to each side of the wall's line, and is this high in the middle (metres). Men climb 4 m to each side at half pace (docs/sim-spec.md). */
const DEEP = 5.4, HIGH = 1.3;
/** Seconds after the fall over which the heap grows. */
const GROWS = [0.45, 1.7] as const;

/** A piece of wall with the way it runs and the way out of the city. */
export interface Span { readonly x: number; readonly z: number; readonly half: number; readonly ux: number; readonly uz: number; readonly nx: number; readonly nz: number }
export function spanOf(p: Wall, inside: { readonly x: number; readonly z: number }): Span {
  const w = Math.hypot(p.x2 - p.x1, p.z2 - p.z1) || 1, ux = (p.x2 - p.x1) / w, uz = (p.z2 - p.z1) / w, x = (p.x1 + p.x2) / 2, z = (p.z1 + p.z2) / 2, out = (inside.x - x) * -uz + (inside.z - z) * ux > 0 ? -1 : 1;
  return { x, z, half: w / 2, ux, uz, nx: -uz * out, nz: ux * out };
}

/** The heap's height over the ground when it lies still: `u` along the wall from its middle, `v` across it. Higher at the broken ends, and uneven. */
export function heapShape(s: Span, u: number, v: number): number {
  const a = Math.abs(u) / s.half, k = 1 - (v / DEEP) ** 2; if (k <= 0 || a >= 1.12) return 0;
  const ends = 0.8 + 0.75 * Math.max(0, a - 0.55) ** 1.4 * 2, close = Math.min(1, (1.12 - a) / 0.12), bumps = 1 + 0.12 * Math.sin(u * 1.9 + 1) + 0.1 * Math.sin(v * 2.3 + u * 0.7);
  return HIGH * k ** 1.25 * ends * close * bumps;
}
export function heapHeight(s: Span, x: number, z: number, since: number): number {
  const k = Math.max(0, Math.min(1, (since - GROWS[0]) / (GROWS[1] - GROWS[0]))); if (!k) return 0;
  const dx = x - s.x, dz = z - s.z, u = dx * s.ux + dz * s.uz, v = dx * s.nx + dz * s.nz;
  return Math.abs(v) > DEEP || Math.abs(u) > s.half * 1.12 ? 0 : heapShape(s, u, v) * k * k * (3 - 2 * k);
}

export interface Stone extends Loose { readonly w: number; readonly h: number; readonly d: number; readonly col: Col; /** In the wall before it falls: `u` along it and the height. Null for small stones that were inside it. */ readonly in: { readonly u: number; readonly v: number; readonly up: number } | null }

/** What the piece falls into. */
export function stonesOf(s: Span, H: HeightFn, small = 80): Stone[] {
  const out: Stone[] = [], yaw = turnAbout(0, 1, 0, Math.atan2(-s.uz, s.ux)), cols = 8, wide = (2 * s.half) / cols; let n = 0;
  const at = (u: number, v: number): [number, number] => [s.x + s.ux * u + s.nx * v, s.z + s.uz * u + s.nz * v];
  const add = (u: number, v: number, up: number, w: number, h: number, d: number, col: Col, inside = true): void => {
    const i = n++, r = (k: number): number => hash(i, k + 70), [x, z] = at(u, v), far = inside ? (v >= 0 ? 0.6 + 5.2 * r(1) ** 1.3 : -0.4 - 4 * r(1) ** 1.3) : (r(1) - 0.46) * 17, eu = Math.max(-s.half - 0.5, Math.min(s.half + 0.5, u + (r(2) - 0.5) * 3.4)), [ex, ez] = at(eu, far), big = Math.max(w, h);
    out.push({
      x, y: H(x, z) + up, z, q: yaw, w, h, d, col: shade(col, 0.86 + 0.26 * r(3)), in: inside ? { u, v, up } : null,
      ex, ey: H(ex, ez) + heapShape(s, eu, far) + (inside ? 0.1 : 0.45) * h, ez, eq: after(after(yaw, turnAbout(r(4) - 0.5, 0, r(5) - 0.5, inside ? 0.25 + 1.1 * r(6) : 3 * r(6))), turnAbout(0, 1, 0, r(7) * 3)),
      wait: 0.05 + 0.055 * Math.abs(u) + (inside ? 0.09 * Math.max(0, up - 1.5) : 0.25 * r(8)), up: inside ? 0.5 * r(9) + (up > 3 ? 0.9 * r(10) : 0) : 1.5 + 5 * r(9), turns: big > 1.3 ? 0 : Math.round(r(11) * 2), axis: [r(12) - 0.5, r(13) - 0.5, r(14) - 0.5],
    });
  };
  for (let c = 0; c < cols; c++) {
    const u = -s.half + (c + 0.5) * wide;
    for (const [lo, hi, col] of [[-0.6, 1.1, FOOT], [1.1, 2.3, STONE], [2.3, 3.45, STONE], [3.45, WALK, STONE]] as const) for (const v of [THICK / 2, -THICK / 2]) add(u, v, (lo + hi) / 2, wide - 0.02, hi - lo - 0.02, THICK - 0.01, col);
    add(u, THICK - 0.28, WALK + PARAPET / 2, wide - 0.02, PARAPET, 0.55, STONE);
    if (c % 2) add(u, THICK - 0.28, WALK + PARAPET + TOOTH / 2, 1.1, TOOTH, 0.55, STONE);
  }
  for (let i = 0; i < small; i++) { const r = (k: number): number => hash(i, k + 200), k = i % 13 === 5 ? 0.75 + 0.45 * r(1) : 0.12 + 0.4 * r(1) ** 3; add((r(2) - 0.5) * 2 * s.half, (r(3) - 0.5) * 1.2, 0.5 + 3.6 * r(4), k * (1 + 0.6 * r(5)), k, k * (1 + 0.4 * r(6)), r(7) < 0.4 ? INNER : r(7) < 0.6 ? PALE : STONE, false); }
  return out;
}

/** Where a stone is, `t` seconds after the wall fell. Below 0 the wall still stands, and `lean` (0 to 1) says how far it has sunk and leans out. */
export function stonePose(s: Span, b: Stone, t: number, lean: number): Pose & { readonly k: number } {
  if (t > 0) return { ...loosePose(b, t), k: 1 };
  if (!b.in) return { x: b.x, y: b.y, z: b.z, q: b.q, k: 0 };
  const mid = 1 - 0.55 * (Math.abs(b.in.u) / s.half) ** 2, a = 0.17 * lean * mid, sink = 0.55 * lean * mid, i = Math.round(b.in.u * 7 + b.in.up * 13 + b.in.v), crack = 0.07 * lean, out = b.in.up * Math.sin(a) + crack * (hash(i, 91) - 0.5);
  const tilt: Quat = after(b.q, turnAbout(s.ux, 0, s.uz, a * (s.ux * s.nz - s.uz * s.nx > 0 ? -1 : 1)));
  return { x: b.x + s.nx * out + s.ux * crack * (hash(i, 92) - 0.5), y: b.y - sink + crack * (hash(i, 93) - 0.5), z: b.z + s.nz * out + s.uz * crack * (hash(i, 92) - 0.5), q: after(tilt, turnAbout(0, 1, 0, crack * (hash(i, 94) - 0.5))), k: 1 };
}

/** The broken ends of the wall on both sides of the hole, a few steps lower and lower. */
export function endsShape(s: Span, H: HeightFn): Shape {
  const g = new Shape();
  for (const e of [-1, 1]) [[0.0, 0.5, 4.75], [0.5, 0.95, 3.9], [0.95, 1.45, 2.7], [1.45, 2.05, 1.5]].forEach(([a, b, up], i) => {
    for (const v of [-0.5, 0.5]) {
      const h = up! - 1.15 * hash(i, 4 + v * 2 + e), u0 = e * (s.half - a!), u1 = e * (s.half - b! - 0.3 * hash(i, 9 + e + v)), P = (u: number, d: number, y: number): V => { const x = s.x + s.ux * u + s.nx * (v + d), z = s.z + s.uz * u + s.nz * (v + d); return [x, H(x, z) + y, z]; };
      g.solid([P(u0, -0.5, -0.6), P(u1, -0.5, -0.6), P(u1, 0.5, -0.6), P(u0, 0.5, -0.6), P(u0, -0.5, h), P(u1, -0.5, h - 0.25), P(u1, 0.5, h - 0.4), P(u0, 0.5, h)], shade(hash(i * 3 + e, v + 5) < 0.55 ? PALE : INNER, 0.88 + 0.2 * hash(i, v)));
    }
  });
  return g;
}
/** The heap itself, as deep and long as `heapShape`. */
export function heapMesh(s: Span, H: HeightFn): Shape {
  const g = new Shape(), nu = 18, nv = 14, reach = s.half * 1.12;
  const P = (i: number, j: number): V => { const u = (i / nu * 2 - 1) * reach, v = (j / nv * 2 - 1) * DEEP * 1.02, k = heapShape(s, u, v), x = s.x + s.ux * u + s.nx * v, z = s.z + s.uz * u + s.nz * v; return [x, H(x, z) + k * (0.88 + 0.2 * hash(i * 31, j)) - (k ? 0 : 0.12), z]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); g.face(a, b, c, d, shade(hash(i, j * 3) < 0.45 ? EARTH : INNER, 0.8 + 0.3 * hash(i * 7, j)), [a[0], a[1] - 5, a[2]]); }
  return g;
}
