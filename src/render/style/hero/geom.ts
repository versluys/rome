// Procedural modelling kit for the hero soldiers (issue #73). Owned by the Art agent.
// Every shape is a parametric surface f(u, v) -> point. Normals come from finite differences of f,
// so closed surfaces have no seams and smooth shapes stay smooth at any resolution. UVs are in
// metres (u and v scaled by the shape's real size), so tiling textures keep one density everywhere.
// No Babylon imports here except in toMesh(), so the shapes can be counted and tested headless.

export type V3 = [number, number, number];
export type SurfFn = (u: number, v: number) => V3;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.sqrt(dot(a, a));
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Gaussian bump: 1 at the centre, falling off with the given radius. */
export const bump = (d: number, r: number): number => Math.exp(-(d * d) / (r * r));
export const TAU = Math.PI * 2;

/** A 3x4 affine transform, row-major: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]. */
export type Xf = number[];
export const IDENT: Xf = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function xfMul(a: Xf, b: Xf): Xf {
  const r: Xf = new Array(12).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[i * 4 + k]! * b[k * 4 + j]!;
      r[i * 4 + j] = s + (j === 3 ? a[i * 4 + 3]! : 0);
    }
  }
  return r;
}
export const translate = (x: number, y: number, z: number): Xf => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const scale3 = (x: number, y: number, z: number): Xf => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export const rotX = (a: number): Xf => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; };
export const rotY = (a: number): Xf => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; };
export const rotZ = (a: number): Xf => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
/** Compose transforms left to right in application order: chain(a, b) applies a first, then b. */
export const chain = (...xs: Xf[]): Xf => xs.reduce((acc, x) => xfMul(x, acc), IDENT);
export const apply = (m: Xf, p: V3): V3 => [
  m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2] + m[3]!,
  m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2] + m[7]!,
  m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2] + m[11]!,
];
const applyDir = (m: Xf, p: V3): V3 => [m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2], m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2], m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2]];
/** Basis transform: columns are the local x, y, z axes, then the origin. */
export const basis = (x: V3, y: V3, z: V3, o: V3): Xf => [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];

/** Geometry buffer for one material on one bone. */
export class Geo {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  /** Per-vertex color, multiplied into the albedo: baked cavity shading and tints. */
  col: number[] = [];
  idx: number[] = [];
  get tris(): number { return this.idx.length / 3; }
  get verts(): number { return this.pos.length / 3; }
  /** Append another buffer through a transform (normals use the inverse-transpose for non-uniform scale). */
  append(g: Geo, m: Xf = IDENT): this {
    const base = this.verts;
    // inverse-transpose of the 3x3 part, for normals
    const a = m[0]!, b = m[1]!, c = m[2]!, d = m[4]!, e = m[5]!, f = m[6]!, gg = m[8]!, h = m[9]!, i = m[10]!;
    const A = e * i - f * h, B = -(d * i - f * gg), C = d * h - e * gg, D = -(b * i - c * h), E = a * i - c * gg, F = -(a * h - b * gg), G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
    const it: Xf = [A, B, C, 0, D, E, F, 0, G, H, I, 0];
    for (let k = 0; k < g.pos.length; k += 3) {
      const p = apply(m, [g.pos[k]!, g.pos[k + 1]!, g.pos[k + 2]!]);
      const n = norm(applyDir(it, [g.nrm[k]!, g.nrm[k + 1]!, g.nrm[k + 2]!]));
      this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]);
    }
    for (const x of g.uv) this.uv.push(x);
    for (const x of g.col) this.col.push(x);
    for (const k of g.idx) this.idx.push(k + base);
    return this;
  }
}

