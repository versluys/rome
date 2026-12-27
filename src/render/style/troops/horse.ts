// The horse under every rider, modelled in code (North Star troops). Owned by the Art agent.
// A riding horse of about 14.2 hands facing +z, hooves on y = 0, back at about y = 1.42. `k` below 1
// makes a hill pony: lower, stockier, with a heavy mane.
import { add, blob, bump, capped, clamp, curve, lathe, mix, mul, norm, smooth, spline, strapless, sub, surface, TAU, translate, tube, chain, rotX } from './shapes';
import type { V3 } from './shapes';
import type { Fig } from './fig';

export interface HorseOpts { readonly pony?: boolean; /** Saddle cloth reach from the spine, radians. */ readonly cloth?: { z0: number; z1: number; drop: number }; readonly breast?: boolean;
  /** Armour of steel plates: all round him to the knee, or the chest and face only. */ readonly bard?: 'full' | 'front' }

// barrel cross-sections from rump to chest
const Z = [-0.80, -0.70, -0.52, -0.30, -0.05, 0.20, 0.42, 0.60, 0.70];
const at = (vals: number[]) => (z: number): number => {
  if (z <= Z[0]!) return vals[0]!;
  for (let i = 0; i < Z.length - 1; i++) if (z <= Z[i + 1]!) { const t = (z - Z[i]!) / (Z[i + 1]! - Z[i]!), s = t * t * (3 - 2 * t); return mix(vals[i]!, vals[i + 1]!, s); }
  return vals[vals.length - 1]!;
};
const TOP = at([1.18, 1.36, 1.45, 1.43, 1.40, 1.42, 1.47, 1.42, 1.28]);
const BOT = at([1.08, 0.92, 0.84, 0.80, 0.76, 0.76, 0.80, 0.88, 1.02]);
const WID = at([0.05, 0.20, 0.262, 0.262, 0.262, 0.255, 0.232, 0.19, 0.07]);

/** Point on the horse's body at height angle a (0 = his left side, pi/2 = spine) and length z, pushed out by off. */
export function barrel(a: number, z: number, off = 0): V3 {
  const t = TOP(z), b = BOT(z), cy = mix(b, t, 0.52), h = (t - b) / 2, c = Math.cos(a), s = Math.sin(a);
  const w = WID(z) + off;
  return [w * Math.sign(c) * Math.pow(Math.abs(c), 0.85), cy + (h + off) * Math.sign(s) * Math.pow(Math.abs(s), 0.95), z];
}

