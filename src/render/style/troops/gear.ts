// Kit worn only by Talassa and Almadena (#284). Owned by the Art agent. men.ts calls these where a
// figure's description asks for them. The two hero soldiers (../hero/basin.ts, ../hero/southland.ts)
// are the pattern; here every piece is fewer, larger shapes, so it survives the far level of detail.
import { Body, knots } from '../hero/body';
import { armRing, band, bowl, bowlPoint, foldField, rimEl, rimOf, shoulderSurface, skirtFn, torsoShell } from '../hero/kit';
import type { Bowl } from '../hero/kit';
import { facing } from '../hero/parts';
import { waisted } from '../hero/textures';
import { add, apply, blob, bump, capped, cross, dot, lathe, mix, mul, norm, smooth, spline, sub, surface, TAU, translate, tube, xfMul } from './shapes';
import type { V3, Xf } from './shapes';
import type { Fig } from './fig';

export type N = (k: number, min?: number) => number;

// ------------------------------------------------------------------ helmets and hats
const CONE: Bowl = {
  rx: 0.100, ry: 0.215, rzF: 0.112, rzB: 0.123, cy: -0.005, cz: -0.004,
  rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.018, 0.04, s) : mix(0.018, 0.0, -s); },
  point: (_a, el) => 1 - 0.44 * Math.pow(Math.max(0, Math.sin(el)), 2.0),
};
const LOW: Bowl = { rx: 0.100, ry: 0.135, rzF: 0.114, rzB: 0.125, cy: 0.012, cz: -0.004, rimY: () => 0.040 };

/** A ring of twisted cloth round a helmet or a head. */
function roll(m: Fig, slot: string, B: Bowl, H: Xf, n: N, lift: number, r: number, twist = 7): void {
  for (let k = 0; k < 3; k++) tube(m.p(slot), t => {
    const a = t * TAU, tw = a * twist + (k * TAU) / 3, c = bowlPoint(B, a, rimEl(B, a) + lift, r * 0.7), o = norm([Math.cos(a), 0, Math.sin(a)]);
    return apply(H, add(c, [o[0] * Math.cos(tw) * r * 0.66, Math.sin(tw) * r * 0.9, o[2] * Math.cos(tw) * r * 0.66]));
  }, () => r, n(8), n(84));
}

