// How a ship moves (#379): oars and wind give it its speed, and it turns in an arc. The battle and the line that is drawn before
// an order both use this, so the line never promises what the ship cannot do.
import { atan2, cos, hypot, PI, sin, TAU } from '../sim/dmath';
import { BREATH, CRAFT, DRIFT, EDGE, LAST, MAST, RUN_UP, SAIL, SEA, SPENT } from './ships';
import type { Navy, Point, Wind } from './types';

export interface Hull { x: number; z: number; heading: number; speed: number; readonly navy: Navy; hull: number; oars: [number, number]; /** The breath of the rowers. Left out: rested. */ fresh?: number }

export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
/** An angle brought between -PI and PI. */
export const round = (a: number): number => { const r = a - TAU * Math.round(a / TAU); return r > PI ? r - TAU : r < -PI ? r + TAU : r; };
export const toward = (s: { readonly x: number; readonly z: number }, p: Point): number => atan2(p[0] - s.x, p[1] - s.z);
export const away = (s: { readonly x: number; readonly z: number }, p: Point): number => hypot(p[0] - s.x, p[1] - s.z);

/** Speed on this heading as a share of the oars in a calm. Straight before the wind it is 1 + force * 0.6, straight against it 1 - force * 0.6. */
export const favor = (heading: number, w: Wind): number => 1 + 0.6 * w.force * cos(heading - w.to);
/** It still has oars. Without any it can only sail, or drift. */
export const rows = (s: { readonly oars: readonly [number, number] }): boolean => s.oars[0] + s.oars[1] > 0;
/** The mast stands and there is wind for it. */
export const sails = (s: { readonly hull: number }, w: Wind): boolean => s.hull > MAST && w.force >= 0.1;
/** The best speed this ship has on this heading, with the oars and the hull it has left. */
export const topSpeed = (s: Hull, w: Wind): number => !rows(s) ? (sails(s, w) ? SAIL * w.force * Math.max(0, cos(s.heading - w.to)) : 0) : CRAFT[s.navy].speed * favor(s.heading, w) * (0.25 + 0.375 * (s.oars[0] + s.oars[1])) * (0.55 + 0.0045 * s.hull) * (SPENT + (1 - SPENT) * (s.fresh ?? 1));
/** One step for the breath of the rowers. A full pull costs the most, and more yet against the wind. */
function breathe(s: Hull, share: number, w: Wind, dt: number): void {
  if (s.fresh === undefined) return;
  const { full, easy, rest, idle } = BREATH, costs = share <= idle ? 0 : share < 0.92 ? (share - idle) / (0.92 - idle) / easy : 1 / easy + (share - 0.92) / 0.08 * (1 / full - 1 / easy);
  s.fresh = clamp(s.fresh + (share <= idle ? (1 - share / idle) / rest : -costs * (1 + 0.5 * Math.max(0, 1 - favor(s.heading, w)))) * dt, 0, 1);
}
/** Radius of the circle it turns in at full speed, in metres. */
export const circle = (navy: Navy): number => CRAFT[navy].speed / CRAFT[navy].turn;

/** One step: the helm goes toward `heading`, or straight on when it is null, and the oars toward `share` of the best speed. */
export function row(s: Hull, heading: number | null, share: number, w: Wind, dt: number): void {
  if (!rows(s)) return sail(s, heading, share, w, dt);
  breathe(s, clamp(Math.abs(share), 0, 1), w, dt);
  const c = CRAFT[s.navy], want = topSpeed(s, w) * share, change = c.pull * dt * (want < s.speed ? 1.6 : 1);
  s.speed += clamp(want - s.speed, -change, change);
  // From a standstill one bank backs water, so it turns there too, but slowly. Lost oars pull it to the side they are missing on.
  const lack = s.oars[1] - s.oars[0], rate = c.turn * (0.45 + 0.55 * clamp(Math.abs(s.speed) / c.speed, 0, 1)) * dt;
  if (heading !== null && share !== 0) s.heading += clamp(round(heading - s.heading), -rate * clamp(1 - lack * 0.6, 0.2, 1), rate * clamp(1 + lack * 0.6, 0.2, 1));
  s.heading = round(s.heading);
  s.x = clamp(s.x + sin(s.heading) * s.speed * dt, -SEA[0], SEA[0]); s.z = clamp(s.z + cos(s.heading) * s.speed * dt, -SEA[1], SEA[1]);
}

/** Radius of the circle it turns in at this share of full speed. */
const bend = (navy: Navy, share: number): number => share * circle(navy) / (0.45 + 0.55 * share);
/** Radius of the circle that starts on its heading and goes through a point. */
function through(s: Hull, p: Point): number {
  const off = Math.abs(round(toward(s, p) - s.heading));
  return off < 0.12 || off > PI - 0.12 ? Infinity : away(s, p) / (2 * sin(off));
}
/**
 * The share of its best speed at which its turning circle still reaches a point. At full speed a ship would row round and round a point
 * that lies inside the circle, so it slows down as much as the turn needs, and no more.
 */
