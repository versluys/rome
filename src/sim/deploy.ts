// Setting up before the battle (issue #124): the zone of each side, and the nearest place in it where a unit can
// stand. Owned by the Sim agent. This file is geometry only and changes nothing; the orders are in battle.ts.
import type { DeployZone, Side } from '../shared/battle';
import { cos, hypot, sin } from './dmath';
import { clipLand, LATTICE, pointAt, roomAlong, steepAt, type Land } from './ground';
import { blocked, gateLine, nearWall, WALL_CLEAR, type Nav } from './walls';

/**
 * How far from the middle of the field a zone begins (metres). The front rank of the default armies stands about 78 m from it.
 * Bows reach 150 m, so on level ground a unit at the edge of its zone cannot shoot at an enemy on his default front, or at one at the edge of his own zone.
 */
export const ZONE_FRONT = 75;
/** The zones end this far inside the edges of the field (metres). */
export const ZONE_EDGE = 20;
/** However near to the middle an army list starts, a zone begins at least this far from it (metres). */
const ZONE_LEAST = 1;
/** A unit goes this much further to a place that is wide enough for all of it, rather than stand squeezed between steep slopes (metres). */
export const FIT_FAR = 40;
/** From the outermost men of a unit to the edge of its zone, and to the ground a wall keeps free (metres). */
const EDGE = 0.5;

/** The ground each side can reach before the battle: walls and the lines of the gates close it. Only in a battle with walls. */
export interface Pens {
  /** The walls of the battle and the lines of its gates. */ shut: Nav;
  /** The piece of open ground each lattice point belongs to, and the piece each side starts on. */
  of: Int32Array; n: number; half: number; own: [number, number];
}
/** A unit as the zones see it: its side, the middle it starts at, and half its depth. */
export interface Placed { readonly side: Side; readonly x: number; readonly z: number; readonly deep: number }

const index = (P: { n: number; half: number }, x: number, z: number): number => {
  const at = (v: number) => Math.max(0, Math.min(P.n - 1, Math.round((v + P.half) / LATTICE)));
  return at(z) * P.n + at(x);
};

