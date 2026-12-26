// What a smith adds to a man (#359): better arms and better armor, as pieces that lie on Art's figure without
// changing it. Each people has its own hand. Aquilar: hoops of bright steel edged in brass. Morivik: domed iron caps
// and a boss of iron and gold on the chest. Tallas: a yoke of bronze scales with turquoise edges. Almadena: ridged steel
// cups with gold rims and round mirrors of steel on chest and back.
//
// Arms are a broad winged point on every spear, and an edge of metal round the shield with clasps. Armor is what lies on the
// shoulders, the chest, the shins and the brow, and on the horse a face plate, a breast plate and a plume.
// The blades and helmets that are there already only get brighter: smithed.ts marks those points, and its shader paints them.
//
// Built from the same shapes as Art's figures, in the same rest pose, so that rig.ts moves the pieces along.
// Headless: no Babylon here. What it costs is in smith.test.ts.
import { Body } from '../style/hero/body';
import { bowlPoint, shoulderSurface as castShoulder, stud } from '../style/hero/kit';
import type { Bowl } from '../style/hero/kit';
import { facing } from '../style/hero/parts';
import { Fig } from '../style/troops/fig';
import type { Part } from '../style/troops/fig';
import { SHIELDS } from '../style/troops/gear';
import { POSES } from '../style/troops/men';
import type { ManOpts } from '../style/troops/men';
import { rigOf, weigh } from '../style/troops/rig';
import type { Rig } from '../style/troops/rig';
import { troop } from '../style/troops/roster';
import type { FigureId } from '../style/troops/roster';
import { add, apply, blob, capped, cross, curve, lerp3, mix, mul, norm, smooth, spline, sub, surface, TAU, translate, tube } from '../style/troops/shapes';
import type { V3 } from '../style/troops/shapes';
import type { FactionId } from '../style/types';

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Rgb;
/** The smith's own metals. The trims are Art's, from paint.ts. */
const COLOR: Readonly<Record<string, readonly [Rgb, number]>> = {
  bright: [rgb('#c6ced9'), 1], steel: [rgb('#a7afbb'), 1], dark: [rgb('#6f7681'), 0.9], brass: [rgb('#e2ab45'), 1], gold: [rgb('#f5bd3c'), 1], bronze: [rgb('#cf9148'), 0.95],
  leather: [rgb('#4a3220'), 0.12], leatherDark: [rgb('#4a3220'), 0.12], red: [rgb('#c62530'), 0.1], fir: [rgb('#1f5d37'), 0.1], turq: [rgb('#27aaa0'), 0.2], sun: [rgb('#f2bd2a'), 0.1], bone: [rgb('#eee9dc'), 0.1],
};
interface Hand { /** Shield edge. */ readonly edge: string; /** Rings, rivets and rims. */ readonly fine: string; /** Plates. */ readonly plate: string; /** Plume of a horse. */ readonly plume: string }
export const HANDS: Readonly<Record<FactionId, Hand>> = {
  valley: { edge: 'bright', fine: 'brass', plate: 'steel', plume: 'red' }, cascadia: { edge: 'dark', fine: 'gold', plate: 'dark', plume: 'fir' },
  basin: { edge: 'bronze', fine: 'turq', plate: 'bronze', plume: 'turq' }, southland: { edge: 'steel', fine: 'gold', plate: 'bright', plume: 'sun' },
};

/** Points of extra shape, ready to be put behind a figure's own. `piece` says whose they are: 0 arms, 1 armor. */
export interface Extra { readonly pos: number[]; readonly nrm: number[]; readonly col: number[]; readonly bone: number[]; readonly wgt: number[]; readonly piece: number[]; readonly idx: number[] }

/** How fine each level is, and how much thicker thin things are drawn so that they do not vanish far off. */
const FINE = [0.6, 0.3, 0.16] as const, FAT = [1, 1.2, 1.5] as const;
interface Job { readonly m: Fig; readonly b: Body; readonly o: ManOpts; readonly h: Hand; readonly f: FactionId; readonly lod: number; readonly fat: number; readonly seated: boolean; n(k: number, min?: number): number }

// ------------------------------------------------------------------ arms

