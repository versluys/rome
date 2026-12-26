// How a ship moves (#379): oars and wind give it its speed, and it turns in an arc. The battle and the line that is drawn before
// an order both use this, so the line never promises what the ship cannot do.
import { atan2, cos, hypot, PI, sin, TAU } from '../sim/dmath';
import { CRAFT } from './ships';
import type { Navy, Point, Wind } from './types';

export interface Hull { x: number; z: number; heading: number; speed: number; readonly navy: Navy; hull: number; oars: [number, number] }

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
/** An angle brought between -PI and PI. */
export const round = (a: number): number => { const r = a - TAU * Math.round(a / TAU); return r > PI ? r - TAU : r < -PI ? r + TAU : r; };
export const toward = (s: { readonly x: number; readonly z: number }, p: Point): number => atan2(p[0] - s.x, p[1] - s.z);
export const away = (s: { readonly x: number; readonly z: number }, p: Point): number => hypot(p[0] - s.x, p[1] - s.z);

/** Speed on this heading as a share of the oars in a calm. Straight before the wind it is 1 + force * 0.6, straight against it 1 - force * 0.6. */
export const favor = (heading: number, w: Wind): number => 1 + 0.6 * w.force * cos(heading - w.to);
/** The best speed this ship has on this heading, with the oars and the hull it has left. */
export const topSpeed = (s: Hull, w: Wind): number => CRAFT[s.navy].speed * favor(s.heading, w) * (0.25 + 0.375 * (s.oars[0] + s.oars[1])) * (0.55 + 0.0045 * s.hull);
/** Radius of the circle it turns in at full speed, in metres. */
export const circle = (navy: Navy): number => CRAFT[navy].speed / CRAFT[navy].turn;

/** One step: the helm goes toward `heading`, or straight on when it is null, and the oars toward `share` of the best speed. */
export function row(s: Hull, heading: number | null, share: number, w: Wind, dt: number): void {
  const c = CRAFT[s.navy], want = topSpeed(s, w) * share, change = c.pull * dt * (want < s.speed ? 1.6 : 1);
  s.speed += clamp(want - s.speed, -change, change);
  // From a standstill one bank backs water, so it turns there too, but slowly. Lost oars pull it to the side they are missing on.
  const lack = s.oars[1] - s.oars[0], rate = c.turn * (0.45 + 0.55 * clamp(Math.abs(s.speed) / c.speed, 0, 1)) * dt;
  if (heading !== null && share !== 0) s.heading += clamp(round(heading - s.heading), -rate * clamp(1 - lack * 0.6, 0.2, 1), rate * clamp(1 + lack * 0.6, 0.2, 1));
  s.heading = round(s.heading);
  s.x += sin(s.heading) * s.speed * dt; s.z += cos(s.heading) * s.speed * dt;
}

/** Takes off the points it has reached or passed. */
export function passed(s: Hull, course: Point[]): void {
  const near = 8 + circle(s.navy) * 0.25;
  while (course.length) {
    const p = course[0]!, q = course[1], d = away(s, p);
    if (d < near || (q && d < near * 4 && (s.x - p[0]) * (q[0] - p[0]) + (s.z - p[1]) * (q[1] - p[1]) > 0)) course.shift(); else break;
  }
}
/** The point on the rest of the course that it steers for: so far ahead that it cuts no corner it could round. */
export function carrot(s: Hull, course: readonly Point[]): Point {
  let left = 14 + Math.abs(s.speed) * 3, x = s.x, z = s.z;
  for (const p of course) {
    const d = hypot(p[0] - x, p[1] - z);
    if (d >= left) { const k = left / d; return [x + (p[0] - x) * k, z + (p[1] - z) * k]; }
    left -= d; [x, z] = p;
  }
  return course[course.length - 1]!;
}
/** Where to steer to meet something that keeps its heading and speed. */
export function meet(s: Hull, foe: { readonly x: number; readonly z: number; readonly heading: number; readonly speed: number }): Point {
  const vx = sin(foe.heading) * foe.speed, vz = cos(foe.heading) * foe.speed, v = Math.max(1.5, s.speed);
  let p: Point = [foe.x, foe.z];
  for (let i = 0; i < 3; i++) { const t = Math.min(25, away(s, p) / v); p = [foe.x + vx * t, foe.z + vz * t]; }
  return p;
}
