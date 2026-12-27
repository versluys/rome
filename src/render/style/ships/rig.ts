// The rig of the warships in the naval battle (#379): masts that stand with their shrouds and stays, and yards and sails that turn on
// them with the wind. Eric, Dec 27: "I want to see masts, rigging, sailors on deck, realistic rig layouts that move with the winds".
// The hulls are those of galley.ts. No Babylon here, so shapes, trim and matrices are tested headless.
// Metres of ship, bow to +z. The pieces of a sail are built about its mast: x and z are measured from there, y from the water.
import { Geo, add, apply, chain, clamp, lerp3, mix, rotY, scale3, spline, sub, surface, translate, TAU } from '../hero/geom';
import type { V3, Xf } from '../hero/geom';
import { FACTION_COLORS } from '../palettes';
import { cloth, hx, lit, lod, flagTo } from './build';
import type { C, Lod } from './build';
import type { ShipId } from './fleet';
import { LINES, room, type Lines } from './hulls';
import { all, hole, rags } from './hurt';
import { bag, block, mapped, pole, round, type Bag } from './shapes';

const PINE = hx('#c99a68'), OAK = hx('#a87b4c'), ROPE = hx('#c4ab7a'), TARRED = hx('#43352a'), IRON = hx('#767a80'), BRONZE = hx('#d99a4a'), LINEN = hx('#e6dcc2');
/** Iron and bronze shine, all else is wood or rope. */
const of = (b: Bag, c: C): Geo => (c === IRON || c === BRONZE ? b.metal : b.timber);
const spar = (b: Bag, p: V3, q: V3, r0: number, r1: number, c: C, sides: number): void => pole(of(b, c), p, q, r0, r1, c, sides);
const spike = (b: Bag, p: V3, q: V3, r: number, c: C, sides: number): void => spar(b, p, q, r, 0.004, c, sides);
const box = (b: Bag, w: number, h: number, d: number, m: Xf, c: C): void => block(of(b, c), w, h, d, m, c);
const lid = (b: Bag, o: V3, r: number, c: C, sides: number): void => round(b.timber, o, [1, 0, 0], [0, 0, 1], [0, 1, 0], () => r, 0.01, sides, [0, 1], () => c);

export interface Mast { readonly foot: V3; readonly head: V3; readonly thick: number; /** The height of a basket for a lookout. */ readonly top?: number; /** Along the ship: where its shrouds are made fast on each side, how far out and how high. */ readonly shrouds: readonly number[]; readonly out: number; readonly rail: number; /** Where stays go from its head. */ readonly stays: readonly V3[] }
export interface Sail {
  /** A square sail hangs across the ship, a fore-and-aft one along it. */ readonly kind: 'square' | 'aft';
  /** Which mast, and where along the ship that stands. */ readonly mast: number; readonly z: number;
  /** The spar it hangs on, end to end, and the corner or corners the sheets hold. */ readonly yard: readonly [V3, V3]; readonly clews: readonly V3[];
  /** The other end of the triangle's foot, or of the boom. */ readonly boom?: readonly [V3, V3];
  /** Metres it bellies out in a strong wind. */ readonly belly: number;
  /** Where on deck the sheets and the braces are held: right, or both when there is one clew. */ readonly sheet: V3; readonly brace: V3;
}
export interface Rig { readonly masts: readonly Mast[]; readonly sails: readonly Sail[]; readonly flag: V3; /** Where the sailors stand who hold the ropes, and the one at the bow. */ readonly hands: readonly V3[] }

