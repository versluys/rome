// The four elite units (#359; Eric, Dec 26: "All four picks: A, D, G and J"). Owned by the Art agent.
// men.ts calls these where a figure's description asks for them. Each is what its people already do,
// taken one step too far (docs/units/elite-options.md). All designs are original.
//   Sealed Men (Almadena): a man closed into iron hoops, with a pot helm full of holes. Nothing else.
//   The Mourned (Morivik): bodies painted like the orca of their banner, limed hair, a club of yew and whalebone.
import { Body, knots } from '../hero/body';
import type { Pose } from '../hero/model';
import { facing } from '../hero/parts';
import { add, apply, basis, blob, bump, capped, clamp, cross, curve, dot, lathe, lerp3, mix, mul, norm, smooth, spline, sub, surface, TAU, torus, translate, tube } from './shapes';
import type { V3, Xf } from './shapes';
import type { Fig } from './fig';
import { sunBoss } from './gear';
import type { N } from './gear';

// ------------------------------------------------------------------ rest poses
const SHO_R: V3 = [0.226, 1.413, -0.015], SHO_L: V3 = [-0.226, 1.413, -0.015], ARM = [0.285, 0.262] as const;
const HEADS = { neck: [0, 1.47, -0.02] as V3, head: [0, 1.655, 0.02] as V3, headYaw: 0, headPitch: 0 };
/** An arm whose fist closes round C on a shaft along axis g: finds the wrist and the elbow for it. */
function clasped(side: 1 | -1, C: V3, axis: V3, r: number, pole: V3): { elbow: V3; hand: { wrist: V3; axis: V3; r: number } } {
  const S = side > 0 ? SHO_R : SHO_L, g = norm(axis); let w = C, e: V3 = S;
  for (let i = 0; i < 40; i++) {
    const v = sub(w, S), d = Math.min(Math.hypot(...v), ARM[0] + ARM[1] - 0.003), u = norm(v), x = (ARM[0] ** 2 - ARM[1] ** 2 + d * d) / (2 * d), q = norm(sub(pole, mul(u, dot(pole, u))));
    e = add(add(S, mul(u, x)), mul(q, Math.sqrt(Math.max(0, ARM[0] ** 2 - x * x))));
    let f = sub(w, e); f = norm(sub(f, mul(g, dot(f, g)))); const p = mul(norm(cross(g, f)), side), at = add(add(w, mul(f, 0.072)), mul(p, -(r + 0.011)));
    w = add(w, mul(sub(C, at), 0.7));
  }
  return { elbow: e, hand: { wrist: w, axis: g, r } };
}
const arms = (R: ReturnType<typeof clasped>, L: ReturnType<typeof clasped>): Pick<Pose, 'shoulderR' | 'shoulderL' | 'elbowR' | 'elbowL' | 'handR' | 'handL'> => ({ shoulderR: SHO_R, shoulderL: SHO_L, elbowR: R.elbow, handR: R.hand, elbowL: L.elbow, handL: L.hand });

/** How the Mourned hold the club at rest: across the body, the left fist this far below the right. */
export const CLUB = { c: [0.05, 1.20, 0.36] as V3, g: norm([0.72, 0.68, -0.08]), left: -0.22, r: 0.0185 } as const;
/** The horn bow of the Whistling Bows at rest: where the fist holds it, its long axis, half its length and how far the string stands behind the grip. */
export const HORN = { c: [-0.44, 1.17, 0.27] as V3, g: norm([-0.20, 0.92, 0.30]), half: 0.60, brace: 0.17 } as const;
/** The way an arrow leaves the bow at rest. */
export const HORN_OUT: V3 = norm(sub([0, 0, 1], mul(HORN.g, HORN.g[2])));
export const ELITE_POSES = {
  /** Feet apart, both arms held off the iron. */
  pillar: { ...HEADS, ...arms(clasped(1, [0.455, 1.03, 0.20], [0.10, 0.92, 0.36], 0.0175, [0.7, -0.4, -0.6]), clasped(-1, [-0.455, 0.965, 0.12], [0.05, 0.20, 1], 0.017, [-0.7, -0.4, -0.6])),
    hipR: [0.105, 0.94, 0], kneeR: [0.145, 0.515, 0.02], ankleR: [0.165, 0.085, -0.04], footYawR: 0.22, hipL: [-0.105, 0.94, 0], kneeL: [-0.145, 0.515, 0.04], ankleL: [-0.165, 0.085, 0.05], footYawL: -0.20 },
  /** Behind the machine, both fists on bars that lie across. motion.ts bends him down to it. */
  bolt: { ...HEADS, ...arms(clasped(1, [0.20, 1.14, 0.36], [1, 0, 0.05], 0.016, [0.8, -0.8, -0.3]), clasped(-1, [-0.20, 1.14, 0.36], [1, 0, -0.05], 0.016, [-0.8, -0.8, -0.3])),
    hipR: [0.095, 0.94, 0], kneeR: [0.115, 0.515, 0.0], ankleR: [0.13, 0.085, -0.12], footYawR: 0.32, hipL: [-0.095, 0.94, 0], kneeL: [-0.11, 0.525, 0.10], ankleL: [-0.12, 0.085, 0.11], footYawL: -0.10 },
  /** In the saddle, the bow upright in the left fist, the right on the reins. */
  rideBow: { ...HEADS, ...arms(clasped(1, [0.10, 1.10, 0.33], [0.7, 0.5, 0.2], 0.014, [0.8, -0.8, -0.3]), clasped(-1, HORN.c, HORN.g, 0.0155, [-0.8, -0.7, -0.3])),
    hipR: [0.10, 0.92, 0.0], kneeR: [0.335, 0.60, 0.24], ankleR: [0.335, 0.19, 0.10], footYawR: 0.25, hipL: [-0.10, 0.92, 0.0], kneeL: [-0.335, 0.60, 0.24], ankleL: [-0.335, 0.19, 0.10], footYawL: -0.25 },
  maul: { ...HEADS, ...arms(clasped(1, CLUB.c, CLUB.g, CLUB.r, [0.8, -0.7, -0.2]), clasped(-1, add(CLUB.c, mul(CLUB.g, CLUB.left)), CLUB.g, CLUB.r, [-0.8, -0.7, -0.2])),
    hipR: [0.095, 0.94, 0], kneeR: [0.115, 0.515, 0.0], ankleR: [0.135, 0.085, -0.13], footYawR: 0.35, hipL: [-0.095, 0.94, 0], kneeL: [-0.11, 0.525, 0.12], ankleL: [-0.125, 0.085, 0.13], footYawL: -0.08 },
} satisfies Record<string, Pose>;
export type EliteStance = keyof typeof ELITE_POSES;

