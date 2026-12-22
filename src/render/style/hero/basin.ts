// Basin Ward Shield, the fourth north star soldier. Owned by the Art agent.
// The approved phalanx unit (`cl_ward` in docs/units/roster.md) as an original Greek and Macedonian
// design: a bronze helmet with a tall black horsehair crest cut like a horse's mane; a cuirass of
// stiffened black linen edged in turquoise, with a belt of silver scales; two tiers of black strips over a
// turquoise tunic; bronze greaves; a big round obsidian shield with the horse; a long thrusting spear.
// Stance "at ease": spear upright in the right hand, shield resting on the ground at his left.
import { Body, heroic, knots } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { add, apply, basis, blob, bump, capped, cross, dot, lathe, lerp3, mix, mul, norm, rng, smooth, strap, sub, surface, TAU, torus } from './geom';
import type { V3 } from './geom';
import { armRing, band, bowl, bowlPoint, DETAIL, pipe, rimEl, rimOf, scaleTemplate, scatter, shoulderSurface, skirt, skirtFn, sleeve, stud, torsoShell } from './kit';
import type { Bowl, SkirtOpts } from './kit';
import { beard, cheekGuards, greave, hemBand, scabbard } from './parts';

export const BN_POSE: Pose = heroic({
  hipR: [0.092, 0.94, 0], kneeR: [0.115, 0.51, 0.02], ankleR: [0.13, 0.085, -0.03], footYawR: 0.3,
  hipL: [-0.092, 0.94, 0], kneeL: [-0.12, 0.515, 0.06], ankleL: [-0.145, 0.085, 0.05], footYawL: -0.2,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.275, 1.155, 0.02], handR: { wrist: [0.31, 1.17, 0.255], axis: norm([0.03, 1, 0.03]), r: 0.0145 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.3, 1.16, -0.02], handL: { wrist: [-0.4, 1.0, 0.16], axis: norm([0.95, 0, 0.31]), r: 0.018 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.05, headPitch: 0.06,
});

const HELM: Bowl = {
  rx: 0.097, ry: 0.142, rzF: 0.109, rzB: 0.124, cy: -0.002, cz: -0.004,
  rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.016, 0.034 - 0.022 * bump(a - Math.PI / 2, 0.13), s) : mix(0.016, -0.06, Math.pow(-s, 0.7)); },
  point: (a, el) => 1 + 0.05 * bump(el - 0.5, 0.25) * Math.max(0, -Math.sin(a)),
};

