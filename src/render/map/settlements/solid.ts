// A small builder for low-polygon shapes with flat faces and vertex colors (issue #232). No Babylon in
// it, so tests can run it. Units are km on the map: x east, y up, z north. Buildings face south,
// toward the camera.
export type P3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];
export interface Shape { positions: number[]; normals: number[]; colors: number[]; indices: number[] }

/** How far a footing reaches below a building's floor, km. A building never stands where the ground falls away by more than this. */
export const FOOT_KM = 0.8;

export const rgb = (hex: string): Rgb => { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mul = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

export class Solid {
  readonly out: Shape = { positions: [], normals: [], colors: [], indices: [] };

  /** A flat face through three or more points, facing away from `from`. Feet are darkened a little, as if in their own shade. */
  face(pts: readonly P3[], c: Rgb, from: P3): this {
    const o = this.out, [a, b, d] = [pts[0]!, pts[1]!, pts[pts.length - 1]!];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const len = Math.hypot(nx, ny, nz) || 1, flip = nx * (a[0] - from[0]) + ny * (a[1] - from[1]) + nz * (a[2] - from[2]) < 0 ? -1 : 1;
    nx *= flip / len; ny *= flip / len; nz *= flip / len;
    const base = o.positions.length / 3;
    for (const p of pts) {
      const k = Math.abs(ny) < 0.3 ? 0.76 + 0.24 * Math.min(1, Math.max(0, p[1] / 0.45)) : 1;
      o.positions.push(p[0], p[1], p[2]); o.normals.push(nx, ny, nz); o.colors.push(c[0] * k, c[1] * k, c[2] * k, 1);
    }
    for (let i = 1; i < pts.length - 1; i++) o.indices.push(base, base + i, base + i + 1);
    return this;
  }

  /** A block. Its underside is left out. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: Rgb, top: Rgb = c): this {
    const m: P3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], c, m).face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c, m);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], c, m).face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], c, m);
    return this.face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top, m);
  }

  /** A footing that reaches down into the ground, so a building on a slope stands on stone instead of air. */
  footing(x0: number, x1: number, z0: number, z1: number, c: Rgb, top = 0.05): this { return this.box(x0, x1, -FOOT_KM, top, z0, z1, c); }

  /** A pitched roof with its ridge along x or z, gable ends in `wall`, eaves reaching out by `eave`. */
  gable(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, along: 'x' | 'z', roof: Rgb, wall: Rgb, eave = 0.06): this {
    const at = (l: number, w: number, y: number): P3 => (along === 'x' ? [l, y, w] : [w, y, l]);
    const [l0, l1, w0, w1] = along === 'x' ? [x0, x1, z0, z1] : [z0, z1, x0, x1], wm = (w0 + w1) / 2, lm = (l0 + l1) / 2;
    const drop = (eave * (y1 - y0)) / ((w1 - w0) / 2), a = l0 - eave, b = l1 + eave;
    for (const w of [w0 - eave, w1 + eave]) this.face([at(a, w, y0 - drop), at(b, w, y0 - drop), at(b, wm, y1), at(a, wm, y1)], w < wm ? roof : mul(roof, 0.96), at(lm, wm, y0 - 0.5));
    for (const l of [l0, l1]) this.face([at(l, w0, y0), at(l, w1, y0), at(l, wm, y1 - 0.01)], wall, at(lm, wm, y0));
    return this;
  }

  /** A roof that slopes in from all four sides, to a point, or to a flat top `inset` km from the edge. */
  hip(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, inset: number, roof: Rgb, top: Rgb = roof): this {
    const m: P3 = [(x0 + x1) / 2, y0 - 0.2, (z0 + z1) / 2], ix = Math.min(inset, (x1 - x0) / 2), iz = Math.min(inset, (z1 - z0) / 2);
    const lo: P3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], hi: P3[] = [[x0 + ix, y1, z0 + iz], [x1 - ix, y1, z0 + iz], [x1 - ix, y1, z1 - iz], [x0 + ix, y1, z1 - iz]];
    for (let i = 0; i < 4; i++) this.face([lo[i]!, lo[(i + 1) % 4]!, hi[(i + 1) % 4]!, hi[i]!], roof, m);
    return ix < (x1 - x0) / 2 && iz < (z1 - z0) / 2 ? this.face(hi, top, m) : this;
  }

  /** A round piece: column, tower or cone. `top` null leaves it open. */
  drum(x: number, z: number, r0: number, r1: number, y0: number, y1: number, sides: number, c: Rgb, top: Rgb | null = c): this {
    const p = (i: number, r: number, y: number): P3 => { const a = (2 * Math.PI * (i + 0.5)) / sides; return [x + r * Math.cos(a), y, z + r * Math.sin(a)]; };
    // A point low on the axis inside a cone, or high inside one that widens upward, sees every side from within.
    const m: P3 = [x, r1 <= r0 ? y0 : y1, z];
    for (let i = 0; i < sides; i++) this.face(r1 < 0.001 ? [p(i, r0, y0), p(i + 1, r0, y0), [x, y1, z]] : [p(i, r0, y0), p(i + 1, r0, y0), p(i + 1, r1, y1), p(i, r1, y1)], c, m);
    if (top && r1 > 0.001) this.face(Array.from({ length: sides }, (_, i) => p(i, r1, y1)), top, [x, y0, z]);
    return this;
  }

  /** A dome standing `h` high on radius `r`, pointed a little when `tip` is above 0. */
  dome(x: number, z: number, r: number, y0: number, h: number, c: Rgb, sides = 10, tip = 0): this {
    const rows = [[1, 0], [0.93, 0.38], [0.7, 0.72], [0.36, 0.93], [0, 1 + tip]] as const;
    for (let j = 0; j < 4; j++) {
      const [a, ya] = rows[j]!, [b, yb] = rows[j + 1]!;
      for (let i = 0; i < sides; i++) {
        const p = (k: number, q: number, y: number): P3 => { const t = (2 * Math.PI * k) / sides; return [x + r * q * Math.cos(t), y0 + h * y, z + r * q * Math.sin(t)]; };
        this.face(b ? [p(i, a, ya), p(i + 1, a, ya), p(i + 1, b, yb), p(i, b, yb)] : [p(i, a, ya), p(i + 1, a, ya), [x, y0 + h * yb, z]], c, [x, y0, z]);
      }
    }
    return this;
  }

  /** A row of columns from one point to another. */
  columns(x0: number, z0: number, x1: number, z1: number, n: number, r: number, y0: number, y1: number, c: Rgb): this {
    for (let i = 0; i < n; i++) { const f = n === 1 ? 0.5 : i / (n - 1); this.drum(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, r * 1.1, r * 0.9, y0, y1, 4, c, null); }
    return this;
  }

  /** A dark opening on a wall that faces south at `z`: a flat face just in front of it. */
  door(x: number, z: number, w: number, y0: number, h: number, c: Rgb, arch = false): this {
    const l = x - w / 2, r = x + w / 2, f = z - 0.015, far: P3 = [x, y0 + h / 2, z + 1];
    return this.face(arch ? [[l, y0, f], [r, y0, f], [r, y0 + h * 0.62, f], [x + w * 0.28, y0 + h * 0.9, f], [x, y0 + h, f], [x - w * 0.28, y0 + h * 0.9, f], [l, y0 + h * 0.62, f]] : [[l, y0, f], [r, y0, f], [r, y0 + h, f], [l, y0 + h, f]], c, far);
  }

  /** Copy another shape in, moved. */
  add(o: Shape, dx: number, dy: number, dz: number): this {
    const b = this.out.positions.length / 3;
    o.positions.forEach((v, i) => this.out.positions.push(v + [dx, dy, dz][i % 3]!));
    for (const v of o.normals) this.out.normals.push(v);
    for (const v of o.colors) this.out.colors.push(v);
    for (const i of o.indices) this.out.indices.push(i + b);
    return this;
  }
}
