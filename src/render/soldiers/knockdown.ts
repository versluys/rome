// How a foot soldier knocked down by a charging rider is drawn (issue #95, sim rule #87).
// The sim gives each soldier `down`, the seconds he has left on the ground. The view remembers
// how long the knock-down was when it started, so it can draw the fall at the start and the
// getting up at the end. Pure functions, so the poses can be tested without a scene.

/** Seconds from standing to lying on the ground. A man thrown by a horse goes down fast. */
export const FALL_S = 0.22;
/** Seconds, at the end of his time down, that a man takes to get back on his feet. */
export const RISE_S = 0.55;
/** How far over a man lies, radians from upright: nearly flat, so he reads as down, not dead. */
export const LIE_PITCH = 1.45;
/** Height the body is lifted when lying, metres, so the figure lies on the ground and not in it. */
export const LIE_LIFT = 0.15;

/**
 * Which way a knocked-down man falls: 1 forward onto his face, -1 back onto his shoulders.
 * He falls the way the horse threw him, read from his velocity (vx, vz) against his facing a.
 * A man with no kick to read falls back, as a man charged from the front does.
 */
export function fallSign(vx: number, vz: number, a: number): 1 | -1 {
  const dot = vx * Math.sin(a) + vz * Math.cos(a);
  return dot > 0.05 ? 1 : -1;
}

/**
 * How far over a knocked-down man is, 0 standing to 1 lying, given how long his knock-down was
 * (total, seconds) and how long he has left (left, seconds). He falls over FALL_S, lies, then
 * gets up over the last RISE_S.
 */
export function downAmount(total: number, left: number): number {
  if (!(left > 0) || !(total > 0)) return 0;
  const f = Math.min(1, Math.max(0, total - left) / FALL_S);
  const fall = f * f; // speeds up as he goes over
  const r = Math.min(1, left / RISE_S);
  const rise = r * r * (3 - 2 * r); // eases off the ground and onto his feet
  return Math.min(fall, rise);
}

/** Highest a man is thrown off his feet by the horse, metres. */
export const THROW_H = 0.35;
/** Height above his lying pose while he is thrown, given seconds since the hit: a short arc over the fall. */
export function thrownHeight(since: number): number {
  if (!(since > 0) || since >= FALL_S) return 0;
  return THROW_H * Math.sin(Math.PI * since / FALL_S);
}