// ------------------------------------------------------------------ Sealed Men
/** Iron hoops: each stands proud at its lower edge and slips under the next one up. x counts hoops. */
const lap = (x: number): number => 1 - (x - Math.floor(x));
/** How dark the gap between two hoops is painted: far off a hoop is a pixel high, and black lines would put out the shine. */
let GAP = 0.26;
const seam = (x: number): number => { const f = x - Math.floor(x); return f > 0.84 ? GAP : mix(1.06, 0.80, f / 0.84); };
const TRUNK_W = knots([0.90, 1.00, 1.12, 1.24, 1.34, 1.42, 1.48], [0.250, 0.247, 0.250, 0.262, 0.274, 0.262, 0.200]), TRUNK_F = knots([0.90, 1.00, 1.12, 1.24, 1.34, 1.42, 1.48], [0.186, 0.190, 0.200, 0.212, 0.214, 0.190, 0.145]), TRUNK_B = knots([0.90, 1.00, 1.12, 1.24, 1.34, 1.42, 1.48], [0.172, 0.168, 0.170, 0.180, 0.184, 0.172, 0.140]);
const pow = (c: number, e: number): number => Math.sign(c) * Math.pow(Math.abs(c), e);

/** The whole man, closed in: no skin, no cloth, one sun. */
export function sealedMan(m: Fig, b: Body, P: Pose, n: N, lod: number): void {
  GAP = [0.26, 0.55, 0.80][lod]!;
  const HOOP = 0.081, trunk = (a: number, y: number, off = 0): V3 => { const s = Math.sin(a); return [(TRUNK_W(y) + off) * pow(Math.cos(a), 0.88), y, 0.004 + ((s > 0 ? TRUNK_F : TRUNK_B)(y) + off) * pow(s, 0.88)]; };
  m.at('torso');
  surface(m.p('plate'), n(84), n(90), (u, v) => { const y = mix(0.915, 1.475, v); return trunk(u * TAU, y, 0.013 * lap(y / HOOP)); }, { closedU: true, size: [1.6, 0.56], col: (_u, v) => seam(mix(0.915, 1.475, v) / HOOP) });
  // hoops from the hips to the knee, wide enough to walk in
  const hem = 0.560, bell = (a: number, y: number, off = 0): V3 => { const k = clamp((1.0 - y) / (1.0 - hem)), s = Math.sin(a); return [(0.256 + 0.058 * k + off) * pow(Math.cos(a), 0.9), y, 0.004 + ((s > 0 ? 0.196 + 0.064 * k : 0.172 + 0.050 * k) + off) * pow(s, 0.9)]; };
  surface(m.at('bell').p('plate'), n(84), n(64), (u, v) => { const y = mix(hem, 0.985, v); return bell(u * TAU, y, 0.013 * lap((y - hem) / 0.085)); }, { closedU: true, size: [1.7, 0.42], col: (_u, v) => seam(mix(0, 0.985 - hem, v) / 0.085) });
  tube(m.p('plate'), t => bell(t * TAU, hem, 0.012), () => 0.011, n(7), n(60), [0, 1, 0]);
  lining(m, n(28), n(4), (u, v) => bell(u * TAU, mix(hem, 0.80, v), -0.008));

  m.at('chest');
  // the collar goes up inside the helm, so there is no gap to see him by
  surface(m.p('plate'), n(52), n(18), (u, v) => { const a = u * TAU, y = mix(1.425, 1.575, v), k = Math.pow(v, 0.7), s = Math.sin(a), o = 0.012 * lap(v * 2.2); return [(mix(0.232, 0.112, k) + o) * Math.cos(a), y, -0.004 + ((s > 0 ? mix(0.180, 0.124, k) : mix(0.168, 0.112, k)) + o) * s]; }, { closedU: true, size: [0.9, 0.17], col: (_u, v) => seam(v * 2.2) });
  sunBoss(m, trunk(Math.PI / 2, 1.265, 0.012), lod === 2 ? 1.75 : 1.5, n);
  if (lod < 2) for (const s of [1, -1]) for (let k = 0; k < 6; k++) { const y = 0.955 + k * HOOP, a = Math.PI / 2 + s * 1.02; blob(m.p('rivet'), 0.0105, 0.0105, 0.0075, basisAt(trunk(a, y, 0.014), [Math.cos(a), 0, Math.sin(a)]), n(8), n(5)); }

  for (const s of [1, -1] as const) {
    // a round cap over each shoulder, in three lames
    const o = norm([s * 0.60, 0.80, 0.02]), x = norm(cross(o, [0, 0, 1])), z = cross(x, o), c: V3 = [s * 0.242, 1.388, -0.008], cap = (u: number, v: number): V3 => { const a = u * TAU, th = v * 1.72, r = 0.138 + 0.010 * lap(1 - v * 3.02), q = Math.sin(th) * r; return add(c, add(mul(o, Math.cos(th) * r * 0.94), add(mul(x, Math.cos(a) * q), mul(z, Math.sin(a) * q * 1.08)))); };
    surface(m.at('pelt').p('plate'), n(40), n(30), cap, { closedU: true, size: [0.6, 0.25], col: (_u, v) => seam(1 - v * 3.02) });
    blob(m.p('rivet'), 0.017, 0.017, 0.017, translate(...cap(0, 0)), n(10), n(6));
    // hooped sleeves, a cop on the elbow, a bell cuff and an iron fist
    const arm = m.at(s > 0 ? 'armR' : 'armL'), el = s > 0 ? P.elbowR : P.elbowL, W = arm.p('plate');
    for (const [seg, t0, t1, k] of [[0, 0.20, 1, 4], [1, 0.02, 0.86, 4]] as const) surface(W, n(26), n(30), (u, v) => b.round(s, seg, mix(t0, t1, v), u * TAU, 0.020 + 0.012 * lap(1 - v * k)).p, { closedU: true, size: [0.4, 0.26], col: (_u, v) => seam(1 - v * k) });
    blob(W, 0.078, 0.078, 0.082, translate(...el), n(18), n(12));
    surface(W, n(26), n(7), (u, v) => b.round(s, 1, mix(0.70, 1.02, v), u * TAU, 0.022 + 0.030 * v * v).p, { closedU: true, size: [0.4, 0.1], col: (_u, v) => mix(1.06, 0.9, v) });
    lining(arm, n(16), 2, (u, v) => b.round(s, 1, mix(0.86, 0.985, v), u * TAU, 0.028).p);
    b.hand(m.at(s > 0 ? 'handR' : 'handL'), s);
    // legs: hooped thigh and shin, a cop on the knee, an iron shoe in lames
    const leg = m.at(s > 0 ? 'legR' : 'legL'), hip = s > 0 ? P.hipR : P.hipL, kn = s > 0 ? P.kneeR : P.kneeL, an = s > 0 ? P.ankleR : P.ankleL, L = leg.p('plate');
    const hose = (a0: V3, b0: V3, r: (t: number, back: number) => number, k: number): void => { const T = norm(sub(b0, a0)), F = norm(sub([0, 0, 1], mul(T, T[2]))), B = cross(T, F); surface(L, n(26), n(26), (u, t) => { const g = u * TAU, q = r(t, Math.max(0, -Math.sin(g))) + 0.010 * lap(1 - t * k); return add(lerp3(a0, b0, t), add(mul(B, Math.cos(g) * q), mul(F, Math.sin(g) * q))); }, { closedU: true, size: [0.5, 0.4], col: (_u, t) => seam(1 - t * k) }); };
    hose(lerp3(hip, kn, 0.45), kn, t => mix(0.098, 0.084, t), 2);
    hose(kn, add(an, [0, -0.005, 0]), (t, back) => mix(0.080, 0.060, smooth(0.1, 0.9, t)) + 0.014 * bump(t - 0.32, 0.2) * back + 0.012 * smooth(0.86, 1, t), 4);
    blob(L, 0.092, 0.080, 0.096, translate(kn[0], kn[1], kn[2] + 0.010), n(20), n(12));
    const f = m.at(s > 0 ? 'footR' : 'footL'); shoeOf(f, b, s);
  }
  potHelm(m.at('head'), b.headXf, n, lod);
}
/** The dark inside of an open end of iron, seen from below. */
function lining(m: Fig, nu: number, nv: number, f: (u: number, v: number) => V3): void {
  const g = m.p('hole'), v0 = g.nrm.length, i0 = g.idx.length; surface(g, nu, nv, f, { closedU: true });
  for (let i = v0; i < g.nrm.length; i++) g.nrm[i] = -g.nrm[i]!;
  for (let i = i0; i < g.idx.length; i += 3) { const a = g.idx[i]!; g.idx[i] = g.idx[i + 1]!; g.idx[i + 1] = a; }
}
const basisAt = (p: V3, out: V3): Xf => facing(out, p);