export const RIGS: Readonly<Record<ShipId, Rig>> = {
  span_galley: {
    masts: [{ foot: [0, 2.35, -2.85], head: [0, 14.4, -2.85], thick: 0.25, top: 12.95, shrouds: [-5.0, -3.9, -2.8], out: 2.95, rail: 3.1, stays: [[0, 9.2, 6.4], [1.9, 3.9, -10.2], [-1.9, 3.9, -10.2]] }],
    sails: [{ kind: 'square', mast: 0, z: -2.85, yard: [[-4.7, 12.1, 0.3], [4.7, 12.1, 0.3]], clews: [[-4.2, 5.7, 0.3], [4.2, 5.7, 0.3]], belly: 1.9, sheet: [2.7, 3.1, -6.0], brace: [2.2, 3.4, -9.4] }],
    flag: [0, 14.4, -2.85], hands: [[2.3, 2.35, -5.6], [-2.3, 2.35, -5.6], [2.35, 2.35, -1.6], [-2.35, 2.35, -1.6], [0.9, 2.35, 9.0]],
  },
  sunbeak: {
    masts: [
      { foot: [0, 3, 1.4], head: [0, 17.4, 1.7], thick: 0.29, top: 15.3, shrouds: [-1.6, -0.3, 1.0, 2.3], out: 3.2, rail: 3.6, stays: [[0, 6.6, 11.6], [0, 11.8, -6.0]] },
      { foot: [0, 3, -6.0], head: [0, 12.9, -5.8], thick: 0.22, shrouds: [-7.4, -6.3], out: 3.0, rail: 3.7, stays: [[0, 5.4, -14.2]] },
    ],
    sails: [
      { kind: 'aft', mast: 0, z: 1.6, yard: [[0.32, 6.9, 7.6], [0.32, 20.0, -6.3]], clews: [[0.32, 7.3, -6.4]], belly: 2.2, sheet: [2.7, 3.6, -4.8], brace: [2.3, 3.6, 8.2] },
      { kind: 'aft', mast: 1, z: -5.9, yard: [[0.26, 6.5, 3.6], [0.26, 14.6, -4.4]], clews: [[0.26, 6.9, -4.5]], belly: 1.3, sheet: [2.3, 4.2, -12.2], brace: [2.7, 3.6, -3.2] },
    ],
    flag: [0, 17.4, 1.7], hands: [[2.5, 3, -4.2], [-2.5, 3, -4.2], [2.45, 3, 2.6], [-2.45, 3, 2.6], [0.8, 3, 9.2], [0, 3, -12.3]],
  },
  fin_boat: {
    masts: [{ foot: [0, 0.1, 0.5], head: [0, 11.0, 0.1], thick: 0.15, shrouds: [-1.4, -0.3], out: 1.6, rail: 1.4, stays: [[0, 4.6, 7.6], [0, 3.7, -7.6]] }],
    sails: [{ kind: 'aft', mast: 0, z: 0.35, yard: [[0.18, 3.1, 3.5], [0.18, 12.0, -3.4]], clews: [[0.18, 3.35, -3.7]], boom: [[0.18, 3.05, 3.6], [0.18, 3.32, -3.8]], belly: 1.2, sheet: [1.2, 1.5, -4.6], brace: [1.1, 1.6, 4.3] }],
    flag: [0, 11.0, 0.1], hands: [[0.3, 0.75, -4.5], [-0.35, 0.75, -4.2]],
  },
};

// ---------- the wind in the sails ----------
/** How a sail stands: turned by `swing` radians about its mast, bellied to the right (more than 0) or left by `fill`, and out by `set` of its cloth, 0 furled to 1. A square sail bellies forward. */
export interface Trim { swing: number; fill: number; set: number }
/** The wind has to come from this far round, or the sail only holds the ship back: radians from right astern. */
const LIMIT = { square: 1.75, aft: 2.3 } as const;
const turned = (a: number): number => a - TAU * Math.round(a / TAU);
/**
 * The best stand of a sail for a wind that blows toward `to`, on a ship with this heading. In a calm or with the wind ahead it is furled,
 * and the oars do the work. `was` is the side it is on now (its swing): right before the wind it stays there, and does not flap from side to side.
 */
