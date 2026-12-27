// How the troops move (#207). Owned by the Art agent. Headless: no Babylon here.
// Every motion is worked out in code from joint targets: where the feet, hands, hips and chest go.
// Inverse kinematics (solving an elbow or a knee from the two ends of the limb) does the rest, so a
// planted foot stays planted. motionTable() writes every frame of every motion once, at load, as
// bone matrices; the graphics chip then poses each man from two rows of that table (load.ts).
import { HORN, MACHINE_AT } from './elite';
import { B, MACHINE, MAN_BONES, RIDER_SWORD, rigOf } from './rig';
import type { Limb, Rig } from './rig';
import type { FigureId } from './roster';
import { add, apply, basis, chain, clamp, cross, dot, lerp3, mix, mul, norm, rotX, rotY, rotZ, smooth, sub, TAU, translate } from './shapes';
import type { V3, Xf } from './shapes';

const ID: Xf = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const D = Math.PI / 180;
/** Inverse of a rotation plus translation. */
const inv = (m: Xf): Xf => { const r: Xf = [m[0]!, m[4]!, m[8]!, 0, m[1]!, m[5]!, m[9]!, 0, m[2]!, m[6]!, m[10]!, 0], t = apply(r, [m[3]!, m[7]!, m[11]!]); r[3] = -t[0]; r[7] = -t[1]; r[11] = -t[2]; return r; };
/** The rotation of m alone. */
const spin = (m: Xf): Xf => m.map((x, i) => (i % 4 === 3 ? 0 : x));
const dir = (m: Xf, v: V3): V3 => apply(spin(m), v);
/** Turn by pitch (+ leans forward), yaw (+ turns to his right) and roll (+ leans to his left), in degrees. */
const euler = (r: V3): Xf => chain(rotZ(r[2] * D), rotX(r[0] * D), rotY(r[1] * D));
const about = (p: V3, r: Xf, off: V3 = [0, 0, 0]): Xf => chain(translate(-p[0], -p[1], -p[2]), r, translate(p[0] + off[0], p[1] + off[1], p[2] + off[2]));
/** Frame at o with its y axis along d and its x axis as near n as it can be. */
const frame = (o: V3, d: V3, n: V3): Xf => { const y = norm(d); let x = sub(n, mul(y, dot(n, y))); if (Math.hypot(...x) < 1e-4) x = Math.abs(y[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1]; x = norm(sub(x, mul(y, dot(x, y)))); return basis(x, y, cross(x, y), o); };
const carry = (rest: Xf, now: Xf): Xf => chain(inv(rest), now);
const len = (a: V3, b: V3): number => Math.hypot(...sub(a, b));

/** Value at t along keys [time, value], eased in and out of each key. */
export function keys<T extends number | V3>(t: number, ...k: readonly (readonly [number, T])[]): T {
  if (t <= k[0]![0]) return k[0]![1];
  for (let i = 1; i < k.length; i++) if (t <= k[i]![0]) { const [t0, a] = k[i - 1]!, [t1, b] = k[i]!, s = smooth(t0, t1, t); return (typeof a === 'number' ? mix(a, b as number, s) : lerp3(a, b as V3, s)) as T; }
  return k[k.length - 1]![1];
}

interface HandPose { /** Grip, in the chest's rest space unless `world`. */ readonly c: V3; /** Turn from the rest grip, degrees; or `aim`, the direction the thing held points. */ readonly rot?: V3; readonly aim?: V3; /** With `aim`: the way the blade or the beak faces. */ readonly edge?: V3; readonly world?: boolean; readonly pole?: V3 }
interface FootPose { /** Ankle, in the ground's space. */ readonly p: V3; /** + points the toes down. */ readonly pitch?: number; readonly yaw?: number; /** The foot hangs from the shin. */ readonly loose?: boolean; /** Way the knee points. */ readonly knee?: V3 }
interface Pose {
  /** Carries the whole man: the horse's back for a rider. */ readonly root?: Xf;
  readonly pel?: V3; readonly pelR?: V3; readonly chR?: V3; readonly hdR?: V3;
  readonly hR?: HandPose; readonly hL?: HandPose; readonly fR?: FootPose; readonly fL?: FootPose;
  /** Swing of the cloak, degrees, + away from the back. */ readonly cloak?: number;
  /** Both fists are on the one shaft: the left goes where the right takes it, this many metres nearer the head of it. */ readonly both?: number;
  /** Which props show. */ readonly p1?: boolean; readonly p2?: boolean;
  /** Middle of the bow string and the way the arrow points, in the world; the arrow's tail sits on the string. */ readonly nock?: V3; readonly arrow?: V3;
  /** The sword of a horse archer is out. */ readonly sword?: boolean;
  /** The bolt shooter of a Long Bolt. */ readonly mach?: Machine;
}
/** Where a man's machine is and what it does. A place is a turn in degrees and where its pivot is; `slung` places go with his chest. */
interface MachinePlace { readonly at: V3; readonly turn: V3; readonly slung?: boolean }
interface Machine { readonly frame: MachinePlace; readonly post: MachinePlace; /** Metres the string is drawn. */ readonly draw: number; /** Degrees the windlass has turned. */ readonly crank?: number; /** The bolt: on the string, gone, or in the world. */ readonly bolt: boolean | MachinePlace; readonly sword?: boolean }

/** Two-bone limb: place its joints so the end reaches `end`, bending toward `pole`. Returns the end it could reach. */
function reach(out: Float32Array, o: number, l: Limb, b0: number, a: V3, end: V3, pole: V3): { end: V3; low: Xf } {
  const L1 = len(l.a, l.b), L2 = len(l.b, l.c); let v = sub(end, a); const d0 = Math.hypot(...v) || 1e-4, d = clamp(d0, Math.abs(L1 - L2) + 0.02, (L1 + L2) * 0.998); v = mul(v, 1 / d0);
  const e = add(a, mul(v, d)), x = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
  let q = sub(pole, mul(v, dot(pole, v))); q = Math.hypot(...q) < 1e-4 ? [0, 0, 1] : norm(q);
  const m = add(add(a, mul(v, x)), mul(q, h));
  // the bend plane at rest and now; a limb that is nearly straight at rest uses the way it would bend
  const rv = norm(sub(l.c, l.a)); let rq = sub(sub(l.b, l.a), mul(rv, dot(sub(l.b, l.a), rv))); rq = Math.hypot(...rq) < 0.012 ? sub([0, 0, 1], mul(rv, rv[2])) : rq; rq = norm(rq);
  const n0 = cross(rv, rq), n1 = cross(v, q);
  put(out, o, b0, carry(frame(l.a, sub(l.b, l.a), n0), frame(a, sub(m, a), n1)));
  const low = carry(frame(l.b, sub(l.c, l.b), n0), frame(m, sub(e, m), n1)); put(out, o, b0 + 1, low);
  return { end: e, low };
}
function put(out: Float32Array, o: number, b: number, m: Xf): void { for (let i = 0; i < 12; i++) out[o + b * 12 + i] = m[i]!; }
const gone = (at: V3): Xf => [0, 0, 0, at[0], 0, 0, 0, at[1], 0, 0, 0, at[2]];

/** Solve one frame of a man into row o of the table. */
function solve(R: Rig, out: Float32Array, o: number, q: Pose): void {
  const root = q.root ?? ID, pel = chain(about(R.pelvis, euler(q.pelR ?? [0, 0, 0]), q.pel), root), ch = chain(about(R.waist, euler(q.chR ?? [0, 0, 0])), pel);
  put(out, o, B.pelvis, pel); put(out, o, B.chest, ch); put(out, o, B.head, chain(about(R.neck, euler(q.hdR ?? [0, 0, 0])), ch));
  const grips: Xf[] = [];
  for (const s of [1, -1] as const) {
    const h = s > 0 ? R.handR : R.handL, l = s > 0 ? R.armR : R.armL, p = (s > 0 ? q.hR : q.hL) ?? { c: h.c }, sp = p.world ? ID : ch;
    let c = apply(sp, p.c), rot: Xf;
    if (s < 0 && q.both !== undefined) { // the club and both fists move as one piece
      const m = chain(translate(...mul(R.handR.g, q.both)), grips[0]!), w = apply(m, h.wrist), got = reach(out, o, l, B.armL, apply(ch, l.a), w, p.pole ? dir(ch, p.pole) : dir(ch, [-0.7, -0.75, -0.25]));
      put(out, o, B.handL, chain(m, translate(...sub(got.end, w)))); grips.push(m); continue;
    }
    if (p.aim) { // point the grip along aim, the hand turned as little as it can be
      const g = norm(dir(sp, p.aim)); rot = p.edge ? carry(frame([0, 0, 0], h.g, [0, 0, 1]), frame([0, 0, 0], g, dir(sp, p.edge))) : carry(frame([0, 0, 0], h.g, h.e), frame([0, 0, 0], g, dir(sp, h.e)));
    } else rot = chain(about([0, 0, 0], euler(p.rot ?? [0, 0, 0])), spin(sp));
    const w = add(c, dir(rot, sub(h.wrist, h.c))), sho = apply(ch, l.a), pole = p.pole ? dir(ch, p.pole) : dir(ch, [s * 0.55, -0.8, -0.45]);
    const got = reach(out, o, l, s > 0 ? B.armR : B.armL, sho, w, pole); c = add(c, sub(got.end, w));
    const m = chain(translate(-h.c[0], -h.c[1], -h.c[2]), rot, translate(c[0], c[1], c[2])); put(out, o, s > 0 ? B.handR : B.handL, m); grips.push(m);
  }
  for (const s of [1, -1] as const) {
    const l = s > 0 ? R.legR : R.legL, f = (s > 0 ? q.fR : q.fL) ?? { p: l.c }, k = f.knee ?? add([s * 0.12, 0, 1], [0, 0, 0]);
    const got = reach(out, o, l, s > 0 ? B.thighR : B.thighL, apply(pel, l.a), apply(root, f.p), dir(f.knee ? ID : root, k));
    const e = got.end, r = f.loose ? got.low : chain(euler([f.pitch ?? 0, f.yaw ?? 0, 0]), spin(root));
    put(out, o, s > 0 ? B.footR : B.footL, chain(translate(-l.c[0], -l.c[1], -l.c[2]), spin(r), translate(...e)));
  }
  const [gR, gL] = grips as [Xf, Xf];
  if (R.stance === 'bolt') {
    const k = q.mach ?? SLUNG, set = (p: MachinePlace, pivot: V3): Xf => chain(about(pivot, euler(p.turn), sub(p.at, pivot)), p.slung ? ch : ID), frame = set(k.frame, MACHINE_AT.pivot), pull = chain(translate(0, 0, -k.draw), frame), here = apply(gR, R.handR.c);
    put(out, o, B.prop1, frame); put(out, o, B.prop2, pull); put(out, o, MACHINE.post, set(k.post, POST_AT)); put(out, o, MACHINE.crank, chain(about(MACHINE_AT.axle, rotX((k.crank ?? 0) * D)), frame));
    put(out, o, MACHINE.bolt, k.bolt === true ? pull : k.bolt ? set(k.bolt, BOLT_AT) : gone(apply(frame, MACHINE_AT.pivot))); put(out, o, MACHINE.sword, k.sword ? gR : gone(here));
    return;
  }
  if (R.weapon === 'bow' || R.weapon === 'hornBow') {
    if (R.stance === 'rideBow') put(out, o, RIDER_SWORD, q.sword ? gR : gone(apply(gR, R.handR.c)));
    put(out, o, B.prop1, q.nock ? chain(translate(-R.nock[0], -R.nock[1], -R.nock[2]), translate(...q.nock)) : gL);
    const tail = add(R.handR.c, mul(R.handR.g, -0.12));
    put(out, o, B.prop2, q.p2 === false ? gone(apply(gR, R.handR.c)) : q.arrow && q.nock ? carry(frame(tail, R.handR.g, R.handR.e), frame(q.nock, q.arrow, [0, -1, 0])) : gR);
    return;
  }
  put(out, o, B.prop1, q.p1 === false ? gone(apply(gR, R.handR.c)) : gR);
  put(out, o, B.prop2, R.cloak ? chain(about(add(R.waist, [0, 0.25, -0.13]), rotX((q.cloak ?? 0) * D)), ch) : q.p2 ? gR : gone(apply(gR, R.handR.c)));
}

// ------------------------------------------------------------------ walking and running
/** Frames per stride, and the speeds (m/s) the strides are drawn at. */
export const STEPS = 32;
export const FOOT_SPEEDS = [0, 0.2, 0.45, 0.75, 1.1, 1.5, 1.9, 2.3, 2.8, 3.5, 4.3, 5.2, 6.4] as const;
export const HORSE_SPEEDS = [0, 0.4, 1, 1.8, 2.6, 3.4, 4.4, 5.6, 7, 8.5, 10.2, 12] as const;
const line = (x: number, ...p: readonly (readonly [number, number])[]): number => { if (x <= p[0]![0]) return p[0]![1]; for (let i = 1; i < p.length; i++) if (x <= p[i]![0]) return mix(p[i - 1]![1], p[i]![1], (x - p[i - 1]![0]) / (p[i]![0] - p[i - 1]![0])); return p[p.length - 1]![1]; };
/** Metres covered in one full stride (two steps). */
export const footStride = (v: number): number => line(v, [0, 0.5], [0.45, 0.75], [1.1, 1.25], [1.9, 1.52], [2.8, 2.0], [4.3, 2.9], [6.4, 4.0]);
export const horseStride = (v: number): number => line(v, [0, 0.7], [1, 1.35], [1.8, 1.75], [2.6, 2.05], [3.4, 2.4], [4.4, 2.8], [5.6, 3.3], [7, 4.1], [8.5, 5.1], [12, 6.6]);
/** Share of the stride each foot is on the ground. */
const footDuty = (v: number): number => line(v, [0, 0.64], [1.5, 0.60], [2.3, 0.50], [3.5, 0.37], [4.3, 0.32], [6.4, 0.26]);
const horseDuty = (v: number): number => line(v, [0, 0.64], [1.8, 0.60], [2.6, 0.46], [4.4, 0.38], [5.6, 0.32], [8.5, 0.23], [12, 0.19]);
const wrap = (x: number): number => x - Math.floor(x);

/** Where a hand holds its weapon while he marches; the rest pose is a fighting one for some stances. */
function carried(R: Rig, run: number): HandPose {
  const c = R.handR.c;
  if (R.stance === 'throw') return { c: [0.30, 1.13, 0.16], rot: [-76, 0, 0] };
  if (R.stance === 'axe') return { c: [mix(0.32, 0.30, run), mix(1.10, 1.16, run), 0.15], rot: [mix(-6, 16, run), 0, 0] }; // upright, the blade over his shoulder
  if (R.stance === 'sword') return { c: [mix(0.33, 0.31, run), mix(1.12, 1.16, run), 0.17], rot: [mix(12, 28, run), 0, 0] };
  if (R.weapon === 'spear' || R.weapon === 'pike' || R.weapon === 'javelin') return { c, rot: [22 * run, 0, 0] };
  return { c };
}

/** A weapon in the plane ahead of him, turned `deg` forward from upright, and `side` of it to his right. The blade faces the way it is swung. */
const swung = (deg: number, side = 0): { aim: V3; edge: V3 } => ({ aim: [side, Math.cos(deg * D), Math.sin(deg * D)], edge: [0, -Math.sin(deg * D), Math.cos(deg * D)] });

/** One frame of a man's stride at speed v; ph runs 0 to 1. At v = 0 he stands and breathes. */
function stride(R: Rig, v: number, ph: number): Pose {
  const p = strideOf(R, v, ph), go = smooth(0, 0.9, v), run = smooth(2.0, 4.0, v), s = Math.sin(ph * TAU), swing = Math.cos(ph * TAU);
  // the Sealed Man: one stiff block of iron that rocks from foot to foot and drops its weight on each step
  if (R.stance === 'pillar') {
    const drop = -0.022 * Math.abs(s) ** 3 * go, plod = (f: FootPose): FootPose => ({ ...f, p: [f.p[0] * 1.45, f.p[1], f.p[2]], pitch: (f.pitch ?? 0) * 0.45 });
    return { ...p, pel: [0.050 * s * go, p.pel![1] + drop, 0], pelR: [1.5 * go, -10 * swing * go, -4.2 * s * go], chR: [2 * go + 4 * run + 0.4 * s * (1 - go), 2 * swing * go, 1.2 * s * go], hdR: [0, 7 * swing * go, 2.4 * s * go],
      hR: { c: add(R.handR.c, [0, 0.012 * Math.abs(s) * go, -0.05 * swing * go]) }, hL: { c: add(R.handL.c, [0, 0.012 * Math.abs(s) * go, 0.05 * swing * go]) }, fR: plod(p.fR!), fL: plod(p.fL!) };
  }
  // the Mourned: bent low, the club across him at a walk and up over the shoulder at a run
  if (R.stance === 'maul') return { ...p, chR: [p.chR![0] + 9 * run + 4, p.chR![1] * 1.7, p.chR![2] * 1.6], hdR: [p.hdR![0] - 9 * run - 3, p.hdR![1] * 2, 5 * s * go], both: 0,
    hR: { c: add(lerp3(R.handR.c, [0.15, 1.33, 0.29], run), [0.012 * s * go, 0.02 * Math.cos(2 * ph * TAU) * go, -0.05 * swing * go * run]), aim: lerp3(R.handR.g, [0.52, 0.82, -0.52], run), edge: lerp3([0, 0, 1], [0, 0.45, 0.9], run) } };
  // the Long Bolt on the march: leaning into the straps, the machine across his back, a hand on each strap
  if (R.stance === 'bolt') return { ...p, chR: add(p.chR!, [9 + 3 * run, 0, 0]), hdR: add(p.hdR!, [-8 - 2 * run, 0, 0]), hR: { c: add(lerp3([0.145, 1.30, 0.17], [0.27, 1.20, 0.20], run), [0, 0, -0.10 * swing * go * run]), aim: [0.7, 0.6, 0.2] }, hL: { c: add(lerp3([-0.145, 1.30, 0.17], [-0.27, 1.20, 0.20], run), [0, 0, 0.10 * swing * go * run]), aim: [0.7, -0.6, -0.2] },
    mach: { ...SLUNG, frame: { ...BACK, turn: add(BACK.turn, [0, 0, 1.5 * s * go]) } } };
  return p;
}
function strideOf(R: Rig, v: number, ph: number): Pose {
  const S = footStride(v), duty = footDuty(v), go = smooth(0, 0.9, v), run = smooth(2.0, 4.0, v), s = Math.sin(ph * TAU), breath = Math.sin(ph * TAU) * (1 - go);
  const lean = 3 * go + 11 * run, foot = (side: 1 | -1): FootPose => {
    const rest = side > 0 ? R.legR.c : R.legL.c, p = wrap(ph + (side > 0 ? 0 : 0.5)), sweep = S * duty, x = mix(rest[0], side * 0.085, go), z0 = mix(rest[2], -0.03 + 0.02 * run, go);
    const front = sweep * 0.46, back = front - sweep;
    if (p < duty) { // on the ground: carried back exactly as fast as he moves forward; the heel lifts last
      const k = p / duty, up = smooth(0.55, 1, k) * go, heel = (1 - smooth(0, 0.16, k)) * go * (1 - run);
      return { p: [x, rest[1] + 0.105 * up, z0 + mix(front, back, k) + 0.045 * up], pitch: 44 * up - 15 * heel, yaw: 0 };
    }
    const k = (p - duty) / (1 - duty), e = smooth(0, 1, k), lift = mix(0.05 + 0.06 * go, 0.40, run) * go, kick = Math.sin(Math.PI * Math.pow(k, mix(0.85, 0.62, run)));
    return { p: [x, rest[1] + 0.105 * go * (1 - smooth(0, 0.35, k)) + lift * kick, z0 + mix(back, front, e) + 0.045 * go * (1 - e)], pitch: mix(mix(44, 40, run) * go, -15 * go * (1 - run), smooth(0.1, 0.85, k)) + 25 * run * kick };
  };
  // hips are lowest with both feet down at a walk, and highest in the air at a run
  const bob = mix(-0.022 * Math.cos(2 * TAU * (ph - 0.02)), 0.045 * Math.cos(2 * TAU * (ph - duty - (0.5 - duty) / 2)), run) * go;
  const swing = Math.cos(ph * TAU), hR = carried(R, run), arm = mix(0.05, 0.13, run) * go, hold = R.stance === 'roof' ? 0 : 1;
  return {
    pel: [0.018 * s * go, -0.030 * go - 0.035 * run + bob + 0.002 * breath, 0.02 * run], pelR: [2 * run, -5 * swing * go, -2.2 * s * go],
    chR: [lean + 0.7 * breath, (7 + 3 * run) * swing * go, 2 * s * go], hdR: [-lean * 0.75, -3 * swing * go, 0],
    hR: { ...hR, c: add(hR.c, [-0.02 * run * hold, 0.03 * run * hold + 0.012 * bob * 10, -arm * swing * hold]) },
    hL: { c: add(R.handL.c, [-0.05 * run * hold, 0.02 * run * hold, (arm * 0.55 * swing + 0.03 * run) * hold]) },
    fR: foot(1), fL: foot(-1), cloak: 3 * go + 22 * run + (2 + 5 * run) * Math.sin(2 * TAU * ph) * go, p1: true, p2: R.weapon === 'bow',
  };
}

// ------------------------------------------------------------------ horses
/** When each leg lands, as a share of the stride: fore right, fore left, hind right, hind left. */
const BEATS = { walk: [0.75, 0.25, 0.5, 0], trot: [0, 0.5, 0.5, 0], canter: [0.32, 0.62, 0, 0.30], gallop: [0.46, 0.60, 0, 0.13] } as const;
const gaitOf = (v: number): keyof typeof BEATS => (v < 2.2 ? 'walk' : v < 5 ? 'trot' : v < 7.6 ? 'canter' : 'gallop');

interface HorsePose { readonly body: Xf; readonly neck: number; readonly head: number; readonly tail: number; readonly sway: number; readonly feet: readonly { readonly p: V3; readonly pitch: number }[] }
function horseGait(R: Rig, v: number, ph: number): HorsePose {
  const H = R.horse!, k = H.k, g = gaitOf(v), S = horseStride(v), duty = horseDuty(v), go = smooth(0, 1, v), fast = smooth(4.8, 8.5, v), trot = g === 'trot' ? 1 : 0;
  const feet = H.legs.map((l, i) => {
    const p = wrap(ph - BEATS[g][i]!), sweep = Math.min(S * duty, 1.35), z0 = mix(l.c[2], (i < 2 ? 0.50 : -0.64) * k, go), hind = i > 1, front = sweep * 0.5, back = -front, high = l.c[1];
    if (p < duty) { const q = p / duty, up = smooth(0.72, 1, q) * go; return { p: [l.c[0], high + 0.05 * up * k, z0 + mix(front, back, q)] as V3, pitch: 38 * up }; }
    const q = (p - duty) / (1 - duty), lift = (hind ? 0.12 : 0.15) + 0.12 * trot + (hind ? 0.20 : 0.30) * fast, kick = Math.sin(Math.PI * Math.pow(q, 0.72));
    return { p: [l.c[0], high + 0.05 * go * k * (1 - smooth(0, 0.3, q)) + lift * kick * go * k, z0 + mix(back, front, smooth(0, 1, q))] as V3, pitch: (mix(38, -8, smooth(0.25, 0.95, q)) + 45 * kick) * go };
  });
  // the body rises twice a stride at a trot and rocks once a stride at a canter and gallop
  const a = ph * TAU, rock = Math.sin(a - 0.6), bob = trot ? 0.035 * Math.cos(2 * a - 2.9) : fast || g === 'canter' ? 0.055 * Math.sin(a + 0.9) : 0.010 * Math.cos(2 * a) * go, pitch = g === 'canter' || g === 'gallop' ? -4.5 * rock : 0.6 * Math.sin(2 * a) * go;
  const body = about([0, 1.1 * k, 0], euler([pitch, 0, 0.8 * Math.sin(a) * go * (1 - fast)]), [0, bob * k - 0.05 * fast * k - 0.02 * go * k, 0]);
  return { body, neck: 3 * Math.sin(a * (g === 'walk' ? 2 : 1) + 1.1) * go + 20 * fast + 5 * trot + 1.2 * Math.sin(a) * (1 - go), head: -(7 * fast) - 2 * Math.sin(a + 0.4), tail: 8 * go + 42 * fast + 7 * Math.sin(a) * go, sway: 5 * Math.sin(a) * (1 - fast * 0.6), feet };
}
function solveHorse(R: Rig, out: Float32Array, o: number, h: HorsePose): void {
  const H = R.horse!, k = H.k, q = (x: number, y: number, z: number): V3 => [x * k, y * k, z * k];
  put(out, o, B.hBody, h.body);
  const neck = chain(about(q(0, 1.22, 0.50), rotX(h.neck * D)), h.body); put(out, o, B.hNeck, neck);
  put(out, o, B.hHead, chain(about(q(0, 1.80, 0.98), rotX(h.head * D)), neck));
  const t1 = chain(about(q(0, 1.34, -0.80), chain(rotZ(h.sway * D), rotX(h.tail * D))), h.body); put(out, o, B.tail1, t1);
  put(out, o, B.tail2, chain(about(q(0, 1.02, -0.97), chain(rotZ(h.sway * D), rotX(h.tail * 0.5 * D))), t1));
  H.legs.forEach((l, i) => {
    const b = B.hLegs + i * 3, f = h.feet[i]!, got = reach(out, o, l, b, apply(h.body, l.a), f.p, i < 2 ? dir(h.body, [0, 0, 1]) : dir(h.body, [0, 0, -1]));
    put(out, o, b + 2, chain(translate(-l.c[0], -l.c[1], -l.c[2]), rotX(f.pitch * D), translate(...got.end)));
  });
}
/** The turn that points a rider's weapon `down` degrees below level when his body leans forward by `lean`. The rest grips differ: a lance lies nearly level in the hand, a spear stands steeper. */
const lay = (R: Rig, down: number, lean: number): number => 90 + down - lean - Math.atan2(R.handR.g[2], R.handR.g[1]) / D;
/** The rider over a horse moving at speed v: deep in the saddle, leaning in as it gathers pace. */
function riding(R: Rig, v: number, ph: number, h: HorsePose): Pose {
  const go = smooth(0, 1, v), fast = smooth(4.8, 8.5, v), a = ph * TAU, post = gaitOf(v) === 'trot' ? 0.03 * (1 + Math.cos(a + 1.2)) : 0.022 * Math.sin(a + 2.2) * go;
  if (R.stance === 'rideBow') return { root: h.body, pel: [0, post + 0.03 * fast, 0.03 * fast], pelR: [5 * fast, 0, 0], chR: [4 * go + 15 * fast + 2.5 * Math.sin(a + 1.8) * go, -6 * fast, 0], hdR: [-3 * go - 15 * fast, 6 * fast, 0], p2: false,
    hR: { c: add(R.handR.c, [0, 0, 0.05 * fast]) }, hL: { c: add(R.handL.c, [0.02 * fast, 0.03 * fast + 0.018 * Math.sin(a + 0.8) * go, 0.03 * fast]), rot: [10 * fast + 3 * Math.sin(a + 1) * go, 0, 0] }, fR: { p: R.legR.c, knee: dir(h.body, [0.8, 0.3, 1]) }, fL: { p: R.legL.c, knee: dir(h.body, [-0.8, 0.3, 1]) } };
  return { root: h.body, pel: [0, post + 0.02 * fast, 0.02 * fast], pelR: [6 * fast, 0, 0], chR: [4 * go + 20 * fast + 2.5 * Math.sin(a + 1.8) * go, 0, 0], hdR: [-3 * go - 20 * fast, 0, 0],
    hR: { c: add(R.handR.c, [0, 0.015 * Math.sin(a + 0.8) * go, 0.05 * fast]), rot: [mix(0, R.stance === 'rideLance' ? lay(R, 5, 30) : 14, fast), 0, 0] }, hL: { c: add(R.handL.c, [0, 0, 0.06 * fast]) },
    fR: { p: R.legR.c, knee: dir(h.body, [0.8, 0.3, 1]) }, fL: { p: R.legL.c, knee: dir(h.body, [-0.8, 0.3, 1]) }, cloak: 4 * go + 34 * fast + 6 * Math.sin(2 * a) * go };
}

// ------------------------------------------------------------------ fighting
/** Seconds each action takes, and the moment in it (seconds) the blow lands or the missile leaves. */
export const ACTIONS = {
  guard: { s: 1.6, hit: 0 }, strikeA: { s: 0.86, hit: 0.36 }, strikeB: { s: 0.92, hit: 0.38 }, block: { s: 0.5, hit: 0.12 },
  shoot: { s: 2.6, hit: 1.75 }, throw: { s: 1.5, hit: 0.72 },
  dieBack: { s: 1.15, hit: 0 }, dieFront: { s: 1.35, hit: 0 }, dieSide: { s: 1.3, hit: 0 }, dieSpin: { s: 1.2, hit: 0 },
  riseBack: { s: 0.85, hit: 0 }, riseFront: { s: 0.85, hit: 0 }, fallL: { s: 1.5, hit: 0 }, fallR: { s: 1.5, hit: 0 },
  // a man with a machine: takes it from his back and sets it down, winds it and lays a bolt on it, looks along it, and falls beside it
  plant: { s: 1.3, hit: 0 }, wind: { s: 5.0, hit: 0 }, aim: { s: 2.6, hit: 0 }, dieMachine: { s: 1.4, hit: 0 },
  // a horse archer's shot: ahead, half left, left, back over the left leg, back over the tail, half right and right
  shootF: { s: 1.8, hit: 1.12 }, shootL1: { s: 1.8, hit: 1.12 }, shootL2: { s: 1.8, hit: 1.12 }, shootL3: { s: 1.8, hit: 1.12 }, shootB: { s: 1.8, hit: 1.12 }, shootR1: { s: 1.8, hit: 1.12 }, shootR2: { s: 1.8, hit: 1.12 },
} as const;
export type Action = keyof typeof ACTIONS;
const FRAMES: Record<Action, number> = { guard: 16, strikeA: 34, strikeB: 36, block: 18, shoot: 72, throw: 46, dieBack: 36, dieFront: 40, dieSide: 40, dieSpin: 38, riseBack: 26, riseFront: 26, fallL: 42, fallR: 42, plant: 34, wind: 100, aim: 12, dieMachine: 40, shootF: 42, shootL1: 42, shootL2: 42, shootL3: 42, shootB: 42, shootR1: 42, shootR2: 42 };
/** Degrees each of those shots goes, clockwise from where the horse is heading. */
export const SHOTS = { shootF: 0, shootL1: -45, shootL2: -90, shootL3: -135, shootB: -180, shootR1: 45, shootR2: 90 } as const;

const STANCE_R: V3 = [0.15, 0.085, -0.24], STANCE_L: V3 = [-0.13, 0.085, 0.22];
/** A foot fighter's body for a blow: how far back he winds (wind) and how far into it he goes (hit). */
function fighting(R: Rig, wind: number, hit: number, hR: HandPose, hL?: HandPose): Pose {
  return {
    pel: [0, -0.075 - 0.03 * hit, -0.02 - 0.05 * wind + 0.15 * hit], pelR: [2 + 3 * hit, 12 + 8 * wind - 20 * hit, 0], chR: [9 - 5 * wind + 11 * hit, 6 + 16 * wind - 26 * hit, 0], hdR: [-6 - 4 * hit, -16 - 18 * wind + 34 * hit, 0],
    hR, hL: hL ?? { c: add(R.handL.c, [0.02, 0.05, 0.02 - 0.05 * hit]) },
    fR: { p: add(STANCE_R, [0, 0.05 * hit, 0.02 * hit]), pitch: 26 * hit, yaw: 12 }, fL: { p: STANCE_L }, cloak: 4 * hit, p1: R.weapon !== 'javelin', p2: true,
  };
}
const longArm = (R: Rig): boolean => R.weapon === 'spear' || R.weapon === 'pike';
/** How far a level spear is turned from upright, against a chest that leans forward: a spear of the phalanx lies flat, a hedge at one height. */
const levelled = 62;
/** He leans further into a thrust. The phalanx keeps its points level all the same. */
const thrust = (R: Rig): number => levelled - (R.weapon === 'pike' ? 14 : 4);
const ready = (R: Rig): HandPose => (R.weapon === 'axe' ? { c: [0.33, 1.30, 0.04], rot: [-24, 0, 0] } : R.weapon === 'pike' ? { c: [0.31, 1.20, 0.02], rot: [levelled, 0, 0] } : longArm(R) ? { c: [0.30, 1.14, 0.06], rot: [62, 0, 0] } : { c: [0.31, 1.17, 0.12], rot: [34, 0, 0] });

/** Seconds of the elites' own actions, where they are not the common ones: iron and whalebone are slow to lift. */
const SLOW: Readonly<Record<string, Partial<Record<Action, { readonly s: number; readonly hit: number }>>>> = {
  pillar: { strikeA: { s: 1.16, hit: 0.60 }, strikeB: { s: 1.12, hit: 0.54 }, dieBack: { s: 1.45, hit: 0 }, dieFront: { s: 1.5, hit: 0 }, dieSide: { s: 1.5, hit: 0 }, dieSpin: { s: 1.5, hit: 0 } },
  bolt: { shoot: { s: 0.95, hit: 0.20 } },
  maul: { strikeA: { s: 1.10, hit: 0.58 }, strikeB: { s: 1.04, hit: 0.50 } },
};
/** Length and moment of a figure's actions. */
export const timesOf = (R: Rig): Readonly<Record<Action, { readonly s: number; readonly hit: number }>> => ({ ...ACTIONS, ...SLOW[R.stance] });

/** The Sealed Man fights from the hips: no crouch, no twist of the back, the whole of him turning behind the blade. */
function pillar(R: Rig, a: Action, t: number): Pose | null {
  const T = timesOf(R)[a], h = T.hit / T.s, stand = (wind: number, hit: number, hR: HandPose, hL?: HandPose): Pose => ({
    pel: [0, -0.02 - 0.035 * hit, -0.05 * wind + 0.11 * hit], pelR: [-3 * wind + 7 * hit, 18 * wind - 20 * hit, 0], chR: [-3 * wind + 6 * hit, 6 * wind - 7 * hit, 0], hdR: [-3 * hit, -20 * wind + 20 * hit, 0], hR, hL: hL ?? { c: add(R.handL.c, [0.02, 0.06 * hit, 0.10 * wind - 0.14 * hit]) },
    fR: { p: [0.20, 0.085, -0.16 + 0.03 * hit], pitch: 14 * hit, yaw: 14 }, fL: { p: [-0.19, 0.085, 0.17], yaw: -10 }, p1: true });
  const g: HandPose = { c: [0.42, 1.12, 0.26], ...swung(18, 0.05) };
  switch (a) {
    case 'guard': { const s = Math.sin(t * TAU), p = stand(0, 0, { ...g, c: add(g.c, [0, 0.006 * s, 0]) }); return { ...p, pel: [0.012 * s, -0.02, 0], pelR: [0, 0, -1.2 * s] }; }
    case 'strikeA': { // the arm goes straight up, stops, and comes down like a gate
      const wind = keys(t, [0, 0], [h * 0.58, 1], [h * 0.74, 1], [h, 0]), hit = keys(t, [0, 0], [h * 0.74, 0], [h, 1], [h + 0.2, 1], [1, 0]);
      return stand(wind, hit, { c: keys<V3>(t, [0, g.c], [h * 0.58, [0.37, 1.80, -0.02]], [h * 0.76, [0.36, 1.82, -0.03]], [h, [0.22, 1.24, 0.54]], [h + 0.12, [0.17, 1.02, 0.46]], [h + 0.24, [0.17, 1.02, 0.46]], [1, g.c]), ...swung(keys(t, [0, 18], [h * 0.58, -52], [h * 0.76, -56], [h, 84], [h + 0.12, 108], [h + 0.24, 106], [1, 18]), 0.05), pole: [1, -0.3, -0.3] });
    }
    case 'strikeB': { // a backhand, from his left hip out to the right, with the shoulders behind it
      const wind = keys(t, [0, 0], [h * 0.64, 1], [h, 0]), hit = keys(t, [0, 0], [h * 0.64, 0], [h, 0.8], [h + 0.2, 0.8], [1, 0]), p = stand(0, hit, { c: keys<V3>(t, [0, g.c], [h * 0.64, [0.02, 1.24, 0.42]], [h, [0.30, 1.26, 0.54]], [h + 0.17, [0.56, 1.24, 0.30]], [1, g.c]), aim: keys<V3>(t, [0, [0.05, 0.95, 0.3]], [h * 0.64, [-0.85, 0.42, 0.30]], [h, [0.02, 0.10, 1]], [h + 0.17, [0.88, 0.08, 0.42]], [1, [0.05, 0.95, 0.3]]), edge: keys<V3>(t, [0, [0, -0.3, 1]], [h * 0.64, [0.3, 0, 1]], [h, [1, 0, 0]], [h + 0.17, [0.5, 0, -1]], [1, [0, -0.3, 1]]), pole: [1, -0.6, -0.2] });
      return { ...p, pelR: [4 * hit, -26 * wind + 24 * hit, 0], chR: [4 * hit, -8 * wind + 8 * hit, 0], hdR: [0, 26 * wind - 24 * hit, 0] };
    }
    case 'block': { const k = keys(t, [0, 0], [0.24, 1], [0.45, 0.8], [1, 0]), p = stand(0, 0, g, { c: add(R.handL.c, [0.12 * k, 0.34 * k, 0.22 * k]) }); return { ...p, pelR: [-3 * k, 12 * k, 0], pel: [0, -0.02, -0.05 * k] }; } // he takes it on the iron and rocks
    case 'dieBack': case 'dieSpin': case 'dieFront': case 'dieSide': { // he sways, tips, and goes over all of a piece, like a pillar pulled down
      const sway = 0.045 * Math.sin(Math.PI * clamp(t / 0.30)), u = clamp((t - 0.18) / 0.54), bounce = Math.sin(Math.PI * clamp((t - 0.72) / 0.13)), th = u ** 2.4 - 0.035 * bounce - sway * (a === 'dieFront' ? -1 : 1) * (1 - u), sin = Math.sin(th * Math.PI / 2), cos = Math.cos(th * Math.PI / 2), k = smooth(0.02, 0.45, u);
      const S = a === 'dieFront' ? [0, 1, 0.255] : a === 'dieSide' ? [1, 0, 0.290] : [0, -1, 0.215], out = 0.88 * sin, y = -0.88 + 0.88 * cos + (S[2]! - 0.06) * Math.max(0, sin), yaw = a === 'dieSpin' ? 80 * smooth(0.1, 0.72, t) : 0, turn = a === 'dieSide' ? 80 : 90, slack = smooth(0.72, 1, t), jolt = 5 * bounce;
      const p = fallen(R, { pel: [S[0]! * out * 0.9, y, S[1]! * out * 0.9], pelR: [S[1]! * turn * th, yaw, -S[0]! * turn * th], chR: [0, 0, 0], hdR: [(a === 'dieFront' ? -1 : 1) * jolt, 14 * slack, 0], k,
        hR: a === 'dieSide' ? { c: lerp3(g.c, [0.30, 1.16, 0.44], k), aim: lerp3([0.05, 0.95, 0.3], [0, 0.35, 1], k) } : a === 'dieFront' ? { c: lerp3(g.c, [0.50, 1.02, 0.02], k), aim: lerp3([0.05, 0.95, 0.3], [0.45, 0.9, 0], k) } : { c: lerp3(g.c, [0.52, 1.04, -0.05], k), aim: lerp3([0.05, 0.95, 0.3], [0.55, 0.85, 0], k), edge: lerp3([0, -0.3, 1], [1, -0.5, 0], k) },
        hL: { c: lerp3(R.handL.c, a === 'dieFront' ? [-0.50, 1.00, 0.0] : a === 'dieSide' ? [-0.30, 0.98, 0.26] : [-0.50, 0.98, -0.04], k) }, fR: [0.15, 0.07, 0.0], fL: [-0.15, 0.07, 0.0] });
      return p;
    }
    default: return null;
  }
}

/** The Mourned: everything they have goes into the club, and nothing is kept back for themselves. */
function maul(R: Rig, a: Action, t: number): Pose | null {
  const T = timesOf(R)[a], h = T.hit / T.s, c0: V3 = [0.17, 1.34, 0.25], a0: V3 = [0.42, 0.88, -0.40], e0: V3 = [0, 0.4, 0.9], g: HandPose = { c: c0, aim: a0, edge: e0 };
  const lunge = (wind: number, hit: number, hR: HandPose): Pose => ({
    pel: [0, -0.10 + 0.075 * wind - 0.09 * hit, -0.03 - 0.10 * wind + 0.26 * hit], pelR: [4 - 6 * wind + 8 * hit, 14 + 6 * wind - 22 * hit, 0], chR: [14 - 26 * wind + 20 * hit, 8 + 8 * wind - 14 * hit, 0], hdR: [-12 + 18 * wind - 10 * hit, -20 - 12 * wind + 34 * hit, 0], hR, both: 0,
    fR: { p: add(STANCE_R, [0.02, 0.07 * hit, -0.06 + 0.06 * hit]), pitch: 38 * hit, yaw: 18 }, fL: { p: add(STANCE_L, [-0.03, 0.09 * Math.sin(Math.PI * clamp(hit)) * (hit < 1 ? 1 : 0), 0.05 + 0.16 * hit]) }, p1: true });
  switch (a) {
    case 'guard': { const s = Math.sin(t * TAU), c = Math.cos(t * TAU), p = lunge(0, 0, { ...g, c: add(c0, [0.02 * s, 0.025 * c, 0.02 * s]), aim: add(a0, [0.12 * s, 0, 0.10 * c]) }); return { ...p, pel: add(p.pel!, [0.035 * s, 0.018 * Math.cos(2 * t * TAU), 0]), chR: add(p.chR!, [2 * c, 6 * s, 3 * s]), hdR: add(p.hdR!, [0, -4 * s, 5 * c]) }; }
    case 'strikeA': { // up over his head till the bone knocks his back, then down with his whole weight
      const wind = keys(t, [0, 0], [h * 0.62, 1], [h, 0]), hit = keys(t, [0, 0], [h * 0.62, 0], [h, 1], [h + 0.17, 1], [1, 0]), deg = keys(t, [0, -28], [h * 0.62, -118], [h, 66], [h + 0.13, 77], [h + 0.22, 76], [1, -28]), sd = keys(t, [0, 0.42], [h * 0.5, 0.04], [h + 0.2, 0], [1, 0.42]);
      return lunge(wind, hit, { c: keys<V3>(t, [0, c0], [h * 0.34, [0.12, 1.66, 0.22]], [h * 0.62, [0.07, 1.80, 0.06]], [h * 0.80, [0.07, 1.74, 0.30]], [h, [0.06, 1.30, 0.50]], [h + 0.13, [0.05, 1.17, 0.46]], [h + 0.22, [0.05, 1.17, 0.45]], [1, c0]), ...swung(deg, sd), pole: [1, -0.1, 0.1] });
    }
    case 'strikeB': { // round from behind the right shoulder and through to the left
      const wind = keys(t, [0, 0], [h * 0.6, 1], [h, 0]), hit = keys(t, [0, 0], [h * 0.6, 0], [h, 1], [h + 0.18, 0.9], [1, 0]), p = lunge(0.35 * wind, 0.85 * hit, { c: keys<V3>(t, [0, c0], [h * 0.6, [0.27, 1.46, 0.10]], [h, [0.08, 1.26, 0.50]], [h + 0.18, [-0.19, 1.22, 0.33]], [1, c0]), aim: keys<V3>(t, [0, a0], [h * 0.6, [0.62, 0.45, -0.65]], [h, [0.12, 0.05, 1]], [h + 0.18, [-0.88, 0.02, 0.44]], [1, a0]), edge: keys<V3>(t, [0, e0], [h * 0.6, [0.6, 0.3, 0.8]], [h, [-1, -0.25, 0.1]], [h + 0.18, [-0.44, 0, -0.88]], [1, e0]), pole: [1, -0.5, -0.2] });
      return { ...p, pelR: [4, 14 + 16 * wind - 40 * hit, 0], chR: [12 + 4 * hit, 8 + 24 * wind - 34 * hit, 0], hdR: [-10, -20 - 36 * wind + 66 * hit, 0] };
    }
    case 'block': { const k = keys(t, [0, 0], [0.24, 1], [0.45, 0.8], [1, 0]), p = lunge(0, 0, { c: lerp3(c0, [0.16, 1.46, 0.38], k), aim: lerp3(a0, [0.95, 0.30, 0.05], k), edge: lerp3(e0, [0, 0, 1], k) }); return { ...p, pel: add(p.pel!, [0, -0.03 * k, -0.08 * k]) }; }
    case 'dieBack': case 'dieSpin': case 'dieFront': case 'dieSide': { // they fall as anyone does; the club goes down flat beside them
      const p = common(R, a, t), k = smooth(0.05, 0.6, t), flat: V3 = a === 'dieSide' ? [0, 0.45, 0.9] : [0.50, 0.86, 0]; return { ...p, hR: { ...p.hR!, aim: lerp3(a0, flat, k), edge: lerp3(e0, a === 'dieSide' ? [0, 0.9, -0.45] : [1, -0.5, 0], k) } };
    }
    default: return null;
  }
}

const POST_AT: V3 = [0, 0, 0.62], BOLT_AT: V3 = [0, 1.168, MACHINE_AT.string];
/** On his back: the stock upright, the bow arms level behind his shoulders, the post beside it. */
const BACK: MachinePlace = { at: [0.02, 1.07, -0.255], turn: [-94, 0, 5], slung: true }, BACK_POST: MachinePlace = { at: [0.03, 0.44, -0.385], turn: [4, 0, 3], slung: true };
const SLUNG: Machine = { frame: BACK, post: BACK_POST, draw: 0, bolt: false };
/** Set up in front of him. `kick` throws it back on its post, `lay` points it a little up or to the side. */
const planted = (draw: number, bolt: Machine['bolt'], crank = 0, kick = 0, lay: V3 = [0, 0, 0]): Machine => ({ frame: { at: add(MACHINE_AT.pivot, [0, 0.012 * kick, -0.085 * kick]), turn: add(lay, [-7.5 * kick, 0, 0]) }, post: { at: POST_AT, turn: [-3 * kick, 0, 0] }, draw, bolt, crank });
const onFrame = (k: Machine, p: V3): V3 => apply(about(MACHINE_AT.pivot, euler(k.frame.turn), sub(k.frame.at, MACHINE_AT.pivot)), p);
/** Turns of the windlass from slack to full. */
const TURNS = 5;
/** The Long Bolt: bent behind his machine, both hands on it. */
function crew(R: Rig, a: Action, t: number): Pose | null {
  const D0 = MACHINE_AT.draw, T = timesOf(R)[a], h = T.hit / T.s, across: V3 = [1, 0, 0];
  /** `down` 0 to 1: how far he is bent to the stock. */
  const behind = (down: number, k: Machine, x: Partial<Pose> = {}): Pose => ({
    pel: [0.02, mix(-0.05, -0.155, down), mix(-0.20, -0.29, down)], pelR: [mix(4, 10, down), 6, 0], chR: [mix(10, 30, down), -4, 0], hdR: [mix(-8, -34, down), 0, mix(0, 4, down)],
    fR: { p: [0.17, 0.085, -0.52], pitch: 12, yaw: 30 }, fL: { p: [-0.14, 0.085, -0.02], yaw: -6 }, mach: k,
    hR: { c: onFrame(k, [0.035, 1.055, 0.20]), aim: [0.35, 0.94, 0.0], world: true, pole: [0.9, -0.5, -0.4] }, hL: { c: onFrame(k, [-0.03, 1.035, 0.40]), aim: across, world: true, pole: [-0.8, -0.8, -0.2] }, ...x });
  switch (a) {
    case 'aim': { const s = Math.sin(t * TAU), c = Math.cos(t * TAU), k = planted(D0, true, TURNS * 360, 0, [-1.6 + 0.25 * c, 0.9 * s, 0]), p = behind(1, k); return { ...p, pel: add(p.pel!, [0.006 * s, 0.003 * c, 0]), chR: add(p.chR!, [0.5 * c, 0.9 * s, 0]) }; }
    case 'shoot': { // looses, and the machine jumps back on its post into his shoulder
      const k = t < h ? 0 : keys(t, [h, 0], [h + 0.07, 1], [h + 0.30, 0.25], [1, 0]), snap = t < h ? 0 : 1, ring = snap * 0.05 * Math.sin((t - h) * 70) * Math.exp(-(t - h) * 9), gone_ = t >= h, M = planted(gone_ ? ring : D0, !gone_, TURNS * 360, k, [-1.6 * (1 - snap * smooth(h, 1, t)), 0, 0]), p = behind(1 - 0.35 * smooth(0.6, 1, t), M);
      return { ...p, pel: add(p.pel!, [0, 0.012 * k, -0.075 * k]), chR: add(p.chR!, [-13 * k, 5 * k, 0]), hdR: add(p.hdR!, [9 * k, 0, 0]) };
    }
    case 'wind': { // both hands round and round on the windlass, his back going with them; then a bolt from the case at his hip
      const e = 0.78, u = clamp(t / e), spun = TURNS * 360 * u, th = spun * D, load = clamp((t - e) / (1 - e)), M0 = planted(D0 * u, false, spun, 0, [0, 0, 0]);
      if (load <= 0) {
        const c = Math.cos(th), s = Math.sin(th), hold = (side: 1 | -1): V3 => onFrame(M0, add(MACHINE_AT.axle, [side * MACHINE_AT.grip, side * MACHINE_AT.crank * c, side * MACHINE_AT.crank * s])), start = smooth(0, 0.05, t), p = behind(0.42, M0);
        return { ...p, pel: add(p.pel!, [0.012 * s, 0.018 * c, -0.02 - 0.02 * s]), chR: [mix(p.chR![0], 20 - 7 * c, start), -8 * s, -7 * c], hdR: [-16 + 5 * c, 5 * s, 0], hR: { c: hold(1), aim: across, world: true, pole: [0.9, -0.5, -0.5] }, hL: { c: hold(-1), aim: across, world: true, pole: [-0.9, -0.5, -0.5] } };
      }
      const case_: V3 = [0.34, 0.98, -0.30], lift: V3 = [0.24, 1.26, 0.20], seat = onFrame(M0, [0.02, 1.20, 0.62]), hand = keys<V3>(load, [0, [0.235, 1.23, 0.14]], [0.26, case_], [0.34, case_], [0.56, lift], [0.80, seat], [1, onFrame(M0, [0.035, 1.055, 0.20])]);
      const way = keys<V3>(load, [0.30, [0.15, 0.9, 0.3]], [0.56, [-0.1, 0.5, 0.85]], [0.78, [0, 0, 1]]), held = load > 0.30 && load < 0.80, nrm = norm(way), turn: V3 = [-Math.asin(nrm[1]) / D, Math.atan2(nrm[0], nrm[2]) / D, 0];
      const bolt: Machine['bolt'] = load < 0.30 ? false : held ? { at: sub(hand, mul(nrm, 0.18)), turn } : true, k = planted(D0, bolt, TURNS * 360), p = behind(mix(0.42, 1, smooth(0.6, 1, load)), k), bend = 1 - smooth(0.6, 1, load);
      return { ...p, chR: add(p.chR!, [0, 16 * bump4(load, 0.05, 0.3, 0.5), 0]), hdR: add(p.hdR!, [6 * bend, 18 * bump4(load, 0.05, 0.3, 0.5), 0]), hR: { c: hand, aim: norm(lerp3([1, 0, 0], [0.35, 0.94, 0], smooth(0.7, 1, load))), world: true, pole: [0.9, -0.4, -0.6] } };
    }
    case 'plant': { // off his back, over the right shoulder and down on its foot, and he drops in behind it
      const world = (p: MachinePlace): MachinePlace => ({ at: p.at, turn: p.turn }), b = world(BACK), bp = world(BACK_POST), over = keys<V3>(t, [0, b.at], [0.16, [0.10, 1.22, -0.34]], [0.42, [0.20, 1.92, -0.06]], [0.66, [0.08, 1.52, 0.50]], [0.84, MACHINE_AT.pivot]), roll = keys<V3>(t, [0, b.turn], [0.42, [-62, 18, 8]], [0.70, [-12, 4, 0]], [0.84, [0, 0, 0]]);
      const post: MachinePlace = { at: keys<V3>(t, [0, bp.at], [0.22, [-0.30, 0.52, -0.22]], [0.46, [-0.22, 0.24, 0.42]], [0.62, POST_AT]), turn: keys<V3>(t, [0, bp.turn], [0.22, [0, 0, 14]], [0.46, [8, 0, 6]], [0.62, [0, 0, 0]]) }, k: Machine = { frame: { at: over, turn: roll }, post, draw: 0, bolt: false }, s = keys(t, [0, 0], [0.45, 0.25], [0.86, 1]), up = R.handR.c, p = behind(0.45, k), on = smooth(0.06, 0.2, t);
      const m = (x: V3 | undefined): V3 => lerp3([0, 0, 0], x ?? [0, 0, 0], s), rest = (l: Limb, f: FootPose): FootPose => ({ p: add(lerp3(l.c, f.p, s), [0, 0.05 * Math.sin(Math.PI * s), 0]), pitch: (f.pitch ?? 0) * s, yaw: (f.yaw ?? 0) * s });
      return { ...p, pel: m(p.pel), pelR: m(p.pelR), chR: add(m(p.chR), [-9 * bump4(t, 0.1, 0.36, 0.6), 0, 0]), hdR: m(p.hdR), fR: rest(R.legR, p.fR!), fL: rest(R.legL, p.fL!),
        hR: { c: lerp3(up, onFrame(k, [0.06, 1.05, 0.34]), on), aim: across, world: true, pole: [0.9, -0.3, -0.4] }, hL: { c: lerp3(R.handL.c, t < 0.62 ? add(post.at, [0, 0.72, 0]) : lerp3(add(POST_AT, [0, 0.72, 0]), onFrame(k, [-0.03, 1.035, 0.40]), smooth(0.62, 0.8, t)), on), aim: across, world: true, pole: [-0.9, -0.4, -0.3] } };
    }
    case 'dieMachine': { // he sinks onto the stock, it tips, and they go down together on their right side
      const e = keys(t, [0.12, 0], [0.42, 0.22], [0.78, 1]), y = keys(t, [0, -0.155], [0.34, -0.34], [0.78, -0.72]), k = smooth(0.15, 0.7, t), drop = Math.sin(Math.PI * clamp((t - 0.78) / 0.14)) * 0.03;
      const p = fallen(R, { pel: [0.62 * e, y + drop, -0.29], pelR: [mix(10, 0, e), 0, -86 * e], chR: [keys(t, [0, 30], [0.3, 46], [0.8, 30], [1, 24]), 0, 0], hdR: [keys(t, [0, -34], [0.3, 12], [1, 8]), 0, 0], k, hR: { c: keys<V3>(t, [0, [0.10, 1.10, 0.42]], [0.8, [0.20, 1.34, 0.46]]), aim: across }, hL: { c: keys<V3>(t, [0, [-0.06, 1.12, 0.46]], [0.8, [0.02, 1.10, 0.42]]), aim: across }, fR: [0.12, 0.34, 0.02], fL: [-0.06, 0.26, 0.26], kneeL: 1, kneeR: 1 });
      return { ...p, mach: { frame: { at: [0.34 * e, 1.06 - 0.86 * e + 2 * drop, 0.62 + 0.42 * e], turn: [7 * e, 34 * e, -52 * Math.sin(Math.PI * e) - 11 * e] }, post: { at: [-0.05 * e, 0.12 * e, 0.62 + 0.03 * e], turn: [20 * e, 0, 82 * e] }, draw: D0 * (1 - smooth(0.3, 0.34, t)), bolt: false, crank: 0 } };
    }
    case 'guard': case 'strikeA': case 'strikeB': case 'block': { // no use any more: the machine is on his back and the short sword out
      const g: HandPose = { c: [0.31, 1.15, 0.20], ...swung(34, 0.05) }, base = common(R, a, t), wind = keys(t, [0, 0], [h * 0.6, 1], [h, 0]);
      const stab: HandPose = { c: keys<V3>(t, [0, g.c], [h * 0.6, [0.33, 1.14, -0.14]], [h, [0.12, 1.28, 0.58]], [h + 0.13, [0.13, 1.26, 0.54]], [1, g.c]), ...swung(keys(t, [0, 34], [h * 0.6, 84], [h, 74], [h + 0.13, 76], [1, 34]), 0.05) };
      const cut: HandPose = { c: keys<V3>(t, [0, g.c], [h * 0.62, [0.34, 1.70, -0.08]], [h, [0.12, 1.32, 0.52]], [h + 0.16, [-0.04, 1.02, 0.42]], [1, g.c]), ...swung(keys(t, [0, 34], [h * 0.62, -46], [h, 74], [h + 0.16, 104], [1, 34]), 0.1), pole: [1, -0.3, -0.4] };
      return { ...base, hR: a === 'strikeA' ? stab : a === 'strikeB' ? cut : g, hL: { c: [-0.30, 1.20 + 0.10 * wind, 0.26], aim: [0.3, 0.9, 0.2] }, mach: { ...SLUNG, sword: true } };
    }
    case 'dieBack': case 'dieFront': case 'dieSide': case 'dieSpin': { // the strap breaks: the machine lies beside him
      const p = common(R, a, t), e = smooth(0.12, 0.72, t), out = a === 'dieFront' ? -1 : 1, to: V3 = [out * -0.95, 0.13, a === 'dieFront' ? 0.45 : -0.5], lie: V3 = [0, 24 * out, 0], from: V3 = [0.02, 1.07, -0.255], hop = 0.12 * Math.sin(Math.PI * e);
      return { ...p, hR: { c: p.hR!.c, aim: a === 'dieSide' ? [0, 0.5, 0.85] : [0.6, 0.8, 0] }, mach: { frame: { at: add(lerp3(from, to, e), [0, hop, 0]), turn: lerp3([-94, 0, 5], lie, e) }, post: { at: lerp3([0.03, 0.44, -0.385], [out * -0.80, 0.24, 0.10], e), turn: lerp3([4, 0, 3], [84, 30, 0], e) }, draw: 0, bolt: false, sword: true } };
    }
    default: return null;
  }
}
const bump4 = (t: number, a: number, m: number, b: number): number => smooth(a, m, t) * (1 - smooth(m, b, t));

function act(R: Rig, a: Action, t: number): Pose { return (R.stance === 'bolt' ? crew(R, a, t) : R.stance === 'pillar' ? pillar(R, a, t) : R.stance === 'maul' ? maul(R, a, t) : null) ?? common(R, a, t); }
function common(R: Rig, a: Action, t: number): Pose {
  const g = ready(R), rot = (...k: (readonly [number, number])[]): V3 => [keys(t, ...k), 0, 0], long = longArm(R), T = ACTIONS[a], h = T.hit / T.s, flat = -Math.atan2(R.handR.g[2], R.handR.g[1]) / D; // flat: the turn that lays his weapon along the ground beside him
  switch (a) {
    // the phalanx stands with its shield high and forward, overlapping the next man's
    case 'guard': { const s = Math.sin(t * TAU); const p = fighting(R, 0, 0, { ...g, c: add(g.c, [0, 0.008 * s, 0.01 * Math.cos(t * TAU)]) }, R.weapon === 'pike' ? { c: add(R.handL.c, [0.05, 0.09, 0.05]) } : undefined); return { ...p, pel: add(p.pel!, [0.008 * s, 0.006 * Math.sin(2 * t * TAU), 0]) }; }
    case 'strikeA': if (R.weapon === 'axe') { // a full chop from over the shoulder, down through the target
      const wind = keys(t, [0, 0], [h * 0.62, 1], [h, 0], [1, 0]), hit = keys(t, [0, 0], [h * 0.6, 0], [h, 1], [h + 0.18, 0.95], [1, 0]);
      return fighting(R, wind, 1.15 * hit, { c: keys<V3>(t, [0, g.c], [h * 0.62, [0.30, 1.74, -0.12]], [h, [0.12, 1.36, 0.56]], [h + 0.16, [0.02, 1.02, 0.46]], [1, g.c]), rot: rot([0, -24], [h * 0.62, -82], [h, 74], [h + 0.16, 112], [1, -24]), pole: [1, -0.2, -0.4] });
    } else { // a thrust from the hip, the weight going in behind it
      const wind = keys(t, [0, 0], [h * 0.6, 1], [h, 0], [1, 0]), hit = keys(t, [0, 0], [h * 0.55, 0], [h, 1], [h + 0.13, 0.95], [1, 0]);
      return fighting(R, wind, hit, { c: keys<V3>(t, [0, g.c], [h * 0.6, [0.33, 1.15, -0.20]], [h, [0.10, 1.27, 0.62]], [h + 0.13, [0.11, 1.26, 0.58]], [1, g.c]), rot: rot([0, g.rot![0]], [h * 0.6, long ? levelled + 8 : 70], [h, long ? thrust(R) : 50], [h + 0.13, long ? thrust(R) : 50], [1, g.rot![0]]) });
    }
    case 'strikeB': { // over the shield: a cut from above, or an overarm thrust with a spear
      const wind = keys(t, [0, 0], [h * 0.62, 1], [h, 0], [1, 0]), hit = keys(t, [0, 0], [h * 0.6, 0], [h, 1], [h + 0.16, 0.9], [1, 0]);
      if (R.weapon === 'axe') { // a slanting cut: out from the right, across and down to his left
        const turn = keys<V3>(t, [0, [-24, 0, 0]], [h * 0.62, [-30, 62, -34]], [h, [80, 4, -20]], [h + 0.18, [98, -58, 0]], [1, [-24, 0, 0]]);
        return fighting(R, 1.2 * wind, 1.1 * hit, { c: keys<V3>(t, [0, g.c], [h * 0.62, [0.52, 1.52, -0.16]], [h, [0.16, 1.24, 0.56]], [h + 0.18, [-0.16, 1.06, 0.40]], [1, g.c]), rot: turn, pole: [1, -0.4, -0.4] });
      }
      if (long) return fighting(R, wind, hit, { c: keys<V3>(t, [0, g.c], [h * 0.62, [0.33, 1.62, -0.14]], [h, [0.13, 1.56, 0.50]], [h + 0.14, [0.14, 1.52, 0.46]], [1, g.c]), rot: rot([0, g.rot![0]], [h * 0.62, 78], [h, levelled + 4], [h + 0.14, levelled + 6], [1, g.rot![0]]), pole: [1, -0.1, -0.5] });
      return fighting(R, wind, hit, { c: keys<V3>(t, [0, g.c], [h * 0.62, [0.32, 1.72, -0.10]], [h, [0.12, 1.33, 0.52]], [h + 0.16, [-0.06, 0.98, 0.42]], [1, g.c]), rot: rot([0, g.rot![0]], [h * 0.62, -52], [h, 72], [h + 0.16, 122], [1, g.rot![0]]), pole: [1, -0.3, -0.4] });
    }
    case 'block': { const k = keys(t, [0, 0], [0.24, 1], [0.45, 0.8], [1, 0]), p = fighting(R, 0.5 * k, 0, g, { c: add(R.handL.c, [0.02, 0.05 + 0.13 * k, 0.02 - 0.05 * k]), rot: [-14 * k, 0, 0] }); return { ...p, pel: add(p.pel!, [0, -0.04 * k, -0.06 * k]) }; }
    case 'throw': { // a javelin: arm back, a long step of the hips, release high, then the next one from the shield hand
      const w = keys(t, [0, 0], [h * 0.68, 1], [h, 0], [1, 0]), f = keys(t, [0, 0], [h * 0.62, 0], [h, 1], [h + 0.16, 1], [1, 0]), c0 = carried(R, 0);
      return { pel: [0, -0.02 - 0.05 * w - 0.05 * f, -0.12 * w + 0.17 * f], pelR: [0, 28 * w - 14 * f, 0], chR: [-13 * w + 24 * f, 26 * w - 26 * f, -8 * w + 6 * f], hdR: [8 * w - 14 * f, -44 * w + 34 * f, 0],
        hR: { c: keys<V3>(t, [0, c0.c], [h * 0.34, [0.40, 1.52, -0.05]], [h * 0.68, [0.44, 1.66, -0.40]], [h, [0.22, 1.82, 0.34]], [h + 0.15, [-0.02, 1.12, 0.46]], [0.86, [-0.10, 1.14, 0.30]], [1, c0.c]), rot: rot([0, -76], [h * 0.34, -14], [h * 0.68, -10], [h, -4], [h + 0.15, 40], [0.86, -70], [1, -76]), pole: [1, -0.35, -0.5] },
        hL: { c: add(R.handL.c, [-0.05 * w, 0.14 * w, 0.10 * w - 0.10 * f]) }, fR: { p: add(STANCE_R, [0, 0.10 * f, 0.10 * f]), pitch: 48 * f, yaw: 30 * w }, fL: { p: add(STANCE_L, [0, 0.03 * w, 0.06]) }, p1: t < h || t > 0.86 };
    }
    case 'shoot': { // nock, draw to the cheek, hold, loose, then a hand over the shoulder for the next arrow
      const side = keys(t, [0, 0], [0.22, 1], [0.76, 1], [1, 0]), draw = t < h ? keys(t, [0.26, 0], [0.52, 1]) : 0, lift = 24 * side, tilt = about([0, 1.42, 0], rotX(-lift * D));
      const bow = apply(tilt, [-0.05, 1.45, 0.66]), aim = norm(dir(tilt, [0.02, 0, 1])), mid = apply(tilt, [-0.05, 1.45, 0.47]), cheek = apply(tilt, [0.045, 1.49, 0.02]), nock = lerp3(mid, cheek, draw), on = t > 0.22 && t < h;
      const k = keys(t, [0.06, 0], [0.26, 1], [0.74, 1], [0.94, 0]), restL = R.handL.c, restR = R.handR.c, q = lerp3(nock, add(nock, mul(aim, -0.03)), 1);
      const right = t < h ? keys<V3>(t, [0.02, restR], [0.22, q], [0.23, q]) : keys<V3>(t, [h, cheek], [h + 0.05, [0.20, 1.50, -0.14]], [0.86, [0.17, 1.62, -0.16]], [0.93, [0.27, 1.40, 0.10]], [1, restR]);
      return { pel: [0, -0.02 * side, 0], pelR: [0, 34 * side, 0], chR: [-6 * side, 30 * side, 0], hdR: [-6 * side, -58 * side, 0], fR: { p: lerp3(R.legR.c, [0.17, 0.085, -0.20], side), yaw: 40 * side }, fL: { p: R.legL.c },
        hL: { c: lerp3(restL, bow, k), rot: [-lift * k, 0, 0], world: true, pole: [-0.8, -0.5, -0.2] }, hR: { c: on ? q : right, world: true, pole: [0.9, 0.05, -0.6], ...(on || (t >= h && t < h + 0.05) ? { aim } : {}) },
        ...(on ? { nock, arrow: aim } : {}), p2: t < h || t > 0.86 };
    }
    case 'dieBack': case 'dieSpin': { // thrown off his feet: the knees go, he lands on his back, arms wide
      const spin = a === 'dieSpin' ? 1 : 0, e = keys(t, [0, 0], [0.22, 0.12], [0.72, 1]), bounce = t > 0.72 ? 0.035 * Math.sin(Math.PI * clamp((t - 0.72) / 0.2)) : 0, k = smooth(0.35, 0.78, t), y = keys(t, [0, -0.06], [0.22, -0.13], [0.5, -0.46], [0.72, -0.80]) + bounce, z = -0.52 * e;
      return fallen(R, { pel: [0.10 * spin * e, y, z], pelR: [-90 * e, 105 * spin * smooth(0, 0.55, t), 0], chR: [-18 * keys(t, [0, 0], [0.18, 1], [0.6, 0.4], [0.8, 0]), 14 * spin * (1 - e), 0], hdR: [keys(t, [0, 0], [0.2, 26], [0.62, 22], [0.78, -6], [1, -4]), 24 * k, 0], k,
        hR: { c: keys<V3>(t, [0, [0.31, 1.17, 0.12]], [0.25, [0.52, 1.52, 0.30]], [0.74, [0.66, 1.40, -0.06]], [1, [0.68, 1.36, -0.07]]), rot: [mix(20, flat, e), 0, -34 * k] }, hL: { c: keys<V3>(t, [0, R.handL.c], [0.25, [-0.46, 1.38, 0.34]], [0.74, [-0.60, 1.18, 0.02]], [1, [-0.62, 1.14, 0.0]]), rot: [0, -16 * k, 18 * k] },
        fR: [0.20, 0.10, -0.05], fL: [-0.19, 0.36, -0.05], kneeL: 1 });
    }
    case 'dieFront': { // onto his knees, then down on his face
      const e = keys(t, [0, 0], [0.42, 0.10], [0.82, 1]), y = keys(t, [0, -0.06], [0.36, -0.42], [0.5, -0.43], [0.82, -0.75]), k = smooth(0.12, 0.42, t);
      return fallen(R, { pel: [0, y, keys(t, [0, 0], [0.4, 0.02], [0.82, 0.24])], pelR: [90 * e, 0, 0], chR: [keys(t, [0, 0], [0.2, 26], [0.5, 34], [0.85, -4], [1, 0]), 0, 0], hdR: [keys(t, [0, 0], [0.4, 34], [0.85, -10], [1, -8]), 42 * smooth(0.6, 0.85, t), 0], k,
        hR: { c: keys<V3>(t, [0, [0.31, 1.17, 0.12]], [0.35, [0.20, 1.10, 0.24]], [0.84, [0.46, 1.62, 0.05]], [1, [0.48, 1.64, 0.05]]), rot: [mix(30, flat, e), 0, -20 * e], pole: [1, -0.2, -0.2] }, hL: { c: keys<V3>(t, [0, R.handL.c], [0.35, [-0.34, 1.05, 0.26]], [0.84, [-0.60, 1.34, 0.07]], [1, [-0.62, 1.34, 0.07]]), rot: [0, 0, 24 * e], pole: [-1, -0.2, -0.2] },
        fR: [0.13, 0.16, -0.10], fL: [-0.13, 0.19, -0.18], knees: smooth(0.1, 0.36, t) * (1 - smooth(0.5, 0.84, t)) });
    }
    case 'dieSide': { // folds over the wound, sinks, and rolls onto his right side
      const e = keys(t, [0, 0], [0.4, 0.12], [0.8, 1]), y = keys(t, [0, -0.06], [0.38, -0.40], [0.55, -0.50], [0.8, -0.70]), k = smooth(0.2, 0.75, t);
      return fallen(R, { pel: [keys(t, [0, 0], [0.4, 0.06], [0.8, 0.34]), y, keys(t, [0, 0], [0.4, -0.12], [0.8, -0.10])], pelR: [14 * (1 - e), 0, -86 * e], chR: [keys(t, [0, 0], [0.25, 40], [0.6, 34], [1, 26]), 0, 0], hdR: [keys(t, [0, 0], [0.3, 26], [1, 14]), 0, 0], k,
        hR: { c: keys<V3>(t, [0, [0.31, 1.17, 0.12]], [0.3, [0.10, 1.12, 0.22]], [0.8, [0.21, 1.36, 0.44]], [1, [0.21, 1.38, 0.46]]), rot: [mix(30, 78, e), 0, 0] }, hL: { c: keys<V3>(t, [0, R.handL.c], [0.3, [-0.12, 1.12, 0.26]], [0.8, [0.02, 1.08, 0.36]], [1, [0.06, 1.06, 0.38]]), rot: [0, 0, 0] },
        fR: [0.12, 0.34, 0.02], fL: [-0.06, 0.26, 0.26], kneeL: 1, kneeR: 1 });
    }
    case 'riseBack': case 'riseFront': { // up through one knee
      const back = a === 'riseBack', lie = act(R, back ? 'dieBack' : 'dieFront', 1), up = R.stance === 'pillar' || R.stance === 'maul' || R.stance === 'bolt' ? { ...act(R, 'guard', 0), both: undefined } : fighting(R, 0, 0, g), e = keys(t, [0, 0], [0.5, 0.62], [1, 1]), m = (x: V3 | undefined, y: V3 | undefined): V3 => lerp3(x ?? [0, 0, 0], y ?? [0, 0, 0], e), hump = Math.sin(Math.PI * clamp(t / 0.9));
      const ft = (x: FootPose, y: FootPose): FootPose => ({ p: add(lerp3(x.p, y.p, smooth(0.05, 0.6, t)), [0, 0.05 * hump, 0]), pitch: (y.pitch ?? 0) * e, knee: lerp3([0, 0.9, 0.6], [0, 0, 1], e) });
      return { pel: m(lie.pel, up.pel), pelR: add(m(lie.pelR, up.pelR), [back ? 30 * hump : 0, 0, 0]), chR: add(m(lie.chR, up.chR), [26 * hump, 0, 0]), hdR: m(lie.hdR, up.hdR), hR: lie.hR!.aim ? { c: m(lie.hR!.c, up.hR!.c), aim: m(lie.hR!.aim, up.hR!.aim), edge: m(lie.hR!.edge ?? [0, 0, 1], up.hR!.edge) } : { c: m(lie.hR!.c, up.hR!.c), rot: m(lie.hR!.rot, up.hR!.rot) }, hL: { c: m(lie.hL!.c, up.hL?.c ?? R.handL.c), rot: m(lie.hL!.rot, up.hL?.rot) }, fR: ft(lie.fR!, up.fR!), fL: ft(lie.fL!, up.fL!), p1: true, p2: true, ...(R.stance === 'bolt' && { mach: { ...SLUNG, sword: true } }) };
    }
    default: return {};
  }
}
/** A falling man: his feet leave the ground they stood on and follow his body (k from 0 to 1). */
function fallen(R: Rig, f: { pel: V3; pelR: V3; chR: V3; hdR: V3; k: number; hR: HandPose; hL: HandPose; fR: V3; fL: V3; kneeR?: number; kneeL?: number; knees?: number }): Pose {
  const body = about(R.pelvis, euler(f.pelR), f.pel), foot = (rel: V3, from: V3, bend: number, s: number): FootPose => {
    const kneel = f.knees ?? 0, p = lerp3(from, apply(body, rel), f.k), q: V3 = [p[0], Math.max(p[1], 0.07), p[2] - 0.30 * kneel];
    return { p: lerp3(p, [q[0], 0.10, q[2]], kneel), loose: f.k > 0.5, pitch: 50 * f.k, knee: lerp3([s * 0.12, 0, 1], dir(body, [s * 0.35, bend * 0.2, 1]), f.k) };
  };
  return { pel: f.pel, pelR: f.pelR, chR: f.chR, hdR: f.hdR, hR: f.hR, hL: f.hL, fR: foot(f.fR, STANCE_R, f.kneeR ?? 0, 1), fL: foot(f.fL, STANCE_L, f.kneeL ?? 0, -1), cloak: 0, p1: true, p2: R.weapon !== 'bow' && R.weapon !== 'javelin' };
}

/** A horse archer in the saddle: his hips stay with the horse and the rest of him turns to the shot. */
function bowman(R: Rig, a: Action, t: number, base: Pose): Pose {
  const seat = (v: V3): V3 => add(v, [0, R.pelvis[1] - 0.94, R.pelvis[2]]), T = ACTIONS[a], h = T.hit / T.s;
  if (a === 'guard' || a === 'strikeA' || a === 'strikeB') { // the bow away from the horse, the curved sword out
    const g: HandPose = { c: seat([0.38, 1.18, 0.12]), ...swung(12, 0.12) }, wind = keys(t, [0, 0], [h * 0.6, 1], [h, 0]), hit = keys(t, [0, 0], [h * 0.58, 0], [h, 1], [h + 0.14, 0.9], [1, 0]); if (a === 'guard') return { ...base, p2: false, sword: true, hR: g, chR: [8, 0, 0] };
    const down = a === 'strikeA', hR: HandPose = down ? { c: keys<V3>(t, [0, seat([0.38, 1.18, 0.12])], [h * 0.6, seat([0.42, 1.74, -0.10])], [h, seat([0.40, 1.22, 0.46])], [h + 0.16, seat([0.42, 0.98, 0.24])], [1, seat([0.38, 1.18, 0.12])]), ...swung(keys(t, [0, 12], [h * 0.6, -62], [h, 88], [h + 0.16, 128], [1, 12]), 0.14), pole: [1, -0.2, -0.4] }
      : { c: keys<V3>(t, [0, seat([0.38, 1.18, 0.12])], [h * 0.6, seat([0.10, 1.46, 0.36])], [h, seat([0.46, 1.34, 0.44])], [h + 0.16, seat([0.62, 1.22, 0.02])], [1, seat([0.38, 1.18, 0.12])]), aim: keys<V3>(t, [0, [0.12, 0.98, 0.2]], [h * 0.6, [-0.7, 0.7, 0.1]], [h, [0.35, 0.05, 1]], [h + 0.16, [0.9, -0.15, -0.35]], [1, [0.12, 0.98, 0.2]]), edge: keys<V3>(t, [0, [0, -0.2, 1]], [h * 0.6, [0.6, 0.5, 0.6]], [h, [1, -0.2, -0.3]], [h + 0.16, [-0.3, -0.2, -1]], [1, [0, -0.2, 1]]), pole: [1, -0.5, -0.3] };
    return { ...base, p2: false, sword: true, chR: [8 + 14 * hit - 6 * wind, (down ? 10 : -14) * wind - (down ? 16 : -22) * hit, -14 * keys(t, [0, 0], [h, 1], [1, 0])], hR };
  }
  const to = SHOTS[a as keyof typeof SHOTS] ?? 0, th = to * D, side = keys(t, [0, 0], [0.30, 1], [0.74, 1], [1, 0]), draw = t < h ? keys(t, [0.32, 0], [0.55, 1]) : 0, on = t > 0.25 && t < h;
  const turn = to > 60 ? 96 : to > 20 ? 92 : Math.max(-108, to + 62), lift = 11 * D, d: V3 = [Math.sin(th) * Math.cos(lift), Math.sin(lift), Math.cos(th) * Math.cos(lift)], off: V3 = [Math.cos(th), 0, -Math.sin(th)]; // off: to the right of the arrow
  const lean = to < -120 ? -9 : to < -60 ? -2 : 5, pelR: V3 = [0, 0.40 * turn * side, 0], chR: V3 = [mix(4, lean, side), 0.60 * turn * side, (to < -120 ? 6 : 0) * side], ch = chain(about(R.waist, euler(chR)), about(R.pelvis, euler(pelR))), // the hips give, or his waist is wrung like a cloth
     shL = apply(ch, R.armL.a), neck = apply(ch, add(R.neck, [0, 0.10, 0.02])), cheek = add(neck, add(mul(off, 0.062), mul(d, 0.035)));
  let far = 0.72; while (far > 0.42 && Math.hypot(...sub(add(cheek, mul(d, far)), shL)) > 0.56) far -= 0.01;
  // the bow stands across the arrow, its top tipped to the right a little, as it has to be over a horse's back
  const bow = add(cheek, mul(d, far)), up = norm(add([0, 1, 0], mul(off, 0.30))), g = norm(sub(up, mul(d, dot(up, d)))), mid = add(bow, mul(d, -HORN.brace)), nock = lerp3(mid, cheek, draw), k = keys(t, [0.05, 0], [0.30, 1], [0.76, 1], [0.97, 0]), restR = R.handR.c, case_ = apply(ch, seat([0.27, 1.10, -0.10])), loose = apply(ch, seat([0.40, 1.46, -0.22]));
  const right = t < h ? keys<V3>(t, [0, restR], [0.10, case_], [0.14, case_], [0.25, nock], [0.26, nock]) : keys<V3>(t, [h, cheek], [h + 0.06, loose], [0.80, apply(ch, seat([0.36, 1.20, 0.0]))], [1, restR]), hold = on || (t >= h && t < h + 0.04);
  return { ...base, pelR, chR, hdR: [mix(-3, -lean * 0.7, side), Math.max(-78, Math.min(20, to - turn)) * side, 0], p2: t > 0.12 && t < h,
    hL: { c: lerp3(R.handL.c, bow, k), aim: norm(lerp3(R.handL.g, g, k)), edge: norm(lerp3([0, 0, 1], d, k)), world: true, pole: [-0.7, -0.7, -0.2] },
    hR: { c: on ? nock : right, world: true, pole: [0.9, 0.15, -0.6], ...(hold ? { aim: d } : {}) }, ...(on ? { nock, arrow: d } : {}) };
}

/** A rider's actions. The horse's legs come from its gait except when it falls. */
function mounted(R: Rig, a: Action, t: number, out: Float32Array, o: number): void {
  const T = ACTIONS[a], h = T.hit / T.s, y = R.pelvis[1] - 0.94, z = R.pelvis[2], at = (v: V3): V3 => add(v, [0, y, z]), stand = horseGait(R, 0, 0.1), base = riding(R, 0, 0.1, stand);
  const low = at([0.36, 1.06, 0.06]), lance = R.stance === 'rideLance', held = lance ? -3 : 20, rest: HandPose = { c: low, rot: [lay(R, held, 6), 0, 0] }; // held: how far below level the point is on guard
  if (a === 'fallL' || a === 'fallR') { // the forelegs buckle, horse and rider go down on one side, the rider is thrown clear
    const s = a === 'fallL' ? 1 : -1, H = R.horse!, k = H.k, roll = keys(t, [0, 0], [0.28, 0.10], [0.72, 1], [0.82, 0.97], [1, 1]), nose = keys(t, [0, 0], [0.3, 17], [0.7, 0]), drop = keys(t, [0, 0], [0.3, -0.24], [0.72, -0.80], [1, -0.80]);
    const body = about([0, 1.1 * k, 0], euler([nose, 0, 88 * s * roll]), [-0.30 * s * roll, drop * k, 0.25 * smooth(0, 0.7, t)]), fold = smooth(0.05, 0.5, t);
    const feet = H.legs.map((l, i) => { const rel = add(l.c, [0, (i < 2 ? 0.34 : 0.22) * k * fold, (i < 2 ? -0.10 : 0.16) * k * fold]), q = lerp3(l.c, apply(body, rel), smooth(0.08, 0.6, t)); return { p: [q[0], Math.max(q[1], 0.08), q[2]] as V3, pitch: 50 * fold }; });
    solveHorse(R, out, o, { body, neck: keys(t, [0, 0], [0.3, -16], [0.75, 22]), head: 0, tail: 10, sway: 0, feet });
    const off = smooth(0.30, 0.86, t), seat = apply(body, R.pelvis), land: V3 = [-1.15 * s, 0.14, 0.75], arc = 0.28 * Math.sin(Math.PI * off), pel = add(lerp3(seat, land, off), [0, arc, 0]), turn: V3 = lerp3([nose, 0, 88 * s * roll], [-88, 35 * s, 0], off), me = about(R.pelvis, euler(turn), sub(pel, R.pelvis));
    const foot = (l: Limb, side: number): FootPose => ({ p: ((p: V3): V3 => [p[0], Math.max(p[1], 0.08), p[2]])(lerp3(apply(body, l.c), apply(me, add(R.pelvis, [side * 0.22, -0.80 + (side < 0 ? 0.20 : 0), side < 0 ? 0.14 : -0.02])), off)), loose: true, knee: dir(me, [side * 0.5, 0.2, 1]) });
    solve(R, out, o, { pel: sub(pel, R.pelvis), pelR: turn, chR: [keys(t, [0, 4], [0.3, 30], [0.7, -12], [1, 0]), 0, 0], hdR: [keys(t, [0, 0], [0.4, 20], [0.8, -8]), 20 * off, 0], hR: { c: lerp3(low, at([0.64, 1.42, -0.04]), off), rot: lerp3([lay(R, held, 4), 0, 0], [-Math.atan2(R.handR.g[2], R.handR.g[1]) / D, 0, -30], off) }, hL: { c: lerp3(R.handL.c, at([-0.62, 1.30, 0.0]), off), rot: [0, 0, 0] }, fR: foot(R.legR, 1), fL: foot(R.legL, -1), cloak: 0 });
    return;
  }
  solveHorse(R, out, o, stand);
  if (R.stance === 'rideBow') { solve(R, out, o, bowman(R, a, t, base)); return; }
  let wind = 0, hit = 0, hR = rest; const drop = -16 * keys(t, [0, 0], [h, 1], [1, 0]);
  if (a === 'strikeA' || a === 'strikeB') {
    wind = keys(t, [0, 0], [h * 0.6, 1], [h, 0]); hit = keys(t, [0, 0], [h * 0.58, 0], [h, 1], [h + 0.14, 0.9], [1, 0]);
    const lean = 6 + 14 * hit - 4 * wind, side = 16 * hit - 10 * wind + (lance ? 4 : 0) * hit; // side: undoes the turn of his chest, so the thrust passes beside the horse's head
    hR = a === 'strikeA' ? { c: keys<V3>(t, [0, low], [h * 0.6, at([0.42, 1.12, -0.26])], [h, at([0.32, 1.12, 0.60])], [1, low]), rot: [lay(R, keys(t, [0, held], [h, lance ? 3 : 24], [1, held]), lean), side, 0] }
      : { c: keys<V3>(t, [0, low], [h * 0.6, at([0.40, 1.68, -0.16])], [h, at([0.34, 1.42, 0.50])], [1, low]), rot: [lay(R, keys(t, [0, held], [h * 0.6, lance ? 6 : 28], [h, lance ? 10 : 34], [1, held]), lean), side, 0], pole: [1, -0.1, -0.5] };
  }
  solve(R, out, o, { ...base, chR: [6 + 14 * hit - 4 * wind, 10 * wind - 16 * hit, drop], hdR: [6 * hit, 8 * hit, -drop * 0.5], hR });
}

// ------------------------------------------------------------------ the table
export interface MotionTable {
  readonly id: FigureId; readonly bones: number; readonly rows: number;
  /** rows x bones x 12: a 3 by 4 matrix per bone, row by row. */ readonly data: Float32Array;
  readonly speeds: readonly number[]; readonly strides: readonly number[];
  /** First row and number of frames of each action this figure has. */ readonly at: Partial<Record<Action, readonly [number, number]>>;
  /** Seconds each action takes this figure, and when in it the blow lands. */ readonly time: Readonly<Record<Action, { readonly s: number; readonly hit: number }>>;
}
const MOUNTED: readonly Action[] = ['guard', 'strikeA', 'strikeB', 'fallL', 'fallR'];
const ON_FOOT: readonly Action[] = ['guard', 'strikeA', 'strikeB', 'block', 'dieBack', 'dieFront', 'dieSide', 'dieSpin', 'riseBack', 'riseFront'];

export function actionsOf(R: Rig): readonly Action[] { return R.stance === 'rideBow' ? [...MOUNTED, ...(Object.keys(SHOTS) as (keyof typeof SHOTS)[])] : R.horse ? MOUNTED : R.stance === 'bolt' ? [...ON_FOOT, 'shoot', 'plant', 'wind', 'aim', 'dieMachine'] : R.weapon === 'bow' ? [...ON_FOOT, 'shoot'] : R.weapon === 'javelins' ? [...ON_FOOT, 'throw'] : ON_FOOT; }

export function motionTable(id: FigureId): MotionTable {
  const R = rigOf(id), speeds: readonly number[] = R.horse ? HORSE_SPEEDS : FOOT_SPEEDS, acts = actionsOf(R), at: Partial<Record<Action, readonly [number, number]>> = {};
  let rows = speeds.length * STEPS; for (const a of acts) { at[a] = [rows, FRAMES[a]]; rows += FRAMES[a]; }
  const w = R.bones * 12, data = new Float32Array(rows * w);
  speeds.forEach((v, k) => { for (let i = 0; i < STEPS; i++) {
    const o = (k * STEPS + i) * w, ph = i / STEPS;
    if (R.horse) { const h = horseGait(R, v, ph); solveHorse(R, data, o, h); solve(R, data, o, riding(R, v, ph, h)); } else solve(R, data, o, stride(R, v, ph));
  } });
  for (const a of acts) { const [r, n] = at[a]!; for (let i = 0; i < n; i++) { const t = a === 'guard' || a === 'aim' ? i / n : i / (n - 1), o = (r + i) * w; if (R.horse) mounted(R, a, t, data, o); else solve(R, data, o, act(R, a, t)); } }
  return { id, bones: R.bones, rows, data, speeds, strides: speeds.map(R.horse ? horseStride : footStride), at, time: timesOf(R) };
}
export { MAN_BONES };
