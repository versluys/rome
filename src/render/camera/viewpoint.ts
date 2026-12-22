// Where a first-person viewer stands inside a formation (#227). Plain numbers, no Babylon, so it can
// be tested without a browser. It only reads the unit; nothing here reaches the sim.
//
// Eric, Dec 22: the viewpoint goes to the centroid of the formation when he zooms in, and stays at
// that point of the formation, "not bouncing around between guys if the flank starts dying". So the
// centroid of the living men is used once, on entry. After that the point is held like this:
//   - Sideways it is fixed to the formation's anchor, the middle of its front, which the sim keeps in
//     place when men die. Losing a flank moves the centroid several metres; it does not move the anchor.
//   - Front to back it follows the body of the men, because on the march they trail the anchor.
//   - Between ticks it is carried along at the men's average speed, so it moves with the men around it,
//     and any gap to the point above is closed gently. When an order makes the sim re-centre the
//     anchor, the view glides instead of jumping.
//   - If the men leave the anchor behind (riders chasing a broken enemy do), the view goes with them. The
//     test is a centroid farther off than losing half the front could ever put it: a quarter of the front.
// A routing unit has no formation left, so the view is carried along with the crowd until it rallies.

/** What the viewpoint reads of a unit. UnitView has all of it. */
export interface Ridden {
  readonly state: string;
  /** Centre of the living men. */ readonly mx: number; readonly mz: number;
  /** The formation's anchor. */ readonly cx: number; readonly cz: number;
  /** Facing, radians. */ readonly a: number;
  /** Men in the front rank, and metres between files. */ readonly curFiles: number; readonly T: { readonly sp: number };
  readonly soldiers: readonly { readonly alive: boolean; readonly vx: number; readonly vz: number }[];
}

/** Seconds to close most of a gap between the view and its point of the formation, in ranks and in a rout. */
const SETTLE = 0.6, SETTLE_ROUT = 1.5;
/** The fastest the view glides to close a gap, on top of the men's own speed, metres a second. */
const GLIDE = 6;

export class Viewpoint {
  /** The point on the ground at the last tick, and how fast it is moving, metres and seconds. */
  x: number; z: number; vx = 0; vz = 0;
  /** Metres right of the anchor, across the front, where the viewer entered. */
  private readonly right: number;

  constructor(private readonly u: Ridden) {
    this.x = u.mx; this.z = u.mz;
    this.right = (u.mx - u.cx) * Math.cos(u.a) - (u.mz - u.cz) * Math.sin(u.a);
  }

  /** The point of the formation the view belongs at now. */
  private home(): [number, number] {
    const u = this.u;
    if (u.state !== 'ready') return [u.mx, u.mz];
    const s = Math.sin(u.a), c = Math.cos(u.a), dx = u.mx - u.cx, dz = u.mz - u.cz;
    const deep = dx * s + dz * c, mid = dx * c - dz * s, slack = u.curFiles * u.T.sp / 4 + 1;
    const right = Math.max(mid - slack, Math.min(mid + slack, this.right));
    return [u.cx + right * c + deep * s, u.cz - right * s + deep * c];
  }

  /** The sim has moved on by dt seconds. */
  advance(dt: number): void {
    if (dt <= 0) return;
    if (dt > 1) { [this.x, this.z] = this.home(); this.vx = this.vz = 0; return; } // the battle was skipped ahead
    let n = 0, vx = 0, vz = 0;
    for (const s of this.u.soldiers) if (s.alive) { n++; vx += s.vx; vz += s.vz; }
    if (n) { vx /= n; vz /= n; }
    const x0 = this.x, z0 = this.z, [hx, hz] = this.home();
    this.x += vx * dt; this.z += vz * dt;
    const gx = hx - this.x, gz = hz - this.z, gap = Math.hypot(gx, gz);
    if (gap > 0) {
      const k = Math.min(1 - Math.exp(-dt / (this.u.state === 'ready' ? SETTLE : SETTLE_ROUT)), GLIDE * dt / gap);
      this.x += gx * k; this.z += gz * k;
    }
    this.vx = (this.x - x0) / dt; this.vz = (this.z - z0) / dt;
  }

  /** The point `lead` seconds from the last tick (negative: before it), for frames drawn between ticks. */
  at(lead: number): [number, number] { return [this.x + this.vx * lead, this.z + this.vz * lead]; }
}

/**
 * Zooming on past a limit, to tell "I want in" (or out) from an ordinary zoom that happens to end at
 * the limit. Factors multiply up while they keep coming; a pause or a turn back starts over.
 */
export class ZoomPush {
  private sum = 1; private last = -Infinity;
  constructor(private readonly need = 1.7, private readonly gapMs = 700) {}
  /** by: how much further this step pushes, above 1. True once, when the push is far enough. */
  push(by: number, now: number): boolean {
    if (now - this.last > this.gapMs || by <= 1) this.sum = 1;
    this.last = now;
    if (by > 1) this.sum *= by;
    if (this.sum < this.need) return false;
    this.sum = 1; return true;
  }
}
