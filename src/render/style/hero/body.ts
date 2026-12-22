// The human body under the kit (issue #73). Owned by the Art agent.
// Two jobs: a signed distance field (SDF) of the body, so garments and armour can be shrink-wrapped
// over it with ray casts, and the skin that shows: head and face, eyes, ears, neck, arms, gripping
// hands, legs and shoes. Proportions are an adult man of about 1.78 m, roughly 7.5 heads tall.
import { add, apply, bump, isoMesh, capped, chain, clamp, cross, dot, Geo, len, lerp3, mix, norm, rotX, rotY, smin, smooth, sub, surface, TAU, translate, mul, blob, torus, scale3, basis, denseAt, denseNear, rng } from './geom';
import type { SurfOpts, V3, Xf } from './geom';
import type { Bone, MatKey, Model, Pose } from './model';

/** Smooth interpolation through uneven knots (Catmull-Rom on the values, clamped at the ends). */
export function knots(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length - 1;
  return (x: number) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n]!) return ys[n]!;
    let i = 0;
    while (i < n - 1 && x > xs[i + 1]!) i++;
    const t = (x - xs[i]!) / (xs[i + 1]! - xs[i]!);
    const y0 = ys[Math.max(0, i - 1)]!, y1 = ys[i]!, y2 = ys[i + 1]!, y3 = ys[Math.min(n, i + 2)]!;
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3);
  };
}
const sgnpow = (c: number, e: number) => Math.sign(c) * Math.pow(Math.abs(c), e);
const g2 = (dx: number, wx: number, dy: number, wy: number) => Math.exp(-(dx * dx) / (wx * wx) - (dy * dy) / (wy * wy));

// ---------------------------------------------------------------- torso cross-sections
// Height, half width, front depth, back depth and centre z. Read from the hips up to the base of the neck.
const TY = [0.84, 0.93, 1.00, 1.08, 1.16, 1.24, 1.32, 1.38, 1.43, 1.47, 1.51];
const TW = knots(TY, [0.160, 0.168, 0.156, 0.148, 0.158, 0.184, 0.209, 0.218, 0.205, 0.146, 0.068]);
const TF = knots(TY, [0.098, 0.102, 0.102, 0.100, 0.109, 0.128, 0.141, 0.134, 0.112, 0.084, 0.062]);
const TB = knots(TY, [0.110, 0.118, 0.098, 0.092, 0.099, 0.112, 0.122, 0.124, 0.112, 0.086, 0.062]);
const TZ = knots(TY, [0.000, -0.006, 0.004, 0.010, 0.012, 0.012, 0.008, 0.000, -0.008, -0.014, -0.014]);
export const TORSO_Y0 = TY[0]!, TORSO_Y1 = TY[TY.length - 1]!;

/** Heroic build: shoulders set wider and a little higher, elbows and hands carried further out. */
export function heroic(p: Pose): Pose {
  const o = (v: V3, dx: number, dy = 0): V3 => [v[0] + Math.sign(v[0]) * dx, v[1] + dy, v[2]];
  return { ...p, shoulderR: o(p.shoulderR, 0.036, 0.008), shoulderL: o(p.shoulderL, 0.036, 0.008), elbowR: o(p.elbowR, 0.042), elbowL: o(p.elbowL, 0.042), handR: { ...p.handR, wrist: o(p.handR.wrist, 0.03) }, handL: { ...p.handL, wrist: o(p.handL.wrist, 0.03) } };
}

interface Seg { a: V3; b: V3; ra: number; rb: number }
function segDist(p: V3, s: Seg): number {
  const ab = sub(s.b, s.a), t = clamp(dot(sub(p, s.a), ab) / dot(ab, ab));
  return len(sub(p, add(s.a, mul(ab, t)))) - mix(s.ra, s.rb, t);
}

/** Frame for a limb from a to b: T along it, N toward `ref`, B = T x N. */
function limbFrame(a: V3, b: V3, ref: V3) {
  const T = norm(sub(b, a));
  let N = sub(ref, mul(T, dot(ref, T)));
  if (len(N) < 1e-4) N = [1, 0, 0];
  N = norm(N);
  return { T, N, B: cross(T, N) };
}

/**
 * Limb tube from a to b. r(t, dir) gives the radius at fraction t for the world-space direction dir
 * (unit, perpendicular to the limb), so muscles can be placed by direction: front, outside, back.
 */