/** How far up the shaft each point sits, how long and how wide it is, and how thick the shaft: as men.ts has them. */
const POINTS: Partial<Record<NonNullable<ManOpts['weapon']>, readonly [number, number, number, number]>> = {
  spear: [1.28, 0.27, 0.034, 0.0135], pike: [1.62, 0.32, 0.040, 0.0155], longLance: [2.42, 0.30, 0.036, 0.0165], lance: [1.75, 0.26, 0.030, 0.0145], javelins: [0.72, 0.17, 0.020, 0.010],
};
/** A broad leaf over the point that was there, with wings at its foot and a ring below. */
function winged({ m, b, h, n, fat, lod }: Job, [s1, p, w, r]: readonly [number, number, number, number]): void {
  const { C, g: d } = b.grip(1), at = (s: number): V3 => add(C, mul(d, s)), x = norm(cross(d, Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]));
  tube(m.p('bright'), t => at(mix(s1 - 0.03, s1 + p * 1.18, t)), (t, a) => { const k = w * 1.55 * Math.min(fat, 1.5) * Math.pow(Math.max(0, 1 - t), 0.72) * smooth(-0.05, 0.22, t) + 0.0006; return k / Math.hypot(Math.sin(a), Math.cos(a) * 3); }, n(9, 4), n(12, 3), x);
  if (lod === 2) return;
  tube(m.p('bright'), t => add(at(s1 - 0.035 + 0.02 * Math.abs(2 * t - 1)), mul(x, (t - 0.5) * w * 3.6)), t => 0.0085 * fat * capped(t, 0.2, 0.2), n(6, 3), n(7, 2), d);
  tube(m.p(h.fine), t => at(mix(s1 - 0.17, s1 - 0.05, t)), t => (r + 0.009) * Math.min(fat, 1.5) * capped(t, 0.15, 0.15), n(8, 4), n(6, 2), x);
}

/** The outline of the shield in a man's hand, as men.ts and gear.ts draw it: angle, share of the way out, height over the face. */
function shieldOf(o: ManOpts, b: Body, seated: boolean): { at(ph: number, q: number, z: number): V3; readonly Z: V3; readonly clasps: readonly number[]; readonly dyed: boolean } | null {
  if (!o.shield) return null;
  const wide = SHIELDS[o.shield as keyof typeof SHIELDS], C = b.grip(-1).C, roof = o.stance === 'roof', side: V3 = [-1, 0.05, 0.22], round = [0.25, 0.75, 1.25, 1.75].map(x => x * Math.PI);
  if (wide) {
    const Z = seated ? norm(side) : norm([wide.w > 0.9 ? -0.10 : -0.18, 0.03, 1]), X = norm(cross([0, 1, 0], Z)), Y = cross(Z, X), c = seated ? [-0.42, 1.22, 0.06] as V3 : add(C, add(wide.at, mul(Z, -0.012)));
    return { Z, clasps: o.shield === 'palm' ? [0.5, 1.22, 1.78].map(x => x * Math.PI) : round, dyed: true, at: (ph, q, z) => { const r = wide.edge(ph) * q, x = Math.cos(ph) * r; return add(add(add(c, mul(X, x)), mul(Y, Math.sin(ph) * r)), mul(Z, z + wide.dome(q, x))); } };
  }
  const kind = o.shield, W = kind === 'tall' ? 0.66 : kind === 'oval' ? 0.60 : kind === 'round' ? 0.80 : 0.50, H = kind === 'tall' ? 1.10 : kind === 'oval' ? 1.14 : W, hw = W / 2, hh = H / 2, pw = kind === 'tall' ? 7 : 2, R = 0.52;
  const Z = roof ? norm([0, 1, 0.10]) : seated ? norm(side) : norm([-0.18, 0.03, 1]), X = norm(cross(roof ? [0, 0, -1] : [0, 1, 0], Z)), Y = cross(Z, X);
  const S = roof ? [0, 2.02, 0.10] as V3 : seated ? [-0.42, 1.22, 0.06] as V3 : add(C, add(mul(Z, kind === 'tall' ? 0.035 : -0.012), [kind === 'small' ? -0.06 : -0.02, kind === 'tall' ? -0.10 : kind === 'oval' ? -0.06 : 0, 0]));
  const edge = (ph: number): number => 1 / Math.pow(Math.pow(Math.abs(Math.cos(ph)) / hw, pw) + Math.pow(Math.abs(Math.sin(ph)) / hh, pw), 1 / pw), corner = Math.atan2(hh, hw);
  return { Z, dyed: kind !== 'tall', clasps: kind === 'tall' ? [corner, Math.PI - corner, Math.PI + corner, -corner] : round, at: (ph, q, z) => {
    const r = edge(ph) * q, x = Math.cos(ph) * r, y = Math.sin(ph) * r;
    if (kind === 'tall') { const th = x / R; return add(add(add(S, mul(X, R * Math.sin(th))), mul(Y, y)), mul(Z, R * Math.cos(th) - R + z)); }
    return add(add(add(S, mul(X, x)), mul(Y, y)), mul(Z, z + 0.055 * (1 - (x / hw) ** 2 - (y / hh) ** 2)));
  } };
}
/** A flat hoop of metal round the shield, held by four clasps, with rivets close up. */
function edged({ m, b, o, h, n, fat, lod, seated }: Job): void {
  const s = shieldOf(o, b, seated); if (!s) return;
  const small = o.shield === 'small' || o.shield === 'buckler' ? 0.72 : 1, w = 0.031 * small * fat, th = 0.017 * Math.min(fat, 1.4);
  m.at('handL');
  tube(m.p(h.edge), t => s.at(t * TAU, 1 - 0.018 * fat, -0.005), (_t, a) => 1 / Math.hypot(Math.cos(a) / w, Math.sin(a) / th), n(9, 3), n(o.shield === 'tall' || o.shield === 'palm' ? 80 : 60, 11), s.Z);
  if (lod) return;
  for (const ph of s.clasps) tube(m.p(h.edge), t => s.at(ph, mix(0.97, 0.72, t), 0.004), (t, a) => (1 - 0.55 * t) * capped(t, 0.02, 0.2) / Math.hypot(Math.cos(a) / (0.036 * small), Math.sin(a) / 0.011), n(8, 3), n(6, 2), s.Z);
  for (let i = 0; i < 16; i++) stud(m.p(h.fine), s.at((i + 0.5) / 16 * TAU, 0.972, 0.009), s.Z, 0.011, 0.012, 6, 2);
}