export function trim(kind: Sail['kind'], heading: number, to: number, force: number, was = 0): Trim {
  const rel = turned(to - heading), far = Math.abs(rel) / LIMIT[kind];
  if (force < 0.1 || far > 1) return { swing: 0, fill: 0.1, set: 0 };
  const full = 0.45 + 0.55 * Math.min(1, force * 1.2);
  if (kind === 'square') return { swing: clamp(rel * 0.62, -1.0, 1.0), fill: full, set: 1 };
  // The clew goes out to the side the wind blows to. Dead astern either side will do.
  const lee = Math.abs(rel) < 0.3 && was ? (was < 0 ? 1 : -1) : rel >= 0 ? 1 : -1;
  return { swing: -lee * mix(1.2, 0.16, far), fill: lee * full, set: 1 };
}
/** One step toward the stand it should have: men haul on ropes, and that takes time. The belly follows the side the clew is on. */
export function haul(now: Trim, want: Trim, kind: Sail['kind'], dt: number): void {
  const go = (a: number, b: number, by: number): number => a + clamp(b - a, -by, by);
  // It is furled where it stands, and swings only with its cloth out.
  if (want.set > 0) now.swing = go(now.swing, want.swing, 0.35 * dt);
  now.set = go(now.set, want.set, dt / 5);
  const fill = want.set > 0 ? Math.abs(want.fill) * (kind === 'aft' ? clamp(Math.abs(now.swing) / 0.14) : 1) : 0.15;
  now.fill = kind === 'aft' ? (now.swing <= 0 ? fill : -fill) : fill;
}
/** Where the pieces of a sail are on the ship: the yard, and the cloth, gathered up to the yard by `set` and out by `fill`, which a gust moves a little. */
export function sailPose(s: Sail, t: Trim, gust = 0): { yard: Xf; cloth: Xf } {
  const yard = chain(rotY(t.swing), translate(0, 0, s.z)), q = mix(0.04, 1, clamp(t.set)), k = Math.max(0.04, Math.abs(t.fill) * (1 + gust)) * mix(0.3, 1, q);
  // The cloth folds toward the yard along the line from the yard to the clew.
  const a = s.yard[0], along = sub(s.yard[1], a), to = s.clews[0]!, m: Xf = s.kind === 'square' ? chain(translate(0, -a[1], 0), scale3(1, q, 1), translate(0, a[1], 0)) : (() => {
    const [, ay, az] = along, by = to[1] - a[1], bz = to[2] - a[2], den = by * az - bz * ay, dy = az / den, dz = -ay / den, p = q - 1, o = -(dy * a[1] + dz * a[2]) * p;
    return [1, 0, 0, 0, 0, 1 + p * by * dy, p * by * dz, o * by, 0, p * bz * dy, 1 + p * bz * dz, o * bz];
  })();
  const c = s.kind === 'square' ? a[2] : a[0], out = s.kind === 'square' ? chain(translate(0, 0, -c), scale3(1, 1, k), translate(0, 0, c)) : chain(translate(-c, 0, 0), scale3(k, 1, 1), translate(c, 0, 0));
  return { yard, cloth: chain(out, m, yard) };
}

// ---------- shapes ----------
const at = (m: Mast, y: number): V3 => lerp3(m.foot, m.head, (y - m.foot[1]) / (m.head[1] - m.foot[1]));
/** Where a shroud is, from the rail (0) to the mast (1): sailors go up there. */
export function shroudAt(m: Mast, side: 1 | -1, i: number, t: number): V3 { return lerp3([side * m.out, m.rail, m.shrouds[i]!], at(m, (m.top ?? m.head[1]) - 0.35), t); }
const rope = (g: Bag, a: V3, b: V3, r = 0.035, c: C = TARRED): void => spar(g, a, b, r, r, c, 5);