/** Almadena's tall steel cone. `wrap` rolls white linen round it, `mail` hangs a curtain, `mask` closes the curtain over the face, `sun` stands a gold sun on top. */
export function cone(m: Fig, H: Xf, n: N, o: { wrap: boolean; mail: 'none' | 'open' | 'mask'; sun: boolean; tuft: boolean }): void {
  const s = m.p('steel'), g = m.p('gold'), at = (a: number, el: number, off: number): V3 => apply(H, bowlPoint(CONE, a, el, off));
  bowl(s, CONE, H, n(60), n(28));
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + Math.PI / 2; tube(g, t => at(a, mix(rimEl(CONE, a) + 0.05, Math.PI / 2 - 0.03, t), 0.001), t => mix(0.0075, 0.004, t), n(5), n(14)); }
  tube(g, t => at(t * TAU, rimEl(CONE, t * TAU), 0.002), () => 0.0068, n(6), n(56));
  const top = bowlPoint(CONE, Math.PI / 2, Math.PI / 2, 0), M = xfMul(H, translate(top[0], top[1] - 0.006, top[2]));
  if (!o.sun) lathe(g, v => [knots([0, 0.12, 0.25, 0.4, 0.6, 1], [0.026, 0.014, 0.010, 0.017, 0.009, 0.0005])(v), v * 0.10], n(10), n(12), M);
  if (o.tuft) for (const r of [1, 0.7]) tube(m.p('crest'), t => apply(M, [0.02 * (1 - r), 0.075 + 0.075 * Math.sin(t * 2.4) * r, -0.02 - 0.20 * t * r]), t => 0.026 * r * capped(t, 0.15, 0.55), n(9), n(16), [1, 0, 0], { col: u => 0.75 + 0.25 * Math.sin(u * TAU * 4) });
  if (o.sun) { // a rayed disc, face to the front: the general's mark
    const S = xfMul(M, translate(0, 0.135, 0));
    for (const e of [1, -1]) surface(g, n(72), n(6), (u, v) => { const a = u * TAU, ray = 0.080 + 0.055 * Math.pow(Math.abs(Math.cos(a * 6)), 2.2), r = ray * v; return apply(S, [Math.cos(a) * r, Math.sin(a) * r, e * 0.022 * (1 - v)]); }, { closedU: true, inside: apply(S, [0, 0, -e * 0.3]) });
    lathe(g, v => [0.010, -0.14 + 0.14 * v], n(6), n(2), S);
  }
  if (o.wrap) { roll(m, 'linen', CONE, H, n, 0.10, 0.0155); tube(m.p('trim'), t => { const a = t * TAU, tw = a * 7 + 1.05, c = bowlPoint(CONE, a, rimEl(CONE, a) + 0.1, 0.012), q = norm([Math.cos(a), 0, Math.sin(a)]); return apply(H, add(c, [q[0] * Math.cos(tw) * 0.021, Math.sin(tw) * 0.025, q[2] * Math.cos(tw) * 0.021])); }, () => 0.0055, n(5), n(96)); }
  if (o.mail === 'none') return;
  const closed = o.mail === 'mask', cur = (u: number, v: number): V3 => {
    const open = closed ? 0.02 : mix(0.66, 0.42, smooth(0.2, 1, v)), a = mix(Math.PI / 2 + open, Math.PI / 2 + TAU - open, u), front = Math.max(0, Math.sin(a)), y0 = closed ? mix(CONE.rimY(a), -0.012, smooth(0.45, 0.85, front)) : CONE.rimY(a), y = mix(y0, -0.165, v);
    const q = Body.headRaw(a, Math.max(y, -0.05)), t = Math.pow(smooth(0.25, 1.02, v), 1.2), d = norm([q[0], 0, q[2]]), w = 0.004 * Math.sin(a * 14) * v + 0.013 * Math.pow(Math.abs(Math.cos(a)), 6) * bump(y + 0.015, 0.05) + (closed ? 0.012 * front : 0);
    return apply(H, [mix(q[0] + d[0] * 0.013, Math.cos(a) * 0.178, t) + d[0] * w, y, mix(q[2] + d[2] * 0.013, Math.sin(a) * (closed ? 0.17 : 0.155) - 0.018, t) + d[2] * w]);
  };
  surface(m.p('mail'), n(80), n(24), cur, { size: [0.75, 0.21], inside: apply(H, [0, -0.08, 0]) });
  tube(g, t => cur(t, 1), () => 0.005, n(5), n(60));
}

/** A felt cap whose tall peak falls forward, with flaps over the ears and the nape (the Hinge Guards). */
export function peakCap(m: Fig, H: Xf, n: N): void {
  const g = m.p('hat'), B: Bowl = { ...LOW, ry: 0.15, rimY: a => mix(0.036, 0.02, Math.max(0, -Math.sin(a))) };
  bowl(g, B, H, n(56), n(20), 0.004);
  tube(g, spline([[0, 0.05, -0.030], [0, 0.155, -0.020], [0, 0.225, 0.014], [0, 0.252, 0.068], [0, 0.222, 0.112]].map(p => apply(H, p as V3))), (t, a) => mix(0.088, 0.024, smooth(0, 0.85, t)) * capped(t, 0.02, 0.10) * (1 + 0.05 * Math.sin(a * 3 + t * 7)), n(18), n(28), [1, 0, 0], { col: (u, t) => 0.78 + 0.22 * Math.sin(t * 16 + u * 5) });
  tube(m.p('trimAlt'), t => apply(H, bowlPoint(B, t * TAU, rimEl(B, t * TAU) + 0.04, 0.007)), () => 0.0125, n(6), n(44));
  surface(g, n(44), n(12), (u, v) => { const a = mix(0.30, -Math.PI - 0.30, u), y = mix(0.04, -0.155, v), p = Body.headRaw(a, Math.max(-0.09, y)), low = smooth(0.4, 1, v); return apply(H, add([p[0], y, p[2]], mul(norm([p[0], 0, p[2]]), 0.016 + 0.035 * low * Math.max(0, -Math.sin(a))))); }, { size: [0.6, 0.2], inside: apply(H, [0, -0.05, 0]), col: u => 0.85 + 0.15 * Math.sin(u * 20) });
}

