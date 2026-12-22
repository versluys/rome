// River Republic heavy infantryman, the hero model (issue #73). Owned by the Art agent.
// Polybius's line infantryman as an original design: bronze helmet with a red horsehair crest,
// hinged cheek guards, a brow peak and a ribbed neck guard; a shirt of bronze scales with scaled shoulder
// doublers over a blue wool tunic hemmed in red; a red neck scarf; a studded strap apron; bronze greaves; a tall curved shield painted
// with the imperial eagle over the river; a heavy javelin; a short sword on the right hip.
// Stance "at ease": javelin upright in the right hand, shield resting on the ground at his left.
import { Body, heroic, knots } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { add, apply, basis, blob, bump, capped, cross, dot, Geo, lathe, lerp3, mix, mul, norm, rbox, rng, smooth, strap, sub, surface, TAU, torus, translate, IDENT } from './geom';
import type { V3 } from './geom';
import { band, bowl, bowlPoint, DETAIL, pipe, rimEl, rimOf, scaleTemplate, scatter, shoulderSurface, skirt, sleeve, stud, torsoShell } from './kit';
import type { Bowl, SkirtOpts } from './kit';
import { hemBand } from './parts';

export const RR_POSE: Pose = heroic({
  hipR: [0.092, 0.94, 0], kneeR: [0.108, 0.51, 0.03], ankleR: [0.115, 0.085, -0.01], footYawR: 0.15,
  hipL: [-0.092, 0.94, 0], kneeL: [-0.13, 0.515, 0.07], ankleL: [-0.16, 0.085, 0.06], footYawL: -0.35,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.255, 1.14, 0.03], handR: { wrist: [0.28, 1.07, 0.265], axis: norm([0.03, 1, 0.05]), r: 0.0145 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.3, 1.15, -0.02], handL: { wrist: [-0.39, 1.125, 0.2], axis: norm([0.98, 0, 0.2]), r: 0.02 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.15, headPitch: 0.03,
});

/** The helmet bowl, in head space. Rim above the brow, above the ears, low at the nape. */
const HELM: Bowl = {
  rx: 0.096, ry: 0.146, rzF: 0.108, rzB: 0.122, cy: -0.005, cz: -0.004,
  rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.022, 0.04, s) : mix(0.022, -0.042, Math.pow(-s, 0.8)); },
};

