// Walls on the battlefield and the ways through them (issue #301). Owned by the Sim agent.
//
// A wall is a straight line on the ground. Nobody walks through it; missiles fly over it. A gate is the
// gap between the free ends of two walls. This file is geometry only: what blocks a line, how a man slides
// along a wall, and the shortest way round through the gates. The rules that use it are in battle.ts.
// A battle without walls has no Nav at all, so none of this runs.
import type { Wall } from '../shared/battle';
import { hypot } from './dmath';

/** How near the line of a wall a man's centre may come, metres. It leaves room to draw a wall 2 m thick, and takes this much off each side of a gate. */
export const WALL_CLEAR = 1.5;
/** Ends of walls nearer than this to another wall, or to the edge of the field, count as joined. Nobody fits through. */
export const WALL_JOIN = 3.5;
/** Two free ends further apart than this are open ground, not a gate. */
export const GATE_MAX = 90;
/** How far from a wall's corner or open end units walk when they go round it. */
const ROUND = 6;
/** The ground in front of a gate that a stop stands on, metres from the gate line. */
const BEFORE = 10;

interface Seg { x1: number; z1: number; len: number; ux: number; uz: number; nx: number; nz: number; minX: number; maxX: number; minZ: number; maxZ: number }
/** A gap in the wall: its centre, the direction along the gap (t), the direction through it (n), the room each side of the centre for a man's own centre (`half`), and its full width. */
export interface Gate {
  x: number; z: number; tx: number; tz: number; nx: number; nz: number; half: number; width: number;
  /** A gate that stands shut (#373): it keeps its place in the list, but no way leads through it. */ shut?: boolean;
}
/** A stop on the ways round: a gate (`gate`, else -1), the ground just before one (`by`, else -1), or a corner. */
interface Node { x: number; z: number; gate: number; by: number }
export interface Nav {
  segs: Seg[]; gates: Gate[]; nodes: Node[];
  /** Shortest walking distance between nodes, and the first node on that way. */
  D: number[][]; next: number[][];
  /** Results of slide() and clip(), to save an allocation for every man in every tick. */
  x: number; z: number;
}
/** The next stop on the way: the gate it goes through (-1 for a corner), where it is, and the stop after it. */
export interface Hop { gate: number; x: number; z: number; fx: number; fz: number; dist: number }

function seg(x1: number, z1: number, x2: number, z2: number): Seg | null {
  const len = hypot(x2 - x1, z2 - z1);
  if (!(len > 1e-9)) return null;
  const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
  return { x1, z1, len, ux, uz, nx: -uz, nz: ux, minX: Math.min(x1, x2), maxX: Math.max(x1, x2), minZ: Math.min(z1, z2), maxZ: Math.max(z1, z2) };
}

/** The line across the gap of a gate, as if it were a wall. */
export const gateLine = (g: Gate): Seg => seg(g.x - g.tx * g.width / 2, g.z - g.tz * g.width / 2, g.x + g.tx * g.width / 2, g.z + g.tz * g.width / 2)!;
/** How far through gate `g` a point lies: 0 on its line, positive on the side its n points to. */
export const gateDepth = (g: Gate, x: number, z: number): number => (x - g.x) * g.nx + (z - g.z) * g.nz;
/** How far to the side of the gate's centre a point lies, along the gap. */
export const gateSide = (g: Gate, x: number, z: number): number => (x - g.x) * g.tx + (z - g.z) * g.tz;

/** Does the straight line from a to b cross a wall? */
export function blocked(n: Nav, ax: number, az: number, bx: number, bz: number): boolean {
  for (const s of n.segs) if (crossing(s, ax, az, bx, bz) >= 0) return true;
  return false;
}
/** Where on the way from a to b (0 to 1) the line crosses this wall, or -1. */
function crossing(s: Seg, ax: number, az: number, bx: number, bz: number): number {
  if ((ax < s.minX && bx < s.minX) || (ax > s.maxX && bx > s.maxX) || (az < s.minZ && bz < s.minZ) || (az > s.maxZ && bz > s.maxZ)) return -1;
  const da = (ax - s.x1) * s.nx + (az - s.z1) * s.nz, db = (bx - s.x1) * s.nx + (bz - s.z1) * s.nz;
  if (da > 0 === db > 0) return -1;
  const t = da / (da - db), along = (ax + (bx - ax) * t - s.x1) * s.ux + (az + (bz - az) * t - s.z1) * s.uz;
  return along >= -1e-6 && along <= s.len + 1e-6 ? t : -1;
}
/** The gate whose gap the straight line from a to b passes through, or -1. */
export function gateOnLine(n: Nav, ax: number, az: number, bx: number, bz: number): number {
  for (let i = 0; i < n.gates.length; i++) {
    const g = n.gates[i]!, da = gateDepth(g, ax, az), db = gateDepth(g, bx, bz);
    if (da > 0 === db > 0) continue;
    const t = da / (da - db);
    if (Math.abs(gateSide(g, ax + (bx - ax) * t, az + (bz - az) * t)) <= g.width / 2) return i;
  }
  return -1;
}
/** Can one walk straight from a to b without meeting a wall or passing a gate? */
export const open = (n: Nav, ax: number, az: number, bx: number, bz: number): boolean => !blocked(n, ax, az, bx, bz) && gateOnLine(n, ax, az, bx, bz) < 0;

