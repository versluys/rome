// Plain solid shapes with flat faces, as lists of corners and colors (#373): blocks, timbers, round poles. No Babylon in here.
// The same kind of list as the stones of a wall (scene/wall-shape.ts), so both make a mesh the same way.
import { noStones, type Stones } from '../scene/wall-shape';

export type V = readonly [number, number, number];
export type Col = readonly [number, number, number];
export const shade = (c: Col, k: number): Col => [c[0] * k, c[1] * k, c[2] * k];
export const blend = (a: Col, b: Col, k: number): Col => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Repeatable 0 to 1, so that the same thing looks the same every time. */
export const hash = (a: number, b = 0): number => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Two directions across d. */
const across = (d: V): readonly [V, V] => { const s = unit(cross(Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], d)); return [s, cross(d, s)]; };

export class Shape {
  readonly made: Stones = noStones();

  /** A face with its corners in turn, seen from the side away from `behind`. */
  face(a: V, b: V, c: V, d: V, col: Col, behind: V): this {
    const M = this.made, o = M.positions.length / 3, n = unit(cross(sub(c, a), sub(d, b))), e = sub(a, behind), out = n[0] * e[0] + n[1] * e[1] + n[2] * e[2] < 0 ? -1 : 1;
    for (const p of [a, b, c, d]) { M.positions.push(...p); M.normals.push(n[0] * out, n[1] * out, n[2] * out); M.colors.push(col[0], col[1], col[2], 1); }
    M.indices.push(...(out > 0 ? [o, o + 2, o + 1, o, o + 3, o + 2] : [o, o + 1, o + 2, o, o + 2, o + 3]));
    return this;
  }
  /** The same seen from both sides. */
  sheet(a: V, b: V, c: V, d: V, col: Col, back: Col = shade(col, 0.6)): this {
    const n = unit(cross(sub(c, a), sub(d, b))), at = (k: number): V => [a[0] + n[0] * k, a[1] + n[1] * k, a[2] + n[2] * k];
    return this.face(a, b, c, d, col, at(-1)).face(a, b, c, d, back, at(1));
  }
  /** A solid with eight corners: four below in turn, and the four above them. */
  solid(p: readonly V[], col: Col): this {
    const m: V = [0, 1, 2].map(i => p.reduce((s, q) => s + q[i]!, 0) / 8) as unknown as V;
    for (const [a, b, c, d, k] of [[0, 1, 2, 3, 0.8], [4, 5, 6, 7, 1.05], [0, 1, 5, 4, 1], [1, 2, 6, 5, 0.93], [2, 3, 7, 6, 1], [3, 0, 4, 7, 0.93]] as const) this.face(p[a]!, p[b]!, p[c]!, p[d]!, shade(col, k), m);
    return this;
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: Col): this { return this.beam([x, y, z - d / 2], [x, y, z + d / 2], w, h, col); }
  /** A squared timber from a to b, w wide and h high. */
  beam(a: V, b: V, w: number, h: number, col: Col): this {
    const [s, t] = across(unit(sub(b, a))), at = (p: V, i: number, j: number): V => [p[0] + (s[0] * i * w + t[0] * j * h) / 2, p[1] + (s[1] * i * w + t[1] * j * h) / 2, p[2] + (s[2] * i * w + t[2] * j * h) / 2];
    return this.solid([at(a, -1, -1), at(a, 1, -1), at(b, 1, -1), at(b, -1, -1), at(a, -1, 1), at(a, 1, 1), at(b, 1, 1), at(b, -1, 1)], col);
  }
  /** A round pole from a to b, r0 thick at a and r1 at b. */
  rod(a: V, b: V, r0: number, r1: number, col: Col, n = 10): this {
    const [s, t] = across(unit(sub(b, a))), mid: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const at = (p: V, i: number, r: number): V => { const g = (i / n) * Math.PI * 2, c = Math.cos(g) * r, e = Math.sin(g) * r; return [p[0] + s[0] * c + t[0] * e, p[1] + s[1] * c + t[1] * e, p[2] + s[2] * c + t[2] * e]; };
    for (let i = 0; i < n; i++) {
      this.face(at(a, i, r0), at(a, i + 1, r0), at(b, i + 1, r1), at(b, i, r1), shade(col, 0.92 + 0.14 * hash(i, 3)), mid);
      this.face(a, at(a, i, r0), at(a, i + 0.5, r0), at(a, i + 1, r0), shade(col, 1.08), mid); this.face(b, at(b, i, r1), at(b, i + 0.5, r1), at(b, i + 1, r1), shade(col, 1.08), mid);
    }
    return this;
  }
}