function cask(g: Bag, L: Lod, x0: number, y: number, z: number, o: Lines): void {
  const x = Math.sign(x0) * Math.min(Math.abs(x0), Math.max(0, room(o, z, y + 0.1) - 0.36));
  surface(g.timber, L.by(12, 6, 4), 5, (u, v) => { const r = 0.27 + 0.09 * Math.sin(Math.PI * v), a = u * TAU; return [x + Math.cos(a) * r, y + 0.85 * v, z + Math.sin(a) * r]; }, { closedU: true, uvFn: (u, v) => [v * 0.85, u * 1.9], col: (u, v) => lit(Math.abs(v - 0.2) < 0.08 || Math.abs(v - 0.8) < 0.08 ? IRON : OAK, 0.8 + 0.2 * Math.sin(u * TAU * 3)) });
  lid(g, [x, y + 0.82, z], 0.27, lit(OAK, 0.75), L.by(12, 6, 4));
}
function coil(g: Bag, L: Lod, x: number, y: number, z: number): void {
  for (const [r, h] of [[0.34, 0.06], [0.30, 0.15], [0.33, 0.24]] as const) surface(g.timber, L.by(16, 8, 4), 5, (u, v) => { const a = u * TAU, b = v * TAU; return [x + Math.cos(a) * (r + 0.06 * Math.cos(b)), y + h + 0.06 * Math.sin(b), z + Math.sin(a) * (r + 0.06 * Math.cos(b))]; }, { inside: false, col: (u, v) => lit(ROPE, 0.75 + 0.25 * Math.sin(u * 40 + v * 6)) });
}
function hatch(g: Bag, y: number, z: number, w: number, d: number): void {
  box(g, w, 0.16, d, translate(0, y + 0.08, z), OAK); for (let i = 0; i < 4; i++) box(g, w - 0.24, 0.03, d / 8, translate(0, y + 0.17, z + d * ((i + 0.5) / 4 - 0.5)), TARRED);
}
/** The machine on a Sunbeak's foredeck: a stand, a stock with its bolt, and two arms with their string. */
function machine(g: Bag, y: number, z: number): void {
  for (const e of [1, -1]) spar(g, [e * 0.55, y, z - 0.35], [0, y + 1.15, z], 0.08, 0.06, OAK, 4); spar(g, [0, y, z + 0.7], [0, y + 1.15, z], 0.08, 0.06, OAK, 4);
  spar(g, [0, y + 1.1, z - 1.35], [0, y + 1.45, z + 1.0], 0.11, 0.09, PINE, 4); spar(g, [0, y + 1.26, z - 1.1], [0, y + 1.66, z + 1.5], 0.035, 0.03, OAK, 4); spike(g, [0, y + 1.65, z + 1.45], [0, y + 1.72, z + 1.85], 0.07, IRON, 4);
  for (const e of [1, -1]) { box(g, 0.24, 0.62, 0.24, translate(e * 0.30, y + 1.45, z + 0.72), BRONZE); spar(g, [e * 0.32, y + 1.45, z + 0.72], [e * 1.35, y + 1.40, z + 0.25], 0.06, 0.035, PINE, 4); rope(g, [e * 1.33, y + 1.40, z + 0.25], [0, y + 1.25, z - 1.0], 0.022, ROPE); }
}