/** An iron shoe: the hero's shoe, taller and squarer, with three lames over the toes. */
function shoeOf(f: Fig, b: Body, s: 1 | -1): void {
  const P = b.pose, an = s > 0 ? P.ankleR : P.ankleL, yaw = s > 0 ? P.footYawR : P.footYawL, fd: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], fx: V3 = [fd[2], 0, -fd[0]], heel = add([an[0], 0, an[2]], mul(fd, -0.075));
  const W = knots([0, 0.2, 0.45, 0.72, 0.9, 1], [0.044, 0.050, 0.052, 0.060, 0.054, 0.030]), H = knots([0, 0.24, 0.40, 0.58, 0.82, 1], [0.135, 0.135, 0.112, 0.084, 0.064, 0.044]);
  surface(f.p('plate'), f.n(30, 6), f.n(34, 5), (u, t) => { const a = u * TAU, cap = capped(t, 0.07, 0.05), up = Math.max(0, Math.sin(a)), o = t > 0.42 ? 0.006 * lap((t - 0.42) * 6) * up : 0, hh = H(t) * 0.5; return add(add(add(heel, mul(fd, 0.315 * t)), mul(fx, pow(Math.cos(a), 0.6) * W(t) * cap)), [0, 0.004 + hh + pow(Math.sin(a), 0.7) * hh * Math.max(cap, 0.25) + o, 0]); }, { closedU: true, size: [0.35, 0.3], col: (_u, t) => (t > 0.42 ? seam((t - 0.42) * 6) : 1) });
}

/** The pot: a riveted drum with a flat crown. He sees and breathes through holes. */
function potHelm(m: Fig, H: Xf, n: N, lod: number): void {
  const R = knots([0, 0.05, 0.12, 0.50, 0.70, 0.84, 0.94, 1], [1.13, 1.12, 1.045, 1.0, 0.985, 0.90, 0.58, 0]), Y = knots([0, 0.05, 0.12, 0.50, 0.70, 0.84, 0.94, 1], [-0.168, -0.156, -0.130, 0.030, 0.104, 0.150, 0.170, 0.175]);
  const raw = (a: number, y: number, r: number): V3 => { const s = Math.sin(a), keel = 0.016 * Math.pow(Math.max(0, s), 10) * smooth(0.12, 0.03, y); return [0.122 * r * Math.cos(a), y, 0.004 + ((s > 0 ? 0.136 : 0.130) * r + keel) * s]; }, at = (a: number, v: number): V3 => apply(H, raw(a, Y(v), R(v)));
  surface(m.p('plate'), n(60), n(40), (u, v) => at(u * TAU, v), { closedU: true, size: [0.8, 0.45], col: (_u, v) => (v < 0.06 ? 0.8 : 1) });
  const rAt = (y: number): number => { let lo = 0, hi = 0.9; for (let i = 0; i < 24; i++) { const k = (lo + hi) / 2; if (Y(k) < y) lo = k; else hi = k; } return R(lo); };
  // straps of darker iron: round the brow, down the face and over the crown
  const flat = (w: number, d: number) => (_t: number, a: number): number => 1 / Math.hypot(Math.cos(a) / w, Math.sin(a) / d);
  tube(m.p('strap'), t => apply(H, raw(t * TAU, 0.056, rAt(0.056) + 0.055)), flat(0.0075, 0.014), n(8), n(56), [0, 1, 0]);
  for (const s of [1, -1]) tube(m.p('strap'), t => { const v = mix(0.985, s > 0 ? 0.10 : 0.06, t), a = s > 0 ? Math.PI / 2 : -Math.PI / 2; return apply(H, raw(a, Y(v), R(v) + 0.045)); }, flat(0.0075, 0.0145), n(8), n(26), [1, 0, 0]);
  tube(m.p('plate'), t => apply(H, raw(t * TAU, -0.163, 1.13)), () => 0.0095, n(7), n(52), [0, 1, 0]);
  if (lod < 2) for (let k = 0; k < 14; k++) { const a = (k + 0.5) / 14 * TAU, p = apply(H, raw(a, 0.056, rAt(0.056) + 0.105)); blob(m.p('rivet'), 0.0078, 0.0078, 0.0060, basisAt(p, [Math.cos(a), 0, Math.sin(a)]), n(8), n(5)); }
  const HOLES: readonly (readonly [number, number, number])[] = lod === 2 ? [[0.050, 0.008, 0.024], [0.046, -0.070, 0.020]] : [[0.034, 0.018, 0.0112], [0.061, 0.018, 0.0112], [0.085, 0.018, 0.0105], [0.047, -0.010, 0.0112], [0.074, -0.010, 0.0105], [0.030, -0.052, 0.0080], [0.052, -0.052, 0.0080], [0.074, -0.052, 0.0080], [0.041, -0.074, 0.0080], [0.063, -0.074, 0.0080], [0.030, -0.096, 0.0080], [0.052, -0.096, 0.0080]];
  for (const [x, y, r] of HOLES) for (const s of [1, -1]) {
    const k = rAt(y), a = Math.acos(clamp((s * x) / (0.122 * k), -1, 1)), out = norm([Math.cos(a) / 0.122, 0, Math.sin(a) / 0.136]), M = basisAt(apply(H, add(raw(a, y, k), mul(out, 0.0016))), out);
    surface(m.p('hole'), lod === 2 ? 5 : lod ? 6 : 9, 1, (u, v) => apply(M, [Math.cos(u * TAU) * r * v, Math.sin(u * TAU) * r * v, 0.0012 * (1 - v)]), { closedU: true, inside: apply(H, [0, y, 0]) });
  }
  // the smith lifts it off by this ring
  if (lod < 2) torus(m.p('strap'), 0.021, 0.0052, basis([0, 0, 1], [1, 0, 0], [0, 1, 0], apply(H, [0, 0.196, 0.0])), 0, TAU, n(18), n(6));
}

