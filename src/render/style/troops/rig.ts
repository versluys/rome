// The skeleton of the troop figures (#207). Owned by the Art agent. Headless: no Babylon here.
// Each figure is modelled standing still in its rest pose. rigOf() gives the joints of that pose, and
// weigh() says which bones move a point of the model and by how much. motion.ts poses the bones.
import { Body } from '../hero/body';
import { HORN, HORN_OUT } from './elite';
import type { Part } from './fig';
import { POSES } from './men';
import { troop } from './roster';
import type { FigureId } from './roster';
import { add, clamp, dot, mul, smooth, sub } from './shapes';
import type { V3 } from './shapes';

/** Bone numbers. A man has 17, a rider's figure adds the horse's 17. */
export const B = {
  pelvis: 0, chest: 1, head: 2, armR: 3, foreR: 4, handR: 5, armL: 6, foreL: 7, handL: 8,
  thighR: 9, shinR: 10, footR: 11, thighL: 12, shinL: 13, footL: 14,
  /** A cloak; on men without one, a second prop (the Legionary's sword, the archer's arrow). */ prop2: 15,
  /** A prop that can leave the hand: the javelin, or the middle of the bow string. */ prop1: 16,
  hBody: 17, hNeck: 18, hHead: 19, tail1: 20, tail2: 21, /** Then upper, lower and hoof for each leg: fore right, fore left, hind right, hind left. */ hLegs: 22,
} as const;
/** The machine of a Long Bolt, on the bones a rider has for his horse: its frame is on prop1 and its string on prop2. */
export const MACHINE = { bolt: 17, sword: 18, post: 19, crank: 20 } as const;
/** The sword of a rider who has both hands full with his bow. */
export const RIDER_SWORD = 34;
export const MAN_BONES = 17, CREW_BONES = 21, BOWMAN_BONES = 35, RIDER_BONES = 34;
/** Bones that follow an action (a strike, a throw) while the legs keep walking. */
export const isUpper = (b: number): boolean => (b >= 1 && b <= 8) || b === 15 || b === 16;

export interface Limb { readonly a: V3; readonly b: V3; readonly c: V3 }
export interface HandRest { readonly c: V3; readonly g: V3; readonly e: V3; readonly wrist: V3 }
export interface Rig {
  readonly id: FigureId; readonly bones: number;
  readonly pelvis: V3; readonly waist: V3; readonly neck: V3;
  readonly armR: Limb; readonly armL: Limb; readonly legR: Limb; readonly legL: Limb;
  readonly handR: HandRest; readonly handL: HandRest;
  readonly cloak: boolean; readonly weapon: string; readonly stance: string;
  /** Middle of the bow string at rest. */ readonly nock: V3;
  /** Horse joints: scale, then top, middle joint and fetlock per leg. */ readonly horse: { readonly k: number; readonly legs: readonly Limb[] } | null;
}

export function rigOf(id: FigureId): Rig {
  const t = troop(id), P = POSES[t.man.stance], b = new Body(P), k = t.horse ? (t.horse.pony ? 0.93 : 1) : 1;
  const off: V3 = t.horse ? [0, 1.44 * k - 0.86, -0.06] : [0, 0, 0], o = (p: V3): V3 => add(p, off);
  const hand = (s: 1 | -1): HandRest => { const G = b.grip(s); return { c: o(G.C), g: G.g, e: G.e2, wrist: o((s > 0 ? P.handR : P.handL).wrist) }; };
  const L = b.grip(-1), horse = t.horse ? { k, legs: [1, -1, 1, -1].map((s, i): Limb => {
    const f = s * 0.06, h = -s * 0.07, q = (x: number, y: number, z: number): V3 => [x * k, y * k, z * k];
    return i < 2 ? { a: q(s * 0.15, 1.12, 0.46), b: q(s * 0.155, 0.50, 0.50 + f), c: q(s * 0.155, 0.16, 0.47 + f) } : { a: q(s * 0.13, 1.18, -0.55), b: q(s * 0.155, 0.56, -0.74 + h), c: q(s * 0.155, 0.17, -0.68 + h) };
  }) } : null;
  return {
    id, bones: t.horse ? (t.man.stance === 'rideBow' ? BOWMAN_BONES : RIDER_BONES) : t.man.stance === 'bolt' ? CREW_BONES : MAN_BONES, pelvis: o([0, 0.94, 0]), waist: o([0, 1.05, -0.01]), neck: o([0, 1.48, -0.02]),
    armR: { a: o(P.shoulderR), b: o(P.elbowR), c: o(P.handR.wrist) }, armL: { a: o(P.shoulderL), b: o(P.elbowL), c: o(P.handL.wrist) },
    legR: { a: o(P.hipR), b: o(P.kneeR), c: o(P.ankleR) }, legL: { a: o(P.hipL), b: o(P.kneeL), c: o(P.ankleL) },
    handR: hand(1), handL: hand(-1), cloak: !!t.man.cloak, weapon: t.man.weapon ?? '', stance: t.man.stance,
    nock: t.man.stance === 'rideBow' ? o(add(L.C, mul(HORN_OUT, -HORN.brace))) : o(add(L.C, [0, 0, 0.06 - 0.30 * 0.97 ** 2 + 0.09 * 0.97 ** 6])), horse,
  };
}