export function buildRepublic(detail = 1): Model {
  const m = new Model(detail), b = new Body(RR_POSE), P = RR_POSE, n = (k: number, min = 3) => m.n(k, min), small = detail >= 0.25;
  DETAIL.small = small;
  const H = b.headXf, dirH = (v: V3): V3 => sub(apply(H, v), apply(H, [0, 0, 0]));
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.cloak = [0, 1.45, -0.05];
  m.pivots.crest = apply(H, [0, HELM.cy + HELM.ry, HELM.cz]);

  // ---------------- body
  b.head(m, { stubble: 0.55, brow: 0.3 });
  b.neck(m);
  b.arm(m, 1, 0.3); b.arm(m, -1, 0.3);
  b.hand(m, 1); b.hand(m, -1);
  b.leg(m, 1, 0.55); b.leg(m, -1, 0.55);
  b.shoe(m, 1, 'leather', 0.12); b.shoe(m, -1, 'leather', 0.12);
  for (const side of [1, -1] as const) {
    const an = side > 0 ? P.ankleR : P.ankleL, yaw = side > 0 ? P.footYawR : P.footYawL, fd: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
    // sandal-boot straps: ankle wraps and a strap over the instep
    for (const [y, r] of [[0.1, 0.05], [0.125, 0.044]] as const) torus(m.g('root', 'leatherDark'), r, 0.0045, translate(an[0], y, an[2] + 0.004), 0, TAU, n(32, 8), n(6, 3));
    pipe(m.g('root', 'leatherDark'), t => add([an[0], 0, an[2]], add(mul(fd, mix(0.04, 0.11, t)), [0, mix(0.075, 0.052, t) + 0.035 * Math.sin(Math.PI * t) * 0, 0])), () => 0.005, n(6, 3), n(8, 2));
  }

  // ---------------- tunic: skirt and short sleeves, cobalt wool
  const tunic: SkirtOpts = { yTop: 1.0, yHem: 0.61, off: 0.008, flare: 0.05, folds: { n: 11, amp: 0.02, seed: 3 }, nu: n(170, 24), nv: n(44, 6) };
  skirt(m.g('root', 'tunic'), b, tunic);
  hemBand(m.g('root', 'trim'), b, tunic, 0.1); hemBand(m.g('root', 'trim'), b, tunic, 0.022, 0.002, 0.135);
  for (const s of [1, -1] as const) sleeve(m.g('torso', 'trim'), b, s, 0.44, 0.505, 0.0205, { n: 5, amp: 0.005, seed: s > 0 ? 5 : 7 }, n(56, 10), n(5, 2));
  sleeve(m.g('torso', 'tunic'), b, 1, 0, 0.5, 0.01, { n: 5, amp: 0.006, seed: 5 }, n(56, 10), n(16, 3));
  sleeve(m.g('torso', 'tunic'), b, -1, 0, 0.5, 0.01, { n: 5, amp: 0.006, seed: 7 }, n(56, 10), n(16, 3));

  // ---------------- scale shirt: leather backing, rows of bronze scales, scaled shoulder doublers
  const scaled = detail >= 0.5;
  torsoShell(m.g('torso', scaled ? 'leatherDark' : 'scale'), b, 0.962, 1.48, () => 0.017, n(96, 16), n(30, 5));
  if (scaled) {
    const tpl = scaleTemplate(0.028, 0.034, n(5, 2), n(6, 2)), cols = 54, y0 = 0.985, dy = 0.0172, rows = 26;
    scatter(m.g('torso', 'scale'), tpl, (i, j) => {
      const y = y0 + j * dy, a = ((i + (j % 2) * 0.5) / cols) * TAU, c = Math.cos(a);
      if (y > 1.32 && Math.abs(c) > 0.86) return null; // under the arms; the doublers cover the top
      const p = b.torso(a, y, 0.024), up = sub(b.torso(a, y + 0.01, 0.024), b.torso(a, y - 0.01, 0.024));
      const side = sub(b.torso(a + 0.01, y, 0.024), b.torso(a - 0.01, y, 0.024)), out = norm(cross(side, up));
      return { p, up, out: dot(out, [Math.cos(a), 0, Math.sin(a)]) < 0 ? mul(out, -1) : out };
    }, cols, rows);
    for (const side of [1, -1] as const) {
      const D = shoulderSurface(b, side, 0.034, 0.075, 0.235, -1.75, 1.5), Ds = shoulderSurface(b, side, 0.039, 0.075, 0.235, -1.75, 1.5);
      surface(m.g('torso', 'leatherDark'), n(14, 4), n(40, 6), D, { size: [0.18, 0.4], inside: [side * 0.15, 1.3, 0] });
      const ni = 8, nj = 23;
      scatter(m.g('torso', 'scale'), tpl, (i, j) => {
        const s = (i + 0.5 + (j % 2) * 0.35) / (ni + 0.3), t = (j + 0.5) / nj, p = Ds(s, t);
        if (s > 1) return null;
        const along = sub(Ds(s, Math.min(1, t + 0.01)), Ds(s, Math.max(0, t - 0.01))), up = t < 0.5 ? along : mul(along, -1);
        const across = sub(Ds(Math.min(1, s + 0.01), t), Ds(Math.max(0, s - 0.01), t));
        let out = norm(cross(across, along)); if (dot(out, sub(p, [side * 0.15, 1.3, 0])) < 0) out = mul(out, -1);
        return { p, up, out, s: 0.95 };
      }, ni, nj);
      rimOf(m.g('torso', 'bronze'), D, 0.0045, n(8, 4), n(40, 6), ['s0', 's1', 't0', 't1']);
      // chest closure: a bronze rosette at the end of each doubler, joined by a hook bar
      const e = D(0.45, 1), en = norm(sub(e, [side * 0.1, 1.25, -0.05]));
      stud(m.g('torso', 'bronze'), add(e, mul(en, 0.006)), en, 0.02, 0.008, n(20, 8), n(6, 3));
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; stud(m.g('torso', 'bronze'), add(e, add(mul(en, 0.012), [Math.cos(a) * 0.012 * side, Math.sin(a) * 0.012, 0])), en, 0.0035, 0.003, n(8, 4), 2); }
    }
    pipe(m.g('torso', 'bronze'), t => lerp3(add(shoulderSurface(b, 1, 0.034, 0.06, 0.235, -1.75, 1.5)(0.45, 1), [0, 0, 0.012]), add(shoulderSurface(b, -1, 0.034, 0.06, 0.235, -1.75, 1.5)(0.45, 1), [0, 0, 0.012]), t), () => 0.0035, n(8, 4), n(10, 2));
  }
  // red neck scarf, rolled, knotted at the front
  const scarfC: V3 = [0, 1.49, -0.012];
  pipe(m.g('torso', 'trim'), t => { const a = t * TAU; return add(scarfC, [Math.cos(a) * 0.086, 0.006 * Math.sin(3 * a), Math.sin(a) * 0.08]); },
    t => 0.021 + 0.004 * Math.sin(t * TAU * 7) + 0.002 * Math.sin(t * TAU * 17), n(16, 6), n(80, 12), [0, 1, 0]);
  blob(m.g('torso', 'trim'), 0.022, 0.02, 0.016, translate(0.004, 1.462, 0.092), n(16, 6), n(10, 4));
  for (const s of [1, -1]) strap(m.g('torso', 'trim'), t => [0.004 + s * 0.02 * t, 1.455 - 0.095 * t, 0.106 + 0.02 * Math.sin(Math.PI * t * 0.8) + 0.036 * t], () => [0, 0, 1], 0.03 - 0.008 * 1, 0.004, n(10, 3));

  // ---------------- belt, plaques, strap apron
  band(m.g('torso', 'leather'), b, 0.985, 0.05, 0.036, n(96, 16));
  const plaque = rbox(new Geo(), 0.042, 0.044, 0.006, IDENT, 0.12, n(14, 6), n(8, 4));
  for (let k = 0; k < 16; k++) {
    const a = Math.PI / 2 + (k - 7.5) * 0.2;
    if (k === 7 || k === 8) continue;
    const p = b.torso(a, 0.985, 0.04), out = norm([Math.cos(a), 0, Math.sin(a)]);
    m.g('torso', 'bronze').append(plaque, basis(norm(cross([0, 1, 0], out)), [0, 1, 0], out, p));
    stud(m.g('torso', 'bronze'), add(p, mul(out, 0.004)), out, 0.008, 0.005, n(10, 5), n(4, 2));
  }
  const buckle = b.torso(Math.PI / 2, 0.985, 0.042);
  torus(m.g('torso', 'bronze'), 0.024, 0.005, basis([1, 0, 0], [0, 0, 1], [0, -1, 0], add(buckle, [0, 0, 0.005])), 0, TAU, n(28, 8), n(8, 4));
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k - 2.5) * 0.115, top = b.torso(a, 0.968, 0.042), out = norm([Math.cos(a), 0, Math.sin(a)]);
    const path = (t: number): V3 => add(add(top, [0, -0.26 * t, 0]), mul(out, 0.035 * t * t + 0.01 * t + 0.004 * Math.sin(t * 9 + k)));
    strap(m.g('torso', 'leather'), path, () => out, 0.021, 0.004, n(18, 4), n(8, 6));
    for (let s = 0; s < 7; s++) { const t = 0.08 + s * 0.13; stud(m.g('torso', 'bronze'), add(path(t), mul(out, 0.004)), out, 0.0055, 0.0045, n(10, 5), n(4, 2)); }
    const end = path(1);
    blob(m.g('torso', 'bronze'), 0.012, 0.018, 0.005, chainXf(out, add(end, [0, -0.016, 0])), n(14, 6), n(8, 4));
  }

  // ---------------- greaves
  for (const side of [1, -1] as const) {
    const kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL, inner: V3 = [-side, 0, 0];
    const T = norm(sub(an, kn)); let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
    const g = (u: number, t: number): V3 => {
      const a = mix(Math.PI / 2 - 1.95, Math.PI / 2 + 1.95, u), d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a)));
      const back = Math.max(0, -d[2]), i = Math.max(0, dot(d, inner)), front = Math.max(0, d[2]);
      const r = (t < 0 ? 0.056 : mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * back * (0.7 + 0.3 * i)) + 0.012 * bump(t + 0.01, 0.07) * front * front + 0.009;
      return add(lerp3(kn, an, t), mul(d, r));
    };
    const G = (u: number, v: number) => g(u, mix(-0.09, 0.9, v));
    surface(m.g('root', 'bronze'), n(40, 8), n(48, 6), G, { size: [0.25, 0.42], inside: lerp3(kn, an, 0.4) });
    rimOf(m.g('root', 'bronze'), G, 0.0035, n(8, 4), n(40, 6), ['s0', 's1', 't0', 't1']);
    for (const t of [0.22, 0.72]) {
      const c = lerp3(kn, an, t);
      pipe(m.g('root', 'leatherDark'), k => { const a = mix(Math.PI / 2 + 1.9, Math.PI / 2 + TAU - 1.9, k), d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a))); return add(c, mul(d, Math.hypot(...sub(g(0, t), c)) - 0.002)); }, () => 0.006, n(6, 3), n(20, 4), T);
    }
  }

  // ---------------- helmet
  const hb = m.g('head', 'bronze');
  bowl(hb, HELM, H, n(120, 16), n(40, 6));
  bowl(m.g('head', 'leatherDark'), HELM, H, n(40, 10), n(10, 3), -0.003, { inside: false, flip: true });
  const rimPt = (a: number, off = 0, del = 0) => apply(H, bowlPoint(HELM, a, rimEl(HELM, a) + del, off));
  pipe(hb, t => rimPt(t * TAU, 0.0015), () => 0.0042, n(8, 4), n(120, 16));
  pipe(hb, t => rimPt(mix(0.35, Math.PI - 0.35, t), 0.003, 0.09), t => 0.0048 * capped(t, 0.05, 0.05), n(8, 4), n(60, 8)); // brow band
  // brow peak, a short flange over the eyes
  const peak = (top: boolean) => surface(hb, n(40, 8), n(5, 2), (u, v) => {
    const a = mix(Math.PI / 2 - 1.0, Math.PI / 2 + 1.0, u), w = Math.cos((u - 0.5) * Math.PI), p = bowlPoint(HELM, a, rimEl(HELM, a) + 0.02, 0.002);
    const out = norm([Math.cos(a), 0, Math.sin(a)]);
    return apply(H, add(add(p, mul(out, 0.026 * v * w)), [0, 0.006 * v * w + (top ? 0.0018 : -0.0018), 0]));
  }, { size: [0.2, 0.03], inside: apply(H, [0, top ? -0.2 : 0.3, 0]) });
  peak(true); peak(false);
  // ribbed neck guard
  const guard = (u: number, v: number, off: number): V3 => {
    const a = mix(Math.PI + 0.3, TAU - 0.3, u), w = Math.pow(Math.sin(u * Math.PI), 0.6), p = bowlPoint(HELM, a, rimEl(HELM, a) + 0.03, 0.001);
    const out = norm([Math.cos(a), 0, Math.sin(a)]), rib = 0.003 * (bump(v - 0.22, 0.06) + bump(v - 0.45, 0.06));
    return add(add(p, mul(out, (0.06 * Math.pow(v, 1.2) - 0.004) * w)), [0, -0.03 * v * w + rib + off, 0]);
  };
  surface(hb, n(60, 10), n(14, 4), (u, v) => apply(H, guard(u, v, 0)), { size: [0.3, 0.06], inside: apply(H, [0, -0.3, 0]) });
  surface(hb, n(30, 8), n(6, 2), (u, v) => apply(H, guard(u, v, -0.002)), { size: [0.3, 0.06], inside: apply(H, [0, 0.3, 0]) });
  pipe(hb, t => apply(H, guard(t, 1, -0.001)), () => 0.0032, n(6, 3), n(50, 8));
  // hinged cheek guards
  const aF = knots([0, 0.25, 0.45, 0.7, 0.9, 1], [0.98, 0.8, 0.86, 1.06, 1.0, 0.82]), aB = knots([0, 0.5, 1], [0.12, 0.1, 0.4]);
  for (const sx of [1, -1]) {
    const cg = (s: number, t: number, off: number): V3 => {
      const a = mix(aB(t), aF(t), s), y = mix(HELM.rimY(a) - 0.004, -0.1, t);
      const p = Body.headRaw(a, y), out = norm([p[0], 0, p[2] - 0.0]);
      const q = add(p, mul(out, 0.009 + off + 0.004 * Math.sin(Math.PI * s) * Math.sin(Math.PI * t) + 0.004 * (1 - t)));
      if (sx < 0) q[0] = -q[0];
      return q;
    };
    const F = (s: number, t: number) => apply(H, cg(s, t, 0));
    surface(hb, n(22, 6), n(28, 6), F, { size: [0.06, 0.12], inside: apply(H, [0, -0.02, 0]) });
    surface(hb, n(10, 4), n(12, 4), (s, t) => apply(H, cg(s, t, -0.002)), { size: [0.06, 0.12], inside: apply(H, [sx * 0.3, -0.02, 0.2]) });
    rimOf(hb, F, 0.0028, n(6, 3), n(30, 6), ['s0', 's1', 't1']);
    pipe(hb, t => apply(H, cg(t, 0, 0.002)), () => 0.004, n(8, 4), n(12, 3)); // hinge
    const c = F(0.5, 0.5), cn = norm(sub(c, apply(H, [0, -0.02, 0])));
    stud(hb, c, cn, 0.009, 0.005, n(14, 6), n(5, 2));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; stud(hb, add(c, add(mul(norm(cross(cn, [0, 1, 0])), Math.cos(a) * 0.013), [0, Math.sin(a) * 0.013, 0])), cn, 0.0028, 0.002, n(6, 3), 2); }
  }
  // crest holder and the horsehair crest
  const holder = (k: number, off: number): V3 => {
    const ps = mix(0.9, -0.85, k), a = ps > 0 ? Math.PI / 2 : (3 * Math.PI) / 2;
    return bowlPoint(HELM, a, Math.PI / 2 - Math.abs(ps), off);
  };
  pipe(hb, t => apply(H, holder(t, 0.008)), t => 0.0065 * capped(t, 0.04, 0.04) + 0.001, n(10, 4), n(40, 6), [0, 0, 1]);
  stud(hb, apply(H, holder(0.5, 0.004)), dirH([0, 1, 0]), 0.014, 0.012, n(14, 6), n(5, 2));
  const r = rng(91), strands = small ? Math.round(460 * Math.min(1, detail * 1.2)) : 0, cg = m.g('crest', 'crest');
  const ctr: V3 = [0, HELM.cy, HELM.cz];
  for (let i = 0; i < strands; i++) {
    const p0 = 0.03 + 0.94 * r(), lat = (r() - 0.5) * 2, base = holder(p0, 0.014), up = norm(sub(base, ctr));
    const fwd = norm(sub(holder(Math.min(1, p0 + 0.01), 0.014), holder(Math.max(0, p0 - 0.01), 0.014))); // toward the back
    const side = norm(cross(fwd, up));
    const h = (0.085 * Math.pow(Math.sin(Math.PI * p0), 0.55) + 0.02) * (0.85 + 0.25 * r()), sweep = 0.025 + 0.02 * r(), shade = 0.72 + 0.45 * r();
    const path = (k: number): V3 => apply(H, add(add(add(base, mul(up, h * Math.sin(k * 1.35) / Math.sin(1.35))), mul(fwd, sweep * k * k - 0.004)), mul(side, lat * (0.004 + 0.013 * k))));
    pipe(cg, path, k => 0.0027 * (1 - 0.65 * k), n(5, 3), n(7, 2), dirH([0, 0, 1]), { col: (_u, k) => shade * mix(0.45, 1, smooth(0, 0.45, k)) });
  }

  // ---------------- shield, resting on the ground, left hand on the top rim
  {
    const { C, g } = b.grip(-1), X = norm([g[0], 0, g[2]]);
    const Zs = norm(cross(X, [0, 1, 0])), Bc = add([C[0], 0, C[2]], mul(Zs, 0.12));
    const Y = norm(sub(C, Bc)), Z = norm(cross(X, Y)), Hs = Math.hypot(...sub(C, Bc)), W = 0.64, R = 0.5;
    const hw = W / 2, hh = Hs / 2, Sc = sub(C, mul(Y, hh + 0.004));
    const bound = (ph: number) => { const c = Math.abs(Math.cos(ph)) / hw, s = Math.abs(Math.sin(ph)) / hh; return 1 / Math.pow(Math.pow(c, 7) + Math.pow(s, 7), 1 / 7); };
    const at = (x: number, y: number, z: number): V3 => { const th = x / R; return add(add(add(Sc, mul(X, R * Math.sin(th))), mul(Y, y)), mul(Z, R * Math.cos(th) - R + z)); };
    const polar = (u: number, v: number, z: number) => { const ph = u * TAU, rr = mix(0.07, 1, v) * bound(ph); return at(Math.cos(ph) * rr, Math.sin(ph) * rr, z); };
    surface(m.g('torso', 'shieldFace'), n(120, 16), n(28, 5), (u, v) => polar(u, v, 0), {
      closedU: true, inside: sub(Sc, mul(Z, 1)),
      uvFn: (u, v) => { const ph = u * TAU, rr = mix(0.07, 1, v) * bound(ph); return [0.5 + (Math.cos(ph) * rr) / W, 0.5 - (Math.sin(ph) * rr) / Hs]; },
    });
    surface(m.g('torso', 'shieldBack'), n(60, 12), n(10, 3), (u, v) => { const ph = u * TAU, rr = v * bound(ph); return at(Math.cos(ph) * rr, Math.sin(ph) * rr, -0.016); }, { closedU: true, inside: add(Sc, mul(Z, 1)), size: [2, 0.6] });
    pipe(m.g('torso', 'bronze'), t => polar(t, 1, -0.008), () => 0.0105, n(10, 5), n(120, 16), Z);
    // boss on a flat flange, over the eagle's breast
    const bossR = knots([0, 0.12, 0.25, 0.5, 0.8, 1], [0.113, 0.104, 0.086, 0.078, 0.052, 0.0]), bossH = knots([0, 0.12, 0.25, 0.5, 0.8, 1], [0.0, 0.004, 0.008, 0.026, 0.045, 0.05]);
    lathe(m.g('torso', 'bronze'), v => [bossR(v), bossH(v)], n(48, 10), n(16, 4), basis(X, Z, mul(Y, -1), at(0, 0, 0.002)));
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + Math.PI / 4, p = at(Math.cos(a) * 0.098, Math.sin(a) * 0.098, 0.008); stud(m.g('torso', 'bronze'), p, Z, 0.006, 0.005, n(10, 5), n(4, 2)); }
  }

  // ---------------- heavy javelin in the right hand
  {
    const { C, g } = b.grip(1), Pb = sub(C, mul(g, C[1] / g[1])), at = (s: number) => add(Pb, mul(g, s));
    const seg = (mat: Parameters<Model['g']>[1], s0: number, s1: number, r: (t: number) => number, nu = 12, nv = 6) => pipe(m.g('torso', mat), t => at(mix(s0, s1, t)), r, n(nu, 4), n(nv, 2), [0, 0, 1]);
    seg('iron', 0, 0.075, t => mix(0.008, 0.016, smooth(0, 0.4, t)) * capped(t, 0.01, 0.001) + 0.0005);
    seg('shaft', 0.07, 1.27, t => 0.0145 + 0.0015 * t, 14, 20);
    seg('iron', 1.255, 1.272, () => 0.0205, 14, 3);
    seg('shaft', 1.27, 1.39, t => mix(0.02, 0.016, t), 4, 4);
    seg('iron', 1.385, 1.4, () => 0.019, 14, 3);
    seg('iron', 1.4, 1.985, t => mix(0.0062, 0.0052, t), 8, 10);
    seg('steel', 1.98, 2.045, t => 0.0105 * Math.pow(1 - t, 1.1) * capped(t, 0.04, 0.0001) + 0.0002, 4, 6);
    for (const s of [1.3, 1.36]) { const x = norm(cross(g, [0, 0, 1])); stud(m.g('torso', 'iron'), add(at(s), mul(x, 0.0175)), x, 0.004, 0.003, 8, 3); stud(m.g('torso', 'iron'), add(at(s), mul(x, -0.0175)), mul(x, -1), 0.004, 0.003, 8, 3); }
    // leather grip binding under the hand
    pipe(m.g('torso', 'cord'), t => add(at(mix(C[1] / g[1] - 0.07, C[1] / g[1] + 0.07, t)), [0, 0, 0]), t => 0.0158 + 0.0012 * Math.abs(Math.sin(t * 60)), n(14, 6), n(60, 6), [0, 0, 1]);
  }

  // ---------------- short sword on the right hip
  {
    const s = norm([0.06, -1, -0.1]), top: V3 = [0.255, 0.935, -0.085], L = 0.55;
    const wA = norm(cross(s, [1, 0, 0])), wB = norm(cross(wA, s)); // width roughly along z, thickness along x
    const W = knots([0, 0.85, 1], [0.031, 0.025, 0.012]);
    const sc = (t: number, k: number, grow: number) => surface(m.g('torso', k ? 'bronze' : 'leatherDark'), n(20, 6), n(k ? 3 : 24, 2), (u, v) => {
      const tt = k ? mix(t, t + 0.025 * k, v) : mix(0, 1, v), a = u * TAU, w = W(tt) * capped(1 - tt, 0.06, 0) + grow, th = 0.011 * capped(1 - tt, 0.05, 0) + grow;
      return add(add(top, mul(s, L * tt)), add(mul(wA, Math.cos(a) * w), mul(wB, Math.sin(a) * th)));
    }, { closedU: true, size: [0.15, L] });
    sc(0, 0, 0);
    pipe(m.g('torso', 'leather'), t => lerp3(b.torso(-0.25, 0.975, 0.04), add(top, [0, 0.012, 0]), t), () => 0.006, n(8, 4), n(8, 2)); // frog strap to the belt
    sc(0, 1.6, 0.0022); sc(0.16, 1, 0.0022); sc(0.4, 1, 0.0022); sc(0.86, 5.6, 0.0024);
    for (const t of [0.17, 0.41]) for (const e of [1, -1]) torus(m.g('torso', 'bronze'), 0.009, 0.0022, basis(s, wB, wA, add(add(top, mul(s, L * t + 0.006)), mul(wA, e * (W(t) + 0.009)))), 0, TAU, n(16, 6), n(6, 3));
    const up = mul(s, -1), hp = (k: number) => add(top, mul(up, k));
    blob(m.g('torso', 'bone'), 0.04, 0.011, 0.024, basis(wA, up, wB, hp(0.012)), n(20, 8), n(8, 4));
    pipe(m.g('torso', 'bone'), t => hp(mix(0.022, 0.108, t)), t => 0.0135 + 0.0025 * Math.abs(Math.sin(t * Math.PI * 4)), n(14, 6), n(28, 6), wA);
    blob(m.g('torso', 'bone'), 0.028, 0.02, 0.026, basis(wA, up, wB, hp(0.124)), n(20, 8), n(10, 4));
    stud(m.g('torso', 'bronze'), hp(0.143), up, 0.007, 0.004, n(10, 5), n(4, 2));
  }
  if (!small) surface(m.g('crest', 'crest'), n(24, 6), n(6, 2), (u, v) => apply(H, add(holder(u, 0.014), [0, 0.07 * v * Math.pow(Math.sin(Math.PI * u), 0.5) , -0.01 * v])), { size: [0.3, 0.1], inside: false }); // a fin stands in for the strands
  DETAIL.small = true;
  return m;
}

/** Frame with z facing `out` and y up, at p. */
function chainXf(out: V3, p: V3) { const x = norm(cross([0, 1, 0], out)); return basis(x, [0, 1, 0], out, p); }