// ------------------------------------------------------------------ armor

/** Art's plate over a shoulder, asked at the corners of a net and blended between: each question casts a ray at the whole body, and a surface asks thousands. */
function shoulderSurface(lod: number, ...at: Parameters<typeof castShoulder>): (s: number, t: number) => V3 {
  const f = castShoulder(...at), I = lod ? 2 : 4, K = lod === 2 ? 5 : lod ? 9 : 16, net: V3[] = [];
  for (let k = 0; k <= K; k++) for (let i = 0; i <= I; i++) net.push(f(i / I, k / K));
  return (s, t) => { const x = Math.min(1, Math.max(0, s)) * I, y = Math.min(1, Math.max(0, t)) * K, i = Math.min(I - 1, Math.floor(x)), k = Math.min(K - 1, Math.floor(y)), p = (a: number, b: number): V3 => net[b * (I + 1) + a]!; return lerp3(lerp3(p(i, k), p(i + 1, k), x - i), lerp3(p(i, k + 1), p(i + 1, k + 1), x - i), y - k); };
}

const wearsPlate = (o: ManOpts): boolean => o.armour !== 'none' && o.armour !== 'harness';
/** Room over what he wears already on his shoulders. */
const lift = (o: ManOpts): number => (o.fur ? 0.088 : o.armour === 'lamellar' ? 0.064 : o.armour === 'lino' ? 0.054 : o.armour === 'none' || o.armour === 'harness' ? 0.030 : 0.050) + (o.cloak ? 0.010 : 0);

