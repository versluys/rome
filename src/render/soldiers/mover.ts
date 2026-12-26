// Chooses what each man in a crowd is doing with his body (#207): walking, running, striking, throwing,
// falling, getting up. Reads the sim's speed, timers and state; changes nothing in it. For every man it
// writes the two motion rows and blends the figure's shader needs, and his mud and blood.
// Runs on sim time, so everything freezes when the battle is paused and replays the same way.
import type { SoldierView } from '../sim-view';
import { SHOTS, STEPS } from '../style/troops/motion';
import type { Action, MotionTable } from '../style/troops/motion';
import { Crew } from './crew';
import type { CrewPose } from './crew';
import { fallSign } from './knockdown';

/** Noise that is the same every time for the same man. */
export const rand = (i: number, k: number): number => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const near = (v: readonly number[], x: number): number => { let b = 0; for (let i = 1; i < v.length; i++) if (Math.abs(v[i]! - x) < Math.abs(v[b]! - x)) b = i; return b; };
/** x brought into -PI to PI. */
const turn = (x: number): number => x - Math.PI * 2 * Math.round(x / (Math.PI * 2));
const RIDING = Object.keys(SHOTS) as (keyof typeof SHOTS)[];
/** The horse archer's shot whose direction is nearest to `rel`, radians clockwise from the horse's nose. Far round on the right he turns over the left instead. */
export function shotFor(rel: number): keyof typeof SHOTS { const deg = turn(rel) * 180 / Math.PI; let best: keyof typeof SHOTS = 'shootB', d = 999; for (const a of RIDING) { const e = Math.abs(turn((deg - SHOTS[a]) * Math.PI / 180)); if (e < d) { d = e; best = a; } } return deg > 112 ? 'shootB' : best; }
const toward = (x: number, to: number, step: number): number => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));

/**
 * The first rows of a phalanx hold their spears level, and while the unit fights those behind the front row thrust too, over the
 * shoulders of the men before them (Eric, Dec 25). Only drawn: in the sim these points are the defence of the front (PHX_FRONT).
 */
export const PHALANX_ROWS = 3;
/** Seconds between two thrusts of a man in the rows behind the front, from the first to the first plus the second. */
const THRUST_S = [1.5, 1.6] as const;

/** What the mover needs from a crowd. */
export interface Body { readonly anim: Float32Array; readonly dirt: Float32Array; readonly size: Float32Array; readonly motion: MotionTable }

/** Something seen in the battle that leaves a mark on the ground or in the air. */
export interface Marks {
  /** A blow landed by man s. */ blow(s: SoldierView, i: number): void;
}

export class Mover {
  private readonly v: Float32Array; private readonly ph: Float32Array; private readonly level: Uint8Array; private readonly prev: Float32Array; private readonly fade: Float32Array;
  private readonly cd: Float32Array; private readonly mcd: Float32Array; private readonly lunge: Float32Array;
  private readonly act: (Action | null)[]; private readonly at: Float32Array; private readonly stall: Float32Array; private readonly wait: Float32Array;
  private readonly up: Float32Array; private readonly low: Float32Array; private readonly row: Float32Array;
  readonly mud: Float32Array; readonly blood: Float32Array;
  /** Which way each horse archer's horse is heading. The sim turns the man to his target when he shoots; the horse keeps its way (#359). */
  private readonly head: Float32Array | null;
  /** The time of each horse archer's last shot, where the sim tells it. */
  private readonly shot: Float32Array | null;
  /** How fast he gets muddy, and where on him the stains are: the same all his life. */ private readonly soils: Float64Array; private readonly stain: Float64Array;
  private readonly down0: Float32Array; private readonly downLast: Float32Array; private readonly dir: Int8Array;
  private seq = 0;
  /** Men with machines (#359); null for every other unit. */ private readonly crew: Crew | null;
  constructor(n: number, machines = false, archers = false) {
    this.head = archers ? new Float32Array(n).fill(NaN) : null; this.shot = archers ? new Float32Array(n).fill(NaN) : null;
    this.crew = machines ? new Crew(n) : null;
    const f = (): Float32Array => new Float32Array(n);
    this.v = f(); this.ph = f().map((_, i) => rand(i, 7)); this.level = new Uint8Array(n); this.prev = f(); this.fade = f(); this.cd = f(); this.mcd = f(); this.lunge = f();
    this.act = new Array<Action | null>(n).fill(null); this.at = f(); this.stall = f(); this.wait = f().map((_, i) => THRUST_S[1] * rand(i, 12)); this.up = f(); this.low = f(); this.row = f(); this.mud = f().map((_, i) => 0.05 + 0.07 * rand(i, 8)); this.blood = f();
    this.soils = Float64Array.from({ length: n }, (_, i) => 0.6 + 0.8 * rand(i, 9)); this.stain = Float64Array.from({ length: n }, (_, i) => rand(i, 11) * 9);
    this.down0 = f(); this.downLast = f(); this.dir = new Int8Array(n);
  }

