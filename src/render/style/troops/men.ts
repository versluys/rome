// The men of both armies, composed from the hero soldiers' body and kit (North Star troops, #201).
// Owned by the Art agent. man() builds one figure from a description: stance, helmet, armour, clothes,
// shield and weapon. roster.ts holds the descriptions. All designs are original.
import { Body, heroic, knots } from '../hero/body';
import type { Pose } from '../hero/model';
import { band, bowl, bowlPoint, DETAIL, foldField, rimEl, shoulderSurface, skirt, sleeve, torsoShell } from '../hero/kit';
import type { Bowl } from '../hero/kit';
import { greave } from '../hero/parts';
import { add, apply, basis, blob, bump, capped, chain, clamp, cross, curve, dot, lathe, lerp3, mix, mul, norm, rotX, rotZ, smooth, spline, sub, surface, TAU, torus, translate, tube } from './shapes';
import type { V3, Xf } from './shapes';
import { Fig } from './fig';
import { armHoops, bracers, cone, curvedSword, faceCloth, harness, headCloth, lamellarCoat, linoCuirass, longAxe, peakCap, pennon, quilt, SHIELDS, sunHat, turban, wideShield } from './gear';
import { beakClub, boltCase, boltShooter, cleaver, ELITE_POSES, graveLinen, hornBow, limedHair, mournedPaint, riderCases, ridingCoat, sealedMan, tailCap } from './elite';
import type { EliteStance } from './elite';

type PlainStance = 'line' | 'sword' | 'spear' | 'throw' | 'bow' | 'roof' | 'ride' | 'rideLance' | 'axe';
export type Stance = PlainStance | EliteStance;
export interface ManOpts {
  readonly stance: Stance;
  readonly helmet: 'crest' | 'pot' | 'knob' | 'plume' | 'felt' | 'hood' | 'band' | 'none'
    // Tallas: a bronze helmet with a horse's mane, a peaked felt cap, a sun hat
    | 'mane' | 'peak' | 'hat' | 'riderHat'
    // Almadena: steel cones (linen roll and mail; plain; closed mail over the face; a gold sun on top), a turban, a head cloth
    | 'cone' | 'steelCap' | 'mask' | 'sun' | 'turban' | 'cloth'
    // the elites: hair stiffened with lime
    | 'limed'
    // a black cap with a flying horse's tail
    | 'tail';
  readonly hair?: 'short' | 'wild' | 'braids'; readonly beard?: 'moustache' | 'full';
  readonly armour: 'scale' | 'mail' | 'none' | 'lino' | 'lamellar' | 'quilt' | 'harness' | /** Closed in iron from head to foot, helm and all. */ 'sealed';
  readonly doublers?: boolean;
  /** 'tunic' for the faction cloth, 'bare' for a bare chest. */ readonly chest?: 'tunic' | 'bare';
  readonly hem?: number;
  readonly legs: 'greaves' | 'bare' | 'trousers' | /** Trousers under steel shin guards. */ 'plated';
  /** Steel hoops over the arms, or leather wrist guards. */ readonly arms?: 'hoops' | 'bracers'; /** Cloth over nose and mouth. */ readonly faceCloth?: boolean; /** A flag on the lance. */ readonly pennon?: boolean;
  readonly cloak?: 'long' | 'short'; readonly torc?: boolean; readonly sash?: boolean; readonly apron?: boolean;
  readonly shield?: 'tall' | 'oval' | 'round' | 'small' | keyof typeof SHIELDS;
  readonly weapon?: 'javelin' | 'spear' | 'sword' | 'javelins' | 'bow' | 'lance' | /** The phalanx spear. */ 'pike' | 'axe' | 'chopper' | 'shortSword' | 'longLance' | 'cleaver' | 'beakClub' | 'hornBow';
  /** He serves a bolt shooter (elite.ts). */ readonly machine?: boolean;
  /** White and black from head to foot, and grave linen on the limbs (the Mourned). */ readonly mourned?: boolean;
  /** A wolf pelt over the shoulders and fur round the shins. */ readonly fur?: boolean; /** Fir green war paint across the eyes. */ readonly warPaint?: boolean;
  /** A rolled scarf at the neck. */ readonly scarf?: boolean;
  readonly quiver?: boolean; readonly scabbard?: boolean;
}

const LEGS = { // left foot forward, weight between the feet
  hipR: [0.095, 0.94, 0] as V3, kneeR: [0.115, 0.515, 0.0] as V3, ankleR: [0.135, 0.085, -0.13] as V3, footYawR: 0.35,
  hipL: [-0.095, 0.94, 0] as V3, kneeL: [-0.11, 0.525, 0.12] as V3, ankleL: [-0.125, 0.085, 0.13] as V3, footYawL: -0.08,
};
const SEAT = { // astride: thighs over the barrel, shins hanging a little back
  hipR: [0.10, 0.94, 0] as V3, kneeR: [0.335, 0.76, 0.28] as V3, ankleR: [0.375, 0.355, 0.16] as V3, footYawR: 0.2,
  hipL: [-0.10, 0.94, 0] as V3, kneeL: [-0.335, 0.76, 0.28] as V3, ankleL: [-0.375, 0.355, 0.16] as V3, footYawL: -0.2,
};
const HEADS = { neck: [0, 1.47, -0.02] as V3, head: [0, 1.655, 0.02] as V3, headYaw: 0, headPitch: 0 };
const SHO = { shoulderR: [0.19, 1.405, -0.015] as V3, shoulderL: [-0.19, 1.405, -0.015] as V3 };
const ax = (x: number, y: number, z: number) => norm([x, y, z]);

/** Shield arm across the body, the fist behind the boss. */
const SHIELD_L = { elbowL: [-0.285, 1.17, 0.06] as V3, handL: { wrist: [-0.205, 1.14, 0.29] as V3, axis: ax(1, 0, 0.12), r: 0.016 } };
const BASE: Record<PlainStance, Pose> = {
  line: { ...LEGS, ...HEADS, ...SHO, ...SHIELD_L, elbowR: [0.275, 1.16, -0.02], handR: { wrist: [0.305, 1.09, 0.22], axis: ax(0.02, 1, 0.12), r: 0.0145 } },
  spear: { ...LEGS, ...HEADS, ...SHO, ...SHIELD_L, elbowR: [0.275, 1.16, -0.02], handR: { wrist: [0.31, 1.13, 0.22], axis: ax(0.02, 1, 0.16), r: 0.0145 } },
  axe: { ...LEGS, ...HEADS, ...SHO, ...SHIELD_L, elbowR: [0.285, 1.16, -0.03], handR: { wrist: [0.32, 1.12, 0.20], axis: ax(0.03, 1, 0.06), r: 0.0165 } },
  sword: { ...LEGS, ...HEADS, ...SHO, ...SHIELD_L, elbowR: [0.30, 1.18, -0.08], handR: { wrist: [0.335, 1.33, 0.12], axis: ax(0.05, 0.93, 0.32), r: 0.016 } },
  throw: { ...LEGS, ...HEADS, ...SHO, ...SHIELD_L, elbowR: [0.375, 1.38, -0.17], handR: { wrist: [0.36, 1.60, -0.06], axis: ax(-0.03, 0.14, 1), r: 0.0125 } },
  bow: { ...LEGS, ...HEADS, ...SHO, elbowL: [-0.26, 1.24, 0.17], handL: { wrist: [-0.23, 1.27, 0.42], axis: ax(0.1, 1, -0.05), r: 0.014 }, elbowR: [0.29, 1.15, -0.06], handR: { wrist: [0.24, 1.07, 0.18], axis: ax(-0.5, -0.12, 0.85), r: 0.008 } },
  roof: { ...LEGS, ...HEADS, ...SHO, headPitch: -0.12, elbowL: [-0.31, 1.53, 0.16], handL: { wrist: [-0.13, 1.72, 0.13], axis: ax(1, 0, 0), r: 0.016 }, elbowR: [0.275, 1.16, -0.02], handR: { wrist: [0.305, 1.09, 0.22], axis: ax(0.02, 0.35, 1), r: 0.0145 } },
  ride: { ...SEAT, ...HEADS, ...SHO, elbowL: [-0.30, 1.17, 0.03], handL: { wrist: [-0.17, 1.10, 0.25], axis: ax(0.7, 0.5, 0.2), r: 0.014 }, elbowR: [0.29, 1.16, 0.0], handR: { wrist: [0.33, 1.14, 0.24], axis: ax(0.02, 0.8, 0.6), r: 0.0145 } },
  rideLance: { ...SEAT, ...HEADS, ...SHO, elbowL: [-0.30, 1.17, 0.03], handL: { wrist: [-0.17, 1.10, 0.25], axis: ax(0.7, 0.5, 0.2), r: 0.014 }, elbowR: [0.30, 1.17, -0.10], handR: { wrist: [0.32, 1.13, 0.14], axis: ax(-0.02, 0.36, 0.93), r: 0.0145 } },
};