/** Is the point closer to a wall than `r`? */
export function nearWall(n: Nav, x: number, z: number, r: number): boolean {
  for (const s of n.segs) {
    if (x < s.minX - r || x > s.maxX + r || z < s.minZ - r || z > s.maxZ + r) continue;
    const k = Math.max(0, Math.min(s.len, (x - s.x1) * s.ux + (z - s.z1) * s.uz));
    if (hypot(x - s.x1 - s.ux * k, z - s.z1 - s.uz * k) < r) return true;
  }
  return false;
}

/**
 * A man who stood at (ox, oz) wants to be at (x, z). Puts where he ends up into n.x, n.z: he slides along
 * a wall in his way, `c` metres off it, and never ends up on the other side of one.
 */
export function slide(n: Nav, ox: number, oz: number, x: number, z: number, c = WALL_CLEAR): void {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const s of n.segs) {
      if (Math.max(ox, x) < s.minX - c || Math.min(ox, x) > s.maxX + c || Math.max(oz, z) < s.minZ - c || Math.min(oz, z) > s.maxZ + c) continue;
      const od = (ox - s.x1) * s.nx + (oz - s.z1) * s.nz, side = od > 0 ? 1 : -1;
      const d = (x - s.x1) * s.nx + (z - s.z1) * s.nz;
      const k = (x - s.x1) * s.ux + (z - s.z1) * s.uz;
      const through = crossing(s, ox, oz, x, z) >= 0;
      if (through || (k >= 0 && k <= s.len && Math.abs(d) < c - 1e-9)) {
        const to = (through ? side : d > 0 ? 1 : -1) * c - d; // back to c metres off the line
        x += s.nx * to; z += s.nz * to; moved = true;
      } else if (k < 0 || k > s.len) {
        // round the end of the wall
        const e = k < 0 ? 0 : s.len, ex = s.x1 + s.ux * e, ez = s.z1 + s.uz * e, r = hypot(x - ex, z - ez);
        if (r < c - 1e-9 && r > 1e-6) { x = ex + (x - ex) / r * c; z = ez + (z - ez) / r * c; moved = true; }
      }
    }
    if (!moved) break;
  }
  if (blocked(n, ox, oz, x, z)) { x = ox; z = oz; }
  n.x = x; n.z = z;
}

/** The point (x, z), or where the line to it from (ox, oz) meets a wall, `back` metres short. Into n.x, n.z. */
export function clip(n: Nav, ox: number, oz: number, x: number, z: number, back = WALL_CLEAR + 0.2): void {
  let t = 2, hit: Seg | null = null;
  for (const s of n.segs) { const k = crossing(s, ox, oz, x, z); if (k >= 0 && k < t) { t = k; hit = s; } }
  n.x = x; n.z = z;
  if (!hit) return;
  const side = (ox - hit.x1) * hit.nx + (oz - hit.z1) * hit.nz > 0 ? 1 : -1;
  n.x = ox + (x - ox) * t + hit.nx * side * back; n.z = oz + (z - oz) * t + hit.nz * side * back;
  if (blocked(n, ox, oz, n.x, n.z)) { n.x = ox; n.z = oz; }
}

