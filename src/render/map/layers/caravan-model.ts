// What a pack animal of a caravan carries (#257): a blanket and a pennant in the color of whoever drives it, two baskets,
// and the load on top. The load is told by its shape as well as its color: tin is a pile of pale bars, copper stacks of
// round orange cakes, bronze two golden jars, and a load that cannot be made out is under canvas. Metres of the figure, on Art's pony
// (../../style/troops, 'ta_dust'), which looks toward +z. No Babylon here, so a test can run it.
import type { Good } from '../../../shared/campaign';
import { Solid, type P3, type Rgb, type Shape } from '../settlements/solid';

export type Pack = Good | 'hidden';
export const PACKS: readonly Pack[] = ['tin', 'copper', 'bronze', 'hidden'];

/** Faces with a gloss, 0 dull to 1 polished: the figures' material reads it from the alpha of the color. */
export class Glossy {
  readonly out: Shape = { positions: [], normals: [], colors: [], indices: [] };
  add(gloss: number, build: (s: Solid) => void): this {
    const s = new Solid(), o = this.out, base = o.positions.length / 3;
    build(s);
    for (const v of s.out.positions) o.positions.push(v);
    for (const v of s.out.normals) o.normals.push(v);
    s.out.colors.forEach((v, i) => { o.colors.push(i % 4 === 3 ? gloss : v); });
    // Art's material draws only the front of a face, and `Solid` does not order its corners: turn each to its normal.
    const { positions: p, normals: n, indices: t } = s.out, d = (i: number, j: number, k: number): number => p[i * 3 + k]! - p[j * 3 + k]!;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!], out = (d(b, a, 1) * d(c, a, 2) - d(b, a, 2) * d(c, a, 1)) * n[a * 3]! + (d(b, a, 2) * d(c, a, 0) - d(b, a, 0) * d(c, a, 2)) * n[a * 3 + 1]! + (d(b, a, 0) * d(c, a, 1) - d(b, a, 1) * d(c, a, 0)) * n[a * 3 + 2]!;
      o.indices.push(a + base, ...(out > 0 ? [c + base, b + base] : [b + base, c + base]));
    }
    return this;
  }
}

/** Over the back and down the flanks: x and y of the blanket's edge, from the lowest point on one side to the middle. */
const DRAPE = [[0.39, 0.74], [0.385, 0.84], [0.375, 1.14], [0.24, 1.385], [0, 1.44]] as const;
const FRONT = 0.34, REAR = -0.6;
const FLAG: Rgb = [1.35, 1.35, 1.35], WHITE: Rgb = [0.86, 0.86, 0.86], HEM: Rgb = [0.4, 0.4, 0.4], POLE: Rgb = [0.3, 0.26, 0.22];

/** The blanket and the pennant. White, so that the color of the faction can be laid over it. */
export function trimShape(): Shape {
  const mid: P3 = [0, 1, -0.13], both = (s: Solid, p: P3[], c: Rgb): void => { s.face(p, c, [1, p[0]![1], p[0]![2]]).face(p, c, [-1, p[0]![1], p[0]![2]]); };
  return new Glossy().add(0.08, s => {
    for (const side of [1, -1]) for (let i = 1; i < DRAPE.length; i++) {
      const [ax, ay] = DRAPE[i - 1]!, [bx, by] = DRAPE[i]!, c = i === 1 ? HEM : WHITE;
      s.face([[ax * side, ay, REAR], [ax * side, ay, FRONT], [bx * side, by, FRONT], [bx * side, by, REAR]], c, mid);
    }
    // Its two ends are open: a dark hem closes them, so that no light shows between the blanket and the animal.
    for (const z of [FRONT, REAR]) s.face([...DRAPE.map(([x, y]): P3 => [x, y, z]), ...[...DRAPE].reverse().slice(1).map(([x, y]): P3 => [-x, y, z])], HEM, mid);
    s.box(-0.022, 0.022, 1.3, 2.66, -0.58, -0.536, POLE);
    both(s, [[0, 2.62, -0.58], [0, 2.4, -1.42], [0, 2.14, -0.58]], FLAG);
  }).out;
}

