// The trade ship of the campaign map (#316): the round, broad ship that a caravan's load goes to sea in. Nobody should take
// it for a warship: no ram, no oars, high round ends, one great square sail, and its cargo on deck where it can be seen.
// The load is told as on the pack animals (caravan-model.ts): copper in orange cakes, tin in pale bars, bronze in golden
// jars, iron in long dark bars, arms in sheaves of spears, armor in a row of breastplates (#359), and a load that cannot be made
// out is under canvas.
//
// Metres of the ship, bow toward +z, the waterline at y 0. Built with Art's modelling kit (../../style/hero/geom), but not
// one of Art's warships, whose shapes Eric has approved and nothing here touches. No Babylon here, so a test can run it.
import { add, apply, Geo, lerp3, mix, spline, surface, translate, tube, TAU, type V3 } from '../../style/hero/geom';
import type { P3, Rgb, Shape, Solid } from '../settlements/solid';
import { Glossy, IRON, IRON_TOP, plate, RUST, sheaf, type Pack } from './caravan-model';

/** 0 near, 2 as the map shows it from afar. */
export type TraderLevel = 0 | 1 | 2;
/**
 * The pieces, each one mesh for all trade ships. `hull`: wood, mast and ropes. `rig`: the yard and the pale bands of the
 * sail. `cloth`: the rest of the sail and the pennant, white, so that the color of a faction can be laid over it.
 */
export type TraderPart = 'hull' | 'rig' | 'cloth';
export const TRADER_LONG = 17.6;
/** Most triangles in a whole ship with both piles of its cargo, by level. */
export const TRADER_TRIS = [5000, 2200, 650] as const;
/** Where the mast stands, and the two piles of cargo: distance ahead of the middle. The deck they lie on. */
export const MAST_Z = 0.9, PILES = [3.45, -2.5] as const, DECK = 1.45;

const OAK: Rgb = [0.60, 0.41, 0.24], PALE: Rgb = [0.78, 0.60, 0.38], DARK: Rgb = [0.27, 0.18, 0.12], WALE: Rgb = [0.38, 0.23, 0.13], RAIL: Rgb = [0.93, 0.86, 0.70], ROPE: Rgb = [0.80, 0.71, 0.54], CREAM: Rgb = [0.97, 0.92, 0.79], TILE: Rgb = [0.70, 0.36, 0.22];
const lit = (c: Rgb, k: number): V3 => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];

const STERN = -7.4, BOW = 7.2;
/** Half the width along the hull, 0 at the stern to 1 at the bow: broad nearly all the way, and round at both ends. */
const beam = (t: number): number => 3.25 * Math.pow(Math.sin(Math.PI * mix(0.003, 0.997, t)), 0.55);
/** More cuts toward the ends, where it is round. */
const ends = (t: number): number => mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.8);
/** The rail sweeps up at both ends, higher at the stern. */
const rail = (t: number): number => 2.35 + 2.5 * Math.pow(1 - t, 4.5) + 1.7 * Math.pow(t, 4.5);
const keel = (t: number): number => -0.6 + 0.35 * Math.pow(Math.abs(2 * t - 1), 6);
const side = (t: number, v: number, e: number, out = 0): V3 => [e * (beam(t) * Math.pow(Math.sin((v * Math.PI) / 2), 0.5) + out), mix(keel(t), rail(t), v), mix(STERN, BOW, t) + (-1.0 * Math.pow(1 - t, 3) + 1.1 * Math.pow(t, 3)) * v];

