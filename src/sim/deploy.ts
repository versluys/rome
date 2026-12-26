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
/** A unit goes this much further to a place that is wide enough for all of it (metres). Beyond that it stands where it was put and is as narrow as the ground there, so it can be set up in a pass. */
export const FIT_FAR = 10;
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

/**
 * A unit that looks for a place: its side, the way it would face, its men, the files it wants and the fewest it can narrow to, and metres
 * from file to file, from rank to rank, and from a man's middle to his edge.
 */
export interface Body { readonly side: Side; readonly a: number; readonly men: number; readonly files: number; readonly least: number; readonly sp: number; readonly rk: number; readonly rad: number }
const deep = (b: Body, files: number): number => (Math.ceil(b.men / files) - 1) / 2 * b.rk + b.rad;

/** Half of what the body takes of the field from west to east and from south to north. */
export function reach(b: Body, files = b.files): [number, number] {
  const c = Math.abs(cos(b.a)), s = Math.abs(sin(b.a));
  const w = files * b.sp / 2, d = deep(b, files);
  return [c * w + s * d + EDGE, s * w + c * d + EDGE];
}

/** The part of the zone where the middle of the body can be when all of it is inside, with so many files: x1, x2, z1, z2. */
function roomIn(b: Body, files: number, zone: DeployZone, limit: number): readonly [number, number, number, number] {
  const [ex, ez] = reach(b, files);
  return [Math.max(-limit, zone.x1 + ex), Math.min(limit, zone.x2 - ex), Math.max(-limit, zone.z1 + ez), Math.min(limit, zone.z2 - ez)];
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
 * The nearest place to (x, z) in the zone where the body can stand: (x, z) itself if it can. Where steep ground or deep water leaves no room for
 * all of it within FIT_FAR metres more, the nearest place where it can stand narrower, in the middle of the room there is, as fitLand (battle.ts)
 * would have it. So it does not move by itself when the battle starts. Null when there is nothing. `limit`: no order leads further out than that.
 * The third number is the files it stands with there: fewer than it wants only if it is too wide for any place in the zone.
 */
export function spot(b: Body, x: number, z: number, zone: DeployZone, land: Land | null, pens: Pens | null, limit: number): [number, number, number] | null {
  const c = cos(b.a), s = sin(b.a), wide = b.files * b.sp / 2, far = deep(b, b.files), size = hypot(wide, far);
  /** The part of the zone where its middle can be, with so many files. */
  const room = (files: number) => roomIn(b, files, zone, limit);
  const [x1, x2, z1, z2] = room(b.files), px = within(x, x1, x2) + 0, pz = within(z, z1, z2) + 0;
  /** Can its middle stand here? */
  const middle = (mx: number, mz: number): boolean => {
    if (land && steepAt(land, mx, mz)) return false;
    if (!pens) return true;
    const k = index(pens, mx, mz);
    return pens.of[k] === pens.own[b.side] && !nearWall(pens.shut, mx, mz, WALL_CLEAR + EDGE)
      && !blocked(pens.shut, mx, mz, k % pens.n * LATTICE - pens.half, (k - k % pens.n) / pens.n * LATTICE - pens.half);
  };
  /** Is all of it clear of the walls and the lines of the gates? */
  const clearOfWalls = (mx: number, mz: number, files: number): boolean => {
    if (pens) for (const w of pens.shut.segs) {
      const dx = w.x1 - mx, dz = w.z1 - mz, fx = dx + w.ux * w.len, fz = dz + w.uz * w.len;
      if (touches(dx * c - dz * s, dx * s + dz * c, fx * c - fz * s, fx * s + fz * c, files * b.sp / 2 + WALL_CLEAR + EDGE, deep(b, files) + WALL_CLEAR + EDGE)) return false;
    }
    return true;
  };
  /** Can all of it stand here, as wide as it wants to be? */
  const whole = (mx: number, mz: number): boolean => {
    if (!clearOfWalls(mx, mz, b.files)) return false;
    if (!land || !land.any || land.near[pointAt(land, mx, mz)]! > size + 2 * LATTICE) return true;
    const nw = Math.ceil(wide / (LATTICE / 4)), nd = Math.ceil(far / (LATTICE / 4));
    for (let j = -nd; j <= nd; j++) for (let i = -nw; i <= nw; i++) {
      const lx = wide * i / nw, lz = far * j / nd;
      if (steepAt(land, mx + lx * c + lz * s, mz - lx * s + lz * c)) return false;
    }
    // as much room as fitLand wants
    return roomAlong(land, mx, mz, c, -s, wide + LATTICE) >= wide && roomAlong(land, mx, mz, -c, s, wide + LATTICE) >= wide;
  };
  /** From here a step or two to the middle of the room there is, where fitLand would leave it alone. Null if it does not come to rest. */
  const narrow = (mx: number, mz: number): [number, number] | null => {
    if (!land || !land.any) return null;
    for (let i = 0; i < 3; i++) {
      const right = roomAlong(land, mx, mz, c, -s, wide + 40), left = roomAlong(land, mx, mz, -c, s, wide + 40);
      const files = Math.min(b.files, Math.max(b.least, Math.floor((left + right) / b.sp))), need = files * b.sp / 2, R = room(files);
      const nx1 = Math.max(x1, R[0]), nx2 = Math.min(x2, R[1]), nz1 = Math.max(z1, R[2]), nz2 = Math.min(z2, R[3]);
      const k = right < need ? -Math.min(need - right, Math.max(0, left - need)) : left < need ? Math.min(need - left, Math.max(0, right - need)) : 0;
      // the room is measured in steps of half a lattice cell, so in a tight gap the middle is known to half of that
      if (Math.abs(k) < LATTICE / 4 && mx >= nx1 && mx <= nx2 && mz >= nz1 && mz <= nz2) return clearOfWalls(mx, mz, files) ? [mx, mz] : null;
      clipLand(land, mx, mz, within(mx + c * k, nx1, nx2), within(mz - s * k, nz1, nz2));
      if (!middle(land.x, land.z)) return null;
      mx = land.x; mz = land.z;
    }
    return null;
  };
  /** It does not fit anywhere: a tenth narrower, until it does. */
  const slimmer = () => (b.files > b.least ? spot({ ...b, files: Math.max(b.least, Math.floor(b.files * 0.9)) }, x, z, zone, land, pens, limit) : null);
  if (x1 > x2 || z1 > z2) { const p = slimmer(); if (p) return p; }
  if (middle(px, pz) && whole(px, pz)) return [px, pz, b.files];

  // the point itself, and then rings of lattice points round it: the nearest place of each kind, and the nearest for only its middle
  let near: [number, number] | null = null, slim: [number, number] | null = null, full: [number, number] | null = null, dn = 1e9, ds = 1e9, df = 1e9;
  const look = (qx: number, qz: number): void => {
    const d = hypot(qx - px, qz - pz);
    if (d >= df || d > ds + FIT_FAR || qx < x1 || qx > x2 || qz < z1 || qz > z2 || !middle(qx, qz)) return;
    if (d < dn) { near = [qx, qz]; dn = d; }
    if (whole(qx, qz)) { full = [qx, qz]; df = d; }
    if (d < ds) { const p = narrow(qx, qz), dp = p ? hypot(p[0] - px, p[1] - pz) : 1e9; if (dp < ds) { slim = p; ds = dp; } }
  };
  look(px, pz);
  const i0 = Math.round(px / LATTICE), j0 = Math.round(pz / LATTICE), top = Math.ceil(2 * limit / LATTICE);
  for (let r = 0; r <= top && (r - 1) * LATTICE <= Math.min(df, ds + FIT_FAR); r++) {
    for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i += Math.abs(j - j0) === r ? 1 : 2 * r) look(i * LATTICE, j * LATTICE);
  }
  /** From a good place back towards the point he asked for, as far as `good` finds one. */
  const closer = ([qx, qz]: [number, number], good: (x: number, z: number) => [number, number] | null): [number, number] => {
    for (let k = LATTICE; k > 0.1; k /= 2) {
      const d = hypot(px - qx, pz - qz); if (d < 0.05) break;
      const t = Math.min(1, k / d), nx = qx + (px - qx) * t, nz = qz + (pz - qz) * t, p = middle(nx, nz) ? good(nx, nz) : null;
      if (p && hypot(p[0] - px, p[1] - pz) < d) [qx, qz] = p;
    }
    return [qx, qz];
  };
  if (full && df <= ds + FIT_FAR) return [...closer(full, (qx, qz) => (whole(qx, qz) ? [qx, qz] : null)), b.files];
  if (slim) return [...closer(slim, narrow), b.files];
  return slimmer() ?? (near && [...near as [number, number], b.files]);
}

