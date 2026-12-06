// Highland Clans Torcbearer, the hero model (issue #73). Owned by the Art agent.
// The chief's kin as an original design: a tall bronze helmet with a knob finial, a band of bosses,
// triple-boss cheek guards and a horsehair tail; an iron mail shirt with a mail shoulder cape and a
// border of bronze rings; gold torc and arm rings; a check wool cloak pinned at the right shoulder;
// plaid trousers cross-gartered to the knee; an oval bone-white shield with an oxblood scroll, a wooden
// spine and an iron strip boss; a long iron sword; a chain sword belt; moustache and braided hair.
// Stance: weight on the back foot, sword low in the right hand, shield held out at his left.
import { Body, knots } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { add, apply, basis, blob, bump, capped, clamp, cross, dot, Geo, lathe, lerp3, mix, mul, norm, rbox, rng, smooth, sub, surface, TAU, torus, translate, IDENT, xfMul } from './geom';
import type { V3 } from './geom';
import { band, bowl, bowlPoint, DETAIL, foldField, pipe, rimEl, rimOf, sampled, shoulderSurface, skirt, skirtFn, sleeve, stud, torsoShell } from './kit';
import type { Bowl, SkirtOpts } from './kit';

export const HC_POSE: Pose = {
  hipR: [0.095, 0.94, 0], kneeR: [0.13, 0.515, 0.06], ankleR: [0.155, 0.085, 0.04], footYawR: 0.3,
  hipL: [-0.095, 0.94, 0], kneeL: [-0.11, 0.51, -0.02], ankleL: [-0.125, 0.085, -0.06], footYawL: -0.1,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.235, 1.13, 0.03], handR: { wrist: [0.27, 0.93, 0.19], axis: norm([0.1, -0.55, 0.83]), r: 0.016 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.245, 1.13, -0.03], handL: { wrist: [-0.27, 1.08, 0.215], axis: [0, 1, 0], r: 0.016 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.1, headPitch: 0.08,
};

/** Tall bowl tapering toward a knob, rim low at the back. */
const HELM: Bowl = {
  rx: 0.098, ry: 0.16, rzF: 0.11, rzB: 0.122, cy: -0.012, cz: -0.004,
  rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.016, 0.036, s) : mix(0.016, -0.02, -s); },
  point: (_a, el) => 1 - 0.2 * Math.pow(Math.max(0, Math.sin(el)), 3),
};