const spar = (g: Geo, a: V3, b: V3, r0: number, r1: number, c: Rgb, sides: number): void => { tube(g, t => lerp3(a, b, t), t => mix(r0, r1, t), sides, 1, Math.abs(b[1] - a[1]) > Math.hypot(b[0] - a[0], b[2] - a[2]) ? [0, 0, 1] : [0, 1, 0], { col: u => lit(c, 0.86 + 0.18 * Math.sin(u * TAU)) }); };
/** A block, its underside left out. */
const block = (g: Geo, x: number, w: number, y0: number, y1: number, z: number, d: number, c: Rgb, top: Rgb): void => {
  const m = translate(x, 0, z), q = (n: V3, k: number, f: (u: number, v: number) => V3, col: Rgb): void => { surface(g, 1, 1, (u, v) => apply(m, f(u, v)), { inside: add([x, (y0 + y1) / 2, z], [n[0] * -20, n[1] * -20, n[2] * -20]), col: () => lit(col, k) }); };
  for (const e of [1, -1]) { q([0, 0, e], 0.86, (u, v) => [(u - 0.5) * w, mix(y0, y1, v), (e * d) / 2], c); q([e, 0, 0], 0.8, (u, v) => [(e * w) / 2, mix(y0, y1, v), (u - 0.5) * d], c); }
  q([0, 1, 0], 1, (u, v) => [(u - 0.5) * w, y1, (v - 0.5) * d], top);
};

/** The sail: where a point of it is, `u` across from left to right and `v` up from the foot, before the wind. The mast is at x 0, z 0. */
const FOOT = 3.9, HEAD = 11.2;
const sailAt = (u: number, v: number): V3 => [(2 * u - 1) * mix(4.7, 5.5, v), mix(FOOT, HEAD, v) + 0.35 * (1 - v) * Math.pow(2 * u - 1, 2), 0.35 + 2.1 * Math.sin(Math.PI * Math.min(1, 0.08 + 0.92 * v)) * (1 - 0.6 * Math.pow(2 * u - 1, 2))];
/** Its bands from left to right: where each ends, and whether it is of the faction's color. A merchant's stripes, where a navy has its device. */
const BANDS = [[0.2, true], [0.31, false], [0.69, true], [0.8, false], [1, true]] as const;

