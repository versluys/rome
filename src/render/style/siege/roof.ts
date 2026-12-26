// The sappers' roof (#373), modelled in code. Owned by the Art agent. Metres, its middle at the origin, its nose to +z.
//
// The Romans called such a thing a little mouse: a long low shed that crept up to a wall with the diggers inside. This one must never be
// taken for the ram. So it is low and round-backed where the ram is steep, grey clay and wicker where the ram is red and pied hide, closed
// at the sides where the ram is open, and it ends in a wedge. On its right a flap stands open, because the earth goes out there. It carries
// what sappers need: pit props, a ladder, picks, shovels and baskets.
import { hang, ruin, sewn, wheel, type ClothColors, type Size } from './ram';
import { mixed, plus, rnd, Solid, STUFF, tint, unit, type Stuff, type V } from './solid';

export const ROOF = { frame: 0, wheels: 1, heap: 5, count: 6 } as const;
/** Its four wheels: two in front, two behind, so that the men with baskets get out between them. */
export const ROOF_WHEELS = [-2.95, 2.75] as const;
/** Back, where the nose begins, and its tip. The flap on the right. */
const BACK = -4.55, NOSE = 3.55, TIP = 5.0, FLAP = [-1.95, 1.75] as const;
/** Half its cross-section: along the ridge, the shoulder over the heads of the outer files, and down to the skirt. */
const RIDGE = 3.05, CUT: readonly (readonly [number, number])[] = [[0, RIDGE], [0.8, 2.96], [1.55, 2.74], [2.2, 2.38], [2.62, 1.75], [2.98, 0.82]];

/** On the skin: k from the ridge (0) over the shoulder (0.6) to the foot of the skirt (1). */
function skin(s: number, k: number, z: number): V {
  const f = Math.max(0, Math.min(1, k)) * (CUT.length - 1), i = Math.min(CUT.length - 2, Math.floor(f)), t = f - i, x = CUT[i]![0] + (CUT[i + 1]![0] - CUT[i]![0]) * t, y = CUT[i]![1] + (CUT[i + 1]![1] - CUT[i]![1]) * t;
  const n = Math.max(0, (z - NOSE) / (TIP - NOSE)), low = 0.62; return [s * x * (1 - 0.34 * n), y + (Math.min(y, low + 0.25 * (1 - k)) - y) * n ** 1.15, z];
}

