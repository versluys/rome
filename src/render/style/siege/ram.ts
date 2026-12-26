// The ram (#373), modelled in code. Owned by the Art agent. Metres, its middle at the origin, its head to +z.
//
// History gives the parts: a tree trunk with a cast head, slung on ropes under the ridge like the beam of a pair of scales, in a shed on
// solid wheels, with raw hides over the planks against fire (Vitruvius, On Architecture, book 10; Josephus, The Jewish War, book 3).
// The rest is this world's. The head is a bighorn, the wild sheep of the Sierra. And Aquilar builds bridges, so its ram is one: the sides
// are the trusses and arches of a timber bridge.
import { Geo, isoMesh, smin, tube, type V3 } from '../hero/geom';
import { mixed, plus, rnd, Solid, STUFF, tint, type Rgb, type Stuff, type V } from './solid';

/** What the rules of the battle fix (props.ts, ENGINE). */
export interface Size { readonly long: number; readonly wide: number; readonly eave: number; readonly ridge: number; readonly wheel: number; readonly tip: number; readonly trunk: number }
export interface ClothColors { readonly field: Rgb; readonly trim: Rgb }
/** The pieces that move by themselves. */
export const RAM = { frame: 0, wheels: 1, trunk: 7, ropes: 8, heap: 11, count: 12 } as const;
export const RAM_WHEELS = [-2.7, 0, 2.7] as const, RAM_ROPES = [-2.5, 0, 2.5] as const;

/** How far the roof reaches, back and front, and past the posts. In front it ends early, so that one sees the head. */
const BACK = -4.35, FRONT = 3.95, OVER = 0.5;

