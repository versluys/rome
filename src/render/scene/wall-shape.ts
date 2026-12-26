// The shape of a city's wall on the battlefield (#301): where its gates and towers are, and its stones, as plain
// lists of corners and colors. No Babylon in here, so it is tested by itself. walls.ts makes the mesh.
//
// The sim knows a wall as a line that nobody crosses and that men keep 1.5 m away from (docs/sim-spec.md, "Walls and
// gates"). So nothing drawn here is thicker than that below the height of a man, near a gate at least.
import type { Wall } from '../../shared/battle';

type HeightFn = (x: number, z: number) => number;
type P2 = readonly [number, number];
type P3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

/** Ends nearer than this to another piece or to the edge of the field are closed; two free ends up to `GATE_MAX` apart are a gate. The sim's own numbers. */
const JOIN = 3.5, GATE_MAX = 90;
/** The wall: half its thickness, how high one walks on it, and the parapet on its outer side, metres. Low enough to look over at the fight behind it. */
const HALF_THICK = 1, WALK = 4.6, PARAPET = 0.7, MERLON = 0.7;
/** Pieces of this length follow the ground. */
const STEP = 4;
/** How far past the edge of the field the wall is closed, for the eye only. Nobody ever stands there. */
const BEYOND = 75;

/** A free or joined end of a piece. `ox`, `oz`: the way the wall points at this end. */
interface End { readonly at: P2; readonly ox: number; readonly oz: number; readonly wall: number; readonly kind: 'free' | 'joined' | 'edge' }
/** The gap between two free ends. */
export interface GateGap { readonly x: number; readonly z: number; readonly width: number; readonly ends: readonly [P2, P2] }

const dist = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
function toWall(p: P2, w: Wall): number {
  const dx = w.x2 - w.x1, dz = w.z2 - w.z1, k = Math.max(0, Math.min(1, ((p[0] - w.x1) * dx + (p[1] - w.z1) * dz) / (dx * dx + dz * dz || 1)));
  return dist(p, [w.x1 + dx * k, w.z1 + dz * k]);
}

/** Both ends of every piece, `half` metres being the edge of the field each way. */
function endsOf(walls: readonly Wall[], half: number): End[] {
  return walls.flatMap((w, i) => {
    const len = dist([w.x1, w.z1], [w.x2, w.z2]) || 1, ux = (w.x2 - w.x1) / len, uz = (w.z2 - w.z1) / len;
    return ([[[w.x1, w.z1], -1], [[w.x2, w.z2], 1]] as const).map(([at, d]): End => ({
      at, ox: ux * d, oz: uz * d, wall: i,
      kind: Math.max(Math.abs(at[0]), Math.abs(at[1])) > half - JOIN ? 'edge' : walls.some((o, j) => j !== i && toWall(at, o) < JOIN) ? 'joined' : 'free',
    }));
  });
}

/** The gates: each free end and the nearest free end of another piece, when they are each other's nearest. */
export function gatesOf(walls: readonly Wall[], half: number): GateGap[] {
  const free = endsOf(walls, half).filter(e => e.kind === 'free'), out: GateGap[] = [];
  const next = (e: End): End | undefined => free.filter(o => o.wall !== e.wall && dist(o.at, e.at) <= GATE_MAX).sort((a, b) => dist(a.at, e.at) - dist(b.at, e.at))[0];
  for (const e of free) {
    const o = next(e);
    if (o && next(o) === e && free.indexOf(e) < free.indexOf(o)) out.push({ x: (e.at[0] + o.at[0]) / 2, z: (e.at[1] + o.at[1]) / 2, width: dist(e.at, o.at), ends: [e.at, o.at] });
  }
  return out;
}

export interface Tower { readonly x: number; readonly z: number; /** The way the wall runs here, one metre long. */ readonly ux: number; readonly uz: number; readonly gate: boolean }
export interface WallPlan {
  /** The pieces with those that close the ring beyond the edge of the field. */ readonly pieces: readonly Wall[];
  readonly gates: readonly GateGap[]; readonly towers: readonly Tower[];
  /** The corners of the ring beyond the field, and with them the ground inside the walls: null when the walls are no ring. */
  readonly town: readonly P2[] | null;
}