/** What stands: masts, shrouds with their rungs, stays, and what lies on deck. Far off only the masts and a pair of shrouds. */
function standing(id: ShipId, L: Lod): Bag {
  const g = bag();
  for (const m of RIGS[id].masts) {
    spar(g, m.foot, m.head, m.thick, m.thick * 0.5, PINE, L.by(14, 7, 4)); if (L.n < 2) { const f = m.foot; box(g, m.thick * 4.2, 0.22, m.thick * 4.2, translate(f[0], f[1] + 0.09, f[2]), OAK); for (const e of [1, -1]) spar(g, [f[0] + e * 0.75, f[1], f[2] + 0.9], [f[0] + e * 0.75, f[1] + 0.95, f[2] + 0.9], 0.05, 0.05, OAK, 6); spar(g, [f[0] - 0.95, f[1] + 0.85, f[2] + 0.9], [f[0] + 0.95, f[1] + 0.85, f[2] + 0.9], 0.055, 0.055, OAK, 6); for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) spar(g, [f[0] + x, f[1] + 0.5, f[2] + 0.9], [f[0] + x, f[1] + 1.08, f[2] + 0.9], 0.028, 0.028, PINE, 5); } // its step, and the rail where the ropes are made fast
    if (L.n < 2) for (const y of [0.3, 0.55, 0.8]) { const p = at(m, mix(m.foot[1], m.head[1], y)); surface(g.timber, L.by(12, 6, 4), 1, (u, v) => [p[0] + Math.cos(u * TAU) * m.thick * (1.12 - 0.5 * y), p[1] + 0.22 * v, p[2] + Math.sin(u * TAU) * m.thick * (1.12 - 0.5 * y)], { closedU: true, col: () => lit(ROPE, 0.8) }); } // rope bound round it
    if (m.top) { // a basket, open above
      const p = at(m, m.top); surface(g.timber, L.by(16, 8, 4), 2, (u, v) => { const a = u * TAU, r = mix(0.42, 0.62, v); return [p[0] + Math.cos(a) * r, p[1] + 0.8 * v, p[2] + Math.sin(a) * r]; }, { closedU: true, uvFn: (u, v) => [v * 0.8, u * 3], col: (_u, v) => lit(v > 0.8 ? PINE : OAK, 0.95) }); surface(g.timber, L.by(16, 8, 4), 1, (u, v) => { const a = u * TAU, r = mix(0.40, 0.60, v); return [p[0] + Math.cos(a) * r, p[1] + 0.8 * v, p[2] + Math.sin(a) * r]; }, { inside: [p[0], p[1] + 60, p[2]], col: () => lit(OAK, 0.6) });
      lid(g, [p[0], p[1] + 0.05, p[2]], 0.45, OAK, L.by(16, 8, 4));
    }
    for (const e of [1, -1] as const) {
      const n = m.shrouds.length, up = (i: number, t: number): V3 => shroudAt(m, e, i, t);
      for (let i = 0; i < n; i++) { if (L.n === 2 && i !== 0 && i !== n - 1) continue; rope(g, up(i, 0), up(i, 1), L.by(0.035, 0.045, 0.06)); if (L.n === 0) for (const q of [0.015, 0.06]) round(g.timber, up(i, q), [0, 0, 1], [0, 1, 0], [e, 0, 0], () => 0.11, 0.05, 8, [0, 0.6, 1], () => OAK); }
      if (L.n === 0) for (let k = 1; k < 17; k++) { const t = k * 0.052; for (let i = 0; i + 1 < n; i++) spar(g, up(i, t), up(i + 1, t), 0.018, 0.018, ROPE, 4); } // rungs
    }
    if (L.n < 2) for (const s of m.stays) rope(g, m.head, s, 0.04);
  }
  if (L.n === 2) return g;
  if (id === 'sunbeak') { machine(g, 3, 9.9); hatch(g, 3, -1.6, 1.5, 1.9); hatch(g, 3, 4.6, 1.5, 1.7); for (const [x, z] of [[2.2, -7.4], [2.55, -6.7], [-2.4, -7.2]] as const) cask(g, L, x, 3, z, LINES[id]); for (const [x, z] of [[2.2, 5.6], [-2.2, 5.9], [-2.4, -5.4], [1.6, -7.6]] as const) coil(g, L, x, 3, z); }
  else if (id === 'span_galley') { hatch(g, 2.35, 1.2, 1.1, 1.6); for (const [x, z] of [[2.3, -7.1], [2.0, -7.8], [-2.2, -7.4]] as const) cask(g, L, x, 2.35, z, LINES[id]); for (const [x, z] of [[2.3, 3.4], [-2.3, 3.6], [-1.4, 8.8], [-2.3, -3.6]] as const) coil(g, L, x, 2.35, z); }
  else { cask(g, L, 0.1, 0.62, -4.9, LINES[id]); coil(g, L, 0, 0.62, 4.6); }
  return g;
}
/** What is left when the mast has gone by the board: a stump with splinters, and the rest of it over the side. */
function wreck(id: ShipId, L: Lod): Bag {
  const g = bag();
  for (const [i, m] of RIGS[id].masts.entries()) {
    const high = i ? 0.16 : 0.24, top = lerp3(m.foot, m.head, high); spar(g, m.foot, top, m.thick, m.thick * 0.85, PINE, L.by(8, 6, 4)); for (let k = 0; k < L.by(5, 3, 2); k++) { const a = k * 2.4; spike(g, add(top, [Math.cos(a) * m.thick * 0.5, -0.1, Math.sin(a) * m.thick * 0.5]), add(top, [Math.cos(a) * m.thick * 0.8, 0.5 + 0.3 * (k % 2), Math.sin(a) * m.thick * 0.8]), 0.08, lit(PINE, 1.15), 3); }
    const e = i ? -1 : 1, len = (m.head[1] - top[1]) * 0.8, a: V3 = [e * 0.4, m.foot[1] + 0.5, m.foot[2] - 0.8]; spar(g, a, [e * len * 0.92, -0.3, m.foot[2] - 0.8 - len * 0.35], m.thick * 0.8, m.thick * 0.45, PINE, L.by(7, 5, 4));
    if (L.n < 2) { rope(g, top, [e * len * 0.5, 1.0, m.foot[2] - len * 0.2]); rope(g, [-e * m.out, m.rail, m.shrouds[0]!], [e * 0.6, m.foot[1] + 0.3, m.foot[2]]); }
  }
  return g;
}