export function ramSolid(E: Size, cloth: ClothColors): Solid {
  const g = new Solid(), { long: L, wide: W, eave, ridge: R } = E, slope = (R - eave) / W;
  /** On the roof: k from the eave (0) to the ridge (1), `up` over the planks. */
  const nx = slope / Math.hypot(slope, 1), ny = 1 / Math.hypot(slope, 1), on = (s: number, k: number, z: number, up = 0): V => { const x = (W + OVER) * (1 - k); return [s * (x + nx * up), R + 0.12 - slope * x + ny * up, z]; };
  // it is dark under a roof, and darkest under the ridge
  g.shade = (p, n) => { const under = R + 0.1 - slope * Math.abs(p[0]) - p[1]; if (under < 0) return 0.95 + 0.07 * n[1]; const deep = Math.min(1, under / 1.6), side = Math.min(1, Math.abs(p[0]) / (W + 0.3)); return (0.52 + 0.34 * side * side + 0.12 * deep) * (n[1] < -0.3 ? 0.8 : 1); };

  // ---- the frame: a bridge on wheels ----
  g.piece = RAM.frame; const posts = [-L + 0.15, -1.3, 1.3, L - 0.15];
  for (const s of [-1, 1]) {
    const x = s * W;
    g.timber([x, 0.74, -L - 0.25], [x, 0.74, L + 0.25], 0.3, 0.34, STUFF.oak).timber([x, eave - 0.13, -L - 0.35], [x, eave - 0.13, L + 0.1], 0.26, 0.24, STUFF.oak);
    for (const z of posts) {
      g.timber([x, 0.9, z], [x, eave - 0.2, z], 0.26, 0.26, STUFF.dark, { open: true });
      for (const y of [0.74, eave - 0.13]) for (const d of [-0.07, 0.07]) g.stud([x + s * 0.15, y + d, z + d], [s, 0, 0], 0.045); // the joints are pinned with iron
    }
    // braces in curves from post to post: three arches, like those of a bridge
    for (let i = 0; i < 3; i++) for (const e of [0, 1]) {
      const z0 = posts[i + e]!, zm = (posts[i]! + posts[i + 1]!) / 2, P = (t: number): V => { const a = t * Math.PI / 2; return [x, 1.32 + (eave - 0.3 - 1.32) * Math.sin(a), zm + (z0 - zm) * (0.1 + 0.9 * Math.cos(a))]; };
      for (let k = 0; k < 4; k++) g.timber(P(k / 4), P((k + 1) / 4), 0.14, 0.17, STUFF.red, { open: true });
    }
  }
  for (const z of posts) {
    g.timber([-W + 0.06, eave + 0.03, z], [W - 0.06, eave + 0.03, z], 0.2, 0.2, STUFF.oak).timber([0, eave + 0.2, z], [0, R - 0.1, z], 0.2, 0.2, STUFF.dark, { open: true });
    for (const s of [-1, 1]) g.timber(plus(on(s, 0.02, z), [0, -0.12, 0]), [s * 0.05, R + 0.02, z], 0.17, 0.2, STUFF.oak).timber([s * 0.1, eave + 0.3, z], [s * W * 0.52, eave + (R - eave) * 0.44, z], 0.13, 0.13, STUFF.dark, { open: true });
  }
  for (const z of [-L - 0.1, L + 0.1]) g.timber([-W, 0.74, z], [W, 0.74, z], 0.24, 0.28, STUFF.oak);
  for (const z of RAM_WHEELS) g.pole([-W - 0.62, E.wheel, z], [W + 0.62, E.wheel, z], 0.085, 0.085, STUFF.dark, 8);
  // the ridge carries everything: a double beam that runs out in front, shod with bronze
  g.timber([0, R - 0.08, BACK - 0.25], [0, R - 0.08, FRONT + 0.75], 0.3, 0.36, STUFF.dark).timber([0, R - 0.06, FRONT + 0.6], [0, R - 0.06, FRONT + 0.95], 0.34, 0.4, STUFF.bronze, { edge: 0.05, cut: STUFF.bronze });
  for (const z of RAM_ROPES) g.coil([0, R - 0.08, z - 0.16], [0, R - 0.08, z + 0.16], 0.235, 3);

  // ---- the roof: planks, then hides, held down by poles ----
  const planks = 21, dz = (FRONT - BACK) / planks;
  for (const s of [-1, 1]) for (let i = 0; i < planks; i++) { const z = BACK + (i + 0.5) * dz, a = rnd(i, s + 3), low = -0.03 - 0.05 * a; g.timber(on(s, low, z), on(s, 1.0, z), dz - 0.02, 0.06, tint(a < 0.3 ? STUFF.grey : STUFF.oak, 0.85 + 0.25 * rnd(i, s)), { edge: 0.01, roll: 0 }); }
  const hide = (s: number, z: number, k: number, rz: number, rk: number, st: Stuff, n: number): void => {
    const run = Math.hypot(W + OVER, slope * (W + OVER)), turn = rnd(n, 7) * 6.28;
    g.sheet(16, 3, (u, v) => { const a = u * Math.PI * 2, r = v * (1 + 0.15 * Math.cos(4 * a + 0.9) + 0.07 * Math.sin(3 * a + turn) + 0.05 * Math.sin(7 * a + turn)), q = Math.min(1.02, k + (Math.sin(a) * r * rk) / run); return on(s, Math.max(-0.1, q), z + Math.cos(a) * r * rz, 0.05 + 0.014 * (n % 5) + 0.045 * (1 - v) * rnd(n, 3) + (v > 0.9 ? 0.02 * Math.sin(5 * a + turn) : 0)); },
      (_u, v) => tint(st, v > 0.9 ? 0.74 : 1), [s * 0.5, 1, 0], v2(st), p => [p[2] + n * 0.7, p[0] * 1.2 + n * 0.37]);
  };
  const v2 = (st: Stuff): Stuff => tint(st, 0.6), coats: readonly Stuff[] = [STUFF.pied, STUFF.hide, { ...STUFF.hide, col: [0.30, 0.19, 0.13] }, STUFF.pied, { ...STUFF.hide, col: [0.64, 0.43, 0.25] }, STUFF.hide];
  for (const s of [-1, 1]) {
    const o = s > 0 ? 3 : 0;
    [-3.35, -1.65, 0.1, 1.75, 3.15].forEach((z, i) => hide(s, z + 0.2 * (rnd(i, s) - 0.5), 0.27, i === 4 ? 0.85 : 1.12, 0.98, coats[(i * 2 + o) % 6]!, i + (s > 0 ? 10 : 0)));
    [-2.6, -0.8, 1.0, 2.75].forEach((z, i) => hide(s, z + 0.2 * (rnd(i, s + 4) - 0.5), 0.72, 1.08, 0.96, coats[(i * 2 + 1 + o) % 6]!, 5 + i + (s > 0 ? 10 : 0)));
  }
  // over the ridge lies a strip of hide from end to end
  g.sheet(14, 4, (u, v) => { const k = Math.abs(v - 0.5) * 2, s = v < 0.5 ? -1 : 1, z = BACK + 0.05 + u * (FRONT - BACK - 0.1); return k < 0.01 ? [0, R + 0.24, z] : on(s, 1 - 0.14 * k * (1 + 0.25 * Math.sin(u * 40 + s)), z, 0.13); }, tint(STUFF.hide, 0.62), [0, 1, 0], null, p => [p[2], p[0]]);
  for (const s of [-1, 1]) for (const z of [-1.75, 0.35, 2.3, 3.7]) g.pole(on(s, -0.05, z, 0.16), plus(on(s === 1 ? 1 : -1, 1.0, z, 0.2), [-s * 0.12, 0.08, 0]), 0.055, 0.04, STUFF.pale, 6);
  // his cloth over the back, so that one sees whose it is
  const c0 = BACK - 0.03, c1 = BACK + 2.35, spread = (u: number, v: number): V => { const s = v < 0.5 ? -1 : 1, k = Math.abs(v - 0.5) * 2, z = c0 + (c1 - c0) * u; return k < 0.02 ? [0, R + 0.3, z] : on(s, 1 - 0.80 * k, z, 0.2 + 0.03 * Math.sin(u * 9 + v * 14) + (k > 0.94 ? 0.03 : 0)); };
  hang(g, spread, cloth, 0.11, 0.045, [0, 1, 0]); for (const s of [-1, 1]) bighorn(g, (x, y) => plus(spread(0.5 + x / 2.35, 0.5 + s * (0.265 - y / 5.2)), [0, 0.03, 0]));

  // ---- small things: buckets against the fire, a maul ----
  for (const [x, z] of [[-W - 0.02, -L - 0.42], [W + 0.02, -L - 0.42]] as const) bucket(g, [x, 0.95, z]);
  g.timber([-1.3, 0.92, -L - 0.12], [0.15, 0.92, -L - 0.12], 0.07, 0.07, STUFF.pale).timber([0.0, 0.94, -L - 0.32], [0.0, 0.94, -L + 0.08], 0.2, 0.2, STUFF.dark);

  // ---- what moves ----
  for (let i = 0; i < 6; i++) { g.piece = RAM.wheels + i; wheel(g, E.wheel, i); }
  trunk(g, E);
  const sh = g.shade; g.shade = null;
  for (let i = 0; i < 3; i++) {
    g.piece = RAM.ropes + i; const y = -(R - 0.1 - E.trunk);
    for (const s of [-1, 1]) for (const d of [-0.075, 0.075]) g.rope([s * 0.2, 0.05, d], [s * 0.345, y, d], 0.047, tint(STUFF.rope, 0.86));
  }
  // ---- what is left when it has burned down ----
  g.piece = RAM.heap; ruin(g, 5, 3.6); head(g, [0.5, 0.42, 3.4], 0.5); g.shade = sh; return g;
}