/** Half the length of a gate tower along the wall, metres. It stands beside the gap and not in it. */
const GATE_LONG = 2.8;

export function planWalls(all: readonly Wall[], half: number): WallPlan {
  const walls = all.filter(w => dist([w.x1, w.z1], [w.x2, w.z2]) > 0.01), ends = endsOf(walls, half), gates = gatesOf(walls, half), pieces = [...walls], towers: Tower[] = [];
  const gateEnds = new Set(gates.flatMap(g => g.ends).map(String));
  for (const e of ends) {
    const gate = gateEnds.has(String(e.at));
    // A gate tower stands on the end of its wall, a corner tower once where two pieces meet.
    if (gate) towers.push({ x: e.at[0] - e.ox * GATE_LONG, z: e.at[1] - e.oz * GATE_LONG, ux: e.ox, uz: e.oz, gate });
    else if (e.kind !== 'edge' && !towers.some(t => dist([t.x, t.z], e.at) < 2 * JOIN)) towers.push({ x: e.at[0], z: e.at[1], ux: e.ox, uz: e.oz, gate });
  }
  // Two ends on one edge of the field are the open back of a ring. Beyond the field it is closed.
  const edge = ends.filter(e => e.kind === 'edge'), side = (e: End): string => (Math.abs(e.at[0]) >= Math.abs(e.at[1]) ? `x${Math.sign(e.at[0])}` : `z${Math.sign(e.at[1])}`);
  let town: P2[] | null = null;
  if (edge.length === 2 && side(edge[0]!) === side(edge[1]!)) {
    const [a, b] = edge as [End, End], s = side(a), n: P2 = s[0] === 'x' ? [Number(s.slice(1)), 0] : [0, Number(s.slice(1))], far = (p: P2): P2 => [p[0] + n[0] * BEYOND, p[1] + n[1] * BEYOND], a2 = far(a.at), b2 = far(b.at);
    const add = (p: P2, q: P2): void => { pieces.push({ x1: p[0], z1: p[1], x2: q[0], z2: q[1] }); };
    add(a.at, a2); add(a2, b2); add(b2, b.at);
    for (const p of [a2, b2]) towers.push({ x: p[0], z: p[1], ux: n[0], uz: n[1], gate: false });
    town = [...ringOf(walls, a), b2, a2];
  }
  return { pieces, gates, towers, town };
}

/** The corners from one end at the edge along the wall, over the gate, to the other end. */
function ringOf(walls: readonly Wall[], a: End): P2[] {
  const left = new Set(walls.map((_, i) => i)), out: P2[] = [];
  let at = a.at;
  while (left.size) {
    // The piece that goes on nearest to where the last one stopped.
    const near = [...left].map(i => { const w = walls[i]!, p: P2 = [w.x1, w.z1], q: P2 = [w.x2, w.z2]; return dist(p, at) <= dist(q, at) ? { i, p, q, d: dist(p, at) } : { i, p: q, q: p, d: dist(q, at) }; }).sort((x, y) => x.d - y.d)[0]!;
    left.delete(near.i); out.push(near.p, near.q); at = near.q;
  }
  return out;
}

/** Is the point inside the corners? */
export function within(ring: readonly P2[], x: number, z: number): boolean {
  let odd = false;
  ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]!; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd; });
  return odd;
}
/** How far the point is from the nearest piece. */
export const nearest = (walls: readonly Wall[], x: number, z: number): number => walls.reduce((d, w) => Math.min(d, toWall([x, z], w)), Infinity);

// ---- stones ----