export interface SurfOpts {
  /** Surface wraps around in u (tubes, lathes); normals then use periodic differences. */
  closedU?: boolean;
  /** Real size in metres along u and v, for UVs. */
  size?: [number, number];
  /** Flip the facing (normals and winding). */
  flip?: boolean;
  /** UV offset, so repeated parts do not show the same texture patch. */
  uvOff?: [number, number];
  /** Vertex color (linear multiplier of the albedo) at (u, v, point). Default white. */
  col?: (u: number, v: number, p: V3) => number | V3;
  /** Remap of the u and v parameters before f is called, for denser sampling where detail is. */
  warpU?: (u: number) => number;
  warpV?: (v: number) => number;
  /**
   * Orientation: normals face away from this point. Closed-in-u surfaces default to their own centroid,
   * so a parameterisation that happens to be left-handed cannot come out inside-out. `false` turns it off.
   */
  inside?: V3 | false;
  /** Custom UVs (planar decals), replacing the metre-scaled parameter UVs. */
  uvFn?: (u: number, v: number, p: V3) => [number, number];
}

/** Add a parametric surface with nu x nv quads. u and v run 0..1. */
export function surface(g: Geo, nu: number, nv: number, f: SurfFn, o: SurfOpts = {}): Geo {
  const base = g.verts, su = o.size?.[0] ?? 1, sv = o.size?.[1] ?? 1, ou = o.uvOff?.[0] ?? 0, ov = o.uvOff?.[1] ?? 0;
  const eu = 0.5 / nu, ev = 0.5 / nv, wu = o.warpU, wv = o.warpV;
  for (let j = 0; j <= nv; j++) {
    const v = wv ? wv(j / nv) : j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = wu ? wu(i / nu) : i / nu, p = f(u, v);
      let n = normalAt(f, u, v, eu, ev, !!o.closedU);
      if (o.flip) n = mul(n, -1);
      g.pos.push(p[0], p[1], p[2]); g.nrm.push(n[0], n[1], n[2]);
      if (o.uvFn) { const t = o.uvFn(u, v, p); g.uv.push(t[0], t[1]); } else g.uv.push(ou + u * su, ov + v * sv);
      const c = o.col ? o.col(u, v, p) : 1;
      if (typeof c === 'number') g.col.push(c, c, c); else g.col.push(c[0], c[1], c[2]);
    }
  }
  // orientation check against the inside point (see SurfOpts.inside)
  let flip = !!o.flip;
  const inside = o.inside === undefined ? (o.closedU && !o.flip ? 'centroid' : null) : o.inside || null;
  if (inside) {
    const n0 = base * 3, n1 = g.pos.length;
    let c: V3 = [0, 0, 0];
    if (inside === 'centroid') { for (let k = n0; k < n1; k += 3) { c[0] += g.pos[k]!; c[1] += g.pos[k + 1]!; c[2] += g.pos[k + 2]!; } c = mul(c, 3 / (n1 - n0)); }
    else c = inside;
    let sdot = 0;
    for (let k = n0; k < n1; k += 3) sdot += g.nrm[k]! * (g.pos[k]! - c[0]) + g.nrm[k + 1]! * (g.pos[k + 1]! - c[1]) + g.nrm[k + 2]! * (g.pos[k + 2]! - c[2]);
    if (sdot < 0) { for (let k = n0; k < n1; k++) g.nrm[k] = -g.nrm[k]!; flip = !flip; }
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = base + j * row + i, b = a + 1, c = a + row, d = c + 1;
      // Babylon is left-handed: front faces wind clockwise as seen from outside.
      if (flip) g.idx.push(a, c, b, b, c, d); else g.idx.push(a, b, c, b, d, c);
    }
  }
  return g;
}

function normalAt(f: SurfFn, u: number, v: number, eu: number, ev: number, closedU: boolean): V3 {
  for (let tries = 0; tries < 4; tries++) {
    const vv = tries === 0 ? v : clamp(v + (v < 0.5 ? 1 : -1) * ev * tries * 0.6, 0, 1);
    const u0 = closedU ? u - eu : Math.max(0, u - eu), u1 = closedU ? u + eu : Math.min(1, u + eu);
    const v0 = Math.max(0, vv - ev), v1 = Math.min(1, vv + ev);
    const pu = sub(f(u1, vv), f(u0, vv)), pv = sub(f(u, v1), f(u, v0));
    const n = cross(pv, pu);
    if (len(n) > 1e-12) return norm(n);
  }
  return [0, 1, 0];
}