/** A cloth with a border in the other color, along `edge` of its width and length. */
export function hang(g: Solid, f: (u: number, v: number) => V, c: ClothColors, eu: number, ev: number, up: V): void {
  const cut = (u0: number, u1: number, v0: number, v1: number, col: Rgb, nu: number, nv: number): void => { g.sheet(nu, nv, (u, v) => f(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v), { mat: 'cloth', col: mixed(col, [0, 0, 0], 0.16) }, up, { mat: 'cloth', col: mixed(col, [0, 0, 0], 0.4) }, p => [p[2], p[0]]); };
  cut(eu, 1 - eu, ev, 0.5, c.field, 5, 5); cut(eu, 1 - eu, 0.5, 1 - ev, c.field, 5, 5);
  for (const [a, b] of [[0, eu], [1 - eu, 1]] as const) { cut(a, b, 0, 0.5, c.trim, 1, 6); cut(a, b, 0.5, 1, c.trim, 1, 6); }
  for (const [a, b] of [[0, ev], [1 - ev, 1]] as const) cut(eu, 1 - eu, a, b, c.trim, 5, 1);
}
const SEWN: Stuff = { mat: 'cloth', col: [0.90, 0.85, 0.73] };
/** A ribbon sewn on a cloth: `on` gives the place `x` metres along and `y` up, `line` its middle and half its width from 0 to 1. */
export function sewn(g: Solid, on: (x: number, y: number) => V, line: (t: number) => readonly [number, number, number], steps: number): void {
  g.sheet(steps, 1, (t, v) => { const [x, y, w] = line(t), [x0, y0] = line(Math.max(0, t - 0.01)), [x1, y1] = line(Math.min(1, t + 0.01)), l = Math.hypot(x1 - x0, y1 - y0) || 1, k = (v * 2 - 1) * w; return on(x - ((y1 - y0) / l) * k, y + ((x1 - x0) / l) * k); }, SEWN, [0, 1, 0], null, p => [p[2], p[0]]);
}
/** The sign of the ram's crew: a bighorn from the front. */
function bighorn(g: Solid, on: (x: number, y: number) => V): void {
  for (const s of [-1, 1]) sewn(g, on, t => { const a = 2.5 - t * 6.4, r = 0.36 * (1 - t * 0.62); return [s * (0.40 + r * Math.cos(a)), 0.16 + r * Math.sin(a), 0.105 * (1 - 0.75 * t)]; }, 20);
  sewn(g, on, t => [0, 0.36 - 1.02 * t, 0.17 - 0.1 * t + (t > 0.85 ? 0.04 : 0)], 5);
}
function bucket(g: Solid, p: V): void { g.turned(p, plus(p, [0, 0.34, 0]), [[0, 0], [0, 0.13], [0.34, 0.17], [0.34, 0.14], [0.26, 0.13], [0.26, 0]], STUFF.pale, 9, false, i => (i === 4 ? { mat: 'iron', col: [0.25, 0.33, 0.36], gloss: 0.8 } : STUFF.pale)).turned(plus(p, [0, 0.07, 0]), plus(p, [0, 0.11, 0]), [[0, 0.145], [0.04, 0.15]], STUFF.iron, 9); }