/** The same for the tips of a horn bow; and how far along it a point is, 0 at the grip, 1 at a tip. */
const HORN_GIVE = 0.17, along = (R: Rig, p: V3): number => Math.min(1, Math.abs(dot(sub(p, R.handL.c), R.handL.g)) / HORN.half);
/** How far the tips of the bow arms come back, as a share of the way of the string. */
const ARM_GIVE = 0.42;
/** Up to three bones and their weights, summing to 1. */
export type Weights = readonly (readonly [number, number])[];
const two = (a: number, b: number, k: number): Weights => (k <= 0.004 ? [[a, 1]] : k >= 0.996 ? [[b, 1]] : [[a, 1 - k], [b, k]]);
/** Signed distance past a joint, along the average direction of the two bones that meet there. */
const past = (p: V3, a: V3, j: V3, c: V3): number => {
  const u = sub(j, a), v = sub(c, j), n = (w: V3) => Math.hypot(...w) || 1, d: V3 = [u[0] / n(u) + v[0] / n(v), u[1] / n(u) + v[1] / n(v), u[2] / n(u) + v[2] / n(v)];
  return dot(sub(p, j), d) / n(d);
};
const limb = (p: V3, l: Limb, root: number, b0: number, r0: number, r1: number, r2: number): Weights => {
  const e2 = past(p, l.b, l.c, add(l.c, sub(l.c, l.b))), e1 = past(p, l.a, l.b, l.c), u = sub(l.b, l.a), e0 = dot(sub(p, l.a), u) / Math.hypot(...u);
  if (e2 > -r2) return two(b0 + 1, b0 + 2, smooth(-r2, r2 * 0.4, e2));
  if (e1 > -r1) return two(b0, b0 + 1, smooth(-r1, r1, e1));
  return two(root, b0, smooth(-r0, r0, e0));
};