/** What a mesh is made of. Every face has its own corners, so its edges are sharp. */
export interface Stones { readonly positions: number[]; readonly normals: number[]; readonly colors: number[]; readonly indices: number[] }
export const noStones = (): Stones => ({ positions: [], normals: [], colors: [], indices: [] });
/** Repeatable 0 to 1, so the same city looks the same every time. */
const hash = (a: number, b: number): number => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/** A face with its corners in turn, either way round; a gable has the last two in one. `behind`: a point on its inner side. */
function face(s: Stones, a: P3, b: P3, c: P3, d: P3, col: Rgb, behind: P3): void {
  const o = s.positions.length / 3, u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
  const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], out = n[0]! * (a[0] - behind[0]) + n[1]! * (a[1] - behind[1]) + n[2]! * (a[2] - behind[2]) < 0 ? -1 : 1, l = out * (Math.hypot(n[0]!, n[1]!, n[2]!) || 1);
  for (const p of c === d ? [a, b, c] : [a, b, c, d]) { s.positions.push(...p); s.normals.push(n[0]! / l, n[1]! / l, n[2]! / l); s.colors.push(...col, 1); }
  s.indices.push(...(out > 0 ? [o, o + 2, o + 1] : [o, o + 1, o + 2]), ...(c === d ? [] : out > 0 ? [o, o + 3, o + 2] : [o, o + 2, o + 3]));
}
/** A block on a rectangle: `long` and `deep` are half its sides along and across (ux, uz), from y0 to y1. `wide`: how much wider its top is each way. */
function block(s: Stones, x: number, z: number, ux: number, uz: number, long: number, deep: number, y0: number, y1: number, col: Rgb, top: Rgb = col, wide = 0): void {
  const at = (l: number, d: number, y: number): P3 => [x + ux * l - uz * d, y, z + uz * l + ux * d], L = long + wide, D = deep + wide;
  const lo = [at(-long, -deep, y0), at(long, -deep, y0), at(long, deep, y0), at(-long, deep, y0)], hi = [at(-L, -D, y1), at(L, -D, y1), at(L, D, y1), at(-L, D, y1)], mid: P3 = [x, (y0 + y1) / 2, z];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(s, lo[j]!, lo[i]!, hi[i]!, hi[j]!, shade(col, i % 2 ? 0.94 : 1), mid); }
  face(s, hi[3]!, hi[2]!, hi[1]!, hi[0]!, top, mid);
}

const STONE: Rgb = [0.66, 0.58, 0.45], FOOT: Rgb = [0.5, 0.43, 0.33], PATH: Rgb = [0.76, 0.69, 0.56], MUD: readonly Rgb[] = [[0.78, 0.7, 0.57], [0.71, 0.61, 0.47], [0.82, 0.76, 0.66]], ROOF: readonly Rgb[] = [[0.56, 0.3, 0.2], [0.61, 0.35, 0.23], [0.5, 0.29, 0.21]], WOOD: Rgb = [0.3, 0.21, 0.14];

/** Where the holes lie in wall w, as shares of it from its first end. Holes in other walls are left out. */
export function gapsIn(w: Wall, holes: readonly Wall[]): [number, number][] {
  const len = dist([w.x1, w.z1], [w.x2, w.z2]) || 1, ux = (w.x2 - w.x1) / len, uz = (w.z2 - w.z1) / len, on = (x: number, z: number): number => ((x - w.x1) * ux + (z - w.z1) * uz) / len;
  return holes.filter(h => toWall([(h.x1 + h.x2) / 2, (h.z1 + h.z2) / 2], w) < 0.5).map(h => [on(h.x1, h.z1), on(h.x2, h.z2)].sort((a, b) => a - b) as [number, number]);
}