/** The yard with its boom, its slings and the roll of a furled sail is another piece. */
function yardOf(s: Sail, m: Mast, L: Lod): Geo {
  const g = bag(), [a, b] = s.yard, mid = lerp3(a, b, 0.5), n = L.by(10, 6, 4);
  if (s.boom) { const f = finFront(s); let p = f(0); for (let i = 1; i <= L.by(8, 5, 3); i++) { const q = f(i / L.by(8, 5, 3)); spar(g, p, q, 0.075, 0.07, PINE, n); p = q; } spar(g, s.boom[0], s.boom[1], 0.08, 0.06, PINE, n); }
  else { spar(g, mid, a, 0.15, 0.08, PINE, n); spar(g, mid, b, 0.15, 0.08, PINE, n); }
  if (L.n < 2) { // lifts from the mast to the yard's ends
    const top: V3 = [m.head[0], m.head[1] - 0.4, m.head[2] - s.z]; for (const t of s.kind === 'square' ? [0.04, 0.96] : [0.3, 0.75]) rope(g, s.boom ? finFront(s)(t) : lerp3(a, b, t), top, 0.025);
    if (!s.boom) for (let i = 1; i < 6; i++) { const p = lerp3(a, b, i / 6); surface(g.timber, 6, 1, (u, v) => { const w = u * TAU, d = sub(b, a), k = 1 / Math.hypot(...d); return [p[0] + Math.cos(w) * 0.17 * (s.kind === 'square' ? 0 : 1) + d[0] * k * 0.14 * v, p[1] + Math.sin(w) * 0.17 + d[1] * k * 0.14 * v, p[2] + (s.kind === 'square' ? Math.cos(w) * 0.17 : 0) + d[2] * k * 0.14 * v]; }, { inside: false, col: () => lit(ROPE, 0.8) }); }
  }
  return g.timber;
}
/** A furled sail: a roll under its yard, tied every metre or so. */
function furled(s: Sail, L: Lod, stripe: C): Geo {
  const g = bag(), f = s.boom ? finFront(s) : (t: number): V3 => lerp3(s.yard[0], s.yard[1], t), n = L.by(16, 10, 5);
  for (let i = 0; i < n; i++) { const t0 = mix(0.05, 0.93, i / n), t1 = mix(0.05, 0.93, (i + 1) / n), r = (t: number): number => (0.12 + 0.15 * Math.sin(Math.PI * clamp(t))) * (s.belly > 1.25 ? 1 : 0.75), down = (t: number): V3 => add(f(t), s.kind === 'square' ? [0, -r(t) - 0.08, 0] : [0, -r(t) * 0.6, -r(t) - 0.04]); spar(g, down(t0), down(t1), r(t0), r(t1), i % 3 ? LINEN : stripe, L.by(10, 6, 4)); if (L.n === 0) spar(g, down(t0), down(mix(t0, t1, 0.12)), r(t0) * 1.06, r(t0) * 1.06, ROPE, 10); }
  return g.timber;
}
const finFront = (s: Sail): ((t: number) => V3) => { const x = s.yard[0][0]; return spline([[x, 3.1, 3.5], [x, 6.4, 2.5], [x, 9.0, 0.7], [x, 11.0, -1.5], [x, 12.0, -3.4]]); };
/** The cloth. `side`: a fore-and-aft sail bellies to the right (1) or to the left (-1): two shapes, so that the device is never seen in a mirror. */
function sailOf(s: Sail, L: Lod, side: 1 | -1, torn: boolean): Geo {
  const g = new Geo(), nu = L.by(14, 8, 5), nv = L.by(14, 8, 5), seams = L.n ? 0 : 7;
  const tear = torn ? { grid: [L.by(24, 14, 8), L.by(24, 14, 8)] as const, hems: L.n === 2 ? [] : s.kind === 'square' ? [2] : [3], spars: s.kind === 'square' ? [2] : [3], keep: all(hole(0.36, 0.42, 0.11, 0.10, 1), hole(0.60, 0.68, 0.07, 0.09, 3), s.kind === 'square' ? rags((_u, v) => 1 - v, u => u, 0.88, 0.22, 5, 0.3) : rags(u => u, (_u, v) => v, 0.86, 0.26, 4.5, 0.2)) } : undefined;
  if (s.kind === 'square') {
    const [a, b] = s.yard, top = a[1] - 0.1, foot = s.clews[0]![1], w = b[0] - 0.35, low = -s.clews[0]![0], side_ = Math.min(2 * low, top - foot) * 0.98, mid = (top + foot) / 2;
    cloth(g, L, (u, v) => { const x = (2 * u - 1) * mix(low, w, v), out = Math.sin(Math.PI * clamp(v * 0.9 + 0.05)) * (1 - 0.55 * (2 * u - 1) ** 2); return [x, mix(foot, top, v) + (v < 0.5 ? 0.35 * (1 - (2 * u - 1) ** 2) * (1 - 2 * v) : 0), a[2] + s.belly * out]; }, q => [clamp(0.5 - q[0] / side_) * 0.94, clamp(0.5 + (q[1] - mid) / side_, 0.01, 0.99)], nu, nv, 0.09, seams, tear);
    return g;
  }
  const [lo, hi] = s.yard, clew = s.clews[0]!, front = s.boom ? finFront(s) : (t: number): V3 => lerp3(lo, hi, t), back = s.boom ? spline([[lo[0], 3.35, -3.6], [lo[0], 5.6, -2.5], [lo[0], 8.0, -2.15], [lo[0], 10.3, -2.6], [lo[0], 12.0, -3.4]]) : (t: number): V3 => lerp3(clew, hi, t);
  // The device goes where the widest circle fits in the triangle.
  const A = Math.hypot(hi[1] - clew[1], hi[2] - clew[2]), B = Math.hypot(lo[1] - clew[1], lo[2] - clew[2]), D = Math.hypot(hi[1] - lo[1], hi[2] - lo[2]), sum = A + B + D, cy = s.boom ? 6.2 : (A * lo[1] + B * hi[1] + D * clew[1]) / sum, cz = s.boom ? 0.05 : (A * lo[2] + B * hi[2] + D * clew[2]) / sum;
  const size = s.boom ? 5.4 : 2.05 * Math.abs((hi[1] - lo[1]) * (clew[2] - lo[2]) - (hi[2] - lo[2]) * (clew[1] - lo[1])) / sum;
  cloth(g, L, (u, v) => add(lerp3(front(v), back(v), u), [side * s.belly * Math.sin(Math.PI * Math.pow(u, 0.8)) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12)), 0, 0]), q => [clamp(0.5 + (q[2] - cz) / size) * 0.94, clamp(0.5 + (q[1] - cy) / size, 0.01, 0.99)], nu, nv, 0.08, seams, tear);
  return g;
}