/** A broad hat against the desert sun, with a colored band (Hide Shields, Dust Riders). `tilt` bends the brim up at the sides. */
export function sunHat(m: Fig, H: Xf, n: N, brim: number, tilt: number): void {
  const g = m.p('hat'), B: Bowl = { rx: 0.100, ry: 0.125, rzF: 0.112, rzB: 0.122, cy: 0.022, cz: -0.004, rimY: () => 0.045, point: (_a, el) => 1 - 0.12 * Math.max(0, Math.sin(el)) };
  bowl(g, B, H, n(52), n(18), 0.004);
  const f = (u: number, v: number): V3 => { const a = u * TAU, p = bowlPoint(B, a, rimEl(B, a), 0.002), side = Math.cos(a) ** 2; return apply(H, [p[0] + Math.cos(a) * brim * v * (1 - 0.18 * tilt * side), p[1] + (tilt * 0.075 * side - 0.030 * (1 - side * tilt)) * v * v + 0.006 * Math.sin(a * 3 + 1) * v, p[2] + Math.sin(a) * brim * v]); };
  surface(g, n(64), n(8), f, { closedU: true, size: [1, brim], inside: apply(H, [0, -0.5, 0]), col: (_u, v) => 0.86 + 0.14 * Math.sin(v * 26) });
  surface(g, n(48), n(4), (u, v) => add(f(u, v), [0, -0.006, 0]), { closedU: true, size: [1, brim], inside: apply(H, [0, 0.6, 0]), col: () => 0.6 });
  tube(m.p('trim'), t => apply(H, bowlPoint(B, t * TAU, rimEl(B, t * TAU) + 0.13, 0.006)), () => 0.0145, n(6), n(40));
}

/** Linen wound round the head, one end hanging down the back (the Quarry Swords). */
export function turban(m: Fig, H: Xf, n: N): void {
  bowl(m.p('trim'), { ...LOW, ry: 0.120 }, H, n(44), n(14), 0.002);
  for (const [lift, r] of [[0.02, 0.021], [0.24, 0.020], [0.44, 0.016]] as const) roll(m, 'linen', LOW, H, n, lift, r, 3);
  tube(m.p('linen'), spline([[0.03, 0.05, -0.135], [0.04, -0.04, -0.155], [0.05, -0.17, -0.165], [0.045, -0.31, -0.150]].map(p => apply(H, p as V3))), (t, a) => capped(t, 0.05, 0.02) / Math.hypot(Math.cos(a) / 0.036, Math.sin(a) / 0.008), n(10), n(16), [0, 0, 1]);
}

/** A head cloth to the shoulders, held by a yellow cord (the Shade Bows). */
export function headCloth(m: Fig, H: Xf, n: N): void {
  const fold = foldField({ n: 8, amp: 1, seed: 71 });
  bowl(m.p('linen'), { ...LOW, ry: 0.128 }, H, n(48), n(16), 0.004);
  surface(m.p('linen'), n(64), n(26), (u, v) => {
    const a = mix(Math.PI / 2 + 0.62, Math.PI / 2 + TAU - 0.62, u), y = mix(0.05, -0.30, v), p = Body.headRaw(a, Math.max(-0.05, y)), low = smooth(0.2, 1, v), back = Math.max(0, -Math.sin(a)), d = norm([p[0], 0, p[2]]);
    const x = mix(p[0] + d[0] * 0.016, Math.cos(a) * 0.205, low), z = mix(p[2] + d[2] * 0.016, Math.sin(a) * 0.17 - 0.03 - 0.035 * back, low), f = 0.012 * fold(a, v) * v;
    return apply(H, [x + d[0] * f, y - 0.03 * back * v + 0.10 * (1 - back) * low * Math.abs(Math.cos(a)) ** 2, z + d[2] * f]);
  }, { size: [0.8, 0.35], inside: apply(H, [0, -0.1, 0.02]), col: (u, v) => 0.80 + 0.20 * smooth(-0.8, 0.6, fold(mix(Math.PI / 2 + 0.62, Math.PI / 2 + TAU - 0.62, u), v)) });
  for (const k of [0, 1]) tube(m.p('trim'), t => apply(H, bowlPoint(LOW, t * TAU, rimEl(LOW, t * TAU) + 0.05 + 0.15 * k, 0.010)), t => 0.0105 + 0.002 * Math.sin(t * 90), n(6), n(48));
}