export function limb(g: Geo, a: V3, b: V3, r: (t: number, d: V3) => number, nu: number, nv: number, ref: V3 = [0, 0, 1], o: SurfOpts = {}): Geo {
  const { N, B } = limbFrame(a, b, ref), L = len(sub(b, a));
  return surface(g, nu, nv, (u, t) => {
    const ang = u * TAU, d = add(mul(B, Math.cos(ang)), mul(N, Math.sin(ang)));
    return add(lerp3(a, b, t), mul(d, r(t, d)));
  }, { closedU: true, size: [0.2, L], ...o });
}

export class Body {
  readonly segs: Seg[];
  readonly headXf: Xf;
  constructor(readonly pose: Pose) {
    const P = pose;
    const calf = (h: V3, k: V3, an: V3): Seg[] => [{ a: k, b: lerp3(k, an, 0.3), ra: 0.052, rb: 0.056 }, { a: lerp3(k, an, 0.3), b: an, ra: 0.056, rb: 0.032 }, { a: h, b: k, ra: 0.084, rb: 0.056 }];
    this.segs = [
      ...calf(P.hipR, P.kneeR, P.ankleR), ...calf(P.hipL, P.kneeL, P.ankleL),
      { a: P.shoulderR, b: P.elbowR, ra: 0.068, rb: 0.05 }, { a: P.elbowR, b: P.handR.wrist, ra: 0.053, rb: 0.036 },
      { a: P.shoulderL, b: P.elbowL, ra: 0.068, rb: 0.05 }, { a: P.elbowL, b: P.handL.wrist, ra: 0.053, rb: 0.036 },
      { a: P.neck, b: add(P.head, [0, -0.07, -0.015]), ra: 0.068, rb: 0.062 },
    ];
    this.headXf = chain(rotX(-P.headPitch), rotY(-P.headYaw), translate(P.head[0], P.head[1], P.head[2]));
  }

  /** Point on the torso surface at angle a (0 = his right, pi/2 = front) and height y, pushed out by off. */
  torso(a: number, y: number, off = 0): V3 {
    const c = Math.cos(a), s = Math.sin(a), yy = clamp(y, TORSO_Y0, TORSO_Y1);
    const W = TW(yy) + off, D = (s > 0 ? TF(yy) : TB(yy)) + off;
    return [W * sgnpow(c, 0.9), y, TZ(yy) + D * sgnpow(s, 0.9)];
  }
  torsoSdf(p: V3): number {
    const y = clamp(p[1], TORSO_Y0, TORSO_Y1), dz = p[2] - TZ(y), W = TW(y), D = dz > 0 ? TF(y) : TB(y);
    const q = Math.hypot(p[0] / W, dz / D), d = (q - 1) * Math.min(W, D);
    const dy = Math.max(TORSO_Y0 - p[1], p[1] - TORSO_Y1, 0);
    return d > 0 ? Math.hypot(d, dy) : d + dy;
  }
  /** Signed distance to the whole body (approximate, good near the surface). */
  sdf(p: V3, skip?: (i: number) => boolean): number {
    let d = this.torsoSdf(p);
    for (let i = 0; i < this.segs.length; i++) if (!skip || !skip(i)) d = smin(d, segDist(p, this.segs[i]!), 0.035);
    return d;
  }
  /** Distance from c along unit d to where the body's distance field reaches `off`. c should be inside. */
  hit(c: V3, d: V3, off: number, tmax = 0.7, f: (p: V3) => number = p => this.sdf(p)): number {
    let t0 = 0, t = 0;
    for (; t < tmax; t += 0.008) { if (f(add(c, mul(d, t))) >= off) break; t0 = t; }
    if (t >= tmax) return tmax;
    let lo = t0, hi = t;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (f(add(c, mul(d, m))) >= off) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }

  /** Frame of a gripping hand: C centre of the grip, g its axis (thumb side), e1 toward the palm, e2 along the hand. */
  grip(side: 1 | -1) {
    const P = this.pose, h = side > 0 ? P.handR : P.handL, el = side > 0 ? P.elbowR : P.elbowL;
    const g = norm(h.axis);
    let e2 = sub(h.wrist, el); e2 = norm(sub(e2, mul(g, dot(e2, g))));
    const e1 = mul(norm(cross(g, e2)), side);
    const C = add(add(h.wrist, mul(e2, 0.072)), mul(e1, -(h.r + 0.011)));
    return { C, g, e1, e2, r: h.r };
  }

