// The real ground of a battle (issue #229): heights, slopes, ground too steep for a formation, and the way
// round it. Owned by the Sim agent. This file is geometry only; the rules that use it are in battle.ts.
// A battle without `BattleConfig.ground` has no Land at all, so none of this runs.
//
// Everything is worked out once, when the battle starts, on a lattice of points LATTICE metres apart, from the whole
// numbers in the config, with + - * / and sqrt only. So every browser gets the same bits.
import { GROUND_COVER, type Ground } from '../shared/battle';
import { cos, hypot, PI, sin } from './dmath';
import { nearWall, type Nav } from './walls';

/** Metres between the points at which slope is known. */
export const LATTICE = 5;
/**
 * Ground steeper than this many degrees blocks formations. The battlefield viewer already calls ground over 20 degrees
 * too steep to fight in ranks. A guess for Eric to judge.
 */
export const STEEP_DEG = 20;
/** A steep patch of fewer lattice points than this (8 are 200 square metres) is a boulder or a ditch and does not count. A guess. */
export const STEEP_PATCH = 8;
/** If steep ground keeps the two armies apart, the limit rises by this many degrees until they can reach each other, or up to STEEP_MAX. */
const STEEP_RISE = 2.5, STEEP_MAX = 50;
/** A unit may be moved this far at the start to get it off steep ground (metres). */
const PLACE = 40;
/** Ground this near to the middle of a gate is never too steep: whoever built the gate levelled the way to it (metres). */
const GATE_LEVEL = 45;
/** Crossing the line of a wall costs the path search this much for each metre, so it goes round by the gate. */
const WALL_COST = 100;
/**
 * Water (rule 3). A pool of fewer lattice points than STEEP_PATCH can be waded. A metre through a ford counts as 1 + FORD_COST metres on the
 * way, because men wade at half speed. If water keeps the armies apart it becomes a ford FORD_OPEN metres to each side of the shortest way through it.
 */
export const FORD_COST = 1;
const FORD_OPEN = 20;
/** Units on their way keep this far from steep ground if they can (metres). */
const ROOM = 20;

export interface Land {
  /** Points along one edge of the lattice, and metres from the middle to its edge. */
  n: number; half: number;
  /** Heights as given, in metres, `gn` points along an edge, `cell` metres apart, `gw` metres from the middle to the edge. */
  gn: number; cell: number; gw: number; h: Float64Array;
  /** Rise per metre to the east and to the north at each lattice point. */
  gx: Float64Array; gz: Float64Array;
  /** Holds 1 where no formation can stand, and metres from each point to the nearest such point (at most FAR). */
  shut: Uint8Array; near: Float64Array;
  /** Holds 1 on the line of a wall, which the way round steep ground must not cross. */
  wall: Uint8Array;
  /** Is any of it shut? */
  any: boolean;
  /** Water at each point: 0 dry, 1 a ford, 2 too deep to cross. Deep water is shut as well. Null when there is no water on the field. */
  wet: Uint8Array | null;
  /** Holds 1 where the ground is too steep, which water is not. */
  steep: Uint8Array;
  /** The slope that counted as too steep in the end, degrees. */
  limit: number;
  /** Results of slides and clips, to save an allocation for every man in every tick. */
  x: number; z: number;
  // working space of the path search
  g: Float64Array; from: Int32Array; seen: Int32Array; turn: number;
}
const FAR = 200;