/** A solid wheel: three planks held by battens, an iron tire, and the hub with its pin. Its axle runs along x. */
export function wheel(g: Solid, r: number, n: number): void {
  const e = n % 2 ? 1 : -1, sh = g.shade; g.shade = null;
  g.turned([-0.09, 0, 0], [0.09, 0, 0], [[0, 0], [0, r - 0.05], [0, r - 0.05], [0.18, r - 0.05], [0.18, r - 0.05], [0.18, 0]], STUFF.oak, 20, true, i => (i === 0 || i === 4 ? STUFF.oak : STUFF.dark));
  g.turned([-0.11, 0, 0], [0.11, 0, 0], [[0, r - 0.09], [0, r], [0, r], [0.22, r], [0.22, r], [0.22, r - 0.09]], STUFF.iron, 20);
  for (const x of [-0.115, 0.115]) {
    for (const z of [-0.33, 0.33]) { const h = 1.72 * r * Math.sqrt(1 - z * z); g.timber([x, -h / 2, z * r], [x, h / 2, z * r], 0.13, 0.06, STUFF.dark); for (const y of [-0.7, 0, 0.7]) g.stud([x + Math.sign(x) * 0.03, y * h / 2, z * r], [Math.sign(x), 0, 0], 0.035); }
    for (const z of [-0.012, 0.012]) g.face([[x * 0.82, -r * 0.9, z * 14 - 0.008], [x * 0.82, r * 0.9, z * 14 - 0.008], [x * 0.82, r * 0.9, z * 14 + 0.008], [x * 0.82, -r * 0.9, z * 14 + 0.008]], [Math.sign(x), 0, 0], { mat: 'wood', col: [0.1, 0.07, 0.05] }, p => [p[1], p[2]]);
  }
  g.turned([-0.22, 0, 0], [0.22, 0, 0], [[0, 0], [0, 0.11], [0, 0.11], [0.08, 0.15], [0.08, 0.15], [0.36, 0.15], [0.36, 0.15], [0.44, 0.11], [0.44, 0.11], [0.44, 0]], STUFF.iron, 10).timber([e * 0.24, -0.13, 0], [e * 0.24, 0.13, 0], 0.04, 0.04, STUFF.iron); g.shade = sh;
}