/** Every piece of a rig at one level: `stand` and `wreck` go with the hull, the rest is there once for each sail. */
export interface RigParts { readonly stand: Bag; readonly wreck: Bag; readonly flag: Geo; readonly sails: readonly { readonly yard: Geo; readonly furl: Geo; /** Bellied right (or forward) and left, whole and torn. */ readonly right: Geo; readonly left: Geo; readonly tornRight: Geo; readonly tornLeft: Geo }[] }
export function buildRig(id: ShipId, level: 0 | 1 | 2): RigParts {
  const L = lod(level), f = { span_galley: 'valley', sunbeak: 'southland', fin_boat: 'cascadia' }[id] as 'valley' | 'southland' | 'cascadia', col = FACTION_COLORS[f], lead = hx(id === 'span_galley' ? '#c23a2e' : col.trim), other = hx(id === 'span_galley' ? '#f1ebdc' : col.lead), flag = new Geo();
  flagTo(flag, L, [0, 0, 0.1], 3.0, 0.75, lead, other); mapped(flag);
  return { stand: standing(id, L), wreck: wreck(id, L), flag, sails: RIGS[id].sails.map(s => ({ yard: yardOf(s, RIGS[id].masts[s.mast]!, L), furl: furled(s, L, lead), right: sailOf(s, L, 1, false), left: s.kind === 'square' ? new Geo() : sailOf(s, L, -1, false), tornRight: sailOf(s, L, 1, true), tornLeft: s.kind === 'square' ? new Geo() : sailOf(s, L, -1, true) })) };
}
/** A point of a sail's piece on the ship. */
export const onShip = (m: Xf, p: V3): V3 => apply(m, p);