/** The way from a to b when a wall is between them: the first stop. Null when the straight line is free, or when there is no way at all. */
export function route(n: Nav, ax: number, az: number, bx: number, bz: number): Hop | null {
  if (!blocked(n, ax, az, bx, bz)) return null;
  const N = n.nodes.length, from: number[] = [], to: number[] = [];
  for (let i = 0; i < N; i++) {
    const p = n.nodes[i]!;
    from.push(blocked(n, ax, az, p.x, p.z) ? Infinity : hypot(p.x - ax, p.z - az));
    to.push(blocked(n, bx, bz, p.x, p.z) ? Infinity : hypot(p.x - bx, p.z - bz));
  }
  let best = Infinity, bi = -1, bj = -1;
  for (let i = 0; i < N; i++) {
    if (from[i] === Infinity) continue;
    for (let j = 0; j < N; j++) { const d = from[i]! + n.D[i]![j]! + to[j]!; if (d < best) { best = d; bi = i; bj = j; } }
  }
  if (bi < 0) return null;
  if (bi !== bj && n.nodes[bi]!.by >= 0) {
    // the ground before a gate, and then that gate: the gate is the stop that matters
    const k = n.next[bi]![bj]!;
    if (n.nodes[k]!.gate === n.nodes[bi]!.by) bi = k;
  }
  const p = n.nodes[bi]!, f = bi === bj ? null : n.nodes[n.next[bi]![bj]!]!;
  const fx = f ? f.x : bx, fz = f ? f.z : bz;
  if (p.by >= 0 && gateOnLine(n, p.x, p.z, fx, fz) === p.by) { const g = n.gates[p.by]!; return { gate: p.by, x: g.x, z: g.z, fx, fz, dist: best }; } // straight on through it
  // a stop on the far side of a gate, seen through its gap: the way there leads through that gate
  const seen = p.gate < 0 ? gateOnLine(n, ax, az, p.x, p.z) : -1;
  if (seen >= 0) { const g = n.gates[seen]!; return { gate: seen, x: g.x, z: g.z, fx: p.x, fz: p.z, dist: best }; }
  // standing on a corner stop already: on to the one after it
  if (p.gate < 0 && hypot(p.x - ax, p.z - az) < 1.5) return { gate: f ? f.gate : -1, x: fx, z: fz, fx: bx, fz: bz, dist: best };
  return { gate: p.gate, x: p.x, z: p.z, fx, fz, dist: best };
}

/** Walking distance from a to b, round the walls. Infinity when there is no way. */
export function walk(n: Nav, ax: number, az: number, bx: number, bz: number): number {
  if (!blocked(n, ax, az, bx, bz)) return hypot(bx - ax, bz - az);
  return route(n, ax, az, bx, bz)?.dist ?? Infinity;
}

/**
 * Where one man heads to pass gate `h.gate` on his way to `h.f`: the point of the gap nearest to his
 * straight line, a step past the gate line, so a crowd uses the whole width. Into n.x, n.z.
 */
export function throughGate(n: Nav, h: Hop, x: number, z: number): void {
  if (h.gate < 0) { n.x = h.x; n.z = h.z; return; }
  const g = n.gates[h.gate]!, da = gateDepth(g, x, z), db = gateDepth(g, h.fx, h.fz), dir = db > 0 ? 1 : -1;
  const sa = gateSide(g, x, z), sb = gateSide(g, h.fx, h.fz), t = da * db < 0 ? da / (da - db) : 0;
  const room = Math.max(0, g.half - 0.3), k = Math.max(-room, Math.min(room, sa + (sb - sa) * t));
  // first level with the gap, then through it
  const d = Math.abs(sa) > room && da * dir < -1.5 ? 0 : 1.5 * dir;
  n.x = g.x + g.tx * k + g.nx * d; n.z = g.z + g.tz * k + g.nz * d;
}

/** What `buildNav` changes in a siege (#373): it gets the gates it found and gives them back in the order they must have, with the bars across those that are shut. */
export type Fit = (gates: Gate[]) => { gates: Gate[]; bars: readonly Wall[] };