/** Height in metres at (x, z), blended between the four nearest points. Past the edge the ground goes on level. */
export function heightAt(L: Land, x: number, z: number): number {
  const n = L.gn, top = n - 1;
  const c = Math.max(0, Math.min(top, (x + L.gw) / L.cell)), r = Math.max(0, Math.min(top, (L.gw - z) / L.cell));
  const i = Math.min(n - 2, Math.floor(c)), j = Math.min(n - 2, Math.floor(r)), u = c - i, v = r - j, k = j * n + i;
  return (L.h[k]! * (1 - u) + L.h[k + 1]! * u) * (1 - v) + (L.h[k + n]! * (1 - u) + L.h[k + n + 1]! * u) * v;
}
/** The lattice point nearest to (x, z). */
export function pointAt(L: Land, x: number, z: number): number {
  const i = Math.max(0, Math.min(L.n - 1, Math.round((x + L.half) / LATTICE))), j = Math.max(0, Math.min(L.n - 1, Math.round((z + L.half) / LATTICE)));
  return j * L.n + i;
}
export const steepAt = (L: Land, x: number, z: number): boolean => L.shut[pointAt(L, x, z)] === 1;
/** Water at (x, z): 0 dry, 1 a ford, 2 too deep to cross. */
export const wetAt = (L: Land, x: number, z: number): number => (L.wet ? L.wet[pointAt(L, x, z)]! : 0);
/** Is there water of this depth or deeper on the straight line from a to b? Deep water unless it says otherwise. */
export function overWater(L: Land, ax: number, az: number, bx: number, bz: number, depth = 2): boolean {
  if (!L.wet) return false;
  const dx = bx - ax, dz = bz - az, n = Math.max(1, Math.ceil(hypot(dx, dz) / (LATTICE / 2)));
  for (let i = 0; i <= n; i++) if (wetAt(L, ax + dx * i / n, az + dz * i / n) >= depth) return true;
  return false;
}
/** The point (x, z), or the last dry ground on the straight line to it from (ox, oz). Into L.x, L.z. */
export function dryLand(L: Land, ox: number, oz: number, x: number, z: number): void {
  const dx = x - ox, dz = z - oz, n = Math.max(1, Math.ceil(hypot(dx, dz) / (LATTICE / 2)));
  L.x = ox; L.z = oz;
  for (let i = 1; i <= n; i++) {
    if (wetAt(L, ox + dx * i / n, oz + dz * i / n)) return;
    L.x = ox + dx * i / n; L.z = oz + dz * i / n;
  }
}
/** Rise per metre at (x, z) for one who walks along the unit vector (dx, dz): above 0 is uphill. */
export function gradeAt(L: Land, x: number, z: number, dx: number, dz: number): number {
  const k = pointAt(L, x, z);
  return L.gx[k]! * dx + L.gz[k]! * dz;
}