function shoulders(j: Job): void {
  const { m, b, o, h, n, f, lod, fat } = j, up = lift(o), rim = 0.0085 * fat;
  for (const s of [1, -1] as const) {
    const inside: V3 = [s * 0.15, 1.3, 0], back = o.cloak ? -0.75 : -1.45;
    m.at('pelt'); // lies on the shoulder and gives a little with the arm
    if (f === 'valley') { // hoops from the breast over the shoulder to the back, each a little under the next one in
      const k = lod === 2 ? 1 : lod ? 2 : 4, x0 = 0.085, x1 = 0.262;
      for (let i = 0; i < k; i++) {
        const a = mix(x0, x1, i / k), c = mix(x0, x1, (i + 1) / k), D = shoulderSurface(lod, b, s, up + 0.012 * (1 - i / Math.max(1, k - 1)), a, c + 0.006, back, 1.35 - 0.12 * i);
        surface(m.p(h.plate), n(4, 1), n(24, 4), D, { inside, col: u => mix(1.05, 0.72, u) });
        if (!lod || (lod === 1 && i)) tube(m.p(h.fine), t => D(1, t), () => rim * 0.8, 3, n(20, 4));
      }
    } else if (f === 'cascadia') { // a dome of dark iron, a gold rim and a knob on top
      const D = shoulderSurface(lod, b, s, up + 0.004, 0.105, 0.265, o.cloak ? -0.8 : -1.05, 1.05), P = (u: number, v: number): V3 => { const a = u * TAU, r = v * 0.5; return add(D(0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)), [s * 0.012 * (1 - v * v), 0.026 * (1 - v * v), 0]); };
      surface(m.p(h.plate), n(26, 6), n(7, 1), P, { closedU: true, inside, col: (_u, v) => (lod ? 1 : 0.86 + 0.22 * Math.abs(Math.sin(v * 9))) });
      if (lod === 2) continue;
      tube(m.p(h.fine), t => P(t, 1), () => rim * 1.35, n(7, 3), n(30, 8));
      if (!lod) blob(m.p(h.fine), 0.020, 0.020, 0.020, translate(...P(0, 0)), n(9, 4), n(6, 3));
    } else if (f === 'basin') { // rows of bronze scales, broad to the point of the shoulder
      const D = shoulderSurface(lod, b, s, up, 0.075, 0.262, back, 1.35), row = (v: number): number => { const y = Math.abs(v - 0.46) * 17; return y - Math.floor(y); };
      surface(m.p(h.plate), n(16, 2), n(lod ? 24 : 58, 4), lod ? D : (u, v) => { const p = D(u, v); return add(p, mul(norm(sub(p, inside)), 0.007 * row(v))); }, { inside, col: (u, v) => (lod === 2 ? 1 : mix(0.62, 1.1, row(v)) * mix(1, 0.75, Math.abs(Math.sin(u * 24 + Math.floor(Math.abs(v - 0.46) * 17) * 1.57)))) });
      if (lod === 2) continue;
      if (!lod) for (const e of [0, 1]) tube(m.p(h.fine), t => D(t, e), () => rim, 3, n(8, 2));
      tube(m.p(h.fine), t => D(1, t), () => rim * 1.1, n(6, 3), n(24, 5));
    } else { // cups of steel with ridges running out to a gold rim
      const D = shoulderSurface(lod, b, s, up + 0.004, 0.110, 0.270, o.cloak ? -0.8 : -1.15, 1.15), rib = (v: number): number => Math.pow(Math.abs(Math.sin(v * Math.PI * 4)), 0.6);
      surface(m.p(h.plate), n(12, 2), n(44, 4), lod === 2 ? D : (u, v) => add(D(u, v), [s * 0.004 * rib(v), 0.014 * Math.sin(Math.PI * u) + 0.007 * rib(v) * u, 0]), { inside, col: (_u, v) => (lod === 2 ? 1 : mix(0.66, 1.06, rib(v))) });
      if (lod === 2) continue;
      if (!lod) for (const e of [0, 1]) tube(m.p(h.fine), t => D(t, e), () => rim, 3, n(8, 2));
      tube(m.p(h.fine), t => D(1, t), () => rim * 1.25, n(6, 3), n(24, 5));
    }
  }
}