/** The trunk with its hoops, the turns of rope it hangs in, the pegs the crew heaves at, and the head. */
function trunk(g: Solid, E: Size): void {
  g.piece = RAM.trunk; g.shade = (_p, n) => 0.8 + 0.12 * n[1]; const z0 = -3.75, z1 = E.tip - 1.02, r = 0.3;
  g.turned([0, 0, z0], [0, 0, z1], Array.from({ length: 9 }, (_, i) => [(i / 8) * (z1 - z0), r * (1.02 - 0.04 * (i / 8) + 0.03 * (rnd(i, 2) - 0.5))] as const), STUFF.pale, 11, false).turned([0, 0, z0], [0, 0, z0 + 0.1], [[0, 0], [0, r]], STUFF.cut, 11);
  for (const z of [z0 + 0.1, -1.4, 1.25, 3.05]) g.turned([0, 0, z - 0.07], [0, 0, z + 0.07], [[0, r], [0, r + 0.03], [0, r + 0.03], [0.14, r + 0.03], [0.14, r + 0.03], [0.14, r]], STUFF.iron, 11, false);
  for (const z of RAM_ROPES) g.coil([0, 0, z - 0.2], [0, 0, z + 0.2], r, 5, STUFF.rope, 11);
  for (const z of [-2.9, -1.75, -0.55, 0.65, 1.85]) { g.pole([-0.66, 0.02, z], [0.66, 0.02, z], 0.042, 0.042, STUFF.dark, 6); for (const s of [-1, 1]) g.coil([s * 0.5, 0.02, z], [s * 0.62, 0.02, z], 0.045, 3, STUFF.rope, 6); }
  // straps of iron hold the head on the wood
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), o: V = [c * (r + 0.02), s * (r + 0.02), 0]; g.timber(plus(o, [0, 0, z1 - 0.85]), plus(o, [0, 0, z1 + 0.05]), 0.1, 0.045, STUFF.bronze, { roll: a - Math.PI / 2 }); for (const z of [0.7, 0.45, 0.2]) g.stud([c * (r + 0.045), s * (r + 0.045), z1 - z], [c, s, 0], 0.035, STUFF.iron, 5); }
  head(g, [0, 0, E.tip - 0.52], 0);
}

/** The head is cast somewhat larger than life. */
const BIG = 1.2;
let cast: { skull: Geo; horns: Geo } | null = null;
/** The bighorn: brow and horns forward, chin on the chest, as a ram butts. Cast in bronze. `o` is the middle of the skull. */
function head(g: Solid, o: V, roll: number): void {
  if (!cast) {
    const ball = (p: V3, x: number, y: number, z: number, r: number, sy = 1): number => Math.hypot(p[0] - x, (p[1] - y) / sy, p[2] - z) - r;
    const rod = (p: V3, a: V3, b: V3, ra: number, rb: number): number => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], t = Math.max(0, Math.min(1, (q[0]! * d[0]! + q[1]! * d[1]! + q[2]! * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2))); return Math.hypot(q[0]! - d[0]! * t, q[1]! - d[1]! * t, q[2]! - d[2]! * t) - (ra + (rb - ra) * t); };
    const sdf = (p0: V3): number => {
      const p: V3 = [Math.abs(p0[0]), p0[1], p0[2]];
      let d = smin(ball(p, 0, 0.06, 0.06, 0.27), ball(p, 0.06, 0.15, 0.24, 0.19), 0.12);
      d = smin(d, rod(p, [0.02, 0.0, 0.2], [0.01, -0.33, 0.38], 0.185, 0.115), 0.1); d = smin(d, rod(p, [0.05, -0.17, 0.02], [0.02, -0.38, 0.27], 0.15, 0.07), 0.07);
      d = smin(d, rod(p, [0, 0.02, 0.05], [0, 0, -0.4], 0.3, 0.33), 0.1); // the neck, down to the wood
      d = Math.max(d, -ball(p, 0.205, 0.03, 0.30, 0.055)); d = Math.min(d, ball(p, 0.185, 0.03, 0.29, 0.042)); // the eyes, deep under the brow
      d = Math.max(d, -ball(p, 0.075, -0.37, 0.485, 0.03)); return d;
    };
    const skull = isoMesh(new Geo(), sdf, [-0.42, -0.52, -0.42], [0.42, 0.42, 0.56], 0.043, { col: (p, n) => { const k = 0.66 + 0.3 * Math.max(0, n[2]) + 0.12 * n[1] - (p[1] < -0.2 && n[1] < 0 ? 0.15 : 0); return [k, k, k]; } }), horns = new Geo();
    for (const s of [-1, 1]) {
      const path = (t: number): V3 => { const a = 1.0 + t * 5.9, r = 0.285 - 0.075 * t; return [s * (0.13 + 0.05 * Math.sin(t * 2) + 0.28 * t), 0.07 + r * Math.sin(a), -0.02 + r * Math.cos(a)]; };
      tube(horns, path, (t, a) => (0.125 * (1 - t) ** 0.75 + 0.012) * (1 + 0.11 * Math.sin(t * 75)) * (1 - 0.12 * Math.cos(a)), 8, 40, [s, 0, 0.01], { col: (_u, v) => 0.82 + 0.26 * Math.sin(v * 75) });
    }
    cast = { skull, horns };
  }
  const c = Math.cos(roll), s = Math.sin(roll), move = (q: Geo): Geo => { const r = new Geo(); r.append(q, [c * BIG, -s * BIG, 0, o[0], s * BIG, c * BIG, 0, o[1], 0, 0, BIG, o[2]]); return r; }, sh = g.shade; g.shade = null;
  g.geo(move(cast.skull), STUFF.bronze).geo(move(cast.horns), { ...STUFF.bronze, col: [0.92, 0.66, 0.31] }).turned(plus(o, [0, 0, -0.52]), plus(o, [0, 0, -0.36]), [[0, 0.3], [0, 0.375], [0, 0.375], [0.16, 0.375], [0.16, 0.375], [0.16, 0.3]], STUFF.bronze, 14); g.shade = sh;
}