/** Can one walk straight from a to b without meeting ground too steep for a formation? With `room`, not nearer to it than that either. */
export function clear(L: Land, ax: number, az: number, bx: number, bz: number, room = 0): boolean {
  if (!L.any) return true;
  const dx = bx - ax, dz = bz - az, d = hypot(dx, dz);
  if (L.near[pointAt(L, ax, az)]! > d + room + LATTICE) return true;
  const n = Math.max(1, Math.ceil(d / (LATTICE / 2)));
  for (let i = 0; i <= n; i++) {
    const k = pointAt(L, ax + dx * i / n, az + dz * i / n);
    if (L.shut[k] || (room > 0 && L.near[k]! < room)) return false;
  }
  return true;
}
/** The point (x, z), or the last ground a formation can stand on along the line to it from (ox, oz). Into L.x, L.z. */
export function clipLand(L: Land, ox: number, oz: number, x: number, z: number): void {
  L.x = x; L.z = z;
  if (!L.any) return;
  const dx = x - ox, dz = z - oz, d = hypot(dx, dz), k0 = pointAt(L, ox, oz);
  if (L.shut[k0] || L.near[k0]! > d + LATTICE) return;
  const n = Math.max(1, Math.ceil(d / (LATTICE / 2)));
  for (let i = 1; i <= n; i++) {
    if (!steepAt(L, ox + dx * i / n, oz + dz * i / n)) continue;
    L.x = ox + dx * (i - 1) / n; L.z = oz + dz * (i - 1) / n;
    return;
  }
}
/** One step from (ox, oz) to (x, z): it does not end on steep ground, but slides along it. One who is on it already may walk off. Into L.x, L.z. */
export function stepLand(L: Land, ox: number, oz: number, x: number, z: number): void {
  L.x = x; L.z = z;
  if (!steepAt(L, x, z) || steepAt(L, ox, oz)) return;
  if (!steepAt(L, x, oz)) { L.z = oz; return; }
  if (!steepAt(L, ox, z)) { L.x = ox; return; }
  L.x = ox; L.z = oz;
}
/** The nearest ground to (x, z) where a formation can stand, (x, z) itself if it can. Into L.x, L.z. */
export function openSpot(L: Land, x: number, z: number): void {
  L.x = x; L.z = z;
  if (!steepAt(L, x, z)) return;
  const k0 = pointAt(L, x, z), ci = k0 % L.n, cj = (k0 - ci) / L.n;
  let bd = 1e12, bi = ci, bj = cj;
  for (let r = 1; r < L.n && r * r <= bd; r++) {
    for (let j = Math.max(0, cj - r); j <= Math.min(L.n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(L.n - 1, ci + r); i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || L.shut[j * L.n + i]) continue;
      const d = (i - ci) * (i - ci) + (j - cj) * (j - cj);
      if (d < bd) { bd = d; bi = i; bj = j; }
    }
  }
  L.x = bi * LATTICE - L.half; L.z = bj * LATTICE - L.half;
}
/** Free room from (x, z) along the unit vector (dx, dz), metres, up to `max`. */
export function roomAlong(L: Land, x: number, z: number, dx: number, dz: number, max: number): number {
  for (let d = LATTICE / 2; d < max; d += LATTICE / 2) if (steepAt(L, x + dx * d, z + dz * d)) return d - LATTICE / 2;
  return max;
}

/** Does the straight line from a to b touch the circle? */
function passes(c: { x: number; z: number; r: number }, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / (dx * dx + dz * dz || 1)));
  return hypot(ax + dx * k - c.x, az + dz * k - c.z) < c.r;
}
/** Does the straight line from (x, z) to (tx, tz) go through more of a ford than the way itself, for which that costs `way`? A metre that is feared counts `risk` metres more. */
function wades(L: Land, x: number, z: number, tx: number, tz: number, way: number, risk?: Float64Array | null): boolean {
  const dx = tx - x, dz = tz - z, d = hypot(dx, dz), n = Math.max(1, Math.ceil(d / (LATTICE / 2))), most = way + 2 * LATTICE;
  for (let j = 1, line = 0; j <= n; j++) {
    const k = pointAt(L, x + dx * j / n, z + dz * j / n);
    if (L.wet![k] && (line += d / n * (1 + (risk ? risk[k]! : 0))) > most) return true;
  }
  return false;
}
const DI = [1, 1, 0, -1, -1, -1, 0, 1], DJ = [0, 1, 1, 1, 0, -1, -1, -1];
/**
 * The way from a to b round steep ground, as a list of points to walk straight between, b last. Empty when there is
 * no way. A* search on the lattice (it tries the points that look nearest to the goal first): a step costs its
 * length, `climb` times more for each metre of rise per metre, and more close to steep ground. With `avoid` the way
 * keeps out of that circle. `risk` adds to the cost of a metre at each point: the computer's fear of a ford the enemy watches.
 */