export function traderParts(level: TraderLevel): Record<TraderPart, Geo> {
  const by = (near: number, mid: number, far: number): number => [near, mid, far][level]!, hull = new Geo(), rig = new Geo(), cloth = new Geo();
  // The sides, a few planks at a time, so that each keeps its own color.
  const strakes: readonly (readonly [from: number, to: number, Rgb])[] = level === 2 ? [[0, 0.36, DARK], [0.36, 0.7, OAK], [0.7, 0.83, WALE], [0.83, 1, PALE]] : [[0, 0.22, DARK], [0.22, 0.36, DARK], [0.36, 0.5, OAK], [0.5, 0.62, PALE], [0.62, 0.72, OAK], [0.72, 0.82, WALE], [0.82, 1, PALE]];
  const long = by(26, 14, 9);
  for (const e of [1, -1]) {
    for (const [a, b, c] of strakes) surface(hull, long, 1, (t, v) => side(t, mix(a, b, v), e, c === WALE ? 0.09 : 0), { warpU: ends, inside: [0, 1.4, 0], col: (t, v) => lit(c, (0.84 + 0.18 * v) * (0.96 + 0.06 * Math.sin(t * 37 + a * 30))) });
    surface(hull, long, 1, (t, v) => { const p = side(t, 1, e, mix(-0.2, 0.12, v)); return [p[0], p[1] + 0.05, p[2]]; }, { warpU: ends, inside: [0, -40, 0], col: () => lit(RAIL, 1) });
    surface(hull, long, 1, (t, v) => { const p = side(t, 1, e, -0.2); return [p[0], mix(DECK - 0.1, p[1] + 0.05, v), p[2]]; }, { warpU: ends, inside: [e * 60, 3, 0], col: (_t, v) => lit(OAK, 0.5 + 0.35 * v) });
  }
  surface(hull, long, 1, (t, v) => { const s = mix(0.006, 0.994, t), p = side(s, Math.min(1, (DECK - keel(s)) / (rail(s) - keel(s))), 1, -0.02); return [Math.max(0, p[0]) * (2 * v - 1), DECK, p[2]]; }, { warpU: ends, inside: [0, -40, 0], col: t => lit(PALE, 0.86 + 0.06 * Math.sin(t * 50)) });
  // Both ends are closed by a post. The one at the stern curls forward over the helmsman, the one at the bow stands up plain.
  const aft = spline([[0, -0.3, -7.0], [0, 2.2, -8.0], [0, 4.7, -8.6], [0, 6.5, -8.1], [0, 7.0, -6.9], [0, 6.3, -6.5]]), fore = spline([[0, -0.3, 6.7], [0, 1.8, 7.7], [0, 4.1, 8.5], [0, 5.3, 8.6]]);
  tube(hull, aft, t => mix(0.36, 0.17, t), by(8, 5, 3), by(16, 9, 5), [1, 0, 0], { col: (_u, t) => lit(t > 0.62 ? RAIL : WALE, 0.95) });
  tube(hull, fore, t => mix(0.36, 0.24, t), by(8, 5, 3), by(8, 5, 2), [1, 0, 0], { col: (_u, t) => lit(t > 0.8 ? RAIL : WALE, 0.95) });
  // A little house for the master, and a steering oar on either side of it.
  block(hull, 0, 3.1, DECK, 3.5, -5.55, 2.0, PALE, TILE);
  if (level < 2) { block(hull, 0, 3.6, 3.5, 3.68, -5.55, 2.4, TILE, TILE); block(hull, 0, 0.8, DECK, 2.9, -4.54, 0.06, DARK, DARK); }
  for (const e of [1, -1]) if (level < 2 || e > 0) {
    spar(hull, [e * 2.3, 3.6, -5.7], [e * 3.2, -0.5, -8.0], 0.11, 0.09, PALE, by(6, 4, 3));
    if (level < 2) surface(hull, 1, 1, (u, v) => [e * mix(2.92, 3.2, v), mix(0.75, -0.5, v), mix(-7.3, -8.0, v) + (u - 0.5) * 1.2], { inside: [0, 0, -7.5], col: () => lit(OAK, 0.9) });
  }
  if (level < 2) for (const e of [1, -1]) { // an eye on either bow, so that she finds her way
    const at = (r: number, out: number) => (u: number, v: number): V3 => { const a = u * TAU; return side(0.89 + (Math.cos(a) * r * v) / 15, 0.74 + (Math.sin(a) * r * v) / 4.2, e, out); };
    surface(hull, by(14, 8, 0), 1, at(0.62, 0.13), { closedU: true, inside: [0, 2, 0], col: () => lit(CREAM, 1) });
    surface(hull, by(12, 7, 0), 1, at(0.3, 0.17), { closedU: true, inside: [0, 2, 0], col: () => lit(DARK, 0.5) });
  }
  // The mast and its ropes.
  spar(hull, [0, DECK, MAST_Z], [0, 12.5, MAST_Z], 0.26, 0.13, OAK, by(8, 5, 3));
  if (level < 2) {
    for (const e of [1, -1]) for (const z of by(3, 2, 0) === 3 ? [-1.8, -0.7, 0.4] : [-1.5, 0.2]) spar(hull, [e * 3.0, 2.4, MAST_Z + z], [0, 11.7, MAST_Z], 0.045, 0.04, ROPE, 3);
    spar(hull, [0, 5.0, 8.5], [0, 12.0, MAST_Z], 0.05, 0.05, ROPE, 3); spar(hull, [0, 6.6, -7.8], [0, 12.0, MAST_Z], 0.05, 0.05, ROPE, 3);
    for (const [x, z, tunic] of [[0.6, -7.0, CREAM], [-1.7, 1.6, TILE], [0.3, 6.05, PALE]] as const) crew(hull, x, z, tunic, by(7, 5, 0));
  }
  // The sail. It turns about the mast, so it is built round it and put in its place by `traderPose`.
  spar(rig, [-5.9, HEAD + 0.12, 0.42], [5.9, HEAD + 0.12, 0.42], 0.17, 0.17, OAK, by(7, 5, 3));
  const rows = by(12, 7, 5);
  let from = 0;
  for (const [to, own] of BANDS) {
    const a = from, wide = Math.max(1, Math.round((to - a) * by(20, 11, 5)));
    surface(own ? cloth : rig, wide, rows, (u, v) => sailAt(mix(a, to, u), v), { inside: false, col: (u, v) => { const x = mix(a, to, u), seam = level < 2 && Math.abs(Math.sin(v * Math.PI * 5)) < 0.13 ? 0.9 : 1, k = (0.88 + 0.12 * Math.sin(Math.PI * x) * Math.sin(Math.PI * v)) * seam; return own ? [k, k, k] : lit(CREAM, k); } });
    from = to;
  }
  if (level < 2) for (const u of [0.02, 0.98]) spar(rig, sailAt(u, 0), [(u - 0.5) * 6.4, 2.5, -3.2], 0.045, 0.045, ROPE, 3);
  // On the great band the sign of the trade: a cake of copper with four horns, as metal has been cast for the sea since the first ships.
  if (level < 2) for (const e of [1, -1]) {
    const f = (a: number, r: number): V3 => { // four corners, and between them the sides drawn in
      const x = (a % 1) * 4, i = Math.floor(x), t = x - i, c = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const, [ax, ay] = c[i % 4]!, [bx, by_] = c[(i + 1) % 4]!, k = r * (1 - 1.5 * t * (1 - t)), p = sailAt(0.5 + 0.135 * mix(ax, bx, t) * k, 0.52 + 0.24 * mix(ay, by_, t) * k);
      return [p[0], p[1], p[2] + e * 0.07];
    };
    surface(rig, by(32, 16, 0), 2, f, { inside: [0, 7.5, e * -40], col: () => lit(CREAM, 0.98) });
  }
  // A pennant at the masthead, blown forward as the sail is.
  const flag = (u: number, v: number): V3 => [0.3 * Math.sin(u * 5) * u, 13.5 - v * 1.15 * (1 - 0.85 * u) - 0.35 * u, 3.4 * u];
  spar(rig, [0, 12.3, 0], [0, 13.6, 0], 0.07, 0.05, OAK, 3);
  surface(cloth, by(8, 4, 2), 1, flag, { inside: false, col: () => 1 });
  return { hull, rig, cloth };
}
/** One of the crew, on his feet on the deck. */
function crew(g: Geo, x: number, z: number, tunic: Rgb, sides: number): void {
  surface(g, sides, 3, (u, v) => { const [r, y] = ([[0.3, 0], [0.24, 0.8], [0.3, 1.35], [0.1, 1.5]] as const)[Math.round(v * 3)]!, a = u * TAU; return [x + Math.cos(a) * r, DECK + y, z + Math.sin(a) * r * 0.7]; }, { closedU: true, col: (_u, v) => lit(tunic, 0.8 + 0.2 * v) });
  surface(g, sides, 3, (u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI; return [x + Math.cos(b) * Math.cos(a) * 0.15, DECK + 1.66 + Math.sin(b) * 0.18, z + Math.cos(b) * Math.sin(a) * 0.16]; }, { closedU: true, col: (_u, v) => (v > 0.55 ? lit(DARK, 0.9) : [0.75, 0.54, 0.39]) });
}