export function horse(m: Fig, o: HorseOpts = {}): void {
  m.at('hBody');
  const n = m.k.bind(m);
  const shade = (p: V3): number => 0.82 + 0.18 * smooth(0.75, 1.3, p[1]);
  surface(m.p('coat'), n(56), n(64), (u, v) => barrel(u * TAU, mix(-0.80, 0.70, v)), { closedU: true, size: [1.8, 1.6], col: (_u, _v, p) => shade(p) });

  // neck and head
  m.at('hNeck'); let coat = m.p('coat');
  const thick = o.pony ? 1.12 : 1;
  const neck = spline([[0, 1.16, 0.44], [0, 1.36, 0.66], [0, 1.60, 0.86], [0, 1.80, 1.00]]);
  const nd = curve([0.25, 0.205, 0.155, 0.115]), nw = curve([0.17, 0.115, 0.085, 0.07]);
  tube(coat, neck, (t, a) => { const c = Math.cos(a), s = Math.sin(a), A = nw(t) * thick, B = nd(t) * thick; return (A * B) / Math.hypot(B * c, A * s); }, n(32), n(26), [0, 0.7, -0.7], { size: [0.8, 0.8], col: (_u, _v, p) => shade(p) });
  m.at('hHead'); coat = m.p('coat');
  const head = spline([[0, 1.83, 0.96], [0, 1.78, 1.08], [0, 1.66, 1.22], [0, 1.52, 1.35], [0, 1.45, 1.42]]);
  const hd = curve([0.10, 0.128, 0.105, 0.072, 0.062]), hw = curve([0.072, 0.088, 0.070, 0.050, 0.052]);
  tube(coat, head, (t, a) => { const c = Math.cos(a), s = Math.sin(a), k = capped(t, 0.06, 0.07), A = hw(t) * k + 1e-4, B = hd(t) * k + 1e-4; return (A * B) / Math.hypot(B * c, A * s); }, n(32), n(34), [0, 0.7, 0.7], {
    size: [0.5, 0.6], col: (_u, t) => mix(1, 0.42, smooth(0.72, 0.95, t)), // dark muzzle
  });
  for (const s of [1, -1]) {
    lathe(coat, v => [0.03 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)) * (1 - v * 0.55), v * 0.13], n(12), n(8), chain(rotX(0.15), translate(s * 0.052, 1.86, 1.005)));
    blob(m.p('eye'), 0.014, 0.019, 0.022, translate(s * 0.083, 1.745, 1.135), n(10), n(8));
    blob(m.p('eye'), 0.008, 0.012, 0.012, translate(s * 0.043, 1.488, 1.415), n(8), n(6)); // nostril
  }

  // legs: near fore and off hind a little forward, so the horse stands as if about to walk
  const leg = (pts: V3[], r: number[]): void => {
    const path = spline(pts), rad = curve(r), coat = m.p('coat'), dark = m.p('points');
    tube(coat, path, (t, a) => rad(t) * capped(t, 0.10, 0.001) * (1 + 0.28 * Math.abs(Math.sin(a)) * (1 - smooth(0.1, 0.55, t))), n(18), n(34), [0, 0, 1], { size: [0.3, 1], col: (_u, t) => mix(0.95, 0.3, smooth(0.5, 0.72, t)) });
    const f = pts[pts.length - 1]!;
    lathe(dark, v => [mix(0.068, 0.048, v) * capped(v, 0.02, 0.01), v * 0.085], n(16), n(5), translate(f[0], 0, f[2] + 0.012));
  };
  for (const s of [1, -1]) {
    const f = s * 0.06, h = -s * 0.07;
    m.at(s > 0 ? 'hLeg0' : 'hLeg1');
    leg([[s * 0.15, 1.12, 0.46], [s * 0.165, 0.92, 0.47 + f * 0.3], [s * 0.16, 0.70, 0.50 + f * 0.8], [s * 0.155, 0.50, 0.50 + f], [s * 0.155, 0.30, 0.48 + f], [s * 0.155, 0.16, 0.47 + f], [s * 0.155, 0.06, 0.50 + f]],
      [0.13, 0.105, 0.066, 0.052, 0.035, 0.044, 0.046]);
    m.at(s > 0 ? 'hLeg2' : 'hLeg3');
    leg([[s * 0.13, 1.18, -0.55], [s * 0.175, 0.96, -0.50 + h * 0.3], [s * 0.165, 0.76, -0.60 + h * 0.7], [s * 0.155, 0.56, -0.74 + h], [s * 0.155, 0.34, -0.71 + h], [s * 0.155, 0.17, -0.68 + h], [s * 0.155, 0.06, -0.64 + h]],
      [0.17, 0.155, 0.09, 0.056, 0.038, 0.046, 0.048]);
  }

  // mane, forelock and tail: ragged solid locks, streaked in the vertex colors; an armored neck covers the mane
  m.at('hNeck');
  const mh = o.pony ? 0.17 : 0.115, streak = (u: number) => 0.6 + 0.4 * Math.abs(Math.sin(u * 47) * Math.sin(u * 19 + 1));
  if (!o.bard) for (const side of [1, -1]) surface(m.p('mane'), n(56), n(6), (u, v) => {
    const c = neck(mix(0.12, 1, u)), nb = norm(sub(neck(Math.min(1, u + 0.02)), neck(Math.max(0, u - 0.02)))), up = norm([0, nb[2], -nb[1]]);
    const crest = add(c, mul(up, nd(mix(0.12, 1, u)) * thick + 0.012)), fall = mh * v * (0.86 + 0.14 * Math.sin(u * 61 + side));
    return [side * (0.012 + 0.075 * Math.sin(Math.min(1, v * 1.1) * 1.5)) * (side > 0 ? 1 : 0.35), crest[1] - fall * 0.92 + 0.02 * (1 - v), crest[2] + fall * 0.12];
  }, { size: [0.8, 0.15], inside: [0, 1.4, 0.75], col: u => streak(u) });
  m.at('hHead');
  tube(m.p('mane'), spline([[0, 1.90, 1.0], [0, 1.88, 1.09], [0, 1.78, 1.17]]), t => 0.034 * capped(t, 0.2, 0.4), n(8), n(8));
  // This one only keeps the place: the baker takes it out and hangs horseTail() there (see hang() in bake.mts).
  m.at('hTail');
  tube(m.p('mane'), spline([[0, 1.36, -0.76], [0, 1.30, -0.90], [0, 1.00, -0.98], [0, 0.66, -0.95], [0, 0.46, -0.93]]), (t, a) => (0.03 + 0.055 * bump(t - 0.6, 0.35) + 0.012 * Math.sin(a * 5) * t) * capped(t, 0.05, 0.12) * (o.pony ? 1.25 : 1), n(20), n(22), [0, 0, 1], { size: [0.3, 1], col: u => streak(u) });

  // tack: bridle, reins, girth, breast strap, saddle cloth
  m.at('hHead'); const strap = m.p('leatherDark');
  const ringAt = (t: number, off: number, r: number): void => {
    tube(strap, k => { const c = head(t), T = norm(sub(head(Math.min(1, t + 0.02)), head(Math.max(0, t - 0.02)))), N = norm([0, T[2], -T[1]]), a = k * TAU; return add(c, add(mul([1, 0, 0], Math.cos(a) * (hw(t) + off)), mul(N, Math.sin(a) * (hd(t) + off)))); }, () => r, n(5), n(26));
  };
  ringAt(0.74, 0.004, 0.009); ringAt(0.26, 0.004, 0.008);
  for (const s of [1, -1]) {
    tube(strap, spline([[s * 0.075, 1.80, 1.06], [s * 0.088, 1.68, 1.19], [s * 0.062, 1.55, 1.33]]), () => 0.007, n(5), n(8));
    tube(m.at('hReins').p('leatherDark'), spline([[s * 0.06, 1.52, 1.34], [s * 0.13, 1.50, 1.05], [s * 0.15, 1.55, 0.70], [s * 0.05, 1.63, 0.34]]), () => 0.006, n(5), n(16)); // reins
  }
  m.at('hBody');
  strapless(m.p('leather'), n(48), n(4), (u, v) => barrel(u * TAU, 0.24 + (v - 0.5) * 0.075, 0.012), [2, 0.08]);
  if (o.breast !== false) surface(m.p('trim'), n(40), n(4), (u, v) => {
    // from the girth forward round the chest, hung on the body and the tops of the forelegs
    const a = mix(-0.35, Math.PI + 0.35, u), k = Math.max(0, Math.sin(a));
    return [Math.cos(a) * 0.305, 1.13 + (v - 0.5) * 0.075 - 0.05 * k, 0.40 + 0.375 * Math.pow(k, 0.8)];
  }, { size: [0.8, 0.07], inside: [0, 1.15, 0.2] });
  if (o.bard) barding(m, o.bard, neck, nd, nw, head, hd, hw);
  const c = o.cloth;
  if (c) {
    const cloth = (key: string, off: number, d0: number, d1: number, z0: number, z1: number): void => {
      surface(m.p(key), n(56), n(24), (u, v) => {
        const z = mix(z0, z1, v), k = 2 * u - 1, d = Math.abs(k) * d1, a = Math.PI / 2 - Math.sign(k) * d;
        return add(barrel(clamp(a, -1.4, Math.PI + 1.4), z, off + 0.004 * Math.sin(z * 34 + k * 3) * Math.abs(k)), [0, 0, 0]);
      }, { size: [1.4, z1 - z0], inside: [0, 1.0, 0], col: (_u, _v, p) => shade(p) });
      void d0;
    };
    cloth('cloth', 0.020, 0, c.drop, c.z0, c.z1);
    cloth('trim', 0.015, 0, c.drop + 0.09, c.z0 - 0.045, c.z1 + 0.045); // hem shows all round
  }
}