export function findWay(L: Land, ax: number, az: number, bx: number, bz: number, climb: number, avoid?: { x: number; z: number; r: number }, risk?: Float64Array | null): [number, number][] {
  const n = L.n, a = pointAt(L, ax, az), b = pointAt(L, bx, bz), bi = b % n, bj = (b - bi) / n;
  if (++L.turn > 2e9) { L.seen.fill(0); L.turn = 1; }
  const T = L.turn, heap: number[] = [], key: number[] = [];
  const push = (k: number, f: number) => {
    let i = heap.length; heap.push(k); key.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (key[p]! <= f) break; heap[i] = heap[p]!; key[i] = key[p]!; i = p; }
    heap[i] = k; key[i] = f;
  };
  const pop = () => {
    const top = heap[0]!, k = heap.pop()!, f = key.pop()!, m = heap.length;
    if (m) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && key[c + 1]! < key[c]!) c++; if (key[c]! >= f) break; heap[i] = heap[c]!; key[i] = key[c]!; i = c; }
      heap[i] = k; key[i] = f;
    }
    return top;
  };
  const left = (k: number) => { const i = Math.abs(k % n - bi), j = Math.abs((k - k % n) / n - bj); return LATTICE * (Math.max(i, j) + (Math.SQRT2 - 1) * Math.min(i, j)); };
  L.g[a] = 0; L.seen[a] = T; L.from[a] = -1; push(a, left(a));
  let found = a === b;
  while (heap.length) {
    const f = key[0]!, k = pop(), gk = L.g[k]!;
    if (k === b) { found = true; break; }
    if (f > gk + left(k) + 1e-9) continue; // a better way to this point was found after it was put in line
    const i = k % n, j = (k - i) / n;
    for (let q = 0; q < 8; q++) {
      const x = i + DI[q]!, z = j + DJ[q]!;
      if (x < 0 || z < 0 || x >= n || z >= n) continue;
      const o = z * n + x;
      if (L.shut[o] || (q % 2 && (L.shut[j * n + x] || L.shut[z * n + i]))) continue; // no squeezing through between two corners
      if (avoid && hypot(x * LATTICE - L.half - avoid.x, z * LATTICE - L.half - avoid.z) < avoid.r) continue;
      const len = q % 2 ? Math.SQRT2 : 1, up = (L.gx[o]! * DI[q]! + L.gz[o]! * DJ[q]!) / len;
      const c = gk + LATTICE * len * (1 + climb * Math.max(0, up) + Math.max(0, 1 - L.near[o]! / ROOM) + (L.wall[o] ? WALL_COST : 0) + (L.wet && L.wet[o] ? FORD_COST : 0) + (risk ? risk[o]! : 0));
      if (L.seen[o] === T && L.g[o]! <= c) continue;
      L.seen[o] = T; L.g[o] = c; L.from[o] = k; push(o, c + left(o));
    }
  }
  if (!found) return [];
  const pts: [number, number][] = [[bx, bz]];
  for (let k = L.from[b]!; k >= 0 && k !== a; k = L.from[k]!) pts.push([k % n * LATTICE - L.half, (k - k % n) / n * LATTICE - L.half]);
  pts.reverse();
  // metres of ford on the way up to each stop, the feared ones counted more
  const cost = (k: number) => (L.wet![k] ? LATTICE * (1 + (risk ? risk[k]! : 0)) : 0);
  const ford = L.wet && pts.reduce((sum, p) => (sum.push(sum[sum.length - 1]! + cost(pointAt(L, p[0], p[1]))), sum), [0]);
  // pull the way straight: from each stop to the furthest one that can be seen from it
  const out: [number, number][] = [];
  let x = ax, z = az, i = 0;
  while (i < pts.length) {
    let j = i;
    for (let k = pts.length - 1; k > i; k--) if (clear(L, x, z, pts[k]![0], pts[k]![1], LATTICE + 1) && !(ford && wades(L, x, z, pts[k]![0], pts[k]![1], ford[k + 1]! - ford[i]!, risk)) && !(avoid && passes(avoid, x, z, pts[k]![0], pts[k]![1]))) { j = k; break; }
    [x, z] = pts[j]!; out.push([x, z]); i = j + 1;
  }
  return out;
}