/** A smith's cleaver: a square iron blade on a short haft, a hammer behind it. */
export function cleaver(m: Fig, C: V3, d: V3, n: N, fat: number): void {
  const at = (s: number): V3 => add(C, mul(d, s)), w = norm(sub([0, 0, 1], mul(d, d[2]))), th = cross(d, w);
  tube(m.p('shaft'), t => at(mix(-0.20, 0.60, t)), () => 0.0175 * Math.min(fat, 1.5), n(8), n(6), w);
  for (const [s0, s1, r] of [[-0.235, -0.16, 0.025], [0.27, 0.33, 0.022], [0.575, 0.635, 0.024]] as const) tube(m.p('strap'), t => at(mix(s0, s1, t)), t => r * Math.min(fat, 1.4) * capped(t, 0.15, 0.2), n(8), n(5), w);
  const X = curve([0.006, 0.09, 0.17, 0.235]), HH = knots([0, 0.2, 0.55, 1], [0.050, 0.062, 0.108, 0.142]), TH = knots([0, 0.35, 0.86, 1], [0.024, 0.015, 0.011, 0.001]);
  surface(m.p('plate'), n(36), n(16), (u, v) => { const a = u * TAU; return add(add(at(0.455 + pow(Math.cos(a), 0.45) * HH(v)), mul(w, X(v))), mul(th, pow(Math.sin(a), 0.6) * TH(v) * fat)); }, { closedU: true, size: [0.4, 0.25], col: (_u, v) => (v > 0.84 ? 1.1 : 0.66) });
  tube(m.p('strap'), t => add(at(0.455), mul(w, mix(0.01, -0.105, t))), (t, a) => (1.0 + 0.18 * smooth(0.6, 0.9, t)) * capped(t, 0.01, 0.12) / Math.pow(Math.pow(Math.abs(Math.cos(a)) / 0.040, 5) + Math.pow(Math.abs(Math.sin(a)) / 0.040, 5), 0.2), n(14), n(8), d);
}

// ------------------------------------------------------------------ the Mourned
const NIGHT: V3 = [0.075, 0.078, 0.095], CHALK: V3 = [1, 1, 1];
const wave = (p: V3): number => 0.55 * Math.sin(p[1] * 31 + p[0] * 9) + 0.45 * Math.sin(p[1] * 67 + p[2] * 23 + 1.3);
/**
 * The paint: the orca of Morivik's banner laid on a man, and nothing else. White throat, breast and belly, black back, a lobe
 * of white running back over each hip. The face is a dead man's, chalk with soot round the eyes. Put on by hand, so the edges
 * run in streaks. Invented for this game (docs/units/elite-options.md, "Invented, not borrowed").
 */
function orca(part: string, p: V3, head: V3): V3 {
  const streak = 0.010 * wave(p);
  if (part === 'neck') return p[2] - head[2] < -0.045 + streak ? NIGHT : CHALK;
  if (part === 'head') { // a dead man's face: chalk, the eyes hollowed with soot, and two lines of it run down to the jaw
    const x = Math.abs(p[0]), y = p[1] - head[1], z = p[2] - head[2];
    if (z < 0.01 + streak && y < 0.03) return NIGHT; // the back of the head and the ears
    if (z > 0 && Math.hypot((x - 0.034) / 0.026, (y - 0.006 + 0.10 * (x - 0.034)) / 0.0175) < 1 + 6 * streak) return NIGHT;
    if (z > 0 && y < 0.004 && y > -0.098 && Math.abs(x - 0.036 - 0.05 * y) < 0.0062 * (1 - 0.35 * smooth(-0.02, -0.095, y)) + 0.12 * streak) return NIGHT;
    return CHALK;
  }
  if (part === 'torso' || part === 'chest') {
    const side = Math.abs(p[0]), y = p[1], z = p[2]; // where the white stops, seen from the side
    const edge = 0.018 - 0.085 * bump(y - 1.02, 0.085) + 0.085 * smooth(1.33, 1.45, y) + 0.05 * bump(y - 1.20, 0.07) + streak * 1.6;
    if (z > edge + 0.10 * smooth(0.12, 0.22, side) * smooth(1.2, 1.34, y)) return CHALK;
    if (z < -0.06 && Math.hypot(side / 0.105, (y - 1.13 - 0.10 * side) / 0.030) < 1 + 8 * streak) return [0.62, 0.64, 0.68]; // the grey saddle behind the fin
    return NIGHT;
  }
  return CHALK;
}
/** Paint every bare piece of him. Built last, when all his skin is there. */
export function mournedPaint(m: Fig, P: Pose): void {
  const limb = (p: V3, a: V3, j: V3, c: V3): number => { const f = (o: V3, e: V3): number => dot(sub(p, o), sub(e, o)) / dot(sub(e, o), sub(e, o)), t = f(j, c); return t > 0 ? 1 + t : Math.min(1, f(a, j)); };
  for (const part of m.parts.values()) {
    if ((part.mat as string) !== 'skin') continue;
    const g = part.geo, who = part.bone as unknown as string;
    for (let i = 0; i < g.verts; i++) {
      const p: V3 = [g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!]; let c: V3;
      if (who === 'armR' || who === 'armL') { const r = who === 'armR', S = r ? P.shoulderR : P.shoulderL, t = Math.hypot(...sub(p, S)) < 0.14 ? 0 : limb(p, S, r ? P.elbowR : P.elbowL, (r ? P.handR : P.handL).wrist); c = t + 1.6 * 0.010 * wave(p) * 3 < 0.86 ? NIGHT : CHALK; } // black to the elbow, white from there: what he swings with
      else if (who === 'legR' || who === 'legL') { const r = who === 'legR', t = limb(p, r ? P.hipR : P.hipL, r ? P.kneeR : P.kneeL, r ? P.ankleR : P.ankleL); c = t + 0.05 * wave(p) < 1.10 ? (g.nrm[i * 3 + 2]! > 0.35 && t < 0.80 ? CHALK : NIGHT) : CHALK; }
      else c = orca(who, p, P.head);
      const k = Math.pow((g.col[i * 3]! + g.col[i * 3 + 1]! + g.col[i * 3 + 2]!) / 3, 0.8);
      for (let j = 0; j < 3; j++) g.col[i * 3 + j] = k * c[j]!;
      if (who === 'armR' || who === 'armL') { // tuck the cut end of the arm under the shoulder
        const S = who === 'armR' ? P.shoulderR : P.shoulderL, u = norm(sub(who === 'armR' ? P.elbowR : P.elbowL, S)), d = sub(p, S), h = dot(d, u), q = Math.hypot(...sub(d, mul(u, h))), f = q < 0.082 && Math.abs(p[0]) > 0.21 ? mix(0.80, 1, smooth(-0.02, 0.075, h)) : 1; if (h < 0.075 && f < 1) for (let j = 0; j < 3; j++) g.pos[i * 3 + j] = S[j]! + u[j]! * h + (d[j]! - u[j]! * h) * f;
      }
    }
  }
}

