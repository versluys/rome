// Highland Clans (Cascadia) Torcbearer, the hero model (issue #73). Owned by the Art agent.
// The chief's kin as raiders, an original design: a battered iron helmet with bronze bosses and no face
// guards, over wild red hair, a full beard and fir-green war paint; a wolf pelt across the shoulders; an
// iron mail shirt gone ragged over a wool tunic; crossed straps, a string of bear claws, gold torc and arm
// rings; painted bare arms; a torn gold check cloak; fir-green plaid trousers into fur boots; a hacked oval
// shield, gold with a breaching orca, with a wooden spine and an iron strip boss; a long iron sword.
// Stance: weight on the back foot, sword up, shield out at his left.
import { Body, heroic, knots } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { add, apply, basis, blob, bump, capped, clamp, cross, dot, Geo, lathe, lerp3, mix, mul, norm, rbox, rng, smooth, strap, sub, surface, TAU, torus, translate, IDENT, xfMul } from './geom';
import type { V3 } from './geom';
import { armRing, band, bowl, bowlPoint, DETAIL, foldField, pipe, rimEl, rimOf, sampled, shoulderSurface, skirt, skirtFn, sleeve, stud, torsoShell } from './kit';
import type { Bowl, SkirtOpts } from './kit';
import { beard, hangingCloak, pelt } from './parts';

export const HC_POSE: Pose = heroic({
  hipR: [0.095, 0.94, 0], kneeR: [0.13, 0.515, 0.06], ankleR: [0.155, 0.085, 0.04], footYawR: 0.3,
  hipL: [-0.095, 0.94, 0], kneeL: [-0.11, 0.51, -0.02], ankleL: [-0.125, 0.085, -0.06], footYawL: -0.1,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.285, 1.15, -0.06], handR: { wrist: [0.435, 1.13, 0.12], axis: norm([0.12, 0.95, 0.24]), r: 0.016 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.265, 1.13, -0.03], handL: { wrist: [-0.345, 1.08, 0.215], axis: [0, 1, 0], r: 0.016 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.1, headPitch: 0.02,
});

/** Tall bowl tapering toward a knob, rim low at the back. */
const HELM: Bowl = {
  rx: 0.098, ry: 0.16, rzF: 0.11, rzB: 0.13, cy: -0.012, cz: -0.004,
  rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.016, 0.036, s) : mix(0.016, -0.02, -s); },
  point: (_a, el) => 1 - 0.15 * Math.pow(Math.max(0, Math.sin(el)), 4),
};