/** Metres from every point to the nearest shut one, going from neighbour to neighbour, at most FAR. */
function distances(L: Land): void {
  const { n, near, shut } = L, D = LATTICE, X = LATTICE * Math.SQRT2;
  L.any = false;
  for (let k = 0; k < n * n; k++) { near[k] = shut[k] ? 0 : FAR; if (shut[k]) L.any = true; }
  if (!L.any) return;
  const at = (i: number, j: number) => i < 0 || j < 0 || i >= n || j >= n ? FAR : near[j * n + i]!;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) near[j * n + i] = Math.min(near[j * n + i]!, at(i - 1, j) + D, at(i, j - 1) + D, at(i - 1, j - 1) + X, at(i + 1, j - 1) + X);
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) near[j * n + i] = Math.min(near[j * n + i]!, at(i + 1, j) + D, at(i, j + 1) + D, at(i + 1, j + 1) + X, at(i - 1, j + 1) + X);
}
/** Groups of joined points where `want` holds: the group of each point (-1 for none), and the size of each group. */
function groups(n: number, want: (k: number) => boolean, corners: boolean): { of: Int32Array; size: number[] } {
  const of = new Int32Array(n * n).fill(-1), size: number[] = [];
  for (let s = 0; s < n * n; s++) {
    if (of[s] !== -1 || !want(s)) continue;
    const id = size.length, todo = [s]; of[s] = id; let c = 0;
    while (todo.length) {
      const k = todo.pop()!, i = k % n, j = (k - i) / n; c++;
      for (let q = 0; q < 8; q += corners ? 1 : 2) {
        const x = i + DI[q]!, z = j + DJ[q]!, o = z * n + x;
        if (x >= 0 && z >= 0 && x < n && z < n && of[o] === -1 && want(o)) { of[o] = id; todo.push(o); }
      }
    }
    size.push(c);
  }
  return { of, size };
}

/**
 * Reads the ground for a field of `half` metres each way. `homes` are the places where units start: all of them must be
 * able to walk to each other. If steep ground prevents that, more of it counts as passable, a little at a time.
 * Pockets that nobody can walk to are shut as well, so that no order leads there. `nav` holds the walls and gates, if any. Null without ground.
 */
