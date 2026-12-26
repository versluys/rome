// What a pack animal of a caravan carries (#257): a blanket and a pennant in the color of whoever drives it, two baskets,
// and the load on top. The load is told by its shape as well as its color: tin is a pile of pale bars, copper stacks of
// round orange cakes, bronze two golden jars, iron long dark bars with rust on their ends, arms sheaves of spears that stand up,
// armor two breastplates with helmets in the baskets (#359), and a load that cannot be made out is under canvas. Metres of the figure, on Art's pony
// (../../style/troops, 'ta_dust'), which looks toward +z. No Babylon here, so a test can run it.
import type { Good } from '../../../shared/campaign';
import { Solid, type P3, type Rgb, type Shape } from '../settlements/solid';

export type Pack = Good | 'hidden';
export const PACKS: readonly Pack[] = ['tin', 'copper', 'bronze', 'iron', 'arms', 'armor', 'hidden'];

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

export const IRON: Rgb = [0.24, 0.26, 0.31], IRON_TOP: Rgb = [0.36, 0.39, 0.46], RUST: Rgb = [0.62, 0.23, 0.11], SHAFT: Rgb = [0.55, 0.37, 0.2], STEEL: Rgb = [0.5, 0.56, 0.65], STEEL_TOP: Rgb = [0.74, 0.8, 0.88], GILT: Rgb = [0.86, 0.62, 0.2], CREST: Rgb = [0.66, 0.13, 0.1];