const WICKER: Rgb = [0.5, 0.35, 0.2], RIM: Rgb = [0.33, 0.22, 0.13], ROPE: Rgb = [0.27, 0.19, 0.12];
const TIN: Rgb = [0.82, 0.88, 0.95], TIN_TOP: Rgb = [0.95, 0.98, 1], COPPER: Rgb = [0.8, 0.34, 0.15], COPPER_TOP: Rgb = [0.98, 0.5, 0.26], BRONZE: Rgb = [0.56, 0.36, 0.1], BRONZE_TOP: Rgb = [0.76, 0.53, 0.17], CANVAS: Rgb = [0.66, 0.56, 0.4], CANVAS_TOP: Rgb = [0.76, 0.67, 0.5];

/** The baskets and what is in and over them. */
export function packShape(what: Pack): Shape {
  const g = new Glossy(), z0 = -0.5, z1 = 0.24;
  g.add(0.05, s => { for (const x of [0.54, -0.54]) { s.box(x - 0.16, x + 0.16, 0.78, 1.2, z0, z1, WICKER, RIM); s.box(x - 0.185, x + 0.185, 1.16, 1.23, z0 - 0.025, z1 + 0.025, RIM, RIM); } });
  if (what === 'tin') g.add(0.6, s => {
    for (const x of [0.54, -0.54]) for (const dx of [-0.075, 0.075]) s.box(x + dx - 0.06, x + dx + 0.06, 1.2, 1.33, z0 + 0.04, z1 - 0.04, TIN, TIN_TOP);
    // Three bars, two over them and one on top, across the animal.
    [3, 2, 1].forEach((n, row) => { for (let i = 0; i < n; i++) { const z = -0.13 + (i - (n - 1) / 2) * 0.235, y = 1.45 + row * 0.155; s.box(-0.5 + row * 0.02, 0.5 - row * 0.02, y, y + 0.14, z - 0.1, z + 0.1, TIN, TIN_TOP); } });
  });
  else if (what === 'copper') g.add(0.45, s => {
    for (const x of [0.54, -0.54]) for (const z of [-0.33, 0.07]) s.drum(x, z, 0.15, 0.13, 1.2, 1.34, 8, COPPER, COPPER_TOP);
    for (const [z, n] of [[-0.37, 3], [0.13, 4]] as const) for (let i = 0; i < n; i++) s.drum(i % 2 ? 0.03 : -0.02, z, 0.27, 0.23, 1.45 + i * 0.13, 1.565 + i * 0.13, 10, COPPER, COPPER_TOP);
  });
  else if (what === 'bronze') g.add(0.55, s => {
    for (const x of [0.54, -0.54]) for (const z of [-0.33, 0.07]) s.dome(x, z, 0.14, 1.2, 0.17, BRONZE_TOP, 7);
    for (const z of [-0.38, 0.13]) s.drum(0, z, 0.15, 0.27, 1.44, 1.68, 8, BRONZE, null).drum(0, z, 0.27, 0.13, 1.68, 1.9, 8, BRONZE_TOP, null).drum(0, z, 0.13, 0.19, 1.9, 2.0, 8, BRONZE, RIM);
  });
  else g.add(0, s => {
    for (const x of [0.54, -0.54]) s.hip(x - 0.17, x + 0.17, z0, z1, 1.2, 1.36, 0.09, CANVAS, CANVAS_TOP);
    s.box(-0.42, 0.42, 1.44, 1.62, -0.56, 0.3, CANVAS).hip(-0.42, 0.42, -0.56, 0.3, 1.62, 1.86, 0.2, CANVAS, CANVAS_TOP);
    for (const z of [-0.36, 0.1]) s.box(-0.435, 0.435, 1.44, 1.63, z - 0.03, z + 0.03, ROPE);
  });
  return g.out;
}