/** Which bones move point p of a body part. */
export function weigh(R: Rig, part: Part, p: V3): Weights {
  const y = p[1] - R.pelvis[1] + 0.94, x = p[0];
  switch (part) {
    case 'pelvis': return [[B.pelvis, 1]];
    case 'chest': return [[B.chest, 1]];
    case 'torso': return two(B.pelvis, B.chest, smooth(0.97, 1.16, y));
    case 'neck': return two(B.chest, B.head, smooth(1.45, 1.57, y));
    case 'head': return [[B.head, 1]];
    case 'handR': return [[B.handR, 1]];
    case 'handL': return [[B.handL, 1]];
    case 'armR': return limb(p, R.armR, B.chest, B.armR, 0.055, 0.045, 0.035);
    case 'armL': return limb(p, R.armL, B.chest, B.armL, 0.055, 0.045, 0.035);
    case 'legR': return limb(p, R.legR, B.pelvis, B.thighR, 0.07, 0.06, 0.03);
    case 'legL': return limb(p, R.legL, B.pelvis, B.thighL, 0.07, 0.06, 0.03);
    case 'footR': return two(B.footR, B.shinR, smooth(0.0, 0.05, p[1] - R.legR.c[1]));
    case 'footL': return two(B.footL, B.shinL, smooth(0.0, 0.05, p[1] - R.legL.c[1]));
    case 'skirt': { // hangs from the hips; lower down each side goes with its own thigh
      const k = 0.96 * smooth(0.98, 0.78, y), r = smooth(-0.07, 0.07, x), a = k * r, c = k * (1 - r);
      if (y < 0.54) { // a long robe reaches below the knee, and there it goes partly with the shin
        const s = 0.75 * smooth(0.54, 0.38, y), w = [[B.thighR, r * (1 - s)], [B.shinR, r * s], [B.thighL, (1 - r) * (1 - s)], [B.shinL, (1 - r) * s]].sort((p, q) => q[1]! - p[1]!).slice(0, 3), sum = w.reduce((t, e) => t + e[1]!, 0);
        return w.map(e => [e[0]!, e[1]! / sum]).filter(e => e[1]! > 0.004) as unknown as Weights;
      }
      return [[B.pelvis, 1 - k], [B.thighR, a], [B.thighL, c]].filter(w => w[1]! > 0.004) as unknown as Weights;
    }
    case 'bell': { const k = 0.55 * smooth(0.98, 0.60, y), r = smooth(-0.30, 0.30, x); return [[B.pelvis, 1 - k], [B.thighR, k * r], [B.thighL, k * (1 - r)]].filter(w => w[1]! > 0.004) as unknown as Weights; }
    case 'pelt': { const k = 0.6 * smooth(0.17, 0.34, Math.abs(x)); return two(B.chest, x > 0 ? B.armR : B.armL, k); } // lies on the shoulders and gives a little with the arms
    case 'cloak': return two(B.chest, B.prop2, smooth(1.36, 0.95, y));
    case 'prop1': return R.weapon === 'bow' ? two(B.handL, B.prop1, clamp(1 - Math.abs(p[1] - R.nock[1]) / 0.72, 0, 1)) : [[B.prop1, 1]];
    case 'prop2': return [[B.prop2, 1]];
    // the machine: the arms bend by following the string a part of the way, more toward their tips
    case 'mFrame': return [[B.prop1, 1]];
    case 'mArms': return two(B.prop1, B.prop2, ARM_GIVE * clamp((Math.abs(x) - 0.17) / 0.70));
    case 'mString': return two(B.prop1, B.prop2, ARM_GIVE + (1 - ARM_GIVE) * (1 - clamp(Math.abs(x) / 0.87)));
    case 'mBolt': return [[MACHINE.bolt, 1]];
    case 'mPost': return [[MACHINE.post, 1]];
    case 'mCrank': return [[MACHINE.crank, 1]];
    case 'mSword': return [[R.horse ? RIDER_SWORD : MACHINE.sword, 1]];
    case 'hornBow': return two(B.handL, B.prop1, HORN_GIVE * smooth(0.30, 1, along(R, p)));
    case 'hornString': return two(B.handL, B.prop1, HORN_GIVE + (1 - HORN_GIVE) * clamp(1 - along(R, p) / 0.93));
    default: break;
  }
  const h = R.horse!, k = h.k, hy = p[1] / k, hz = p[2] / k;
  if (part === 'hBody') return [[B.hBody, 1]];
  if (part === 'hHead') return [[B.hHead, 1]];
  if (part === 'hNeck') { const s = ((hy - 1.16) * 0.64 + (hz - 0.44) * 0.56) / 0.7234; return s > 0.7 ? two(B.hNeck, B.hHead, smooth(0.78, 0.95, s)) : two(B.hBody, B.hNeck, smooth(0.05, 0.42, s)); }
  if (part === 'hReins') return hz > 1.0 ? two(B.hNeck, B.hHead, smooth(1.0, 1.25, hz)) : two(B.hBody, B.hNeck, smooth(0.35, 0.95, hz));
  if (part === 'hHair') { // held fast where it grows out of the rump, free from there on
    const d = Math.hypot(hy - 1.33, hz + 0.72); return hy > 1.12 ? two(B.tail1, B.hBody, hz > -0.73 ? 1 : 1 - smooth(0.02, 0.17, d)) : two(B.tail1, B.tail2, smooth(1.12, 0.72, hy)); }
  if (part === 'hTail') return hy > 1.12 ? two(B.tail1, B.hBody, smooth(1.22, 1.34, hy)) : two(B.tail1, B.tail2, smooth(1.12, 0.80, hy));
  const i = Number(part.slice(4)), l = h.legs[i]!, b0 = B.hLegs + i * 3, up = i < 2 ? [0.86, 1.06] : [0.90, 1.14];
  if (hy < 0.24) return two(b0 + 1, b0 + 2, smooth(l.c[1] / k + 0.03, l.c[1] / k - 0.05, hy));
  if (hy < l.b[1] / k + 0.09) return two(b0, b0 + 1, smooth(l.b[1] / k + 0.06, l.b[1] / k - 0.06, hy));
  return two(b0, B.hBody, smooth(up[0]!, up[1]!, hy));
}