export function readPens(nav: Nav | null, units: readonly Placed[], half: number): Pens | null {
  if (!nav) return null;
  const n = Math.round(2 * half / LATTICE) + 1, of = new Int32Array(n * n).fill(-1);
  const P: Pens = { shut: { ...nav, segs: [...nav.segs, ...nav.gates.map(gateLine)] }, of, n, half, own: [0, 0] };
  const at = (k: number): [number, number] => [k % n * LATTICE - half, (k - k % n) / n * LATTICE - half];
  let id = 0;
  for (let s = 0; s < n * n; s++) {
    if (of[s] !== -1) continue;
    const todo = [s]; of[s] = id;
    while (todo.length) {
      const k = todo.pop()!, i = k % n, [x, z] = at(k);
      for (const o of [i ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) {
        if (o < 0 || o >= n * n || of[o] !== -1) continue;
        const [ox, oz] = at(o);
        if (!blocked(P.shut, x, z, ox, oz)) { of[o] = id; todo.push(o); }
      }
    }
    id++;
  }
  for (const side of [0, 1] as const) {
    const count = new Array<number>(id).fill(0);
    for (const u of units) if (u.side === side) count[of[index(P, u.x, u.z)]!]!++;
    P.own[side] = count.indexOf(Math.max(...count));
  }
  return P;
}

/**
 * The two zones: equal rectangles, each on its side's half. An army list that starts nearer to the middle than ZONE_FRONT moves both of
 * them up as far. Where a wall keeps the armies apart, side 1 is the defender: its zone is all the ground inside, up to the wall.
 */
export function layZones(units: readonly Placed[], pens: Pens | null, half: number): [DeployZone, DeployZone] {
  let front = ZONE_FRONT;
  for (const u of units) front = Math.min(front, (u.side === 0 ? -u.z : u.z) - u.deep - EDGE);
  front = Math.max(ZONE_LEAST, front);
  const e = half - ZONE_EDGE, zones: [DeployZone, DeployZone] = [{ x1: -e, z1: -e, x2: e, z2: -front }, { x1: -e, z1: front, x2: e, z2: e }];
  if (pens && pens.own[0] !== pens.own[1]) {
    let x1 = e, z1 = e, x2 = -e, z2 = -e;
    pens.of.forEach((id, k) => {
      if (id !== pens.own[1]) return;
      const x = k % pens.n * LATTICE - half, z = (k - k % pens.n) / pens.n * LATTICE - half;
      if (nearWall(pens.shut, x, z, WALL_CLEAR)) return;
      x1 = Math.min(x1, x); x2 = Math.max(x2, x); z1 = Math.min(z1, z); z2 = Math.max(z2, z);
    });
    zones[1] = { x1: Math.max(-e, x1), z1: Math.max(-e, z1), x2: Math.min(e, x2), z2: Math.min(e, z2) };
  }
  return zones;
}

/** A unit that looks for a place: its side, the way it would face, half its width and depth to the edge of the outermost men, metres from file to file, and the fewest files it can narrow to. */
export interface Body { readonly side: Side; readonly a: number; readonly wide: number; readonly deep: number; readonly sp: number; readonly least: number }

/** Half of what the body takes of the field from west to east and from south to north. */
export function reach(b: Body): [number, number] {
  const c = Math.abs(cos(b.a)), s = Math.abs(sin(b.a));
  return [c * b.wide + s * b.deep + EDGE, s * b.wide + c * b.deep + EDGE];
}

/** Does the straight line from (x1, z1) to (x2, z2) touch a box round the origin that reaches `w` and `d` metres each way? */
function touches(x1: number, z1: number, x2: number, z2: number, w: number, d: number): boolean {
  let t0 = 0, t1 = 1;
  for (const [from, by, r] of [[x1, x2 - x1, w], [z1, z2 - z1, d]] as const) {
    if (Math.abs(by) < 1e-9) { if (Math.abs(from) > r) return false; continue; }
    const p = (-r - from) / by, q = (r - from) / by;
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
    if (t0 > t1) return false;
  }
  return true;
}

/** Keeps v between lo and hi, or in the middle of them if there is no room. */
const within = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/**
 * The nearest place to (x, z) in the zone where the body can stand: (x, z) itself if it can. Rather a little further off with room for all of
 * it. If there is none within FIT_FAR metres of the nearest place for its middle, that place, in the middle of what room there is. Null when there is nothing.
 */
export function spot(b: Body, x: number, z: number, zone: DeployZone, land: Land | null, pens: Pens | null, limit: number): [number, number] | null {
  const [ex, ez] = reach(b), c = cos(b.a), s = sin(b.a), size = hypot(b.wide, b.deep);
  const x1 = Math.max(-limit, zone.x1 + ex), x2 = Math.min(limit, zone.x2 - ex), z1 = Math.max(-limit, zone.z1 + ez), z2 = Math.min(limit, zone.z2 - ez);
  const px = within(x, x1, x2) + 0, pz = within(z, z1, z2) + 0;
  /** Can its middle stand here? */
  const middle = (mx: number, mz: number): boolean => {
    if (land && steepAt(land, mx, mz)) return false;
    if (!pens) return true;
    const k = index(pens, mx, mz);
    return pens.of[k] === pens.own[b.side] && !nearWall(pens.shut, mx, mz, WALL_CLEAR + EDGE)
      && !blocked(pens.shut, mx, mz, k % pens.n * LATTICE - pens.half, (k - k % pens.n) / pens.n * LATTICE - pens.half);
  };
  /** And all the rest of it? */
  const whole = (mx: number, mz: number): boolean => {
    if (pens) for (const w of pens.shut.segs) {
      const dx = w.x1 - mx, dz = w.z1 - mz, fx = dx + w.ux * w.len, fz = dz + w.uz * w.len;
      if (touches(dx * c - dz * s, dx * s + dz * c, fx * c - fz * s, fx * s + fz * c, b.wide + WALL_CLEAR + EDGE, b.deep + WALL_CLEAR + EDGE)) return false;
    }
    if (!land || !land.any || land.near[pointAt(land, mx, mz)]! > size + 2 * LATTICE) return true;
    const nw = Math.ceil(b.wide / (LATTICE / 4)), nd = Math.ceil(b.deep / (LATTICE / 4));
    for (let j = -nd; j <= nd; j++) for (let i = -nw; i <= nw; i++) {
      const lx = b.wide * i / nw, lz = b.deep * j / nd;
      if (steepAt(land, mx + lx * c + lz * s, mz - lx * s + lz * c)) return false;
    }
    // as much room as fitLand (battle.ts) wants, or it would move the unit when the battle starts
    return roomAlong(land, mx, mz, c, -s, b.wide + LATTICE) >= b.wide && roomAlong(land, mx, mz, -c, s, b.wide + LATTICE) >= b.wide;
  };
  if (middle(px, pz) && whole(px, pz)) return [px, pz];

  // rings of lattice points round it, for the nearest place of both kinds
  let near: [number, number] | null = middle(px, pz) ? [px, pz] : null, dn = near ? 0 : 1e9, full: [number, number] | null = null, df = 1e9;
  const i0 = Math.round(px / LATTICE), j0 = Math.round(pz / LATTICE), top = Math.ceil(2 * limit / LATTICE);
  for (let r = 0; r <= top; r++) {
    if ((r - 1) * LATTICE > Math.min(df, dn + FIT_FAR)) break;
    for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i += Math.abs(j - j0) === r ? 1 : 2 * r) {
      const qx = i * LATTICE, qz = j * LATTICE, d = hypot(qx - px, qz - pz);
      if (d >= df || d > dn + FIT_FAR || qx < x1 || qx > x2 || qz < z1 || qz > z2 || !middle(qx, qz)) continue;
      if (d < dn) { near = [qx, qz]; dn = d; }
      if (whole(qx, qz)) { full = [qx, qz]; df = d; }
    }
  }
  if (!near) return null;
  /** From a place that is good back towards the point he asked for, as far as it stays good. */
  const closer = ([qx, qz]: [number, number], good: (x: number, z: number) => boolean): [number, number] => {
    for (let k = LATTICE; k > 0.1; k /= 2) {
      const d = hypot(px - qx, pz - qz); if (d < 0.05) break;
      const t = Math.min(1, k / d), nx = qx + (px - qx) * t, nz = qz + (pz - qz) * t;
      if (good(nx, nz)) { qx = nx; qz = nz; }
    }
    return [qx, qz];
  };
  if (full && df <= dn + FIT_FAR) return closer(full, (qx, qz) => middle(qx, qz) && whole(qx, qz));
  const q = dn > 0 ? closer(near, middle) : near;
  if (!land) return q;
  // no room for all of it: to the middle of the room there is, where fitLand would lead it
  const max = b.wide + FIT_FAR, right = roomAlong(land, q[0], q[1], c, -s, max), left = roomAlong(land, q[0], q[1], -c, s, max);
  const need = Math.min(b.wide, Math.max(b.least * b.sp, right + left) / 2);
  const k = right < need ? -Math.min(need - right, Math.max(0, left - need)) : left < need ? Math.min(need - left, Math.max(0, right - need)) : 0;
  clipLand(land, q[0], q[1], within(q[0] + c * k, x1, x2), within(q[1] - s * k, z1, z2));
  return middle(land.x, land.z) ? [land.x, land.z] : q;
}