/** A round plate of radius r on the breast or the back, with a rim and a boss. */
function disc({ m, n, h, lod, fat }: Job, p: V3, out: V3, r: number, boss: number): void {
  const M = facing(out, p);
  surface(m.p(h.plate), n(30, 8), n(6, 1), (u, v) => apply(M, [Math.cos(u * TAU) * r * v, Math.sin(u * TAU) * r * v, 0.020 * (1 - v * v) + 0.004]), { closedU: true, inside: sub(p, mul(norm(out), 0.4)), col: (_u, v) => (lod ? 1 : v > 0.55 && v < 0.68 ? 0.62 : 1) });
  if (lod) return;
  tube(m.p(h.fine), t => apply(M, [Math.cos(t * TAU) * r, Math.sin(t * TAU) * r, 0.005]), () => 0.009 * fat, n(6, 3), n(28, 7), norm(out));
  if (boss) blob(m.p(h.fine), boss, boss, boss, translate(...apply(M, [0, 0, 0.022])), n(10, 5), n(8, 4));
}
function chest(j: Job): void {
  const { m, b, o, h, n, f, lod, fat } = j, off = wearsPlate(o) ? 0.040 : 0.022, front = (y: number, x = 0): V3 => b.torso(Math.PI / 2 - x, y, off);
  if (lod === 2 && (wearsPlate(o) || f !== 'valley')) return; // far off it would be lost
  m.at('chest');
  if (f === 'valley' && !wearsPlate(o)) { // three hoops round the ribs
    m.at('torso');
    for (let i = 0; i < (lod === 2 ? 1 : 3); i++) { const y = 1.10 + i * 0.066, tall = lod === 2 ? 0.17 : 0.070, mid = lod === 2 ? 1.165 : y; surface(m.p(h.plate), n(40, 8), n(5, 1), (u, v) => b.torso(u * TAU, mid + (v - 0.5) * tall, 0.020 + 0.009 * Math.sin(Math.PI * v) + 0.004 * i), { closedU: true, col: (_u, v) => mix(0.70, 1.05, v) }); if (!lod) tube(m.p(h.fine), t => b.torso(t * TAU, y - 0.034, 0.024), () => 0.0055 * fat, 3, n(40, 10), [0, 1, 0]); }
  } else if (f === 'valley') for (const [x, y] of [[0, 1.27], [0.42, 1.36], [-0.42, 1.36]].slice(0, lod ? 1 : 3) as [number, number][]) disc(j, front(y, x), [Math.sin(x) * 0.6, 0.08, 1], x ? 0.034 : 0.047, x ? 0 : 0.013); // medals for the heavy men
  else if (f === 'cascadia') {
    if (!wearsPlate(o) && !lod) for (const s of [1, -1]) tube(m.p('leather'), t => b.torso(Math.PI / 2 + s * mix(1.05, 0.0, t), mix(1.44, 1.26, t), 0.018), (_t, a) => 1 / Math.hypot(Math.cos(a) / 0.018, Math.sin(a) / 0.005), n(6, 3), n(12, 3), [0, 0, 1]);
    disc(j, front(1.265), [0, 0.06, 1], wearsPlate(o) ? 0.066 : 0.084, 0.021);
  } else if (f === 'basin') { // a crescent of bronze below the throat
    const c = (u: number, v: number): V3 => { const a = mix(-0.92, 0.92, u), y = mix(1.44 + 0.018 * Math.abs(a), 1.30 + 0.115 * a * a, v); return b.torso(Math.PI / 2 - a, y, off + 0.012); };
    surface(m.p(h.plate), n(30, 8), n(8, 2), c, { inside: [0, 1.3, 0], col: (_u, v) => (lod ? 1 : mix(1.08, 0.80, v)) });
    tube(m.p(h.fine), t => c(t, 1), () => 0.0080 * fat, n(6, 3), n(26, 6)); tube(m.p(h.fine), t => c(t, 0), () => 0.0060 * fat, 3, n(22, 6));
  } else if (o.armour === 'none' || o.armour === 'harness') { // a mirror before and one behind, on straps; the others wear the sun there
    for (const s of [1, -1]) if (!lod) tube(m.p('leather'), t => b.torso(Math.PI / 2 + s * mix(1.0, 0.0, t), mix(1.45, 1.26, t), 0.020), (_t, a) => 1 / Math.hypot(Math.cos(a) / 0.016, Math.sin(a) / 0.005), n(6, 3), n(12, 3), [0, 0, 1]);
    disc(j, front(1.25), [0, 0.05, 1], 0.096, 0.017);
    if (!o.quiver && !o.cloak) disc(j, b.torso(-Math.PI / 2, 1.27, off), [0, 0.05, -1], 0.096, 0.017);
  } else tube(m.p(h.plate), t => { const a = t * TAU; return [Math.cos(a) * 0.104, 1.484 - 0.012 * Math.sin(a), -0.012 + Math.sin(a) * 0.102]; }, (_t, a) => fat * 0.8 / Math.hypot(Math.cos(a) / 0.016, Math.sin(a) / 0.028), n(8, 4), n(34, 8), [0, 1, 0]); // a steel collar
}