const TIN: Rgb = [0.80, 0.87, 0.95], TIN_TOP: Rgb = [0.97, 0.99, 1], COPPER: Rgb = [0.78, 0.31, 0.12], COPPER_TOP: Rgb = [1, 0.51, 0.25], BRONZE: Rgb = [0.62, 0.40, 0.11], BRONZE_TOP: Rgb = [0.90, 0.64, 0.21], CANVAS: Rgb = [0.64, 0.55, 0.40], CANVAS_TOP: Rgb = [0.80, 0.72, 0.56], CORD: Rgb = [0.33, 0.24, 0.15];
/** One pile of the cargo, on the deck round x 0, z 0: metal, with a canvas drawn half over it, or nothing but canvas. */
export function pileShape(what: Pack, level: TraderLevel): Shape {
  const g = new Glossy(), W = 1.95, D = 1.25, fine = level < 2;
  /** Canvas over the load, from z0 to z1, with a cord round it. */
  const cover = (s: Solid, z0: number, z1: number, h: number): void => { s.box(-W - 0.08, W + 0.08, 0, h * 0.62, z0, z1, CANVAS).hip(-W - 0.08, W + 0.08, z0, z1, h * 0.62, h, 0.5, CANVAS, CANVAS_TOP); if (fine) for (const x of [-1, 1]) s.box(x - 0.06, x + 0.06, 0, h + 0.03, z0 - 0.03, z1 + 0.03, CORD); };
  if (what === 'hidden') return g.add(0, s => cover(s, -D, D, 1.75)).out;
  g.add(0, s => cover(s, -D - 0.1, -0.35, 1.95));
  if (what === 'copper') g.add(0.45, s => {
    // Cakes with four horns, laid crosswise in stacks.
    const cake = (x: number, y: number, z: number, w: number, d: number): void => {
      const rim: P3[] = [[-w, y, -d], [0, y, -d * 0.62], [w, y, -d], [w * 0.7, y, 0], [w, y, d], [0, y, d * 0.62], [-w, y, d], [-w * 0.7, y, 0]].map(([a, b, c]): P3 => [a! + x, b!, c! + z]), up = 0.34;
      for (let i = 0; i < 8; i++) { const a = rim[i]!, b = rim[(i + 1) % 8]!; s.face([a, b, [b[0], y + up, b[2]], [a[0], y + up, a[2]]], COPPER, [x, y, z]); }
      const m: P3 = [x, y + up, z]; for (let i = 0; i < 8; i++) { const a = rim[i]!, b = rim[(i + 1) % 8]!; s.face([[a[0], y + up, a[2]], [b[0], y + up, b[2]], m], COPPER_TOP, [x, y - 9, z]); }
    };
    if (fine) for (const [x, n] of [[-1.2, 4], [0, 5], [1.2, 3]] as const) for (let i = 0; i < n; i++) cake(x + (i % 2 ? 0.05 : -0.04), i * 0.38, 0.5 + (i % 3) * 0.04, 0.56, 0.72);
    else for (const [x, h] of [[-1.02, 1.35], [1.02, 1.7]] as const) s.box(x - 0.86, x + 0.86, 0, h, -0.35, D + 0.05, COPPER, COPPER_TOP);
  });
  else if (what === 'tin') g.add(0.6, s => {
    if (fine) [4, 3, 2, 1].forEach((n, row) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.96, y = row * 0.42; s.box(x - 0.43, x + 0.43, y, y + 0.38, -0.3 + row * 0.03, D + 0.1 - row * 0.05, TIN, TIN_TOP); } });
    else { s.box(-W, W, 0, 0.62, -0.35, D + 0.05, TIN, TIN_TOP); s.box(-W * 0.66, W * 0.66, 0.62, 1.15, -0.35, D - 0.05, TIN, TIN_TOP); s.box(-W * 0.33, W * 0.33, 1.15, 1.7, -0.35, D - 0.15, TIN, TIN_TOP); }
  });
  else if (what === 'iron') g.add(0.3, s => {
    // Bars that lie along the ship's side, in rows, rusty at their ends.
    const bar = (x0: number, x1: number, y: number, z: number, w: number, h: number): void => { s.box(x0 + 0.2, x1 - 0.2, y, y + h, z - w, z + w, IRON, IRON_TOP); for (const [a, b] of [[x0, x0 + 0.2], [x1 - 0.2, x1]] as const) s.box(a, b, y, y + h, z - w, z + w, RUST, RUST); };
    if (fine) (level ? [3, 2] : [4, 3, 2]).forEach((n, row) => { for (let i = 0; i < n; i++) { const off = (((i * 5 + row * 3) % 4) - 1.5) * 0.07; bar(-W + 0.1 + off, W - 0.1 + off, row * 0.44, 0.5 + (i - (n - 1) / 2) * (level ? 0.56 : 0.42), level ? 0.25 : 0.185, 0.4); } });
    else { bar(-W, W, 0, 0.5, 0.82, 0.7); bar(-W, W, 0.7, 0.5, 0.5, 0.7); }
  });
  else if (what === 'arms') g.add(0.5, s => { for (const x of fine ? [-1.25, 0, 1.25] : [0]) sheaf(s, x, 0.45, 0, 2.25, fine ? 0.36 : 0.7, level ? 4 : 7, fine ? 0.05 + level * 0.025 : 0.14); });
  else if (what === 'armor') g.add(0.62, s => { for (const x of fine ? [-1.3, 0, 1.3] : [-0.8]) plate(s, x, 0, 0.5, fine ? 0.62 : 0.95, fine ? 1.75 : 2.1, level ? 5 : 9); });
  else g.add(0.55, s => {
    for (const x of [-1.25, 0, 1.25]) s.drum(x, 0.45, 0.3, 0.58, 0, 0.75, fine ? 9 : 5, BRONZE, null).drum(x, 0.45, 0.58, 0.24, 0.75, 1.3, fine ? 9 : 5, BRONZE_TOP, null).drum(x, 0.45, 0.24, 0.36, 1.3, 1.55, fine ? 9 : 5, BRONZE, CORD);
  });
  return g.out;
}
/** Triangles of a whole ship: its pieces and two piles. */
export const traderTris = (level: TraderLevel, what: Pack): number => Object.values(traderParts(level)).reduce((n, g) => n + g.tris, 0) + (2 * pileShape(what, level).indices.length) / 3;