/** Works out the gates and the ways round `walls` on a field of `half` metres each way. Null without walls. */
export function buildNav(walls: readonly Wall[] | undefined, half: number, fit?: Fit): Nav | null {
  const list = (walls ?? []).filter(w => hypot(w.x2 - w.x1, w.z2 - w.z1) > 0.01);
  if (!list.length) return null;
  const n: Nav = { segs: [], gates: [], nodes: [], D: [], next: [], x: 0, z: 0 };
  const add = (x1: number, z1: number, x2: number, z2: number) => { const s = seg(x1, z1, x2, z2); if (s) n.segs.push(s); };
  for (const w of list) add(w.x1, w.z1, w.x2, w.z2);
  const own = n.segs.slice();
  // every end is joined to another wall, closed by the edge of the field, or free
  interface End { x: number; z: number; ox: number; oz: number; wall: number }
  const free: End[] = [], corners: { x: number; z: number; dx: number; dz: number }[] = [];
  own.forEach((s, i) => {
    for (const last of [false, true]) {
      const x = last ? s.x1 + s.ux * s.len : s.x1, z = last ? s.z1 + s.uz * s.len : s.z1;
      const ox = last ? s.ux : -s.ux, oz = last ? s.uz : -s.uz; // the way the wall points at this end
      if (Math.abs(x) > half - WALL_JOIN || Math.abs(z) > half - WALL_JOIN) {
        // the edge of the field closes it, well past the edge so that nobody slips round
        if (Math.abs(x) >= Math.abs(z)) add(x, z, (x > 0 ? 1 : -1) * (Math.max(half, Math.abs(x)) + 80), z);
        else add(x, z, x, (z > 0 ? 1 : -1) * (Math.max(half, Math.abs(z)) + 80));
        continue;
      }
      let joined = false;
      own.forEach((o, j) => {
        if (i === j) return;
        const k = Math.max(0, Math.min(o.len, (x - o.x1) * o.ux + (z - o.z1) * o.uz)), px = o.x1 + o.ux * k, pz = o.z1 + o.uz * k;
        if (hypot(px - x, pz - z) >= WALL_JOIN) return;
        joined = true; add(x, z, px, pz);
        // the way the other wall leaves this corner
        const away = k < o.len / 2 ? 1 : -1;
        const dx = ox - o.ux * away, dz = oz - o.uz * away, d = hypot(dx, dz);
        if (d > 0.05) corners.push({ x, z, dx: dx / d, dz: dz / d });
      });
      if (!joined) free.push({ x, z, ox, oz, wall: i });
    }
  });
  // a gate is two free ends that are nearest to each other
  const taken = new Set<End>();
  const nearest = (e: End) => free.filter(o => o.wall !== e.wall && !taken.has(o)).sort((a, b) => hypot(a.x - e.x, a.z - e.z) - hypot(b.x - e.x, b.z - e.z))[0];
  for (let again = true; again;) {
    again = false;
    for (const a of free) {
      if (taken.has(a)) continue;
      const b = nearest(a);
      if (!b || nearest(b) !== a) continue;
      const d = hypot(b.x - a.x, b.z - a.z);
      if (d > GATE_MAX || d <= 2 * WALL_CLEAR + 0.5) continue;
      taken.add(a); taken.add(b); again = true;
      const tx = (b.x - a.x) / d, tz = (b.z - a.z) / d;
      n.gates.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, tx, tz, nx: -tz, nz: tx, half: d / 2 - WALL_CLEAR, width: d });
    }
  }
  if (fit) { const f = fit(n.gates); n.gates = f.gates; for (const b of f.bars) add(b.x1, b.z1, b.x2, b.z2); }
  const node = (x: number, z: number, gate: number, by = -1) => {
    if (gate < 0 && (Math.abs(x) > half - 2 || Math.abs(z) > half - 2 || nearWall(n, x, z, WALL_CLEAR) || n.nodes.some(p => hypot(p.x - x, p.z - z) < 1))) return;
    n.nodes.push({ x, z, gate, by });
  };
  n.gates.forEach((g, i) => { if (!g.shut) node(g.x, g.z, i); });
  n.gates.forEach((g, i) => { if (g.shut) return; node(g.x + g.nx * BEFORE, g.z + g.nz * BEFORE, -1, i); node(g.x - g.nx * BEFORE, g.z - g.nz * BEFORE, -1, i); });
  for (const e of free) if (!taken.has(e)) { node(e.x + e.ox * ROUND, e.z + e.oz * ROUND, -1); node(e.x - e.oz * ROUND, e.z + e.ox * ROUND, -1); node(e.x + e.oz * ROUND, e.z - e.ox * ROUND, -1); }
  for (const c of corners) { node(c.x + c.dx * ROUND, c.z + c.dz * ROUND, -1); node(c.x - c.dx * ROUND, c.z - c.dz * ROUND, -1); }
  // shortest ways between all the stops (Floyd and Warshall's method: try every stop as a step between two others)
  const N = n.nodes.length;
  for (let i = 0; i < N; i++) {
    n.D.push([]); n.next.push([]);
    for (let j = 0; j < N; j++) {
      const a = n.nodes[i]!, b = n.nodes[j]!;
      n.D[i]!.push(i === j ? 0 : blocked(n, a.x, a.z, b.x, b.z) ? Infinity : hypot(a.x - b.x, a.z - b.z)); n.next[i]!.push(j);
    }
  }
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const d = n.D[i]![k]! + n.D[k]![j]!;
    if (d < n.D[i]![j]!) { n.D[i]![j] = d; n.next[i]![j] = n.next[i]![k]!; }
  }
  return n;
}