export function buildClans(detail = 1): Model {
  const m = new Model(detail), b = new Body(HC_POSE), P = HC_POSE, n = (k: number, min = 3) => m.n(k, min), small = detail >= 0.25;
  DETAIL.small = small;
  const H = b.headXf, dirH = (v: V3): V3 => sub(apply(H, v), apply(H, [0, 0, 0]));
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.cloak = [0, 1.46, -0.08];
  m.pivots.crest = apply(H, [0, HELM.cy + HELM.ry * 0.8, HELM.cz]);

  // ---------------- body
  b.head(m, { stubble: 0.25, brow: 0.42 });
  b.neck(m);
  b.arm(m, 1, 0.35); b.arm(m, -1, 0.35);
  b.hand(m, 1); b.hand(m, -1);
  b.shoe(m, 1, 'leather', 0.1); b.shoe(m, -1, 'leather', 0.1);

  // ---------------- plaid trousers, cross-gartered
  for (const side of [1, -1] as const) {
    const hip = side > 0 ? P.hipR : P.hipL, kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL, inner: V3 = [-side, 0, 0];
    const g = m.g('root', 'trousers'), f = foldField({ n: 6, amp: 1, seed: 20 + side });
    const thigh = (t: number, d: V3) => mix(0.086, 0.056, t) + 0.012 * bump(t - 0.5, 0.3) * Math.max(0, d[2]) ** 2 + 0.01 * bump(t - 0.15, 0.25) * Math.max(0, dot(d, inner));
    const calf = (t: number, d: V3) => mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * Math.max(0, -d[2]);
    limbW(g, add(hip, [0, 0.08, 0]), kn, (t, d, a) => thigh(clamp(t * 1.2 - 0.2), d) + 0.016 + 0.006 * f(a, t) * (0.4 + bump(t - 0.95, 0.12)) + 0.006 * bump(t - 0.97, 0.05), n(40, 10), n(26, 4));
    limbW(g, kn, an, (t, d, a) => calf(t, d) + 0.016 + 0.005 * f(a + 2, t) * bump(t, 0.25) + 0.003 * Math.sin(t * 40 + a * 2) * bump(t - 1, 0.25), n(40, 10), n(26, 4));
    blob(g, 0.07, 0.07, 0.072, translate(kn[0], kn[1], kn[2] + 0.004), n(20, 8), n(12, 4));
    // leather garters crossing up the shin
    const T = norm(sub(kn, an)); let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
    for (const dir of [1, -1]) {
      pipe(m.g('root', 'leatherDark'), t => {
        const tt = mix(0.06, 0.62, t), a = dir * t * TAU * 2.25 + 1, d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a)));
        const c = lerp3(an, kn, tt), r = calf(1 - tt, d) + 0.02;
        return add(c, mul(d, r));
      }, () => 0.0042, n(6, 3), n(70, 10), T);
    }
  }

  // ---------------- mail shirt, mail shoulder cape, ring border
  const mailSkirt: SkirtOpts = { yTop: 1.0, yHem: 0.73, off: 0.02, flare: 0.035, folds: { n: 7, amp: 0.009, seed: 11 }, nu: n(160, 24), nv: n(30, 5), stiff: 1.2, hemWave: 0.008 };
  torsoShell(m.g('torso', 'mail'), b, 0.98, 1.485, () => 0.018, n(110, 16), n(36, 6));
  skirt(m.g('root', 'mail'), b, mailSkirt);
  sleeve(m.g('torso', 'mail'), b, 1, 0, 0.42, 0.014, { n: 4, amp: 0.004, seed: 13 }, n(56, 10), n(14, 3));
  sleeve(m.g('torso', 'mail'), b, -1, 0, 0.42, 0.014, { n: 4, amp: 0.004, seed: 15 }, n(56, 10), n(14, 3));
  {
    const hem = skirtFn(b, mailSkirt), rings = small ? Math.round(110 * Math.min(1, detail * 1.5)) : 0, ring = new Geo();
    torus(ring, 0.0075, 0.0019, IDENT, 0, TAU, n(12, 6), n(6, 3));
    for (let i = 0; i < rings; i++) {
      const a = (i / rings) * TAU, p = hem(a, 0)[0], q = hem(a + 0.01, 0)[0], out = norm([p[0], 0, p[2]]), tg = norm(sub(q, p));
      m.g('root', 'bronze').append(ring, basis(tg, out, cross(tg, out), add(p, [0, -0.004, 0])));
    }
  }
  for (const side of [1, -1] as const) {
    const C = shoulderSurface(b, side, 0.036, 0.075, 0.245, -1.6, 1.45);
    surface(m.g('torso', 'mail'), n(16, 4), n(44, 6), C, { size: [0.2, 0.42], inside: [side * 0.15, 1.3, 0] });
    rimOf(m.g('torso', 'leatherDark'), C, 0.006, n(8, 4), n(44, 6), ['s0', 's1', 't0', 't1']);
    for (let k = 0; k < 9; k++) { const p = C(1, k / 8), o = norm(sub(p, [side * 0.12, 1.3, 0])); stud(m.g('torso', 'bronze'), add(p, mul(o, 0.004)), o, 0.006, 0.005, n(10, 5), n(4, 2)); }
  }
  {
    // chest fastening across the cape: a bronze bar between two gold bosses
    const l = shoulderSurface(b, 1, 0.042, 0.075, 0.245, -1.6, 1.45)(0.35, 1), r = shoulderSurface(b, -1, 0.042, 0.075, 0.245, -1.6, 1.45)(0.35, 1);
    pipe(m.g('torso', 'bronze'), t => add(lerp3(l, r, t), [0, 0, 0.012 * Math.sin(Math.PI * t)]), () => 0.004, n(8, 4), n(16, 3));
    for (const p of [l, r]) { stud(m.g('torso', 'gold'), p, [0, 0.2, 1], 0.019, 0.011, n(20, 8), n(6, 3)); torus(m.g('torso', 'gold'), 0.019, 0.0028, basis([1, 0, 0], [0, 0.2, 1], [0, -1, 0.2], p), 0, TAU, n(24, 8), n(6, 3)); }
  }

  // ---------------- belt with a bronze plate, chain sword belt round the hips, empty scabbard
  band(m.g('torso', 'leather'), b, 1.0, 0.045, 0.034, n(96, 16));
  {
    const p = b.torso(Math.PI / 2, 1.0, 0.04);
    rbox(m.g('torso', 'bronze'), 0.085, 0.055, 0.008, translate(p[0], p[1], p[2] + 0.002), 0.18, n(18, 8), n(10, 4));
    for (const [x, y] of [[-0.032, 0.018], [0.032, 0.018], [-0.032, -0.018], [0.032, -0.018], [0, 0]] as const) stud(m.g('torso', 'bronze'), [p[0] + x, p[1] + y, p[2] + 0.007], [0, 0, 1], x === 0 ? 0.012 : 0.005, x === 0 ? 0.008 : 0.004, n(12, 5), n(4, 2));
    const link = new Geo(); torus(link, 0.0085, 0.0022, IDENT, 0, TAU, n(12, 6), n(6, 3));
    const N = small ? Math.round(96 * Math.min(1, detail * 1.5)) : 0;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, y = 0.925 - 0.04 * Math.pow(Math.max(0, Math.sin(a)), 2), q = b.torso(a, y, 0.06), q2 = b.torso(a + 0.02, 0.925 - 0.04 * Math.pow(Math.max(0, Math.sin(a + 0.02)), 2), 0.06);
      const tg = norm(sub(q2, q)), out = norm([q[0], 0, q[2]]), up = cross(out, tg);
      m.g('root', 'iron').append(link, i % 2 ? basis(mul(tg, 1.4), out, up, q) : basis(mul(tg, 1.4), up, mul(out, -1), q));
    }
    // empty iron scabbard on the right hip, hung from the chain
    const s = norm([0.06, -1, -0.38]), top: V3 = [0.245, 0.94, -0.05], L = 0.8, wA = norm(cross(s, [1, 0, 0])), wB = norm(cross(wA, s));
    const W = knots([0, 0.9, 1], [0.033, 0.029, 0.014]);
    const sc = (t0: number, t1: number, grow: number, mat: 'iron' | 'bronze') => surface(m.g('root', mat), n(18, 6), n(mat === 'iron' ? 28 : 3, 2), (u, v) => {
      const tt = mix(t0, t1, v), a = u * TAU, w = W(tt) * capped(1 - tt, 0.05, 0) + grow, th = 0.01 * capped(1 - tt, 0.05, 0) + grow;
      return add(add(top, mul(s, L * tt)), add(mul(wA, Math.cos(a) * w), mul(wB, Math.sin(a) * th)));
    }, { closedU: true, size: [0.15, L] });
    sc(0, 1, 0, 'iron'); sc(0, 0.03, 0.002, 'bronze'); sc(0.12, 0.14, 0.002, 'bronze'); sc(0.86, 1, 0.003, 'bronze');
    for (const e of [1, -1]) torus(m.g('root', 'iron'), 0.01, 0.0024, basis(s, wB, wA, add(top, add(mul(s, 0.1), mul(wA, e * 0.042)))), 0, TAU, n(14, 6), n(6, 3));
    for (let i = 0; i < 6; i++) { const p = lerp3(b.torso(0.1, 0.93, 0.065), add(top, add(mul(s, 0.1), mul(wA, 0.05))), i / 5); m.g('root', 'iron').append(link, i % 2 ? basis([0, 1.3, 0], [1, 0, 0], [0, 0, 1], p) : basis([0, 1.3, 0], [0, 0, 1], [-1, 0, 0], p)); }
  }

  // ---------------- gold torc and arm rings
  {
    const c: V3 = [0, 1.492, -0.006], gap = 0.32, base = (t: number): V3 => { const a = Math.PI / 2 + gap + t * (TAU - 2 * gap); return add(c, [Math.cos(a) * 0.086, -0.012 * Math.sin(a) - 0.004, Math.sin(a) * 0.082]); };
    for (let k = 0; k < 3; k++) {
      pipe(m.g('torso', 'gold'), t => {
        const p = base(t), q = base(Math.min(1, t + 0.002)), tg = norm(sub(q, p)), out = norm([p[0] - c[0], 0, p[2] - c[2]]), up = cross(tg, out), a = t * 34 + (k * TAU) / 3;
        return add(p, add(mul(out, Math.cos(a) * 0.0042), mul(up, Math.sin(a) * 0.0042)));
      }, () => 0.0033, n(8, 4), n(220, 24));
    }
    for (const t of [0, 1]) { const p = base(t), o = norm([p[0], 0, p[2] - c[2]]); lathe(m.g('torso', 'gold'), v => [0.012 * Math.sin(Math.PI * v) + 0.002, (v - 0.5) * 0.026], n(20, 8), n(12, 4), basis(norm(cross([0, 1, 0], o)), o, [0, 1, 0], add(p, mul(o, 0.006)))); }
    for (const side of [1, -1] as const) {
      const sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL, T = norm(sub(el, sh));
      for (const t of [0.6, 0.66]) {
        const p = lerp3(sh, el, t), x = norm(cross(T, [0, 0, 1]));
        torus(m.g('torso', 'gold'), 0.047 - (t - 0.6) * 0.05, 0.0042, basis(x, T, cross(x, T), p), 0, TAU, n(32, 10), n(8, 4));
      }
    }
    const wl = P.handL.wrist, el = P.elbowL, T = norm(sub(wl, el)), x = norm(cross(T, [0, 1, 0]));
    torus(m.g('torso', 'bronze'), 0.033, 0.006, basis(x, T, cross(x, T), lerp3(el, wl, 0.9)), 0, TAU, n(32, 10), n(8, 4));
  }

  // ---------------- check cloak, hung from the shoulders and pinned at the right shoulder
  {
    const skipF = (i: number) => i === 10; // ignore the neck
    const fold = foldField({ n: 9, amp: 1, seed: 31, sharp: 0.7 });
    const A0 = 0.35, A1 = -Math.PI - 0.45; // from his right front, round the back, to his left front
    const NA = 96, NY = 72, yTop = 1.478, yLow = 0.36;
    // curtain table: horizontal distance from the axis at each angle and height, never closer than the
    // cloth above it allows (cloth hangs, it does not hug back in under the buttocks)
    const tab = new Float32Array((NA + 1) * (NY + 1));
    for (let i = 0; i <= NA; i++) {
      const a = mix(A0, A1, i / NA), d: V3 = [Math.cos(a), 0, Math.sin(a)];
      let prev = 0;
      for (let j = 0; j <= NY; j++) {
        const y = mix(yTop, yLow, j / NY), c: V3 = [0, y, 0.0];
        const r = b.hit(c, d, 0.05 + 0.012 * (j / NY), 0.7, p => b.sdf(p, skipF));
        prev = j === 0 ? r : Math.max(r, prev - (yTop - yLow) / NY * 0.12);
        tab[i * (NY + 1) + j] = prev;
      }
    }
    const R = (u: number, v: number) => {
      const x = clamp(u) * NA, y = clamp(v) * NY, i = Math.min(NA - 1, Math.floor(x)), j = Math.min(NY - 1, Math.floor(y)), fx = x - i, fy = y - j;
      const t = (ii: number, jj: number) => tab[ii * (NY + 1) + jj]!;
      return mix(mix(t(i, j), t(i + 1, j), fx), mix(t(i, j + 1), t(i + 1, j + 1), fx), fy);
    };
    const hemY = (u: number) => mix(0.62, 0.43, Math.pow(Math.sin(Math.PI * u), 0.6)) + 0.018 * Math.sin(u * 23) + 0.01 * Math.sin(u * 51 + 1);
    const cloak = (u: number, v: number): [V3, number] => {
      const a = mix(A0, A1, u), hy = hemY(u), y = mix(yTop, hy, v), vv = (yTop - y) / (yTop - yLow);
      const edge = Math.min(u, 1 - u), f = fold(a * 1.6, v);
      const r = R(u, vv) + 0.075 * v * v + (0.035 * Math.pow(v, 1.1) + 0.004) * f * smooth(0, 0.08, edge) + 0.012 * smooth(0.06, 0, edge) * v;
      return [[Math.cos(a) * r, y, Math.sin(a) * r], f];
    };
    surface(m.g('cloak', 'cloak'), n(150, 20), n(60, 8), (u, v) => cloak(u, v)[0], {
      size: [1.6, 1.1], inside: [0, 1.0, 0.05],
      col: (u, v) => { const f = cloak(u, v)[1]; return (0.7 + 0.3 * smooth(-0.8, 0.7, f)) * mix(0.75, 1, smooth(0, 0.12, v)); },
    });
    // rolled top edge and the brooch at the right shoulder
    pipe(m.g('cloak', 'cloak'), t => add(cloak(t, 0)[0], [0, 0.004, 0]), t => 0.013 * capped(t, 0.02, 0.02) + 0.004, n(10, 4), n(80, 10));
    const bp = add(cloak(0.02, 0.02)[0], [0.0, 0.0, 0.012]), bn = norm([0.6, 0.2, 0.8]);
    stud(m.g('cloak', 'gold'), bp, bn, 0.03, 0.012, n(24, 8), n(6, 3));
    torus(m.g('cloak', 'gold'), 0.03, 0.004, basis(norm(cross([0, 1, 0], bn)), bn, cross(norm(cross([0, 1, 0], bn)), bn), bp), 0, TAU, n(28, 8), n(6, 3));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU, x = norm(cross([0, 1, 0], bn)), y = cross(bn, x); stud(m.g('cloak', 'bronze'), add(bp, add(add(mul(x, Math.cos(a) * 0.019), mul(y, Math.sin(a) * 0.019)), mul(bn, 0.008))), bn, 0.004, 0.004, n(8, 4), 2); }
    pipe(m.g('cloak', 'gold'), t => add(bp, add(mul([1, 0, -0.3], (t - 0.5) * 0.09), mul(bn, 0.002))), t => 0.0025 * capped(t, 0, 0.15) + 0.0005, n(6, 3), n(10, 3));
  }

  // ---------------- helmet: bowl, knob, band of bosses, back brim, cheek guards, horsehair tail
  const hb = m.g('head', 'bronze');
  bowl(hb, HELM, H, n(120, 16), n(44, 6));
  bowl(m.g('head', 'leatherDark'), HELM, H, n(40, 10), n(10, 3), -0.003, { inside: false, flip: true });
  const top = (off: number): V3 => bowlPoint(HELM, Math.PI / 2, Math.PI / 2, off);
  lathe(hb, v => { const r = knots([0, 0.25, 0.45, 0.62, 0.85, 1], [0.03, 0.014, 0.01, 0.017, 0.014, 0.0])(v); return [r, v * 0.05]; }, n(24, 8), n(18, 4), xfMul(H, translate(top(-0.004)[0], top(-0.004)[1], top(-0.004)[2])));
  const rimPt = (a: number, off = 0, del = 0) => apply(H, bowlPoint(HELM, a, rimEl(HELM, a) + del, off));
  pipe(hb, t => rimPt(t * TAU, 0.002), () => 0.0045, n(8, 4), n(120, 16));
  for (let k = 0; k < 22; k++) { const a = (k / 22) * TAU, p = rimPt(a, 0.001, 0.13), o = norm(sub(p, apply(H, [0, HELM.cy, HELM.cz]))); stud(hb, p, o, 0.0085, 0.0065, n(12, 6), n(5, 2)); }
  for (const del of [0.075, 0.19]) pipe(hb, t => rimPt(t * TAU, 0.002, del), t => 0.0022 + 0.0008 * Math.sin(t * 360), n(6, 3), n(160, 20));
  // narrow brim at the back
  const brim = (u: number, v: number, off: number): V3 => {
    const a = mix(Math.PI + 0.5, TAU - 0.5, u), w = Math.pow(Math.sin(u * Math.PI), 0.7), p = bowlPoint(HELM, a, rimEl(HELM, a) + 0.02, 0.001);
    return add(add(p, mul(norm([Math.cos(a), 0, Math.sin(a)]), 0.032 * v * w)), [0, -0.008 * v * w + off, 0]);
  };
  surface(hb, n(50, 8), n(6, 2), (u, v) => apply(H, brim(u, v, 0)), { size: [0.3, 0.04], inside: apply(H, [0, -0.3, 0]) });
  surface(hb, n(25, 6), n(3, 2), (u, v) => apply(H, brim(u, v, -0.002)), { size: [0.3, 0.04], inside: apply(H, [0, 0.3, 0]) });
  pipe(hb, t => apply(H, brim(t, 1, -0.001)), () => 0.0028, n(6, 3), n(40, 6));
  const aF = knots([0, 0.3, 0.55, 0.8, 1], [0.95, 0.82, 0.98, 1.0, 0.7]), aB = knots([0, 0.6, 1], [0.1, 0.12, 0.45]);
  for (const sx of [1, -1]) {
    const cg = (s: number, t: number, off: number): V3 => {
      const a = mix(aB(t), aF(t), s), y = mix(HELM.rimY(a) - 0.004, -0.095, t);
      const p = Body.headRaw(a, y), out = norm([p[0], 0, p[2]]);
      const q = add(p, mul(out, 0.01 + off + 0.005 * Math.sin(Math.PI * s) * Math.sin(Math.PI * t) + 0.003 * (1 - t)));
      if (sx < 0) q[0] = -q[0];
      return q;
    };
    const F = (s: number, t: number) => apply(H, cg(s, t, 0));
    surface(hb, n(22, 6), n(28, 6), F, { size: [0.06, 0.12], inside: apply(H, [0, -0.02, 0]) });
    surface(hb, n(10, 4), n(12, 4), (s, t) => apply(H, cg(s, t, -0.002)), { size: [0.06, 0.12], inside: apply(H, [sx * 0.3, -0.02, 0.2]) });
    rimOf(hb, F, 0.003, n(6, 3), n(30, 6), ['s0', 's1', 't1']);
    pipe(hb, t => apply(H, cg(t, 0, 0.002)), () => 0.0042, n(8, 4), n(12, 3));
    for (const [s, t] of [[0.5, 0.3], [0.3, 0.62], [0.7, 0.62]] as const) { const c = F(s, t), cn = norm(sub(c, apply(H, [0, -0.02, 0]))); stud(hb, c, cn, 0.011, 0.008, n(14, 6), n(5, 2)); }
  }
  {
    const r = rng(77), strands = small ? Math.round(170 * Math.min(1, detail * 1.2)) : 0, knob = top(0.04);
    for (let i = 0; i < strands; i++) {
      const spread = (r() - 0.5) * 1.3, len = 0.22 + 0.12 * r(), shade = 0.75 + 0.4 * r();
      const path = (k: number): V3 => {
        // from the knob, arch back over the bowl and fall down behind the neck
        const a = 3 * Math.PI / 2 + spread * (0.4 + 0.6 * k), el = Math.PI / 2 - Math.min(1.75, k * 2.6);
        const p = bowlPoint(HELM, a, Math.max(-0.2, el), 0.018 + 0.02 * k);
        const fall = Math.max(0, k * 2.6 - 1.45) * len * 0.9;
        const q = k < 0.06 ? lerp3(knob, p, k / 0.06) : add(p, [0, -fall, -0.02 * fall]);
        return apply(H, q);
      };
      pipe(m.g('crest', 'crest'), path, k => 0.003 * (1 - 0.6 * k), n(5, 3), n(14, 3), dirH([0, 0, 1]), { col: (_u, k) => shade * mix(0.55, 1, smooth(0, 0.3, k)) });
    }
  }

  // ---------------- hair: a mass below the helmet at the back, two braids, the moustache
  {
    const hg = m.g('head', 'hair');
    surface(hg, n(60, 10), n(30, 5), (u, v) => {
      const a = mix(Math.PI + 0.15, TAU - 0.15, u), y = mix(0.02, -0.2, v), yy = Math.max(-0.1, y);
      const p = Body.headRaw(a, yy), out = norm([p[0], 0, p[2]]);
      const hang = Math.max(0, -0.1 - y), wave = 0.004 * Math.sin(u * 40 + v * 6);
      return apply(H, add(add(p, mul(out, 0.009 + wave + hang * 0.35)), [0, -hang * 0.0, -hang * 0.25]));
    }, { size: [0.2, 0.2], inside: apply(H, [0, -0.05, 0.05]), col: (u, v) => 0.75 + 0.25 * Math.sin(u * 40 + v * 6) * 0.5 + 0.12 });
    for (const sx of [1, -1]) {
      const anchor = apply(H, [sx * 0.06, -0.035, -0.045]);
      const via = sampled((t: number): V3 => {
        const sketch: V3 = lerp3(lerp3(anchor, [sx * 0.1, 1.47, 0.02], t), lerp3([sx * 0.1, 1.47, 0.02], [sx * 0.105, 1.28, 0.11], t), t);
        const c: V3 = [sx * 0.03, sketch[1], -0.01], d = norm(sub([sketch[0], sketch[1], sketch[2]], c));
        const need = b.hit(c, [d[0], 0, d[2]].map(x => x / (Math.hypot(d[0], d[2]) || 1)) as V3, 0.06, 0.6, p => b.sdf(p, i => i === 10));
        const r0 = Math.hypot(sketch[0] - c[0], sketch[2] - c[2]);
        return t < 0.15 ? sketch : add(c, [d[0] / Math.hypot(d[0], d[2]) * Math.max(r0, need), sketch[1] - c[1], d[2] / Math.hypot(d[0], d[2]) * Math.max(r0, need)]);
      }, 40);
      for (let k = 0; k < 3; k++) {
        pipe(hg, t => {
          const p = via(t), q = via(Math.min(1, t + 0.01)), tg = norm(sub(q, p)), side = norm(cross(tg, [0, 0, 1])), fw = cross(side, tg);
          const ph = t * 46 + (k * TAU) / 3;
          return add(p, add(mul(side, Math.sin(ph) * 0.0065), mul(fw, Math.cos(ph * 2) * 0.003)));
        }, t => 0.0062 * (1 - 0.35 * t) * capped(t, 0, 0.03), n(8, 4), n(90, 12));
      }
      const end = via(1);
      lathe(m.g('head', 'gold'), v => [0.009, (v - 0.5) * 0.02], n(16, 6), n(3, 2), translate(end[0], end[1] + 0.012, end[2]));
    }
    // moustache: long, drooping past the corners of the mouth
    const r = rng(5);
    for (const sx of [1, -1]) for (let i = 0; i < (small ? 26 : 0); i++) {
      const x0 = sx * (0.002 + 0.02 * r()), y0 = -0.05 - 0.005 * r(), z0 = Body.frontZ(x0, y0) + 0.002;
      const x1 = sx * (0.03 + 0.008 * r()), y1 = -0.09 - 0.02 * r();
      const path = sampled((t: number): V3 => {
        const x = mix(x0, x1, smooth(0, 0.6, t)), y = mix(y0, y1, t * t * 0.7 + t * 0.3);
        return apply(H, [x, y, Math.max(Body.frontZ(x, Math.max(y, -0.1)) + 0.0035 + 0.003 * Math.sin(Math.PI * t), z0 - 0.02 * t)]);
      }, 8);
      pipe(hg, path, t => 0.0017 * (1 - 0.7 * t), n(5, 3), n(10, 3), dirH([0, 0, 1]));
    }
  }

  // ---------------- oval shield held out at the left side
  {
    const { C } = b.grip(-1), Y: V3 = [0, 1, 0], Z = norm([-0.6, 0, 0.8]), X = norm(cross(Y, Z)), W = 0.58, Hs = 1.12, hw = W / 2, hh = Hs / 2;
    const Sc = add(C, mul(Z, 0.035));
    const dome = (x: number, y: number) => 0.03 * Math.max(0, 1 - (x / hw) ** 2 - (y / hh) ** 2);
    const spine = (x: number, y: number) => { const w = mix(0.028, 0.012, Math.abs(y) / hh); return 0.012 * Math.max(0, 1 - (x / w) ** 2) * capped(1 - Math.abs(y) / hh, 0.05, 0); };
    const at = (x: number, y: number, z: number): V3 => add(add(add(Sc, mul(X, x)), mul(Y, y)), mul(Z, z + dome(x, y)));
    const polar = (u: number, v: number, rr0: number) => { const ph = u * TAU, rr = mix(rr0, 1, v); return [Math.cos(ph) * rr * hw, Math.sin(ph) * rr * hh] as const; };
    surface(m.g('torso', 'shieldFace'), n(130, 16), n(34, 5), (u, v) => { const [x, y] = polar(u, v, 0.0); return at(x, y, spine(x, y)); }, {
      closedU: true, inside: sub(Sc, Z), uvFn: (u, v) => { const [x, y] = polar(u, v, 0.0); return [0.5 + x / W, 0.5 + y / Hs]; },
    });
    surface(m.g('torso', 'shieldBack'), n(60, 12), n(10, 3), (u, v) => { const [x, y] = polar(u, v, 0); return at(x, y, -0.014); }, { closedU: true, inside: add(Sc, Z), size: [2, 0.6] });
    pipe(m.g('torso', 'leatherDark'), t => { const [x, y] = polar(t, 1, 0); return at(x * 1.004, y * 1.002, -0.006); }, () => 0.0095, n(10, 5), n(130, 16), Z);
    for (let k = 0; k < 40; k++) { const [x, y] = polar(k / 40, 1, 0); stud(m.g('torso', 'leatherDark'), at(x * 0.985, y * 0.99, 0.002), Z, 0.0028, 0.002, 6, 2); } // stitches
    // iron strip boss over the spine: a domed band with two riveted wings
    const bossZ = (x: number, y: number) => 0.036 * Math.max(0, Math.cos(Math.min(1, Math.abs(x) / 0.06) * Math.PI / 2)) ** 1.5 * Math.max(0, 1 - (y / 0.05) ** 4) + 0.006;
    const bossW = (x: number) => mix(0.05, 0.034, smooth(0.03, 0.11, Math.abs(x)));
    surface(m.g('torso', 'iron'), n(40, 10), n(10, 4), (u, v) => { const x = mix(-0.12, 0.12, u), y = mix(-1, 1, v) * bossW(x); return at(x, y, spine(x, y) + bossZ(x, y)); }, { size: [0.24, 0.1], inside: sub(Sc, Z) });
    for (const x of [-0.105, 0.105]) for (const y of [-0.022, 0.022]) stud(m.g('torso', 'iron'), at(x, y, 0.008), Z, 0.006, 0.005, n(10, 5), n(4, 2));
  }

  // ---------------- long iron sword in the right hand
  {
    const { C, g, e2 } = b.grip(1), wdir = norm(sub(e2, mul(g, dot(e2, g)))), tdir = cross(g, wdir), at = (s: number) => add(C, mul(g, s));
    const Wd = knots([0, 0.6, 0.9, 1], [0.05, 0.044, 0.04, 0.0]);
    surface(m.g('torso', 'steel'), n(20, 6), n(60, 8), (u, v) => {
      const a = u * TAU, s = mix(0.072, 0.86, v), w = Wd(v) * (v > 0.92 ? Math.sqrt(Math.max(0, 1 - ((v - 0.92) / 0.08) ** 2)) : 1) / 2 + 0.0004;
      const x = Math.cos(a) * w, th = (0.0034 * (1 - (x / (w + 1e-4)) ** 2) - 0.001 * Math.exp(-((x / 0.006) ** 2)) * (1 - v)) * Math.sign(Math.sin(a)) * Math.min(1, Math.abs(Math.sin(a)) * 8);
      return add(at(s), add(mul(wdir, x), mul(tdir, th)));
    }, { closedU: true, size: [0.1, 0.8] });
    // grip wrapped in cord, a bronze bell guard and a disc pommel
    pipe(m.g('torso', 'cord'), t => at(mix(-0.06, 0.062, t)), t => 0.0148 + 0.0014 * Math.abs(Math.sin(t * 70)), n(12, 6), n(50, 6), wdir);
    surface(m.g('torso', 'bronze'), n(24, 8), n(8, 3), (u, v) => {
      const a = u * TAU, x = Math.cos(a) * 0.034, z = Math.sin(a) * 0.016, arch = 0.012 * (1 - (x / 0.034) ** 2);
      return add(at(0.066 - arch + mix(-0.006, 0.006, v)), add(mul(wdir, x), mul(tdir, z)));
    }, { closedU: true, size: [0.1, 0.02] });
    lathe(m.g('torso', 'bronze'), v => [knots([0, 0.3, 0.6, 1], [0.012, 0.024, 0.026, 0.0])(v), v * 0.022], n(24, 8), n(10, 4), basis(wdir, mul(g, -1), mul(tdir, -1), at(-0.064)));
  }
  DETAIL.small = true;
  return m;
}

/** Tube with radius r(t, worldDir, angle), a limb with wrinkles. */
function limbW(g: Geo, a: V3, b: V3, r: (t: number, d: V3, ang: number) => number, nu: number, nv: number) {
  const T = norm(sub(b, a)); let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
  return surface(g, nu, nv, (u, t) => { const ang = u * TAU, d = add(mul(B, Math.cos(ang)), mul(N, Math.sin(ang))); return add(lerp3(a, b, t), mul(d, r(t, d, ang))); }, { closedU: true, size: [0.3, 0.45] });
}