/** Frame along a path: T tangent, N toward the reference direction, B = T x N. */
export function frameAt(path: (t: number) => V3, t: number, ref: V3): { p: V3; T: V3; N: V3; B: V3 } {
  const e = 1e-3, p = path(t);
  const T = norm(sub(path(Math.min(1, t + e)), path(Math.max(0, t - e))));
  let N = sub(ref, mul(T, dot(ref, T)));
  if (len(N) < 1e-6) N = sub([1, 0, 0], mul(T, T[0]));
  N = norm(N);
  return { p, T, N, B: cross(T, N) };
}

/**
 * Tube along a path. radius(t, a) gives the radius at path fraction t and angle a, where a = 0 is the
 * B side (for an upright tube with ref +Z that is +X), a = pi/2 faces the reference direction.
 * Ends close to a point when the radius goes to 0.
 */
export function tube(g: Geo, path: (t: number) => V3, radius: (t: number, a: number) => number, nu: number, nv: number, ref: V3 = [0, 0, 1], o: SurfOpts = {}): Geo {
  // Cache frames per v row so finite differences stay on the same frame.
  return surface(g, nu, nv, (u, t) => {
    const fr = frameAt(path, t, ref), a = u * TAU, r = radius(t, a);
    return add(fr.p, add(mul(fr.B, Math.cos(a) * r), mul(fr.N, Math.sin(a) * r)));
  }, { closedU: true, ...o });
}

/** Surface of revolution around +Y. profile(v) -> [radius, y], from bottom to top for outward normals. */
export function lathe(g: Geo, profile: (v: number) => [number, number], nu: number, nv: number, m: Xf = IDENT, o: SurfOpts = {}, radial?: (a: number, v: number) => number): Geo {
  return surface(g, nu, nv, (u, v) => {
    const a = u * TAU, [r0, y] = profile(v), r = r0 * (radial ? radial(a, v) : 1);
    return apply(m, [Math.cos(a) * r, y, Math.sin(a) * r]);
  }, { closedU: true, ...o });
}

/** Smooth path through control points (centripetal-free uniform Catmull-Rom), t in 0..1. */
export function spline(pts: V3[]): (t: number) => V3 {
  const n = pts.length - 1;
  return (t: number) => {
    const x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(n, i + 2)]!;
    const f2 = f * f, f3 = f2 * f;
    const c = (k: number) => 0.5 * (2 * p1[k]! + (-p0[k]! + p2[k]!) * f + (2 * p0[k]! - 5 * p1[k]! + 4 * p2[k]! - p3[k]!) * f2 + (-p0[k]! + 3 * p1[k]! - 3 * p2[k]! + p3[k]!) * f3);
    return [c(0), c(1), c(2)];
  };
}