export function buildClans(detail = 1): Model {
  const m = new Model(detail), b = new Body(HC_POSE), P = HC_POSE, n = (k: number, min = 3) => m.n(k, min), small = detail >= 0.25;
  DETAIL.small = small;
  const H = b.headXf, dirH = (v: V3): V3 => sub(apply(H, v), apply(H, [0, 0, 0]));
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.cloak = [0, 1.46, -0.08];
  m.pivots.crest = apply(H, [0, HELM.cy + HELM.ry * 0.8, HELM.cz]);

  // ---------------- body
  // war paint: a band across the eyes, streaks running from it, and a scar through the left cheek
  const ragged = (q: number) => 0.0012 * Math.sin(q * 190) + 0.0008 * Math.sin(q * 520 + 1), PAINT: V3 = [0.13, 0.33, 0.24];
  const tint = (k: number, c: V3 = PAINT): V3 | null => (k <= 0 ? null : [mix(1, c[0], k), mix(1, c[1], k), mix(1, c[2], k)]);
  b.head(m, {
    stubble: 0.5, brow: 0.4, paint: (x, y) => {
      const edge = 0.0012, band = smooth(-0.0125 - edge, -0.0125 + edge, y + ragged(x)) * smooth(0.0225 + edge, 0.0225 - edge, y + ragged(x + 0.3));
      let k = band;
      for (const [sx, w, low] of [[0.024, 0.0036, -0.046], [0.036, 0.0042, -0.056], [0.049, 0.0036, -0.042], [-0.03, 0.004, -0.05], [-0.043, 0.0036, -0.04]] as const) k = Math.max(k, y < 0 ? smooth(w + edge, w - edge, Math.abs(x - sx - 0.12 * (y + 0.01) * Math.sign(sx) + 0.0007 * Math.sin(y * 240 + sx * 900)) + 0.0025 * smooth(-0.02, low, y)) * smooth(low - 0.004, low + 0.006, y) : 0);
      const t = clamp((y - 0.03) / -0.075), sc = Math.abs(x + mix(0.052, 0.034, t)), scar = y < 0.03 && y > -0.045 ? smooth(0.0022, 0.0008, sc) : 0;
      return scar > 0.3 ? tint(scar, [1.12, 0.72, 0.68]) : tint(k * 0.92);
    },
  });
  b.neck(m);
  // two painted bands and a broken third on each upper arm, finger-streaks down the forearm
  for (const side of [1, -1] as const) b.arm(m, side, 0.1, 'torso', (t, p) => {
    const e = 0.02, w = 0.012 * Math.sin(p[0] * 210 + p[2] * 160), bd = (c: number, h: number) => smooth(h + e, h - e, Math.abs(t + w - c));
    const streak = t > 1.05 && t < 1.42 ? smooth(0.2, 0.45, Math.sin((p[1] + p[0] * 0.4) * 330)) * smooth(1.42, 1.36, t + w * 2) : 0;
    return tint(Math.max(bd(0.52, 0.03), bd(0.64, 0.045), Math.sin(p[2] * 260) > 0 ? bd(0.76, 0.02) : 0, side > 0 ? streak : 0) * 0.88);
  });
  b.shoe(m, 1, 'leather', 0.1); b.shoe(m, -1, 'leather', 0.1);

  // ---------------- plaid trousers, cross-gartered
  for (const side of [1, -1] as const) {
    const hip = side > 0 ? P.hipR : P.hipL, kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL, inner: V3 = [-side, 0, 0];
    const g = m.g('root', 'trousers'), f = foldField({ n: 6, amp: 1, seed: 20 + side });
    const thigh = (t: number, d: V3) => mix(0.086, 0.056, t) + 0.012 * bump(t - 0.5, 0.3) * Math.max(0, d[2]) ** 2 + 0.01 * bump(t - 0.15, 0.25) * Math.max(0, dot(d, inner));
    const calf = (t: number, d: V3) => mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * Math.max(0, -d[2]);
    limbW(g, hip, kn, (t, d, a) => thigh(t, d) * mix(0.8, 1, smooth(0, 0.25, t)) + 0.012 + 0.006 * f(a, t) * (0.4 + bump(t - 0.95, 0.12)) + 0.006 * bump(t - 0.97, 0.05), n(40, 10), n(26, 4));
    limbW(g, kn, an, (t, d, a) => calf(t, d) + 0.016 + 0.005 * f(a + 2, t) * bump(t, 0.25) + 0.003 * Math.sin(t * 40 + a * 2) * bump(t - 1, 0.25), n(40, 10), n(26, 4));
    blob(g, 0.07, 0.07, 0.072, translate(kn[0], kn[1], kn[2] + 0.004), n(20, 8), n(12, 4));
    // leather garters crossing up the shin
    const T = norm(sub(kn, an)); let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
    for (const dir of [1, -1]) {
      pipe(m.g('root', 'leatherDark'), t => {
        const tt = mix(0.06, 0.62, t), a = dir * t * TAU * 2.25 + 1, d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a)));
        const c = lerp3(an, kn, tt), r = calf(1 - tt, d) + 0.036;
        return add(c, mul(d, r));
      }, () => 0.0052, n(6, 3), n(70, 10), T);
    }
    // fur boots, hair down, bound by the garters
    pelt(m, 'root', (u, v) => { const a = u * TAU, d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a))), t = mix(0.24 + 0.03 * Math.sin(a * 5), 0.97, v); return add(lerp3(kn, an, t), mul(d, calf(t, d) + 0.024 + 0.004 * Math.sin(v * Math.PI * 7))); }, lerp3(kn, an, 0.6), { clumps: 420, per: 5, len: 0.042, lift: 0.011, seed: 90 + side, nu: 36, nv: 20 });
  }

  // ---------------- mail shirt, mail shoulder cape, ring border
  const mailSkirt: SkirtOpts = { yTop: 1.0, yHem: 0.755, off: 0.02, flare: 0.035, folds: { n: 7, amp: 0.009, seed: 11 }, nu: n(160, 24), nv: n(30, 5), stiff: 1.2, hemWave: 0.026 };
  const shirt: SkirtOpts = { yTop: 0.99, yHem: 0.655, off: 0.01, flare: 0.05, folds: { n: 9, amp: 0.018, seed: 19 }, nu: n(200, 24), nv: n(40, 5), hemWave: 0.018 };
  skirt(m.g('root', 'tunic'), b, shirt);
  const hemF = skirtFn(b, mailSkirt);
  torsoShell(m.g('torso', 'mail'), b, 0.98, 1.485, () => 0.018, n(110, 16), n(36, 6));
  skirt(m.g('root', 'mail'), b, mailSkirt);
  sleeve(m.g('torso', 'mail'), b, 1, 0, 0.34, 0.009, { n: 7, amp: 0.006, seed: 13 }, n(56, 10), n(14, 3));
  sleeve(m.g('torso', 'mail'), b, -1, 0, 0.34, 0.009, { n: 7, amp: 0.006, seed: 15 }, n(56, 10), n(14, 3));
  // ---------------- wolf pelt over the shoulders, open at the chest
  {
    const c: V3 = [0, 1.3, -0.012], skipF = (i: number) => i < 6 || i === 10, open = 0.5;
    const f = (u: number, v: number): V3 => {
      const a = mix(Math.PI / 2 + open, Math.PI / 2 + TAU - open, u), back = Math.max(0, -Math.sin(a)), end = smooth(0.1, 0, Math.min(u, 1 - u));
      const low = 0.12 - 0.62 * back - 0.5 * end + 0.07 * Math.sin(a * 7) + 0.05 * Math.sin(a * 13 + 1), el = mix(1.12, low, v), ce = Math.cos(el), d: V3 = [Math.cos(a) * ce, Math.sin(el), Math.sin(a) * ce];
      return add(c, mul(d, b.hit(c, d, 0.066, 0.45, p => b.sdf(p, skipF))));
    };
    pelt(m, 'cloak', sampledGrid(f, 72, 18), c, { clumps: 1700, per: 6, len: 0.062, lift: 0.024, seed: 57, nu: 72, nv: 18, thick: 0.0024 });
  }
  // ---------------- crossed straps with an iron ring, a string of bear claws
  {
    const mid = b.torso(Math.PI / 2, 1.2, 0.034);
    for (const s of [1, -1]) {
      const path = (t: number): V3 => { const a = mix(Math.PI / 2 - s * 0.95, Math.PI / 2 + s * 1.15, t); return b.torso(a, mix(1.4, 1.03, t) + 0.0 * s, 0.026 + 0.006 * Math.sin(Math.PI * t)); };
      strap(m.g('torso', 'leather'), path, t => { const p = path(t); return norm([p[0], 0, p[2]]); }, 0.034, 0.005, n(40, 6), n(12, 6));
      for (let k = 1; k < 10; k++) { const p = path(k / 10), o = norm([p[0], 0, p[2]]); if (Math.abs(p[1] - mid[1]) > 0.035) stud(m.g('torso', 'iron'), add(p, mul(o, 0.0085)), o, 0.0065, 0.005, n(10, 5), n(4, 2)); }
    }
    torus(m.g('torso', 'iron'), 0.03, 0.006, basis([1, 0, 0], [0, 0, 1], [0, -1, 0], [mid[0], mid[1] + 0.01, mid[2] + 0.012]), 0, TAU, n(32, 10), n(8, 4));
    const cord = (t: number): V3 => { const a = mix(0.62, Math.PI - 0.62, t), y = 1.44 - 0.1 * Math.sin(Math.PI * t); return b.torso(a, y, 0.03); };
    pipe(m.g('torso', 'leatherDark'), cord, () => 0.0028, n(6, 3), n(60, 8));
    for (let k = 0; k < 11; k++) {
      const p = cord(0.14 + k * 0.072), o = norm([p[0], 0.25, p[2]]), L = 0.034 + 0.018 * Math.sin(Math.PI * (k + 0.5) / 11);
      pipe(m.g('torso', 'bone'), t => add(add(p, [0, 0.004 - L * t, 0]), mul(o, 0.004 + 0.02 * t * t - 0.006 * t)), t => 0.0062 * Math.pow(1 - t, 0.7) + 0.0003, n(8, 4), n(8, 3), o);
      stud(m.g('torso', k % 2 ? 'gold' : 'iron'), add(p, mul(o, 0.002)), o, 0.006, 0.005, n(8, 4), n(4, 2));
    }
  }

  // ---------------- belt with a bronze plate, chain sword belt round the hips, empty scabbard
  band(m.g('torso', 'leather'), b, 1.0, 0.07, 0.034, n(96, 16));
  {
    const p = b.torso(Math.PI / 2, 1.0, 0.04);
    rbox(m.g('torso', 'bronze'), 0.085, 0.055, 0.008, translate(p[0], p[1], p[2] + 0.002), 0.18, n(18, 8), n(10, 4));
    for (const [x, y] of [[-0.032, 0.018], [0.032, 0.018], [-0.032, -0.018], [0.032, -0.018], [0, 0]] as const) stud(m.g('torso', 'bronze'), [p[0] + x, p[1] + y, p[2] + 0.007], [0, 0, 1], x === 0 ? 0.012 : 0.005, x === 0 ? 0.008 : 0.004, n(12, 5), n(4, 2));
    const link = new Geo(); torus(link, 0.0085, 0.0022, IDENT, 0, TAU, n(12, 6), n(6, 3));
    const N = detail >= 0.5 ? 2 * Math.round(48 * Math.min(1, detail * 1.2)) : 0;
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
    const c: V3 = [0, 1.522, -0.006], gap = 0.36, base = (t: number): V3 => { const a = Math.PI / 2 + gap + t * (TAU - 2 * gap); return add(c, [Math.cos(a) * 0.083, -0.018 * Math.sin(a) + 0.006, Math.sin(a) * 0.081]); };
    for (let k = 0; k < 3; k++) {
      pipe(m.g('torso', 'gold'), t => {
        const p = base(t), q = base(Math.min(1, t + 0.002)), tg = norm(sub(q, p)), out = norm([p[0] - c[0], 0, p[2] - c[2]]), up = cross(tg, out), a = t * 34 + (k * TAU) / 3;
        return add(p, add(mul(out, Math.cos(a) * 0.0042), mul(up, Math.sin(a) * 0.0042)));
      }, () => 0.0033, n(8, 4), n(detail < 0.5 ? 80 : 220, 12));
    }
    for (const t of [0, 1]) { const p = base(t), o = norm([p[0], 0, p[2] - c[2]]); lathe(m.g('torso', 'gold'), v => [0.012 * Math.sin(Math.PI * v) + 0.002, (v - 0.5) * 0.026], n(20, 8), n(12, 4), basis(norm(cross([0, 1, 0], o)), o, [0, 1, 0], add(p, mul(o, 0.006)))); }
    for (const side of [1, -1] as const) {
      for (const t of [0.43, 0.465]) armRing(m.g('torso', 'gold'), b, side, 0, t, 0.002, 0.0046, n(8, 4), n(44, 10));
      // hide wraps on the forearms, corded
      surface(m.g('torso', 'leatherDark'), n(36, 8), n(30, 4), (u, v) => b.round(side, 1, mix(0.46, 0.92, v) + 0.02 * Math.sin(u * TAU + 1) * (v - 0.5), u * TAU, 0.004 + 0.0028 * Math.abs(Math.sin(v * 13 + u * TAU))).p, { closedU: true, size: [0.25, 0.13] });
      for (const t of [0.5, 0.6, 0.7, 0.8, 0.88]) armRing(m.g('torso', 'cord'), b, side, 1, t, 0.0085, 0.0024, n(6, 3), n(40, 10));
    }
  }

  // ---------------- gold check cloak with a fir-green border, pinned at the right shoulder
  {
    hangingCloak(m, b, { mat: 'cloak', behind: true, a0: -0.12, a1: -Math.PI + 0.12, yTop: 1.47, hem: 0.46, off: 0.054, seed: 31, neck: [0.105, 1.535, -0.02], clear: (a, y) => (y > 1 ? 0 : (p => Math.hypot(p[0], p[2]))(hemF(a, Math.max(0, (y - mailSkirt.yHem) / (mailSkirt.yTop - mailSkirt.yHem)))[0]) + 0.045) });
    const bp = add(shoulderSurface(b, 1, 0.082, 0.07, 0.25, -1.75, 1.45)(0.42, 0.86), [0, 0, 0.012]), bn = norm([0.35, 0.35, 1]);
    stud(m.g('cloak', 'gold'), bp, bn, 0.03, 0.012, n(24, 8), n(6, 3));
    torus(m.g('cloak', 'gold'), 0.03, 0.004, basis(norm(cross([0, 1, 0], bn)), bn, cross(norm(cross([0, 1, 0], bn)), bn), bp), 0, TAU, n(28, 8), n(6, 3));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU, x = norm(cross([0, 1, 0], bn)), y = cross(bn, x); stud(m.g('cloak', 'bronze'), add(bp, add(add(mul(x, Math.cos(a) * 0.019), mul(y, Math.sin(a) * 0.019)), mul(bn, 0.008))), bn, 0.004, 0.004, n(8, 4), 2); }
    pipe(m.g('cloak', 'gold'), t => add(bp, add(mul([1, 0, -0.3], (t - 0.5) * 0.09), mul(bn, 0.002))), t => 0.0025 * capped(t, 0, 0.15) + 0.0005, n(6, 3), n(10, 3));
  }

  // ---------------- helmet: bowl, knob, band of bosses, back brim, cheek guards, horsehair tail
  const hb = m.g('head', 'bronze'), hi = m.g('head', 'iron');
  bowl(hi, HELM, H, n(120, 16), n(44, 6));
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
  surface(hi, n(50, 8), n(6, 2), (u, v) => apply(H, brim(u, v, 0)), { size: [0.3, 0.04], inside: apply(H, [0, -0.3, 0]) });
  surface(hi, n(25, 6), n(3, 2), (u, v) => apply(H, brim(u, v, -0.002)), { size: [0.3, 0.04], inside: apply(H, [0, 0.3, 0]) });
  pipe(hb, t => apply(H, brim(t, 1, -0.001)), () => 0.0028, n(6, 3), n(40, 6));
  // iron straps crossing the crown, riveted
  for (const [a0, a1] of [[Math.PI / 2, 1.5 * Math.PI], [0, Math.PI]] as const) for (const a of [a0, a1]) {
    pipe(hi, t => apply(H, bowlPoint(HELM, a, mix(rimEl(HELM, a) + 0.19, Math.PI / 2, t), 0.0005)), () => 0.0062, n(8, 4), n(30, 6), dirH([1, 0, 0]));
    for (let k = 0; k < 4; k++) { const p = apply(H, bowlPoint(HELM, a, rimEl(HELM, a) + 0.3 + k * 0.27, 0.0055)), o = norm(sub(p, apply(H, [0, HELM.cy, HELM.cz]))); stud(hb, p, o, 0.0055, 0.004, n(8, 4), n(4, 2)); }
  }
  {
    const r = rng(77), strands = small ? Math.round(170 * Math.min(1, detail) ** 1.7) : 0, knob = top(0.04);
    for (let i = 0; i < strands; i++) {
      const spread = (r() - 0.5) * 0.45, len = 0.22 + 0.12 * r(), shade = 0.75 + 0.4 * r();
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

  // ---------------- hair: a mass below the helmet at the back, two braids, loose hair, beard and moustache
  beard(m, b, { drop: 0.05, curl: 0.0009, strands: 900, seed: 83 });
  {
    // long unkempt strands over the beard
    const r = rng(19);
    for (let i = 0; i < (small ? Math.round(420 * Math.min(1, detail) ** 2) : 0); i++) {
      const a = Math.PI / 2 + (r() - 0.5) * 2.3, y0 = -0.088 - 0.02 * r(), p0 = Body.headRaw(a, Math.max(y0, -0.105)), o = norm([p0[0], 0, p0[2]]), mid = Math.cos((a - Math.PI / 2) * 0.9), L = (0.05 + 0.055 * r()) * (0.45 + 0.55 * mid), ph = r() * 6, sh = 0.7 + 0.6 * r();
      pipe(m.g('head', 'hair'), t => apply(H, add(p0, [o[0] * (0.01 + 0.012 * t) - p0[0] * 0.35 * t + 0.005 * Math.sin(t * 7 + ph) * t, -L * t, o[2] * (0.011 + 0.014 * Math.sin(t * 2.2))])), t => 0.0019 * (1 - 0.7 * t), n(4, 3), n(7, 3), dirH([0, 0, 1]), { col: () => sh });
    }
  }
  {
    const hg = m.g('head', 'hair');
    surface(hg, n(60, 10), n(30, 5), (u, v) => {
      const a = mix(Math.PI + 0.15, TAU - 0.15, u), y = mix(0.02, -0.13, v), yy = Math.max(-0.1, y);
      const p = Body.headRaw(a, yy), out = norm([p[0], 0, p[2]]);
      const hang = Math.max(0, -0.1 - y), wave = 0.004 * Math.sin(u * 40 + v * 6);
      return apply(H, add(add(p, mul(out, 0.009 + wave + hang * 0.35)), [0, -hang * 0.0, -hang * 0.25]));
    }, { size: [0.2, 0.2], inside: apply(H, [0, -0.05, 0.05]), col: (u, v) => 0.75 + 0.25 * Math.sin(u * 40 + v * 6) * 0.5 + 0.12 });
    // two plaits worked into the beard, gold beads at the ends
    for (const sx of [1, -1]) {
      const q0: V3 = [sx * 0.026, -0.108, Body.frontZ(0.026, -0.1) + 0.012], via = (t: number): V3 => apply(H, [q0[0] + sx * 0.012 * t, q0[1] - 0.15 * t, q0[2] + 0.03 * Math.sin(t * 2) - 0.006 * t]);
      for (let k = 0; k < 3; k++) pipe(hg, t => {
        const p = via(t), ph = t * 30 + (k * TAU) / 3;
        return [p[0] + Math.sin(ph) * 0.0072, p[1], p[2] + Math.cos(ph * 2) * 0.0032];
      }, t => 0.0074 * (1 - 0.4 * t) * capped(t, 0.03, 0.02), n(8, 4), n(detail < 0.5 ? 40 : 80, 8), [0, 0, 1]);
      const e = via(0.9); lathe(m.g('head', 'gold'), v => [0.0098, (v - 0.5) * 0.02], n(18, 6), n(3, 2), translate(e[0], e[1], e[2]));
    }
    // the rest of it, loose and wild, from under the rim onto the pelt
    const w = rng(29);
    for (let i = 0; i < (small ? Math.round(900 * Math.min(1, detail) ** 2) : 0); i++) {
      const a = mix(Math.PI - 0.5 + 0.62, TAU + 0.5 - 0.62, w()) + (w() - 0.5) * 0.1, p0 = Body.headRaw(a, 0.012 - 0.02 * w()), o = norm([p0[0], 0, p0[2]]), L = 0.13 + 0.11 * w(), flare = 0.03 + 0.05 * w(), ph = w() * 6, sh = 0.65 + 0.6 * w(), side = norm([-o[2], 0, o[0]]);
      pipe(hg, t => apply(H, add(add(p0, mul(o, 0.007 + flare * Math.pow(t, 1.4) + 0.012 * Math.sin(Math.PI * t))), add([0, -L * t, -0.02 * t], mul(side, 0.007 * Math.sin(t * 9 + ph) * t)))), t => 0.0022 * (1 - 0.6 * t), n(4, 3), n(9, 3), dirH([0, 0, 1]), { col: () => sh });
    }
    // moustache: long, drooping past the corners of the mouth
    const r = rng(5);
    for (const sx of [1, -1]) for (let i = 0; i < (detail >= 0.5 ? 26 : 0); i++) {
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
    const { C } = b.grip(-1), Y: V3 = [0, 1, 0], Z = norm([-0.3, 0, 0.954]), X = norm(cross(Y, Z)), W = 0.58, Hs = 1.12, hw = W / 2, hh = Hs / 2;
    const Sc = add(C, mul(Z, 0.035));
    const dome = (x: number, y: number) => 0.03 * Math.max(0, 1 - (x / hw) ** 2 - (y / hh) ** 2);
    const spine = (x: number, y: number) => { const w = mix(0.028, 0.012, Math.abs(y) / hh); return 0.012 * Math.max(0, 1 - (x / w) ** 2) * capped(1 - Math.abs(y) / hh, 0.05, 0); };
    const at = (x: number, y: number, z: number): V3 => add(add(add(Sc, mul(X, x)), mul(Y, y)), mul(Z, z + dome(x, y)));
    const polar = (u: number, v: number, rr0: number) => { const ph = u * TAU, rr = mix(rr0, 1, v); return [Math.cos(ph) * rr * hw, Math.sin(ph) * rr * hh] as const; };
    surface(m.g('torso', 'shieldFace'), n(130, 16), n(34, 5), (u, v) => { const [x, y] = polar(u, v, 0.0); return at(x, y, spine(x, y)); }, {
      closedU: true, inside: sub(Sc, Z), uvFn: (u, v) => { const [x, y] = polar(u, v, 0.0); return [0.5 + x / W, 0.5 - y / Hs]; },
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
    const Wd = knots([0, 0.6, 0.9, 1], [0.06, 0.053, 0.047, 0.0]);
    surface(m.g('torso', 'steel'), n(20, 6), n(60, 8), (u, v) => {
      const a = u * TAU, s = mix(0.072, 0.86, v), w = Wd(v) * (v > 0.92 ? Math.sqrt(Math.max(0, 1 - ((v - 0.92) / 0.08) ** 2)) : 1) / 2 + 0.0004;
      const x = Math.cos(a) * w, th = (0.0034 * (1 - (x / (w + 1e-4)) ** 2) - 0.001 * Math.exp(-((x / 0.006) ** 2)) * (1 - v)) * Math.sign(Math.sin(a)) * Math.min(1, Math.abs(Math.sin(a)) * 8);
      return add(at(s), add(mul(wdir, x), mul(tdir, th)));
    }, { closedU: true, size: [0.1, 0.8] });
    // grip wrapped in cord, a bronze bell guard and a disc pommel
    pipe(m.g('torso', 'cord'), t => at(mix(-0.06, 0.062, t)), t => 0.0148 + 0.0014 * Math.abs(Math.sin(t * 70)), n(12, 6), n(50, 6), wdir);
    rbox(m.g('torso', 'bronze'), 0.104, 0.017, 0.028, basis(wdir, g, tdir, at(0.068)), 0.35, n(26, 8), n(12, 5));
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

/** A grid of samples of an expensive surface, read back by smoothed interpolation. */
function sampledGrid(f: (u: number, v: number) => V3, nu: number, nv: number): (u: number, v: number) => V3 {
  const q: V3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) q.push(f(i / nu, j / nv));
  return (u, v) => { const x = clamp(u) * nu, y = clamp(v) * nv, i = Math.min(nu - 1, Math.floor(x)), j = Math.min(nv - 1, Math.floor(y)), at = (a: number, c: number) => q[c * (nu + 1) + a]!; return lerp3(lerp3(at(i, j), at(i + 1, j), x - i), lerp3(at(i, j + 1), at(i + 1, j + 1), x - i), y - j); };
}