/**
 * Where a unit stays that stands on bad ground and is not to leave it: (x, z), or only as far from there as it takes to have all its ranks in the
 * zone when it is as narrow as the room between the slopes. Null if it cannot stay there.
 */
export function stay(b: Body, x: number, z: number, zone: DeployZone, land: Land, limit: number): [number, number] | null {
  const c = cos(b.a), s = sin(b.a), wide = b.files * b.sp / 2, W = roomIn(b, b.files, zone, limit);
  let mx = within(x, W[0], W[1]), mz = within(z, W[2], W[3]);
  for (let i = 0; i < 4; i++) {
    if (steepAt(land, mx, mz)) return null;
    const side = roomAlong(land, mx, mz, c, -s, wide + 40) + roomAlong(land, mx, mz, -c, s, wide + 40);
    const R = roomIn(b, Math.min(b.files, Math.max(b.least, Math.floor(side / b.sp))), zone, limit);
    const x1 = Math.max(W[0], R[0]), x2 = Math.min(W[1], R[1]), z1 = Math.max(W[2], R[2]), z2 = Math.min(W[3], R[3]);
    if (x1 > x2 || z1 > z2) return null;
    if (mx >= x1 && mx <= x2 && mz >= z1 && mz <= z2) return [mx, mz];
    mx = within(mx, x1, x2); mz = within(mz, z1, z2);
  }
  return null;
}