/** Every man has the hero's build: broad shoulders, the arms carried out to match. */
export const POSES = { ...Object.fromEntries(Object.entries(BASE).map(([k, p]) => [k, heroic(p)])), ...ELITE_POSES } as Record<Stance, Pose>;

const POT: Bowl = { rx: 0.096, ry: 0.146, rzF: 0.108, rzB: 0.122, cy: -0.005, cz: -0.004, rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.022, 0.04, s) : mix(0.022, -0.042, Math.pow(-s, 0.8)); } };
const KNOB: Bowl = { rx: 0.098, ry: 0.165, rzF: 0.11, rzB: 0.122, cy: -0.012, cz: -0.004, rimY: a => { const s = Math.sin(a); return s > 0 ? mix(0.016, 0.036, s) : mix(0.016, -0.02, -s); }, point: (_a, el) => 1 - 0.2 * Math.pow(Math.max(0, Math.sin(el)), 3) };
const CAP: Bowl = { rx: 0.097, ry: 0.15, rzF: 0.112, rzB: 0.124, cy: 0, cz: -0.006, rimY: () => 0.03, point: (_a, el) => 1 - 0.12 * Math.max(0, Math.sin(el)) };

/** `lod`: the level of detail he is built for. Only the elites are built anew for each level. */
export function man(m: Fig, o: ManOpts, lod = 0): void {
  const P = POSES[o.stance], b = new Body(P), H = b.headXf, n = (k: number, min = 4) => m.n(k, min), seated = o.stance === 'ride' || o.stance === 'rideLance' || o.stance === 'rideBow', trousers = o.legs === 'trousers' || o.legs === 'plated', east = o.armour === 'lino' || o.armour === 'lamellar' || o.armour === 'quilt' || o.armour === 'harness';
  DETAIL.small = true;
  const g = (slot: string) => m.p(slot);
  if (o.armour === 'sealed') { sealedMan(m, b, P, n, lod); const G = b.grip(1); cleaver(m.at('prop1'), G.C, G.g, n, lod === 2 ? 1.6 : 1); return; }

  // ---------------- skin
  m.at('head'); b.head(m, { stubble: o.beard ? 0.1 : 0.45, brow: 0.3, ...(o.warPaint ? { paint: (x: number, y: number): V3 | null => {
    const streak = [0.026, 0.040, 0.053].some(c => Math.abs(Math.abs(x) - c) < 0.0045) && y < 0 && y > -0.05; // a band across the eyes, streaks running from it
    return (y > -0.014 && y < 0.024) || streak ? [0.17, 0.40, 0.28] : null;
  } } : {}) });
  m.at('neck'); b.neck(m);
  b.arm(m.at('armR'), 1, 0); b.arm(m.at('armL'), -1, 0); // arm and hand are one surface
  const big = o.mourned ? 0.009 : 0;
  if (o.chest === 'bare') for (const s of [1, -1]) blob(m.at(s > 0 ? 'armR' : 'armL').p('skin'), 0.084 + big, 0.080 + big, 0.078 + big, translate(s * 0.196, 1.398, -0.014), n(22), n(14)); // shoulders
  m.at('torso');
  if (o.chest === 'bare') torsoShell(g('skin'), b, o.mourned ? 0.975 : 0.94, 1.505, (a, y) => {
    const f = Math.max(0, Math.sin(a)), x = Math.cos(a) * 0.16; // chest and stomach muscles, shoulder blades
    return 0.004 + 0.012 * f * bump(Math.abs(x) - 0.075, 0.05) * bump(y - 1.31, 0.07) - 0.004 * f * bump(x, 0.012) + 0.004 * f * Math.abs(Math.sin((y - 0.98) * 34)) * bump(Math.abs(x) - 0.035, 0.035) * smooth(1.24, 1.18, y);
  }, n(o.mourned ? 230 : 110), n(o.mourned ? 170 : 80), o.mourned ? {} : { col: (u, v) => { // war paint: green bars raked across the ribs
    const a = u * TAU, y = mix(0.94, 1.505, v), bar = Math.sin(a) > 0.1 && y > 1.06 && y < 1.36 && Math.abs(((y + Math.abs(Math.cos(a)) * 0.10) / 0.085) % 1 - 0.5) < 0.2 && Math.abs(Math.cos(a)) > 0.28;
    return bar ? [0.22, 0.62, 0.42] : 1;
  } });

  // ---------------- legs
  // the hero's shoe stands on the ground; a rider's hangs at his ankle
  const shoes = (top: number): void => { const f = new Fig(m.detail); b.shoe(f.at('footR'), 1, 'leather', top); b.shoe(f.at('footL'), -1, 'leather', top); closeSoles(f); m.add(f, translate(0, P.ankleR[1] - 0.085, 0)); };
  const cloth = 'tunic';
  if (trousers) {
    for (const side of [1, -1] as const) {
      m.at(side > 0 ? 'legR' : 'legL');
      const hip = side > 0 ? P.hipR : P.hipL, kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL, f = foldField({ n: 6, amp: 1, seed: 20 + side });
      limbW(m, 'trousers', hip, kn, (t, d, a) => mix(0.088, 0.058, t) * mix(seated ? 0.9 : 0.72, 1, smooth(0, 0.3, t)) + 0.012 * bump(t - 0.5, 0.3) * Math.max(0, d[2]) ** 2 + 0.014 + 0.006 * f(a, t) * (0.4 + bump(t - 0.95, 0.12)), 30, 24);
      limbW(m, 'trousers', kn, an, (t, d, a) => mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * Math.max(0, -d[2]) + 0.017 + 0.005 * f(a + 2, t) * bump(t, 0.25), 30, 26);
      blob(g('trousers'), 0.072, 0.072, 0.074, translate(kn[0], kn[1], kn[2] + 0.004), n(18), n(12));
      const T = norm(sub(kn, an)); let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
      if (o.legs === 'plated') greave(m, b, side, { mat: 'steel', rim: 'gold', strap: 'leatherDark', off: 0.020, ridge: 0.003, hoops: 5 });
      else for (const dir of [1, -1]) tube(g('leatherDark'), t => { const tt = mix(0.06, 0.6, t), a = dir * t * TAU * 2 + 1, d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a))); return add(lerp3(an, kn, tt), mul(d, mix(0.047, 0.062, tt / 0.6) + 0.010 * Math.max(0, -d[2]) * (tt / 0.6))); }, () => 0.0055, n(5), n(44), T);
    }
    shoes(0.1);
  } else {
    // the thigh starts a hand's breadth inside the hem: no skin under the cloth to poke through when he runs
    const from = seated ? 0.1 : o.mourned ? 0.42 : clamp((0.94 - (o.hem ?? 0.60) - 0.15) / 0.425, 0.1, 0.7);
    b.leg(m.at('legR'), 1, from); b.leg(m.at('legL'), -1, from);
    shoes(0.13);
    if (o.legs === 'greaves' && east) for (const side of [1, -1] as const) greave(m.at(side > 0 ? 'legR' : 'legL'), b, side, { mat: 'bronze', rim: 'bronze', strap: 'leatherDark', ridge: 0.004 });
    else if (o.legs === 'greaves') for (const side of [1, -1] as const) {
      m.at(side > 0 ? 'legR' : 'legL');
      const kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL, T = norm(sub(an, kn)); let N = sub([0, 0, 1], mul(T, T[2])); N = norm(N); const B = cross(T, N);
      const G = (u: number, t: number): V3 => { // a plate round the front of the shin, flared at the knee
        const a = mix(-0.5, Math.PI + 0.5, u), d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a))), tt = mix(-0.12, 0.88, t);
        const r = mix(0.058, 0.040, smooth(0.0, 1, Math.max(0, tt))) + 0.013 * bump(tt - 0.27, 0.18) + 0.012 * bump(tt + 0.1, 0.08) + 0.010 + 0.005 * bump(u - 0.5, 0.06);
        return add(lerp3(kn, an, tt), mul(d, r));
      };
      surface(g('bronze'), n(26), n(24), G, { size: [0.25, 0.4], inside: lerp3(kn, an, 0.5) });
      for (const t of [0.02, 0.98]) tube(g('bronze'), k => G(k, t), () => 0.006, n(5), n(20));
    }
  }

  // ---------------- tunic and armour
  m.at('torso');
  const hem = o.hem ?? 0.60, tunic = o.chest !== 'bare';
  if (tunic) {
    torsoShell(g(cloth), b, 0.95, 1.49, a => 0.010 + 0.004 * Math.sin(a * 7), n(56), n(24));
    for (const s of [1, -1] as const) sleeve(m.at(s > 0 ? 'armR' : 'armL').p(cloth), b, s, 0, o.armour === 'mail' ? 0.55 : 0.5, 0.013, { n: 5, amp: 0.006, seed: 5 + s }, n(36), n(12));
    if (seated) for (const s of [1, -1] as const) { // the skirt lies over the thighs
      const hip = s > 0 ? P.hipR : P.hipL, kn = s > 0 ? P.kneeR : P.kneeL, f = foldField({ n: 6, amp: 1, seed: 31 + s });
      limbW(m.at(s > 0 ? 'legR' : 'legL'), cloth, hip, lerp3(hip, kn, 0.72), (t, _d, a) => mix(0.118, 0.092, t) + 0.010 * f(a, t) * t, 32, 14);
    } else skirt(m.at('skirt').p('skirt'), b, { yTop: 1.0, yHem: hem, off: trousers ? 0.034 : 0.012, flare: 0.045, folds: { n: 10, amp: 0.018, seed: 3 }, nu: n(110, 20), nv: n(40, 6) });
  } else if (!seated) skirt(m.at('skirt').p('skirt'), b, { yTop: 0.99, yHem: hem, off: 0.034, flare: 0.04, folds: { n: 9, amp: 0.016, seed: 9 }, nu: n(100, 20), nv: n(34, 6) });
  m.at('torso');
  if (seated) blob(m.at('pelvis').p(cloth), 0.180, 0.12, 0.15, translate(0, 0.93, -0.01), n(28), n(16)); // hips in the saddle

  m.at('torso');
  if (o.armour === 'lino') linoCuirass(m, b, n, seated, o.weapon !== 'shortSword');
  else if (o.armour === 'lamellar') lamellarCoat(m, b, n, seated);
  else if (o.armour === 'quilt') quilt(m, b, n);
  else if (o.armour === 'harness') harness(m, b, n);
  else if (o.armour !== 'none') {
    const slot = o.armour === 'scale' ? 'scale' : 'mail', off = 0.026;
    // scales are rows of rounded plates: relief and shading from one pattern
    const pat = (a: number, y: number): number => {
      if (slot === 'mail') return 0;
      const row = y / 0.026, j = Math.floor(row), fy = row - j, x = (a / TAU) * 40 + (j % 2) * 0.5, fx = Math.abs(x - Math.floor(x) - 0.5) * 2;
      return Math.max(0, 1 - fy - 0.45 * fx * fx);
    };
    torsoShell(g(slot), b, seated ? 0.90 : 0.96, 1.47, (a, y) => off + 0.005 * pat(a, y), n(150), n(84), { col: (u, v) => { const y = mix(seated ? 0.90 : 0.96, 1.47, v); return slot === 'mail' ? 1 : 0.62 + 0.45 * Math.min(1, pat(u * TAU, y) * 1.6); } });
    if (slot === 'mail') {
      if (!seated) skirt(m.at('skirt').p(slot), b, { yTop: 1.0, yHem: 0.74, off: trousers ? 0.044 : 0.022, flare: 0.032, folds: { n: 7, amp: 0.008, seed: 11 }, nu: n(90, 20), nv: n(16, 5), stiff: 1.2, hemWave: 0.008 });
      for (const s of [1, -1] as const) sleeve(m.at(s > 0 ? 'armR' : 'armL').p(slot), b, s, 0, 0.42, 0.018, { n: 4, amp: 0.004, seed: 13 + s }, n(32), n(10));
    } else if (!seated) skirt(m.at('skirt').p('leather'), b, { yTop: 0.985, yHem: 0.80, off: 0.020, flare: 0.03, folds: { n: 14, amp: 0.012, seed: 4 }, nu: n(110, 20), nv: n(10, 4), stiff: 0.4, hemWave: 0.002 });
    m.at('chest');
    if (o.doublers !== false) for (const s of [1, -1] as const) {
      const D = shoulderSurface(b, s, off + 0.012, 0.075, 0.235, -1.7, 1.45);
      surface(g(slot), n(22), n(44), D, { size: [0.18, 0.4], inside: [s * 0.15, 1.3, 0], col: (u, v) => slot === 'mail' ? 1.06 : 0.62 + 0.45 * Math.abs(Math.sin(v * 38)) * (0.7 + 0.3 * Math.abs(Math.sin(u * 20))) });
      for (const e of [0, 1]) tube(g('bronze'), t => D(e, t), () => 0.006, n(5), n(28));
      tube(g('bronze'), t => D(t, 1), () => 0.006, n(5), n(8));
    }
  }

  if (o.arms === 'hoops') armHoops(m, b, n); else if (o.arms === 'bracers') bracers(m, b, n);

  // ---------------- belt, sash, apron
  m.at('torso');
  const belt = east ? 0.016 : 0;
  if (o.sash) { band(g('trim'), b, 0.985, 0.085, 0.034 + belt, n(60), n(6), 0.01); m.at('skirt'); tube(g('trim'), t => add(b.torso(Math.PI / 2 - 0.9, 0.96, 0.04 + belt), [0.01 * Math.sin(t * 6), -0.24 * t, 0.035 * t]), t => 0.026 * capped(t, 0.05, 0.02), n(8), n(10)); }
  else { band(g('leather'), b, 0.985, 0.05, 0.038 + belt, n(60), n(5)); const p = b.torso(Math.PI / 2, 0.985, 0.045 + belt); blob(g('bronze'), 0.032, 0.026, 0.010, translate(...p), n(14), n(8)); }
  m.at('skirt');
  if (o.apron && !seated) for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k - 2) * 0.135, top = b.torso(a, 0.968, 0.05), out = norm([Math.cos(a), 0, Math.sin(a)]), path = (t: number): V3 => add(add(top, [0, -0.27 * t, 0]), mul(out, 0.045 * t));
    tube(g('leather'), path, (_t, q) => 1 / Math.hypot(Math.cos(q) / 0.013, Math.sin(q) / 0.004), n(8), n(5), out);
    for (let s = 0; s < 4; s++) blob(g('bronze'), 0.010, 0.010, 0.007, translate(...add(path(0.15 + s * 0.27), mul(out, 0.005))), n(7), n(5));
  }

  head(m, o, H, b, n, lod);
  m.at('chest');
  if (o.fur) furs(m, b, P, n);
  if (o.scarf) { tube(g('trim'), t => { const a = t * TAU; return [Math.cos(a) * 0.080, 1.475 + 0.006 * Math.sin(3 * a), -0.010 + Math.sin(a) * 0.076]; }, t => 0.020 + 0.003 * Math.sin(t * 44), n(9), n(40), [0, 1, 0]); blob(g('trim'), 0.024, 0.030, 0.017, translate(0.004, 1.445, 0.082), n(10), n(7)); }
  if (o.torc) for (const s of [0, 1]) { torus(g('gold'), 0.075, 0.0105, translate(0, 1.515 - s * 0.001, -0.004), Math.PI / 2 + 0.3, Math.PI / 2 + TAU - 0.3, n(30), n(7)); blob(g('gold'), 0.018, 0.018, 0.018, translate((s ? 1 : -1) * 0.024, 1.512, 0.070), n(9), n(7)); }
  if (o.cloak) cloak(m, b, o.cloak === 'long' ? (seated ? 0.92 : 0.42) : 1.0, seated, n, o.armour === 'lamellar');

  // ---------------- things carried
  m.at('chest');
  if (o.quiver) { const Q = chain(rotZ(0.38), rotX(-0.12), translate(0.10, 1.10, -0.185)); lathe(g('leather'), v => [mix(0.042, 0.055, v) * capped(v, 0.03, 0.001), v * 0.44], n(16), n(8), Q); for (let i = 0; i < 7; i++) { const a = i * 0.9, p = apply(Q, [Math.cos(a) * 0.028, 0.43, Math.sin(a) * 0.028]), q = apply(Q, [Math.cos(a) * 0.034, 0.56, Math.sin(a) * 0.034]); tube(g('fletch'), t => lerp3(p, q, t), t => 0.011 * smooth(0.2, 0.5, t) + 0.004, n(4), n(4)); } }
  m.at('pelvis');
  if (o.scabbard) { const d = norm([0.05, -1, -0.32]), top: V3 = seated ? [-0.25, 0.98, -0.10] : [0.235, 0.96, -0.07]; tube(g('leatherDark'), t => add(top, mul(d, 0.62 * t)), (t, a) => capped(t, 0.02, 0.06) / Math.hypot(Math.cos(a) / 0.011, Math.sin(a) / 0.029), n(10), n(8), [0, 0, 1]); tube(g('bronze'), t => add(top, mul(d, 0.52 + 0.1 * t)), (t, a) => (1.12 * capped(t, 0.05, 0.3)) / Math.hypot(Math.cos(a) / 0.011, Math.sin(a) / 0.029), n(10), n(4), [0, 0, 1]); tube(g('bone'), t => add(top, mul(d, -0.13 * t)), t => 0.015 + 0.008 * bump(t - 1, 0.18) + 0.010 * bump(t, 0.1), n(9), n(8)); }
  if (o.shield) shield(m.at('handL'), o, b, n);
  if (o.faceCloth) faceCloth(m.at('head'), H, n);
  // the weapon is a part of its own, not of the hand, so the campaign map can fold it away and give him the banner
  if (o.mourned) { graveLinen(m, b, P, n, lod); mournedPaint(m, P); }
  if (o.machine) { boltShooter(m, n, lod); boltCase(m.at('pelvis'), n); weapon(m.at('mSword'), { ...o, weapon: 'sword' }, b, n); }
  if (o.weapon === 'hornBow') { riderCases(m.at('pelvis'), n); ridingCoat(m, b, n); weapon(m.at('mSword'), { ...o, weapon: 'chopper' }, b, n); }
  if (o.weapon) weapon(m.at(o.weapon === 'bow' ? 'handR' : 'prop1'), o, b, n, lod);
  // the Legion fights with the sword: a second weapon in the same grip, drawn when the lines close
  if (o.weapon === 'javelin' && o.stance !== 'roof') weapon(m.at('prop2'), { ...o, weapon: 'sword' }, b, n);
}

