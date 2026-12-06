// Shared builders for garments and armour (issue #73). Owned by the Art agent.
// Garments are shrink-wrapped over the body: torso layers follow its cross-sections, skirts enclose
// both legs, plates over the shoulders are found by casting rays at the body's distance field.
// Cloth folds are sums of sines with sharpened valleys, deepest at the hem; the valleys are also darkened
// in the vertex colors, a cheap baked occlusion.
import { add, apply, basis, bump, capped, clamp, cross, dot, Geo, len, lerp3, mix, mul, norm, rng, smooth, spline, sub, surface, TAU } from './geom';
import type { SurfOpts, V3, Xf } from './geom';
import type { Body } from './body';
import type { Model } from './model';

/** Global switch for small parts (studs), set by the builders for low levels of detail. */
export const DETAIL = { small: true };

export interface Folds { n: number; amp: number; seed: number; sharp?: number }
/** A fold field over angle a and depth k (0 at the top, 1 at the hem): returns -1..1. */
export function foldField(f: Folds): (a: number, k: number) => number {
  const r = rng(f.seed), waves: [number, number, number, number][] = [];
  for (let i = 0; i < 5; i++) waves.push([Math.max(1, Math.round(f.n * (0.5 + r()))), r() * TAU, 0.4 + r() * 0.8, (r() - 0.5) * 3]);
  const sharp = f.sharp ?? 0.6;
  return (a, k) => {
    let s = 0, w = 0;
    for (const [n, ph, amp, drift] of waves) { s += Math.sin(n * a + ph + drift * k) * amp; w += amp; }
    s /= w;
    return s > 0 ? Math.pow(s, 1 - sharp * 0.5) : -Math.pow(-s, 1 + sharp);
  };
}

/** Horizontal band around the torso (belts, hems, rolled edges). */
export function band(g: Geo, body: Body, y: number, h: number, off: number, nu: number, nv = 6, round = 0.004, col?: SurfOpts['col']): Geo {
  return surface(g, nu, nv, (u, v) => {
    const a = u * TAU, o = off - round * (1 - Math.sin(Math.PI * v));
    return body.torso(a, y + (v - 0.5) * h, o);
  }, { closedU: true, size: [1, h], col });
}

/** Shell over the torso between two heights, pushed out by off(a, y). */
export function torsoShell(g: Geo, body: Body, y0: number, y1: number, off: (a: number, y: number) => number, nu: number, nv: number, o: SurfOpts = {}): Geo {
  return surface(g, nu, nv, (u, v) => { const a = u * TAU, y = mix(y0, y1, v); return body.torso(a, y, off(a, y)); }, { closedU: true, size: [1, y1 - y0], ...o });
}

export interface SkirtOpts { yTop: number; yHem: number; off: number; flare: number; folds: Folds; hemWave?: number; nu: number; nv: number; stiff?: number }
/**
 * A skirt that hangs from the torso and encloses both thighs: tunic and mail hems.
 * Its cross-section is the larger of the torso section and an ellipse round both legs.
 */
export function skirt(g: Geo, body: Body, o: SkirtOpts): Geo {
  const pt = skirtFn(body, o);
  return surface(g, o.nu, o.nv, (u, v) => pt(u * TAU, v)[0], {
    closedU: true, size: [1.2, o.yTop - o.yHem],
    col: (u, v) => { const f = pt(u * TAU, v)[1], k = 1 - v; return (0.78 + 0.22 * smooth(-0.9, 0.6, f) * Math.min(1, 0.4 + k)) * mix(1, 0.62, smooth(0.85, 1, v)); },
  });
}
/** The skirt's surface: angle a, v from the hem (0) to the top (1); returns the point and the fold value. */
export function skirtFn(body: Body, o: SkirtOpts): (a: number, v: number) => [V3, number] {
  const P = body.pose, fold = foldField(o.folds), hw = o.hemWave ?? 0.012;
  const legs = (y: number) => {
    const t = (yy: V3, kn: V3) => clamp((yy[1] - y) / (yy[1] - kn[1]));
    const tR = t(P.hipR, P.kneeR), tL = t(P.hipL, P.kneeL);
    const cR = lerp3(P.hipR, P.kneeR, tR), cL = lerp3(P.hipL, P.kneeL, tL);
    const r = Math.max(mix(0.086, 0.056, tR), mix(0.086, 0.056, tL)) + 0.014;
    const cx = (cR[0] + cL[0]) / 2, cz = (cR[2] + cL[2]) / 2;
    return { cx, cz, hw: Math.abs(cR[0] - cL[0]) / 2 + r, hd: Math.abs(cR[2] - cL[2]) / 2 + r };
  };
  const hemY = (a: number) => o.yHem + hw * (0.6 * Math.sin(2 * a + o.folds.seed) + 0.4 * Math.sin(5 * a + 1.3 * o.folds.seed));
  const pt = (a: number, v: number): [V3, number] => {
    const y = mix(hemY(a), o.yTop, v), k = 1 - v;
    const L = legs(y), t = body.torso(a, Math.max(y, 0.86), 0);
    const ex = L.cx + L.hw * Math.cos(a), ez = L.cz + L.hd * Math.sin(a);
    const rT = Math.hypot(t[0], t[2]), rE = Math.hypot(ex, ez);
    const base: V3 = rT > rE ? [t[0], y, t[2]] : [ex, y, ez];
    const d = norm([base[0], 0, base[2]]), f = fold(a, k);
    const push = o.off + o.flare * k * k + o.folds.amp * f * Math.pow(k, o.stiff ?? 0.8);
    return [add(base, mul(d, push)), f];
  };
  return pt;
}