/** Hair stiffened with lime and combed back into spikes, as Celts did it. */
export function limedHair(m: Fig, H: Xf, n: N, lod: number): void {
  const g = m.p('hair'), r = (i: number, k: number): number => { const x = Math.sin(i * 127.1 + k * 311.7 + 5) * 43758.5453; return x - Math.floor(x); }, fat = lod === 2 ? 1.7 : lod ? 1.25 : 1;
  // his own dark hair at the roots, lime from there out; the hairline is torn, not cut
  const ROOT: V3 = [0.24, 0.17, 0.12], tint = (k: number, tone: number): V3 => lerp3(ROOT, [tone, tone, tone * 0.98], k), line = (a: number): number => mix(-0.055, 0.074, smooth(-0.35, 0.75, Math.sin(a))) + 0.007 * Math.sin(a * 13) + 0.005 * Math.sin(a * 29);
  surface(g, n(70), n(18), (u, v) => { const a = u * TAU, p = Body.headRaw(a, mix(line(a), 0.1235, v)); return apply(H, add(p, mul(norm([p[0], 0.05 + 0.9 * v, p[2]]), 0.004 + 0.012 * smooth(0, 0.4, v)))); }, { closedU: true, size: [0.5, 0.15], col: (u, v) => tint(0.25 * smooth(0.3, 1, v) + 0.12 * Math.sin(u * 200), 0.8) });
  const k = lod === 2 ? 20 : lod ? 44 : 96;
  for (let i = 0; i < k; i++) {
    const a = r(i, 1) * TAU, sa = Math.sin(a), low = line(a) + 0.006, y = mix(low, 0.119, Math.pow(r(i, 4), 0.8)), p = Body.headRaw(a, y), back = Math.max(0, -sa), L = (0.105 + 0.085 * r(i, 2)) * mix(0.75, 1.1, smooth(low, 0.12, y)), out = norm([p[0], 0.03 + 0.5 * Math.max(0, p[1]), p[2]]);
    const lean = norm(add(mul(out, 0.80), [0, 0.50 - 0.35 * back, -0.62])), b = add(p, mul(out, 0.004)), e = add(b, mul(lean, L)), bend = add(add(b, mul(lean, L * 0.45)), mul(out, 0.018)), tone = 0.86 + 0.24 * r(i, 3);
    tube(g, spline([b, bend, e].map(q => apply(H, q))), t => 0.0155 * fat * (1 - 0.93 * Math.pow(t, 1.3)), n(6, 3), n(8, 3), [1, 0, 0], { col: (_u, t) => tint(smooth(0.02, 0.34, t), tone) });
  }
}

/** Strips of grave linen wound round the forearms and the shins, ends flying. */
export function graveLinen(m: Fig, b: Body, P: Pose, n: N, lod: number): void {
  if (lod === 2) return;
  const flat = (w: number, d: number) => (t: number, a: number): number => capped(t, 0.03, 0.03) / Math.hypot(Math.cos(a) / d, Math.sin(a) / w);
  for (const s of [1, -1] as const) {
    m.at(s > 0 ? 'armR' : 'armL'); tube(m.p('linen'), t => b.round(s, 1, mix(0.34, 0.90, t), t * TAU * 3.2, 0.005).p, flat(0.019, 0.006), n(7), n(54), [0, 1, 0]);
    const kn = s > 0 ? P.kneeR : P.kneeL, an = s > 0 ? P.ankleR : P.ankleL, T = norm(sub(kn, an)), F = norm(sub([0, 0, 1], mul(T, T[2]))), B = cross(T, F);
    m.at(s > 0 ? 'legR' : 'legL'); tube(m.p('linen'), t => { const k = mix(0.10, 0.62, t), a = t * TAU * 3.6, r = mix(0.033, 0.050, smooth(0, 0.6, k)) + 0.019 * bump(k - 0.73, 0.17) * Math.max(0, -Math.sin(a)) + 0.007; return add(lerp3(an, kn, k), add(mul(B, Math.cos(a) * r), mul(F, Math.sin(a) * r))); }, flat(0.024, 0.007), n(7), n(60), [0, 1, 0]);
  }
}

/** A club of yew as long as his leg: a heavy head sheathed in staves of whalebone, and an iron beak from the beach. */
export function beakClub(m: Fig, C: V3, d: V3, n: N, lod: number): void {
  const w = norm(sub([0, 0, 1], mul(d, d[2]))), th = cross(d, w), fat = lod === 2 ? 1.55 : lod ? 1.15 : 1, bow = (s: number): number => 0.050 * smooth(0.05, 0.85, s) ** 2 - 0.018 * smooth(0, 0.4, s), at = (s: number): V3 => add(add(C, mul(d, s)), mul(w, bow(s)));
  const S0 = -0.40, S1 = 0.90, R = knots([0, 0.05, 0.12, 0.50, 0.70, 0.78, 0.86, 0.95, 1], [0.020, 0.027, 0.0180, 0.0195, 0.028, 0.060, 0.082, 0.070, 0.004]);
  tube(m.p('yew'), t => at(mix(S0, S1, t)), (t, a) => R(t) * (t > 0.6 ? 1 : fat) * (1 + 0.05 * Math.sin(a * 3 + t * 9)), n(14), n(40), w, { col: (u, t) => 0.8 + 0.2 * Math.sin(t * 50 + u * 12) });
  // whalebone, lashed on
  const staves = lod === 2 ? 4 : 6;
  for (let k = 0; k < staves; k++) { const a = ((k + 0.5) / staves) * TAU, o = add(mul(th, Math.cos(a)), mul(w, Math.sin(a))); tube(m.p('bone'), t => { const s = mix(0.50, 0.868, t); return add(at(s), mul(o, R((s - S0) / (S1 - S0)) * 0.98)); }, (t, q) => fat * capped(t, 0.14, 0.12) / Math.hypot(Math.cos(q) / (0.022 * (0.75 + 0.35 * Math.sin(Math.PI * t))), Math.sin(q) / 0.013), n(8, 4), n(14), o, { col: (_u, t) => mix(0.86, 1.06, t) }); }
  if (lod < 2) for (const s of [0.525, 0.615]) for (const e of [0, 0.022]) tube(m.p('cord'), t => { const a = t * TAU; return add(at(s + e), mul(add(mul(th, Math.cos(a)), mul(w, Math.sin(a))), R((s - S0) / (S1 - S0)) + 0.011)); }, () => 0.0085, n(6), n(26), d);
  tube(m.p('cord'), t => { const a = t * TAU * 7; return add(at(mix(-0.34, 0.12, t)), mul(add(mul(th, Math.cos(a)), mul(w, Math.sin(a))), 0.0185)); }, () => 0.0052, n(4), n(lod ? 40 : 90), d);
  // the beak
  tube(m.p('iron'), spline([[-0.125, 0.745], [0.02, 0.752], [0.15, 0.750], [0.255, 0.715], [0.335, 0.645]].map(([o, s]) => add(at(s!), mul(w, o!)))), (t, a) => fat * (t < 0.12 ? 0.026 : 0.038 * Math.pow(1 - (t - 0.12) / 0.88, 0.75) + 0.001) / Math.hypot(Math.cos(a) / 0.72, Math.sin(a) / 1.15), n(9, 4), n(18), d);
}