type N = (k: number, min?: number) => number;

function head(m: Fig, o: ManOpts, H: Xf, b: Body, n: N, lod: number): void {
  m.at('head');
  const g = (slot: string) => m.p(slot), hel = o.helmet;
  const hairShell = (y0: number, y1: number, grow: number, wild: number) => surface(g('hair'), n(56), n(26), (u, v) => {
    const a = mix(-0.35, Math.PI + 0.35, u) + Math.PI, y = mix(y0, y1, v), p = Body.headRaw(a, Math.max(y, -0.1)), out = norm([p[0], 0.15, p[2]]), lock = 0.5 + 0.5 * Math.sin(u * 60 + v * 7) * Math.sin(u * 23);
    const hang = Math.max(0, -0.1 - y);
    return apply(H, add([p[0], y, p[2]], mul(out, grow + wild * lock + hang * 0.3)));
  }, { size: [0.4, 0.3], inside: apply(H, [0, -0.02, 0.02]), col: u => 0.62 + 0.42 * Math.abs(Math.sin(u * 60) * Math.sin(u * 23 + 1)) });
  if (hel === 'none' || hel === 'band') {
    const wild = o.hair === 'wild' ? 0.03 : 0.008;
    hairShell(o.hair === 'wild' ? -0.24 : -0.09, 0.06, 0.012, wild);
    surface(g('hair'), n(48), n(16), (u, v) => { const a = u * TAU, y = mix(0.045, 0.1235, v), p = Body.headRaw(a, y), k = 0.5 + 0.5 * Math.sin(u * 60) * Math.sin(u * 23 + v * 5); return apply(H, add(p, mul(norm([p[0], 0.06 + 0.9 * v, p[2]]), 0.012 + wild * k))); }, { closedU: true, size: [0.5, 0.15], col: u => 0.65 + 0.4 * Math.abs(Math.sin(u * 60)) });
    if (hel === 'band') surface(g('trim'), n(40), n(4), (u, v) => { const p = Body.headRaw(u * TAU, 0.046 + 0.022 * (v - 0.5)); return apply(H, add(p, mul(norm([p[0], 0, p[2]]), 0.020 + wild * 0.6))); }, { closedU: true, size: [0.6, 0.03] });
  } else if (o.hair) hairShell(o.hair === 'short' ? -0.09 : -0.2, 0.0, 0.008, 0.008);
  if (o.beard === 'full') surface(g('hair'), n(36), n(18), (u, v) => { const a = mix(0.25, Math.PI - 0.25, u), y = mix(-0.165, -0.035, v), p = Body.headRaw(a, Math.max(-0.105, y)), k = Math.sin(Math.PI * u); return apply(H, add([p[0], y, p[2]], mul(norm([p[0], 0, p[2]]), (0.012 + 0.006 * Math.sin(u * 50)) * smooth(0, 0.12, u) * smooth(1, 0.88, u) - 0.012 * bump(u - 0.5, 0.09) * smooth(0.72, 0.95, v) + 0.012 * k * (1 - v)))); }, { size: [0.2, 0.12], inside: apply(H, [0, -0.08, 0]), col: u => 0.7 + 0.35 * Math.abs(Math.sin(u * 50)) });
  if (o.beard) for (const s of [1, -1]) tube(g('hair'), spline([0, 0.4, 1].map(t => { const x = s * mix(0.003, 0.038, t), y = -0.052 - 0.045 * t * t; return apply(H, [x, y, Body.frontZ(x, y) + 0.006]); })), t => 0.0075 * capped(t, 0.1, 0.4), n(6), n(8));
  if (o.hair === 'braids') for (const s of [1, -1]) tube(m.at('neck').p('hair'), spline([apply(H, [s * 0.07, -0.05, 0.0]), [s * 0.115, 1.49, 0.05], [s * 0.115, 1.39, 0.125], [s * 0.10, 1.27, 0.145]]), t => 0.0135 * (1 + 0.28 * Math.sin(t * 60)) * capped(t, 0.02, 0.06), n(7), n(40));

  m.at('head');
  if (hel === 'tail') tailCap(m, H, n, lod);
  if (hel === 'limed') limedHair(m, H, n, lod);
  if (hel === 'cone') cone(m, H, n, { wrap: true, mail: 'open', sun: false, tuft: false });
  if (hel === 'steelCap') cone(m, H, n, { wrap: true, mail: 'none', sun: false, tuft: false });
  if (hel === 'mask') cone(m, H, n, { wrap: false, mail: 'mask', sun: false, tuft: true });
  if (hel === 'sun') cone(m, H, n, { wrap: true, mail: 'open', sun: true, tuft: false });
  if (hel === 'peak') peakCap(m, H, n);
  if (hel === 'hat') sunHat(m, H, n, 0.125, 0.15);
  if (hel === 'riderHat') sunHat(m, H, n, 0.115, 1);
  if (hel === 'turban') turban(m, H, n);
  if (hel === 'cloth') headCloth(m, H, n);
  if (hel === 'crest' || hel === 'pot' || hel === 'plume' || hel === 'knob' || hel === 'mane') {
    const B = hel === 'knob' ? KNOB : POT, metal = g(hel === 'plume' ? 'silver' : hel === 'knob' ? 'iron' : 'bronze'), rim = (a: number, off = 0, del = 0) => apply(H, bowlPoint(B, a, rimEl(B, a) + del, off));
    bowl(metal, B, H, n(64), n(24));
    tube(metal, t => rim(t * TAU, 0.002), () => 0.0065, n(6), n(56));
    tube(metal, t => rim(t * TAU, 0.002, 0.2), () => 0.0042, n(5), n(56));
    surface(metal, n(36), n(8), (u, v) => { const a = mix(Math.PI + 0.3, TAU - 0.3, u), w = Math.pow(Math.sin(u * Math.PI), 0.6), p = bowlPoint(B, a, rimEl(B, a) + 0.03, 0.001); return apply(H, add(add(p, mul(norm([Math.cos(a), 0, Math.sin(a)]), 0.055 * Math.pow(v, 1.2) * w)), [0, -0.03 * v * w, 0])); }, { size: [0.3, 0.06], inside: apply(H, [0, -0.3, 0]) });
    const aF = knots([0, 0.25, 0.45, 0.7, 0.9, 1], [0.98, 0.8, 0.86, 1.06, 1.0, 0.82]);
    if (hel !== 'knob') for (const sx of [1, -1]) surface(metal, n(14), n(18), (s, t) => { const a = mix(0.12, aF(t), s), y = mix(B.rimY(a) - 0.004, -0.1, t), p = Body.headRaw(a, y), q = add(p, mul(norm([p[0], 0, p[2]]), 0.011 + 0.006 * Math.sin(Math.PI * s) * Math.sin(Math.PI * t))); if (sx < 0) q[0] = -q[0]; return apply(H, q); }, { size: [0.06, 0.12], inside: apply(H, [0, -0.02, 0]) });
    if (hel === 'knob') { lathe(metal, v => { const r = knots([0, 0.25, 0.45, 0.62, 0.85, 1], [0.034, 0.016, 0.012, 0.021, 0.017, 0.0])(v); return [r, v * 0.06]; }, n(14), n(12), chain(translate(0, KNOB.cy + KNOB.ry - 0.006, KNOB.cz), H)); for (let k = 0; k < 14; k++) { const p = rim((k / 14) * TAU, 0.002, 0.11); blob(metal, 0.010, 0.010, 0.010, translate(...p), n(6), n(4)); } }
    if (hel === 'crest' || hel === 'plume' || hel === 'mane') {
      // a solid horsehair crest over the crown, front to back, streaked and ragged at the top
      const mane = hel === 'mane', tall = mane ? 0.150 : hel === 'plume' ? 0.135 : 0.095, len = mane ? -1.95 : hel === 'plume' ? -1.75 : -1.05;
      const edge = (u: number) => { const ps = mix(0.85, len, u), a = ps > 0 ? Math.PI / 2 : 1.5 * Math.PI, el = Math.PI / 2 - Math.abs(ps), p = bowlPoint(POT, a, Math.max(-0.2, el), 0.004), c = bowlPoint(POT, a, Math.max(-0.2, el), 0.03); return { p, up: norm(sub(c, p)) }; };
      surface(g('crest'), n(18), n(52), (v, u) => { const { p, up } = edge(u), a = v * TAU, h = tall * Math.pow(Math.sin(Math.PI * mix(0.08, 0.94, u)), 0.5) * (0.92 + 0.08 * Math.sin(u * 90)), end = capped(u, 0.03, 0.03), y = (0.5 - 0.5 * Math.cos(a)) * h; return apply(H, add(add(p, mul(up, y * end)), [Math.sin(a) * (mane ? mix(0.018, 0.036, y / h) : mix(0.010, 0.021, y / h)) * end, 0, -0.012 * (y / h)])); }, { closedU: true, size: [0.2, 0.35], col: (v, u) => (0.6 + 0.4 * Math.abs(Math.sin(u * 90))) * mix(0.7, 1.08, 0.5 - 0.5 * Math.cos(v * TAU)) });
      if (mane) { // the crest sits in a turquoise holder and falls down his back like a horse's mane
        tube(g('trim'), u => { const e = edge(mix(0.02, 0.98, u)); return apply(H, add(e.p, mul(e.up, 0.008))); }, () => 0.0175, n(7), n(40), [1, 0, 0]);
        tube(g('crest'), spline([[0, 0.02, -0.150], [0, -0.05, -0.205], [0, -0.17, -0.215], [0, -0.31, -0.190]].map(p => apply(H, p as V3))), (t, a) => capped(t, 0.10, 0.25) * (1 + 0.08 * Math.sin(a * 6)) / Math.hypot(Math.cos(a) / 0.034, Math.sin(a) / 0.036), n(12), n(20), [0, 0, 1], { col: u => 0.65 + 0.35 * Math.abs(Math.sin(u * 19)) });
      }
    }
  }
  if (hel === 'felt') { bowl(g('linen'), CAP, H, n(40), n(16)); tube(g('trim'), t => apply(H, bowlPoint(CAP, t * TAU, rimEl(CAP, t * TAU) + 0.03, 0.002)), () => 0.0115, n(6), n(36)); }
  if (hel === 'hood') { // a wool hood with a short point, open at the face, over the shoulders
    surface(g('linen'), n(44), n(30), (u, v) => { const a = mix(-0.6, Math.PI + 0.6, u) + Math.PI, y = mix(-0.2, 0.1235, v), p = Body.headRaw(a, Math.max(-0.1, y)), low = smooth(-0.08, -0.2, y); return apply(H, add([p[0], y, p[2]], mul(norm([p[0], 0.25 * v, p[2]]), 0.020 + 0.050 * low + 0.005 * Math.sin(u * 14)))); }, { size: [0.6, 0.35], inside: apply(H, [0, -0.04, 0.03]), col: u => 0.82 + 0.18 * Math.sin(u * 14) });
    surface(g('linen'), n(40), n(14), (u, v) => { const a = u * TAU, y = mix(0.05, 0.1235, v), p = Body.headRaw(a, y); return apply(H, add(p, mul(norm([p[0], 0.05 + 0.9 * v, p[2]]), 0.020))); }, { closedU: true, size: [0.6, 0.12] });
    tube(g('linen'), t => apply(H, lerp3([0, 0.11, -0.06], [0, 0.10, -0.19], t)), t => 0.05 * (1 - t) + 0.006, n(12), n(6));
  }
  void b;
}