/** Where a ship is and what the sea does with it. */
export interface Trading {
  /** Km. */ x: number; y: number; z: number;
  /** Radians from north toward east. */ heading: number;
  /** Km for each metre of ship. */ scale: number;
  /** Seconds, for the swell. */ clock: number;
  /** 0 it lies still, 1 it runs before the wind. */ way: number;
  /** The yard, radians it is turned from square. */ brace: number;
  /** Radians she leans in a turn. */ heel: number;
  /** 0 afloat, 1 gone under. */ sink: number;
}
const ROLL = 0.055, PITCH = 0.03, SWELL_S = 4.2;
/** Written for thin instances, sixteen numbers each: the hull, and the sail, which fills and slackens and turns with its yard. */
export function traderPose(s: Trading, hull: Float32Array, at: number, sail: Float32Array, to: number): void {
  const w = (s.clock / SWELL_S) * TAU, d = s.sink, gone = Math.max(0, (d - 0.25) / 0.75) ** 2, k = s.scale * (1 - 0.7 * gone);
  // Under way she leans a little from the wind, which comes from the west, and lifts her bow to the swell.
  const roll = ROLL * Math.sin(w) + 0.05 * s.way * Math.cos(s.heading) + s.heel + 1.15 * Math.min(1, d * 1.6), pitch = PITCH * (1 + 0.5 * s.way) * Math.sin(w * 0.77 + 1) - 0.55 * gone, up = 0.1 * Math.sin(w * 1.3) - 0.5 * d - 3.2 * gone;
  const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch), ch = Math.cos(s.heading), sh = Math.sin(s.heading);
  // Rolled about her length, then pitched, then turned to her heading: the columns are where her right side, her mast and her bow point.
  const col = (x: number, y: number, z: number): V3 => { const rx = x * cr + y * sr, ry = -x * sr + y * cr, py = ry * cp - z * sp, pz = ry * sp + z * cp; return [(rx * ch + pz * sh) * k, py * k, (-rx * sh + pz * ch) * k]; };
  const X = col(1, 0, 0), Y = col(0, 1, 0), Z = col(0, 0, 1);
  const put = (m: Float32Array, o: number, a: V3, b: V3, c: V3, p: V3): void => { m[o] = a[0]; m[o + 1] = a[1]; m[o + 2] = a[2]; m[o + 3] = 0; m[o + 4] = b[0]; m[o + 5] = b[1]; m[o + 6] = b[2]; m[o + 7] = 0; m[o + 8] = c[0]; m[o + 9] = c[1]; m[o + 10] = c[2]; m[o + 11] = 0; m[o + 12] = p[0]; m[o + 13] = p[1]; m[o + 14] = p[2]; m[o + 15] = 1; };
  const o: V3 = [s.x, s.y + up * k, s.z];
  put(hull, at, X, Y, Z, o);
  const c = Math.cos(s.brace), n = Math.sin(s.brace), full = 0.5 + 0.5 * s.way + 0.07 * Math.sin(w * 2.1), mast = add(o, [Z[0] * MAST_Z, Z[1] * MAST_Z, Z[2] * MAST_Z]);
  put(sail, to, [X[0] * c - Z[0] * n, X[1] * c - Z[1] * n, X[2] * c - Z[2] * n], Y, [(X[0] * n + Z[0] * c) * full, (X[1] * n + Z[1] * c) * full, (X[2] * n + Z[2] * c) * full], mast);
}