/** A black heap: posts that still stand, the ridge broken over them, and what fell between. */
export function ruin(g: Solid, seed: number, reach: number): void {
  const sh = g.shade; g.shade = null; const B = STUFF.dark, h = (i: number, k: number): number => rnd(i + seed * 40, k);
  // ash and embers under it all
  g.sheet(18, 4, (u, v) => { const a = u * Math.PI * 2, r = v * (1 + 0.12 * Math.sin(a * 3 + seed) + 0.08 * Math.sin(a * 7)); return [Math.cos(a) * r * 2.9, 0.26 * (1 - v * v) + 0.05 * Math.sin(a * 5 + v * 9) * (1 - v) - (v === 1 ? 0.05 : 0), Math.sin(a) * r * (reach + 0.9)]; }, (_u, v) => ({ mat: 'clay', col: mixed([0.30, 0.28, 0.26], [0.16, 0.14, 0.12], v) }), [0, 1, 0], null, p => [p[2], p[0]]);
  for (let i = 0; i < 34; i++) {
    const a = h(i, 1) * Math.PI, x = (h(i, 2) - 0.5) * 3.7, z = (h(i, 3) - 0.5) * 2 * reach, l = 0.5 + 1.2 * h(i, 4), y = 0.1 + 0.7 * h(i, 5) * (1 - Math.abs(x) / 2.5) * (1 - Math.abs(z) / (reach + 1)), up = (h(i, 6) - 0.4) * 0.9 * l;
    g.timber([x - Math.cos(a) * l, Math.max(0.06, y - up / 2), z - Math.sin(a) * l], [x + Math.cos(a) * l, Math.max(0.06, y + up / 2), z + Math.sin(a) * l], 0.12 + 0.14 * h(i, 7), 0.12 + 0.1 * h(i, 8), B, { cut: B });
  }
  for (const s of [-1, 1]) { g.timber([s * 2.1, 0.14, -reach], [s * 1.8, 0.3, reach - 0.8], 0.28, 0.3, B, { cut: B }); [-3.6, -1.3, 1.2, 3.5].forEach((z, i) => { const t = 0.6 + 1.5 * h(i, 20 + s), lean = (h(i, 24 + s) - 0.6) * 0.5; g.timber([s * 2.05, 0, z], [s * (2.05 + lean * t), t, z + 0.3 * lean], 0.24, 0.24, B, { taper: 0.55, cut: B }); }); }
  g.timber([-0.9, 0.2, -reach + 0.4], [0.35, 1.35, 0.3], 0.28, 0.3, B, { cut: B, taper: 0.3 }).timber([0.5, 1.2, 0.1], [1.1, 0.15, reach - 0.4], 0.28, 0.3, B, { cut: B });
  g.turned([1.75, 0.1, 1.5], [2.05, 0.28, 1.6], [[0, 0], [0, 0.62], [0, 0.62], [0.16, 0.62], [0.16, 0.62], [0.16, 0]], B, 14).turned([-2.4, 0.45, -1.7], [-2.25, 0.48, -1.7], [[0, 0], [0, 0.6], [0, 0.6], [0.16, 0.6], [0.16, 0.6], [0.16, 0]], B, 14); g.shade = sh;
}
