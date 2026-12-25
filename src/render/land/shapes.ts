// The trees, bushes, boulders and grass of the real ground (#229), a few hundred triangles each at most. The normals of
// leaves point away from the middle of the crown, which makes a rough shape look round and soft in the sun.
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { hash } from '../field/ground';
import type { Kind } from './plants';
import type { C3 } from './paint';

class Build {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly idx: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: C3): number {
    const l = Math.hypot(nx, ny, nz) || 1; this.pos.push(x, y, z); this.nor.push(nx / l, ny / l, nz / l); this.col.push(c[0], c[1], c[2], 1); return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  /** A trunk from (x0, y0, z0) to (x1, y1, z1). */
  trunk(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, c: C3, n = 5): void {
    const b = this.pos.length / 3;
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), r = k ? r1 : r0, s = 0.8 + 0.2 * k; this.vert((k ? x1 : x0) + x * r, k ? y1 : y0, (k ? z1 : z0) + z * r, x, 0.25, z, [c[0] * s, c[1] * s, c[2] * s]); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.tri(b + i, b + n + i, b + j); this.tri(b + j, b + n + i, b + n + j); }
  }
  /** A lumpy ball of leaves or stone. `soft`: normals from the crown's middle (0, cy, 0). */
  ball(cx: number, cy: number, cz: number, rx: number, ry: number, lump: number, low: C3, high: C3, seed: number, rings = 4, sides = 7, soft = 0.6): void {
    const b = this.pos.length / 3, at = (j: number, i: number): number => (j === 0 ? b : j === rings ? b + 1 + (rings - 1) * sides : b + 1 + (j - 1) * sides + (i % sides));
    for (let j = 0; j <= rings; j++) for (let i = 0; i < (j === 0 || j === rings ? 1 : sides); i++) {
      const p = (j / rings) * Math.PI, a = ((i + (j % 2) * 0.5) / sides) * Math.PI * 2, k = 1 + (hash(i, j, seed) - 0.5) * 2 * lump, x = Math.sin(p) * Math.cos(a) * k, y = -Math.cos(p) * k, z = Math.sin(p) * Math.sin(a) * k;
      const t = Math.max(0, Math.min(1, 0.5 + y * 0.5 + (hash(j, i, seed + 3) - 0.5) * 0.35));
      this.vert(cx + x * rx, cy + y * ry, cz + z * rx, x + cx * soft * 2, y * (rx / ry) + 0.35 * soft, z + cz * soft * 2, [low[0] + (high[0] - low[0]) * t, low[1] + (high[1] - low[1]) * t, low[2] + (high[2] - low[2]) * t]);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) { const p = at(j, i), q = at(j, i + 1), r = at(j + 1, i), s = at(j + 1, i + 1); if (j) this.tri(p, q, j % 2 ? r : s); if (j < rings - 1) { if (j) this.tri(j % 2 ? q : p, s, r); else this.tri(p, s, r); } }
  }
  /** A ragged skirt of needles hanging from the trunk. */
  skirt(y0: number, y1: number, r: number, low: C3, high: C3, seed: number, sides = 9): void {
    const b = this.pos.length / 3, top = this.vert(0, y1, 0, 0, 1, 0, high);
    for (let i = 0; i < sides * 2; i++) { const a = (i / (sides * 2)) * Math.PI * 2 + seed, k = (i % 2 ? 0.66 : 1) * (0.86 + 0.28 * hash(i, 1, seed * 10 | 0)), x = Math.cos(a), z = Math.sin(a); this.vert(x * r * k, y0 + (i % 2 ? 0.035 : 0) + 0.02 * hash(i, 2, seed * 10 | 0), z * r * k, x, 0.55, z, i % 2 ? low : [low[0] * 1.35, low[1] * 1.3, low[2] * 1.25]); }
    const under = this.vert(0, y0 + 0.06, 0, 0, -1, 0, [low[0] * 0.55, low[1] * 0.55, low[2] * 0.55]);
    for (let i = 0; i < sides * 2; i++) { const p = b + 1 + i, q = b + 1 + ((i + 1) % (sides * 2)); this.tri(top, q, p); this.tri(under, p, q); }
  }
  done(): VertexData { const v = new VertexData(); v.positions = this.pos; v.normals = this.nor; v.colors = this.col; v.indices = this.idx; return v; }
}

