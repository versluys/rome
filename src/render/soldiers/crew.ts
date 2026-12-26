// What a man with a machine is doing (#359, Long Bolts): it is on his back while he walks, he sets it down
// when his unit stands, winds it after every shot, and takes it up again to march or to draw his sword.
// Reads the sim and changes nothing in it. The sim says how far a unit's machines are set up (`rested`);
// where it does not say, he sets his down as soon as he stands.
import type { SoldierView } from '../sim-view';
import type { MotionTable } from '../style/troops/motion';

/** Seconds to pack up in a hurry, when the enemy is on them. */
const DROP_S = 0.35;
/** Seconds one winding takes at the quickest and at the most leisurely. */
const WIND_S = [1.4, 5.6] as const;
const near = (x: number, to: number, step: number): number => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));

/** Two rows of the motion table and how far from the first to the second, and how much of it his legs follow. */
export interface CrewPose { a: number; b: number; k: number; /** False while his legs may be walking under it. */ whole: boolean }

export class Crew {
  /** 0 on his back, 1 on its post. */ private readonly set: Float32Array;
  /** 0 slack, 1 wound with a bolt on it. */ private readonly wound: Float32Array; private readonly rate: Float32Array;
  /** Seconds since he shot. */ private readonly since: Float32Array; private readonly clock: Float32Array; private readonly rested: Float32Array;
  private readonly out: CrewPose = { a: 0, b: 0, k: 0, whole: true };
  constructor(n: number) { const f = (v: number): Float32Array => new Float32Array(n).fill(v); this.set = f(1); this.wound = f(1); this.rate = f(0.3); this.since = f(99); this.clock = f(0).map((_, i) => (i * 0.618) % 1); this.rested = f(1); }

  /** Is his machine on its post? */
  planted(i: number): boolean { return this.set[i]! > 0.6; }
  /** Thrown to the ground: it is on his back again when he gets up. */
  down(i: number): void { this.set[i] = 0; this.wound[i] = 0; }

  /** His pose this frame, or null if the machine is on his back and he moves like anybody else. */
  frame(i: number, s: SoldierView, M: MotionTable, dt: number, v: number, loosed: boolean): CrewPose | null {
    const at = M.at, T = M.time, r = (s.u as unknown as { rested?: number }).rested, was = this.rested[i]!, hurry = s.state === 'fight' || s.state === 'rout' || s.u.engaged;
    let set = this.set[i]!;
    const stand = !hurry && v < (set > 0.5 ? 0.9 : 0.35) && (r === undefined || r >= 1 || r > was || (r === was ? r > 0 && set > 0.5 : r > 0.34)); // packing up, he lifts it in the last of the time the sim gives him
    if (r !== undefined) this.rested[i] = r;
    set = near(set, stand ? 1 : 0, dt / (stand ? T.plant.s : hurry ? DROP_S : T.plant.s * 0.75)); this.set[i] = set;
    this.since[i] = this.since[i]! + dt; this.clock[i] = (this.clock[i]! + dt / T.aim.s) % 1;
    const after = T.shoot.s - T.shoot.hit;
    if (loosed && set > 0.5) { this.since[i] = 0; this.wound[i] = 0; this.rate[i] = 1 / Math.min(WIND_S[1], Math.max(WIND_S[0], s.mcd - after - 0.4)); this.set[i] = set = 1; }
    if (set <= 0) { this.wound[i] = 0; this.rate[i] = 1 / 3; return null; }
    const o = this.out, show = (a: keyof typeof at, t: number, loop = false): CrewPose => { const [r0, n] = at[a]!, f = loop ? t * n : Math.min(1, Math.max(0, t)) * (n - 1), k = Math.min(n - 1, Math.floor(f)); o.a = r0 + k; o.b = r0 + (loop ? (k + 1) % n : Math.min(n - 1, k + 1)); o.k = f - k; o.whole = true; return o; };
    if (set < 1) { this.wound[i] = 0; const p = show('plant', set); p.whole = false; if (p.k > 0.5) p.a = p.b; p.b = p.a; return p; }
    if (this.since[i]! < after) return show('shoot', (T.shoot.hit + this.since[i]!) / T.shoot.s);
    if (this.wound[i]! < 1) { this.wound[i] = Math.min(1, this.wound[i]! + dt * this.rate[i]!); return show('wind', this.wound[i]!); }
    return show('aim', this.clock[i]!, true);
  }
}
