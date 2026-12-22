// First person (#227): the camera stands at eye level inside one formation, at the viewpoint in
// viewpoint.ts, and is carried by it. The player turns the head; only orders to the unit move it.
// This file works out where the eye is and where it looks. BattleCamera applies it to the camera.
import type { UnitView } from '../sim-view';
import { Viewpoint } from './viewpoint';

/** An eye and where it looks. yaw 0 is +z and grows clockwise, like a unit's facing; pitch is up. Radians, metres. */
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number }

/** Eye height on foot and in the saddle: the baked figures' eyes (style/troops/rig.ts). */
export const EYE_FOOT = 1.7, EYE_SADDLE = 2.28;
/** Men and horses this close to the eye are not drawn, so the view is never from inside one. */
export const CLEAR_FOOT = 0.55, CLEAR_SADDLE = 1.35;
/** How far the head tilts down and up, and the slight downward look on entry, which shows the ground to give orders on. */
const PITCH_MIN = -0.6, PITCH_MAX = 0.45, PITCH_START = -0.06;
/** Seconds to swoop in and out, and for the head to follow when the formation wheels. */
const SWOOP = 0.9, FOLLOW = 0.35;

export function turnBy(a: number, b: number): number { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; }
const ease = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
function blend(a: Pose, b: Pose, k: number): Pose {
  const m = (p: number, q: number): number => p + (q - p) * k;
  return { x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.z, b.z), yaw: a.yaw + turnBy(a.yaw, b.yaw) * k, pitch: m(a.pitch, b.pitch) };
}

export class FirstPerson {
  private readonly view: Viewpoint;
  /** Heading of the formation as the head follows it, and how far the player has turned from it. */
  private body: number; private look = 0; private pitch = PITCH_START;
  private wasReady: boolean; private lastA: number;
  private t = 0; private exit: { t: number; from: Pose; to: Pose } | null = null;

  constructor(readonly unit: UnitView, private readonly from: Pose, private readonly H: (x: number, z: number) => number) {
    this.view = new Viewpoint(unit); this.body = this.lastA = unit.a; this.wasReady = unit.state === 'ready';
  }

  get mounted(): boolean { return !!this.unit.T.mounted; }
  /** The ground under the viewer. */
  get x(): number { return this.view.x; }
  get z(): number { return this.view.z; }
  get yaw(): number { return this.body + this.look; }
  get leaving(): boolean { return this.exit !== null; }
  /** The swoop out has ended: the drone camera takes over. */
  get done(): boolean { return !!this.exit && this.exit.t >= 1; }

  /** Turn the head right and up, radians. */
  turn(right: number, up = 0): void {
    if (this.exit) return;
    this.look = turnBy(0, this.look + right); this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + up));
  }

  /** The sim has moved on by dt seconds. */
  advance(dt: number): void {
    this.view.advance(dt);
    // A unit that rallies is turned to the enemy in one tick. The player's view must not spin with it.
    const u = this.unit, ready = u.state === 'ready';
    if (ready && !this.wasReady) { const d = turnBy(this.lastA, u.a); this.body += d; this.look = turnBy(0, this.look - d); }
    this.wasReady = ready; this.lastA = u.a;
  }

  /** Swoop out to a drone pose. */
  leave(to: Pose, now: Pose): void { this.exit = { t: 0, from: now, to }; }

  /** Per frame, dt in real seconds. lead: battle seconds from the last tick to the moment drawn, 0 or below. */
  pose(dt: number, lead: number): Pose {
    if (this.exit) { this.exit.t = Math.min(1, this.exit.t + dt / SWOOP); return blend(this.exit.from, this.exit.to, ease(this.exit.t)); }
    this.body += turnBy(this.body, this.unit.a) * (1 - Math.exp(-dt / FOLLOW));
    this.t = Math.min(1, this.t + dt / SWOOP);
    const [x, z] = this.view.at(lead);
    const at: Pose = { x, y: this.H(x, z) + (this.mounted ? EYE_SADDLE : EYE_FOOT), z, yaw: this.yaw, pitch: this.pitch };
    return this.t < 1 ? blend(this.from, at, ease(this.t)) : at;
  }
}