/** Cloth pulled up over the nose and mouth (the Dust Riders). */
export function faceCloth(m: Fig, H: Xf, n: N): void {
  surface(m.p('trim'), n(44), n(14), (u, v) => { const a = u * TAU, y = mix(-0.16, -0.022, v), p = Body.headRaw(a, Math.max(-0.10, y)), low = smooth(0.35, 0, v); return apply(H, add([p[0], y, p[2]], mul(norm([p[0], 0, p[2]]), 0.014 + 0.022 * low + 0.010 * bump(a - Math.PI / 2, 0.3) + 0.003 * Math.sin(a * 9)))); }, { closedU: true, size: [0.6, 0.14], col: u => 0.85 + 0.15 * Math.sin(u * 40) });
  for (const s of [0, 1]) tube(m.p('trim'), spline([[0.02 - 0.04 * s, -0.06, -0.125], [0.05 - 0.09 * s, -0.09, -0.21], [0.03 - 0.07 * s, -0.15, -0.31 + 0.05 * s], [0.07 - 0.10 * s, -0.20, -0.38 + 0.08 * s]].map(p => apply(H, p as V3))), (t, a) => capped(t, 0.05, 0.05) / Math.hypot(Math.cos(a) / 0.030, Math.sin(a) / 0.006), n(8), n(14), [0, 1, 0]);
}

// ------------------------------------------------------------------ armour
/** Talassa's cuirass of stiff black linen: turquoise edges, a belt of silver scales, yokes over the shoulders, two tiers of strips. */
export function linoCuirass(m: Fig, b: Body, n: N, seated: boolean, scales: boolean): void {
  m.at('torso');
  torsoShell(m.p('lino'), b, seated ? 0.92 : 0.96, 1.492, a => 0.024 + 0.004 * Math.max(0, Math.sin(a)), n(80), n(30));
  if (scales) {
    const pat = (a: number, y: number): number => { const row = y / 0.024, j = Math.floor(row), fy = row - j, x = (a / TAU) * 42 + (j % 2) * 0.5, fx = Math.abs(x - Math.floor(x) - 0.5) * 2; return Math.max(0, 1 - fy - 0.45 * fx * fx); };
    torsoShell(m.p('steel'), b, 1.055, 1.215, (a, y) => 0.030 + 0.005 * pat(a, y), n(150), n(30), { col: (u, v) => 0.55 + 0.5 * Math.min(1, pat(u * TAU, mix(1.055, 1.215, v)) * 1.6) });
  }
  for (const [y, h, off] of [[1.045, 0.020, 0.036], [1.222, 0.020, 0.036]] as const) band(m.p('trim'), b, y, h, off, n(70), n(4), 0.003);
  tube(m.p('trim'), t => { const a = t * TAU; return [Math.cos(a) * 0.090, 1.500, -0.013 + Math.sin(a) * 0.088]; }, () => 0.0095, n(6), n(36), [0, 1, 0]);
  m.at('chest');
  for (const s of [1, -1] as const) {
    const D = shoulderSurface(b, s, 0.040, 0.070, 0.185, -1.7, 1.30);
    surface(m.p('lino'), n(16), n(40), D, { size: [0.12, 0.4], inside: [s * 0.12, 1.3, 0] });
    rimOf(m.p('trim'), D, 0.0085, n(5), n(28), ['s0', 's1', 't0', 't1']);
    blob(m.p('steel'), 0.017, 0.017, 0.010, translate(...D(0.5, 0.92)), n(9), n(6));
  }
  // strips over the upper arms, ends dipped in turquoise
  for (const s of [1, -1] as const) for (const [slot, t0, t1, off] of [['lino', -0.10, 0.38, 0.024], ['trim', 0.38, 0.50, 0.026]] as const) surface(m.at(s > 0 ? 'armR' : 'armL').p(slot), n(54), n(8), (u, v) => { const k = Math.abs(Math.sin(u * TAU * 5.5)); return b.round(s, 0, mix(t0, t1, v), u * TAU, off - 0.030 * smooth(0.10, -0.10, mix(t0, t1, v)) + 0.022 * Math.max(0, mix(t0, t1, v)) + 0.004 * Math.min(1, k * 3)).p; }, { closedU: true, size: [0.4, 0.1], col: u => mix(0.35, 1, smooth(0.02, 0.3, Math.abs(Math.sin(u * TAU * 5.5)))) });
  if (seated) return;
  for (const [yHem, off, ph, k] of [[0.70, 0.022, 0, 13], [0.775, 0.036, 0.5, 13]] as const) {
    const f = skirtFn(b, { yTop: 1.0, yHem, off, flare: 0.052, folds: { n: 5, amp: 0.004, seed: 3 }, hemWave: 0, nu: 10, nv: 10 }), cut = (u: number) => Math.abs(Math.sin((u * k + ph / 2) * TAU)), shade = (u: number) => mix(0.3, 1, smooth(0.02, 0.35, cut(u)));
    for (const [slot, v0, v1, lift] of [['lino', 0.13, 1, 0], ['trim', 0, 0.15, 0.002]] as const) surface(m.at('skirt').p(slot), n(130), n(slot === 'lino' ? 12 : 3), (u, v) => { const p = f(u * TAU, mix(v0, v1, v))[0]; return add(p, mul(norm([p[0], 0, p[2]]), lift - 0.008 * (1 - smooth(0, 0.3, cut(u))))); }, { closedU: true, size: [1.2, 0.3], col: u => shade(u) });
  }
}