export function roofSolid(E: Size, cloth: ClothColors): Solid {
  const g = new Solid(), W = E.wide - 0.08;
  g.shade = (p, n) => { const x = Math.abs(p[0]), i = CUT.findIndex(c => c[0] > x), a = CUT[Math.max(0, i - 1)]!, b = CUT[i < 0 ? CUT.length - 1 : i]!, top = i < 0 ? 0 : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1); return p[1] < top - 0.12 ? (0.46 + 0.2 * (x / 3)) * (n[1] < -0.3 ? 0.85 : 1) : 0.9 + 0.1 * n[1] - (p[1] < 1.1 ? 0.12 : 0); };
  g.piece = ROOF.frame;

  // ---- the frame inside ----
  for (const s of [-1, 1]) {
    g.timber([s * W, 0.72, -3.9], [s * W, 0.72, 3.9], 0.24, 0.26, STUFF.dark).timber([s * W, 2.22, BACK + 0.1], [s * W, 2.22, NOSE], 0.18, 0.18, STUFF.dark);
    for (const z of [-3.85, -2.05, 1.85, 3.5]) g.timber([s * W, 0.8, z], [s * W, 2.2, z], 0.2, 0.2, STUFF.dark, { open: true });
  }
  for (const z of [-3.85, -2.05, 1.85, 3.5]) g.timber([-W, 2.34, z], [W, 2.34, z], 0.16, 0.16, STUFF.dark, { open: true });
  for (const z of [-3.9, 3.9]) g.timber([-W, 0.72, z], [W, 0.72, z], 0.2, 0.22, STUFF.dark);
  for (const z of ROOF_WHEELS) g.pole([-W - 0.6, E.wheel, z], [W + 0.6, E.wheel, z], 0.08, 0.08, STUFF.dark, 8);

  // ---- the skin: clay on wicker over the back, bare wicker at the sides ----
  const clay: Stuff = { ...STUFF.clay, col: [0.51, 0.44, 0.35] }, dry: Stuff = { ...STUFF.clay, col: [0.61, 0.54, 0.43] }, nz = 26, L = TIP - BACK;
  const bump = (z: number, k: number, s: number): number => 0.075 * Math.sin(z * 2.3 + s) * Math.sin(k * 9 + z) + 0.05 * Math.sin(z * 5.1 + k * 13 * s) + 0.06;
  for (const s of [-1, 1]) {
    g.sheet(nz, 7, (u, v) => { const z = BACK + u * L, k = v * 0.7, p = skin(s, k, z), up = unit([s * k * 1.6, 1, 0]), edge = v > 0.9 ? 0.05 * Math.sin(z * 7 + s) - 0.02 : 0; return plus(plus(p, up, v < 0.01 ? 0.08 : bump(z, k, s) + (u < 0.02 || u > 0.98 ? -0.05 : 0)), [0, edge * 2, 0]); },
      (u, v) => { const w = rnd(Math.round(u * nz), Math.round(v * 7) + s * 3); return { ...clay, col: mixed(mixed(clay.col, dry.col, w), [0.36, 0.40, 0.20], w > 0.8 ? 0.4 : 0), gloss: 0.05 }; }, [s * 0.4, 1, 0], tint(STUFF.wicker, 0.8), p => [p[2], p[0] + p[1]]);
    // the skirt, in hurdles between stakes. The right one stands open in the middle
    const runs = s > 0 ? [[BACK + 0.05, FLAP[0]], [FLAP[1], TIP]] : [[BACK + 0.05, TIP]];
    for (const [a, b] of runs as [number, number][]) {
      const n = Math.max(2, Math.round((b - a) / 0.55)); g.sheet(n, 4, (u, v) => { const z = a + u * (b - a), p = skin(s, 0.64 + 0.36 * v, z); return [p[0] + s * 0.02 * Math.sin(z * 8), p[1], z]; }, tint(STUFF.wicker, 1.02), [s, 0.3, 0], tint(STUFF.wicker, 0.6), p => [p[1] * 1.0, p[2]]);
      const stakes = Math.round((b - a) / 0.95); for (let i = 0; i <= stakes; i++) { const z = a + 0.05 + ((b - a - 0.1) * i) / stakes, q = (k: number): V => plus(skin(s, k, z), [s * 0.06, 0.02, 0]); g.pole(q(0.62), q(0.8), 0.045, 0.045, STUFF.oak, 5, null).pole(q(0.8), plus(q(1), [0, -0.1, 0]), 0.045, 0.04, STUFF.oak, 5); }
      for (const k of [0.79, 0.985]) for (let i = 0; i < n; i++) { const q = (j: number): V => plus(skin(s, k, a + ((b - a) * j) / n), [s * 0.05, 0, 0]); g.pole(q(i), q(i + 1), 0.04, 0.04, STUFF.oak, 5, i === 0 || i === n - 1 ? STUFF.cut : null); }
    }
  }
  // ribs over the clay hold it
  for (const z of [-2.0, -0.55, 0.95, 2.45, 3.6]) for (const s of [-1, 1]) { const q = (k: number): V => plus(skin(s, k, z), [s * 0.03, 0.15, 0]); for (const [a, b] of [[0, 0.2], [0.2, 0.4], [0.4, 0.62]] as const) g.timber(q(a), q(b), 0.11, 0.09, STUFF.dark, { open: b < 0.6 }); }
  g.pole([0, RIDGE + 0.12, BACK - 0.2], [0, RIDGE + 0.12, NOSE], 0.1, 0.09, STUFF.oak, 7); { const a = skin(1, 0, NOSE), b = skin(1, 0, TIP); g.pole(plus([0, a[1], a[2]], [0, 0.12, 0]), plus([0, b[1], b[2]], [0, 0.08, 0.1]), 0.09, 0.08, STUFF.oak, 7); }
  // the wedge at its nose is shod with a plank
  g.timber([-1.95, 0.62, TIP + 0.04], [1.95, 0.62, TIP + 0.04], 0.12, 0.42, STUFF.dark);

  // ---- the flap on the right, propped open like an awning ----
  const a0 = skin(1, 0.6, 0), out = (u: number, v: number): V => [a0[0] + 1.42 * v, a0[1] + 0.02 - 0.16 * v - 0.05 * Math.sin(u * Math.PI), FLAP[0] + (FLAP[1] - FLAP[0]) * u];
  g.sheet(6, 3, out, tint(STUFF.wicker, 1.08), [0, 1, 0], tint(STUFF.wicker, 0.6), p => [p[0], p[2]]);
  for (const u of [0.02, 0.5, 0.98]) g.pole(plus(out(u, 0), [0, 0.04, 0]), plus(out(u, 1.04), [0, 0.04, 0]), 0.04, 0.035, STUFF.oak, 5);
  for (const u of [0.02, 0.98]) g.pole([out(u, 0.96)[0] - 0.55, 0.78, out(u, 0)[2]], plus(out(u, 0.96), [0, -0.02, 0]), 0.045, 0.04, STUFF.pale, 6);

  // ---- what they carry ----
  // pit props on hooks along the left skirt
  const kept = g.shade; g.shade = (_p, n) => 0.88 + 0.12 * n[1];
  for (const [i, [x, y]] of ([[-3.02, 1.5], [-3.2, 1.62], [-3.02, 1.72], [-3.19, 1.84], [-2.98, 1.93]] as const).entries()) g.pole([x, y, -2.9 + 0.3 * rnd(i, 1)], [x, y, 1.7 + 0.5 * rnd(i, 2)], 0.105, 0.095, tint(STUFF.pale, 0.86 + 0.24 * rnd(i, 3)), 7);
  for (const z of [-2.1, 0.9]) g.pole([-2.55, 1.98, z], [-3.36, 1.36, z], 0.035, 0.03, STUFF.iron, 5).coil([-3.1, 1.32, z + 0.12], [-3.1, 2.08, z + 0.12], 0.02, 2, STUFF.rope, 5);
  // a ladder on its back
  const lad = (t: number, side: number): V => plus(skin(1, 0.33 + 0.18 * side, -2.6 + 5.2 * t), [0.02, 0.26, 0]);
  for (const s of [0, 1]) g.pole(lad(0, s), lad(1, s), 0.05, 0.045, STUFF.pale, 6); for (let i = 0; i < 11; i++) g.pole(lad(0.05 + i * 0.09, -0.06), lad(0.05 + i * 0.09, 1.06), 0.03, 0.03, STUFF.pale, 5);
  // shovels and picks beside the opening, a coil of rope, baskets at the back
  const tool = (z: number, pick: boolean): void => { const foot = plus(skin(1, 0.97, z), [0.13, 0, 0]), top = plus(skin(1, 0.6, z), [0.16, 0.5, 0.04]); g.pole(foot, top, 0.027, 0.024, STUFF.pale, 5); if (pick) for (const d of [-1, 1]) g.timber(plus(top, [0, -0.04, 0]), plus(top, [0.02, -0.12, d * 0.34]), 0.055, 0.065, STUFF.iron, { taper: 0.75 }); else g.timber(plus(top, [0, -0.05, 0]), plus(top, [0.03, 0.3, 0]), 0.24, 0.035, STUFF.iron, { edge: 0.012 }); };
  tool(-2.35, false); tool(-2.75, true); tool(-3.2, false); tool(2.15, true); tool(2.6, false);
  for (const [x, z, y] of [[2.0, BACK - 0.05, 0.86], [1.45, BACK + 0.02, 0.86], [1.72, BACK - 0.02, 1.2]] as const) basket(g, [x, y, z], false);
  basket(g, [skin(1, 0.42, 3.05)[0], skin(1, 0.42, 3.05)[1] + 0.1, 3.05], false);
  g.shade = kept;

  // ---- his cloth over the back ----
  const c0 = BACK - 0.05, c1 = BACK + 1.95, spread = (u: number, v: number): V => { const s = v < 0.5 ? -1 : 1, k = Math.abs(v - 0.5) * 2, z = c0 + (c1 - c0) * u, p = skin(s, k * 0.8, z); return k < 0.02 ? [0, RIDGE + 0.3, z] : plus(p, unit([s * k * 1.5, 1.1 - 0.5 * k, 0]), 0.27 + 0.02 * Math.sin(u * 8 + v * 15)); };
  hang(g, spread, cloth, 0.13, 0.05, [0, 1, 0]); for (const s of [-1, 1]) {
    // the sign of the sappers: a pick across a shovel
    const on = (x: number, y: number): V => plus(spread(0.5 + x / 2, 0.5 + s * (0.25 - y / 6)), [0, 0.03, 0]);
    sewn(g, on, t => [-0.45 + 0.9 * t, -0.5 + 1.0 * t, t < 0.72 ? 0.05 : 0.15], 9); sewn(g, on, t => [0.45 - 0.9 * t, -0.5 + 1.0 * t, 0.05], 4); sewn(g, on, t => { const k = t * 2 - 1; return [-0.42 + 0.33 * k + 0.1 * k * k, 0.47 + 0.33 * k - 0.1 * k * k, 0.075 * (1 - 0.8 * Math.abs(k))]; }, 8);
  }

  for (let i = 0; i < 4; i++) { g.piece = ROOF.wheels + i; wheel(g, E.wheel, i); }
  g.piece = ROOF.heap; ruin(g, 9, 3.9); g.shade = null; return g;
}
/** A basket for earth. */
export function basket(g: Solid, p: V, full: boolean): void {
  g.turned(p, plus(p, [0, 0.36, 0]), [[0, 0], [0, 0.17], [0.36, 0.25], [0.36, 0.21], full ? [0.4, 0.1] : [0.12, 0.14], full ? [0.46, 0] : [0.12, 0]], STUFF.wicker, 10, true, i => (full && i > 2 ? { mat: 'clay', col: [0.42, 0.30, 0.20] } : tint(STUFF.wicker, i > 1 ? 0.6 : 1)));
}