  // ---------------------------------------------------------------- skin
  neck(m: Model, bone: Bone = 'torso'): void {
    const P = this.pose, top = add(P.head, [0, -0.06, -0.012]);
    limb(m.g(bone, 'skin'), P.neck, top, (t, d) => {
      const front = Math.max(0, d[2]), side = Math.abs(d[0]);
      return 0.0585 + 0.012 * Math.pow(1 - t, 2) + 0.004 * side + 0.007 * bump(t - 0.55, 0.12) * Math.pow(front, 6) + 0.007 * bump(t - 0.4, 0.3) * Math.pow(Math.max(0, Math.abs(d[0]) * 0.7 + d[2] * 0.7), 4);
    }, m.n(28, 8), m.n(12, 3), [0, 0, 1]);
  }

  // ---------------------------------------------------------------- arms and hands: one continuous surface
  private readonly fleshes = new Map<number, (p: V3) => number>();
  private readonly armed = new Set<number>();
  /**
   * Distance field of one arm: deltoid, biceps, triceps, forearm muscles, then a hand closed round its grip.
   * Muscles blend into each other; neighbouring fingers barely do, so the creases between them stay.
   */
  flesh(side: 1 | -1): (p: V3) => number {
    const memo = this.fleshes.get(side); if (memo) return memo;
    const P = this.pose, sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL, wr = (side > 0 ? P.handR : P.handL).wrist, { C, g, e1, e2, r } = this.grip(side);
    const S = (a: V3, b: V3, ra: number, rb: number): Seg => ({ a, b, ra, rb }), U = limbFrame(sh, el, [0, 0, 1]), F = limbFrame(el, wr, [0, 1, 0]);
    const o0 = norm(sub([side, 0, 0], mul(U.T, U.T[0] * side))), o1 = mul(F.B, dot(F.B, [side, 0, 0]) >= 0 ? 1 : -1);
    const ua = (t: number, fw: number, ou: number) => add(add(lerp3(sh, el, t), mul(U.N, fw)), mul(o0, ou)), fa = (t: number, up: number, ou: number) => add(add(lerp3(el, wr, t), mul(F.N, up)), mul(o1, ou));
    const arm: Seg[] = [
      S(ua(-0.02, 0, 0.004), ua(0.42, 0.002, 0.017), 0.064, 0.038), S(ua(0, 0.012, 0), ua(0.3, 0.018, 0.012), 0.054, 0.036), S(ua(0, -0.014, 0), ua(0.3, -0.018, 0.012), 0.054, 0.034),
      S(sh, el, 0.046, 0.041), S(ua(0.34, 0.017, -0.002), ua(0.62, 0.021, -0.002), 0.036, 0.042), S(ua(0.62, 0.021, -0.002), ua(0.9, 0.01, 0), 0.042, 0.028),
      S(ua(0.2, -0.016, 0.004), ua(0.5, -0.02, 0.006), 0.038, 0.041), S(ua(0.5, -0.02, 0.006), ua(0.9, -0.012, 0), 0.041, 0.03),
      S(el, wr, 0.041, 0.0285), S(ua(0.86, 0.004, 0.014), fa(0.24, 0.014, 0.012), 0.03, 0.036), S(fa(0.24, 0.014, 0.012), fa(0.68, 0.006, 0.005), 0.036, 0.024), S(fa(0.05, -0.012, -0.008), fa(0.32, -0.014, -0.006), 0.034, 0.036), S(fa(0.32, -0.014, -0.006), fa(0.72, -0.005, -0.002), 0.036, 0.024),
      S(add(wr, mul(g, 0.01)), add(wr, mul(g, -0.01)), 0.0255, 0.0255),
    ];
    const G = (s: number, a: number, b: number): V3 => add(add(C, mul(g, s)), add(mul(e1, a), mul(e2, b))), ring = (th: number, rad: number, s: number) => G(s, Math.cos(th) * rad, Math.sin(th) * rad);
    const fs = [[0.031, 0.0104, 1], [0.0105, 0.0109, 1.04], [-0.0105, 0.0104, 1], [-0.03, 0.0092, 0.9]] as const, back = r + 0.0145, palm: Seg[] = [], fingers: Seg[][] = [];
    for (const [s, fr, ln] of fs) {
      const w0 = add(add(wr, mul(g, s * 0.5)), mul(e2, 0.006)), k = G(s, back, 0.017 - Math.abs(s - 0.008) * 0.12), rho = r + fr * 0.96;
      palm.push(S(w0, k, 0.0165, 0.0132));
      const j1 = ring(1.62 * ln, rho + 0.0065, s * 0.97), j2 = ring(2.78 * ln, rho + 0.001, s * 0.93), j3 = ring(3.72 * ln, rho, s * 0.9);
      fingers.push([S(k, j1, fr * 1.14, fr * 1.06), S(j1, j2, fr * 1.08, fr * 0.97), S(j2, j3, fr * 0.98, fr * 0.84)]);
    }
    const mcp = G(0.037, r + 0.006, -0.025);
    palm.push(S(add(wr, mul(g, 0.012)), mcp, 0.019, 0.017), S(add(wr, mul(g, -0.012)), G(-0.026, r + 0.007, -0.012), 0.017, 0.0145), S(add(wr, mul(e2, 0.02)), G(0, back - 0.001, 0.004), 0.018, 0.014));
    const ip = ring(-1.5, r + 0.0135, 0.0475), tip = ring(-2.62, r + 0.014, 0.043), thumb = [S(add(add(wr, mul(g, 0.017)), mul(e2, 0.012)), mcp, 0.017, 0.0155), S(mcp, ip, 0.0148, 0.0126), S(ip, tip, 0.0128, 0.0098)];
    const hc = lerp3(wr, C, 0.8), chain1 = (p: V3, q: Seg[], k: number) => { let d = segDist(p, q[0]!); for (let i = 1; i < q.length; i++) d = smin(d, segDist(p, q[i]!), k); return d; };
    const f = (p: V3): number => {
      let d = chain1(p, arm, 0.014);
      if (len(sub(p, hc)) > 0.17) return d;
      d = smin(d, chain1(p, palm, 0.009), 0.014);
      let q = 1; for (const x of fingers) q = smin(q, chain1(p, x, 0.0025), 0.0016);
      d = smin(d, q, 0.0045);
      return smin(d, chain1(p, thumb, 0.004), 0.0035);
    };
    this.fleshes.set(side, f);
    return f;
  }
  /** Distance from the arm's axis to its skin at fraction t of the upper arm (seg 0) or forearm (seg 1), toward d. */
  armRadius(side: 1 | -1, seg: 0 | 1, t: number, d: V3): number {
    const P = this.pose, el = side > 0 ? P.elbowR : P.elbowL, a = seg ? el : side > 0 ? P.shoulderR : P.shoulderL, b = seg ? (side > 0 ? P.handR : P.handL).wrist : el;
    return this.hit(lerp3(a, b, t), d, 0, 0.13, this.flesh(side));
  }
  /** Point on a loop round the arm, `off` outside the skin: for sleeves, guards and rings. ang 0..TAU. */
  round(side: 1 | -1, seg: 0 | 1, t: number, ang: number, off: number): { p: V3; d: V3 } {
    const P = this.pose, el = side > 0 ? P.elbowR : P.elbowL, a = seg ? el : side > 0 ? P.shoulderR : P.shoulderL, b = seg ? (side > 0 ? P.handR : P.handL).wrist : el;
    const { N, B } = limbFrame(a, b, seg ? [0, 1, 0] : [0, 0, 1]), d = add(mul(B, Math.cos(ang)), mul(N, Math.sin(ang)));
    return { p: add(lerp3(a, b, t), mul(d, this.armRadius(side, seg, t, d) + off)), d };
  }