// ------------------------------------------------------------------ Long Bolts
/** Where the machine turns on its post, the axle of the windlass and the middle of the string at rest, with the machine set up. */
export const MACHINE_AT = { pivot: [0, 1.06, 0.62] as V3, axle: [0, 1.10, 0.14] as V3, crank: 0.135, grip: 0.235, string: 1.02, draw: 0.62, bolt: 0.66 } as const;
/**
 * A bolt shooter small enough for one man: a dark stock on a post, two bundles of cord wound tight between bronze
 * washers, and long dark arms, which are what one sees of it from above. Drawn from what is known of such machines
 * (docs/units/elite-options.md, A); this frame is our own.
 */
export function boltShooter(m: Fig, n: N, lod: number): void {
  const fat = lod === 2 ? 2.7 : lod ? 1.7 : 1, Y = 1.10, box = (g: ReturnType<Fig['p']>, c: V3, h: V3): void => { // a beam with its edges broken
    surface(g, 12, 6, (u, v) => { const a = (u + 0.125 / 3) * TAU, e = capped(v, 0.05, 0.05), k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); return [c[0] + h[0] * Math.cos(a) * k * mix(0.86, 1, e) * (e > 0 ? 1 : 0), c[1] + h[1] * Math.sin(a) * k * mix(0.86, 1, e) * (e > 0 ? 1 : 0), c[2] + h[2] * (2 * v - 1)]; }, { closedU: true, size: [0.3, 0.6] });
  };
  m.at('mFrame');
  box(m.p('oak'), [0, Y - 0.005, 0.59], [0.034 * Math.min(fat, 1.5), 0.042, 0.56]); box(m.p('shaft'), [0, Y + 0.044, 0.60], [0.021, 0.011, 0.54]); // the stock and the groove the bolt lies in
  for (const y of [Y - 0.135, Y + 0.175]) { box(m.p('oak'), [0, y, 0.94], [0.265, 0.017, 0.062]); for (const s of [1, -1]) box(m.p('iron'), [s * 0.17, y, 0.94], [0.080, 0.021, 0.068]); }
  for (const s of [1, -1]) {
    for (const x of [0.075, 0.262]) box(m.p('iron'), [s * x, Y + 0.02, 0.94], [0.010, 0.155, 0.045]);
    // the cord, wound tight, between its two washers of bronze
    tube(m.p('rope'), t => [s * 0.17, mix(Y - 0.15, Y + 0.19, t), 0.94], (t, a) => 0.052 * (1 - 0.18 * Math.sin(Math.PI * t)) * (1 + 0.07 * Math.sin(a * 8 + s * t * 16)), n(24, 6), n(20, 3), [1, 0, 0], { col: (u, t) => 0.72 + 0.28 * Math.sin(u * TAU * 8 + s * t * 16) });
    for (const [y, d] of [[Y + 0.196, 1], [Y - 0.156, -1]] as const) { lathe(m.p('bronze'), v => [knots([0, 0.1, 0.35, 0.55, 0.8, 1], [0.079, 0.082, 0.078, 0.064, 0.058, 0])(v), knots([0, 0.1, 0.35, 0.55, 0.8, 1], [0, 0.006, 0.020, 0.030, 0.050, 0.054])(v)], n(22, 6), n(9, 3), d > 0 ? translate(s * 0.17, y, 0.94) : basis([1, 0, 0], [0, -1, 0], [0, 0, 1], [s * 0.17, y, 0.94])); box(m.p('iron'), [s * 0.17, y + d * 0.056, 0.94], [0.062, 0.010, 0.012]); }
    // bronze shells in front of the cords
    surface(m.p('bronze'), n(16, 4), n(14, 3), (u, v) => { const a = mix(0.25, Math.PI - 0.25, u); return [s * 0.17 + 0.086 * Math.cos(a), mix(Y - 0.112, Y + 0.152, v), 0.935 + 0.086 * Math.sin(a) + 0.008 * bump(v - 0.5, 0.12)]; }, { inside: [s * 0.17, Y, 0.90], size: [0.3, 0.3] });
  }
  tube(m.p('bronze'), t => [mix(-0.10, 0.10, t), Y + 0.150 + 0.055 * Math.sin(Math.PI * t), 1.005], () => 0.013, n(7, 4), n(12, 4), [0, 0, 1]); // the arch he looks through
  box(m.p('iron'), [0, Y - 0.066, 0.62], [0.030, 0.026, 0.040]);
  tube(m.p('iron'), t => [mix(-0.12, 0.12, t), MACHINE_AT.axle[1], MACHINE_AT.axle[2]], () => 0.022, n(8, 4), 2, [0, 1, 0]);
  if (lod < 2) for (const s of [1, -1]) tube(m.p('rope'), t => [s * 0.012, Y + 0.056, mix(0.14, 0.40, t)], () => 0.0055, 4, 2, [0, 1, 0]);
  m.at('mArms'); for (const s of [1, -1]) {
    tube(m.p('oak'), t => [s * mix(0.12, 0.875, t), Y + 0.02, mix(0.935, MACHINE_AT.string + 0.028, t)], t => fat * mix(0.031, 0.017, t) * capped(t, 0.02, 0.03), n(9, 4), n(14, 4), [0, 1, 0]);
    for (const x of [0.30, 0.58, 0.85]) tube(m.p('iron'), t => { const q = (x + 0.028 * t - 0.12) / 0.755; return [s * (x + 0.028 * t), Y + 0.02, mix(0.935, MACHINE_AT.string + 0.028, q)]; }, () => fat * mix(0.034, 0.020, (x - 0.12) / 0.755), n(8, 4), 1, [0, 1, 0]);
  }
  m.at('mString'); for (const s of [1, -1]) tube(m.p('rope'), t => [s * mix(0.865, 0, t), mix(Y + 0.02, Y + 0.062, t), MACHINE_AT.string], () => 0.0062 * Math.min(fat, 1.5), 4, n(10, 3), [0, 1, 0]);
  box(m.p('iron'), [0, Y + 0.066, MACHINE_AT.string - 0.022], [0.017, 0.018, 0.030]); // the claw
  m.at('mBolt'); heavyBolt(m, n, [0, Y + 0.068, MACHINE_AT.string], lod);
  m.at('mCrank'); for (const s of [1, -1]) {
    const X = s * 0.135; for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; tube(m.p('shaft'), t => [X, MACHINE_AT.axle[1] + Math.cos(a) * MACHINE_AT.crank * 1.12 * t, MACHINE_AT.axle[2] + Math.sin(a) * MACHINE_AT.crank * 1.12 * t], () => 0.0105 * fat, n(6, 3), 2, [1, 0, 0]); }
    tube(m.p('oak'), t => [X + s * mix(-0.02, 0.17, t), MACHINE_AT.axle[1] + MACHINE_AT.crank * s, MACHINE_AT.axle[2]], () => 0.0150 * fat, n(7, 3), 2, [0, 1, 0]);
  }
  m.at('mPost');
  tube(m.p('oak'), t => [0, mix(0.10, 1.03, t), 0.62], t => Math.min(fat, 1.6) * mix(0.030, 0.023, t), n(9, 4), n(8, 3), [0, 0, 1]);
  tube(m.p('iron'), t => [0, mix(0.96, 1.055, t), 0.62], () => 0.034 * Math.min(fat, 1.3), n(9, 4), 2, [0, 0, 1]); tube(m.p('iron'), t => [0, mix(0.0, 0.13, t), 0.62], t => 0.004 + 0.028 * t, n(7, 4), 2, [0, 0, 1]);
  for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + Math.PI + (k / 3) * TAU, c = Math.cos(a), s = Math.sin(a); tube(m.p('oak'), t => [c * 0.30 * t, mix(0.44, 0.02, t), 0.62 + s * 0.30 * t], () => 0.017 * Math.min(fat, 1.6), n(7, 3), n(4, 2), [0, 1, 0]); blob(m.p('iron'), 0.026, 0.022, 0.026, translate(c * 0.30, 0.02, 0.62 + s * 0.30), n(7, 4), n(5, 3)); }
}
/** The bolt itself: a finger thick, with a square iron head and three red vanes. Its tail is at p and it points along +z. */
function heavyBolt(m: Fig, n: N, p: V3, lod: number): void {
  const f = lod === 2 ? 1.6 : 1, L = MACHINE_AT.bolt, at = (t: number): V3 => [p[0], p[1], p[2] + t * L];
  tube(m.p('shaft'), t => at(mix(0, 0.86, t)), () => 0.0125 * f, n(7, 4), 3, [0, 1, 0]);
  tube(m.p('steel'), t => at(mix(0.82, 1.08, t)), t => (t < 0.3 ? 0.016 : 0.027 * Math.pow(1 - (t - 0.3) / 0.7, 0.9) + 0.001) * f, 4, n(6, 4), [0, 1, 0]);
  for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + (k / 3) * TAU, c = Math.cos(a), s = Math.sin(a); surface(m.p('vane'), 6, n(6, 3), (u, v) => { const q = u * TAU, h = 0.012 + (Math.cos(q) > 0 ? 0.034 * capped(v, 0.05, 0.5) * f : 0), w = 0.0022 * Math.sin(q); return [p[0] + c * h - s * w, p[1] + s * h + c * w, p[2] + mix(0.03, 0.22, v) * L]; }, { closedU: true }); }
}
/** A stiff leather case of bolts at his right hip. */
export function boltCase(m: Fig, n: N): void {
  const d = norm([0.10, 1, 0.16]), foot: V3 = [0.235, 0.66, -0.10], at = (s: number, x = 0, z = 0): V3 => add(add(foot, mul(d, s)), [x, 0, z]);
  tube(m.p('leather'), t => at(0.36 * t), (t, a) => capped(t, 0.02, 0.01) / Math.hypot(Math.cos(a) / 0.050, Math.sin(a) / 0.068), n(12, 5), n(6, 3), [1, 0, 0]);
  tube(m.p('leatherDark'), t => at(0.33 + 0.03 * t), (_t, a) => 1 / Math.hypot(Math.cos(a) / 0.054, Math.sin(a) / 0.072), n(12, 5), 1, [1, 0, 0]);
  for (let k = 0; k < 6; k++) { const x = (k % 2 ? 0.020 : -0.020), z = (Math.floor(k / 2) - 1) * 0.038; tube(m.p('shaft'), t => at(mix(0.3, 0.54, t), x, z), () => 0.009, n(5, 3), 1, [1, 0, 0]); tube(m.p('vane'), t => at(mix(0.40, 0.53, t), x, z), t => 0.020 * capped(t, 0.3, 0.05), 3, 3, [1, 0, 0]); }
}

