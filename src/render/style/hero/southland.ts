// Southland armoured guardsman, the third north star soldier. Owned by the Art agent.
// Persian and Arabian by way of an original design, in the faction with the best armour on the map:
// a tall steel helmet with gold ribs, wrapped in white linen, over a mail curtain; a lamellar coat (small
// steel plates laced in rows with sun-yellow cord) with a gold sun on the chest; hooped steel arm guards;
// steel greaves; a long white coat and white cloak bordered in yellow; a waisted white shield with the
// sun; a long axe for opening other men's armour, and a gold-mounted dagger.
// Stance: axe grounded in the right hand, shield held out at his left.
import { Body, heroic, knots } from './body';
import { Model } from './model';
import type { Pose } from './model';
import { add, apply, basis, blob, capped, cross, dot, Geo, lathe, lerp3, mix, mul, norm, smooth, strap, sub, surface, TAU, torus, translate, xfMul } from './geom';
import type { V3 } from './geom';
import { armRing, band, bowl, bowlPoint, DETAIL, pipe, rimEl, rimOf, scatter, shoulderSurface, skirt, skirtFn, stud, torsoShell } from './kit';
import type { Bowl, SkirtOpts } from './kit';
import { beard, facing, greave, hangingCloak, hemBand, scabbard } from './parts';
import { SUN_SHIELD, waisted } from './textures';

export const SL_POSE: Pose = heroic({
  hipR: [0.095, 0.94, 0], kneeR: [0.125, 0.515, 0.055], ankleR: [0.15, 0.085, 0.03], footYawR: 0.32,
  hipL: [-0.095, 0.94, 0], kneeL: [-0.115, 0.51, -0.01], ankleL: [-0.135, 0.085, -0.05], footYawL: -0.2,
  shoulderR: [0.19, 1.405, -0.015], elbowR: [0.285, 1.15, 0.01], handR: { wrist: [0.31, 1.09, 0.25], axis: norm([0.05, 1, 0.02]), r: 0.0165 },
  shoulderL: [-0.19, 1.405, -0.015], elbowL: [-0.28, 1.14, -0.02], handL: { wrist: [-0.34, 1.1, 0.215], axis: [0, 1, 0], r: 0.016 },
  neck: [0, 1.47, -0.02],
  head: [0, 1.655, 0.02], headYaw: -0.12, headPitch: 0.05,
});

const HELM: Bowl = {
  rx: 0.099, ry: 0.185, rzF: 0.111, rzB: 0.122, cy: -0.005, cz: -0.004,
  rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.018, 0.04, s) : mix(0.018, 0.0, -s); },
  point: (_a, el) => 1 - 0.42 * Math.pow(Math.max(0, Math.sin(el)), 2.2),
};

/** One tall lamellar plate: rounded foot standing a little proud, so it catches the sky, shaded where the next row covers it. */
function lamella(w: number, h: number, nu: number, nv: number): Geo {
  const g = new Geo(), f = (u: number, v: number): V3 => {
    const x = (u - 0.5) * w, e = Math.sqrt(Math.max(0, 1 - Math.pow((2 * x) / w, 4)));
    return [x, mix(-h / 2 + 0.3 * w * (1 - e), h / 2, v), 0.0028 * Math.cos(Math.PI * (u - 0.5)) + 0.005 * (1 - v)];
  };
  surface(g, nu, nv, f, { flip: true, size: [w, h], col: (u, v) => mix(0.5, 1, smooth(0, 0.3, 1 - v)) * mix(0.7, 1, smooth(0, 0.12, Math.min(u, 1 - u))) });
  return g;
}