const BROW: Bowl = { rx: 0.101, ry: 0.13, rzF: 0.113, rzB: 0.124, cy: 0.02, cz: -0.004, rimY: () => 0.045 }, FELT: Bowl = { rx: 0.097, ry: 0.15, rzF: 0.112, rzB: 0.124, cy: 0, cz: -0.006, rimY: () => 0.03, point: (_a, el) => 1 - 0.12 * Math.max(0, Math.sin(el)) };
/** A circlet, higher over the brow, for a man who fights without a helmet, and bands of metal over a felt cap. */
function brow({ m, b, o, h, n, lod, fat }: Job): void {
  const H = b.headXf, plate = h.plate === 'dark' ? 'gold' : h.plate, flat = (w: number, d: number) => (_t: number, a: number): number => fat / Math.hypot(Math.cos(a) / w, Math.sin(a) / d);
  m.at('head');
  if (o.helmet === 'felt') {
    tube(m.p(plate), t => apply(H, bowlPoint(FELT, t * TAU, 0.27, 0.006)), flat(0.022, 0.012), n(6, 3), n(34, 7), [0, 1, 0]);
    if (!lod) for (const q of [0, 1]) tube(m.p(plate), t => { const e = Math.PI * t; return apply(H, bowlPoint(FELT, (q ? 0 : Math.PI / 2) + (e > Math.PI / 2 ? Math.PI : 0), Math.max(0.27, Math.min(e, Math.PI - e)), 0.006)); }, flat(0.013, 0.006), n(6, 3), n(18, 7), q ? [0, 0, 1] : [1, 0, 0]);
    return;
  }
  if (o.helmet !== 'none' && o.helmet !== 'band') return;
  const wild = o.hair === 'wild' ? 0.010 : o.helmet === 'band' ? 0.013 : 0.004, top = (a: number): number => 0.30 + 0.13 * Math.pow(Math.max(0, Math.sin(a)), 14), at = (a: number, el: number, off = 0): V3 => apply(H, bowlPoint(BROW, a, el, wild + off));
  surface(m.p(plate), n(44, 7), n(3, 1), (u, v) => at(u * TAU, mix(0.10, top(u * TAU), v), 0.003 * Math.sin(Math.PI * v)), { closedU: true, inside: apply(H, [0, 0.02, 0]) });
  if (!lod) for (const e of [0, 1]) tube(m.p(h.fine), t => at(t * TAU, e ? top(t * TAU) : 0.10, 0.001), () => 0.0042 * fat, 3, n(40, 10), [0, 1, 0]);
}

/** Plates round the front of the shins, for men with bare legs. */
function shins({ m, b, h, n, lod }: Job): void {
  const P = b.pose;
  for (const s of [1, -1] as const) {
    const kn = s > 0 ? P.kneeR : P.kneeL, an = s > 0 ? P.ankleR : P.ankleL, T = norm(sub(an, kn)), N = norm(sub([0, 0, 1], mul(T, T[2]))), B = cross(T, N);
    const g = (u: number, v: number): V3 => { const a = mix(-0.45, Math.PI + 0.45, u), t = mix(-0.08, 0.88, v), r = mix(0.066, 0.046, smooth(0, 1, t)) + 0.014 * Math.exp(-(((t - 0.27) / 0.18) ** 2)) + 0.005 * Math.pow(Math.max(0, Math.sin(a)), 12); return add(lerp3(kn, an, t), add(mul(B, Math.cos(a) * r), mul(N, Math.sin(a) * r))); };
    m.at(s > 0 ? 'legR' : 'legL');
    surface(m.p(h.plate), n(16, 5), n(14, 3), g, { inside: lerp3(kn, an, 0.5) });
    if (!lod) for (const v of [0, 1]) tube(m.p(h.fine), t => g(t, v), () => 0.0055, 3, n(16, 5));
  }
}