export function buildBasin(detail = 1): Model {
  const m = new Model(detail), b = new Body(BN_POSE), P = BN_POSE, n = (k: number, min = 3) => m.n(k, min), small = detail >= 0.25, fine = detail >= 0.5;
  DETAIL.small = small;
  const H = b.headXf, dirH = (v: V3): V3 => sub(apply(H, v), apply(H, [0, 0, 0]));
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.crest = apply(H, [0, HELM.cy + HELM.ry, HELM.cz]);

  // ---------------- body
  b.head(m, { stubble: 0.8, brow: 0.22 });
  b.neck(m);
  b.arm(m, 1, 0.3); b.arm(m, -1, 0.3); b.hand(m, 1); b.hand(m, -1);
  b.leg(m, 1, 0.45); b.leg(m, -1, 0.45);
  b.shoe(m, 1, 'leather', 0.105); b.shoe(m, -1, 'leather', 0.105);
  beard(m, b, { drop: 0.012, strands: 620, seed: 61 });
  for (const side of [1, -1] as const) { // dark leather wrist guards with silver studs
    surface(m.g('torso', 'leatherDark'), n(36, 8), n(22, 4), (u, v) => b.round(side, 1, mix(0.45, 0.93, v), u * TAU, 0.003 + 0.003 * (bump(v, 0.06) + bump(v - 1, 0.06))).p, { closedU: true, size: [0.25, 0.13] });
    for (const t of [0.48, 0.905]) armRing(m.g('torso', 'trim'), b, side, 1, t, 0.0065, 0.003, n(8, 4), n(40, 10));
  }

  // ---------------- tunic
  const tunic: SkirtOpts = { yTop: 1.0, yHem: 0.61, off: 0.004, flare: 0.04, folds: { n: 12, amp: 0.017, seed: 14 }, nu: n(170, 24), nv: n(40, 6) };
  skirt(m.g('root', 'tunic'), b, tunic); hemBand(m.g('root', 'linen'), b, tunic, 0.05);
  for (const s of [1, -1] as const) sleeve(m.g('torso', 'tunic'), b, s, 0, 0.5, 0.008, { n: 6, amp: 0.006, seed: 17 + s }, n(56, 10), n(16, 3));

  // ---------------- two tiers of stiff linen strips, turquoise ends and silver studs
  const strips = (o: SkirtOpts, N: number, ph: number, len: number, lift: number, end: boolean) => {
    const f = skirtFn(b, o);
    for (let k = 0; k < N; k++) {
      const a = ((k + ph) / N) * TAU, at = (t: number): V3 => { const q = f(a, 1 - t * len)[0], p = lerp3(b.torso(a, q[1] - 0.012, 0.016 + (end ? 0.005 : 0)), q, smooth(0.12, 0.55, t)); return add(p, mul(norm([p[0], 0, p[2]]), lift)); };
      const c = at(1), c2 = f(a + TAU / N, 1 - len)[0], w = Math.hypot(c2[0] - c[0], c2[2] - c[2]) * 0.93, out = (): V3 => { const p = at(0.7); return norm([p[0], 0.15, p[2]]); };
      strap(m.g('root', 'lino'), at, out, w, 0.0045, n(12, 3), n(12, 6));
      strap(m.g('root', 'trim'), t => add(at(mix(0.88, 1.004, t)), mul(out(), 0.0012)), out, w * 1.015, 0.0052, n(3, 2), n(12, 6));
      if (end) stud(m.g('root', 'steel'), add(at(0.8), mul(out(), 0.0045)), out(), 0.0068, 0.005, n(10, 5), n(4, 2));
    }
  };
  const tier: SkirtOpts = { yTop: 1.0, yHem: 0.68, off: 0.016, flare: 0.055, folds: { n: 5, amp: 0.004, seed: 3 }, hemWave: 0, nu: 10, nv: 10 };
  strips(tier, 26, 0.5, 1, 0, false); strips({ ...tier, off: 0.033, flare: 0.05 }, 26, 0, 0.8, 0, true);
  // the same strips hang over the upper arms
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL, T = norm(sub(el, sh)), N = norm(sub([0, 0, 1], mul(T, T[2]))), B = cross(T, N);
    for (let k = 0; k < 9; k++) {
      const a0 = mix(-1.35, 1.35, k / 8), d0: V3 = add(mul([side, 0, 0], Math.cos(a0)), mul([0, 0, 1], Math.sin(a0))), d = norm(add(mul(B, dot(d0, B)), mul(N, dot(d0, N))));
      const rr = [0, 0.33, 0.66, 1].map(t => b.armRadius(side, 0, mix(-0.06, 0.36, t), d)), at = (t: number): V3 => add(lerp3(sh, el, mix(-0.06, 0.36, t)), mul(d, knots([0, 0.33, 0.66, 1], rr)(t) + 0.012 + 0.016 * t - 0.03 * Math.pow(1 - smooth(0, 0.42, t), 1.5)));
      strap(m.g('torso', 'lino'), at, () => d, 0.034, 0.004, n(8, 3), n(12, 6));
      strap(m.g('torso', 'trim'), t => add(at(mix(0.84, 1.01, t)), mul(d, 0.0008)), () => d, 0.0345, 0.0042, n(3, 2), n(12, 6));
    }
  }

  // ---------------- black linen cuirass, belt of silver scales, turquoise edges
  torsoShell(m.g('torso', 'lino'), b, 0.965, 1.508, a => 0.022 + 0.004 * Math.max(0, Math.sin(a)), n(110, 16), n(40, 6));
  for (const [y, h, off] of [[0.978, 0.042, 0.043], [1.05, 0.012, 0.029], [1.216, 0.012, 0.03]] as const) band(m.g('torso', 'trim'), b, y, h, off, n(110, 16), 5, 0.003);
  if (fine) {
    const cols = 48, dy = 0.0175;
    scatter(m.g('torso', 'steel'), scaleTemplate(0.027, 0.033, n(5, 2), n(6, 2)), (i, j) => {
      const y = 1.072 + j * dy, a = ((i + (j % 2) * 0.5) / cols) * TAU, p = b.torso(a, y, 0.028), up = sub(b.torso(a, y + 0.01, 0.028), b.torso(a, y - 0.01, 0.028)), sd = sub(b.torso(a + 0.01, y, 0.028), b.torso(a - 0.01, y, 0.028)), o = norm(cross(sd, up));
      return { p, up, out: dot(o, [Math.cos(a), 0, Math.sin(a)]) < 0 ? mul(o, -1) : o };
    }, cols, 8);
  }
  torus(m.g('torso', 'trim'), 0.087, 0.0058, basis([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1.507, -0.013]), 0, TAU, n(48, 10), n(8, 4));
  // shoulder yokes tied down to a silver ring on the chest
  const ring = b.torso(Math.PI / 2, 1.262, 0.036);
  torus(m.g('torso', 'steel'), 0.014, 0.003, basis([1, 0, 0], [0, 0, 1], [0, -1, 0], ring), 0, TAU, n(24, 8), n(8, 4));
  for (const side of [1, -1] as const) {
    const D = shoulderSurface(b, side, 0.036, 0.072, 0.168, -1.7, 1.28), c: V3 = [side * 0.12, 1.3, 0], back = shoulderSurface(b, side, 0.03, 0.072, 0.168, -1.7, 1.28);
    surface(m.g('torso', 'lino'), n(16, 4), n(50, 6), D, { size: [0.12, 0.4], inside: c });
    surface(m.g('torso', 'lino'), n(8, 3), n(4, 2), (u, v) => lerp3(D(u, 1), back(u, 1), v), { size: [0.12, 0.01], inside: false });
    rimOf(m.g('torso', 'trim'), D, 0.0056, n(8, 4), n(50, 6), ['s0', 's1', 't0', 't1']);
    const e = D(0.5, 0.94), en = norm(sub(e, [side * 0.1, 1.25, -0.05]));
    stud(m.g('torso', 'steel'), add(e, mul(en, 0.003)), en, 0.017, 0.009, n(20, 8), n(6, 3)); torus(m.g('torso', 'steel'), 0.0175, 0.0025, basis(norm(cross([0, 1, 0], en)), en, cross(norm(cross([0, 1, 0], en)), en), add(e, mul(en, 0.003))), 0, TAU, n(24, 8), n(6, 3));
    for (const dx of [-0.004, 0.004]) pipe(m.g('torso', 'cord'), t => { const p = lerp3(add(e, [dx, -0.01, 0.006]), add(ring, [side * 0.013, dx, 0.002]), t); return [p[0], p[1], p[2] + 0.006 * Math.sin(Math.PI * t)]; }, () => 0.0023, n(6, 3), n(14, 3));
  }

  // ---------------- sword on a baldric at the left hip
  {
    const path = (t: number): V3 => { const a = mix(0.62, Math.PI - 0.12, t), y = mix(1.4, 0.99, Math.pow(t, 0.9)); return b.torso(a, y, 0.046 + 0.006 * Math.sin(Math.PI * t)); };
    strap(m.g('torso', 'leather'), path, t => { const p = path(t); return norm([p[0], 0.1, p[2]]); }, 0.026, 0.004, n(40, 6), n(12, 6));
    for (let k = 0; k < 9; k++) { const p = path(0.1 + k * 0.095), o = norm([p[0], 0.1, p[2]]); stud(m.g('torso', 'steel'), add(p, mul(o, 0.004)), o, 0.0055, 0.004, n(8, 4), n(4, 2)); }
    const top: V3 = [-0.238, 0.955, 0.0], F = scabbard(m, top, [-0.1, -1, -0.32], 0.58, 0.027, 'leatherDark', 'steel', [0.25]), hp = (k: number) => add(top, mul(F.up, k));
    blob(m.g('torso', 'steel'), 0.04, 0.009, 0.016, basis(F.wA, F.up, F.wB, hp(0.008)), n(20, 8), n(8, 4));
    pipe(m.g('torso', 'bone'), t => hp(mix(0.012, 0.098, t)), t => 0.0115 + 0.0025 * Math.sin(Math.PI * t), n(12, 5), n(18, 4), F.wA);
    blob(m.g('torso', 'steel'), 0.02, 0.014, 0.018, basis(F.wA, F.up, F.wB, hp(0.108)), n(18, 7), n(8, 4));
  }

  // ---------------- greaves
  for (const side of [1, -1] as const) greave(m, b, side, { mat: 'bronze', rim: 'bronze', strap: 'leatherDark', ridge: 0.004 });

  // ---------------- helmet
  const hb = m.g('head', 'bronze');
  bowl(hb, HELM, H, n(130, 16), n(44, 6));
  bowl(m.g('head', 'leatherDark'), HELM, H, n(40, 10), n(10, 3), -0.003, { inside: false, flip: true });
  const onH = (a: number, el: number, off: number) => apply(H, bowlPoint(HELM, a, el, off));
  pipe(hb, t => onH(t * TAU, rimEl(HELM, t * TAU), 0.0015), () => 0.004, n(8, 4), n(150, 16));
  // raised brows sweeping back into a curl at the temple, silver
  for (const s of [1, -1]) {
    pipe(m.g('head', 'steel'), t => { const a = Math.PI / 2 - s * mix(0.04, 1.35, t); return onH(a, rimEl(HELM, a) + 0.1 + 0.16 * Math.sin(Math.PI * Math.pow(t, 0.75)), 0.002); }, t => 0.0046 * capped(t, 0.06, 0.02), n(8, 4), n(40, 6));
    pipe(m.g('head', 'steel'), t => { const r = 0.13 * (1 - t), w = t * TAU * 1.4 - 0.6, a = Math.PI / 2 - s * (1.35 + r * Math.sin(w) * 0.9); return onH(a, rimEl(HELM, a) + 0.22 - r * Math.cos(w), 0.003); }, t => 0.0042 * (1 - 0.3 * t), n(8, 4), n(40, 6));
  }
  // flared neck guard
  const guard = (u: number, v: number, off: number): V3 => {
    const a = mix(Math.PI + 0.35, TAU - 0.35, u), w = Math.pow(Math.sin(u * Math.PI), 0.6), p = bowlPoint(HELM, a, rimEl(HELM, a) + 0.03, 0.001);
    return add(add(p, mul([Math.cos(a), 0, Math.sin(a)], 0.036 * Math.pow(v, 1.4) * w)), [0, -0.034 * v * w + off, 0]);
  };
  surface(hb, n(60, 10), n(12, 4), (u, v) => apply(H, guard(u, v, 0)), { size: [0.3, 0.06], inside: apply(H, [0, -0.3, 0]) });
  surface(hb, n(30, 8), n(6, 2), (u, v) => apply(H, guard(u, v, -0.002)), { size: [0.3, 0.06], inside: apply(H, [0, 0.3, 0]) });
  pipe(hb, t => apply(H, guard(t, 1, 0)), () => 0.003, n(6, 3), n(50, 8));
  cheekGuards(m, b, HELM, 'bronze', 'bronze', knots([0, 0.25, 0.5, 0.75, 1], [0.95, 0.8, 0.92, 1.08, 0.8]), knots([0, 0.5, 1], [0.08, 0.12, 0.5]), -0.098);

  // ---------------- crest: a horse's mane from the brow to the nape, on a turquoise-edged holder
  {
    const ps0 = 1.02, ps1 = -1.42, hold = (k: number, off: number): V3 => { const ps = mix(ps0, ps1, k); return bowlPoint(HELM, ps > 0 ? Math.PI / 2 : (3 * Math.PI) / 2, Math.PI / 2 - Math.abs(ps), off); };
    const ctr: V3 = [0, HELM.cy, HELM.cz], upAt = (k: number) => norm(sub(hold(k, 0.02), ctr));
    for (const [mat, w, h0, h1] of [['trim', 0.0125, 0.004, 0.02], ['steel', 0.0145, 0.001, 0.007]] as const) surface(m.g('head', mat), n(12, 6), n(60, 8), (u, k) => { const a = u * TAU, p = hold(k, mix(h0, h1, 0.5 + 0.5 * Math.sin(a))); return apply(H, [p[0] + Math.cos(a) * w * capped(k, 0.02, 0.02), p[1], p[2]]); }, { closedU: true, size: [0.05, 0.3] });
    const r = rng(73), cnt = small ? Math.round(1500 * Math.min(1, detail) ** 1.8) : 0, tall = knots([0, 0.12, 0.4, 0.7, 1], [0.052, 0.085, 0.1, 0.092, 0.075]);
    for (let i = 0; i < cnt; i++) {
      const k0 = r(), lat = (r() - 0.5) * 2, base = hold(k0, 0.017), up = upAt(k0), back = norm(sub(hold(Math.min(1, k0 + 0.01), 0.02), hold(Math.max(0, k0 - 0.01), 0.02)));
      const h = tall(k0) * (0.93 + 0.1 * r()), sw = 0.012 + 0.022 * r() + 0.02 * k0, sh = 0.75 + 0.6 * r();
      pipe(m.g('crest', 'crest'), t => { const q = add(add(base, mul(up, h * t)), mul(back, sw * t * t)); return apply(H, [lat * (0.0085 + 0.004 * t) + q[0], q[1], q[2]]); }, t => 0.0026 * (1 - 0.4 * t), n(5, 3), n(5, 2), dirH([1, 0, 0]), { col: (_u, t) => sh * mix(0.5, 1, t) });
    }
    // the tail falls down the back
    for (let i = 0; i < Math.round(cnt * 0.2); i++) {
      const lat = (r() - 0.5) * 2, k0 = 0.86 + 0.14 * r(), base = hold(k0, 0.02), L = 0.24 + 0.12 * r(), sh = 0.75 + 0.6 * r(), o = 0.05 + 0.05 * r();
      pipe(m.g('crest', 'crest'), t => apply(H, [lat * (0.009 + 0.012 * t), base[1] - L * t * t * 0.75 - L * 0.25 * t, base[2] - o * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) - 0.02 * t]), t => 0.0028 * (1 - 0.6 * t), n(5, 3), n(10, 3), dirH([1, 0, 0]), { col: () => sh });
    }
    if (!small) surface(m.g('crest', 'crest'), n(30, 8), 2, (u, v) => { const p = hold(u, 0.017); return apply(H, add(p, mul(upAt(u), tall(u) * v))); }, { size: [0.3, 0.1], inside: false });
  }

  // ---------------- round shield on the ground, left hand on the rim
  {
    const { C, g } = b.grip(-1), X = norm([g[0], 0, g[2]]), Zs = norm(cross(X, [0, 1, 0])), Rs = 0.47;
    // lean the shield back until its rim, Rs * 2 across, reaches from the ground to the hand
    const lean = Math.sqrt(Math.max(0.0001, (2 * Rs) ** 2 - C[1] ** 2)), foot = add([C[0], 0, C[2]], mul(Zs, C[1] < 2 * Rs ? lean : 0.1));
    const Y = norm(sub(C, foot)), Z = norm(cross(X, Y)), Sc = sub(C, mul(Y, Rs + 0.004));
    const prof = (q: number) => 0.085 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, q / 0.885), 2.6)), 0.8);
    const at = (ph: number, q: number, z: number): V3 => add(add(add(Sc, mul(X, Math.cos(ph) * Rs * q)), mul(Y, Math.sin(ph) * Rs * q)), mul(Z, z + prof(q)));
    surface(m.g('torso', 'shieldFace'), n(130, 18), n(44, 6), (u, v) => at(u * TAU, v, 0), { closedU: true, inside: sub(Sc, Z), uvFn: (u, v) => [0.5 + Math.cos(u * TAU) * v * 0.5, 0.5 - Math.sin(u * TAU) * v * 0.5] });
    surface(m.g('torso', 'shieldBack'), n(70, 14), n(12, 3), (u, v) => at(u * TAU, v, -0.012), { closedU: true, inside: add(Sc, Z), size: [2.6, 0.46] });
    pipe(m.g('torso', 'steel'), t => at(t * TAU, 1, -0.006), () => 0.0095, n(10, 5), n(150, 18), Z);
    for (let k = 0; k < 28; k++) stud(m.g('torso', 'steel'), at(((k + 0.5) / 28) * TAU, 0.94, 0.0005), Z, 0.0062, 0.005, n(10, 5), n(4, 2));
  }

  // ---------------- long spear
  {
    const { C, g } = b.grip(1), Pb = sub(C, mul(g, C[1] / g[1])), at = (s: number) => add(Pb, mul(g, s)), gs = C[1] / g[1];
    const seg = (mat: 'shaft' | 'bronze' | 'steel' | 'cord' | 'trim', s0: number, s1: number, r: (t: number) => number, nu = 12, nv = 8) => pipe(m.g('torso', mat), t => at(mix(s0, s1, t)), r, n(nu, 4), n(nv, 2), [0, 0, 1]);
    seg('bronze', 0, 0.2, t => mix(0.002, 0.0175, smooth(0, 0.75, t)), 4, 12); seg('bronze', 0.2, 0.25, t => 0.0195 - 0.002 * t, 14, 4);
    seg('shaft', 0.24, 2.17, t => mix(0.0152, 0.0132, t), 14, 24);
    seg('cord', gs - 0.09, gs + 0.09, t => 0.0158 + 0.0012 * Math.abs(Math.sin(t * 66)), 14, 70);
    seg('steel', 2.13, 2.25, t => mix(0.0165, 0.0095, t), 14, 6); seg('trim', 2.095, 2.135, t => 0.0165 + 0.001 * Math.sin(t * 40), 12, 16);
    const w = norm(sub([1, 0, 0.1], mul(g, dot([1, 0, 0.1], g)))), th = cross(g, w), W = knots([0, 0.18, 0.4, 0.75, 1], [0.006, 0.024, 0.027, 0.015, 0]);
    surface(m.g('torso', 'steel'), n(24, 8), n(30, 6), (u, v) => { const a = u * TAU, c = Math.cos(a), x = c * (W(v) + 0.0003); return add(at(mix(2.22, 2.47, v)), add(mul(w, x), mul(th, (0.0075 * bump(c, 0.22) + 0.0025) * Math.sin(a) * Math.pow(1 - v, 0.4)))); }, { closedU: true, size: [0.1, 0.25] });
  }
  DETAIL.small = true;
  return m;
}
