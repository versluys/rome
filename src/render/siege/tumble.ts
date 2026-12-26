// How things break (#373): where a plank of the gate or a stone of the wall is, so many seconds after it came loose. Nothing is
// remembered from frame to frame. So a battle can be paused, sped up, replayed or looked at only at its end, and always looks the same.
import type { Col } from './shape';

const G = 9.81;
export type Quat = readonly [number, number, number, number];

export const turnAbout = (x: number, y: number, z: number, a: number): Quat => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; return [x * s, y * s, z * s, Math.cos(a / 2)]; };
/** First p, then q. */
export const after = (p: Quat, q: Quat): Quat => [
  q[3] * p[0] + q[0] * p[3] + q[1] * p[2] - q[2] * p[1], q[3] * p[1] - q[0] * p[2] + q[1] * p[3] + q[2] * p[0],
  q[3] * p[2] + q[0] * p[1] - q[1] * p[0] + q[2] * p[3], q[3] * p[3] - q[0] * p[0] - q[1] * p[1] - q[2] * p[2]];
/** Part of the way from a to b, the short way round. */
export function between(a: Quat, b: Quat, k: number): Quat {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -k : k, m = 1 - k, q = [a[0] * m + b[0] * s, a[1] * m + b[1] * s, a[2] * m + b[2] * s, a[3] * m + b[3] * s] as const, l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/** A block of this size, in one place, turned like this, as a matrix at offset o. */
export function put(b: Float32Array, o: number, x: number, y: number, z: number, q: Quat, w: number, h: number, d: number): void {
  const [qx, qy, qz, qw] = q, x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
  b[o] = (1 - yy - zz) * w; b[o + 1] = (xy + wz) * w; b[o + 2] = (xz - wy) * w; b[o + 3] = 0;
  b[o + 4] = (xy - wz) * h; b[o + 5] = (1 - xx - zz) * h; b[o + 6] = (yz + wx) * h; b[o + 7] = 0;
  b[o + 8] = (xz + wy) * d; b[o + 9] = (yz - wx) * d; b[o + 10] = (1 - xx - yy) * d; b[o + 11] = 0;
  b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
}

export interface Pose { x: number; y: number; z: number; q: Quat }
/** Something that comes loose, flies and lies where it fell. */
export interface Loose {
  /** Middle, before. */ readonly x: number; readonly y: number; readonly z: number; readonly q: Quat;
  /** Middle, at the end. */ readonly ex: number; readonly ey: number; readonly ez: number; readonly eq: Quat;
  /** Seconds until it comes loose, and how hard it is thrown up (metres a second). */ readonly wait: number; readonly up: number;
  /** Whole turns on the way, about this axis. */ readonly turns: number; readonly axis: readonly [number, number, number];
}
/** Seconds it is in the air: thrown up at `up` from its height, down to where it ends. */
export const airTime = (l: Pick<Loose, 'y' | 'ey' | 'up'>): number => (l.up + Math.sqrt(Math.max(0, l.up * l.up + 2 * G * (l.y - l.ey)))) / G;

/** Where it is t seconds after everything began to fall. */
export function loosePose(l: Loose, t: number): Pose {
  const s = t - l.wait; if (s <= 0) return { x: l.x, y: l.y, z: l.z, q: l.q };
  const T = airTime(l) || 1e-3, k = Math.min(1, s / T);
  if (k < 1) return { x: l.x + (l.ex - l.x) * k, y: l.y + l.up * s - 0.5 * G * s * s, z: l.z + (l.ez - l.z) * k, q: after(between(l.q, l.eq, k), turnAbout(...l.axis, l.turns * Math.PI * 2 * k)) };
  const b = s - T, hop = b < 0.3 ? 0.22 * Math.min(1, T) * Math.sin((b / 0.3) * Math.PI) : 0; // one small hop, and it lies still
  return { x: l.ex, y: l.ey + hop, z: l.ez, q: l.eq };
}
export const looseDone = (l: Loose): number => l.wait + airTime(l) + 0.3;

/** How far something upright has toppled about its foot, 0 to 1, t seconds after it began: slowly at first, then all at once, and it bounces a little. */
export function toppled(t: number, takes: number): number {
  if (t <= 0) return 0;
  const k = t / takes; if (k < 1) return 0.06 * k + 0.94 * k ** 3.2;
  const b = (t - takes) / 0.35; return b < 1 ? 1 - 0.06 * Math.sin(b * Math.PI) : 1;
}

/** A block, its size and color. */
export interface Block { readonly w: number; readonly h: number; readonly d: number; readonly col: Col }