/** Head and neck of Art's horse (horse.ts), for the plates that lie on them. */
const HEAD = spline([[0, 1.83, 0.96], [0, 1.78, 1.08], [0, 1.66, 1.22], [0, 1.52, 1.35], [0, 1.45, 1.42]]), DEEP = curve([0.10, 0.128, 0.105, 0.072, 0.062]), WIDE = curve([0.072, 0.088, 0.070, 0.050, 0.052]);
function horse({ m, h, n, lod, fat, f }: Job, barded: boolean): void {
  const front = (t: number): V3 => { const T = sub(HEAD(Math.min(1, t + 0.02)), HEAD(Math.max(0, t - 0.02))), N = norm([0, -T[2], T[1]]); return N[2] < 0 ? mul(N, -1) : N; };
  m.at('hHead');
  if (!barded) {
    const face = (u: number, v: number): V3 => { const t = mix(0.10, 0.80, v), c = HEAD(t), a = mix(0.35, Math.PI - 0.35, u); return add(c, add(mul([1, 0, 0], Math.cos(a) * (WIDE(t) + 0.014)), mul(front(t), Math.sin(a) * (DEEP(t) + 0.016)))); };
    surface(m.p(h.plate), n(18, 3), n(18, 2), face, { inside: HEAD(0.45), col: u => (lod ? 1 : mix(0.74, 1.06, Math.abs(Math.sin(u * Math.PI)))) });
    if (!lod) { for (const u of [0, 1]) tube(m.p(h.fine), t => face(u, t), () => 0.0085 * fat, n(5, 3), n(16, 5)); blob(m.p(h.fine), 0.026, 0.026, 0.026, translate(...face(0.5, 0.2)), n(12, 5), n(8, 4)); }
  }
  // the plume stands on the poll and nods back
  tube(m.p(h.plume), spline([[0, 1.88, 1.00], [0, 2.02, 1.00], [0, 2.12, 0.95], [0, 2.13, 0.84], [0, 2.04, 0.76]]), t => 0.044 * Math.min(fat, 1.35) * capped(t, 0.25, 0.25) * mix(0.6, 1.15, smooth(0, 0.6, t)), n(10, 4), n(20, 3), [1, 0, 0], { col: (u, t) => 0.74 + 0.30 * Math.abs(Math.sin(t * 34 + u * 9)) });
  if (!lod) tube(m.p(h.fine), t => [0, 1.86 + 0.05 * t, 1.00], () => 0.022, n(8, 4), 2, [1, 0, 0]);
  if (barded) return;
  m.at('hBody'); // a broad plate round his chest, over the strap
  const plate = (u: number, v: number): V3 => { const a = mix(-0.22, Math.PI + 0.22, u), k = Math.max(0, Math.sin(a)), swell = 0.022 * Math.sin(Math.PI * v); return [Math.cos(a) * (0.292 + 0.022 * v + swell), mix(1.26 + 0.05 * k, 0.985 - 0.035 * k, v), 0.40 + (0.335 + 0.045 * smooth(0, 0.5, v) + swell) * Math.pow(k, 0.8)]; }, scaled = f === 'basin' || f === 'cascadia', row = (v: number): number => { const y = v * 5; return y - Math.floor(y); };
  surface(m.p(h.plate), n(40, 6), n(lod ? 5 : 26, 1), plate, { inside: [0, 1.1, 0.2], col: (u, v) => (lod === 2 ? 1 : scaled ? mix(1.08, 0.62, row(v)) * mix(1, 0.8, Math.abs(Math.sin(u * 40 + Math.floor(v * 5) * 1.57))) : mix(1.15, 0.92, v)) });
  if (!lod) for (const x of f === 'valley' ? [0.32, 0.5, 0.68] : []) blob(m.p(h.fine), 0.030, 0.030, 0.014, translate(...add(plate(x, 0.45), [0, 0, 0.004])), n(12, 5), n(8, 4));
  for (const v of [[0, 1], [1], []][lod]!) tube(m.p(h.fine), t => plate(t, v), () => 0.0125 * fat, n(6, 3), n(34, 8), [0, 1, 0]);
}

// ------------------------------------------------------------------ the whole

/** Everything a smith can add to this figure at one level of detail, bound to its bones. */
export function smithWork(id: FigureId, lod: number): Extra {
  const t = troop(id), o: ManOpts = t.man, h = HANDS[t.faction], rig = rigOf(id), seated = o.stance === 'ride' || o.stance === 'rideLance', k = t.horse?.pony ? 0.93 : 1;
  const out: Extra = { pos: [], nrm: [], col: [], bone: [], wgt: [], piece: [], idx: [] };
  const job = (): Job => ({ m: new Fig(1), b: new Body(POSES[o.stance]), o, h, f: t.faction, lod, fat: FAT[lod]!, seated, n: (x, min = 3) => Math.max(min, Math.round(x * FINE[lod]!)) });
  const seat: V3 = t.horse ? [0, 1.44 * k - 0.86, -0.06] : [0, 0, 0];

  const arms = job(), point = o.weapon && POINTS[o.weapon];
  if (point) winged({ ...arms, m: arms.m.at('prop1') }, point);
  if (o.weapon === 'javelin') { // the legion's javelin: a broad head on the shank and a brass collar at its foot
    const { C, g: d } = arms.b.grip(1), at = (s: number): V3 => add(C, mul(d, s)); arms.m.at('prop1');
    tube(arms.m.p('bright'), t => at(mix(0.95, 1.16, t)), t => 0.027 * arms.fat * Math.pow(1 - t, 0.8) * smooth(-0.1, 0.25, t) + 0.0005, arms.n(6, 3), arms.n(6, 3));
    tube(arms.m.p(h.fine), t => at(mix(0.30, 0.46, t)), t => 0.027 * Math.min(arms.fat, 1.4) * capped(t, 0.1, 0.1), arms.n(8, 4), arms.n(5, 2));
  }
  if (o.weapon === 'bow') bowman(arms);
  edged(arms);
  gather(out, arms.m, rig, 0, seat, 1);

  const armor = job();
  shoulders(armor); chest(armor); brow(armor);
  if (o.legs === 'bare' && !seated && o.weapon !== 'bow' && o.weapon !== 'javelins' && lod < 2) shins(armor);
  gather(out, armor.m, rig, 1, seat, 1);
  if (t.horse) { const steed = job(); horse(steed, !!t.horse.bard); gather(out, steed.m, rig, 1, [0, 0, 0], k); }
  return out;
}

