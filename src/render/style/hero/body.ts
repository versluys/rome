// The human body under the kit (issue #73). Owned by the Art agent.
// Two jobs: a signed distance field (SDF) of the body, so garments and armour can be shrink-wrapped
// over it with ray casts, and the skin that shows: head and face, eyes, ears, neck, arms, gripping
// hands, legs and shoes. Proportions are an adult man of about 1.78 m, roughly 7.5 heads tall.
import { add, apply, bump, capped, chain, clamp, cross, dot, Geo, len, lerp3, mix, norm, rotX, rotY, smin, smooth, sub, surface, TAU, translate, mul, blob, torus, scale3, basis, denseAt, denseNear } from './geom';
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
const TW = knots(TY, [0.158, 0.166, 0.153, 0.141, 0.146, 0.160, 0.174, 0.180, 0.166, 0.114, 0.060]);
const TF = knots(TY, [0.098, 0.102, 0.102, 0.098, 0.103, 0.114, 0.121, 0.116, 0.100, 0.078, 0.056]);
const TB = knots(TY, [0.110, 0.118, 0.098, 0.089, 0.093, 0.102, 0.108, 0.108, 0.098, 0.078, 0.056]);
const TZ = knots(TY, [0.000, -0.006, 0.004, 0.010, 0.012, 0.012, 0.008, 0.000, -0.008, -0.014, -0.014]);
export const TORSO_Y0 = TY[0]!, TORSO_Y1 = TY[TY.length - 1]!;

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
      { a: P.shoulderR, b: P.elbowR, ra: 0.052, rb: 0.04 }, { a: P.elbowR, b: P.handR.wrist, ra: 0.042, rb: 0.029 },
      { a: P.shoulderL, b: P.elbowL, ra: 0.052, rb: 0.04 }, { a: P.elbowL, b: P.handL.wrist, ra: 0.042, rb: 0.029 },
      { a: P.neck, b: add(P.head, [0, -0.07, -0.015]), ra: 0.058, rb: 0.054 },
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
      return 0.049 + 0.004 * side + 0.007 * bump(t - 0.55, 0.12) * Math.pow(front, 6) + 0.004 * bump(t - 0.4, 0.3) * Math.pow(Math.max(0, Math.abs(d[0]) * 0.7 + d[2] * 0.7), 4);
    }, m.n(28, 8), m.n(12, 3), [0, 0, 1]);
  }

  /** Upper arm from fraction `from` (0 = shoulder) to the elbow, forearm, and an elbow cap. */
  arm(m: Model, side: 1 | -1, from = 0, bone: Bone = 'torso'): void {
    const P = this.pose, sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL, wr = (side > 0 ? P.handR : P.handL).wrist;
    const out: V3 = [side, 0, 0], g = m.g(bone, 'skin');
    limb(g, lerp3(sh, el, from), el, (t0, d) => {
      const t = mix(from, 1, t0), o = Math.max(0, dot(d, out)), f = Math.max(0, d[2]), b = Math.max(0, -d[2]);
      return mix(0.049, 0.039, t) + 0.013 * bump(t - 0.12, 0.14) * o + 0.009 * bump(t - 0.55, 0.22) * f * f + 0.007 * bump(t - 0.38, 0.22) * b;
    }, m.n(28, 8), m.n(18, 3), [0, 0, 1]);
    const up: V3 = [0, 1, 0];
    limb(g, el, wr, (t, d) => {
      const top = Math.max(0, dot(d, up)), o = Math.max(0, dot(d, out));
      return mix(0.04, 0.026, smooth(0, 1, t)) * (1 + 0.18 * Math.abs(dot(d, out))) + 0.01 * bump(t - 0.2, 0.2) * (top * 0.6 + o * 0.6);
    }, m.n(28, 8), m.n(20, 3), up);
    blob(g, 0.036, 0.036, 0.036, translate(el[0], el[1], el[2]), m.n(16, 6), m.n(10, 4));
  }

  /** A hand closed around the grip of the pose: palm, four curled fingers and a thumb over them. */
  hand(m: Model, side: 1 | -1, bone: Bone = 'torso', mat: MatKey = 'skin'): void {
    const { C, g, e1, e2, r } = this.grip(side), geo = m.g(bone, mat);
    const wr = (side > 0 ? this.pose.handR : this.pose.handL).wrist;
    const around = (th: number, rad: number, s: number): V3 => add(add(C, mul(g, s)), add(mul(e1, Math.cos(th) * rad), mul(e2, Math.sin(th) * rad)));
    // palm and the heel of the thumb
    const P0 = add(add(wr, mul(e2, 0.046)), mul(e1, 0.004));
    blob(geo, 0.043, 0.05, 0.017, basis(g, e2, e1, P0), m.n(22, 8), m.n(14, 5));
    blob(geo, 0.02, 0.03, 0.016, basis(g, e2, e1, add(add(P0, mul(g, 0.022)), add(mul(e2, -0.018), mul(e1, -0.004)))), m.n(14, 6), m.n(10, 4));
    // fingers: index on the thumb side
    const F = [[0.026, 0.0094, 1], [0.005, 0.0099, 1.04], [-0.016, 0.0093, 0.98], [-0.035, 0.0082, 0.86]] as const;
    for (const [s, fr, ln] of F) {
      const th0 = 0.85, th1 = mix(th0, 4.35, ln * 0.97), rk = r + 0.024, ro = r + fr * 0.95;
      const path = (t: number): V3 => {
        const th = mix(th0, th1, t), rad = mix(rk, ro, smooth(0, 0.35, t));
        return around(th, rad, s * (1 - 0.15 * t));
      };
      surface(geo, m.n(10, 5), m.n(18, 4), (u, t) => {
        const p = path(t), T = norm(sub(path(Math.min(1, t + 0.01)), path(Math.max(0, t - 0.01))));
        let N = norm(sub(p, add(C, mul(g, dot(sub(p, C), g))))); N = norm(sub(N, mul(T, dot(N, T))));
        const B = cross(T, N), a = u * TAU;
        const knuckle = 1 + 0.16 * bump(t - 0.02, 0.06) + 0.1 * bump(t - 0.45, 0.06) + 0.07 * bump(t - 0.74, 0.05);
        const rr = fr * knuckle * capped(t, 0.001, 0.07) * mix(1.05, 0.85, t) * (1 - 0.18 * Math.max(0, -Math.sin(a)));
        return add(p, add(mul(B, Math.cos(a) * rr), mul(N, Math.sin(a) * rr)));
      }, { closedU: true, size: [0.06, 0.1], col: (_u, t) => (t > 0.9 ? [1.04, 0.9, 0.88] : 1) });
    }
    // thumb: from the heel of the palm, around the other way, over the index finger
    const thPath = (t: number): V3 => {
      const base = add(add(P0, mul(g, 0.03)), add(mul(e2, -0.022), mul(e1, -0.004)));
      const th = mix(0.25, -2.55, smooth(0.15, 1, t)), rad = r + 0.013, wrap = around(th, rad, 0.044);
      return lerp3(base, wrap, smooth(0, 0.45, t));
    };
    surface(geo, m.n(10, 5), m.n(16, 4), (u, t) => {
      const p = thPath(t), T = norm(sub(thPath(Math.min(1, t + 0.01)), thPath(Math.max(0, t - 0.01))));
      let N = norm(sub(g, mul(T, dot(g, T)))); const B = cross(T, N), a = u * TAU;
      N = norm(N);
      const rr = 0.0118 * (1 + 0.12 * bump(t - 0.55, 0.08)) * capped(t, 0.001, 0.08) * mix(1.15, 0.9, t);
      return add(p, add(mul(B, Math.cos(a) * rr), mul(N, Math.sin(a) * rr * 0.85)));
    }, { closedU: true, size: [0.06, 0.1] });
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
  head(m: Model, opts: { stubble?: number; brow?: number; iris?: V3 } = {}): void {
    const H = this.headXf, g = m.g('head', 'skin'), stub = opts.stubble ?? 0, brow = opts.brow ?? 0.35;
    surface(g, m.n(150, 16), m.n(120, 12), (u, v) => apply(H, Body.headRaw(u * TAU, mix(HEAD_Y0, HEAD_Y1, v))), {
      closedU: true, size: [0.5, 0.25], warpU: denseAt(0.25, 0.55), warpV: denseNear(0.43, 0.45),
      col: (u, v) => {
        const a = u * TAU, y = mix(HEAD_Y0, HEAD_Y1, v), p = Body.headRaw(a, y), x = p[0], ax = Math.abs(x), s = Math.sin(a);
        const front = smooth(0.2, 0.7, s);
        const lip = (g2(x, 0.019, y + 0.061, 0.0048) + g2(x, 0.017, y + 0.073, 0.0055)) * front;
        const cheek = g2(ax - 0.045, 0.02, y + 0.02, 0.02) * front;
        const ey = 0.032 - 22 * (ax - 0.028) * (ax - 0.028);
        const browk = g2(ax - 0.03, 0.019, y - ey, 0.0045) * front * smooth(0.002, 0.012, ax);
        const lidk = g2(ax - 0.031, 0.016, y - 0.008, 0.01) * front;
        const nos = g2(ax - 0.008, 0.004, y + 0.044, 0.003) * front;
        const jaw = stub * smooth(-0.04, -0.07, y) * smooth(-0.2, 0.4, s) * (1 - 0.8 * lip) + stub * 0.8 * g2(x, 0.022, y + 0.053, 0.006) * front;
        let r = 1, gg = 1, b = 1;
        r *= 1 - 0.22 * lip; gg *= 1 - 0.42 * lip; b *= 1 - 0.36 * lip;
        r *= 1 + 0.02 * cheek; gg *= 1 - 0.07 * cheek; b *= 1 - 0.06 * cheek;
        const bk = 1 - (1 - brow) * browk; r *= bk; gg *= bk; b *= bk;
        r *= 1 - 0.1 * lidk; gg *= 1 - 0.16 * lidk; b *= 1 - 0.13 * lidk;
        r *= 1 - 0.6 * nos; gg *= 1 - 0.65 * nos; b *= 1 - 0.65 * nos;
        r *= 1 - 0.28 * jaw; gg *= 1 - 0.25 * jaw; b *= 1 - 0.18 * jaw;
        return [r, gg, b];
      },
    });
    // eyes: eyeball (painted iris), upper and lower lids
    for (const sx of [1, -1]) {
      const ex = 0.031 * sx, ey = 0.006, ez = Body.frontZ(ex, ey) - 0.0068, R = 0.0118;
      const E = chain(rotY(0.12 * sx), translate(ex, ey, ez), H);
      surface(m.g('head', 'eye'), m.n(24, 8), m.n(16, 6), (u, v) => {
        const a = u * TAU, ph = Math.PI * (1 - v);
        return apply(E, [Math.sin(ph) * Math.cos(a) * R, Math.sin(ph) * Math.sin(a) * R, Math.cos(ph) * R]);
      }, { closedU: true, size: [1, 1], flip: true });
      const lid = (top: boolean) => surface(g, m.n(20, 6), m.n(9, 3), (u, v) => {
        const th = mix(-1.45, 1.45, u), edge = top ? 0.2 + 0.18 * th * th / 2.1 : -0.42 - 0.12 * th * th / 2.1;
        const ph = top ? mix(1.55, edge, v) : mix(-1.5, edge, v), roll = smooth(0.7, 1, v);
        const rr = R * (1.085 - 0.06 * roll) + 0.0012 * Math.sin(Math.PI * smooth(0.6, 1, v));
        return apply(E, [Math.sin(th) * Math.cos(ph) * rr, Math.sin(ph) * rr, Math.cos(th) * Math.cos(ph) * rr]);
      }, { flip: !top, size: [0.03, 0.02], col: (_u, v) => (top ? mix(1, 0.45, smooth(0.75, 1, v)) : mix(0.95, 0.8, smooth(0.8, 1, v))) });
      lid(true); lid(false);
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
const HW = knots(HYk, [0.036, 0.046, 0.057, 0.063, 0.067, 0.071, 0.074, 0.075]);
const HF = knots(HYk, [0.066, 0.076, 0.079, 0.082, 0.086, 0.088, 0.090, 0.088]);
const HB = knots(HYk, [0.012, 0.024, 0.046, 0.068, 0.085, 0.097, 0.103, 0.102]);
const HZ = knots(HYk, [0.022, 0.017, 0.011, 0.006, 0.002, 0.000, -0.004, -0.006]);

/** Facial relief added along +z: sockets, brow, nose, lips, chin, cheekbones. */
function faceDz(x: number, y: number): number {
  const ax = Math.abs(x);
  let d = 0;
  d -= 0.0115 * g2(ax - 0.031, 0.017, y - 0.006, 0.011);           // eye sockets
  d += 0.0055 * g2(ax - 0.027, 0.026, y - 0.027, 0.0085);          // brow ridge
  d += 0.004 * g2(x, 0.011, y - 0.016, 0.01);                      // glabella
  const nh = 0.023 * smooth(0.016, -0.03, y) * (1 - smooth(-0.033, -0.05, y));
  const nw = 0.008 + 0.009 * smooth(0.004, -0.034, y);
  d += nh * Math.exp(-Math.pow(ax / nw, 2.4));                     // nose
  d += 0.0045 * g2(x, 0.009, y + 0.033, 0.006);                    // nose tip
  d += 0.0095 * g2(ax - 0.0155, 0.0068, y + 0.039, 0.0068);        // nostril wings
  d -= 0.0035 * g2(ax - 0.008, 0.0035, y + 0.045, 0.0025);         // nostrils
  const bow = y + 0.0605 + 0.0022 * Math.exp(-Math.pow((ax - 0.006) / 0.004, 2)) - 0.002 * Math.exp(-Math.pow(ax / 0.0025, 2));
  d += 0.0068 * g2(x, 0.019, bow, 0.0052);                          // upper lip with a cupid's bow
  d -= 0.0015 * g2(x, 0.003, y + 0.053, 0.006);                     // philtrum groove
  d -= 0.0052 * g2(x, 0.021, y + 0.0665 - 0.0025 * Math.pow(ax / 0.02, 2), 0.0019);  // mouth line, corners turned
  d += 0.0078 * g2(x, 0.017, y + 0.0735, 0.0058);                  // lower lip
  d -= 0.0042 * g2(x, 0.02, y + 0.084, 0.0048);                    // under the lip
  d += 0.0105 * Math.exp(-Math.pow(ax / 0.022, 4) - Math.pow((y + 0.097) / 0.012, 2)); // square chin
  d += 0.006 * g2(ax - 0.049, 0.016, y + 0.008, 0.012);            // cheekbones
  d -= 0.0028 * g2(ax - 0.024, 0.0045, y + 0.067, 0.0045);         // mouth corners
  d -= 0.0022 * g2(ax - 0.024, 0.005, y + 0.035, 0.016);           // nasolabial fold
  return d;
}