/** Sleeve over the upper arm from fraction t0 to t1, flaring at the hem, with folds. */
export function sleeve(g: Geo, body: Body, side: 1 | -1, t0: number, t1: number, off: number, folds: Folds, nu: number, nv: number): Geo {
  const P = body.pose, sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL;
  const a = lerp3(sh, el, t0), b = lerp3(sh, el, t1), T = norm(sub(b, a)), fold = foldField(folds);
  let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
  const at = (u: number, v: number): [V3, number] => {
    const ang = u * TAU, d = add(mul(B, Math.cos(ang)), mul(N, Math.sin(ang)));
    const t = mix(t0, t1, v), k = v, f = fold(ang, k);
    const r = mix(0.052, 0.04, t) + 0.012 * bump(t - 0.12, 0.14) * Math.max(0, d[0] * side) + off + 0.012 * k * k + folds.amp * f * k;
    const hem = 0.008 * Math.sin(3 * ang + folds.seed);
    return [add(lerp3(a, b, v + hem / len(sub(b, a)) * k), mul(d, r)), f];
  };
  return surface(g, nu, nv, (u, v) => at(u, v)[0], { closedU: true, size: [0.3, 0.15], col: (u, v) => 0.8 + 0.2 * smooth(-0.9, 0.6, at(u, v)[1]) });
}

/** Tube along a path with radius r(t). Ends close when r goes to zero. */
export function pipe(g: Geo, path: (t: number) => V3, r: (t: number) => number, nu: number, nv: number, ref: V3 = [0, 1, 0], o: SurfOpts = {}): Geo {
  return surface(g, nu, nv, (u, t) => {
    const p = path(t), T = norm(sub(path(Math.min(1, t + 1e-3)), path(Math.max(0, t - 1e-3))));
    let N = sub(ref, mul(T, dot(ref, T))); if (len(N) < 1e-5) N = cross(T, [1, 0, 0]); N = norm(N);
    const B = cross(T, N), a = u * TAU, rr = r(t);
    return add(p, add(mul(B, Math.cos(a) * rr), mul(N, Math.sin(a) * rr)));
  }, { closedU: true, size: [0.05, 0.3], ...o });
}

/** One armour scale in local space: width along x, top at +y (where it is laced), domed toward +z. */
export function scaleTemplate(w: number, h: number, nu: number, nv: number, lift = 0.0045): Geo {
  const g = new Geo();
  const shape = (u: number, v: number): V3 => {
    const x = (u - 0.5) * w, e = Math.sqrt(Math.max(0, 1 - Math.pow((2 * x) / w, 2)));
    const yb = -h / 2 + 0.42 * h * (1 - e), y = mix(yb, h / 2, v);
    const z = 0.0016 * Math.cos(Math.PI * (u - 0.5)) + 0.0007 * Math.exp(-Math.pow(x / 0.0018, 2)) * (1 - v * 0.5) + lift * Math.pow(1 - v, 1.6);
    return [x, y, z];
  };
  surface(g, nu, nv, shape, { size: [w, h], col: (_u, v) => mix(1, 0.6, smooth(0.45, 1, v)) });
  surface(g, 2, 2, (u, v) => { const p = shape(u, v); return [p[0], p[1], p[2] - 0.0012]; }, { flip: true, size: [w, h], col: () => 0.4 });
  return g;
}