/** Rows of steel plates laced with yellow cord: how proud a plate stands, and its color. */
const LACE: V3 = [1.05, 0.80, 0.16];
const plate = (row: number, x: number): { h: number; c: V3 | number } => { const fy = row - Math.floor(row), fx = Math.abs(x - Math.floor(x) - 0.5) * 2; return { h: 1 - fy, c: fy > 0.80 ? LACE : mix(0.62, 1.08, 1 - fy) * mix(1, 0.62, smooth(0.72, 1, fx)) }; };
const ROW = 0.046;

/** Almadena's lamellar coat with a gold sun on the chest: body, split skirt and shoulder plates. */
export function lamellarCoat(m: Fig, b: Body, n: N, seated: boolean): void {
  m.at('torso');
  const y0 = seated ? 0.90 : 0.96, off = 0.028;
  torsoShell(m.p('steel'), b, y0, 1.475, (_a, y) => off + 0.008 * plate(y / ROW, 0).h, n(140), n(96), { col: (u, v) => plate(mix(y0, 1.475, v) / ROW, u * 40).c });
  if (!seated) {
    const f = skirtFn(b, { yTop: 1.0, yHem: 0.67, off: 0.040, flare: 0.055, folds: { n: 4, amp: 0.004, seed: 9 }, hemWave: 0, nu: 10, nv: 10 }), split = 0.05, at = (u: number, v: number): V3 => { const p = f(Math.PI / 2 + split + u * (TAU - 2 * split), v)[0]; return add(p, mul(norm([p[0], 0, p[2]]), 0.008 * plate((0.67 + 0.33 * v) / ROW, 0).h)); };
    surface(m.at('skirt').p('steel'), n(130), n(60), at, { size: [1.2, 0.3], inside: [0, 0.85, 0], col: (u, v) => plate((0.67 + 0.33 * v) / ROW, u * 44).c });
    tube(m.p('gold'), t => at(t, 0), () => 0.0075, n(5), n(70));
    for (const u of [0, 1]) tube(m.p('gold'), t => at(u, t), () => 0.0070, n(5), n(14));
  }
  m.at('chest');
  for (const s of [1, -1] as const) {
    const D = shoulderSurface(b, s, 0.046, 0.070, 0.232, -1.7, 1.45);
    surface(m.p('steel'), n(26), n(70), (u, v) => D(u, v), { size: [0.18, 0.4], inside: [s * 0.15, 1.3, 0], col: (u, v) => plate((v < 0.5 ? v : 1 - v) * 11, u * 9).c });
    rimOf(m.p('gold'), D, 0.0072, n(5), n(30), ['s0', 's1', 't0', 't1']);
  }
  sunBoss(m, add(b.torso(Math.PI / 2, 1.265, 0.044), [0, 0, 0]), 1.25, n);
}
/** A gold sun with sixteen rays, lying on the chest at p. */
export function sunBoss(m: Fig, p: V3, k: number, n: N): void {
  const M = facing([0, 0.05, 1], p), g = m.p('gold');
  surface(g, n(64), n(8), (u, v) => { const a = u * TAU, r = (0.056 + 0.034 * Math.pow(Math.abs(Math.cos(a * 8)), 1.4)) * v * k; return apply(M, [Math.cos(a) * r, Math.sin(a) * r, 0.024 * (1 - v * v) * k]); }, { closedU: true, inside: add(p, [0, 0, -0.4]), col: (_u, v) => (v > 0.42 && v < 0.56 ? 0.55 : 1) });
}

