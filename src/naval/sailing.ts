// How a ship moves (#379): oars and wind give it its speed, and it turns in an arc. The battle and the line that is drawn before
// an order both use this, so the line never promises what the ship cannot do.
import { atan2, cos, hypot, PI, sin, TAU } from '../sim/dmath';
import { CRAFT, EDGE, LAST, RUN_UP, SEA } from './ships';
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
  s.x = clamp(s.x + sin(s.heading) * s.speed * dt, -SEA[0], SEA[0]); s.z = clamp(s.z + cos(s.heading) * s.speed * dt, -SEA[1], SEA[1]);
}

/** Takes off the points it has reached or passed. */
export function passed(s: Hull, course: Point[]): void {
  const near = 8 + circle(s.navy) * 0.25;
  while (course.length) {
    const p = course[0]!, q = course[1], d = away(s, p);
    if (d < near || (q && d < near * 4 && (s.x - p[0]) * (q[0] - p[0]) + (s.z - p[1]) * (q[1] - p[1]) > 0)) course.shift(); else break;
  }
}
/**
 * A course that ends on an enemy goes along with him: when he moves by `dx`, `dz` its end moves as much, and the points before it the less
 * the nearer they are to the ship. The last stretch before him is not rowed by the line: there each ship steers for its own prey.
 */
export function follow(s: Hull, course: Point[], foe: { readonly x: number; readonly z: number }, dx: number, dz: number): void {
  let x = s.x, z = s.z, all = 0;
  const far = course.map(p => { all += hypot(p[0] - x, p[1] - z); [x, z] = p; return all; });
  all += hypot(foe.x - x, foe.z - z);
  course.forEach((p, i) => { const k = all > 1 ? far[i]! / all : 0; course[i] = onMap([p[0] + dx * k, p[1] + dz * k], 0); });
  if (away(s, [foe.x, foe.z]) < LAST) course.length = 0;
  while (course.length && hypot(course[course.length - 1]![0] - foe.x, course[course.length - 1]![1] - foe.z) < LAST) course.pop();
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
type Prey = { readonly x: number; readonly z: number; readonly heading: number; readonly speed: number };
/** Seconds it looks ahead at the most: nobody knows what the other does after that. */
const AHEAD = 9;
/** Where to steer to meet something that keeps its heading and speed for the next moments. Always a place on the map. */
export function meet(s: Hull, foe: Prey, w: Wind): Point {
  // By the pace it will have, not by the one it has: a ship that has just stopped would aim far ahead of its prey, and swing back as it gathers way.
  const vx = sin(foe.heading) * foe.speed, vz = cos(foe.heading) * foe.speed, v = Math.max(2, (Math.max(0, s.speed) + topSpeed(s, w)) / 2);
  let p: Point = [foe.x, foe.z];
  for (let i = 0; i < 3; i++) { const t = Math.min(AHEAD, away(s, p) / v); p = [foe.x + vx * t, foe.z + vz * t]; }
  return onMap(p);
}
export const onMap = (p: Point, m = EDGE): Point => [clamp(p[0], m - SEA[0], SEA[0] - m), clamp(p[1], m - SEA[1], SEA[1] - m)];

/**
 * One step of a ship that is after another. It turns hard at half pace, which makes its circle small, and pulls when its bow points at
 * the prey. Only when it lies too close to gather way does it row on first (`opens`), and no farther than it needs.
 */
export function chase(s: Hull & { opens: boolean }, foe: Prey, w: Wind, dt: number): void {
  const p = meet(s, foe, w), to = toward(s, p), off = Math.abs(round(to - s.heading)), d = away(s, [foe.x, foe.z]), run = CRAFT[s.navy].length * RUN_UP;
  if (s.opens) { if (d > run) s.opens = false; } else if (d < run * 0.6 && off > 1) s.opens = true;
  // Rowing on, it still keeps off the edge of the map.
  const ahead: Point = [s.x + sin(s.heading) * 60, s.z + cos(s.heading) * 60], [ax, az] = onMap(ahead), edge = ax !== ahead[0] || az !== ahead[1];
  if (s.opens) row(s, edge ? toward(s, [0, 0]) : null, edge ? 0.5 : 1, w, dt);
  else row(s, to, off > 0.7 ? 0.5 : 1, w, dt);
}