  /** Lying from a knock-down: 1 on his face, -1 on his back, 0 not down. */
  lying(i: number): number { return this.downLast[i]! > 0 ? this.dir[i]! : 0; }

  /** Which way he is drawn: as the sim has him, or along his horse's way. */
  heading(i: number, s: SoldierView): number { const h = this.head?.[i]; return h === undefined || Number.isNaN(h) ? s.a : h; }

  /** Does he stand at a machine that is set up? Then it goes down with him. */
  atMachine(i: number): boolean { return !!this.crew?.planted(i); }

  /**
   * Man i this frame, dt sim seconds after the last. `mire` is how churned the ground under him is.
   * Returns true in the frame a rider's charge first knocks him down.
   */
  frame(i: number, s: SoldierView, b: Body, dt: number, mire: number, marks: Marks): boolean {
    const M = b.motion, mt = !!s.u.T.mounted, sp = Math.hypot(s.vx, s.vz), face = this.steer(i, s, sp, dt), fwd = s.vx * Math.sin(face) + s.vz * Math.cos(face), o = i * 4;
    // stride: the phase moves with the ground he covers, so a planted foot stays where it is
    const v = this.v[i]! + (sp - this.v[i]!) * Math.min(1, dt * 9); this.v[i] = v;
    let lv = this.level[i]!; const want = near(M.speeds, v);
    if (want !== lv && Math.abs(M.speeds[want]! - v) < 0.8 * Math.abs(M.speeds[lv]! - v)) { this.prev[i] = lv; this.fade[i] = 1; lv = want; this.level[i] = lv; }
    const cover = lv === 0 ? dt * 0.24 : ((fwd < -0.3 * sp ? -sp : sp) * dt) / (M.strides[lv]! * b.size[i]!);
    let ph = this.ph[i]! + cover; ph -= Math.floor(ph); this.ph[i] = ph;
    const step = Math.min(STEPS - 1, Math.floor(ph * STEPS)), gait = lv * STEPS + step;
    this.fade[i] = Math.max(0, this.fade[i]! - dt * 6);
    // dirt: mud from marching, more where the ground is churned; it dries off a clean man slowly
    const soil = (sp * 0.0011 * (1 + 5 * mire) + (s.state === 'fight' ? 0.0035 + 0.006 * mire : 0)) * dt; this.mud[i] = Math.min(0.5, this.mud[i]! + soil * this.soils[i]!);

    let hit = false, up = 0, low = 0, row = this.row[i]!, own: CrewPose | null = null;
    const cdNow = s.cd ?? 0, mcdNow = s.mcd ?? 0, ticking = cdNow < this.cd[i]! - 1e-6, aiming = mcdNow < this.mcd[i]! - 1e-6, struck = s.lunge > this.lunge[i]! + 0.3, loosed = mcdNow > this.mcd[i]! + 0.5;
    this.cd[i] = cdNow; this.mcd[i] = mcdNow; this.lunge[i] = s.lunge;
    if (struck) { marks.blow(s, i); if (rand(i, 20 + (this.seq++ & 1023)) < 0.35) this.blood[i] = Math.min(0.85, this.blood[i]! + 0.05); }
    const dn = s.down > 0 ? s.down : 0;
    if (dn > 0 && !mt) {
      this.crew?.down(i);
      if (dn > this.downLast[i]! + 1e-3) { hit = dn > this.downLast[i]! + 0.5; this.down0[i] = dn; this.dir[i] = fallSign(s.vx, s.vz, s.a); if (hit) this.mud[i] = Math.min(0.6, this.mud[i]! + 0.35); }
      this.downLast[i] = dn; this.act[i] = null;
      const face = this.dir[i]! > 0, since = this.down0[i]! - dn, rise = M.time.riseBack.s;
      if (dn < rise) row = this.pick(M, face ? 'riseFront' : 'riseBack', 1 - dn / rise);
      else row = this.pick(M, face ? 'dieFront' : 'dieBack', 0.18 + since / 0.42); // thrown: over in under half a second
      up = low = 1; this.up[i] = this.low[i] = Math.min(1, Math.max(this.up[i]!, since * 9));
    } else if (this.crew && (own = this.crew.frame(i, s, M, dt, v, loosed))) { // both hands and all his mind on the machine
      this.downLast[i] = 0; this.act[i] = null; row = own.a; up = 1; low = own.whole ? 1 : 1 - Math.min(1, Math.max(0, (v - 0.25) / 0.5)); this.up[i] = 1; this.low[i] = low;
    } else {
      this.downLast[i] = 0;
      const charge = (s.surge > 0 || (s.u.order?.kind === 'attack' && !this.head)) && v > (mt ? 5 : 3.2), phx = s.u.form === 'phalanx' && s.state !== 'rout', fight = s.state === 'fight' || charge || (phx ? s.rank < PHALANX_ROWS : s.u.form === 'wall' && s.rank === 0);
      this.advance(i, s, M, dt, ticking, struck, aiming, loosed);
      if (phx && fight && s.rank > 0 && s.state !== 'fight' && s.u.engaged && !this.act[i] && (this.wait[i] = this.wait[i]! - dt) <= 0) { // his turn to thrust
        this.act[i] = 'strikeA'; this.at[i] = 0; this.wait[i] = THRUST_S[0] + THRUST_S[1] * rand(i, 40 + (this.seq++ & 1023));
      }
      const a = this.act[i]!;
      if (a) { row = this.pick(M, a, this.at[i]! / M.time[a].s); up = 1; }
      else if (fight && s.state !== 'rout') { row = this.pick(M, 'guard', ph); up = 1; }
      low = up && !mt ? 1 - Math.min(1, Math.max(0, (v - 0.25) / 0.5)) : 0;
      this.up[i] = toward(this.up[i]!, up, dt * (a ? 11 : 6)); this.low[i] = toward(this.low[i]!, low, dt * 7);
    }
    this.row[i] = row;
    const A = b.anim, w = this.up[i]!, l = this.low[i]!;
    A[o] = gait;
    if (own?.whole) { A[o] = own.a; A[o + 1] = own.b; A[o + 2] = A[o + 3] = own.k; } // between two frames, so slow work runs smooth
    else if (w < 0.01 && l < 0.01) { A[o + 1] = this.prev[i]! * STEPS + step; A[o + 2] = A[o + 3] = this.fade[i]!; } // easing between two paces
    else { A[o + 1] = row; A[o + 2] = w; A[o + 3] = l; }
    b.dirt[o] = this.mud[i]!; b.dirt[o + 1] = this.blood[i]!; b.dirt[o + 2] = this.stain[i]!;
    return hit;
  }