/** Place copies of a template on a surface: at (u, v) with local frame x = along u, y = up, z = out. */
export function scatter(g: Geo, tpl: Geo, at: (i: number, j: number) => { p: V3; up: V3; out: V3; s?: number } | null, ni: number, nj: number): void {
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const f = at(i, j);
    if (!f) continue;
    const out = norm(f.out), up = norm(sub(f.up, mul(out, dot(f.up, out)))), x = cross(up, out), s = f.s ?? 1;
    g.append(tpl, basis(mul(x, s), mul(up, s), mul(out, s), f.p));
  }
}

/**
 * Plate over one shoulder, shrink-wrapped by rays from a line inside the shoulder: s runs from the neck
 * (0) to the point of the shoulder (1), t from the back (0) over the top to the chest (1).
 */
export function shoulderSurface(body: Body, side: 1 | -1, off: number, x0: number, x1: number, ph0: number, ph1: number): (s: number, t: number) => V3 {
  const skipLegs = (i: number) => i < 6 || i === 10; // legs and neck
  const f = (p: V3) => body.sdf(p, skipLegs);
  return (s, t) => {
    const x = mix(x0, x1, s) * side, c: V3 = [x, 1.3, -0.008], ph = mix(ph0, ph1, t);
    const d: V3 = [0, Math.cos(ph), Math.sin(ph)];
    return add(c, mul(d, body.hit(c, d, off, 0.4, f)));
  };
}

/** Rim tube following the boundary of a surface patch f(s, t): edge 0 bottom (t=0) ... going round. */
export function rimOf(g: Geo, f: (s: number, t: number) => V3, r: number, nu: number, nv: number, edges: ('s0' | 's1' | 't0' | 't1')[]): void {
  for (const e of edges) {
    const path = (k: number): V3 => (e === 's0' ? f(0, k) : e === 's1' ? f(1, k) : e === 't0' ? f(k, 0) : f(k, 1));
    pipe(g, path, t => r * capped(t, 0.03, 0.03) + r * 0.3, nu, nv, [0, 1, 0]);
  }
}

export interface Bowl { rx: number; ry: number; rzF: number; rzB: number; cy: number; cz: number; rimY: (a: number) => number; point?: (a: number, el: number) => number }
/** Point on a helmet bowl (head space): angle a around (pi/2 = front), elevation el (radians from the equator). */
export function bowlPoint(b: Bowl, a: number, el: number, off = 0): V3 {
  const c = Math.cos(a), s = Math.sin(a), k = b.point ? b.point(a, el) : 1;
  const rz = s > 0 ? b.rzF : b.rzB;
  return [(b.rx + off) * Math.cos(el) * c * k, b.cy + (b.ry + off) * Math.sin(el) * Math.pow(k, 0.3), b.cz + (rz + off) * Math.cos(el) * s * k];
}
/** Elevation of the rim at angle a. */
export const rimEl = (b: Bowl, a: number) => Math.asin(clamp((b.rimY(a) - b.cy) / b.ry, -0.99, 0.99));
/** The bowl from the rim to the crown, as a surface through transform H. */
export function bowl(g: Geo, b: Bowl, H: Xf, nu: number, nv: number, off = 0, o: SurfOpts = {}): Geo {
  return surface(g, nu, nv, (u, v) => {
    const a = u * TAU, e0 = rimEl(b, a), el = mix(e0, Math.PI / 2, 1 - Math.pow(1 - v, 1.15));
    return apply(H, bowlPoint(b, a, el, off));
  }, { closedU: true, size: [0.6, 0.25], flip: false, ...o });
}

/** Little dome (rivet, stud, boss) at p facing n. */
export function stud(g: Geo, p: V3, n: V3, r: number, h: number, nu = 10, nv = 4): Geo {
  if (DETAIL.small === false) return g;
  const z = norm(n), x = norm(cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z)), y = cross(z, x);
  const M = basis(x, y, z, p);
  return surface(g, nu, nv, (u, v) => {
    const a = u * TAU, el = (v * Math.PI) / 2;
    return apply(M, [Math.cos(a) * Math.cos(el) * r, Math.sin(a) * Math.cos(el) * r, Math.sin(el) * h - h * 0.15]);
  }, { closedU: true, size: [r * 6, r * 2] });
}

/** Sample an expensive path once and return a smooth spline through the samples. */
export function sampled(path: (t: number) => V3, samples = 48): (t: number) => V3 {
  const pts: V3[] = [];
  for (let i = 0; i <= samples; i++) pts.push(path(i / samples));
  return spline(pts);
}

/** Count of parts in a model by material, for the triangle report. */
export function trisByMat(m: Model): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of m.parts.values()) out[p.mat] = (out[p.mat] ?? 0) + p.geo.tris;
  return out;
}
