// Ropes, arrows and everything else that is long and thin (#379): one mesh for all of them, laid from point to point.
import type { Scene } from '@babylonjs/core/scene';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Geo, tube, type V3, type Xf } from '../style/hero/geom';
import { meshOf } from '../style/ships/load';
import { Many } from './many';
import type { Spot } from './places';

/** The matrix of a ship out of the numbers it is drawn with, and back. */
export const matrixAt = (m: Float32Array, o: number): Xf => [m[o]!, m[o + 4]!, m[o + 8]!, m[o + 12]!, m[o + 1]!, m[o + 5]!, m[o + 9]!, m[o + 13]!, m[o + 2]!, m[o + 6]!, m[o + 10]!, m[o + 14]!];
export function write(m: Xf, out: Float32Array): Float32Array { for (let j = 0; j < 4; j++) { out[j * 4] = m[j]!; out[j * 4 + 1] = m[4 + j]!; out[j * 4 + 2] = m[8 + j]!; out[j * 4 + 3] = j === 3 ? 1 : 0; } return out; }
/** The place of a point of a ship in the world. */
export const put = (m: Float32Array, o: number, p: Spot): Spot => [m[o]! * p[0] + m[o + 4]! * p[1] + m[o + 8]! * p[2] + m[o + 12]!, m[o + 1]! * p[0] + m[o + 5]! * p[1] + m[o + 9]! * p[2] + m[o + 13]!, m[o + 2]! * p[0] + m[o + 6]! * p[1] + m[o + 10]! * p[2] + m[o + 14]!];
/** And back: where a point of the world is on that ship. */
export function within(m: Float32Array, o: number, p: Spot): Spot { const x = p[0] - m[o + 12]!, y = p[1] - m[o + 13]!, z = p[2] - m[o + 14]!, on = (k: number): number => { const a = m[o + k]!, b = m[o + k + 1]!, c = m[o + k + 2]!; return (x * a + y * b + z * c) / (a * a + b * b + c * c); }; return [on(0), on(4), on(8)]; }

/** The matrix that lays a mesh along +z from `p` toward `q`: `wide` across and `long` along it. */
export function along(p: Spot, q: Spot, wide: number, long: number, out: Float32Array): Float32Array {
  const x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], n = Math.hypot(x, y, z) || 1, d: V3 = [x / n, y / n, z / n], s = Math.hypot(d[0], d[2]);
  const r: V3 = s > 1e-4 ? [d[2] / s, 0, -d[0] / s] : [1, 0, 0], u: V3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  out.set([r[0] * wide, r[1] * wide, r[2] * wide, 0, u[0] * wide, u[1] * wide, u[2] * wide, 0, d[0] * long, d[1] * long, d[2] * long, 0, p[0], p[1], p[2], 1]); return out;
}
/** A point of a rope that hangs through by `sag` metres in its middle. */
export const hang = (p: Spot, q: Spot, t: number, sag: number): Spot => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];

export class Lines {
  private readonly all: Many; private readonly one = new Float32Array(16);
  constructor(scene: Scene, name: string, most: number, color: readonly [number, number, number], light: number) {
    const g = new Geo(); tube(g, t => [0, 0, t], () => 1, 4, 1, [0, 1, 0], { col: u => { const k = 0.8 + 0.2 * Math.sin(u * Math.PI * 2); return [color[0] * k, color[1] * k, color[2] * k]; } });
    const m = meshOf(scene, name, g, false), mat = new StandardMaterial(name, scene); mat.specularColor = Color3.Black(); mat.emissiveColor = new Color3(light, light, light); m.material = mat; this.all = new Many(m, most);
  }
  begin(): void { this.all.begin(); }
  end(): void { this.all.end(); }
  /** One straight piece, `thick` its radius. */
  piece(p: Spot, q: Spot, thick: number): void { const n = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (n > 0.01) this.all.add(along(p, q, thick, n, this.one), 0); }
  /** A rope of `n` pieces that hangs through. */
  rope(p: Spot, q: Spot, sag: number, n: number, thick = 0.035): void { let a = p; for (let i = 1; i <= n; i++) { const b = hang(p, q, i / n, sag); this.piece(a, b, thick); a = b; } }
}