  /** Bare arm and hand. `paint` tints the skin at a point, given the fraction down the upper arm (0..1) or forearm (1..2). */
  arm(m: Model, side: 1 | -1, from = 0, bone: Bone = 'torso', paint?: (t: number, p: V3) => V3 | null): void {
    this.armed.add(side); this.limbMesh(m, side, from, bone, paint);
  }
  private limbMesh(m: Model, side: 1 | -1, from: number, bone: Bone, paint?: (t: number, p: V3) => V3 | null): void {
    const P = this.pose, sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL, wr = (side > 0 ? P.handR : P.handL).wrist, { C } = this.grip(side), f0 = this.flesh(side);
    const cutA = from >= 1 ? el : sh, cutB = from >= 1 ? wr : el, T = norm(sub(cutB, cutA)), cp = lerp3(cutA, cutB, from >= 1 ? from - 1 : from), f = (p: V3) => Math.max(f0(p), dot(sub(cp, p), T) - (len(sub(p, cp)) > 0.16 ? 9 : 0));
    const pts = [cp, ...(from >= 1 ? [] : [el]), wr, C], lo: V3 = [0, 0, 0], hi: V3 = [0, 0, 0];
    for (const i of [0, 1, 2] as const) { lo[i] = Math.min(...pts.map(q => q[i])) - 0.085; hi[i] = Math.max(...pts.map(q => q[i])) + 0.085; }
    const along = (p: V3): number => { const u = dot(sub(p, sh), sub(el, sh)) / dot(sub(el, sh), sub(el, sh)), v = dot(sub(p, el), sub(wr, el)) / dot(sub(wr, el), sub(wr, el)); return v > 0.02 ? 1 + v : Math.min(1, u); };
    isoMesh(m.g(bone, 'skin'), f, lo, hi, Math.min(0.0135, 0.0026 / Math.pow(Math.min(1, m.detail), 1.3)), {
      uv: p => { const q = sub(p, el); return [q[0] * 0.7 + q[2] * 0.7, q[1] + q[2] * 0.3]; },
      col: (p, n) => {
        const ao = clamp(f0(add(p, mul(n, 0.009))) / 0.009), wide = clamp(f0(add(p, mul(n, 0.03))) / 0.03), k = mix(0.5, 1, ao) * mix(0.8, 1, wide), t = along(p);
        const c = paint ? paint(t, p) : null; return c ? [k * c[0], k * c[1], k * c[2]] : [k, k * mix(0.9, 1, ao), k * mix(0.88, 1, ao)];
      },
    });
  }
  /** The hand alone, for a covered arm; nothing if arm() already made it. */
  hand(m: Model, side: 1 | -1, bone: Bone = 'torso'): void {
    if (!this.armed.has(side)) this.limbMesh(m, side, 1.72, bone);
  }