/** Bowmen: horns of metal on the bow, a bound grip, and a short sword at the hip. */
function bowman({ m, b, h, n, fat, lod }: Job): void {
  const L = b.grip(-1), at = (t: number): V3 => { const k = 2 * t - 1; return add(add(L.C, mul(L.g, k * 0.78)), [0, 0, 0.06 - 0.30 * k * k + 0.09 * k ** 6]); };
  m.at('handL');
  for (const [a, c] of [[0.0, 0.13], [1.0, 0.87]] as const) tube(m.p(h.edge), t => at(mix(a, c, t)), t => 0.0165 * fat * capped(t, 0.15, 0.05), n(7, 3), n(8, 2));
  if (lod === 2) return;
  for (const [a, c] of [[0.36, 0.42], [0.58, 0.64]] as const) tube(m.p(h.fine), t => at(mix(a, c, t)), t => 0.023 * capped(t, 0.2, 0.2), n(8, 4), n(5, 2));
  m.at('pelvis');
  const d = norm([0.05, -1, -0.32]), top: V3 = [0.238, 0.96, -0.05], flat = (r: number, w: number) => (_t: number, a: number): number => r / Math.hypot(Math.cos(a) / 0.013, Math.sin(a) / w);
  tube(m.p('leather'), t => add(top, mul(d, 0.52 * t)), flat(1, 0.031), n(8, 4), n(4, 1), [0, 0, 1]);
  for (const [a, c] of [[-0.01, 0.05], [0.42, 0.55]] as const) tube(m.p(h.edge), t => add(top, mul(d, mix(a, c, t))), (t, q) => flat(1.16, 0.031)(t, q) * capped(t, 0.05, 0.25), n(8, 4), n(4, 1), [0, 0, 1]);
  tube(m.p(h.fine), t => add(top, mul(d, -0.15 * t)), t => 0.017 + 0.012 * smooth(0.75, 1, t) * capped(t, 0, 0.1), n(8, 4), n(6, 2), [0, 0, 1]);
}

function gather(out: Extra, m: Fig, rig: Rig, piece: 0 | 1, seat: V3, k: number): void {
  for (const { bone, mat, geo: g } of m.parts.values()) {
    const [c, gloss] = COLOR[mat] ?? COLOR.steel!, base = out.pos.length / 3;
    for (let i = 0; i < g.verts; i++) {
      const p: V3 = [g.pos[i * 3]! * k + seat[0], g.pos[i * 3 + 1]! * k + seat[1], g.pos[i * 3 + 2]! * k + seat[2]], w = weigh(rig, bone as unknown as Part, p);
      out.pos.push(...p); out.nrm.push(g.nrm[i * 3]!, g.nrm[i * 3 + 1]!, g.nrm[i * 3 + 2]!);
      // lit from above, as Art's bake has it: what looks down is darker
      const sky = 0.80 + 0.20 * smooth(-0.8, 0.5, g.nrm[i * 3 + 1]!);
      out.col.push(...[0, 1, 2].map(q => Math.min(1, c[q as 0]! * g.col[i * 3 + q]! * sky)), gloss);
      for (let q = 0; q < 3; q++) { out.bone.push(w[q]?.[0] ?? 0); out.wgt.push(w[q]?.[1] ?? 0); }
      out.piece.push(piece);
    }
    for (const x of g.idx) out.idx.push(x + base);
  }
}