/**
 * The tail (#359): as thick as an arm where it leaves the rump, fullest at the hocks, and ending in locks of unequal length.
 * It is hung on a horse that is baked already, so a new tail moves no other point of him. `lod` is the level it is for: few and thick locks far off.
 */
export function horseTail(m: Fig, o: HorseOpts, lod: number): void {
  const g = m.at('hHair').p('mane'), full = (o.pony ? 1.12 : 1) * [1, 1.06, 1.25][lod]!;
  const path = spline([[0, 1.24, -0.58], [0, 1.335, -0.73], [0, 1.27, -0.885], [0, 1.03, -0.970], [0, 0.74, -0.965], [0, 0.42, -0.915]]), R = (t: number): number => full * curve([0.062, 0.066, 0.074, 0.088, 0.086, 0.060])(t);
  if (lod === 2) { tube(g, path, t => R(t) * (1 + 0.4 * (1 - smooth(0.25, 0.55, t))) * (1 - 0.95 * smooth(0.62, 1, t)), 4, 6, [0, 0, 1], { size: [0.3, 1], col: (_u, t) => 0.72 + 0.2 * t }); return; }
  // the body of the tail, dark between the locks
  tube(g, t => path(t * 0.86), t => R(t * 0.86) * (lod ? 0.96 : 0.86) * (1 - 0.90 * smooth(0.72, 1, t)), lod ? 6 : 8, lod ? 6 : 9, [0, 0, 1], { size: [0.3, 1], col: (u, t) => mix(0.66, lod ? 0.9 : 0.55, t) * (0.86 + 0.14 * Math.sin(u * TAU * 3)) });
  const locks = lod ? 3 : 10;
  for (let i = 0; i < locks; i++) {
    const a = (i * 0.382 + 0.07) * TAU, end = lod ? [1, 0.93, 0.88][i]! : 0.84 + 0.16 * ((i * 0.618) % 1), light = 0.62 + 0.42 * ((i * 0.382 + 0.2) % 1), wave = 2.2 + ((i * 0.618) % 1) * 1.6;
    // each leaves the rump inside the others and works its way outward as it falls
    const line = (t: number): V3 => { const k = mix(0.14, end, t), c = path(k), r = R(k) * mix(0.52, 0.86, smooth(0, 0.6, t)) * (1 + 0.10 * Math.sin(t * TAU * 0.9 + i * 1.7)), b = a + 0.45 * Math.sin(t * wave + i); return [c[0] + Math.cos(b) * r * 0.92, c[1], c[2] + Math.sin(b) * r]; };
    tube(g, line, (t, q) => full * (lod ? 0.047 : 0.039) * mix(0.72, 1, smooth(0, 0.35, t)) * (1 - 0.97 * smooth(0.66, 1, t)) * (1 + 0.25 * Math.cos(2 * q)), lod ? 3 : 4, lod ? 4 : 7, [0, 0, 1], { size: [0.1, 1], col: () => light });
  }
}