/** A breastplate that stands on its hem and faces along the animal, `r` from its middle to its side: flat from front to back, wide at the chest and narrow at the waist, with shoulder straps, dark holes for the arms and the neck, a gilt belt and strips of red leather. */
export function plate(s: Solid, x: number, y: number, z: number, r: number, h: number, n: number): void {
  const p = (i: number, q: number, v: number): P3 => { const a = (2 * Math.PI * (i + 0.5)) / n; return [x + r * q * Math.cos(a), y + h * v, z + r * q * 0.62 * Math.sin(a)]; };
  const ring = (a: number, u: number, b: number, v: number, c: Rgb): void => { for (let i = 0; i < n; i++) s.face([p(i, a, u), p(i + 1, a, u), p(i + 1, b, v), p(i, b, v)], c, [x, y + h * (b < a ? u : v), z]); };
  ring(0.98, 0, 0.74, 0.24, CREST); ring(0.8, 0.22, 0.78, 0.31, GILT); ring(0.72, 0.31, 1.02, 0.66, STEEL); ring(1.02, 0.66, 0.92, 0.84, STEEL_TOP);
  s.face(Array.from({ length: n }, (_, i) => p(i, 0.92, 0.84)), RIM, [x, y, z]);
  for (const k of [-1, 1]) {
    s.box(Math.min(x + k * r * 0.34, x + k * r * 0.8), Math.max(x + k * r * 0.34, x + k * r * 0.8), y + h * 0.8, y + h, z - r * 0.44, z + r * 0.44, STEEL, STEEL_TOP);
    s.face([[x + k * r * 1.06, y + h * 0.56, z - r * 0.26], [x + k * r * 1.06, y + h * 0.56, z + r * 0.26], [x + k * r * 0.96, y + h * 0.84, z + r * 0.26], [x + k * r * 0.96, y + h * 0.84, z - r * 0.26]], RIM, [x, y + h * 0.6, z]);
  }
}
/** A sheaf of spears that stand and lean out a little, lashed in the middle. `y0` to `y1`: from their butts to their points. */
export function sheaf(s: Solid, x: number, z: number, y0: number, y1: number, r: number, count: number, thick: number): void {
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / count + 0.4, c = Math.cos(a), k = Math.sin(a), lift = (i % 3) * 0.03 * (y1 - y0), neck = y1 - (y1 - y0) * 0.24 - lift, at = (q: number): [number, number] => [x + c * r * q, z + k * r * q];
    const [bx, bz] = at(0.55), [tx, tz] = at(1.25), tip = y1 - lift, w = thick;
    for (const [dx, dz] of [[w, 0], [0, w]] as const) for (const f of [1, -1]) s.face([[bx - dx, y0, bz - dz], [bx + dx, y0, bz + dz], [tx + dx, neck, tz + dz], [tx - dx, neck, tz - dz]], SHAFT, [bx - f * dz * 40, (y0 + neck) / 2, bz - f * dx * 40]);
    s.drum(tx, tz, thick * 1.2, thick * 3, neck, neck + (tip - neck) * 0.35, 4, STEEL, null).drum(tx, tz, thick * 3, 0, neck + (tip - neck) * 0.35, tip, 4, STEEL_TOP, null);
  }
  s.drum(x, z, r * 1.12, r * 1.12, y0 + (y1 - y0) * 0.42, y0 + (y1 - y0) * 0.5, 6, ROPE);
}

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
  else if (what === 'iron') g.add(0.3, s => {
    // Bars as long as the animal's back, that reach out over its rump, tied in two bundles, and one more in each basket.
    const bar = (x: number, y: number, w: number, za: number, zb: number): void => { s.box(x - w, x + w, y, y + 0.115, za, zb, IRON, IRON_TOP); for (const [a, b] of [[za - 0.012, za + 0.1], [zb - 0.1, zb + 0.012]] as const) s.box(x - w * 1.04, x + w * 1.04, y - 0.004, y + 0.121, a, b, RUST, RUST); };
    for (const x of [0.54, -0.54]) for (const dx of [-0.075, 0.075]) bar(x + dx, 1.2, 0.055, z0 - 0.1, z1 + 0.1);
    [5, 4, 3].forEach((n, row) => { for (let i = 0; i < n; i++) bar((i - (n - 1) / 2) * 0.17, 1.45 + row * 0.12, 0.072, -0.86 + ((i * 7 + row * 3) % 5) * 0.03, 0.5 - ((i * 5 + row) % 4) * 0.03); });
    for (const z of [-0.42, 0.14]) s.box(-0.45, 0.45, 1.44, 1.72, z - 0.03, z + 0.03, ROPE).box(-0.28, 0.28, 1.72, 1.83, z - 0.03, z + 0.03, ROPE);
  });
  else if (what === 'arms') g.add(0.5, s => {
    for (const x of [0.54, -0.54]) sheaf(s, x, -0.13, 0.95, 2.5, 0.12, 6, 0.02);
    // Swords laid across the animal, blades to one side and then to the other.
    for (let i = 0; i < 4; i++) { const z = -0.42 + i * 0.19, d = i % 2 ? 1 : -1, x = (a: number, b: number): [number, number] => [Math.min(a * d, b * d), Math.max(a * d, b * d)]; s.box(...x(-0.16, 0.46), 1.46, 1.5, z - 0.05, z + 0.05, STEEL, STEEL_TOP).box(...x(-0.2, -0.16), 1.44, 1.53, z - 0.1, z + 0.1, GILT).box(...x(-0.36, -0.2), 1.46, 1.51, z - 0.025, z + 0.025, SHAFT); }
  });
  else if (what === 'armor') g.add(0.62, s => {
    for (const z of [-0.42, 0.1]) plate(s, 0, 1.44, z, 0.36, 0.72, 10);
    for (const x of [0.54, -0.54]) for (const z of [-0.33, 0.07]) s.drum(x, z, 0.16, 0.15, 1.2, 1.26, 8, GILT, null).dome(x, z, 0.145, 1.26, 0.17, STEEL_TOP, 8).box(x - 0.018, x + 0.018, 1.38, 1.5, z - 0.13, z + 0.1, CREST);
  });
  else g.add(0, s => {
    for (const x of [0.54, -0.54]) s.hip(x - 0.17, x + 0.17, z0, z1, 1.2, 1.36, 0.09, CANVAS, CANVAS_TOP);
    s.box(-0.42, 0.42, 1.44, 1.62, -0.56, 0.3, CANVAS).hip(-0.42, 0.42, -0.56, 0.3, 1.62, 1.86, 0.2, CANVAS, CANVAS_TOP);
    for (const z of [-0.36, 0.1]) s.box(-0.435, 0.435, 1.44, 1.63, z - 0.03, z + 0.03, ROPE);
  });
  return g.out;
}