export function buildSouthland(detail = 1): Model {
  const m = new Model(detail), b = new Body(SL_POSE), P = SL_POSE, n = (k: number, min = 3) => m.n(k, min), small = detail >= 0.25, plates = detail >= 0.5;
  DETAIL.small = small;
  const H = b.headXf;
  m.pivots.torso = [0, 0.95, 0]; m.pivots.head = [0, 1.56, -0.01]; m.pivots.cloak = [0, 1.46, -0.08];

  // ---------------- body
  b.head(m, { stubble: 0.8, brow: 0.2 });
  b.neck(m);
  b.hand(m, 1); b.hand(m, -1);
  b.leg(m, 1, 0, 'root', 'trousers', 0.008); b.leg(m, -1, 0, 'root', 'trousers', 0.008);
  b.shoe(m, 1, 'leather', 0.12); b.shoe(m, -1, 'leather', 0.12);
  beard(m, b, { drop: 0.045, curl: 0.0016, strands: 420, seed: 41 });

  // ---------------- long white coat with a yellow hem
  const coat: SkirtOpts = { yTop: 1.0, yHem: 0.47, off: 0.012, flare: 0.075, folds: { n: 10, amp: 0.022, seed: 23 }, nu: n(170, 24), nv: n(50, 6) };
  const cf = skirtFn(b, coat);
  skirt(m.g('root', 'tunic'), b, coat);
  hemBand(m.g('root', 'trim'), b, coat, 0.085); hemBand(m.g('root', 'trim'), b, coat, 0.018, 0.002, 0.11);

  // ---------------- lamellar: body, split skirt and shoulders
  const tpl = lamella(0.0235, 0.05, n(5, 2), n(6, 2)), under = plates ? 'leatherDark' : 'steel';
  torsoShell(m.g('torso', under), b, 0.962, 1.485, () => 0.018, n(96, 16), n(30, 5));
  const outOf = (p: V3, c: V3, e1: V3, e2: V3): V3 => { const o = norm(cross(e1, e2)); return dot(o, sub(p, c)) < 0 ? mul(o, -1) : o; };
  const tass: SkirtOpts = { yTop: 1.0, yHem: 0.69, off: 0.03, flare: 0.05, folds: { n: 4, amp: 0.003, seed: 9 }, hemWave: 0.0, nu: n(120, 20), nv: n(24, 4) };
  const tf = skirtFn(b, tass);
  const split = 0.05;
  surface(m.g('root', under), n(120, 20), n(20, 4), (u, v) => { const p = tf(Math.PI / 2 + split + u * (TAU - 2 * split), v)[0]; return add(p, mul(norm([p[0], 0, p[2]]), -0.005)); }, { size: [1.2, 0.3], inside: [0, 0.85, 0] });
  if (plates) {
    const cols = 62, dy = 0.0385;
    scatter(m.g('torso', 'steel'), tpl, (i, j) => {
      const y = 1.0 + j * dy, a = ((i + (j % 2) * 0.5) / cols) * TAU;
      if (y > 1.33 && Math.abs(Math.cos(a)) > 0.86) return null;
      const p = b.torso(a, y, 0.024), up = sub(b.torso(a, y + 0.01, 0.024), b.torso(a, y - 0.01, 0.024)), sd = sub(b.torso(a + 0.01, y, 0.024), b.torso(a - 0.01, y, 0.024));
      return { p, up, out: outOf(p, [0, y, 0], sd, up) };
    }, cols, 12);
    const tc = 66, tr = 8;
    scatter(m.g('root', 'steel'), tpl, (i, j) => {
      const a = Math.PI / 2 + split + ((i + 0.5) / tc) * (TAU - 2 * split), v = 0.07 + (j / (tr - 1)) * 0.86, p = tf(a, v)[0];
      const up = sub(tf(a, v + 0.02)[0], tf(a, v - 0.02)[0]), sd = sub(tf(a + 0.01, v)[0], tf(a - 0.01, v)[0]);
      return { p, up, out: outOf(p, [0, p[1], 0], sd, up), s: 1.02 };
    }, tc, tr);
    // the yellow lacing that shows between rows
    for (let j = 0; j < 12; j++) { const y = 0.983 + j * dy; if (y < 1.36) pipe(m.g('torso', 'trim'), t => b.torso(t * TAU, y, 0.0325), t => 0.0024 + 0.0011 * Math.sin(t * TAU * 124), n(6, 3), n(216, 20)); }
    for (let j = 0; j < tr; j++) { const v = 0.018 + (j / (tr - 1)) * 0.86; pipe(m.g('root', 'trim'), t => { const p = tf(Math.PI / 2 + split + t * (TAU - 2 * split), v)[0]; return add(p, mul(norm([p[0], 0, p[2]]), 0.0082)); }, t => 0.0024 + 0.0011 * Math.sin(t * TAU * 132), n(6, 3), n(264, 20)); }
  }
  for (const e of [split, TAU - split]) pipe(m.g('root', 'gold'), t => { const p = tf(Math.PI / 2 + e, t)[0]; return add(p, mul(norm([p[0], 0, p[2]]), 0.002)); }, () => 0.0042, n(8, 4), n(24, 4));
  for (const side of [1, -1] as const) {
    const D = shoulderSurface(b, side, 0.034, 0.07, 0.25, -1.75, 1.45), Ds = shoulderSurface(b, side, 0.039, 0.07, 0.25, -1.75, 1.45), c: V3 = [side * 0.15, 1.3, 0];
    surface(m.g('torso', under), n(14, 4), n(40, 6), D, { size: [0.18, 0.4], inside: c });
    if (plates) scatter(m.g('torso', 'steel'), lamella(0.0235, 0.036, n(5, 2), n(6, 2)), (i, j) => {
      const s = (i + 0.5) / 9, t = (j + 0.5) / 15, p = Ds(s, t), al = sub(Ds(s, Math.min(1, t + 0.01)), Ds(s, Math.max(0, t - 0.01)));
      return { p, up: t < 0.5 ? al : mul(al, -1), out: outOf(p, c, sub(Ds(Math.min(1, s + 0.01), t), Ds(Math.max(0, s - 0.01), t)), al) };
    }, 9, 15);
    rimOf(m.g('torso', 'gold'), D, 0.0046, n(8, 4), n(40, 6), ['s0', 's1', 't0', 't1']);
  }

  // ---------------- hooped steel arm guards, shoulder to wrist
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? P.shoulderR : P.shoulderL, el = side > 0 ? P.elbowR : P.elbowL, wr = (side > 0 ? P.handR : P.handL).wrist, g = m.g('torso', 'steel');
    const hoop = (t: number, k: number) => { const f = t * k - Math.floor(Math.min(t * k, k - 1e-6)); return 0.0075 * smooth(0, 0.12, f) * (1 - 0.55 * f); };
    surface(g, n(36, 8), n(72, 8), (u, v) => b.round(side, 0, mix(0.1, 1, v), u * TAU, 0.006 + hoop(v, 8)).p, { closedU: true, size: [0.3, 0.28] });
    surface(g, n(36, 8), n(81, 8), (u, v) => b.round(side, 1, mix(0, 0.93, v), u * TAU, 0.006 + hoop(v, 9)).p, { closedU: true, size: [0.3, 0.26] });
    blob(g, 0.062, 0.062, 0.064, translate(el[0], el[1], el[2]), n(24, 8), n(16, 5));
    armRing(m.g('torso', 'gold'), b, side, 1, 0.93, 0.009, 0.0048, n(8, 4), n(40, 10));
  }

  // ---------------- gold sun on the chest
  {
    const p = b.torso(Math.PI / 2, 1.272, 0.036), M = facing([0, 0.05, 1], p), g = m.g('torso', 'gold');
    const flat = xfMul(M, [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0]);
    lathe(g, v => { const r = knots([0, 0.3, 0.42, 0.55, 1], [0.052, 0.046, 0.038, 0.034, 0])(v), h = knots([0, 0.3, 0.42, 0.55, 1], [0, 0.007, 0.004, 0.008, 0.019])(v); return [r, h]; }, n(48, 10), n(20, 5), flat);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU, L = k % 2 ? 0.024 : 0.036, d: V3 = [Math.cos(a), Math.sin(a), 0];
      pipe(g, t => apply(M, [d[0] * (0.047 + L * t), d[1] * (0.047 + L * t), 0.005 - 0.004 * t]), t => 0.0062 * (1 - t) + 0.0003, n(8, 4), n(6, 2), [0, 0, 1]);
    }
  }

  // ---------------- sash: a yellow wrap at the waist with hanging ends, over it a gold-plated belt
  band(m.g('torso', 'trim'), b, 0.995, 0.078, 0.042, n(110, 16), 8, 0.008, (u, v) => 0.84 + 0.16 * Math.sin(v * 16 + Math.sin(u * TAU * 3) * 2));
  band(m.g('torso', 'leather'), b, 0.995, 0.03, 0.047, n(96, 16));
  for (let k = 0; k < 18; k++) { const a = (k / 18) * TAU + 0.09, p = b.torso(a, 0.995, 0.0485); stud(m.g('torso', 'gold'), p, [Math.cos(a), 0, Math.sin(a)], 0.011, 0.006, n(12, 6), n(4, 2)); }
  for (const [x, L, w] of [[0.05, 0.34, 0.05], [0.0, 0.27, 0.045]] as const) {
    const a = Math.PI / 2 - x * 6 - 0.12, tp = b.torso(a, 0.96, 0.052), o: V3 = norm([Math.cos(a), 0, Math.sin(a)]);
    strap(m.g('root', 'trim'), t => add(add(tp, [0.006 * Math.sin(t * 5), -L * t, 0]), mul(o, 0.075 * Math.pow(t, 1.1) + 0.004 * Math.sin(t * 11))), () => o, w, 0.004, n(24, 5), n(12, 6));
    for (let f = 0; f < 9; f++) { const q = add(add(tp, [(f / 8 - 0.5) * w * 0.9 + 0.006 * Math.sin(5), -L, 0]), mul(o, 0.075)); pipe(m.g('root', 'tunic'), t => add(q, [0, -0.035 * t, 0.003 * t]), t => 0.0022 * (1 - 0.4 * t), n(5, 3), n(4, 2)); }
  }

  // ---------------- white cloak bordered in yellow, two gold clasps
  hangingCloak(m, b, { mat: 'cloak', border: 'trim', a0: 0.12, a1: -Math.PI - 0.12, yTop: 1.47, hem: 0.34, off: 0.056, seed: 37, neck: [0.105, 1.54, -0.02],
    clear: (a, y) => { if (y > 1) return 0; const p = cf(a, Math.max(0, (y - coat.yHem) / (coat.yTop - coat.yHem)))[0], q = y > tass.yHem ? tf(a, (y - tass.yHem) / (tass.yTop - tass.yHem))[0] : p; return Math.max(Math.hypot(p[0], p[2]), Math.hypot(q[0], q[2])) + 0.03 + 0.03 * (1 - y); } });
  for (const s of [1, -1] as const) { const p = shoulderSurface(b, s, 0.056, 0.07, 0.25, -1.75, 1.45)(0.62, 0.76); stud(m.g('cloak', 'gold'), p, [s * 0.25, 0.5, 1], 0.024, 0.011, n(20, 8), n(6, 3)); }

  // ---------------- greaves
  for (const side of [1, -1] as const) greave(m, b, side, { mat: 'steel', rim: 'gold', strap: 'leatherDark', off: 0.014, ridge: 0.003, hoops: 9 });

  // ---------------- helmet: steel cone, gold ribs, spike, linen wrap, mail curtain
  const hs = m.g('head', 'steel'), hg = m.g('head', 'gold');
  bowl(hs, HELM, H, n(120, 16), n(44, 6));
  bowl(m.g('head', 'leatherDark'), HELM, H, n(40, 10), n(10, 3), -0.003, { inside: false, flip: true });
  const onH = (a: number, el: number, off: number) => apply(H, bowlPoint(HELM, a, el, off));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + Math.PI / 2; pipe(hg, t => onH(a, mix(rimEl(HELM, a) + 0.1, Math.PI / 2 - 0.02, t), 0.001), t => mix(0.0052, 0.0026, t), n(8, 4), n(30, 6), [0, 0, 1]); }
  const tip = bowlPoint(HELM, Math.PI / 2, Math.PI / 2, 0);
  lathe(hg, v => [knots([0, 0.12, 0.25, 0.4, 0.6, 1], [0.026, 0.014, 0.009, 0.015, 0.007, 0.0004])(v), v * 0.085], n(24, 8), n(24, 5), xfMul(H, translate(tip[0], tip[1] - 0.006, tip[2])));
  for (let k = 0; k < 3; k++) pipe(m.g('head', 'linen'), t => {
    const a = t * TAU, tw = a * 7 + (k * TAU) / 3, c = bowlPoint(HELM, a, rimEl(HELM, a) + 0.1, 0.009), o = norm([Math.cos(a), 0, Math.sin(a)]);
    return apply(H, add(c, [o[0] * Math.cos(tw) * 0.0085, Math.sin(tw) * 0.012, o[2] * Math.cos(tw) * 0.0085]));
  }, t => 0.0135 + 0.0012 * Math.sin(t * 90), n(12, 5), n(170, 20));
  pipe(m.g('head', 'trim'), t => { const a = t * TAU, tw = a * 7 + 1.05, c = bowlPoint(HELM, a, rimEl(HELM, a) + 0.1, 0.011), o = norm([Math.cos(a), 0, Math.sin(a)]); return apply(H, add(c, [o[0] * Math.cos(tw) * 0.019, Math.sin(tw) * 0.022, o[2] * Math.cos(tw) * 0.019])); }, () => 0.0034, n(8, 4), n(220, 24));
  pipe(hg, t => onH(t * TAU, rimEl(HELM, t * TAU), 0.002), () => 0.0045, n(8, 4), n(120, 16));
  const cur = (u: number, v: number, off = 0): V3 => {
    const open = mix(0.66, 0.42, smooth(0.2, 1, v)), a = mix(Math.PI / 2 + open, Math.PI / 2 + TAU - open, u), y = mix(HELM.rimY(a), -0.15, v);
    const q = Body.headRaw(a, Math.max(y, -0.05)), t = Math.pow(smooth(0.25, 1.02, v), 1.2), o = norm([q[0], 0, q[2]]), w = 0.004 * Math.sin(a * 14) * v + 0.013 * Math.pow(Math.abs(Math.cos(a)), 6) * Math.exp(-Math.pow((y + 0.015) / 0.05, 2)); // folds, and room for the ears
    const x = mix(q[0] + o[0] * 0.013, Math.cos(a) * 0.172, t), z = mix(q[2] + o[2] * 0.013, Math.sin(a) * 0.15 - 0.018, t);
    return apply(H, [x + o[0] * (off + w), y, z + o[2] * (off + w)]);
  };
  surface(m.g('head', 'mail'), n(120, 16), n(36, 6), (u, v) => cur(u, v), { size: [0.75, 0.21], inside: apply(H, [0, -0.08, 0]) });
  surface(m.g('head', 'leatherDark'), n(50, 12), n(12, 4), (u, v) => cur(u, v, -0.002), { size: [0.75, 0.21], inside: false, flip: true });
  for (const u of [0, 1]) pipe(hg, t => cur(u, t, 0.001), () => 0.0032, n(6, 3), n(30, 5));
  pipe(hg, t => cur(t, 1, 0), t => 0.0032 + 0.001 * Math.sin(t * 500), n(6, 3), n(240, 20));

  // ---------------- waisted shield with the sun
  {
    const { C } = b.grip(-1), Y = norm([0.02, 1, 0.03]), Z0 = norm([-0.4, 0, 0.92]), X = norm(cross(Y, Z0)), Z = norm(cross(X, Y)), W = SUN_SHIELD.w, Hs = SUN_SHIELD.h, Sc = add(C, mul(Z, 0.055)), g = m.g('torso', 'shieldFace');
    const dome = (q: number) => 0.034 * (1 - q * q);
    const at = (ph: number, q: number, z: number): V3 => { const r = waisted(ph) * q; return add(add(add(Sc, mul(X, Math.cos(ph) * r)), mul(Y, Math.sin(ph) * r)), mul(Z, z + dome(q))); };
    surface(g, n(170, 20), n(30, 5), (u, v) => at(u * TAU, v, 0), { closedU: true, inside: sub(Sc, Z), uvFn: (u, v) => { const r = waisted(u * TAU) * v; return [0.5 + (Math.cos(u * TAU) * r) / W, 0.5 + (Math.sin(u * TAU) * r) / Hs]; } });
    surface(m.g('torso', 'shieldBack'), n(80, 14), n(8, 3), (u, v) => at(u * TAU, v, -0.014), { closedU: true, inside: add(Sc, Z), size: [2, 0.5] });
    pipe(m.g('torso', 'gold'), t => at(t * TAU, 1, -0.006), () => 0.0098, n(10, 5), n(170, 20), Z);
    const M = basis(X, Z, mul(Y, -1), add(Sc, mul(Z, 0.03)));
    lathe(m.g('torso', 'gold'), v => [knots([0, 0.1, 0.2, 0.5, 0.8, 1], [0.082, 0.078, 0.064, 0.056, 0.034, 0])(v), knots([0, 0.1, 0.2, 0.5, 0.8, 1], [0.002, 0.006, 0.01, 0.028, 0.044, 0.049])(v)], n(48, 10), n(20, 4), M);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; stud(m.g('torso', 'gold'), add(add(add(Sc, mul(X, Math.cos(a) * 0.071)), mul(Y, Math.sin(a) * 0.071)), mul(Z, 0.038)), Z, 0.0045, 0.004, n(8, 4), n(4, 2)); }
  }

  // ---------------- long axe, butt on the ground
  {
    const { C, g } = b.grip(1), base = sub(C, mul(g, C[1] / g[1])), at = (s: number) => add(base, mul(g, s)), w = norm(sub([0.86, 0, 0.5], mul(g, dot([0.86, 0, 0.5], g)))), th = cross(g, w), hd = 1.37;
    const seg = (mat: 'wood' | 'gold' | 'steel' | 'cord', s0: number, s1: number, r: (t: number) => number, nu = 14, nv = 8) => pipe(m.g('torso', mat), t => at(mix(s0, s1, t)), r, n(nu, 5), n(nv, 2), [0, 0, 1]);
    seg('wood', 0.05, 1.45, () => 0.0158, 14, 20);
    seg('gold', 0, 0.07, t => 0.021 * capped(t, 0.35, 0.05), 16, 12); seg('gold', 1.29, 1.31, () => 0.0195); seg('gold', 1.44, 1.5, t => 0.0205 * Math.pow(capped(t, 0.2, 0.7), 1.2) + 0.0003, 16, 14);
    seg('steel', 1.315, 1.425, t => 0.0215 + 0.002 * Math.cos(t * TAU));
    seg('cord', C[1] / g[1] - 0.11, C[1] / g[1] + 0.11, t => 0.0172 + 0.0013 * Math.abs(Math.sin(t * 80)), 14, 90);
    const X0 = knots([0, 0.35, 0.75, 1], [0.012, 0.05, 0.098, 0.128]), HH = knots([0, 0.25, 0.6, 1], [0.034, 0.026, 0.05, 0.108]), TH = knots([0, 0.4, 0.85, 1], [0.011, 0.008, 0.0045, 0.0003]);
    surface(m.g('torso', 'steel'), n(48, 10), n(26, 6), (u, v) => { const a = u * TAU, c = Math.cos(a), y = HH(v) * Math.sign(c) * Math.pow(Math.abs(c), 0.7); return add(add(at(hd - 0.022 * v * v + y), mul(w, X0(v) - 0.03 * v * v * c * c)), mul(th, TH(v) * Math.sin(a))); }, { closedU: true, size: [0.3, 0.15] });
    // gold inlay line on the blade, a back spike
    for (const e of [1, -1]) pipe(m.g('torso', 'gold'), t => { const c = mix(-0.8, 0.8, t); return add(add(at(hd - 0.012 + HH(0.72) * c), mul(w, X0(0.72) - 0.015 * c * c)), mul(th, e * 0.0052)); }, t => 0.0022 * capped(t, 0.1, 0.1), n(6, 3), n(16, 4), g);
    pipe(m.g('torso', 'steel'), t => add(at(hd - 0.03 * t * t), mul(w, -0.012 - 0.115 * t)), t => 0.0135 * Math.pow(1 - t, 0.75) + 0.0003, n(10, 4), n(16, 4), g);
  }

  // ---------------- dagger at the right hip, gold mounts
  {
    const top: V3 = [0.232, 0.925, 0.075], F = scabbard(m, top, [0.12, -1, 0.12], 0.33, 0.026, 'leatherDark', 'gold', [0.3, 0.55]), hp = (k: number) => add(top, mul(F.up, k));
    blob(m.g('torso', 'gold'), 0.038, 0.01, 0.018, basis(F.wA, F.up, F.wB, hp(0.01)), n(20, 8), n(8, 4));
    pipe(m.g('torso', 'bone'), t => hp(mix(0.015, 0.095, t)), t => 0.012 + 0.003 * Math.cos(t * TAU), n(12, 5), n(20, 4), F.wA);
    blob(m.g('torso', 'gold'), 0.03, 0.011, 0.015, basis(F.wA, F.up, F.wB, hp(0.1)), n(20, 8), n(8, 4));
  }
  DETAIL.small = true;
  return m;
}