/** Rows of steel plates with yellow lacing between them (matches the riders' coats in gear.ts). */
const LACE: V3 = [1.05, 0.80, 0.16];
const plates = (row: number, x: number): V3 | number => { const fy = row - Math.floor(row), fx = Math.abs(x - Math.floor(x) - 0.5) * 2; return fy > 0.86 ? LACE : mix(0.70, 1.06, 1 - fy) * mix(1, 0.62, smooth(0.72, 1, fx)); };
type Path = (t: number) => V3; type Num = (t: number) => number;
/** Horse armour (Kiln Riders; the Noon Guard wear the front of it). It hangs clear of the legs and ends above the knee. */
function barding(m: Fig, kind: 'full' | 'front', neck: Path, nd: Num, nw: Num, head: Path, hd: Num, hw: Num): void {
  const n = m.k.bind(m), ROW = 0.075, low = 0.70, skirtAt = (a0: number, a1: number, cz: number, rx: number, rz: number, top: (a: number) => number, flare = 0.13) => {
    const f = (u: number, v: number): V3 => { const a = mix(a0, a1, u), y = mix(top(a), low + 0.015 * Math.sin(a * 6), v), out = 1 + flare * Math.sqrt(v); return [Math.cos(a) * rx * out, y, cz + Math.sin(a) * rz * out]; };
    surface(m.p('bard'), n(90), n(44), f, { size: [1.4, 0.5], inside: [0, 1, cz], col: (u, v) => plates(f(u, v)[1] / ROW, u * 22) });
    tube(m.p('trim'), t => f(t, 1), () => 0.026, n(6), n(56), [0, 1, 0]);
  };
  m.at('hBody');
  skirtAt(-0.35, Math.PI + 0.35, 0.40, 0.312, 0.395, a => (kind === 'full' ? 1.26 : 1.16) + 0.10 * Math.max(0, Math.sin(a)));
  if (kind === 'full') {
    // over the back and down both flanks, standing off the haunches so they have room to gallop, then round the rump
    const side = (u: number, v: number): V3 => { const z = mix(-0.62, 0.56, u), k = 2 * v - 1, s = Math.sign(k) || 1, q = Math.abs(k); if (q < 0.5) return barrel(Math.PI / 2 - s * (q / 0.5) * 1.25, z, 0.034); const p = barrel(Math.PI / 2 - s * 1.25, z, 0.034), t = (q - 0.5) / 0.5; return [p[0] * (1 + 0.16 * t) + Math.sign(p[0]) * 0.085 * Math.sin(Math.PI * Math.min(1, t * 0.75 + 0.1)) * smooth(-0.05, -0.36, z), mix(p[1], low + 0.015 * Math.sin(z * 14), t), z]; };
    surface(m.p('bard'), n(70), n(110), side, { size: [1.1, 1.6], inside: [0, 1.0, 0], col: (u, v) => plates(side(u, v)[1] / ROW, u * 26) });
    for (const v of [0, 1]) tube(m.p('trim'), t => side(t, v), () => 0.026, n(6), n(40), [0, 1, 0]);
    skirtAt(Math.PI + 0.05, 2 * Math.PI - 0.05, -0.50, 0.235, 0.27, a => 1.36 + 0.08 * Math.sin(-a), 0.72);
  }
  // plates up the neck, and a face plate with a gold sun
  m.at('hNeck');
  surface(m.p('bard'), n(40), n(44), (u, v) => { const t = mix(0.14, 0.93, v), c = neck(t), T = norm(sub(neck(Math.min(1, t + 0.02)), neck(Math.max(0, t - 0.02)))), N: V3 = norm([0, T[2], -T[1]]), a = mix(-1.2, Math.PI + 1.2, u), A = nw(t) * 1.08 + 0.022, B = nd(t) * 1.02 + 0.020; return add(c, add([Math.cos(a) * A, 0, 0], mul(N, Math.sin(a) * B))); }, { size: [0.8, 0.8], inside: neck(0.5), col: (u, v) => plates(v * 9, u * 12) });
  m.at('hHead');
  const face = (u: number, v: number): V3 => { const t = mix(0.10, 0.80, v), c = head(t), T = norm(sub(head(Math.min(1, t + 0.02)), head(Math.max(0, t - 0.02)))), N: V3 = norm([0, -T[2], T[1]]), a = mix(0.45, Math.PI - 0.45, u), up: V3 = N[2] < 0 ? mul(N, -1) : N; return add(c, add([Math.cos(a) * (hw(t) + 0.014), 0, 0], mul(up, Math.sin(a) * (hd(t) + 0.014)))); };
  surface(m.p('bard'), n(24), n(26), face, { size: [0.2, 0.5], inside: head(0.45) });
  for (const u of [0, 1]) tube(m.p('gold'), t => face(u, t), () => 0.008, n(5), n(20));
  const p = face(0.5, 0.22), out = norm(sub(p, head(0.27))), x: V3 = [1, 0, 0], y = norm([0, out[2], -out[1]]);
  surface(m.p('gold'), n(40), n(5), (u, v) => { const a = u * TAU, r = (0.040 + 0.030 * Math.pow(Math.abs(Math.cos(a * 5)), 1.4)) * v; return add(add(p, mul(out, 0.008 + 0.018 * (1 - v * v))), add(mul(x, Math.cos(a) * r), mul(y, Math.sin(a) * r))); }, { closedU: true, inside: head(0.27) });
}