// ------------------------------------------------------------------ Whistling Bows
/** A short bow of horn and sinew: the limbs sweep back and the stiff tips turn forward again. Arrow in the right hand, sword for when it comes to that. */
export function hornBow(m: Fig, C: V3, n: N, lod: number): void {
  const fat = lod === 2 ? 2.1 : lod ? 1.45 : 1, out = HORN_OUT, side = cross(HORN.g, out), Z = knots([0, 0.12, 0.45, 0.72, 0.86, 1], [0, -0.004, -0.105, -0.205, -0.195, -0.120]), Yk = knots([0, 0.5, 0.8, 1], [0, 0.33, 0.51, 0.60]);
  const at = (k: number): V3 => { const q = Math.abs(k); return add(add(C, mul(HORN.g, Math.sign(k) * Yk(q))), mul(out, Z(q))); };
  m.at('hornBow');
  tube(m.p('horn'), t => at(2 * t - 1), (t, a) => { const q = Math.abs(2 * t - 1); return fat * mix(1, 0.72, smooth(0.8, 1, q)) / Math.hypot(Math.cos(a) / mix(0.0165, 0.0125, q), Math.sin(a) / (0.0100 + 0.009 * bump(q - 0.45, 0.25))); }, n(9, 4), n(44, 8), side);
  for (const s of [1, -1]) for (const k of [0.16, 0.74, 0.97]) tube(m.p('sinew'), t => at(s * (k + 0.035 * t)), () => fat * 0.0205 * (k > 0.9 ? 0.7 : 1), n(8, 4), 1, side);
  tube(m.p('grip'), t => at(mix(-0.13, 0.13, t)), () => 0.0195 * Math.min(fat, 1.4), n(8, 4), n(4, 2), side);
  m.at('hornString'); for (const s of [1, -1]) { const tip = at(s * 0.93), mid = add(C, mul(out, -HORN.brace)); tube(m.p('sinew'), t => lerp3(tip, mid, t), () => 0.0036 * Math.min(fat, 1.6), 4, n(4, 2), side); }
}
/** The bow case and a flat quiver on the belt, black with a turquoise edge. */
export function riderCases(m: Fig, n: N): void {
  const flat = (a0: V3, b0: V3, w: (t: number) => number, d: number): void => { const T = norm(sub(b0, a0)), x = norm(cross(T, [1, 0, 0])); for (const [slot, k, t0, t1] of [['leather', 1, 0, 1], ['trim', 1.09, 0.86, 1.01], ['trim', 1.07, 0.0, 0.05]] as const) tube(m.p(slot), t => lerp3(a0, b0, mix(t0, t1, t)), (t, a) => k * capped(t, slot === 'leather' ? 0.04 : 0, 0.001) / Math.hypot(Math.cos(a) / w(mix(t0, t1, t)), Math.sin(a) / d), n(12, 5), n(slot === 'leather' ? 8 : 1, 1), x); };
  flat([0.300, 0.64, -0.36], [0.245, 1.00, -0.10], t => mix(0.055, 0.075, t), 0.034); // arrows, right
  for (let k = 0; k < 7; k++) { const b: V3 = [0.247 + 0.010 * (k % 2), 0.99 + 0.012 * k, -0.155 + 0.017 * k], e = add(b, [-0.022, 0.155, 0.105]); tube(m.p('shaft'), t => lerp3(b, e, t), () => 0.0055, n(4, 3), 1, [1, 0, 0]); tube(m.p('fletch'), t => lerp3(b, e, mix(0.35, 0.95, t)), t => 0.0155 * capped(t, 0.3, 0.05), 3, 3, [1, 0, 0]); }
  flat([-0.320, 0.58, -0.40], [-0.250, 0.98, -0.12], t => mix(0.050, 0.105, t), 0.030); // the empty bow case, left
}
/** A low black cap of felt and fur, a bronze point on it, and from the point a horse's tail that flies behind him. */
export function tailCap(m: Fig, H: Xf, n: N, lod: number): void {
  const fat = lod === 2 ? 1.7 : lod ? 1.25 : 1, up = (p: V3): V3 => apply(H, p), ring = (t: number): V3 => { const a = t * TAU; return up([Math.cos(a) * 0.111, 0.050 + 0.02 * Math.sin(a), 0.002 + Math.sin(a) * 0.129]); };
  lathe(m.p('bronze'), v => [knots([0, 0.25, 0.55, 0.8, 0.93, 1], [0.108, 0.104, 0.078, 0.036, 0.016, 0.0])(v), knots([0, 0.25, 0.55, 0.8, 0.93, 1], [0.045, 0.090, 0.150, 0.198, 0.232, 0.240])(v)], n(30, 8), n(16, 5), H);
  tube(m.p('fur'), ring, t => 0.030 * fat ** 0.4 * (1 + 0.10 * Math.sin(t * 90)), n(9, 4), n(48, 10), [0, 1, 0], { col: (u, t) => 0.5 + 0.35 * Math.abs(Math.sin(t * 160 + u * 9)) });
  surface(m.p('fur'), n(30, 6), n(8, 3), (u, v) => { const a = mix(0.10, -Math.PI - 0.10, u), y = mix(0.045, -0.150, v), p = Body.headRaw(a, Math.max(-0.09, y)); return up(add([p[0], y, p[2]], mul(norm([p[0], 0, p[2]]), 0.018 + 0.030 * v * Math.max(0, -Math.sin(a))))); }, { size: [0.5, 0.2], inside: up([0, -0.05, 0]), col: (u, v) => 0.5 + 0.3 * Math.abs(Math.sin(u * 50 + v * 5)) });
  tube(m.p('trim'), t => up([0, mix(0.205, 0.240, t), 0]), () => 0.021 * fat, n(8, 4), 1, [1, 0, 0]);
  const tail = spline([[0, 0.236, 0], [0, 0.300, -0.060], [0, 0.262, -0.190], [0, 0.120, -0.300], [0, -0.080, -0.335]].map(p => up(p as V3)));
  const locks = lod === 2 ? 1 : lod ? 3 : 7; for (let k = 0; k < locks; k++) { const a = (k / locks) * TAU, w = lod === 2 ? 0 : 0.014; tube(m.p('tail'), t => add(tail(t), [Math.cos(a) * w * (0.5 + 1.6 * t), Math.sin(a) * w * (0.5 + 1.6 * t) + 0.012 * Math.sin(t * 9 + k), 0.010 * Math.sin(t * 7 + k * 2)]), t => (lod === 2 ? 0.050 : 0.021) * capped(t, 0.10, 0.001) * (1 - 0.72 * t), n(6, 3), n(16, 5), [1, 0, 0], { col: () => 0.75 + 0.3 * ((k * 0.37) % 1) }); }
}
/** His riding coat: crossed over the breast and edged in turquoise, full at the shoulders so he can draw, with a collar of fur. */
export function ridingCoat(m: Fig, b: Body, n: N): void {
  for (const s of [1, -1] as const) { blob(m.at(s > 0 ? 'armR' : 'armL').p('tunic'), 0.104, 0.092, 0.100, translate(s * 0.222, 1.392, -0.014), n(18, 7), n(12, 5)); armBand(m, b, s, n); }
  m.at('torso'); const edge = (t: number): V3 => { const a = mix(Math.PI / 2 - 0.62, Math.PI / 2 + 0.80, t), y = mix(1.46, 1.02, t); return b.torso(a, y, 0.017); };
  tube(m.p('trim'), edge, (t, a) => capped(t, 0.01, 0.01) / Math.hypot(Math.cos(a) / 0.022, Math.sin(a) / 0.007), n(8, 4), n(24, 6), [0, 0, 1]);
  m.at('chest'); tube(m.p('fur'), t => { const a = t * TAU, s = Math.sin(a); return [Math.cos(a) * 0.108, 1.468 + 0.012 * Math.abs(Math.cos(a)) - 0.020 * Math.max(0, s), -0.012 + s * 0.100]; }, t => 0.034 * (1 + 0.10 * Math.sin(t * 80)), n(9, 4), n(40, 9), [0, 1, 0], { col: (u, t) => 0.6 + 0.4 * Math.abs(Math.sin(t * 140 + u * 9)) });
}
function armBand(m: Fig, b: Body, s: 1 | -1, n: N): void { m.at(s > 0 ? 'armR' : 'armL'); tube(m.p('trim'), t => b.round(s, 0, 0.50, t * TAU, 0.022).p, () => 0.011, n(6, 3), n(22, 7), [0, 1, 0]); }