export function readGround(ground: Ground | undefined, half: number, homes: readonly (readonly [number, number])[], nav: Nav | null = null): Land | null {
  if (!ground) return null;
  const { n: gn, cell, height } = ground;
  if (!(Number.isInteger(gn) && gn >= 2 && cell > 0) || height.length !== gn * gn || !height.every(v => Number.isInteger(v))) throw new Error('ground: needs n * n whole heights');
  const n = Math.round(2 * half / LATTICE) + 1, N = n * n;
  const L: Land = { n, half, gn, cell, gw: (gn - 1) / 2 * cell, h: Float64Array.from(height, v => v / 100), gx: new Float64Array(N), gz: new Float64Array(N), shut: new Uint8Array(N), near: new Float64Array(N), wall: new Uint8Array(N),
    any: false, wet: null, steep: new Uint8Array(N), limit: STEEP_DEG, x: 0, z: 0, g: new Float64Array(N), from: new Int32Array(N), seen: new Int32Array(N), turn: 0 };
  const slope = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const i = k % n, x = i * LATTICE - half, z = (k - i) / n * LATTICE - half;
    // one-sided at the edge of the field, where the ground beyond may not be given
    const e = Math.min(half, x + LATTICE), w = Math.max(-half, x - LATTICE), t = Math.min(half, z + LATTICE), b = Math.max(-half, z - LATTICE);
    L.gx[k] = (heightAt(L, e, z) - heightAt(L, w, z)) / (e - w); L.gz[k] = (heightAt(L, x, t) - heightAt(L, x, b)) / (t - b);
    slope[k] = nav && nav.gates.some(g => hypot(g.x - x, g.z - z) < GATE_LEVEL) ? 0 : hypot(L.gx[k]!, L.gz[k]!);
    // wide enough that no step from point to point slips through it
    if (nav && nearWall(nav, x, z, 0.75 * LATTICE)) L.wall[k] = 1;
  }
  readWater(L, ground);
  for (let deg = STEEP_DEG; ; deg += STEEP_RISE) {
    L.limit = deg;
    const none = deg > STEEP_MAX, tan = sin(deg * PI / 180) / cos(deg * PI / 180);
    const steep = groups(n, k => !none && slope[k]! > tan, true);
    for (let k = 0; k < N; k++) L.steep[k] = steep.of[k]! >= 0 && steep.size[steep.of[k]!]! >= STEEP_PATCH ? 1 : 0;
    if (close(L, homes, none, false)) {
      // the ground lets them meet. If water does not, it can be waded where the way through it is shortest
      for (let tries = 0; L.wet && !close(L, homes, false, true); tries++) if (tries > homes.length || !openFord(L, homes)) L.wet.forEach((v, k) => { if (v === 2) L.wet![k] = 1; });
      return L;
    }
  }
}
/** The water of the ground on the lattice. Water too small to hold anybody up can be waded. */
function readWater(L: Land, ground: Ground): void {
  const { n, gn } = L, w = ground.water;
  if (!w || !w.some(v => v > 0)) return;
  if (w.length !== gn * gn || !w.every(v => v === 0 || v === 1 || v === 2)) throw new Error('ground: needs n * n numbers for water, 0 to 2');
  const wet = L.wet = new Uint8Array(n * n), top = gn - 1;
  for (let k = 0; k < n * n; k++) {
    const x = (k % n) * LATTICE - L.half, z = (k - k % n) / n * LATTICE - L.half;
    const c = Math.max(0, Math.min(top, Math.round((x + L.gw) / L.cell))), r = Math.max(0, Math.min(top, Math.round((L.gw - z) / L.cell)));
    wet[k] = w[r * gn + c]!;
  }
  const deep = groups(n, k => wet[k] === 2, true);
  for (let k = 0; k < n * n; k++) if (deep.of[k]! >= 0 && deep.size[deep.of[k]!]! < STEEP_PATCH) wet[k] = 1;
}
/** Shuts steep ground, deep water if `water`, and the pockets nobody can walk to. True when every unit has a place on the same open ground, or if `none` is steep. */
function close(L: Land, homes: readonly (readonly [number, number])[], none: boolean, water: boolean): boolean {
  const { n } = L, N = n * n, dry = !(L.wet && L.wet.some(v => v === 2));
  for (let k = 0; k < N; k++) L.shut[k] = L.steep[k] || (water && L.wet && L.wet[k] === 2) ? 1 : 0;
  distances(L);
  if (none || !L.any) return true;
  const free = groups(n, k => !L.shut[k] && !L.wall[k], false);
  // the open ground that every unit stands on, or can be put on
  const spots = homes.map(([x, z]) => { openSpot(L, x, z); return [x, z, free.of[pointAt(L, L.x, L.z)]!] as const; });
  let main = 0; free.size.forEach((s, i) => { if (s > free.size[main]!) main = i; });
  const count = (id: number) => spots.filter(s => s[2] === id).length;
  for (let id = 0; id < free.size.length; id++) if (count(id) > count(main)) main = id;
  for (let k = 0; k < N; k++) if (free.of[k] !== main && !L.wall[k]) { L.shut[k] = 1; if (dry) L.steep[k] = 1; }
  if (!spots.every(([x, z]) => { openSpot(L, x, z); return hypot(L.x - x, L.z - z) <= PLACE; })) return false;
  distances(L);
  return true;
}
/** Water keeps one of the units apart from the first one: it becomes a ford where the way between the two through it is shortest. False when there is no such water. */
function openFord(L: Land, homes: readonly (readonly [number, number])[]): boolean {
  const { n } = L, N = n * n, wet = L.wet!, deep = [...wet.keys()].filter(k => wet[k] === 2);
  for (let k = 0; k < N; k++) L.shut[k] = L.steep[k]!;
  distances(L);
  const sea = new Float64Array(N); for (const k of deep) sea[k] = WALL_COST; // so dear that the way through it is as short as can be
  const cut: number[] = [], [ax, az] = homes[0]!;
  for (const [x, z] of homes) {
    openSpot(L, ax, az); const x0 = L.x, z0 = L.z; openSpot(L, x, z);
    if (!findWay(L, x0, z0, L.x, L.z, 0, undefined, sea).length) continue;
    for (let k = pointAt(L, L.x, L.z); k >= 0; k = L.from[k]!) if (wet[k] === 2) cut.push(k);
    if (cut.length) break;
  }
  for (const k of deep) if (cut.some(c => hypot(c % n - k % n, (c - c % n) / n - (k - k % n) / n) * LATTICE <= FORD_OPEN)) wet[k] = 1;
  return cut.length > 0;
}