/** Hooped steel over the whole arm, shoulder to wrist. */
export function armHoops(m: Fig, b: Body, n: N): void {
  for (const s of [1, -1] as const) {
    const el = s > 0 ? b.pose.elbowR : b.pose.elbowL, g = m.at(s > 0 ? 'armR' : 'armL').p('steel'), saw = (t: number, k: number) => { const x = t * k; return x - Math.floor(x); };
    for (const [seg, t0, t1] of [[0, 0.08, 1], [1, 0, 0.93]] as const) surface(g, n(28), n(44), (u, v) => b.round(s, seg, mix(t0, t1, v), u * TAU, 0.008 + 0.009 * (1 - saw(v, 6))).p, { closedU: true, size: [0.3, 0.28], col: (_u, v) => mix(1.05, 0.55, saw(v, 6)) });
    blob(g, 0.064, 0.064, 0.066, translate(...el), n(16), n(10));
    armRing(m.p('gold'), b, s, 1, 0.93, 0.010, 0.008, n(6), n(24));
  }
}
/** Dark leather wrist guards with a colored edge. */
export function bracers(m: Fig, b: Body, n: N): void {
  for (const s of [1, -1] as const) { surface(m.at(s > 0 ? 'armR' : 'armL').p('leatherDark'), n(24), n(10), (u, v) => b.round(s, 1, mix(0.45, 0.93, v), u * TAU, 0.005).p, { closedU: true, size: [0.25, 0.13] }); for (const t of [0.46, 0.92]) armRing(m.p('trim'), b, s, 1, t, 0.007, 0.006, n(5), n(22)); }
}

/** A long padded coat of white linen, stitched in ridges, with a gold plate on the chest (the Palm Shields). */
export function quilt(m: Fig, b: Body, n: N): void {
  m.at('torso');
  torsoShell(m.p('linen'), b, 0.96, 1.485, a => 0.026 + 0.007 * Math.abs(Math.sin(a * 14)), n(130), n(24), { col: u => mix(0.62, 1, smooth(0, 0.4, Math.abs(Math.sin(u * TAU * 14)))) });
  for (const s of [1, -1] as const) surface(m.at(s > 0 ? 'armR' : 'armL').p('linen'), n(30), n(30), (u, v) => b.round(s, 0, mix(0, 0.72, v), u * TAU, 0.020 + 0.006 * Math.abs(Math.sin(v * Math.PI * 5))).p, { closedU: true, size: [0.38, 0.2], col: (_u, v) => mix(0.62, 1, smooth(0, 0.4, Math.abs(Math.sin(v * Math.PI * 5)))) });
  for (const s of [1, -1] as const) armRing(m.at(s > 0 ? 'armR' : 'armL').p('trim'), b, s, 0, 0.72, 0.022, 0.010, n(6), n(26));
  m.at('chest'); sunBoss(m, b.torso(Math.PI / 2, 1.30, 0.036), 1.15, n);
}
/** Crossed leather straps with a small steel plate on the breast (the Quarry Swords). */
export function harness(m: Fig, b: Body, n: N): void {
  m.at('chest');
  for (const s of [1, -1]) for (const back of [0, 1]) tube(m.p('leather'), t => { const x = s * mix(0.13, -0.17, t), y = mix(1.46, 1.02, t), z = Math.sqrt(Math.max(0, 1 - (x / 0.21) ** 2)); return b.torso(Math.atan2(back ? -z : z, x / 0.21), y, 0.020); }, (_t, a) => 1 / Math.hypot(Math.cos(a) / 0.024, Math.sin(a) / 0.006), n(8), n(26), [0, 0, 1]);
  const p = b.torso(Math.PI / 2, 1.26, 0.026), M = facing([0, 0.05, 1], p); surface(m.p('steel'), n(26), n(5), (u, v) => apply(M, [Math.cos(u * TAU) * 0.066 * v, Math.sin(u * TAU) * 0.066 * v, 0.022 * (1 - v * v)]), { closedU: true, inside: add(p, [0, 0, -0.4]) });
}