  /** Thigh (from fraction `from`), knee and calf down to the ankle. */
  leg(m: Model, side: 1 | -1, from = 0, bone: Bone = 'root', mat: MatKey = 'skin', off = 0): void {
    const P = this.pose, hip = side > 0 ? P.hipR : P.hipL, kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL;
    const g = m.g(bone, mat), inner: V3 = [-side, 0, 0];
    limb(g, lerp3(hip, kn, from), kn, (t0, d) => {
      const t = mix(from, 1, t0), f = Math.max(0, d[2]), i = Math.max(0, dot(d, inner)), b = Math.max(0, -d[2]);
      return off + mix(0.086, 0.056, t) + 0.012 * bump(t - 0.5, 0.3) * f * f + 0.01 * bump(t - 0.15, 0.25) * i + 0.006 * bump(t - 0.4, 0.3) * b + 0.006 * bump(t - 0.85, 0.12) * Math.max(0, dot(d, norm([side * 0.3, 0, 1]))) ;
    }, m.n(32, 8), m.n(20, 3));
    limb(g, kn, an, (t, d) => {
      const b = Math.max(0, -d[2]), i = Math.max(0, dot(d, inner));
      return off + mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * b * (0.7 + 0.3 * i) + 0.006 * bump(t - 0.9, 0.06) * Math.abs(d[0]);
    }, m.n(32, 8), m.n(22, 3));
    blob(g, 0.052 + off, 0.055 + off, 0.054 + off, translate(kn[0], kn[1], kn[2] + 0.004), m.n(18, 6), m.n(12, 4));
  }