// ---------- cutting a battle's ground out of a battlefield file ----------

/** Heights and cover of a battlefield as the pipeline writes them: whole numbers, row by row from the north-west, each the middle of a square of `cellM` metres. */
export interface FieldGrid {
  readonly id?: string; readonly n: number; readonly cellM: number; readonly heightStepM: number;
  readonly height: ArrayLike<number>;
  /** Index into GROUND_COVER for each square: the grey value of the cover picture divided by its `codeStep`. */
  readonly cover?: ArrayLike<number>;
  /** Where men can wade, in metres east and north of the field's middle. Without the list all water can be waded; with it, all other water is deep. */
  readonly fords?: readonly { readonly x: number; readonly y: number; readonly r: number }[];
}
/** The square to fight in: its middle in metres east and north of the field's middle, its edge, and the bearing side 0 faces. */
export interface FieldBox { readonly x: number; readonly y: number; readonly sizeM: number; readonly facing: number }
/**
 * The ground for `BattleConfig.ground` from a battlefield file. The box is turned so that side 0 faces north in the
 * battle, and it fills the battle's own field of `2 * half` metres. A bigger box is drawn smaller, heights and lengths
 * by the same factor, so every slope is as steep as in reality. A box of exactly `2 * half` metres is true to scale.
 * Cover `water` is deep, except in the field's fords. A field without a list of fords can be waded everywhere: nobody has looked where its water is deep.
 */
export function cutGround(f: FieldGrid, box: FieldBox, half: number): Ground {
  const n = Math.round(2 * half / LATTICE) + 1, k = box.sizeM / (2 * half), t = box.facing * PI / 180, s = sin(t), c = cos(t), top = f.n - 1;
  const height: number[] = [], cover: number[] = [], water: number[] = [], sea = GROUND_COVER.indexOf('water');
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i * LATTICE - half) * k, z = (half - j * LATTICE) * k, e = box.x + x * c + z * s, o = box.y - x * s + z * c;
    const col = Math.max(0, Math.min(top, e / f.cellM + top / 2)), row = Math.max(0, Math.min(top, top / 2 - o / f.cellM));
    const p = Math.min(f.n - 2, Math.floor(col)), q = Math.min(f.n - 2, Math.floor(row)), u = col - p, v = row - q, a = q * f.n + p;
    const h = (f.height[a]! * (1 - u) + f.height[a + 1]! * u) * (1 - v) + (f.height[a + f.n]! * (1 - u) + f.height[a + f.n + 1]! * u) * v;
    height.push(Math.round(h * f.heightStepM * 100 / k));
    if (!f.cover) continue;
    const v0 = f.cover[Math.round(row) * f.n + Math.round(col)]!; cover.push(v0);
    water.push(v0 !== sea ? 0 : !f.fords || f.fords.some(d => hypot(e - d.x, o - d.y) <= d.r) ? 1 : 2);
  }
  return { ...(f.id !== undefined && { id: f.id }), n, cell: LATTICE, height, ...(f.cover && { cover }), ...(water.some(w => w > 0) && { water }) };
}