// ------------------------------------------------------------------ shields
export interface ShieldShape {
  /** Width, height, metres; the painted face runs over this box. */ readonly w: number; readonly h: number;
  /** Outline: distance from the middle at angle ph. */ readonly edge: (ph: number) => number;
  /** How far the face stands forward at share q of the way out, x metres to the side. */ readonly dome: (q: number, x: number) => number;
  readonly face: string; readonly rim: string; readonly rimR: number; readonly boss: string | null; readonly bossK: number;
  /** Offset from the fist. */ readonly at: V3;
}
const round = (r: number) => (): number => r;
export const SHIELDS: Readonly<Record<'ward' | 'mid' | 'hide' | 'sun' | 'palm' | 'buckler', ShieldShape>> = {
  // the hero's big bowl of a shield
  ward: { w: 0.96, h: 0.96, edge: round(0.48), dome: q => 0.085 * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, q / 0.885), 2.6)), 0.8), face: 'shieldWard', rim: 'trim', rimR: 0.016, boss: null, bossK: 1, at: [-0.02, -0.02, 0.015] },
  mid: { w: 0.66, h: 0.66, edge: round(0.33), dome: q => 0.05 * (1 - q * q), face: 'shieldMid', rim: 'leatherDark', rimR: 0.0125, boss: 'steel', bossK: 0.8, at: [-0.04, 0.02, 0] },
  // a stretched hide: four corners pulled out, the sides drawn in
  hide: { w: 0.82, h: 1.06, edge: ph => { const c = Math.cos(ph), s = Math.sin(ph); return (1 / Math.hypot(c / 0.33, s / 0.45)) * (0.90 + 0.34 * Math.pow(Math.abs(Math.sin(2 * ph)), 2.4)); }, dome: q => 0.035 * (1 - q * q), face: 'shieldHide', rim: 'leather', rimR: 0.011, boss: null, bossK: 1, at: [-0.02, -0.05, 0.065] },
  sun: { w: 0.64, h: 1.06, edge: ph => waisted(ph) * 1.02, dome: q => 0.045 * (1 - q * q), face: 'shieldSun', rim: 'gold', rimR: 0.013, boss: 'gold', bossK: 0.85, at: [-0.03, -0.05, 0] },
  // arched at the top like a palm leaf, square at the foot, curved round the man
  palm: { w: 0.70, h: 1.34, edge: ph => { const c = Math.abs(Math.cos(ph)) / 0.35, s = Math.abs(Math.sin(ph)) / 0.67, p = Math.sin(ph) > 0 ? 2.5 : 9; return 1 / Math.pow(Math.pow(c, p) + Math.pow(s, p), 1 / p); }, dome: (_q, x) => -0.62 * x * x, face: 'shieldPalm', rim: 'trim', rimR: 0.015, boss: null, bossK: 1, at: [-0.02, -0.21, 0.085] },
  buckler: { w: 0.42, h: 0.42, edge: round(0.21), dome: q => 0.035 * (1 - q * q), face: 'shieldBuckler', rim: 'steel', rimR: 0.011, boss: 'steel', bossK: 0.85, at: [-0.05, 0.02, 0.01] },
};

/** One of the shields above on the left fist, in the frame X across, Y up, Z out of its face, middle at c. */
export function wideShield(m: Fig, S: ShieldShape, X: V3, Y: V3, Z: V3, c: V3, n: N): void {
  const at = (ph: number, q: number, z: number): V3 => { const r = S.edge(ph) * q, x = Math.cos(ph) * r; return add(add(add(c, mul(X, x)), mul(Y, Math.sin(ph) * r)), mul(Z, z + S.dome(q, x))); };
  surface(m.p(S.face), 168, 64, (u, v) => at(u * TAU, v, 0), { closedU: true, inside: sub(c, Z), uvFn: (u, v) => { const r = S.edge(u * TAU) * v; return [0.5 + (Math.cos(u * TAU) * r) / S.w, 0.5 + (Math.sin(u * TAU) * r) / S.h]; } });
  surface(m.p('shieldBack'), n(56), n(8), (u, v) => at(u * TAU, v, -0.018), { closedU: true, inside: add(c, Z), size: [2, 0.6] });
  tube(m.p(S.rim), t => at(t * TAU, 1, -0.008), () => S.rimR, n(6), n(100), Z);
  if (S.boss) lathe(m.p(S.boss), v => [knots([0, 0.12, 0.25, 0.5, 0.8, 1], [0.113, 0.104, 0.088, 0.080, 0.052, 0.0])(v) * S.bossK, knots([0, 0.12, 0.25, 0.5, 0.8, 1], [0, 0.004, 0.010, 0.032, 0.056, 0.066])(v)], n(26), n(12), [X[0], Z[0], -Y[0], at(0, 0, 0.002)[0], X[1], Z[1], -Y[1], at(0, 0, 0.002)[1], X[2], Z[2], -Y[2], at(0, 0, 0.002)[2]]);
  if (S.face === 'shieldPalm') for (const s of [1, -1]) tube(m.p('shaft'), t => at(s * Math.PI / 2, mix(0.0, 0.97, t), 0.006), t => 0.015 * (1 - 0.35 * t), n(6), n(12), X); // the leaf's rib
}