  /** A horse archer's horse follows the way it goes and turns no faster than a horse can. */
  private steer(i: number, s: SoldierView, sp: number, dt: number): number {
    const H = this.head; if (!H) return s.a;
    const want = sp > 1.2 ? Math.atan2(s.vx, s.vz) : s.a, was = H[i]!;
    return (H[i] = Number.isNaN(was) ? want : was + Math.max(-5 * dt, Math.min(5 * dt, turn(want - was))));
  }
  /** The shot that points at the unit he shoots at. */
  private aimed(i: number, s: SoldierView): Action {
    const t = s.u.fireTarget ?? null, h = this.head![i]!;
    return shotFor(t ? Math.atan2(t.mx - s.x, t.mz - s.z) - h : s.a - h);
  }

  /** Start, run and end his current action. */
  private advance(i: number, s: SoldierView, M: MotionTable, dt: number, ticking: boolean, struck: boolean, aiming: boolean, loosed: boolean): void {
    const TIME = M.time, a = this.act[i]!, blow = a === 'strikeA' || a === 'strikeB', riding = !!this.head, miss: Action | null = this.crew ? null : riding ? (a && a in SHOTS ? (this.at[i]! < TIME.shootF.hit - 0.05 ? this.aimed(i, s) : a) : this.aimed(i, s)) : M.at.shoot ? 'shoot' : M.at.throw ? 'throw' : null;
    if (a) { this.at[i] = this.at[i]! + dt; if (this.at[i]! >= TIME[a].s) this.act[i] = null; }
    if (s.state === 'rout') { if (a !== 'block') this.act[i] = null; return; }
    // a blow is wound up so that it lands when the sim says it does
    const next: Action | null = struck || (ticking && !blow && s.cd > 0) ? rand(i, 30 + Math.floor((s.cd ?? 0) * 997) % 97) < 0.5 ? 'strikeA' : 'strikeB' : null;
    if (!next) { /* no blow of his is near */ }
    else if (struck && !(blow && Math.abs(this.at[i]! - TIME[a].hit) < 0.25)) { this.act[i] = next; this.at[i] = TIME[next].hit; }
    else if (ticking && !blow && s.cd > 0 && s.cd < TIME[next].hit) { this.act[i] = next; this.at[i] = TIME[next].hit - s.cd; }
    if (!miss) return;
    if (riding) {
      const r = s, t = r.shotT, was = this.shot![i]!;
      if (t !== undefined) { // the sim says when he shot and which way: his clock alone does not, it starts again when the captain calls
        this.shot![i] = Math.fround(t); if (Math.fround(t) > was) { this.act[i] = shotFor(r.shotA! - this.head![i]!); this.at[i] = TIME.shootF.hit; return; }
        if (loosed && this.act[i] && this.act[i]! in SHOTS && this.at[i]! < TIME.shootF.hit) { this.act[i] = null; return; }
      }
      if (this.act[i] && this.act[i]! in SHOTS) this.act[i] = miss; // he follows his mark round
    }
    const T = TIME[miss];
    if (loosed && this.act[i] === miss) { this.at[i] = T.hit; return; }
    if (this.act[i] === miss && this.at[i]! < T.hit) { // holds his aim until the sim lets fly; gives up if the target is gone
      this.at[i] = Math.min(this.at[i]!, T.hit - 0.03); this.stall[i] = aiming ? 0 : this.stall[i]! + dt; if (this.stall[i]! > 0.6) this.act[i] = null;
    } else if (!this.act[i] && aiming && s.mcd > 0 && s.mcd < T.hit && (riding || this.v[i]! < 1.2)) { this.act[i] = miss; this.at[i] = T.hit - s.mcd; this.stall[i] = 0; }
  }

  /** Raise the shield against a blow, if he is free to. */
  block(i: number, M: MotionTable): void { if (!this.act[i] && M.at.block && this.up[i]! > 0.6) { this.act[i] = 'block'; this.at[i] = 0; } }
  splash(i: number, k: number): void { this.blood[i] = Math.min(0.88, this.blood[i]! + k); }
  private pick(M: MotionTable, a: Action, t: number): number { const r = M.at[a]; if (!r) return M.at.guard![0]; return r[0] + Math.max(0, Math.min(r[1] - 1, Math.floor(t * r[1]))); }
}
