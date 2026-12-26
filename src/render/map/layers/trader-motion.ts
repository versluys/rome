// A trade ship on its way (#316): what is kept of it from one frame to the next, the foam it leaves behind and how its yard is
// turned. Apart from traders.ts, which draws it, so that whoever moves the ships does not have to wait for the drawing.
import { TRADER } from './ship-size';

/** Marks of foam behind a ship, how far apart in lengths of it, and how long one lasts, seconds. */
export const MARKS = 14;
const GAP = 0.24;
export const LASTS_S = 1.5;

/** One ship as it is drawn. Whoever moves it writes in here, and nothing is made anew for a frame. */
export interface Trader {
  /** Km. */ x: number; z: number;
  /** Radians from north toward east. */ face: number;
  /** The yard, turned from square, and how far she leans in a turn, radians. */ brace: number; heel: number;
  /** 0 it lies still, 1 it is under way. */ way: number;
  /** Seconds, for the swell. */ clock: number;
  /** 1 full size, 0 gone. */ grow: number;
  /** 0 afloat, 1 gone under. */ sink: number;
  /** The foam behind it, the newest first: x, z and seconds, for each of `marks`. */ readonly foam: Float32Array; marks: number;
}
export const trader = (): Trader => ({ x: 0, z: 0, face: Math.PI / 2, brace: 0, heel: 0, way: 0, clock: 0, grow: 0, sink: 0, foam: new Float32Array(MARKS * 3), marks: 0 });
/** Km from bow to stern, for a metre of an army's man. */
export const lengthOf = (k: number): number => k * TRADER;

/** Leave foam behind a ship of `long` km that has moved. Told by the way it has come and not by time, so a fast one leaves no gaps. */
export function leaveFoam(b: Trader, long: number, dt: number): void {
  const f = b.foam, sx = b.x - Math.sin(b.face) * long * 0.42, sz = b.z - Math.cos(b.face) * long * 0.42, step = GAP * long;
  for (let i = 0; i < b.marks; i++) f[i * 3 + 2]! += dt;
  while (b.marks && f[b.marks * 3 - 1]! > LASTS_S) b.marks--;
  if (b.way < 0.08 || b.sink) return;
  if (b.marks && Math.hypot(sx - f[0]!, sz - f[1]!) > MARKS * step * 4) b.marks = 0; // it has been put somewhere else
  const ax = b.marks ? f[0]! : sx, az = b.marks ? f[1]! : sz, far = Math.hypot(sx - ax, sz - az), n = b.marks ? Math.min(MARKS, Math.floor(far / step)) : 1;
  for (let k = 1; k <= n; k++) {
    f.copyWithin(3, 0, (MARKS - 1) * 3);
    const t = b.marks ? 1 - ((n - k) * step) / Math.max(far, 1e-9) : 1;
    f[0] = ax + (sx - ax) * t; f[1] = az + (sz - az) * t; f[2] = 0;
    b.marks = Math.min(MARKS, b.marks + 1);
  }
}

/**
 * How far to turn the yard so that the sail is seen: a square sail stands across the ship, so from the south one that
 * sails east or west would show its edge. No yard turns farther than `MOST`. `was`: where it is now, so that it does not
 * swing back and forth when either side would do.
 */
const MOST = 0.8;
export function braceFor(heading: number, was: number): number {
  const off = (to: number): number => { let a = (to - heading) % (2 * Math.PI); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; }, clip = (a: number): number => Math.max(-MOST, Math.min(MOST, a)), a = off(Math.PI), b = off(0), near = Math.abs(a) < Math.abs(b) ? a : b;
  return Math.abs(Math.abs(a) - Math.abs(b)) < 0.35 && Math.abs(was) > 0.3 ? clip(Math.sign(was) * MOST) : clip(near);
}