/** One piece of wall on the ground: its outer and inner face, the walk on top and the parapet with its teeth on the outer side. `holes` in it are left open (#373). */
function piece(s: Stones, w: Wall, H: HeightFn, inside: P2, holes: readonly Wall[] = []): void {
  const len = dist([w.x1, w.z1], [w.x2, w.z2]), ux = (w.x2 - w.x1) / len, uz = (w.z2 - w.z1) / len, n = Math.max(1, Math.round(len / STEP));
  // (-uz, ux) is one side of it. Outside is the side away from the defenders.
  const out = ((inside[0] - w.x1) * -uz + (inside[1] - w.z1) * ux) > 0 ? -1 : 1, y = Array.from({ length: n + 1 }, (_, i) => H(w.x1 + (ux * len * i) / n, w.z1 + (uz * len * i) / n));
  const level = (i: number): number => { const k = Math.floor(i); return k === i ? y[i]! : y[k]! + (y[k + 1]! - y[k]!) * (i - k); };
  const at = (i: number, d: number, up: number): P3 => [w.x1 + (ux * len * i) / n - uz * d, level(i) + up, w.z1 + (uz * len * i) / n + ux * d];
  let runs: (readonly [number, number])[] = []; // the parts of this step that stand, counted in steps
  /** An upright face `d` metres to the side, seen from the side `away` points to, and a level one. */
  const side = (_: number, d: number, lo: number, hi: number, away: number, col: Rgb): void => { for (const [i, j] of runs) face(s, at(j, d, lo), at(i, d, lo), at(i, d, hi), at(j, d, hi), col, at(i, d - Math.sign(away), lo)); };
  const flat = (_: number, d0: number, d1: number, up: number, col: Rgb): void => { for (const [i, j] of runs) face(s, at(i, d0, up), at(j, d0, up), at(j, d1, up), at(i, d1, up), col, at(i, d0, up - 1)); };
  const T = HALF_THICK, lip = out * (T - 0.55), gaps = holes.length ? gapsIn(w, holes) : [];
  for (let i = 0; i < n; i++) {
    runs = [[i, i + 1]];
    for (const [a, b] of gaps) runs = runs.flatMap(([p, q]) => ([[p, Math.min(q, a * n)], [Math.max(p, b * n), q]] as const).filter(([u, v]) => v - u > 1e-6));
    const k = 0.96 + 0.08 * hash(w.x1 + i, w.z1), k2 = 0.96 + 0.08 * hash(w.z1 - i, w.x1);
    for (const d of [T, -T]) {
      side(i, d, -1.2, 1.1, d, shade(FOOT, k));
      side(i, d, 1.1, d * out > 0 ? WALK + PARAPET : WALK, d, shade(STONE, k2));
    }
    flat(i, -out * T, lip, WALK, shade(PATH, k));
    side(i, lip, WALK, WALK + PARAPET, -out, shade(STONE, k));
    flat(i, lip, out * T, WALK + PARAPET, shade(PATH, k2));
    // Two teeth to a piece.
    for (const f of [0.25, 0.75]) {
      const g = (i + f) / n; if (gaps.some(([a, b]) => g * len > a * len - 0.6 && g * len < b * len + 0.6)) continue;
      const x = w.x1 + ux * len * g, z = w.z1 + uz * len * g, base = y[i]! * (1 - f) + y[i + 1]! * f + WALK + PARAPET, c = out * (T - 0.275);
      block(s, x - uz * c, z + ux * c, ux, uz, 0.55, 0.275, base - 0.3, base + MERLON, shade(STONE, k), shade(PATH, k));
    }
  }
}

function tower(s: Stones, t: Tower, H: HeightFn): void {
  // A gate tower is no deeper than men keep from the wall. A corner may stand out: the fight is not there.
  const [long, deep, high] = t.gate ? [GATE_LONG, 1.5, 7.2] : [3.2, 3.2, 6.4], y = H(t.x, t.z), ux = t.gate ? t.ux : (t.ux + t.uz) * Math.SQRT1_2, uz = t.gate ? t.uz : (t.uz - t.ux) * Math.SQRT1_2;
  block(s, t.x, t.z, ux, uz, long, deep, y - 2, y + 1.3, FOOT);
  block(s, t.x, t.z, ux, uz, long, deep, y + 1.3, y + high - 1.4, shade(STONE, 1.03));
  // The top stands out over the shaft, higher than any man.
  const wide = t.gate ? 0.7 : 0.6;
  block(s, t.x, t.z, ux, uz, long, deep, y + high - 1.4, y + high - 0.7, shade(STONE, 0.86), PATH, wide);
  const L = long + wide, D = deep + wide;
  block(s, t.x, t.z, ux, uz, L, D, y + high - 0.7, y + high, STONE, PATH);
  for (const l of [-1, 0, 1]) for (const d of [-1, 1]) block(s, t.x + ux * l * (L - 0.5) - uz * d * (D - 0.3), t.z + uz * l * (L - 0.5) + ux * d * (D - 0.3), ux, uz, 0.5, 0.3, y + high, y + high + MERLON, STONE, PATH);
}