/**
 * Fur a battle figure can afford: a rough hide with a few hundred thick tufts, where the hero has ten
 * thousand hairs. f(u, v) is the hide, and v = 1 is the end the hair lies toward.
 */
function hide(m: Fig, f: (u: number, v: number) => V3, inside: V3, tufts: number, L: number, lift: number, seed: number, n: N, nu: number, nv: number): void {
  const g = m.p('fur'), r = (i: number, k: number) => { const x = Math.sin(seed + i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  surface(g, n(nu), n(nv), f, { size: [1, 0.3], inside, col: (u, v) => 0.5 + 0.35 * Math.abs(Math.sin(u * 90 + v * 7) * Math.sin(v * 21 + u * 31)) });
  for (let i = 0; i < tufts; i++) {
    const u = r(i, 1), v = Math.pow(r(i, 2), 0.6) * 0.98, p = f(u, v), dn = norm(sub(f(u, Math.min(1, v + 0.04)), f(u, Math.max(0, v - 0.04)))), sd = norm(sub(f(Math.min(1, u + 0.01), v), f(Math.max(0, u - 0.01), v)));
    let out = norm(cross(sd, dn)); if (dot(out, sub(p, inside)) < 0) out = mul(out, -1);
    const len = L * (0.7 + 0.7 * r(i, 3)), tone = 0.55 + 0.75 * r(i, 4), end = add(add(p, mul(dn, len)), add(mul(out, lift * (0.4 + r(i, 5))), mul(sd, (r(i, 6) - 0.5) * len * 0.8)));
    tube(g, t => add(lerp3(p, end, t), mul(out, lift * 0.5 * Math.sin(Math.PI * t))), t => 0.013 * (1 - 0.9 * t), 4, 3, sd, { col: (_u, t) => tone * mix(0.6, 1.15, t) });
  }
}
/** The Torcbearer's wolf pelt, open at the chest, and his fur boots. */
function furs(m: Fig, b: Body, P: Pose, n: N): void {
  const c: V3 = [0, 1.3, -0.012], skip = (i: number) => i < 6 || i === 10, open = 0.5, NU = 48, NV = 12;
  const at = (u: number, v: number): V3 => {
    const a = mix(Math.PI / 2 + open, Math.PI / 2 + TAU - open, u), back = Math.max(0, -Math.sin(a)), end = smooth(0.1, 0, Math.min(u, 1 - u)), low = 0.12 - 0.62 * back - 0.5 * end + 0.07 * Math.sin(a * 7), el = mix(1.12, low, v), ce = Math.cos(el), d: V3 = [Math.cos(a) * ce, Math.sin(el), Math.sin(a) * ce];
    return add(c, mul(d, b.hit(c, d, 0.066, 0.45, p => b.sdf(p, skip))));
  };
  const tab: V3[] = []; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) tab.push(at(i / NU, j / NV));
  const f = (u: number, v: number): V3 => { const x = clamp(u) * NU, y = clamp(v) * NV, i = Math.min(NU - 1, Math.floor(x)), j = Math.min(NV - 1, Math.floor(y)), T = (p: number, q: number) => tab[q * (NU + 1) + p]!; return lerp3(lerp3(T(i, j), T(i + 1, j), x - i), lerp3(T(i, j + 1), T(i + 1, j + 1), x - i), y - j); };
  hide(m.at('pelt'), f, c, 330, 0.085, 0.034, 57, n, 64, 14);
  for (const s of [1, -1] as const) {
    const kn = s > 0 ? P.kneeR : P.kneeL, an = s > 0 ? P.ankleR : P.ankleL, T = norm(sub(kn, an)), N0 = norm(sub([0, 0, 1], mul(T, T[2]))), B0 = cross(T, N0);
    hide(m.at(s > 0 ? 'legR' : 'legL'), (u, v) => { const a = u * TAU, d = add(mul(B0, Math.cos(a)), mul(N0, Math.sin(a))), t = mix(0.24 + 0.03 * Math.sin(a * 5), 0.97, v), r = mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * Math.max(0, -d[2]); return add(lerp3(kn, an, t), mul(d, r + 0.030)); }, lerp3(kn, an, 0.6), 80, 0.055, 0.016, 90 + s, n, 26, 10);
  }
  m.at('chest');
}

/** Cloth hung from the shoulders down the back, folded, with a trim along the hem. */
/** The upper edge of each sole goes up and in under the shoe, so no grass shows between the two. */
function closeSoles(f: Fig): void {
  for (const part of f.parts.values()) {
    if ((part.mat as string) !== 'leatherDark') continue;
    const p = part.geo.pos, k = p.length / 3; let x = 0, z = 0; for (let i = 0; i < p.length; i += 3) { x += p[i]! / k; z += p[i + 2]! / k; }
    for (let i = 0; i < p.length; i += 3) if (p[i + 1]! > 0.012) { p[i] = mix(p[i]!, x, 0.10); p[i + 1] = 0.034; p[i + 2] = mix(p[i + 2]!, z, 0.06); }
  }
}

/** `coat`: he wears a coat of plates under it, which stands off the body and swings with his thighs. */
function cloak(m: Fig, b: Body, yLow: number, seated: boolean, n: N, coat: boolean): void {
  m.at('cloak');
  const fold = foldField({ n: 9, amp: 1, seed: 31, sharp: 0.7 }), A0 = -0.12, A1 = -Math.PI + 0.12, yTop = 1.475;
  const at = (u: number, v: number, off: number): V3 => {
    const a = mix(A0, A1, u), y = mix(yTop, yLow, v), q = b.torso(a, Math.max(0.95, y), 0), over = smooth(0, 0.14, v), f = fold(a * 1.6, v);
    const flow = seated ? 0.42 * v * v : 0.10 * v * v, r = 0.055 + (0.03 * v + 0.004) * f, room = coat ? 0.022 * over + (seated ? 0 : 0.060 * smooth(0.40, 0.74, v)) : 0, d = norm([q[0], 0, q[2]]);
    const wide = 1 + 0.18 * over * (1 - v * 0.4);
    return add([q[0] * wide, y, q[2]], add(mul(d, r + off), [0, 0, -flow - room]));
  };
  for (const [slot, off, flip] of [['cloak', 0, false], ['cloak', -0.006, true]] as const) surface(m.p(slot), n(64), n(30), (u, v) => at(u, v, off), { size: [1.4, 1.1], inside: flip ? [0, 1.1, -1.5] : [0, 1.1, 0.05], col: (u, v) => (0.72 + 0.28 * smooth(-0.8, 0.7, fold(mix(A0, A1, u) * 1.6, v))) });
  tube(m.p('trim'), t => at(t, 0.985, 0.0), (_t, a) => 1 / Math.hypot(Math.cos(a) / 0.03, Math.sin(a) / 0.007), n(8), n(64), [0, 0, -1]);
  m.at('chest');
  for (const s of [1, -1]) blob(m.p('gold'), 0.024, 0.024, 0.012, translate(s * 0.155, 1.455, 0.075), n(12), n(7));
}

function shield(m: Fig, o: ManOpts, b: Body, n: N): void {
  const g = (slot: string) => m.p(slot), roof = o.stance === 'roof', seated = o.stance === 'ride' || o.stance === 'rideLance';
  const wide = SHIELDS[o.shield as keyof typeof SHIELDS];
  if (wide) {
    const Z = seated ? norm([-1, 0.05, 0.22]) : norm([wide.w > 0.9 ? -0.10 : -0.18, 0.03, 1]), X = norm(cross([0, 1, 0], Z)), Y = cross(Z, X), c = seated ? [-0.42, 1.22, 0.06] as V3 : add(b.grip(-1).C, add(wide.at, mul(Z, -0.012)));
    wideShield(m, wide, X, Y, Z, c, n); return;
  }
  const kind = o.shield!, W = kind === 'tall' ? 0.66 : kind === 'oval' ? 0.60 : kind === 'round' ? 0.80 : 0.50, Hh = kind === 'tall' ? 1.10 : kind === 'oval' ? 1.14 : W;
  const C = b.grip(-1).C;
  // shield frame: X across, Y up, Z out of the face
  const Z = roof ? norm([0, 1, 0.10]) : seated ? norm([-1, 0.05, 0.22]) : norm([-0.18, 0.03, 1]), Y0: V3 = roof ? [0, 0, -1] : [0, 1, 0];
  const X = norm(cross(Y0, Z)), Y = cross(Z, X);
  const Sc = roof ? [0, 2.02, 0.10] as V3 : seated ? [-0.42, 1.22, 0.06] as V3 : add(C, add(mul(Z, kind === 'tall' ? 0.035 : -0.012), [kind === 'small' ? -0.06 : -0.02, kind === 'tall' ? -0.10 : kind === 'oval' ? -0.06 : 0, 0]));
  const hw = W / 2, hh = Hh / 2, pw = kind === 'tall' ? 7 : 2, R = 0.52;
  const bound = (ph: number) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(ph)) / hw, pw) + Math.pow(Math.abs(Math.sin(ph)) / hh, pw), 1 / pw);
  const at = (x: number, y: number, z: number): V3 => {
    if (kind === 'tall') { const th = x / R; return add(add(add(Sc, mul(X, R * Math.sin(th))), mul(Y, y)), mul(Z, R * Math.cos(th) - R + z)); }
    return add(add(add(Sc, mul(X, x)), mul(Y, y)), mul(Z, z + 0.055 * (1 - (x / hw) ** 2 - (y / hh) ** 2)));
  };
  const polar = (u: number, v: number, z: number) => { const ph = u * TAU, rr = v * bound(ph); return at(Math.cos(ph) * rr, Math.sin(ph) * rr, z); };
  surface(g(kind === 'tall' ? 'shieldRiver' : kind === 'oval' ? 'shieldClans' : 'shieldRound'), 168, 64, (u, v) => polar(u, v, 0), { closedU: true, inside: sub(Sc, Z), uvFn: (u, v) => { const ph = u * TAU, rr = v * bound(ph); return [0.5 + (Math.cos(ph) * rr) / W, 0.5 + (Math.sin(ph) * rr) / Hh]; } });
  surface(g('shieldBack'), n(48), n(6), (u, v) => polar(u, v, -0.018), { closedU: true, inside: add(Sc, Z), size: [2, 0.6] });
  tube(g(kind === 'tall' ? 'bronze' : 'leatherDark'), t => polar(t, 1, -0.008), () => 0.0125, n(6), n(90), Z);
  lathe(g(kind === 'oval' ? 'iron' : 'bronze'), v => [knots([0, 0.12, 0.25, 0.5, 0.8, 1], [0.113, 0.104, 0.088, 0.080, 0.052, 0.0])(v) * (kind === 'small' ? 0.7 : 1), knots([0, 0.12, 0.25, 0.5, 0.8, 1], [0, 0.004, 0.010, 0.032, 0.056, 0.062])(v)], n(26), n(12), basis(X, Z, mul(Y, -1), at(0, 0, 0.002)));
  if (kind === 'tall' || kind === 'oval') for (const s of [1, -1]) tube(g(kind === 'tall' ? 'bronze' : 'shaft'), t => at(0, s * mix(0.10, hh - 0.05, t), 0.003), t => 0.012 * (1 - 0.4 * t) * capped(t, 0.02, 0.05), n(6), n(14), X);
}