  /** Leather shoe from heel to toe. `top` raises the ankle cuff (boots). */
  shoe(m: Model, side: 1 | -1, mat: MatKey = 'leather', top = 0.11, sole: MatKey = 'leatherDark'): void {
    const P = this.pose, an = side > 0 ? P.ankleR : P.ankleL, yaw = side > 0 ? P.footYawR : P.footYawL;
    const fd: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], fx: V3 = [fd[2], 0, -fd[0]];
    const heel: V3 = add([an[0], 0, an[2]], mul(fd, -0.055)), L = 0.27;
    const W = knots([0, 0.15, 0.4, 0.68, 0.86, 1], [0.03, 0.038, 0.041, 0.05, 0.044, 0.02]);
    const H = knots([0, 0.2, 0.36, 0.55, 0.8, 1], [top, top, top * 0.85, 0.068, 0.05, 0.034]);
    const mk = (g: Geo, ws: number, hMul: number, y0: number) => surface(g, m.n(28, 8), m.n(24, 5), (u, t) => {
      const a = u * TAU, cap = capped(t, 0.07, 0.05), w = W(t) * ws * cap, hh = (H(t) * hMul - y0) * 0.5;
      const c = sgnpow(Math.cos(a), 0.55), s = sgnpow(Math.sin(a), 0.7);
      const base = add(heel, mul(fd, L * t));
      return add(add(base, mul(fx, c * w * side)), [0, y0 + hh + s * hh * Math.max(cap, 0.25), 0]);
    }, { closedU: true, size: [0.3, L] });
    mk(m.g('root', mat), 1, 1, 0.012);
    const solei = m.g('root', sole);
    // sole: a flat slab following the footprint
    surface(solei, m.n(28, 8), m.n(4, 2), (u, v) => {
      const a = u * TAU, pt = 0.5 - 0.5 * Math.cos(a), w = W(pt) * 1.07 * capped(pt, 0.07, 0.05) + 0.003, sideSign = Math.sin(a) > 0 ? 1 : -1;
      const base = add(heel, mul(fd, L * pt));
      return add(add(base, mul(fx, sideSign * w * side)), [0, mix(0, 0.016, v), 0]);
    }, { closedU: true, size: [0.6, 0.02] });
  }

  // ---------------------------------------------------------------- head
  /** Head-space point: angle a (pi/2 = face), height y (eye level 0). */
  static headRaw(a: number, y: number): V3 {
    const top = y > 0.055 ? Math.sqrt(Math.max(0, 1 - Math.pow((y - 0.055) / (HEAD_Y1 - 0.055), 2))) : 1;
    const bot = y < -0.112 ? Math.sqrt(Math.max(0, 1 - Math.pow((y + 0.112) / (HEAD_Y0 + 0.112), 2))) : 1;
    const cap = top * bot, yy = clamp(y, -0.112, 0.055);
    const c = Math.cos(a), s = Math.sin(a), e = s > 0 ? 0.78 : 0.95;
    const W = (HW(yy) + 0.004 * g2(0, 1, y + 0.008, 0.014) * Math.max(0, s)) * cap, D = (s > 0 ? HF(yy) : HB(yy)) * cap;
    const x = W * sgnpow(c, e), z = HZ(yy) + D * sgnpow(s, e);
    const mask = smooth(0.25, 0.8, s);
    return [x, y, z + faceDz(x, y) * mask];
  }
  /** z of the face surface at head-space (x, y), found by bisection on the angle. */
  static frontZ(x: number, y: number): number {
    let lo = 0, hi = Math.PI / 2;
    const ax = Math.abs(x);
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (Body.headRaw(m, y)[0] > ax) lo = m; else hi = m; }
    return Body.headRaw((lo + hi) / 2, y)[2];
  }

  /** Head, eyes and ears on the head bone. `stubble` darkens the jaw; `brow` is the eyebrow color factor. */
  head(m: Model, opts: { stubble?: number; brow?: number; iris?: V3; paint?: (x: number, y: number) => V3 | null } = {}): void {
    const H = this.headXf, g = m.g('head', 'skin'), stub = opts.stubble ?? 0, brow = opts.brow ?? 0.35;
    surface(g, m.n(m.detail < 1 ? 140 : 210, 16), m.n(m.detail < 1 ? 110 : 170, 12), (u, v) => apply(H, Body.headRaw(u * TAU, mix(HEAD_Y0, HEAD_Y1, v))), {
      closedU: true, size: [0.5, 0.25], warpU: denseAt(0.25, 0.55), warpV: denseNear(0.43, 0.45),
      col: (u, v) => {
        const a = u * TAU, y = mix(HEAD_Y0, HEAD_Y1, v), p = Body.headRaw(a, y), x = p[0], ax = Math.abs(x), s = Math.sin(a);
        const front = smooth(0.2, 0.7, s);
        const lip = (g2(x, 0.019, y + 0.061, 0.0048) + g2(x, 0.017, y + 0.073, 0.0055)) * front;
        const cheek = g2(ax - 0.045, 0.02, y + 0.02, 0.02) * front;
        const ey = browY(ax) + 0.0015;
        const browk = g2(ax - 0.03, 0.019, y - ey, 0.0045) * front * smooth(0.004, 0.012, ax);
        const lidk = g2(ax - 0.031, 0.016, y - 0.006, 0.01) * front;
        const nos = g2(ax - 0.008, 0.004, y + 0.044, 0.003) * front;
        const jaw = stub * smooth(-0.04, -0.07, y) * smooth(-0.2, 0.4, s) * (1 - 0.8 * lip) + stub * 0.8 * g2(x, 0.022, y + 0.053, 0.006) * front;
        let r = 1, gg = 1, b = 1;
        r *= 1 - 0.22 * lip; gg *= 1 - 0.42 * lip; b *= 1 - 0.36 * lip;
        r *= 1 + 0.02 * cheek; gg *= 1 - 0.07 * cheek; b *= 1 - 0.06 * cheek;
        const bk = 1 - (1 - brow) * browk; r *= bk; gg *= bk; b *= bk;
        r *= 1 - 0.1 * lidk; gg *= 1 - 0.16 * lidk; b *= 1 - 0.13 * lidk;
        r *= 1 - 0.6 * nos; gg *= 1 - 0.65 * nos; b *= 1 - 0.65 * nos;
        r *= 1 - 0.28 * jaw; gg *= 1 - 0.25 * jaw; b *= 1 - 0.18 * jaw;
        // baked shadow in the hollows, so the planes of the face hold up in flat light
        const sh = front * (0.3 * g2(ax - 0.031, 0.017, y - 0.012, 0.009) + 0.2 * g2(ax - 0.046, 0.014, y + 0.05, 0.02) + 0.24 * g2(x, 0.018, y + 0.0855, 0.004) + 0.16 * g2(ax - 0.028, 0.005, y + 0.056, 0.014) + 0.3 * g2(x, 0.022, y + 0.0668, 0.0016) + 0.2 * g2(x, 0.017, y + 0.0485, 0.004));
        r *= 1 - 0.8 * sh; gg *= 1 - sh; b *= 1 - sh;
        const pt = opts.paint && s > 0 ? opts.paint(x, y) : null; if (pt) { r *= pt[0]; gg *= pt[1]; b *= pt[2]; }
        return [r, gg, b];
      },
    });
    // eyes: eyeball (painted iris), upper and lower lids
    for (const sx of [1, -1]) {
      const ex = 0.0315 * sx, ey = 0.0035, ez = Body.frontZ(ex, ey) - 0.0094, R = 0.0152;
      const E = chain(rotY(0.12 * sx), translate(ex, ey, ez), H);
      surface(m.g('head', 'eye'), m.n(24, 8), m.n(16, 6), (u, v) => {
        const a = u * TAU, ph = Math.PI * (1 - v);
        return apply(E, [Math.sin(ph) * Math.cos(a) * R, Math.sin(ph) * Math.sin(a) * R, Math.cos(ph) * R]);
      }, { closedU: true, size: [1, 1], flip: true });
      const lid = (top: boolean) => surface(g, m.n(20, 6), m.n(9, 3), (u, v) => {
        const th = mix(-1.45, 1.45, u), q = Math.max(0, 1 - (th / 1.12) * (th / 1.12)), edge = 0.035 * sx * th - 0.05 + (top ? 0.165 : -0.265) * Math.pow(q, 0.8);
        const ph = top ? mix(1.55, edge, v) : mix(-1.5, edge, v), roll = smooth(0.7, 1, v);
        const rr = R * (1.085 - 0.06 * roll) + 0.0012 * Math.sin(Math.PI * smooth(0.6, 1, v));
        return apply(E, [Math.sin(th) * Math.cos(ph) * rr, Math.sin(ph) * rr, Math.cos(th) * Math.cos(ph) * rr]);
      }, { flip: !top, size: [0.03, 0.02], col: (_u, v) => (top ? mix(1, 0.45, smooth(0.75, 1, v)) : mix(0.95, 0.8, smooth(0.8, 1, v))) });
      lid(true); lid(false);
      // eyebrow: short hairs lying outward along the ridge
      const er = rng(sx > 0 ? 7 : 8), eh = m.g('head', 'hair');
      for (let i = 0; i < (m.detail >= 0.25 ? Math.round(150 * Math.min(1, m.detail) ** 2) : 0); i++) {
        const t = er(), a0 = mix(0.0105, 0.051, t), wd = mix(0.0042, 0.0016, t * t), y0 = browY(a0) + 0.0015 + (er() * 2 - 1) * wd, L = mix(0.006, 0.0095, er()), a1 = a0 + L, y1 = y0 + (browY(a1) - browY(a0)) + mix(0.004, -0.0008, smooth(0, 0.35, t)) * er();
        const p0: V3 = [sx * a0, y0, Body.frontZ(a0, y0) - 0.0006], p1: V3 = [sx * a1, y1, Body.frontZ(a1, y1) + 0.0004], k0 = 0.7 + 0.5 * er();
        limb(eh, apply(H, p0), apply(H, p1), q => 0.00085 * (1 - 0.75 * q), 4, 2, [0, 0, 1], { col: () => k0 });
      }
      // ear: a cupped disc with a rolled rim, tilted back
      const EarXf = chain(rotX(0.2), rotY(-0.32 * sx), translate(0.066 * sx, -0.012, -0.016), H);
      blob(g, 0.009, 0.031, 0.019, chain(translate(0.004 * sx, 0, 0), EarXf), m.n(18, 6), m.n(14, 5), d => -0.45 * Math.max(0, d[0] * sx) * g2(d[1], 0.6, d[2], 0.7));
      torus(g, 1, 0.0028, chain(rotZ90(), scale3(1, 0.029, 0.017), translate(0.009 * sx, 0.002, 0), EarXf), -0.3, 3.9, m.n(30, 8), m.n(8, 4));
    }
  }
}