/** The wall with its towers. `inside`: where the defenders stand, so that the parapet looks the other way. */
export function wallStones(p: WallPlan, H: HeightFn, inside: P2): Stones { return towerStones(p, H, runStones(p, H, inside)); }
/** The wall without its towers, and with `holes` in it (#373). */
export function runStones(p: WallPlan, H: HeightFn, inside: P2, holes: readonly Wall[] = []): Stones { const s = noStones(); for (const w of p.pieces) piece(s, w, H, inside, holes); return s; }
export function towerStones(p: WallPlan, H: HeightFn, s = noStones()): Stones { for (const t of p.towers) tower(s, t, H); return s; }

/** Half the width of the road through a gate, how far it runs in and out, and over how much of its ends it is lost in the grass. Metres. */
const ROAD = 5, ROAD_IN = 250, ROAD_OUT = 175, ROAD_FADE = 60, DIRT: Rgb = [0.56, 0.48, 0.32];
/** Across the road: how far out, and how much of it is dirt there. */
const ACROSS = [[-1, 0], [-0.62, 0.8], [-0.2, 0.9], [0.2, 0.9], [0.62, 0.8], [1, 0]] as const;
/**
 * A worn road straight through each gate, so that the way in reads from above. Its edges have the color of the ground
 * (`grass`). `ground`: the height of the drawn ground, which is flat between its corners and so in places a hand above
 * or below the true one.
 */
export function roadStones(p: WallPlan, ground: HeightFn, grass: (x: number, z: number) => Rgb, inside: P2, s = noStones()): Stones {
  for (const g of p.gates) {
    const [a, b] = g.ends, l = dist(a, b) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, on = (inside[0] - g.x) * -uz + (inside[1] - g.z) * ux > 0 ? 1 : -1;
    const step = 4, from = -Math.round(ROAD_OUT / step), to = Math.round(ROAD_IN / step), n = ACROSS.length, first = s.positions.length / 3;
    for (let k = from; k <= to; k++) for (const [d, much] of ACROSS) {
      // Wider in the gate, where everybody treads, and never quite straight.
      const f = k * step * on, wide = d * (ROAD + 0.9 * (hash(k, 5) - 0.5) + Math.max(0, 5 - Math.abs(k * step) * 0.3)) + 2.2 * Math.sin(k * 0.11) * Math.min(1, Math.abs(k) / 9);
      const x = g.x - uz * f + ux * wide, z = g.z + ux * f + uz * wide, e = 3, nx = ground(x - e, z) - ground(x + e, z), nz = ground(x, z - e) - ground(x, z + e), nl = Math.hypot(nx, 2 * e, nz);
      const m = much * Math.min(1, ((k - from) * step) / ROAD_FADE, ((to - k) * step) / ROAD_FADE) * (0.88 + 0.12 * hash(k, d * 7)), c = grass(x, z);
      s.positions.push(x, ground(x, z) + 0.08, z); s.normals.push(nx / nl, (2 * e) / nl, nz / nl);
      s.colors.push(c[0] + (DIRT[0] - c[0]) * m, c[1] + (DIRT[1] - c[1]) * m, c[2] + (DIRT[2] - c[2]) * m, 1);
    }
    for (let k = 0; k < to - from; k++) for (let j = 0; j + 1 < n; j++) {
      const o = first + k * n + j, q = [o, o + n, o + n + 1, o, o + n + 1, o + 1];
      s.indices.push(...(on > 0 ? q.reverse() : q));
    }
  }
  return s;
}

export interface House { readonly x: number; readonly z: number; readonly a: number; readonly long: number; readonly deep: number; readonly high: number; readonly k: number }
/** Where nobody of either army stands or goes in the usual course of a battle: this far inside the wall, beside the ground behind the gate and at the back. Metres. */
const OFF_WALL = 13, OFF_UNIT = 24, OFF_GATE = 128, OFF_ROAD = 13;