/** Piecewise-linear interpolation of a number table over 0..1, smoothed. */
export function curve(vals: number[]): (t: number) => number {
  const n = vals.length - 1;
  return (t: number) => {
    const x = clamp(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, s = f * f * (3 - 2 * f);
    return vals[i]! + (vals[i + 1]! - vals[i]!) * s;
  };
}

/** Closed end profile: 0 at t = 0 and 1, rising like a rounded cap over the given fraction. */
export const capped = (t: number, a = 0.08, b = a): number => (a > 0 ? Math.sqrt(clamp(t / a)) : 1) * (b > 0 ? Math.sqrt(clamp((1 - t) / b)) : 1);

/** Rounded box built as a superellipsoid, a cheap smooth block for small parts. */
export function rbox(g: Geo, w: number, h: number, d: number, m: Xf, round = 0.25, nu = 16, nv = 10, o: SurfOpts = {}): Geo {
  const e = Math.max(0.02, round);
  const sp = (c: number, s: number) => Math.sign(c) * Math.pow(Math.abs(c), s);
  return surface(g, nu, nv, (u, v) => {
    const a = u * TAU, b = (v - 0.5) * Math.PI;
    const cb = Math.cos(b), sb = Math.sin(b);
    return apply(m, [w / 2 * sp(cb, e) * sp(Math.cos(a), e), h / 2 * sp(sb, e), d / 2 * sp(cb, e) * sp(Math.sin(a), e)]);
  }, { closedU: true, size: [2 * (w + d), h], ...o });
}

/** Ellipsoid with optional displacement along the radius. */
export function blob(g: Geo, rx: number, ry: number, rz: number, m: Xf, nu = 20, nv = 14, disp?: (p: V3) => number, o: SurfOpts = {}): Geo {
  return surface(g, nu, nv, (u, v) => {
    const a = u * TAU, b = (v - 0.5) * Math.PI;
    const dir: V3 = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
    const k = 1 + (disp ? disp(dir) : 0);
    return apply(m, [dir[0] * rx * k, dir[1] * ry * k, dir[2] * rz * k]);
  }, { closedU: true, size: [TAU * Math.max(rx, rz), Math.PI * ry], ...o });
}

/** Torus segment around +Y in the XZ plane, from angle a0 to a1. */
export function torus(g: Geo, R: number, r: number, m: Xf, a0 = 0, a1 = TAU, nu = 24, nv = 8, rr?: (t: number) => number): Geo {
    return surface(g, nv, nu, (u, v) => {
    const a = a0 + (a1 - a0) * v, b = u * TAU, rad = r * (rr ? rr(v) : 1);
    const c = R + Math.cos(b) * rad;
    return apply(m, [Math.cos(a) * c, Math.sin(b) * rad, Math.sin(a) * c]);
  }, { closedU: true, size: [TAU * r, (a1 - a0) * R] });
}

/** Flat ribbon (strap) along a path on top of a surface, with width and thickness. */
export function strap(g: Geo, path: (t: number) => V3, up: (t: number) => V3, w: number, th: number, nv: number, nu = 12): Geo {
  // A flattened tube: rectangle-ish cross-section with rounded corners.
  return surface(g, nu, nv, (u, t) => {
    const p = path(t), T = norm(sub(path(Math.min(1, t + 1e-3)), path(Math.max(0, t - 1e-3))));
    let N = up(t); N = norm(sub(N, mul(T, dot(N, T)))); const B = cross(T, N);
    const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
    const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.3), sy = Math.sign(s) * Math.pow(Math.abs(s), 0.3);
    return add(p, add(mul(B, sx * w / 2), mul(N, sy * th / 2 + th / 2)));
  }, { closedU: true, size: [2 * w, 1] });
}

/** Warp for a closed u that packs samples near u = c, `k` 0..0.9 sets how tightly. Maps 0..1 onto c-0.5..c+0.5. */
export const denseAt = (c: number, k: number) => (u: number): number => {
  const s = 2 * u - 1, w = s * (1 - k) + k * s * s * s;
  return c + w / 2;
};
/** Warp for an open v that packs samples near v = c (0..1). */
export const denseNear = (c: number, k: number) => (v: number): number => {
  // blend between identity and a cubic whose slope is zero at c: the slope at c becomes 1 - k
  const f = (x: number) => (x < c ? c - c * Math.pow((c - x) / c, 3) : c + (1 - c) * Math.pow((x - c) / (1 - c), 3));
  return c <= 0 || c >= 1 ? v : (1 - k) * v + k * f(v);
};

/** Smooth minimum (polynomial), for blending signed distance fields. */
export function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + 0.5 * (b - a) / k);
  return mix(b, a, h) - k * h * (1 - h);
}