const BARK: C3 = [0.3, 0.235, 0.17];
/** One metre high, standing on the ground; made larger where it is planted. `far`: the plain version for a distance. */
export function plantShape(kind: Kind, far = false): VertexData {
  const b = new Build();
  if (kind === 'pine') {
    b.trunk(0, -0.06, 0, 0, 0.45, 0, 0.03, 0.02, BARK, far ? 3 : 5);
    const n = far ? 3 : 5, lo: C3 = [0.105, 0.19, 0.105], hi: C3 = [0.235, 0.34, 0.175];
    for (let k = 0; k < n; k++) { const t = k / n; b.skirt(0.14 + t * 0.72, 0.14 + t * 0.72 + (far ? 0.42 : 0.3) * (1 - t * 0.35), 0.21 * (1 - t * 0.82), lo, hi, k * 1.7 + 0.3, far ? 4 : 7); }
  } else if (kind === 'oak') {
    const lo: C3 = [0.125, 0.165, 0.075], hi: C3 = [0.33, 0.375, 0.165];
    b.trunk(0, -0.08, 0, 0.02, 0.36, 0.01, 0.062, 0.042, BARK, far ? 3 : 6);
    if (far) { b.ball(0.04, 0.68, 0, 0.42, 0.3, 0.3, lo, hi, 11, 4, 6); b.ball(-0.16, 0.55, 0.1, 0.36, 0.22, 0.3, lo, hi, 18, 3, 5); }
    else {
      b.trunk(0.02, 0.32, 0.01, 0.24, 0.56, 0.1, 0.034, 0.016, BARK, 4); b.trunk(0.02, 0.32, 0.01, -0.22, 0.55, -0.1, 0.032, 0.016, BARK, 4);
      // a broad crown of many small masses, higher in the middle
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4, r = 0.4 * Math.sqrt((i + 0.35) / 11), top = 0.85 - r * r * 1.9, w = 0.235 - 0.06 * hash(i, 1, 17);
        b.ball(Math.cos(a) * r, top - 0.05 * hash(i, 2, 17), Math.sin(a) * r, w, w * 0.92, 0.3, [lo[0] * (0.8 + top * 0.35), lo[1] * (0.8 + top * 0.35), lo[2] * (0.8 + top * 0.35)], hi, 60 + i, 4, 6, 0.75);
      }
    }
  } else if (kind === 'bush') {
    const lo: C3 = [0.16, 0.18, 0.1], hi: C3 = [0.4, 0.41, 0.245];
    if (far) b.ball(0, 0.4, 0, 0.6, 0.5, 0.3, lo, hi, 21, 3, 5);
    else { b.ball(0, 0.42, 0, 0.5, 0.5, 0.32, lo, hi, 22, 4, 6); b.ball(0.42, 0.3, 0.16, 0.34, 0.34, 0.32, lo, hi, 23, 3, 5); b.ball(-0.32, 0.28, -0.3, 0.36, 0.34, 0.32, lo, hi, 24, 3, 5); }
  } else if (kind === 'rock') {
    b.ball(0, 0.28, 0, 0.62, 0.5, 0.34, [0.5, 0.5, 0.5], [1.02, 1.0, 0.98], 31, 4, far ? 5 : 7, 0);
  } else {
    // blades that lean out from one root, lit like the ground they stand on
    const reed = kind === 'reed', n = reed ? 16 : 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + hash(i, 5, 41), lean = (reed ? 0.10 : 0.34) + 0.25 * hash(i, 6, 41), w = reed ? 0.05 : 0.09, x = Math.cos(a), z = Math.sin(a), h = 0.65 + 0.4 * hash(i, 7, 41), o = reed ? 0.1 + 0.4 * hash(i, 8, 41) : 0.05 + 0.3 * hash(i, 8, 41);
      const lo: C3 = reed ? [0.24, 0.3, 0.13] : [0.78, 0.8, 0.8], hi: C3 = reed ? [0.6, 0.56, 0.3] : [1.1, 1.08, 1.0];
      const p = b.vert(x * o - z * w, -0.04, z * o + x * w, 0, 1, 0, lo), q = b.vert(x * o + z * w, -0.04, z * o - x * w, 0, 1, 0, lo), r = b.vert(x * (o + lean), h, z * (o + lean), 0, 1, 0, hi);
      b.tri(p, q, r); b.tri(q, p, r);
    }
  }
  return b.done();
}