export function pace(s: Hull, p: Point, w: Wind): number {
  const c = CRAFT[s.navy], behind = Math.abs(round(toward(s, p) - s.heading)) > PI / 2;
  // A point behind it could be reached in a wide loop too, but a tight one is there sooner.
  const r = Math.min(through(s, p), behind ? away(s, p) / 2 : Infinity);
  if (r === Infinity) return 1;
  // A little less, to be sure. Lost oars make the turn wider.
  const k = r * 0.8 * (0.5 + 0.25 * (s.oars[0] + s.oars[1])) * c.turn, left = 1 - 0.55 * k / c.speed;
  return left <= 0 ? 1 : clamp(0.45 * k / left / Math.max(0.5, topSpeed(s, w)), 0.06, 1);
}

/** Takes off the points it has reached or passed, and the corners of a scribble that are too tight for any ship to round. */
export function passed(s: Hull, course: Point[]): void {
  const near = 8 + circle(s.navy) * 0.25;
  while (course.length) {
    const p = course[0]!, q = course[1], d = away(s, p);
    if (d < near || (q && through(s, p) < bend(s.navy, 0.3)) || (q && d < near * 4 && (s.x - p[0]) * (q[0] - p[0]) + (s.z - p[1]) * (q[1] - p[1]) > 0)) course.shift(); else break;
  }
}
/**
 * A course that ends on an enemy goes along with him: when he moves by `dx`, `dz` its end goes with him, and the points before it much less
 * the nearer they are to the ship, so that none runs away from it. The last stretch before him is not rowed by the line: there each ship steers for its own prey.
 */
export function follow(s: Hull, course: Point[], foe: { readonly x: number; readonly z: number }, dx: number, dz: number): void {
  let x = s.x, z = s.z, all = 0;
  const far = course.map(p => { all += hypot(p[0] - x, p[1] - z); [x, z] = p; return all; });
  all += hypot(foe.x - x, foe.z - z);
  course.forEach((p, i) => { const k = all > 1 ? far[i]! / all : 0; course[i] = onMap([p[0] + dx * k * k, p[1] + dz * k * k], 0); });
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

/** One step toward a point, as fast as `share` and the turn allow. */
export const steer = (s: Hull, p: Point, share: number, w: Wind, dt: number): void => row(s, toward(s, p), Math.min(share, pace(s, p, w)), w, dt);

/**
 * One step without oars. Under sail it goes before the wind and a little to each side of it, never against it, and the rudder only bites
 * while it moves. With its mast gone, in a calm, or without an order it drifts.
 */
function sail(s: Hull, heading: number | null, share: number, w: Wind, dt: number): void {
  const c = CRAFT[s.navy], under = heading !== null && share !== 0 && sails(s, w), change = 0.3 * dt;
  // The best it can do toward a place against the wind is to run across it.
  const to = under ? w.to + clamp(round(heading - w.to), -1.2, 1.2) : 0;
  s.speed += clamp((under ? topSpeed(s, w) : 0) - s.speed, -change, change);
  if (under) { const rate = c.turn * (0.25 + 0.75 * clamp(Math.abs(s.speed) / c.speed, 0, 1)) * dt; s.heading = round(s.heading + clamp(round(to - s.heading), -rate, rate)); }
  const drift = DRIFT * w.force;
  s.x = clamp(s.x + (sin(s.heading) * s.speed + sin(w.to) * drift) * dt, -SEA[0], SEA[0]); s.z = clamp(s.z + (cos(s.heading) * s.speed + cos(w.to) * drift) * dt, -SEA[1], SEA[1]);
}
/** One step along a course. How fast it may go it judges by the first point that is not right before it, or it would creep from one to the next. */
export function along(s: Hull, course: readonly Point[], w: Wind, dt: number, share = 0.92): void {
  const far = 2 * bend(s.navy, 0.5), judge = course.find(p => away(s, p) >= far) ?? course[course.length - 1]!;
  row(s, toward(s, carrot(s, course)), Math.min(share, pace(s, judge, w)), w, dt);
}

/** One step of a ship that is after another. After a ram it first makes room for a new run-up, but only for a few seconds (`room`). */
export function chase(s: Hull & { room: number }, foe: Prey, w: Wind, dt: number, share = 1): void {
  if (s.room > 0) {
    const d = away(s, [foe.x, foe.z]), ahead: Point = [s.x + sin(s.heading) * 60, s.z + cos(s.heading) * 60], [ax, az] = onMap(ahead), edge = ax !== ahead[0] || az !== ahead[1];
    s.room -= dt;
    if (d > CRAFT[s.navy].length * RUN_UP || edge) s.room = 0;
    // With the prey right ahead there is nothing to make room for.
    else if (Math.abs(round(toward(s, [foe.x, foe.z]) - s.heading)) > 0.8) return row(s, null, 1, w, dt);
  }
  steer(s, meet(s, foe, w), share, w, dt);
}