/** Seeded random numbers for repeated parts (scale jitter, stitch spacing). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * Mesh of the zero set of a distance field f inside a box, by surface nets: one vertex per grid cell the
 * surface crosses, pulled onto the surface, normals from the field's gradient. For flesh, where separate
 * tubes would show their joins.
 */
export function isoMesh(g: Geo, f: (p: V3) => number, lo: V3, hi: V3, step: number, o: { col?: (p: V3, n: V3) => V3; uv?: (p: V3) => [number, number] } = {}): Geo {
  const N = [0, 1, 2].map(i => Math.ceil((hi[i]! - lo[i]!) / step) + 1) as V3, [nx, ny, nz] = N, val = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k), P = (i: number, j: number, k: number): V3 => [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step], B = 6;
  // blocks far from the surface are skipped after one sample
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const c = f(P(i0 + B / 2, j0 + B / 2, k0 + B / 2)), far = Math.abs(c) > step * B * 1.05 + 0.02;
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++) val[at(i, j, k)] = far ? c : f(P(i, j, k));
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), base = g.verts, e = step * 0.35;
  const grad = (p: V3): V3 => norm([f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])]);
  const vp: V3[] = [], vn: V3[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let s: V3 = [0, 0, 0], n = 0;
    for (let a = 0; a < 8; a++) for (let ax = 0; ax < 3; ax++) {
      if (a & (1 << ax)) continue;
      const b = a | (1 << ax), pa: V3 = [i + (a & 1), j + ((a >> 1) & 1), k + ((a >> 2) & 1)], pb: V3 = [i + (b & 1), j + ((b >> 1) & 1), k + ((b >> 2) & 1)], va = val[at(...pa)]!, vb = val[at(...pb)]!;
      if (va < 0 === vb < 0) continue;
      s = add(s, lerp3(pa, pb, va / (va - vb))); n++;
    }
    if (!n) continue;
    let p: V3 = add(lo, mul(s, step / n)), nn = grad(p);
    for (let it = 0; it < 2; it++) { p = add(p, mul(nn, -clamp(f(p), -step, step) * 0.9)); nn = grad(p); }
    id[at(i, j, k)] = vp.length; vp.push(p); vn.push(nn);
  }
  for (let q = 0; q < vp.length; q++) {
    const p = vp[q]!, n = vn[q]!, c = o.col ? o.col(p, n) : [1, 1, 1], t = o.uv ? o.uv(p) : [p[0] + p[2], p[1]];
    g.pos.push(...p); g.nrm.push(...n); g.col.push(c[0]!, c[1]!, c[2]!); g.uv.push(t[0]!, t[1]!);
  }
  const tri = (a: number, b: number, c: number) => {
    const n = cross(sub(vp[b]!, vp[a]!), sub(vp[c]!, vp[a]!)); // left-handed scene: front faces wind the other way round
    if (dot(n, add(add(vn[a]!, vn[b]!), vn[c]!)) < 0) g.idx.push(base + a, base + b, base + c); else g.idx.push(base + a, base + c, base + b);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = val[at(i, j, k)]! < 0;
    for (let ax = 0; ax < 3; ax++) {
      const d: V3 = [0, 0, 0]; d[ax] = 1; if (val[at(i + d[0], j + d[1], k + d[2])]! < 0 === v) continue;
      const u: V3 = [0, 0, 0], w: V3 = [0, 0, 0]; u[(ax + 1) % 3] = 1; w[(ax + 2) % 3] = 1;
      const a = id[at(i, j, k)]!, b = id[at(i - u[0], j - u[1], k - u[2])]!, c = id[at(i - u[0] - w[0], j - u[1] - w[1], k - u[2] - w[2])]!, q = id[at(i - w[0], j - w[1], k - w[2])]!;
      if (a < 0 || b < 0 || c < 0 || q < 0) continue;
      tri(a, b, c); tri(a, c, q);
    }
  }
  return g;
}