/** Simple houses inside the ring, clear of the wall, of where units stand when the battle opens (`units`) and of the ground behind the gates. */
export function housesOf(p: WallPlan, units: readonly { readonly x: number; readonly z: number }[], half: number): House[] {
  const { town, gates, pieces } = p, out: House[] = [];
  if (!town) return out;
  const xs = town.map(c => c[0]), zs = town.map(c => c[1]), step = 19;
  let row = 0;
  for (let z = Math.min(...zs) + step; z < Math.max(...zs); z += step, row++) for (let x = Math.min(...xs) + step * 0.75; x < Math.max(...xs); x += step) {
    const r = (k: number): number => hash(x + k * 17, z - k * 5), px = x + (r(1) - 0.5) * 4, pz = z + (r(2) - 0.5) * 3, off = Math.max(Math.abs(px), Math.abs(pz)) > half + 8;
    if (r(3) < 0.16 || !within(town, px, pz) || nearest(pieces, px, pz) < OFF_WALL) continue;
    if (gates.some(g => { const [a, b] = g.ends, l = dist(a, b) || 1; return Math.abs(((px - g.x) * (b[0] - a[0]) + (pz - g.z) * (b[1] - a[1])) / l) < OFF_ROAD; })) continue;
    // On the field itself: not where they stand, not between them, and not where the fight at the gate goes.
    if (!off && (gates.some(g => dist([px, pz], [g.x, g.z]) < OFF_GATE) || units.some(u => Math.abs(u.x - px) < OFF_UNIT * 2 && Math.abs(u.z - pz) < OFF_UNIT) || between(units, px, pz))) continue;
    out.push({ x: px, z: pz, a: (row % 2 ? 0 : Math.PI / 2) + (r(4) - 0.5) * 0.24, long: 4.6 + 2.4 * r(5), deep: 3.2 + 1.1 * r(6), high: 3.1 + 1.6 * r(7), k: r(8) });
  }
  return out;
}
/** Is the point between units, so that they walk over it when they are sent about? */
const between = (units: readonly { readonly x: number; readonly z: number }[], x: number, z: number): boolean => units.some(u => u.x > x - 30) && units.some(u => u.x < x + 30) && units.some(u => u.z > z - 40);

/** A house with a pitched roof and a door. */
function house(s: Stones, q: House, H: HeightFn): void {
  const ux = Math.cos(q.a), uz = Math.sin(q.a), y = H(q.x, q.z), wall = MUD[Math.floor(q.k * 3)]!, roof = ROOF[Math.floor(q.k * 29) % 3]!, eave = 0.5, rise = q.deep * 0.55;
  const at = (l: number, d: number, up: number): P3 => [q.x + ux * l - uz * d, y + up, q.z + uz * l + ux * d], L = q.long, D = q.deep, h = q.high, mid = at(0, 0, 0);
  block(s, q.x, q.z, ux, uz, L, D, y - 1.5, y + h, wall);
  face(s, at(-L - eave, -D - eave, h - 0.25), at(L + eave, -D - eave, h - 0.25), at(L + eave, 0, h + rise), at(-L - eave, 0, h + rise), roof, mid);
  face(s, at(L + eave, D + eave, h - 0.25), at(-L - eave, D + eave, h - 0.25), at(-L - eave, 0, h + rise), at(L + eave, 0, h + rise), shade(roof, 0.9), mid);
  for (const e of [-1, 1]) { const a = at(e * L, -D * e, h), b = at(e * L, D * e, h), c = at(e * L, 0, h + rise * 0.97); face(s, b, a, c, c, wall, mid); }
  for (const e of [-1, 1]) block(s, q.x - uz * e * D, q.z + ux * e * D, ux, uz, 0.6, 0.06, y - 0.5, y + 2, WOOD);
}
export function houseStones(houses: readonly House[], H: HeightFn, s = noStones()): Stones { for (const q of houses) house(s, q, H); return s; }