/** An arrow in the right hand. */
function arrow(m: Fig, C: V3, d: V3, n: N, f: number): void {
  const s = (k: number): V3 => add(C, mul(d, k));
  tube(m.p('shaft'), t => s(mix(-0.12, 0.6, t)), () => 0.0056 * f, n(5), n(4)); tube(m.p('steel'), t => s(mix(0.585, 0.665, t)), t => (0.013 * (1 - t) + 0.0005) * f, 3, n(4)); tube(m.p('fletch'), t => s(mix(-0.12, 0.02, t)), () => 0.015 * f, 3, n(3));
}
function weapon(m: Fig, o: ManOpts, b: Body, n: N, lod = 0): void {
  const g = (slot: string) => m.p(slot), { C, g: ax0, e2 } = b.grip(1), w = o.weapon!;
  /** A shaft along the grip from s0 to s1 with a leaf point of length p. */
  const shaft = (c: V3, d: V3, s0: number, s1: number, r: number, p: number, pw: number): void => {
    const at = (s: number) => add(c, mul(d, s)), x = norm(cross(d, Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]));
    tube(g('shaft'), t => at(mix(s0, s1, t)), () => r, n(7), n(10), x);
    tube(g('steel'), t => at(mix(s1 - 0.06, s1 + p, t)), (t, a) => { const k = t < 0.25 ? r * 1.25 : pw * Math.pow(Math.max(0, 1 - (t - 0.25) / 0.75), 0.8) * smooth(0.2, 0.42, t) + r * 0.5 * (1 - t); return k / Math.hypot(Math.sin(a), Math.cos(a) * mix(1, 3.2, smooth(0.25, 0.4, t))); }, n(8), n(14), x);
    tube(g('iron'), t => at(mix(s0 - 0.07, s0 + 0.03, t)), t => r * 1.2 * capped(t, 0.6, 0.001), n(7), n(4), x);
  };
  if (w === 'spear') shaft(C, ax0, -1.02, 1.28, 0.0135, 0.27, 0.034);
  if (w === 'pike') { shaft(C, ax0, -0.98, 1.62, 0.0155, 0.32, 0.040); tube(g('trim'), t => add(C, mul(ax0, mix(1.46, 1.55, t))), () => 0.021, n(7), n(4)); tube(g('bronze'), t => add(C, mul(ax0, mix(-1.10, -0.88, t))), t => 0.020 * capped(t, 0.7, 0.02), n(7), n(8)); }
  if (w === 'longLance') { shaft(C, ax0, -0.95, 2.42, 0.0165, 0.30, 0.036); tube(g('trim'), t => add(C, mul(ax0, mix(2.22, 2.33, t))), () => 0.023, n(7), n(4)); }
  if (w === 'beakClub') beakClub(m, C, ax0, n, lod);
  if (w === 'axe') longAxe(m, C, ax0, n);
  if (w === 'chopper') curvedSword(m, C, ax0, n, 0.62, 0.075);
  if (w === 'shortSword') curvedSword(m, C, ax0, n, 0.58, 0.046);
  if (o.pennon) pennon(m, C, ax0, 1.62, n);
  if (w === 'lance') shaft(C, ax0, -1.0, 1.75, 0.0145, 0.26, 0.030);
  if (w === 'javelins') { m.at('prop1'); shaft(C, ax0, -0.62, 0.72, 0.010, 0.17, 0.020); m.at('handL'); if (o.shield) for (const k of [0, 1]) shaft(add(b.grip(-1).C, [0.03 + 0.04 * k, 0, -0.05]), norm([0.10 + 0.06 * k, 1, 0.12]), -0.55, 0.68, 0.0095, 0.17, 0.019); }
  if (w === 'javelin') { m.at('prop1'); // the Legion's heavy javelin: a wooden shaft, a pyramid block and a long iron shank
    const at = (s: number) => add(C, mul(ax0, s)), roof = o.stance === 'roof', s0 = roof ? -0.55 : -1.02;
    tube(g('iron'), t => at(mix(s0 - 0.08, s0 + 0.01, t)), t => 0.017 * capped(t, 0.6, 0.001), n(7), n(4));
    tube(g('shaft'), t => at(mix(s0, 0.34, t)), () => 0.0150, n(7), n(8));
    tube(g('shaft'), t => at(mix(0.32, 0.44, t)), () => 0.0225, n(5), n(3));
    tube(g('iron'), t => at(mix(0.42, 1.00, t)), () => 0.0078, n(6), n(5));
    tube(g('steel'), t => at(mix(0.98, 1.08, t)), t => 0.0165 * Math.pow(1 - t, 0.9) + 0.0005, n(5), n(5));
  }
  if (w === 'sword') {
    const wd = norm(sub(e2, mul(ax0, dot(e2, ax0)))), L = o.torc ? 0.80 : 0.56, at = (s: number) => add(C, mul(ax0, s)), W = curve([0.027, 0.026, 0.025, 0.022, 0.0]);
    tube(g('steel'), t => at(mix(0.06, 0.06 + L, t)), (t, a) => 1 / Math.hypot(Math.sin(a) / (W(t) + 5e-4), Math.cos(a) / 0.0046), n(10), n(22), wd);
    tube(g('leatherDark'), t => at(mix(-0.06, 0.06, t)), () => 0.0155, n(8), n(6));
    tube(g('bronze'), t => add(at(0.062), mul(wd, mix(-0.048, 0.048, t))), t => 0.0125 * capped(t, 0.1, 0.1), n(7), n(8), ax0);
    blob(g('bronze'), 0.024, 0.024, 0.018, translate(...at(-0.075)), n(12), n(8));
  }
  if (w === 'hornBow') { hornBow(m, b.grip(-1).C, n, lod); arrow(m.at('prop2'), C, ax0, n, lod === 2 ? 1.8 : 1); }
  if (w === 'bow') {
    m.at('handL');
    const L = b.grip(-1), at = (t: number): V3 => { const k = 2 * t - 1; return add(add(L.C, mul(L.g, k * 0.78)), [0, 0, 0.06 - 0.30 * k * k + 0.09 * k ** 6]); };
    tube(g('shaft'), at, t => mix(0.017, 0.008, Math.abs(2 * t - 1)) * capped(t, 0.01, 0.01), n(8), n(40));
    // the string in two halves, so the draw can pull its middle back (part prop1); its ends ride on the bow
    m.at('prop1'); for (const [p, q] of [[0.015, 0.5], [0.5, 0.985]] as const) tube(g('bone'), t => lerp3(at(p), at(q), t), () => 0.0035, n(4), 2);
    m.at('prop2');
    const d = ax0, s = (k: number) => add(C, mul(d, k)); // an arrow in the right hand
    tube(g('shaft'), t => s(mix(-0.12, 0.6, t)), () => 0.0052, n(5), n(6)); tube(g('steel'), t => s(mix(0.59, 0.65, t)), t => 0.011 * (1 - t) + 0.0005, n(5), n(4)); tube(g('fletch'), t => s(mix(-0.12, 0.0, t)), () => 0.013, n(3), n(3));
  }
}

/** Limb sleeve with radius r(t, direction, angle): trousers and seated tunic skirts. */
function limbW(m: Fig, slot: string, a: V3, b: V3, r: (t: number, d: V3, ang: number) => number, nu: number, nv: number): void {
  const T = norm(sub(b, a)); let N = sub([0, 0, 1], mul(T, T[2])); if (Math.hypot(...N) < 1e-3) N = [0, 1, 0]; N = norm(N); const B = cross(T, N);
  surface(m.p(slot), m.n(nu, 6), m.n(nv, 4), (u, t) => { const ang = u * TAU, d = add(mul(B, Math.cos(ang)), mul(N, Math.sin(ang))); return add(lerp3(a, b, t), mul(d, r(t, d, ang))); }, { closedU: true, size: [0.4, 0.45] });
}