// ---------- a gate that shuts, and holes (issue #373) ----------
/** The small door in a shut gate, for a sally: its width in metres. */
export const DOOR_WIDTH = 9;
/** A hole in the wall: its width, and how far from a corner, a gate tower or another hole it stays (metres). */
export const HOLE_WIDTH = 14, HOLE_KEEP = 10;
/** A point this far from the middle of the nearest piece still means that piece (metres). */
export const PIECE_NEAR = 40;

/** The gate nearest to a point. */
const nearestGate = (gates: readonly Gate[], x: number, z: number): number => gates.reduce((b, g, i) => (b < 0 || hypot(g.x - x, g.z - z) < hypot(gates[b]!.x - x, gates[b]!.z - z) ? i : b), -1);

/**
 * The ways through the walls of a city under siege. `was`: the gates as they were in the list before. They keep their places, because units remember
 * a gate by its number, and holes that are new come after them. Gate 0 is the city's: `shut`, only its door open, or down and gone.
 */
export function siegeNav(walls: readonly Wall[], half: number, was: readonly Gate[], state: 'shut' | 'door' | 'down'): Nav | null {
  return buildNav(walls, half, found => {
    const gates: Gate[] = [], left = found.slice();
    for (const w of was) { const i = nearestGate(left, w.x, w.z); if (i >= 0 && hypot(left[i]!.x - w.x, left[i]!.z - w.z) < 1) gates.push(...left.splice(i, 1)); }
    gates.push(...left);
    const g = gates[0]; if (!g || state === 'down') return { gates, bars: [] };
    const at = (k: number): [number, number] => [g.x + g.tx * k, g.z + g.tz * k], bar = (a: number, b: number): Wall => { const [x1, z1] = at(a), [x2, z2] = at(b); return { x1, z1, x2, z2 }; };
    if (state === 'shut') { gates[0] = { ...g, shut: true }; return { gates, bars: [bar(-g.width / 2, g.width / 2)] }; }
    gates[0] = { ...g, width: DOOR_WIDTH, half: DOOR_WIDTH / 2 - WALL_CLEAR };
    return { gates, bars: [bar(-g.width / 2, -DOOR_WIDTH / 2), bar(DOOR_WIDTH / 2, g.width / 2)] };
  });
}

/** The piece of wall nearest to (x, z) that can be brought down, and which wall it is part of. Null when none is near (see `wallPiece` in the contract). */
export function pieceAt(walls: readonly Wall[], x: number, z: number, half: number): { piece: Wall; wall: number } | null {
  let best: { piece: Wall; wall: number } | null = null, bd = PIECE_NEAR;
  walls.forEach((w, i) => {
    const s = seg(w.x1, w.z1, w.x2, w.z2), keep = HOLE_KEEP + HOLE_WIDTH / 2; if (!s || s.len < 2 * keep) return;
    const k = Math.max(keep, Math.min(s.len - keep, (x - s.x1) * s.ux + (z - s.z1) * s.uz)), mx = s.x1 + s.ux * k, mz = s.z1 + s.uz * k, d = hypot(mx - x, mz - z);
    if (d >= bd || Math.abs(mx) > half - 40 || Math.abs(mz) > half - 40) return; // nobody would get to a hole at the edge of the field
    const h = HOLE_WIDTH / 2; bd = d;
    best = { piece: { x1: mx - s.ux * h, z1: mz - s.uz * h, x2: mx + s.ux * h, z2: mz + s.uz * h }, wall: i };
  });
  return best;
}
/** The walls without that piece. */
export function without(walls: readonly Wall[], wall: number, p: Wall): Wall[] {
  return walls.flatMap((w, i) => (i === wall ? [{ x1: w.x1, z1: w.z1, x2: p.x1, z2: p.z1 }, { x1: p.x2, z1: p.z2, x2: w.x2, z2: w.z2 }] : [w]));
}