const rotZ90 = (): Xf => [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

// ---------------------------------------------------------------- head profile (head space, metres)
export const HEAD_Y0 = -0.124, HEAD_Y1 = 0.124;
const HYk = [-0.112, -0.100, -0.080, -0.055, -0.030, 0.000, 0.030, 0.055];
const HW = knots(HYk, [0.047, 0.058, 0.0665, 0.0692, 0.0705, 0.0735, 0.0755, 0.0755]);
const HF = knots(HYk, [0.070, 0.0785, 0.080, 0.082, 0.0855, 0.088, 0.091, 0.089]);
const HB = knots(HYk, [0.012, 0.024, 0.046, 0.068, 0.085, 0.097, 0.103, 0.102]);
const HZ = knots(HYk, [0.022, 0.017, 0.011, 0.006, 0.002, 0.000, -0.004, -0.006]);

/** Height of the eyebrow over the eye: low at the nose, rising outward, turning down at the temple. */
const browY = (ax: number) => 0.0188 + 0.17 * (ax - 0.012) - 3.1 * (ax - 0.012) * (ax - 0.012);

/** Facial relief added along +z: a heavy brow, deep sockets, high cheekbones, hollow cheeks, a straight nose and a square chin. */
function faceDz(x: number, y: number): number {
  const ax = Math.abs(x);
  let d = 0;
  d -= 0.0145 * g2(ax - 0.032, 0.0195, y - 0.002, 0.0125);         // eye sockets
  d -= 0.005 * g2(ax - 0.0165, 0.007, y - 0.007, 0.01);            // inner corners, beside the bridge
  d += 0.0105 * g2(ax - 0.029, 0.027, y - browY(ax) - 0.001, 0.0078); // brow ridge
  d += 0.0065 * g2(x, 0.013, y - 0.021, 0.0105);                   // glabella
  d -= 0.0022 * g2(ax - 0.0065, 0.0022, y - 0.026, 0.0065);        // frown lines
  d += 0.003 * g2(ax - 0.026, 0.02, y - 0.05, 0.012);              // forehead
  const nh = (0.0105 * smooth(0.03, 0.012, y) + 0.0135 * smooth(0.014, -0.032, y)) * (1 - smooth(-0.035, -0.049, y));
  const nw = 0.0068 + 0.0056 * smooth(0.004, -0.034, y) + 0.0012 * bump(y + 0.004, 0.008);
  d += nh * Math.exp(-Math.pow(ax / nw, 3.2));                     // nose: straight, with a flat bridge
  d += 0.0042 * g2(x, 0.0085, y + 0.0335, 0.006);                  // nose tip
  d += 0.0088 * g2(ax - 0.0155, 0.0062, y + 0.0395, 0.0066);       // nostril wings
  d -= 0.0035 * g2(ax - 0.008, 0.0035, y + 0.0455, 0.0025);        // nostrils
  d += 0.0098 * g2(ax - 0.05, 0.0155, y + 0.0135, 0.0105);         // cheekbones
  d -= 0.0075 * g2(ax - 0.045, 0.0125, y + 0.05, 0.02);            // hollow cheeks
  d += 0.0045 * g2(x, 0.028, y + 0.064, 0.018);                    // the muzzle the mouth sits on
  const bow = y + 0.061 + 0.0018 * Math.exp(-Math.pow((ax - 0.006) / 0.004, 2)) - 0.0016 * Math.exp(-Math.pow(ax / 0.0025, 2));
  d += 0.0052 * g2(x, 0.021, bow, 0.0045);                         // upper lip
  d -= 0.0015 * g2(x, 0.003, y + 0.053, 0.006);                    // philtrum groove
  d -= 0.0058 * g2(x, 0.0235, y + 0.0668 + 0.0022 * Math.pow(ax / 0.022, 2), 0.0018); // mouth line, set firm
  d += 0.0068 * g2(x, 0.018, y + 0.0732, 0.0052);                  // lower lip
  d -= 0.0062 * g2(x, 0.021, y + 0.0835, 0.0045);                  // under the lip
  d += 0.0145 * Math.exp(-Math.pow(ax / 0.0255, 4) - Math.pow((y + 0.1) / 0.0125, 2)); // square chin
  d -= 0.0026 * g2(x, 0.0028, y + 0.1005, 0.008);                  // its cleft
  d -= 0.003 * g2(ax - 0.0265, 0.0045, y + 0.069, 0.005);          // mouth corners
  const ft = clamp((y + 0.036) / -0.03);
  d -= 0.0038 * Math.exp(-Math.pow((ax - mix(0.0205, 0.0315, ft)) / 0.0042, 2)) * smooth(-0.03, -0.038, y) * smooth(-0.074, -0.06, y); // nasolabial folds
  return d;
}