// ------------------------------------------------------------------ weapons
/** Almadena's long axe: a deep curved blade forward, a spike behind. Grip at C, shaft along d. */
export function longAxe(m: Fig, C: V3, d: V3, n: N): void {
  const at = (s: number): V3 => add(C, mul(d, s)), w = norm(sub([0, 0, 1], mul(d, d[2]))), th = cross(d, w), hd = 0.80;
  tube(m.p('shaft'), t => at(mix(-0.55, 0.92, t)), () => 0.0165, n(8), n(8), w);
  for (const [s0, s1, r] of [[-0.60, -0.50, 0.022], [0.69, 0.71, 0.021], [0.90, 0.99, 0.021]] as const) tube(m.p('gold'), t => at(mix(s0, s1, t)), t => r * capped(t, 0.2, 0.3), n(8), n(5), w);
  tube(m.p('steel'), t => at(mix(0.72, 0.89, t)), () => 0.025, n(8), n(4), w);
  const X0 = knots([0, 0.35, 0.75, 1], [0.012, 0.075, 0.145, 0.190]), HH = knots([0, 0.25, 0.6, 1], [0.048, 0.040, 0.078, 0.165]), TH = knots([0, 0.4, 0.85, 1], [0.017, 0.013, 0.008, 0.0005]);
  surface(m.p('steel'), n(40), n(20), (u, v) => { const a = u * TAU, c = Math.cos(a), y = HH(v) * Math.sign(c) * Math.pow(Math.abs(c), 0.7); return add(add(at(hd - 0.03 * v * v + y), mul(w, X0(v) - 0.05 * v * v * c * c)), mul(th, TH(v) * Math.sin(a))); }, { closedU: true, size: [0.3, 0.2], col: (_u, v) => (v > 0.80 ? 1.12 : 0.86) });
  tube(m.p('steel'), t => add(at(hd - 0.04 * t * t), mul(w, -0.012 - 0.16 * t)), t => 0.018 * Math.pow(1 - t, 0.75) + 0.0004, n(7), n(10), d);
}
/** A heavy forward-curving sword, broadest near the point (Quarry Swords), or a plain short one (Hinge Guards). */
export function curvedSword(m: Fig, C: V3, d: V3, n: N, L: number, broad: number): void {
  const w = norm(sub([0, 0, 1], mul(d, d[2]))), th = cross(d, w), at = (s: number): V3 => add(C, mul(d, s));
  const mid = (t: number) => broad * (-0.55 * Math.sin(t * Math.PI * 0.9) + 1.0 * t * t), W = knots([0, 0.3, 0.7, 0.88, 1], [0.021, 0.019, broad * 0.62, broad * 0.50, 0.001]);
  surface(m.p('steel'), n(12), n(26), (u, t) => { const a = u * TAU; return add(add(at(0.06 + L * t), mul(w, mid(t) + Math.cos(a) * W(t))), mul(th, Math.sin(a) * 0.006 * (1 - 0.6 * t))); }, { closedU: true, size: [0.1, L] });
  tube(m.p('leatherDark'), t => at(mix(-0.06, 0.06, t)), () => 0.0165, n(8), n(6), w);
  tube(m.p('gold'), t => add(at(0.062), mul(w, mix(-0.042, 0.048, t))), t => 0.0125 * capped(t, 0.1, 0.1), n(7), n(8), d);
  tube(m.p('gold'), t => add(at(-0.07), mul(w, mix(-0.012, 0.052, t))), t => 0.017 * capped(t, 0.2, 0.3), n(7), n(6), d); // a pommel that hooks round the hand
}
/** A small forked flag below the point of a lance (the generals' guards). */
export function pennon(m: Fig, C: V3, d: V3, s: number, n: N): void {
  const back = norm(cross(d, [1, 0, 0])), up = dot(back, [0, 1, 0]) > 0 ? mul(back, -1) : back;
  for (const e of [1, -1]) surface(m.p('trim'), n(14), n(8), (u, v) => { const L = 0.44 * u, fork = 1 - 0.35 * bump(v - 0.5, 0.2) * u, q = add(C, mul(d, s - 0.19 * v)); return add(add(q, mul(up, L * fork)), [0.018 * Math.sin(u * 7 + v * 2) * u + e * 0.002, 0, 0]); }, { inside: add(add(C, mul(d, s)), [-e * 4, 0, 0]), size: [0.44, 0.19] });
}
